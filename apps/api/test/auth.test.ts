import { authChallengeBytes } from "@cosignly/shared";
import { Keypair } from "@stellar/stellar-sdk/base";
import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import worker from "../src/index";
import { call, post, requestChallenge, signIn, toBase64 } from "./helpers";

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe("POST /auth/challenge", () => {
  it("issues a single-use challenge for a signer address", async () => {
    const signer = Keypair.random().publicKey();
    const challenge = await requestChallenge(signer);
    expect(challenge.signer).toBe(signer);
    expect(challenge.network).toBe("testnet");
    expect(challenge.nonce).toMatch(/^[0-9a-f]{64}$/);
    const now = Math.floor(Date.now() / 1000);
    expect(challenge.expiresAt).toBeGreaterThan(now + 290);
    expect(challenge.expiresAt).toBeLessThanOrEqual(now + 300);
  });

  it("rejects anything that is not a public address", async () => {
    const secret = Keypair.random().secret();
    for (const signer of ["", "GABC", secret, 42]) {
      const response = await post("/auth/challenge", { signer });
      expect(response.status).toBe(400);
    }
  });

  it("rejects bodies that are not JSON objects", async () => {
    const notJson = await call("/auth/challenge", { method: "POST", body: "signer=G" });
    expect(notJson.status).toBe(400);
    const array = await post("/auth/challenge", ["G"]);
    expect(array.status).toBe(400);
  });

  it("rejects oversized bodies", async () => {
    const response = await post("/auth/challenge", { signer: "G".repeat(70_000) });
    expect(response.status).toBe(413);
  });
});

describe("POST /auth/session", () => {
  it("signs in with a valid signature and stores only the token hash", async () => {
    const { token, keypair } = await signIn();

    const me = await call("/me", { headers: bearer(token) });
    expect(me.status).toBe(200);
    const session = await me.json<{ signer: string; expiresAt: number }>();
    expect(session.signer).toBe(keypair.publicKey());
    const thirtyDays = 30 * 24 * 60 * 60;
    expect(session.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000) + thirtyDays - 60);

    const rows = await env.DB.prepare("SELECT token_hash FROM sessions").all<{
      token_hash: string;
    }>();
    expect(rows.results.length).toBeGreaterThan(0);
    for (const row of rows.results) {
      expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.token_hash).not.toBe(token);
    }
    const signer = await env.DB.prepare("SELECT pubkey FROM signers WHERE pubkey = ?")
      .bind(keypair.publicKey())
      .first();
    expect(signer).not.toBeNull();
  });

  it("rejects a signature from another key", async () => {
    const signer = Keypair.random();
    const impostor = Keypair.random();
    const challenge = await requestChallenge(signer.publicKey());
    const response = await post("/auth/session", {
      signer: signer.publicKey(),
      nonce: challenge.nonce,
      signature: toBase64(impostor.sign(authChallengeBytes(challenge))),
    });
    expect(response.status).toBe(401);
  });

  it("rejects a signature over a different message", async () => {
    const keypair = Keypair.random();
    const challenge = await requestChallenge(keypair.publicKey());
    const wrong = authChallengeBytes({ ...challenge, nonce: "00".repeat(32) });
    const response = await post("/auth/session", {
      signer: keypair.publicKey(),
      nonce: challenge.nonce,
      signature: toBase64(keypair.sign(wrong)),
    });
    expect(response.status).toBe(401);
  });

  it("uses a challenge only once, even after a failed attempt", async () => {
    const keypair = Keypair.random();
    const challenge = await requestChallenge(keypair.publicKey());
    const body = {
      signer: keypair.publicKey(),
      nonce: challenge.nonce,
      signature: toBase64(keypair.sign(authChallengeBytes(challenge))),
    };
    expect((await post("/auth/session", body)).status).toBe(201);
    expect((await post("/auth/session", body)).status).toBe(401);

    const second = await requestChallenge(keypair.publicKey());
    const bad = { ...body, nonce: second.nonce, signature: toBase64(new Uint8Array(64)) };
    expect((await post("/auth/session", bad)).status).toBe(401);
    const good = { ...bad, signature: toBase64(keypair.sign(authChallengeBytes(second))) };
    expect((await post("/auth/session", good)).status).toBe(401);
  });

  it("rejects a challenge issued for another signer", async () => {
    const alex = Keypair.random();
    const sam = Keypair.random();
    const challenge = await requestChallenge(alex.publicKey());
    const response = await post("/auth/session", {
      signer: sam.publicKey(),
      nonce: challenge.nonce,
      signature: toBase64(sam.sign(authChallengeBytes({ ...challenge, signer: sam.publicKey() }))),
    });
    expect(response.status).toBe(401);
  });

  it("rejects an expired challenge", async () => {
    const keypair = Keypair.random();
    const challenge = await requestChallenge(keypair.publicKey());
    await env.DB.prepare("UPDATE auth_challenges SET expires_at = 0 WHERE nonce = ?")
      .bind(challenge.nonce)
      .run();
    const response = await post("/auth/session", {
      signer: keypair.publicKey(),
      nonce: challenge.nonce,
      signature: toBase64(keypair.sign(authChallengeBytes(challenge))),
    });
    expect(response.status).toBe(401);
  });

  it("rejects malformed signatures with 400", async () => {
    const keypair = Keypair.random();
    const challenge = await requestChallenge(keypair.publicKey());
    for (const signature of ["not base64!", toBase64(new Uint8Array(10))]) {
      const response = await post("/auth/session", {
        signer: keypair.publicKey(),
        nonce: challenge.nonce,
        signature,
      });
      expect(response.status).toBe(400);
    }
  });
});

describe("sessions", () => {
  it("requires a bearer token", async () => {
    expect((await call("/me")).status).toBe(401);
    expect((await call("/me", { headers: bearer("x".repeat(43)) })).status).toBe(401);
    expect((await call("/me", { headers: { authorization: "Basic abc" } })).status).toBe(401);
  });

  it("rejects an expired session", async () => {
    const { token } = await signIn();
    await env.DB.prepare("UPDATE sessions SET expires_at = 0").run();
    expect((await call("/me", { headers: bearer(token) })).status).toBe(401);
  });

  it("signs out with DELETE /auth/session", async () => {
    const { token } = await signIn();
    const response = await call("/auth/session", { method: "DELETE", headers: bearer(token) });
    expect(response.status).toBe(204);
    expect((await call("/me", { headers: bearer(token) })).status).toBe(401);
  });
});

describe("scheduled housekeeping", () => {
  it("deletes expired challenges and sessions only", async () => {
    const { token } = await signIn();
    const expired = await signIn();
    await requestChallenge(Keypair.random().publicKey());
    const stale = await requestChallenge(Keypair.random().publicKey());
    await env.DB.prepare("UPDATE auth_challenges SET expires_at = 1 WHERE nonce = ?")
      .bind(stale.nonce)
      .run();
    await env.DB.prepare("UPDATE sessions SET expires_at = 1 WHERE signer_pubkey = ?")
      .bind(expired.keypair.publicKey())
      .run();

    const controller = createScheduledController({
      scheduledTime: Date.now(),
      cron: "*/5 * * * *",
    });
    await worker.scheduled(controller, env);

    const challenges = await env.DB.prepare("SELECT nonce FROM auth_challenges").all();
    expect(challenges.results.map((row) => row.nonce)).not.toContain(stale.nonce);
    expect(challenges.results.length).toBeGreaterThan(0);
    const sessions = await env.DB.prepare("SELECT signer_pubkey FROM sessions").all();
    expect(sessions.results.map((row) => row.signer_pubkey)).not.toContain(
      expired.keypair.publicKey(),
    );
    expect((await call("/me", { headers: bearer(token) })).status).toBe(200);
  });
});
