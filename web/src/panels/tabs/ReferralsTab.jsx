import React, { useEffect, useState, useCallback } from 'react';
import { GET, POST } from '../../lib/api';
import { Modal, toast, Icons } from '../../components/ui';
import { money, dateStr, copyText } from '../../lib/format';

/* Admin referral management: create links, see money in per link */
export default function ReferralsTab() {
  const [codes, setCodes] = useState(null);
  const [creating, setCreating] = useState(false);
  const [newCode, setNewCode] = useState(null);

  const load = useCallback(() => {
    GET('/admin/referrals').then(setCodes).catch((e) => toast(e.message, 'err'));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="between mb8">
        <div className="sect-title" style={{ margin: 0 }}>Referral Links — Money Tracker</div>
        <button className="btn btn-sm" onClick={() => setCreating(true)}>＋ New Link</button>
      </div>
      <div className="list-item" style={{ background: 'rgba(245,200,66,0.05)', borderColor: 'rgba(201,162,39,0.4)' }}>
        <Icons.gift style={{ width: 16, height: 16, color: 'var(--gold)' }} />
        <div className="li-title small" style={{ textTransform: 'none' }}>
          Track which referral link brings which players and how much deposit money came in from each link — use it to manage clients and agents.
        </div>
      </div>

      {!codes ? <div className="center-screen"><div className="spin" /></div> : codes.length === 0 ? (
        <div className="empty">No referral links yet</div>
      ) : (
        <div className="tbl-wrap mt8">
          <table className="ptable cards-table">
            <thead>
              <tr><th>Link</th><th>Label</th><th>Users</th><th>Deposits In</th><th>Withdrawn</th><th>Net</th><th>Bet Volume</th><th>Share</th></tr>
            </thead>
            <tbody>
              {codes.map((c) => {
                const link = location.origin + '/?ref=' + c.code;
                return (
                  <tr key={c.code}>
                    <td><b className="gold">{c.code}</b><div className="small muted">{c.userId ? 'personal link' : 'agent / promo'}</div></td>
                    <td data-label="Label" className="small">{c.label}</td>
                    <td data-label="Users"><b>{c.users}</b></td>
                    <td data-label="Deposits"><b className="gold">{money(c.deposits)}</b></td>
                    <td data-label="Withdrawn" className="small">{money(c.withdrawals)}</td>
                    <td data-label="Net" className={'amt ' + (c.net >= 0 ? 'pos' : 'neg')}>{money(c.net)}</td>
                    <td data-label="Bet volume" className="small muted">{money(c.betVolume)}</td>
                    <td>
                      <button className="btn btn-sm btn-dark" onClick={() => copyText(link).then(() => toast('Link copied', 'ok'))}>
                        <Icons.copy style={{ width: 13, height: 13 }} /> Copy
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <NewCodeModal onClose={() => setCreating(false)} onCreated={(r) => { setNewCode(r); setCreating(false); load(); }} />
      )}
      {newCode && (
        <Modal title="Referral Link Created" onClose={() => setNewCode(null)}>
          <div className="temp-pass-box">
            <div className="small muted">NEW REFERRAL LINK</div>
            <div className="tp" style={{ fontSize: 16 }}>{location.origin}/?ref={newCode.code}</div>
          </div>
          <button className="btn mt14" onClick={() => copyText(location.origin + '/?ref=' + newCode.code).then(() => toast('Link copied', 'ok'))}>
            <Icons.copy /> Copy Link
          </button>
          <button className="btn btn-dark mt8" onClick={() => setNewCode(null)}>Done</button>
        </Modal>
      )}
    </>
  );
}

function NewCodeModal({ onClose, onCreated }) {
  const [label, setLabel] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Create Referral Link" onClose={onClose}>
      <div className="field"><label>Label (who is this link for?)</label>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Agent 2 / Telegram channel X" autoFocus /></div>
      <div className="field"><label>Custom code (blank = auto)</label>
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. R-AGENT2" /></div>
      <button className="btn" disabled={busy || !label} onClick={async () => {
        setBusy(true);
        try { const r = await POST('/admin/referrals', { label, code }); onCreated(r); }
        catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
      }}>{busy ? 'Creating…' : 'Create Link'}</button>
    </Modal>
  );
}
