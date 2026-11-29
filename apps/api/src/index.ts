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
import { log } from "./log";
import { createProposal, getProposal, listVaultProposals } from "./proposals";

/**
 * Cosignly API. Stores metadata only (public keys, sessions, push tokens and the
 * proposal index). It never receives secret keys or holds funds.
 */

type Handler = (request: Request, env: Env, params: string[]) => Promise<Response>;

interface Route {
  path: RegExp;
  methods: Partial<Record<string, Handler>>;
}

/** Handler that requires a session and applies the per-signer rate limit. */
function signedIn(
  handler: (request: Request, env: Env, session: Session, params: string[]) => Promise<Response>,
): Handler {
  return async (request, env, params) => {
    const session = await requireSession(request, env);
    await limitBySigner(session.signer, env);
    return handler(request, env, session, params);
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
      POST: signedIn(async (request, env, session) => {
        const { status, proposal } = await createProposal(request, env, session);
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

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  for (const { path, methods } of routes) {
    const match = path.exec(pathname);
    if (match === null) continue;
    const handler = methods[request.method];
    if (handler === undefined) {
      throw new ApiError(405, "method_not_allowed", "Method not allowed.");
    }
    return handler(request, env, match.slice(1).map(decodeURIComponent));
  }
  throw new ApiError(404, "not_found", "Not found.");
}

export default {
  async fetch(request, env): Promise<Response> {
    const started = Date.now();
    let response: Response;
    try {
      response = await route(request, env);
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
    const removed = await deleteExpiredAuth(env, Math.floor(controller.scheduledTime / 1000));
    log("cron.housekeeping", { cron: controller.cron, removed });
  },
} satisfies ExportedHandler<Env>;
