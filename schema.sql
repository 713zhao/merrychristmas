-- Cloudflare D1 schema for usage stats and the AI quota.
-- Apply: npx wrangler d1 execute christmas-gift-studio --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS daily_counts (
  day   TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
);
-- one row per (day, salted visitor hash): daily unique visitors, no raw IPs
CREATE TABLE IF NOT EXISTS daily_visitors (
  day     TEXT NOT NULL,
  visitor TEXT NOT NULL,
  PRIMARY KEY (day, visitor)
);
CREATE TABLE IF NOT EXISTS ai_usage (
  day     TEXT NOT NULL,
  visitor TEXT NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, visitor)
);
-- "online now": last heartbeat per (salted, daily) visitor hash; rows older than an hour are pruned
CREATE TABLE IF NOT EXISTS presence (
  visitor   TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS presence_last_seen ON presence (last_seen);
