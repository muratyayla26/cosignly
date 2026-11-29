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
import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";

import { apiFromArgs, check, client, createVault, hex, passphrase } from "./lib.mjs";

const { call, signIn } = client(apiFromArgs());
const alex = Keypair.random();
const sam = Keypair.random();
const outsider = Keypair.random();

// 1. Throwaway vault.
const vault = await createVault([alex, sam]);

// 2. Sign in.
const alexToken = await signIn(alex);
const samToken = await signIn(sam);
const outsiderToken = await signIn(outsider);

// 3. Alex proposes.
function payment(amount) {
  return new TransactionBuilder(new Account(vault.id, vault.sequence), {
    fee: "1000",
    networkPassphrase: passphrase,
  })
    .addOperation(
      Operation.payment({ destination: outsider.publicKey(), asset: Asset.native(), amount }),
    )
    .setTimebounds(0, Math.floor(Date.now() / 1000) + 7 * 24 * 3600)
    .build();
}
const proposal = payment("1");
proposal.sign(alex);
const hash = hex(proposal.hash());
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
