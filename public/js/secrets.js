// Finds private values in pasted text. The browser and the server use this same file.
// Every pattern has length limits, so a strange paste cannot make it slow.
const SKIP = /^(?:null|undefined|none|nil|true|false|string|number|boolean|any|object|required|optional|\*+|x+|\.{3,}|your[\w-]*|my[_-]?(?:password|secret|token)|change[_-]?me|password|secret|token|example|placeholder|redacted)$/i;
const CODE = /^(?:process\.env|os\.(?:environ|getenv)|import\.meta|env\.|\$|\{\{|%|@|<|\[hidden|req\.|request\.|this\.|self\.|config\.|await\b|new\b)/i;

function assigned(v, m, text) {
  if (SKIP.test(v) || CODE.test(v)) return false;
  if (/token/i.test(m.groups.k) && /^\d{1,6}$/.test(v)) return false;                           // max_tokens: 4096
  if (m.groups.q) return !/^\s|\s.*\s.*\s/.test(v);                                              // a quoted sentence is a message, not a password
  const next = text[m.index + m[0].length] || '\n';
  if (next === '(' || next === '[' || /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(v)) return false;   // a call or user.password
  return !(/[,;)}]/.test(next) && /\s/.test(m.groups.s) && /^[A-Za-z_$]+$/.test(v));              // const token = newToken;
}
const digits = (v) => v.replace(/\D/g, '');
function luhn(v) { const d = digits(v); if (d.length < 15 || d.length > 16 || /^(\d)\1+$/.test(d)) return false; let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; }
const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
const aadhaar = (v) => { let c = 0; [...digits(v)].reverse().forEach((n, i) => { c = VD[c][VP[i % 8][+n]]; }); return c === 0; };

// [name, pattern, extra check]. The group "v" is the part to hide. Earlier rules win.
const RULES = [
  ['private key', /(?<v>-----BEGIN [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [^-\n]{0,40}-----|$(?![\s\S])))/g],
  ['password', /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/"'<>]{0,100}:(?<v>[^\s/"'<>]{1,200})(?=@)/gi, (v) => !CODE.test(v) && !/^\*+$/.test(v)],
  ['AWS key', /\b(?<v>(?:AKIA|ASIA)[A-Z0-9]{16})\b/g],
  ['GitHub token', /\b(?<v>gh[pousr]_[A-Za-z0-9]{30,255}|github_pat_\w{50,255})/g],
  ['GitLab token', /\b(?<v>glpat-[\w-]{18,64})/g],
  ['Slack token', /\b(?<v>xox[abeoprs]-[\w-]{10,200})/g],
  ['Slack webhook', /(?<v>https:\/\/hooks\.slack\.com\/services\/[\w/]{20,100})/g],
  ['Discord webhook', /(?<v>https:\/\/(?:\w{1,10}\.)?discord(?:app)?\.com\/api\/webhooks\/\d{10,25}\/[\w-]{20,100})/g],
  ['Telegram token', /\b(?<v>\d{8,10}:AA[\w-]{32,36})(?![\w-])/g],
  ['Stripe key', /\b(?<v>(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,200}|whsec_[A-Za-z0-9+/=]{20,100})/g],
  ['Razorpay key', /\b(?<v>rzp_(?:live|test)_[A-Za-z0-9]{10,40})/g],
  ['Google key', /\b(?<v>AIza[\w-]{35}|GOCSPX-[\w-]{20,40}|ya29\.[\w-]{20,500})/g],
  ['AI key', /\b(?<v>sk-(?:ant-|proj-|or-|svcacct-)?[\w-]{20,200})/g],
  ['SendGrid key', /\b(?<v>SG\.[\w-]{16,32}\.[\w-]{30,60})/g],
  ['npm token', /\b(?<v>npm_[A-Za-z0-9]{36})\b/g],
  ['login token', /\b(?<v>eyJ[\w-]{8,4000}\.[\w-]{8,8000}\.[\w-]{8,2000})/g],
  ['login token', /\bBearer\s{1,3}(?<v>[\w.~+/=-]{12,4000})/gi],
  ['password', /\bAuthorization["']?\s{0,3}[:=]\s{0,3}["']?Basic\s{1,3}(?<v>[A-Za-z0-9+/=]{6,1000})/gi],
  ['cookie', /^\s{0,20}(?:>\s{0,2})?(?:Set-)?Cookie:\s{0,3}(?<v>[^\r\n]{4,8000})/gim, (v) => !v.startsWith('[hidden')],
  ['password', /\s--?(?<k>password|passwd|token|secret|api-key)[= ]\s{0,2}(?<v>[^\s"'`-][^\s"'`]{2,200})/gi, (v) => !SKIP.test(v) && !CODE.test(v)],
  ['password', /(?<![\w.-])(?<k>[\w.-]{0,40}?(?:passw(?:or)?d|passwrd|passphrase|pwd|passcode)[\w-]{0,20})["']?(?<s>\s{0,8}(?:=>|:=|=|:)\s{0,8})(?:(?<q>["'`])(?<v>[^"'`\r\n]{3,500})(?=["'`])|(?<w>[^\s"'`,;(){}[\]<>&][^\s"'`,;(){}[\]<>&]{3,500}))/gi, assigned],
  ['secret', /(?<![\w.-])(?<k>[\w.-]{0,40}?(?:secret|token|api[_-]?key|access[_-]?key|private[_-]?key|auth[_-]?key|encryption[_-]?key|credential)s?[\w-]{0,20})["']?(?<s>\s{0,8}(?:=>|:=|=|:)\s{0,8})(?:(?<q>["'`])(?<v>[^"'`\r\n]{4,1000})(?=["'`])|(?<w>[^\s"'`,;(){}[\]<>&][^\s"'`,;(){}[\]<>&]{5,1000}))/gi, assigned],
  ['card number', /(?<![\d.-])(?<v>[3-6]\d{3}(?:[ -]?\d{4}){2}[ -]?\d{3,4}|3[47]\d{2}[ -]?\d{6}[ -]?\d{5})(?![\d.-])/g, luhn],
  ['Aadhaar number', /(?<![\d.+-])(?<v>[2-9]\d{3}([ -]?)\d{4}\2\d{4})(?![\d.-])/g, aadhaar],
  ['PAN number', /\b(?<v>[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z])\b/g],
  ['UPI ID', /(?<![\w.+-])(?<v>[\w.-]{2,60}@(?:ok(?:axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|upi|apl|ptyes|ptsbi))(?![\w.-])/gi],
  ['email', /(?<![\w.+-])(?<v>[\w.+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,4}\.[a-z]{2,24})(?![\w-])/gi, (v) => !/^git@|\.(?:png|jpe?g|gif|svg|webp|js|ts|css|map)$/i.test(v)],
  ['phone number', /(?<![\w.+/-])(?<v>(?:\+91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}|\+(?!91)[1-9]\d{0,2}[ -]?\(?\d{2,4}\)?[ -]?\d{3,4}[ -]?\d{3,4})(?![\w.-]*\d)/g]
];

/** Returns [{ type, value, start, end }] in text order, never overlapping. */
export function findSecrets(text) {
  const all = [];
  RULES.forEach(([type, pattern, check], rank) => {
    for (const m of text.matchAll(pattern)) {
      const value = m.groups.v ?? m.groups.w; if (!value || (check && !check(value, m, text))) continue;
      const start = m.index + m[0].lastIndexOf(value); all.push({ type, value, start, end: start + value.length, rank });
    }
  });
  all.sort((a, b) => a.start - b.start || a.rank - b.rank || b.end - a.end);
  const out = [];
  for (const f of all) {
    const last = out.at(-1);
    if (!last || f.start >= last.end) { out.push(f); continue; }
    // Two rules saw the same place: hide the wider part, keep the more exact name.
    if (f.end > last.end) last.end = f.end;
    if (f.rank < last.rank) { last.rank = f.rank; last.type = f.type; }
    last.value = text.slice(last.start, last.end);
  }
  return out.map(({ type, value, start, end }) => ({ type, value, start, end }));
}
/** One row for each different value, with how often it appears. */
export function groupSecrets(finds) {
  const groups = new Map();
  for (const f of finds) { const k = `${f.type}\n${f.value}`, g = groups.get(k); if (g) g.count++; else groups.set(k, { key: k, type: f.type, value: f.value, count: 1 }); }
  const total = {}, n = {}; for (const g of groups.values()) total[g.type] = (total[g.type] || 0) + 1;
  // The same value always gets the same name, so a reader can still follow it through a log.
  for (const g of groups.values()) { n[g.type] = (n[g.type] || 0) + 1; g.label = `[hidden ${g.type}${total[g.type] > 1 ? ` ${n[g.type]}` : ''}]`; }
  return [...groups.values()];
}
/** Replaces the found values. "only" can be a Set of group keys to hide; without it everything is hidden. */
export function hideSecrets(text, finds = findSecrets(text), only = null) {
  const label = new Map(groupSecrets(finds).map((g) => [g.key, g.label])); let out = '', at = 0;
  for (const f of finds) { const k = `${f.type}\n${f.value}`; if (only && !only.has(k)) continue; out += text.slice(at, f.start) + label.get(k); at = f.end; }
  return out + text.slice(at);
}
/** Shows just enough of a value to recognise it. */
export const mask = (v) => { const s = v.replace(/\s+/g, ' '); return s.startsWith('-----') ? 'a whole key block' : s.length <= 6 ? `${s[0]}${'•'.repeat(s.length - 1)}` : `${s.slice(0, 3)}${'•'.repeat(Math.min(8, s.length - 5))}${s.slice(-2)}`; };
