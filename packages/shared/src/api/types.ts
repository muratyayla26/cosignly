/**
 * Request and response shapes of the Cosignly API (`apps/api`), shared with the
 * app. The API stores metadata only; it never sees a secret key.
 */

/**
 * A proposal's lifecycle in the API's index:
 * - `pending`: collecting approvals.
 * - `submitted`: enough approvals; being sent to Stellar.
 * - `executed`: applied on Stellar.
 * - `failed`: Stellar rejected it.
 * - `expired`: its time bounds passed before it was sent.
 * - `stale`: another transaction from the vault used its sequence number first;
 *   it can never be sent ("Propose again").
 */
export type ApiProposalStatus =
  "pending" | "submitted" | "executed" | "failed" | "expired" | "stale";

/** Statuses that block a new proposal on the same vault (one open proposal per vault). */
export const OPEN_PROPOSAL_STATUSES: readonly ApiProposalStatus[] = ["pending", "submitted"];

export interface ApiProposal {
  /** Transaction hash (hex). */
  hash: string;
  /** Vault account (`G...`), the transaction's source. */
  vaultId: string;
  /** Signer who proposed it (`G...`). */
  proposer: string;
  status: ApiProposalStatus;
  /** Plain-language title, e.g. "Send 25 XLM to GABC…WXYZ". */
  title: string;
  /** The transaction's sequence number. */
  sequence: string;
  /** Unix seconds: the transaction's max time. */
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
  /** Why it failed, as reported by the coordinator (only when `status` is `failed`). */
  error?: string;
}

/** `GET /proposals/:hash` also returns the envelope as indexed (base64 XDR). */
export interface ApiProposalDetail extends ApiProposal {
  xdr: string;
}

/**
 * Why the API refused a proposal (`error.reason` on 400 / 403 / 404 / 409):
 * - `invalid_transaction`: not a transaction envelope for this network.
 * - `fee_bump`: fee-bump envelopes aren't supported.
 * - `unsupported_operation`: an operation Cosignly can't describe.
 * - `no_expiry`: the transaction has no max time.
 * - `expired`: its max time has passed.
 * - `not_signed_by_proposer`: the envelope doesn't carry the caller's signature.
 * - `not_a_vault`: the source account doesn't exist or has no signers.
 * - `not_a_signer`: the caller isn't a signer of the vault.
 * - `bad_sequence`: the sequence number isn't the vault's next one.
 * - `stale`: the vault's sequence number has already moved past it.
 * - `proposal_open`: the vault already has an open proposal (`hash` says which).
 */
export type ApiProposalRejection =
  | "invalid_transaction"
  | "fee_bump"
  | "unsupported_operation"
  | "no_expiry"
  | "expired"
  | "not_signed_by_proposer"
  | "not_a_vault"
  | "not_a_signer"
  | "bad_sequence"
  | "stale"
  | "proposal_open";

export type DevicePlatform = "ios" | "android";

/** `PUT /devices` body. */
export interface ApiDeviceRegistration {
  /** Expo push token, `ExponentPushToken[...]`. */
  pushToken: string;
  platform: DevicePlatform;
}

export interface ApiDevice {
  id: string;
  platform: DevicePlatform;
  updatedAt: number;
}
