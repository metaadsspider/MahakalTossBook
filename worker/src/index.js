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
      console.error('Worker request failed', request.method, new URL(request.url).pathname, e.name);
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
  const origin = (env.ALLOWED_ORIGIN || 'https://mahakal-toss-book.vercel.app').trim().replace(/\/+$/, '');
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin,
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
const archived = u => u.archive_version?.startsWith('removed:') || false;
const version = u => [u.password_hash.split('$')[1], u.withdrawal_hash?.split('$')[1], u.role].join(':') + (u.archive_version || '');
async function signToken(user, env) {
  const head = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({ uid: user.id, v: version(user), exp: Math.floor(now()/1000) + 43200 })));
  const key = await hmacKey(env);
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(head + '.' + payload))));
  return `${head}.${payload}.${sig}`;
}
async function verifyToken(tokenStr, env) {
  try {
    if (!env.JWT_SECRET || tokenStr.split('.').length !== 3) return null;
    const [h, p, s] = tokenStr.split('.');
    const sig = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    if (b64url(sig) !== s) return null;
    const key = await hmacKey(env);
    if (!(await crypto.subtle.verify('HMAC', key, sig, enc.encode(h + '.' + p)))) return null;
    const payload = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')));
    if (!Number.isFinite(payload.exp) || payload.exp * 1000 <= now()) return null;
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
const TEXT_SETTINGS = ['site_name', 'site_logo_url', 'telegram_recovery_url', 'telegram_id_url', 'telegram_deposit_url', 'telegram_withdraw_url', 'referral_note'];

function pubUser(u) {
  return {
    id: u.id, username: u.username, role: u.role, balance: u.balance,
    mustChangePassword: !!u.must_change_password,
    hasWithdrawalPassword: !!u.withdrawal_hash,
    archived: archived(u), tcAccepted: !!u.tc_accepted, banned: !!u.banned,
    referredBy: u.referred_by,
    personalCode: u.personal_code || 'R-' + u.username.toUpperCase().slice(0,18),
    totalDeposited: u.total_deposited, totalWithdrawn: u.total_withdrawn,
    createdAt: u.created_at, lastLoginAt: u.last_login_at
  };
}

/* ---------------- rate limit (per IP / per minute) ---------------- */
async function rateLimit(request, env) {
  const ip = request.headers.get('X-Client-IP') || 'unknown';
  const limit = +(env.RATE_LIMIT_PER_MIN || 60);
  const windowStart = Math.floor(now() / 60000) * 60000;
  const row = await env.DB.prepare(`INSERT INTO rate_limits(key,window_start,count) VALUES (?,?,1)
    ON CONFLICT(key) DO UPDATE SET window_start=excluded.window_start,
    count=CASE WHEN window_start=excluded.window_start THEN count+1 ELSE 1 END
    WHERE window_start<>excluded.window_start OR count<? RETURNING count`).bind(ip,windowStart,limit).first();
  return !!row;
}

/* ---------------- auth ---------------- */
async function authUser(request, env) {
  const h = request.headers.get('Authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  const payload = await verifyToken(h.slice(7), env);
  if (!payload) return null;
  const user = await env.DB.prepare('SELECT *, (SELECT code FROM referral_codes WHERE user_id=users.id ORDER BY created_at LIMIT 1) personal_code FROM users WHERE id = ?').bind(payload.uid).first();
  return user && !archived(user) && payload.v === version(user) ? user : null;
}
function requireUser(u, request, env, roles) {
  if (!u) return json({ok:false,error:'Session expired. Please log in again.',code:'expired'},401,request,env);
  if (u.banned) return json({ok:false,error:'Your ID is banned. Contact support.',code:'banned'},403,request,env);
  if (roles && !roles.includes(u.role)) return json({ok:false,error:'Not allowed'},403,request,env);
}

async function audit(env, actorId, action, target, details) {
  await env.DB.prepare('INSERT INTO audit_log (id, actor_id, action, target, details, created_at) VALUES (?,?,?,?,?,?)')
    .bind(uid('a'), actorId, action, target, details || '', now()).run();
}


// All writes in a D1 batch commit or roll back together. A unique inserted
// row gates subsequent writes so a failed condition never changes a balance.
async function reserve(env, userId, amount, id, insert, type, ref, note) {
  const table = type === 'bet' ? 'bets' : 'withdrawals';
  const [created,,ledger] = await env.DB.batch([
    insert,
    env.DB.prepare(`UPDATE users SET balance=round(balance-?,2) WHERE id=? AND EXISTS(SELECT 1 FROM ${table} WHERE id=?)`).bind(amount,userId,id),
    env.DB.prepare(`INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,status,created_at)
      SELECT ?,id,?,?,balance,?,?,?,? FROM users WHERE id=? AND EXISTS(SELECT 1 FROM ${table} WHERE id=?)
      RETURNING balance_after`).bind(uid('t'),type,-amount,ref,note,type==='bet'?'done':'pending',now(),userId,id)
  ]);
  return created.meta.changes ? ledger.results[0].balance_after : null;
}

const validAmount = (v) => typeof v === 'number' && isFinite(v) && v > 0 && v < 10000000 && v === +v.toFixed(2);

/* ---------------- match view ---------------- */
function matchView(m, poolRow, s) {
  return {
    id: m.id, title: m.title, sport: m.sport, badge: m.badge,
    teamA: { name: m.team_a, logo: m.team_a_logo, grad: m.team_a_grad },
    teamB: { name: m.team_b, logo: m.team_b_logo, grad: m.team_b_grad },
    endTime: m.end_time, settledAt: m.settled_at || (m.result ? m.end_time : null), rate: m.rate, result: m.result, createdAt: m.created_at,
    state: m.result ? 'settled' : now() >= m.end_time ? 'ended' : 'open',
    hasBets: !!poolRow?.records, pool: poolRow ? poolRow.c : 0, volume: poolRow ? poolRow.v : 0,
    minBet: +(s.min_bet || 10), maxBet: +(s.max_bet || 50000)
  };
}

/* ---------------- router ---------------- */
async function handle(request, env) {
  const key = env.GATEWAY_SECRET;
  const supplied = request.headers.get('X-Gateway-Key') || '';
  if (!/^[a-f0-9]{64}$/i.test(key || '') || !/^[a-f0-9]{64}$/i.test(supplied) ||
      !crypto.subtle.timingSafeEqual(enc.encode(key),enc.encode(supplied))) {
    return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  }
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
    if (request.body) {
      try { body = JSON.parse((await request.text()) || '{}'); } catch { body = null; }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('Invalid request body', null, request, env);
    }
  }
  const query = Object.fromEntries(url.searchParams);
  const me = await authUser(request, env);

  /* ============ ONE-TIME SETUP: create owner ============ */
  if (path === '/setup' && method === 'POST') {
    const any = await env.DB.prepare('SELECT COUNT(*) c FROM users').first();
    if (any.c > 0) return bad('Setup already completed', null, request, env);
    const username = String(env.OWNER_USERNAME || 'owner').trim().toLowerCase();
    const password = String(env.OWNER_PASSWORD || '');
    if (!env.JWT_SECRET || !password) return bad('Configure Worker secrets before setup', null, request, env);
    if (!/^[a-z0-9_]{3,20}$/.test(username) || password.length < 6) return bad('Invalid username or password (min 6 chars)', null, request, env);
    const hash = await hashPassword(password);
    const id = uid('u');
    const [created] = await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, username, password_hash, role, must_change_password, created_at) SELECT ?,?,?,?,1,? WHERE NOT EXISTS(SELECT 1 FROM users)').bind(id,username,hash,'owner',now()),
      env.DB.prepare('INSERT INTO referral_codes(code,label,user_id,created_at) SELECT ?,?,id,? FROM users WHERE id=?').bind('R-'+username.toUpperCase().slice(0,18),username+' personal link',now(),id)
    ]);
    if (!created.meta.changes) return bad('Setup already completed',null,request,env);
    return ok({ created: true, username }, request, env);
  }

  /* ============ PUBLIC ============ */
  if (path === '/settings' && method === 'GET') {
    const s = await getSettings(env);
    if (!me || me.banned) return ok({
      site_name:s.site_name, site_logo_url:s.site_logo_url,
      telegram_id_url:s.telegram_id_url, telegram_recovery_url:s.telegram_recovery_url || ''
    },request,env);
    return ok({
      site_name: s.site_name, site_logo_url: s.site_logo_url,
      telegram_recovery_url: s.telegram_recovery_url || '', telegram_id_url: s.telegram_id_url, telegram_deposit_url: s.telegram_deposit_url,
      telegram_withdraw_url: s.telegram_withdraw_url, referral_note: s.referral_note,
      min_bet: +s.min_bet, max_bet: +s.max_bet, min_deposit: +s.min_deposit, min_withdraw: +s.min_withdraw
    }, request, env);
  }

  /* ============ AUTH ============ */
  if (path === '/auth/login' && method === 'POST') {
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) return bad('Enter username and password', null, request, env);
    if (!env.JWT_SECRET) return json({ok:false,error:'Missing Worker JWT_SECRET'},503,request,env);
    const u = await env.DB.prepare('SELECT *, (SELECT code FROM referral_codes WHERE user_id=users.id ORDER BY created_at LIMIT 1) personal_code FROM users WHERE username = ?').bind(username).first();

    // brute force lockout (layer 2)
    const lockout = u && u.locked_until > now();
    if (lockout) {
      const mins = Math.ceil((u.locked_until - now()) / 60000);
      return json({ ok: false, error: `Too many failed attempts. ID locked for ${mins} more min (brute-force protection).`, code: 'locked' }, 423, request, env);
    }
    if (!u) return json({ ok: false, error: 'Invalid username or password' }, 401, request, env);

    const good = await verifyPassword(password, u.password_hash);
    await env.DB.prepare('INSERT INTO login_attempts (username, ip, success, created_at) VALUES (?,?,?,?)')
      .bind(username, request.headers.get('X-Client-IP') || 'unknown', good ? 1 : 0, now()).run();

    if (!good) {
      const max = +env.MAX_LOGIN_FAILS || 5;
      const mins = +env.LOCK_MINUTES || 15;
      const failure = await env.DB.prepare(`UPDATE users SET
        locked_until=CASE WHEN failed_count+1>=? THEN ? ELSE 0 END,
        failed_count=CASE WHEN failed_count+1>=? THEN 0 ELSE failed_count+1 END
        WHERE id=? AND locked_until<=? RETURNING failed_count,locked_until`)
        .bind(max,now()+mins*60000,max,u.id,now()).first();
      const error = !failure || failure.locked_until ? `Too many failed attempts. ID locked for ${mins} min.` :
        `Invalid username or password. ${max-failure.failed_count} attempt(s) left before lock.`;
      return json({ok:false,error},401,request,env);
    }
    if (archived(u)) return json({ok:false,error:'Account removed. Contact support.'},403,request,env);
    if (u.banned) return json({ ok: false, error: 'Your ID is banned. Contact support on Telegram.', code: 'banned' }, 403, request, env);
    const invite=String(body.referralCode||'').trim().toUpperCase();
    const login=await env.DB.prepare(`UPDATE users SET failed_count=0,locked_until=0,last_login_at=?,
      referred_by=CASE WHEN role='user' AND last_login_at IS NULL AND referred_by IS NULL
        AND EXISTS(SELECT 1 FROM referral_codes c JOIN users inviter ON inviter.id=c.user_id
          WHERE c.code=? AND inviter.id<>users.id AND inviter.banned=0 AND COALESCE(inviter.archive_version,'') NOT LIKE 'removed:%')
        THEN ? ELSE referred_by END WHERE id=? RETURNING referred_by`).bind(now(),invite,invite,u.id).first();
    u.referred_by=login.referred_by;
    return ok({ token: await signToken(u, env), user: pubUser(u) }, request, env);
  }

  /* ============ AUTHED (user) ============ */
  const guard = requireUser(me, request, env);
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
    if (me.withdrawal_hash && await verifyPassword(np, me.withdrawal_hash)) return bad('Choose a different password from your withdrawal password', null, request, env);
    const hash = await hashPassword(np);
    const change = await env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ? AND password_hash=?').bind(hash, me.id, me.password_hash).run();
    if (!change.meta.changes) return requireUser(null,request,env);
    return ok({ changed: true, token: await signToken({ ...me, password_hash: hash }, env) }, request, env);
  }

  if (path === '/auth/set-withdrawal-password' && method === 'POST') {
    if (me.withdrawal_hash) return bad('Withdrawal password already set. Use change instead.', null, request, env);
    const p = String(body.password || '');
    if (p.length < 4) return bad('Withdrawal password must be at least 4 characters', null, request, env);
    if (await verifyPassword(p, me.password_hash)) return bad('Withdrawal password must be different from login password', null, request, env);
    const hash = await hashPassword(p);
    const change = await env.DB.prepare('UPDATE users SET withdrawal_hash = ? WHERE id = ? AND password_hash=? AND withdrawal_hash IS ?').bind(hash,me.id,me.password_hash,me.withdrawal_hash).run();
    if (!change.meta.changes) return requireUser(null,request,env);
    return ok({ set: true, token: await signToken({ ...me, withdrawal_hash: hash }, env) }, request, env);
  }

  if (path === '/auth/change-withdrawal-password' && method === 'POST') {
    if (!me.withdrawal_hash) return bad('No withdrawal password set yet', null, request, env);
    if (!(await verifyPassword(body.oldPassword || '', me.withdrawal_hash))) return bad('Current withdrawal password is wrong', null, request, env);
    const np = String(body.newPassword || '');
    if (np.length < 4) return bad('New withdrawal password must be at least 4 characters', null, request, env);
    if (np === body.oldPassword) return bad('New withdrawal password must be different', null, request, env);
    if (await verifyPassword(np, me.password_hash)) return bad('Withdrawal password must be different from login password', null, request, env);
    const hash = await hashPassword(np);
    const change = await env.DB.prepare('UPDATE users SET withdrawal_hash = ? WHERE id = ? AND password_hash=? AND withdrawal_hash IS ?').bind(hash,me.id,me.password_hash,me.withdrawal_hash).run();
    if (!change.meta.changes) return requireUser(null,request,env);
    return ok({ changed: true, token: await signToken({ ...me, withdrawal_hash: hash }, env) }, request, env);
  }

  /* ----- matches & bets ----- */
  if (me.must_change_password || !me.withdrawal_hash || !me.tc_accepted) {
    return json({ok:false, error:'Complete account setup first', code:'onboarding'},403,request,env);
  }

  if (path === '/matches' && method === 'GET') {
    const s = await getSettings(env,['min_bet','max_bet']);
    if (query.view==='home') {
      // Match the two-hour window on Home, including delayed results and no-toss refunds.
      // Materialize candidate IDs before looking up the current player's stakes.
      // Group by +match_id so SQLite uses the settlement time range instead of
      // scanning every historical bet in match_id order.
      const cutoff=now()-7200000;
      const rows=await env.DB.prepare(`WITH recent AS MATERIALIZED (
          SELECT match_id id,max(settled_at) stamp FROM bets WHERE settled_at>? GROUP BY +match_id
        ), abandoned AS MATERIALIZED (
          SELECT target id,max(created_at) stamp FROM audit_log
          WHERE action='match.abandon' AND created_at>? GROUP BY target
        ), candidates AS (
          SELECT id FROM matches WHERE visible=1 AND result IS NULL
          UNION SELECT id FROM matches WHERE visible=1 AND end_time>?
          UNION SELECT id FROM recent
          UNION SELECT id FROM abandoned
        )
        SELECT m.*,CASE WHEN m.result='VOID' THEN coalesce(a.stamp,
          (SELECT created_at FROM audit_log WHERE action='match.abandon' AND target=m.id LIMIT 1))
          WHEN m.result IS NOT NULL THEN coalesce(r.stamp,
          (SELECT max(settled_at) FROM bets WHERE match_id=m.id)) END settled_at,
          coalesce(round(sum(b.amount) FILTER(WHERE b.side='A'),2),0) mine_a,
          coalesce(round(sum(b.amount) FILTER(WHERE b.side='B'),2),0) mine_b
        FROM candidates c CROSS JOIN matches m ON m.id=c.id
        LEFT JOIN recent r ON r.id=m.id LEFT JOIN abandoned a ON a.id=m.id
        LEFT JOIN bets b ON b.user_id=? AND b.match_id=m.id AND b.status!='cancelled'
        WHERE m.visible=1 GROUP BY m.id ORDER BY m.end_time`).bind(cutoff,cutoff,cutoff,me.id).all();
      return ok(rows.results.map(m=>{
        const {pool,volume,hasBets,...card}=matchView(m,null,s);
        return {...card,myStake:{A:m.mine_a,B:m.mine_b}};
      }),request,env);
    }
    const rows = await env.DB.prepare(`SELECT m.*,CASE WHEN m.result='VOID' THEN
          (SELECT created_at FROM audit_log WHERE action='match.abandon' AND target=m.id LIMIT 1)
          ELSE max(b.settled_at) END settled_at,count(b.id) records,count(b.id) FILTER(WHERE b.status!='cancelled') c,
          coalesce(sum(b.amount) FILTER(WHERE b.status!='cancelled'),0) v,
          coalesce(round(sum(b.amount) FILTER(WHERE b.user_id=? AND b.side='A' AND b.status!='cancelled'),2),0) mine_a,
          coalesce(round(sum(b.amount) FILTER(WHERE b.user_id=? AND b.side='B' AND b.status!='cancelled'),2),0) mine_b
          FROM matches m
          LEFT JOIN bets b ON b.match_id=m.id WHERE m.visible=1 GROUP BY m.id ORDER BY m.end_time ASC`).bind(me.id,me.id).all();
    const out = rows.results.map(m=>({...matchView(m,m,s),myStake:{A:m.mine_a,B:m.mine_b}}));
    return ok(out, request, env);
  }

  if (path === '/bets' && method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT b.*, m.title match_title, m.team_a, m.team_b, m.result, m.end_time, m.visible FROM bets b JOIN matches m ON m.id = b.match_id WHERE b.user_id = ? ${query.view==='pending' ? "AND b.status='pending'" : ''} ORDER BY b.created_at DESC`
    ).bind(me.id).all();
    return ok(rows.results.map((b) => ({
      id: b.id, matchId: b.match_id, side: b.side, amount: b.amount, rate: b.rate, status: b.status,
      createdAt: b.created_at, settledAt: b.settled_at, matchTitle: b.match_title,
      endTime:b.end_time, visible:!!b.visible, teamA: b.team_a, teamB: b.team_b, result: b.result,
      state: b.result ? 'settled' : now()>=b.end_time ? 'ended' : 'open'
    })), request, env);
  }

  if (method==='POST' && seg.length===3 && seg[0]==='bets' && ['edit','cancel'].includes(seg[2])) {
    const cancel=seg[2]==='cancel';
    const previous=await env.DB.prepare(`SELECT b.*,m.title,m.team_a,m.team_b,m.end_time,m.result,m.visible
      FROM bets b JOIN matches m ON m.id=b.match_id WHERE b.id=? AND b.user_id=?`).bind(seg[1],me.id).first();
    if (!previous || previous.status!=='pending' || !previous.visible || previous.result || previous.end_time<=now())
      return bad('Bet unavailable or betting closed',null,request,env);
    if (body.previousSide!==previous.side || body.previousAmount!==previous.amount)
      return bad('Bet changed. Review the latest details.',null,request,env);
    const side=cancel?previous.side:body.side;
    const amount=cancel?previous.amount:body.amount;
    if (!cancel) {
      const limits=await getSettings(env,['min_bet','max_bet']);
      if (!['A','B'].includes(side)) return bad('Choose a team',null,request,env);
      if (!validAmount(amount) || amount<+limits.min_bet || amount>+limits.max_bet)
        return bad('Stake must be between ₹'+limits.min_bet+' and ₹'+limits.max_bet+' with at most two decimals',null,request,env);
      if (amount===previous.amount && side===previous.side) return bad('No changes to save',null,request,env);
    }
    const delta=cancel?previous.amount:(Math.round(previous.amount*100)-Math.round(amount*100))/100;
    const stamp=now(), tx=uid('t');
    const team=pick=>pick==='A'?previous.team_a:previous.team_b;
    const note=cancel?'Cancelled · '+team(side):team(previous.side)+' ₹'+previous.amount+' → '+team(side)+' ₹'+amount;
    // The conditional ledger insert and all dependent writes run as one D1 batch.
    // A stale form, simultaneous settlement or a second cancellation cannot issue a refund.
    const [ledger]=await env.DB.batch([
      env.DB.prepare(`INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,created_at)
        SELECT ?,u.id,?,?,round(u.balance+?,2),m.title,?,? FROM bets b
        JOIN users u ON u.id=b.user_id JOIN matches m ON m.id=b.match_id
        WHERE b.id=? AND u.id=? AND b.status='pending' AND b.side=? AND b.amount=?
          AND u.balance>=? AND u.banned=0 AND m.visible=1 AND m.result IS NULL
          AND m.end_time > (julianday('now')-2440587.5)*86400000 RETURNING balance_after`)
        .bind(tx,cancel?'refund':'bet_edit',delta,delta,note,stamp,previous.id,me.id,previous.side,previous.amount,-delta),
      env.DB.prepare(`UPDATE users SET balance=round(balance+?,2) WHERE id=? AND EXISTS(SELECT 1 FROM transactions WHERE id=?)`)
        .bind(delta,me.id,tx),
      env.DB.prepare(`UPDATE bets SET side=?,amount=?,status=?,settled_at=? WHERE id=? AND user_id=?
        AND EXISTS(SELECT 1 FROM transactions WHERE id=?)`)
        .bind(side,amount,cancel?'cancelled':'pending',cancel?stamp:null,previous.id,me.id,tx),
      env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
        SELECT ?,?,?,?,?,? FROM transactions WHERE id=?`).bind(uid('a'),me.id,'bet.'+seg[2],previous.id,note,stamp,tx)
    ]);
    if (!ledger.results.length) return bad('Bet changed, betting closed or insufficient balance. Check your bets.',null,request,env);
    return ok({balance:ledger.results[0].balance_after,delta},request,env);
  }

  if (path === '/bets' && method === 'POST') {
    const s = await getSettings(env, ['min_bet', 'max_bet']);
    const amount = +body.amount;
    if (body.side !== 'A' && body.side !== 'B') return bad('Choose a team', null, request, env);
    if (!validAmount(amount) || amount < +s.min_bet) return bad(`Minimum bet is ${s.min_bet}`, null, request, env);
    if (amount > +s.max_bet) return bad(`Maximum bet is ${s.max_bet}`, null, request, env);
    if (!body.matchId) return bad('Choose a match', null, request, env);
    const m = await env.DB.prepare('SELECT * FROM matches WHERE id = ? AND visible = 1').bind(body.matchId).first();
    if (!m) return bad('Match not found', null, request, env);
    if (m.result || now() >= m.end_time) return bad('Betting closed for this match (toss time reached)', null, request, env);

    const betId = uid('b');
    const insert = env.DB.prepare(`INSERT INTO bets(id,user_id,match_id,side,amount,rate,created_at)
      SELECT ?,u.id,m.id,?,?,m.rate,? FROM users u,matches m
      WHERE u.id=? AND u.balance>=? AND m.id=? AND m.visible=1 AND m.result IS NULL
        AND m.end_time > (julianday('now')-2440587.5)*86400000`)
      .bind(betId,body.side,amount,now(),me.id,amount,m.id);
    const balance = await reserve(env,me.id,amount,betId,insert,'bet',m.title,`${body.side==='A'?m.team_a:m.team_b} (toss)`);
    if (balance === null) return bad('Insufficient balance or betting closed',null,request,env);
    return ok({bet:{id:betId},balance,potentialWin:Math.round(amount*(100+m.rate))/100},request,env);
  }

  if (path === '/passbook' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC,rowid DESC LIMIT 300').bind(me.id).all();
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
    const inserted = await env.DB.prepare(`INSERT INTO deposits (id,user_id,amount,note,status,created_at)
      SELECT ?,id,?,?,'pending',? FROM users WHERE id=? AND archive_version IS ?`)
      .bind(id, amount, String(body.note).trim().slice(0, 120), now(),me.id,me.archive_version).run();
    if (!inserted.meta.changes) return bad('Account changed. Sign in again.',null,request,env);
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
    const id = uid('w');
    const insert = env.DB.prepare(`INSERT INTO withdrawals(id,user_id,amount,note,created_at)
      SELECT ?,id,?,?,? FROM users WHERE id=? AND balance>=? AND withdrawal_hash=?
      AND NOT EXISTS(SELECT 1 FROM withdrawals WHERE user_id=? AND status='pending')`)
      .bind(id,amount,String(body.note||'').trim().slice(0,120),now(),me.id,amount,me.withdrawal_hash,me.id);
    const balance = await reserve(env,me.id,amount,id,insert,'withdraw',id,'Withdrawal requested');
    if (balance === null) return bad('Insufficient balance or withdrawal already pending',null,request,env);
    return ok({ request: { id, amount }, telegram: s.telegram_withdraw_url }, request, env);
  }

  /* ----- my referral ----- */
  if (path === '/referral/me' && method === 'GET') {
    const existing = await env.DB.prepare('SELECT code FROM referral_codes WHERE user_id=? ORDER BY created_at LIMIT 1').bind(me.id).first();
    const code = existing?.code || 'R-' + me.id.slice(2,18).toUpperCase();
    await env.DB.prepare('INSERT OR IGNORE INTO referral_codes (code, label, user_id, created_at) VALUES (?,?,?,?)')
      .bind(code, me.username + ' personal link', me.id, now()).run();
    const stats = (await referralRows(env,code))[0];
    return ok({ code, link: (env.SITE_BASE_URL || env.ALLOWED_ORIGIN || 'https://mahakal-toss-book.vercel.app').replace(/\/+$/, '') + '/?ref=' + code, stats }, request, env);
  }

  /* ============ ADMIN / OWNER PANEL ============ */
  if (seg[0] === 'admin') {
    const g = requireUser(me, request, env, ['admin', 'owner']);
    if (g) return g;

    if (seg[1] === 'stats' && method === 'GET') {
      const dayAgo = now() - 86400000;
      const q = (sql, ...b) => b.length ? env.DB.prepare(sql).bind(...b).first() : env.DB.prepare(sql).first();
      const totals=await q(`SELECT
        count(*) FILTER(WHERE coalesce(archive_version,'') NOT LIKE 'removed:%') totalUsers,
        count(*) FILTER(WHERE banned=1 AND coalesce(archive_version,'') NOT LIKE 'removed:%') bannedUsers,
        coalesce(sum(balance),0) totalBalance,coalesce(sum(total_deposited),0) totalDeposited,
        coalesce(sum(total_withdrawn),0) totalWithdrawn FROM users WHERE role='user'`);
      const today=await q(`SELECT count(*) todayBets,coalesce(sum(amount),0) todayVolume
        FROM bets WHERE status<>'cancelled' AND created_at>?`,dayAgo);
      return ok({
        ...totals,...today,
        pendingDeposits: (await q("SELECT COUNT(*) c FROM deposits WHERE status = 'pending'")).c,
        pendingWithdrawals: (await q("SELECT COUNT(*) c FROM withdrawals WHERE status = 'pending'")).c,
        openBets: (await q("SELECT COUNT(*) c FROM bets WHERE status = 'pending'")).c
      }, request, env);
    }

    if (seg[1] === 'matches') {
      const s = await getSettings(env, ['min_bet', 'max_bet']);
      if (method === 'GET') {
        const rows = await env.DB.prepare(`SELECT m.*,max(b.settled_at) settled_at,count(b.id) records,count(b.id) FILTER(WHERE b.status!='cancelled') c,
          coalesce(sum(b.amount) FILTER(WHERE b.status!='cancelled'),0) v FROM matches m
          LEFT JOIN bets b ON b.match_id=m.id WHERE m.visible=1 GROUP BY m.id ORDER BY m.created_at DESC`).all();
        const out = rows.results.map(m=>matchView(m,m,s));
        return ok(out, request, env);
      }
      const editing = method === 'PUT' && seg.length === 3;
      const unlocked = 'id=? AND visible=1 AND result IS NULL AND NOT EXISTS(SELECT 1 FROM bets WHERE match_id=matches.id)';
      const conflict = () => bad('Match changed, has bets or is settled. Refresh the list.',null,request,env);
      if (editing || (method === 'POST' && !seg[2])) {
        const title = String(body.title || '').trim().toUpperCase().slice(0, 60);
        const teamA = String(body.teamA || '').trim().toUpperCase().slice(0, 40);
        const teamB = String(body.teamB || '').trim().toUpperCase().slice(0, 40);
        const end = +new Date(body.endTime).getTime();
        if (!title || !teamA || !teamB || !end) return bad('Fill title, both teams and end time', null, request, env);
        if (end <= now()) return bad('End time must be in the future', null, request, env);
        const rate = Number(body.rate ?? 95);
        if (!validAmount(rate) || rate < 50 || rate > 200) return bad('Rate must be between 50 and 200',null,request,env);
        if (teamA === teamB) return bad('Choose different teams',null,request,env);
        const id = uid('m');
        const colors = ['blue','red','maroon','purple','green','gold'];
        const values = [title,['popular','live_soon'].includes(body.badge)?body.badge:'',
          teamA,String(body.logoA||'').slice(0,300),colors.includes(body.gradA)?body.gradA:'blue',
          teamB,String(body.logoB||'').slice(0,300),colors.includes(body.gradB)?body.gradB:'red',end,rate];
        if (editing) {
          // Rotate the ID so stale bet slips and old result dialogs cannot target the revised fixture.
          const [updated] = await env.DB.batch([
            env.DB.prepare(`UPDATE matches SET id=?,title=?,badge=?,team_a=?,team_a_logo=?,team_a_grad=?,
              team_b=?,team_b_logo=?,team_b_grad=?,end_time=?,rate=? WHERE ${unlocked}`).bind(id,...values,seg[2]),
            env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
              SELECT ?,?,'match.edit',?,?,? WHERE changes()=1`).bind(uid('a'),me.id,seg[2],JSON.stringify({id,title,teamA,teamB,end,rate}),now())
          ]);
          if (!updated.meta.changes) return conflict();
          return ok({id},request,env);
        }
        await env.DB.prepare(`INSERT INTO matches (id,title,badge,team_a,team_a_logo,team_a_grad,team_b,team_b_logo,team_b_grad,end_time,rate,sport,visible,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,'CRICKET',1,?)`).bind(id,...values,now()).run();
        await audit(env, me.id, 'match.create', title, `A=${teamA} B=${teamB} rate=${rate}`);
        return ok({ id }, request, env);
      }
      if (method === 'DELETE' && seg.length === 3) {
        const deleting = query.permanent === '1';
        const [changed] = await env.DB.batch([
          env.DB.prepare((deleting?'DELETE FROM matches WHERE ':'UPDATE matches SET visible=0 WHERE ')+unlocked).bind(seg[2]),
          env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
            SELECT ?,?,?,?,'',? WHERE changes()=1`).bind(uid('a'),me.id,deleting?'match.delete':'match.hide',seg[2],now())
        ]);
        if (!changed.meta.changes) return conflict();
        return ok(deleting?{deleted:true}:{hidden:true},request,env);
      }
      if (method==='POST' && seg.length===4 && seg[3]==='abandon') {
        if (body.noToss!==true) return bad('Confirm that no toss took place',null,request,env);
        const summary=await abandonMatch(env,seg[2],me.id);
        if (!summary) return bad('Match unavailable, already settled or abandoned',null,request,env);
        return ok(summary,request,env);
      }
      if (method === 'POST' && seg[2] && seg[3] === 'result') {
        const m = await env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(seg[2]).first();
        if (!m) return bad('Match not found', null, request, env);
        if (m.result) return bad('Result already set', null, request, env);
        if (body.winner !== 'A' && body.winner !== 'B') return bad('Pick the toss winner', null, request, env);
        const res = await settleMatch(env,m,body.winner,me.id);
        if (!res) return bad('Result already set',null,request,env);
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

        if (!['approve','reject'].includes(seg[3])) return bad('Invalid action',null,request,env);
        const approve = seg[3]==='approve';
        const deposit = table==='deposits';
        const marker = uid('a');
        const gate = 'EXISTS(SELECT 1 FROM audit_log WHERE id=?)';
        const status = approve?'approved':'rejected';
        const batch = [
          env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
            SELECT ?,?,?,?,?,? FROM ${table} WHERE id=? AND status='pending'`)
            .bind(marker,me.id,table.slice(0,-1)+'.'+seg[3],u.username,req.id+' '+req.amount,now(),req.id),
          env.DB.prepare(`UPDATE ${table} SET status=?,processed_by=?,processed_at=?,reason=? WHERE id=? AND ${gate}`)
            .bind(status,me.username,now(),approve?'':String(body.reason||'Rejected').slice(0,120),req.id,marker)
        ];
        if (deposit === approve) {
          batch.push(
            env.DB.prepare(`UPDATE users SET balance=round(balance+?,2),total_deposited=round(total_deposited+?,2) WHERE id=? AND ${gate}`)
              .bind(req.amount,deposit?req.amount:0,u.id,marker),
            env.DB.prepare(`INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,created_at)
              SELECT ?,id,?,?,balance,?,?,? FROM users WHERE id=? AND ${gate}`)
              .bind(uid('t'),deposit?'deposit':'refund',req.amount,req.id,deposit?'Deposit verified':'Withdrawal refunded',now(),u.id,marker)
          );
        }
        if (!deposit) {
          if (approve) batch.push(env.DB.prepare(`UPDATE users SET total_withdrawn=round(total_withdrawn+?,2) WHERE id=? AND ${gate}`).bind(req.amount,u.id,marker));
          batch.push(env.DB.prepare(`UPDATE transactions SET status=?, note=? WHERE id=(
            SELECT id FROM transactions WHERE user_id=? AND type='withdraw' AND status='pending'
            AND (ref=? OR (ref IS NULL AND amount=?)) ORDER BY ref IS NULL,created_at LIMIT 1) AND ${gate}`)
            .bind(approve?'done':'rejected',approve?'Withdrawal paid':'Withdrawal rejected',u.id,req.id,-req.amount,marker));
        }
        const [claimed] = await env.DB.batch(batch);
        if (!claimed.meta.changes) return bad('Request not pending',null,request,env);
        return ok({[status]:true},request,env);
      }
    }

    if (seg[1] === 'users' && seg.length===4 && ['archive','restore'].includes(seg[3]) && method==='POST') {
      const remove = seg[3]==='archive';
      const marker = (remove?'removed:':'restored:') + crypto.randomUUID();
      const [result] = await env.DB.batch([
        env.DB.prepare(`UPDATE users SET archive_version=? WHERE id=? AND role='user'
          AND COALESCE(archive_version LIKE 'removed:%',0)=?
          AND (?=0 OR (balance=0
            AND NOT EXISTS(SELECT 1 FROM bets WHERE user_id=users.id AND status='pending')
            AND NOT EXISTS(SELECT 1 FROM deposits WHERE user_id=users.id AND status='pending')
            AND NOT EXISTS(SELECT 1 FROM withdrawals WHERE user_id=users.id AND status='pending')))
          RETURNING id`).bind(marker,seg[2],+!remove,+remove),
        env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
          SELECT ?,?,?,username,?,? FROM users WHERE id=? AND archive_version=?`)
          .bind(uid('a'),me.id,'user.'+seg[3],seg[2],now(),seg[2],marker)
      ]);
      if (!result.results.length) return bad(remove?'Check the account is current, with zero balance and no pending bets or payments.':'Removed user not found',null,request,env);
      return ok({archived:remove},request,env);
    }
    if (seg[1] === 'users' && method === 'GET') {
      const rows = await env.DB.prepare(
        `SELECT *, (SELECT code FROM referral_codes WHERE user_id=users.id ORDER BY created_at LIMIT 1) personal_code FROM users WHERE role IN ('user','admin') AND COALESCE(archive_version LIKE 'removed:%',0)=${query.archived==='1'?1:0} ${query.role==='admin'? "AND role='admin'" : query.role==='user'?"AND role='user'":''} ${query.q ? 'AND username LIKE ?' : ''} ORDER BY balance DESC LIMIT 500`
      ).bind(...(query.q ? ['%' + query.q.toLowerCase() + '%'] : [])).all();
      return ok(rows.results.map(pubUser), request, env);
    }
    if (seg[1] === 'users' && seg[2] && method === 'PATCH') {
      const code = body.referredBy ? String(body.referredBy).toUpperCase().slice(0, 20) : null;
      if (code) {
        const exists = await env.DB.prepare('SELECT code FROM referral_codes WHERE code = ? AND (user_id IS NULL OR user_id<>?)').bind(code,seg[2]).first();
        if (!exists) return bad('Unknown referral code', null, request, env);
      }
      const updated = await env.DB.prepare('UPDATE users SET referred_by = ? WHERE id = ? AND role = ? AND COALESCE(archive_version,\'\') NOT LIKE \'removed:%\'').bind(code, seg[2], 'user').run();
      if (!updated.meta.changes) return bad('Player not found',null,request,env);
      return ok({ updated: true }, request, env);
    }
    if (seg[1] === 'users' && seg[2] && ['ban','unban'].includes(seg[3]) && method === 'POST') {
      const banned = seg[3] === 'ban';
      const update = await env.DB.prepare("UPDATE users SET banned = ? WHERE id = ? AND role IN ('user','admin') AND id<>? AND COALESCE(archive_version,'') NOT LIKE 'removed:%'")
        .bind(+banned,seg[2],me.id).run();
      if (!update.meta.changes) return bad('Cannot change this account',null,request,env);
      await audit(env,me.id,'user.'+seg[3],seg[2],String(body.reason || '').slice(0,120));
      return ok(banned ? {banned:true} : {unbanned:true},request,env);
    }

    if (seg[1] === 'referrals') {
      if (method === 'GET') {
        return ok(await referralRows(env),request,env);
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
      if (me.role !== 'owner') return json({ok:false,error:'Only the owner can access settings'},403,request,env);
      if (method === 'GET') return ok(await getSettings(env), request, env);
      if (method === 'PUT') {
        if (body.telegram_recovery_url && !/^https:\/\/t\.me\/[a-z][a-z0-9_]{3,31}$/i.test(body.telegram_recovery_url))
          return bad('Use a direct Telegram support link',null,request,env);
        const limits = {...await getSettings(env), ...body};
        if (NUM_SETTINGS.some(k => !validAmount(+limits[k]) || +limits[k] < 1 || +limits[k] > 1000000) || +limits.min_bet > +limits.max_bet)
          return bad('Invalid limits. Minimum bet must not exceed maximum.', null, request, env);
        for (const k of TEXT_SETTINGS.filter(k => k.endsWith('_url'))) {
          if (body[k] && !/^https:\/\/[^/\s]+/i.test(body[k])) return bad('Use HTTPS links', null, request, env);
        }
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
    // Keep the existing /owner URLs. Only these operations are shared with admins.
    const shared = ['overview','users','audit'].includes(seg[1]);
    const g = requireUser(me, request, env, shared ? ['owner','admin'] : ['owner']);
    if (g) return g;

    if (seg[1] === 'overview' && method === 'GET') {
      const q = (sql, ...b) => b.length ? env.DB.prepare(sql).bind(...b).first() : env.DB.prepare(sql).first();
      return ok({
        totalUsers: (await q("SELECT COUNT(*) c FROM users WHERE role = 'user' AND COALESCE(archive_version,'') NOT LIKE 'removed:%'")).c,
        admins: (await q("SELECT COUNT(*) c FROM users WHERE role = 'admin'")).c,
        totalUserBalance: (await q("SELECT COALESCE(SUM(balance),0) s FROM users WHERE role = 'user'")).s,
        totalDeposits: (await q("SELECT COALESCE(SUM(amount),0) s FROM deposits WHERE status = 'approved'")).s,
        totalWithdrawals: (await q("SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE status = 'approved'")).s,
        betVolume: (await q("SELECT COALESCE(SUM(amount),0) s FROM bets WHERE status<>'cancelled'")).s,
        housePL: (await q("SELECT ROUND(COALESCE((SELECT SUM(amount) FROM bets WHERE status<>'cancelled'),0)-COALESCE(SUM(amount),0),2) s FROM transactions WHERE type='bet_win'")).s,
        payouts: (await q("SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE type = 'bet_win'")).s
      }, request, env);
    }

    if (seg[1] === 'users' && method === 'POST' && !seg[2]) {
      const username = String(body.username || '').trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return bad('Username: 3-20 chars, letters/numbers/_ only', null, request, env);
      const exists = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
      if (exists) return bad('Username already taken', null, request, env);
      const role = body.role === 'admin' ? 'admin' : 'user';
      let temp = String(body.tempPassword || '');
      if (temp && temp.length < 6) return bad('Temp password must be at least 6 characters', null, request, env);
      if (!temp) temp = b64url(crypto.getRandomValues(new Uint8Array(12)));
      const balance = Number(body.balance ?? 0);
      if (balance !== 0 && (!validAmount(balance) || balance > 1000000)) return bad('Invalid opening balance', null, request, env);
      let referredBy = null;
      if (body.referredBy) {
        const code = String(body.referredBy).toUpperCase().slice(0, 20);
        const c = await env.DB.prepare('SELECT code FROM referral_codes WHERE code = ?').bind(code).first();
        if (!c) return bad('Unknown referral code', null, request, env);
        referredBy = code;
      }
      const hash = await hashPassword(temp);
      const id = uid('u');
      let code = 'R-' + username.toUpperCase().slice(0,18);
      if (await env.DB.prepare('SELECT 1 FROM referral_codes WHERE code=?').bind(code).first()) code = 'R-' + id.slice(2,18).toUpperCase();
      if (role==='admin' && balance!==0) return bad('Opening deposits are for players only',null,request,env);
      const stamp=now();
      const stmts = [
        env.DB.prepare('INSERT INTO users (id, username, password_hash, role, balance, total_deposited, must_change_password, referred_by, created_at) VALUES (?,?,?,?,?,?,1,?,?)')
          .bind(id, username, hash, role, balance, balance, referredBy, stamp),
        env.DB.prepare('INSERT INTO referral_codes (code, label, user_id, created_at) VALUES (?,?,?,?)').bind(code, username + ' personal link', id, stamp),
        env.DB.prepare('INSERT INTO audit_log(id,actor_id,action,target,details,created_at) VALUES (?,?,?,?,?,?)')
          .bind(uid('a'),me.id,'user.create',username,`role=${role} temp-pass issued`,stamp)
      ];
      if (balance > 0) {
        const ref=uid('d');
        stmts.push(
          env.DB.prepare(`INSERT INTO deposits(id,user_id,amount,note,status,created_at,processed_by,processed_at)
            VALUES (?,?,?,'Opening deposit','approved',?,?,?)`).bind(ref,id,balance,stamp,me.username,stamp),
          env.DB.prepare(`INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,created_at)
            VALUES (?,?,'deposit',?,?,?,'Opening deposit',?)`).bind(uid('t'),id,balance,balance,ref,stamp),
          env.DB.prepare('INSERT INTO audit_log(id,actor_id,action,target,details,created_at) VALUES (?,?,?,?,?,?)')
            .bind(uid('a'),me.id,'deposit.opening',username,ref+' '+balance,stamp)
        );
      }
      await env.DB.batch(stmts);
      return ok({ user: { id: id, username, balance, role }, tempPassword: temp, personalCode: code }, request, env);
    }

    if (seg[1] === 'users' && seg[2] && method === 'POST') {
      const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(seg[2]).first();
      if (!u) return bad('User not found', null, request, env);
      if (archived(u) || u.role === 'owner' || u.id === me.id) return bad('Cannot manage this account', null, request, env);

      if (seg.length===4 && ['deposit','withdraw'].includes(seg[3])) {
        const amount=body.amount;
        if (u.role!=='user' || !validAmount(amount)) return bad('Select a player and enter a valid amount',null,request,env);
        if (typeof body.requestId!=='string' || !/^[a-f0-9-]{36}$/i.test(body.requestId))
          return bad('Missing payment ID. Reopen the form.',null,request,env);
        const deposit=seg[3]==='deposit';
        const table=deposit?'deposits':'withdrawals';
        const total=deposit?'total_deposited':'total_withdrawn';
        const delta=deposit?amount:-amount;
        const note=String(body.note||'').trim().slice(0,120) || (deposit?'Manual deposit':'Manual withdrawal');
        const ref='manual_'+body.requestId, tx=uid('t'), stamp=now();
        // Only this batch's new ledger entry authorizes the other writes.
        const [ledger]=await env.DB.batch([
          env.DB.prepare(`INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,created_at)
            SELECT ?,id,?,?,round(balance+?,2),?,?,? FROM users
            WHERE id=? AND role='user' AND balance>=? AND COALESCE(archive_version,'') NOT LIKE 'removed:%'
              AND NOT EXISTS(SELECT 1 FROM ${table} WHERE id=?)
              AND NOT EXISTS(SELECT 1 FROM ${table} WHERE user_id=users.id AND status='pending')
            RETURNING balance_after`).bind(tx,seg[3],delta,delta,ref,note,stamp,u.id,-delta,ref),
          env.DB.prepare(`UPDATE users SET balance=round(balance+?,2),${total}=round(${total}+?,2)
            WHERE id=? AND EXISTS(SELECT 1 FROM transactions WHERE id=?)`).bind(delta,amount,u.id,tx),
          env.DB.prepare(`INSERT INTO ${table}(id,user_id,amount,note,status,created_at,processed_by,processed_at)
            SELECT ref,user_id,abs(amount),note,'approved',created_at,?,created_at FROM transactions WHERE id=?`).bind(me.username,tx),
          env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
            SELECT ?,?,?,?,?,? FROM transactions WHERE id=?`).bind(uid('a'),me.id,deposit?'deposit.manual':'withdrawal.manual',u.username,ref+' '+amount,stamp,tx)
        ]);
        if (!ledger.results.length) {
          if (await env.DB.prepare(`SELECT 1 FROM ${table} WHERE id=?`).bind(ref).first())
            return bad('Already recorded. Check the approved list.',null,request,env);
          if (await env.DB.prepare(`SELECT 1 FROM ${table} WHERE user_id=? AND status='pending'`).bind(u.id).first())
            return bad('Resolve the pending request first to avoid counting it twice.',null,request,env);
          return bad('Insufficient balance or unavailable player',null,request,env);
        }
        return ok({balance:ledger.results[0].balance_after,id:ref},request,env);
      }

      if (seg[3] === 'credit' || seg[3] === 'debit') {
        const amount = +body.amount;
        if (!validAmount(amount)) return bad('Enter a valid amount', null, request, env);
        const delta = seg[3]==='credit'?amount:-amount;
        const id = uid('t');
        const [ledger] = await env.DB.batch([
          env.DB.prepare(`INSERT INTO transactions(id,user_id,type,amount,balance_after,note,created_at)
            SELECT ?,id,'adjustment',?,round(balance+?,2),?,? FROM users WHERE id=? AND balance>=? AND COALESCE(archive_version,'') NOT LIKE 'removed:%' RETURNING balance_after`)
            .bind(id,delta,delta,String(body.note||me.role+' '+seg[3]).slice(0,120),now(),u.id,-delta),
          env.DB.prepare('UPDATE users SET balance=round(balance+?,2) WHERE id=? AND EXISTS(SELECT 1 FROM transactions WHERE id=?)').bind(delta,u.id,id),
          env.DB.prepare('INSERT INTO audit_log SELECT ?,?,?,?,?,? FROM transactions WHERE id=?').bind(uid('a'),me.id,'user.'+seg[3],u.username,String(amount),now(),id)
        ]);
        if (!ledger.results.length) return bad('User balance too low',null,request,env);
        return ok({balance:ledger.results[0].balance_after},request,env);
      }
      if (seg[3] === 'reset-password') {
        const temp = b64url(crypto.getRandomValues(new Uint8Array(12)));
        const hash = await hashPassword(temp);
        const [reset] = await env.DB.batch([
          env.DB.prepare("UPDATE users SET password_hash=?, must_change_password=1, locked_until=0, failed_count=0 WHERE id=? AND password_hash=? AND role!='owner'").bind(hash,u.id,u.password_hash),
          env.DB.prepare("INSERT INTO audit_log(id,actor_id,action,target,details,created_at) SELECT ?,?,'user.resetPassword',username,'Temporary password issued',? FROM users WHERE id=? AND password_hash=?").bind(uid('a'),me.id,now(),u.id,hash)
        ]);
        if (!reset.meta.changes) return bad('Account changed. Refresh and verify the account again.',null,request,env);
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
// One atomic batch claims the fixture, posts one refund per pending stake,
// and closes the bets. The unique audit marker gates all dependent writes.
async function abandonMatch(env,id,actor) {
  const stamp=now(), marker=uid('a');
  const eligible=`match_id=? AND status='pending' AND EXISTS(SELECT 1 FROM audit_log WHERE id=?)`;
  const [claim,,summary]=await env.DB.batch([
    env.DB.prepare(`INSERT INTO audit_log(id,actor_id,action,target,details,created_at)
      SELECT ?,?,'match.abandon',m.id,m.title||' · No toss · '||count(b.id)||' refunds · ₹'||round(coalesce(sum(b.amount),0),2),?
      FROM matches m LEFT JOIN bets b ON b.match_id=m.id AND b.status='pending'
      WHERE m.id=? AND m.visible=1 AND m.result IS NULL GROUP BY m.id`).bind(marker,actor,stamp,id),
    env.DB.prepare(`UPDATE matches SET result='VOID' WHERE id=? AND EXISTS(SELECT 1 FROM audit_log WHERE id=?)`).bind(id,marker),
    env.DB.prepare(`SELECT count(*) n,round(coalesce(sum(amount),0),2) refund FROM bets WHERE ${eligible}`).bind(id,marker),
    env.DB.prepare(`WITH pending AS (SELECT * FROM bets WHERE ${eligible})
      INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,created_at)
      SELECT 'void_'||b.id,b.user_id,'refund',b.amount,
        round(u.balance+sum(b.amount) OVER(PARTITION BY b.user_id ORDER BY b.created_at,b.id),2),
        m.title,'Abandoned · No toss · '||CASE b.side WHEN 'A' THEN m.team_a ELSE m.team_b END,?
      FROM pending b JOIN matches m ON m.id=b.match_id JOIN users u ON u.id=b.user_id
      ORDER BY b.created_at,b.id`).bind(id,marker,stamp),
    env.DB.prepare(`WITH credits AS (SELECT user_id,sum(amount) total FROM bets WHERE ${eligible} GROUP BY user_id)
      UPDATE users SET balance=round(balance+credits.total,2) FROM credits WHERE users.id=credits.user_id`).bind(id,marker),
    env.DB.prepare(`UPDATE bets SET status='cancelled',settled_at=? WHERE ${eligible}`).bind(stamp,id,marker)
  ]);
  if (!claim.meta.changes) return null;
  const {n,refund}=summary.results[0];
  return {abandoned:true,count:n,refund};
}

async function settleMatch(env, m, winner, actor) {
  const stamp = now();
  const pending = "match_id=? AND status='pending' AND EXISTS(SELECT 1 FROM matches WHERE id=? AND result IS NULL)";
  const [summary,,,,result] = await env.DB.batch([
    env.DB.prepare(`SELECT count(*) n, count(*) FILTER(WHERE side=?) won,
      coalesce(sum(CASE WHEN side=? THEN round(amount*(100+rate))/100.0 ELSE 0 END),0) payout
      FROM bets WHERE ${pending}`).bind(winner,winner,m.id,m.id),
    env.DB.prepare(`WITH payouts AS (
      SELECT *,CASE WHEN side=? THEN round(amount*(100+rate))/100.0 ELSE 0 END credit FROM bets WHERE ${pending}
    ) INSERT INTO transactions(id,user_id,type,amount,balance_after,ref,note,created_at)
      SELECT 'result_'||b.id,b.user_id,CASE WHEN credit>0 THEN 'bet_win' ELSE 'bet_loss' END,credit,
      round(u.balance+sum(credit) OVER(PARTITION BY b.user_id ORDER BY b.created_at,b.id),2),?,
      'Toss '||b.side||' @'||b.rate||' (stake '||b.amount||')',?
      FROM payouts b JOIN users u ON u.id=b.user_id ORDER BY b.created_at,b.id`).bind(winner,m.id,m.id,m.title,stamp),
    env.DB.prepare(`WITH credits AS (
      SELECT user_id,sum(round(amount*(100+rate))/100.0) total FROM bets WHERE ${pending} AND side=? GROUP BY user_id
    ) UPDATE users SET balance=round(balance+credits.total,2) FROM credits WHERE users.id=credits.user_id`).bind(m.id,m.id,winner),
    env.DB.prepare(`UPDATE bets SET status=CASE WHEN side=? THEN 'won' ELSE 'lost' END,settled_at=? WHERE ${pending}`).bind(winner,stamp,m.id,m.id),
    env.DB.prepare('UPDATE matches SET result=? WHERE id=? AND visible=1 AND result IS NULL').bind(winner,m.id),
    env.DB.prepare("INSERT INTO audit_log SELECT ?,?,'match.result',?,?,? WHERE changes()=1").bind(uid('a'),actor,m.title,'winner='+winner,stamp)
  ]);
  if (!result.meta.changes) return null;
  const {n,won,payout} = summary.results[0];
  return {won,lost:n-won,payout:+payout.toFixed(2)};
}

async function referralRows(env,code=null) {
  const rows = await env.DB.prepare(`WITH totals AS (
    SELECT user_id,sum(amount) volume FROM bets WHERE status<>'cancelled' GROUP BY user_id
  ) SELECT c.code,c.label,c.user_id userId,c.created_at createdAt,count(u.id) users,
    coalesce(sum(u.total_deposited),0) deposits,coalesce(sum(u.total_withdrawn),0) withdrawals,
    coalesce(sum(t.volume),0) betVolume FROM referral_codes c
    LEFT JOIN users u ON u.referred_by=c.code AND u.role='user'
    LEFT JOIN totals t ON t.user_id=u.id WHERE (? IS NULL OR c.code=?) GROUP BY c.code ORDER BY deposits DESC`).bind(code,code).all();
  return rows.results.map(r=>({...r,net:+(r.deposits-r.withdrawals).toFixed(2)}));
}

const mapReq = (r) => ({ id: r.id, userId: r.user_id, amount: r.amount, note: r.note, status: r.status, createdAt: r.created_at, processedBy: r.processed_by, processedAt: r.processed_at, reason: r.reason || null });
