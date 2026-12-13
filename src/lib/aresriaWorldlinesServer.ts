/**
 * Gacha worldline catalog storage + per-world data bootstrap.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2Exists, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  FANTASY_WORLDLINE_ID,
  createWorldlineInCatalog,
  deleteWorldlineFromCatalog,
  emptyCatalog,
  findWorldline,
  normalizeCatalog,
  normalizeRetiredEntry,
  usedWorldNumbers,
  worldlineIdForNumber,
  WORLD_NUMBER_MIN,
  WORLD_NUMBER_MAX,
  type CreateWorldlineInput,
  type DeleteWorldlineInput,
  type GachaWorldline,
  type GachaWorldlineCatalog,
} from "@/lib/aresriaWorldlines";
import { resolveGachaStorageScope, scopeLocalFile, scopeR2Key } from "@/lib/aresriaStorageScope";
import { normalizeLibrary, type StoredLibrary } from "@/lib/aresriaLibrary";
import { normalizeRoster, type AresriaRoster } from "@/lib/aresriaRoster";
import { EVENT_POOL_DEFAULT, type EventPoolConfig } from "@/lib/aresriaEventPool";
import { ECONOMY_DEFAULT, type GachaEconomyConfig } from "@/lib/aresriaGachaEconomy";

const CATALOG_R2_KEY = "gacha-worldlines/catalog.json";

function catalogLocalPath(): string {
  return path.join(process.cwd(), "data", "gacha-worldlines", "catalog.json");
}

async function writeLocal(fp: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = fp + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tmp, fp);
}

async function readLocalJson(fp: string): Promise<unknown | null> {
  try {
    return JSON.parse(await fs.readFile(fp, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

export async function readWorldlineCatalog(): Promise<GachaWorldlineCatalog> {
  if (isR2Configured()) {
    const remote = await r2GetJson<GachaWorldlineCatalog>(CATALOG_R2_KEY);
    if (remote) return normalizeCatalog(remote);
    const seed = emptyCatalog();
    await r2PutJson(CATALOG_R2_KEY, seed);
    return seed;
  }
  const local = await readLocalJson(catalogLocalPath());
  if (local) return normalizeCatalog(local);
  const seed = emptyCatalog();
  await writeLocal(catalogLocalPath(), seed);
  return seed;
}

export async function writeWorldlineCatalog(
  catalog: GachaWorldlineCatalog
): Promise<GachaWorldlineCatalog> {
  const next = normalizeCatalog({
    ...catalog,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) await r2PutJson(CATALOG_R2_KEY, next);
  else await writeLocal(catalogLocalPath(), next);
  return next;
}

export async function writeWorldlineCatalogIfRevision(
  expectedRevision: number,
  next: GachaWorldlineCatalog
): Promise<GachaWorldlineCatalog | null> {
  const current = await readWorldlineCatalog();
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeWorldlineCatalog({
    ...next,
    revision: (current.revision || 0) + 1,
  });
}

export async function requireWorldline(worldId: string): Promise<GachaWorldline> {
  const catalog = await readWorldlineCatalog();
  const id = String(worldId || "").trim() || FANTASY_WORLDLINE_ID;
  const w = findWorldline(catalog, id);
  if (!w) {
    const err = new Error("worldline_not_found");
    (err as Error & { status?: number }).status = 404;
    throw err;
  }
  return w;
}

const STORAGE_FILES = ["library.json", "roster.json", "event-pool.json", "gacha-economy.json"];

async function localExists(fp: string): Promise<boolean> {
  try {
    await fs.access(fp);
    return true;
  } catch {
    return false;
  }
}

/** True if any gacha file (including per-user wallets) exists for this worldline id. */
export async function worldlineStorageExists(worldId: string): Promise<boolean> {
  const scope = resolveGachaStorageScope(worldId);
  if (scope.isLegacyAresria) return true;
  if (isR2Configured()) {
    for (const f of STORAGE_FILES) {
      if (await r2Exists(scopeR2Key(scope, f))) return true;
    }
    return false;
  }
  if (await localExists(scope.localDir)) return true;
  for (const f of STORAGE_FILES) {
    if (await localExists(scopeLocalFile(scope, f))) return true;
  }
  return false;
}

async function readSeedLibrary(): Promise<StoredLibrary> {
  const seedPath = path.join(process.cwd(), "aresria", "library", "aresria-library.json");
  const raw = await fs.readFile(seedPath, "utf8");
  return normalizeLibrary({ ...JSON.parse(raw), revision: 0 });
}

/** Ensure a non-fantasy world has empty-but-valid gacha files (copy library seed). */
export async function bootstrapWorldlineStorage(
  worldline: GachaWorldline
): Promise<void> {
  if (worldline.id === FANTASY_WORLDLINE_ID) return; // legacy data already exists
  const scope = resolveGachaStorageScope(worldline.id);
  const now = new Date().toISOString();

  const libKey = scopeR2Key(scope, "library.json");
  const rosterKey = scopeR2Key(scope, "roster.json");
  const eventKey = scopeR2Key(scope, "event-pool.json");
  const econKey = scopeR2Key(scope, "gacha-economy.json");

  const seedLib = await readSeedLibrary();
  const library: StoredLibrary = normalizeLibrary({
    ...seedLib,
    world: worldline.characterWorld,
    revision: 0,
    updatedAt: now,
  });

  const roster: AresriaRoster = normalizeRoster({
    world: worldline.characterWorld,
    seed: worldline.worldNumber,
    generatedBy: "bootstrapWorldlineStorage",
    count: 0,
    revision: 0,
    updatedAt: now,
    rows: [],
  });

  const eventPool: EventPoolConfig = {
    ...EVENT_POOL_DEFAULT,
    world: worldline.characterWorld,
    updatedAt: now,
  };

  const economy: GachaEconomyConfig = {
    ...ECONOMY_DEFAULT,
    updatedAt: now,
  };

  // A freshly numbered world must start clean. Leftover files (e.g. from a world
  // deleted before numbers were retired) are never inherited.
  if (await worldlineStorageExists(worldline.id)) {
    throw new Error("worldline storage already exists for " + worldline.id);
  }

  async function putJson(r2Key: string, localFile: string, data: unknown) {
    if (isR2Configured()) await r2PutJson(r2Key, data);
    else await writeLocal(localFile, data);
  }

  await putJson(libKey, scopeLocalFile(scope, "library.json"), library);
  await putJson(rosterKey, scopeLocalFile(scope, "roster.json"), roster);
  await putJson(eventKey, scopeLocalFile(scope, "event-pool.json"), eventPool);
  await putJson(econKey, scopeLocalFile(scope, "gacha-economy.json"), economy);
}

export async function createWorldline(
  input: CreateWorldlineInput & { expectedRevision?: number } = {}
): Promise<
  | { ok: true; worldline: GachaWorldline; catalog: GachaWorldlineCatalog }
  | { ok: false; error: string; status?: number }
> {
  let current = await readWorldlineCatalog();
  if (
    typeof input.expectedRevision === "number" &&
    (current.revision || 0) !== input.expectedRevision
  ) {
    return { ok: false, error: "conflict", status: 409 };
  }
  // createWorldlineInCatalog already bumps revision; write as-is.
  let working = current;
  for (let attempt = 0; attempt < 50; attempt++) {
    const created = createWorldlineInCatalog(working, input);
    if (!created.ok) return { ok: false, error: created.error, status: 400 };
    const worldline = created.worldline;
    // Leftover storage from a world deleted before numbers were retired:
    // retire that number and draw again, so old data is never inherited.
    if (await worldlineStorageExists(worldline.id)) {
      working = {
        ...working,
        retired: [
          ...(working.retired || []),
          normalizeRetiredEntry(worldline),
        ],
      };
      continue;
    }
    const saved = await writeWorldlineCatalog(created.catalog);
    await bootstrapWorldlineStorage(worldline);
    return { ok: true, worldline, catalog: saved };
  }
  return { ok: false, error: "无法分配世界号，请重试", status: 409 };
}

export async function deleteWorldline(
  input: DeleteWorldlineInput & { expectedRevision?: number }
): Promise<
  | { ok: true; removed: GachaWorldline; catalog: GachaWorldlineCatalog }
  | { ok: false; error: string; status?: number }
> {
  const current = await readWorldlineCatalog();
  if (
    typeof input.expectedRevision === "number" &&
    (current.revision || 0) !== input.expectedRevision
  ) {
    return { ok: false, error: "conflict", status: 409 };
  }
  const deleted = deleteWorldlineFromCatalog(current, input);
  if (!deleted.ok) return deleted;
  const saved = await writeWorldlineCatalog(deleted.catalog);
  // Stored files are left in place; the number is retired in the catalog so it is
  // never reassigned and the old data can never be inherited by a new world.
  return { ok: true, removed: deleted.removed, catalog: saved };
}

export const GACHA_WORLDLINES_CATALOG_R2_KEY = CATALOG_R2_KEY;
