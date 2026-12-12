/**
 * Aresria gacha (抽卡) — rarity bands + draw from the public roster.
 * Each pull samples existing roster rows (uniform, with replacement).
 * Rarity comes from that row's 出身总分. Pulls never write the roster or claim.
 */

import { mulberry32, type AresriaRoster, type AresriaRosterRow, type ClaimStatus } from "./aresriaRoster";

/** Provisional rarity cutoffs by 出身总分. Keep in one place to change later. */
export const GACHA_RARITY_BANDS = [
  { rarity: "N" as const, min: -Infinity, max: 2, label: "N" },
  { rarity: "R" as const, min: 3, max: 6, label: "R" },
  { rarity: "SR" as const, min: 7, max: 10, label: "SR" },
  { rarity: "SSR" as const, min: 11, max: 15, label: "SSR" },
  { rarity: "UR" as const, min: 16, max: Infinity, label: "UR" },
] as const;

export type GachaRarity = (typeof GACHA_RARITY_BANDS)[number]["rarity"];

export const GACHA_PULL_COUNTS = [1, 10] as const;
export type GachaPullCount = (typeof GACHA_PULL_COUNTS)[number];

export interface GachaCard {
  slotId: number;
  race: string;
  raceEn: string;
  raceScore: number;
  occupation: string;
  occupationEn: string;
  occupationScore: number;
  surname: string;
  surnameEn: string;
  surnameScore: number;
  total: number;
  rarity: GachaRarity;
  status: ClaimStatus;
  character: string;
  characterId: string;
  author: string;
  authorId: string;
  imageUrl: string | null;
  href: string | null;
}

export interface GachaPullResult {
  ok: true;
  cards: GachaCard[];
  seed: number;
  count: GachaPullCount;
}

export type GachaDrawResult = GachaPullResult | { ok: false; error: string };

export function rarityForTotal(total: number): GachaRarity {
  for (const band of GACHA_RARITY_BANDS) {
    if (total >= band.min && total <= band.max) return band.rarity;
  }
  return "N";
}

export function rarityBandDescriptions(): { rarity: GachaRarity; rule: string }[] {
  return GACHA_RARITY_BANDS.map((b) => {
    let rule: string;
    if (!Number.isFinite(b.min) && Number.isFinite(b.max)) rule = "总分 ≤ " + b.max;
    else if (Number.isFinite(b.min) && !Number.isFinite(b.max)) rule = "总分 ≥ " + b.min;
    else rule = "总分 " + b.min + "–" + b.max;
    return { rarity: b.rarity, rule };
  });
}

export function isGachaPullCount(n: unknown): n is GachaPullCount {
  return n === 1 || n === 10;
}

function choiceRow(rng: () => number, rows: AresriaRosterRow[]): AresriaRosterRow {
  return rows[Math.floor(rng() * rows.length)]!;
}

export function rosterRowToGachaCard(row: AresriaRosterRow): GachaCard {
  const total = Number(row.total);
  return {
    slotId: row.id,
    race: row.race,
    raceEn: row.raceEn || "",
    raceScore: row.raceScore,
    occupation: row.occupation,
    occupationEn: row.occupationEn || "",
    occupationScore: row.occupationScore,
    surname: row.surname,
    surnameEn: row.surnameEn || "",
    surnameScore: row.surnameScore,
    total,
    rarity: rarityForTotal(total),
    status: row.status,
    character: row.character || "",
    characterId: row.characterId || "",
    author: row.author || "",
    authorId: row.authorId || "",
    imageUrl: null,
    href: null,
  };
}

export function drawGacha(
  roster: AresriaRoster,
  count: GachaPullCount,
  seed?: number
): GachaDrawResult {
  if (!isGachaPullCount(count)) {
    return { ok: false, error: "抽取次数只能是 1 或 10" };
  }
  const rows = roster.rows || [];
  if (!rows.length) {
    return { ok: false, error: "名单为空，无法抽卡" };
  }
  const actualSeed =
    seed !== undefined && Number.isFinite(seed)
      ? Math.trunc(seed) >>> 0
      : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const rng = mulberry32(actualSeed);
  const cards: GachaCard[] = [];
  for (let i = 0; i < count; i++) {
    cards.push(rosterRowToGachaCard(choiceRow(rng, rows)));
  }
  return { ok: true, cards, seed: actualSeed, count };
}

export function pickCharacterImage(character: {
  avatar?: string;
  gallery?: { url?: string; thumbUrl?: string }[];
}): string | null {
  const avatar = (character.avatar || "").trim();
  if (avatar) return avatar;
  const gallery = character.gallery || [];
  for (const g of gallery) {
    const u = (g.thumbUrl || g.url || "").trim();
    if (u) return u;
  }
  return null;
}

export function resolveGachaHref(input: {
  viewerId: string;
  authorId: string;
  characterId: string;
  shareId: string | null;
}): string | null {
  const { viewerId, authorId, characterId, shareId } = input;
  if (!characterId) return null;
  if (authorId && viewerId && authorId === viewerId) {
    return "/character/" + characterId;
  }
  if (shareId) {
    return "/shared/" + shareId + "/character/" + characterId;
  }
  return null;
}

export const GACHA_RARITY_STYLE: Record<
  GachaRarity,
  { badge: string; glow: string; border: string; label: string; colorName: string }
> = {
  N: {
    badge: "bg-neutral-500 text-white",
    glow: "shadow-neutral-300/40",
    border: "border-neutral-300",
    label: "普通",
    colorName: "灰白",
  },
  R: {
    badge: "bg-blue-600 text-white",
    glow: "shadow-blue-400/50",
    border: "border-blue-400",
    label: "稀有",
    colorName: "蓝",
  },
  SR: {
    badge: "bg-purple-600 text-white",
    glow: "shadow-purple-400/60",
    border: "border-purple-400",
    label: "超稀有",
    colorName: "紫",
  },
  SSR: {
    badge: "bg-amber-400 text-amber-950",
    glow: "shadow-amber-300/70",
    border: "border-amber-300",
    label: "精选",
    colorName: "金",
  },
  UR: {
    badge: "bg-gradient-to-r from-red-500 via-amber-300 via-30% via-lime-300 via-55% via-cyan-400 to-fuchsia-500 text-black",
    glow: "shadow-fuchsia-400/70",
    border: "border-transparent bg-clip-padding",
    label: "传说",
    colorName: "彩虹",
  },
};

export const GACHA_REVEAL_FLASH: Record<GachaRarity, string> = {
  N: "bg-gradient-to-br from-neutral-200 via-neutral-400 to-neutral-700",
  R: "bg-gradient-to-br from-blue-400 via-blue-600 to-blue-900",
  SR: "bg-gradient-to-br from-purple-400 via-purple-600 to-indigo-900",
  SSR: "bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-700",
  UR: "bg-gradient-to-br from-red-500 via-amber-300 via-lime-300 via-cyan-400 to-fuchsia-500",
};

export function highestRarity(cards: { rarity: GachaRarity }[]): GachaRarity {
  const order: GachaRarity[] = ["N", "R", "SR", "SSR", "UR"];
  let best: GachaRarity = "N";
  for (const c of cards) {
    if (order.indexOf(c.rarity) > order.indexOf(best)) best = c.rarity;
  }
  return best;
}
