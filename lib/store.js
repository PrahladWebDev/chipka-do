import Redis from 'ioredis';
// A record is { id, expires, owner, ...everything the paste needs }. "size" counts against one shared limit.
// When the store is full, new pastes are refused. Old ones are never thrown away early.

export class MemoryStore {
  constructor(o) { this.o = o; this.m = new Map(); this.bytes = 0; this.blocks = new Map(); this.list = []; this.salt = 'memory-only'; }
  async ready() { return this; }
  async put(rec, isNew) {
    const json = JSON.stringify(rec), old = this.m.get(rec.id), size = json.length;
    if (isNew === !!old) return isNew ? 'taken' : 'gone';
    if (this.bytes + size - (old?.size || 0) > this.o.maxStoreBytes) return 'full';
    this.bytes += size - (old?.size || 0); this.m.set(rec.id, { json, size, expires: rec.expires }); return 'ok';
  }
  async get(id) { const r = this.m.get(id); if (!r) return null; if (r.expires <= Date.now()) { await this.drop(id); return null; } return JSON.parse(r.json); }
  /** True only for the one caller that really removed it. */
  async drop(id) { const r = this.m.get(id); if (!r) return false; this.m.delete(id); this.bytes -= r.size; return true; }
  async sweep() { for (const [id, r] of this.m) if (r.expires <= Date.now()) await this.drop(id); }
  async stats() { return { pastes: this.m.size, bytes: this.bytes, blocked: [...this.blocks.keys()] }; }
  async report(r) { this.list.unshift(r); this.list.length = Math.min(this.list.length, 500); }
  async reports() { return this.list; }
  async clearReports() { this.list = []; }
  async block(owner) { this.blocks.set(owner, 1); }
  async unblock(owner) { this.blocks.delete(owner); }
  async isBlocked(owner) { return this.blocks.has(owner); }
  async close() {}
}

const P = 'chipka:', K = [`${P}size`, `${P}expiry`, `${P}bytes`];
// Redis runs each script in one go, so the size count stays right when many requests arrive together.
const PUT = `local old = redis.call('HGET', KEYS[2], ARGV[1]); local alive = redis.call('EXISTS', KEYS[1]) == 1
if ARGV[5] == '1' and (alive or old) then return 'taken' end
if ARGV[5] == '0' and not alive then return 'gone' end
local grow = tonumber(ARGV[3]) - tonumber(old or '0')
if tonumber(redis.call('GET', KEYS[4]) or '0') + grow > tonumber(ARGV[6]) then return 'full' end
redis.call('SET', KEYS[1], ARGV[2], 'PXAT', ARGV[4]); redis.call('HSET', KEYS[2], ARGV[1], ARGV[3]); redis.call('ZADD', KEYS[3], ARGV[4], ARGV[1]); redis.call('INCRBY', KEYS[4], grow); return 'ok'`;
const DROP = `local old = redis.call('HGET', KEYS[2], ARGV[1]); if old then redis.call('HDEL', KEYS[2], ARGV[1]); redis.call('DECRBY', KEYS[4], old) end
redis.call('ZREM', KEYS[3], ARGV[1]); return redis.call('DEL', KEYS[1])`;

export class RedisStore {
  constructor(o, client) { this.o = o; this.r = client || new Redis({ ...o.redis, maxRetriesPerRequest: 2, connectTimeout: 5000, protocol: 2 }); this.own = !client; this.r.on('error', (e) => { if (Date.now() - (this.said || 0) > 30_000) { this.said = Date.now(); console.error('redis:', e.message); } }); }
  async ready() { await this.r.ping(); await this.r.set(`${P}salt`, (await import('node:crypto')).randomBytes(32).toString('hex'), 'NX'); this.salt = await this.r.get(`${P}salt`); return this; }
  async put(rec, isNew) { const json = JSON.stringify(rec); return this.r.eval(PUT, 4, `${P}p:${rec.id}`, ...K, rec.id, json, json.length, rec.expires, isNew ? '1' : '0', this.o.maxStoreBytes); }
  async get(id) { const j = await this.r.get(`${P}p:${id}`); return j ? JSON.parse(j) : null; }
  async drop(id) { return (await this.r.eval(DROP, 4, `${P}p:${id}`, ...K, id)) === 1; }
  async sweep() { const old = await this.r.zrangebyscore(K[1], 0, Date.now() - 1000, 'LIMIT', 0, 500); for (const id of old) await this.drop(id); }
  async stats() { return { pastes: await this.r.zcard(K[1]), bytes: Number(await this.r.get(K[2])) || 0, blocked: (await this.r.keys(`${P}block:*`)).map((k) => k.slice(P.length + 6)) }; }
  async report(r) { await this.r.multi().lpush(`${P}reports`, JSON.stringify(r)).ltrim(`${P}reports`, 0, 499).exec(); }
  async reports() { return (await this.r.lrange(`${P}reports`, 0, -1)).map((x) => JSON.parse(x)); }
  async clearReports() { await this.r.del(`${P}reports`); }
  async block(owner) { await this.r.set(`${P}block:${owner}`, '1', 'EX', 30 * 86400); }
  async unblock(owner) { await this.r.del(`${P}block:${owner}`); }
  async isBlocked(owner) { return (await this.r.exists(`${P}block:${owner}`)) === 1; }
  async close() { if (this.own) await this.r.quit().catch(() => {}); }
}
