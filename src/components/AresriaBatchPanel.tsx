"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useState } from "react";
import type { AresriaRosterRow } from "@/lib/aresriaRoster";

interface Change {
  id: number;
  before: AresriaRosterRow;
  after: AresriaRosterRow;
}

const EMPTY = {
  race: "",
  raceScore: "",
  occupation: "",
  occupationScore: "",
  surname: "",
  surnameScore: "",
  status: "",
  author: "",
  authorId: "",
  character: "",
  characterId: "",
};

function summary(r: AresriaRosterRow): string {
  return `${r.race}(${r.raceScore}) / ${r.occupation}(${r.occupationScore}) / ${r.surname}(${r.surnameScore}) 总分 ${r.total} · ${r.status} · 作者 ${r.author || "—"} · 角色卡 ${r.character || "—"}`;
}

export default function AresriaBatchPanel({ worldId, 
  selectedIds,
  onSaved,
  onClearSelection,
}: { worldId: string; 
  selectedIds: number[];
  onSaved: () => void;
  onClearSelection: () => void;
}) {
  const [form, setForm] = useState({ ...EMPTY });
  const [preview, setPreview] = useState<Change[] | null>(null);
  const [previewKey, setPreviewKey] = useState("");
  const [revision, setRevision] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const key = JSON.stringify({ ids: [...selectedIds].sort((a, b) => a - b), form });
  const stale = preview !== null && previewKey !== key;
  const ids = [...selectedIds].sort((a, b) => a - b);
  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const input = "mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1.5 text-sm";

  const call = async (commit: boolean) => {
    setBusy(true);
    setError("");
    if (!commit) setMsg("");
    try {
      const res = await fetch("/api/aresria/admin/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, {
          ids,
          patch: form,
          commit,
          expectedRevision: commit ? revision : undefined,
        })),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 403) {
        setError("需要管理员权限。");
        return;
      }
      if (res.status === 409) {
        setError("名单已被他人更新，请重新预览后再保存。");
        setPreview(null);
        onSaved();
        return;
      }
      if (!res.ok) {
        setError(j.error || "操作失败");
        return;
      }
      if (!commit) {
        setPreview(j.changes || []);
        setPreviewKey(key);
        setRevision(j.revision ?? null);
      } else {
        setMsg(`已批量修改 ${(j.changes || []).length} 条。`);
        setPreview(null);
        setForm({ ...EMPTY });
        onSaved();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-xl border border-neutral-800 bg-[#111] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">批量修改</h2>
        <span className="text-sm text-neutral-400">
          已选 {ids.length} 条{ids.length ? `：${ids.map((i) => "#" + i).join(" ")}` : ""}
        </span>
      </div>
      <p className="text-xs text-neutral-500">
        在上方「全部条目」里勾选要改的条目，或勾选表头全选当前筛选出的条目。下面留空的字段不会改动。
        认领状态改为「未认领」会释放认领并清空作者和角色卡（作者自己的角色卡不会删除）。
      </p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <label className="text-xs text-neutral-400">种族<input value={form.race} onChange={(e) => set("race", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">种族分<input type="number" value={form.raceScore} onChange={(e) => set("raceScore", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">职业<input value={form.occupation} onChange={(e) => set("occupation", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">职业分<input type="number" value={form.occupationScore} onChange={(e) => set("occupationScore", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">姓氏<input value={form.surname} onChange={(e) => set("surname", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">姓氏分<input type="number" value={form.surnameScore} onChange={(e) => set("surnameScore", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">
          认领状态
          <select value={form.status} onChange={(e) => set("status", e.target.value)} className={input}>
            <option value="">不改</option>
            <option value="未认领">未认领（释放认领）</option>
            <option value="已认领">已认领</option>
          </select>
        </label>
        <label className="text-xs text-neutral-400">作者<input value={form.author} onChange={(e) => set("author", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">作者 ID<input value={form.authorId} onChange={(e) => set("authorId", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">角色卡名称<input value={form.character} onChange={(e) => set("character", e.target.value)} placeholder="不改" className={input} /></label>
        <label className="text-xs text-neutral-400">角色卡 ID<input value={form.characterId} onChange={(e) => set("characterId", e.target.value)} placeholder="不改" className={input} /></label>
      </div>

      {error && <div className="text-sm text-rose-300">{error}</div>}
      {msg && <div className="text-sm text-emerald-300">{msg}</div>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || ids.length === 0}
          onClick={() => void call(false)}
          className="px-3 py-2 rounded-lg border border-neutral-700 text-sm disabled:opacity-40"
        >
          预览修改前后
        </button>
        <button
          type="button"
          disabled={busy || !preview || stale}
          onClick={() => void call(true)}
          className="px-3 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-sm text-white disabled:opacity-40"
        >
          保存到所选 {ids.length} 条
        </button>
        <button
          type="button"
          disabled={ids.length === 0}
          onClick={() => {
            onClearSelection();
            setPreview(null);
          }}
          className="px-3 py-2 rounded-lg border border-neutral-700 text-sm text-neutral-300 disabled:opacity-40"
        >
          清除选择
        </button>
        {stale && <span className="text-xs text-amber-300 self-center">选择或内容已更改，请重新预览。</span>}
      </div>

      {preview && (
        <div className="overflow-x-auto rounded-lg border border-neutral-800">
          <table className="w-full text-xs">
            <thead className="text-neutral-500">
              <tr>
                <th className="text-left px-2 py-1 font-normal">编号</th>
                <th className="text-left px-2 py-1 font-normal">修改前</th>
                <th className="text-left px-2 py-1 font-normal">修改后</th>
              </tr>
            </thead>
            <tbody>
              {preview.map((c) => (
                <tr key={c.id} className="border-t border-neutral-800/80 align-top">
                  <td className="px-2 py-1">#{c.id}</td>
                  <td className="px-2 py-1 text-neutral-400">{summary(c.before)}</td>
                  <td className="px-2 py-1 text-violet-100">{summary(c.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
