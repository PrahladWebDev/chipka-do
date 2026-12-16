export const $ = (id) => document.getElementById(id);
/** Builds an element. Text always goes in as text, never as HTML. */
export const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'click') e.addEventListener('click', v); else e.setAttribute(k, v === true ? '' : v); } e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
export const btn = (text, click, cls = 'btn') => el('button', { type: 'button', class: cls, text, click });
export const keep = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode or full */ } } };
export const pass = { take: (k) => { try { const v = sessionStorage.getItem(k); sessionStorage.removeItem(k); return v; } catch { return null; } }, put: (k, v) => { try { sessionStorage.setItem(k, v); return true; } catch { return false; } } };
export async function copy(text, b, done = 'Copied') {
  const was = b.dataset.was ||= b.textContent; let ok = true;
  try { await navigator.clipboard.writeText(text); } catch { const t = el('textarea', { readonly: true }); t.value = text; (document.querySelector('dialog[open]') || document.body).append(t); t.select(); ok = document.execCommand('copy'); t.remove(); }
  b.textContent = ok ? done : 'Could not copy'; clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = was; }, 1600);
}
export async function call(path, method = 'GET', body, key) {
  let r; try { r = await fetch(`/api/pastes${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'X-Edit-Key': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch { throw new Error('You seem to be offline. Check your connection and try again.'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.hint || 'Something went wrong. Try again in a minute.'), { status: r.status, code: d.error }); return d;
}
/** Loads a library only when a page needs it. */
const loaded = {}; export const lib = (name) => loaded[name] ||= new Promise((ok, no) => { const s = el('script', { src: `/vendor/${name}.js` }); s.onload = ok; s.onerror = () => { delete loaded[name]; no(new Error('Could not load a part of this page. Reload and try again.')); }; document.head.append(s); });

/** Pastes made in this browser, with their edit keys. Never sent anywhere. */
export const mine = {
  all() { let l = []; try { l = JSON.parse(keep.get('chipka-mine')) || []; } catch { /* start again */ } return (Array.isArray(l) ? l : []).filter((p) => typeof p?.id === 'string' && p.until > Date.now()); },
  get(id) { return this.all().find((p) => p.id === id); },
  add(p) { keep.set('chipka-mine', JSON.stringify([p, ...this.all().filter((x) => x.id !== p.id)].slice(0, 200))); },
  drop(id) { keep.set('chipka-mine', JSON.stringify(this.all().filter((p) => p.id !== id))); }
};
export function left(until) { const m = Math.max(1, Math.round((until - Date.now()) / 60_000)); const one = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`; return m < 60 ? one(m, 'minute') : m < 2880 ? one(Math.round(m / 60), 'hour') : one(Math.round(m / 1440), 'day'); }
export const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
/** First tap asks, second tap does it. */
export const twice = (b, ask, run) => b.addEventListener('click', () => { if (b.dataset.sure) { delete b.dataset.sure; run(); return; } const was = b.textContent; b.dataset.sure = '1'; b.textContent = ask; setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = was; } }, 3500); });

const t = $('theme');
if (t) { const name = () => { t.textContent = document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark'; t.setAttribute('aria-label', `Switch to ${t.textContent.toLowerCase()} theme`); }; name(); t.addEventListener('click', () => { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; keep.set('chipka-theme', n); name(); }); }
for (const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click', () => copy($(b.dataset.copy).textContent, b));
