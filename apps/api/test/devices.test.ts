import { Keypair } from "@stellar/stellar-sdk/base";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { call, signIn } from "./helpers";

const send = (method: string, token: string, body: unknown) =>
  call("/devices", {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

const pushToken = () => `ExponentPushToken[${crypto.randomUUID().replace(/-/g, "")}]`;

async function deviceOwner(token: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT signer_pubkey FROM devices WHERE expo_push_token = ?")
    .bind(token)
    .first<{ signer_pubkey: string }>();
  return row?.signer_pubkey ?? null;
}

describe("PUT /devices", () => {
  it("requires sign-in", async () => {
    const response = await call("/devices", {
      method: "PUT",
      body: JSON.stringify({ pushToken: pushToken(), platform: "ios" }),
    });
    expect(response.status).toBe(401);
  });

  it("registers a push token and updates it in place", async () => {
    const alex = await signIn();
    const token = pushToken();
    const first = await send("PUT", alex.token, { pushToken: token, platform: "ios" });
    expect(first.status).toBe(200);
    const device = await first.json<{ id: string; platform: string }>();
    expect(device.platform).toBe("ios");

    const again = await send("PUT", alex.token, { pushToken: token, platform: "ios" });
    expect((await again.json<{ id: string }>()).id).toBe(device.id);
    expect(await deviceOwner(token)).toBe(alex.keypair.publicKey());
  });

  it("moves a token to the signer who registers it last (new key on the same phone)", async () => {
    const alex = await signIn();
    const sam = await signIn();
    const token = pushToken();
    await send("PUT", alex.token, { pushToken: token, platform: "android" });
    await send("PUT", sam.token, { pushToken: token, platform: "android" });
    expect(await deviceOwner(token)).toBe(sam.keypair.publicKey());
    const count = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM devices WHERE expo_push_token = ?",
    )
      .bind(token)
      .first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("rejects tokens that aren't Expo push tokens, and unknown platforms", async () => {
    const { token } = await signIn();
    for (const body of [
      { pushToken: "abc", platform: "ios" },
      { pushToken: Keypair.random().secret(), platform: "ios" },
      { pushToken: pushToken(), platform: "web" },
      { platform: "ios" },
    ]) {
      expect((await send("PUT", token, body)).status).toBe(400);
    }
  });
});

describe("DELETE /devices", () => {
  it("removes the caller's token only", async () => {
    const alex = await signIn();
    const sam = await signIn();
    const token = pushToken();
    await send("PUT", alex.token, { pushToken: token, platform: "ios" });

    expect((await send("DELETE", sam.token, { pushToken: token })).status).toBe(204);
    expect(await deviceOwner(token)).toBe(alex.keypair.publicKey());

    expect((await send("DELETE", alex.token, { pushToken: token })).status).toBe(204);
    expect(await deviceOwner(token)).toBeNull();
  });
});
