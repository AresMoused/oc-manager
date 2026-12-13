/**
 * Aresria special entrance + per-worldline shared character collections.
 *
 * Worlds home shows one "Aresria" entrance. Inside it, each active gacha
 * worldline is its own shared collection keyed by that worldline's
 * characterWorld (fantasy 0153 → "Aresria"; others → their own string).
 * Cards stay in the author's app-data; viewers see across users, but only
 * the owner can edit via /api/data.
 */
import type { Character } from "./types";
import type { GachaWorldline } from "./aresriaWorldlines";
import {
  formatWorldNumber,
  matchesCharacterWorld,
} from "./aresriaWorldlines";
import { WORLD_COLOR_PALETTE } from "./worlds";

export { matchesCharacterWorld };

/** Virtual id for the Worlds-home entrance card. */
export const SHARED_ARESRIA_WORLD_ID = "shared-aresria";

/** Entrance path — lists worldlines, not a flat card dump. */
export const SHARED_ARESRIA_PATH = "/shared-aresria";

export const SHARED_ARESRIA_COLOR =
  WORLD_COLOR_PALETTE[0] || "#a78bfa";

export function canEditSharedAresriaCard(
  viewerId: string | null | undefined,
  ownerId: string | null | undefined
): boolean {
  const v = String(viewerId || "").trim();
  const o = String(ownerId || "").trim();
  return Boolean(v && o && v === o);
}

/** Personal WorldMeta whose name is a live worldline characterWorld → hide on home. */
export function isWorldlineCharacterWorldEntry(
  world: { name?: string | null },
  worldlines: Array<{ characterWorld?: string | null }>
): boolean {
  const name = String(world?.name || "").trim();
  if (!name) return false;
  return worldlines.some((w) =>
    matchesCharacterWorld(w.characterWorld, name)
  );
}

export interface SharedAresriaOwnerRef {
  id: string;
  name: string;
  avatarUrl: string;
}

export interface SharedAresriaCardSummary {
  characterId: string;
  ownerId: string;
  ownerName: string;
  ownerAvatarUrl: string;
  name: string;
  race: string;
  identity: string;
  gender: string;
  age: string;
  residence: string;
  avatar: string;
  updatedAt: string;
  createdAt: string;
  isOwn: boolean;
  worldlineId: string;
  characterWorld: string;
}

export interface SharedWorldlineSummary {
  id: string;
  name: string;
  worldNumber: number;
  worldNumberLabel: string;
  characterWorld: string;
  protected: boolean;
  path: string;
  cardCount?: number;
}

export function worldlineCollectionPath(worldlineId: string): string {
  return SHARED_ARESRIA_PATH + "/" + encodeURIComponent(worldlineId);
}

export function summarizeWorldlines(
  worldlines: GachaWorldline[]
): SharedWorldlineSummary[] {
  return (worldlines || []).map((w) => ({
    id: w.id,
    name: w.name,
    worldNumber: w.worldNumber,
    worldNumberLabel: formatWorldNumber(w.worldNumber),
    characterWorld: w.characterWorld,
    protected: !!w.protected,
    path: worldlineCollectionPath(w.id),
  }));
}

/**
 * Collect cards from one user that belong to a specific characterWorld.
 * Other worlds are excluded — collections never mix across worldlines.
 */
export function collectWorldlineCardsFromUser(
  owner: SharedAresriaOwnerRef,
  characters: Array<
    Pick<
      Character,
      | "id"
      | "name"
      | "world"
      | "race"
      | "identity"
      | "gender"
      | "age"
      | "residence"
      | "avatar"
      | "updatedAt"
      | "createdAt"
    >
  >,
  viewerId: string,
  worldline: Pick<GachaWorldline, "id" | "characterWorld">
): SharedAresriaCardSummary[] {
  const characterWorld = String(worldline.characterWorld || "").trim();
  if (!characterWorld) return [];
  const out: SharedAresriaCardSummary[] = [];
  for (const c of characters || []) {
    if (!c?.id) continue;
    if (!matchesCharacterWorld(c.world, characterWorld)) continue;
    out.push({
      characterId: c.id,
      ownerId: owner.id,
      ownerName: owner.name,
      ownerAvatarUrl: owner.avatarUrl,
      name: c.name || "未命名",
      race: c.race || "",
      identity: c.identity || "",
      gender: c.gender || "",
      age: c.age == null || c.age === "" ? "" : String(c.age),
      residence: c.residence || "",
      avatar: c.avatar || "",
      updatedAt: c.updatedAt || "",
      createdAt: c.createdAt || "",
      isOwn: canEditSharedAresriaCard(viewerId, owner.id),
      worldlineId: worldline.id,
      characterWorld,
    });
  }
  return out;
}

export function sortSharedAresriaCards(
  cards: SharedAresriaCardSummary[]
): SharedAresriaCardSummary[] {
  return [...cards].sort((a, b) => {
    if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
    const ta = Date.parse(a.updatedAt || "") || 0;
    const tb = Date.parse(b.updatedAt || "") || 0;
    if (tb !== ta) return tb - ta;
    return (a.name || "").localeCompare(b.name || "", "zh");
  });
}

/**
 * Href for a card in a worldline collection.
 * Own → /character/:id. Others → shared read-only path for that worldline.
 */
export function sharedWorldlineCharacterHref(
  viewerId: string,
  ownerId: string,
  characterId: string,
  worldlineId: string
): string {
  if (canEditSharedAresriaCard(viewerId, ownerId)) {
    return "/character/" + characterId;
  }
  return (
    worldlineCollectionPath(worldlineId) +
    "/character/" +
    encodeURIComponent(ownerId) +
    "/" +
    encodeURIComponent(characterId)
  );
}

/**
 * Find a character published into the given characterWorld.
 * Returns null when missing or in a different world (private worlds stay private).
 */
export function findPublishedWorldlineCharacter(
  characters: Character[] | null | undefined,
  characterId: string,
  characterWorld: string
): Character | null {
  const id = String(characterId || "").trim();
  if (!id) return null;
  const found = (characters || []).find((c) => c.id === id);
  if (!found) return null;
  if (!matchesCharacterWorld(found.world, characterWorld)) return null;
  return found;
}

/** Fantasy characterWorld helper. */
export function isAresriaCharacterWorld(world?: string | null): boolean {
  return matchesCharacterWorld(world, "Aresria");
}

export function isPersonalAresriaWorld(world: {
  name?: string | null;
}): boolean {
  return isAresriaCharacterWorld(world?.name);
}
