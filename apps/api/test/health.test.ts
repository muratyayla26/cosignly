import { describe, expect, it } from "vitest";

import { call } from "./helpers";

describe("GET /health", () => {
  it("reports service, network and database", async () => {
    const response = await call("/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json<Record<string, unknown>>();
    expect(body).toMatchObject({
      status: "ok",
      service: "cosignly-api",
      version: "0.1.0",
      network: "testnet",
      database: "ok",
    });
    expect(Date.parse(body.time as string)).not.toBeNaN();
  });
});

describe("routing", () => {
  it("returns 404 for unknown paths", async () => {
    const response = await call("/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: "not_found", message: "Not found." } });
  });

  it("returns 405 for a known path with the wrong method", async () => {
    const response = await call("/health", { method: "POST" });
    expect(response.status).toBe(405);
  });
});
