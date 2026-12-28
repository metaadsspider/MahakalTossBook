-- ============================================================
-- TOSS KING — Cloudflare D1 schema
-- Run: npx wrangler d1 execute toss-db --remote --file=./schema.sql
-- ============================================================
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  password_hash TEXT NOT NULL,        -- PBKDF2-SHA256: salt$iterations$hash
  withdrawal_hash TEXT,              -- separate withdrawal password (nullable)
  role TEXT NOT NULL DEFAULT 'user', -- user | admin | owner
  balance REAL NOT NULL DEFAULT 0,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  tc_accepted INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0,
  archive_version TEXT,
  referred_by TEXT,                  -- referral code that brought this user
  total_deposited REAL NOT NULL DEFAULT 0,
  total_withdrawn REAL NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  sport TEXT NOT NULL DEFAULT 'CRICKET',
  badge TEXT DEFAULT '',              -- popular | live_soon | ''
  team_a TEXT NOT NULL,
  team_a_logo TEXT DEFAULT '',
  team_a_grad TEXT DEFAULT 'blue',
  team_b TEXT NOT NULL,
  team_b_logo TEXT DEFAULT '',
  team_b_grad TEXT DEFAULT 'red',
  end_time INTEGER NOT NULL,
  rate REAL NOT NULL DEFAULT 95,
  result TEXT,                        -- 'A' | 'B' once settled
  visible INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  match_id TEXT NOT NULL REFERENCES matches(id),
  side TEXT NOT NULL,                -- 'A' | 'B'
  amount REAL NOT NULL,
  rate REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | won | lost
  created_at INTEGER NOT NULL,
  settled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bets_match ON bets(match_id, status);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,                -- deposit | withdraw | bet | bet_win | bet_loss | adjustment | refund
  amount REAL NOT NULL,              -- signed
  balance_after REAL NOT NULL,
  ref TEXT,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done', -- done | pending | rejected
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_txn_user ON transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount REAL NOT NULL,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  created_at INTEGER NOT NULL,
  processed_by TEXT,
  processed_at INTEGER,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_dep_status ON deposits(status, created_at DESC);

CREATE TABLE IF NOT EXISTS withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount REAL NOT NULL,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  processed_by TEXT,
  processed_at INTEGER,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_wd_status ON withdrawals(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wd_user_pending ON withdrawals(user_id, status);

CREATE TABLE IF NOT EXISTS referral_codes (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  user_id TEXT,                      -- owner of personal link (NULL for agent/promo links)
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  details TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit ON audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  ip TEXT,
  success INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts(username, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,              -- ip bucket
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('site_name', 'Mahakal Toss Book'),
  ('site_logo_url', ''),
  ('telegram_id_url', 'https://t.me/your_getid_bot'),
  ('telegram_deposit_url', 'https://t.me/your_pay_desk'),
  ('telegram_withdraw_url', 'https://t.me/your_pay_desk'),
  ('min_bet', '10'),
  ('max_bet', '50000'),
  ('min_deposit', '100'),
  ('min_withdraw', '200'),
  ('referral_note', 'Ask for your referral link in Telegram to earn with friends.');
CREATE INDEX IF NOT EXISTS idx_ref_owner_time ON referral_codes(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_live_matches ON matches(result,id) WHERE visible=1;
CREATE INDEX IF NOT EXISTS idx_recent_matches ON matches(end_time,id) WHERE visible=1;
CREATE INDEX IF NOT EXISTS idx_recent_settlements ON bets(settled_at,match_id) WHERE settled_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_abandon_time ON audit_log(created_at,target) WHERE action='match.abandon';
CREATE INDEX IF NOT EXISTS idx_personal_stakes ON bets(user_id,match_id);
CREATE INDEX IF NOT EXISTS idx_pending_user ON bets(user_id,created_at DESC) WHERE status='pending';
CREATE INDEX IF NOT EXISTS idx_bets_day ON bets(created_at,amount) WHERE status<>'cancelled';
