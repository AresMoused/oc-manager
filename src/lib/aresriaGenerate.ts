/**
 * Admin generation of additional Aresria roster slots.
 * Same library and draw rules as aresria/generate_roster.py:
 *  - only entries with cityResident !== false
 *  - score weights belong to scores; when the weights sum to the requested
 *    count they are used as exact counts (then shuffled), otherwise each slot
 *    draws a score by weight
 *  - within a score, entries are drawn uniformly
 *  - race, occupation and surname are drawn independently
 * Constraints (allowed names, score ranges) filter the pools first; scores left
 * with no candidate are dropped and the remaining weights renormalised.
 * Combination limits restrict which (race, occupation, surname) triples may
 * appear; triples are drawn with probability proportional to the product of the
 * three independent draw probabilities.
 */
import {
  mulberry32,
  normalizeRow,
  type AresriaLibrary,
  type AresriaLibraryEntry,
  type AresriaRoster,
  type AresriaRosterRow,
} from "./aresriaRoster";

export interface ScoreRange {
  min?: number;
  max?: number;
}

export interface GenerateCombination {
  race?: string;
  occupation?: string;
  surname?: string;
}

export interface GenerateOptions {
  count: number;
  races?: string[];
  occupations?: string[];
  surnames?: string[];
  raceScore?: ScoreRange;
  occupationScore?: ScoreRange;
  surnameScore?: ScoreRange;
  combinations?: GenerateCombination[];
  seed?: number;
}

export const GENERATE_MAX_COUNT = 500;

type Col = "race" | "occupation" | "surname";

function cityPool(rows: AresriaLibraryEntry[] | undefined): AresriaLibraryEntry[] {
  return (rows || []).filter((r) => r.cityResident !== false);
}

function inRange(score: number, range?: ScoreRange): boolean {
  if (!range) return true;
  if (typeof range.min === "number" && score < range.min) return false;
  if (typeof range.max === "number" && score > range.max) return false;
  return true;
}

function filterPool(
  rows: AresriaLibraryEntry[],
  names: string[] | undefined,
  range: ScoreRange | undefined
): AresriaLibraryEntry[] {
  const allow = names && names.length ? new Set(names) : null;
  return rows.filter((r) => (!allow || allow.has(r.name)) && inRange(Number(r.score), range));
}

function groupByScore(rows: AresriaLibraryEntry[]): Map<number, AresriaLibraryEntry[]> {
  const by = new Map<number, AresriaLibraryEntry[]>();
  for (const r of rows) {
    const s = Number(r.score);
    const list = by.get(s) || [];
    list.push(r);
    by.set(s, list);
  }
  return by;
}

function choice<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function shuffle<T>(rng: () => number, arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}

/** Probability of drawing each entry of one column. */
export function entryProbabilities(
  pool: AresriaLibraryEntry[],
  weights: Record<string, number>,
  count: number
): Map<AresriaLibraryEntry, number> {
  const by = groupByScore(pool);
  const scores = Object.keys(weights)
    .map(Number)
    .sort((a, b) => a - b)
    .filter((s) => (by.get(s) || []).length > 0);
  const w = scores.map((s) => Math.max(0, Number(weights[String(s)]) || 0));
  const totalW = w.reduce((a, b) => a + b, 0);
  const out = new Map<AresriaLibraryEntry, number>();
  if (!scores.length || totalW <= 0) return out;
  scores.forEach((s, i) => {
    const list = by.get(s)!;
    const pScore = w[i]! / totalW;
    for (const e of list) out.set(e, (out.get(e) || 0) + pScore / list.length);
  });
  return out;
}

/** Draw one column following generate_roster.py rules. */
export function drawColumnConstrained(
  rng: () => number,
  pool: AresriaLibraryEntry[],
  weights: Record<string, number>,
  count: number
): AresriaLibraryEntry[] {
  const by = groupByScore(pool);
  const scores = Object.keys(weights)
    .map(Number)
    .sort((a, b) => a - b)
    .filter((s) => (by.get(s) || []).length > 0);
  if (!scores.length) throw new Error("没有符合条件的资料");
  const counts = scores.map((s) => Number(weights[String(s)]) || 0);
  const picked: AresriaLibraryEntry[] = [];
  if (counts.reduce((a, b) => a + b, 0) === count) {
    scores.forEach((s, i) => {
      for (let k = 0; k < counts[i]!; k++) picked.push(choice(rng, by.get(s)!));
    });
    shuffle(rng, picked);
    return picked;
  }
  const totalW = counts.reduce((a, b) => a + b, 0);
  if (totalW <= 0) throw new Error("符合条件的分数权重为 0");
  for (let i = 0; i < count; i++) {
    let r = rng() * totalW;
    let score = scores[scores.length - 1]!;
    for (let j = 0; j < scores.length; j++) {
      r -= counts[j]!;
      if (r <= 0) {
        score = scores[j]!;
        break;
      }
    }
    picked.push(choice(rng, by.get(score)!));
  }
  return picked;
}

function comboMatches(
  c: GenerateCombination,
  race: AresriaLibraryEntry,
  job: AresriaLibraryEntry,
  surname: AresriaLibraryEntry
): boolean {
  if (c.race && c.race !== race.name) return false;
  if (c.occupation && c.occupation !== job.name) return false;
  if (c.surname && c.surname !== surname.name) return false;
  return !!(c.race || c.occupation || c.surname);
}

function toRow(id: number, race: AresriaLibraryEntry, job: AresriaLibraryEntry, surname: AresriaLibraryEntry): AresriaRosterRow {
  return normalizeRow({
    id,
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

export type GenerateResult =
  | { ok: true; rows: AresriaRosterRow[]; seed: number; startId: number }
  | { ok: false; error: string };

export function normalizeGenerateOptions(raw: unknown): GenerateOptions | { error: string } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const count = Number(o.count);
  if (!Number.isInteger(count) || count < 1 || count > GENERATE_MAX_COUNT) {
    return { error: `生成数量必须是 1 到 ${GENERATE_MAX_COUNT} 的整数` };
  }
  const names = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : undefined;
  const range = (v: unknown): ScoreRange | undefined => {
    if (!v || typeof v !== "object") return undefined;
    const r = v as Record<string, unknown>;
    const out: ScoreRange = {};
    if (r.min !== undefined && r.min !== null && r.min !== "") out.min = Number(r.min);
    if (r.max !== undefined && r.max !== null && r.max !== "") out.max = Number(r.max);
    return out;
  };
  const combos: GenerateCombination[] = [];
  if (Array.isArray(o.combinations)) {
    for (const c of o.combinations as Record<string, unknown>[]) {
      if (!c || typeof c !== "object") continue;
      const cc: GenerateCombination = {};
      if (c.race) cc.race = String(c.race);
      if (c.occupation) cc.occupation = String(c.occupation);
      if (c.surname) cc.surname = String(c.surname);
      if (cc.race || cc.occupation || cc.surname) combos.push(cc);
    }
  }
  const seed =
    o.seed !== undefined && o.seed !== null && o.seed !== "" && Number.isFinite(Number(o.seed))
      ? Math.trunc(Number(o.seed)) >>> 0
      : undefined;
  return {
    count,
    races: names(o.races),
    occupations: names(o.occupations),
    surnames: names(o.surnames),
    raceScore: range(o.raceScore),
    occupationScore: range(o.occupationScore),
    surnameScore: range(o.surnameScore),
    combinations: combos,
    seed,
  };
}

export function generateAdditionalRows(
  library: AresriaLibrary,
  options: GenerateOptions,
  startId: number,
  fallbackSeed = Date.now() >>> 0
): GenerateResult {
  const seed = options.seed ?? fallbackSeed;
  const rng = mulberry32(seed);
  const weights = library.scoreWeights || {};
  const races = filterPool(cityPool(library.races), options.races, options.raceScore);
  const jobs = filterPool(cityPool(library.occupations), options.occupations, options.occupationScore);
  const surnames = filterPool(cityPool(library.surnames), options.surnames, options.surnameScore);
  const label: Record<Col, string> = { race: "种族", occupation: "职业", surname: "姓氏" };
  if (!races.length) return { ok: false, error: `限定条件下没有可用的${label.race}` };
  if (!jobs.length) return { ok: false, error: `限定条件下没有可用的${label.occupation}` };
  if (!surnames.length) return { ok: false, error: `限定条件下没有可用的${label.surname}` };

  const combos = options.combinations || [];
  const rows: AresriaRosterRow[] = [];
  try {
    if (!combos.length) {
      const rc = drawColumnConstrained(rng, races, weights, options.count);
      const jc = drawColumnConstrained(rng, jobs, weights, options.count);
      const sc = drawColumnConstrained(rng, surnames, weights, options.count);
      for (let i = 0; i < options.count; i++) {
        rows.push(toRow(startId + i, rc[i]!, jc[i]!, sc[i]!));
      }
    } else {
      const pr = entryProbabilities(races, weights, options.count);
      const pj = entryProbabilities(jobs, weights, options.count);
      const ps = entryProbabilities(surnames, weights, options.count);
      const triples: { r: AresriaLibraryEntry; j: AresriaLibraryEntry; s: AresriaLibraryEntry; p: number }[] = [];
      for (const r of races) {
        for (const j of jobs) {
          for (const s of surnames) {
            if (!combos.some((c) => comboMatches(c, r, j, s))) continue;
            const p = (pr.get(r) || 0) * (pj.get(j) || 0) * (ps.get(s) || 0);
            if (p > 0) triples.push({ r, j, s, p });
          }
        }
      }
      if (!triples.length) {
        return { ok: false, error: "限定组合与其他限定条件没有交集，无法生成" };
      }
      const total = triples.reduce((a, t) => a + t.p, 0);
      for (let i = 0; i < options.count; i++) {
        let x = rng() * total;
        let pick = triples[triples.length - 1]!;
        for (const t of triples) {
          x -= t.p;
          if (x <= 0) {
            pick = t;
            break;
          }
        }
        rows.push(toRow(startId + i, pick.r, pick.j, pick.s));
      }
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "生成失败" };
  }
  return { ok: true, rows, seed, startId };
}

/** Append generated rows after the current highest id. Existing rows untouched. */
export function appendGeneratedRows(
  roster: AresriaRoster,
  rows: AresriaRosterRow[],
  now = new Date().toISOString()
): AresriaRoster {
  const maxId = roster.rows.reduce((m, r) => Math.max(m, r.id), 0);
  const appended = rows.map((r, i) =>
    normalizeRow({
      ...r,
      id: maxId + 1 + i,
      status: "未认领",
      character: "",
      characterId: "",
      author: "",
      authorId: "",
      claimedAt: "",
    })
  );
  const all = [...roster.rows, ...appended];
  return {
    ...roster,
    rows: all,
    count: all.length,
    revision: (roster.revision || 0) + 1,
    updatedAt: now,
  };
}

export function nextSlotId(roster: AresriaRoster): number {
  return roster.rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
}
