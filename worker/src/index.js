// ============================================================
// TOSS KING API — Cloudflare Worker + D1 (zero dependencies)
// ------------------------------------------------------------
// Deploy:  npx wrangler deploy   (after wrangler.toml + schema.sql)
// Security: PBKDF2-SHA256 passwords, HS256 JWT sessions,
//   brute-force lockout, per-IP rate limit, CORS lock,
//   security headers, prepared statements only, audit log.
// ============================================================

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env);
    } catch (e) {
      return json({ ok: false, error: 'Server error' }, 500, request, env);
    }
  }
};

/* ---------------- helpers ---------------- */
const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => new Uint8Array(h.match(/.{2}/g).map((x) => parseInt(x, 16)));
const uid = (p) => p + '_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
const now = () => Date.now();

function json(body, status, request, env) {
  const origin = (request && request.headers.get('Origin')) || (env && env.ALLOWED_ORIGIN) || '*';
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': env && env.ALLOWED_ORIGIN && env.ALLOWED_ORIGIN !== '*' ? env.ALLOWED_ORIGIN : (origin || '*'),
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store'
    }
  });
}
const ok = (data, request, env) => json({ ok: true, data }, 200, request, env);
const bad = (error, code, request, env) => json({ ok: false, error, code }, 400, request, env);

/* ---------------- password hashing (PBKDF2-SHA256) ---------------- */
async function hashPassword(password, existingSaltHex) {
  const salt = existingSaltHex ? unhex(existingSaltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `pbkdf2$${hex(salt)}$100000$${hex(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  try {
    const [, salt, ,] = stored.split('$');
    const candidate = await hashPassword(password, salt);
    // constant-time compare
    if (candidate.length !== stored.length) return false;
    let diff = 0;
    for (let i = 0; i < candidate.length; i++) diff |= candidate.charCodeAt(i) ^ stored.charCodeAt(i);
    return diff === 0;
  } catch { return false; }
}

/* ---------------- JWT (HS256) ---------------- */
async function hmacKey(env) {
  return crypto.subtle.importKey('raw', enc.encode(env.JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signToken(user, env) {
  const head = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({ uid: user.id, exp: now() + 12 * 3600 * 1000 })));
  const key = await hmacKey(env);
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(head + '.' + payload))));
  return `${head}.${payload}.${sig}`;
}
async function verifyToken(tokenStr, env) {
  try {
    const [h, p, s] = tokenStr.split('.');
    const key = await hmacKey(env);
    if (!(await crypto.subtle.verify('HMAC', key, enc.encode(s), enc.encode(h + '.' + p)))) return null;
    const payload = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp < now()) return null;
    return payload;
  } catch { return null; }
}

/* ---------------- settings ---------------- */
async function getSettings(env, keys) {
  const rows = keys
    ? (await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN (${keys.map(() => '?').join(',')})`).bind(...keys).all())
    : (await env.DB.prepare('SELECT key, value FROM settings').all());
  const o = {};
  (rows.results || []).forEach((r) => { o[r.key] = r.value; });
  return o;
}
const NUM_SETTINGS = ['min_bet', 'max_bet', 'min_deposit', 'min_withdraw'];
const TEXT_SETTINGS = ['site_name', 'site_logo_url', 'telegram_id_url', 'telegram_deposit_url', 'telegram_withdraw_url', 'referral_note'];

function pubUser(u) {
  return {
    id: u.id, username: u.username, role: u.role, balance: u.balance,
    mustChangePassword: !!u.must_change_password,
    hasWithdrawalPassword: !!u.withdrawal_hash,
    tcAccepted: !!u.tc_accepted, banned: !!u.banned,
    referredBy: u.referred_by,
    personalCode: 'R-' + u.username.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
    totalDeposited: u.total_deposited, totalWithdrawn: u.total_withdrawn,
    createdAt: u.created_at, lastLoginAt: u.last_login_at
  };
}

/* ---------------- rate limit (per IP / per minute) ---------------- */
async function rateLimit(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const limit = +(env.RATE_LIMIT_PER_MIN || 60);
  const windowStart = Math.floor(now() / 60000) * 60000;
  const row = await env.DB.prepare('SELECT window_start, count FROM rate_limits WHERE key = ?').bind(ip).first();
  if (row && row.window_start === windowStart) {
    if (row.count >= limit) return false;
    await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(ip).run();
  } else {
    await env.DB.prepare('INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET window_start = ?, count = 1').bind(ip, windowStart, windowStart).run();
  }
  return true;
}

/* ---------------- auth ---------------- */
async function authUser(request, env) {
  const h = request.headers.get('Authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  const payload = await verifyToken(h.slice(7), env);
  if (!payload) return null;
  return env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(payload.uid).first();
}
function requireUser(u, roles) {
  if (!u) return bad('Session expired. Please login again.', 401, null, null);
  if (u.banned) return bad('Your ID is banned. Contact support on Telegram.', 403, null, null);
  if (roles && !roles.includes(u.role)) return bad('Not allowed', 403, null, null);
  return null;
}

async function audit(env, actorId, action, target, details) {
  await env.DB.prepare('INSERT INTO audit_log (id, actor_id, action, target, details, created_at) VALUES (?,?,?,?,?,?)')
    .bind(uid('a'), actorId, action, target, details || '', now()).run();
}

async function addTxn(env, userId, type, amount, balanceAfter, ref, note, status) {
  await env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(uid('t'), userId, type, amount, balanceAfter, ref || null, note || '', status || 'done', now()).run();
}

const validAmount = (v) => typeof v === 'number' && isFinite(v) && v > 0 && v < 10000000;

/* ---------------- match view ---------------- */
function matchView(m, poolRow, s) {
  return {
    id: m.id, title: m.title, sport: m.sport, badge: m.badge,
    teamA: { name: m.team_a, logo: m.team_a_logo, grad: m.team_a_grad },
    teamB: { name: m.team_b, logo: m.team_b_logo, grad: m.team_b_grad },
    endTime: m.end_time, rate: m.rate, result: m.result, createdAt: m.created_at,
    state: m.result ? 'settled' : now() > m.end_time ? 'ended' : 'open',
    pool: poolRow ? poolRow.c : 0, volume: poolRow ? poolRow.v : 0,
    minBet: +(s.min_bet || 10), maxBet: +(s.max_bet || 50000)
  };
}

/* ---------------- router ---------------- */
async function handle(request, env) {
  if (request.method === 'OPTIONS') return json({}, 204, request, env);

  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return json({ ok: false, error: 'Not found' }, 404, request, env);

  // per-IP rate limit (brute force / abuse layer 1)
  if (!(await rateLimit(request, env))) return json({ ok: false, error: 'Too many requests — slow down.' }, 429, request, env);

  const path = url.pathname.slice(4); // strip '/api'
  const method = request.method;
  const seg = path.split('/').filter(Boolean);
  let body = {};
  if (method !== 'GET' && method !== 'DELETE') {
    try { body = await request.json(); } catch { body = {}; }
  }
  const query = Object.fromEntries(url.searchParams);
  const me = await authUser(request, env);

  /* ============ ONE-TIME SETUP: create owner ============ */
  if (path === '/setup' && method === 'POST') {
    const any = await env.DB.prepare('SELECT COUNT(*) c FROM users').first();
    if (any.c > 0) return bad('Setup already completed', null, request, env);
    const username = String(body.username || env.OWNER_USERNAME || 'owner').toLowerCase();
    const password = String(body.password || env.OWNER_PASSWORD || 'owner123');
    if (!/^[a-z0-9_]{3,20}$/.test(username) || password.length < 6) return bad('Invalid username or password (min 6 chars)', null, request, env);
    const hash = await hashPassword(password);
    const id = uid('u');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, username, password_hash, role, must_change_password, created_at) VALUES (?,?,?,?,1,?)').bind(id, username, hash, 'owner', now()),
      env.DB.prepare("INSERT INTO referral_codes (code, label, user_id, created_at) VALUES (?,?,?,?)").bind('R-' + username.toUpperCase(), username + ' personal link', id, now())
    ]);
    return ok({ created: true, username }, request, env);
  }

  /* ============ PUBLIC ============ */
  if (path === '/settings' && method === 'GET') {
    const s = await getSettings(env);
    return ok({
      site_name: s.site_name, site_logo_url: s.site_logo_url,
      telegram_id_url: s.telegram_id_url, telegram_deposit_url: s.telegram_deposit_url,
      telegram_withdraw_url: s.telegram_withdraw_url, referral_note: s.referral_note,
      min_bet: +s.min_bet, max_bet: +s.max_bet, min_deposit: +s.min_deposit, min_withdraw: +s.min_withdraw
    }, request, env);
  }

  /* ============ AUTH ============ */
  if (path === '/auth/login' && method === 'POST') {
    const username = String(body.username || '').toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) return bad('Enter username and password', null, request, env);
    const u = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();

    // brute force lockout (layer 2)
    const lockout = u && u.locked_until > now();
    if (lockout) {
      const mins = Math.ceil((u.locked_until - now()) / 60000);
      return json({ ok: false, error: `Too many failed attempts. ID locked for ${mins} more min (brute-force protection).`, code: 'locked' }, 423, request, env);
    }
    if (!u) return json({ ok: false, error: 'Invalid username or password' }, 401, request, env);

    const good = await verifyPassword(password, u.password_hash);
    await env.DB.prepare('INSERT INTO login_attempts (username, ip, success, created_at) VALUES (?,?,?,?)')
      .bind(username, request.headers.get('CF-Connecting-IP') || 'unknown', good ? 1 : 0, now()).run();

    if (!good) {
      const fails = u.failed_count + 1;
      if (fails >= +(env.MAX_LOGIN_FAILS || 5)) {
        await env.DB.prepare('UPDATE users SET failed_count = 0, locked_until = ? WHERE id = ?').bind(now() + (+env.LOCK_MINUTES || 15) * 60000, u.id).run();
        return json({ ok: false, error: 'Too many failed attempts. ID locked for 15 min.' }, 401, request, env);
      }
      await env.DB.prepare('UPDATE users SET failed_count = ? WHERE id = ?').bind(fails, u.id).run();
      return json({ ok: false, error: `Invalid username or password. ${+(env.MAX_LOGIN_FAILS || 5) - fails} attempt(s) left before 15-min lock.` }, 401, request, env);
    }
    if (u.banned) return json({ ok: false, error: 'Your ID is banned. Contact support on Telegram.', code: 'banned' }, 403, request, env);
    await env.DB.prepare('UPDATE users SET failed_count = 0, locked_until = 0, last_login_at = ? WHERE id = ?').bind(now(), u.id).run();
    return ok({ token: await signToken(u, env), user: pubUser(u) }, request, env);
  }

  /* ============ AUTHED (user) ============ */
  const guard = requireUser(me);
  if (guard) return guard;

  if (path === '/me' && method === 'GET') return ok(pubUser(me), request, env);

  if (path === '/me/accept-tc' && method === 'POST') {
    await env.DB.prepare('UPDATE users SET tc_accepted = 1 WHERE id = ?').bind(me.id).run();
    return ok({ accepted: true }, request, env);
  }

  if (path === '/auth/change-password' && method === 'POST') {
    if (!(await verifyPassword(body.oldPassword || '', me.password_hash))) return bad('Current password is wrong', null, request, env);
    const np = String(body.newPassword || '');
    if (np.length < 6) return bad('New password must be at least 6 characters', null, request, env);
    if (np === body.oldPassword) return bad('New password must be different from the old one', null, request, env);
    if (np !== body.confirmPassword) return bad('New passwords do not match', null, request, env);
    const hash = await hashPassword(np);
    await env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').bind(hash, me.id).run();
    return ok({ changed: true }, request, env);
  }

  if (path === '/auth/set-withdrawal-password' && method === 'POST') {
    if (me.withdrawal_hash) return bad('Withdrawal password already set. Use change instead.', null, request, env);
    const p = String(body.password || '');
    if (p.length < 4) return bad('Withdrawal password must be at least 4 characters', null, request, env);
    if (await verifyPassword(p, me.password_hash)) return bad('Withdrawal password must be different from login password', null, request, env);
    const hash = await hashPassword(p);
    await env.DB.prepare('UPDATE users SET withdrawal_hash = ? WHERE id = ?').bind(hash, me.id).run();
    return ok({ set: true }, request, env);
  }

  if (path === '/auth/change-withdrawal-password' && method === 'POST') {
    if (!me.withdrawal_hash) return bad('No withdrawal password set yet', null, request, env);
    if (!(await verifyPassword(body.oldPassword || '', me.withdrawal_hash))) return bad('Current withdrawal password is wrong', null, request, env);
    const np = String(body.newPassword || '');
    if (np.length < 4) return bad('New withdrawal password must be at least 4 characters', null, request, env);
    if (np === body.oldPassword) return bad('New withdrawal password must be different', null, request, env);
    if (await verifyPassword(np, me.password_hash)) return bad('Withdrawal password must be different from login password', null, request, env);
    const hash = await hashPassword(np);
    await env.DB.prepare('UPDATE users SET withdrawal_hash = ? WHERE id = ?').bind(hash, me.id).run();
    return ok({ changed: true }, request, env);
  }

  /* ----- matches & bets ----- */
  if (path === '/matches' && method === 'GET') {
    const s = await getSettings(env);
    const rows = await env.DB.prepare('SELECT * FROM matches WHERE visible = 1 ORDER BY end_time ASC').all();
    const out = [];
    for (const m of rows.results) {
      const pool = await env.DB.prepare('SELECT COUNT(*) c, COALESCE(SUM(amount),0) v FROM bets WHERE match_id = ?').bind(m.id).first();
      out.push(matchView(m, pool, s));
    }
    return ok(out, request, env);
  }

  if (path === '/bets' && method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT b.*, m.title match_title, m.team_a, m.team_b, m.result FROM bets b JOIN matches m ON m.id = b.match_id WHERE b.user_id = ? ORDER BY b.created_at DESC`
    ).bind(me.id).all();
    return ok(rows.results.map((b) => ({
      id: b.id, matchId: b.match_id, side: b.side, amount: b.amount, rate: b.rate, status: b.status,
      createdAt: b.created_at, settledAt: b.settled_at, matchTitle: b.match_title,
      teamA: b.team_a, teamB: b.team_b, result: b.result,
      state: b.result ? 'settled' : 'open'
    })), request, env);
  }

  if (path === '/bets' && method === 'POST') {
    const s = await getSettings(env, ['min_bet', 'max_bet']);
    const amount = +body.amount;
    if (body.side !== 'A' && body.side !== 'B') return bad('Choose a team', null, request, env);
    if (!validAmount(amount) || amount < +s.min_bet) return bad(`Minimum bet is ${s.min_bet}`, null, request, env);
    if (amount > +s.max_bet) return bad(`Maximum bet is ${s.max_bet}`, null, request, env);
    const m = await env.DB.prepare('SELECT * FROM matches WHERE id = ? AND visible = 1').bind(body.matchId).first();
    if (!m) return bad('Match not found', null, request, env);
    if (m.result || now() > m.end_time) return bad('Betting closed for this match (toss time reached)', null, request, env);

    // atomic conditional deduction: balance checked inside UPDATE
    const ded = await env.DB.prepare('UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?').bind(amount, me.id, amount).run();
    if (!ded.meta.changes) return bad('Insufficient balance. Deposit first.', null, request, env);
    const betId = uid('b');
    const fresh = await env.DB.prepare('SELECT balance FROM users WHERE id = ?').bind(me.id).first();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO bets (id, user_id, match_id, side, amount, rate, status, created_at) VALUES (?,?,?,?,?,?,"pending",?)').bind(betId, me.id, m.id, body.side, amount, m.rate, now()),
      env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"bet",?,?,?,?,"done",?)')
        .bind(uid('t'), me.id, -amount, fresh.balance, m.title, `${body.side === 'A' ? m.team_a : m.team_b} (toss)`, now())
    ]);
    return ok({ bet: { id: betId }, balance: fresh.balance, potentialWin: +(amount * (1 + m.rate / 100)).toFixed(2) }, request, env);
  }

  if (path === '/passbook' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 300').bind(me.id).all();
    return ok(rows.results.map((t) => ({
      id: t.id, type: t.type, amount: t.amount, balanceAfter: t.balance_after,
      ref: t.ref, note: t.note, status: t.status, createdAt: t.created_at
    })), request, env);
  }

  /* ----- deposits ----- */
  if (path === '/deposits' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC').bind(me.id).all();
    return ok(rows.results.map(mapReq), request, env);
  }
  if (path === '/deposits' && method === 'POST') {
    const s = await getSettings(env, ['min_deposit', 'telegram_deposit_url']);
    const amount = +body.amount;
    if (!validAmount(amount) || amount < +s.min_deposit) return bad(`Minimum deposit is ${s.min_deposit}`, null, request, env);
    if (!body.note || String(body.note).trim().length < 3) return bad('Enter your payment reference (UTR / TXN ID)', null, request, env);
    const id = uid('d');
    await env.DB.prepare('INSERT INTO deposits (id, user_id, amount, note, status, created_at) VALUES (?,?,?,?,"pending",?)')
      .bind(id, me.id, amount, String(body.note).trim().slice(0, 120), now()).run();
    return ok({ request: { id, amount }, telegram: s.telegram_deposit_url }, request, env);
  }

  /* ----- withdrawals ----- */
  if (path === '/withdrawals' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC').bind(me.id).all();
    return ok(rows.results.map(mapReq), request, env);
  }
  if (path === '/withdrawals' && method === 'POST') {
    const s = await getSettings(env, ['min_withdraw', 'telegram_withdraw_url']);
    const pending = await env.DB.prepare("SELECT id FROM withdrawals WHERE user_id = ? AND status = 'pending'").bind(me.id).first();
    if (pending) return bad('You already have one pending withdrawal. Wait for it to be approved before requesting another.', null, request, env);
    if (!me.withdrawal_hash) return json({ ok: false, error: 'Set your withdrawal password first (Profile).', code: 'no_wpass' }, 400, request, env);
    if (!(await verifyPassword(String(body.withdrawalPassword || ''), me.withdrawal_hash))) return bad('Wrong withdrawal password', null, request, env);
    const amount = +body.amount;
    if (!validAmount(amount) || amount < +s.min_withdraw) return bad(`Minimum withdrawal is ${s.min_withdraw}`, null, request, env);
    const ded = await env.DB.prepare('UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?').bind(amount, me.id, amount).run();
    if (!ded.meta.changes) return bad('Insufficient balance', null, request, env);
    const id = uid('w');
    const fresh = await env.DB.prepare('SELECT balance FROM users WHERE id = ?').bind(me.id).first();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO withdrawals (id, user_id, amount, note, status, created_at) VALUES (?,?,?,?,"pending",?)')
        .bind(id, me.id, amount, String(body.note || '').trim().slice(0, 120), now()),
      env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"withdraw",?,?,NULL,?,"pending",?)')
        .bind(uid('t'), me.id, -amount, fresh.balance, 'Withdrawal requested (send details on Telegram)', now())
    ]);
    return ok({ request: { id, amount }, telegram: s.telegram_withdraw_url }, request, env);
  }

  /* ----- my referral ----- */
  if (path === '/referral/me' && method === 'GET') {
    const code = 'R-' + me.username.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    await env.DB.prepare('INSERT OR IGNORE INTO referral_codes (code, label, user_id, created_at) VALUES (?,?,?,?)')
      .bind(code, me.username + ' personal link', me.id, now()).run();
    const stats = await referralStats(env, code);
    return ok({ code, link: (env.SITE_BASE_URL || 'https://yourdomain.com') + '/?ref=' + code, stats }, request, env);
  }

  /* ============ ADMIN / OWNER PANEL ============ */
  if (seg[0] === 'admin') {
    const g = requireUser(me, ['admin', 'owner']);
    if (g) return g;

    if (seg[1] === 'stats' && method === 'GET') {
      const dayAgo = now() - 86400000;
      const q = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).first());
      return ok({
        totalUsers: (await q('SELECT COUNT(*) c FROM users WHERE role = ?', 'user')).c,
        totalBalance: (await q("SELECT COALESCE(SUM(balance),0) s FROM users WHERE role = 'user'")).s,
        bannedUsers: (await q("SELECT COUNT(*) c FROM users WHERE banned = 1 AND role = 'user'")).c,
        pendingDeposits: (await q("SELECT COUNT(*) c FROM deposits WHERE status = 'pending'")).c,
        pendingWithdrawals: (await q("SELECT COUNT(*) c FROM withdrawals WHERE status = 'pending'")).c,
        openBets: (await q("SELECT COUNT(*) c FROM bets WHERE status = 'pending'")).c,
        todayBets: (await q('SELECT COUNT(*) c FROM bets WHERE created_at > ?', dayAgo)).c,
        todayVolume: (await q('SELECT COALESCE(SUM(amount),0) s FROM bets WHERE created_at > ?', dayAgo)).s,
        totalDeposited: (await q("SELECT COALESCE(SUM(total_deposited),0) s FROM users WHERE role='user'")).s,
        totalWithdrawn: (await q("SELECT COALESCE(SUM(total_withdrawn),0) s FROM users WHERE role='user'")).s
      }, request, env);
    }

    if (seg[1] === 'matches') {
      const s = await getSettings(env, ['min_bet', 'max_bet']);
      if (method === 'GET') {
        const rows = await env.DB.prepare('SELECT * FROM matches ORDER BY created_at DESC').all();
        const out = [];
        for (const m of rows.results) {
          const pool = await env.DB.prepare('SELECT COUNT(*) c, COALESCE(SUM(amount),0) v FROM bets WHERE match_id = ?').bind(m.id).first();
          out.push(matchView(m, pool, s));
        }
        return ok(out, request, env);
      }
      if (method === 'POST' && !seg[2]) {
        const title = String(body.title || '').trim().toUpperCase().slice(0, 60);
        const teamA = String(body.teamA || '').trim().toUpperCase().slice(0, 40);
        const teamB = String(body.teamB || '').trim().toUpperCase().slice(0, 40);
        const end = +new Date(body.endTime).getTime();
        if (!title || !teamA || !teamB || !end) return bad('Fill title, both teams and end time', null, request, env);
        if (end < now()) return bad('End time must be in the future', null, request, env);
        const rate = Math.min(200, Math.max(50, +body.rate || 95));
        const id = uid('m');
        await env.DB.prepare(
          'INSERT INTO matches (id, title, sport, badge, team_a, team_a_logo, team_a_grad, team_b, team_b_logo, team_b_grad, end_time, rate, visible, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?)'
        ).bind(id, title, 'CRICKET', body.badge === 'popular' || body.badge === 'live_soon' ? body.badge : '', teamA, String(body.logoA || '').slice(0, 300), body.gradA || 'blue', teamB, String(body.logoB || '').slice(0, 300), body.gradB || 'red', end, rate, now()).run();
        await audit(env, me.id, 'match.create', title, `A=${teamA} B=${teamB} rate=${rate}`);
        return ok({ id }, request, env);
      }
      if (method === 'DELETE' && seg[2]) {
        const pending = await env.DB.prepare("SELECT COUNT(*) c FROM bets WHERE match_id = ? AND status = 'pending'").bind(seg[2]).first();
        if (pending.c > 0) return bad('Match has pending bets. Set the result instead.', null, request, env);
        await env.DB.prepare('UPDATE matches SET visible = 0 WHERE id = ?').bind(seg[2]).run();
        await audit(env, me.id, 'match.hide', seg[2], '');
        return ok({ hidden: true }, request, env);
      }
      if (method === 'POST' && seg[2] && seg[3] === 'result') {
        const m = await env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(seg[2]).first();
        if (!m) return bad('Match not found', null, request, env);
        if (m.result) return bad('Result already set', null, request, env);
        if (body.winner !== 'A' && body.winner !== 'B') return bad('Pick the toss winner', null, request, env);
        const res = await settleMatch(env, m, body.winner);
        await audit(env, me.id, 'match.result', m.title, `winner=${body.winner} paid=${res.payout}`);
        return ok({ settled: true, ...res }, request, env);
      }
    }

    if (seg[1] === 'deposits' || seg[1] === 'withdrawals') {
      const table = seg[1];
      const mapR = (r) => ({ ...mapReq(r), username: r.username });
      if (method === 'GET') {
        const st = query.status ? query.status : null;
        const rows = st
          ? (await env.DB.prepare(`SELECT w.*, u.username FROM ${table} w JOIN users u ON u.id = w.user_id WHERE w.status = ? ORDER BY w.created_at DESC LIMIT 200`).bind(st).all())
          : (await env.DB.prepare(`SELECT w.*, u.username FROM ${table} w JOIN users u ON u.id = w.user_id ORDER BY w.created_at DESC LIMIT 200`).all());
        return ok(rows.results.map(mapR), request, env);
      }
      if (method === 'POST' && seg[3]) {
        const req = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(seg[2]).first();
        if (!req || req.status !== 'pending') return bad('Request not pending', null, request, env);
        const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(req.user_id).first();
        if (!u) return bad('User missing', null, request, env);

        if (seg[3] === 'approve') {
          if (table === 'deposits') {
            const fresh = await env.DB.prepare('UPDATE users SET balance = balance + ?, total_deposited = total_deposited + ? WHERE id = ? RETURNING balance').bind(req.amount, req.amount, u.id).first();
            await env.DB.batch([
              env.DB.prepare("UPDATE deposits SET status = 'approved', processed_by = ?, processed_at = ? WHERE id = ?").bind(me.username, now(), req.id),
              env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"deposit",?,?,NULL,?,"done",?)')
                .bind(uid('t'), u.id, req.amount, fresh.balance, 'Deposit verified (Telegram)', now())
            ]);
          } else {
            await env.DB.batch([
              env.DB.prepare("UPDATE withdrawals SET status = 'approved', processed_by = ?, processed_at = ? WHERE id = ?").bind(me.username, now(), req.id),
              env.DB.prepare('UPDATE users SET total_withdrawn = total_withdrawn + ? WHERE id = ?').bind(req.amount, u.id),
              env.DB.prepare("UPDATE transactions SET status = 'done', note = 'Withdrawal paid' WHERE user_id = ? AND type = 'withdraw' AND status = 'pending'").bind(u.id)
            ]);
          }
          await audit(env, me.id, `${table.slice(0, -1)}.approve`, u.username, String(req.amount));
          return ok({ approved: true }, request, env);
        }
        if (seg[3] === 'reject') {
          const reason = String(body.reason || 'Rejected').slice(0, 120);
          if (table === 'deposits') {
            await env.DB.prepare("UPDATE deposits SET status = 'rejected', processed_by = ?, processed_at = ?, reason = ? WHERE id = ?").bind(me.username, now(), reason, req.id).run();
          } else {
            const fresh = await env.DB.prepare('UPDATE users SET balance = balance + ? WHERE id = ? RETURNING balance').bind(req.amount, u.id).first();
            await env.DB.batch([
              env.DB.prepare("UPDATE withdrawals SET status = 'rejected', processed_by = ?, processed_at = ?, reason = ? WHERE id = ?").bind(me.username, now(), reason, req.id),
              env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"refund",?,?,NULL,?,"done",?)')
                .bind(uid('t'), u.id, req.amount, fresh.balance, 'Withdrawal rejected - amount refunded', now()),
              env.DB.prepare("UPDATE transactions SET status = 'rejected', note = 'Withdrawal rejected' WHERE user_id = ? AND type = 'withdraw' AND status = 'pending'").bind(u.id)
            ]);
          }
          await audit(env, me.id, `${table.slice(0, -1)}.reject`, u.username, String(req.amount));
          return ok({ rejected: true }, request, env);
        }
      }
    }

    if (seg[1] === 'users' && method === 'GET') {
      const rows = await env.DB.prepare(
        `SELECT * FROM users WHERE role != 'owner' ${query.q ? 'AND username LIKE ?' : ''} ORDER BY balance DESC LIMIT 500`
      ).bind(...(query.q ? ['%' + query.q.toLowerCase() + '%'] : [])).all();
      return ok(rows.results.map(pubUser), request, env);
    }
    if (seg[1] === 'users' && seg[2] && method === 'PATCH') {
      const code = body.referredBy ? String(body.referredBy).toUpperCase().slice(0, 20) : null;
      if (code) {
        const exists = await env.DB.prepare('SELECT code FROM referral_codes WHERE code = ?').bind(code).first();
        if (!exists) return bad('Unknown referral code', null, request, env);
      }
      await env.DB.prepare('UPDATE users SET referred_by = ? WHERE id = ? AND role = ?').bind(code, seg[2], 'user').run();
      return ok({ updated: true }, request, env);
    }
    if (seg[1] === 'users' && seg[2] && seg[3] === 'ban' && method === 'POST') {
      await env.DB.prepare("UPDATE users SET banned = 1 WHERE id = ? AND role != 'owner'").bind(seg[2]).run();
      await audit(env, me.id, 'user.ban', seg[2], String(body.reason || 'rule violation').slice(0, 120));
      return ok({ banned: true }, request, env);
    }
    if (seg[1] === 'users' && seg[2] && seg[3] === 'unban' && method === 'POST') {
      await env.DB.prepare('UPDATE users SET banned = 0 WHERE id = ?').bind(seg[2]).run();
      await audit(env, me.id, 'user.unban', seg[2], '');
      return ok({ banned: false }, request, env);
    }

    if (seg[1] === 'referrals') {
      if (method === 'GET') {
        const codes = await env.DB.prepare('SELECT * FROM referral_codes ORDER BY created_at DESC').all();
        const out = [];
        for (const c of codes.results) out.push({ code: c.code, label: c.label, userId: c.user_id, createdAt: c.created_at, ...(await referralStats(env, c.code)) });
        out.sort((a, b) => b.deposits - a.deposits);
        return ok(out, request, env);
      }
      if (method === 'POST') {
        const label = String(body.label || '').trim().slice(0, 60);
        if (!label) return bad('Enter a label for this referral link', null, request, env);
        let code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 15);
        if (!code) code = 'R-' + crypto.getRandomValues(new Uint8Array(4)).reduce((s, b) => s + b.toString(36), '').toUpperCase();
        const exists = await env.DB.prepare('SELECT code FROM referral_codes WHERE code = ?').bind(code).first();
        if (exists) return bad('Code already exists', null, request, env);
        await env.DB.prepare('INSERT INTO referral_codes (code, label, user_id, created_at) VALUES (?,?,NULL,?)').bind(code, label, now()).run();
        await audit(env, me.id, 'referral.create', code, label);
        return ok({ code, label }, request, env);
      }
    }

    if (seg[1] === 'settings') {
      if (method === 'GET') return ok(await getSettings(env), request, env);
      if (method === 'PUT') {
        if (me.role !== 'owner') return json({ ok: false, error: 'Only the owner can edit settings' }, 403, request, env);
        const stmts = [];
        for (const k of TEXT_SETTINGS) {
          if (body[k] !== undefined) stmts.push(env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(body[k]).slice(0, 300)));
        }
        for (const k of NUM_SETTINGS) {
          if (body[k] !== undefined) stmts.push(env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(Math.max(1, Math.min(1000000, +body[k] || 1)))));
        }
        if (stmts.length) await env.DB.batch(stmts);
        await audit(env, me.id, 'settings.update', '', Object.keys(body).slice(0, 5).join(','));
        return ok(await getSettings(env), request, env);
      }
    }

    if (seg[1] === 'bets' && method === 'GET') {
      const clauses = ['1=1'];
      const binds = [];
      if (query.status) { clauses.push('b.status = ?'); binds.push(query.status); }
      if (query.matchId) { clauses.push('b.match_id = ?'); binds.push(query.matchId); }
      const rows = await env.DB.prepare(
        `SELECT b.*, u.username, m.title match_title FROM bets b JOIN users u ON u.id = b.user_id JOIN matches m ON m.id = b.match_id WHERE ${clauses.join(' AND ')} ORDER BY b.created_at DESC LIMIT 300`
      ).bind(...binds).all();
      return ok(rows.results.map((b) => ({
        id: b.id, userId: b.user_id, username: b.username, matchId: b.match_id, matchTitle: b.match_title,
        side: b.side, amount: b.amount, rate: b.rate, status: b.status, createdAt: b.created_at, settledAt: b.settled_at
      })), request, env);
    }
  }

  /* ============ OWNER ONLY ============ */
  if (seg[0] === 'owner') {
    const g = requireUser(me, ['owner']);
    if (g) return g;

    if (seg[1] === 'overview' && method === 'GET') {
      const q = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).first());
      return ok({
        totalUsers: (await q("SELECT COUNT(*) c FROM users WHERE role = 'user'")).c,
        admins: (await q("SELECT COUNT(*) c FROM users WHERE role = 'admin'")).c,
        totalUserBalance: (await q("SELECT COALESCE(SUM(balance),0) s FROM users WHERE role = 'user'")).s,
        totalDeposits: (await q("SELECT COALESCE(SUM(amount),0) s FROM deposits WHERE status = 'approved'")).s,
        totalWithdrawals: (await q("SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE status = 'approved'")).s,
        betVolume: (await q('SELECT COALESCE(SUM(amount),0) s FROM bets')).s,
        payouts: (await q("SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE type = 'bet_win'")).s
      }, request, env);
    }

    if (seg[1] === 'users' && method === 'POST' && !seg[2]) {
      const username = String(body.username || '').toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return bad('Username: 3-20 chars, letters/numbers/_ only', null, request, env);
      const exists = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
      if (exists) return bad('Username already taken', null, request, env);
      const role = body.role === 'admin' ? 'admin' : 'user';
      let temp = String(body.tempPassword || '');
      if (temp && temp.length < 6) return bad('Temp password must be at least 6 characters', null, request, env);
      if (!temp) temp = 'T' + crypto.getRandomValues(new Uint8Array(4)).reduce((s, b) => s + b.toString(36), '').toUpperCase().slice(0, 6);
      const balance = Math.max(0, Math.min(1000000, +body.balance || 0));
      let referredBy = null;
      if (body.referredBy) {
        const code = String(body.referredBy).toUpperCase().slice(0, 20);
        const c = await env.DB.prepare('SELECT code FROM referral_codes WHERE code = ?').bind(code).first();
        if (!c) return bad('Unknown referral code', null, request, env);
        referredBy = code;
      }
      const hash = await hashPassword(temp);
      const id = uid('u');
      const code = 'R-' + username.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
      const stmts = [
        env.DB.prepare('INSERT INTO users (id, username, password_hash, role, balance, must_change_password, referred_by, created_at) VALUES (?,?,?,?,?,1,?,?)')
          .bind(id, username, hash, role, balance, referredBy, now()),
        env.DB.prepare('INSERT INTO referral_codes (code, label, user_id, created_at) VALUES (?,?,?,?)').bind(code, username + ' personal link', id, now())
      ];
      if (balance > 0) stmts.push(env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"adjustment",?,?,NULL,?,"done",?)')
        .bind(uid('t'), id, balance, balance, 'Opening coins by owner', now()));
      await env.DB.batch(stmts);
      await audit(env, me.id, 'user.create', username, `role=${role} temp-pass issued`);
      return ok({ user: { id: id, username, balance, role }, tempPassword: temp, personalCode: code }, request, env);
    }

    if (seg[1] === 'users' && seg[2]) {
      const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(seg[2]).first();
      if (!u) return bad('User not found', null, request, env);
      if (u.role === 'owner') return bad('Not allowed on owner account', null, request, env);

      if (seg[3] === 'credit' || seg[3] === 'debit') {
        const amount = +body.amount;
        if (!validAmount(amount)) return bad('Enter a valid amount', null, request, env);
        let fresh;
        if (seg[3] === 'credit') {
          fresh = await env.DB.prepare('UPDATE users SET balance = balance + ? WHERE id = ? RETURNING balance').bind(amount, u.id).first();
          await addTxn(env, u.id, 'adjustment', amount, fresh.balance, null, String(body.note || 'Coins credited by owner').slice(0, 120));
        } else {
          fresh = await env.DB.prepare('UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ? RETURNING balance').bind(amount, u.id, amount).first();
          if (!fresh) return bad('User balance too low', null, request, env);
          await addTxn(env, u.id, 'adjustment', -amount, fresh.balance, null, String(body.note || 'Coins debited by owner').slice(0, 120));
        }
        await audit(env, me.id, 'user.' + seg[3], u.username, String(amount));
        return ok({ balance: fresh.balance }, request, env);
      }
      if (seg[3] === 'reset-password') {
        const temp = 'T' + crypto.getRandomValues(new Uint8Array(4)).reduce((s, b) => s + b.toString(36), '').toUpperCase().slice(0, 6);
        const hash = await hashPassword(temp);
        await env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, locked_until = 0, failed_count = 0 WHERE id = ?').bind(hash, u.id).run();
        await audit(env, me.id, 'user.resetPassword', u.username, 'temp-pass issued');
        return ok({ tempPassword: temp }, request, env);
      }
      if (seg[3] === 'reset-withdrawal-password') {
        await env.DB.prepare('UPDATE users SET withdrawal_hash = NULL WHERE id = ?').bind(u.id).run();
        await audit(env, me.id, 'user.resetWPassword', u.username, '');
        return ok({ cleared: true }, request, env);
      }
      if (seg[3] === 'role') {
        const role = body.role === 'admin' ? 'admin' : 'user';
        await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, u.id).run();
        await audit(env, me.id, 'user.role', u.username, role);
        return ok({ role }, request, env);
      }
    }

    if (seg[1] === 'audit' && method === 'GET') {
      const rows = await env.DB.prepare(
        'SELECT a.*, u.username actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 200'
      ).all();
      return ok(rows.results.map((r) => ({ id: r.id, actor: r.actor || 'system', action: r.action, target: r.target, details: r.details, createdAt: r.created_at })), request, env);
    }
  }

  return json({ ok: false, error: 'Unknown API route' }, 404, request, env);
}

/* ---------------- settlement engine ---------------- */
async function settleMatch(env, m, winner) {
  const bets = (await env.DB.prepare("SELECT b.*, u.username FROM bets b JOIN users u ON u.id = b.user_id WHERE b.match_id = ? AND b.status = 'pending'").bind(m.id).all()).results;
  let won = 0, lost = 0, payout = 0;
  const stmts = [env.DB.prepare('UPDATE matches SET result = ? WHERE id = ?').bind(winner, m.id)];
  for (const b of bets) {
    if (b.side === winner) {
      won++;
      const credit = +(b.amount * (1 + b.rate / 100)).toFixed(2);
      payout += credit;
      const fresh = await env.DB.prepare('UPDATE users SET balance = balance + ? WHERE id = ? RETURNING balance').bind(credit, b.user_id).first();
      stmts.push(
        env.DB.prepare("UPDATE bets SET status = 'won', settled_at = ? WHERE id = ?").bind(now(), b.id),
        env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"bet_win",?,?,?,?,"done",?)')
          .bind(uid('t'), b.user_id, credit, fresh.balance, m.title, `Toss win @${b.rate} (stake ${b.amount})`, now())
      );
    } else {
      lost++;
      const bal = await env.DB.prepare('SELECT balance FROM users WHERE id = ?').bind(b.user_id).first();
      stmts.push(
        env.DB.prepare("UPDATE bets SET status = 'lost', settled_at = ? WHERE id = ?").bind(now(), b.id),
        env.DB.prepare('INSERT INTO transactions (id, user_id, type, amount, balance_after, ref, note, status, created_at) VALUES (?,?,"bet_loss",0,?,?,?,"done",?)')
          .bind(uid('t'), b.user_id, bal.balance, m.title, `Toss lost (stake ${b.amount})`, now())
      );
    }
  }
  await env.DB.batch(stmts);
  return { won, lost, payout: +payout.toFixed(2) };
}

/* ---------------- referral stats ---------------- */
async function referralStats(env, code) {
  const users = (await env.DB.prepare("SELECT id FROM users WHERE referred_by = ? AND role = 'user'").bind(code).all()).results;
  const ids = users.map((u) => u.id);
  const q = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).first());
  const inList = ids.length ? ids : ['-'];
  const ph = inList.map(() => '?').join(',');
  const deposits = (await q(`SELECT COALESCE(SUM(amount),0) s FROM deposits WHERE status='approved' AND user_id IN (${ph})`, ...inList)).s;
  const withdrawals = (await q(`SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='approved' AND user_id IN (${ph})`, ...inList)).s;
  const volume = (await q(`SELECT COALESCE(SUM(amount),0) s FROM bets WHERE user_id IN (${ph})`, ...inList)).s;
  return { users: ids.length, deposits, withdrawals, net: +(deposits - withdrawals).toFixed(2), betVolume: volume };
}

const mapReq = (r) => ({ id: r.id, userId: r.user_id, amount: r.amount, note: r.note, status: r.status, createdAt: r.created_at, processedBy: r.processed_by, processedAt: r.processed_at, reason: r.reason || null });
