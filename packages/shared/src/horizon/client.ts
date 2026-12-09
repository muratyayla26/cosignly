import { StrKey } from "@stellar/stellar-sdk/base";

import type { AssetRef } from "../assets";
import type { NetworkConfig } from "../network";
import type { Thresholds, Vault, VaultSigner } from "../vault/types";
import { describeOperation, type VaultActivity } from "./activity";
import type {
  HorizonAccount,
  HorizonBalance,
  HorizonOperation,
  HorizonPage,
  HorizonProblem,
  HorizonRoot,
  HorizonSigner,
} from "./types";

/** An account balance in Cosignly's terms. Amounts stay strings (7 decimals) to avoid float errors. */
export interface Balance {
  asset: AssetRef;
  balance: string;
  /** Trustline limit; absent for XLM. */
  limit?: string;
  /** Amount locked in open offers (cannot be sent). */
  sellingLiabilities?: string;
}

/** A Horizon account normalized for Cosignly. */
export interface AccountInfo {
  id: string;
  sequence: string;
  /** Signers, trustlines and other entries; each raises the minimum XLM balance. */
  subentryCount: number;
  /** Reserves this account pays for others / others pay for it (sponsorship). */
  numSponsoring: number;
  numSponsored: number;
  thresholds: Thresholds;
  /** Weight of the account's own key (0 = turned off). */
  masterWeight: number;
  /** Ed25519 signers other than the account's own key, with weight > 0. */
  signers: VaultSigner[];
  /** Signers Cosignly cannot use (hash-x, pre-authorized transactions, signed payloads). */
  otherSigners: HorizonSigner[];
  balances: Balance[];
}

export class HorizonError extends Error {
  readonly status: number;
  readonly problem: HorizonProblem | undefined;

  constructor(status: number, problem?: HorizonProblem) {
    super(problem?.detail ?? problem?.title ?? `Horizon request failed with status ${status}`);
    this.name = "HorizonError";
    this.status = status;
    this.problem = problem;
  }
}

/**
 * A transaction Horizon rejected. `resultCodes` are Horizon's codes, e.g.
 * `{ transaction: "tx_failed", operations: ["op_success", "op_low_reserve"] }`.
 */
export class TransactionSubmitError extends HorizonError {
  readonly resultCodes: { transaction?: string; operations?: string[] };

  constructor(status: number, problem?: HorizonProblem) {
    super(status, problem);
    this.name = "TransactionSubmitError";
    const codes = (problem?.extras?.result_codes ?? {}) as {
      transaction?: string;
      operations?: string[];
    };
    this.resultCodes = codes;
  }
}

export interface SubmittedTransaction {
  hash: string;
  ledger: number;
}

export interface HorizonClientOptions {
  network: NetworkConfig;
  /** Defaults to the global `fetch` (React Native, Workers, Node 18+). */
  fetch?: typeof fetch;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface FindBySignerOptions extends RequestOptions {
  /** Page size, 1-200. */
  limit?: number;
  /** Safety cap on pages followed. */
  maxPages?: number;
}

/** Reachability and freshness of the Horizon server, for the app's network indicator. */
export interface NetworkStatus {
  /** Horizon answered and serves the expected network. */
  ok: boolean;
  /** `false` when Horizon serves a different network than configured (misconfiguration). */
  passphraseMatches: boolean;
  latestLedger: number;
  /** When the latest ledger closed, per Horizon. */
  latestLedgerClosedAt: Date;
  protocolVersion: number;
}

export interface HorizonClient {
  /** Checks that Horizon is reachable and on the configured network. Throws on network errors. */
  getNetworkStatus(options?: RequestOptions): Promise<NetworkStatus>;
  /** Loads an account, or returns `null` if it does not exist (not funded yet, or removed by a testnet reset). */
  getAccount(accountId: string, options?: RequestOptions): Promise<AccountInfo | null>;
  /** All accounts that list `signer` as a signer with weight > 0. */
  findAccountsBySigner(signer: string, options?: FindBySignerOptions): Promise<AccountInfo[]>;
  /** Vaults the signer key can approve for: accounts that list it, excluding the key's own account. */
  discoverVaults(signer: string, options?: FindBySignerOptions): Promise<Vault[]>;
  /** Latest successful operations on an account, newest first, in plain language. `[]` if the account does not exist. */
  getActivity(accountId: string, options?: ActivityOptions): Promise<VaultActivity[]>;
  /**
   * One page of an account's history, newest first. Pass the returned `cursor`
   * to get the next (older) page; it is absent on the last page. An empty page
   * if the account does not exist.
   */
  getActivityPage(accountId: string, options?: ActivityPageOptions): Promise<ActivityPage>;
  /**
   * Submits a signed transaction envelope (base64 XDR) and waits until it is in
   * a ledger. Throws `TransactionSubmitError` with Horizon's result codes if it
   * is rejected. Resubmitting an already applied transaction returns the same
   * result, so retrying after a network error is safe.
   */
  submitTransaction(xdr: string, options?: RequestOptions): Promise<SubmittedTransaction>;
  /**
   * A transaction that is in a ledger, by hash, or `null` if Horizon doesn't
   * have it. `successful` is false when it was applied but its operations failed
   * (the fee was still charged and the sequence number used).
   */
  getTransaction(hash: string, options?: RequestOptions): Promise<LedgerTransaction | null>;
}

export interface LedgerTransaction {
  hash: string;
  successful: boolean;
  ledger: number;
}

export interface ActivityOptions extends RequestOptions {
  /** How many operations, 1-200. Default 10. */
  limit?: number;
}

export interface ActivityPageOptions extends ActivityOptions {
  /** Where the previous page ended (`ActivityPage.cursor`). Omit for the newest page. */
  cursor?: string;
}

export interface ActivityPage {
  items: VaultActivity[];
  /** Pass as `cursor` for the next, older page. Absent when there is nothing older. */
  cursor?: string;
}

const MAX_PAGE_SIZE = 200;

export function createHorizonClient({
  network,
  fetch: fetchFn,
}: HorizonClientOptions): HorizonClient {
  const doFetch = fetchFn ?? globalThis.fetch.bind(globalThis);
  const base = network.horizonUrl.replace(/\/+$/, "");

  async function getJson<T>(url: string, options?: RequestOptions): Promise<T> {
    const response = await doFetch(url, {
      headers: { Accept: "application/json" },
      ...(options?.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) {
      throw new HorizonError(response.status, await readProblem(response));
    }
    return (await response.json()) as T;
  }

  async function getNetworkStatus(options?: RequestOptions): Promise<NetworkStatus> {
    const root = await getJson<HorizonRoot>(`${base}/`, options);
    const passphraseMatches = root.network_passphrase === network.passphrase;
    return {
      ok: passphraseMatches,
      passphraseMatches,
      latestLedger: root.history_latest_ledger,
      latestLedgerClosedAt: new Date(root.history_latest_ledger_closed_at),
      protocolVersion: root.current_protocol_version,
    };
  }

  async function getAccount(accountId: string, options?: RequestOptions) {
    assertPublicKey(accountId);
    try {
      return toAccountInfo(await getJson<HorizonAccount>(`${base}/accounts/${accountId}`, options));
    } catch (e) {
      if (e instanceof HorizonError && e.status === 404) return null;
      throw e;
    }
  }

  async function findAccountsBySigner(signer: string, options: FindBySignerOptions = {}) {
    assertPublicKey(signer);
    const limit = Math.min(Math.max(options.limit ?? MAX_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const maxPages = options.maxPages ?? 5;
    const accounts: AccountInfo[] = [];

    let url: string | undefined =
      `${base}/accounts?signer=${encodeURIComponent(signer)}&limit=${limit}&order=asc`;
    for (let page = 0; url && page < maxPages; page++) {
      const body: HorizonPage<HorizonAccount> = await getJson(url, options);
      const records = body._embedded.records;
      accounts.push(...records.map(toAccountInfo));
      // Horizon always returns a `next` link, even on the last page.
      url = records.length < limit ? undefined : body._links.next?.href;
    }
    return accounts;
  }

  async function discoverVaults(signer: string, options?: FindBySignerOptions) {
    const accounts = await findAccountsBySigner(signer, options);
    return accounts.filter((a) => a.id !== signer).map(toVault);
  }

  async function getActivityPage(
    accountId: string,
    options: ActivityPageOptions = {},
  ): Promise<ActivityPage> {
    assertPublicKey(accountId);
    const limit = Math.min(Math.max(options.limit ?? 10, 1), MAX_PAGE_SIZE);
    const cursor = options.cursor ? `&cursor=${encodeURIComponent(options.cursor)}` : "";
    try {
      const body = await getJson<HorizonPage<HorizonOperation>>(
        `${base}/accounts/${accountId}/operations?order=desc&limit=${limit}${cursor}`,
        options,
      );
      const records = body._embedded.records;
      const items = records.map((op) => describeOperation(accountId, op));
      // Horizon always returns a `next` link, even on the last page.
      const last = records.at(-1);
      return records.length < limit || !last ? { items } : { items, cursor: last.paging_token };
    } catch (e) {
      if (e instanceof HorizonError && e.status === 404) return { items: [] };
      throw e;
    }
  }

  async function getActivity(accountId: string, options: ActivityOptions = {}) {
    return (await getActivityPage(accountId, options)).items;
  }

  async function submitTransaction(xdr: string, options?: RequestOptions) {
    const response = await doFetch(`${base}/transactions`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: `tx=${encodeURIComponent(xdr)}`,
      ...(options?.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) {
      throw new TransactionSubmitError(response.status, await readProblem(response));
    }
    const body = (await response.json()) as { hash: string; ledger: number };
    return { hash: body.hash, ledger: body.ledger };
  }

  async function getTransaction(hash: string, options?: RequestOptions) {
    if (!/^[0-9a-f]{64}$/i.test(hash)) throw new TypeError("Not a transaction hash.");
    try {
      const body = await getJson<LedgerTransaction>(
        `${base}/transactions/${hash.toLowerCase()}`,
        options,
      );
      return { hash: body.hash, successful: body.successful, ledger: body.ledger };
    } catch (e) {
      if (e instanceof HorizonError && e.status === 404) return null;
      throw e;
    }
  }

  return {
    getNetworkStatus,
    getTransaction,
    getAccount,
    findAccountsBySigner,
    discoverVaults,
    getActivity,
    getActivityPage,
    submitTransaction,
  };
}

export function toAccountInfo(raw: HorizonAccount): AccountInfo {
  const master = raw.signers.find((s) => s.key === raw.id);
  const others = raw.signers.filter((s) => s.key !== raw.id);
  return {
    id: raw.id,
    sequence: raw.sequence,
    subentryCount: raw.subentry_count,
    numSponsoring: raw.num_sponsoring ?? 0,
    numSponsored: raw.num_sponsored ?? 0,
    thresholds: {
      low: raw.thresholds.low_threshold,
      medium: raw.thresholds.med_threshold,
      high: raw.thresholds.high_threshold,
    },
    masterWeight: master?.weight ?? 0,
    signers: others
      .filter((s) => s.type === "ed25519_public_key" && s.weight > 0)
      .map((s) => ({ key: s.key, weight: s.weight })),
    otherSigners: others.filter((s) => s.type !== "ed25519_public_key"),
    balances: raw.balances.flatMap(toBalance),
  };
}

export function toVault(account: AccountInfo): Vault {
  return {
    kind: "classic",
    accountId: account.id,
    signers: account.signers,
    thresholds: account.thresholds,
    masterWeight: account.masterWeight,
  };
}

function toBalance(raw: HorizonBalance): Balance[] {
  const liabilities =
    raw.selling_liabilities !== undefined ? { sellingLiabilities: raw.selling_liabilities } : {};
  if (raw.asset_type === "native") {
    return [{ asset: { type: "native" }, balance: raw.balance, ...liabilities }];
  }
  if (raw.asset_type === "liquidity_pool_shares" || !raw.asset_code || !raw.asset_issuer) return [];
  return [
    {
      asset: { type: "credit", code: raw.asset_code, issuer: raw.asset_issuer },
      balance: raw.balance,
      ...(raw.limit !== undefined ? { limit: raw.limit } : {}),
      ...liabilities,
    },
  ];
}

function assertPublicKey(key: string): void {
  if (!StrKey.isValidEd25519PublicKey(key)) {
    throw new TypeError("Not a valid Stellar public key (expected G...).");
  }
}

async function readProblem(response: Response): Promise<HorizonProblem | undefined> {
  try {
    return (await response.json()) as HorizonProblem;
  } catch {
    return undefined;
  }
}
