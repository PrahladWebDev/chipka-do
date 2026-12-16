import { $, el, btn, call, copy, left, lib, mine, pass, size, twice } from './ui.js';
import { EXT, LANGS, detectKind, readLog } from './understand.js';
const ID = location.pathname.slice(1), LINK = location.origin + location.pathname, main = $('paste');
let p = null, wrap = matchMedia('(max-width: 800px)').matches;

/** Runs one job in a worker. If it takes too long, the paste is shown without it. */
const work = (job, ms = 6000) => new Promise((ok) => { let w; try { w = new Worker('/js/worker.js'); } catch { ok(null); return; } const end = (v) => { clearTimeout(t); w.terminate(); ok(v); }, t = setTimeout(() => end(null), ms); w.onmessage = (e) => end(e.data); w.onerror = () => end(null); w.postMessage(job); });

// ── Lines of code ──
const CHUNK = 100;
function lineEl(n, html, cls) { const c = el('code'); c.innerHTML = html || '\n'; return el('div', { class: `ln${cls ? ` ${cls}` : ''}`, id: `L${n}` }, el('a', { class: 'n', href: `#L${n}`, 'data-n': n, 'aria-label': `Line ${n}` }), c); }   // html comes only from the highlighter, which escapes the paste
function codeView(lines, { cls = () => '', folds = [] } = {}) {
  const box = el('div', { class: `code${wrap ? ' wrap' : ''}`, tabindex: '0', role: 'region', 'aria-label': 'Paste text' }), start = new Map(folds.map((f) => [f.from, f])); let chunk = null, n = 0;
  box.style.setProperty('--w', `${String(lines.length).length}ch`);
  for (let i = 0; i < lines.length; i++) {
    const f = start.get(i);
    if (f) { const d = el('details', { class: 'fold' }, el('summary', { text: `${f.to - f.from + 1} ${f.kind}` })); for (let k = f.from; k <= f.to; k++) d.append(lineEl(k + 1, lines[k], cls(k))); box.append(d); i = f.to; chunk = null; continue; }
    if (!chunk || n >= CHUNK) { chunk = el('div', { class: 'chunk' }); if (lines.length > 600) { chunk.style.contentVisibility = 'auto'; chunk.style.containIntrinsicSize = `auto ${Math.min(CHUNK, lines.length - i) * 23}px`; } box.append(chunk); n = 0; }
    chunk.append(lineEl(i + 1, lines[i], cls(i))); n++;
  }
  return box;
}
let from = 0;
function mark(scroll) {
  for (const x of main.querySelectorAll('.ln.on')) x.classList.remove('on');
  const m = location.hash.match(/^#L(\d{1,7})(?:-L?(\d{1,7}))?$/); if (!m) return; const a = Math.min(+m[1], +(m[2] || m[1])), b = Math.min(Math.max(+m[1], +(m[2] || m[1])), a + 5000); from = a;
  for (let i = a; i <= b; i++) { const l = $(`L${i}`); if (!l) break; l.classList.add('on'); const d = l.closest('details'); if (d) d.open = true; }
  if (scroll) $(`L${a}`)?.scrollIntoView({ block: 'center' });
}
main.addEventListener('click', (e) => { const a = e.target.closest?.('a.n'); if (!a) return; e.preventDefault(); const n = +a.dataset.n, h = e.shiftKey && from ? `#L${Math.min(from, n)}-L${Math.max(from, n)}` : `#L${n}`; history.replaceState(null, '', location.hash === h ? location.pathname : h); mark(); });
window.addEventListener('hashchange', () => mark(true));

// ── Views ──
const plain = (t) => t.split('\n').map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
async function colored(text, lang) { const r = await work({ job: 'color', text, lang }); if (r && p.lang === 'auto') { p.lang = r.lang; meta(); } return codeView(r?.lines || plain(text)); }
function logView(text) {
  const { main: at, own, folds } = readLog(text), rows = text.split('\n'), box = el('div');
  const jump = (i, t) => el('a', { href: `#L${i + 1}`, text: t, click: (e) => { e.preventDefault(); history.replaceState(null, '', `#L${i + 1}`); mark(true); } });
  if (at >= 0) box.append(el('div', { class: 'found' }, el('h2', { text: 'Main error' }), el('p', { class: 'err', text: rows[at].trim().slice(0, 600) }), el('p', {}, jump(at, `Line ${at + 1}`), own ? '. Start looking in ' : '', own ? jump(own.line, `${own.file.split(/[\\/]/).slice(-3).join('/')}, line ${own.at}`) : '')));
  box.append(codeView(plain(text), { folds, cls: (i) => (i === at ? 'bad' : i === own?.line ? 'own' : /\b(?:ERROR|FATAL|CRITICAL)\b|ERR!/.test(rows[i]) ? 'red' : /\bWARN(?:ING)?\b/i.test(rows[i]) ? 'amber' : /^\s+at\s|\b(?:INFO|DEBUG|TRACE)\b/.test(rows[i]) ? 'dim' : '') })); return box;
}
function tree(value) {
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v), count = (v) => { const n = Object.keys(v).length; return Array.isArray(v) ? `${n} ${n === 1 ? 'item' : 'items'}` : `${n} ${n === 1 ? 'key' : 'keys'}`; };
  const node = (k, v, depth) => {
    const t = kind(v), name = k === null ? null : el('span', { class: 'k', text: k });
    if (t !== 'list' && t !== 'object') return el('li', {}, name, el('span', { class: `v ${t}`, text: t === 'string' ? JSON.stringify(v) : String(v) }));
    const d = el('details', {}, el('summary', {}, name, el('span', { class: 'c', text: count(v) }))), ul = el('ul'); let done = false;
    const fill = () => { if (done) return; done = true; const keys = Object.keys(v); let at = 0; const more = () => { ul.querySelector(':scope > li.more')?.remove(); ul.append(...keys.slice(at, at + 200).map((x) => node(x, v[x], depth + 1))); at += 200; if (at < keys.length) ul.append(el('li', { class: 'more' }, btn(`Show more (${keys.length - at} left)`, more, 'btn small'))); }; more(); };
    d.append(ul); d.addEventListener('toggle', () => d.open && fill()); if (depth < 2 && Object.keys(v).length <= 60) { fill(); d.open = true; } return el('li', {}, d);
  };
  return el('div', { class: 'tree' }, el('ul', {}, node(null, value, 0)));
}
async function page(text) {
  await lib('markdown-it'); const md = globalThis.markdownit({ html: false, linkify: true });      // html: false, so tags inside a paste stay text
  md.renderer.rules.image = (t, i) => { const u = md.utils.escapeHtml(t[i].attrGet('src') || ''), a = md.utils.escapeHtml(t[i].content || 'image'); return /^https?:/i.test(u) ? `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">Image: ${a}</a>` : a; };
  const open = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o)); md.renderer.rules.link_open = (t, i, o, e, s) => { t[i].attrSet('target', '_blank'); t[i].attrSet('rel', 'noopener noreferrer nofollow'); return open(t, i, o, e, s); };
  const env = {}, tokens = md.parse(text, env);
  for (const t of tokens) { const a = t.attrGet('style')?.match(/text-align:(center|right)/); if (t.attrs) t.attrs = t.attrs.filter(([k]) => k !== 'style'); if (a) t.attrSet('class', a[1]); }      // our page allows no inline styles
  const box = el('div', { class: 'page' }); box.innerHTML = md.renderer.render(tokens, md.options, env); return box;
}
async function compare(a, b, side) {
  const r = await work({ job: 'diff', a, b }, 8000); if (!r?.rows) return el('p', { class: 'plain', text: 'These two are too different or too long to compare. Use Copy or Raw to read them.' });
  let x = 0, y = 0, plus = 0, minus = 0; const box = el('div', { class: `diff${side ? ' side' : ''}`, tabindex: '0', role: 'region', 'aria-label': 'Differences' });
  const cell = (n, t, cls, mk) => el('div', { class: `cell ${cls}` }, el('span', { class: 'n', 'data-n': n ?? '' }), el('code', {}, ...(mk ? mk.map(([s, w]) => (w ? el('mark', { text: s }) : s)) : [t || (n ? '\n' : '')])));
  const sameRow = (t) => { x++; y++; return el('div', { class: 'row' }, ...(side ? [cell(x, t, ''), cell(y, t, '')] : [cell(y, t, '')])); };
  for (let i = 0; i < r.rows.length;) {
    const q = r.rows[i];
    if (q.t !== undefined) {
      let j = i; while (j < r.rows.length && r.rows[j].t !== undefined) j++; const run = r.rows.slice(i, j).map((o) => o.t), head = i === 0 ? 0 : 3, tail = j === r.rows.length ? 0 : 3;
      if (run.length > head + tail + 4) { box.append(...run.slice(0, head).map(sameRow)); const mid = run.slice(head, run.length - tail); box.append(el('details', { class: 'fold' }, el('summary', { text: `${mid.length} lines are the same` }), ...mid.map(sameRow))); box.append(...run.slice(run.length - tail).map(sameRow)); } else box.append(...run.map(sameRow));
      i = j; continue;
    }
    minus += q.del.length; plus += q.add.length; const mk = (k, s) => q.marks[k]?.filter(([, w]) => w === 0 || w === s);
    if (side) for (let k = 0; k < Math.max(q.del.length, q.add.length); k++) box.append(el('div', { class: 'row' }, k < q.del.length ? cell(++x, q.del[k], 'del', mk(k, -1)) : cell(null, '', 'none'), k < q.add.length ? cell(++y, q.add[k], 'add', mk(k, 1)) : cell(null, '', 'none')));
    else { q.del.forEach((t, k) => box.append(el('div', { class: 'row' }, cell(++x, t, 'del', mk(k, -1))))); q.add.forEach((t, k) => box.append(el('div', { class: 'row' }, cell(++y, t, 'add', mk(k, 1))))); }
    i++;
  }
  return el('div', {}, el('p', { class: 'sum' }, plus + minus ? el('b', { class: 'plus', text: `${plus} added` }) : 'Both versions are the same.', plus + minus ? ' ' : '', plus + minus ? el('b', { class: 'minus', text: `${minus} removed` }) : ''), box);
}

// ── Page ──
function meta() { $('meta').textContent = [p.other ? 'Two versions' : LANGS[p.lang], p.text !== undefined && size(new TextEncoder().encode(p.text + (p.other || '')).length), p.editedAt && 'changed after it was made', p.burn ? 'deleted from the server' : `deletes itself in ${left(p.expiresAt)}`].filter(Boolean).join(', '); }
function tabs(list, start = 0) {
  const bar = el('div', { class: 'choice', role: 'group', 'aria-label': 'View' }), body = $('body'); let turn = 0;
  const bs = list.map(([name, make]) => btn(name, async () => { const me = ++turn; bs.forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === name))); let v; try { v = await make(); } catch (e) { v = el('p', { class: 'plain', text: e.message }); } if (me !== turn) return; body.replaceChildren(v); const w = $('wrap'); const has = v.matches('.code') || !!v.querySelector('.code'); if (w) w.hidden = !has; $('hint').hidden = !has; mark(true); }, ''));
  bar.append(...bs); if (list.length > 1) $('tabs').replaceChildren(bar); bs[start].click();
}
function show() {
  document.title = `${p.title || 'Paste'} | Chipka Do`; $('title').textContent = p.title || 'Untitled paste'; $('gate').hidden = true; main.hidden = false;
  if (p.lang === 'auto') p.lang = detectKind(p.text) || 'auto'; meta();
  const full = p.other ? `--- first\n${p.text}\n--- second\n${p.other}` : p.text, tool = $('tools'), c = btn('Copy', () => copy(full, c)), w = btn(wrap ? 'Do not wrap lines' : 'Wrap lines', () => { wrap = !wrap; w.textContent = wrap ? 'Do not wrap lines' : 'Wrap lines'; main.querySelector('.code')?.classList.toggle('wrap', wrap); }); w.id = 'wrap';
  const down = btn('Download', () => { const u = URL.createObjectURL(new Blob([full], { type: 'text/plain' })), base = (p.title || ID).replace(/[^\p{L}\p{N}._ -]+/gu, '').trim().slice(0, 60) || ID, e = EXT[p.lang] || 'txt', a = el('a', { href: u, download: /\.\w{1,10}$/.test(base) ? base : `${base}.${e}` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); });
  const own = btn('Make my own copy', () => { if (pass.put('chipka-fork', JSON.stringify({ title: p.title, text: p.text, other: p.other, lang: p.lang }))) location.href = '/'; else copy(full, own, 'Too big, copied instead'); });
  tool.replaceChildren(c, p.burn || p.locked ? '' : el('a', { class: 'btn', href: `/raw/${ID}`, text: 'Raw' }), down, p.burn ? '' : btn('QR code', qr), own, p.other ? '' : w);
  const code = () => colored(p.text, p.lang);
  if (p.other) { const s = matchMedia('(max-width: 900px)').matches ? 1 : 0; tabs([['Side by side', () => compare(p.text, p.other, true)], ['One column', () => compare(p.text, p.other, false)]], s); }
  else if (p.lang === 'log') tabs([['Explained', () => logView(p.text)], ['Full text', () => codeView(plain(p.text))]]);
  else if (p.lang === 'json') { let v; try { v = JSON.parse(p.text); } catch { /* show as it is */ } const nice = v !== undefined && !p.text.trim().includes('\n') ? JSON.stringify(v, null, 2) : p.text; const c2 = () => colored(nice, 'json'); tabs(v !== undefined && typeof v === 'object' && v ? [['Tree', () => tree(v)], ['Code', c2]] : [['Code', c2]], /^#L\d/.test(location.hash) && v ? 1 : 0); }
  else if (p.lang === 'markdown') tabs([['Page', () => page(p.text)], ['Code', code]], /^#L\d/.test(location.hash) ? 1 : 0);
  else tabs([['Code', code]]);
}
async function qr() {
  const d = $('qr'); await lib('qrcode'); const q = globalThis.qrcode(0, 'M'); q.addData(LINK); q.make(); const n = q.getModuleCount(), s = 8, c = $('qrpic'), g = c.getContext('2d'); c.width = c.height = (n + 8) * s; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * s, (y + 4) * s, s, s); d.showModal();
}
/** The bar that only the maker sees. */
function maker(fresh) {
  const m = mine.get(ID); if (!m) return; const b = $('maker'), c = btn('Copy link', () => copy(LINK, c), 'btn main');
  const del = btn('Delete', null, 'btn'); twice(del, 'Tap again to delete', async () => { try { await call(`/${ID}`, 'DELETE', null, m.key); mine.drop(ID); gone('Your paste is deleted', 'The link does not work any more.'); } catch (e) { if (e.status === 404) { mine.drop(ID); gone(); } else $('makersay').textContent = e.message; } });
  const key = btn('Copy edit link', () => copy(`${location.origin}/edit/${ID}#${m.key}`, key, 'Copied, keep it private'));
  b.replaceChildren(el('div', {}, el('b', { text: fresh ? 'Chipak gaya! Your link is ready.' : 'You made this paste' }), el('code', { text: LINK.replace(/^https?:\/\//, '') })), el('div', { class: 'acts' }, c, p?.burn || m.burn ? '' : el('a', { class: 'btn', href: `/edit/${ID}`, text: 'Change' }), p?.burn || m.burn ? btn('QR code', qr) : key, del), el('p', { id: 'makersay', role: 'status', text: m.burn && fresh ? 'Send the link now. Do not open the paste here, or it will be deleted.' : '' })); b.hidden = false; b.classList.toggle('fresh', fresh);
}
function gone(h = 'This poster is gone', t = 'It was deleted, or its time ran out.') { document.title = 'Gone | Chipka Do'; main.hidden = true; $('maker').hidden = true; $('foot').hidden = true; $('gate').hidden = false; $('gate').replaceChildren(el('h1', { text: h }), el('p', { text: t }), el('a', { class: 'btn main', href: '/', text: 'Make a new paste' })); }
function gate(a) {
  const g = $('gate'), err = el('p', { class: 'bad', role: 'alert' }), i = a.locked ? el('input', { type: 'password', id: 'pw', autocomplete: 'off', maxlength: '200' }) : null, go = el('button', { class: 'btn main', type: 'submit', text: a.burn ? 'Open it now' : 'Open' });
  const f = el('form', {}, i ? el('label', { for: 'pw', text: 'Password' }) : null, i, err, go);
  f.addEventListener('submit', async (e) => { e.preventDefault(); go.disabled = true; err.textContent = ''; try { p = await call(`/${ID}/open`, 'POST', { password: i?.value || '' }); if (p.burn) { mine.drop(ID); $('maker').hidden = true; $('burnt').hidden = false; $('foot').hidden = true; } show(); } catch (x) { if (x.status === 404) gone('This poster is gone', x.message); else { err.textContent = x.message; go.disabled = false; i?.select(); } } });
  g.replaceChildren(el('h1', { text: a.burn ? 'This paste can be read once' : 'This paste has a password' }), el('p', { text: a.burn ? 'When you open it, it is deleted from the server for everyone. Copy what you need before you leave.' : 'Ask the person who sent you the link.' }), f); g.hidden = false; i?.focus();
}
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
$('report').addEventListener('click', () => { $('why').value = ''; $('reportsay').textContent = ''; $('sendreport').disabled = false; $('reportbox').showModal(); });
$('sendreport').addEventListener('click', async () => { $('sendreport').disabled = true; try { await call(`/${ID}/report`, 'POST', { reason: $('why').value }); $('reportsay').textContent = 'Thank you. The owner will look at it.'; } catch (e) { $('reportsay').textContent = e.message; $('sendreport').disabled = false; } });
try { const fresh = pass.take('chipka-new') === ID, a = await call(`/${ID}`); if (a.locked || a.burn) gate(a); else { p = a; show(); } maker(fresh); } catch (e) { if (e.status === 404) gone(); else gone('Could not open this paste', e.message); }
