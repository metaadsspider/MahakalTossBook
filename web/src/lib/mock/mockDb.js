// ============================================================
// MOCK DATABASE (browser localStorage) - DEMO MODE ONLY
// ------------------------------------------------------------
// In production this exact contract is served by the Cloudflare
// Worker (see /worker). The mock mirrors the D1 schema 1:1 so
// the frontend runs identically against both.
// NO real passwords are stored here - demo only.
// ============================================================

const DB_KEY = 'tossking_db_v1';
export const REF_KEY = 'tossking_ref';

const DEFAULT_SETTINGS = {
  site_name: 'Mahakal Toss Book',
  site_logo_url: '', // empty = built-in gold coin logo
  telegram_id_url: 'https://t.me/tossking_support', // get new ID
  telegram_deposit_url: 'https://t.me/tossking_pay', // deposit desk
  telegram_withdraw_url: 'https://t.me/tossking_pay', // withdrawal desk
  min_bet: 10,
  max_bet: 50000,
  min_deposit: 100,
  min_withdraw: 200,
  referral_note: 'Ask for your referral link in Telegram to earn with friends.'
};

let seq = 1;
const uid = (p) => `${p}_${(seq++).toString(36)}${Date.now().toString(36).slice(-4)}`;

function load() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw);
      seq = db.seq || 1;
      return db;
    }
  } catch (e) { /* corrupted -> reseed */ }
  const db = seed();
  persist(db);
  return db;
}

function persist(db) {
  db.seq = seq;
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { /* storage full */ }
}

function hash(p) { return `mock$${p}`; } // demo placeholder - worker uses PBKDF2-SHA256

function newUser(o) {
  return {
    id: uid('u'),
    username: o.username,
    password: hash(o.password),
    role: o.role || 'user', // user | admin | owner
    balance: o.balance ?? 0,
    mustChangePassword: !!o.mustChangePassword,
    withdrawalPassword: o.withdrawalPassword || null,
    tcAccepted: o.tcAccepted ?? false,
    banned: false,
    referredBy: o.referredBy || null, // code of the link that brought this user
    lockedUntil: 0,
    failedCount: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    createdAt: Date.now() - (o.ageDays || 0) * 86400000,
    lastLoginAt: null
  };
}

function newMatch(o) {
  return {
    id: uid('m'),
    title: o.title,
    sport: o.sport || 'CRICKET',
    badge: o.badge || '', // popular | live_soon | ''
    teamA: { name: o.teamA, logo: o.logoA, grad: o.gradA || 'blue' },
    teamB: { name: o.teamB, logo: o.logoB, grad: o.gradB || 'red' },
    endTime: o.endTime,
    rate: o.rate ?? 95,
    result: null, // 'A' | 'B'
    visible: true,
    createdAt: Date.now()
  };
}

function seed() {
  const now = Date.now();
  const users = [
    newUser({ username: 'owner', password: 'owner123', role: 'owner', balance: 0, mustChangePassword: false, tcAccepted: true }),
    newUser({ username: 'admin', password: 'admin123', role: 'admin', balance: 0, mustChangePassword: false, tcAccepted: true }),
    newUser({ username: 'demo', password: 'demo123', balance: 2500, withdrawalPassword: 'w1234', tcAccepted: true, ageDays: 12 }),
    newUser({ username: 'fresh', password: 'fresh123', balance: 500, mustChangePassword: true, referredBy: 'R-YT01', ageDays: 0 }),
    newUser({ username: 'ravi', password: 'ravi123', balance: 6400, withdrawalPassword: '9999', tcAccepted: true, referredBy: 'R-AGENT1', ageDays: 20, totalDeposited: 10000, totalWithdrawn: 3600 }),
    newUser({ username: 'arjun', password: 'arjun123', balance: 1200, withdrawalPassword: '8888', tcAccepted: true, referredBy: 'R-AGENT1', ageDays: 8, totalDeposited: 5000, totalWithdrawn: 3800 })
  ];

  const matches = [
    newMatch({
      title: 'THAILAND T20 2K26',
      badge: 'popular',
      teamA: 'THAILAND', logoA: 'https://flagcdn.com/w160/th.png', gradA: 'blue',
      teamB: 'SINGAPORE', logoB: 'https://flagcdn.com/w160/sg.png', gradB: 'red',
      endTime: now + 90 * 60000 + 4000
    }),
    newMatch({
      title: 'OMAN D20',
      badge: 'live_soon',
      teamA: 'ROYAL OMAN STALLIONS', logoA: 'https://flagcdn.com/w160/om.png', gradA: 'maroon',
      teamB: 'IAS INVINCIBLES', logoB: '', gradB: 'purple',
      endTime: now + 60 * 60000 + 6000
    })
  ];

  const db = {
    users,
    matches,
    bets: [],
    txns: [],
    deposits: [],
    withdrawals: [],
    referralCodes: [
      { code: 'R-DEMO', label: 'demo personal link', userId: users[2].id, createdAt: now - 12 * 86400000 },
      { code: 'R-RAVI', label: 'ravi personal link', userId: users[4].id, createdAt: now - 20 * 86400000 },
      { code: 'R-AGENT1', label: 'Agent 1 (Telegram)', userId: null, createdAt: now - 9 * 86400000 },
      { code: 'R-YT01', label: 'YouTube promo', userId: null, createdAt: now - 5 * 86400000 }
    ],
    audit: [],
    settings: { ...DEFAULT_SETTINGS },
    refLanding: null
  };

  // ---- seed some life: bets + txns + pending requests ----
  const demo = users[2], ravi = users[4];
  const m1 = matches[0], m2 = matches[1];
  const mkBet = (u, m, side, amount, status, ago) => {
    const b = { id: uid('b'), userId: u.id, matchId: m.id, side, amount, rate: m.rate, status, createdAt: now - ago, settledAt: status === 'pending' ? null : now - ago + 3600000 };
    db.bets.push(b);
    return b;
  };
  const b1 = mkBet(demo, m1, 'A', 500, 'pending', 40 * 60000);
  mkBet(demo, m2, 'B', 200, 'pending', 25 * 60000);
  const b3 = mkBet(demo, m1, 'B', 1000, 'won', 26 * 3600000);
  mkBet(ravi, m1, 'A', 400, 'lost', 26 * 3600000);

  const txn = (u, type, amount, balanceAfter, ref, note, ago) =>
    db.txns.push({ id: uid('t'), userId: u.id, type, amount, balanceAfter, ref, note, status: 'done', createdAt: now - ago });

  txn(demo, 'deposit', 5000, 5000, null, 'Telegram payment verified', 12 * 86400000);
  txn(demo, 'bet', -500, 4500, m1.title, `${m1.teamA.name} vs ${m1.teamB.name} (toss)`, 40 * 60000);
  txn(demo, 'bet', -200, 4300, m2.title, `${m2.teamA.name} vs ${m2.teamB.name} (toss)`, 25 * 60000);
  txn(demo, 'bet', -1000, 3300, m1.title, `${m1.teamA.name} vs ${m1.teamB.name} (toss)`, 26 * 3600000);
  txn(demo, 'bet_win', 1950, 5250, m1.title, `Won toss bet @95`, 25 * 3600000);
  txn(demo, 'withdraw', -3000, 2250, null, 'Withdrawal approved (UPI)', 24 * 3600000);
  txn(demo, 'adjustment', 250, 2500, null, 'Bonus credit by owner', 20 * 3600000);
  txn(ravi, 'deposit', 10000, 10000, null, 'Telegram payment verified', 20 * 86400000);
  txn(ravi, 'bet', -400, 9600, m1.title, `${m1.teamA.name} vs ${m1.teamB.name} (toss)`, 26 * 3600000);

  db.deposits.push({ id: uid('d'), userId: ravi.id, amount: 2000, note: 'UPI - ref 8899', status: 'pending', createdAt: now - 2 * 3600000, processedBy: null, processedAt: null });
  db.withdrawals.push({ id: uid('w'), userId: demo.id, amount: 500, status: 'pending', createdAt: now - 1 * 3600000, processedBy: null, processedAt: null, note: 'UPI - 98xxxxxx21' });
  demo.balance = 2000; // 2500 - 500 pending withdrawal
  db.txns.push({ id: uid('t'), userId: demo.id, type: 'withdraw', amount: -500, balanceAfter: 2000, ref: null, note: 'Withdrawal requested (UPI)', status: 'pending', createdAt: now - 3600000 });

  return db;
}

// ------- helpers shared by mock api -------
export const db = {
  get: load,
  save: persist,
  newUser, newMatch,
  audit(actorId, action, target, details) {
    const d = load();
    d.audit.unshift({ id: uid('a'), actorId, action, target, details: details || '', createdAt: Date.now() });
    if (d.audit.length > 500) d.audit.length = 500;
    persist(d);
  },
  txn(d, user, type, amount, ref, note, status) {
    user.balance = +(user.balance + amount).toFixed(2);
    d.txns.unshift({ id: uid('t'), userId: user.id, type, amount: +amount.toFixed(2), balanceAfter: user.balance, ref: ref || null, note: note || '', status: status || 'done', createdAt: Date.now() });
  },
  matchState(m) {
    if (m.result) return 'settled';
    if (Date.now() > m.endTime) return 'ended';
    return 'open';
  }
};
