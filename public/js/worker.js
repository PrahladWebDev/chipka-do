// Colouring and comparing run here, away from the page, so a huge paste cannot freeze it.
const HL = { html: 'xml', text: null, log: null, auto: 'auto' }, GUESS = ['javascript', 'typescript', 'python', 'java', 'php', 'xml', 'css', 'scss', 'sql', 'bash', 'yaml', 'c', 'cpp', 'csharp', 'go', 'rust', 'kotlin', 'swift', 'ruby', 'ini'];
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Cuts highlighted HTML into lines, closing and reopening the colour tags at each break. */
function split(html) {
  const out = [], open = []; let row = '';
  for (const part of html.split(/(<span[^>]*>|<\/span>|\n)/)) {
    if (part === '\n') { out.push(row + '</span>'.repeat(open.length)); row = open.join(''); } else { if (part.startsWith('<span')) open.push(part); else if (part === '</span>') open.pop(); row += part; }
  }
  out.push(row); return out;
}
onmessage = ({ data }) => {
  if (data.job === 'color') {
    let lang = data.lang, name = lang in HL ? HL[lang] : lang;
    if (name && name !== null) importScripts('/vendor/highlight.js');
    if (name === 'auto') { const g = hljs.highlightAuto(data.text.slice(0, 6000), GUESS); name = g.relevance >= 5 ? g.language : null; lang = name === 'xml' ? 'html' : name || 'text'; }
    postMessage({ lang, lines: name && hljs.getLanguage(name) ? split(hljs.highlight(data.text, { language: name, ignoreIllegals: true }).value) : data.text.split('\n').map(escape) });
  } else {
    importScripts('/vendor/diff.js');
    const lines = (s) => { const a = s.split('\n'); if (a.at(-1) === '') a.pop(); return a; }, same = (s) => (s.endsWith('\n') || !s ? s : `${s}\n`);
    const parts = Diff.diffLines(same(data.a), same(data.b), { timeout: 4000 }); if (!parts) { postMessage({ rows: null }); return; }
    const rows = []; let words = 400;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], l = lines(p.value);
      if (!p.added && !p.removed) { for (const t of l) rows.push({ t }); continue; }
      const next = parts[i + 1], pair = next && p.removed && next.added ? lines(next.value) : null, del = p.removed ? l : [], add = p.added ? l : pair || []; if (pair) i++;
      const marks = [];
      for (let k = 0; k < Math.min(del.length, add.length) && words > 0; k++) if (del[k].length + add[k].length < 1200) { words--; const w = Diff.diffWordsWithSpace(del[k], add[k]), kept = w.filter((x) => !x.added && !x.removed).reduce((s, x) => s + x.value.trim().length, 0); if (kept * 3 > Math.min(del[k].length, add[k].length)) marks[k] = w.map((x) => [x.value, x.added ? 1 : x.removed ? -1 : 0]); }
      rows.push({ del, add, marks });
    }
    postMessage({ rows });
  }
};
