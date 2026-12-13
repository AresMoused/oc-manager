"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { AresriaRosterRow, ClaimStatus } from "@/lib/aresriaRoster";
import AresriaGeneratePanel from "@/components/AresriaGeneratePanel";
import AresriaBatchPanel from "@/components/AresriaBatchPanel";
import AresriaLibraryPanel from "@/components/AresriaLibraryPanel";
import AresriaEventPoolPanel from "@/components/AresriaEventPoolPanel";
import AresriaEconomyPanel from "@/components/AresriaEconomyPanel";
import AresriaFilterBar from "@/components/AresriaFilterBar";
import {
  EMPTY_FILTER,
  filterAndSortRows,
  type RosterFilter,
  type SortDir,
  type SortKey,
} from "@/lib/aresriaView";
import { useMemo } from "react";

function describe(r: AresriaRosterRow): string {
  return `#${r.id} ${r.race}(${r.raceScore}) / ${r.occupation}(${r.occupationScore}) / ${r.surname}(${r.surnameScore}) 总分 ${r.total} · ${r.status} · 作者 ${r.author || "—"} · 角色卡 ${r.character || "—"} (${r.characterId || "—"})`;
}

export default function AresriaAdminView() {
  const [q, setQ] = useState("");
  const [matches, setMatches] = useState<AresriaRosterRow[]>([]);
  const [selected, setSelected] = useState<AresriaRosterRow | null>(null);
  const [before, setBefore] = useState<AresriaRosterRow | null>(null);
  const [revision, setRevision] = useState(0);
  const [compare, setCompare] = useState("");
  const [error, setError] = useState("");
  const [all, setAll] = useState<AresriaRosterRow[]>([]);
  const [browseFilter, setBrowseFilter] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState<number[]>([]);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [browseFilters, setBrowseFilters] = useState<RosterFilter>({ ...EMPTY_FILTER });
  const [browseSortKey, setBrowseSortKey] = useState<SortKey>("id");
  const [browseSortDir, setBrowseSortDir] = useState<SortDir>("asc");
  const [form, setForm] = useState({
    race: "",
    raceScore: 0,
    occupation: "",
    occupationScore: 0,
    surname: "",
    surnameScore: 0,
    status: "未认领" as ClaimStatus,
    author: "",
    authorId: "",
    character: "",
    characterId: "",
  });

  const refreshRevision = useCallback(async () => {
    const res = await fetch("/api/aresria/roster", { cache: "no-store" });
    const j = await res.json();
    if (res.ok) setRevision(j.roster?.revision || 0);
    return j;
  }, []);

  useEffect(() => {
    void refreshRevision().then((j) => {
      if (j?.error === "forbidden" || j?.isAdmin === false) {
        // roster GET returns isAdmin; non-admins can load roster but admin page should gate
      }
      if (j && j.isAdmin === false) setError("需要管理员权限（ADMIN_USER_IDS / ADMIN_ROLE_IDS）。");
    });
  }, [refreshRevision]);

  const loadAll = useCallback(async () => {
    const res = await fetch("/api/aresria/admin?q=", { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.status === 403) {
      setError("需要管理员权限。");
      return;
    }
    if (res.ok) {
      setAll(j.matches || []);
      if (typeof j.revision === "number") setRevision(j.revision);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const browseRows = useMemo(() => {
    const f = { ...browseFilters };
    if (browseFilter.trim() && !f.q) f.q = browseFilter.trim();
    return filterAndSortRows(all, f, browseSortKey, browseSortDir);
  }, [all, browseFilters, browseFilter, browseSortKey, browseSortDir]);

  const visibleIds = browseRows.map((r) => r.id);
  const allVisibleChecked = visibleIds.length > 0 && visibleIds.every((id) => checked.includes(id));

  const find = async () => {
    setError("");
    setCompare("");
    const res = await fetch(`/api/aresria/admin?q=${encodeURIComponent(q.trim())}`, {
      cache: "no-store",
    });
    const j = await res.json();
    if (res.status === 403) {
      setError("需要管理员权限。");
      return;
    }
    if (!res.ok) {
      setError(j.error || "查找失败");
      return;
    }
    setMatches(j.matches || []);
    if (!j.matches?.length) {
      setSelected(null);
      setError("没有找到这一条。");
      return;
    }
    const hit = j.matches[0] as AresriaRosterRow;
    fill(hit);
  };

  const fill = (r: AresriaRosterRow) => {
    setSelected(r);
    setBefore({ ...r });
    setForm({
      race: r.race,
      raceScore: r.raceScore,
      occupation: r.occupation,
      occupationScore: r.occupationScore,
      surname: r.surname,
      surnameScore: r.surnameScore,
      status: r.status,
      author: r.author,
      authorId: r.authorId,
      character: r.character,
      characterId: r.characterId,
    });
    setError("");
    setCompare("");
    setConfirming(false);
  };

  const preview = () => {
    if (!before || !selected) return;
    const next = {
      ...selected,
      ...form,
      total: form.raceScore + form.occupationScore + form.surnameScore,
    };
    setCompare(`修改前：${describe(before)}\n修改后：${describe(next as AresriaRosterRow)}`);
  };

  const save = async () => {
    if (!selected) return;
    if (!confirming) {
      preview();
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError("");
    const res = await fetch("/api/aresria/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        expectedRevision: revision,
        patch: form,
      }),
    });
    const j = await res.json();
    if (res.status === 409) {
      setError("名单已被他人更新，请刷新后再保存。");
      await refreshRevision();
      return;
    }
    if (!res.ok) {
      setError(j.error || "保存失败");
      return;
    }
    setBefore(j.after);
    setSelected(j.after);
    setRevision(j.roster?.revision || revision + 1);
    await loadAll();
    setCompare(`已保存这一条。\n${describe(j.after)}`);
  };

  const release = () => {
    setForm((f) => ({
      ...f,
      status: "未认领",
      author: "",
      authorId: "",
      character: "",
      characterId: "",
    }));
    setCompare("已把这一条改回未认领，尚未点保存。作者自己的角色卡不会自动删除。");
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Aresria 管理</h1>
          <p className="text-neutral-400 text-sm mt-1">
            按编号、种族、职业、姓氏或作者找到一条，只改这一条。revision={revision}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/aresria" className="text-sm text-violet-300 hover:underline">
            ← 返回卡池
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="按编号、种族、职业、姓氏或作者查找"
          className="bg-[#111] border border-neutral-700 rounded-lg px-3 py-2 text-sm flex-1 min-w-[220px]"
          onKeyDown={(e) => {
            if (e.key === "Enter") void find();
          }}
        />
        <button
          type="button"
          onClick={() => void find()}
          className="px-3 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-sm text-white"
        >
          查找指定条目
        </button>
      </div>

      {error && (
        <div className="mb-3 text-sm text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {matches.length > 1 && (
        <div className="mb-3 text-sm text-neutral-400">
          找到 {matches.length} 条，先打开第一条；也可点选：
          <div className="flex flex-wrap gap-2 mt-2">
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => fill(m)}
                className={`text-xs px-2 py-1 rounded border ${
                  selected?.id === m.id
                    ? "border-violet-600 text-violet-200"
                    : "border-neutral-700 text-neutral-400"
                }`}
              >
                #{m.id} {m.race}/{m.occupation}/{m.surname}
              </button>
            ))}
          </div>
        </div>
      )}

      {!selected ? (
        <p className="text-neutral-500 text-sm">先找到一条，再只改这一条。</p>
      ) : (
        <div className="rounded-xl border border-neutral-800 bg-[#111] p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-sm text-neutral-400">
              编号
              <input disabled value={selected.id} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-neutral-300" />
            </label>
            <label className="text-sm text-neutral-400">
              认领状态
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ClaimStatus })}
                className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2"
              >
                <option value="未认领">未认领</option>
                <option value="已认领">已认领</option>
              </select>
            </label>
            <label className="text-sm text-neutral-400">
              种族
              <input value={form.race} onChange={(e) => setForm({ ...form, race: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              种族分
              <input type="number" min={-2} max={10} value={form.raceScore} onChange={(e) => setForm({ ...form, raceScore: Number(e.target.value) })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              职业
              <input value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              职业分
              <input type="number" min={-2} max={10} value={form.occupationScore} onChange={(e) => setForm({ ...form, occupationScore: Number(e.target.value) })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              姓氏
              <input value={form.surname} onChange={(e) => setForm({ ...form, surname: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              姓氏分
              <input type="number" min={-2} max={10} value={form.surnameScore} onChange={(e) => setForm({ ...form, surnameScore: Number(e.target.value) })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              作者
              <input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              作者 ID
              <input value={form.authorId} onChange={(e) => setForm({ ...form, authorId: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              角色卡名称
              <input value={form.character} onChange={(e) => setForm({ ...form, character: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
            <label className="text-sm text-neutral-400">
              角色卡 ID
              <input value={form.characterId} onChange={(e) => setForm({ ...form, characterId: e.target.value })} className="mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2" />
            </label>
          </div>
          <p className="text-sm text-neutral-400">
            出身总分预览：{" "}
            <span className="text-white font-medium">
              {form.raceScore + form.occupationScore + form.surnameScore}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={preview} className="px-3 py-2 rounded-lg border border-neutral-700 text-sm">
              查看修改前后
            </button>
            <button type="button" onClick={() => void save()} className="px-3 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-sm text-white">
              {confirming ? "确认保存这一条" : "保存这一条"}
            </button>
            <button type="button" onClick={release} className="px-3 py-2 rounded-lg border border-neutral-700 text-sm text-neutral-300">
              释放这一条的认领
            </button>
          </div>
          {compare && (
            <pre className="whitespace-pre-wrap text-xs text-neutral-300 bg-black/40 border border-neutral-800 rounded-lg p-3">
              {compare}
            </pre>
          )}
        </div>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="text-lg font-semibold text-white">全部条目（{all.length}）</h2>
          <div className="flex gap-2">
            <input
              value={browseFilter}
              onChange={(e) => setBrowseFilter(e.target.value)}
              placeholder="筛选编号 / 种族 / 职业 / 姓氏 / 作者"
              className="bg-[#111] border border-neutral-700 rounded-lg px-3 py-1.5 text-sm"
            />
            <button type="button" onClick={() => void loadAll()} className="text-sm px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300">
              刷新
            </button>
          </div>
        </div>
        <AresriaFilterBar
          filter={browseFilters}
          onFilter={setBrowseFilters}
          sortKey={browseSortKey}
          sortDir={browseSortDir}
          onSortKey={setBrowseSortKey}
          onSortDir={setBrowseSortDir}
          matched={browseRows.length}
          total={all.length}
        />
        <p className="text-xs text-neutral-500 mb-2">已勾选 {checked.length} 条，用于下方批量修改。</p>
        <div className="overflow-x-auto max-h-[480px] overflow-y-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead className="bg-neutral-900/80 text-neutral-400 sticky top-0">
              <tr>
                <th className="px-2 py-2">
                  <input
                    type="checkbox"
                    aria-label="全选当前筛选出的条目"
                    checked={allVisibleChecked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setChecked((prev) => Array.from(new Set([...prev, ...visibleIds])));
                      } else {
                        setChecked((prev) => prev.filter((id) => !visibleIds.includes(id)));
                      }
                    }}
                  />
                </th>
                {["编号", "种族", "职业", "姓氏", "出身总分", "认领状态", "作者", ""].map((h) => (
                  <th key={h || "edit"} className="text-left font-medium px-2 py-2 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {browseRows.map((r) => (
                  <tr
                    key={r.id}
                    className={`border-t border-neutral-800/80 hover:bg-neutral-900/40 ${                      selected?.id === r.id ? "bg-violet-950/30" : ""
                    }`}
                  >
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        aria-label={`选择 #${r.id}`}
                        checked={checked.includes(r.id)}
                        onChange={(e) =>
                          setChecked((prev) =>
                            e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-1.5">{r.id}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{r.race} <span className="text-neutral-500">({r.raceScore})</span></td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{r.occupation} <span className="text-neutral-500">({r.occupationScore})</span></td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{r.surname} <span className="text-neutral-500">({r.surnameScore})</span></td>
                    <td className="px-2 py-1.5">{r.total}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{r.status}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-neutral-400">{r.author || "—"}</td>
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          fill(r);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="text-xs px-2 py-0.5 rounded border border-violet-700 text-violet-200"
                      >
                        编辑
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <AresriaBatchPanel
        selectedIds={checked}
        onSaved={() => void loadAll()}
        onClearSelection={() => setChecked([])}
      />

      <div className="mb-6">
        <AresriaEventPoolPanel />
      </div>

      <div className="mb-6">
        <AresriaEconomyPanel />
      </div>

      <AresriaLibraryPanel onSaved={() => setLibraryVersion((v) => v + 1)} />

      <AresriaGeneratePanel onAppended={() => void loadAll()} libraryVersion={libraryVersion} />
    </div>
  );
}
