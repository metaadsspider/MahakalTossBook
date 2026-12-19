import React, { useState } from 'react';
import {bookName,telegramContact} from '../../lib/brand';
import { PUT } from '../../lib/api';
import { toast, Icons, Spinner } from '../../components/ui';

/* Settings: branding, telegram links, limits (owner edits, admin views) */
export default function SettingsTab({ settings, reload, isOwner }) {
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!f && settings) setF({ ...settings, site_name:bookName(settings) });
  if (!f) return <div className="center-screen"><div className="spin" /></div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    const recovery=telegramContact(f.telegram_recovery_url);
    if(f.telegram_recovery_url?.trim() && !recovery) return toast('Enter a Telegram username like @YourSupport or a direct t.me link','err');
    setBusy(true);
    try {
      const saved=await PUT('/admin/settings', { ...f, telegram_recovery_url:recovery, min_bet: +f.min_bet, max_bet: +f.max_bet, min_deposit: +f.min_deposit, min_withdraw: +f.min_withdraw });
      setF(saved); toast('Settings saved', 'ok'); reload(saved);
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const F = (label, k, hint) => (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input id={k} value={f[k] || ''} onChange={set(k)} disabled={!isOwner} />
      {hint && <div className="hint">{hint}</div>}
    </div>
  );

  return (
    <>
      <div className="sect-title" style={{ marginTop: 0 }}>Site Branding</div>
      <div className="pgrid pcard">
        {F('Site name', 'site_name')}
        {F('Site logo URL (Google image link)', 'site_logo_url', 'Leave blank for the Mahakal logo')}
        {F('Get-ID Telegram link', 'telegram_id_url', 'Shown on login screen — new users go here to get an ID')}
        {F('Password recovery Telegram', 'telegram_recovery_url', 'Use @username or https://t.me/username for a private support chat. Blank uses the Get ID contact.')}
        {F('Deposit Telegram link', 'telegram_deposit_url', 'Deposit opens this Telegram contact directly (@username or https://t.me/username)')}
        {F('Withdrawal Telegram link', 'telegram_withdraw_url', 'Withdraw opens this Telegram contact directly (@username or https://t.me/username)')}
      </div>

      <div className="sect-title">Limits</div>
      <div className="pgrid pcard">
        {F('Minimum bet (₹)', 'min_bet')}
        {F('Maximum bet (₹)', 'max_bet')}
        {F('Minimum deposit (₹)', 'min_deposit')}
        {F('Minimum withdrawal (₹)', 'min_withdraw')}
      </div>

      <div className="sect-title">Referral Note</div>
      <div className="pcard">
        {F('Note shown to users about referrals', 'referral_note')}
      </div>

      {isOwner ? (
        <button className="btn" onClick={save} disabled={busy} style={{ maxWidth: 300 }}>
          {busy ? <Spinner /> : 'Save Settings'}
        </button>
      ) : (
        <div className="list-item"><Icons.lock style={{ width: 15, height: 15, color: 'var(--gold)' }} />
          <div className="li-title small" style={{ textTransform: 'none' }}>View only — only the owner can change settings.</div>
        </div>
      )}
    </>
  );
}
