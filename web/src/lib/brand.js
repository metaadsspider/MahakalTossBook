export const bookName = settings => {
  const name = settings?.site_name?.trim();
  return !name || name.toUpperCase() === 'TOSS KING' ? 'Mahakal Toss Book' : name;
};

export function telegramContact(value) {
  const input = String(value || '').trim();
  const match = input.match(/^(?:https:\/\/(?:t\.me|telegram\.me)\/|@)([a-z][a-z0-9_]{3,31})\/?$/i);
  if (!match || /^(your_getid_bot|your_pay_desk|tossking_support|tossking_pay|share|joinchat|login|proxy|socks|addstickers)$/i.test(match[1])) return '';
  return 'https://t.me/' + match[1];
}
export const recoveryContact = s => telegramContact(s?.telegram_recovery_url || s?.telegram_id_url);
