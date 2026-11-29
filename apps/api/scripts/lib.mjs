// Shared helpers for the smoke scripts. Plain JavaScript: Node can't load
// @cosignly/shared's extensionless TypeScript imports.
import {
  Account,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk/base";

export const horizon = "https://horizon-testnet.stellar.org";
export const refractor = "https://api.refractor.space";
export const passphrase = Networks.TESTNET;

export function apiFromArgs() {
  const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  return (arg ?? "https://cosignly-api.murat-yayla-26.workers.dev").replace(/\/$/, "");
}

export function check(label, condition, detail = "") {
  console.log(`${condition ? "ok  " : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`);
  if (!condition) process.exit(1);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const hex = (bytes) => Buffer.from(bytes).toString("hex");

export function client(api) {
  async function call(method, path, { body, token } = {}) {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text === "" ? null : JSON.parse(text) };
  }

  // Must match authChallengeMessage() in packages/shared/src/auth.ts.
  async function signIn(keypair) {
    const { body: challenge } = await call("POST", "/auth/challenge", {
      body: { signer: keypair.publicKey() },
    });
    const message = [
      "Cosignly sign-in v1",
      `Network: ${challenge.network}`,
      `Signer: ${challenge.signer}`,
      `Nonce: ${challenge.nonce}`,
    ].join("\n");
    const signature = Buffer.from(keypair.sign(new TextEncoder().encode(message))).toString(
      "base64",
    );
    const { status, body } = await call("POST", "/auth/session", {
      body: { signer: keypair.publicKey(), nonce: challenge.nonce, signature },
    });
    check(`sign in ${keypair.publicKey().slice(0, 6)}`, status === 201, `status ${status}`);
    return body.token;
  }

  return { call, signIn };
}

export async function loadAccount(id) {
  const response = await fetch(`${horizon}/accounts/${id}`);
  if (!response.ok) throw new Error(`Horizon ${response.status} for ${id}`);
  return response.json();
}

export async function fund(publicKey) {
  const response = await fetch(`https://friendbot.stellar.org?addr=${publicKey}`);
  check(`friendbot funded ${publicKey.slice(0, 6)}`, response.ok, `status ${response.status}`);
}

/** Throwaway 2-of-2 vault: Friendbot, then signers + thresholds 2 + master key off in one transaction. */
export async function createVault(signers) {
  const vaultKey = Keypair.random();
  await fund(vaultKey.publicKey());
  const created = await loadAccount(vaultKey.publicKey());
  const builder = new TransactionBuilder(new Account(created.id, created.sequence), {
    fee: "1000",
    networkPassphrase: passphrase,
  });
  for (const signer of signers) {
    builder.addOperation(
      Operation.setOptions({ signer: { ed25519PublicKey: signer.publicKey(), weight: 1 } }),
    );
  }
  const setup = builder
    .addOperation(
      Operation.setOptions({ masterWeight: 0, lowThreshold: 2, medThreshold: 2, highThreshold: 2 }),
    )
    .setTimeout(120)
    .build();
  setup.sign(vaultKey);
  const submitted = await fetch(`${horizon}/transactions`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `tx=${encodeURIComponent(setup.toXDR())}`,
  });
  check(
    `vault set up (${signers.length} signers, 2 needed, master key off)`,
    submitted.ok,
    `status ${submitted.status}`,
  );
  const vault = await loadAccount(vaultKey.publicKey());
  console.log(`     vault: https://stellar.expert/explorer/testnet/account/${vault.id}`);
  return vault;
}

export async function refractorPost(body) {
  const response = await fetch(`${refractor}/tx`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ network: "testnet", submit: true, ...body }),
  });
  return { status: response.status, body: await response.json() };
}
