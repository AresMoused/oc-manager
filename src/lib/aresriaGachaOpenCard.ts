/**
 * Open a character card from a gacha result (after the user confirms).
 *
 *  - character pool: the result is a fresh 种族·职业·姓氏 combination with no card.
 *    Confirming creates the current user's own card in this worldline's
 *    character world (no roster write, no claim). Re-opening the same result
 *    returns the card created earlier.
 *  - image / event pools: the result is a claimed roster card.
 *      * owned by the viewer  -> open it for editing
 *      * owned by someone else -> read-only view (claim rules give no ownership
 *        of another user's claimed card, so no copy is created)
 *
 * Cards created here have no image, so the publish 凑币 rule (real image
 * required) is not bypassed: coins are only granted later by the normal
 * /api/data publish sync once the card has an image.
 */
import {
  ensureAresriaWorld,
  placeholderCharacterName,
  type AresriaRoster,
} from "./aresriaRoster";
import { defaultCharacter, type Character } from "./types";
import type { WorldMeta } from "./worlds";

/** Same prefix as claim cards so a stale browser save cannot drop the new card. */
export const GACHA_CARD_ID_PREFIX = "aresria-gacha-";

export type GachaOpenPool = "character" | "image" | "event";

export interface GachaOpenRequest {
  pool: GachaOpenPool;
  /** Stable key of one result in one draw, e.g. "<seed>:<index>". */
  resultKey: string;
  slotId: number;
  race: string;
  occupation: string;
  surname: string;
  surnameEn: string;
  raceScore: number;
  occupationScore: number;
  surnameScore: number;
  total: number;
  rarity: string;
  characterId: string;
  authorId: string;
}

export type GachaOpenDecision =
  | { kind: "create" }
  | { kind: "own"; characterId: string }
  | { kind: "other"; ownerId: string; characterId: string }
  | { kind: "error"; status: number; error: string };

const KEY_RE = /^[A-Za-z0-9:_-]{1,80}$/;

function str(v: unknown, max = 120): string {
  return typeof v === "string" ? v.trim().slice(0, max) : v == null ? "" : String(v).trim().slice(0, max);
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function parseGachaOpenRequest(body: Record<string, unknown>): GachaOpenRequest | { error: string } {
  const pool = str(body.pool);
  if (pool !== "character" && pool !== "image" && pool !== "event") {
    return { error: "请选择有效卡池" };
  }
  const resultKey = str(body.resultKey, 80);
  if (!KEY_RE.test(resultKey)) return { error: "抽卡结果标识无效" };
  const card = (body.card && typeof body.card === "object" ? body.card : {}) as Record<string, unknown>;
  return {
    pool,
    resultKey,
    slotId: Math.trunc(num(card.slotId)),
    race: str(card.race),
    occupation: str(card.occupation),
    surname: str(card.surname),
    surnameEn: str(card.surnameEn),
    raceScore: num(card.raceScore),
    occupationScore: num(card.occupationScore),
    surnameScore: num(card.surnameScore),
    total: num(card.total),
    rarity: str(card.rarity, 8),
    characterId: str(card.characterId, 200),
    authorId: str(card.authorId, 200),
  };
}

export function gachaPullMarker(worldlineId: string, resultKey: string): string {
  return worldlineId + ":" + resultKey;
}

type MarkedCharacter = Character & { gachaPullKey?: string };

export function findCardForPull(characters: Character[], marker: string): Character | undefined {
  return characters.find((c) => (c as MarkedCharacter).gachaPullKey === marker);
}

/** Decide what confirming one result does. `roster` is this worldline's roster. */
export function decideGachaOpen(
  req: GachaOpenRequest,
  viewerId: string,
  roster: AresriaRoster
): GachaOpenDecision {
  if (req.pool === "character") {
    if (!req.race || !req.occupation || !req.surname) {
      return { kind: "error", status: 400, error: "抽卡结果缺少种族、职业或姓氏" };
    }
    return { kind: "create" };
  }
  if (!req.characterId || req.slotId < 1) {
    return { kind: "error", status: 400, error: "这个结果没有对应的角色卡" };
  }
  const row = (roster.rows || []).find((r) => r.id === req.slotId);
  if (
    !row ||
    row.status !== "已认领" ||
    String(row.characterId || "") !== req.characterId ||
    (req.authorId && String(row.authorId || "") !== req.authorId)
  ) {
    return { kind: "error", status: 404, error: "这张角色卡已不在本世界线的已认领名单中" };
  }
  const ownerId = String(row.authorId || "");
  if (!ownerId) return { kind: "error", status: 404, error: "找不到这张角色卡的作者" };
  if (ownerId === viewerId) return { kind: "own", characterId: req.characterId };
  return { kind: "other", ownerId, characterId: req.characterId };
}

export function buildGachaPullCharacter(input: {
  id: string;
  req: GachaOpenRequest;
  marker: string;
  authorName: string;
  characterWorld: string;
  worldlineName?: string;
  now?: string;
}): Character {
  const now = input.now || new Date().toISOString();
  const req = input.req;
  const characterWorld = String(input.characterWorld || "Aresria").trim() || "Aresria";
  const surname = req.surnameEn ? req.surname + "（" + req.surnameEn + "）" : req.surname;
  const note =
    "由「" +
    (input.worldlineName || characterWorld) +
    "」角色创作卡池的抽卡结果创建。" +
    "组合：种族 " +
    req.race +
    " / 职业 " +
    req.occupation +
    " / 姓氏 " +
    req.surname +
    "（出身总分 " +
    req.total +
    (req.rarity ? "，" + req.rarity : "") +
    "）。名字请自行填写，可用 AI 辅助填写其余设定。";
  const card: MarkedCharacter = {
    id: input.id,
    ...defaultCharacter(),
    name: placeholderCharacterName(req.surname),
    race: req.race,
    identity: req.occupation,
    affiliation: surname,
    world: characterWorld,
    playerName: input.authorName,
    sheetRole: "pc",
    residence: characterWorld,
    story: note,
    gachaPullKey: input.marker,
    createdAt: now,
    updatedAt: now,
  };
  return card;
}

export function ensureWorldForGachaCard(
  worlds: WorldMeta[],
  characterWorld: string,
  now = new Date().toISOString()
): WorldMeta[] {
  return ensureAresriaWorld(worlds, now, characterWorld);
}
