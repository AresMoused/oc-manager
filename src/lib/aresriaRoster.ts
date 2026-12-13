/**
 * Aresria city resident claim roster — pure types + logic.
 * Public shared data bound by world name "Aresria" (not per-account).
 */
import type { Character } from "./types";
import { initialScoreState } from "./aresriaScore";
import { defaultCharacter } from "./types";
import type { WorldMeta } from "./worlds";
import { WORLD_COLOR_PALETTE, normalizeWorldSystem } from "./worlds";

export const ARESRIA_WORLD = "Aresria";
export const ARESRIA_SEED = 20261213;
export const ARESRIA_SCORE_MIN = -2;
export const ARESRIA_SCORE_MAX = 10;

export type ClaimStatus = "未认领" | "已认领";

export interface AresriaRosterRow {
  id: number;
  race: string;
  raceEn: string;
  raceScore: number;
  occupation: string;
  occupationEn: string;
  occupationScore: number;
  surname: string;
  surnameEn: string;
  surnameScore: number;
  /** Original drawn total: race + occupation + surname */
  total: number;
  status: ClaimStatus;
  /** Display name of the claimed character card */
  character: string;
  characterId: string;
  author: string;
  authorId: string;
  claimedAt: string;
}

export interface AresriaRoster {
  world: string;
  seed: number;
  generatedBy: string;
  count: number;
  revision: number;
  updatedAt: string;
  rows: AresriaRosterRow[];
}

export interface AresriaLibraryEntry {
  id?: string;
  name: string;
  nameEn?: string;
  score: number;
  cityResident?: boolean;
}

export interface AresriaLibrary {
  world: string;
  scoreMin?: number;
  scoreMax?: number;
  scoreWeights: Record<string, number>;
  listSize?: number;
  races: AresriaLibraryEntry[];
  occupations: AresriaLibraryEntry[];
  surnames: AresriaLibraryEntry[];
}

function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(ARESRIA_SCORE_MIN, Math.min(ARESRIA_SCORE_MAX, Math.trunc(n)));
}

export function computeTotal(
  raceScore: number,
  occupationScore: number,
  surnameScore: number
): number {
  return raceScore + occupationScore + surnameScore;
}

export function normalizeRow(raw: Partial<AresriaRosterRow> | null | undefined): AresriaRosterRow {
  const raceScore = clampScore(Number(raw?.raceScore ?? 0));
  const occupationScore = clampScore(Number(raw?.occupationScore ?? 0));
  const surnameScore = clampScore(Number(raw?.surnameScore ?? 0));
  const status: ClaimStatus = raw?.status === "已认领" ? "已认领" : "未认领";
  return {
    id: Number(raw?.id) || 0,
    race: String(raw?.race || ""),
    raceEn: String(raw?.raceEn || ""),
    raceScore,
    occupation: String(raw?.occupation || ""),
    occupationEn: String(raw?.occupationEn || ""),
    occupationScore,
    surname: String(raw?.surname || ""),
    surnameEn: String(raw?.surnameEn || ""),
    surnameScore,
    total: computeTotal(raceScore, occupationScore, surnameScore),
    status,
    character: String(raw?.character || ""),
    characterId: String(raw?.characterId || ""),
    author: String(raw?.author || ""),
    authorId: String(raw?.authorId || ""),
    claimedAt: String(raw?.claimedAt || ""),
  };
}

export function normalizeRoster(raw: Partial<AresriaRoster> | null | undefined): AresriaRoster {
  const rows = Array.isArray(raw?.rows) ? raw!.rows!.map(normalizeRow) : [];
  return {
    world: String(raw?.world || ARESRIA_WORLD),
    seed: Number(raw?.seed) || ARESRIA_SEED,
    generatedBy: String(raw?.generatedBy || ""),
    count: rows.length,
    revision: Number(raw?.revision) || 0,
    updatedAt: String(raw?.updatedAt || new Date(0).toISOString()),
    rows,
  };
}

/** Mulberry32 PRNG — matches Python random.Random for independent verification only.
 * Generation of the committed seed uses generate_roster.py; this TS generator must
 * produce the same count/structure for tests, and can re-seed from library. */
export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function poolByScore(rows: AresriaLibraryEntry[]): Map<number, AresriaLibraryEntry[]> {
  const by = new Map<number, AresriaLibraryEntry[]>();
  for (const row of rows) {
    if (row.cityResident === false) continue;
    const score = clampScore(Number(row.score));
    const list = by.get(score) || [];
    list.push(row);
    by.set(score, list);
  }
  return by;
}

function choice<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function shuffleInPlace<T>(rng: () => number, arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}

/**
 * Draw a column using scoreWeights as exact counts when they sum to count.
 * Uses the provided RNG. Note: Python's random.Random is different from mulberry32,
 * so this is for structural tests — committed seed comes from generate_roster.py.
 */
export function drawColumn(
  rng: () => number,
  byScore: Map<number, AresriaLibraryEntry[]>,
  weights: Record<string, number>,
  count: number
): AresriaLibraryEntry[] {
  const scores = Object.keys(weights)
    .map((k) => Number(k))
    .sort((a, b) => a - b);
  const counts = scores.map((s) => Number(weights[String(s)]));
  const picked: AresriaLibraryEntry[] = [];
  if (counts.reduce((a, b) => a + b, 0) === count) {
    for (let i = 0; i < scores.length; i++) {
      const score = scores[i]!;
      const n = counts[i]!;
      const choices = byScore.get(score) || [];
      if (!choices.length) throw new Error(`no entries for score ${score}`);
      for (let k = 0; k < n; k++) picked.push(choice(rng, choices));
    }
    shuffleInPlace(rng, picked);
    return picked;
  }
  for (let i = 0; i < count; i++) {
    const totalW = counts.reduce((a, b) => a + b, 0);
    let r = rng() * totalW;
    let score = scores[0]!;
    for (let j = 0; j < scores.length; j++) {
      r -= counts[j]!;
      if (r <= 0) {
        score = scores[j]!;
        break;
      }
    }
    const choices = byScore.get(score) || [];
    if (!choices.length) throw new Error(`no entries for score ${score}`);
    picked.push(choice(rng, choices));
  }
  return picked;
}

export function generateRosterFromLibrary(
  library: AresriaLibrary,
  seed = ARESRIA_SEED
): AresriaRoster {
  const count = Number(library.listSize) || 100;
  const rng = mulberry32(seed);
  const races = drawColumn(rng, poolByScore(library.races || []), library.scoreWeights, count);
  const jobs = drawColumn(rng, poolByScore(library.occupations || []), library.scoreWeights, count);
  const surnames = drawColumn(rng, poolByScore(library.surnames || []), library.scoreWeights, count);
  const rows: AresriaRosterRow[] = [];
  for (let i = 0; i < count; i++) {
    const race = races[i]!;
    const job = jobs[i]!;
    const surname = surnames[i]!;
    rows.push(
      normalizeRow({
        id: i + 1,
        race: race.name,
        raceEn: race.nameEn || "",
        raceScore: race.score,
        occupation: job.name,
        occupationEn: job.nameEn || "",
        occupationScore: job.score,
        surname: surname.name,
        surnameEn: surname.nameEn || "",
        surnameScore: surname.score,
        status: "未认领",
      })
    );
  }
  return normalizeRoster({
    world: library.world || ARESRIA_WORLD,
    seed,
    generatedBy: "aresriaRoster.ts",
    count: rows.length,
    revision: 0,
    updatedAt: new Date().toISOString(),
    rows,
  });
}

export type ClaimFailure =
  | { ok: false; reason: "not_found" | "already_claimed" }
  | { ok: true; roster: AresriaRoster; row: AresriaRosterRow };

export function applyClaim(
  roster: AresriaRoster,
  slotId: number,
  claim: {
    authorId: string;
    authorName: string;
    characterId: string;
    characterName: string;
    claimedAt?: string;
  }
): ClaimFailure {
  const idx = roster.rows.findIndex((r) => r.id === slotId);
  if (idx < 0) return { ok: false, reason: "not_found" };
  const current = roster.rows[idx]!;
  if (current.status === "已认领" || current.authorId) {
    return { ok: false, reason: "already_claimed" };
  }
  const row: AresriaRosterRow = {
    ...current,
    status: "已认领",
    character: claim.characterName,
    characterId: claim.characterId,
    author: claim.authorName,
    authorId: claim.authorId,
    claimedAt: claim.claimedAt || new Date().toISOString(),
  };
  const rows = roster.rows.slice();
  rows[idx] = row;
  return {
    ok: true,
    row,
    roster: {
      ...roster,
      rows,
      count: rows.length,
      revision: (roster.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
    },
  };
}

export type AdminPatch = {
  race?: string;
  raceEn?: string;
  raceScore?: number;
  occupation?: string;
  occupationEn?: string;
  occupationScore?: number;
  surname?: string;
  surnameEn?: string;
  surnameScore?: number;
  status?: ClaimStatus;
  character?: string;
  characterId?: string;
  author?: string;
  authorId?: string;
  claimedAt?: string;
};

export function applyAdminEdit(
  roster: AresriaRoster,
  slotId: number,
  patch: AdminPatch
): { ok: false; reason: "not_found" } | { ok: true; before: AresriaRosterRow; after: AresriaRosterRow; roster: AresriaRoster } {
  const idx = roster.rows.findIndex((r) => r.id === slotId);
  if (idx < 0) return { ok: false, reason: "not_found" };
  const before = roster.rows[idx]!;
  const merged: AresriaRosterRow = normalizeRow({
    ...before,
    ...patch,
    id: before.id,
  });
  // Releasing a claim clears author/character unless explicitly set in patch
  if (patch.status === "未认领") {
    if (!("author" in patch)) merged.author = "";
    if (!("authorId" in patch)) merged.authorId = "";
    if (!("character" in patch)) merged.character = "";
    if (!("characterId" in patch)) merged.characterId = "";
    if (!("claimedAt" in patch)) merged.claimedAt = "";
  }
  const rows = roster.rows.slice();
  rows[idx] = merged;
  return {
    ok: true,
    before,
    after: merged,
    roster: {
      ...roster,
      rows,
      count: rows.length,
      revision: (roster.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function findRosterRows(
  roster: AresriaRoster,
  query: string
): AresriaRosterRow[] {
  const q = query.trim();
  if (!q) return [];
  const asId = Number(q);
  if (Number.isInteger(asId) && asId > 0) {
    const byId = roster.rows.find((r) => r.id === asId);
    if (byId) return [byId];
  }
  return roster.rows.filter((r) =>
    [r.race, r.occupation, r.surname, r.author, r.character]
      .some((v) => v && String(v).includes(q))
  );
}

export function displayAuthorName(user: {
  globalName?: string | null;
  username?: string;
}): string {
  return (user.globalName || user.username || "Unknown").trim() || "Unknown";
}

export function placeholderCharacterName(surname: string): string {
  const s = surname.trim() || "无名";
  return `？·${s}`;
}

export function buildClaimCharacter(input: {
  id: string;
  row: AresriaRosterRow;
  authorName: string;
  now?: string;
  /** character.world value for this gacha worldline (default Aresria). */
  characterWorld?: string;
}): Character {
  const now = input.now || new Date().toISOString();
  const characterWorld = String(input.characterWorld || ARESRIA_WORLD).trim() || ARESRIA_WORLD;
  const name = placeholderCharacterName(input.row.surname);
  const note =
    characterWorld +
    " \u8ba4\u9886\u7a7a\u4f4d #" +
    input.row.id +
    "\u3002" +
    "\u539f\u59cb\u5206\u6570\uff1a\u79cd\u65cf " +
    input.row.raceScore +
    " / \u804c\u4e1a " +
    input.row.occupationScore +
    " / \u59d3\u6c0f " +
    input.row.surnameScore +
    "\uff08\u603b\u5206 " +
    input.row.total +
    "\uff09\u3002" +
    "\u540d\u5355\u4fdd\u7559\u62bd\u5230\u65f6\u7684\u539f\u59cb\u5206\u6570\uff1b\u8ba4\u9886\u540e\u53ef\u4e3b\u52a8\u4e0b\u8c03\u5206\u6570\uff0c\u6bcf\u964d 1 \u5206\u5f97 1 \u70b9\u3002\u540d\u5b57\u8bf7\u81ea\u884c\u586b\u5199\u3002";
  return {
    id: input.id,
    ...defaultCharacter(),
    name,
    race: input.row.race,
    identity: input.row.occupation,
    affiliation: input.row.surnameEn
      ? input.row.surname + "\uff08" + input.row.surnameEn + "\uff09"
      : input.row.surname,
    world: characterWorld,
    playerName: input.authorName,
    sheetRole: "pc",
    residence: characterWorld,
    story: note,
    aresriaScore: initialScoreState(
      input.row.id,
      {
        race: input.row.raceScore,
        occupation: input.row.occupationScore,
        surname: input.row.surnameScore,
      },
      now
    ),
    createdAt: now,
    updatedAt: now,
  };
}

export function ensureAresriaWorld(
  worlds: WorldMeta[],
  now = new Date().toISOString(),
  characterWorld: string = ARESRIA_WORLD
): WorldMeta[] {
  const worldName = String(characterWorld || ARESRIA_WORLD).trim() || ARESRIA_WORLD;
  if (worlds.some((w) => w.name === worldName)) return worlds;
  const color = WORLD_COLOR_PALETTE[worlds.length % WORLD_COLOR_PALETTE.length]!;
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "world-" + Date.now();
  const w: WorldMeta = normalizeWorldLike({
    id,
    name: worldName,
    color,
    system: "generic",
    dmRoster: [],
    spellPresets: [],
    createdAt: now,
    updatedAt: now,
  });
  return [...worlds, w];
}

function normalizeWorldLike(w: WorldMeta): WorldMeta {
  return {
    ...w,
    system: normalizeWorldSystem(w.system),
    dmRoster: Array.isArray(w.dmRoster) ? w.dmRoster : [],
    spellPresets: Array.isArray(w.spellPresets) ? w.spellPresets : [],
  };
}
