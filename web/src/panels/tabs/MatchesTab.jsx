import {serverNow} from '../../lib/clock';
import React, { useEffect, useState, useCallback } from 'react';
import { GET, POST, PUT, DEL } from '../../lib/api';
import { Modal, toast, Icons, TeamLogo } from '../../components/ui';
import { money } from '../../lib/format';

// Group by scheduled closing time. IST has a fixed UTC+05:30 offset.
const DAY = 86400000;
const IST = 330 * 60000;
const dayOf = ms => Math.floor((ms + IST) / DAY);
const toLocalInput = ms => new Date(ms + IST).toISOString().slice(0,16);
const calendar = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
const endLabel = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});

function groupMatches(matches,today) {
  const days = new Map([[today,[]]]);
  for (const match of matches) {
    const day = dayOf(match.endTime);
    if (!days.has(day)) days.set(day,[]);
    days.get(day).push(match);
  }
  const order = day => day===today ? 0 : day===today-1 ? 1 : day>today ? 2 : 3;
  return [...days.entries()]
    .sort(([a],[b])=>order(a)-order(b) || (a>today ? a-b : b-a))
    .map(([day,rows])=>({
      day,
      label:day===today?'Today':day===today-1?'Yesterday':day===today+1?'Tomorrow':day>today?'Upcoming':'Earlier',
      date:calendar.format(day*DAY-IST),
      rows:rows.sort((a,b)=>day>today ? a.endTime-b.endTime : b.endTime-a.endTime)
    }));
}

const GRADS = [
  ['blue', 'Blue'], ['red', 'Red'], ['maroon', 'Maroon'], ['purple', 'Purple'], ['green', 'Green'], ['gold', 'Gold']
];

export default function MatchesTab() {
  const [matches, setMatches] = useState(null);
  const [now,setNow] = useState(serverNow);
  const today=dayOf(now);
  useEffect(()=>{
    // Render the table only when the day, sync state or a closing time changes.
    function tick() {
      const next=serverNow();
      setNow(previous=>{
        if (!Number.isFinite(next) || !Number.isFinite(previous) || dayOf(previous)!==dayOf(next)) return next;
        const changed=matches?.some(m=>!m.result && (previous<m.endTime)!==(next<m.endTime));
        return changed ? next : previous;
      });
    }
    tick();
    const timer=setInterval(tick,500);
    return ()=>clearInterval(timer);
  },[matches]);
  const [creating, setCreating] = useState(false);
  const [editing,setEditing] = useState(null);
  const [removal,setRemoval] = useState(null);
  const [deleting,setDeleting] = useState(false);
  const [abandon,setAbandon]=useState(null);
  const [resultFor, setResultFor] = useState(null);
  const [betsOf, setBetsOf] = useState(null);

  const load = useCallback(() => {
    GET('/admin/matches').then(setMatches).catch((e) => toast(e.message, 'err'));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="between mb8">
        <div className="sect-title" style={{ margin: 0 }}>Toss Matches</div>
        <button className="btn btn-sm" disabled={!Number.isFinite(now)} onClick={() => setCreating(true)}>＋ New Match</button>
      </div>

      {!Number.isFinite(now) ? <div className="empty" role="status">Syncing server time… Check your connection.</div> : !matches ? <div className="center-screen"><div className="spin" /></div> : groupMatches(matches,today).map(({day,label,date,rows})=>(
        <section key={day} aria-labelledby={'match-day-'+day}>
          <h2 className="sect-title" id={'match-day-'+day} style={{flexWrap:'wrap'}}>
            <span className="gold">{label}</span>
            <span className="small muted" style={{letterSpacing:0}}>{date} · IST</span>
            <span className="chip gold">{rows.length}</span>
          </h2>
          {!rows.length ? <div className="small muted" style={{padding:'10px 2px'}}>No matches today</div> :
            <div className="tbl-wrap">
              <table className="ptable cards-table">
                <thead>
                  <tr>
                    <th>Match</th><th>Teams</th><th>End Time</th><th>Rate</th><th>Pool</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="u-cell">
                          {m.badge === 'popular' && <span title="Popular">🔥</span>}
                          {m.badge === 'live_soon' && <span title="Live Soon">⭐</span>}
                          <b>{m.title}</b>
                        </div>
                        <div className="small muted">{m.visible === false ? 'hidden' : ''}</div>
                      </td>
                      <td>
                        <div className="flex" style={{ gap: 5 }}>
                          <span className={'tg-' + m.teamA.grad} style={{ padding: '3px 8px', borderRadius: 7, fontSize: 11, fontWeight: 700 }}>{m.teamA.name}</span>
                          <span className="muted">vs</span>
                          <span className={'tg-' + m.teamB.grad} style={{ padding: '3px 8px', borderRadius: 7, fontSize: 11, fontWeight: 700 }}>{m.teamB.name}</span>
                        </div>
                      </td>
                      <td data-label="End time">{endLabel.format(m.endTime)}</td>
                      <td data-label="Rate"><b className="gold">{m.rate}</b></td>
                      <td data-label="Pool">{m.pool} / {money(m.volume)}</td>
                      <td data-label="Status">
                         {m.result==='VOID' ? <span className="chip gray">Abandoned · No toss</span>
                          : m.result ? <span className="chip green">Settled ({m.result === 'A' ? 'A won' : 'B won'})</span>
                          : m.state==='ended' || now >= m.endTime ? <span className="chip gray">Waiting result</span>
                          : <span className="chip gold">Open</span>}
                      </td>
                      <td>
                        <div className="pactions">
                          {!m.result && <button className="btn btn-sm btn-green" onClick={() => setResultFor(m)}>Set Result</button>}
                          {(m.hasBets || m.pool > 0) && <button className="btn btn-sm btn-dark" onClick={() => GET(`/admin/bets?matchId=${m.id}`) .then(list=>setBetsOf(list.map(b=>({...b,team:b.side==='A'?m.teamA.name:m.teamB.name})))).catch(e=>toast(e.message,'err'))}>Bets</button>}
                          {!m.result && <button className="btn btn-sm btn-red" onClick={()=>setAbandon(m)}>Cancel All Bets</button>}
                          {!m.result && !m.hasBets && m.pool === 0 && <>
                            <button className="btn btn-sm" onClick={()=>setEditing(m)}>Edit</button>
                            <button className="btn btn-sm btn-dark" onClick={()=>setRemoval({match:m,permanent:false})}>Hide</button>
                            <button className="btn btn-sm btn-red" onClick={()=>setRemoval({match:m,permanent:true})}>Delete</button>
                          </>}
                          {m.result==='VOID' && <span className="small muted">Refunds complete</span>}
                          {m.result!=='VOID' && (m.result || m.hasBets || m.pool>0) && <span className="small muted">{m.result?'Settled':'Bets placed'} · Editing locked</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
        </section>
      ))}

      {(creating || editing) && <MatchModal match={editing} onClose={()=>{setCreating(false);setEditing(null);}} onDone={load} />}
      {abandon && <AbandonModal match={abandon} close={()=>setAbandon(null)} reload={load}/>}
      {removal && <Modal title={removal.permanent?'Delete match?':'Hide match?'} onClose={()=>!deleting && setRemoval(null)}>
        <b>{removal.match.title}</b>
        <p>{removal.match.teamA.name} vs {removal.match.teamB.name} · {endLabel.format(removal.match.endTime)} IST</p>
        <p className="sec-note">{removal.permanent?'This permanently deletes the match. You cannot undo this.':'This removes the match from both lists and keeps its database record.'}</p>
        <div className="row2 mt14">
          <button className="btn btn-dark" disabled={deleting} onClick={()=>setRemoval(null)}>Cancel</button>
          <button className="btn btn-red" disabled={deleting} onClick={async ()=>{
            setDeleting(true);
            try {
              const res=await DEL('/admin/matches/'+removal.match.id+(removal.permanent?'?permanent=1':''));
              toast(res.deleted?'Match deleted':'Match hidden','ok');
            } catch(e) { toast(e.message,'err'); }
            finally { setDeleting(false);setRemoval(null);load(); }
          }}>{deleting?'Saving…':removal.permanent?'Delete match':'Hide match'}</button>
        </div>
      </Modal>}
      {resultFor && (
        <Modal title={'Set Toss Result — ' + resultFor.title} onClose={() => setResultFor(null)}>
          <div className="sec-note">Who won the toss? All pending bets settle <b>automatically</b> at rate {resultFor.rate}.</div>
          <div className="pick-grid">
            <div className="pick tg-blue sel" style={{ cursor: 'default' }}>
              <TeamLogo name={resultFor.teamA.name} src={resultFor.teamA.logo} />
              <div className="team-name">{resultFor.teamA.name}</div>
            </div>
            <div className="pick tg-red sel" style={{ cursor: 'default' }}>
              <TeamLogo name={resultFor.teamB.name} src={resultFor.teamB.logo} />
              <div className="team-name">{resultFor.teamB.name}</div>
            </div>
          </div>
          <div className="row2 mt14">
            <button className="btn" onClick={() => setResult(null, 'A')}>🏆 {resultFor.teamA.name}</button>
            <button className="btn btn-outline" onClick={() => setResult(null, 'B')}>🏆 {resultFor.teamB.name}</button>
          </div>
        </Modal>
      )}
      {betsOf && (
        <Modal title={'Bets — ' + betsOf.length} onClose={() => setBetsOf(null)}>
          {betsOf.map((b) => (
            <div className="list-item" key={b.id}>
              <div className="li-main">
                <div className="li-title">{b.username} → {b.team}</div>
                <div className="li-sub"><span>{timeAgoStr(b.createdAt)}</span><span>rate {b.rate}</span></div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="amt">{money(b.amount)}</div>
                <span className={'chip ' + (b.status === 'won' ? 'green' : b.status === 'lost' ? 'red' : 'gray')}>{b.status}</span>
              </div>
            </div>
          ))}
          {betsOf.length === 0 && <div className="empty">No bets on this match</div>}
        </Modal>
      )}
    </>
  );

  function setResult(_, side) {
    const m = resultFor;
    POST(`/admin/matches/${m.id}/result`, { winner: side })
      .then((r) => {
        toast(`Settled ✓ ${r.won} won / ${r.lost} lost — paid ${money(r.payout)}`, 'ok');
        setResultFor(null); load();
      })
      .catch((e) => toast(e.message, 'err'));
  }
}

const timeAgoStr = (ts) => new Date(ts).toLocaleTimeString('en-IN', { timeZone:'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });

function MatchModal({ match, onClose, onDone }) {
  const [f, setF] = useState(()=>match ? {
    title:match.title, badge:match.badge, rate:match.rate, endTime:toLocalInput(match.endTime),
    teamA:match.teamA.name, logoA:match.teamA.logo||'', gradA:match.teamA.grad,
    teamB:match.teamB.name, logoB:match.teamB.logo||'', gradB:match.teamB.grad
  } : {
    title: '', teamA: '', logoA: '', gradA: 'blue', teamB: '', logoB: '', gradB: 'red',
    rate: 95, badge: '', endTime: toLocalInput(serverNow() + 90 * 60000)
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    try {
      if (!Number.isFinite(serverNow())) return toast('Wait for server time to sync','err');
      const endTime=match && f.endTime===toLocalInput(match.endTime)?match.endTime:Date.parse(f.endTime+'+05:30');
      const data={...f,endTime};
      if (match) await PUT('/admin/matches/'+match.id,data);
      else await POST('/admin/matches',data);
      toast(match?'Match updated':'Match created', 'ok'); onDone(); onClose();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal title={match?'Edit Toss Match':'Create Toss Match'} onClose={()=>!busy && onClose()}>
      <div className="field"><label>Match title</label>
        <input value={f.title} onChange={set('title')} placeholder="THAILAND T20 2K26" /></div>
      <div className="row2">
        <div className="field"><label>Team A name</label>
          <input value={f.teamA} onChange={set('teamA')} placeholder="THAILAND" /></div>
        <div className="field"><label>Team B name</label>
          <input value={f.teamB} onChange={set('teamB')} placeholder="SINGAPORE" /></div>
      </div>
      <div className="row2">
        <div className="field"><label>Team A logo URL (Google)</label>
          <input value={f.logoA} onChange={set('logoA')} placeholder="https://…/logo.png" /></div>
        <div className="field"><label>Team B logo URL (Google)</label>
          <input value={f.logoB} onChange={set('logoB')} placeholder="https://…/logo.png" /></div>
      </div>
      <div className="row2">
        <div className="field"><label>Team A color</label>
          <select value={f.gradA} onChange={set('gradA')}>{GRADS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="field"><label>Team B color</label>
          <select value={f.gradB} onChange={set('gradB')}>{GRADS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      </div>
      <div className="row2">
        <div className="field"><label>Toss end time (IST)</label>
          <input type="datetime-local" value={f.endTime} onChange={set('endTime')} /></div>
        <div className="field"><label>Toss rate (default 95)</label>
          <input type="number" value={f.rate} onChange={set('rate')} /></div>
      </div>
      <div className="field"><label>Badge</label>
        <select value={f.badge} onChange={set('badge')}>
          <option value="">None</option>
          <option value="popular">🔥 Popular</option>
          <option value="live_soon">⭐ Live Soon</option>
        </select></div>
      <button className="btn" onClick={submit} disabled={busy}>{busy ? 'Saving…' : match ? 'Save changes' : 'Create Match'}</button>
    </Modal>
  );
}

function AbandonModal({match,close,reload}) {
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  async function submit() {
    if(!confirmed || busy) return;
    setBusy(true);
    try {
      const result=await POST('/admin/matches/'+match.id+'/abandon',{noToss:true});
      toast('Match abandoned · '+result.count+' bets refunded · '+money(result.refund),'ok');
    } catch(e) { toast(e.message,'err'); }
    finally { reload();close(); }
  }
  return <Modal title="Cancel all bets for this match?" onClose={()=>{if(!busy)close();}}>
    <div className="request-preview">
      <b className="gold">{match.title}</b>
      <div>{match.teamA.name} vs {match.teamB.name}</div>
      <div className="small muted">{endLabel.format(match.endTime)} IST</div>
      <div className="mt8">{match.pool} pending · Estimated refund <b>{money(match.volume)}</b></div>
    </div>
    <p className="sec-note">This permanently closes this match without a winner. Every player gets the full stake back for each bet still pending at confirmation. The final total may change.</p>
    <label className="verified"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
      I confirm this match was abandoned without a toss.
    </label>
    <div className="row2">
      <button className="btn btn-dark" disabled={busy} onClick={close}>Go back</button>
      <button className="btn btn-red" disabled={!confirmed || busy} onClick={submit}>{busy?'Refunding…':'Abandon & refund'}</button>
    </div>
  </Modal>;
}
