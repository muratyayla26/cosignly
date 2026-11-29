// Sign-in smoke test against a running API: challenge → sign → session → /me.
// Uses a throwaway signer key that never leaves this process; only the public key and
// the signature are sent.
//
//   node scripts/smoke-auth.mjs https://cosignly-api.murat-yayla-26.workers.dev
//   node scripts/smoke-auth.mjs http://localhost:8787
//
// Plain JavaScript on purpose: Node can't load @cosignly/shared's extensionless TypeScript
// imports, so the message is written out here. It must match authChallengeMessage() in
// packages/shared/src/auth.ts (a mismatch shows up as a 401 below).
import { Keypair } from "@stellar/stellar-sdk/base";

const api = (process.argv[2] ?? "https://cosignly-api.murat-yayla-26.workers.dev").replace(
  /\/$/,
  "",
);
const keypair = Keypair.random();

async function request(method, path, body, token) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  console.log(`${method} ${path} → ${response.status}`);
  if (!response.ok) {
    console.error(text);
    process.exit(1);
  }
  return text === "" ? null : JSON.parse(text);
}

const challenge = await request("POST", "/auth/challenge", { signer: keypair.publicKey() });
const message = [
  "Cosignly sign-in v1",
  `Network: ${challenge.network}`,
  `Signer: ${challenge.signer}`,
  `Nonce: ${challenge.nonce}`,
].join("\n");
const signature = Buffer.from(keypair.sign(new TextEncoder().encode(message))).toString("base64");

const session = await request("POST", "/auth/session", {
  signer: keypair.publicKey(),
  nonce: challenge.nonce,
  signature,
});
const me = await request("GET", "/me", undefined, session.token);
await request("DELETE", "/auth/session", undefined, session.token);

const ok = me.signer === keypair.publicKey();
console.log(
  ok
    ? "OK: signed in, /me matches the signer, signed out."
    : "FAILED: /me returned another signer.",
);
process.exit(ok ? 0 : 1);
