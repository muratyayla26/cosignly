import { getNetworkConfig } from "@cosignly/shared";

import pkg from "../package.json";
import {
  createChallenge,
  createSession,
  deleteExpiredAuth,
  deleteSession,
  requireSession,
  type Session,
} from "./auth";
import { registerDevice, unregisterDevice } from "./devices";
import { ApiError, errorResponse, json } from "./http";
import { log, short } from "./log";
import { createProposal, getProposal, listVaultProposals } from "./proposals";
import { checkReceipts } from "./push";
import { syncDeps, syncOpenProposals, syncProposal, watchProposal } from "./sync";

/**
 * Cosignly API. Stores metadata only (public keys, sessions, push tokens and the
 * proposal index). It never receives secret keys or holds funds.
 */

type Handler = (
  request: Request,
  env: Env,
  params: string[],
  ctx: ExecutionContext,
) => Promise<Response>;

interface Route {
  path: RegExp;
  methods: Partial<Record<string, Handler>>;
}

/** Handler that requires a session and applies the per-signer rate limit. */
function signedIn(
  handler: (
    request: Request,
    env: Env,
    session: Session,
    params: string[],
    ctx: ExecutionContext,
  ) => Promise<Response>,
): Handler {
  return async (request, env, params, ctx) => {
    const session = await requireSession(request, env);
    await limitBySigner(session.signer, env);
    return handler(request, env, session, params, ctx);
  };
}

const routes: Route[] = [
  { path: /^\/health$/, methods: { GET: health } },
  {
    path: /^\/auth\/challenge$/,
    methods: {
      POST: async (request, env) => {
        await limitByClient(request, env);
        return json(await createChallenge(request, env), 201);
      },
    },
  },
  {
    path: /^\/auth\/session$/,
    methods: {
      POST: async (request, env) => {
        await limitByClient(request, env);
        return json(await createSession(request, env), 201);
      },
      DELETE: async (request, env) => {
        const session = await requireSession(request, env);
        await limitBySigner(session.signer, env);
        await deleteSession(session, env);
        return new Response(null, { status: 204 });
      },
    },
  },
  {
    path: /^\/me$/,
    methods: {
      GET: signedIn(async (_request, _env, session) =>
        json({ signer: session.signer, expiresAt: session.expiresAt }),
      ),
    },
  },
  {
    path: /^\/devices$/,
    methods: {
      PUT: signedIn(async (request, env, session) =>
        json(await registerDevice(request, env, session)),
      ),
      DELETE: signedIn(async (request, env, session) => {
        await unregisterDevice(request, env, session);
        return new Response(null, { status: 204 });
      }),
    },
  },
  {
    path: /^\/proposals$/,
    methods: {
      POST: signedIn(async (request, env, session, _params, ctx) => {
        const { status, proposal } = await createProposal(request, env, session, ctx);
        return json({ proposal }, status);
      }),
    },
  },
  {
    path: /^\/proposals\/([^/]+)$/,
    methods: {
      GET: signedIn(async (_request, env, session, [hash = ""]) =>
        json({ proposal: await getProposal(env, session, hash) }),
      ),
    },
  },
  {
    // The app calls this right after it approves, so the index (and "Payment sent") doesn't wait for the cron.
    path: /^\/proposals\/([^/]+)\/sync$/,
    methods: {
      POST: signedIn(async (_request, env, session, [hash = ""], ctx) => {
        await getProposal(env, session, hash); // 404 unless the caller signs this vault
        const status = await syncProposal(env, hash, syncDeps(env));
        if (status === "submitted") ctx.waitUntil(watchProposal(env, hash));
        return json({ proposal: await getProposal(env, session, hash) });
      }),
    },
  },
  {
    // Refractor POSTs `{ tx, hash, network }` once a transaction has enough signatures, before
    // submitting it, and marks the transaction failed unless it gets a 200. So this always
    // answers 200, trusts nothing in the body except the hash, and syncs in the background.
    path: /^\/refractor\/callback$/,
    methods: { POST: refractorCallback },
  },
  {
    path: /^\/vaults\/([^/]+)\/proposals$/,
    methods: {
      GET: signedIn(async (_request, env, session, [vaultId = ""]) =>
        json(await listVaultProposals(env, session, vaultId)),
      ),
    },
  },
];

async function health(_request: Request, env: Env): Promise<Response> {
  let database: "ok" | "error" = "ok";
  try {
    await env.DB.prepare("SELECT 1").first();
  } catch (error) {
    database = "error";
    log("health.database_error", { message: String(error) });
  }
  return json(
    {
      status: database === "ok" ? "ok" : "degraded",
      service: "cosignly-api",
      version: pkg.version,
      network: getNetworkConfig(env.STELLAR_NETWORK).id,
      database,
      time: new Date().toISOString(),
    },
    database === "ok" ? 200 : 503,
    { "cache-control": "no-store" },
  );
}

async function refractorCallback(
  request: Request,
  env: Env,
  _params: string[],
  ctx: ExecutionContext,
): Promise<Response> {
  try {
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.AUTH_LIMITER.limit({ key: `ip:${ip}` });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const hash = typeof body?.hash === "string" ? body.hash.toLowerCase() : "";
    if (success && /^[0-9a-f]{64}$/.test(hash)) {
      // Field names only: the payload shape isn't documented by Refractor.
      log("refractor.callback", { hash: short(hash), fields: Object.keys(body ?? {}) });
      ctx.waitUntil(watchProposal(env, hash));
    } else {
      log("refractor.callback_ignored", { limited: !success });
    }
  } catch (error) {
    log("refractor.callback_error", { message: String(error) });
  }
  return json({ ok: true });
}

/**
 * Approximate, per-location limits (Workers Rate Limiting binding). They stop
 * floods and scripted guessing; they are not an exact quota.
 */
async function limit(limiter: RateLimit, key: string): Promise<void> {
  const { success } = await limiter.limit({ key });
  if (!success)
    throw new ApiError(429, "rate_limited", "Too many requests. Try again in a minute.");
}

function limitByClient(request: Request, env: Env): Promise<void> {
  return limit(env.AUTH_LIMITER, `ip:${request.headers.get("cf-connecting-ip") ?? "unknown"}`);
}

function limitBySigner(signer: string, env: Env): Promise<void> {
  return limit(env.API_LIMITER, `signer:${signer}`);
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  for (const { path, methods } of routes) {
    const match = path.exec(pathname);
    if (match === null) continue;
    const handler = methods[request.method];
    if (handler === undefined) {
      throw new ApiError(405, "method_not_allowed", "Method not allowed.");
    }
    return handler(request, env, match.slice(1).map(decodeURIComponent), ctx);
  }
  throw new ApiError(404, "not_found", "Not found.");
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const started = Date.now();
    let response: Response;
    try {
      response = await route(request, env, ctx);
    } catch (error) {
      if (error instanceof ApiError) {
        response = errorResponse(error);
      } else {
        log("request.error", { message: error instanceof Error ? error.message : String(error) });
        response = errorResponse(new ApiError(500, "internal", "Something went wrong."));
      }
    }
    log("request", {
      method: request.method,
      path: new URL(request.url).pathname,
      status: response.status,
      ms: Date.now() - started,
    });
    return response;
  },

  async scheduled(controller, env): Promise<void> {
    const now = Math.floor(controller.scheduledTime / 1000);
    const [sync, removed, receipts] = await Promise.allSettled([
      syncOpenProposals(env),
      deleteExpiredAuth(env, now),
      checkReceipts(env, now),
    ]);
    log("cron.run", {
      cron: controller.cron,
      sync: sync.status === "fulfilled" ? sync.value : String(sync.reason),
      authRemoved: removed.status === "fulfilled" ? removed.value : String(removed.reason),
      receipts: receipts.status === "fulfilled" ? "ok" : String(receipts.reason),
    });
  },
} satisfies ExportedHandler<Env>;
