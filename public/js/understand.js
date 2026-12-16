// Works out what a paste is, and finds the important part of an error log. No page code here, so it can be tested alone.
const ERROR = /(?:^|[\s:[(])((?:[A-Za-z_$][\w$]*[.:\\]{0,2}){0,12}[A-Za-z_$]*(?:Error|Exception|Failure|Panic)\b|Uncaught|Unhandled|FATAL|panic:|error(?:\[\w+\])?:|ERR!|CRITICAL|Segmentation fault)/;
const NODE = /^\s{1,20}at\s\S/, PY = /^\s{2,20}File "[^"\n]{1,400}", line \d+/, DOT = /^\s{1,20}at\s[\w.$<>`]+\(/, PHP = /^\s{0,10}#\d{1,4}\s/, GO = /^\t\S{1,400}\.go:\d+/, RUBY = /^\s{0,20}(?:from\s)?\S{1,300}\.rb:\d+:in /;
const isFrame = (l) => NODE.test(l) || PY.test(l) || DOT.test(l) || PHP.test(l) || GO.test(l) || RUBY.test(l);
const LIBRARY = /node_modules|node:|\(internal\/|internal\/(?:modules|process|timers)|<anonymous>|site-packages|dist-packages|lib\/python\d|\/vendor\/|\\vendor\\|\/usr\/(?:local\/)?(?:lib|go)|\bat (?:java|javax|jakarta|sun|jdk|com\.sun|org\.(?:springframework|apache|hibernate|junit|eclipse))\.|\bat (?:System|Microsoft)\.|\/gems\/|webpack-internal|\/rustc\//;
const STAMP = /^\s*(?:\[?\d{4}-\d\d-\d\d[T ]\d\d:\d\d|\[?\d\d:\d\d:\d\d|\w{3}\s{1,2}\d{1,2} \d\d:\d\d:\d\d|\[(?:info|warn|error|debug)\]|(?:INFO|WARN|WARNING|ERROR|DEBUG|TRACE)\b|npm (?:ERR!|WARN|error))/i;
const QUIET = /\b(?:INFO|DEBUG|TRACE|VERBOSE|NOTICE)\b|\[(?:info|debug)\]|"level":\s?"?(?:info|debug|20|30)\b/i;

export const LANGS = { text: 'Plain text', log: 'Error log', json: 'JSON', markdown: 'Markdown', javascript: 'JavaScript', typescript: 'TypeScript', html: 'HTML', css: 'CSS', python: 'Python', java: 'Java', php: 'PHP', sql: 'SQL', bash: 'Bash', yaml: 'YAML', c: 'C', cpp: 'C++', csharp: 'C#', go: 'Go', rust: 'Rust', kotlin: 'Kotlin', swift: 'Swift', ruby: 'Ruby', dockerfile: 'Dockerfile', nginx: 'Nginx', ini: 'INI or .env', diff: 'Diff', scss: 'SCSS', graphql: 'GraphQL', powershell: 'PowerShell' };
export const EXT = { text: 'txt', log: 'log', json: 'json', markdown: 'md', javascript: 'js', typescript: 'ts', html: 'html', css: 'css', python: 'py', java: 'java', php: 'php', sql: 'sql', bash: 'sh', yaml: 'yml', c: 'c', cpp: 'cpp', csharp: 'cs', go: 'go', rust: 'rs', kotlin: 'kt', swift: 'swift', ruby: 'rb', dockerfile: 'dockerfile', nginx: 'conf', ini: 'ini', diff: 'diff', scss: 'scss', graphql: 'graphql', powershell: 'ps1' };

/** The kinds we can be sure about. Returns null for code, which the highlighter guesses better. */
export function detectKind(text) {
  const t = text.trim(); if (!t) return null;
  if (/^[[{]/.test(t) && /[\]}]$/.test(t)) { try { JSON.parse(t); return 'json'; } catch { /* not JSON */ } }
  const lines = t.split('\n', 400), n = lines.length;
  if (/^(?:diff --git |Index: |--- \S.*\n\+\+\+ )/.test(t)) return 'diff';
  const frames = lines.filter(isFrame).length, stamps = lines.filter((l) => STAMP.test(l)).length;
  if ((frames >= 2 && lines.some((l) => ERROR.test(l))) || (n >= 2 && stamps / n > 0.4) || /^(?:Traceback \(most recent call last\)|Exception in thread|npm (?:ERR!|error))/m.test(t)) return 'log';
  if (/^<\?php/.test(t)) return 'php'; if (/^<(?:!doctype html|html)\b/i.test(t)) return 'html'; if (/^#!.*\b(?:ba|z)?sh\b/.test(t)) return 'bash'; if (/^#!.*python/.test(t)) return 'python';
  if (/^FROM \S+/m.test(t) && /^(?:RUN|COPY|CMD|WORKDIR|ENTRYPOINT) /m.test(t)) return 'dockerfile';
  if (/\b(?:server|location [^{\n]{1,80}) \{/.test(t) && /\b(?:listen|proxy_pass|server_name|root) [^;\n]{1,200};/.test(t)) return 'nginx';
  const filled = lines.filter((l) => l.trim() && !/^\s*[#;]/.test(l)); if (filled.length && filled.every((l) => /^\s*(?:export\s+)?[A-Z][A-Z0-9_]{0,60}=/.test(l))) return 'ini';
  const md = [/^#{1,6} \S/m, /^\s*[-*] \S/m, /^```/m, /\[[^\]\n]{1,200}\]\([^)\n]{1,400}\)/, /\*\*[^*\n]{1,200}\*\*/, /^\|.{1,400}\|\s*$/m, /^> \S/m].filter((r) => r.test(t)).length;
  if (md >= 2 && /^#{1,6} \S|^```|\]\(/m.test(t) && !/^\s*(?:import|const|function|def|class|#include)\b/m.test(t.replace(/```[\s\S]*?(?:```|$)/g, ''))) return 'markdown';
  // Common languages with clear signs, because the highlighter mixes them up in short pastes.
  if (/^\s*<template\b|^\s*<script\b/m.test(t) && /<\/(?:template|script)>/.test(t)) return 'html';
  if (/^\s{0,40}(?:async )?def \w{1,80}\(.{0,300}\).{0,80}:\s*$|^from [\w.]{1,80} import |^if __name__ ==/m.test(t)) return 'python';
  if (/^\s{0,40}(?:(?:export |declare )*(?:const|let|var) [\w$]{1,80}(?::.{1,80})? = |import .{1,200} from ['"]|import ['"]|export (?:default|const|function)\b)|\bconsole\.log\(|\brequire\(['"]/m.test(t)) return /^\s{0,40}(?:export )?(?:interface|type|enum) \w+|[\w)\]]\??: (?:string|number|boolean|void|any|unknown)\b/m.test(t) ? 'typescript' : 'javascript';
  if (/^\s{0,20}(?:SELECT\s[\s\S]{1,600}?\sFROM\s|INSERT INTO\s|CREATE TABLE\s|ALTER TABLE\s|UPDATE \S{1,80}\s+SET\s|DELETE FROM\s)/im.test(t.slice(0, 5000))) return 'sql';
  return null;
}

/** Reads a log: the main error, the first line of the writer's own code, and the parts worth folding. Line numbers start at 0. */
export function readLog(text) {
  const lines = text.split('\n'), n = lines.length, frame = lines.map(isFrame); let main = -1, best = 0;
  for (let i = 0; i < n; i++) {
    const l = lines[i]; if (frame[i] || l.length > 4000 || !ERROR.test(l) || QUIET.test(l)) continue;
    const near = [1, 2, 3].some((k) => frame[i + k]);
    let score = 2 + (near ? 4 : 0) + (/(?:Error|Exception)\b[^:\n]{0,40}: \S/.test(l) ? 2 : 0) + (/FATAL|CRITICAL|panic:|Uncaught|Unhandled/.test(l) ? 1 : 0);
    if (/^\s*Caused by:/.test(l)) score += 4;                                                    // Java: the last cause is the real one
    if (/^\S*(?:Error|Exception)\b/.test(l) && [1, 2, 3].some((k) => PY.test(lines[i - k] || ''))) score += 5;   // Python: the error is under its frames
    if (/warn|deprecat/i.test(l)) score -= 3;
    if (score > best || (score === best && /^\s*Caused by:/.test(l))) { best = score; main = i; }
  }
  let own = null;
  if (main >= 0) {
    const order = []; for (let i = main + 1; i < Math.min(n, main + 80) && (frame[i] || i < main + 6 || frame[i - 1]); i++) if (frame[i]) order.push(i);
    if (!order.length) for (let i = main - 1; i >= Math.max(0, main - 80); i--) { if (PY.test(lines[i])) order.push(i); else if (/^Traceback/.test(lines[i])) break; }
    for (const i of order) {
      if (LIBRARY.test(lines[i])) continue;
      const m = lines[i].match(/File "([^"]{1,400})", line (\d+)/) || lines[i].match(/([^\s()"]{1,400}?\.[A-Za-z]{1,5}):(?:line )?(\d+)/); if (m) { own = { line: i, file: m[1].replace(/^file:\/\//, ''), at: Number(m[2]) }; break; }
    }
  }
  const boring = lines.map((l, i) => (i === main || i === own?.line ? false : frame[i] ? LIBRARY.test(l) && 'library lines' : QUIET.test(l) && !ERROR.test(l) ? 'ordinary lines' : false));
  for (let i = 1; i < n; i++) if (boring[i - 1] === 'library lines' && !frame[i] && PY.test(lines[i - 1]) && /^\s{4}/.test(lines[i])) boring[i] = 'library lines';   // the code under a Python frame
  const folds = [];
  for (let i = 0; i < n;) { if (!boring[i]) { i++; continue; } let j = i; while (j < n && boring[j] === boring[i]) j++; if (j - i >= 3) folds.push({ from: i, to: j - 1, kind: boring[i] }); i = j; }
  return { main, own, folds };
}
