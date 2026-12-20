import React, { useEffect, useState } from 'react';
import { AppShell } from '../App';
import { GET } from '../lib/api';
import { Icons, Spinner } from '../components/ui';
import { money, dateStr } from '../lib/format';

const TYPE_LABEL = {
  deposit: ['Deposit', 'gold'], bet_win: ['Bet Win', 'green'], bet_loss: ['Bet Lost', 'gray'],
  withdraw: ['Withdraw', 'red'], refund: ['Refund', 'blue'], adjustment: ['Adjustment', 'blue'],
  bet_edit: ['Bet Edited', 'gold'], bet: ['Bet Placed', 'red'], referral: ['Referral', 'green']
};

export default function PassbookPage() {
  const [txns, setTxns] = useState(null);
  const [error,setError]=useState('');
  useEffect(() => { GET('/passbook').then(setTxns).catch(e => setError(e.message)); }, []);
  if (error) return <AppShell><div className="page center-screen" role="alert">{error}<button className="btn" onClick={()=>location.reload()}>Retry</button></div></AppShell>;
  if (!txns) return <AppShell><div className="page center-screen"><Spinner /></div></AppShell>;

  return (
    <AppShell>
      <div className="page">
        <div className="sect-title" style={{ marginTop: 16 }}>Passbook — All Transactions</div>
        {txns.length === 0 && <div className="empty"><Icons.book />No transactions yet</div>}
        {txns.map((t) => {
          const [label, cls] = TYPE_LABEL[t.type] || [t.type, 'gray'];
          const amt = t.amount;
          return (
            <div className="list-item" key={t.id}>
              <div className="li-main">
                <div className="li-title">{label} {t.ref && <span className="muted small">— {t.ref}</span>}</div>
                <div className="li-sub">
                  <span>{t.note}</span>
                  <span>{dateStr(t.createdAt)}</span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className={'amt ' + (amt > 0 ? 'pos' : amt < 0 ? 'neg' : '')}>
                  {amt > 0 ? '+' : ''}{money(amt)}
                </div>
                <div className="small muted" style={{ marginTop: 3 }}>Bal {money(t.balanceAfter)}</div>
                {t.status === 'pending' && <span className="chip gray">⏳</span>}
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
