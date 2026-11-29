import type { ApiProposal, ApiProposalDetail } from "@cosignly/shared";

import { apiFetch } from "./client";
import type { ApiSession } from "./session";

/** Indexes a proposal (already uploaded to the coordinator) so the other signers are notified. */
export async function indexProposal(session: ApiSession, xdr: string): Promise<ApiProposal> {
  const { proposal } = await apiFetch<{ proposal: ApiProposal }>("/proposals", {
    method: "POST",
    token: session.token,
    body: { xdr },
  });
  return proposal;
}

/** Asks the API to sync now (after approving), so "Payment sent" doesn't wait for its cron. */
export async function syncProposal(session: ApiSession, hash: string): Promise<ApiProposal> {
  const { proposal } = await apiFetch<{ proposal: ApiProposal }>(`/proposals/${hash}/sync`, {
    method: "POST",
    token: session.token,
  });
  return proposal;
}

export async function getProposal(session: ApiSession, hash: string): Promise<ApiProposalDetail> {
  const { proposal } = await apiFetch<{ proposal: ApiProposalDetail }>(`/proposals/${hash}`, {
    token: session.token,
  });
  return proposal;
}

export async function listVaultProposals(
  session: ApiSession,
  vaultId: string,
  signal?: AbortSignal,
): Promise<ApiProposal[]> {
  const { proposals } = await apiFetch<{ proposals: ApiProposal[] }>(
    `/vaults/${vaultId}/proposals`,
    { token: session.token, ...(signal ? { signal } : {}) },
  );
  return proposals;
}
