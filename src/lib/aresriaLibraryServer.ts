/**
 * Gacha draw library storage — R2 when configured, else local data.
 * Fantasy worldline (aresria) keeps legacy aresria/library.json keys.
 * Seed file: aresria/library/aresria-library.json (committed).
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import { normalizeLibrary, type StoredLibrary } from "@/lib/aresriaLibrary";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import {
  resolveGachaStorageScope,
  scopeLocalFile,
  scopeR2Key,
} from "@/lib/aresriaStorageScope";

function seedPath(): string {
  return path.join(process.cwd(), "aresria", "library", "aresria-library.json");
}

async function readSeed(): Promise<StoredLibrary> {
  const raw = await fs.readFile(seedPath(), "utf8");
  return normalizeLibrary({ ...JSON.parse(raw), revision: 0 });
}

async function readLocal(fp: string): Promise<StoredLibrary | null> {
  try {
    const raw = await fs.readFile(fp, "utf8");
    return normalizeLibrary(JSON.parse(raw));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

async function writeLocal(fp: string, lib: StoredLibrary): Promise<void> {
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = fp + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(lib, null, 2) + "\n", "utf8");
  await fs.rename(tmp, fp);
}

/** Load the editable library. Seeds from the committed JSON on first read. */
export async function readAresriaLibrary(
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<StoredLibrary> {
  const scope = resolveGachaStorageScope(worldId);
  const r2Key = scopeR2Key(scope, "library.json");
  const local = scopeLocalFile(scope, "library.json");
  if (isR2Configured()) {
    const remote = await r2GetJson<StoredLibrary>(r2Key);
    if (remote) return normalizeLibrary(remote);
    const seed = await readSeed();
    const next = { ...seed, revision: 0, updatedAt: new Date().toISOString() };
    await r2PutJson(r2Key, next);
    return next;
  }
  const existing = await readLocal(local);
  if (existing) return existing;
  const seed = await readSeed();
  const next = { ...seed, revision: 0, updatedAt: new Date().toISOString() };
  await writeLocal(local, next);
  return next;
}

export async function writeAresriaLibrary(
  lib: StoredLibrary,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<StoredLibrary> {
  const scope = resolveGachaStorageScope(worldId);
  const next: StoredLibrary = {
    ...lib,
    revision: Number(lib.revision) || 0,
    updatedAt: new Date().toISOString(),
  };
  if (isR2Configured()) {
    await r2PutJson(scopeR2Key(scope, "library.json"), next);
  } else {
    await writeLocal(scopeLocalFile(scope, "library.json"), next);
  }
  return next;
}

export async function writeAresriaLibraryIfRevision(
  expectedRevision: number,
  next: StoredLibrary,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<StoredLibrary | null> {
  const current = await readAresriaLibrary(worldId);
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeAresriaLibrary(
    { ...next, revision: (current.revision || 0) + 1 },
    worldId
  );
}

export const ARESRIA_LIBRARY_R2_KEY = "aresria/library.json";
