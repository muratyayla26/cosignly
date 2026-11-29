// End-to-end sync smoke test against a running API, Refractor and the real Stellar testnet.
//
//   node scripts/smoke-sync.mjs https://cosignly-api.murat-yayla-26.workers.dev
//   node scripts/smoke-sync.mjs <API URL> --with-callback   # also gives Refractor our callback URL
//
// 1. Throwaway 2-of-2 vault (Alex + Sam) and a funded recipient.
// 2. Alex and Sam sign in. Sam registers a made-up Expo push token: Expo answers
//    DeviceNotRegistered to "Approval needed" and the API must delete it.
// 3. Alex proposes 1 XLM: uploaded to Refractor (submit when ready), then indexed.
// 4. Sam signs and merges the signature on Refractor, then calls POST /proposals/:hash/sync,
//    as the app does after approving.
// 5. The API watches until Stellar has it → status "executed" → "Payment sent" to Alex's made-up token.
// Real phones get pushes from W3.4 on; here the push goes to the made-up token only.
import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";

import {
  apiFromArgs,
  check,
  client,
  createVault,
  fund,
  hex,
  passphrase,
  refractorPost,
  sleep,
} from "./lib.mjs";

const api = apiFromArgs();
const withCallback = process.argv.includes("--with-callback");
const { call, signIn } = client(api);
const alex = Keypair.random();
const sam = Keypair.random();
const recipient = Keypair.random();

// 1.
const vault = await createVault([alex, sam]);
await fund(recipient.publicKey());

// 2.
const alexToken = await signIn(alex);
const samToken = await signIn(sam);
const fakeToken = `ExponentPushToken[cosignlySmoke${Date.now()}]`;
const device = await call("PUT", "/devices", {
  token: samToken,
  body: { pushToken: fakeToken, platform: "android" },
});
check("Sam's (made-up) push token registered", device.status === 200, `status ${device.status}`);

// 3.
const tx = new TransactionBuilder(new Account(vault.id, vault.sequence), {
  fee: "1000",
  networkPassphrase: passphrase,
})
  .addOperation(
    Operation.payment({ destination: recipient.publicKey(), asset: Asset.native(), amount: "1" }),
  )
  .setTimebounds(0, Math.floor(Date.now() / 1000) + 7 * 24 * 3600)
  .build();
const hash = hex(tx.hash());
tx.sign(alex);
const uploaded = await refractorPost({
  xdr: tx.toXDR(),
  ...(withCallback ? { callbackUrl: `${api}/refractor/callback` } : {}),
});
check(
  "uploaded to Refractor with Alex's signature",
  uploaded.status === 200 && uploaded.body.status === "pending",
  `status ${uploaded.status} ${uploaded.body.status}`,
);
console.log(
  `     refractor: https://refractor.space/tx/${hash}${withCallback ? " (with callback URL)" : ""}`,
);
const indexed = await call("POST", "/proposals", { token: alexToken, body: { xdr: tx.toXDR() } });
check("indexed by the API", indexed.status === 201, `status ${indexed.status}`);

// The "Approval needed" push to the made-up token comes back DeviceNotRegistered.
let removed = false;
for (let i = 0; i < 10 && !removed; i++) {
  await sleep(1000);
  const again = await call("PUT", "/devices", {
    token: samToken,
    body: { pushToken: fakeToken, platform: "android" },
  });
  // Re-registering returns a new id once the old row was deleted.
  removed = again.status === 200 && again.body.id !== device.body.id;
  if (removed)
    await call("DELETE", "/devices", { token: samToken, body: { pushToken: fakeToken } });
}
check("invalid push token removed after Expo's answer", removed);

// 4. Alex gets a made-up token too, so "Payment sent" is also handed to Expo (and comes back
// DeviceNotRegistered). On real phones (W3.4) both notifications are delivered.
const alexToken2 = `ExponentPushToken[cosignlySmokeAlex${Date.now()}]`;
const alexDevice = await call("PUT", "/devices", {
  token: alexToken,
  body: { pushToken: alexToken2, platform: "ios" },
});
check(
  "Alex's (made-up) push token registered",
  alexDevice.status === 200,
  `status ${alexDevice.status}`,
);
tx.sign(sam);
const merged = await refractorPost({ xdr: tx.toXDR() });
check(
  "Sam's signature merged; Refractor has enough",
  merged.status === 200 && merged.body.status !== "pending",
  `refractor status ${merged.body.status}`,
);
const sync = await call("POST", `/proposals/${hash}/sync`, { token: samToken });
check(
  "sync right after the approval",
  sync.status === 200 && ["submitted", "executed"].includes(sync.body.proposal.status),
  `status ${sync.body.proposal?.status}`,
);

// 5.
let status = sync.body.proposal.status;
for (let i = 0; i < 30 && status !== "executed"; i++) {
  await sleep(2000);
  status = (await call("GET", `/proposals/${hash}`, { token: alexToken })).body.proposal.status;
}
check("API saw it executed on Stellar", status === "executed", `status ${status}`);
console.log(`     tx: https://stellar.expert/explorer/testnet/tx/${hash}`);
console.log("OK: propose → approve → executed, synced by the API.");
