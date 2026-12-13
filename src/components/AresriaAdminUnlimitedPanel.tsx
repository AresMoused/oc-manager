"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useState } from "react";

/** Admin page switch: admin-exclusive unlimited gacha for this worldline. */
export default function AresriaAdminUnlimitedPanel({ worldId }: { worldId: string }) {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    const res = await fetch(aresriaUrl("/api/aresria/admin/unlimited-gacha", worldId), {
      cache: "no-store",
    });
    const j = await res.json().catch(() => ({}));
    if (res.status === 403) {
      setError("需要管理员权限。");
      return;
    }
    if (!res.ok) {
      setError(j.error || "加载失败");
      return;
    }
    setEnabled(j.adminUnlimitedGacha === true);
    setRevision(j.revision || 0);
    setLoaded(true);
  }, [worldId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (next: boolean) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/aresria/admin/unlimited-gacha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          withWorldBody(worldId, { adminUnlimitedGacha: next, expectedRevision: revision })
        ),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setError(j.detail || "设置已被他人更新，请重新加载后再修改。");
        await load();
        return;
      }
      if (!res.ok) {
        setError(j.error || "保存失败");
        return;
      }
      setEnabled(j.adminUnlimitedGacha === true);
      setRevision(j.revision || 0);
      setMessage(
        j.adminUnlimitedGacha === true
          ? "已开启：本世界线的管理员抽卡不再消耗免费十连和凑币。"
          : "已关闭：管理员恢复与普通用户相同的抽卡限制。"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-violet-800/50 bg-[#120f18] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">管理员专属无限抽卡</h2>
          <p className="text-xs text-neutral-400">
            只对本世界线生效，默认关闭。开启后，只有管理员抽卡不消耗每日免费十连、不扣凑币、不限次数；普通用户不受影响。关闭后管理员与普通用户一样受限。修订 {revision}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="text-xs text-violet-300 hover:underline"
        >
          刷新
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-sm text-rose-100">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-3 rounded-lg border border-violet-800/60 bg-violet-950/40 px-3 py-2 text-sm text-violet-100">
          {message}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="管理员专属无限抽卡"
          disabled={!loaded || saving}
          onClick={() => void toggle(!enabled)}
          className={`relative inline-flex h-7 w-12 items-center rounded-full border transition disabled:opacity-50 ${
            enabled ? "border-violet-400 bg-violet-600" : "border-neutral-600 bg-neutral-800"
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white transition ${
              enabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
        <span className="text-sm text-neutral-200">
          管理员专属无限抽卡：
          <span className={enabled ? "text-violet-200 font-medium" : "text-neutral-400"}>
            {!loaded ? "加载中…" : enabled ? "已开启" : "已关闭"}
          </span>
        </span>
      </div>
    </section>
  );
}
