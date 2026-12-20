import React, { useEffect, useState } from 'react';
import { AppShell, useAuth } from '../App';
import { GET, POST } from '../lib/api';
import { Modal, toast, Icons, Spinner } from '../components/ui';
import { money, copyText, dateStr } from '../lib/format';
import { Link } from 'react-router-dom';

export default function ProfilePage() {
  const { user, logout, refreshMe } = useAuth();
  const [modal, setModal] = useState(null); // 'pass' | 'wpass' | 'ref'
  const [ref, setRef] = useState(null);

  const [refError,setRefError]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    const load=()=>GET('/referral/me').then(r=>{
      if (!active) return;
      setRef({...r,link:location.origin+'/?ref='+encodeURIComponent(r.code)});
      setRefError('');
    }).catch(e=>{if(active)setRefError(e.message);});
    load();
    window.addEventListener('focus',load);
    return ()=>{active=false;window.removeEventListener('focus',load);};
  },[user.id,revision]);

  return (
    <AppShell>
      <div className="page">
        <div className="bal-card">
          <div className="flex" style={{ justifyContent: 'center', gap: 12 }}>
            <div className="avatar" style={{ width: 54, height: 54, fontSize: 22 }}>{user.username[0].toUpperCase()}</div>
          </div>
          <div className="bal-lbl" style={{ marginTop: 10 }}>User ID</div>
          <div className="site-name" style={{ fontSize: 24 }}>{user.username}</div>
          <div className="li-sub" style={{ justifyContent: 'center', marginTop: 6 }}>
            <span className="chip gold">{user.role === 'user' ? 'Player' : user.role.toUpperCase()}</span>
            <span className="chip gray">Since {dateStr(user.createdAt).split(',')[0]}</span>
          </div>
          <div className="bal-lbl" style={{ marginTop: 14 }}>Balance</div>
          <div className="bal-val" style={{ fontSize: 30 }}>{money(user.balance)}</div>
        </div>

        <div className="sect-title">Security</div>
        <button className="list-item" style={{ width: '100%', cursor: 'pointer', textAlign: 'left' }} onClick={() => setModal('pass')}>
          <div className="li-main"><div className="li-title"><Icons.lock style={{ width: 15, height: 15, verticalAlign: -2, color: 'var(--gold)' }} /> Change Login Password</div>
            <div className="li-sub"><span>Use a strong password you never shared</span></div></div>
          <span className="chev gold">›</span>
        </button>
        <button className="list-item" style={{ width: '100%', cursor: 'pointer', textAlign: 'left' }} onClick={() => setModal('wpass')}>
          <div className="li-main"><div className="li-title"><Icons.shield style={{ width: 15, height: 15, verticalAlign: -2, color: 'var(--gold)' }} /> Change Withdrawal Password</div>
            <div className="li-sub"><span>Keep this password private</span></div></div>
          <span className="chev gold">›</span>
        </button>

        <div className="sect-title">My referrals</div>
        {ref && <ReferralStats stats={ref.stats}/>}
        {refError && <p role="alert">{refError}</p>}
        <div className="between mb8">
          <span className="small muted">{ref?'Approved deposits only':refError?'Stats unavailable':'Loading referrals…'}</span>
          <button className="link small" onClick={()=>setRevision(v=>v+1)}>Refresh</button>
        </div>
        <button className="list-item" style={{ width: '100%', cursor: 'pointer', textAlign: 'left' }} disabled={!ref} onClick={() => {setRevision(v=>v+1); setModal('ref');}}>
          <div className="li-main">
            <div className="li-title"><Icons.gift style={{ width: 15, height: 15, verticalAlign: -2, color: 'var(--gold)' }} /> My Referral Link</div>
            <div className="li-sub"><span>View your code and copy your link</span></div>
          </div>
          <span className="chev gold">›</span>
        </button>

        <div className="sect-title">More</div>
        {(user.role === 'owner' || user.role === 'admin') && (
          <Link to="/panel" className="list-item" style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
            <div className="li-title"><Icons.crown style={{ width: 15, height: 15, verticalAlign: -2, color: 'var(--gold)' }} /> Open {user.role === 'owner' ? 'Owner' : 'Admin'} Panel</div>
            <div className="li-sub"><span>Manage matches, deposits, withdrawals &amp; users</span></div>
          </Link>
        )}
        <Link to="/terms" className="list-item" style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
          <div className="li-title"><Icons.book style={{ width: 15, height: 15, verticalAlign: -2, color: 'var(--gold)' }} /> Rules &amp; Terms &amp; Conditions</div>
        </Link>
        <button className="list-item" style={{ width: '100%', cursor: 'pointer', textAlign: 'left' }} onClick={logout}>
          <div className="li-title" style={{ color: '#ff8d80' }}><Icons.logout style={{ width: 15, height: 15, verticalAlign: -2 }} /> Logout</div>
        </button>

        <div className="login-note">
          Play only if online gambling is legal in your country/state. 18+ only. Play responsibly.
        </div>
      </div>

      {modal === 'pass' && <PassModal onClose={() => setModal(null)} />}
      {modal === 'wpass' && <WPassModal onClose={() => setModal(null)} onDone={refreshMe} />}
      {modal === 'ref' && ref && <RefModal ref_={ref} onClose={() => setModal(null)} />}
    </AppShell>
  );
}

function PassModal({ onClose }) {
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [c, setC] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (n.length < 6) return toast('New password must be at least 6 characters', 'err');
    if (n !== c) return toast('New passwords do not match', 'err');
    setBusy(true);
    try { await POST('/auth/change-password', { oldPassword: o, newPassword: n, confirmPassword: c }); toast('Login password updated', 'ok'); onClose(); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Modal title="Change Login Password" onClose={onClose}>
      <div className="field"><label>Current password</label><input type="password" value={o} onChange={(e) => setO(e.target.value)} /></div>
      <div className="field"><label>New password</label><input type="password" value={n} onChange={(e) => setN(e.target.value)} /></div>
      <div className="field"><label>Confirm new password</label><input type="password" value={c} onChange={(e) => setC(e.target.value)} /></div>
      <button className="btn" onClick={submit} disabled={busy}>{busy ? <Spinner /> : 'Update'}</button>
    </Modal>
  );
}

function WPassModal({ onClose, onDone }) {
  const { user } = useAuth();
  const isChange = user.hasWithdrawalPassword;
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [c, setC] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (n.length < 4) return toast('Min 4 characters', 'err');
    if (n !== c) return toast('Passwords do not match', 'err');
    setBusy(true);
    try {
      if (isChange) await POST('/auth/change-withdrawal-password', { oldPassword: o, newPassword: n });
      else await POST('/auth/set-withdrawal-password', { password: n });
      toast('Withdrawal password saved', 'ok'); onDone(); onClose();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Modal title={isChange ? 'Change Withdrawal Password' : 'Set Withdrawal Password'} onClose={onClose}>
      {isChange && <div className="field"><label>Current withdrawal password</label><input type="password" value={o} onChange={(e) => setO(e.target.value)} /></div>}
      <div className="field"><label>New withdrawal password</label><input type="password" value={n} onChange={(e) => setN(e.target.value)} /></div>
      <div className="field"><label>Confirm new</label><input type="password" value={c} onChange={(e) => setC(e.target.value)} /></div>
      <button className="btn" onClick={submit} disabled={busy}>{busy ? <Spinner /> : 'Save'}</button>
    </Modal>
  );
}

function RefModal({ ref_, onClose }) {
  return (
    <Modal title="Refer & Earn" onClose={onClose}>
      <div className="sec-note">These totals count player accounts linked to your code. Link visits, pending payments and coin adjustments are excluded.</div>
      <div className="temp-pass-box">
        <div className="lbl small muted">YOUR REFERRAL CODE</div>
        <div className="tp">{ref_.code}</div>
      </div>
      <div className="field mt14">
        <label>Your link</label>
        <input readOnly value={ref_.link} onFocus={(e) => e.target.select()} />
      </div>
      <button className="btn btn-outline" onClick={() => copyText(ref_.link).then(() => toast('Link copied!', 'ok'))}>
        <Icons.copy /> Copy Link
      </button>
      <ReferralStats stats={ref_.stats}/>
    </Modal>
  );
}

function ReferralStats({stats}) {
  return <div style={{display:'grid',gridTemplateColumns:'minmax(0,2fr) minmax(0,3fr)',gap:8,marginBlock:12,overflowWrap:'anywhere'}}>
    <div className="stat"><div className="sl">Players joined</div><div className="sv">{stats.users}</div></div>
    <div className="stat"><div className="sl">Total deposits</div><div className="sv gold">{money(stats.deposits)}</div></div>
  </div>;
}
