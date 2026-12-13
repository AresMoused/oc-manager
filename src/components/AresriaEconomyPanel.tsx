"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useState } from "react";
import type { GachaEconomyConfig } from "@/lib/aresriaGachaEconomy";

export default function AresriaEconomyPanel({ worldId }: { worldId: string }) {
  const [config, setConfig] = useState<GachaEconomyConfig | null>(null);
  const [revision, setRevision] = useState(0);
  const [dailyFreeTenPulls, setDailyFreeTenPulls] = useState(1);
  const [coinsPerPublish, setCoinsPerPublish] = useState(100);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    const res = await fetch(aresriaUrl("/api/aresria/admin/economy", worldId), { cache: "no-store" });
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
    setRevision(j.revision || 0);
    setDailyFreeTenPulls(Number(j.config?.dailyFreeTenPulls ?? 1));
    setCoinsPerPublish(Number(j.config?.coinsPerPublish ?? 100));
  }, [worldId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (commit: boolean) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/aresria/admin/economy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, {
          dailyFreeTenPulls,
          coinsPerPublish,
          commit,
          expectedRevision: revision,
        })),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(j.error || j.detail || "保存失败");
        return;
      }
      setConfig(j.config);
      setRevision(j.revision || 0);
      setDailyFreeTenPulls(Number(j.config?.dailyFreeTenPulls ?? dailyFreeTenPulls));
      setCoinsPerPublish(Number(j.config?.coinsPerPublish ?? coinsPerPublish));
      setMessage(commit ? "已保存凑币与免费十连设置。" : "校验通过（未提交）。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-emerald-800/50 bg-[#0c1410] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">凑币与免费十连</h2>
          <p className="text-xs text-neutral-400">
            默认每日 1 次免费十连；每在 Aresria 世界首次发布一个角色获得 100 凑币。角色卡必须有图片（头像或图库）才结算凑币，之后补上图片时再发放，每张卡仍只发一次。10 凑币 = 一次十连，1 凑币 = 单抽。修订 {revision}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="text-xs text-emerald-300 hover:underline"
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
        <div className="mb-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-100">
          {message}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-neutral-300">
          每日免费十连次数
          <input
            type="number"
            min={0}
            step={1}
            value={dailyFreeTenPulls}
            onChange={(e) => setDailyFreeTenPulls(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-neutral-700 bg-black/40 px-3 py-2 text-white"
          />
        </label>
        <label className="block text-sm text-neutral-300">
          发布角色获得凑币
          <input
            type="number"
            min={0}
            step={1}
            value={coinsPerPublish}
            onChange={(e) => setCoinsPerPublish(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-neutral-700 bg-black/40 px-3 py-2 text-white"
          />
        </label>
      </div>

      <p className="mt-3 text-xs text-neutral-500">
        每日按香港时间 0 点重置免费十连，未使用的不结转。首次初始化账本时，已在 Aresria 的角色只记账不发币。
        {config ? (
          <span>
            {" "}
            当前已存：免费十连 {config.dailyFreeTenPulls} / 发布 {config.coinsPerPublish} 币。
          </span>
        ) : null}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(false)}
          className="rounded-lg border border-neutral-600 px-3 py-1.5 text-sm text-neutral-200 disabled:opacity-50"
        >
          校验
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(true)}
          className="rounded-lg border border-emerald-600 bg-emerald-950/50 px-3 py-1.5 text-sm text-emerald-100 disabled:opacity-50"
        >
          保存
        </button>
      </div>
    </section>
  );
}
