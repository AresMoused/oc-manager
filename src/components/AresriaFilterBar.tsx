"use client";

import { useState } from "react";
import {
  EMPTY_FILTER,
  SORT_KEYS,
  isFilterActive,
  type RosterFilter,
  type SortDir,
  type SortKey,
} from "@/lib/aresriaView";

const inputCls = "bg-[#111] border border-neutral-700 rounded-lg px-2 py-1.5 text-sm";

function Range({
  label,
  min,
  max,
  onMin,
  onMax,
  width = "w-16",
}: {
  label: string;
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
  width?: string;
}) {
  return (
    <label className="text-xs text-neutral-400 flex items-center gap-1">
      {label}
      <input type="number" value={min} onChange={(e) => onMin(e.target.value)} placeholder="最小" className={`${inputCls} ${width}`} />
      ～
      <input type="number" value={max} onChange={(e) => onMax(e.target.value)} placeholder="最大" className={`${inputCls} ${width}`} />
    </label>
  );
}

export default function AresriaFilterBar({
  filter,
  onFilter,
  sortKey,
  sortDir,
  onSortKey,
  onSortDir,
  matched,
  total,
  onToggleSortDir,
}: {
  filter: RosterFilter;
  onFilter: (f: RosterFilter) => void;
  sortKey: SortKey;
  sortDir: SortDir;
  onSortKey: (k: SortKey) => void;
  onSortDir: (d: SortDir) => void;
  matched: number;
  total: number;
  onToggleSortDir?: () => void;
}) {
  const [open, setOpen] = useState(false);
  void onToggleSortDir;
  const set = (k: keyof RosterFilter, v: string) => onFilter({ ...filter, [k]: v });
  const f = filter;

  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap gap-2 items-center">
        <input
          value={f.q || ""}
          onChange={(e) => set("q", e.target.value)}
          placeholder="搜索编号 / 种族 / 职业 / 姓氏 / 作者"
          className={`${inputCls} px-3 py-2 min-w-[240px]`}
        />
        <select
          value={f.status || ""}
          onChange={(e) => set("status", e.target.value)}
          className={`${inputCls} px-3 py-2`}
        >
          <option value="">全部状态</option>
          <option value="未认领">未认领</option>
          <option value="已认领">已认领</option>
        </select>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`text-sm px-3 py-2 rounded-lg border ${
            open ? "border-violet-600 text-violet-200" : "border-neutral-700 text-neutral-300"
          }`}
        >
          {open ? "收起筛选" : "更多筛选"}
        </button>
        <label className="text-sm text-neutral-400 flex items-center gap-1">
          排序
          <select
            value={sortKey}
            onChange={(e) => onSortKey(e.target.value as SortKey)}
            className={`${inputCls} px-2 py-2`}
          >
            {SORT_KEYS.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => onSortDir(sortDir === "asc" ? "desc" : "asc")}
          className="text-sm px-3 py-2 rounded-lg border border-neutral-700 text-neutral-300"
          title="切换升序 / 降序"
        >
          {sortDir === "asc" ? "↑ 升序" : "↓ 降序"}
        </button>
        {isFilterActive(f) && (
          <button
            type="button"
            onClick={() => onFilter({ ...EMPTY_FILTER })}
            className="text-sm px-3 py-2 rounded-lg border border-neutral-700 text-neutral-400 hover:text-white"
          >
            清除筛选
          </button>
        )}
        <span className="text-neutral-500 text-sm">
          符合 {matched} / {total} 条
        </span>
      </div>

      {open && (
        <div className="rounded-lg border border-neutral-800 bg-[#111] p-3 flex flex-wrap gap-3 items-center">
          <Range label="编号" min={f.idMin || ""} max={f.idMax || ""} onMin={(v) => set("idMin", v)} onMax={(v) => set("idMax", v)} />
          <label className="text-xs text-neutral-400 flex items-center gap-1">
            种族
            <input value={f.race || ""} onChange={(e) => set("race", e.target.value)} className={`${inputCls} w-24`} />
          </label>
          <label className="text-xs text-neutral-400 flex items-center gap-1">
            职业
            <input value={f.occupation || ""} onChange={(e) => set("occupation", e.target.value)} className={`${inputCls} w-24`} />
          </label>
          <label className="text-xs text-neutral-400 flex items-center gap-1">
            姓氏
            <input value={f.surname || ""} onChange={(e) => set("surname", e.target.value)} className={`${inputCls} w-24`} />
          </label>
          <label className="text-xs text-neutral-400 flex items-center gap-1">
            作者
            <input value={f.author || ""} onChange={(e) => set("author", e.target.value)} className={`${inputCls} w-24`} />
          </label>
          <Range label="种族分" min={f.raceScoreMin || ""} max={f.raceScoreMax || ""} onMin={(v) => set("raceScoreMin", v)} onMax={(v) => set("raceScoreMax", v)} />
          <Range label="职业分" min={f.occupationScoreMin || ""} max={f.occupationScoreMax || ""} onMin={(v) => set("occupationScoreMin", v)} onMax={(v) => set("occupationScoreMax", v)} />
          <Range label="姓氏分" min={f.surnameScoreMin || ""} max={f.surnameScoreMax || ""} onMin={(v) => set("surnameScoreMin", v)} onMax={(v) => set("surnameScoreMax", v)} />
          <Range label="出身总分" min={f.totalMin || ""} max={f.totalMax || ""} onMin={(v) => set("totalMin", v)} onMax={(v) => set("totalMax", v)} />
        </div>
      )}
    </div>
  );
}
