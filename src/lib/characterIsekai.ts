/**
 * 异世界转生 — copy one of the user's own character cards into another gacha
 * worldline's character-card world. The source card is never modified.
 *
 * The copy:
 *  - gets a new id (prefix "isekai-") and the target worldline's characterWorld,
 *  - keeps the same avatar / gallery URLs (references only; no files are copied
 *    or deleted, so the source's art is untouched),
 *  - drops aresriaScore and neutralises the "Aresria 认领空位 #N" story marker, so
 *    the copy is not tied to the source world's claim slot / score panel,
 *  - is marked isekaiCopy, which makes publish-reward sync record it as already
 *    rewarded without paying 凑币 (a reincarnation is not a new publication).
 *
 * Copies are only allowed into a different worldline than the one the source
 * currently belongs to.
 */
import type { Character } from "./types";
import { matchesCharacterWorld, type GachaWorldline } from "./aresriaWorldlines";

export const ISEKAI_CARD_ID_PREFIX = "isekai-";

export type IsekaiTargetInfo = Pick<
  GachaWorldline,
  "id" | "name" | "worldNumber" | "characterWorld"
>;

export type IsekaiPlan =
  | { ok: true; copy: Character; target: IsekaiTargetInfo }
  | { ok: false; status: number; error: string };

function clone<T>(v: T): T {
  return v == null ? v : (JSON.parse(JSON.stringify(v)) as T);
}

export function isIsekaiCopyId(id: string | undefined | null): boolean {
  return String(id || "").startsWith(ISEKAI_CARD_ID_PREFIX);
}

/** The worldline a character belongs to, by character.world, or null. */
export function worldlineOfCharacter(
  worldlines: IsekaiTargetInfo[],
  characterWorld: string | undefined | null
): IsekaiTargetInfo | null {
  return (
    worldlines.find((w) => matchesCharacterWorld(characterWorld, w.characterWorld)) || null
  );
}

/** Worldlines the character may reincarnate into (everything except its current one). */
export function isekaiTargetsFor(
  worldlines: IsekaiTargetInfo[],
  characterWorld: string | undefined | null
): IsekaiTargetInfo[] {
  return worldlines.filter(
    (w) => !matchesCharacterWorld(characterWorld, w.characterWorld)
  );
}

export function buildIsekaiCopy(
  source: Character,
  target: IsekaiTargetInfo,
  newId: string,
  now = new Date().toISOString()
): Character {
  const copy = clone(source);
  delete copy.aresriaScore;
  const story = String(copy.story || "").replace(
    /Aresria 认领空位 #(\d+)/g,
    "Aresria 认领空位（原 #$1）"
  );
  return {
    ...copy,
    id: newId,
    world: target.characterWorld,
    story,
    gallery: Array.isArray(copy.gallery) ? copy.gallery : [],
    relationships: Array.isArray(copy.relationships) ? copy.relationships : [],
    timeline: Array.isArray(copy.timeline) ? copy.timeline : [],
    isekaiCopy: true,
    isekaiFrom: {
      characterId: source.id,
      world: String(source.world || ""),
      worldlineId: "",
      at: now,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function planIsekai(
  characters: Character[],
  worldlines: IsekaiTargetInfo[],
  input: { characterId: string; targetWorldId: string },
  newId: string,
  now = new Date().toISOString()
): IsekaiPlan {
  const characterId = String(input.characterId || "").trim();
  const targetWorldId = String(input.targetWorldId || "").trim();
  if (!characterId) return { ok: false, status: 400, error: "缺少角色卡 id" };
  if (!targetWorldId) return { ok: false, status: 400, error: "请选择目标世界线" };
  const source = characters.find((c) => c.id === characterId);
  if (!source) return { ok: false, status: 404, error: "找不到这张角色卡" };
  // Deleted worldlines are not in catalog.worldlines, so they cannot be targeted.
  const target = worldlines.find((w) => w.id === targetWorldId);
  if (!target) return { ok: false, status: 404, error: "目标世界线不存在或已删除" };
  if (matchesCharacterWorld(source.world, target.characterWorld)) {
    return {
      ok: false,
      status: 400,
      error: "这张角色卡已经在该世界线，请选择其他世界线",
    };
  }
  const copy = buildIsekaiCopy(source, target, newId, now);
  const from = worldlineOfCharacter(worldlines, source.world);
  copy.isekaiFrom = { ...copy.isekaiFrom!, worldlineId: from?.id || "" };
  return { ok: true, copy, target };
}

/**
 * A stale browser tab may save its character list without a copy that the server
 * created after that tab loaded. Keep server-side isekai copies that are missing
 * from the incoming list, unless the client deleted them on purpose.
 */
export function preserveServerIsekaiCopies(
  merged: Character[],
  server: Character[],
  deletedIds: string[] = []
): Character[] {
  const seen = new Set(merged.map((c) => c.id));
  const deleted = new Set(deletedIds);
  const out = [...merged];
  for (const s of server) {
    if (!s?.id || !isIsekaiCopyId(s.id)) continue;
    if (seen.has(s.id) || deleted.has(s.id)) continue;
    out.push(s);
  }
  return out;
}

/**
 * Characters that must be recorded as rewarded without paying 凑币:
 * isekai copies (marked, or by id prefix in case a client drops the flag).
 */
export function isekaiExemptIds(characters: { id: string; isekaiCopy?: boolean }[]): string[] {
  return characters
    .filter((c) => c && c.id && (c.isekaiCopy === true || isIsekaiCopyId(c.id)))
    .map((c) => c.id);
}
