import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { ROOT } from './config.js';
import { Pastes, Refuse, ID, TIMES } from './pastes.js';

const PUBLIC = path.join(ROOT, 'public'), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const yes = (v) => v !== undefined && !['0', 'false', 'no'].includes(String(v).toLowerCase());

export function createWeb({ config, store, limits = {} }) {
  const app = express(), server = http.createServer(app), pastes = new Pastes(config, store), host = new URL(config.publicUrl).host;
  app.disable('x-powered-by'); app.set('trust proxy', 'loopback'); app.set('query parser', 'simple');
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: {
      defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"], imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], workerSrc: ["'self'"],
      baseUri: ["'none'"], formAction: ["'none'"], frameAncestors: ["'none'"], objectSrc: ["'none'"], ...(config.production ? { upgradeInsecureRequests: [] } : {}) } },
    strictTransportSecurity: config.production ? { maxAge: 15552000, includeSubDomains: false } : false,
    referrerPolicy: { policy: 'no-referrer' }, frameguard: false
  }));
  app.use((req, res, next) => {                                    // another website must not create, change or delete pastes through a visitor
    const from = req.get('origin'); if (['GET', 'HEAD'].includes(req.method) || !from) return next();
    let ok = false; try { ok = new URL(from).host === (config.production ? host : req.get('host')); } catch { /* "null" or broken */ }
    return ok ? next() : res.status(403).json({ error: 'wrong_site' });
  });

  const say = (req, res) => res.status(429)[req.terminal ? 'send' : 'json'](req.terminal ? 'Too many requests. Wait a little, then try again.\n' : { error: 'slow_down', hint: 'Too many requests. Wait a little, then try again.' });
  const limiter = (limit, minutes = 1, keyGenerator) => rateLimit({ windowMs: minutes * 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false, handler: say, ...(keyGenerator ? { keyGenerator } : {}) });
  const read = limiter(limits.read ?? 240), make = [limiter(limits.make ?? 20), limiter(limits.makeDay ?? 300, 1440)], change = limiter(limits.change ?? 40), report = limiter(limits.report ?? 5, 60);
  const guess = [limiter(limits.guess ?? 15), limiter(limits.guessEach ?? 120, 10, (req) => String(req.params.id))];    // per visitor, and per paste from everywhere together
  const bytes = new Map(); let day = Date.now();                   // how much each visitor saved today
  const quota = (req, n) => { if (Date.now() - day > 86_400_000) { bytes.clear(); day = Date.now(); } const k = ipKeyGenerator(req.ip), sum = (bytes.get(k) || 0) + n; if (sum > (limits.bytesDay ?? 20 * 1048576)) throw new Refuse(429, 'slow_down', 'You reached the daily limit. Try again tomorrow.'); bytes.set(k, sum); };
  const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
  const quiet = (req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); next(); };
  const key = (req) => req.get('x-edit-key') || '';

  // ── API ──
  const api = express.Router(), json = express.json({ limit: config.maxPasteBytes * 2 + 4096, strict: true });
  api.use(quiet, (req, res, next) => (['POST', 'PUT'].includes(req.method) && !req.is('application/json') ? res.status(415).json({ error: 'json_needed', hint: 'Send JSON with the header Content-Type: application/json.' }) : next()));
  api.get('/health', wrap(async (req, res) => { await store.get('healthchek'); res.json({ ok: true }); }));
  api.post('/pastes', ...make, json, wrap(async (req, res) => { const b = req.body ?? {}; quota(req, Number(req.get('content-length')) || 0); res.status(201).json(await pastes.create(b, req.ip)); }));
  api.get('/pastes/:id', read, wrap(async (req, res) => res.json(await pastes.peek(req.params.id))));
  api.post('/pastes/:id/open', ...guess, json, wrap(async (req, res) => res.json(await pastes.open(req.params.id, typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : ''))));
  api.put('/pastes/:id', change, json, wrap(async (req, res) => { quota(req, Number(req.get('content-length')) || 0); res.json(await pastes.change(req.params.id, key(req), req.body ?? {})); }));
  api.delete('/pastes/:id', change, wrap(async (req, res) => res.json(await pastes.remove(req.params.id, key(req)))));
  api.post('/pastes/:id/report', report, json, wrap(async (req, res) => {
    const r = await pastes.find(req.params.id), why = typeof req.body?.reason === 'string' ? req.body.reason.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').slice(0, 300) : '';
    await store.report({ id: r.id, owner: r.owner, why, at: Date.now() }); res.json({ ok: true });
  }));
  api.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use('/api', api);

  // ── Terminal: cat error.log | curl --data-binary @- https://… ──
  const anyText = express.raw({ type: () => true, limit: config.maxPasteBytes + 1 });
  app.post('/', (req, res, next) => { req.terminal = true; next(); }, quiet, ...make, anyText, wrap(async (req, res) => {
    res.type('text/plain'); const q = req.query, one = (k) => (typeof q[k] === 'string' ? q[k] : undefined);
    if (/^multipart\//.test(req.get('content-type') || '')) throw new Refuse(415, 'use_data_binary', `Use --data-binary, like this:\n  curl --data-binary @file.txt ${config.publicUrl}`);
    let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)); } catch { throw new Refuse(415, 'not_text', 'This looks like a binary file. Only text can be pasted.'); }
    quota(req, text.length);
    const p = await pastes.create({ text, lang: one('lang'), title: one('title'), expire: one('expire'), burn: yes(q.burn), hide: q.hide === undefined || yes(q.hide), password: req.get('x-password') }, req.ip);
    // The link goes first and alone on its line, so scripts can use: | head -1
    const n = p.hidden.reduce((s, h) => s + h.count, 0);
    res.status(201).send(`${p.url}\n${n ? `Hid ${n} ${n === 1 ? 'secret' : 'secrets'}: ${p.hidden.map((h) => `${h.count} ${h.type}`).join(', ')}\n` : ''}Edit or delete: ${config.publicUrl}/edit/${p.id}#${p.editKey}\n`);
  }));
  app.get('/raw/:id', (req, res, next) => { req.terminal = true; next(); }, quiet, read, (req, res, next) => (req.get('x-password') ? guess[0](req, res, () => guess[1](req, res, next)) : next()), wrap(async (req, res) => {
    res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox").type('text/plain');
    const a = await pastes.peek(req.params.id); let c = a;
    if (a.burn) throw new Refuse(409, 'one_time', `This paste deletes itself after one read. Open ${config.publicUrl}/${a.id} to read it.`);
    if (a.locked) c = await pastes.open(a.id, req.get('x-password'));
    res.send(c.other ? `--- first\n${c.text}\n--- second\n${c.other}` : c.text);
  }));

  // ── Pages ──
  const fill = (file) => fs.readFileSync(path.join(PUBLIC, file), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => esc({ URL: config.publicUrl, HOST: host, MAXKB: config.maxPasteBytes / 1024 }[k] ?? ''));
  const pages = Object.fromEntries(['index', 'view', 'mine', 'docs', 'about', 'lost'].map((n) => [n, fill(`${n}.html`)]));
  const send = (name, status = 200) => (req, res) => res.status(status).set('Cache-Control', 'no-cache').type('html').send(pages[name]);
  app.get('/', send('index')); for (const n of ['mine', 'docs', 'about']) app.get(`/${n}`, send(n));
  app.get('/edit/:id', quiet, (req, res) => send('index', ID.test(req.params.id) ? 200 : 404)(req, res));
  app.get(/\.html$/, send('lost', 404));
  app.use(express.static(PUBLIC, { index: false, dotfiles: 'ignore', redirect: false, maxAge: '5m' }));
  app.get('/:id', quiet, read, wrap(async (req, res, next) => { if (!ID.test(req.params.id)) return next(); const there = await store.get(req.params.id); send(there ? 'view' : 'lost', there ? 200 : 404)(req, res); }));
  app.use(send('lost', 404));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let { status, error, message: hint } = err;
    if (!(err instanceof Refuse)) {
      status = err.status >= 400 && err.status < 500 ? err.status : 503; if (status === 503) console.error('web:', err.message);
      [error, hint] = status === 413 ? ['too_big', `A paste can be ${config.maxPasteBytes / 1024} KB at most.`] : status === 503 ? ['temporary_problem', 'The server has a problem right now. Try again in a minute.'] : ['bad_request', 'The server could not read this request.'];
    }
    if (req.terminal) res.status(status).type('text/plain').send(`${hint}\n`); else res.status(status).json({ error, hint });
  });
  server.requestTimeout = 20_000; server.headersTimeout = 10_000;
  return { server, pastes };
}
