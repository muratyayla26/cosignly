import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";

import { post } from "./helpers";

describe("rate limiting", () => {
  it("limits sign-in requests per client IP", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) {
      const response = await post(
        "/auth/challenge",
        { signer: Keypair.random().publicKey() },
        { "cf-connecting-ip": "203.0.113.7" },
      );
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 20).every((status) => status === 201)).toBe(true);
    expect(statuses.slice(20)).toContain(429);

    // Another client is not affected.
    const other = await post(
      "/auth/challenge",
      { signer: Keypair.random().publicKey() },
      { "cf-connecting-ip": "203.0.113.8" },
    );
    expect(other.status).toBe(201);
  });
});
