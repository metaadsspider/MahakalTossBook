import React, { useEffect, useState, useCallback } from 'react';
import {useAuth} from '../../App';
import {bookName} from '../../lib/brand';
import { GET, POST, PATCH } from '../../lib/api';
import { Modal, toast, Icons } from '../../components/ui';
import { money, dateStr, copyText } from '../../lib/format';

/* Owner and admin share account management. */
export default function UsersTab({ adminsOnly }) {
  const {user:actor}=useAuth();
  const [rows, setRows] = useState(null);
  const [removed,setRemoved] = useState(false);
  const [busy,setBusy] = useState(false);
  const request = React.useRef(0);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState(null);
  const [created, setCreated] = useState(null);

  const load = useCallback(() => {
    const seq=++request.current;
    return GET(adminsOnly ? '/admin/users?all=1&role=admin' : '/admin/users?role=user' + (removed?'&archived=1':'') + (q ? '&q=' + encodeURIComponent(q) : ''))
      .then((list) => seq===request.current && setRows(list.filter((u) => (adminsOnly ? u.role === 'admin' : u.role === 'user'))))
      .catch((e) => toast(e.message, 'err'));
  }, [q, adminsOnly, removed]);
  useEffect(() => { const timer=setTimeout(load,250); return ()=>{clearTimeout(timer); request.current++;}; }, [load]);

  async function toggleRemoved(u) {
    if (!u.archived && u.balance!==0) return toast('Removal requires a zero balance.', 'err');
    const prompt = u.archived
      ? 'Restore '+u.username+'? Existing bans still apply.'
      : 'Remove '+u.username+'? This signs them out and blocks login. History stays available and you can restore them later.';
    if (busy || !window.confirm(prompt)) return;
    setBusy(true);
    try {
      await POST('/admin/users/'+u.id+(u.archived?'/restore':'/archive'),{});
      toast(u.username+(u.archived?' restored':' removed'));
      await load();
    } catch(e) { toast(e.message,'err'); }
    finally { setBusy(false); }
  }

  const title = adminsOnly ? 'Admin Accounts' : removed ? 'Removed users' : 'Users — Balances & Coins';

  return (
    <>
      <div className="between mb8 wrap">
        <div className="sect-title" style={{ margin: 0 }}>{title}</div>
        <div className="flex user-tools">
          {!adminsOnly && (
            <input
              className="qamt" style={{ width: 160, padding: '9px 10px', textAlign: 'left', minWidth: 130 }}
              disabled={busy} placeholder="Search username…" value={q} onChange={(e) => setQ(e.target.value.toLowerCase())}
            />
          )}
          {!adminsOnly && <button className="btn btn-sm btn-dark" disabled={busy}
            onClick={()=>{setRows(null); setQ(''); setRemoved(!removed);}}>
            {removed?'Back to users':'Removed users'}
          </button>}
          <button className="btn btn-sm" onClick={() => setCreating(true)}>＋ Create {adminsOnly ? 'Admin' : 'User'}</button>
        </div>
      </div>

      {!rows ? <div className="center-screen"><div className="spin" /></div> : rows.length === 0 ? (
        <div className="empty">No accounts found</div>
      ) : (
        <div className="tbl-wrap">
          <table className="ptable accounts">
            <thead>
              <tr>
                <th>User</th><th>Balance</th>{!adminsOnly && <th>Referred By</th>}<th>Deposited</th><th>Withdrawn</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="u-cell">
                      <span className={'avatar' + (u.banned ? ' ban' : '')}>{u.username[0].toUpperCase()}</span>
                      <div><b>{u.username}</b><div className="small muted">Joined {dateStr(u.createdAt).split(',')[0]}</div>
                      <div className="small muted">Last login {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'}) : '— never'}</div></div>
                    </div>
                  </td>
                  <td data-label="Balance"><b className="gold">{money(u.balance)}</b></td>
                  {!adminsOnly && (
                    <td data-label="Referred by">
                        <button disabled={u.archived} className="link small" onClick={() => setAction({ user: u, kind: 'ref' })}>{u.referredBy ? <b className="gold">{u.referredBy}</b> : <span className="muted">set —</span>}</button>
                    </td>
                  )}
                  <td data-label="Deposited" className="small">{money(u.totalDeposited)}</td>
                  <td data-label="Withdrawn" className="small">{money(u.totalWithdrawn)}</td>
                  <td>
                    {u.archived ? <span className="chip red">Removed</span> : u.banned ? <span className="chip red">Banned</span> : <span className="chip green">Active</span>}
                  </td>
                  <td>
                     {u.archived ? <button className="btn btn-sm btn-green" disabled={busy} onClick={()=>toggleRemoved(u)}>Restore</button> : actor.id === u.id ? <span className="muted small">Your account</span> : <div className="pactions">
                      {!adminsOnly && (
                        <>
                          <button className="btn btn-sm btn-green" onClick={()=>setAction({user:u,kind:'deposit'})}>+ Deposit</button>
                          <button className="btn btn-sm btn-red" onClick={()=>setAction({user:u,kind:'withdraw'})}>− Withdraw</button>
                          <button className="btn btn-sm" onClick={() => setAction({ user: u, kind: 'credit' })}>+ Coins</button>
                          <button className="btn btn-sm btn-dark" onClick={() => setAction({ user: u, kind: 'debit' })}>− Coins</button>
                        </>
                      )}
                      <button className="btn btn-sm btn-dark" onClick={() => setAction({ user: u, kind: 'temp' })}>Reset password</button>
                      {!u.banned
                        ? <button className="btn btn-sm btn-red" onClick={() => POST(`/admin/users/${u.id}/ban`, { reason: 'rule violation' }).then(load).catch((e) => toast(e.message, 'err'))}>Ban</button>
                        : <button className="btn btn-sm btn-green" onClick={() => POST(`/admin/users/${u.id}/unban`).then(load).catch((e) => toast(e.message, 'err'))}>Unban</button>}
                      {!adminsOnly && <button className="btn btn-sm btn-red" disabled={busy} onClick={()=>toggleRemoved(u)}>Remove</button>}
                    </div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && <CreateUserModal adminsOnly={adminsOnly} onClose={() => setCreating(false)} onCreated={(r) => { setCreated(r); load(); }} />}
      {created && <TempPassModal created={created} onClose={() => setCreated(null)} />}
      {action && <ActionModal action={action} onClose={() => setAction(null)} onDone={load} />}
    </>
  );
}

/* ---------- create user or admin ---------- */
function CreateUserModal({ adminsOnly, onClose, onCreated }) {
  const [f, setF] = useState({ username: '', tempPassword: '', balance: 0, referredBy: '', role: adminsOnly ? 'admin' : 'user' });
  const [codes, setCodes] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { GET('/admin/referrals').then(setCodes).catch(() => {}); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    try {
      const res = await POST('/owner/users', { ...f, balance: f.role==='user' ? Number(f.balance) : 0 });
      onCreated(res); onClose();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal title={`Create ${adminsOnly ? 'Admin' : 'User'} Account`} onClose={onClose}>
      <div className="sec-note">The account is created with a <b>temporary password</b> — the user must change it on first login (compulsory).</div>
      <div className="row2">
        <div className="field"><label>Username</label>
          <input value={f.username} onChange={set('username')} placeholder="lowercase, 3-20 chars" autoFocus /></div>
        <div className="field"><label>Temp password (blank = auto)</label>
          <input value={f.tempPassword} onChange={set('tempPassword')} placeholder="auto-generate" /></div>
      </div>
      {!adminsOnly && (
        <>
          <div className="row2">
            {f.role==='user' && <div className="field"><label htmlFor="opening-deposit">Opening deposit (₹)</label>
              <input id="opening-deposit" type="number" min="0" step="0.01" value={f.balance} onChange={set('balance')} />
              <div className="small muted">Counts as an approved deposit. Leave at ₹0 for an unfunded account.</div></div>}
            <div className="field"><label>Referred by (referral link)</label>
              <select value={f.referredBy} onChange={set('referredBy')}>
                <option value="">— none —</option>
                {codes.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}
              </select>
            </div>
          </div>
          <div className="field"><label>Role</label>
            <select value={f.role} onChange={set('role')}>
              <option value="user">User (player)</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </>
      )}
      <button className="btn" onClick={submit} disabled={busy || !f.username}>{busy ? 'Creating…' : 'Create Account'}</button>
    </Modal>
  );
}

/* ---------- show temp password ---------- */
function TempPassModal({ created, onClose }) {
  const {brand}=useAuth();
  return (
    <Modal title="Account Created ✓" onClose={onClose}>
      <div className="sec-note">Send these details to the user on Telegram. They <b>must</b> change the password at first login.</div>
      <div className="temp-pass-box">
        <div className="small muted">USER ID</div>
        <div className="tp">{created.user.username}</div>
        <div className="small muted" style={{ marginTop: 8 }}>TEMPORARY PASSWORD</div>
        <div className="tp">{created.tempPassword}</div>
        {created.user.balance > 0 && <div className="small mt8">Opening deposit: <b className="gold">{money(created.user.balance)}</b></div>}
      </div>
      <button className="btn mt14" onClick={() => copyText(`${bookName(brand)}\nUser ID: ${created.user.username}\nTemp password: ${created.tempPassword}\nLogin & change your password immediately.`).then(() => toast('Details copied — paste in Telegram', 'ok'))}>
        <Icons.copy /> Copy Details for Telegram
      </button>
    </Modal>
  );
}

/* ---------- credit / debit / referral attach / temp pass reset ---------- */
function ActionModal({ action, onClose, onDone }) {
  if (action.kind==='deposit' || action.kind==='withdraw') return <PaymentModal {...action} onClose={onClose} onDone={onDone}/>;
  return <OtherAction action={action} onClose={onClose} onDone={onDone}/>;
}

function OtherAction({action,onClose,onDone}) {
  const { user, kind } = action;
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [codes, setCodes] = useState([]);
  const [refCode, setRefCode] = useState(user.referredBy || '');
  const [verified,setVerified]=useState(false);
  const [newTemp, setNewTemp] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (kind === 'ref') GET('/admin/referrals').then(setCodes).catch(() => {}); }, [kind]);

  const run = async () => {
    setBusy(true);
    try {
      if (kind === 'credit') {
        await POST(`/owner/users/${user.id}/credit`, { amount: +amount, note });
        toast(`Credited ${money(+amount)} to ${user.username}`, 'ok'); onDone(); onClose();
      } else if (kind === 'debit') {
        await POST(`/owner/users/${user.id}/debit`, { amount: +amount, note });
        toast(`Debited ${money(+amount)} from ${user.username}`, 'ok'); onDone(); onClose();
      } else if (kind === 'ref') {
        await PATCH(`/admin/users/${user.id}`, { referredBy: refCode });
        toast('Referral link updated', 'ok'); onDone(); onClose();
      } else if (kind === 'temp') {
        const r = await POST(`/owner/users/${user.id}/reset-password`);
        setNewTemp(r.tempPassword);
      }
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal
      title={kind === 'credit' ? `Credit coins — ${user.username}`
        : kind === 'debit' ? `Debit coins — ${user.username}`
        : kind === 'ref' ? `Referral link — ${user.username}`
        : `Reset password — ${user.username}`}
      onClose={()=>{if(!busy)onClose()}}
    >
      {kind === 'credit' || kind === 'debit' ? (
        <>
          <p className="small muted">Coin adjustments change the wallet only. Deposit and withdrawal totals stay unchanged.</p>
          <div className="sec-note">Current balance: <b className="gold">{money(user.balance)}</b></div>
          <div className="row2">
            <div className="field"><label>Amount (₹)</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></div>
            <div className="field"><label>Note (for passbook)</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for adjustment" /></div>
          </div>
          <button className={'btn ' + (kind === 'debit' ? 'btn-red' : '')} onClick={run} disabled={busy || !amount}>
            {busy ? 'Working…' : kind === 'credit' ? `Credit ${money(+amount || 0)}` : `Debit ${money(+amount || 0)}`}
          </button>
        </>
      ) : kind === 'ref' ? (
        <>
          <div className="field"><label>Attach user to referral link</label>
            <select value={refCode} onChange={(e) => setRefCode(e.target.value)}>
              <option value="">— none —</option>
              {codes.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}
            </select>
          </div>
          <button className="btn" onClick={run} disabled={busy}>Save</button>
        </>
      ) : newTemp ? (
        <>
          <p className="small muted">Shown once. Send privately to the verified account holder. They must change it at the next sign-in.</p>
          <div className="temp-pass-box">
            <div className="small muted">NEW TEMPORARY PASSWORD FOR {user.username.toUpperCase()}</div>
            <div className="tp">{newTemp}</div>
          </div>
          <button className="btn mt14" onClick={() => copyText(`User ID: ${user.username}\nTemporary password: ${newTemp}\nSign in and change this password immediately.`).then(() => toast('Copied', 'ok')).catch(()=>toast('Select the temporary password to copy it manually','err'))}>
            <Icons.copy /> Copy login details
          </button>
          <button className="btn btn-dark mt8" onClick={() => { onDone(); onClose(); }}>Done</button>
        </>
      ) : (
        <>
          <div className="sec-note">This signs out {user.username}, replaces their login password and clears any login lock. Their balance and withdrawal PIN stay unchanged.</div>
          <label className="verified"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified this person owns the account using an existing trusted contact.</label>
          <button className="btn" onClick={run} disabled={busy || !verified}>{busy ? 'Generating…' : 'Generate temporary password'}</button>
        </>
      )}
    </Modal>
  );
}

function PaymentModal({user,kind,onClose,onDone}) {
  const deposit=kind==='deposit';
  const label=deposit?'Deposit':'Withdrawal';
  const [amount,setAmount]=useState('');
  const [note,setNote]=useState('');
  const [checked,setChecked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [requestId]=useState(()=>crypto.randomUUID());
  const value=Number(amount);
  const valid=Number.isFinite(value) && value>0 && value<10000000 && value===+value.toFixed(2);
  const insufficient=!deposit && value>user.balance;
  const preview=(Math.round(user.balance*100)+(deposit?1:-1)*Math.round(value*100))/100;
  const enabled=valid && !insufficient && checked && !busy;
  async function record() {
    if (!enabled) return;
    setBusy(true);
    setError('');
    try {
      const saved=await POST('/owner/users/'+user.id+'/'+kind,{amount:value,note:note.trim(),requestId});
      toast(label+' recorded for '+user.username+' · Balance '+money(saved.balance),'ok');
      onClose();
    } catch(e) {
      setError(e.message);
      setChecked(false);
    } finally {
      setBusy(false);
      onDone();
    }
  }
  return (
    <Modal title={label+' — '+user.username} onClose={()=>{if(!busy) onClose();}}>
      <div className="sec-note">Records an approved {label.toLowerCase()} immediately. No bank transfer is made.</div>
      <div className="field">
        <label htmlFor="payment-value">Amount (₹)</label>
        <input id="payment-value" autoFocus type="number" inputMode="decimal" min="0.01" step="0.01" disabled={busy}
          value={amount} onChange={e=>{setAmount(e.target.value);setChecked(false);setError('');}}/>
      </div>
      <div className="field">
        <label htmlFor="payment-note">Payment reference or note (optional)</label>
        <input id="payment-note" maxLength={120} value={note} disabled={busy} placeholder="Visible in passbook"
          onChange={e=>{setNote(e.target.value);setChecked(false);}}/>
      </div>
      <div className="request-preview">
        Balance <b>{money(user.balance)}</b>
        {valid && !insufficient && <> → <b className="gold">{money(preview)}</b></>}
        {insufficient && <div role="alert">Insufficient balance</div>}
        {amount && !valid && <div role="alert">Enter a positive amount below ₹1 crore with up to two decimals.</div>}
      </div>
      <label className="verified"><input type="checkbox" checked={checked} disabled={busy || !valid || insufficient} onChange={e=>setChecked(e.target.checked)}/>
        I verified the payment {deposit?'from':'to'} {user.username} and checked it hasn’t already been recorded.
      </label>
      {error && <p role="alert">{error}</p>}
      <button className={'btn '+(deposit?'btn-green':'btn-red')} disabled={!enabled} onClick={record}>
        {busy?'Recording…':'Record '+label.toLowerCase()+(valid?' · '+money(value):'')}
      </button>
    </Modal>
  );
}
