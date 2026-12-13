"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AresriaRoster, AresriaRosterRow } from "@/lib/aresriaRoster";
import AresriaScorePanel from "@/components/AresriaScorePanel";
import { useAppData } from "@/context/AppDataContext";
import AresriaFilterBar from "@/components/AresriaFilterBar";
import {
  EMPTY_FILTER,

  filterAndSortRows,
  type RosterFilter,
  type SortDir,
  type SortKey,
} from "@/lib/aresriaView";

function scoreClass(n: number): string {
  if (n < 0) return "text-rose-400";
  if (n === 0) return "text-neutral-400";
  return "text-emerald-400";
}

export default function AresriaRosterView({ worldId }: { worldId: string }) {
  const [roster, setRoster] = useState<AresriaRoster | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [meId, setMeId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>("");
  const [filter, setFilter] = useState<RosterFilter>({ ...EMPTY_FILTER });
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [adjustId, setAdjustId] = useState<number | null>(null);
  const { reload: reloadAppData } = useAppData();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(aresriaUrl("/api/aresria/roster", worldId), { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "加载失败");
      setRoster(j.roster);
      setIsAdmin(!!j.isAdmin);
      setMeId(j.me?.id || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [worldId]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    if (!roster) return [];
    // Display only: filtering and sorting never change the stored roster.
    return filterAndSortRows(roster.rows, filter, sortKey, sortDir);
  }, [roster, filter, sortKey, sortDir]);

  const headerSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const claim = async (id: number) => {
    if (!confirm(`确认认领空位 #${id}？会在你的账号下、当前世界线新建一张角色卡（预填种族与职业，名字留给你填）。`)) {
      return;
    }
    setClaimingId(id);
    setMessage("");
    try {
      const res = await fetch("/api/aresria/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, { id })),
      });
      const j = await res.json();
      if (res.status === 409) {
        setMessage("这个空位刚被别人认领了，已刷新名单。");
        await load();
        return;
      }
      if (!res.ok) throw new Error(j.error || "认领失败");
      setRoster(j.roster);
      // The card was created on the server; refresh local app data so a later
      // save from this browser does not drop it.
      await reloadAppData().catch(() => {});
      setAdjustId(id);
      setMessage(`已认领 #${id}。角色卡「${j.characterName}」已创建，可在 Worlds → Aresria 里编辑名字。`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "认领失败");
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Aresria 居民认领名单</h1>
          <p className="text-neutral-400 text-sm mt-1">
            中型奇幻城市 100 个可认领空位。绑定世界 <span className="text-violet-300">Aresria</span>
            {roster ? ` · seed ${roster.seed} · 共 ${roster.count} 人` : null}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="text-sm px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300 hover:text-white"
          >
            刷新
          </button>
          <Link
            href="/aresria/gacha"
            className="text-sm px-3 py-1.5 rounded-lg border border-amber-700/60 bg-amber-950/40 text-amber-100 hover:bg-amber-900/40"
          >
            抽卡
          </Link>
          {isAdmin && (
            <Link
              href="/aresria/admin"
              className="text-sm px-3 py-1.5 rounded-lg border border-violet-700 bg-violet-950/40 text-violet-200 hover:bg-violet-900/40"
            >
              管理
            </Link>
          )}
        </div>
      </div>

      <div className="mb-4 rounded-lg border border-violet-900/60 bg-[#1a1028] text-violet-100 text-sm px-3 py-2">
        名单是公共数据，不写进某个账号的私人世界副本。认领后角色卡在你自己的账号里；名单上会显示角色名、种族、职业和作者。
        出身总分 = 种族分 + 职业分 + 姓氏分（名单保留抽到时的原始分数）。
      </div>

      <AresriaFilterBar
        filter={filter}
        onFilter={setFilter}
        sortKey={sortKey}
        sortDir={sortDir}
        onSortKey={setSortKey}
        onSortDir={setSortDir}
        matched={shown.length}
        total={roster?.rows.length || 0}
      />

{message && (
        <div className="mb-3 text-sm text-amber-200 border border-amber-900/50 bg-amber-950/30 rounded-lg px-3 py-2">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-3 text-sm text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}
      {loading && <p className="text-neutral-500 text-sm">加载中…</p>}

      {!loading && roster && (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead className="bg-neutral-900/80 text-neutral-400">
              <tr>
                {(
                  [
                    ["编号", "id"],
                    ["种族", "race"],
                    ["种族分", "raceScore"],
                    ["职业", "occupation"],
                    ["职业分", "occupationScore"],
                    ["姓氏", "surname"],
                    ["姓氏分", "surnameScore"],
                    ["出身总分", "total"],
                    ["认领状态", "status"],
                    ["角色卡", null],
                    ["作者", "author"],
                    ["", null],
                  ] as [string, SortKey | null][]
                ).map(([h, key]) => (
                  <th key={h || "act"} className="text-left font-medium px-2 py-2 whitespace-nowrap">
                    {key ? (
                      <button
                        type="button"
                        onClick={() => headerSort(key)}
                        className={`hover:text-white ${sortKey === key ? "text-violet-300" : ""}`}
                        title="点击排序"
                      >
                        {h}
                        {sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                      </button>
                    ) : (
                      h
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const mine = r.authorId && r.authorId === meId;
                return (
                  <tr key={r.id} className="border-t border-neutral-800/80 hover:bg-neutral-900/40">
                    <td className="px-2 py-2 text-neutral-300">{r.id}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{r.race}</td>
                    <td className={`px-2 py-2 ${scoreClass(r.raceScore)}`}>{r.raceScore}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{r.occupation}</td>
                    <td className={`px-2 py-2 ${scoreClass(r.occupationScore)}`}>{r.occupationScore}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{r.surname}</td>
                    <td className={`px-2 py-2 ${scoreClass(r.surnameScore)}`}>{r.surnameScore}</td>
                    <td className={`px-2 py-2 font-medium ${scoreClass(r.total)}`}>{r.total}</td>
                    <td className="px-2 py-2">
                      <span
                        className={`inline-block text-xs px-2 py-0.5 rounded-full border ${
                          r.status === "已认领"
                            ? "border-emerald-800 text-emerald-300 bg-emerald-950/40"
                            : "border-neutral-700 text-neutral-400"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-neutral-400 whitespace-nowrap">
                      {r.characterId ? (
                        mine ? (
                          <Link href={`/character/${r.characterId}`} className="text-violet-300 hover:underline">
                            {r.character || "角色卡"}
                          </Link>
                        ) : (
                          <span title="角色卡在作者账号内，名单显示摘要">
                            {r.character || "—"}
                          </span>
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-2 text-neutral-400 whitespace-nowrap">{r.author || "—"}</td>
                    <td className="px-2 py-2">
                      {r.status === "未认领" ? (
                        <button
                          type="button"
                          disabled={claimingId === r.id}
                          onClick={() => void claim(r.id)}
                          className="text-xs px-2.5 py-1 rounded-md bg-violet-700 hover:bg-violet-600 text-white disabled:opacity-50"
                        >
                          {claimingId === r.id ? "认领中…" : "认领"}
                        </button>
                      ) : mine ? (
                        <button
                          type="button"
                          onClick={() => setAdjustId(adjustId === r.id ? null : r.id)}
                          className="text-xs px-2.5 py-1 rounded-md border border-violet-700 text-violet-200 hover:bg-violet-950/40"
                        >
                          {adjustId === r.id ? "收起" : "调整分数"}
                        </button>
                      ) : (
                        <span className="text-neutral-600 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {adjustId !== null &&
        roster?.rows.some((r) => r.id === adjustId && r.authorId && r.authorId === meId) && (
          <div className="mt-4 max-w-xl">
            <AresriaScorePanel worldId={worldId} slotId={adjustId} />
          </div>
        )}

      <p className="mt-4 text-xs text-neutral-600">
        资料库与生成脚本在仓库 <code className="text-neutral-500">aresria/</code>；
        初始 100 人由 <code className="text-neutral-500">python3 aresria/generate_roster.py</code>（seed {roster?.seed ?? 20261213}）生成。
        公共名单存于 R2 键 <code className="text-neutral-500">aresria/roster.json</code>（本地开发为 data/aresria/roster.json）。
      </p>
    </div>
  );
}
