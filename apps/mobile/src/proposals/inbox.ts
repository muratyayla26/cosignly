import { OPEN_PROPOSAL_STATUSES, type ApiProposal } from "@cosignly/shared";

import { listVaultProposals } from "@/api/proposals";
import type { ApiSession } from "@/api/session";

/**
 * Open proposals across the signer's vaults, newest first, from the Cosignly
 * API's index (every signer's proposals, not only this phone's). A vault whose
 * list can't be read (e.g. the key was removed from it) is skipped.
 */
export async function loadInbox(
  session: ApiSession,
  vaultIds: readonly string[],
  signal?: AbortSignal,
): Promise<ApiProposal[]> {
  const lists = await Promise.allSettled(
    vaultIds.map((id) => listVaultProposals(session, id, signal)),
  );
  if (vaultIds.length > 0 && lists.every((l) => l.status === "rejected")) {
    throw new Error("Couldn't load proposals.");
  }
  return lists
    .flatMap((l) => (l.status === "fulfilled" ? l.value : []))
    .filter((p) => OPEN_PROPOSAL_STATUSES.includes(p.status))
    .sort((a, b) => b.createdAt - a.createdAt);
}
