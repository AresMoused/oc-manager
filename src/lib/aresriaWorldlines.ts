/**
 * Gacha worldlines — selection layer outside each world's independent gacha.
 * The fantasy worldline (奇幻世界线 / 0153) keeps character.world === "Aresria"
 * and the existing aresria/* storage keys.
 */

export const FANTASY_WORLDLINE_ID = "aresria";
export const FANTASY_WORLD_NUMBER = 153;
export const FANTASY_WORLDLINE_NAME = "奇幻世界线";
/** Character-card world string for the fantasy line (must stay "Aresria"). */
export const FANTASY_CHARACTER_WORLD = "Aresria";

export const WORLD_NUMBER_MIN = 1;
export const WORLD_NUMBER_MAX = 9999;

export interface GachaWorldline {
  id: string;
  /** Display name, e.g. 奇幻世界线 */
  name: string;
  /** 1–9999, shown zero-padded as 0153 */
  worldNumber: number;
  /** Value written to character.world / roster.world for this line */
  characterWorld: string;
  /** When true, delete API refuses (fantasy 0153). */
  protected: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A deleted worldline. Its number and characterWorld are never reassigned. */
export interface RetiredGachaWorldline {
  id: string;
  name: string;
  worldNumber: number;
  characterWorld: string;
  deletedAt: string;
}

export interface GachaWorldlineCatalog {
  version: 1;
  revision: number;
  updatedAt: string;
  worldlines: GachaWorldline[];
  /** Deleted worldlines, kept so their numbers / characterWorld values are not reused. */
  retired: RetiredGachaWorldline[];
}

export function formatWorldNumber(n: number): string {
  const v = Math.trunc(Number(n));
  if (!Number.isFinite(v)) return "0000";
  return String(Math.max(0, Math.min(WORLD_NUMBER_MAX, v))).padStart(4, "0");
}

export function parseWorldNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw)) {
    if (raw >= WORLD_NUMBER_MIN && raw <= WORLD_NUMBER_MAX) return raw;
    return null;
  }
  const s = String(raw ?? "").trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < WORLD_NUMBER_MIN || n > WORLD_NUMBER_MAX) return null;
  return n;
}

export function fantasyWorldline(now = new Date().toISOString()): GachaWorldline {
  return {
    id: FANTASY_WORLDLINE_ID,
    name: FANTASY_WORLDLINE_NAME,
    worldNumber: FANTASY_WORLD_NUMBER,
    characterWorld: FANTASY_CHARACTER_WORLD,
    protected: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function emptyCatalog(now = new Date().toISOString()): GachaWorldlineCatalog {
  return {
    version: 1,
    revision: 0,
    updatedAt: now,
    worldlines: [fantasyWorldline(now)],
    retired: [],
  };
}

export function normalizeWorldline(
  raw: Partial<GachaWorldline> | null | undefined,
  fallbackNumber = 1
): GachaWorldline {
  const id = String(raw?.id || "").trim() || FANTASY_WORLDLINE_ID;
  const worldNumber =
    parseWorldNumber(raw?.worldNumber) ??
    (id === FANTASY_WORLDLINE_ID ? FANTASY_WORLD_NUMBER : fallbackNumber);
  const name =
    String(raw?.name || "").trim() ||
    (id === FANTASY_WORLDLINE_ID
      ? FANTASY_WORLDLINE_NAME
      : `世界${formatWorldNumber(worldNumber)}`);
  const characterWorld =
    String(raw?.characterWorld || "").trim() ||
    (id === FANTASY_WORLDLINE_ID ? FANTASY_CHARACTER_WORLD : name);
  const protectedFlag =
    raw?.protected === true ||
    id === FANTASY_WORLDLINE_ID ||
    worldNumber === FANTASY_WORLD_NUMBER;
  return {
    id,
    name,
    worldNumber,
    characterWorld,
    protected: protectedFlag,
    createdAt: String(raw?.createdAt || new Date(0).toISOString()),
    updatedAt: String(raw?.updatedAt || new Date(0).toISOString()),
  };
}

export function normalizeCatalog(
  raw: Partial<GachaWorldlineCatalog> | null | undefined
): GachaWorldlineCatalog {
  const now = new Date().toISOString();
  const list = Array.isArray(raw?.worldlines)
    ? raw!.worldlines!.map((w, i) => normalizeWorldline(w, i + 1))
    : [];
  // Always ensure fantasy 0153 exists and stays protected.
  const byId = new Map(list.map((w) => [w.id, w]));
  if (!byId.has(FANTASY_WORLDLINE_ID)) {
    list.unshift(fantasyWorldline(now));
  } else {
    const f = byId.get(FANTASY_WORLDLINE_ID)!;
    byId.set(
      FANTASY_WORLDLINE_ID,
      normalizeWorldline({
        ...f,
        name: f.name || FANTASY_WORLDLINE_NAME,
        worldNumber: FANTASY_WORLD_NUMBER,
        characterWorld: FANTASY_CHARACTER_WORLD,
        protected: true,
      })
    );
    const idx = list.findIndex((w) => w.id === FANTASY_WORLDLINE_ID);
    if (idx >= 0) list[idx] = byId.get(FANTASY_WORLDLINE_ID)!;
  }
  // Dedupe by id, keep first
  const seen = new Set<string>();
  const worldlines: GachaWorldline[] = [];
  for (const w of list) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    worldlines.push(w);
  }
  const retired: RetiredGachaWorldline[] = [];
  const retiredSeen = new Set<number>();
  const rawRetired = (raw as { retired?: unknown } | null | undefined)?.retired;
  if (Array.isArray(rawRetired)) {
    for (const item of rawRetired) {
      if (!item || typeof item !== "object") continue;
      const r = item as Partial<RetiredGachaWorldline>;
      const n = parseWorldNumber(r.worldNumber);
      if (n == null || n === FANTASY_WORLD_NUMBER || retiredSeen.has(n)) continue;
      retiredSeen.add(n);
      const id = String(r.id || "").trim() || worldlineIdForNumber(n);
      const name = String(r.name || "").trim() || "世界" + formatWorldNumber(n);
      retired.push({
        id,
        name,
        worldNumber: n,
        characterWorld: String(r.characterWorld || "").trim() || name,
        deletedAt: String(r.deletedAt || new Date(0).toISOString()),
      });
    }
  }
  return {
    version: 1,
    revision: Number(raw?.revision) || 0,
    updatedAt: String(raw?.updatedAt || now),
    worldlines,
    retired,
  };
}

export function normalizeRetiredEntry(
  w: GachaWorldline,
  deletedAt = new Date().toISOString()
): RetiredGachaWorldline {
  return {
    id: w.id,
    name: w.name,
    worldNumber: w.worldNumber,
    characterWorld: w.characterWorld,
    deletedAt,
  };
}

/** Numbers in use plus retired (deleted) numbers, which are never reassigned. */
export function usedWorldNumbers(catalog: GachaWorldlineCatalog): Set<number> {
  const used = new Set(catalog.worldlines.map((w) => w.worldNumber));
  for (const r of catalog.retired || []) used.add(r.worldNumber);
  return used;
}

function normName(s: unknown): string {
  return String(s ?? "").trim();
}

/** characterWorld values taken by current or retired worldlines, plus "Aresria". */
export function reservedCharacterWorlds(catalog: GachaWorldlineCatalog): Set<string> {
  const set = new Set<string>([FANTASY_CHARACTER_WORLD]);
  for (const w of catalog.worldlines) set.add(normName(w.characterWorld));
  for (const r of catalog.retired || []) set.add(normName(r.characterWorld));
  return set;
}

export type WorldlineNameCheck =
  | { ok: true; name: string }
  | { ok: false; error: string };

/**
 * Validate an admin-entered worldline name (blank allowed; blank is labelled by number later).
 * Rejects "Aresria" and any name equal to a current/retired world's characterWorld or display name.
 */
export function checkNewWorldlineName(
  catalog: GachaWorldlineCatalog,
  enteredName: string | null | undefined
): WorldlineNameCheck {
  const name = normName(enteredName);
  if (!name) return { ok: true, name: "" };
  if (name.length > 60) return { ok: false, error: "世界线名称过长（最多 60 个字符）" };
  if (name === FANTASY_CHARACTER_WORLD) {
    return { ok: false, error: "不能使用名称「Aresria」，该名称属于奇幻世界线的角色卡世界" };
  }
  const reserved = reservedCharacterWorlds(catalog);
  const displayNames = new Set<string>();
  for (const w of catalog.worldlines) displayNames.add(normName(w.name));
  for (const r of catalog.retired || []) displayNames.add(normName(r.name));
  if (reserved.has(name) || displayNames.has(name)) {
    return { ok: false, error: "已有世界线（或已删除的世界线）使用名称「" + name + "」，请换一个名称" };
  }
  return { ok: true, name };
}

/**
 * Pick a random unused world number in 1..9999.
 * rng() should return [0,1). Returns null if every number is taken.
 */
export function pickUnusedWorldNumber(
  used: Set<number>,
  rng: () => number = Math.random
): number | null {
  const free: number[] = [];
  for (let n = WORLD_NUMBER_MIN; n <= WORLD_NUMBER_MAX; n++) {
    if (!used.has(n)) free.push(n);
  }
  if (!free.length) return null;
  const idx = Math.floor(rng() * free.length) % free.length;
  return free[idx]!;
}

export function worldlineIdForNumber(worldNumber: number): string {
  if (worldNumber === FANTASY_WORLD_NUMBER) return FANTASY_WORLDLINE_ID;
  return `w-${formatWorldNumber(worldNumber)}`;
}

export function resolveWorldlineName(
  enteredName: string | undefined | null,
  worldNumber: number
): string {
  const n = String(enteredName || "").trim();
  if (n) return n;
  return `世界${formatWorldNumber(worldNumber)}`;
}

export type CreateWorldlineInput = {
  name?: string | null;
  /** Injected RNG for tests. */
  rng?: () => number;
  now?: string;
};

export type CreateWorldlineResult =
  | { ok: true; worldline: GachaWorldline; catalog: GachaWorldlineCatalog }
  | { ok: false; error: string };

export function createWorldlineInCatalog(
  catalog: GachaWorldlineCatalog,
  input: CreateWorldlineInput = {}
): CreateWorldlineResult {
  const nameCheck = checkNewWorldlineName(catalog, input.name);
  if (!nameCheck.ok) return { ok: false, error: nameCheck.error };
  const entered = nameCheck.name;
  const used = usedWorldNumbers(catalog);
  const retiredIds = new Set((catalog.retired || []).map((r) => r.id));
  const reserved = reservedCharacterWorlds(catalog);
  // Skip numbers whose id was retired, and (for blank names) numbers whose default
  // label 世界XXXX would collide with an existing characterWorld.
  for (let n = WORLD_NUMBER_MIN; n <= WORLD_NUMBER_MAX; n++) {
    if (used.has(n)) continue;
    if (retiredIds.has(worldlineIdForNumber(n))) {
      used.add(n);
      continue;
    }
    if (!entered && reserved.has(resolveWorldlineName("", n))) used.add(n);
  }
  const worldNumber = pickUnusedWorldNumber(used, input.rng || Math.random);
  if (worldNumber == null) {
    return { ok: false, error: "已无可用世界号（1–9999 已满）" };
  }
  const now = input.now || new Date().toISOString();
  const name = resolveWorldlineName(entered, worldNumber);
  const id = worldlineIdForNumber(worldNumber);
  if (catalog.worldlines.some((w) => w.id === id) || retiredIds.has(id)) {
    return { ok: false, error: "世界线 id 冲突，请重试" };
  }
  if (reserved.has(name)) {
    return { ok: false, error: "已有世界线使用名称「" + name + "」，请换一个名称" };
  }
  // character.world uses the display name so cards stay readable; fantasy keeps "Aresria".
  const characterWorld = name;
  const worldline: GachaWorldline = {
    id,
    name,
    worldNumber,
    characterWorld,
    protected: false,
    createdAt: now,
    updatedAt: now,
  };
  return {
    ok: true,
    worldline,
    catalog: {
      ...catalog,
      revision: (catalog.revision || 0) + 1,
      updatedAt: now,
      worldlines: [...catalog.worldlines, worldline],
    },
  };
}

export type DeleteWorldlineInput = {
  worldId: string;
  /** Must be true (first confirm flag from client). */
  confirmDelete: boolean;
  /**
   * Second confirm: must match the world's number, either as integer or
   * zero-padded string (e.g. 154 or "0154").
   */
  confirmNumber: string | number;
};

export type DeleteWorldlineResult =
  | { ok: true; removed: GachaWorldline; catalog: GachaWorldlineCatalog }
  | { ok: false; error: string; status?: number };

export function deleteWorldlineFromCatalog(
  catalog: GachaWorldlineCatalog,
  input: DeleteWorldlineInput,
  now = new Date().toISOString()
): DeleteWorldlineResult {
  if (!input.confirmDelete) {
    return { ok: false, error: "需要确认删除", status: 400 };
  }
  const worldId = String(input.worldId || "").trim();
  if (!worldId) return { ok: false, error: "缺少世界线 id", status: 400 };
  const target = catalog.worldlines.find((w) => w.id === worldId);
  if (!target) return { ok: false, error: "世界线不存在", status: 404 };
  if (target.protected || target.id === FANTASY_WORLDLINE_ID) {
    return { ok: false, error: "该世界线受保护，无法删除", status: 403 };
  }
  const confirmed = parseWorldNumber(input.confirmNumber);
  if (confirmed == null || confirmed !== target.worldNumber) {
    return {
      ok: false,
      error: `请输入正确的世界号 ${formatWorldNumber(target.worldNumber)} 以确认删除`,
      status: 400,
    };
  }
  return {
    ok: true,
    removed: target,
    catalog: {
      ...catalog,
      revision: (catalog.revision || 0) + 1,
      updatedAt: now,
      worldlines: catalog.worldlines.filter((w) => w.id !== worldId),
      retired: [
        ...(catalog.retired || []).filter((r) => r.worldNumber !== target.worldNumber),
        normalizeRetiredEntry(target, now),
      ],
    },
  };
}

export function findWorldline(
  catalog: GachaWorldlineCatalog,
  worldId: string
): GachaWorldline | null {
  const id = String(worldId || "").trim();
  if (!id) return null;
  return catalog.worldlines.find((w) => w.id === id) || null;
}

/** Matches character.world against a worldline's characterWorld field. */
export function matchesCharacterWorld(
  characterWorld: string | undefined | null,
  expected: string
): boolean {
  return String(characterWorld || "").trim() === String(expected || "").trim();
}
