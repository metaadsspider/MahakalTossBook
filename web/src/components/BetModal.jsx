import {serverNow} from '../lib/clock';
import React, { useEffect, useState } from 'react';
import { Modal, toast, TeamLogo, Icons } from './ui';
import { POST } from '../lib/api';
import { money } from '../lib/format';
import { useAuth } from '../App';

const QUICK = [50, 100, 500, 1000, 5000];

export default function BetModal({ now, match, onClose, onDone }) {
  const { user, setUser } = useAuth();
  const [side, setSide] = useState(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const amt = +amount || 0;
  const win = Math.round(amt * (100 + match.rate))/100;

  useEffect(() => { document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, []);

  const closed=!(now < match.endTime);
  const place = async () => {
    if (!(serverNow() < match.endTime)) return toast('Betting closed or server time unavailable','err');
    if (!side) return toast('Select which team will win the toss', 'err');
    if (!amt) return toast('Enter bet amount', 'err');
    if (amt < match.minBet) return toast(`Minimum bet is ${money(match.minBet)}`, 'err');
    if (amt > match.maxBet) return toast('Maximum bet is '+money(match.maxBet),'err');
    if (amt > user.balance) return toast('Insufficient balance — deposit first', 'err');
    setBusy(true);
    try {
      const res = await POST('/bets', { matchId: match.id, side, amount: amt });
      setUser({ ...user, balance: res.balance });
      toast(`Bet placed on ${side === 'A' ? match.teamA.name : match.teamB.name} — good luck! 🍀`, 'ok');
      onDone(res);
      onClose();
    } catch (e) {
      toast(e.message, 'err');
    } finally { setBusy(false); }
  };

  return (
    <Modal title={`Toss — ${match.title}`} onClose={onClose}>
      <div className="li-sub" style={{ marginBottom: 4 }}>
        <span className="chip gold"><Icons.coin style={{ width: 13, height: 13 }} /> Rate {match.rate}</span>
        <span className="chip blue">Wallet {money(user.balance)}</span>
        <span className="chip gray">Min {money(match.minBet)}</span>
      </div>

      <div className="pick-grid">
        <div className={'pick tg-' + (match.teamA.grad || 'blue') + (side === 'A' ? ' sel' : '')} onClick={() => setSide('A')}>
          <TeamLogo name={match.teamA.name} src={match.teamA.logo} />
          <div className="team-name">{match.teamA.name}</div>
        </div>
        <div className={'pick tg-' + (match.teamB.grad || 'red') + (side === 'B' ? ' sel' : '')} onClick={() => setSide('B')}>
          <TeamLogo name={match.teamB.name} src={match.teamB.logo} />
          <div className="team-name">{match.teamB.name}</div>
        </div>
      </div>

      <div className="field mt8">
        <label>Amount</label>
        <input
          type="number" inputMode="numeric" placeholder={`Between ${money(match.minBet)} and ${money(match.maxBet)}`}
          value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus
        />
      </div>
      <div className="quick-amts">
        {QUICK.map((q) => (
          <button key={q} className="qamt" onClick={() => setAmount(String(q))}>{q >= 1000 ? q / 1000 + 'K' : q}</button>
        ))}
        <button className="qamt" onClick={() => setAmount(String(Math.min(user.balance,match.maxBet)))}>MAX</button>
      </div>

      {amt > 0 && (
        <div className="win-preview">
          If {side ? (side === 'A' ? match.teamA.name : match.teamB.name) : 'selected team'} wins the toss you get {money(win)}
          <div className="small muted" style={{ fontWeight: 600, marginTop: 2 }}>
            ({money(amt)} × {(1 + match.rate / 100).toFixed(2)} — rate {match.rate})
          </div>
        </div>
      )}

      <button className="btn mt14" onClick={place} disabled={busy || closed}>
        {busy ? 'Placing…' : closed ? 'Betting unavailable' : '🎲 Place Bet'}
      </button>
      <div className="sec-note small">
        Stake is cut from wallet instantly. Loss = stake lost. Win credited automatically at rate {match.rate}.
      </div>
    </Modal>
  );
}
