/**
 * Resolve R2 keys / local paths for a gacha worldline.
 * Fantasy id "aresria" keeps legacy aresria/* keys so existing data is untouched.
 */
import path from "path";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";

export type GachaStorageScope = {
  worldId: string;
  /** R2 key prefix without trailing file, e.g. "aresria" or "gacha-worlds/w-0007" */
  r2Prefix: string;
  localDir: string;
  isLegacyAresria: boolean;
};

export function resolveGachaStorageScope(worldId: string): GachaStorageScope {
  const id = String(worldId || "").trim() || FANTASY_WORLDLINE_ID;
  if (id === FANTASY_WORLDLINE_ID) {
    return {
      worldId: FANTASY_WORLDLINE_ID,
      r2Prefix: "aresria",
      localDir: path.join(process.cwd(), "data", "aresria"),
      isLegacyAresria: true,
    };
  }
  // Sanitize id for filesystem / R2
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "_");
  return {
    worldId: id,
    r2Prefix: `gacha-worlds/${safe}`,
    localDir: path.join(process.cwd(), "data", "gacha-worlds", safe),
    isLegacyAresria: false,
  };
}

export function scopeR2Key(scope: GachaStorageScope, file: string): string {
  return `${scope.r2Prefix}/${file}`;
}

export function scopeLocalFile(scope: GachaStorageScope, file: string): string {
  return path.join(scope.localDir, file);
}
