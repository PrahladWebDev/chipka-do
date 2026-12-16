import { $, el, btn, call, copy, left, mine, twice } from './ui.js';
function draw() {
  const all = mine.all(); $('none').hidden = all.length > 0;
  $('list').replaceChildren(...all.map((m) => {
    const link = `${location.origin}/${m.id}`, c = btn('Copy link', () => copy(link, c), 'btn small'), d = btn('Delete', null, 'btn small'), err = el('span', { class: 'bad', role: 'alert' });
    twice(d, 'Tap again', async () => { try { await call(`/${m.id}`, 'DELETE', null, m.key); } catch (e) { if (e.status !== 404) { err.textContent = e.message; return; } } mine.drop(m.id); draw(); });
    return el('li', {}, el('div', {}, el('a', { href: `/${m.id}`, text: m.title || 'Untitled paste' }), el('p', { text: [`Deletes itself in ${left(m.until)}`, m.burn && 'one read only', m.locked && 'has a password'].filter(Boolean).join(', ') }), err), el('div', { class: 'acts' }, c, m.burn ? null : el('a', { class: 'btn small', href: `/edit/${m.id}`, text: 'Change' }), d));
  }));
}
draw(); window.addEventListener('pageshow', draw);
