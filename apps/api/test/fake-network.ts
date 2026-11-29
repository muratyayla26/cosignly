import {
  REFRACTOR_API_URL,
  TESTNET,
  type HorizonAccount,
  type RefractorTx,
} from "@cosignly/shared";
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, vi } from "vitest";

/**
 * Stand-ins for Horizon testnet, Refractor and the Expo Push Service. The Worker
 * runs in the same isolate as the tests, so stubbing the global fetch intercepts
 * its outbound calls.
 */
export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: { kind: string; hash: string; url: string };
}

export type ExpoTicket =
  { status: "ok"; id: string } | { status: "error"; details: { error: string } };
export type ExpoReceipt = { status: "ok" } | { status: "error"; details: { error: string } };

export interface FakeNetwork {
  accounts: Map<string, HorizonAccount>;
  /** Transactions in a ledger, by hash. */
  ledger: Map<string, { successful: boolean }>;
  /** When true, every Horizon request fails like a network error. */
  down: boolean;
  /** Refractor records by hash (only the fields the Worker reads matter). */
  refractor: Map<string, Pick<RefractorTx, "status"> & Partial<RefractorTx>>;
  /** Every push message sent to Expo. */
  pushes: ExpoMessage[];
  /** Ticket Expo returns for a message (default: ok with a random id). */
  ticketFor: (message: ExpoMessage) => ExpoTicket;
  /** Receipts Expo has, by ticket id. */
  receipts: Map<string, ExpoReceipt>;
}

export function useFakeNetwork(): FakeNetwork {
  const fake: FakeNetwork = {
    accounts: new Map(),
    ledger: new Map(),
    down: false,
    refractor: new Map(),
    pushes: [],
    ticketFor: () => ({ status: "ok", id: crypto.randomUUID() }),
    receipts: new Map(),
  };

  beforeEach(() => {
    fake.accounts.clear();
    fake.ledger.clear();
    fake.down = false;
    fake.refractor.clear();
    fake.pushes.length = 0;
    fake.ticketFor = () => ({ status: "ok", id: crypto.randomUUID() });
    fake.receipts.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;

      if (url.href === "https://exp.host/--/api/v2/push/send") {
        const messages = body as ExpoMessage[];
        fake.pushes.push(...messages);
        return Response.json({ data: messages.map((m) => fake.ticketFor(m)) });
      }
      if (url.href === "https://exp.host/--/api/v2/push/getReceipts") {
        const { ids } = body as { ids: string[] };
        const data = Object.fromEntries(
          ids.flatMap((id) => (fake.receipts.has(id) ? [[id, fake.receipts.get(id)]] : [])),
        );
        return Response.json({ data });
      }
      if (url.origin === REFRACTOR_API_URL) {
        const hash = url.pathname.replace(/^\/tx\//, "");
        const record = fake.refractor.get(hash);
        if (!record) return Response.json({ error: "Not found", status: 404 }, { status: 404 });
        return Response.json({
          hash,
          network: "testnet",
          xdr: "",
          signatures: [],
          submit: true,
          minTime: 0,
          maxTime: null,
          ...record,
        });
      }
      if (url.origin !== TESTNET.horizonUrl) throw new Error(`Unexpected fetch: ${url.href}`);
      if (fake.down) throw new TypeError("Network connection lost.");

      const account = url.pathname.match(/^\/accounts\/(G[A-Z2-7]{55})$/);
      if (account) {
        const record = fake.accounts.get(account[1] ?? "");
        return record ? Response.json(record) : notFound();
      }
      const tx = url.pathname.match(/^\/transactions\/([0-9a-f]{64})$/);
      if (tx) {
        const hash = tx[1] ?? "";
        const record = fake.ledger.get(hash);
        return record ? Response.json({ hash, ledger: 1, ...record }) : notFound();
      }
      return notFound();
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  return fake;
}

function notFound(): Response {
  return Response.json({ status: 404, title: "Resource Missing" }, { status: 404 });
}

/** A Horizon account record: master key off, the given Ed25519 signers. */
export function vaultAccount(
  id: string,
  signers: { key: string; weight: number }[],
  sequence = "1000",
  thresholds = { low: 2, medium: 2, high: 2 },
): HorizonAccount {
  return {
    id,
    account_id: id,
    sequence,
    subentry_count: signers.length,
    thresholds: {
      low_threshold: thresholds.low,
      med_threshold: thresholds.medium,
      high_threshold: thresholds.high,
    },
    signers: [
      ...signers.map((s) => ({ ...s, type: "ed25519_public_key" })),
      { key: id, weight: 0, type: "ed25519_public_key" },
    ],
    balances: [{ asset_type: "native", balance: "100.0000000" }],
  };
}

export function team() {
  return {
    vault: Keypair.random().publicKey(),
    alex: Keypair.random(),
    sam: Keypair.random(),
    jordan: Keypair.random(),
    taylor: Keypair.random(),
  };
}
