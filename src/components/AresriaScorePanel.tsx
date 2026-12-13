"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useState } from "react";
import {
  ASSIGN_KEYS,
  ASSIGN_LABELS,
  SCORE_KEYS,
  SCORE_LABELS,
  lowerBound,
  pointsAssigned,
  pointsEarned,
  type AresriaScoreState,
  type AssignKey,
  type ScoreKey,
} from "@/lib/aresriaScore";

type Draft = {
  current: Record<ScoreKey, number>;
  assigned: Record<AssignKey, number>;
};

function toDraft(s: AresriaScoreState): Draft {
  return { current: { ...s.current }, assigned: { ...s.assigned } };
}

/**
 * Author-only control: lower origin scores to earn points, assign them to
 * 财富 / 名声 / 等级. Saved on the author's own character card.
 */
export default function AresriaScorePanel({
  worldId = "aresria",
  slotId,
  compact = false,
}: {
  worldId?: string;
  slotId: number;
  compact?: boolean;
}) {
  const [state, setState] = useState<AresriaScoreState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(aresriaUrl("/api/aresria/score", worldId, { id: slotId }), { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (res.status === 403) {
        setHidden(true);
        return;
      }
      if (!res.ok) {
        setError(
          j.error === "card_not_found"
            ? "找不到这张角色卡（可能已被删除）。"
            : j.error || "加载失败"
        );
        return;
      }
      setState(j.state);
      setDraft(toDraft(j.state));
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    }
  }, [slotId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (hidden) return null;
  if (error) {
    return (
      <div className="text-sm text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded-lg px-3 py-2">
        {error}
      </div>
    );
  }
  if (!state || !draft) return <p className="text-neutral-500 text-sm">加载出身分数…</p>;

  const preview = { original: state.original, current: draft.current, assigned: draft.assigned };
  const earned = pointsEarned(preview);
  const used = pointsAssigned(preview);
  const remaining = earned - used;

  const setScore = (k: ScoreKey, v: number) =>
    setDraft((d) => (d ? { ...d, current: { ...d.current, [k]: v } } : d));
  const setAssign = (k: AssignKey, v: number) =>
    setDraft((d) => (d ? { ...d, assigned: { ...d.assigned, [k]: v } } : d));

  const save = async () => {
    setSaving(true);
    setErrors([]);
    setMsg("");
    try {
      const res = await fetch("/api/aresria/score", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, { id: slotId, current: draft.current, assigned: draft.assigned })),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(Array.isArray(j.errors) ? j.errors : [j.error || "保存失败"]);
        return;
      }
      setState(j.state);
      setDraft(toDraft(j.state));
      setMsg("已保存到你的角色卡。公共名单保留原始分数。");
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "保存失败"]);
    } finally {
      setSaving(false);
    }
  };

  const num =
    "w-20 bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1 text-sm text-center";

  return (
    <div
      className={`rounded-xl border border-violet-900/60 bg-[#140d22] ${compact ? "p-3" : "p-4"} space-y-3`}
      data-testid={`aresria-score-${slotId}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-violet-200">
          出身分数调整 · 空位 #{slotId}
        </h3>
        <span className="text-xs text-neutral-500">
          只有认领者可以调整；每降低 1 分得 1 点
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead className="text-neutral-500 text-xs">
            <tr>
              <th className="text-left pr-4 py-1 font-normal"></th>
              <th className="px-2 py-1 font-normal">原始</th>
              <th className="px-2 py-1 font-normal">当前</th>
              <th className="px-2 py-1 font-normal">可降到</th>
            </tr>
          </thead>
          <tbody>
            {SCORE_KEYS.map((k) => {
              const lo = lowerBound(state.original[k]);
              const hi = state.original[k];
              return (
                <tr key={k}>
                  <td className="pr-4 py-1 text-neutral-300">{SCORE_LABELS[k]}分</td>
                  <td className="px-2 py-1 text-center text-neutral-400">{hi}</td>
                  <td className="px-2 py-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`降低${SCORE_LABELS[k]}分`}
                        disabled={draft.current[k] <= lo}
                        onClick={() => setScore(k, draft.current[k] - 1)}
                        className="w-6 h-6 rounded border border-neutral-700 text-neutral-300 disabled:opacity-30"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={lo}
                        max={hi}
                        step={1}
                        value={draft.current[k]}
                        onChange={(e) => setScore(k, Math.trunc(Number(e.target.value)))}
                        className={num}
                      />
                      <button
                        type="button"
                        aria-label={`恢复${SCORE_LABELS[k]}分`}
                        disabled={draft.current[k] >= hi}
                        onClick={() => setScore(k, draft.current[k] + 1)}
                        className="w-6 h-6 rounded border border-neutral-700 text-neutral-300 disabled:opacity-30"
                      >
                        ＋
                      </button>
                    </div>
                  </td>
                  <td className="px-2 py-1 text-center text-neutral-500">{lo}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <span>
          得到点数：<span className="text-white font-medium">{earned}</span>
        </span>
        <span>
          已分配：<span className="text-white font-medium">{used}</span>
        </span>
        <span className={remaining < 0 ? "text-rose-400" : "text-neutral-300"}>
          未分配：<span className="font-medium">{remaining}</span>
        </span>
      </div>

      <div className="flex flex-wrap gap-3">
        {ASSIGN_KEYS.map((k) => (
          <label key={k} className="text-sm text-neutral-400 flex items-center gap-2">
            {ASSIGN_LABELS[k]}
            <input
              type="number"
              min={0}
              step={1}
              value={draft.assigned[k]}
              onChange={(e) => setAssign(k, Math.trunc(Number(e.target.value)) || 0)}
              className={num}
            />
          </label>
        ))}
      </div>

      {errors.length > 0 && (
        <ul className="text-sm text-rose-300 list-disc pl-5">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {msg && <p className="text-sm text-emerald-300">{msg}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || remaining < 0}
          onClick={() => void save()}
          className="px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-sm text-white disabled:opacity-50"
        >
          {saving ? "保存中…" : "保存调整"}
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(toDraft(state));
            setErrors([]);
            setMsg("");
          }}
          className="px-3 py-1.5 rounded-lg border border-neutral-700 text-sm text-neutral-300"
        >
          还原
        </button>
      </div>
    </div>
  );
}
