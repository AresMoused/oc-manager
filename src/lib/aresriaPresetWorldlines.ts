/**
 * Ensure the four preset worldlines exist, each with a fixed world number and its own library:
 *   中国架空古代·明代世界线 1368 / 中国架空古代·武侠世界线 1420 /
 *   现代亚洲都市世界线 2026 / 魔导科技世界线 7077
 *
 * Rules:
 * - Lookup by fixed id. If missing, create with the fixed number (never random).
 * - Never touch 奇幻世界线 (aresria / 0153) or 赛博朋克世界线 (w-4901).
 * - Library is written at most once per worldline. A sidecar marker
 *   (library-preset-seeded.json) records that; once present the library is never rewritten,
 *   whatever the admin later changes (including removing preset / purpose markers).
 * - If the worldline already existed before this code ran, the library is only seeded when it is
 *   still the untouched bootstrap copy of the Aresria seed (revision 0, same entries).
 *   Any other existing library is left alone and just marked.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2Exists, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  checkNewWorldlineName,
  FANTASY_WORLDLINE_ID,
  formatWorldNumber,
  normalizeRetiredEntry,
  worldlineIdForNumber,
  type GachaWorldline,
  type GachaWorldlineCatalog,
} from "@/lib/aresriaWorldlines";
import {
  bootstrapWorldlineStorage,
  readWorldlineCatalog,
  worldlineStorageExists,
  writeWorldlineCatalogIfRevision,
} from "@/lib/aresriaWorldlinesServer";
import { normalizeLibrary, LIBRARY_LISTS, type StoredLibrary } from "@/lib/aresriaLibrary";
import { readAresriaLibrary, writeAresriaLibrary } from "@/lib/aresriaLibraryServer";
import { resolveGachaStorageScope, scopeLocalFile, scopeR2Key } from "@/lib/aresriaStorageScope";
import {
  PRESET_SEED_MARKER_FILE,
  PRESET_WORLDLINES,
  type PresetWorldlineSpec,
} from "@/lib/aresriaPresetWorldlinesShared";

export { PRESET_WORLDLINES };

const PROTECTED_IDS = new Set<string>([FANTASY_WORLDLINE_ID, "w-4901"]);

export interface PresetWorldlineResult {
  key: string;
  ok: boolean;
  error?: string;
  created?: boolean;
  libraryAction?: "seeded" | "kept-existing" | "already-seeded";
  worldline?: { id: string; name: string; worldNumber: number; characterWorld: string };
  counts?: { races: number; occupations: number; surnames: number };
}

export interface EnsurePresetsResult {
  ok: boolean;
  results: PresetWorldlineResult[];
  catalog: {
    revision: number;
    worldlines: { id: string; name: string; worldNumber: string; characterWorld: string }[];
    retired: { id: string; name: string; worldNumber: string; characterWorld: string }[];
  };
}

function summarize(w: { id: string; name: string; worldNumber: number; characterWorld: string }) {
  return { id: w.id, name: w.name, worldNumber: w.worldNumber, characterWorld: w.characterWorld };
}

async function readJsonFile(fp: string): Promise<unknown | null> {
  try {
    return JSON.parse(await fs.readFile(fp, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

async function readSeedFile(file: string): Promise<StoredLibrary> {
  const raw = JSON.parse(
    await fs.readFile(path.join(process.cwd(), "aresria", "library", file), "utf8")
  );
  return normalizeLibrary({ ...raw, revision: 0 });
}

function markerLocation(worldId: string): { r2Key: string; local: string } {
  const scope = resolveGachaStorageScope(worldId);
  return {
    r2Key: scopeR2Key(scope, PRESET_SEED_MARKER_FILE),
    local: scopeLocalFile(scope, PRESET_SEED_MARKER_FILE),
  };
}

async function markerExists(worldId: string): Promise<boolean> {
  const loc = markerLocation(worldId);
  if (isR2Configured()) return r2Exists(loc.r2Key);
  try {
    await fs.access(loc.local);
    return true;
  } catch {
    return false;
  }
}

async function writeMarker(worldId: string, spec: PresetWorldlineSpec, action: string): Promise<void> {
  const loc = markerLocation(worldId);
  const data = {
    worldId,
    preset: spec.preset,
    action,
    seededAt: new Date().toISOString(),
    note: "此文件存在时，预设世界线的资料库不会再被自动写入。请勿删除。",
  };
  if (isR2Configured()) {
    await r2PutJson(loc.r2Key, data);
  } else {
    await fs.mkdir(path.dirname(loc.local), { recursive: true });
    await fs.writeFile(loc.local, JSON.stringify(data, null, 2) + "\n", "utf8");
  }
}

/** Read library without seeding: returns null when the file does not exist. */
async function readLibraryIfExists(worldId: string): Promise<StoredLibrary | null> {
  const scope = resolveGachaStorageScope(worldId);
  if (isR2Configured()) {
    const remote = await r2GetJson<StoredLibrary>(scopeR2Key(scope, "library.json"));
    return remote ? normalizeLibrary(remote) : null;
  }
  const local = await readJsonFile(scopeLocalFile(scope, "library.json"));
  return local ? normalizeLibrary(local) : null;
}

function sameEntries(a: StoredLibrary, b: StoredLibrary): boolean {
  for (const key of LIBRARY_LISTS) {
    if (a[key].length !== b[key].length) return false;
    for (let i = 0; i < a[key].length; i++) {
      if (a[key][i].id !== b[key][i].id || a[key][i].name !== b[key][i].name) return false;
    }
  }
  return true;
}

type CreateFixedResult =
  | { ok: true; worldline: GachaWorldline; created: boolean }
  | { ok: false; error: string };

async function createFixedWorldline(spec: PresetWorldlineSpec): Promise<CreateFixedResult> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const catalog: GachaWorldlineCatalog = await readWorldlineCatalog();
    const byId = catalog.worldlines.find((w) => w.id === spec.id);
    if (byId) return { ok: true, worldline: byId, created: false };

    const retired = catalog.retired || [];
    const retiredHit = retired.find(
      (r) =>
        r.id === spec.id ||
        r.worldNumber === spec.worldNumber ||
        r.name === spec.name ||
        r.characterWorld === spec.name
    );
    if (retiredHit) {
      return {
        ok: false,
        error: `世界号 ${formatWorldNumber(spec.worldNumber)} 或名称「${spec.name}」已在退役列表中，不自动重建`,
      };
    }
    const sameName = catalog.worldlines.find(
      (w) => w.name === spec.name || w.characterWorld === spec.name
    );
    if (sameName) {
      return {
        ok: false,
        error: `已有世界线 ${sameName.id} 使用名称「${spec.name}」，但世界号不是 ${formatWorldNumber(spec.worldNumber)}，不重复创建`,
      };
    }
    const numberTaken = catalog.worldlines.find((w) => w.worldNumber === spec.worldNumber);
    if (numberTaken) {
      return {
        ok: false,
        error: `世界号 ${formatWorldNumber(spec.worldNumber)} 已被世界线 ${numberTaken.id}「${numberTaken.name}」占用`,
      };
    }
    const nameCheck = checkNewWorldlineName(catalog, spec.name);
    if (!nameCheck.ok) return { ok: false, error: nameCheck.error };
    if (await worldlineStorageExists(spec.id)) {
      return {
        ok: false,
        error: `${spec.id} 已有遗留存储文件，为避免继承旧数据不创建`,
      };
    }

    const now = new Date().toISOString();
    const worldline: GachaWorldline = {
      id: spec.id,
      name: spec.name,
      worldNumber: spec.worldNumber,
      characterWorld: spec.name,
      protected: false,
      createdAt: now,
      updatedAt: now,
    };
    if (worldlineIdForNumber(spec.worldNumber) !== spec.id) {
      return { ok: false, error: "固定 id 与世界号不一致" };
    }
    const saved = await writeWorldlineCatalogIfRevision(catalog.revision || 0, {
      ...catalog,
      worldlines: [...catalog.worldlines, worldline],
    });
    if (!saved) continue; // concurrent catalog change; retry with fresh catalog
    await bootstrapWorldlineStorage(worldline);
    return { ok: true, worldline, created: true };
  }
  return { ok: false, error: "世界线目录被同时修改，请稍后重试" };
}

async function ensureOne(spec: PresetWorldlineSpec): Promise<PresetWorldlineResult> {
  if (PROTECTED_IDS.has(spec.id)) {
    return { key: spec.key, ok: false, error: "拒绝写入受保护的世界线" };
  }
  const createdRes = await createFixedWorldline(spec);
  if (!createdRes.ok) return { key: spec.key, ok: false, error: createdRes.error };
  const { worldline, created } = createdRes;
  if (PROTECTED_IDS.has(worldline.id)) {
    return { key: spec.key, ok: false, error: "拒绝写入受保护的世界线" };
  }

  let libraryAction: PresetWorldlineResult["libraryAction"];
  if (await markerExists(worldline.id)) {
    libraryAction = "already-seeded";
  } else {
    const current = await readLibraryIfExists(worldline.id);
    let seedIt = false;
    if (!current) {
      seedIt = true;
    } else if (created) {
      seedIt = true;
    } else {
      const fantasySeed = await readSeedFile("aresria-library.json");
      const presetSeed = await readSeedFile(spec.seedFile);
      if ((current.revision || 0) === 0 && sameEntries(current, fantasySeed)) {
        seedIt = true;
      } else if (sameEntries(current, presetSeed)) {
        // Already holds the preset content (e.g. marker lost after seeding): just mark.
        seedIt = false;
      }
    }
    if (seedIt) {
      const seed = await readSeedFile(spec.seedFile);
      const next = normalizeLibrary({
        ...seed,
        world: worldline.characterWorld,
        revision: (current?.revision || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
      await writeAresriaLibrary(next, worldline.id);
      libraryAction = "seeded";
    } else {
      libraryAction = "kept-existing";
    }
    await writeMarker(worldline.id, spec, libraryAction);
  }

  const lib = (await readLibraryIfExists(worldline.id)) ?? (await readAresriaLibrary(worldline.id));
  return {
    key: spec.key,
    ok: true,
    created,
    libraryAction,
    worldline: summarize(worldline),
    counts: {
      races: lib.races.length,
      occupations: lib.occupations.length,
      surnames: lib.surnames.length,
    },
  };
}

export async function ensurePresetWorldlines(): Promise<EnsurePresetsResult> {
  const results: PresetWorldlineResult[] = [];
  for (const spec of PRESET_WORLDLINES) {
    try {
      results.push(await ensureOne(spec));
    } catch (e) {
      results.push({
        key: spec.key,
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  const catalog = await readWorldlineCatalog();
  return {
    ok: results.every((r) => r.ok),
    results,
    catalog: {
      revision: catalog.revision || 0,
      worldlines: catalog.worldlines.map((w) => ({
        id: w.id,
        name: w.name,
        worldNumber: formatWorldNumber(w.worldNumber),
        characterWorld: w.characterWorld,
      })),
      retired: (catalog.retired || []).map((r) => ({
        id: r.id,
        name: r.name,
        worldNumber: formatWorldNumber(r.worldNumber),
        characterWorld: r.characterWorld,
      })),
    },
  };
}
