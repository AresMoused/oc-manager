/**
 * Admin batch edit: apply one patch to several selected roster entries.
 * Blank fields are left unchanged. Releasing (status 未认领) clears claim
 * fields unless the patch sets them explicitly. Total is recomputed.
 */
import {
  applyAdminEdit,
  type AdminPatch,
  type AresriaRoster,
  type AresriaRosterRow,
  type ClaimStatus,
} from "./aresriaRoster";

export interface BatchPatchInput {
  race?: unknown;
  occupation?: unknown;
  surname?: unknown;
  raceScore?: unknown;
  occupationScore?: unknown;
  surnameScore?: unknown;
  status?: unknown;
  character?: unknown;
  characterId?: unknown;
  author?: unknown;
  authorId?: unknown;
}

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export function normalizeBatchPatch(
  input: BatchPatchInput | null | undefined
): { ok: true; patch: AdminPatch } | { ok: false; error: string } {
  const src = input || {};
  const patch: AdminPatch = {};
  const race = text(src.race);
  if (race !== null) patch.race = race;
  const occupation = text(src.occupation);
  if (occupation !== null) patch.occupation = occupation;
  const surname = text(src.surname);
  if (surname !== null) patch.surname = surname;
  for (const key of ["raceScore", "occupationScore", "surnameScore"] as const) {
    const v = src[key];
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const n = Number(v);
    if (!Number.isInteger(n)) return { ok: false, error: "分数必须是整数" };
    patch[key] = n;
  }
  if (src.status === "未认领" || src.status === "已认领") {
    patch.status = src.status as ClaimStatus;
  } else if (text(src.status) !== null) {
    return { ok: false, error: "认领状态无效" };
  }
  for (const key of ["character", "characterId", "author", "authorId"] as const) {
    const v = text(src[key]);
    if (v !== null) patch[key] = v;
  }
  if (Object.keys(patch).length === 0) {
    return { ok: false, error: "没有填写任何要修改的字段" };
  }
  return { ok: true, patch };
}

export function normalizeBatchIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}

export interface BatchChange {
  id: number;
  before: AresriaRosterRow;
  after: AresriaRosterRow;
}

export function applyBatchEdit(
  roster: AresriaRoster,
  ids: number[],
  patch: AdminPatch
):
  | { ok: false; error: string; missing: number[] }
  | { ok: true; changes: BatchChange[]; roster: AresriaRoster } {
  if (!ids.length) return { ok: false, error: "没有选择条目", missing: [] };
  const existing = new Set(roster.rows.map((r) => r.id));
  const missing = ids.filter((id) => !existing.has(id));
  if (missing.length) {
    return { ok: false, error: `找不到编号：${missing.join(", ")}`, missing };
  }
  let current = roster;
  const changes: BatchChange[] = [];
  const startRevision = roster.revision || 0;
  for (const id of ids) {
    const res = applyAdminEdit(current, id, patch);
    if (!res.ok) return { ok: false, error: `找不到编号：${id}`, missing: [id] };
    changes.push({ id, before: res.before, after: res.after });
    current = res.roster;
  }
  // One batch = one revision bump
  current = { ...current, revision: startRevision + 1 };
  return { ok: true, changes, roster: current };
}
