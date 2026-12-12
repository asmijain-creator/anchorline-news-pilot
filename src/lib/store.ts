// Tiny JSON key-value store: Upstash Redis in production, a local file in development.
import { Redis } from "@upstash/redis";
import { promises as fs } from "fs";
import path from "path";

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;
const PREFIX = "anchorline:";
const FILE = path.join(process.cwd(), ".data", "store.json");

async function readFile(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return {};
  }
}

async function writeFile(data: Record<string, unknown>) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(data, null, 2));
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  if (redis) {
    const v = await redis.get<T>(PREFIX + key);
    return v === null || v === undefined ? fallback : v;
  }
  const data = await readFile();
  return (key in data ? (data[key] as T) : fallback);
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  if (redis) {
    await redis.set(PREFIX + key, value);
    return;
  }
  const data = await readFile();
  data[key] = value;
  await writeFile(data);
}

/** Returns true if the lock was acquired. */
export async function acquireLock(name: string, ttlSeconds: number): Promise<boolean> {
  if (redis) {
    const r = await redis.set(PREFIX + "lock:" + name, Date.now(), { nx: true, ex: ttlSeconds });
    return r === "OK";
  }
  const data = await readFile();
  const k = "lock:" + name;
  const held = data[k] as number | undefined;
  if (held && Date.now() - held < ttlSeconds * 1000) return false;
  data[k] = Date.now();
  await writeFile(data);
  return true;
}

export async function releaseLock(name: string): Promise<void> {
  if (redis) {
    await redis.del(PREFIX + "lock:" + name);
    return;
  }
  const data = await readFile();
  delete data["lock:" + name];
  await writeFile(data);
}

export const usingRedis = Boolean(redis);
