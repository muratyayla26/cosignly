-- Why a proposal failed, as reported by the coordinator (e.g. "Tx error: txBadSeq").
ALTER TABLE proposals ADD COLUMN error TEXT;

-- When the sync last looked at an open proposal (unix seconds). The cron checks the oldest first.
ALTER TABLE proposals ADD COLUMN checked_at INTEGER;

-- Expo push tickets waiting for their receipt (checked after 15 minutes, kept at most 24 hours).
CREATE TABLE push_tickets (
  id TEXT PRIMARY KEY,
  expo_push_token TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX push_tickets_created_at ON push_tickets (created_at);
