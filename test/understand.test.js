import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSecrets, hideSecrets, mask } from '../public/js/secrets.js';
import { detectKind, readLog } from '../public/js/understand.js';
// The fake keys are put together from parts, so GitHub does not mistake this file for a leak.
const j = (...p) => p.join(''), r = (n, c = 'aB3d') => c.repeat(Math.ceil(n / c.length)).slice(0, n);

test('finds secrets', () => {
  const yes = { 'AWS key': j('AK', 'IA', r(16, 'ABCD2345')), 'GitHub token': j('gh', 'p_', r(36)), 'Slack token': j('xo', 'xb-', r(30)), 'Stripe key': j('sk', '_live_', r(24)), 'Razorpay key': j('rzp', '_live_', r(14)), 'Google key': j('AI', 'za', r(35)), 'AI key': j('sk', '-proj-', r(40)), 'npm token': j('np', 'm_', r(36)), 'login token': j('ey', 'J', r(20), '.', r(30), '.', r(20)), 'PAN number': 'ABCPE1234F', 'card number': '4111 1111 1111 1111', email: 'ravi.kumar@gmail.com', 'phone number': '+91 98765 43210', 'UPI ID': 'ravi@okhdfcbank', 'private key': j('-----BEGIN ', 'RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----') };
  for (const [type, v] of Object.entries(yes)) { const f = findSecrets(`before ${v} after`); assert.equal(f.length, 1, type); assert.equal(f[0].type, type); assert.equal(f[0].value, v); }
  for (const s of ['DB_PASSWORD=hunter22x', "password: 'hunter22x'", '{"password":"hunter22x"}', 'mongodb://root:hunter22x@db:27017/x', 'redis://:hunter22x@h', 'JWT_SECRET = "hunter22x"', 'api_key: hunter22x', 'mysql --password hunter22x', 'Authorization: Bearer hunter22x.abc.def', 'X-Api-Key: hunter22x', 'Cookie: sid=hunter22x', 'https://a.co/?token=hunter22x&a=1', 'const dbPassword = "hunter22x";']) assert.doesNotMatch(hideSecrets(s), /hunter22x/, s);
});
test('leaves ordinary code alone', () => {
  for (const s of ['password: string;', 'const token = newToken;', 'const password = req.body.password;', 'secret = getSecret()', 'max_tokens: 4096', 'DB_PASSWORD=${DB_PASSWORD}', 'password = process.env.PASS', 'express@4.18.2', 'git@github.com:a/b.git', 'logo@2x.png', 'at 1734343434 ms', 'passwordError: "Your password is too short today"', 'password: ""', 'user.password === other.password', 'http://localhost:3000/a@b', '2026-12-16 14:20:01', '10.0.0.12:27017', 'version 1.2.3-beta.4', 'id 507f1f77bcf86cd799439011']) assert.deepEqual(findSecrets(s), [], s);
});
test('hiding is steady', () => {
  const s = 'a@b.co c@d.co a@b.co'; assert.equal(hideSecrets(s), '[hidden email 1] [hidden email 2] [hidden email 1]'); assert.deepEqual(findSecrets(hideSecrets(`password=hunter22x\ntoken: "abcdef123456"\nCookie: a=1234\n${s}`)), []); assert.doesNotMatch(mask('hunter22x'), /unter/);
});
test('nasty pastes stay fast', () => {
  for (const c of ['a', 'a@', 'eyJ', 'password=', '9876 ', ' ', '\n', 'ab://', 'a-', 'api_', '-----BEGIN PRIVATE KEY-----', '    at x\n', 'Error', 'a::', '\nCookie:', 'password="', '{', '|', '[](', '+1 ', '<?', '#']) { const t = performance.now(), s = c.repeat(5e5 / c.length); findSecrets(s); detectKind(s); readLog(s); assert.ok(performance.now() - t < 1500, `${JSON.stringify(c)} ${performance.now() - t}`); }
});
test('knows what a paste is', () => {
  const k = { json: '{"a":1}', log: 'TypeError: x\n    at a (b.js:1:2)\n    at c (d.js:3:4)', markdown: '# Hi\n\n- one\n- two\n\n[a](b)', diff: 'diff --git a/x b/x\n', ini: 'A=1\nB_C=2\n# x', dockerfile: 'FROM node:22\nRUN npm ci\n', nginx: 'server {\n  listen 80;\n}', html: '<template>\n<p>\n</template>', javascript: 'const a = 1;\nconst b = 2;', typescript: 'interface A {\n  b: string\n}\nconst a: A = x', python: 'def a(x):\n  return 1', sql: 'SELECT a\nFROM b' };
  for (const [want, s] of Object.entries(k)) assert.equal(detectKind(s), want); for (const s of ['', 'hello', '{a:1}', 'let us meet at 5']) assert.equal(detectKind(s), null, s);
});
test('finds the main error', () => {
  const node = '2026-01-01 10:00:00 INFO up\n2026-01-01 10:00:00 INFO up\n2026-01-01 10:00:00 INFO up\nTypeError: bad thing\n    at Layer.handle (/a/node_modules/express/l.js:1:1)\n    at b (/a/node_modules/express/l.js:1:1)\n    at c (/a/node_modules/express/l.js:1:1)\n    at mine (/a/src/x.js:42:7)'; let l = readLog(node); assert.equal(l.main, 3); assert.deepEqual(l.own, { line: 7, file: '/a/src/x.js', at: 42 }); assert.deepEqual(l.folds, [{ from: 0, to: 2, kind: 'ordinary lines' }, { from: 4, to: 6, kind: 'library lines' }]);
  const py = 'Traceback (most recent call last):\n  File "/app/main.py", line 10, in <module>\n    run()\n  File "/usr/lib/python3/site-packages/x.py", line 5, in run\n    boom()\nValueError: wrong number'; l = readLog(py); assert.equal(l.main, 5); assert.deepEqual(l.own, { line: 1, file: '/app/main.py', at: 10 });
  const java = 'Exception in thread "main" java.lang.RuntimeException: outer\n\tat com.me.App.main(App.java:9)\nCaused by: java.lang.NullPointerException: inner\n\tat com.me.Dao.get(Dao.java:33)\n\tat java.base/java.lang.Thread.run(Thread.java:1)'; l = readLog(java); assert.equal(l.main, 2); assert.deepEqual(l.own, { line: 3, file: 'Dao.java', at: 33 });
  assert.equal(readLog('all fine\nnothing here').main, -1);
});
