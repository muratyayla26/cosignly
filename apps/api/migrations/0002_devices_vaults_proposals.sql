-- Phones that receive push notifications for a signer. One row per Expo push token.
CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  signer_pubkey TEXT NOT NULL REFERENCES signers (pubkey) ON DELETE CASCADE,
  expo_push_token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX devices_signer_pubkey ON devices (signer_pubkey);

-- Vaults seen by the API, with their signers and thresholds as last read from Horizon.
-- `kind` is 'classic' in Sprint 1 ('smart' is planned for Sprint 2; checked in code, not here).
CREATE TABLE vaults (
  account_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  signers_json TEXT NOT NULL,
  thresholds_json TEXT NOT NULL,
  synced_at INTEGER NOT NULL
);

-- Proposal index. Signatures are collected by the coordinator (Refractor); this is metadata.
--   pending   collecting approvals
--   submitted enough approvals; being sent to Stellar
--   executed  applied on Stellar
--   failed    Stellar rejected it
--   expired   its time bounds passed first
--   stale     another transaction used the vault's sequence number first
CREATE TABLE proposals (
  tx_hash TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL REFERENCES vaults (account_id),
  proposer TEXT NOT NULL,
  sequence TEXT NOT NULL,
  xdr TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'submitted', 'executed', 'failed', 'expired', 'stale')
  ),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- One open proposal per vault (v1): two transactions on the same sequence number can't both succeed.
CREATE UNIQUE INDEX proposals_one_open_per_vault ON proposals (vault_id)
WHERE
  status IN ('pending', 'submitted');

CREATE INDEX proposals_vault_created ON proposals (vault_id, created_at DESC);

CREATE INDEX proposals_status ON proposals (status);
