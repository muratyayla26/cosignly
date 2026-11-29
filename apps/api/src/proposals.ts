import {
  OPEN_PROPOSAL_STATUSES,
  decodeTransaction,
  getNetworkConfig,
  getUsdc,
  type AccountInfo,
  type ApiProposal,
  type ApiProposalDetail,
  type ApiProposalRejection,
  type ApiProposalStatus,
  type HorizonClient,
} from "@cosignly/shared";
import { StrKey } from "@stellar/stellar-sdk/base";

import { nowSeconds, type Session } from "./auth";
import { ApiError, readJsonObject, requireString, type ErrorCode } from "./http";
import { log, short } from "./log";
import { notifySigners } from "./push";
import { signedBy } from "./signatures";
import { horizonFor, readAccount, requireVaultSigner } from "./vaults";

/**
 * Proposal index. The app uploads a proposal to the coordinator (Refractor)
 * and registers it here, so the other signers can find it and get notified.
 * Every proposal is checked against Horizon: the source is a vault, the caller
 * is one of its signers and has signed the envelope, and the sequence number
 * is the vault's next one. One open proposal per vault (v1).
 */

export interface ProposalRow {
  tx_hash: string;
  vault_id: string;
  proposer: string;
  sequence: string;
  xdr: string;
  summary_json: string;
  status: ApiProposalStatus;
  expires_at: number;
  created_at: number;
  updated_at: number;
  error: string | null;
  checked_at: number | null;
}

interface ProposalSummary {
  title: string;
  operations: { kind: string; text: string }[];
}

const OPEN_SQL = OPEN_PROPOSAL_STATUSES.map((s) => `'${s}'`).join(", ");
const LIST_LIMIT = 20;

function reject(
  status: number,
  code: ErrorCode,
  reason: ApiProposalRejection,
  message: string,
  extra: Record<string, unknown> = {},
): never {
  throw new ApiError(status, code, message, { reason, ...extra });
}

export function toApiProposal(row: ProposalRow): ApiProposal {
  const summary = JSON.parse(row.summary_json) as ProposalSummary;
  return {
    hash: row.tx_hash,
    vaultId: row.vault_id,
    proposer: row.proposer,
    status: row.status,
    title: summary.title,
    sequence: row.sequence,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.error ? { error: row.error } : {}),
  };
}

function toApiProposalDetail(row: ProposalRow): ApiProposalDetail {
  return { ...toApiProposal(row), xdr: row.xdr };
}

export async function findByHash(env: Env, hash: string): Promise<ProposalRow | null> {
  return env.DB.prepare("SELECT * FROM proposals WHERE tx_hash = ?")
    .bind(hash)
    .first<ProposalRow>();
}

/**
 * Whether an open proposal is really still open. If the vault's sequence has
 * reached it, it was either applied (look it up by hash) or another transaction
 * went first (stale). Otherwise it may have expired. `null` = still open.
 * W3.3's cron runs the same check for every open proposal.
 */
export async function settledStatus(
  row: Pick<ProposalRow, "tx_hash" | "sequence" | "expires_at">,
  account: Pick<AccountInfo, "sequence">,
  horizon: Pick<HorizonClient, "getTransaction">,
  now: number,
): Promise<ApiProposalStatus | null> {
  if (BigInt(account.sequence) >= BigInt(row.sequence)) {
    const onLedger = await horizon.getTransaction(row.tx_hash);
    if (onLedger === null) return "stale";
    return onLedger.successful ? "executed" : "failed";
  }
  return row.expires_at <= now ? "expired" : null;
}

async function setStatus(env: Env, hash: string, status: ApiProposalStatus): Promise<void> {
  await env.DB.prepare("UPDATE proposals SET status = ?, updated_at = ? WHERE tx_hash = ?")
    .bind(status, nowSeconds(), hash)
    .run();
  log("proposal.status", { hash: short(hash), status });
}

/** `POST /proposals` — `{ xdr }`, signed by the caller. 201 when indexed, 200 if already indexed. */
export async function createProposal(
  request: Request,
  env: Env,
  session: Session,
  ctx: Pick<ExecutionContext, "waitUntil">,
  horizon: HorizonClient = horizonFor(env),
): Promise<{ status: 200 | 201; proposal: ApiProposal }> {
  const xdr = requireString(await readJsonObject(request), "xdr");
  const network = getNetworkConfig(env.STELLAR_NETWORK);
  const now = nowSeconds();

  const decoded = decodeTransaction(xdr, { network, usdc: getUsdc(network.id) });
  if (!decoded.ok) {
    if (decoded.error === "fee-bump") {
      reject(400, "bad_request", "fee_bump", "Fee-bump transactions aren't supported.");
    }
    reject(400, "bad_request", "invalid_transaction", "This isn't a valid Stellar transaction.");
  }
  const tx = decoded.tx;

  if (tx.operations.some((op) => op.kind === "unknown")) {
    reject(
      400,
      "bad_request",
      "unsupported_operation",
      "This transaction has an action Cosignly can't describe.",
    );
  }
  if (tx.validUntil === undefined) {
    reject(400, "bad_request", "no_expiry", "Proposals need an expiry time.");
  }
  const expiresAt = Math.floor(tx.validUntil.getTime() / 1000);
  if (expiresAt <= now) reject(400, "bad_request", "expired", "This proposal has already expired.");

  if (!StrKey.isValidEd25519PublicKey(tx.source)) {
    reject(400, "bad_request", "not_a_vault", "The transaction's account isn't a vault.");
  }
  const signed = await signedBy(xdr, network, [session.signer]);
  if (signed.length === 0) {
    reject(
      400,
      "bad_request",
      "not_signed_by_proposer",
      "The transaction must carry your signature.",
    );
  }

  const { vault, account } = await requireVaultSigner(env, horizon, tx.source, session.signer);

  const existing = await findByHash(env, tx.hash);
  if (existing !== null) return { status: 200, proposal: toApiProposal(existing) };

  const next = BigInt(account.sequence) + 1n;
  if (BigInt(tx.sequence) < next) {
    reject(
      409,
      "conflict",
      "stale",
      "Another transaction from this vault went first. Propose again.",
    );
  }
  if (BigInt(tx.sequence) > next) {
    reject(
      400,
      "bad_request",
      "bad_sequence",
      "The transaction isn't built on the vault's latest state.",
    );
  }

  const open = await env.DB.prepare(
    `SELECT * FROM proposals WHERE vault_id = ? AND status IN (${OPEN_SQL})`,
  )
    .bind(vault.accountId)
    .first<ProposalRow>();
  if (open !== null) {
    const settled = await settledStatus(open, account, horizon, now);
    if (settled === null) {
      reject(
        409,
        "conflict",
        "proposal_open",
        "This vault already has a proposal waiting for approval.",
        {
          hash: open.tx_hash,
        },
      );
    }
    await setStatus(env, open.tx_hash, settled);
  }

  const summary: ProposalSummary = {
    title: tx.title,
    operations: tx.operations.map((op) => ({ kind: op.kind, text: op.text })),
  };
  try {
    await env.DB.prepare(
      `INSERT INTO proposals
         (tx_hash, vault_id, proposer, sequence, xdr, summary_json, status, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    )
      .bind(
        tx.hash,
        vault.accountId,
        session.signer,
        tx.sequence,
        xdr,
        JSON.stringify(summary),
        expiresAt,
        now,
        now,
      )
      .run();
  } catch (error) {
    // Another signer's proposal for the same vault was indexed in the meantime.
    if (String(error).includes("UNIQUE")) {
      const winner = await findByHash(env, tx.hash);
      if (winner !== null) return { status: 200, proposal: toApiProposal(winner) };
      reject(
        409,
        "conflict",
        "proposal_open",
        "This vault already has a proposal waiting for approval.",
      );
    }
    throw error;
  }

  log("proposal.indexed", {
    hash: short(tx.hash),
    vault: short(vault.accountId),
    proposer: short(session.signer),
  });
  ctx.waitUntil(notifyApprovalNeeded(env, xdr, tx.hash, tx.title, vault.signers));
  const created = await findByHash(env, tx.hash);
  if (created === null) throw new Error("Proposal insert returned no row.");
  return { status: 201, proposal: toApiProposal(created) };
}

/** "Approval needed" to every vault signer whose signature isn't on the envelope yet. */
async function notifyApprovalNeeded(
  env: Env,
  xdr: string,
  hash: string,
  title: string,
  signers: readonly { key: string; weight: number }[],
): Promise<void> {
  const network = getNetworkConfig(env.STELLAR_NETWORK);
  const keys = signers.filter((s) => s.weight > 0).map((s) => s.key);
  const signed = new Set(await signedBy(xdr, network, keys));
  await notifySigners(
    env,
    keys.filter((key) => !signed.has(key)),
    { kind: "approval_needed", title: "Approval needed", body: title, hash },
  );
}

/** `GET /vaults/:id/proposals` — newest first, for the vault's signers. */
export async function listVaultProposals(
  env: Env,
  session: Session,
  vaultId: string,
  horizon: HorizonClient = horizonFor(env),
): Promise<{ proposals: ApiProposal[] }> {
  if (!StrKey.isValidEd25519PublicKey(vaultId)) {
    throw new ApiError(400, "bad_request", "Not a vault address.");
  }
  await requireVaultSigner(env, horizon, vaultId, session.signer);
  const rows = await env.DB.prepare(
    "SELECT * FROM proposals WHERE vault_id = ? ORDER BY created_at DESC, tx_hash LIMIT ?",
  )
    .bind(vaultId, LIST_LIMIT)
    .all<ProposalRow>();
  return { proposals: rows.results.map(toApiProposal) };
}

/** `GET /proposals/:hash` — the proposal with its envelope, for the vault's signers. */
export async function getProposal(
  env: Env,
  session: Session,
  hash: string,
  horizon: HorizonClient = horizonFor(env),
): Promise<ApiProposalDetail> {
  const row = /^[0-9a-f]{64}$/.test(hash) ? await findByHash(env, hash) : null;
  if (row === null) throw new ApiError(404, "not_found", "Proposal not found.");
  // A signer removed from the vault loses access; a 404 doesn't reveal that the proposal exists.
  const account = await readAccount(horizon, row.vault_id);
  if (!account?.signers.some((s) => s.key === session.signer && s.weight > 0)) {
    throw new ApiError(404, "not_found", "Proposal not found.");
  }
  return toApiProposalDetail(row);
}
