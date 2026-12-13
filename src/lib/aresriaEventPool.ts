/**
 * Aresria event-limited gacha pool — config types + weighted draw + rates.
 * Candidates are claimed character cards; admin sets startAt and relative weights.
 * Storage is separate (aresriaEventPoolServer); this module stays I/O-free.
 */

import { mulberry32 } from "./aresriaRoster";

export interface EventPoolEntry {
  /** Roster slot id (optional but preferred for display join). */
  slotId: number;
  characterId: string;
  authorId: string;
  /** Relative weight; must be > 0 to be drawable. */
  weight: number;
}

export interface EventPoolConfig {
  world: string;
  revision: number;
  updatedAt: string;
  /** ISO start time. null / empty = not opened by admin. */
  startAt: string | null;
  /** Optional display title for the banner. */
  title: string;
  note: string;
  entries: EventPoolEntry[];
}

export const EVENT_POOL_DEFAULT: EventPoolConfig = {
  world: "Aresria",
  revision: 0,
  updatedAt: new Date(0).toISOString(),
  startAt: null,
  title: "活动限定卡池",
  note: "",
  entries: [],
};

export function normalizeEventPoolEntry(raw: unknown): EventPoolEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const characterId = String(r.characterId || "").trim();
  const authorId = String(r.authorId || "").trim();
  if (!characterId || !authorId) return null;
  const weight = Number(r.weight);
  const slotId = Number(r.slotId) || 0;
  return {
    slotId,
    characterId,
    authorId,
    weight: Number.isFinite(weight) ? weight : 0,
  };
}

export function normalizeEventPool(raw: unknown): EventPoolConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const entriesIn = Array.isArray(r.entries) ? r.entries : [];
  const entries: EventPoolEntry[] = [];
  for (const e of entriesIn) {
    const n = normalizeEventPoolEntry(e);
    if (n) entries.push(n);
  }
  const startRaw = r.startAt;
  let startAt: string | null = null;
  if (startRaw !== undefined && startRaw !== null && String(startRaw).trim() !== "") {
    startAt = String(startRaw).trim();
  }
  return {
    world: String(r.world || "Aresria"),
    revision: Number(r.revision) || 0,
    updatedAt: String(r.updatedAt || new Date(0).toISOString()),
    startAt,
    title: String(r.title || "活动限定卡池"),
    note: String(r.note || ""),
    entries,
  };
}

/** Drawable entries: weight > 0. */
export function drawableEventEntries(config: EventPoolConfig): EventPoolEntry[] {
  return (config.entries || []).filter((e) => e.weight > 0 && e.characterId && e.authorId);
}

/**
 * Pool is open only when startAt is set and now >= startAt.
 * Invalid date strings are treated as closed.
 */
export function isEventPoolOpen(config: EventPoolConfig, now = new Date()): boolean {
  if (!config.startAt) return false;
  const t = Date.parse(config.startAt);
  if (!Number.isFinite(t)) return false;
  return now.getTime() >= t;
}

export function eventPoolStatus(
  config: EventPoolConfig,
  now = new Date()
): { open: boolean; reason: string } {
  if (!config.startAt) {
    return { open: false, reason: "管理员尚未设定活动开始时间" };
  }
  const t = Date.parse(config.startAt);
  if (!Number.isFinite(t)) {
    return { open: false, reason: "活动开始时间无效" };
  }
  if (now.getTime() < t) {
    return {
      open: false,
      reason: "活动尚未开始（开始时间 " + new Date(t).toISOString() + "）",
    };
  }
  if (!drawableEventEntries(config).length) {
    return { open: false, reason: "活动卡池尚未配置可抽取角色" };
  }
  return { open: true, reason: "" };
}

export function eventEntryRates(
  config: EventPoolConfig
): { entry: EventPoolEntry; rate: number }[] {
  const list = drawableEventEntries(config);
  const total = list.reduce((a, e) => a + e.weight, 0);
  if (total <= 0) return [];
  return list.map((entry) => ({ entry, rate: entry.weight / total }));
}

export function pickWeightedEventEntry(
  rng: () => number,
  entries: EventPoolEntry[]
): EventPoolEntry | null {
  const list = entries.filter((e) => e.weight > 0);
  const total = list.reduce((a, e) => a + e.weight, 0);
  if (!list.length || total <= 0) return null;
  let x = rng() * total;
  for (const e of list) {
    x -= e.weight;
    if (x <= 0) return e;
  }
  return list[list.length - 1]!;
}

export function drawEventEntries(
  config: EventPoolConfig,
  count: number,
  seed: number
): { ok: true; picks: EventPoolEntry[]; seed: number } | { ok: false; error: string } {
  const status = eventPoolStatus(config);
  if (!status.open) return { ok: false, error: status.reason };
  const list = drawableEventEntries(config);
  const rng = mulberry32(seed >>> 0);
  const picks: EventPoolEntry[] = [];
  for (let i = 0; i < count; i++) {
    const p = pickWeightedEventEntry(rng, list);
    if (!p) return { ok: false, error: "活动卡池没有可抽取角色" };
    picks.push(p);
  }
  return { ok: true, picks, seed: seed >>> 0 };
}

export type EventPoolValidation =
  | { ok: true; config: EventPoolConfig }
  | { ok: false; errors: string[] };

/** Validate admin edit payload against claimed roster rows. */
export function validateEventPoolEdit(
  raw: unknown,
  claimedKeys: Set<string>
): EventPoolValidation {
  const errors: string[] = [];
  const base = normalizeEventPool(raw);
  if (base.startAt) {
    const t = Date.parse(base.startAt);
    if (!Number.isFinite(t)) errors.push("开始时间必须是有效的日期时间");
  }
  const seen = new Set<string>();
  for (const e of base.entries) {
    const key = e.authorId + "::" + e.characterId;
    if (seen.has(key)) {
      errors.push("角色重复：" + e.characterId);
      continue;
    }
    seen.add(key);
    const bySlot = e.slotId > 0 && claimedKeys.has(claimedKeyFromSlot(e.slotId));
    if (!claimedKeys.has(key) && !bySlot) {
      errors.push("只能加入已认领角色卡（#" + (e.slotId || "?") + " / " + e.characterId + "）");
    }
    if (!(e.weight > 0) || !Number.isFinite(e.weight)) {
      errors.push("权重必须大于 0（角色 " + e.characterId + "）");
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, config: base };
}

/** Claimed-key helpers for admin validation. */
export function claimedKeyFromIds(authorId: string, characterId: string): string {
  return authorId + "::" + characterId;
}

export function claimedKeyFromSlot(slotId: number): string {
  return "slot:" + slotId;
}
