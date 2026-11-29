-- Signers that have signed in at least once. A signer is an Ed25519 public key (G...).
CREATE TABLE signers (
  pubkey TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL -- unix seconds
);

-- Single-use sign-in challenges. Deleted when used or expired.
CREATE TABLE auth_challenges (
  nonce TEXT PRIMARY KEY,
  signer_pubkey TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX auth_challenges_expires_at ON auth_challenges (expires_at);

-- Sessions. Only the SHA-256 hash of the token is stored, never the token itself.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  signer_pubkey TEXT NOT NULL REFERENCES signers (pubkey) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX sessions_expires_at ON sessions (expires_at);
CREATE INDEX sessions_signer_pubkey ON sessions (signer_pubkey);
