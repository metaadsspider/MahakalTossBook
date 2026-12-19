import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { POST } from '../lib/api';
import { BookHeader, useAuth } from '../App';
import { toast, Icons } from '../components/ui';
import TermsBody from './TermsBody';

/* First-login wizard: 1) change temp password 2) set withdrawal password 3) accept rules */
export default function OnboardingPage() {
  const { user, setUser, logout } = useAuth();
  const nav = useNavigate();
  const steps = [
    { key: 'pass', done: !user?.mustChangePassword, title: 'Change Login Password' },
    { key: 'wpass', done: !!user?.hasWithdrawalPassword, title: 'Set Withdrawal Password' },
    { key: 'tc', done: !!user?.tcAccepted, title: 'Rules & Terms' }
  ];
  const active = steps.findIndex((s) => !s.done);
  const step = active === -1 ? 2 : active;

  return (
    <div className="login-wrap" style={{ justifyContent: 'flex-start', paddingTop: 56 }}>
      <BookHeader/><div className="site-name" style={{ fontSize: 22 }}>Account Setup</div>
      <div className="login-sub">Welcome <b className="gold">{user?.username}</b> — secure your account first (one time)</div>

      <div className="steps">
        {steps.map((s, i) => <i key={s.key} className={i <= step ? 'on' : ''} />)}
      </div>

      <div className="login-card card gold">
        {step === 0 && <StepPass onDone={async () => { setUser({...user,mustChangePassword:false}); toast('Login password updated', 'ok'); }} />}
        {step === 1 && <StepWPass onDone={async () => { setUser({...user,hasWithdrawalPassword:true}); toast('Withdrawal password set', 'ok'); }} />}
        {step === 2 && <StepTc onDone={async () => {
          setUser({...user,tcAccepted:true});
          toast('All set — enjoy the game!', 'ok');
          nav(user.role === 'admin' || user.role === 'owner' ? '/panel' : '/');
        }} />}
      </div>

      <button className="link small" style={{ marginTop: 14 }} onClick={() => { logout(); }}>
        Logout instead
      </button>
    </div>
  );
}

function StepPass({ onDone }) {
  const [oldP, setOld] = useState('');
  const [newP, setNew] = useState('');
  const [cP, setC] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (newP.length < 6) return toast('New password must be at least 6 characters', 'err');
    if (newP !== cP) return toast('New passwords do not match', 'err');
    setBusy(true);
    try {
      await POST('/auth/change-password', { oldPassword: oldP, newPassword: newP, confirmPassword: cP });
      await onDone();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="modal-title" style={{ marginBottom: 8 }}><Icons.lock style={{ width: 18, height: 18, color: 'var(--gold)', verticalAlign: -4 }} /> Change Login Password</div>
      <div className="sec-note">Your account was created with a <b>temporary password</b>. You must set your own password now — this is compulsory.</div>
      <div className="field"><label>Current (temporary) password</label>
        <input type="password" value={oldP} onChange={(e) => setOld(e.target.value)} placeholder="Temporary password" /></div>
      <div className="field"><label>New password</label>
        <input type="password" value={newP} onChange={(e) => setNew(e.target.value)} placeholder="Min 6 characters" /></div>
      <div className="field"><label>Confirm new password</label>
        <input type="password" value={cP} onChange={(e) => setC(e.target.value)} placeholder="Repeat new password" /></div>
      <button className="btn" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Update Password'}</button>
    </>
  );
}

function StepWPass({ onDone }) {
  const [p, setP] = useState('');
  const [c, setC] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (p.length < 4) return toast('Withdrawal password must be at least 4 characters', 'err');
    if (p !== c) return toast('Passwords do not match', 'err');
    setBusy(true);
    try {
      await POST('/auth/set-withdrawal-password', { password: p });
      await onDone();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="modal-title" style={{ marginBottom: 8 }}><Icons.shield style={{ width: 18, height: 18, color: 'var(--gold)', verticalAlign: -4 }} /> Set Withdrawal Password</div>
      <div className="sec-note">This password protects your <b>withdrawals</b>. You must enter it every time you request a withdrawal. Keep it different from your login password.</div>
      <div className="field"><label>Withdrawal password</label>
        <input type="password" value={p} onChange={(e) => setP(e.target.value)} placeholder="4+ characters (e.g. 4-digit PIN)" /></div>
      <div className="field"><label>Confirm withdrawal password</label>
        <input type="password" value={c} onChange={(e) => setC(e.target.value)} placeholder="Repeat" /></div>
      <button className="btn" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Set Withdrawal Password'}</button>
    </>
  );
}

function StepTc({ onDone }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const accept = async () => {
    setBusy(true);
    try {
      await POST('/me/accept-tc', {});
      await onDone();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="modal-title" style={{ marginBottom: 8 }}><Icons.book style={{ width: 18, height: 18, color: 'var(--gold)', verticalAlign: -4 }} /> Rules &amp; Terms</div>
      <div className="sec-note">Read carefully — accounts breaking these rules are <b>banned permanently</b>. Full version: <Link to="/terms" className="link">open rules page</Link></div>
      <div className="tbox terms-body"><TermsBody /></div>
      <label className="flex" style={{ alignItems: 'flex-start', gap: 10, margin: '10px 0 14px', cursor: 'pointer' }}>
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ marginTop: 3, width: 17, height: 17, accentColor: '#f5c842' }} />
        <span className="small" style={{ lineHeight: 1.6 }}>I am 18+, online gambling is <b className="gold">legal in my country/state</b>, and I accept all rules, terms and conditions.</span>
      </label>
      <button className="btn" onClick={accept} disabled={!ok || busy}>{busy ? 'Saving…' : 'Accept & Continue'}</button>
    </>
  );
}
