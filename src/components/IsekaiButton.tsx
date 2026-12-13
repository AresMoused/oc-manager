"use client";

import { useEffect, useState } from "react";
import { formatWorldNumber } from "@/lib/aresriaWorldlines";
import {
  isekaiTargetsFor,
  worldlineOfCharacter,
  type IsekaiTargetInfo,
} from "@/lib/characterIsekai";

/** 「异世界转生」 button + worldline picker on the owner's character card page. */
export default function IsekaiButton({
  characterId,
  characterWorld,
  characterName,
  beforeCopy,
}: {
  characterId: string;
  characterWorld: string;
  characterName: string;
  /** Flush pending edits so the copy includes the latest saved card. */
  beforeCopy?: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [worldlines, setWorldlines] = useState<IsekaiTargetInfo[]>([]);
  const [selected, setSelected] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/aresria/worldlines", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "读取世界线失败");
        return j;
      })
      .then((j) => {
        if (cancelled) return;
        const list: IsekaiTargetInfo[] = Array.isArray(j.worldlines) ? j.worldlines : [];
        setWorldlines(list);
        const targets = isekaiTargetsFor(list, characterWorld);
        setSelected(targets[0]?.id || "");
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "读取世界线失败");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, characterWorld]);

  const current = worldlineOfCharacter(worldlines, characterWorld);
  const targets = isekaiTargetsFor(worldlines, characterWorld);

  const submit = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (beforeCopy) await beforeCopy().catch(() => undefined);
      const res = await fetch("/api/characters/isekai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterId, targetWorldId: selected }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.character?.id) {
        throw new Error(j.error || "转生失败");
      }
      // Full navigation so the app reloads the character list including the copy.
      window.location.href = "/character/" + encodeURIComponent(j.character.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "转生失败");
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="px-3 py-1.5 text-xs text-violet-200 border border-violet-700/60 rounded-lg hover:bg-violet-950/40 transition"
      >
        异世界转生
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
          onClick={() => !busy && setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-neutral-800 bg-neutral-950 p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-white mb-1">异世界转生</h2>
            <p className="text-xs text-neutral-400 mb-3">
              将「{characterName || "未命名"}」复制一份到另一个世界线。原角色卡不会被修改，
              复制出来的新卡可以像普通角色卡一样继续编辑。
            </p>
            <p className="text-xs text-neutral-500 mb-3">
              当前所属：
              {current
                ? `${current.name}（世界号 ${formatWorldNumber(current.worldNumber)}）`
                : characterWorld
                  ? `${characterWorld}（非抽卡世界线）`
                  : "未设置世界"}
            </p>
            {loading ? (
              <p className="text-sm text-neutral-500 py-4">读取世界线…</p>
            ) : targets.length === 0 ? (
              <p className="text-sm text-neutral-400 py-4">
                目前没有其他可转生的世界线。
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {targets.map((w) => (
                  <label
                    key={w.id}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 cursor-pointer text-sm ${
                      selected === w.id
                        ? "border-violet-600 bg-violet-950/30 text-violet-100"
                        : "border-neutral-800 text-neutral-300 hover:bg-neutral-900"
                    }`}
                  >
                    <input
                      type="radio"
                      name="isekai-target"
                      checked={selected === w.id}
                      onChange={() => setSelected(w.id)}
                    />
                    <span className="flex-1">{w.name}</span>
                    <span className="text-xs text-neutral-500">
                      世界号 {formatWorldNumber(w.worldNumber)}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-xs text-neutral-300 border border-neutral-700 rounded-lg hover:bg-neutral-800"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy || loading || !selected || targets.length === 0}
                onClick={submit}
                className="px-3 py-1.5 text-xs text-white bg-violet-700 rounded-lg hover:bg-violet-600 disabled:opacity-50"
              >
                {busy ? "转生中…" : "转生到此世界线"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
