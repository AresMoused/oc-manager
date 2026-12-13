/**
 * Event pool storage — R2 when configured, else local data.
 * Fantasy worldline keeps legacy aresria/event-pool.json.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  EVENT_POOL_DEFAULT,
  normalizeEventPool,
  type EventPoolConfig,
} from "@/lib/aresriaEventPool";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import {
  resolveGachaStorageScope,
  scopeLocalFile,
  scopeR2Key,
} from "@/lib/aresriaStorageScope";

async function writeLocal(fp: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = fp + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tmp, fp);
}

async function readLocal(fp: string): Promise<EventPoolConfig | null> {
  try {
    return normalizeEventPool(JSON.parse(await fs.readFile(fp, "utf8")));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

export async function readAresriaEventPool(
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<EventPoolConfig> {
  const scope = resolveGachaStorageScope(worldId);
  const r2Key = scopeR2Key(scope, "event-pool.json");
  const local = scopeLocalFile(scope, "event-pool.json");
  if (isR2Configured()) {
    const remote = await r2GetJson<EventPoolConfig>(r2Key);
    if (remote) return normalizeEventPool(remote);
    const seed = { ...EVENT_POOL_DEFAULT, updatedAt: new Date().toISOString() };
    await r2PutJson(r2Key, seed);
    return normalizeEventPool(seed);
  }
  const existing = await readLocal(local);
  if (existing) return existing;
  const seed = { ...EVENT_POOL_DEFAULT, updatedAt: new Date().toISOString() };
  await writeLocal(local, seed);
  return normalizeEventPool(seed);
}

export async function writeAresriaEventPool(
  cfg: EventPoolConfig,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<EventPoolConfig> {
  const scope = resolveGachaStorageScope(worldId);
  const next = normalizeEventPool({
    ...cfg,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) await r2PutJson(scopeR2Key(scope, "event-pool.json"), next);
  else await writeLocal(scopeLocalFile(scope, "event-pool.json"), next);
  return next;
}

export async function writeAresriaEventPoolIfRevision(
  expectedRevision: number,
  next: EventPoolConfig,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<EventPoolConfig | null> {
  const current = await readAresriaEventPool(worldId);
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeAresriaEventPool(
    { ...next, revision: (current.revision || 0) + 1 },
    worldId
  );
}

export const ARESRIA_EVENT_POOL_R2_KEY = "aresria/event-pool.json";
