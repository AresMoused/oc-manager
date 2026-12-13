/**
 * Aresria gacha — three real pools + rarity + probability preview helpers.
 *
 * Pools:
 *  - character: rarity-first (WW-like rates + pity), then library combo in that band
 *  - image: uniform sample of already-claimed character cards
 *  - event: weighted claimed cards from admin event-pool config (after startAt)
 *
 * Currency / pity persistence live in aresriaGachaEconomy(+Server).
 * Pulls never write the roster and never claim.
 */

import {
  drawColumnConstrained,
  entryProbabilities,
} from "./aresriaGenerate";
import {
  drawEventEntries,
  eventEntryRates,
  eventPoolStatus,
  isEventPoolOpen,
  type EventPoolConfig,
  type EventPoolEntry,
} from "./aresriaEventPool";
import {
  mulberry32,
  normalizeRow,
  type AresriaLibrary,
  type AresriaLibraryEntry,
  type AresriaRoster,
  type AresriaRosterRow,
  type ClaimStatus,
} from "./aresriaRoster";
import {
  LOWER_BASE_RATE,
  SSR_BASE_RATE,
  SSR_CONSOLIDATED_RATE,
  SSR_PITY,
  UR_BASE_RATE,
  UR_CONSOLIDATED_RATE,
  UR_HARD_PITY,
  UR_SOFT_PITY_START,
  UR_SOFT_PITY_STEP,
  emptyCharacterPity,
  rollCharacterRarity,
  type CharacterPoolPity,
} from "./aresriaGachaEconomy";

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

export const GACHA_POOL_IDS = ["character", "image", "event"] as const;
export type GachaPoolId = (typeof GACHA_POOL_IDS)[number];

export const GACHA_POOL_META: Record<
  GachaPoolId,
  { id: GachaPoolId; title: string; subtitle: string; accent: string }
> = {
  character: {
    id: "character",
    title: "角色创作卡池",
    subtitle: "从资料库抽取新的种族·职业·姓氏组合",
    accent: "#fbbf24",
  },
  image: {
    id: "image",
    title: "图片创作卡池",
    subtitle: "从已认领角色卡中抽取",
    accent: "#a78bfa",
  },
  event: {
    id: "event",
    title: "活动限定卡池",
    subtitle: "管理员设定开始时间与出现几率",
    accent: "#38bdf8",
  },
};

export interface GachaCard {
  pool: GachaPoolId;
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
  pool: GachaPoolId;
  cards: GachaCard[];
  seed: number;
  count: GachaPullCount;
  /** Character-pool pity after this draw (other pools leave it unchanged). */
  characterPity?: CharacterPoolPity;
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

export function isGachaPoolId(v: unknown): v is GachaPoolId {
  return v === "character" || v === "image" || v === "event";
}

function cityPool(rows: AresriaLibraryEntry[] | undefined): AresriaLibraryEntry[] {
  return (rows || []).filter((r) => r.cityResident !== false);
}

function choiceRow(rng: () => number, rows: AresriaRosterRow[]): AresriaRosterRow {
  return rows[Math.floor(rng() * rows.length)]!;
}

function actualSeed(seed?: number): number {
  return seed !== undefined && Number.isFinite(seed)
    ? Math.trunc(seed) >>> 0
    : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export function rosterRowToGachaCard(row: AresriaRosterRow, pool: GachaPoolId): GachaCard {
  const total = Number(row.total);
  return {
    pool,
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

/** Claimed roster rows that have a character card binding. */
export function claimedCharacterRows(roster: AresriaRoster): AresriaRosterRow[] {
  return (roster.rows || []).filter(
    (r) => r.status === "已认领" && String(r.characterId || "").trim() !== ""
  );
}

function toEphemeralRow(
  race: AresriaLibraryEntry,
  job: AresriaLibraryEntry,
  surname: AresriaLibraryEntry
): AresriaRosterRow {
  return normalizeRow({
    id: 0,
    race: race.name,
    raceEn: race.nameEn || "",
    raceScore: Number(race.score),
    occupation: job.name,
    occupationEn: job.nameEn || "",
    occupationScore: Number(job.score),
    surname: surname.name,
    surnameEn: surname.nameEn || "",
    surnameScore: Number(surname.score),
    status: "未认领",
  });
}

/** Library-derived rarity probabilities via independent column product (legacy). */
export function libraryRarityRates(
  library: AresriaLibrary
): Record<GachaRarity, number> {
  const weights = library.scoreWeights || {};
  const races = cityPool(library.races);
  const jobs = cityPool(library.occupations);
  const surnames = cityPool(library.surnames);
  const pr = entryProbabilities(races, weights, 1);
  const pj = entryProbabilities(jobs, weights, 1);
  const ps = entryProbabilities(surnames, weights, 1);
  const rarityAcc: Record<GachaRarity, number> = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
  for (const r of races) {
    const prR = pr.get(r) || 0;
    if (prR <= 0) continue;
    for (const j of jobs) {
      const prJ = pj.get(j) || 0;
      if (prJ <= 0) continue;
      for (const s of surnames) {
        const prS = ps.get(s) || 0;
        if (prS <= 0) continue;
        const total = Number(r.score) + Number(j.score) + Number(s.score);
        rarityAcc[rarityForTotal(total)] += prR * prJ * prS;
      }
    }
  }
  return rarityAcc;
}

/**
 * Split the 93.2% lower tier among N/R/SR in proportion to their library-derived
 * probabilities among N+R+SR. Falls back to equal thirds when the library is empty.
 */
export function lowerTierWeightsFromLibrary(
  library: AresriaLibrary
): Record<"N" | "R" | "SR", number> {
  const rates = libraryRarityRates(library);
  const sum = (rates.N || 0) + (rates.R || 0) + (rates.SR || 0);
  if (sum <= 0) return { N: 1 / 3, R: 1 / 3, SR: 1 / 3 };
  return { N: rates.N / sum, R: rates.R / sum, SR: rates.SR / sum };
}

type WeightedCombo = {
  race: AresriaLibraryEntry;
  job: AresriaLibraryEntry;
  surname: AresriaLibraryEntry;
  weight: number;
};

function buildBandCombos(
  library: AresriaLibrary,
  rarity: GachaRarity
): WeightedCombo[] {
  const weights = library.scoreWeights || {};
  const races = cityPool(library.races);
  const jobs = cityPool(library.occupations);
  const surnames = cityPool(library.surnames);
  const pr = entryProbabilities(races, weights, 1);
  const pj = entryProbabilities(jobs, weights, 1);
  const ps = entryProbabilities(surnames, weights, 1);
  const band = GACHA_RARITY_BANDS.find((b) => b.rarity === rarity)!;
  const out: WeightedCombo[] = [];
  for (const r of races) {
    const wr = pr.get(r) || 0;
    if (wr <= 0) continue;
    for (const j of jobs) {
      const wj = pj.get(j) || 0;
      if (wj <= 0) continue;
      for (const s of surnames) {
        const ws = ps.get(s) || 0;
        if (ws <= 0) continue;
        const total = Number(r.score) + Number(j.score) + Number(s.score);
        if (total < band.min || total > band.max) continue;
        out.push({ race: r, job: j, surname: s, weight: wr * wj * ws });
      }
    }
  }
  return out;
}

const RARITY_FALLBACK_ORDER: GachaRarity[] = ["UR", "SSR", "SR", "R", "N"];

function nearestBands(target: GachaRarity): GachaRarity[] {
  const i = RARITY_FALLBACK_ORDER.indexOf(target);
  const ranked = [...RARITY_FALLBACK_ORDER].sort(
    (a, b) =>
      Math.abs(RARITY_FALLBACK_ORDER.indexOf(a) - i) -
        Math.abs(RARITY_FALLBACK_ORDER.indexOf(b) - i) ||
      RARITY_FALLBACK_ORDER.indexOf(a) - RARITY_FALLBACK_ORDER.indexOf(b)
  );
  return ranked;
}

function pickWeightedCombo(rng: () => number, combos: WeightedCombo[]): WeightedCombo | null {
  if (!combos.length) return null;
  const total = combos.reduce((a, c) => a + c.weight, 0);
  if (total <= 0) return combos[Math.floor(rng() * combos.length)] || null;
  let x = rng() * total;
  for (const c of combos) {
    x -= c.weight;
    if (x <= 0) return c;
  }
  return combos[combos.length - 1] || null;
}

/**
 * Pick a race/occupation/surname combination whose 出身总分 falls in the rarity
 * band, weighted by the product of library entry probabilities. If the band is
 * empty, fall back to the nearest available band (never crash).
 */
export function pickCombinationForRarity(
  rng: () => number,
  library: AresriaLibrary,
  rarity: GachaRarity
): { race: AresriaLibraryEntry; job: AresriaLibraryEntry; surname: AresriaLibraryEntry; rarity: GachaRarity } {
  for (const band of nearestBands(rarity)) {
    const combos = buildBandCombos(library, band);
    const picked = pickWeightedCombo(rng, combos);
    if (picked) {
      return { race: picked.race, job: picked.job, surname: picked.surname, rarity: band };
    }
  }
  // Absolute last resort: any city entries ignoring band
  const races = cityPool(library.races);
  const jobs = cityPool(library.occupations);
  const surnames = cityPool(library.surnames);
  if (!races.length || !jobs.length || !surnames.length) {
    throw new Error("资料库没有可用的种族/职业/姓氏");
  }
  const race = races[Math.floor(rng() * races.length)]!;
  const job = jobs[Math.floor(rng() * jobs.length)]!;
  const surname = surnames[Math.floor(rng() * surnames.length)]!;
  const total = Number(race.score) + Number(job.score) + Number(surname.score);
  return { race, job, surname, rarity: rarityForTotal(total) };
}

export interface DrawCharacterPoolOptions {
  seed?: number;
  pity?: CharacterPoolPity;
}

/**
 * Character creation pool: roll rarity with WW-like rates + pity, then pick a
 * library combination in that 出身总分 band.
 */
export function drawCharacterPool(
  library: AresriaLibrary,
  count: GachaPullCount,
  seedOrOpts?: number | DrawCharacterPoolOptions
): GachaDrawResult {
  if (!isGachaPullCount(count)) {
    return { ok: false, error: "抽取次数只能是 1 或 10" };
  }
  const opts: DrawCharacterPoolOptions =
    typeof seedOrOpts === "number" || seedOrOpts === undefined
      ? { seed: seedOrOpts }
      : seedOrOpts || {};
  const actual = actualSeed(opts.seed);
  const rng = mulberry32(actual);
  const races = cityPool(library.races);
  const jobs = cityPool(library.occupations);
  const surnames = cityPool(library.surnames);
  if (!races.length) return { ok: false, error: "资料库没有可用的种族" };
  if (!jobs.length) return { ok: false, error: "资料库没有可用的职业" };
  if (!surnames.length) return { ok: false, error: "资料库没有可用的姓氏" };

  const lower = lowerTierWeightsFromLibrary(library);
  let pity = { ...(opts.pity || emptyCharacterPity()) };
  const cards: GachaCard[] = [];
  const bandCache = new Map<GachaRarity, WeightedCombo[]>();
  const comboFromCache = (rarity: GachaRarity) => {
    for (const band of nearestBands(rarity)) {
      let combos = bandCache.get(band);
      if (!combos) {
        combos = buildBandCombos(library, band);
        bandCache.set(band, combos);
      }
      const picked = pickWeightedCombo(rng, combos);
      if (picked) {
        return { race: picked.race, job: picked.job, surname: picked.surname, rarity: band };
      }
    }
    return pickCombinationForRarity(rng, library, rarity);
  };
  try {
    for (let i = 0; i < count; i++) {
      const rolled = rollCharacterRarity(rng, pity, lower);
      pity = rolled.pity;
      const combo = comboFromCache(rolled.rarity);
      const card = rosterRowToGachaCard(
        toEphemeralRow(combo.race, combo.job, combo.surname),
        "character"
      );
      // Prefer combination band when fallback had to leave the rolled rarity.
      card.rarity = combo.rarity === rolled.rarity ? rolled.rarity : combo.rarity;
      cards.push(card);
    }
    return {
      ok: true,
      pool: "character",
      cards,
      seed: actual,
      count,
      characterPity: pity,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "角色创作卡池抽取失败" };
  }
}

export function drawImagePool(
  roster: AresriaRoster,
  count: GachaPullCount,
  seed?: number
): GachaDrawResult {
  if (!isGachaPullCount(count)) {
    return { ok: false, error: "抽取次数只能是 1 或 10" };
  }
  const rows = claimedCharacterRows(roster);
  if (!rows.length) {
    return { ok: false, error: "暂无已认领角色卡，图片创作卡池无法抽取" };
  }
  const actual = actualSeed(seed);
  const rng = mulberry32(actual);
  const cards: GachaCard[] = [];
  for (let i = 0; i < count; i++) {
    cards.push(rosterRowToGachaCard(choiceRow(rng, rows), "image"));
  }
  return { ok: true, pool: "image", cards, seed: actual, count };
}

export function findClaimedRowForEvent(
  roster: AresriaRoster,
  entry: EventPoolEntry
): AresriaRosterRow | null {
  const rows = claimedCharacterRows(roster);
  if (entry.slotId > 0) {
    const byId = rows.find((r) => r.id === entry.slotId);
    if (byId) return byId;
  }
  return (
    rows.find(
      (r) => r.characterId === entry.characterId && r.authorId === entry.authorId
    ) || null
  );
}

export function drawEventPool(
  roster: AresriaRoster,
  config: EventPoolConfig,
  count: GachaPullCount,
  seed?: number
): GachaDrawResult {
  if (!isGachaPullCount(count)) {
    return { ok: false, error: "抽取次数只能是 1 或 10" };
  }
  const actual = actualSeed(seed);
  const picked = drawEventEntries(config, count, actual);
  if (!picked.ok) return { ok: false, error: picked.error };
  const cards: GachaCard[] = [];
  for (const e of picked.picks) {
    const row = findClaimedRowForEvent(roster, e);
    if (!row) {
      return {
        ok: false,
        error: "活动配置中的角色已不在已认领名单中（" + e.characterId + "）",
      };
    }
    cards.push(rosterRowToGachaCard(row, "event"));
  }
  return { ok: true, pool: "event", cards, seed: actual, count };
}

/** @deprecated Prefer drawCharacterPool / drawImagePool / drawEventPool. */
export function drawGacha(
  roster: AresriaRoster,
  count: GachaPullCount,
  seed?: number
): GachaDrawResult {
  return drawImagePool(roster, count, seed);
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
  /**
   * When no share exists, link other authors' cards to the shared collection
   * for this gacha worldline (e.g. /shared-aresria/aresria/character/...).
   */
  sharedWorldlineId?: string | null;
}): string | null {
  const { viewerId, authorId, characterId, shareId } = input;
  if (!characterId) return null;
  if (authorId && viewerId && authorId === viewerId) {
    return "/character/" + characterId;
  }
  if (shareId) {
    return "/shared/" + shareId + "/character/" + characterId;
  }
  const worldlineId = String(input.sharedWorldlineId || "").trim();
  if (worldlineId && authorId) {
    return (
      "/shared-aresria/" +
      encodeURIComponent(worldlineId) +
      "/character/" +
      encodeURIComponent(authorId) +
      "/" +
      encodeURIComponent(characterId)
    );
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
    badge:
      "bg-gradient-to-r from-red-500 via-amber-300 via-30% via-lime-300 via-55% via-cyan-400 to-fuchsia-500 text-black",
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

// ---------- Probability preview ----------

export interface PoolEntryRate {
  kind: "character" | "race" | "occupation" | "surname" | "rarity";
  id: string;
  name: string;
  nameEn?: string;
  score?: number;
  rarity?: GachaRarity;
  rate: number;
  weight?: number;
  characterId?: string;
  authorId?: string;
  author?: string;
  slotId?: number;
}

export interface PoolRarityRate {
  rarity: GachaRarity;
  rate: number;
  rule: string;
}

export interface CharacterPoolPreview {
  pool: "character";
  note: string;
  /** Soft/hard pity rules shown in the UI. */
  pityRules: string[];
  /** Published base + consolidated rates (not library-derived rarity totals). */
  rarityRates: PoolRarityRate[];
  /** N/R/SR share of the 93.2% lower tier (library-derived proportions). */
  lowerTierSplit: { rarity: "N" | "R" | "SR"; shareOfLower: number; absoluteBase: number }[];
  races: PoolEntryRate[];
  occupations: PoolEntryRate[];
  surnames: PoolEntryRate[];
}

export interface ImagePoolPreview {
  pool: "image";
  note: string;
  open: boolean;
  closedReason?: string;
  rarityRates: PoolRarityRate[];
  characters: PoolEntryRate[];
}

export interface EventPoolPreview {
  pool: "event";
  note: string;
  open: boolean;
  closedReason?: string;
  startAt: string | null;
  title: string;
  rarityRates: PoolRarityRate[];
  characters: PoolEntryRate[];
}

export type PoolPreview = CharacterPoolPreview | ImagePoolPreview | EventPoolPreview;

function bandRule(rarity: GachaRarity): string {
  return rarityBandDescriptions().find((d) => d.rarity === rarity)?.rule || rarity;
}

function emptyRarityRates(): PoolRarityRate[] {
  return GACHA_RARITY_BANDS.map((b) => ({
    rarity: b.rarity,
    rate: 0,
    rule: bandRule(b.rarity),
  }));
}

function sortedRates(list: PoolEntryRate[]): PoolEntryRate[] {
  return [...list].sort((a, b) => b.rate - a.rate || (a.score || 0) - (b.score || 0) || a.name.localeCompare(b.name, "zh"));
}

/**
 * Character-creation preview:
 * - Rarity rows use WW-like base rates (UR 0.8%, SSR 6%, lower 93.2% split).
 * - Shows consolidated 1.8% / 12% and pity rules (soft pity = community estimate).
 * - Column tables are library entry weights used after rarity is chosen.
 */
export function previewCharacterPool(library: AresriaLibrary): CharacterPoolPreview {
  const weights = library.scoreWeights || {};
  const races = cityPool(library.races);
  const jobs = cityPool(library.occupations);
  const surnames = cityPool(library.surnames);
  const pr = entryProbabilities(races, weights, 1);
  const pj = entryProbabilities(jobs, weights, 1);
  const ps = entryProbabilities(surnames, weights, 1);
  const lower = lowerTierWeightsFromLibrary(library);

  const rarityRates: PoolRarityRate[] = [
    {
      rarity: "UR",
      rate: UR_BASE_RATE,
      rule:
        "五星基础 " +
        (UR_BASE_RATE * 100).toFixed(1) +
        "%；综合约 " +
        (UR_CONSOLIDATED_RATE * 100).toFixed(1) +
        "%（含保底）",
    },
    {
      rarity: "SSR",
      rate: SSR_BASE_RATE,
      rule:
        "四星基础 " +
        (SSR_BASE_RATE * 100).toFixed(1) +
        "%；综合约 " +
        (SSR_CONSOLIDATED_RATE * 100).toFixed(1) +
        "%（含十连保底）",
    },
    {
      rarity: "SR",
      rate: LOWER_BASE_RATE * lower.SR,
      rule: "与 R/N 共占余下 " + (LOWER_BASE_RATE * 100).toFixed(1) + "%，按资料库比例分配",
    },
    {
      rarity: "R",
      rate: LOWER_BASE_RATE * lower.R,
      rule: "与 SR/N 共占余下 " + (LOWER_BASE_RATE * 100).toFixed(1) + "%，按资料库比例分配",
    },
    {
      rarity: "N",
      rate: LOWER_BASE_RATE * lower.N,
      rule: "与 SR/R 共占余下 " + (LOWER_BASE_RATE * 100).toFixed(1) + "%，按资料库比例分配",
    },
  ];

  const pityRules = [
    "UR（五星）硬保底：" + UR_HARD_PITY + " 抽内必出",
    "UR 软保底（社群估计，非官方公布）：第 1–" +
      (UR_SOFT_PITY_START - 1) +
      " 抽维持 " +
      (UR_BASE_RATE * 100).toFixed(1) +
      "%，自第 " +
      UR_SOFT_PITY_START +
      " 抽起大约每抽 +" +
      (UR_SOFT_PITY_STEP * 100).toFixed(0) +
      "%",
    "SSR（四星）及以上：每 " + SSR_PITY + " 抽必出（UR 也算满足）",
    "本卡池无 UP / 50/50：每次都是新的资料库组合",
  ];

  const lowerTierSplit = (["SR", "R", "N"] as const).map((rarity) => ({
    rarity,
    shareOfLower: lower[rarity],
    absoluteBase: LOWER_BASE_RATE * lower[rarity],
  }));

  const toCol = (
    kind: "race" | "occupation" | "surname",
    pool: AresriaLibraryEntry[],
    map: Map<AresriaLibraryEntry, number>
  ): PoolEntryRate[] =>
    sortedRates(
      pool
        .map((e) => ({
          kind,
          id: String(e.id || e.name),
          name: e.name,
          nameEn: e.nameEn || "",
          score: Number(e.score),
          rarity: rarityForTotal(Number(e.score)),
          rate: map.get(e) || 0,
        }))
        .filter((x) => x.rate > 0)
    );

  return {
    pool: "character",
    note:
      "先按二游式稀有度概率（含保底）抽出稀有度，再在对应出身总分段内按资料库权重抽取种族·职业·姓氏组合。下方列权重是选定稀有度后的组合参考，不是旧的独立列边际概率。",
    pityRules,
    rarityRates,
    lowerTierSplit,
    races: toCol("race", races, pr),
    occupations: toCol("occupation", jobs, pj),
    surnames: toCol("surname", surnames, ps),
  };
}

export function previewImagePool(roster: AresriaRoster): ImagePoolPreview {
  const rows = claimedCharacterRows(roster);
  if (!rows.length) {
    return {
      pool: "image",
      note: "从已认领角色卡中等概率抽取。",
      open: false,
      closedReason: "暂无已认领角色卡",
      rarityRates: emptyRarityRates(),
      characters: [],
    };
  }
  const n = rows.length;
  const rarityAcc: Record<GachaRarity, number> = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
  const characters: PoolEntryRate[] = rows.map((r) => {
    const rarity = rarityForTotal(Number(r.total));
    rarityAcc[rarity] += 1 / n;
    return {
      kind: "character",
      id: r.characterId || String(r.id),
      name: r.character || r.surname + "·" + r.race,
      rarity,
      rate: 1 / n,
      score: Number(r.total),
      characterId: r.characterId,
      authorId: r.authorId,
      author: r.author,
      slotId: r.id,
    };
  });
  // Group display order: by rarity descending then name
  const order: GachaRarity[] = ["UR", "SSR", "SR", "R", "N"];
  characters.sort(
    (a, b) =>
      order.indexOf(a.rarity || "N") - order.indexOf(b.rarity || "N") ||
      a.name.localeCompare(b.name, "zh")
  );
  return {
    pool: "image",
    note: "从已认领角色卡中等概率抽取；有图时结果卡显示角色图，抽卡结束后可按权限打开角色卡。",
    open: true,
    rarityRates: emptyRarityRates().map((x) => ({ ...x, rate: rarityAcc[x.rarity] || 0 })),
    characters,
  };
}

export function previewEventPool(
  roster: AresriaRoster,
  config: EventPoolConfig,
  now = new Date()
): EventPoolPreview {
  const status = eventPoolStatus(config, now);
  const rates = eventEntryRates(config);
  const rarityAcc: Record<GachaRarity, number> = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
  const characters: PoolEntryRate[] = [];
  for (const { entry, rate } of rates) {
    const row = findClaimedRowForEvent(roster, entry);
    const total = row ? Number(row.total) : 0;
    const rarity = rarityForTotal(total);
    rarityAcc[rarity] += rate;
    characters.push({
      kind: "character",
      id: entry.characterId,
      name: (row?.character || (row ? row.surname + "·" + row.race : "") || entry.characterId),
      rarity,
      rate,
      weight: entry.weight,
      score: total,
      characterId: entry.characterId,
      authorId: entry.authorId,
      author: row?.author || "",
      slotId: row?.id || entry.slotId,
    });
  }
  const order: GachaRarity[] = ["UR", "SSR", "SR", "R", "N"];
  characters.sort(
    (a, b) =>
      b.rate - a.rate ||
      order.indexOf(a.rarity || "N") - order.indexOf(b.rarity || "N") ||
      a.name.localeCompare(b.name, "zh")
  );
  return {
    pool: "event",
    note: "活动限定卡池按管理员设定的相对权重抽取已认领角色卡。",
    open: status.open,
    closedReason: status.open ? undefined : status.reason,
    startAt: config.startAt,
    title: config.title || GACHA_POOL_META.event.title,
    rarityRates: emptyRarityRates().map((x) => ({ ...x, rate: rarityAcc[x.rarity] || 0 })),
    characters,
  };
}

export function poolAvailability(
  pool: GachaPoolId,
  roster: AresriaRoster,
  config: EventPoolConfig,
  now = new Date()
): { open: boolean; reason: string } {
  if (pool === "character") return { open: true, reason: "" };
  if (pool === "image") {
    const n = claimedCharacterRows(roster).length;
    if (!n) return { open: false, reason: "暂无已认领角色卡，无法抽取" };
    return { open: true, reason: "" };
  }
  const s = eventPoolStatus(config, now);
  return { open: s.open, reason: s.reason };
}

export { isEventPoolOpen };
