/**
 * One-time append-only library enrichment (OM-16 / enrich-v1).
 *
 * For each known worldline seed, merge NEW seed entries into the live R2/local library:
 * - Never delete or modify existing entries (match by id or name).
 * - Only append entries whose id and name are both absent.
 * - Sidecar marker library-enrich-v1.json makes this run at most once per worldline,
 *   so later admin edits are never rewritten on subsequent builds.
 *
 * Also lists every catalog worldline; ones without a seed are marked skipped-no-seed.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2Exists, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  FANTASY_WORLDLINE_ID,
  formatWorldNumber,
  type GachaWorldlineCatalog,
} from "@/lib/aresriaWorldlines";
import { readWorldlineCatalog } from "@/lib/aresriaWorldlinesServer";
import {
  LIBRARY_LISTS,
  normalizeLibrary,
  type LibraryEntry,
  type LibraryListKey,
  type StoredLibrary,
} from "@/lib/aresriaLibrary";
import { readAresriaLibrary, writeAresriaLibrary } from "@/lib/aresriaLibraryServer";
import { resolveGachaStorageScope, scopeLocalFile, scopeR2Key } from "@/lib/aresriaStorageScope";
import { PRESET_WORLDLINES } from "@/lib/aresriaPresetWorldlinesShared";

export const LIBRARY_ENRICH_VERSION = "v1";
export const LIBRARY_ENRICH_MARKER_FILE = `library-enrich-${LIBRARY_ENRICH_VERSION}.json`;

/** Map worldline id → seed file under aresria/library/. */
export const ENRICH_SEED_BY_WORLD_ID: Record<string, string> = {
  [FANTASY_WORLDLINE_ID]: "aresria-library.json",
  "w-4901": "cyberpunk-library.json",
  ...Object.fromEntries(PRESET_WORLDLINES.map((s) => [s.id, s.seedFile])),
};

export interface EnrichOneResult {
  worldId: string;
  name?: string;
  worldNumber?: string;
  ok: boolean;
  action:
    | "already-enriched"
    | "merged"
    | "noop-no-new"
    | "skipped-no-seed"
    | "error";
  added?: { races: number; occupations: number; surnames: number };
  counts?: { races: number; occupations: number; surnames: number };
  error?: string;
}

export interface EnrichAllResult {
  ok: boolean;
  version: string;
  results: EnrichOneResult[];
}

function markerLoc(worldId: string): { r2Key: string; local: string } {
  const scope = resolveGachaStorageScope(worldId);
  return {
    r2Key: scopeR2Key(scope, LIBRARY_ENRICH_MARKER_FILE),
    local: scopeLocalFile(scope, LIBRARY_ENRICH_MARKER_FILE),
  };
}

async function markerExists(worldId: string): Promise<boolean> {
  const loc = markerLoc(worldId);
  if (isR2Configured()) return r2Exists(loc.r2Key);
  try {
    await fs.access(loc.local);
    return true;
  } catch {
    return false;
  }
}

async function writeMarker(
  worldId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const loc = markerLoc(worldId);
  const data = {
    worldId,
    version: LIBRARY_ENRICH_VERSION,
    enrichedAt: new Date().toISOString(),
    note: "此文件存在时，资料库丰富合并不会再自动运行。请勿删除。",
    ...payload,
  };
  if (isR2Configured()) {
    await r2PutJson(loc.r2Key, data);
  } else {
    await fs.mkdir(path.dirname(loc.local), { recursive: true });
    await fs.writeFile(loc.local, JSON.stringify(data, null, 2) + "\n", "utf8");
  }
}

async function readSeedFile(file: string): Promise<StoredLibrary> {
  const raw = JSON.parse(
    await fs.readFile(path.join(process.cwd(), "aresria", "library", file), "utf8")
  );
  return normalizeLibrary({ ...raw, revision: 0 });
}

/** Append seed entries missing from current (by id or name). Preserves current entry order and fields. */
export function mergeLibraryAppendOnly(
  current: StoredLibrary,
  seed: StoredLibrary
): { library: StoredLibrary; added: Record<LibraryListKey, number> } {
  const added: Record<LibraryListKey, number> = {
    races: 0,
    occupations: 0,
    surnames: 0,
  };
  const next = normalizeLibrary({
    ...current,
    // keep current meta; do not overwrite purpose/preset/world from seed
  });
  for (const key of LIBRARY_LISTS) {
    const idSet = new Set(next[key].map((e) => e.id));
    const nameSet = new Set(next[key].map((e) => e.name.trim()));
    const extra: LibraryEntry[] = [];
    for (const e of seed[key]) {
      const name = e.name.trim();
      if (!name) continue;
      if (idSet.has(e.id) || nameSet.has(name)) continue;
      // Ensure drawable by default unless seed explicitly sets false
      const entry: LibraryEntry = {
        ...e,
        cityResident: e.cityResident !== false,
      };
      extra.push(entry);
      idSet.add(entry.id);
      nameSet.add(name);
    }
    if (extra.length) {
      next[key] = [...next[key], ...extra];
      added[key] = extra.length;
    }
  }
  return { library: next, added };
}

async function enrichOne(
  worldId: string,
  meta?: { name: string; worldNumber: number }
): Promise<EnrichOneResult> {
  const base: EnrichOneResult = {
    worldId,
    name: meta?.name,
    worldNumber: meta ? formatWorldNumber(meta.worldNumber) : undefined,
    ok: true,
    action: "already-enriched",
  };
  try {
    if (await markerExists(worldId)) {
      return { ...base, action: "already-enriched" };
    }
    const seedFile = ENRICH_SEED_BY_WORLD_ID[worldId];
    if (!seedFile) {
      await writeMarker(worldId, { action: "skipped-no-seed" });
      return { ...base, action: "skipped-no-seed" };
    }
    const current = await readAresriaLibrary(worldId);
    const seed = await readSeedFile(seedFile);
    const { library, added } = mergeLibraryAppendOnly(current, seed);
    const totalAdded = added.races + added.occupations + added.surnames;
    if (totalAdded === 0) {
      await writeMarker(worldId, {
        action: "noop-no-new",
        added,
        counts: {
          races: current.races.length,
          occupations: current.occupations.length,
          surnames: current.surnames.length,
        },
      });
      return {
        ...base,
        action: "noop-no-new",
        added,
        counts: {
          races: current.races.length,
          occupations: current.occupations.length,
          surnames: current.surnames.length,
        },
      };
    }
    const written = await writeAresriaLibrary(
      normalizeLibrary({
        ...library,
        revision: (current.revision || 0) + 1,
        updatedAt: new Date().toISOString(),
      }),
      worldId
    );
    await writeMarker(worldId, {
      action: "merged",
      added,
      counts: {
        races: written.races.length,
        occupations: written.occupations.length,
        surnames: written.surnames.length,
      },
      seedFile,
    });
    return {
      ...base,
      action: "merged",
      added,
      counts: {
        races: written.races.length,
        occupations: written.occupations.length,
        surnames: written.surnames.length,
      },
    };
  } catch (e) {
    return {
      ...base,
      ok: false,
      action: "error",
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Enrich every catalog worldline (and fantasy if somehow missing).
 * Safe to call repeatedly; marker makes each worldline run once.
 */
export async function ensureLibraryEnrichment(): Promise<EnrichAllResult> {
  const catalog: GachaWorldlineCatalog = await readWorldlineCatalog();
  const seen = new Set<string>();
  const results: EnrichOneResult[] = [];

  const fantasy = catalog.worldlines.find((w) => w.id === FANTASY_WORLDLINE_ID);
  if (fantasy) {
    results.push(
      await enrichOne(fantasy.id, {
        name: fantasy.name,
        worldNumber: fantasy.worldNumber,
      })
    );
    seen.add(fantasy.id);
  } else {
    results.push(await enrichOne(FANTASY_WORLDLINE_ID, { name: "奇幻世界线", worldNumber: 153 }));
    seen.add(FANTASY_WORLDLINE_ID);
  }

  for (const w of catalog.worldlines) {
    if (seen.has(w.id)) continue;
    results.push(
      await enrichOne(w.id, { name: w.name, worldNumber: w.worldNumber })
    );
    seen.add(w.id);
  }

  // Also enrich known seed ids that might not appear yet (e.g. ensure order)
  for (const id of Object.keys(ENRICH_SEED_BY_WORLD_ID)) {
    if (seen.has(id)) continue;
    results.push(await enrichOne(id));
    seen.add(id);
  }

  return {
    ok: results.every((r) => r.ok),
    version: LIBRARY_ENRICH_VERSION,
    results,
  };
}
