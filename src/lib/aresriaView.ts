/**
 * Display-only filtering and sorting for the Aresria roster.
 * Never mutates the input rows.
 */
import type { AresriaRosterRow, ClaimStatus } from "./aresriaRoster";

export interface RosterFilter {
  q?: string;
  idMin?: string;
  idMax?: string;
  race?: string;
  occupation?: string;
  surname?: string;
  status?: "" | ClaimStatus;
  author?: string;
  raceScoreMin?: string;
  raceScoreMax?: string;
  occupationScoreMin?: string;
  occupationScoreMax?: string;
  surnameScoreMin?: string;
  surnameScoreMax?: string;
  totalMin?: string;
  totalMax?: string;
}

export type SortKey =
  | "id"
  | "race"
  | "raceScore"
  | "occupation"
  | "occupationScore"
  | "surname"
  | "surnameScore"
  | "total"
  | "status"
  | "author";

export type SortDir = "asc" | "desc";

export const SORT_KEYS: { key: SortKey; label: string }[] = [
  { key: "id", label: "编号" },
  { key: "race", label: "种族" },
  { key: "raceScore", label: "种族分" },
  { key: "occupation", label: "职业" },
  { key: "occupationScore", label: "职业分" },
  { key: "surname", label: "姓氏" },
  { key: "surnameScore", label: "姓氏分" },
  { key: "total", label: "出身总分" },
  { key: "status", label: "认领状态" },
  { key: "author", label: "作者" },
];

export const EMPTY_FILTER: RosterFilter = {};

function num(v: string | undefined): number | null {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function inRange(value: number, min?: string, max?: string): boolean {
  const lo = num(min);
  const hi = num(max);
  if (lo !== null && value < lo) return false;
  if (hi !== null && value > hi) return false;
  return true;
}

function has(value: string, needle?: string): boolean {
  const n = (needle || "").trim();
  if (!n) return true;
  return (value || "").includes(n);
}

export function matchesFilter(r: AresriaRosterRow, f: RosterFilter): boolean {
  if (!inRange(r.id, f.idMin, f.idMax)) return false;
  if (!has(r.race, f.race) && !has(r.raceEn, f.race)) return false;
  if (!has(r.occupation, f.occupation) && !has(r.occupationEn, f.occupation)) return false;
  if (!has(r.surname, f.surname) && !has(r.surnameEn, f.surname)) return false;
  if (f.status && r.status !== f.status) return false;
  if (!has(r.author, f.author)) return false;
  if (!inRange(r.raceScore, f.raceScoreMin, f.raceScoreMax)) return false;
  if (!inRange(r.occupationScore, f.occupationScoreMin, f.occupationScoreMax)) return false;
  if (!inRange(r.surnameScore, f.surnameScoreMin, f.surnameScoreMax)) return false;
  if (!inRange(r.total, f.totalMin, f.totalMax)) return false;
  const q = (f.q || "").trim();
  if (q) {
    const hay = [r.id, r.race, r.raceEn, r.occupation, r.occupationEn, r.surname, r.surnameEn, r.author, r.character, r.status]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q.toLowerCase())) return false;
  }
  return true;
}

const collator = new Intl.Collator("zh-Hans-CN", { numeric: true, sensitivity: "base" });

function compareBy(a: AresriaRosterRow, b: AresriaRosterRow, key: SortKey): number {
  switch (key) {
    case "id":
    case "raceScore":
    case "occupationScore":
    case "surnameScore":
    case "total":
      return a[key] - b[key];
    case "status":
      // 未认领 before 已认领 when ascending
      return (a.status === "已认领" ? 1 : 0) - (b.status === "已认领" ? 1 : 0);
    default:
      return collator.compare(a[key] || "", b[key] || "");
  }
}

export function sortRows(
  rows: AresriaRosterRow[],
  key: SortKey,
  dir: SortDir
): AresriaRosterRow[] {
  const sign = dir === "desc" ? -1 : 1;
  return rows
    .map((r, i) => ({ r, i }))
    .sort((x, y) => {
      const c = compareBy(x.r, y.r, key) * sign;
      if (c !== 0) return c;
      return x.r.id - y.r.id || x.i - y.i;
    })
    .map((x) => x.r);
}

export function filterAndSortRows(
  rows: AresriaRosterRow[],
  filter: RosterFilter,
  key: SortKey = "id",
  dir: SortDir = "asc"
): AresriaRosterRow[] {
  return sortRows(
    rows.filter((r) => matchesFilter(r, filter)),
    key,
    dir
  );
}

export function isFilterActive(f: RosterFilter): boolean {
  return Object.values(f).some((v) => typeof v === "string" && v.trim() !== "");
}
