/**
 * Storage for the per-worldline admin unlimited gacha switch.
 * R2 when configured, else local data/. Missing file → default OFF.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  ADMIN_GACHA_DEFAULT,
  normalizeAdminGachaSettings,
  type AdminGachaSettings,
} from "@/lib/aresriaAdminGacha";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import {
  resolveGachaStorageScope,
  scopeLocalFile,
  scopeR2Key,
} from "@/lib/aresriaStorageScope";

const FILE = "admin-gacha.json";

async function readLocalJson(fp: string): Promise<unknown | null> {
  try {
    return JSON.parse(await fs.readFile(fp, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

async function writeLocal(fp: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = fp + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tmp, fp);
}

export async function readAdminGachaSettings(
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<AdminGachaSettings> {
  const scope = resolveGachaStorageScope(worldId);
  if (isR2Configured()) {
    const remote = await r2GetJson<AdminGachaSettings>(scopeR2Key(scope, FILE));
    if (remote) return normalizeAdminGachaSettings(remote);
    return { ...ADMIN_GACHA_DEFAULT };
  }
  const existing = await readLocalJson(scopeLocalFile(scope, FILE));
  if (existing) return normalizeAdminGachaSettings(existing);
  return { ...ADMIN_GACHA_DEFAULT };
}

export async function writeAdminGachaSettingsIfRevision(
  expectedRevision: number,
  adminUnlimitedGacha: boolean,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<AdminGachaSettings | null> {
  const current = await readAdminGachaSettings(worldId);
  if ((current.revision || 0) !== expectedRevision) return null;
  const next = normalizeAdminGachaSettings({
    ...current,
    revision: (current.revision || 0) + 1,
    updatedAt: new Date().toISOString(),
    adminUnlimitedGacha,
  });
  const scope = resolveGachaStorageScope(worldId);
  if (isR2Configured()) await r2PutJson(scopeR2Key(scope, FILE), next);
  else await writeLocal(scopeLocalFile(scope, FILE), next);
  return next;
}
