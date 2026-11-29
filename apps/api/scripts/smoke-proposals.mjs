// Proposal index smoke test against a running API and the real Stellar testnet.
//
//   node scripts/smoke-proposals.mjs https://cosignly-api.murat-yayla-26.workers.dev
//   node scripts/smoke-proposals.mjs http://localhost:8787
//
// 1. Creates a throwaway 2-of-2 vault on testnet (Friendbot, then one set_options
//    transaction: signers Alex + Sam, thresholds 2, master key off).
// 2. Alex and Sam sign in to the API (signed challenge).
// 3. Alex proposes a 1 XLM payment → 201; again → 200 (idempotent).
// 4. Sam lists the vault's proposals and sees it; Sam's own proposal → 409 (one open per vault).
// 5. A random key can't read it (403 / 404).
// All keys are random and stay in this process; nothing is submitted except the vault setup.
import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk/base";

const api = (process.argv[2] ?? "https://cosignly-api.murat-yayla-26.workers.dev").replace(
  /\/$/,
  "",
);
const horizon = "https://horizon-testnet.stellar.org";
const passphrase = Networks.TESTNET;

function check(label, condition, detail = "") {
  console.log(`${condition ? "ok  " : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`);
  if (!condition) process.exit(1);
}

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
  const signature = Buffer.from(keypair.sign(new TextEncoder().encode(message))).toString("base64");
  const { status, body } = await call("POST", "/auth/session", {
    body: { signer: keypair.publicKey(), nonce: challenge.nonce, signature },
  });
  check(`sign in ${keypair.publicKey().slice(0, 6)}`, status === 201, `status ${status}`);
  return body.token;
}

async function loadAccount(id) {
  const response = await fetch(`${horizon}/accounts/${id}`);
  if (!response.ok) throw new Error(`Horizon ${response.status} for ${id}`);
  return response.json();
}

const vaultKey = Keypair.random();
const alex = Keypair.random();
const sam = Keypair.random();
const outsider = Keypair.random();

// 1. Throwaway vault.
const funded = await fetch(`https://friendbot.stellar.org?addr=${vaultKey.publicKey()}`);
check("friendbot funded the vault", funded.ok, `status ${funded.status}`);
const created = await loadAccount(vaultKey.publicKey());
const setup = new TransactionBuilder(new Account(created.id, created.sequence), {
  fee: "1000",
  networkPassphrase: passphrase,
})
  .addOperation(Operation.setOptions({ signer: { ed25519PublicKey: alex.publicKey(), weight: 1 } }))
  .addOperation(Operation.setOptions({ signer: { ed25519PublicKey: sam.publicKey(), weight: 1 } }))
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
check("vault set up (2-of-2, master key off)", submitted.ok, `status ${submitted.status}`);
const vault = await loadAccount(vaultKey.publicKey());
console.log(`     vault: https://stellar.expert/explorer/testnet/account/${vault.id}`);

// 2. Sign in.
const alexToken = await signIn(alex);
const samToken = await signIn(sam);
const outsiderToken = await signIn(outsider);

// 3. Alex proposes.
function payment(amount) {
  const tx = new TransactionBuilder(new Account(vault.id, vault.sequence), {
    fee: "1000",
    networkPassphrase: passphrase,
  })
    .addOperation(
      Operation.payment({ destination: outsider.publicKey(), asset: Asset.native(), amount }),
    )
    .setTimebounds(0, Math.floor(Date.now() / 1000) + 7 * 24 * 3600)
    .build();
  return tx;
}
const proposal = payment("1");
proposal.sign(alex);
const hash = Buffer.from(proposal.hash()).toString("hex");
const first = await call("POST", "/proposals", {
  token: alexToken,
  body: { xdr: proposal.toXDR() },
});
check(
  "Alex's proposal indexed",
  first.status === 201 && first.body.proposal.status === "pending",
  `status ${first.status}`,
);
console.log(`     "${first.body.proposal.title}", ${hash}`);
const again = await call("POST", "/proposals", {
  token: alexToken,
  body: { xdr: proposal.toXDR() },
});
check("same proposal again is idempotent", again.status === 200, `status ${again.status}`);

// 4. Sam sees it and can't open a second one.
const list = await call("GET", `/vaults/${vault.id}/proposals`, { token: samToken });
check(
  "Sam sees it in the vault's list",
  list.status === 200 && list.body.proposals[0]?.hash === hash,
  `status ${list.status}`,
);
const detail = await call("GET", `/proposals/${hash}`, { token: samToken });
check(
  "Sam can open it with its envelope",
  detail.status === 200 && detail.body.proposal.xdr === proposal.toXDR(),
);
const other = payment("2");
other.sign(sam);
const second = await call("POST", "/proposals", { token: samToken, body: { xdr: other.toXDR() } });
check(
  "second open proposal refused",
  second.status === 409 &&
    second.body.error.reason === "proposal_open" &&
    second.body.error.hash === hash,
  `status ${second.status}`,
);

// 5. Outsider.
const outsiderList = await call("GET", `/vaults/${vault.id}/proposals`, { token: outsiderToken });
const outsiderDetail = await call("GET", `/proposals/${hash}`, { token: outsiderToken });
check(
  "a key that isn't a signer can't read it",
  outsiderList.status === 403 && outsiderDetail.status === 404,
);

console.log("OK: proposal index works against testnet.");
