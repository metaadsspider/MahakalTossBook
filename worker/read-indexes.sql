CREATE INDEX IF NOT EXISTS idx_ref_owner_time ON referral_codes(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_live_matches ON matches(result,id) WHERE visible=1;
CREATE INDEX IF NOT EXISTS idx_recent_matches ON matches(end_time,id) WHERE visible=1;
CREATE INDEX IF NOT EXISTS idx_recent_settlements ON bets(settled_at,match_id) WHERE settled_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_abandon_time ON audit_log(created_at,target) WHERE action='match.abandon';
CREATE INDEX IF NOT EXISTS idx_personal_stakes ON bets(user_id,match_id);
CREATE INDEX IF NOT EXISTS idx_pending_user ON bets(user_id,created_at DESC) WHERE status='pending';
CREATE INDEX IF NOT EXISTS idx_bets_day ON bets(created_at,amount) WHERE status<>'cancelled';
