"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LIBRARY_LISTS,
  LIBRARY_LIST_LABEL,
  type LibraryChange,
  type LibraryListKey,
  type StoredLibrary,
} from "@/lib/aresriaLibrary";

interface DraftEntry {
  key: string;
  id: string;
  name: string;
  nameEn: string;
  score: string;
  cityResident: boolean;
  note: string;
}

type Draft = Record<LibraryListKey, DraftEntry[]>;

let keySeq = 0;
const newKey = () => `k${++keySeq}`;

function toDraft(lib: StoredLibrary): Draft {
  const out = {} as Draft;
  for (const k of LIBRARY_LISTS) {
    out[k] = lib[k].map((e) => ({
      key: newKey(),
      id: e.id,
      name: e.name,
      nameEn: e.nameEn,
      score: String(e.score),
      cityResident: e.cityResident,
      note: e.note || "",
    }));
  }
  return out;
}

function toWeights(lib: StoredLibrary): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(lib.scoreWeights || {})) out[k] = String(v);
  return out;
}

const KIND_LABEL: Record<LibraryChange["kind"], string> = {
  added: "新增",
  removed: "删除",
  modified: "修改",
};

export default function AresriaLibraryPanel({ worldId, onSaved }: { worldId: string; onSaved?: () => void }) {
  const [lib, setLib] = useState<StoredLibrary | null>(null);
  const [scoreOptions, setScoreOptions] = useState<number[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<LibraryListKey>("races");
  const [filter, setFilter] = useState("");
  const [preview, setPreview] = useState<LibraryChange[] | null>(null);
  const [previewKey, setPreviewKey] = useState("");
  const [previewRevision, setPreviewRevision] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = useCallback((library: StoredLibrary, options?: number[]) => {
    setLib(library);
    if (options) setScoreOptions(options);
    setDraft(toDraft(library));
    setWeights(toWeights(library));
    setPreview(null);
    setPreviewKey("");
    setPreviewRevision(null);
  }, []);

  const load = useCallback(async () => {
    const res = await fetch(aresriaUrl("/api/aresria/admin/library", worldId), { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.status === 403) {
      setErrors(["需要管理员权限。"]);
      return;
    }
    if (!res.ok) {
      setErrors([j.error || "读取资料库失败"]);
      return;
    }
    reset(j.library, j.scoreOptions);
  }, [worldId, reset]);

  useEffect(() => {
    void load();
  }, [load]);

  const payload = useMemo(() => {
    if (!draft) return null;
    const library: Record<string, unknown> = {};
    for (const k of LIBRARY_LISTS) {
      library[k] = draft[k].map((e) => ({
        id: e.id,
        name: e.name,
        nameEn: e.nameEn,
        score: e.score.trim() === "" ? "" : Number(e.score),
        cityResident: e.cityResident,
        note: e.note,
      }));
    }
    const w: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(weights)) w[k] = v.trim() === "" ? "" : Number(v);
    library.scoreWeights = w;
    return library;
  }, [draft, weights]);

  const key = JSON.stringify(payload);
  const stale = preview !== null && previewKey !== key;

  const dirty = useMemo(() => {
    if (!lib || !draft) return false;
    const orig = JSON.stringify({ d: toComparable(toDraft(lib)), w: toWeights(lib) });
    const cur = JSON.stringify({ d: toComparable(draft), w: weights });
    return orig !== cur;
  }, [lib, draft, weights]);

  const update = (k: LibraryListKey, rowKey: string, patch: Partial<DraftEntry>) => {
    setDraft((d) => (d ? { ...d, [k]: d[k].map((e) => (e.key === rowKey ? { ...e, ...patch } : e)) } : d));
    setMsg("");
  };

  const remove = (k: LibraryListKey, rowKey: string) => {
    setDraft((d) => (d ? { ...d, [k]: d[k].filter((e) => e.key !== rowKey) } : d));
    setMsg("");
  };

  const add = (k: LibraryListKey) => {
    setDraft((d) =>
      d
        ? {
            ...d,
            [k]: [
              ...d[k],
              { key: newKey(), id: "", name: "", nameEn: "", score: "0", cityResident: true, note: "" },
            ],
          }
        : d
    );
    setFilter("");
    setMsg("");
  };

  const call = async (commit: boolean) => {
    if (!payload) return;
    setBusy(true);
    setErrors([]);
    if (!commit) setMsg("");
    try {
      const res = await fetch("/api/aresria/admin/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, {
          library: payload,
          commit,
          expectedRevision: commit ? previewRevision : undefined,
        })),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 403) {
        setErrors(["需要管理员权限。"]);
        return;
      }
      if (res.status === 409) {
        setErrors(["资料库已被他人更新，请重新加载后再修改。"]);
        setPreview(null);
        return;
      }
      if (!res.ok) {
        setErrors(Array.isArray(j.errors) && j.errors.length ? j.errors : [j.error || "保存失败"]);
        setPreview(null);
        return;
      }
      if (!commit) {
        setPreview(j.changes || []);
        setPreviewKey(key);
        setPreviewRevision(typeof j.revision === "number" ? j.revision : lib?.revision ?? 0);
        return;
      }
      if (j.library) reset(j.library, j.scoreOptions);
      const n = (j.changes || []).length;
      setMsg(j.unchanged ? "资料库没有变化，未保存。" : `已保存资料库，共 ${n} 处改动（revision=${j.library?.revision ?? "?"}）。已有名单条目不会被改动。`);
      onSaved?.();
    } finally {
      setBusy(false);
    }
  };

  const input = "w-full bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm";

  const rows = draft ? draft[tab] : [];
  const f = filter.trim().toLowerCase();
  const shown = rows.filter(
    (e) => !f || e.name.toLowerCase().includes(f) || e.nameEn.toLowerCase().includes(f) || e.note.toLowerCase().includes(f)
  );

  const weightScores = useMemo(() => {
    const set = new Set<number>(scoreOptions);
    for (const k of Object.keys(weights)) if (Number.isInteger(Number(k))) set.add(Number(k));
    return [...set].sort((a, b) => a - b);
  }, [scoreOptions, weights]);

  const weightTotal = Object.values(weights).reduce((a, v) => a + (Number(v) || 0), 0);

  return (
    <section className="mt-8 rounded-xl border border-neutral-800 bg-[#111] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">抽卡资料库</h2>
          <p className="text-neutral-400 text-xs mt-1">
            修改种族、职业、姓氏和分数权重。只影响之后「生成更多空位」的抽取和选项，不会改动已有名单条目。
            {lib ? ` revision=${lib.revision}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrors([]);
            setMsg("");
            void load();
          }}
          className="text-sm px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300"
        >
          重新加载资料库
        </button>
      </div>

      {errors.length > 0 && (
        <ul className="text-sm text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded-lg px-3 py-2 list-disc pl-6">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}

      {!lib || !draft ? (
        errors.length ? null : <p className="text-sm text-neutral-500">正在读取资料库…</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {LIBRARY_LISTS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setTab(k);
                  setFilter("");
                }}
                className={`text-sm px-3 py-1.5 rounded-lg border ${
                  tab === k ? "border-violet-600 bg-violet-950/50 text-violet-100" : "border-neutral-700 text-neutral-400"
                }`}
              >
                {LIBRARY_LIST_LABEL[k]}（{draft[k].length}）
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={`筛选${LIBRARY_LIST_LABEL[tab]}名称 / 英文名 / 备注`}
              className="bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[200px]"
            />
            <button
              type="button"
              onClick={() => add(tab)}
              className="text-sm px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-white"
            >
              新增{LIBRARY_LIST_LABEL[tab]}
            </button>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-lg border border-neutral-800">
            <table className="w-full text-sm">
              <thead className="bg-neutral-900/80 text-neutral-400 sticky top-0">
                <tr>
                  {["名称", "英文名", "分数", "城市常住（参与抽取）", "备注", ""].map((h, i) => (
                    <th key={i} className="text-left font-medium px-2 py-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => {
                  const s = Number(e.score);
                  const opts = Number.isInteger(s) && !scoreOptions.includes(s) ? [...scoreOptions, s].sort((a, b) => a - b) : scoreOptions;
                  return (
                    <tr key={e.key} className="border-t border-neutral-800/80">
                      <td className="px-2 py-1 min-w-[120px]">
                        <input value={e.name} onChange={(ev) => update(tab, e.key, { name: ev.target.value })} className={input} />
                      </td>
                      <td className="px-2 py-1 min-w-[120px]">
                        <input value={e.nameEn} onChange={(ev) => update(tab, e.key, { nameEn: ev.target.value })} className={input} />
                      </td>
                      <td className="px-2 py-1">
                        <select value={e.score} onChange={(ev) => update(tab, e.key, { score: ev.target.value })} className={input}>
                          {e.score.trim() === "" || !Number.isInteger(s) ? <option value={e.score}>{e.score || "—"}</option> : null}
                          {opts.map((o) => (
                            <option key={o} value={String(o)}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${e.name} 城市常住`}
                          checked={e.cityResident}
                          onChange={(ev) => update(tab, e.key, { cityResident: ev.target.checked })}
                        />
                      </td>
                      <td className="px-2 py-1 min-w-[160px]">
                        <input value={e.note} onChange={(ev) => update(tab, e.key, { note: ev.target.value })} className={input} />
                      </td>
                      <td className="px-2 py-1">
                        <button
                          type="button"
                          onClick={() => remove(tab, e.key)}
                          className="text-xs px-2 py-0.5 rounded border border-rose-800 text-rose-300"
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-neutral-500">
            显示 {shown.length} / {rows.length} 条。未勾选「城市常住」的条目保留在库里，但不参与抽取。分数范围 {lib.scoreMin} 到 {lib.scoreMax}。
          </p>

          <div>
            <h3 className="text-sm font-medium text-white mb-1">
              分数权重 <span className="text-neutral-500 text-xs">合计 {weightTotal}</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {weightScores.map((s) => (
                <label key={s} className="text-xs text-neutral-400 flex flex-col items-center gap-1">
                  {s}
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={weights[String(s)] ?? ""}
                    placeholder="0"
                    onChange={(ev) => {
                      const v = ev.target.value;
                      setWeights((w) => ({ ...w, [String(s)]: v }));
                      setMsg("");
                    }}
                    className="w-16 bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm text-center"
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-neutral-500 mt-1">权重须为非负数，可以是小数，不能全部为 0。</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void call(false)}
              className="px-3 py-2 rounded-lg border border-neutral-700 text-sm"
            >
              查看修改前后
            </button>
            <button
              type="button"
              disabled={busy || preview === null || stale || preview.length === 0}
              onClick={() => void call(true)}
              className="px-3 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-sm text-white disabled:opacity-40"
            >
              确认保存资料库
            </button>
            <button
              type="button"
              disabled={busy || !dirty}
              onClick={() => {
                reset(lib);
                setErrors([]);
                setMsg("已放弃未保存的修改。");
              }}
              className="px-3 py-2 rounded-lg border border-neutral-700 text-sm text-neutral-300 disabled:opacity-40"
            >
              放弃修改
            </button>
            {dirty && <span className="text-xs text-amber-300 self-center">有未保存的修改</span>}
          </div>

          {preview !== null && (
            <div className="text-xs bg-black/40 border border-neutral-800 rounded-lg p-3 space-y-1">
              {stale && <p className="text-amber-300">内容已再次修改，请重新查看修改前后。</p>}
              {preview.length === 0 ? (
                <p className="text-neutral-400">资料库没有变化。</p>
              ) : (
                <>
                  <p className="text-neutral-300">共 {preview.length} 处改动，确认后保存：</p>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="text-neutral-500">
                        <tr>
                          <th className="text-left px-2 py-1">类型</th>
                          <th className="text-left px-2 py-1">项目</th>
                          <th className="text-left px-2 py-1">修改前</th>
                          <th className="text-left px-2 py-1">修改后</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.map((c, i) => (
                          <tr key={i} className="border-t border-neutral-800/80 align-top">
                            <td className="px-2 py-1 whitespace-nowrap">{KIND_LABEL[c.kind]}</td>
                            <td className="px-2 py-1 whitespace-nowrap">{c.label}</td>
                            <td className="px-2 py-1 text-neutral-400">{c.before}</td>
                            <td className="px-2 py-1 text-neutral-200">{c.after}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
          {msg && <p className="text-sm text-emerald-300">{msg}</p>}
        </>
      )}
    </section>
  );
}

function toComparable(d: Draft): Record<string, Omit<DraftEntry, "key">[]> {
  const out: Record<string, Omit<DraftEntry, "key">[]> = {};
  for (const k of LIBRARY_LISTS) out[k] = d[k].map(({ key: _key, ...rest }) => rest);
  return out;
}
