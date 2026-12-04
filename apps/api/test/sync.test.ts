import { TESTNET, type ApiProposal } from "@cosignly/shared";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk/base";
import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { checkReceipts } from "../src/push";
import { syncDeps, syncProposal, watchProposal } from "../src/sync";
import { team, useFakeNetwork, vaultAccount } from "./fake-network";
import { call, signIn } from "./helpers";

const net = useFakeNetwork();
let t: ReturnType<typeof team>;
let tokens: Record<"alex" | "sam" | "jordan", string>;

const pushToken = (name: string) => `ExponentPushToken[${name}${crypto.randomUUID().slice(0, 8)}]`;
const devices: Record<string, string> = {};

beforeEach(async () => {
  t = team();
  net.accounts.set(
    t.vault,
    vaultAccount(t.vault, [
      { key: t.alex.publicKey(), weight: 1 },
      { key: t.sam.publicKey(), weight: 1 },
      { key: t.jordan.publicKey(), weight: 1 },
    ]),
  );
  tokens = {
    alex: (await signIn(t.alex)).token,
    sam: (await signIn(t.sam)).token,
    jordan: (await signIn(t.jordan)).token,
  };
  // Alex and Sam have the app with notifications on; Jordan signs with another wallet.
  for (const name of ["alex", "sam"] as const) {
    devices[name] = pushToken(name);
    await call("/devices", {
      method: "PUT",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokens[name]}` },
      body: JSON.stringify({
        pushToken: devices[name],
        platform: name === "alex" ? "ios" : "android",
      }),
    });
  }
});

function payment(sequence = "1000"): Transaction {
  return new TransactionBuilder(new Account(t.vault, sequence), {
    fee: "1000",
    networkPassphrase: TESTNET.passphrase,
  })
    .addOperation(
      Operation.payment({
        destination: Keypair.random().publicKey(),
        asset: Asset.native(),
        amount: "25",
      }),
    )
    .setTimebounds(0, Math.floor(Date.now() / 1000) + 7 * 24 * 3600)
    .build();
}

const hex = (tx: Transaction) =>
  Array.from(tx.hash(), (b) => b.toString(16).padStart(2, "0")).join("");

/** Alex proposes; returns the hash. */
async function propose(): Promise<string> {
  const tx = payment();
  tx.sign(t.alex);
  const response = await call("/proposals", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${tokens.alex}` },
    body: JSON.stringify({ xdr: tx.toXDR() }),
  });
  expect(response.status).toBe(201);
  const hash = hex(tx);
  net.refractor.set(hash, { status: "pending" });
  await vi.waitFor(() => expect(net.pushes.length).toBeGreaterThan(0));
  net.pushes.length = 0;
  return hash;
}

/** The proposal got its approvals and Stellar applied it. */
function execute(hash: string, successful = true): void {
  net.refractor.set(hash, { status: successful ? "processed" : "failed" });
  net.ledger.set(hash, { successful });
  const account = net.accounts.get(t.vault);
  if (account) net.accounts.set(t.vault, { ...account, sequence: "1001" });
}

async function statusOf(hash: string): Promise<string | undefined> {
  const row = await env.DB.prepare("SELECT status FROM proposals WHERE tx_hash = ?")
    .bind(hash)
    .first<{ status: string }>();
  return row?.status;
}

describe("approval needed", () => {
  it("notifies the other signers' devices, not the proposer", async () => {
    const tx = payment();
    tx.sign(t.alex);
    await call("/proposals", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokens.alex}` },
      body: JSON.stringify({ xdr: tx.toXDR() }),
    });
    await vi.waitFor(() => expect(net.pushes).toHaveLength(1));

    const [message] = net.pushes;
    expect(message?.to).toBe(devices.sam);
    expect(message?.title).toBe("Approval needed");
    expect(message?.body).toMatch(/^Send 25 XLM to G[A-Z2-7]{3}…[A-Z2-7]{4}$/);
    expect(message?.data).toEqual({
      kind: "approval_needed",
      hash: hex(tx),
      url: `cosignly://proposal/${hex(tx)}`,
    });
    // Nothing sensitive or bulky in the payload.
    expect(JSON.stringify(message)).not.toContain(tx.toXDR());
  });

  it("removes a token Expo says is no longer registered", async () => {
    net.ticketFor = () => ({ status: "error", details: { error: "DeviceNotRegistered" } });
    const tx = payment();
    tx.sign(t.alex);
    await call("/proposals", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokens.alex}` },
      body: JSON.stringify({ xdr: tx.toXDR() }),
    });
    await vi.waitFor(async () => {
      const row = await env.DB.prepare("SELECT 1 FROM devices WHERE expo_push_token = ?")
        .bind(devices.sam)
        .first();
      expect(row).toBeNull();
    });
  });
});

describe("syncing a proposal", () => {
  it("moves pending → submitted when the coordinator has enough approvals", async () => {
    const hash = await propose();
    net.refractor.set(hash, { status: "ready" });
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("submitted");
    expect(net.pushes).toHaveLength(0);
  });

  it("marks it executed only once Stellar has it, and tells every signer's device", async () => {
    const hash = await propose();
    net.refractor.set(hash, { status: "processed" });
    // Refractor says processed, but Horizon doesn't have it yet.
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("submitted");

    execute(hash);
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("executed");
    expect(net.pushes.map((p) => p.to).sort()).toEqual([devices.alex, devices.sam].sort());
    expect(net.pushes[0]).toMatchObject({
      title: "Payment sent",
      data: { kind: "executed", hash },
    });
  });

  it("sends Payment sent once even when two syncs race", async () => {
    const hash = await propose();
    execute(hash);
    const results = await Promise.all([
      syncProposal(env, hash, syncDeps(env)),
      syncProposal(env, hash, syncDeps(env)),
    ]);
    expect(results).toEqual(["executed", "executed"]);
    expect(net.pushes).toHaveLength(2); // Alex's and Sam's device, once each
  });

  it("records failures with the coordinator's reason", async () => {
    const hash = await propose();
    net.refractor.set(hash, { status: "failed", error: "Tx error: txInsufficientFee" });
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("failed");
    const row = await env.DB.prepare("SELECT error FROM proposals WHERE tx_hash = ?")
      .bind(hash)
      .first<{ error: string }>();
    expect(row?.error).toBe("Tx error: txInsufficientFee");
    expect(net.pushes.map((p) => p.to).sort()).toEqual([devices.alex, devices.sam].sort());
    expect(net.pushes[0]).toMatchObject({
      title: "Payment failed",
      data: { kind: "failed", hash },
    });
  });

  it("marks it failed when Stellar applied it but the payment failed", async () => {
    const hash = await propose();
    execute(hash, false);
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("failed");
  });

  it("marks it stale when another transaction used its sequence number", async () => {
    const hash = await propose();
    const account = net.accounts.get(t.vault);
    if (account) net.accounts.set(t.vault, { ...account, sequence: "1001" });
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("stale");
    expect(net.pushes.map((p) => p.to).sort()).toEqual([devices.alex, devices.sam].sort());
    expect(net.pushes[0]).toMatchObject({
      title: "Proposal can't be sent",
      body: expect.stringMatching(/^Send 25 XLM to /),
      data: { kind: "stale", hash, url: `cosignly://proposal/${hash}` },
    });
  });

  it("marks it expired after its max time", async () => {
    const hash = await propose();
    await env.DB.prepare("UPDATE proposals SET expires_at = 1 WHERE tx_hash = ?").bind(hash).run();
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("expired");
    expect(net.pushes).toHaveLength(2);
    expect(net.pushes[0]).toMatchObject({ title: "Proposal expired", data: { kind: "expired" } });
  });

  it("sends nothing while it is still collecting approvals", async () => {
    const hash = await propose();
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("pending");
    expect(net.pushes).toHaveLength(0);
  });

  it("leaves closed proposals alone", async () => {
    const hash = await propose();
    execute(hash);
    await syncProposal(env, hash, syncDeps(env));
    net.pushes.length = 0;
    const account = net.accounts.get(t.vault);
    if (account) net.accounts.set(t.vault, { ...account, sequence: "1005" });
    net.ledger.delete(hash);
    expect(await syncProposal(env, hash, syncDeps(env))).toBe("executed");
    expect(net.pushes).toHaveLength(0);
  });

  it("keeps watching after the last approval until Stellar has it", async () => {
    const hash = await propose();
    net.refractor.set(hash, { status: "processing" });
    const watching = watchProposal(env, hash, 5, 20);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(await statusOf(hash)).toBe("submitted");
    execute(hash);
    await watching;
    expect(await statusOf(hash)).toBe("executed");
    expect(net.pushes.some((p) => p.data.kind === "executed")).toBe(true);
  });
});

describe("POST /proposals/:hash/sync", () => {
  it("syncs right away for a vault signer", async () => {
    const hash = await propose();
    execute(hash);
    const response = await call(`/proposals/${hash}/sync`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokens.sam}` },
    });
    expect(response.status).toBe(200);
    const { proposal } = await response.json<{ proposal: ApiProposal }>();
    expect(proposal.status).toBe("executed");
  });

  it("is only for the vault's signers", async () => {
    const hash = await propose();
    const outsider = await signIn(t.taylor);
    const response = await call(`/proposals/${hash}/sync`, {
      method: "POST",
      headers: { authorization: `Bearer ${outsider.token}` },
    });
    expect(response.status).toBe(404);
  });
});

describe("POST /refractor/callback", () => {
  it("always answers 200, whatever the body", async () => {
    for (const body of ["not json", JSON.stringify({}), JSON.stringify({ hash: "zz" })]) {
      const response = await call("/refractor/callback", { method: "POST", body });
      expect(response.status).toBe(200);
    }
    const unknown = await call("/refractor/callback", {
      method: "POST",
      body: JSON.stringify({ hash: "ab".repeat(32), tx: "AAAA", network: "testnet" }),
    });
    expect(unknown.status).toBe(200);
  });

  it("triggers a sync of a known proposal (it doesn't trust the body)", async () => {
    const hash = await propose();
    execute(hash);
    const response = await call("/refractor/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hash, tx: "forged", network: "testnet" }),
    });
    expect(response.status).toBe(200);
    await vi.waitFor(async () => expect(await statusOf(hash)).toBe("executed"));
  });
});

describe("cron", () => {
  it("syncs open proposals and leaves the rest", async () => {
    const hash = await propose();
    execute(hash);
    const controller = createScheduledController({ scheduledTime: Date.now(), cron: "* * * * *" });
    await worker.scheduled(controller, env);
    expect(await statusOf(hash)).toBe("executed");
    expect(net.pushes.filter((p) => p.data.hash === hash)).toHaveLength(2);

    await worker.scheduled(controller, env);
    expect(net.pushes.filter((p) => p.data.hash === hash)).toHaveLength(2);
  });
});

describe("push receipts", () => {
  it("removes tokens Expo reports as not registered and clears checked tickets", async () => {
    const now = Math.floor(Date.now() / 1000);
    const insert = (id: string, token: string, age: number) =>
      env.DB.prepare("INSERT INTO push_tickets (id, expo_push_token, created_at) VALUES (?, ?, ?)")
        .bind(id, token, now - age)
        .run();
    await insert("gone", devices.sam ?? "", 20 * 60);
    await insert("fine", devices.alex ?? "", 20 * 60);
    await insert("not-yet", devices.alex ?? "", 20 * 60);
    await insert("too-new", devices.alex ?? "", 60);
    await insert("ancient", devices.alex ?? "", 25 * 3600);
    net.receipts.set("gone", { status: "error", details: { error: "DeviceNotRegistered" } });
    net.receipts.set("fine", { status: "ok" });

    await checkReceipts(env, now);

    const tickets = await env.DB.prepare(
      "SELECT id FROM push_tickets WHERE id IN ('gone', 'fine', 'not-yet', 'too-new', 'ancient') ORDER BY id",
    ).all<{ id: string }>();
    expect(tickets.results.map((r) => r.id)).toEqual(["not-yet", "too-new"]);
    const sam = await env.DB.prepare("SELECT 1 FROM devices WHERE expo_push_token = ?")
      .bind(devices.sam)
      .first();
    const alex = await env.DB.prepare("SELECT 1 FROM devices WHERE expo_push_token = ?")
      .bind(devices.alex)
      .first();
    expect(sam).toBeNull();
    expect(alex).not.toBeNull();
  });
});
