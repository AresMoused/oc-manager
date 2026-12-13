"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AresriaRosterRow } from "@/lib/aresriaRoster";
import type { GenerateCombination } from "@/lib/aresriaGenerate";

interface LibChoice {
  name: string;
  nameEn: string;
  score: number;
}

type Mode = "free" | "limit" | "combo";

function MultiPick({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: LibChoice[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [filter, setFilter] = useState("");
  const shown = options.filter(
    (o) => !filter.trim() || o.name.includes(filter.trim()) || o.nameEn.toLowerCase().includes(filter.trim().toLowerCase())
  );
  return (
    <div className="rounded-lg border border-neutral-800 p-2">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-sm text-neutral-300">
          限定{label}
          <span className="text-neutral-500 text-xs ml-1">
            {value.length ? `已选 ${value.length}` : "不限"}
          </span>
        </span>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-xs text-neutral-500 hover:text-white">
            清除
          </button>
        )}
      </div>
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder={`筛选${label}`}
        className="w-full bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-xs mb-1"
      />
      <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1">
        {shown.map((o) => {
          const on = value.includes(o.name);
          return (
            <button
              key={o.name}
              type="button"
              onClick={() => onChange(on ? value.filter((v) => v !== o.name) : [...value, o.name])}
              className={`text-xs px-2 py-0.5 rounded border ${
                on ? "border-violet-500 bg-violet-950/60 text-violet-100" : "border-neutral-700 text-neutral-400"
              }`}
              title={o.nameEn}
            >
              {o.name} ({o.score})
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RangePick({
  label,
  min,
  max,
  onMin,
  onMax,
}: {
  label: string;
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
}) {
  return (
    <label className="text-sm text-neutral-400 flex items-center gap-1">
      {label}分
      <input type="number" value={min} onChange={(e) => onMin(e.target.value)} placeholder="最低" className="w-16 bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm" />
      ～
      <input type="number" value={max} onChange={(e) => onMax(e.target.value)} placeholder="最高" className="w-16 bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm" />
    </label>
  );
}

export default function AresriaGeneratePanel({
  worldId,
  onAppended,
  libraryVersion = 0,
}: {
  worldId: string;
  onAppended?: () => void;
  /** Bumped after the library is saved so the choices reload. */
  libraryVersion?: number;
}) {
  const [lib, setLib] = useState<{ races: LibChoice[]; occupations: LibChoice[]; surnames: LibChoice[]; nextId: number } | null>(null);
  const [count, setCount] = useState(10);
  const [mode, setMode] = useState<Mode>("free");
  const [races, setRaces] = useState<string[]>([]);
  const [jobs, setJobs] = useState<string[]>([]);
  const [surnames, setSurnames] = useState<string[]>([]);
  const [ranges, setRanges] = useState({ rMin: "", rMax: "", jMin: "", jMax: "", sMin: "", sMax: "" });
  const [combos, setCombos] = useState<GenerateCombination[]>([]);
  const [comboDraft, setComboDraft] = useState<GenerateCombination>({});
  const [preview, setPreview] = useState<AresriaRosterRow[] | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{ seed: number; startId: number; revision: number; options: unknown } | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const loadLib = useCallback(async () => {
    const res = await fetch(aresriaUrl("/api/aresria/admin/generate", worldId), { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setLib(j);
    else if (res.status === 403) setError("需要管理员权限。");
  }, [worldId]);

  useEffect(() => {
    void loadLib();
    setPreview(null);
    setPreviewMeta(null);
  }, [worldId, loadLib, libraryVersion]);

  const options = useMemo(() => {
    const o: Record<string, unknown> = { count };
    if (mode !== "free") {
      if (races.length) o.races = races;
      if (jobs.length) o.occupations = jobs;
      if (surnames.length) o.surnames = surnames;
      const rng = (a: string, b: string) => {
        const r: Record<string, number> = {};
        if (a !== "") r.min = Number(a);
        if (b !== "") r.max = Number(b);
        return Object.keys(r).length ? r : undefined;
      };
      const rr = rng(ranges.rMin, ranges.rMax);
      const jr = rng(ranges.jMin, ranges.jMax);
      const sr = rng(ranges.sMin, ranges.sMax);
      if (rr) o.raceScore = rr;
      if (jr) o.occupationScore = jr;
      if (sr) o.surnameScore = sr;
    }
    if (mode === "combo" && combos.length) o.combinations = combos;
    return o;
  }, [count, mode, races, jobs, surnames, ranges, combos]);

  const optionsKey = JSON.stringify(options);
  const stale = previewMeta !== null && JSON.stringify(previewMeta.options) !== optionsKey;

  const doPreview = async () => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      if (mode === "combo" && !combos.length) {
        setError("请至少添加一个限定组合。");
        return;
      }
      const res = await fetch("/api/aresria/admin/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, { options, commit: false })),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(j.error || "生成失败");
        setPreview(null);
        setPreviewMeta(null);
        return;
      }
      setPreview(j.preview);
      setPreviewMeta({ seed: j.seed, startId: j.startId, revision: j.revision, options });
    } finally {
      setBusy(false);
    }
  };

  const doAppend = async () => {
    if (!preview || !previewMeta || stale) return;
    if (!confirm(`确认把预览的 ${preview.length} 条追加为 #${previewMeta.startId} 起的新空位？现有条目和认领状态不会改变。`)) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/aresria/admin/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, {
          options: previewMeta.options,
          commit: true,
          seed: previewMeta.seed,
          startId: previewMeta.startId,
          expectedRevision: previewMeta.revision,
        })),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(res.status === 409 ? "名单已变化，请重新预览。" : j.error || "追加失败");
        return;
      }
      const ids = (j.appended || []).map((r: AresriaRosterRow) => r.id);
      setMsg(`已追加 ${ids.length} 条：#${ids[0]} 到 #${ids[ids.length - 1]}。`);
      setPreview(null);
      setPreviewMeta(null);
      await loadLib();
      onAppended?.();
    } finally {
      setBusy(false);
    }
  };

  const comboText = (c: GenerateCombination) =>
    [c.race || "任意种族", c.occupation || "任意职业", c.surname || "任意姓氏"].join(" + ");

  const selectCls = "bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm";

  return (
    <section className="mt-8 rounded-xl border border-neutral-800 bg-[#111] p-4 space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-white">生成更多空位</h2>
        <p className="text-neutral-400 text-xs mt-1">
          使用当前保存的抽卡资料库（可在上方「抽卡资料库」中修改）和与 generate_roster.py 相同的抽取规则（只抽城市居民、按分数权重、三项分开抽）。
          新空位追加在当前最大编号之后{lib ? `（下一个编号 #${lib.nextId}）` : ""}，不影响已有条目。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-neutral-400 flex items-center gap-2">
          生成数量
          <input
            type="number"
            min={1}
            max={500}
            value={count}
            onChange={(e) => setCount(Math.trunc(Number(e.target.value)) || 1)}
            className="w-20 bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm"
          />
        </label>
        <div className="flex gap-1">
          {(
            [
              ["free", "不限定（同原始 100 人规则）"],
              ["limit", "限定种族 / 职业 / 姓氏"],
              ["combo", "限定组合"],
            ] as [Mode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`text-xs px-2.5 py-1.5 rounded-lg border ${
                mode === m ? "border-violet-500 bg-violet-950/60 text-violet-100" : "border-neutral-700 text-neutral-400"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode !== "free" && lib && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <MultiPick label="种族" options={lib.races} value={races} onChange={setRaces} />
            <MultiPick label="职业" options={lib.occupations} value={jobs} onChange={setJobs} />
            <MultiPick label="姓氏" options={lib.surnames} value={surnames} onChange={setSurnames} />
          </div>
          <div className="flex flex-wrap gap-3">
            <RangePick label="种族" min={ranges.rMin} max={ranges.rMax} onMin={(v) => setRanges({ ...ranges, rMin: v })} onMax={(v) => setRanges({ ...ranges, rMax: v })} />
            <RangePick label="职业" min={ranges.jMin} max={ranges.jMax} onMin={(v) => setRanges({ ...ranges, jMin: v })} onMax={(v) => setRanges({ ...ranges, jMax: v })} />
            <RangePick label="姓氏" min={ranges.sMin} max={ranges.sMax} onMin={(v) => setRanges({ ...ranges, sMin: v })} onMax={(v) => setRanges({ ...ranges, sMax: v })} />
          </div>
        </>
      )}

      {mode === "combo" && lib && (
        <div className="rounded-lg border border-neutral-800 p-2 space-y-2">
          <p className="text-xs text-neutral-500">
            每个组合可以固定种族、职业、姓氏中的一项或多项，留空表示任意。生成的每一条至少符合其中一个组合。也可以同时使用上面的限定。
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <select className={selectCls} value={comboDraft.race || ""} onChange={(e) => setComboDraft({ ...comboDraft, race: e.target.value || undefined })}>
              <option value="">任意种族</option>
              {lib.races.map((o) => (
                <option key={o.name} value={o.name}>{o.name} ({o.score})</option>
              ))}
            </select>
            <select className={selectCls} value={comboDraft.occupation || ""} onChange={(e) => setComboDraft({ ...comboDraft, occupation: e.target.value || undefined })}>
              <option value="">任意职业</option>
              {lib.occupations.map((o) => (
                <option key={o.name} value={o.name}>{o.name} ({o.score})</option>
              ))}
            </select>
            <select className={selectCls} value={comboDraft.surname || ""} onChange={(e) => setComboDraft({ ...comboDraft, surname: e.target.value || undefined })}>
              <option value="">任意姓氏</option>
              {lib.surnames.map((o) => (
                <option key={o.name} value={o.name}>{o.name} ({o.score})</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (!comboDraft.race && !comboDraft.occupation && !comboDraft.surname) return;
                setCombos((c) => [...c, comboDraft]);
                setComboDraft({});
              }}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-violet-700 text-violet-200"
            >
              添加组合
            </button>
          </div>
          {combos.length > 0 && (
            <ul className="flex flex-wrap gap-1">
              {combos.map((c, i) => (
                <li key={i} className="text-xs px-2 py-0.5 rounded border border-violet-600 text-violet-100 flex items-center gap-1">
                  {comboText(c)}
                  <button type="button" onClick={() => setCombos(combos.filter((_, k) => k !== i))} className="text-neutral-400 hover:text-white">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && <div className="text-sm text-rose-300">{error}</div>}
      {msg && <div className="text-sm text-emerald-300">{msg}</div>}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void doPreview()} className="px-3 py-2 rounded-lg border border-neutral-700 text-sm">
          预览生成结果
        </button>
        <button
          type="button"
          disabled={busy || !preview || stale}
          onClick={() => void doAppend()}
          className="px-3 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-sm text-white disabled:opacity-40"
        >
          追加到名单
        </button>
        {stale && <span className="text-xs text-amber-300 self-center">选项已更改，请重新预览。</span>}
      </div>

      {preview && (
        <div className="overflow-x-auto rounded-lg border border-neutral-800">
          <p className="text-xs text-neutral-500 px-2 py-1">
            预览 {preview.length} 条（尚未写入）· seed {previewMeta?.seed}
          </p>
          <table className="w-full text-sm">
            <thead className="text-neutral-500 text-xs">
              <tr>
                {["编号", "种族", "种族分", "职业", "职业分", "姓氏", "姓氏分", "出身总分"].map((h) => (
                  <th key={h} className="text-left px-2 py-1 font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.map((r) => (
                <tr key={r.id} className="border-t border-neutral-800/80">
                  <td className="px-2 py-1">{r.id}</td>
                  <td className="px-2 py-1">{r.race}</td>
                  <td className="px-2 py-1">{r.raceScore}</td>
                  <td className="px-2 py-1">{r.occupation}</td>
                  <td className="px-2 py-1">{r.occupationScore}</td>
                  <td className="px-2 py-1">{r.surname}</td>
                  <td className="px-2 py-1">{r.surnameScore}</td>
                  <td className="px-2 py-1">{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
