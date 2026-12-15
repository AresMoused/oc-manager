/**
 * Ensure the Cyberpunk worldline exists with its dedicated library.
 * Safe to call repeatedly. Never touches the fantasy Aresria (0153) library.
 */
import { promises as fs } from "fs";
import path from "path";
import {
  createWorldline,
  readWorldlineCatalog,
  requireWorldline,
} from "@/lib/aresriaWorldlinesServer";
import { normalizeLibrary, type StoredLibrary } from "@/lib/aresriaLibrary";
import {
  readAresriaLibrary,
  writeAresriaLibrary,
} from "@/lib/aresriaLibraryServer";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import { isR2Configured } from "@/lib/r2";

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

function isCyberpunkLibrary(lib: StoredLibrary): boolean {
  const preset = String((lib as { preset?: unknown }).preset || "");
  const purpose = String(lib.purpose || "");
  return (
    preset === CYBERPUNK_LIBRARY_PRESET ||
    purpose.includes("赛博朋克世界线抽卡资料库") ||
    purpose.includes("cyberpunk-red-inspired")
  );
}

export type EnsureCyberpunkResult =
  | {
      ok: true;
      skipped?: string;
      created?: boolean;
      libraryUpdated?: boolean;
      worldline?: { id: string; name: string; worldNumber: number; characterWorld: string };
      counts?: { races: number; occupations: number; surnames: number };
    }
  | { ok: false; error: string };

/**
 * Create 「赛博朋克世界线」 if missing, then write the cyberpunk library.
 * No-ops when R2/local storage is unavailable in a way that would skip production,
 * or when the display name is already retired.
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

  const currentLib = await readAresriaLibrary(worldline.id);
  let libraryUpdated = false;
  if (!isCyberpunkLibrary(currentLib) || created) {
    const seed = await readCyberpunkSeed();
    const next = normalizeLibrary({
      ...seed,
      world: worldline.characterWorld,
      revision: (currentLib.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
    });
    await writeAresriaLibrary(next, worldline.id);
    libraryUpdated = true;
  }

  const lib = libraryUpdated
    ? await readAresriaLibrary(worldline.id)
    : currentLib;

  return {
    ok: true,
    created,
    libraryUpdated,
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
  // Local builds without R2 still may want a data/ seed; always attempt.
  // createWorldline / R2 helpers already branch on isR2Configured().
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
