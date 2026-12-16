// Owner tools, run on the server only. There is no admin page, so there is nothing to break into.
import { loadEnv, readConfig } from '../lib/config.js';
import { RedisStore } from '../lib/store.js';
import { Pastes, ID } from '../lib/pastes.js';
loadEnv();
const [cmd, a] = process.argv.slice(2), help = `Usage:
  npm run admin -- stats            how much is stored, and who is blocked
  npm run admin -- reports          pastes that visitors reported
  npm run admin -- clear-reports    empty that list
  npm run admin -- show <id>        read a paste (not possible if it has a password)
  npm run admin -- delete <id>      delete a paste
  npm run admin -- block <id>       delete a paste and stop its maker for 30 days
  npm run admin -- unblock <owner>`;
const config = readConfig(); if (!config.redis) { console.error('This works only with Redis. Set REDIS_HOST in .env.'); process.exit(1); }
const s = await new RedisStore(config).ready(), p = new Pastes(config, s), safe = (x) => String(x).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ');
const need = async () => { const r = ID.test(a || '') && (await s.get(a)); if (!r) console.log('No paste with that id.'); return r; };
if (cmd === 'stats') { const x = await s.stats(); console.log(`Pastes: ${x.pastes}\nSize: ${(x.bytes / 1048576).toFixed(2)} MB of ${config.maxStoreBytes / 1048576} MB\nBlocked: ${x.blocked.join(', ') || 'nobody'}`); }
else if (cmd === 'reports') { const l = await s.reports(); console.log(l.map((r) => `${new Date(r.at).toISOString()}  ${r.id}  ${safe(r.why) || '(no reason)'}`).join('\n') || 'No reports'); }
else if (cmd === 'clear-reports') { await s.clearReports(); console.log('Done'); }
else if (cmd === 'show') { if (await need()) { const d = await p.peek(a); console.log(safe(`id ${d.id}, ${d.lang}, until ${new Date(d.expiresAt).toISOString()}${d.burn ? ', one-time' : ''}${d.locked ? ', has a password' : ''}\n${d.title}\n\n${(d.text || '(hidden until opened)').slice(0, 5000)}`)); } }
else if (cmd === 'delete') { if (await need()) { await s.drop(a); console.log('Deleted'); } }
else if (cmd === 'block') { const r = await need(); if (r) { await s.block(r.owner); await s.drop(a); console.log(`Deleted, and blocked ${r.owner} for 30 days`); } }
else if (cmd === 'unblock' && a) { await s.unblock(a); console.log('Done'); }
else console.log(help);
await s.close();
