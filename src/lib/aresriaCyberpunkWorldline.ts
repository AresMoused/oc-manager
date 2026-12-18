/**
 * Ensure the Cyberpunk worldline exists with its dedicated library.
 * Safe to call repeatedly. Never touches the fantasy Aresria (0153) library.
 *
 * Library write policy (aligned with preset worldlines):
 * - A sidecar marker (library-preset-seeded.json) records the first seed decision.
 * - Once the marker exists, the library is never rewritten by this ensure —
 *   even if admin later removes preset/purpose fields from the JSON.
 * - First-time seed still happens when the worldline is new or still holds the
 *   untouched fantasy bootstrap copy.
 */
import { promises as fs } from "fs";
import path from "path";
import {
  createWorldline,
  readWorldlineCatalog,
  requireWorldline,
} from "@/lib/aresriaWorldlinesServer";
import { normalizeLibrary, LIBRARY_LISTS, type StoredLibrary } from "@/lib/aresriaLibrary";
import {
  readAresriaLibrary,
  writeAresriaLibrary,
} from "@/lib/aresriaLibraryServer";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import { isR2Configured, r2Exists, r2GetJson, r2PutJson } from "@/lib/r2";
import { resolveGachaStorageScope, scopeLocalFile, scopeR2Key } from "@/lib/aresriaStorageScope";
import { PRESET_SEED_MARKER_FILE } from "@/lib/aresriaPresetWorldlinesShared";

import {
  CYBERPUNK_WORLDLINE_NAME,
  CYBERPUNK_LIBRARY_PRESET,
} from "@/lib/aresriaCyberpunkWorldlineShared";

export { CYBERPUNK_WORLDLINE_NAME, CYBERPUNK_LIBRARY_PRESET };

async function readCyberpunkSeed(): Promise<StoredLibrary> {
  const seedPath = path.join(
    process.cwd(),
    "aresria",
    "library",
    "cyberpunk-library.json"
  );
  const raw = JSON.parse(await fs.readFile(seedPath, "utf8"));
  return normalizeLibrary({ ...raw, revision: 0 });
}

async function readFantasySeed(): Promise<StoredLibrary> {
  const seedPath = path.join(process.cwd(), "aresria", "library", "aresria-library.json");
  const raw = JSON.parse(await fs.readFile(seedPath, "utf8"));
  return normalizeLibrary({ ...raw, revision: 0 });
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

async function writeMarker(worldId: string, action: string): Promise<void> {
  const loc = markerLocation(worldId);
  const data = {
    worldId,
    preset: CYBERPUNK_LIBRARY_PRESET,
    action,
    seededAt: new Date().toISOString(),
    note: "此文件存在时，赛博朋克世界线的资料库不会再被 ensure 整库覆盖。请勿删除。",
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
  try {
    const raw = await fs.readFile(scopeLocalFile(scope, "library.json"), "utf8");
    return normalizeLibrary(JSON.parse(raw));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

export type EnsureCyberpunkResult =
  | {
      ok: true;
      skipped?: string;
      created?: boolean;
      libraryUpdated?: boolean;
      libraryAction?: "seeded" | "kept-existing" | "already-seeded";
      worldline?: { id: string; name: string; worldNumber: number; characterWorld: string };
      counts?: { races: number; occupations: number; surnames: number };
    }
  | { ok: false; error: string };

/**
 * Create 「赛博朋克世界线」 if missing, then seed the cyberpunk library at most once.
 */
export async function ensureCyberpunkWorldline(): Promise<EnsureCyberpunkResult> {
  const catalog = await readWorldlineCatalog();
  const existing = catalog.worldlines.find((w) => w.name === CYBERPUNK_WORLDLINE_NAME);
  const retiredHit = (catalog.retired || []).find(
    (r) => r.name === CYBERPUNK_WORLDLINE_NAME || r.characterWorld === CYBERPUNK_WORLDLINE_NAME
  );
  if (!existing && retiredHit) {
    return {
      ok: false,
      error:
        "名称「赛博朋克世界线」已在退役列表中，无法自动重建。请换名称或由管理员处理。",
    };
  }

  let worldline = existing;
  let created = false;
  if (!worldline) {
    const createdRes = await createWorldline({ name: CYBERPUNK_WORLDLINE_NAME });
    if (!createdRes.ok) {
      return { ok: false, error: createdRes.error };
    }
    worldline = createdRes.worldline;
    created = true;
  }

  if (worldline.id === FANTASY_WORLDLINE_ID) {
    return { ok: false, error: "拒绝写入奇幻世界线" };
  }

  let libraryUpdated = false;
  let libraryAction: "seeded" | "kept-existing" | "already-seeded" = "already-seeded";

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
      const fantasySeed = await readFantasySeed();
      const cyberSeed = await readCyberpunkSeed();
      if ((current.revision || 0) === 0 && sameEntries(current, fantasySeed)) {
        seedIt = true;
      } else if (sameEntries(current, cyberSeed)) {
        seedIt = false;
      } else {
        // Already has custom / previously seeded content: keep it, just mark.
        seedIt = false;
      }
    }
    if (seedIt) {
      const seed = await readCyberpunkSeed();
      const next = normalizeLibrary({
        ...seed,
        world: worldline.characterWorld,
        revision: (current?.revision || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
      await writeAresriaLibrary(next, worldline.id);
      libraryUpdated = true;
      libraryAction = "seeded";
    } else {
      libraryAction = "kept-existing";
    }
    await writeMarker(worldline.id, libraryAction);
  }

  const lib = await readAresriaLibrary(worldline.id);

  return {
    ok: true,
    created,
    libraryUpdated,
    libraryAction,
    worldline: {
      id: worldline.id,
      name: worldline.name,
      worldNumber: worldline.worldNumber,
      characterWorld: worldline.characterWorld,
    },
    counts: {
      races: lib.races.length,
      occupations: lib.occupations.length,
      surnames: lib.surnames.length,
    },
  };
}

/** Build-time / cron helper: only runs when storage is configured or local data dir is writable. */
export async function ensureCyberpunkWorldlineIfConfigured(): Promise<EnsureCyberpunkResult> {
  void isR2Configured;
  try {
    return await ensureCyberpunkWorldline();
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export async function requireCyberpunkWorldline() {
  const ensured = await ensureCyberpunkWorldline();
  if (!ensured.ok || !ensured.worldline) {
    throw new Error(ensured.ok ? "missing worldline" : ensured.error);
  }
  return requireWorldline(ensured.worldline.id);
}
