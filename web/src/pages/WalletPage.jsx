import React, { useEffect, useState } from 'react';
import { AppShell, useAuth } from '../App';
import { GET } from '../lib/api';
import { telegramContact } from '../lib/brand';
import { toast } from '../components/ui';
import { money, dateStr } from '../lib/format';

function DeskLink({ url, label, outline=false }) {
  const href = telegramContact(url);
  const className = outline ? 'btn btn-outline' : 'btn';
  if (!href) return <button className={className} disabled>{label}</button>;
  return <a className={className} href={href} rel="noreferrer" style={{textDecoration:'none'}}>{label}</a>;
}

export default function WalletPage() {
  const { user, refreshMe } = useAuth();
  const [settings, setSettings] = useState(null);
  const [deposits, setDeposits] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  useEffect(() => {
    let active=true;
    function reload() {
      refreshMe();
      GET('/settings').then(s=>active && setSettings(s)).catch(()=>active && setSettings({}));
    }
    reload();
    GET('/deposits').then(d=>active && setDeposits(d)).catch(e=>toast(e.message,'err'));
    GET('/withdrawals').then(w=>active && setWithdrawals(w)).catch(e=>toast(e.message,'err'));
    window.addEventListener('focus',reload);
    return ()=>{ active=false; window.removeEventListener('focus',reload); };
  }, [refreshMe]);
  const unavailable=settings && (!telegramContact(settings.telegram_deposit_url) || !telegramContact(settings.telegram_withdraw_url));

  return (
    <AppShell>
      <div className="page">
        <div className="bal-card">
          <div className="bal-lbl">Wallet Balance</div>
          <div className="bal-val">{money(user.balance)}</div>
          <div className="bal-btns">
            <DeskLink label="＋ Deposit" url={settings?.telegram_deposit_url} />
            <DeskLink label="Withdraw" url={settings?.telegram_withdraw_url} outline />
          </div>
          {unavailable && <p className="small" role="status">A Telegram contact is unavailable. Contact support or try again later.</p>}
        </div>

        <div className="login-note mt14">
          Deposit and Withdraw open Telegram. Never share your passwords or OTPs in chat.
        </div>

        <div className="sect-title">Deposit history</div>
        {deposits.length === 0 && <div className="empty">No in-app deposit requests</div>}
        {deposits.map((d) => (
          <div className="list-item" key={d.id}>
            <div className="li-main">
              <div className="li-title">{money(d.amount)}</div>
              <div className="li-sub"><span>Ref: {d.note}</span><span>{dateStr(d.createdAt)}</span></div>
            </div>
            <StatusChip s={d.status} />
          </div>
        ))}

        <div className="sect-title">Withdrawal history</div>
        {withdrawals.length === 0 && <div className="empty">No in-app withdrawal requests</div>}
        {withdrawals.map((w) => (
          <div className="list-item" key={w.id}>
            <div className="li-main">
              <div className="li-title">{money(w.amount)}</div>
              <div className="li-sub"><span>{dateStr(w.createdAt)}</span>{w.reason && <span className="chip red">{w.reason}</span>}</div>
            </div>
            <StatusChip s={w.status} />
          </div>
        ))}
      </div>

    </AppShell>
  );
}

function StatusChip({ s }) {
  const map = { pending: ['gray', '⏳ Pending'], approved: ['green', '✓ Approved'], rejected: ['red', '✕ Rejected'] };
  const [cls, label] = map[s] || ['gray', s];
  return <span className={'chip ' + cls}>{label}</span>;
}
