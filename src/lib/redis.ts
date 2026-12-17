import { getCfEnv } from "./cloudflare";

interface MemoryEntry {
  value: string;
  expiresAt?: number;
}

class InMemoryRedis {
  private store = new Map<string, MemoryEntry>();

  private isExpired(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return true;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return true;
    }
    return false;
  }

  async get(key: string): Promise<string | null> {
    const cf = await getCfEnv();
    if (cf?.SESSION_KV) {
      return cf.SESSION_KV.get(key);
    }
    if (this.isExpired(key)) return null;
    return this.store.get(key)?.value ?? null;
  }

  async set(key: string, value: string, mode?: string, ttlSeconds?: number): Promise<"OK"> {
    const cf = await getCfEnv();
    if (cf?.SESSION_KV) {
      await cf.SESSION_KV.put(key, value, ttlSeconds ? { expirationTtl: Math.max(60, ttlSeconds) } : undefined);
      return "OK";
    }
    const expiresAt = mode === "EX" && ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined;
    this.store.set(key, { value, expiresAt });
    return "OK";
  }

  async del(key: string): Promise<number> {
    const cf = await getCfEnv();
    if (cf?.SESSION_KV) {
      await cf.SESSION_KV.delete(key);
      return 1;
    }
    return this.store.delete(key) ? 1 : 0;
  }

  async incr(key: string): Promise<number> {
    const current = await this.get(key);
    const next = (current ? parseInt(current, 10) : 0) + 1;
    await this.set(key, String(next));
    return next;
  }

  async expire(key: string, ttlSeconds: number): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + ttlSeconds * 1000;
    return 1;
  }

  async keys(pattern: string): Promise<string[]> {
    const cf = await getCfEnv();
    if (cf?.SESSION_KV) {
      const prefix = pattern.replace(/\*$/, "");
      const res = await cf.SESSION_KV.list({ prefix });
      return res.keys.map((k) => k.name);
    }
    const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
    const result: string[] = [];
    for (const k of this.store.keys()) {
      if (!this.isExpired(k) && regex.test(k)) result.push(k);
    }
    return result;
  }
}

const globalForRedis = globalThis as unknown as {
  redisClient: InMemoryRedis | undefined;
};

export function getRedis(): InMemoryRedis {
  if (!globalForRedis.redisClient) {
    globalForRedis.redisClient = new InMemoryRedis();
  }
  return globalForRedis.redisClient;
}

export const redis = getRedis();
