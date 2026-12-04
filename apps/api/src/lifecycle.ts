import type { ApiProposalStatus } from "@cosignly/shared";

import { log, short } from "./log";
import type { ProposalRow } from "./proposals";
import { notifySigners, type NotificationKind } from "./push";

/**
 * A proposal's lifecycle in the index (see `ApiProposalStatus`):
 *
 *   pending ──► submitted ──► executed
 *      │            │
 *      ├────────────┴──► failed    Stellar or the coordinator rejected it
 *      ├──► expired                its max time passed first
 *      └──► stale                  another transaction used its sequence number
 *
 * Every change goes through `moveProposal()`: a compare-and-set, so when two
 * triggers race only one of them wins and sends the notification.
 */

export interface StatusChange {
  status: ApiProposalStatus;
  /** The coordinator's reason, for `failed`. */
  error?: string;
}

/** What the vault's signers are told when a proposal closes. Open statuses notify nobody. */
const CLOSING_NOTICE: Partial<
  Record<ApiProposalStatus, { kind: NotificationKind; title: string }>
> = {
  executed: { kind: "executed", title: "Payment sent" },
  failed: { kind: "failed", title: "Payment failed" },
  expired: { kind: "expired", title: "Proposal expired" },
  stale: { kind: "stale", title: "Proposal can't be sent" },
};

/**
 * Moves a proposal from `row.status` to `next` and notifies the vault's signers
 * if it closed. Returns `false` if another trigger changed it first.
 */
export async function moveProposal(
  env: Env,
  row: Pick<ProposalRow, "tx_hash" | "vault_id" | "status" | "summary_json">,
  next: StatusChange,
  now: number,
): Promise<boolean> {
  const update = await env.DB.prepare(
    `UPDATE proposals SET status = ?, error = ?, updated_at = ?, checked_at = ?
     WHERE tx_hash = ? AND status = ?`,
  )
    .bind(next.status, next.error ?? null, now, now, row.tx_hash, row.status)
    .run();
  if ((update.meta.changes ?? 0) === 0) return false;

  log("proposal.status", { hash: short(row.tx_hash), from: row.status, to: next.status });
  const notice = CLOSING_NOTICE[next.status];
  if (notice) {
    const summary = JSON.parse(row.summary_json) as { title: string };
    await notifySigners(env, await vaultSigners(env, row.vault_id), {
      ...notice,
      body: summary.title,
      hash: row.tx_hash,
    });
  }
  return true;
}

/** The vault's signers (weight > 0) from the last copy read from Horizon. */
export async function vaultSigners(env: Env, vaultId: string): Promise<string[]> {
  const vault = await env.DB.prepare("SELECT signers_json FROM vaults WHERE account_id = ?")
    .bind(vaultId)
    .first<{ signers_json: string }>();
  if (vault === null) return [];
  const signers = JSON.parse(vault.signers_json) as { key: string; weight: number }[];
  return signers.filter((s) => s.weight > 0).map((s) => s.key);
}
