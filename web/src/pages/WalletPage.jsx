import React, { useEffect, useState } from 'react';
import { AppShell, useAuth } from '../App';
import { GET, POST } from '../lib/api';
import { Modal, toast, Icons, Spinner } from '../components/ui';
import { money, dateStr, copyText } from '../lib/format';

export default function WalletPage() {
  const { user, refreshMe } = useAuth();
  const [settings, setSettings] = useState(null);
  const [deposits, setDeposits] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [mode, setMode] = useState(null); // 'deposit' | 'withdraw'

  const load = async () => {
    const [s, d, w] = await Promise.all([GET('/settings'), GET('/deposits'), GET('/withdrawals')]);
    setSettings(s); setDeposits(d); setWithdrawals(w);
  };
  useEffect(() => { load().catch((e) => toast(e.message, 'err')); }, []);
  useEffect(() => { refreshMe(); }, [mode]);

  const pendingW = withdrawals.some((w) => w.status === 'pending');

  return (
    <AppShell>
      <div className="page">
        <div className="bal-card">
          <div className="bal-lbl">Wallet Balance</div>
          <div className="bal-val">{money(user.balance)}</div>
          <div className="bal-btns">
            <button className="btn" onClick={() => setMode('deposit')}>＋ Deposit</button>
            <button className="btn btn-outline" onClick={() => setMode('withdraw')}>Withdraw</button>
          </div>
        </div>

        <div className="list-item mt14" style={{ background: 'rgba(217,58,43,0.07)', borderColor: 'rgba(217,58,43,0.35)' }}>
          <div className="li-main">
            <div className="li-title small" style={{ textTransform: 'none' }}>
              ⚠️ One withdrawal at a time. If you already have a pending withdrawal, wait for it to be approved before placing another.
            </div>
          </div>
        </div>

        <div className="sect-title">Deposit Requests</div>
        {deposits.length === 0 && <div className="empty">No deposits yet</div>}
        {deposits.map((d) => (
          <div className="list-item" key={d.id}>
            <div className="li-main">
              <div className="li-title">{money(d.amount)}</div>
              <div className="li-sub"><span>Ref: {d.note}</span><span>{dateStr(d.createdAt)}</span></div>
            </div>
            <StatusChip s={d.status} />
          </div>
        ))}

        <div className="sect-title">Withdrawal Requests</div>
        {withdrawals.length === 0 && <div className="empty">No withdrawals yet</div>}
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

      {mode === 'deposit' && <DepositModal settings={settings} onClose={() => setMode(null)} onDone={() => { refreshMe(); load().catch(e=>toast(e.message,'err')); }} />}
      {mode === 'withdraw' && (
        <WithdrawModal
          settings={settings} hasWPass={user.hasWithdrawalPassword} blocked={pendingW}
          onClose={() => setMode(null)} onDone={() => { refreshMe(); load().catch(e=>toast(e.message,'err')); }}
        />
      )}
    </AppShell>
  );
}

function StatusChip({ s }) {
  const map = { pending: ['gray', '⏳ Pending'], approved: ['green', '✓ Approved'], rejected: ['red', '✕ Rejected'] };
  const [cls, label] = map[s] || ['gray', s];
  return <span className={'chip ' + cls}>{label}</span>;
}

/* ---------- deposit: request then redirect to Telegram ---------- */
function DepositModal({ settings, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // {request, telegram}

  const submit = async () => {
    setBusy(true);
    try {
      const res = await POST('/deposits', { amount: +amount, note });
      setDone(res);
      onDone();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal title="💰 Deposit Coins" onClose={onClose}>
      {!done ? (
        <>
          <div className="sec-note">Minimum deposit <b>{money(settings?.min_deposit || 100)}</b>. After submitting, open our <b>Telegram</b> to send the payment — coins are added only after verification.</div>
          <div className="row2">
            <div className="field">
              <label>Amount (₹)</label>
              <input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" autoFocus />
            </div>
            <div className="field">
              <label>Payment ref (UTR / TXN)</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="From your payment app" />
            </div>
          </div>
          <div className="quick-amts">
            {[100, 500, 1000, 5000].map((q) => (
              <button key={q} className="qamt" onClick={() => setAmount(String(q))}>{q}</button>
            ))}
          </div>
          <div className="list-item mt14" style={{ background: 'rgba(217,58,43,0.06)', borderColor: 'rgba(217,58,43,0.3)' }}>
            <div className="li-title small" style={{ textTransform: 'none' }}>
              🚫 Pay only from <b>YOUR own account</b>. No 3rd-party payments, no fake screenshots — permanent ID ban.
            </div>
          </div>
          <button className="btn mt14" onClick={submit} disabled={busy || !amount || !note}>
            {busy ? <Spinner /> : 'Create Deposit Request'}
          </button>
        </>
      ) : (
        <>
          <div className="win-preview">
            Deposit request for <b>{money(done.request.amount)}</b> created.<br />
            <span className="small">Now open Telegram and send the payment + screenshot.</span>
          </div>
          <a className="btn mt14" href={done.telegram} target="_blank" rel="noreferrer">
            <Icons.tg /> Continue on Telegram
          </a>
          <div className="sec-note small">Already sent? Coins arrive automatically after verification (usually minutes). Track status below in your wallet.</div>
          <button className="btn btn-dark mt8" onClick={onClose}>Done</button>
        </>
      )}
    </Modal>
  );
}

/* ---------- withdrawal: needs withdrawal password + telegram redirect ---------- */
function WithdrawModal({ settings, hasWPass, blocked, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [wpass, setWpass] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  if (blocked && !done) {
    return (
      <Modal title="Withdraw Coins" onClose={onClose}>
        <div className="win-preview" style={{ borderColor: 'rgba(217,58,43,0.5)', background: 'rgba(217,58,43,0.08)', color: '#ff8d80' }}>
          You already have a pending withdrawal.<br />
          <span className="small">Wait for it to be approved before requesting another.</span>
        </div>
        <button className="btn btn-dark mt14" onClick={onClose}>Close</button>
      </Modal>
    );
  }

  const submit = async () => {
    setBusy(true);
    try {
      const res = await POST('/withdrawals', { amount: +amount, withdrawalPassword: wpass, note });
      setDone(res);
      onDone();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal title="Withdraw Coins" onClose={onClose}>
      {!done ? (
        <>
          {!hasWPass && (
            <div className="win-preview" style={{ borderColor: 'rgba(245,200,66,0.5)', background: 'rgba(245,200,66,0.08)', color: 'var(--gold)' }}>
              <Icons.lock style={{ width: 15, height: 15, verticalAlign: -3 }} /> Set your withdrawal password first (Profile → Security).
            </div>
          )}
          <div className="sec-note">Minimum <b>{money(settings?.min_withdraw || 200)}</b>. Withdrawal goes to the <b>same account</b> you deposited from. One pending withdrawal at a time.</div>
          <div className="field">
            <label>Amount (₹)</label>
            <input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="200" autoFocus disabled={!hasWPass} />
          </div>
          <div className="field">
            <label>Withdrawal password</label>
            <input type="password" value={wpass} onChange={(e) => setWpass(e.target.value)} placeholder="Your 4+ char withdrawal PIN" disabled={!hasWPass} />
          </div>
          <div className="field">
            <label>Payment details (account you deposited from)</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. UPI 98xxxxxx21 / Bank a/c" disabled={!hasWPass} />
          </div>
          <button className="btn" onClick={submit} disabled={busy || !hasWPass || !amount || !wpass}>
            {busy ? <Spinner /> : 'Request Withdrawal'}
          </button>
        </>
      ) : (
        <>
          <div className="win-preview">
            Withdrawal of <b>{money(done.request.amount)}</b> requested.<br />
            <span className="small">Open Telegram and send your payment details to process it.</span>
          </div>
          <a className="btn mt14" href={done.telegram} target="_blank" rel="noreferrer">
            <Icons.tg /> Continue on Telegram
          </a>
          <button className="btn btn-dark mt8" onClick={onClose}>Done</button>
        </>
      )}
    </Modal>
  );
}
