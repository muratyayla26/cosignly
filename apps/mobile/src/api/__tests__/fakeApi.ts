import type { ApiProposal } from "@cosignly/shared";

import { API_URL } from "../client";

export interface ApiCall {
  method: string;
  path: string;
  body: unknown;
  token: string | null;
}

/** Back to "no network" (the default from jest.setup.ts), e.g. in `beforeEach`. */
export function noNetwork(): void {
  global.fetch = jest.fn(() =>
    Promise.reject(new TypeError("No network in tests")),
  ) as typeof fetch;
}

/**
 * A stand-in for the Cosignly API on `global.fetch`. Records every call.
 * `down: true` makes it unreachable; `proposalsByVault` feeds the inbox.
 */
export function fakeApi() {
  const api = {
    calls: [] as ApiCall[],
    down: false,
    proposalsByVault: {} as Record<string, ApiProposal[] | "forbidden">,
    /** Response for POST /proposals (status, body). */
    indexResponse: null as null | { status: number; body: unknown },
  };
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(API_URL)) throw new TypeError(`Unexpected fetch ${url}`);
    if (api.down) throw new TypeError("Network request failed");
    const path = url.slice(API_URL.length);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const token = headers.authorization?.replace("Bearer ", "") ?? null;
    api.calls.push({ method, path, body, token });
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { "content-type": "application/json" },
      });

    if (path === "/auth/challenge") {
      const { signer } = body as { signer: string };
      return json(201, { signer, nonce: "ab".repeat(32), network: "testnet", expiresAt: 9e9 });
    }
    if (path === "/auth/session" && method === "DELETE") return new Response(null, { status: 204 });
    if (path === "/auth/session") {
      const { signer } = body as { signer: string };
      return json(201, {
        token: "session-token",
        signer,
        expiresAt: Date.now() / 1000 + 30 * 86400,
      });
    }
    if (path === "/devices") {
      return method === "DELETE"
        ? new Response(null, { status: 204 })
        : json(200, { id: "d1", platform: "ios", updatedAt: 1 });
    }
    if (path === "/proposals" && method === "POST") {
      if (api.indexResponse) return json(api.indexResponse.status, api.indexResponse.body);
      return json(201, { proposal: { hash: "x", status: "pending" } });
    }
    const sync = /^\/proposals\/([0-9a-f]{64})\/sync$/.exec(path);
    if (sync) return json(200, { proposal: { hash: sync[1], status: "submitted" } });
    const list = /^\/vaults\/(G[A-Z2-7]{55})\/proposals$/.exec(path);
    if (list) {
      const proposals = api.proposalsByVault[list[1] ?? ""] ?? [];
      if (proposals === "forbidden")
        return json(403, { error: { code: "forbidden", reason: "not_a_signer" } });
      return json(200, { proposals });
    }
    return json(404, { error: { code: "not_found" } });
  }) as typeof fetch;
  return api;
}

export function apiProposal(overrides: Partial<ApiProposal>): ApiProposal {
  return {
    hash: "ab".repeat(32),
    vaultId: "GDDTBEBLVLD32OEMRUEXH7KEHYK5VRVN6ZXAJF7NIWMUG3ATUGTCNLOL",
    proposer: "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7",
    status: "pending",
    title: "Send 25 XLM to GABC…WXYZ",
    sequence: "2",
    expiresAt: 9e9,
    createdAt: 1_800_000_000,
    updatedAt: 1_800_000_000,
    ...overrides,
  };
}
