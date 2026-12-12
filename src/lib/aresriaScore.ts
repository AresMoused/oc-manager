/**
 * Aresria origin score adjustment (requirement 5).
 * After claiming, the author may voluntarily LOWER race / occupation / surname
 * scores. Each point lowered grants 1 point, assignable to 财富 / 名声 / 等级.
 * The adjustment is stored on the author's own character card (aresriaScore);
 * the public roster keeps the original drawn scores.
 */

export const ARESRIA_ADJUST_MIN = -2;

export interface AresriaScoreState {
  version: 1;
  /** Roster slot this card was created from */
  slotId: number;
  /** Original drawn scores (snapshot at claim; falls back to the roster row) */
  original: { race: number; occupation: number; surname: number };
  /** Current (possibly lowered) scores */
  current: { race: number; occupation: number; surname: number };
  /** Points assigned to 财富 / 名声 / 等级 */
  assigned: { wealth: number; fame: number; level: number };
  updatedAt: string;
}

export type ScoreKey = "race" | "occupation" | "surname";
export type AssignKey = "wealth" | "fame" | "level";

export const SCORE_KEYS: ScoreKey[] = ["race", "occupation", "surname"];
export const ASSIGN_KEYS: AssignKey[] = ["wealth", "fame", "level"];

export const SCORE_LABELS: Record<ScoreKey, string> = {
  race: "种族",
  occupation: "职业",
  surname: "姓氏",
};
export const ASSIGN_LABELS: Record<AssignKey, string> = {
  wealth: "财富",
  fame: "名声",
  level: "等级",
};

/** Lowest value a score may be lowered to. */
export function lowerBound(original: number): number {
  return Math.min(ARESRIA_ADJUST_MIN, original);
}

export function initialScoreState(
  slotId: number,
  original: { race: number; occupation: number; surname: number },
  now = new Date().toISOString()
): AresriaScoreState {
  return {
    version: 1,
    slotId,
    original: { ...original },
    current: { ...original },
    assigned: { wealth: 0, fame: 0, level: 0 },
    updatedAt: now,
  };
}

function intOr(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/** Tolerant read of a stored state; missing/invalid fields fall back to originals. */
export function normalizeScoreState(
  raw: unknown,
  fallback?: AresriaScoreState
): AresriaScoreState | null {
  if (!raw || typeof raw !== "object") return fallback ?? null;
  const o = raw as Record<string, unknown>;
  const orig = (o.original || {}) as Record<string, unknown>;
  const cur = (o.current || {}) as Record<string, unknown>;
  const asg = (o.assigned || {}) as Record<string, unknown>;
  const original = {
    race: intOr(orig.race, fallback?.original.race ?? 0),
    occupation: intOr(orig.occupation, fallback?.original.occupation ?? 0),
    surname: intOr(orig.surname, fallback?.original.surname ?? 0),
  };
  const current = {
    race: intOr(cur.race, original.race),
    occupation: intOr(cur.occupation, original.occupation),
    surname: intOr(cur.surname, original.surname),
  };
  const assigned = {
    wealth: Math.max(0, intOr(asg.wealth, 0)),
    fame: Math.max(0, intOr(asg.fame, 0)),
    level: Math.max(0, intOr(asg.level, 0)),
  };
  return {
    version: 1,
    slotId: intOr(o.slotId, fallback?.slotId ?? 0),
    original,
    current,
    assigned,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
  };
}

export function pointsEarned(s: Pick<AresriaScoreState, "original" | "current">): number {
  return SCORE_KEYS.reduce(
    (sum, k) => sum + Math.max(0, s.original[k] - s.current[k]),
    0
  );
}

export function pointsAssigned(s: Pick<AresriaScoreState, "assigned">): number {
  return ASSIGN_KEYS.reduce((sum, k) => sum + s.assigned[k], 0);
}

export type ScoreValidation =
  | { ok: true; state: AresriaScoreState }
  | { ok: false; errors: string[] };

/**
 * Validate an author's requested adjustment against the trusted originals.
 * Requested originals / slotId from the client are ignored.
 */
export function validateScoreAdjustment(
  base: AresriaScoreState,
  input: unknown,
  now = new Date().toISOString()
): ScoreValidation {
  const errors: string[] = [];
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const cur = (o.current && typeof o.current === "object" ? o.current : {}) as Record<string, unknown>;
  const asg = (o.assigned && typeof o.assigned === "object" ? o.assigned : {}) as Record<string, unknown>;

  const current = { ...base.original };
  for (const k of SCORE_KEYS) {
    const raw = k in cur ? cur[k] : base.current[k];
    const n = Number(raw);
    if (!Number.isInteger(n)) {
      errors.push(`${SCORE_LABELS[k]}分必须是整数`);
      continue;
    }
    if (n > base.original[k]) {
      errors.push(`${SCORE_LABELS[k]}分不能高于原始分数 ${base.original[k]}`);
    }
    const lo = lowerBound(base.original[k]);
    if (n < lo) {
      errors.push(`${SCORE_LABELS[k]}分不能低于 ${lo}`);
    }
    current[k] = n;
  }

  const assigned = { wealth: 0, fame: 0, level: 0 };
  for (const k of ASSIGN_KEYS) {
    const raw = k in asg ? asg[k] : base.assigned[k];
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) {
      errors.push(`${ASSIGN_LABELS[k]}点数必须是 0 或正整数`);
      continue;
    }
    assigned[k] = n;
  }

  const next: AresriaScoreState = {
    version: 1,
    slotId: base.slotId,
    original: { ...base.original },
    current,
    assigned,
    updatedAt: now,
  };
  if (!errors.length) {
    const earned = pointsEarned(next);
    const used = pointsAssigned(next);
    if (used > earned) {
      errors.push(`分配的点数（${used}）不能超过降低得到的点数（${earned}）`);
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, state: next };
}

/** Find the roster slot id recorded in a claimed card's story note (legacy cards). */
export function slotIdFromStory(story: string | undefined): number | null {
  const m = /Aresria 认领空位 #(\d+)/.exec(story || "");
  return m ? Number(m[1]) : null;
}
