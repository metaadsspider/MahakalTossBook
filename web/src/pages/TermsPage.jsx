import React from 'react';
import { useNavigate } from 'react-router-dom';
import TermsBody from './TermsBody';
import { AppShell, useAuth } from '../App';

export default function TermsPage() {
  const nav = useNavigate();
  const {user}=useAuth();
  return (
    <AppShell>
      <div className="page">
        <div className="between" style={{ margin: '14px 4px' }}>
          <h1 className="site-name" style={{ fontSize: 20, marginBottom: 0 }}>Rules &amp; Terms</h1>
          <button className="link small" onClick={() => window.history.state?.idx ? nav(-1) : nav(user ? '/profile' : '/login')}>‹ Back</button>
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
