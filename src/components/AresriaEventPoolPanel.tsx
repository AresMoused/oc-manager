"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { EventPoolConfig, EventPoolEntry } from "@/lib/aresriaEventPool";
import type { EventPoolPreview } from "@/lib/aresriaGacha";

interface Candidate {
  slotId: number;
  characterId: string;
  authorId: string;
  author: string;
  character: string;
  race: string;
  occupation: string;
  surname: string;
  total: number;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  // datetime-local in Asia/Hong_Kong wall clock via offset
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function fromLocalInput(local: string): string | null {
  if (!local.trim()) return null;
  // Interpret as Hong Kong local time
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const isoGuess = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`;
  const t = Date.parse(isoGuess);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

export default function AresriaEventPoolPanel({ worldId }: { worldId: string }) {
  const [config, setConfig] = useState<EventPoolConfig | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [preview, setPreview] = useState<EventPoolPreview | null>(null);
  const [revision, setRevision] = useState(0);
  const [title, setTitle] = useState("活动限定卡池");
  const [note, setNote] = useState("");
  const [startLocal, setStartLocal] = useState("");
  const [entries, setEntries] = useState<EventPoolEntry[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [pickId, setPickId] = useState("");

  const load = useCallback(async () => {
    setError("");
    const res = await fetch(aresriaUrl("/api/aresria/admin/event-pool", worldId), { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.status === 403) {
      setError("需要管理员权限。");
      return;
    }
    if (!res.ok) {
      setError(j.error || "加载失败");
      return;
    }
    setConfig(j.config);
    setCandidates(j.candidates || []);
    setPreview(j.preview || null);
    setRevision(j.revision || 0);
    setTitle(j.config?.title || "活动限定卡池");
    setNote(j.config?.note || "");
    setStartLocal(toLocalInput(j.config?.startAt || null));
    setEntries(Array.isArray(j.config?.entries) ? j.config.entries : []);
  }, [worldId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedKeys = useMemo(
    () => new Set(entries.map((e) => e.authorId + "::" + e.characterId)),
    [entries]
  );

  const available = useMemo(
    () => candidates.filter((c) => !selectedKeys.has(c.authorId + "::" + c.characterId)),
    [candidates, selectedKeys]
  );

  const buildPayload = () => ({
    title,
    note,
    startAt: fromLocalInput(startLocal),
    entries,
  });

  const previewSave = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/aresria/admin/event-pool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, { config: buildPayload(), commit: false })),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "预览失败");
      setPreview(j.preview || null);
      setMessage("预览通过，可以保存。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "预览失败");
    } finally {
      setSaving(false);
    }
  };

  const commit = async () => {
    if (!confirm("确认保存活动限定卡池设置？")) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/aresria/admin/event-pool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, {
          config: buildPayload(),
          commit: true,
          expectedRevision: revision,
        })),
      });
      const j = await res.json();
      if (res.status === 409) throw new Error(j.detail || "冲突，请重新加载");
      if (!res.ok) throw new Error(j.error || "保存失败");
      setConfig(j.config);
      setPreview(j.preview || null);
      setRevision(j.revision || 0);
      setMessage("已保存活动卡池。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const addCandidate = () => {
    const c = candidates.find((x) => String(x.slotId) === pickId || x.characterId === pickId);
    if (!c) {
      setError("请选择一个已认领角色");
      return;
    }
    if (selectedKeys.has(c.authorId + "::" + c.characterId)) return;
    setEntries((list) => [
      ...list,
      {
        slotId: c.slotId,
        characterId: c.characterId,
        authorId: c.authorId,
        weight: 1,
      },
    ]);
    setPickId("");
  };

  return (
    <div className="rounded-xl border border-sky-800/50 bg-[#0c1218] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">活动限定卡池</h2>
          <p className="text-sm text-neutral-400 mt-1">
            设定开始时间，并选择已认领角色卡及其相对出现权重。revision={revision}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="text-sm text-sky-300 hover:underline"
        >
          重新加载
        </button>
      </div>

      {error && (
        <div className="text-sm text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}
      {message && (
        <div className="text-sm text-amber-200 border border-amber-900/50 bg-amber-950/30 rounded-lg px-3 py-2">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-sm text-neutral-400">
          卡池标题
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white"
          />
        </label>
        <label className="text-sm text-neutral-400">
          开始时间（香港时间）
          <input
            type="datetime-local"
            value={startLocal}
            onChange={(e) => setStartLocal(e.target.value)}
            className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white"
          />
        </label>
      </div>
      <label className="block text-sm text-neutral-400">
        备注
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white"
        />
      </label>
      <p className="text-xs text-neutral-500">
        未设定开始时间，或当前早于开始时间时，卡池不对玩家开放。清空开始时间即可关闭。
      </p>

      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-sm text-neutral-400 flex-1 min-w-[200px]">
          加入已认领角色
          <select
            value={pickId}
            onChange={(e) => setPickId(e.target.value)}
            className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">选择…（共 {available.length} 个可加）</option>
            {available.map((c) => (
              <option key={c.slotId} value={String(c.slotId)}>
                #{c.slotId} {c.character || "(未命名)"} · {c.author} · 总分 {c.total}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={addCandidate}
          className="px-3 py-2 rounded-lg bg-sky-800 hover:bg-sky-700 text-sm text-white"
        >
          加入卡池
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-700">
        <table className="w-full text-sm">
          <thead className="bg-neutral-900/80 text-neutral-400">
            <tr>
              <th className="px-2 py-1.5 text-left">编号</th>
              <th className="px-2 py-1.5 text-left">角色</th>
              <th className="px-2 py-1.5 text-left">作者</th>
              <th className="px-2 py-1.5 text-right">权重</th>
              <th className="px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-2 py-3 text-neutral-500">
                  还没有活动角色。请从已认领角色中加入。
                </td>
              </tr>
            ) : (
              entries.map((e, idx) => {
                const c = candidates.find(
                  (x) => x.characterId === e.characterId && x.authorId === e.authorId
                );
                return (
                  <tr key={e.characterId + e.authorId} className="border-t border-neutral-800">
                    <td className="px-2 py-1.5 text-neutral-400">#{e.slotId || c?.slotId || "—"}</td>
                    <td className="px-2 py-1.5 text-neutral-200">
                      {c?.character || e.characterId}
                    </td>
                    <td className="px-2 py-1.5 text-neutral-400">{c?.author || e.authorId}</td>
                    <td className="px-2 py-1.5 text-right">
                      <input
                        type="number"
                        min={0.0001}
                        step="any"
                        value={e.weight}
                        onChange={(ev) => {
                          const w = Number(ev.target.value);
                          setEntries((list) =>
                            list.map((row, i) => (i === idx ? { ...row, weight: w } : row))
                          );
                        }}
                        className="w-24 bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-right"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        className="text-xs text-rose-300 hover:underline"
                        onClick={() => setEntries((list) => list.filter((_, i) => i !== idx))}
                      >
                        移除
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {preview && (
        <div className="text-xs text-neutral-400 space-y-1">
          <div>
            预览状态：{preview.open ? "开放" : "未开放"}
            {preview.closedReason ? `（${preview.closedReason}）` : ""}
          </div>
          <div className="flex flex-wrap gap-2">
            {preview.characters.slice(0, 12).map((c) => (
              <span key={c.characterId} className="rounded border border-neutral-700 px-2 py-0.5">
                {c.name} {(c.rate * 100).toFixed(2)}%
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void previewSave()}
          className="px-3 py-2 rounded-lg border border-neutral-600 text-sm text-neutral-200 hover:text-white disabled:opacity-50"
        >
          预览校验
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void commit()}
          className="px-3 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-sm text-white disabled:opacity-50"
        >
          保存活动卡池
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setStartLocal("");
            setMessage("已清空开始时间（尚未保存）。保存后卡池关闭。");
          }}
          className="px-3 py-2 rounded-lg border border-rose-800/60 text-sm text-rose-200"
        >
          清空开始时间
        </button>
      </div>

      {config && (
        <p className="text-[11px] text-neutral-600">
          当前存储更新于 {config.updatedAt || "—"}
        </p>
      )}
    </div>
  );
}
