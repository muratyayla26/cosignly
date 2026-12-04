import {
  RefractorError,
  reviewProposal,
  settleWithLedger,
  toVault,
  type AccountInfo,
  type ApprovalProgress,
  type CoordinatorStatus,
  type ProposalPhase,
  type SignatureCoordinator,
} from "@cosignly/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { listVaultProposals } from "@/api/proposals";
import type { ApiSession } from "@/api/session";
import { horizon, network } from "@/lib/stellar";

/**
 * The vault's current proposal. The Cosignly API indexes every signer's
 * proposals; this phone also keeps the last one it proposed per vault, so the
 * vault screen still shows it without a session or when the API is down.
 * Not secret: hashes and titles only.
 */
export const PROPOSALS_STORAGE_KEY = "cosignly.proposals";

export interface LocalProposal {
  vaultId: string;
  /** Transaction hash; the proposal's id on the coordinator. */
  hash: string;
  /** Plain-language title, e.g. "Send 25 XLM to GABC…WXYZ". */
  title: string;
  /** The transaction's sequence number. Once the vault's sequence reaches it, the proposal is used up. */
  sequence: string;
  createdAt: string;
  expiresAt?: string;
}

type Stored = Record<string, LocalProposal>;

async function loadAll(): Promise<Stored> {
  try {
    const raw = await AsyncStorage.getItem(PROPOSALS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

export async function loadLocalProposal(vaultId: string): Promise<LocalProposal | null> {
  return (await loadAll())[vaultId] ?? null;
}

export async function saveLocalProposal(proposal: LocalProposal): Promise<void> {
  const all = await loadAll();
  all[proposal.vaultId] = proposal;
  await AsyncStorage.setItem(PROPOSALS_STORAGE_KEY, JSON.stringify(all));
}

export async function removeLocalProposal(vaultId: string): Promise<void> {
  const rest = Object.fromEntries(Object.entries(await loadAll()).filter(([id]) => id !== vaultId));
  await AsyncStorage.setItem(PROPOSALS_STORAGE_KEY, JSON.stringify(rest));
}

const DISMISSED_STORAGE_KEY = "cosignly.proposals.dismissed";
/** Enough to cover every vault's last closed proposal. */
const MAX_DISMISSED = 50;

async function loadDismissed(): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(DISMISSED_STORAGE_KEY)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === "string") : [];
  } catch {
    return [];
  }
}

/** Hides a closed proposal from the vault screen on this phone. */
export async function dismissProposal(vaultId: string, hash: string): Promise<void> {
  const dismissed = [hash, ...(await loadDismissed()).filter((h) => h !== hash)];
  await AsyncStorage.setItem(
    DISMISSED_STORAGE_KEY,
    JSON.stringify(dismissed.slice(0, MAX_DISMISSED)),
  );
  if ((await loadLocalProposal(vaultId))?.hash === hash) await removeLocalProposal(vaultId);
}

/** The vault's latest proposal as the vault screen shows it. */
export interface VaultProposal {
  hash: string;
  /** Plain-language title, e.g. "Send 25 XLM to GABC…WXYZ". */
  title: string;
  /** Who proposed it (`G...`). */
  proposer: string;
  /** Where it stands now, from the coordinator and the ledger. */
  phase: ProposalPhase;
  progress: ApprovalProgress;
  expiresAt?: Date;
  /** Why it failed (coordinator), when `phase` is `failed`. */
  error?: string;
}

interface Candidate {
  hash: string;
  title: string;
  proposer: string;
  sequence: string;
  createdAtMs: number;
}

/**
 * The vault's latest proposal, from any signer (Cosignly API) or, without a
 * session or when the API can't be reached, the last one this phone proposed.
 * Its phase comes from the coordinator, corrected by the ledger, so it is
 * current even before the API's sync catches up. `null` when there is none,
 * when it was dismissed here, or when the coordinator no longer knows it.
 */
export async function loadVaultProposal(input: {
  account: AccountInfo;
  me: string;
  session: ApiSession | null;
  coordinator: SignatureCoordinator;
}): Promise<VaultProposal | null> {
  const { account, me, session, coordinator } = input;
  const candidates: Candidate[] = [];
  const local = await loadLocalProposal(account.id);
  if (local) {
    candidates.push({ ...local, proposer: me, createdAtMs: Date.parse(local.createdAt) || 0 });
  }
  if (session) {
    // Newest first. If the API is down, the phone's own proposal still shows.
    const [latest] = await listVaultProposals(session, account.id).catch(() => []);
    if (latest) candidates.push({ ...latest, createdAtMs: latest.createdAt * 1000 });
  }
  const latest = candidates.sort((a, b) => b.createdAtMs - a.createdAtMs)[0];
  if (!latest || (await loadDismissed()).includes(latest.hash)) return null;

  let status: CoordinatorStatus;
  try {
    status = await coordinator.getStatus({ network: network.id, hash: latest.hash });
  } catch (e) {
    if (e instanceof RefractorError && e.status === 404) {
      if (local?.hash === latest.hash) await removeLocalProposal(account.id);
      return null;
    }
    throw e;
  }
  // Refractor can lag a few seconds behind the ledger; don't mistake that for "stale".
  status = await settleWithLedger(status, account.sequence, latest.sequence, horizon);
  const review = reviewProposal({
    vault: toVault(account),
    vaultSequence: account.sequence,
    txSequence: latest.sequence,
    status,
    signer: me,
  });
  return {
    hash: latest.hash,
    title: latest.title,
    proposer: latest.proposer,
    phase: review.phase,
    progress: review.progress,
    ...(status.maxTime ? { expiresAt: status.maxTime } : {}),
    ...(status.error ? { error: status.error } : {}),
  };
}
