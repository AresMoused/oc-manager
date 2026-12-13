/**
 * Gacha public roster storage — R2 when configured, else local data.
 * Fantasy worldline keeps legacy aresria/roster.json + committed seed.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import { normalizeRoster, type AresriaRoster } from "@/lib/aresriaRoster";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import {
  resolveGachaStorageScope,
  scopeLocalFile,
  scopeR2Key,
} from "@/lib/aresriaStorageScope";

function seedPath(): string {
  return path.join(process.cwd(), "aresria", "seed", "roster.json");
}

async function readSeed(): Promise<AresriaRoster> {
  const raw = await fs.readFile(seedPath(), "utf8");
  return normalizeRoster(JSON.parse(raw));
}

async function readLocal(fp: string): Promise<AresriaRoster | null> {
  try {
    const raw = await fs.readFile(fp, "utf8");
    return normalizeRoster(JSON.parse(raw));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

async function writeLocal(fp: string, roster: AresriaRoster): Promise<void> {
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = fp + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(roster, null, 2) + "\n", "utf8");
  await fs.rename(tmp, fp);
}

export async function readAresriaRoster(
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<AresriaRoster> {
  const scope = resolveGachaStorageScope(worldId);
  const r2Key = scopeR2Key(scope, "roster.json");
  const local = scopeLocalFile(scope, "roster.json");
  if (isR2Configured()) {
    const remote = await r2GetJson<AresriaRoster>(r2Key);
    if (remote) return normalizeRoster(remote);
    if (scope.isLegacyAresria) {
      const seed = await readSeed();
      const next = { ...seed, revision: seed.revision || 0, updatedAt: new Date().toISOString() };
      await r2PutJson(r2Key, next);
      return normalizeRoster(next);
    }
    const empty = normalizeRoster({
      world: worldId,
      count: 0,
      revision: 0,
      rows: [],
      updatedAt: new Date().toISOString(),
    });
    await r2PutJson(r2Key, empty);
    return empty;
  }
  const existing = await readLocal(local);
  if (existing) return existing;
  if (scope.isLegacyAresria) {
    const seed = await readSeed();
    const next = { ...seed, updatedAt: new Date().toISOString() };
    await writeLocal(local, next);
    return normalizeRoster(next);
  }
  const empty = normalizeRoster({
    world: worldId,
    count: 0,
    revision: 0,
    rows: [],
    updatedAt: new Date().toISOString(),
  });
  await writeLocal(local, empty);
  return empty;
}

export async function writeAresriaRoster(
  roster: AresriaRoster,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<AresriaRoster> {
  const scope = resolveGachaStorageScope(worldId);
  const next = normalizeRoster({
    ...roster,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) await r2PutJson(scopeR2Key(scope, "roster.json"), next);
  else await writeLocal(scopeLocalFile(scope, "roster.json"), next);
  return next;
}

export async function writeAresriaRosterIfRevision(
  expectedRevision: number,
  next: AresriaRoster,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<AresriaRoster | null> {
  const current = await readAresriaRoster(worldId);
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeAresriaRoster(
    { ...next, revision: (current.revision || 0) + 1 },
    worldId
  );
}

export const ARESRIA_ROSTER_R2_KEY = "aresria/roster.json";
