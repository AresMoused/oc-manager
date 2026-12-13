/**
 * Aresria gacha — three real pools + rarity + probability preview helpers.
 *
 * Pools:
 *  - character: new race+occupation+surname from the library (existing draw rules)
 *  - image: uniform sample of already-claimed character cards
 *  - event: weighted claimed cards from admin event-pool config (after startAt)
 *
 * Pulls never write the roster, never claim, never deduct currency, no pity.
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

/** Draw new combinations from the library (same rules as admin generate). */
export function drawCharacterPool(
  library: AresriaLibrary,
  count: GachaPullCount,
  seed?: number
): GachaDrawResult {
  if (!isGachaPullCount(count)) {
    return { ok: false, error: "抽取次数只能是 1 或 10" };
  }
  const actual = actualSeed(seed);
  const rng = mulberry32(actual);
  const weights = library.scoreWeights || {};
  const races = cityPool(library.races);
  const jobs = cityPool(library.occupations);
  const surnames = cityPool(library.surnames);
  if (!races.length) return { ok: false, error: "资料库没有可用的种族" };
  if (!jobs.length) return { ok: false, error: "资料库没有可用的职业" };
  if (!surnames.length) return { ok: false, error: "资料库没有可用的姓氏" };
  try {
    const rc = drawColumnConstrained(rng, races, weights, count);
    const jc = drawColumnConstrained(rng, jobs, weights, count);
    const sc = drawColumnConstrained(rng, surnames, weights, count);
    const cards: GachaCard[] = [];
    for (let i = 0; i < count; i++) {
      cards.push(rosterRowToGachaCard(toEphemeralRow(rc[i]!, jc[i]!, sc[i]!), "character"));
    }
    return { ok: true, pool: "character", cards, seed: actual, count };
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
  rarityRates: PoolRarityRate[];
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
 * - Per-entry draw probabilities via entryProbabilities (same as generate).
 * - Rarity = P(total in band) over independent race×occupation×surname product.
 * Does not enumerate every triple in the UI — only column rates + rarity totals.
 */
export function previewCharacterPool(library: AresriaLibrary): CharacterPoolPreview {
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

  const rarityRates = emptyRarityRates().map((x) => ({
    ...x,
    rate: rarityAcc[x.rarity] || 0,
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
    note: "每次抽取会独立抽出种族、职业、姓氏各一项组成一条结果；下方列出各列自身抽取概率与组合稀有度概率，不枚举全部组合。",
    rarityRates,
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
