import React, { useEffect, useState, useCallback } from 'react';
import { GET, POST, PUT, DEL } from '../../lib/api';
import { Modal, toast, Icons, TeamLogo } from '../../components/ui';
import { money, toLocalInput, dateStr } from '../../lib/format';

const GRADS = [
  ['blue', 'Blue'], ['red', 'Red'], ['maroon', 'Maroon'], ['purple', 'Purple'], ['green', 'Green'], ['gold', 'Gold']
];

export default function MatchesTab() {
  const [matches, setMatches] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editing,setEditing] = useState(null);
  const [removal,setRemoval] = useState(null);
  const [deleting,setDeleting] = useState(false);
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
        <button className="btn btn-sm" onClick={() => setCreating(true)}>＋ New Match</button>
      </div>

      {!matches ? <div className="center-screen"><div className="spin" /></div> : (
        <div className="tbl-wrap">
          <table className="ptable cards-table">
            <thead>
              <tr>
                <th>Match</th><th>Teams</th><th>End Time</th><th>Rate</th><th>Pool</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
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
                  <td data-label="End time">{new Date(m.endTime).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td data-label="Rate"><b className="gold">{m.rate}</b></td>
                  <td data-label="Pool">{m.pool} / {money(m.volume)}</td>
                  <td data-label="Status">
                    {m.result ? <span className="chip green">Settled ({m.result === 'A' ? 'A won' : 'B won'})</span>
                      : Date.now() > m.endTime ? <span className="chip gray">Waiting result</span>
                      : <span className="chip gold">Open</span>}
                  </td>
                  <td>
                    <div className="pactions">
                      {!m.result && <button className="btn btn-sm btn-green" onClick={() => setResultFor(m)}>Set Result</button>}
                      {m.pool > 0 && <button className="btn btn-sm btn-dark" onClick={() => GET(`/admin/bets?matchId=${m.id}`) .then(list=>setBetsOf(list.map(b=>({...b,team:b.side==='A'?m.teamA.name:m.teamB.name})))).catch(e=>toast(e.message,'err'))}>Bets</button>}
                      {!m.result && m.pool === 0 && <>
                        <button className="btn btn-sm" onClick={()=>setEditing(m)}>Edit</button>
                        <button className="btn btn-sm btn-dark" onClick={()=>setRemoval({match:m,permanent:false})}>Hide</button>
                        <button className="btn btn-sm btn-red" onClick={()=>setRemoval({match:m,permanent:true})}>Delete</button>
                      </>}
                      {(m.result || m.pool > 0) && <span className="small muted">{m.result?'Settled':'Bets placed'} · Editing locked</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {matches.length === 0 && <tr><td colSpan={7} className="empty">No matches — create one</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {(creating || editing) && <MatchModal match={editing} onClose={()=>{setCreating(false);setEditing(null);}} onDone={load} />}
      {removal && <Modal title={removal.permanent?'Delete match?':'Hide match?'} onClose={()=>!deleting && setRemoval(null)}>
        <b>{removal.match.title}</b>
        <p>{removal.match.teamA.name} vs {removal.match.teamB.name} · {dateStr(removal.match.endTime)}</p>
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

const timeAgoStr = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

function MatchModal({ match, onClose, onDone }) {
  const [f, setF] = useState(match ? {
    title:match.title, badge:match.badge, rate:match.rate, endTime:toLocalInput(match.endTime),
    teamA:match.teamA.name, logoA:match.teamA.logo||'', gradA:match.teamA.grad,
    teamB:match.teamB.name, logoB:match.teamB.logo||'', gradB:match.teamB.grad
  } : {
    title: '', teamA: '', logoA: '', gradA: 'blue', teamB: '', logoB: '', gradB: 'red',
    rate: 95, badge: '', endTime: toLocalInput(Date.now() + 90 * 60000)
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    try {
      const endTime=match && f.endTime===toLocalInput(match.endTime)?match.endTime:new Date(f.endTime).getTime();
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
        <div className="field"><label>Toss end time (betting closes)</label>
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
