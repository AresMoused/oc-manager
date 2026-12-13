/**
 * Aresria event pool storage — R2 when configured, else local data/aresria.
 * Key: aresria/event-pool.json
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  EVENT_POOL_DEFAULT,
  normalizeEventPool,
  type EventPoolConfig,
} from "@/lib/aresriaEventPool";

const R2_KEY = "aresria/event-pool.json";

function localPath(): string {
  return path.join(process.cwd(), "data", "aresria", "event-pool.json");
}

async function readLocal(): Promise<EventPoolConfig | null> {
  try {
    const raw = await fs.readFile(localPath(), "utf8");
    return normalizeEventPool(JSON.parse(raw));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

async function writeLocal(cfg: EventPoolConfig): Promise<void> {
  const p = localPath();
  await fs.mkdir(path.dirname(p), { recursive: true });
  const tmp = p + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(cfg, null, 2) + "\n", "utf8");
  await fs.rename(tmp, p);
}

export async function readAresriaEventPool(): Promise<EventPoolConfig> {
  if (isR2Configured()) {
    const remote = await r2GetJson<EventPoolConfig>(R2_KEY);
    if (remote) return normalizeEventPool(remote);
    const seed = { ...EVENT_POOL_DEFAULT, updatedAt: new Date().toISOString() };
    await r2PutJson(R2_KEY, seed);
    return normalizeEventPool(seed);
  }
  const local = await readLocal();
  if (local) return local;
  const seed = { ...EVENT_POOL_DEFAULT, updatedAt: new Date().toISOString() };
  await writeLocal(seed);
  return normalizeEventPool(seed);
}

export async function writeAresriaEventPool(cfg: EventPoolConfig): Promise<EventPoolConfig> {
  const next = normalizeEventPool({
    ...cfg,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) {
    await r2PutJson(R2_KEY, next);
  } else {
    await writeLocal(next);
  }
  return next;
}

export async function writeAresriaEventPoolIfRevision(
  expectedRevision: number,
  next: EventPoolConfig
): Promise<EventPoolConfig | null> {
  const current = await readAresriaEventPool();
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeAresriaEventPool({ ...next, revision: (current.revision || 0) + 1 });
}

export const ARESRIA_EVENT_POOL_R2_KEY = R2_KEY;
