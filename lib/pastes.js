import crypto from 'node:crypto';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { findSecrets, groupSecrets, hideSecrets } from '../public/js/secrets.js';
import { detectKind, LANGS } from '../public/js/understand.js';

const scrypt = promisify(crypto.scrypt), deflate = promisify(zlib.deflateRaw), inflate = promisify(zlib.inflateRaw);
const ABC = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';        // no 0 O 1 l I, so a link can be typed
const code = (n) => Array.from({ length: n }, () => ABC[crypto.randomInt(ABC.length)]).join('');
const hash = (s) => crypto.createHash('sha256').update(s).digest('base64url');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export const ID = /^[a-zA-Z2-9]{10}$/;
export const TIMES = { '10m': 600, '1h': 3600, '1d': 86_400, '7d': 604_800, '30d': 2_592_000 };
export class Refuse extends Error { constructor(status, error, hint) { super(hint); this.status = status; this.error = error; } }

/** With a password the text is encrypted before it is saved, so even the server owner cannot read it. */
async function pack(content, password) {
  const z = await deflate(Buffer.from(JSON.stringify(content))); if (!password) return { body: z.toString('base64') };
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', await scrypt(password, salt, 32, { N: 16384, r: 8, p: 1 }), iv);
  const body = Buffer.concat([c.update(z), c.final()]); return { body: body.toString('base64'), lock: { salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64') } };
}
async function unpack(rec, password) {
  let z = Buffer.from(rec.body, 'base64');
  if (rec.lock) {
    if (!password) throw new Refuse(401, 'password_needed', 'This paste has a password.');
    const b = (k) => Buffer.from(rec.lock[k], 'base64');
    try { const d = crypto.createDecipheriv('aes-256-gcm', await scrypt(password, b('salt'), 32, { N: 16384, r: 8, p: 1 }), b('iv'), { authTagLength: 16 }); d.setAuthTag(b('tag')); z = Buffer.concat([d.update(z), d.final()]); }
    catch { throw new Refuse(403, 'wrong_password', 'That password is not right.'); }
  }
  return JSON.parse((await inflate(z)).toString());
}

export class Pastes {
  constructor(config, store) { this.config = config; this.store = store; }
  owner(ip) { return crypto.createHmac('sha256', this.store.salt).update(ip).digest('base64url').slice(0, 22); }

  /** Checks everything a visitor can send. Returns clean values or throws Refuse. */
  check(o) {
    const str = (v, name, max) => { if (v === undefined || v === null) return ''; if (typeof v !== 'string') throw new Refuse(400, 'bad_request', `${name} must be text.`); if (v.length > max) throw new Refuse(400, 'bad_request', `${name} is too long.`); return v; };
    const big = this.config.maxPasteBytes, text = str(o.text, 'text', big).replace(/\r\n|\u0001/g, (c) => (c.length > 1 ? '\n' : '')), other = str(o.other, 'other', big).replace(/\r\n|\u0001/g, (c) => (c.length > 1 ? '\n' : ''));
    if (!text.trim()) throw new Refuse(400, 'empty', 'There is nothing to paste.');
    if (Buffer.byteLength(text) + Buffer.byteLength(other) > big) throw new Refuse(413, 'too_big', `A paste can be ${big / 1024} KB at most.`);
    if (/\u0000|�{3}/.test(text) || text.includes('\u0000')) throw new Refuse(415, 'not_text', 'This looks like a binary file. Only text can be pasted.');
    const title = str(o.title, 'title', 100).replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]+/g, ' ').trim();
    const lang = o.lang === undefined || o.lang === '' || o.lang === 'auto' ? 'auto' : str(o.lang, 'lang', 20).toLowerCase();
    if (lang !== 'auto' && !Object.hasOwn(LANGS, lang)) throw new Refuse(400, 'bad_lang', `Unknown lang. Use one of: ${Object.keys(LANGS).join(', ')}.`);
    const password = str(o.password, 'password', 200);
    return { text, other, title, lang: other ? (lang === 'auto' ? 'text' : lang) : lang === 'auto' ? detectKind(text) || 'auto' : lang, password };
  }
  hide(c) {
    // Both versions of a comparison are read together, so the same secret gets the same name in each.
    const join = '\n\u0001\n', all = [c.title, c.text, c.other].join(join), finds = findSecrets(all); if (!finds.length) return [];
    [c.title, c.text, c.other] = hideSecrets(all, finds).split(join); const n = {}; for (const g of groupSecrets(finds)) n[g.type] = (n[g.type] || 0) + 1;
    return Object.entries(n).map(([type, count]) => ({ type, count }));
  }
  async create(o, ip) {
    const c = this.check(o), expire = o.expire === undefined || o.expire === '' ? '7d' : o.expire;
    if (typeof expire !== 'string' || !Object.hasOwn(TIMES, expire)) throw new Refuse(400, 'bad_expire', `expire must be one of: ${Object.keys(TIMES).join(', ')}.`);
    const owner = this.owner(ip); if (await this.store.isBlocked(owner)) throw new Refuse(403, 'blocked', 'You cannot make new pastes here.');
    const hidden = o.hide === false ? [] : this.hide(c), key = code(24), at = Date.now();
    const rec = { at, expires: at + TIMES[expire] * 1000, burn: o.burn === true, title: c.password ? '' : c.title, lang: c.lang, owner, key: hash(key), ...(await pack({ text: c.text, other: c.other, title: c.title }, c.password)) };
    for (let i = 0; i < 4; i++) {
      rec.id = code(10); const r = await this.store.put(rec, true);
      if (r === 'ok') return { id: rec.id, url: `${this.config.publicUrl}/${rec.id}`, raw: `${this.config.publicUrl}/raw/${rec.id}`, editKey: key, expiresAt: rec.expires, burn: rec.burn, hidden };
      if (r === 'full') throw new Refuse(507, 'full', 'The wall is full right now. Try again later.');
    }
    throw new Error('no free id');
  }
  async find(id) { const rec = ID.test(id) && (await this.store.get(id)); if (!rec) throw new Refuse(404, 'not_found', 'This paste does not exist. It was deleted or it expired.'); return rec; }
  about(r) { return { id: r.id, title: r.title, lang: r.lang, createdAt: r.at, expiresAt: r.expires, burn: r.burn, locked: !!r.lock, ...(r.edited ? { editedAt: r.edited } : {}) }; }
  /** Reads without deleting. A one-time or locked paste returns only its details. */
  async peek(id) { const r = await this.find(id); return r.burn || r.lock ? this.about(r) : { ...this.about(r), ...(await unpack(r)) }; }
  /** Really opens a paste. A one-time paste is gone after this, and only one reader can win. */
  async open(id, password) {
    const r = await this.find(id), c = await unpack(r, password);
    if (r.burn && !(await this.store.drop(id))) throw new Refuse(404, 'not_found', 'Someone else opened this first, so it is gone.');
    return { ...this.about(r), ...c };
  }
  async mine(id, key) { const r = await this.find(id); if (typeof key !== 'string' || !key || !same(r.key, hash(key))) throw new Refuse(403, 'wrong_key', 'This edit link is not right for this paste.'); return r; }
  async change(id, key, o) {
    const r = await this.mine(id, key); if (r.burn) throw new Refuse(409, 'one_time', 'A one-time paste cannot be changed. Delete it and make a new one.');
    const c = this.check(o); if (r.lock) await unpack(r, c.password);          // must know the password to change a locked paste
    const hidden = o.hide === false ? [] : this.hide(c), { lock, ...keep } = r;
    const next = { ...keep, title: lock ? '' : c.title, lang: c.lang, edited: Date.now(), ...(await pack({ text: c.text, other: c.other, title: c.title }, lock ? c.password : '')) };
    const did = await this.store.put(next, false); if (did === 'full') throw new Refuse(507, 'full', 'The wall is full right now. Try again later.'); if (did !== 'ok') throw new Refuse(404, 'not_found', 'This paste was deleted or it expired.');
    return { ...this.about(next), hidden };
  }
  async remove(id, key) { await this.mine(id, key); await this.store.drop(id); return { deleted: true }; }
}
