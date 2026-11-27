// Regex-based entity extraction (phones, emails, URLs, UPI IDs, crypto wallets).
const PATTERNS = [
  ['Phone Number', /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g],
  ['Email', /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}/g],
  ['URL', /https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b(?:[-a-zA-Z0-9()@:%_+.~#?&/=]*)/g],
  ['UPI ID', /\b[a-zA-Z0-9.\-_]{2,256}@(?!(?:[a-zA-Z0-9-]+\.))[a-zA-Z]{2,64}\b/g],
  ['Bitcoin Wallet', /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b|\bbc1[ac-hj-np-z02-9]{11,71}\b/g],
  ['Ethereum Wallet', /\b0x[a-fA-F0-9]{40}\b/g],
];

function extractEntities(text, sourceType, sourceId) {
  const out = [];
  if (!text) return out;
  for (const [type, re] of PATTERNS) {
    for (const m of String(text).matchAll(re)) out.push({ type, value: m[0], sourceType, sourceId });
  }
  return out;
}
module.exports = { extractEntities };
