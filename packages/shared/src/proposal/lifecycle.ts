import type { ApiProposalStatus } from "../api/types";
import type { DecodedTransaction } from "../tx/decode";
import type { PaymentDraft } from "./payment";
import type { ProposalPhase } from "./review";

/**
 * One proposal lifecycle for the API, the shared review logic and the app:
 *
 *   API status   app phase    meaning
 *   pending      collecting   waiting for approvals
 *   submitted    sending      enough approvals; being sent to Stellar
 *   executed     executed     applied on Stellar
 *   failed       failed       Stellar or the coordinator rejected it
 *   expired      expired      its max time passed before it was sent
 *   stale        stale        another transaction used its sequence number
 *
 * Only `collecting` and `sending` are open: a vault has at most one open
 * proposal (v1). The last three sent nothing, so the payment can be proposed
 * again ("recreate"), built on the vault's current sequence number.
 */
export const PHASE_OF_STATUS: Readonly<Record<ApiProposalStatus, ProposalPhase>> = {
  pending: "collecting",
  submitted: "sending",
  executed: "executed",
  failed: "failed",
  expired: "expired",
  stale: "stale",
};

/** Still open: blocks a new proposal on the same vault. */
export function isOpenPhase(phase: ProposalPhase): boolean {
  return phase === "collecting" || phase === "sending";
}

/** Closed without sending anything, so "Propose again" makes sense. */
export function canProposeAgain(phase: ProposalPhase): boolean {
  return phase === "failed" || phase === "expired" || phase === "stale";
}

/**
 * The form values that propose the same payment again, or `null` when the
 * transaction isn't a single XLM / USDC payment Cosignly could have built.
 */
export function draftFromProposal(tx: DecodedTransaction): PaymentDraft | null {
  const [op, ...rest] = tx.operations;
  if (op?.kind !== "payment" || rest.length > 0 || op.source !== undefined) return null;
  if (!op.asset.known || (op.asset.code !== "XLM" && op.asset.code !== "USDC")) return null;
  if (tx.memo && tx.memo.type !== "text") return null;
  return {
    asset: op.asset.code,
    destination: op.destination,
    amount: trimAmount(op.amount),
    memo: tx.memo?.value ?? "",
  };
}

/** "25.5000000" → "25.5", "10.0000000" → "10". */
function trimAmount(amount: string): string {
  return amount.includes(".") ? amount.replace(/0+$/, "").replace(/\.$/, "") : amount;
}
