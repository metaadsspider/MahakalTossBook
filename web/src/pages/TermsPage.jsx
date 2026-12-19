import React from 'react';
import { Link } from 'react-router-dom';
import TermsBody from './TermsBody';
import { AppShell } from '../App';

export default function TermsPage() {
  return (
    <AppShell>
      <div className="page">
        <div className="between" style={{ margin: '14px 4px' }}>
          <div className="site-name" style={{ fontSize: 20 }}>Rules &amp; Terms</div>
          <Link className="link small" to={-1}>‹ Back</Link>
        </div>
        <div className="card gold">
          <TermsBody />
        </div>
        <div className="login-note">
          By using this platform you confirm you have read, understood and accepted all rules and terms.
        </div>
      </div>
    </AppShell>
  );
}
