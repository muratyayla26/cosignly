import { TESTNET, type ApiProposal, type ApiProposalDetail } from "@cosignly/shared";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk/base";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { team, useFakeHorizon, vaultAccount } from "./fake-horizon";
import { call, signIn } from "./helpers";

const horizon = useFakeHorizon();
let t: ReturnType<typeof team>;

beforeEach(() => {
  t = team();
  horizon.accounts.set(
    t.vault,
    vaultAccount(t.vault, [
      { key: t.alex.publicKey(), weight: 1 },
      { key: t.sam.publicKey(), weight: 1 },
      { key: t.jordan.publicKey(), weight: 1 },
    ]),
  );
});

interface Options {
  /** The vault's current sequence the transaction is built on (next = +1). */
  sequence?: string;
  amount?: string;
  expiresIn?: number | null;
  extra?: "manageData";
  source?: string;
}

/** A payment proposal from the vault, like the app builds it. */
function proposal(options: Options = {}): Transaction {
  const source = options.source ?? t.vault;
  const builder = new TransactionBuilder(new Account(source, options.sequence ?? "1000"), {
    fee: "1000",
    networkPassphrase: TESTNET.passphrase,
  }).addOperation(
    Operation.payment({
      destination: Keypair.random().publicKey(),
      asset: Asset.native(),
      amount: options.amount ?? "25",
    }),
  );
  if (options.extra === "manageData") {
    builder.addOperation(Operation.manageData({ name: "x", value: "y" }));
  }
  const expiresIn = options.expiresIn === undefined ? 7 * 24 * 3600 : options.expiresIn;
  if (expiresIn === null) builder.setTimeout(0);
  else builder.setTimebounds(0, Math.floor(Date.now() / 1000) + expiresIn);
  return builder.build();
}

function signed(tx: Transaction, ...keys: Keypair[]): string {
  tx.sign(...keys);
  return tx.toXDR();
}

/** Another transaction from the vault (or the proposal itself) used the next sequence number. */
function advanceVault(sequence: string): void {
  const account = horizon.accounts.get(t.vault);
  if (account === undefined) throw new Error("vault missing");
  horizon.accounts.set(t.vault, { ...account, sequence });
}

const hex = (tx: Transaction) =>
  Array.from(tx.hash(), (b) => b.toString(16).padStart(2, "0")).join("");

async function postProposal(token: string, xdr: string) {
  const response = await call("/proposals", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ xdr }),
  });
  const body = await response.json<{ proposal?: ApiProposal; error?: Record<string, unknown> }>();
  return { status: response.status, ...body };
}

const get = (token: string, path: string) =>
  call(path, { headers: { authorization: `Bearer ${token}` } });

describe("POST /proposals", () => {
  it("indexes a proposal signed by a vault signer", async () => {
    const { token } = await signIn(t.alex);
    const tx = proposal();
    const result = await postProposal(token, signed(tx, t.alex));

    expect(result.status).toBe(201);
    expect(result.proposal).toMatchObject({
      hash: hex(tx),
      vaultId: t.vault,
      proposer: t.alex.publicKey(),
      status: "pending",
      sequence: "1001",
    });
    expect(result.proposal?.title).toMatch(/^Send 25 XLM to G/);
    expect(result.proposal?.expiresAt).toBeGreaterThan(Date.now() / 1000);

    const vault = await env.DB.prepare("SELECT signers_json FROM vaults WHERE account_id = ?")
      .bind(t.vault)
      .first<{ signers_json: string }>();
    expect(JSON.parse(vault?.signers_json ?? "[]")).toHaveLength(3);
  });

  it("is idempotent: the same transaction again returns the indexed proposal", async () => {
    const { token } = await signIn(t.alex);
    const tx = proposal();
    const xdr = signed(tx, t.alex);
    expect((await postProposal(token, xdr)).status).toBe(201);
    const again = await postProposal(token, xdr);
    expect(again.status).toBe(200);
    expect(again.proposal?.hash).toBe(hex(tx));
  });

  it("needs the caller's own signature on the envelope", async () => {
    const { token } = await signIn(t.alex);
    const unsigned = await postProposal(token, proposal().toXDR());
    expect(unsigned.error).toMatchObject({ reason: "not_signed_by_proposer" });
    const bySam = await postProposal(token, signed(proposal(), t.sam));
    expect(bySam.status).toBe(400);
    expect(bySam.error).toMatchObject({ reason: "not_signed_by_proposer" });
  });

  it("refuses callers who aren't signers of the vault", async () => {
    const { token } = await signIn(t.taylor);
    const result = await postProposal(token, signed(proposal(), t.taylor));
    expect(result.status).toBe(403);
    expect(result.error).toMatchObject({ reason: "not_a_signer" });
  });

  it("refuses accounts that don't exist or have no signers", async () => {
    const { token } = await signIn(t.alex);
    const missing = Keypair.random().publicKey();
    const result = await postProposal(token, signed(proposal({ source: missing }), t.alex));
    expect(result.status).toBe(404);
    expect(result.error).toMatchObject({ reason: "not_a_vault" });

    const plain = Keypair.random().publicKey();
    horizon.accounts.set(plain, vaultAccount(plain, []));
    const noSigners = await postProposal(token, signed(proposal({ source: plain }), t.alex));
    expect(noSigners.error).toMatchObject({ reason: "not_a_vault" });
  });

  it("refuses invalid envelopes, unknown actions and missing or past expiry", async () => {
    const { token } = await signIn(t.alex);
    const cases: [string, string][] = [
      ["AAAA", "invalid_transaction"],
      [signed(proposal({ extra: "manageData" }), t.alex), "unsupported_operation"],
      [signed(proposal({ expiresIn: null }), t.alex), "no_expiry"],
      [signed(proposal({ expiresIn: -60 }), t.alex), "expired"],
    ];
    for (const [xdr, reason] of cases) {
      const result = await postProposal(token, xdr);
      expect(result.status, reason).toBe(400);
      expect(result.error).toMatchObject({ reason });
    }
  });

  it("refuses a transaction whose sequence number is used or not next", async () => {
    const { token } = await signIn(t.alex);
    const stale = await postProposal(token, signed(proposal({ sequence: "999" }), t.alex));
    expect(stale.status).toBe(409);
    expect(stale.error).toMatchObject({ reason: "stale" });
    const ahead = await postProposal(token, signed(proposal({ sequence: "1001" }), t.alex));
    expect(ahead.status).toBe(400);
    expect(ahead.error).toMatchObject({ reason: "bad_sequence" });
  });

  it("allows one open proposal per vault", async () => {
    const alex = await signIn(t.alex);
    const sam = await signIn(t.sam);
    const first = proposal();
    expect((await postProposal(alex.token, signed(first, t.alex))).status).toBe(201);

    const second = await postProposal(sam.token, signed(proposal({ amount: "5" }), t.sam));
    expect(second.status).toBe(409);
    expect(second.error).toMatchObject({ reason: "proposal_open", hash: hex(first) });
  });

  it("closes the open proposal when it was executed, then accepts the next one", async () => {
    const { token } = await signIn(t.alex);
    const first = proposal();
    await postProposal(token, signed(first, t.alex));

    // The first proposal got its approvals and is now in a ledger.
    horizon.ledger.set(hex(first), { successful: true });
    advanceVault("1001");

    const next = await postProposal(token, signed(proposal({ sequence: "1001" }), t.alex));
    expect(next.status).toBe(201);
    const old = await get(token, `/proposals/${hex(first)}`);
    expect((await old.json<{ proposal: ApiProposal }>()).proposal.status).toBe("executed");
  });

  it("marks the open proposal stale when another transaction used its sequence number", async () => {
    const { token } = await signIn(t.alex);
    const first = proposal();
    await postProposal(token, signed(first, t.alex));
    advanceVault("1001");

    const next = await postProposal(token, signed(proposal({ sequence: "1001" }), t.alex));
    expect(next.status).toBe(201);
    const old = await get(token, `/proposals/${hex(first)}`);
    expect((await old.json<{ proposal: ApiProposal }>()).proposal.status).toBe("stale");
  });

  it("marks the open proposal expired once its time is up", async () => {
    const { token } = await signIn(t.alex);
    const first = proposal();
    await postProposal(token, signed(first, t.alex));
    await env.DB.prepare("UPDATE proposals SET expires_at = 1 WHERE tx_hash = ?")
      .bind(hex(first))
      .run();

    const next = await postProposal(token, signed(proposal({ amount: "3" }), t.alex));
    expect(next.status).toBe(201);
    const old = await get(token, `/proposals/${hex(first)}`);
    expect((await old.json<{ proposal: ApiProposal }>()).proposal.status).toBe("expired");
  });

  it("answers 502 when Horizon can't be reached", async () => {
    const { token } = await signIn(t.alex);
    horizon.down = true;
    const result = await postProposal(token, signed(proposal(), t.alex));
    expect(result.status).toBe(502);
  });

  it("enforces one open proposal per vault in the database too", async () => {
    const { token } = await signIn(t.alex);
    await postProposal(token, signed(proposal(), t.alex));
    const insert = env.DB.prepare(
      `INSERT INTO proposals (tx_hash, vault_id, proposer, sequence, xdr, summary_json, status, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, '1001', 'x', '{}', 'submitted', 0, 0, 0)`,
    ).bind("ab".repeat(32), t.vault, t.sam.publicKey());
    await expect(insert.run()).rejects.toThrow(/UNIQUE/);
  });
});

describe("reading proposals", () => {
  it("lists a vault's proposals for its signers, newest first", async () => {
    const alex = await signIn(t.alex);
    const sam = await signIn(t.sam);
    const tx = proposal();
    await postProposal(alex.token, signed(tx, t.alex));

    const response = await get(sam.token, `/vaults/${t.vault}/proposals`);
    expect(response.status).toBe(200);
    const { proposals } = await response.json<{ proposals: ApiProposal[] }>();
    expect(proposals.map((p) => p.hash)).toEqual([hex(tx)]);
    expect(proposals[0]).not.toHaveProperty("xdr");
  });

  it("returns one proposal with its envelope", async () => {
    const alex = await signIn(t.alex);
    const jordan = await signIn(t.jordan);
    const tx = proposal();
    const xdr = signed(tx, t.alex);
    await postProposal(alex.token, xdr);

    const response = await get(jordan.token, `/proposals/${hex(tx)}`);
    expect(response.status).toBe(200);
    const { proposal: detail } = await response.json<{ proposal: ApiProposalDetail }>();
    expect(detail.xdr).toBe(xdr);
    expect(detail.status).toBe("pending");
  });

  it("hides proposals from keys that aren't signers of the vault", async () => {
    const alex = await signIn(t.alex);
    const taylor = await signIn(t.taylor);
    const tx = proposal();
    await postProposal(alex.token, signed(tx, t.alex));

    expect((await get(taylor.token, `/vaults/${t.vault}/proposals`)).status).toBe(403);
    expect((await get(taylor.token, `/proposals/${hex(tx)}`)).status).toBe(404);
    expect((await get(taylor.token, `/proposals/${"0".repeat(64)}`)).status).toBe(404);
    expect((await get(alex.token, "/vaults/not-an-address/proposals")).status).toBe(400);
  });

  it("requires sign-in", async () => {
    expect((await call(`/vaults/${t.vault}/proposals`)).status).toBe(401);
    expect((await call(`/proposals/${"0".repeat(64)}`)).status).toBe(401);
  });
});
