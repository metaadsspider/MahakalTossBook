import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { POST, REF_KEY } from '../lib/api';
import { useAuth } from '../App';
import Recovery from '../components/Recovery';
import {bookName} from '../lib/brand';
import { Logo, toast, Icons } from '../components/ui';
import { copyText } from '../lib/format';

export default function LoginPage() {
  const nav = useNavigate();
  const { setUser, brand:settings } = useAuth();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot,setForgot] = useState(false);
  const [useInvite,setUseInvite]=useState(false);
  const incoming = new URLSearchParams(window.location.search).get('ref');
  const ref = incoming && /^[A-Za-z0-9_-]{2,20}$/.test(incoming) ? incoming.toUpperCase() : localStorage.getItem(REF_KEY) || '';



  const go = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) return toast('Enter username and password', 'err');
    setBusy(true);
    try {
      const res = await POST('/auth/login', { username: username.trim(), password,
        ...(ref && useInvite ? {referralCode:ref} : {}) });
      localStorage.removeItem(REF_KEY);
      setUser(res.user);
      toast('Welcome back, ' + res.user.username + '!', 'ok');
      const u = res.user;
      if (u.mustChangePassword || !u.hasWithdrawalPassword || !u.tcAccepted) nav('/onboarding');
      else if (u.role === 'admin' || u.role === 'owner') nav('/panel');
      else nav('/');
    } catch (err) {
      toast(err.message, 'err');
    } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <Logo src={settings?.site_logo_url} />
      <h1 className="site-name" style={{marginBottom:0}}>{bookName(settings)}</h1>

      <div className="login-card card gold">
        {ref && (
          <div className="ref-chip">
            <Icons.gift style={{ width: 16, height: 16 }} />
            Referral code: <b>{ref}</b>
            <button className="link" onClick={() => copyText(ref).then(() => toast('Referral code copied', 'ok'))} title="Copy">
              <Icons.copy style={{ width: 14, height: 14 }} />
            </button>
          </div>
        )}
        {ref && <label className="verified">
          <input type="checkbox" checked={useInvite} onChange={e=>setUseInvite(e.target.checked)}/>
          <span>Use this code on my first login. The referrer can see their total referred players and combined deposits.</span>
        </label>}
        <form onSubmit={go}>
          <div className="field">
            <label htmlFor="login-user">User ID</label>
            <input id="login-user" value={username} onChange={(e) => setU(e.target.value)} placeholder="Your game ID" autoCapitalize="none" autoComplete="username" />
          </div>
          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input id="login-password" type="password" value={password} onChange={(e) => setP(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
          </div>
          <button className="btn" disabled={busy} type="submit">
            {busy ? 'Logging in…' : 'Login'}
          </button>
        </form>
        <button className="forgot" onClick={()=>setForgot(true)}>Forgot password?</button>
        {forgot && <Recovery username={username} settings={settings} onClose={()=>setForgot(false)}/>}

        <div className="divider">Don&apos;t have an ID?</div>
        {settings?.telegram_id_url && !settings.telegram_id_url.includes('/your_getid_bot') && <a className="btn btn-outline" href={settings.telegram_id_url} target="_blank" rel="noreferrer">
          <Icons.tg /> Get ID from Telegram
        </a>}
        <div className="login-note">
          New IDs are issued only from our official Telegram.
          {ref ? <> Tell us code <b className="gold">{ref}</b> when you ask for your ID.</> : null}
          <br />By logging in you accept our <Link to="/terms">Rules &amp; Terms</Link>.
        </div>
      </div>

      <div className="login-note" style={{ marginTop: 18 }}>
        <Icons.shield style={{ width: 13, height: 13, verticalAlign: -2, color: 'var(--gold)' }} /> Login attempts are limited. Keep your password private.
      </div>
    </div>
  );
}
