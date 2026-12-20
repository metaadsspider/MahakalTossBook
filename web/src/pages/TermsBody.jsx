import React from 'react';

/* Shared rules body — used in onboarding step and full terms page */
export default function TermsBody() {
  return (
    <div className="terms-body">
      <h4>1. Eligibility & Country Rule</h4>
      <p>This platform is <b>strictly</b> for users who are <b>18 years or older</b> and located in a country/state where <b>online gambling/betting is legal</b>. If online gambling is illegal in your country or state, you are <b>not allowed</b> to register, deposit or play here. It is your responsibility to know your local law. Accounts found operating from restricted regions will be terminated without refund.</p>

      <h4>2. Account & ID</h4>
      <ul>
        <li>IDs are issued <b>only through official Telegram</b> with a temporary ID + password.</li>
        <li>On first login you are <b>compulsorily required to change your temporary password</b>.</li>
        <li>You must also set a separate <b>withdrawal password</b> during account setup.</li>
        <li><b>One person = one account.</b> Account sharing, selling, or operating someone else&apos;s ID is not allowed.</li>
        <li>Multi-accounting, fake identities, or using VPN/proxy to hide your country is a permanent ban.</li>
      </ul>

      <h4>3. Deposits</h4>
      <ul>
        <li>Select Deposit in your wallet to open our <b>Telegram payment desk</b>.</li>
        <li>Deposit must be paid <b>from your own account only</b>. <b>Third-party payments are not accepted</b>.</li>
        <li><b>Fake / edited payment screenshots = permanent ID ban</b> and blacklist.</li>
        <li>Coins are credited after payment verification (usually within minutes).</li>
      </ul>

      <h4>4. Withdrawals</h4>
      <ul>
        <li>Withdrawal is sent to the <b>same account / payment method you deposited from</b>.</li>
        <li>Select Withdraw in your wallet to open Telegram. Never send your <b>withdrawal password</b> in chat.</li>
        <li><b>Only ONE pending withdrawal at a time.</b> If one withdrawal is not approved yet, do NOT place another — it will be rejected.</li>
        <li>Fake withdrawal details = ban.</li>
      </ul>

      <h4>5. Toss Betting & Settlement</h4>
      <ul>
        <li>You bet on which team wins the coin toss of a listed match.</li>
        <li>Stake is deducted from your wallet immediately when the bet is placed.</li>
        <li>In Bets, you can change the team or stake, or cancel a pending bet. The server must accept your change before betting closes and before a result is recorded. Edits adjust your wallet by the difference at the original rate. Cancellation refunds the full stake.</li>
        <li>If you <b>win</b>: payout is credited automatically at the listed <b>TOSS RATE (default 95)</b> — e.g. bet 100 at rate 95 → 195 credited to your wallet.</li>
        <li>If you <b>lose</b>: the stake amount stays cut from your wallet.</li>
        <li>If a match is abandoned without a toss, all pending stakes on that match are refunded to the players’ wallets.</li>
        <li>All pending bets settle <b>automatically</b> when the official toss result is entered. Settlement is final.</li>
      </ul>

      <h4>6. Security & Fair Play</h4>
      <ul>
        <li>Login is brute-force protected: 5 wrong attempts locks the ID for 15 minutes.</li>
        <li>Never share your login password or withdrawal password with anyone — including anyone claiming to be admin/owner.</li>
        <li>Team will never ask for your passwords in Telegram.</li>
      </ul>

      <h4>7. Violations</h4>
      <p>Breaking any rule — fake screenshots, 3rd-party payments, account sharing, misuse of bonus/referral system, abuse of staff — leads to <b>permanent ID ban</b> with balances frozen. All decisions of management are final.</p>

      <p className="small muted">Play responsibly. Betting involves financial risk and can be addictive. Set your limits.</p>
    </div>
  );
}
