// ============================================================
// MOCK API (demo mode) - mirrors worker contract 1:1
// api.js routes here when VITE_API_MODE=mock
// ============================================================
import { db, REF_KEY } from './mockDb';

const ok = (data) => ({ status: 200, body: { ok: true, data } });
const err = (status, error, code) => ({ status, body: { ok: false, error, code } });

const personalCode = (u) => 'R-' + u.username.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);

function pubUser(u) {
  return {
    id: u.id, username: u.username, role: u.role, balance: u.balance,
    mustChangePassword: u.mustChangePassword,
    hasWithdrawalPassword: !!u.withdrawalPassword,
    archived: !!u.archived, tcAccepted: u.tcAccepted, banned: u.banned,
    referredBy: u.referredBy, personalCode: personalCode(u),
    totalDeposited: u.totalDeposited, totalWithdrawn: u.totalWithdrawn,
    createdAt: u.createdAt, lastLoginAt: u.lastLoginAt
  };
}
const fullUser = (d, id) => d.users.find((u) => u.id === id);
const userName = (d, id) => (d.users.find((u) => u.id === id) || {}).username || 'unknown';

function tokenFor(u) { return btoa(JSON.stringify({ uid: u.id, version:u.version || 0, exp: Date.now() + 12 * 3600000 })); }
function auth(d, token) {
  try {
    const p = JSON.parse(atob(token));
    if (p.exp < Date.now()) return null;
    return d.users.find((u) => u.id === p.uid && !u.archived && (u.version||0)===(p.version||0)) || null;
  } catch { return null; }
}
function requireRole(d, token, roles) {
  const u = auth(d, token);
  if (!u) return { error: err(401, 'Session expired. Please login again.') };
  if (u.banned) return { error: err(403, 'Your ID is banned. Contact support on Telegram.') };
  if (roles && !roles.includes(u.role)) return { error: err(403, 'Not allowed') };
  return { user: u };
}

function matchView(d, m) {
  const state = db.matchState(m);
  const records = d.bets.filter(b=>b.matchId===m.id);
  const bets=records.filter(b=>b.status!=='cancelled');
  return {
    ...m, state,
    teamA: { ...m.teamA }, teamB: { ...m.teamB },
    hasBets:records.length>0, pool: bets.length, volume: bets.reduce((s, b) => s + b.amount, 0),
    minBet: d.settings.min_bet, maxBet: d.settings.max_bet
  };
}

function settleMatch(d, m, winner) {
  m.result = winner;
  let won = 0, lost = 0, payout = 0;
  d.bets.filter((b) => b.matchId === m.id && b.status === 'pending').forEach((b) => {
    const u = fullUser(d, b.userId);
    if (!u) return;
    if (b.side === winner) {
      b.status = 'won'; b.settledAt = Date.now();
      const credit = +(b.amount * (1 + b.rate / 100)).toFixed(2);
      db.txn(d, u, 'bet_win', credit, m.title, `Toss win @${b.rate} (stake ${b.amount})`);
      won++; payout += credit;
    } else {
      b.status = 'lost'; b.settledAt = Date.now();
      d.txns.unshift({ id: 't' + Math.random().toString(36).slice(2), userId: u.id, type: 'bet_loss', amount: 0, balanceAfter: u.balance, ref: m.title, note: `Toss lost (stake ${b.amount})`, status: 'done', createdAt: Date.now() });
      lost++;
    }
  });
  return { won, lost, payout: +payout.toFixed(2) };
}

function referralStats(d, code) {
  const users = d.users.filter((u) => u.referredBy === code && u.role === 'user');
  const ids = new Set(users.map((u) => u.id));
  const deposits = d.deposits.filter((x) => ids.has(x.userId) && x.status === 'approved').reduce((s, x) => s + x.amount, 0);
  const withdrawals = d.withdrawals.filter((x) => ids.has(x.userId) && x.status === 'approved').reduce((s, x) => s + x.amount, 0);
  const volume = d.bets.filter((b) => b.status!=='cancelled' && ids.has(b.userId)).reduce((s, b) => s + b.amount, 0);
  return { code, users: users.length, deposits, withdrawals, net: +(deposits - withdrawals).toFixed(2), betVolume: volume };
}

const num = (v) => (typeof v === 'string' && v.trim() !== '' ? +v : v);

export async function mockApi(method, path, body, token) {
  await new Promise((r) => setTimeout(r, 120)); // simulate latency
  const d = db.get();
  const [route, q1] = path.split('?');
  const query = Object.fromEntries(new URLSearchParams(q1 || ''));
  const seg = route.split('/').filter(Boolean); // e.g. ['admin','users','u_x','credit']
  const B = body || {};
  let m = seg[0] || '';
  let s1 = seg[1] || '', s2 = seg[2] || '', s3 = seg[3] || '';

  // ---------- public ----------
  if (m === 'settings' && method === 'GET') {
    const s = d.settings;
    return ok({ site_name: s.site_name, site_logo_url: s.site_logo_url, telegram_recovery_url: s.telegram_recovery_url || '', telegram_id_url: s.telegram_id_url, telegram_deposit_url: s.telegram_deposit_url, telegram_withdraw_url: s.telegram_withdraw_url, referral_note: s.referral_note, min_bet: s.min_bet, max_bet: s.max_bet, min_deposit: s.min_deposit, min_withdraw: s.min_withdraw });
  }

  if (m === 'auth' && s1 === 'login' && method === 'POST') {
    const u = d.users.find((x) => x.username.toLowerCase() === String(B.username || '').toLowerCase());
    if (!u) return err(401, 'Invalid username or password');
    if (u.lockedUntil > Date.now()) {
      const mins = Math.ceil((u.lockedUntil - Date.now()) / 60000);
      return err(423, `Too many failed attempts. ID locked for ${mins} more min (brute-force protection).`, 'locked');
    }
    if (u.password !== 'mock$' + B.password) {
      u.failedCount = (u.failedCount || 0) + 1;
      if (u.failedCount >= 5) { u.lockedUntil = Date.now() + 15 * 60000; u.failedCount = 0; }
      db.save(d);
      const left = 5 - u.failedCount;
      return err(401, u.lockedUntil > Date.now() ? 'Too many failed attempts. ID locked for 15 min.' : `Invalid username or password. ${left} attempt(s) left before 15-min lock.`);
    }
    if (u.archived) return err(403,'Account removed. Contact support.');
    if (u.banned) return err(403, 'Your ID is banned. Contact support on Telegram.', 'banned');
    const invite=d.referralCodes.find(c=>c.code===String(B.referralCode||'').toUpperCase());
    const inviter=invite && fullUser(d,invite.userId);
    if (!u.lastLoginAt && !u.referredBy && u.role==='user' && inviter && inviter.id!==u.id && !inviter.archived && !inviter.banned)
      u.referredBy=invite.code;
    u.failedCount = 0; u.lockedUntil = 0; u.lastLoginAt = Date.now();
    db.save(d);
    return ok({ token: tokenFor(u), user: pubUser(u) });
  }

  const R = requireRole(d, token);
  if (R.error) return R.error;
  const me = R.user;

  if (m === 'me' && method === 'GET') return ok(pubUser(me));

  if (m === 'auth') {
    if (s1 === 'change-password' && method === 'POST') {
      if (me.password !== 'mock$' + B.oldPassword) return err(400, 'Current password is wrong');
      if (!B.newPassword || B.newPassword.length < 6) return err(400, 'New password must be at least 6 characters');
      if (B.newPassword === B.oldPassword) return err(400, 'New password must be different from the old one');
      if (B.newPassword !== B.confirmPassword) return err(400, 'New passwords do not match');
      me.password = 'mock$' + B.newPassword; me.mustChangePassword = false;
      db.save(d); return ok({ changed: true });
    }
    if (s1 === 'set-withdrawal-password' && method === 'POST') {
      if (me.withdrawalPassword) return err(400, 'Withdrawal password already set. Use change instead.');
      if (!B.password || B.password.length < 4) return err(400, 'Withdrawal password must be at least 4 characters');
      if ('mock$' + B.password === me.password) return err(400, 'Withdrawal password must be different from login password');
      me.withdrawalPassword = B.password; db.save(d); return ok({ set: true });
    }
    if (s1 === 'change-withdrawal-password' && method === 'POST') {
      if (me.withdrawalPassword !== B.oldPassword) return err(400, 'Current withdrawal password is wrong');
      if (!B.newPassword || B.newPassword.length < 4) return err(400, 'New withdrawal password must be at least 4 characters');
      if (B.newPassword === B.oldPassword) return err(400, 'New withdrawal password must be different');
      if ('mock$' + B.newPassword === me.password) return err(400, 'Withdrawal password must be different from login password');
      me.withdrawalPassword = B.newPassword; db.save(d); return ok({ changed: true });
    }
  }

  if (m === 'me' && s1 === 'accept-tc' && method === 'POST') { me.tcAccepted = true; db.save(d); return ok({ accepted: true }); }

  if (m === 'matches' && method === 'GET') {
    const stakes=new Map();
    for (const b of d.bets) {
      if (b.userId!==me.id || b.status==='cancelled') continue;
      const totals=stakes.get(b.matchId) || {A:0,B:0};
      totals[b.side]=+(totals[b.side]+b.amount).toFixed(2);
      stakes.set(b.matchId,totals);
    }
    return ok(d.matches.filter((x) => x.visible).map(x=>({...matchView(d,x),myStake:stakes.get(x.id)||{A:0,B:0}})).sort((a, b) => a.endTime - b.endTime));
  }

  if (m === 'bets') {
    if (method === 'GET') {
      const bets = d.bets.filter((b) => b.userId === me.id).sort((a, b) => b.createdAt - a.createdAt)
        .map((b) => { const mt = d.matches.find((x) => x.id === b.matchId); return { ...b, endTime:mt?.endTime, visible:mt?.visible, matchTitle: mt ? mt.title : 'Unknown', teamA: mt?.teamA?.name, teamB: mt?.teamB?.name, result: mt?.result || null, state: mt ? db.matchState(mt) : 'settled' }; });
      return ok(bets);
    }
    if (method==='POST' && s1==='cancel-all') {
      if (!Array.isArray(B.bets) || !B.bets.length || new Set(B.bets.map(x=>x.id)).size!==B.bets.length) return err(400,'Invalid bets');
      const stamp=Date.now(),changed=[];
      let cents=0;
      for(const item of B.bets) {
        const b=d.bets.find(x=>x.userId===me.id && x.id===item.id);
        const mt=d.matches.find(x=>x.id===b?.matchId);
        if (!b || b.status!=='pending' || b.side!==item.side || b.amount!==item.amount ||
            !mt?.visible || mt.result || mt.endTime<=stamp) continue;
        b.status='cancelled'; b.settledAt=stamp;
        db.txn(d,me,'refund',b.amount,mt.title,'Cancelled · '+mt['team'+b.side].name);
        cents+=Math.round(b.amount*100);
        changed.push(b);
      }
      if (!changed.length) return err(400,'No matching bets are still open. Review your bets.');
      db.save(d);
      for (const b of changed) db.audit(me.id,'bet.cancel',b.id,String(b.amount));
      return ok({count:changed.length,refund:cents/100,skipped:B.bets.length-changed.length,balance:me.balance});
    }
    if (method==='POST' && s1 && ['edit','cancel'].includes(s2)) {
      const b=d.bets.find(x=>x.id===s1 && x.userId===me.id);
      const mt=d.matches.find(x=>x.id===b?.matchId);
      if (!b || b.status!=='pending' || !mt?.visible || mt.result || Date.now()>=mt.endTime)
        return err(400,'Bet unavailable or betting closed');
      if (B.previousSide!==b.side || B.previousAmount!==b.amount) return err(400,'Bet changed. Review the latest details.');
      const cancel=s2==='cancel';
      const amount=cancel?b.amount:B.amount;
      const side=cancel?b.side:B.side;
      if (!cancel && (!['A','B'].includes(side) || !Number.isFinite(amount) || amount!==+amount.toFixed(2) ||
          amount<d.settings.min_bet || amount>d.settings.max_bet || (amount===b.amount && side===b.side)))
        return err(400,'Check the new team and stake');
      const delta=cancel?b.amount:+(b.amount-amount).toFixed(2);
      if(me.balance+delta<0) return err(400,'Insufficient balance');
      const note=cancel?'Cancelled · '+b.side:b.side+' ₹'+b.amount+' → '+side+' ₹'+amount;
      if(cancel){ b.status='cancelled'; b.settledAt=Date.now(); }
      else { b.amount=amount; b.side=side; }
      db.txn(d,me,cancel?'refund':'bet_edit',delta,mt.title,note);
      db.save(d);
      db.audit(me.id,'bet.'+s2,b.id,note);
      return ok({balance:me.balance,delta});
    }
    if (method === 'POST') {
      const mt = d.matches.find((x) => x.id === B.matchId && x.visible);
      if (!mt) return err(404, 'Match not found');
      if (db.matchState(mt) !== 'open') return err(400, 'Betting closed for this match (toss time reached)');
      const amount = num(B.amount);
      if (!amount || amount < d.settings.min_bet) return err(400, `Minimum bet is ${d.settings.min_bet}`);
      if (amount > d.settings.max_bet) return err(400, `Maximum bet is ${d.settings.max_bet}`);
      if (me.balance < amount) return err(400, 'Insufficient balance. Deposit first.');
      if (B.side !== 'A' && B.side !== 'B') return err(400, 'Choose a team');
      const bet = { id: 'b' + Math.random().toString(36).slice(2), userId: me.id, matchId: mt.id, side: B.side, amount, rate: mt.rate, status: 'pending', createdAt: Date.now(), settledAt: null };
      d.bets.push(bet);
      db.txn(d, me, 'bet', -amount, mt.title, `${B.side === 'A' ? mt.teamA.name : mt.teamB.name} (toss)`);
      db.save(d);
      return ok({ bet, balance: me.balance, potentialWin: +(amount * (1 + mt.rate / 100)).toFixed(2) });
    }
  }

  if (m === 'passbook' && method === 'GET') {
    const t = d.txns.filter((x) => x.userId === me.id).sort((a, b) => b.createdAt - a.createdAt);
    return ok(t);
  }

  if (m === 'deposits') {
    if (method === 'GET') return ok(d.deposits.filter((x) => x.userId === me.id).sort((a, b) => b.createdAt - a.createdAt));
    if (method === 'POST') {
      const amount = num(B.amount);
      if (!amount || amount < d.settings.min_deposit) return err(400, `Minimum deposit is ${d.settings.min_deposit}`);
      if (!B.note || B.note.trim().length < 3) return err(400, 'Enter your payment reference (UTR / TXN ID)');
      const dep = { id: 'd' + Math.random().toString(36).slice(2), userId: me.id, amount, note: B.note.trim(), status: 'pending', createdAt: Date.now(), processedBy: null, processedAt: null };
      d.deposits.unshift(dep); db.save(d);
      return ok({ request: dep, telegram: d.settings.telegram_deposit_url });
    }
  }

  if (m === 'withdrawals') {
    if (method === 'GET') return ok(d.withdrawals.filter((x) => x.userId === me.id).sort((a, b) => b.createdAt - a.createdAt));
    if (method === 'POST') {
      const amount = num(B.amount);
      if (d.withdrawals.some((x) => x.userId === me.id && x.status === 'pending'))
        return err(400, 'You already have one pending withdrawal. Wait for it to be approved before requesting another.');
      if (!me.withdrawalPassword) return err(400, 'Set your withdrawal password first (Profile).', 'no_wpass');
      if (me.withdrawalPassword !== B.withdrawalPassword) return err(400, 'Wrong withdrawal password');
      if (!amount || amount < d.settings.min_withdraw) return err(400, `Minimum withdrawal is ${d.settings.min_withdraw}`);
      if (me.balance < amount) return err(400, 'Insufficient balance');
      const wd = { id: 'w' + Math.random().toString(36).slice(2), userId: me.id, amount, status: 'pending', note: (B.note || '').trim(), createdAt: Date.now(), processedBy: null, processedAt: null };
      d.withdrawals.unshift(wd);
      db.txn(d, me, 'withdraw', -amount, null, 'Withdrawal requested (send details on Telegram)', 'pending');
      db.save(d);
      return ok({ request: wd, telegram: d.settings.telegram_withdraw_url });
    }
  }

  if (m === 'referral' && s1 === 'me' && method === 'GET') {
    const code = personalCode(me);
    if (!d.referralCodes.some((c) => c.code === code)) {
      d.referralCodes.push({ code, label: me.username + ' personal link', userId: me.id, createdAt: Date.now() }); db.save(d);
    }
    return ok({ code, link: location.origin + '/?ref=' + code, stats: referralStats(d, code) });
  }

  // ---------- admin & owner shared ----------
  if (m === 'admin') {
    const A = requireRole(d, token, ['admin', 'owner']);
    if (A.error) return A.error;

    if (s1 === 'stats' && method === 'GET') {
      const users = d.users.filter((u) => u.role === 'user');
      const dayAgo = Date.now() - 86400000;
      return ok({
        totalUsers: users.filter(u=>!u.archived).length,
        totalBalance: +users.reduce((s, u) => s + u.balance, 0).toFixed(2),
        bannedUsers: users.filter((u) => u.banned && !u.archived).length,
        pendingDeposits: d.deposits.filter((x) => x.status === 'pending').length,
        pendingWithdrawals: d.withdrawals.filter((x) => x.status === 'pending').length,
        openBets: d.bets.filter((b) => b.status === 'pending').length,
        todayBets: d.bets.filter((b) => b.status!=='cancelled' && b.createdAt > dayAgo).length,
        todayVolume: +d.bets.filter((b) => b.status!=='cancelled' && b.createdAt > dayAgo).reduce((s, b) => s + b.amount, 0).toFixed(2),
        totalDeposited: +users.reduce((s, u) => s + (u.totalDeposited || 0), 0).toFixed(2),
        totalWithdrawn: +users.reduce((s, u) => s + (u.totalWithdrawn || 0), 0).toFixed(2)
      });
    }

    if (s1 === 'matches') {
      if (method === 'GET') return ok(d.matches.filter(x=>x.visible).map((x) => matchView(d, x)).sort((a, b) => b.createdAt - a.createdAt));
      const edit = method==='PUT' && s2 && !s3;
      const current=d.matches.find(x=>x.id===s2 && x.visible);
      if ((edit || method==='DELETE') && (!current || current.result || d.bets.some(b=>b.matchId===s2)))
        return err(400,'Match changed, has bets or is settled. Refresh the list.');
      if (edit || (method === 'POST' && !s2)) {
        const rate=Number(B.rate??95);
        if (!Number.isFinite(rate) || rate<50 || rate>200 || rate!==+rate.toFixed(2)) return err(400,'Rate must be between 50 and 200');
        for(const k of ['title','teamA','teamB']) B[k]=String(B[k]||'').trim().slice(0,k==='title'?60:40);
        if (B.teamA.toUpperCase()===B.teamB.toUpperCase()) return err(400,'Choose different teams');
        const end = new Date(B.endTime).getTime();
        if (!B.title || !B.teamA || !B.teamB || !end) return err(400, 'Fill title, both teams and end time');
        if (end < Date.now()) return err(400, 'End time must be in the future');
        const mt = db.newMatch({ title: B.title.toUpperCase(), badge: B.badge || '', teamA: B.teamA.toUpperCase(), logoA: B.logoA || '', gradA: B.gradA, teamB: B.teamB.toUpperCase(), logoB: B.logoB || '', gradB: B.gradB, endTime: end, rate: num(B.rate) || 95 });
        if (edit) {
          mt.createdAt=current.createdAt;
          d.matches[d.matches.indexOf(current)]=mt;
          db.save(d); db.audit(me.id,'match.edit',s2,mt.title);
          return ok({id:mt.id});
        }
        d.matches.unshift(mt); db.save(d);
        db.audit(me.id, 'match.create', mt.title, `A=${B.teamA} B=${B.teamB} rate=${mt.rate}`);
        return ok(matchView(d, mt));
      }
      if (method==='DELETE' && s2 && !s3) {
        const deleting=query.permanent==='1';
        if (deleting) d.matches.splice(d.matches.indexOf(current),1);
        else current.visible=false;
        db.save(d); db.audit(me.id,deleting?'match.delete':'match.hide',s2,current.title);
        return ok(deleting?{deleted:true}:{hidden:true});
      }
      if (method === 'POST' && s2 && s3 === 'result') {
        const mt = d.matches.find((x) => x.id === s2);
        if (!mt) return err(404, 'Match not found');
        if (mt.result) return err(400, 'Result already set');
        if (B.winner !== 'A' && B.winner !== 'B') return err(400, 'Pick the toss winner');
        const res = settleMatch(d, mt, B.winner);
        db.save(d); db.audit(me.id, 'match.result', mt.title, `winner=${B.winner} paid=${res.payout}`);
        return ok({ settled: true, ...res });
      }
    }

    if (s1 === 'deposits') {
      if (method === 'GET') {
        let list = d.deposits;
        if (query.status) list = list.filter((x) => x.status === query.status);
        return ok(list.sort((a, b) => b.createdAt - a.createdAt).map((x) => ({ ...x, username: userName(d, x.userId) })));
      }
      if (method === 'POST' && s3 === 'approve') {
        const dep = d.deposits.find((x) => x.id === s2);
        if (!dep || dep.status !== 'pending') return err(400, 'Request not pending');
        const u = fullUser(d, dep.userId);
        if (!u) return err(404, 'User missing');
        dep.status = 'approved'; dep.processedBy = me.username; dep.processedAt = Date.now();
        u.totalDeposited = (u.totalDeposited || 0) + dep.amount;
        db.txn(d, u, 'deposit', dep.amount, null, 'Deposit verified (Telegram)');
        db.save(d); db.audit(me.id, 'deposit.approve', u.username, String(dep.amount));
        return ok({ approved: true, user: pubUser(u) });
      }
      if (method === 'POST' && s3 === 'reject') {
        const dep = d.deposits.find((x) => x.id === s2);
        if (!dep || dep.status !== 'pending') return err(400, 'Request not pending');
        dep.status = 'rejected'; dep.processedBy = me.username; dep.processedAt = Date.now(); dep.reason = B.reason || 'Not verified';
        db.save(d); db.audit(me.id, 'deposit.reject', userName(d, dep.userId), String(dep.amount));
        return ok({ rejected: true });
      }
    }

    if (s1 === 'withdrawals') {
      if (method === 'GET') {
        let list = d.withdrawals;
        if (query.status) list = list.filter((x) => x.status === query.status);
        return ok(list.sort((a, b) => b.createdAt - a.createdAt).map((x) => ({ ...x, username: userName(d, x.userId) })));
      }
      if (method === 'POST' && s3 === 'approve') {
        const wd = d.withdrawals.find((x) => x.id === s2);
        if (!wd || wd.status !== 'pending') return err(400, 'Request not pending');
        wd.status = 'approved'; wd.processedBy = me.username; wd.processedAt = Date.now();
        const u = fullUser(d, wd.userId);
        u.totalWithdrawn = (u.totalWithdrawn || 0) + wd.amount;
        const t = d.txns.find((x) => x.userId === wd.userId && x.type === 'withdraw' && x.status === 'pending' && Math.abs(x.amount) === wd.amount);
        if (t) { t.status = 'done'; t.note = 'Withdrawal paid'; }
        db.save(d); db.audit(me.id, 'withdrawal.approve', u.username, String(wd.amount));
        return ok({ approved: true });
      }
      if (method === 'POST' && s3 === 'reject') {
        const wd = d.withdrawals.find((x) => x.id === s2);
        if (!wd || wd.status !== 'pending') return err(400, 'Request not pending');
        wd.status = 'rejected'; wd.processedBy = me.username; wd.processedAt = Date.now(); wd.reason = B.reason || 'Rejected';
        const u = fullUser(d, wd.userId);
        db.txn(d, u, 'refund', wd.amount, null, 'Withdrawal rejected - amount refunded');
        const t = d.txns.find((x) => x.userId === wd.userId && x.type === 'withdraw' && x.status === 'pending');
        if (t) { t.status = 'rejected'; t.note = 'Withdrawal rejected'; }
        db.save(d); db.audit(me.id, 'withdrawal.reject', u.username, String(wd.amount));
        return ok({ rejected: true, user: pubUser(u) });
      }
    }

    if (s1 === 'users' && method === 'GET') {
      let list = d.users.filter((u) => !!u.archived === (query.archived==='1') && u.role !== 'owner' && (!query.role || u.role === query.role));
      if (query.q) list = list.filter((u) => u.username.includes(query.q.toLowerCase()));
      return ok(list.sort((a, b) => b.balance - a.balance).map((u) => ({ ...pubUser(u), balance: u.balance, referredBy: u.referredBy })));
    }
    if (s1==='users' && s2 && ['archive','restore'].includes(s3) && method==='POST') {
      const u=fullUser(d,s2), remove=s3==='archive';
      if (u?.role!=='user' || !!u.archived===remove) return err(400,'Account unavailable');
      if (remove && (u.balance!==0 || [d.bets,d.deposits,d.withdrawals].some(list=>list.some(x=>x.userId===s2 && x.status==='pending'))))
        return err(400,'Removal requires zero balance and no pending bets or payments.');
      u.archived=remove;
      u.version=(u.version||0)+1;
      db.save(d);
      db.audit(me.id,'user.'+s3,u.username,s2);
      return ok({archived:remove});
    }
    if (s1==='users' && s2 && fullUser(d,s2)?.archived) return err(400,'Restore this account first');
    if (s1 === 'users' && s2 && s3 === 'ban' && method === 'POST') {
      const u = fullUser(d, s2); if (!u || u.role === 'owner' || me.id===u.id) return err(400, 'Cannot ban this account');
      u.banned = true; db.save(d); db.audit(me.id, 'user.ban', u.username, B.reason || 'rule violation');
      return ok({ banned: true });
    }
    if (s1 === 'users' && s2 && s3 === 'unban' && method === 'POST') {
      const u = fullUser(d, s2); if (!u) return err(404, 'Not found');
      if (u.archived || u.role==='owner' || me.id===u.id) return err(400,'Cannot manage this account');
      u.banned = false; db.save(d); db.audit(me.id, 'user.unban', u.username, '');
      return ok({ banned: false });
    }
    if (s1 === 'users' && s2 && method === 'PATCH') { // attach referral code
      const u = fullUser(d, s2); if (!u) return err(404, 'Not found');
      if (u.role!=='user') return err(400,'Player not found');
      u.referredBy = B.referredBy || null; db.save(d);
      return ok(pubUser(u));
    }

    if (s1 === 'referrals') {
      if (method === 'GET') return ok(d.referralCodes.map((c) => ({ ...c, ...referralStats(d, c.code) })).sort((a, b) => b.deposits - a.deposits));
      if (method === 'POST') {
        if (!B.label) return err(400, 'Enter a label for this referral link');
        const code = 'R-' + (B.code || Math.random().toString(36).slice(2, 7)).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (d.referralCodes.some((c) => c.code === code)) return err(400, 'Code already exists');
        d.referralCodes.push({ code, label: B.label, userId: null, createdAt: Date.now() }); db.save(d);
        db.audit(me.id, 'referral.create', code, B.label);
        return ok({ code, label: B.label, link: location.origin + '/?ref=' + code });
      }
    }

    if (s1 === 'settings') {
      if (me.role !== 'owner') return err(403,'Only the owner can access settings');
      if (method === 'GET') return ok(d.settings);
      if (method === 'PUT') {
        const allowed = ['site_name', 'site_logo_url', 'telegram_recovery_url', 'telegram_id_url', 'telegram_deposit_url', 'telegram_withdraw_url', 'referral_note', 'min_bet', 'max_bet', 'min_deposit', 'min_withdraw'];
        allowed.forEach((k) => { if (B[k] !== undefined) d.settings[k] = B[k]; });
        db.save(d); db.audit(me.id, 'settings.update', '', allowed.filter((k) => B[k] !== undefined).join(','));
        return ok(d.settings);
      }
    }

    if (s1 === 'bets' && method === 'GET') {
      let list = d.bets;
      if (query.status) list = list.filter((b) => b.status === query.status);
      if (query.matchId) list = list.filter((b) => b.matchId === query.matchId);
      return ok(list.sort((a, b) => b.createdAt - a.createdAt).map((b) => {
        const mt = d.matches.find((x) => x.id === b.matchId);
        return { ...b, username: userName(d, b.userId), matchTitle: mt?.title || '-' };
      }));
    }
  }

  // ---------- management operations on legacy /owner routes ----------
  if (m === 'owner') {
    const O = requireRole(d, token, ['overview','users','audit'].includes(s1) ? ['owner','admin'] : ['owner']);
    if (O.error) return O.error;

    if (s1 === 'overview' && method === 'GET') {
      const users = d.users.filter((u) => u.role === 'user');
      const deposits = d.deposits.filter((x) => x.status === 'approved').reduce((s, x) => s + x.amount, 0);
      const withdrawals = d.withdrawals.filter((x) => x.status === 'approved').reduce((s, x) => s + x.amount, 0);
      const betVolume = d.bets.filter(b=>b.status!=='cancelled').reduce((s, b) => s + b.amount, 0);
      const payouts = d.txns.filter((t) => t.type === 'bet_win').reduce((s, t) => s + t.amount, 0);
      return ok({
        totalUsers: users.filter(u=>!u.archived).length, admins: d.users.filter((u) => u.role === 'admin').length,
        totalUserBalance: +users.reduce((s, u) => s + u.balance, 0).toFixed(2),
        totalDeposits: +deposits.toFixed(2), totalWithdrawals: +withdrawals.toFixed(2),
        betVolume: +betVolume.toFixed(2), payouts: +payouts.toFixed(2),
        housePL: +(betVolume - payouts).toFixed(2)
      });
    }

    if (s1 === 'users' && !s2 && method === 'POST') {
      const username = (B.username || '').toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return err(400, 'Username: 3-20 chars, letters/numbers/_ only');
      if (d.users.some((u) => u.username.toLowerCase() === username)) return err(400, 'Username already taken');
      const temp = B.tempPassword && B.tempPassword.length >= 6 ? B.tempPassword : 'T' + Math.random().toString(36).slice(2, 8).toUpperCase();
      if (B.role === 'admin' && username === 'owner') return err(400, 'Invalid');
      const opening=Number(B.balance??0);
      if (!Number.isFinite(opening) || opening<0 || opening>1000000 || opening!==+opening.toFixed(2) || (B.role==='admin' && opening))
        return err(400,'Invalid opening deposit');
      const u = db.newUser({username,password:temp,role:B.role==='admin'?'admin':'user',balance:0,mustChangePassword:true,referredBy:B.referredBy||null});
      d.users.push(u);
      if (opening>0) {
        const ref='opening_'+u.id,stamp=Date.now();
        u.totalDeposited=opening;
        db.txn(d,u,'deposit',opening,ref,'Opening deposit');
        d.deposits.unshift({id:ref,userId:u.id,amount:opening,status:'approved',note:'Opening deposit',processedBy:me.username,processedAt:stamp,createdAt:stamp});
      }
      const code = personalCode(u);
      d.referralCodes.push({ code, label: username + ' personal link', userId: u.id, createdAt: Date.now() });
      db.save(d); db.audit(me.id, 'user.create', username, `role=${u.role} temp-pass`);
      return ok({ user: pubUser(u), tempPassword: temp, personalCode: code });
    }

    if (s1 === 'users' && s2) {
      const u = fullUser(d, s2); if (!u) return err(404, 'User not found');
      if (u.archived || u.role==='owner' || me.id===u.id) return err(400,'Cannot manage this account');
      if (method==='POST' && ['deposit','withdraw'].includes(s3)) {
        const deposit=s3==='deposit',list=deposit?d.deposits:d.withdrawals;
        const ref='manual_'+B.requestId,amt=B.amount,stamp=Date.now();
        if(u.role!=='user'||!B.requestId||!Number.isFinite(amt)||amt<=0||amt>=10000000||amt!==+amt.toFixed(2)) return err(400,'Invalid payment');
        if(list.some(r=>r.id===ref)) return err(400,'Already recorded');
        if(list.some(r=>r.userId===u.id && r.status==='pending')) return err(400,'Resolve the pending request first');
        if(!deposit && amt>u.balance) return err(400,'Insufficient balance');
        const note=B.note?.trim() || (deposit?'Manual deposit':'Manual withdrawal');
        const total=deposit?'totalDeposited':'totalWithdrawn';
        u[total]=+((u[total]||0)+amt).toFixed(2);
        db.txn(d,u,s3,deposit?amt:-amt,ref,note);
        list.unshift({id:ref,userId:u.id,amount:amt,status:'approved',note,processedBy:me.username,createdAt:stamp,processedAt:stamp});
        db.save(d);db.audit(me.id,deposit?'deposit.manual':'withdrawal.manual',u.username,ref+' '+amt);
        return ok({balance:u.balance,id:ref});
      }
      if (s3 === 'credit' && method === 'POST') {
        const amt = num(B.amount);
        if (!amt || amt <= 0) return err(400, 'Enter a valid amount');
        db.txn(d, u, 'adjustment', amt, null, B.note || 'Coins credited by staff');
        db.save(d); db.audit(me.id, 'user.credit', u.username, String(amt));
        return ok({ user: pubUser(u) });
      }
      if (s3 === 'debit' && method === 'POST') {
        const amt = num(B.amount);
        if (!amt || amt <= 0) return err(400, 'Enter a valid amount');
        if (u.balance < amt) return err(400, 'User balance too low');
        db.txn(d, u, 'adjustment', -amt, null, B.note || 'Coins debited by staff');
        db.save(d); db.audit(me.id, 'user.debit', u.username, String(amt));
        return ok({ user: pubUser(u) });
      }
      if (s3 === 'reset-password' && method === 'POST') {
        const temp = 'T' + Math.random().toString(36).slice(2, 8).toUpperCase();
        u.version=(u.version||0)+1; u.password = 'mock$' + temp; u.mustChangePassword = true; u.lockedUntil = 0; u.failedCount = 0;
        db.save(d); db.audit(me.id, 'user.resetPassword', u.username, 'temp-pass issued');
        return ok({ tempPassword: temp });
      }
      if (s3 === 'reset-withdrawal-password' && method === 'POST') {
        u.withdrawalPassword = null; db.save(d); db.audit(me.id, 'user.resetWPassword', u.username, '');
        return ok({ cleared: true });
      }
      if (s3 === 'role' && method === 'POST') {
        if (u.role === 'owner') return err(400, 'Cannot change owner');
        const r = B.role === 'admin' ? 'admin' : 'user';
        u.role = r; db.save(d); db.audit(me.id, 'user.role', u.username, r);
        return ok(pubUser(u));
      }
    }

    if (s1 === 'audit' && method === 'GET') {
      return ok(d.audit.slice(0, 200).map((a) => ({ ...a, actor: userName(d, a.actorId) })));
    }
  }

  return err(404, 'Unknown API route: ' + method + ' ' + path);
}
