import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Redis from 'ioredis';
import { readConfig } from '../lib/config.js';
import { MemoryStore, RedisStore } from '../lib/store.js';
import { createWeb } from '../lib/web.js';

const base = { ...readConfig({ PUBLIC_URL: 'https://paste.test' }), maxPasteBytes: 50_000 }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const roomy = { read: 1e6, make: 1e6, makeDay: 1e6, change: 1e6, guess: 1e6, guessEach: 1e6, report: 1e6, bytesDay: 1e12 };
async function start(store, limits = roomy, config = base) {
  const w = createWeb({ config, store, limits }); await new Promise((r) => w.server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${w.server.address().port}`;
  const api = async (path, method = 'GET', body, headers = {}) => { const r = await fetch(`${url}/api/pastes${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) }); return [r.status, await r.json().catch(() => null), r]; };
  const term = async (body, q = '', headers = {}) => { const r = await fetch(`${url}/${q}`, { method: 'POST', body, headers }); return [r.status, await r.text()]; };
  return { w, url, store, api, term, make: async (o) => (await api('', 'POST', typeof o === 'string' ? { text: o } : o))[1], stop: () => { w.server.closeAllConnections(); w.server.close(); } };
}
const port = process.env.TEST_REDIS_PORT;
for (const kind of port ? ['memory', 'redis'] : ['memory']) describe(`with ${kind} storage`, () => {
  let a, client; const mk = async (o = {}) => { const c = { ...base, ...o }; return kind === 'memory' ? new MemoryStore(c) : new RedisStore(c, client).ready(); };
  before(async () => { if (kind === 'redis') { client = new Redis({ port: Number(port), db: 8 }); await client.flushdb(); } a = await start(await mk()); });
  after(async () => { a.stop(); if (client) { await client.flushdb(); await client.quit(); } });

  test('make, read, change and delete a paste', async () => {
    const [st, p] = await a.api('', 'POST', { text: 'hello\r\nworld', title: ' My\u0000 title‮ ' }); assert.equal(st, 201); assert.match(p.url, /^https:\/\/paste\.test\/[a-zA-Z2-9]{10}$/);
    const [, d] = await a.api(`/${p.id}`); assert.equal(d.text, 'hello\nworld'); assert.equal(d.title, 'My  title'); for (const k of ['owner', 'key', 'body', 'editKey']) assert.equal(k in d, false);
    assert.equal((await a.api(`/${p.id}`, 'PUT', { text: 'x' }))[0], 403); assert.equal((await a.api(`/${p.id}`, 'DELETE', null, { 'x-edit-key': 'wrong' }))[0], 403);
    assert.equal((await a.api(`/${p.id}`, 'PUT', { text: 'new text' }, { 'x-edit-key': p.editKey }))[0], 200); const [, e] = await a.api(`/${p.id}`); assert.equal(e.text, 'new text'); assert.ok(e.editedAt); assert.equal(e.expiresAt, d.expiresAt);
    assert.equal((await a.api(`/${p.id}`, 'DELETE', null, { 'x-edit-key': p.editKey }))[0], 200); assert.equal((await a.api(`/${p.id}`))[0], 404); assert.equal((await fetch(`${a.url}/${p.id}`)).status, 404);
  });
  test('a one-time paste can be won by only one reader', async () => {
    const p = await a.make({ text: 'once', burn: true }); for (let i = 0; i < 3; i++) { const [, d] = await a.api(`/${p.id}`); assert.equal(d.burn, true); assert.equal('text' in d, false); await fetch(`${a.url}/${p.id}`); }
    assert.equal((await fetch(`${a.url}/raw/${p.id}`)).status, 409); assert.equal((await a.api(`/${p.id}`, 'PUT', { text: 'x' }, { 'x-edit-key': p.editKey }))[0], 409);
    const all = await Promise.all(Array.from({ length: 20 }, () => a.api(`/${p.id}/open`, 'POST', {}))); assert.equal(all.filter(([s, d]) => s === 200 && d.text === 'once').length, 1); assert.equal(all.filter(([s]) => s === 404).length, 19);
  });
  test('a password encrypts the paste', async () => {
    const p = await a.make({ text: 'secret plan', title: 'private name', password: 'chai' }), rec = JSON.stringify(await a.store.get(p.id)), z = Buffer.from((await a.store.get(p.id)).body, 'base64').toString('latin1'); assert.doesNotMatch(rec + z, /secret plan|private name|chai/);
    const [, d] = await a.api(`/${p.id}`); assert.equal(d.locked, true); assert.equal('text' in d, false); assert.equal(d.title, '');
    assert.equal((await a.api(`/${p.id}/open`, 'POST', {}))[0], 401); assert.equal((await a.api(`/${p.id}/open`, 'POST', { password: 'tea' }))[0], 403); assert.equal((await a.api(`/${p.id}/open`, 'POST', { password: { a: 1 } }))[0], 401); const o = (await a.api(`/${p.id}/open`, 'POST', { password: 'chai' }))[1]; assert.equal(o.text, 'secret plan'); assert.equal(o.title, 'private name');
    assert.equal((await fetch(`${a.url}/raw/${p.id}`)).status, 401); assert.equal(await (await fetch(`${a.url}/raw/${p.id}`, { headers: { 'x-password': 'chai' } })).text(), 'secret plan');
    assert.equal((await a.api(`/${p.id}`, 'PUT', { text: 'no' }, { 'x-edit-key': p.editKey }))[0], 401); assert.equal((await a.api(`/${p.id}`, 'PUT', { text: 'yes', password: 'chai' }, { 'x-edit-key': p.editKey }))[0], 200); assert.equal((await a.api(`/${p.id}`))[1].locked, true); assert.equal((await a.api(`/${p.id}/open`, 'POST', { password: 'chai' }))[1].text, 'yes');
    const b = await a.make({ text: 'x', password: 'k', burn: true }); await a.api(`/${b.id}/open`, 'POST', { password: 'bad' }); assert.equal((await a.api(`/${b.id}/open`, 'POST', { password: 'k' }))[0], 200, 'a wrong password must not delete it');
  });
  test('terminal', async () => {
    const [st, out] = await a.term('DB_PASSWORD=hunter22x\nTypeError: x\n    at a (b.js:1:1)\n    at c (d.js:1:1)\n', '?expire=1h&title=My+log', { 'content-type': 'application/x-www-form-urlencoded' }); assert.equal(st, 201); const l = out.split('\n'); assert.match(l[0], /^https:\/\/paste\.test\/\w{10}$/); assert.equal(l[1], 'Hid 1 secret: 1 password');
    const id = l[0].slice(-10), raw = await fetch(`${a.url}/raw/${id}`); assert.match(await raw.text(), /^DB_PASSWORD=\[hidden password\]\n/); assert.match(raw.headers.get('content-type'), /^text\/plain/); assert.match(raw.headers.get('content-security-policy'), /sandbox/); assert.equal(raw.headers.get('x-content-type-options'), 'nosniff');
    const d = (await a.api(`/${id}`))[1]; assert.equal(d.lang, 'log'); assert.equal(d.title, 'My log'); assert.ok(d.expiresAt - d.createdAt === 3_600_000);
    assert.match((await a.term('password=hunter22x', '?hide=0'))[1], /^https\S+\nEdit/); assert.equal((await a.term(''))[0], 400); assert.equal((await a.term(Buffer.from([0x89, 0x50, 0xff, 0xfe])))[0], 415); assert.equal((await a.term('a\u0000b'))[0], 415); assert.equal((await a.term('x'.repeat(60_000)))[0], 413); assert.equal((await a.term('x', '?expire=forever'))[0], 400); assert.equal((await a.term('x', '?lang=__proto__'))[0], 400);
    const f = new FormData(); f.append('f', 'x'); const [s2, t2] = await a.term(f); assert.equal(s2, 415); assert.match(t2, /--data-binary/);
  });
  test('two versions, with secrets named the same in both', async () => { const p = await a.make({ text: 'mail a@b.co', other: 'mail a@b.co and c@d.co' }), d = (await a.api(`/${p.id}`))[1]; assert.equal(d.text, 'mail [hidden email 1]'); assert.equal(d.other, 'mail [hidden email 1] and [hidden email 2]'); });
  test('pastes expire, and the size count stays right', async () => {
    const s = await mk({ maxStoreBytes: 4000 }), before0 = (await s.stats()).bytes, big = { owner: 'o', body: 'x'.repeat(900) }; if (kind === 'redis') { s.o = { ...s.o, maxStoreBytes: before0 + 4000 }; }
    const r = await Promise.all(Array.from({ length: 12 }, (_, i) => s.put({ id: `t${i}`, expires: Date.now() + 400, ...big }, true))); const ok = r.filter((x) => x === 'ok').length; assert.ok(ok >= 3 && ok <= 4, String(ok)); assert.ok(r.includes('full'));
    const id = `t${r.indexOf('ok')}`; assert.equal(await s.put({ id, expires: Date.now() + 400, ...big }, true), 'taken'); assert.equal(await s.put({ id: 'nothere', expires: Date.now() + 400, ...big }, false), 'gone');
    await sleep(1500); assert.equal(await s.get(id), null); await s.sweep(); assert.equal((await s.stats()).bytes, before0);
  });
  test('odd input is refused', async () => {
    for (const b of [{}, { text: '' }, { text: '  \n' }, { text: 5 }, { text: ['a'] }, { text: 'a', title: {} }, { text: 'a', title: 'x'.repeat(200) }, { text: 'a', lang: 'constructor' }, { text: 'a', expire: 'toString' }, { text: 'a', expire: 5 }, { text: 'a', password: 'x'.repeat(300) }]) assert.equal((await a.api('', 'POST', b))[0], 400, JSON.stringify(b));
    assert.equal((await a.api('', 'POST', { text: 'x'.repeat(60_000) }))[0], 400); assert.equal((await a.api('', 'POST', { text: 'अ'.repeat(20_000) }))[0], 413); assert.equal((await a.api('', 'POST', { text: 'a\u0000' }))[0], 415);
    const bad = await fetch(`${a.url}/api/pastes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' }); assert.equal(bad.status, 400); assert.equal((await fetch(`${a.url}/api/pastes`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"text":"a"}' })).status, 415); assert.equal((await fetch(`${a.url}/api/pastes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'null' })).status, 400);
    for (const p of ['/__proto__', '/aaaaaaaaa*', '/%00', '/..%2f..%2f.env', `/${'a'.repeat(500)}`]) assert.ok([400, 404].includes((await fetch(`${a.url}/api/pastes${p}`)).status), p);
    for (const p of ['/.env', '/lib/web.js', '/..%2f.env', '/package.json', '/index.html', '/view.html', '/%E0%A4%A']) { const r = await fetch(a.url + p); assert.ok([400, 404].includes(r.status), p); assert.doesNotMatch(await r.text(), /\{\{|REDIS|createWeb/); }
  });
  test('other websites cannot use a visitor', async () => {
    for (const origin of ['https://evil.test', 'null', 'x']) { assert.equal((await a.term('hi', '', { origin }))[0], 403); assert.equal((await a.api('', 'POST', { text: 'a' }, { origin }))[0], 403); }
    const r = await fetch(`${a.url}/`), csp = r.headers.get('content-security-policy'); assert.doesNotMatch(csp, /unsafe/); assert.equal(r.headers.get('access-control-allow-origin'), null);
    const p = await a.make('find me'), page = await fetch(`${a.url}/${p.id}`), html = await page.text(); assert.match(page.headers.get('x-robots-tag'), /noindex/); assert.doesNotMatch(html, /find me/); assert.doesNotMatch(html, /\{\{|style="|onclick/);
  });
  test('limits, blocking and reports', async () => {
    const b = await start(await mk(), { ...roomy, make: 3, guess: 2, bytesDay: 400 }); try {
      const p = await b.make({ text: 'a', password: 'k' }); const t = []; for (let i = 0; i < 3; i++) t.push((await b.api(`/${p.id}/open`, 'POST', { password: 'no' }))[0]); assert.deepEqual(t, [403, 403, 429]);
      assert.equal((await b.term('y'.repeat(390)))[0], 429, 'daily size'); assert.equal((await b.term('a'))[0], 201); const [s, m] = await b.term('a'); assert.equal(s, 429); assert.match(m, /Too many/);
    } finally { b.stop(); }
    const q = await a.make('bad thing'), owner = (await a.store.get(q.id)).owner; assert.equal((await a.api(`/${q.id}/report`, 'POST', { reason: 'spam\u001b[31m' }))[0], 200); assert.equal((await a.store.reports())[0].why, 'spam [31m'); await a.store.block(owner); assert.equal((await a.api('', 'POST', { text: 'again' }))[0], 403); await a.store.unblock(owner); assert.equal((await a.api('', 'POST', { text: 'again' }))[0], 201); assert.doesNotMatch(owner, /127/);
  });
});
