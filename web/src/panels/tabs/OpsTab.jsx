import React, { useEffect, useState, useCallback } from 'react';
import { GET, POST } from '../../lib/api';
import { Modal, toast, Icons } from '../../components/ui';
import { money, dateStr } from '../../lib/format';

/* Deposits + Withdrawals management */
export default function OpsTab({ kind }) {
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState(null);
  const [rejectFor, setRejectFor] = useState(null);
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    GET(`/admin/${kind}?status=${status}`).then(setRows).catch((e) => toast(e.message, 'err'));
  }, [kind, status]);
  useEffect(() => { load(); }, [load]);

  const act = (row, action) => {
    POST(`/admin/${kind}/${row.id}/${action}`, action === 'reject' ? { reason: 'Rejected' } : {})
      .then(() => { toast(`${action === 'approve' ? 'Approved' : 'Rejected'} — ${row.username}`, 'ok'); load(); })
      .catch((e) => toast(e.message, 'err'));
  };

  const isDep = kind === 'deposits';

  return (
    <>
      <div className="between mb8 wrap">
        <div className="sect-title" style={{ margin: 0 }}>{isDep ? 'Deposit Requests' : 'Withdrawal Requests'}</div>
        <div className="panel-tabs" style={{ position: 'static', padding: 0, border: 'none', background: 'none' }}>
          {['pending', 'approved', 'rejected'].map((s) => (
            <button key={s} className={'ptab' + (status === s ? ' active' : '')} onClick={() => setStatus(s)}>{s}</button>
          ))}
        </div>
      </div>

      {!rows ? <div className="center-screen"><div className="spin" /></div> : rows.length === 0 ? (
        <div className="empty">No {status} {kind}</div>
      ) : (
        <div className="tbl-wrap">
          <table className="ptable cards-table">
            <thead>
              <tr>
                <th>{isDep ? 'User' : 'User'}</th><th>Amount</th><th>{isDep ? 'Payment Ref' : 'Details'}</th><th>Time</th><th>Status</th>{status === 'pending' && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><div className="u-cell"><span className="avatar">{r.username?.[0]?.toUpperCase()}</span><b>{r.username}</b></div></td>
                  <td data-label="Amount"><b className="gold">{money(r.amount)}</b></td>
                  <td data-label={isDep?'Reference':'Details'} className="small">{r.note || '—'}</td>
                  <td data-label="Time" className="small muted">{dateStr(r.createdAt)}</td>
                  <td data-label="Status">
                    <span className={'chip ' + (r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'gray')}>{r.status}</span>
                    {r.processedBy && <div className="small muted">by {r.processedBy}</div>}
                  </td>
                  {status === 'pending' && (
                    <td>
                      <div className="pactions">
                        <button className="btn btn-sm btn-green" onClick={() => act(r, 'approve')}>
                          ✓ {isDep ? 'Verify & Credit' : 'Mark Paid'}
                        </button>
                        <button className="btn btn-sm btn-red" onClick={() => setRejectFor(r)}>✕ Reject</button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="list-item mt14" style={{ background: 'rgba(217,58,43,0.06)', borderColor: 'rgba(217,58,43,0.3)' }}>
        <Icons.shield style={{ width: 16, height: 16, color: '#ff8d80' }} />
        <div className="li-title small" style={{ textTransform: 'none' }}>
          {isDep
            ? 'Verify the payment + screenshot on Telegram BEFORE approving. Fake screenshots = ban the ID from Users tab.'
            : 'Pay only to the SAME account the user deposited from. Rejecting refunds the amount to the user wallet automatically.'}
        </div>
      </div>

      {rejectFor && (
        <Modal title={`Reject ${isDep ? 'deposit' : 'withdrawal'} — ${rejectFor.username}`} onClose={() => setRejectFor(null)}>
          <div className="sec-note">Amount <b>{money(rejectFor.amount)}</b>. {isDep ? 'User is not credited.' : 'Amount is refunded to user wallet automatically.'}</div>
          <div className="field"><label>Reason (visible to user)</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. payment not received / wrong details" autoFocus /></div>
          <button className="btn btn-red" onClick={() => {
            POST(`/${'admin'}/${kind}/${rejectFor.id}/reject`, { reason: reason || 'Rejected' })
              .then(() => { toast('Rejected', 'ok'); setRejectFor(null); load(); })
              .catch((e) => toast(e.message, 'err'));
          }}>Confirm Reject</button>
        </Modal>
      )}
    </>
  );
}
