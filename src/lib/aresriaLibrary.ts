/**
 * Aresria draw library — editable copy stored on the server.
 * Pure types + validation + diff (no I/O), safe for client components.
 *
 * Seed: aresria/library/aresria-library.json (committed).
 * Stored: R2 key aresria/library.json, or data/aresria/library.json locally.
 */
import {
  ARESRIA_SCORE_MAX,
  ARESRIA_SCORE_MIN,
  ARESRIA_WORLD,
  type AresriaLibrary,
} from "./aresriaRoster";

export const LIBRARY_LISTS = ["races", "occupations", "surnames"] as const;
export type LibraryListKey = (typeof LIBRARY_LISTS)[number];

export const LIBRARY_LIST_LABEL: Record<LibraryListKey, string> = {
  races: "种族",
  occupations: "职业",
  surnames: "姓氏",
};

export interface LibraryEntry {
  id: string;
  name: string;
  nameEn: string;
  score: number;
  cityResident: boolean;
  source?: string;
  note: string;
  [extra: string]: unknown;
}

export interface StoredLibrary extends AresriaLibrary {
  scoreMin: number;
  scoreMax: number;
  races: LibraryEntry[];
  occupations: LibraryEntry[];
  surnames: LibraryEntry[];
  revision: number;
  updatedAt: string;
  [extra: string]: unknown;
}

function str(v: unknown): string {
  return v === undefined || v === null ? "" : String(v);
}

function normalizeEntry(raw: unknown, index: number, prefix: string): LibraryEntry {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: LibraryEntry = {
    ...r,
    id: str(r.id) || `${prefix}-${index + 1}`,
    name: str(r.name).trim(),
    nameEn: str(r.nameEn).trim(),
    score: Number(r.score),
    cityResident: r.cityResident !== false,
    note: str(r.note),
  };
  if (r.source !== undefined) out.source = str(r.source);
  return out;
}

/** Fill defaults and add revision metadata. Does not validate. */
export function normalizeLibrary(raw: unknown): StoredLibrary {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const weightsIn = (r.scoreWeights && typeof r.scoreWeights === "object" ? r.scoreWeights : {}) as Record<
    string,
    unknown
  >;
  const scoreWeights: Record<string, number> = {};
  for (const [k, v] of Object.entries(weightsIn)) scoreWeights[k] = Number(v);
  const out: StoredLibrary = {
    ...r,
    world: str(r.world) || ARESRIA_WORLD,
    scoreMin: Number.isFinite(Number(r.scoreMin)) && r.scoreMin !== undefined ? Number(r.scoreMin) : ARESRIA_SCORE_MIN,
    scoreMax: Number.isFinite(Number(r.scoreMax)) && r.scoreMax !== undefined ? Number(r.scoreMax) : ARESRIA_SCORE_MAX,
    scoreWeights,
    races: [],
    occupations: [],
    surnames: [],
    revision: Number(r.revision) || 0,
    updatedAt: str(r.updatedAt) || new Date(0).toISOString(),
  };
  for (const key of LIBRARY_LISTS) {
    const rows = Array.isArray(r[key]) ? (r[key] as unknown[]) : [];
    out[key] = rows.map((e, i) => normalizeEntry(e, i, key));
  }
  return out;
}

/** Scores offered in the editor: the library range plus any score already in use. */
export function libraryScoreOptions(lib: StoredLibrary): number[] {
  const set = new Set<number>();
  const lo = Math.min(lib.scoreMin, lib.scoreMax);
  const hi = Math.max(lib.scoreMin, lib.scoreMax);
  for (let s = lo; s <= hi; s++) set.add(s);
  for (const k of Object.keys(lib.scoreWeights || {})) {
    if (Number.isInteger(Number(k))) set.add(Number(k));
  }
  for (const key of LIBRARY_LISTS) {
    for (const e of lib[key]) if (Number.isInteger(e.score)) set.add(e.score);
  }
  return [...set].sort((a, b) => a - b);
}

export type ValidateResult =
  | { ok: true; library: StoredLibrary }
  | { ok: false; errors: string[] };

function parseNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

/**
 * Validate an edited library against the currently stored one.
 *  - names non-empty, unique within one list (after trim)
 *  - scores integers within [scoreMin, scoreMax], unless the same entry already had that score
 *  - weights non-negative finite numbers, not all zero; weight keys integers
 * Unknown fields (id, source, drawRule, ...) are preserved from the stored entry / library.
 */
export function validateLibraryEdit(input: unknown, current: StoredLibrary): ValidateResult {
  const errors: string[] = [];
  if (!input || typeof input !== "object") {
    return { ok: false, errors: ["资料库格式不正确"] };
  }
  const src = input as Record<string, unknown>;
  const next: StoredLibrary = { ...current };
  const lo = Math.min(current.scoreMin, current.scoreMax);
  const hi = Math.max(current.scoreMin, current.scoreMax);

  for (const key of LIBRARY_LISTS) {
    const label = LIBRARY_LIST_LABEL[key];
    const rows = src[key];
    if (!Array.isArray(rows)) {
      errors.push(`${label}列表缺失`);
      continue;
    }
    if (rows.length === 0) {
      errors.push(`${label}列表不能为空`);
    }
    const prevById = new Map(current[key].map((e) => [e.id, e]));
    const seenNames = new Map<string, number>();
    const seenIds = new Set<string>();
    const out: LibraryEntry[] = [];
    rows.forEach((raw, i) => {
      const pos = `${label}第 ${i + 1} 条`;
      if (!raw || typeof raw !== "object") {
        errors.push(`${pos}格式不正确`);
        return;
      }
      const r = raw as Record<string, unknown>;
      const idIn = str(r.id).trim();
      const prev = idIn ? prevById.get(idIn) : undefined;
      const name = str(r.name).trim();
      if (!name) errors.push(`${pos}的名称不能为空`);
      else if (seenNames.has(name)) {
        errors.push(`${label}名称重复：${name}（第 ${seenNames.get(name)} 条和第 ${i + 1} 条）`);
      } else seenNames.set(name, i + 1);

      const score = parseNumber(r.score);
      if (!Number.isInteger(score)) {
        errors.push(`${pos}${name ? `「${name}」` : ""}的分数必须是整数`);
      } else if (score < lo || score > hi) {
        const unchangedLegacy = !!prev && prev.score === score;
        if (!unchangedLegacy) {
          errors.push(`${pos}${name ? `「${name}」` : ""}的分数 ${score} 超出范围 ${lo} 到 ${hi}`);
        }
      }

      let cityResident = true;
      if (r.cityResident === undefined || r.cityResident === null) {
        cityResident = prev ? prev.cityResident : true;
      } else if (typeof r.cityResident === "boolean") {
        cityResident = r.cityResident;
      } else if (r.cityResident === "true" || r.cityResident === "false") {
        cityResident = r.cityResident === "true";
      } else {
        errors.push(`${pos}的城市常住必须是是或否`);
      }

      let id = prev ? prev.id : "";
      if (!id) {
        let n = 1;
        const base = `custom-${key}`;
        const used = new Set([...current[key].map((e) => e.id), ...seenIds]);
        while (used.has(`${base}-${n}`)) n++;
        id = `${base}-${n}`;
      }
      if (seenIds.has(id)) {
        errors.push(`${pos}的编号重复：${id}`);
      }
      seenIds.add(id);

      const entry: LibraryEntry = {
        ...(prev || {}),
        id,
        name,
        nameEn: str(r.nameEn).trim(),
        score,
        cityResident,
        note: str(r.note),
      };
      out.push(entry);
    });
    next[key] = out;
  }

  const wIn = src.scoreWeights;
  if (!wIn || typeof wIn !== "object" || Array.isArray(wIn)) {
    errors.push("分数权重缺失");
  } else {
    const weights: Record<string, number> = {};
    let sum = 0;
    for (const [k, v] of Object.entries(wIn as Record<string, unknown>)) {
      const s = Number(k);
      if (k.trim() === "" || !Number.isInteger(s)) {
        errors.push(`分数权重的分数「${k}」必须是整数`);
        continue;
      }
      const w = parseNumber(v);
      if (!Number.isFinite(w)) {
        errors.push(`分数 ${s} 的权重必须是数字`);
        continue;
      }
      if (w < 0) {
        errors.push(`分数 ${s} 的权重不能为负数`);
        continue;
      }
      if ((s < lo || s > hi) && !(k in (current.scoreWeights || {}) && current.scoreWeights[k] === w)) {
        // Adding a new out-of-range weight, or changing an out-of-range one.
        if (!(String(s) in (current.scoreWeights || {}))) {
          errors.push(`分数权重 ${s} 超出范围 ${lo} 到 ${hi}`);
          continue;
        }
      }
      weights[String(s)] = w;
      sum += w;
    }
    if (sum <= 0) errors.push("分数权重不能全部为 0");
    const sorted: Record<string, number> = {};
    for (const k of Object.keys(weights).sort((a, b) => Number(a) - Number(b))) sorted[k] = weights[k]!;
    next.scoreWeights = sorted;
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, library: next };
}

export type LibraryChangeKind = "added" | "removed" | "modified";

export interface LibraryChange {
  list: LibraryListKey | "scoreWeights";
  kind: LibraryChangeKind;
  label: string;
  before: string;
  after: string;
}

export function describeEntry(e: LibraryEntry): string {
  return `${e.name}${e.nameEn ? `（${e.nameEn}）` : ""} · 分数 ${e.score} · 城市常住 ${e.cityResident ? "是" : "否"}${
    e.note ? ` · 备注 ${e.note}` : ""
  }`;
}

/** Before/after list of what saving `after` would change compared with `before`. */
export function diffLibrary(before: StoredLibrary, after: StoredLibrary): LibraryChange[] {
  const changes: LibraryChange[] = [];
  for (const key of LIBRARY_LISTS) {
    const label = LIBRARY_LIST_LABEL[key];
    const b = new Map(before[key].map((e) => [e.id, e]));
    const a = new Map(after[key].map((e) => [e.id, e]));
    for (const e of after[key]) {
      const prev = b.get(e.id);
      if (!prev) {
        changes.push({ list: key, kind: "added", label: `新增${label}「${e.name}」`, before: "—", after: describeEntry(e) });
      } else if (describeEntry(prev) !== describeEntry(e)) {
        changes.push({
          list: key,
          kind: "modified",
          label: `修改${label}「${prev.name}」`,
          before: describeEntry(prev),
          after: describeEntry(e),
        });
      }
    }
    for (const e of before[key]) {
      if (!a.has(e.id)) {
        changes.push({ list: key, kind: "removed", label: `删除${label}「${e.name}」`, before: describeEntry(e), after: "—" });
      }
    }
  }
  const keys = new Set([...Object.keys(before.scoreWeights || {}), ...Object.keys(after.scoreWeights || {})]);
  for (const k of [...keys].sort((x, y) => Number(x) - Number(y))) {
    const bw = before.scoreWeights?.[k];
    const aw = after.scoreWeights?.[k];
    if (bw !== aw) {
      changes.push({
        list: "scoreWeights",
        kind: bw === undefined ? "added" : aw === undefined ? "removed" : "modified",
        label: `分数 ${k} 的权重`,
        before: bw === undefined ? "—" : String(bw),
        after: aw === undefined ? "—" : String(aw),
      });
    }
  }
  return changes;
}
