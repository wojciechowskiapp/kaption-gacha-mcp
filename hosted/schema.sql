CREATE TABLE IF NOT EXISTS developer_keys (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS developer_owner ON developer_keys(user_id);

-- KV can return a stale code at another edge. Claim each exchange once globally.
CREATE TABLE IF NOT EXISTS developer_exchanges (
  grant_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS developer_exchange_owner ON developer_exchanges(user_id);

CREATE TABLE IF NOT EXISTS developer_accounts (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_seen TEXT NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0 CHECK (blocked IN (0, 1))
);

CREATE TABLE IF NOT EXISTS developer_apps (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,
  redirect_host TEXT NOT NULL,
  redirect_hash TEXT NOT NULL,
  connected_day TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  UNIQUE (user_id, client_id)
);

CREATE TABLE IF NOT EXISTS developer_daily (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  new_keys INTEGER NOT NULL DEFAULT 0,
  calls INTEGER NOT NULL DEFAULT 0,
  mcp INTEGER NOT NULL DEFAULT 0,
  minute_refused INTEGER NOT NULL DEFAULT 0,
  day_refused INTEGER NOT NULL DEFAULT 0,
  paths TEXT NOT NULL DEFAULT '{}',
  games TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (user_id, day)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS developer_daily_day ON developer_daily(day);

-- An invalid bearer is not evidence that any particular account made a request.
CREATE TABLE IF NOT EXISTS developer_unauthorized (
  day TEXT PRIMARY KEY NOT NULL,
  refused INTEGER NOT NULL
);
