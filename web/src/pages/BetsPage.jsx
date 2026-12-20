import React, { useEffect, useState } from 'react';
import { AppShell, useAuth } from '../App';
import { GET, POST } from '../lib/api';
import { Icons, Spinner, Modal, toast } from '../components/ui';
import {serverNow} from '../lib/clock';
import {useServerTime} from '../lib/useServerTime';
import { money, dateStr, countdown } from '../lib/format';

function canChange(b,now) {
  return b.status==='pending' && b.visible && !b.result && b.state==='open' && now<b.endTime;
}
function remaining(b,now) {
  const {h,m,s}=countdown(b.endTime,now);
  return [h,m,s].map(n=>String(n).padStart(2,'0')).join(':');
}

export default function BetsPage() {
  const now=useServerTime();
  const {refreshMe}=useAuth();
  const [snapshot,setSnapshot]=useState(null);
  const [busy,setBusy]=useState(false);
  const [action,setAction]=useState(null);
  const [limits,setLimits]=useState(null);
  const [bets, setBets] = useState(null);
  const [tab, setTab] = useState('open');

  const [error,setError]=useState('');
  const request=React.useRef(0);
  function load() {
    const seq=++request.current;
    GET('/bets').then(list=>{if(seq===request.current){setBets(list);setError('');}})
      .catch(e=>{if(seq===request.current)setError(e.message);});
  }
  useEffect(()=>{
    load();
    GET('/settings').then(setLimits).catch(()=>{});
    const timer=setInterval(()=>{if(!document.hidden)load();},15000);
    window.addEventListener('focus',load);
    return ()=>{request.current++; clearInterval(timer);window.removeEventListener('focus',load);};
  },[]);
  if (error) return <AppShell><div className="page center-screen" role="alert">{error}<button className="btn" onClick={()=>location.reload()}>Retry</button></div></AppShell>;
  if (!bets) return <AppShell><div className="page center-screen"><Spinner /></div></AppShell>;

  const open = bets.filter((b) => b.status === 'pending');
  const eligible=open.filter(b=>canChange(b,now));
  const total=rows=>rows.reduce((n,b)=>n+Math.round(b.amount*100),0)/100;
  const cancelAll=async()=>{
    if (!snapshot || busy || !Number.isFinite(serverNow())) return;
    setBusy(true);
    try {
      const r=await POST('/bets/cancel-all',{bets:snapshot});
      toast(r.count+' cancelled · '+money(r.refund)+' refunded'+(r.skipped?' · '+r.skipped+' unchanged':''),'ok');
      setTab('hist');
    } catch(e) {toast(e.message,'err');}
    finally {setBusy(false);setSnapshot(null);load();refreshMe();}
  };
  const hist = bets.filter((b) => b.status !== 'pending');
  const list = tab === 'open' ? open : hist;

  return (
    <AppShell>
      <div className="page">
        <div className="tabbar" style={{ gridTemplateColumns:'repeat(2,minmax(0,1fr))',position: 'static', padding: '14px 0 6px' }}>
          <button className={'tab' + (tab === 'open' ? ' active' : '')} onClick={() => setTab('open')}>Open ({open.length})</button>
          <button className={'tab' + (tab === 'hist' ? ' active' : '')} onClick={() => setTab('hist')}>History ({hist.length})</button>
        </div>

        {tab==='open' && eligible.length>0 && (
          <div className="list-item" style={{flexWrap:'wrap'}}>
            <div className="li-main" style={{minWidth:120}}>
              <div className="li-title gold">{money(total(eligible))}</div>
              <div className="small muted">{eligible.length} cancellable {eligible.length===1?'bet':'bets'}</div>
            </div>
            <button className="btn btn-sm btn-red" disabled={busy} onClick={()=>setSnapshot(eligible.map(({id,side,amount})=>({id,side,amount})))}>
              Cancel all bets
            </button>
          </div>
        )}
        {list.length === 0 && (
          <div className="empty">
            <Icons.ticket />
            {tab === 'open' ? 'No open bets — pick a match from Home' : 'No bet history yet'}
          </div>
        )}

        {list.map((b) => {
          const myTeam = b.side === 'A' ? b.teamA : b.teamB;
          const winner = b.result === 'A' ? b.teamA : b.result === 'B' ? b.teamB : null;
          const won = b.status === 'won';
          const cancelled=b.status==='cancelled';
          const editable=canChange(b,now);
          const lost = b.status === 'lost';
          return (
            <div className="list-item" style={{flexWrap:"wrap"}} key={b.id}>
              <div className="li-main">
                <div className="li-title">{b.matchTitle}</div>
                <div className="li-sub">
                  <span>Pick: <b className="gold">{myTeam}</b></span>
                  <span>Rate {b.rate}</span>
                  <span>{dateStr(b.createdAt)}</span>
                </div>
                {!cancelled && b.settledAt && winner && (
                  <div className="li-sub small">Toss won by: <b>{winner}</b></div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className={'amt ' + (won ? 'pos' : lost ? 'neg' : '')}>
                  {cancelled ? money(b.amount) : won ? '+' + money(b.amount * (1 + b.rate / 100)) : '−' + money(b.amount)}
                </div>
                <div style={{ marginTop: 4 }}>
                  {b.status === 'pending' && <span className="chip gray">{editable?'Open':!Number.isFinite(now)?'Syncing':'Closed'}</span>}
                  {cancelled && <span className="chip green">Refunded</span>}
                  {won && <span className="chip green">✓ Won</span>}
                  {lost && <span className="chip red">✕ Lost</span>}
                </div>
              </div>
              {cancelled && <div className="small muted" style={{width:'100%'}}>Cancelled · {dateStr(b.settledAt)} IST</div>}
              {editable && <div style={{width:'100%',borderTop:'1px solid var(--line)',paddingTop:10}}>
                <div className="small muted">Closes {dateStr(b.endTime)} IST · <b className="gold">{remaining(b,now)} left</b></div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginTop:10}}>
                  <button className="btn btn-sm" onClick={()=>setAction({bet:b,kind:'edit'})}>Edit bet</button>
                  <button className="btn btn-sm btn-outline" onClick={()=>setAction({bet:b,kind:'cancel'})}>Cancel bet</button>
                </div>
              </div>}
            </div>
          );
        })}
      </div>
      {snapshot && <Modal title="Cancel all open bets?" onClose={()=>{if(!busy)setSnapshot(null);}}>
        <div className="request-preview">
          {snapshot.length} {snapshot.length===1?'bet':'bets'} across all matches
          <div className="gold">Refund up to {money(total(snapshot))}</div>
        </div>
        <p className="small">Only bets still open when the server receives your confirmation will be refunded. New, changed, closed and settled bets stay unchanged.</p>
        <div className="row2 mt14">
          <button className="btn btn-dark" disabled={busy} onClick={()=>setSnapshot(null)}>Keep bets</button>
          <button className="btn btn-red" disabled={busy || !Number.isFinite(now)} onClick={cancelAll}>{busy?'Cancelling…':'Confirm cancel all'}</button>
        </div>
      </Modal>}
      {action && <ChangeBet {...action} now={now} limits={limits}
        latest={bets.find(b=>b.id===action.bet.id)} close={()=>setAction(null)}
        reload={()=>{load();refreshMe();}} />}
    </AppShell>
  );
}

function ChangeBet({bet,kind,limits,latest,now,close,reload}) {
  const cancel=kind==='cancel';
  const [side,setSide]=useState(bet.side);
  const [stake,setStake]=useState(String(bet.amount));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const amount=Number(stake);
  const delta=cancel?bet.amount:+(bet.amount-amount).toFixed(2);
  const stale=!latest || latest.amount!==bet.amount || latest.side!==bet.side;
  const active=!stale && canChange(latest,now);
  const valid=cancel || (Number.isFinite(amount) && amount>0 && amount===+amount.toFixed(2)
    && (side!==bet.side || amount!==bet.amount));
  async function submit() {
    if (busy || !valid || !active || !canChange(latest,serverNow())) return;
    setBusy(true);
    setError('');
    try {
      const result=await POST('/bets/'+bet.id+'/'+kind,{
        previousAmount:bet.amount,previousSide:bet.side,...(cancel?{}:{amount,side})
      });
      toast(cancel?money(result.delta)+' refunded':'Bet updated','ok');
      close();
    } catch(e) {setError(e.message);}
    finally {setBusy(false);reload();}
  }
  return <Modal title={cancel?'Cancel bet?':'Edit bet'} onClose={()=>!busy && close()}>
    <div className="li-title">{bet.matchTitle}</div>
    <p className="small muted">Current pick · {bet.side==='A'?bet.teamA:bet.teamB} · {money(bet.amount)} · Rate {bet.rate}</p>
    {active ? <>
      <div className="gold small">Time left {remaining(bet,now)}</div>
      {cancel ? <p>This returns <b className="gold">{money(bet.amount)}</b> to your wallet. This bet will no longer settle.</p> : <>
        <div className="field mt14">
          <label htmlFor="edit-side">Team</label>
          <select id="edit-side" value={side} disabled={busy} onChange={e=>setSide(e.target.value)}>
            <option value="A">{bet.teamA}</option><option value="B">{bet.teamB}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="edit-amount">Stake (₹)</label>
          <input id="edit-amount" type="number" step="0.01" inputMode="decimal" value={stake} disabled={busy} onChange={e=>setStake(e.target.value)}/>
          {limits && <div className="small muted">{money(limits.min_bet)} – {money(limits.max_bet)}</div>}
        </div>
        <p className="small">{!valid?'Change your team or enter a new stake.':delta===0?'No balance change':delta>0?money(delta)+' returned to wallet':money(-delta)+' extra from wallet'}</p>
      </>}
    </> : <p role="alert">{stale?'Bet changed. Check your latest bets.':!Number.isFinite(now)?'Waiting for server time.':'Betting closed. Changes are locked.'}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="row2 mt14">
      <button className="btn btn-dark" disabled={busy} onClick={close}>{cancel && active?'Keep bet':'Back'}</button>
      {active && <button className={'btn'+(cancel?' btn-red':'')} disabled={busy || !valid} onClick={submit}>
        {busy?'Saving…':cancel?'Confirm cancel':'Save changes'}
      </button>}
    </div>
  </Modal>;
}
