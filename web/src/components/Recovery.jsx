import React, {useState} from 'react';
import {Icons, Modal, toast} from './ui';
import {bookName, recoveryContact} from '../lib/brand';
import {copyText} from '../lib/format';

export default function Recovery({settings, username, onClose}) {
  const [id,setId] = useState(username.trim());
  const contact = recoveryContact(settings);
  const valid = /^[a-z0-9_]{3,20}$/i.test(id.trim());
  const message = `Hi, I forgot my ${bookName(settings)} login password. My user ID is ${id.trim()}. Please verify my account and issue a new temporary password.`;
  return <Modal title="Forgot password?" onClose={onClose}>
    <p className="recovery-note">Request a temporary login password from the owner on Telegram. After verification, sign in with it and choose a new password.</p>
    <div className="field">
      <label htmlFor="recovery-id">User ID</label>
      <input id="recovery-id" autoCapitalize="none" autoComplete="username" maxLength={20} value={id} placeholder="Your game ID" onChange={e=>setId(e.target.value)} />
    </div>
    {!valid && <p className="small muted">Enter 3–20 letters, numbers or underscores.</p>}
    {valid && <div className="request-preview">{message}</div>}
    <p className="small muted">Never send a password, withdrawal PIN or verification code. You choose when to send the message.</p>
    {contact && valid ? <a href={contact+'?text='+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer" className="btn">
      <Icons.tg/> Open Telegram
    </a> : contact ? <button className="btn" disabled>Open Telegram</button> :
      <p className="sec-note" role="alert">Telegram recovery is unavailable. Contact the person who issued your ID through your original chat.</p>}
    {valid && <button className="btn btn-dark mt8" onClick={()=>copyText(message).then(()=>toast('Request copied','ok')).catch(()=>toast('Select and copy the message above','err'))}><Icons.copy/> Copy request</button>}
    <button className="forgot" onClick={onClose}>Back to login</button>
  </Modal>;
}
