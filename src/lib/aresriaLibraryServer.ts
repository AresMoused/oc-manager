/**
 * Aresria draw library storage — R2 when configured, else local data/aresria.
 * Seed file: aresria/library/aresria-library.json (committed).
 * Mirrors aresriaRosterServer.ts.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import { normalizeLibrary, type StoredLibrary } from "@/lib/aresriaLibrary";

const R2_KEY = "aresria/library.json";

function localPath(): string {
  return path.join(process.cwd(), "data", "aresria", "library.json");
}

function seedPath(): string {
  return path.join(process.cwd(), "aresria", "library", "aresria-library.json");
}

async function readSeed(): Promise<StoredLibrary> {
  const raw = await fs.readFile(seedPath(), "utf8");
  return normalizeLibrary({ ...JSON.parse(raw), revision: 0 });
}

async function readLocal(): Promise<StoredLibrary | null> {
  try {
    const raw = await fs.readFile(localPath(), "utf8");
    return normalizeLibrary(JSON.parse(raw));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

async function writeLocal(lib: StoredLibrary): Promise<void> {
  const p = localPath();
  await fs.mkdir(path.dirname(p), { recursive: true });
  const tmp = p + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(lib, null, 2) + "\n", "utf8");
  await fs.rename(tmp, p);
}

/** Load the editable library. Seeds from the committed JSON on first read. */
export async function readAresriaLibrary(): Promise<StoredLibrary> {
  if (isR2Configured()) {
    const remote = await r2GetJson<StoredLibrary>(R2_KEY);
    if (remote) return normalizeLibrary(remote);
    const seed = await readSeed();
    const next = { ...seed, revision: 0, updatedAt: new Date().toISOString() };
    await r2PutJson(R2_KEY, next);
    return next;
  }
  const local = await readLocal();
  if (local) return local;
  const seed = await readSeed();
  const next = { ...seed, revision: 0, updatedAt: new Date().toISOString() };
  await writeLocal(next);
  return next;
}

/** Store the library as given (caller sets the revision). */
export async function writeAresriaLibrary(lib: StoredLibrary): Promise<StoredLibrary> {
  const next: StoredLibrary = {
    ...lib,
    revision: Number(lib.revision) || 0,
    updatedAt: new Date().toISOString(),
  };
  if (isR2Configured()) {
    await r2PutJson(R2_KEY, next);
  } else {
    await writeLocal(next);
  }
  return next;
}

/** Only writes if the stored revision still equals expectedRevision; otherwise null. */
export async function writeAresriaLibraryIfRevision(
  expectedRevision: number,
  next: StoredLibrary
): Promise<StoredLibrary | null> {
  const current = await readAresriaLibrary();
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeAresriaLibrary({ ...next, revision: (current.revision || 0) + 1 });
}

export const ARESRIA_LIBRARY_R2_KEY = R2_KEY;
