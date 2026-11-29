import {
  OPEN_PROPOSAL_STATUSES,
  RefractorError,
  createRefractorCoordinator,
  getNetworkConfig,
  toVault,
  type ApiProposalStatus,
  type HorizonClient,
  type SignatureCoordinator,
} from "@cosignly/shared";

import { nowSeconds } from "./auth";
import { log, short } from "./log";
import { settledStatus, type ProposalRow } from "./proposals";
import { notifySigners } from "./push";
import { horizonFor, saveVault } from "./vaults";

/**
 * Keeps the proposal index in step with Stellar and the coordinator.
 * Three triggers run the same `syncProposal()`, so any one of them catches what
 * the others missed:
 * - the cron, every minute, for the open proposals checked longest ago;
 * - `POST /proposals/:hash/sync`, called by the app right after it approves;
 * - `POST /refractor/callback`, if a proposal was uploaded with a callback URL
 *   (the app doesn't set one; see `docs/decisions/0006-...`).
 * Status changes are written with a compare-and-set, so a notification is sent
 * once even when two triggers race.
 */

export interface SyncDeps {
  horizon: HorizonClient;
  coordinator: SignatureCoordinator;
  now: number;
}

export function syncDeps(env: Env): SyncDeps {
  return { horizon: horizonFor(env), coordinator: createRefractorCoordinator(), now: nowSeconds() };
}

const OPEN = new Set<ApiProposalStatus>(OPEN_PROPOSAL_STATUSES);
/** Open proposals checked per cron run. Each costs up to 3 outbound requests (Free plan: 50 per run). */
export const CRON_BATCH = 10;

interface Evaluation {
  status: ApiProposalStatus;
  error?: string;
}

/** Where an open proposal stands now. Stellar decides first, then the coordinator. */
async function evaluate(env: Env, row: ProposalRow, deps: SyncDeps): Promise<Evaluation> {
  const account = await deps.horizon.getAccount(row.vault_id);
  if (account === null) {
    // The vault is gone (testnet reset). Nothing can be sent any more.
    return { status: row.expires_at <= deps.now ? "expired" : "stale" };
  }
  await saveVault(env, toVault(account));

  const settled = await settledStatus(row, account, deps.horizon, deps.now);
  if (settled !== null) return { status: settled };

  let coordinator;
  try {
    coordinator = await deps.coordinator.getStatus({
      network: getNetworkConfig(env.STELLAR_NETWORK).id,
      hash: row.tx_hash,
    });
  } catch (error) {
    if (error instanceof RefractorError && error.status === 404) return { status: row.status };
    throw error;
  }
  switch (coordinator.state) {
    case "ready":
    case "submitted":
      // Enough approvals. Executed is only claimed once Stellar has it (settledStatus).
      return { status: "submitted" };
    case "failed":
      return { status: "failed", error: coordinator.error ?? "Stellar rejected the transaction." };
    case "expired":
      return { status: "expired" };
    case "collecting":
      return { status: "pending" };
  }
}

/**
 * Brings one proposal up to date and sends the notification for its new status.
 * Returns the status after the sync. Never touches proposals that are already closed.
 */
export async function syncProposal(
  env: Env,
  hash: string,
  deps: SyncDeps,
): Promise<ApiProposalStatus | null> {
  const row = await env.DB.prepare("SELECT * FROM proposals WHERE tx_hash = ?")
    .bind(hash)
    .first<ProposalRow>();
  if (row === null) return null;
  if (!OPEN.has(row.status)) return row.status;

  const next = await evaluate(env, row, deps);
  if (next.status === row.status) {
    await env.DB.prepare("UPDATE proposals SET checked_at = ? WHERE tx_hash = ?")
      .bind(deps.now, hash)
      .run();
    return row.status;
  }

  const update = await env.DB.prepare(
    `UPDATE proposals SET status = ?, error = ?, updated_at = ?, checked_at = ?
     WHERE tx_hash = ? AND status = ?`,
  )
    .bind(next.status, next.error ?? null, deps.now, deps.now, hash, row.status)
    .run();
  if ((update.meta.changes ?? 0) === 0) {
    // Another trigger moved it first and sent the notification.
    const current = await env.DB.prepare("SELECT status FROM proposals WHERE tx_hash = ?")
      .bind(hash)
      .first<{ status: ApiProposalStatus }>();
    return current?.status ?? null;
  }

  log("proposal.status", { hash: short(hash), from: row.status, to: next.status });
  if (next.status === "executed") {
    const summary = JSON.parse(row.summary_json) as { title: string };
    await notifySigners(env, await vaultSigners(env, row.vault_id), {
      kind: "executed",
      title: "Payment sent",
      body: summary.title,
      hash,
    });
  }
  return next.status;
}

export async function vaultSigners(env: Env, vaultId: string): Promise<string[]> {
  const vault = await env.DB.prepare("SELECT signers_json FROM vaults WHERE account_id = ?")
    .bind(vaultId)
    .first<{ signers_json: string }>();
  if (vault === null) return [];
  const signers = JSON.parse(vault.signers_json) as { key: string; weight: number }[];
  return signers.filter((s) => s.weight > 0).map((s) => s.key);
}

/**
 * After the last approval the coordinator sends the transaction within seconds.
 * Keeps syncing (inside `waitUntil`) until the proposal closes or `seconds` pass,
 * so "Payment sent" arrives without waiting for the cron.
 */
export async function watchProposal(
  env: Env,
  hash: string,
  seconds = 24,
  intervalMs = 4000,
  depsFor: (env: Env) => SyncDeps = syncDeps,
): Promise<void> {
  const deadline = Date.now() + seconds * 1000;
  try {
    while (Date.now() < deadline) {
      const status = await syncProposal(env, hash, depsFor(env));
      if (status === null || !OPEN.has(status)) return;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  } catch (error) {
    log("sync.error", { hash: short(hash), message: String(error) });
  }
}

/** Cron: syncs the open proposals that were checked longest ago. */
export async function syncOpenProposals(
  env: Env,
  depsFor: (env: Env) => SyncDeps = syncDeps,
): Promise<{ checked: number; failed: number }> {
  const placeholders = OPEN_PROPOSAL_STATUSES.map(() => "?").join(", ");
  const rows = await env.DB.prepare(
    `SELECT tx_hash FROM proposals WHERE status IN (${placeholders})
     ORDER BY checked_at IS NOT NULL, checked_at LIMIT ?`,
  )
    .bind(...OPEN_PROPOSAL_STATUSES, CRON_BATCH)
    .all<{ tx_hash: string }>();
  let failed = 0;
  for (const { tx_hash: hash } of rows.results) {
    try {
      await syncProposal(env, hash, depsFor(env));
    } catch (error) {
      failed++;
      log("sync.error", { hash: short(hash), message: String(error) });
    }
  }
  return { checked: rows.results.length, failed };
}
