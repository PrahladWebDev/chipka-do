import { $, el, btn, call, mine, pass, size, twice } from './ui.js';
import { findSecrets, groupSecrets, hideSecrets, mask } from './secrets.js';
import { detectKind, LANGS } from './understand.js';
const MAX = Number(document.body.dataset.maxkb) * 1024, text = $('text'), other = $('other'), title = $('title'), SEP = '\n\u0001\n';
let comparing = false, finds = [], undo = null, busy = false, allowed = '', editing = null, off = new Set();
const say = (t, bad = false) => { $('say').textContent = t; $('say').classList.toggle('bad', bad); };
const whole = () => [title.value, text.value, comparing ? other.value : ''].map((t) => t.replaceAll('\u0001', '')).join(SEP);

$('lang').append(...Object.entries(LANGS).map(([v, t]) => el('option', { value: v, text: t })));
function mode(two) { comparing = two; $('one').setAttribute('aria-pressed', String(!two)); $('two').setAttribute('aria-pressed', String(two)); $('pads').classList.toggle('both', two); $('otherpad').hidden = !two; text.setAttribute('aria-label', two ? 'First version' : 'Your paste'); text.placeholder = two ? 'First version' : 'Paste code, a log or an error here'; look(); }
$('one').addEventListener('click', () => mode(false)); $('two').addEventListener('click', () => mode(true));

// ── Secrets ──
function look() {
  const all = whole(), n = new TextEncoder().encode(text.value + (comparing ? other.value : '')).length;
  $('size').textContent = n ? `${size(n)} of ${size(MAX)}` : editing ? '' : 'Creates a link. No login needed.'; $('size').classList.toggle('bad', n > MAX); $('samples').hidden = !!text.value || !!editing;
  const kind = comparing ? null : detectKind(text.value); $('lang').options[0].textContent = kind ? `Auto: ${LANGS[kind]}` : 'Find it automatically';
  finds = findSecrets(all); flyer();
}
function flyer(ask = false) {
  const box = $('flyer'), groups = groupSecrets(finds);
  if (!groups.length) { box.hidden = !undo; if (undo) box.replaceChildren(el('p', {}, el('b', { text: undo.n === 1 ? '1 secret is hidden.' : `${undo.n} secrets are hidden.` }), ' Read it once more yourself, because no tool finds everything.'), btn('Undo', () => { [title.value, text.value, other.value] = undo.was; undo = null; look(); }, 'btn small')); box.classList.remove('ask'); return; }
  box.hidden = false; box.classList.toggle('ask', ask); const on = () => groups.filter((g) => !off.has(g.key)), go = btn('', () => { hide(); if (ask) create(); }, 'btn small dark');
  const name = () => { const n = on().length; go.textContent = `${ask ? 'Hide and create link' : n ? `Hide ${n === groups.length && n > 1 ? `all ${n}` : n === 1 && groups.length === 1 ? 'it' : n}` : 'Hide'}`; go.disabled = !n; }; name();
  const row = (g) => { const c = el('input', { type: 'checkbox' }); c.checked = !off.has(g.key); c.addEventListener('change', () => { if (c.checked) off.delete(g.key); else off.add(g.key); name(); }); return el('li', {}, el('label', {}, c, el('b', { text: g.type }), el('code', { text: mask(g.value) }), g.count > 1 ? el('span', { text: `${g.count} times` }) : null)); };
  box.replaceChildren(el('p', {}, el('b', { text: `${groups.length === 1 ? '1 secret' : `${groups.length} secrets`} found${ask ? ' and still visible' : ''}.` }), ask ? ' Anyone with the link could read them.' : groups.length === 1 ? ' Hide it before you share.' : ' Hide them before you share.'), el('ul', {}, ...groups.slice(0, 40).map(row), groups.length > 40 ? el('li', { text: `and ${groups.length - 40} more` }) : null), el('div', { class: 'acts' }, go, ask ? btn('Share them anyway', () => { allowed = whole(); create(); }, 'btn small') : null));
  if (ask) { box.scrollIntoView({ block: 'center' }); go.focus({ preventScroll: true }); }
}
function hide() {
  const was = [title.value, text.value, other.value], groups = groupSecrets(finds).filter((g) => !off.has(g.key)), done = hideSecrets(whole(), finds, new Set(groups.map((g) => g.key))).split(SEP);
  title.value = done[0]; text.value = done[1]; if (comparing) other.value = done[2]; undo = { was, n: groups.length }; look();
}
let timer; const typed = () => { undo = null; clearTimeout(timer); timer = setTimeout(look, text.value.length > 100_000 ? 600 : 200); say(''); };
for (const f of [text, other, title]) f.addEventListener('input', typed);

// ── Files ──
async function file(f, pad) { if (!f) return; if (f.size > MAX) { say(`That file is ${size(f.size)}. The limit is ${size(MAX)}.`, true); return; } let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()); } catch { t = '\u0000'; } if (t.includes('\u0000')) { say('That is not a text file.', true); return; } pad.value = t; if (pad === text && !title.value) title.value = f.name.slice(0, 100); undo = null; say(''); look(); }
for (const pad of [text, other]) { pad.addEventListener('dragover', (e) => { e.preventDefault(); pad.classList.add('over'); }); pad.addEventListener('dragleave', () => pad.classList.remove('over')); pad.addEventListener('drop', (e) => { pad.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); file(e.dataTransfer.files[0], pad); } }); }
$('file').addEventListener('change', () => { file($('file').files[0], text); $('file').value = ''; }); $('pick').addEventListener('click', () => $('file').click());

// ── Examples ──
const SAMPLE = {
  log: ['Login fails on live server', `2026-12-16 14:20:01 INFO  Server started on port 4000
2026-12-16 14:20:01 INFO  Connecting to mongodb://shopadmin:Chai@2026@10.0.0.12:27017/shop
2026-12-16 14:20:02 INFO  Database connected
2026-12-16 14:21:44 INFO  POST /api/login ravi.kumar@gmail.com
2026-12-16 14:21:44 ERROR Request failed
TypeError: Cannot read properties of undefined (reading 'role')
    at checkRole (/srv/shop/src/auth/role.js:42:18)
    at login (/srv/shop/src/auth/login.js:17:9)
    at Layer.handle (/srv/shop/node_modules/express/lib/router/layer.js:95:5)
    at next (/srv/shop/node_modules/express/lib/router/route.js:149:13)
    at Route.dispatch (/srv/shop/node_modules/express/lib/router/route.js:119:3)
    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)
2026-12-16 14:21:45 INFO  SMS sent to +91 98765 43210
2026-12-16 14:21:46 INFO  GET /health
2026-12-16 14:21:56 INFO  GET /health
2026-12-16 14:22:06 INFO  GET /health`],
  json: ['Order reply', JSON.stringify({ order: { id: 5021, status: 'paid', customer: { name: 'Ravi Kumar', email: 'ravi.kumar@gmail.com', city: 'Bareilly' }, items: [{ name: 'Masala chai', qty: 2, price: 40 }, { name: 'Samosa', qty: 4, price: 15 }], total: 140 }, debug: { password: 'chai-latte-88', took: 31 } })],
  markdown: ['Setup notes', '# Shop server setup\n\nThings to do on a **new** server:\n\n- Install Node 22 and Redis\n- Copy `.env.example` to `.env`\n- Run `npm ci`\n\n```bash\npm2 start server.js --name shop\npm2 save\n```\n\n| Service | Port |\n|---|---|\n| Website | 4000 |\n| Redis | 6379 |\n\n> Ask Meera for the keys. Never paste them in chat.\n'],
  compare: ['Role check fix', `function checkRole(user, role) {\n  if (user.account.role === role) {\n    return true;\n  }\n  return false;\n}\n\nmodule.exports = { checkRole };\n`, `function checkRole(user, role) {\n  if (user?.account?.role === role) {\n    return true;\n  }\n  console.warn('Role check failed', role);\n  return false;\n}\n\nmodule.exports = { checkRole };\n`]
};
for (const b of document.querySelectorAll('[data-sample]')) b.addEventListener('click', () => { const [t, a, c] = SAMPLE[b.dataset.sample]; title.value = t; text.value = a; other.value = c || ''; off.clear(); undo = null; mode(!!c); text.scrollTop = 0; text.setSelectionRange(0, 0); text.focus({ preventScroll: true }); });

// ── Create or save ──
$('once').addEventListener('change', () => { $('oncehelp').hidden = !$('once').checked; });
async function create() {
  if (busy) return; clearTimeout(timer); look();
  if (!text.value.trim() || (comparing && !other.value.trim())) { say(comparing ? 'Fill in both versions.' : 'Paste something first.', true); (text.value.trim() ? other : text).focus(); return; }
  if (new TextEncoder().encode(text.value + (comparing ? other.value : '')).length > MAX) { say(`This is too big. The limit is ${size(MAX)}.`, true); return; }
  if (finds.length && allowed !== whole()) { flyer(true); return; }
  busy = true; $('go').disabled = true; say(editing ? 'Saving' : 'Creating your link');
  const b = { text: text.value, title: title.value, lang: $('lang').value, hide: false, ...(comparing ? { other: other.value } : {}) };       // already checked here, with your choices
  try {
    if (editing) { await call(`/${editing.id}`, 'PUT', { ...b, password: editing.password || undefined }, editing.key); location.href = `/${editing.id}`; return; }
    const p = await call('', 'POST', { ...b, expire: $('expire').value, burn: $('once').checked, password: $('password').value || undefined });
    mine.add({ id: p.id, key: p.editKey, title: title.value.trim() || text.value.trim().split('\n')[0].slice(0, 60), at: Date.now(), until: p.expiresAt, burn: p.burn, locked: !!$('password').value });
    pass.put('chipka-new', p.id); location.href = `/${p.id}`;
  } catch (e) { say(e.message, true); busy = false; $('go').disabled = false; }
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); create(); });
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); create(); } });
window.addEventListener('pageshow', (e) => { if (e.persisted) { busy = false; $('go').disabled = false; say(''); } });

// ── Copy of another paste, or changing your own ──
const fork = pass.take('chipka-fork'), at = location.pathname.match(/^\/edit\/([a-zA-Z2-9]{10})$/);
if (fork) { try { const f = JSON.parse(fork); title.value = f.title || ''; text.value = f.text || ''; other.value = f.other || ''; $('lang').value = Object.hasOwn(LANGS, f.lang) ? f.lang : 'auto'; mode(!!f.other); say('This is your own copy. The first paste will not change.'); } catch { /* ignore */ } }
if (at) startEdit(at[1]); else look();
async function startEdit(id) {
  const key = location.hash.slice(1) || mine.get(id)?.key; editing = { id, key }; history.replaceState(null, '', `/edit/${id}`);     // so the secret part is not left in the address bar
  document.title = 'Change a paste | Chipka Do'; $('head').textContent = 'Change your paste'; $('sub').textContent = 'The link stays the same. People see the new text when they reload.'; $('go').textContent = 'Save changes'; $('newonly').hidden = true; $('form').classList.add('wait');
  const stop = (t) => { $('form').replaceChildren(el('div', { class: 'gone' }, el('h2', { text: t }), el('a', { class: 'btn main', href: '/', text: 'Make a new paste' }))); };
  if (!key) { stop('This needs the full edit link'); return; }
  try {
    let p = await call(`/${id}`);
    const del = btn('Delete paste', null, 'btn'); twice(del, 'Tap again to delete', async () => { try { await call(`/${id}`, 'DELETE', null, key); mine.drop(id); stop('Your paste is deleted'); } catch (e) { say(e.message, true); } }); $('go').after(del);
    if (p.burn) { $('form').classList.remove('wait'); $('pads').replaceChildren(el('p', { class: 'plain', text: 'This paste deletes itself after one read, so it cannot be changed. You can still delete it.' })); for (const i of ['go', 'tools', 'flyer', 'langbox', 'samples']) $(i).hidden = true; return; }
    if (p.locked) {
      const i = el('input', { type: 'password', id: 'unlock', autocomplete: 'off', maxlength: '200' }), err = el('p', { class: 'bad', role: 'alert' }), f = el('form', { class: 'lock' }, el('h2', { text: 'Password needed' }), el('label', { for: 'unlock', text: 'Password of this paste' }), i, err, el('button', { class: 'btn main', type: 'submit', text: 'Open' }));
      $('form').hidden = true; $('form').after(f); i.focus();
      p = await new Promise((ok) => f.addEventListener('submit', async (e) => { e.preventDefault(); try { const r = await call(`/${id}/open`, 'POST', { password: i.value }); editing.password = i.value; ok(r); } catch (x) { err.textContent = x.message; } })); f.remove(); $('form').hidden = false;
    }
    title.value = p.title; text.value = p.text; other.value = p.other; $('lang').value = Object.hasOwn(LANGS, p.lang) ? p.lang : 'auto'; mode(!!p.other); allowed = whole(); $('form').classList.remove('wait');
  } catch (e) { stop(e.status === 404 ? 'This paste is gone' : e.message); }
}
