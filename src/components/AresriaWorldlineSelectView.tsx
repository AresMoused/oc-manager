"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Worldline = {
  id: string;
  name: string;
  worldNumber: number;
  worldNumberLabel: string;
  characterWorld: string;
  protected: boolean;
};

export default function AresriaWorldlineSelectView() {
  const [worldlines, setWorldlines] = useState<Worldline[]>([]);
  const [revision, setRevision] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Worldline | null>(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [confirmNumber, setConfirmNumber] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/aresria/worldlines", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "加载失败");
      setWorldlines(j.worldlines || []);
      setRevision(Number(j.revision) || 0);
      setIsAdmin(!!j.isAdmin);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createWorld = async () => {
    setCreating(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/aresria/worldlines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name: newName.trim() || undefined,
          expectedRevision: revision,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "开启失败");
      setWorldlines(j.worldlines || []);
      setRevision(Number(j.revision) || 0);
      setNewName("");
      const label = j.worldline?.worldNumberLabel || "";
      setMessage("已开启世界线「" + (j.worldline?.name || "") + "」世界号 " + label);
    } catch (e) {
      setError(e instanceof Error ? e.message : "开启失败");
    } finally {
      setCreating(false);
    }
  };

  const beginDelete = (w: Worldline) => {
    if (w.protected) {
      setError("「" + w.name + "」受保护，无法删除");
      return;
    }
    setError("");
    setMessage("");
    setDeleteTarget(w);
    setDeleteStep(1);
    setConfirmNumber("");
  };

  const cancelDelete = () => {
    setDeleteTarget(null);
    setDeleteStep(0);
    setConfirmNumber("");
  };

  const confirmDeleteStep1 = () => {
    if (!deleteTarget) return;
    setDeleteStep(2);
    setConfirmNumber("");
  };

  const confirmDeleteStep2 = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch("/api/aresria/worldlines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          worldId: deleteTarget.id,
          confirmDelete: true,
          confirmNumber: confirmNumber.trim(),
          expectedRevision: revision,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "删除失败");
      setWorldlines(j.worldlines || []);
      setRevision(Number(j.revision) || 0);
      setMessage("已删除世界线「" + (j.removed?.name || deleteTarget.name) + "」");
      cancelDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-white">选择世界线</h1>
        <p className="mt-2 text-sm text-neutral-400">
          每个世界线拥有独立的抽卡系统与角色卡世界。进入后可抽卡、认领与管理该世界的资料。
        </p>
      </div>

      {loading && <p className="text-neutral-400">加载中…</p>}
      {error && (
        <p className="mb-4 rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p className="mb-4 rounded-lg border border-emerald-800 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
          {message}
        </p>
      )}

      <ul className="space-y-3">
        {worldlines.map((w) => (
          <li
            key={w.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 px-4 py-4"
          >
            <div>
              <div className="text-lg font-medium text-white">{w.name}</div>
              <div className="mt-1 text-sm text-neutral-400">
                世界号 {w.worldNumberLabel}
                <span className="mx-2 text-neutral-600">·</span>
                角色卡世界 {w.characterWorld}
                {w.protected ? (
                  <span className="ml-2 rounded bg-violet-900/50 px-1.5 py-0.5 text-xs text-violet-200">
                    受保护
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={"/aresria/w/" + encodeURIComponent(w.id)}
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-500"
              >
                进入卡池
              </Link>
              {isAdmin && !w.protected ? (
                <button
                  type="button"
                  onClick={() => beginDelete(w)}
                  className="rounded-lg border border-red-800 px-3 py-1.5 text-sm text-red-300 hover:bg-red-950/50"
                >
                  删除
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {isAdmin ? (
        <div className="mt-10 rounded-xl border border-neutral-800 bg-neutral-900/40 p-4">
          <h2 className="text-lg font-semibold text-white">开启新世界</h2>
          <p className="mt-1 text-sm text-neutral-400">
            将随机分配 1–9999 中尚未使用的世界号。名称可留空，留空时显示为「世界」+ 四位世界号。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="世界线名称（可选）"
              className="min-w-[12rem] flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
            />
            <button
              type="button"
              disabled={creating}
              onClick={() => void createWorld()}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              {creating ? "开启中…" : "开启世界"}
            </button>
          </div>
        </div>
      ) : null}

      {deleteStep > 0 && deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-neutral-700 bg-neutral-900 p-5 shadow-xl">
            {deleteStep === 1 ? (
              <>
                <h3 className="text-lg font-semibold text-white">确认删除世界线？</h3>
                <p className="mt-2 text-sm text-neutral-300">
                  即将删除「{deleteTarget.name}」（世界号 {deleteTarget.worldNumberLabel}）。
                  该世界的抽卡资料将不再可从选择页进入。此操作需要第二次确认。
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelDelete}
                    className="rounded-lg border border-neutral-600 px-3 py-1.5 text-sm text-neutral-200"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteStep1}
                    className="rounded-lg bg-red-700 px-3 py-1.5 text-sm text-white hover:bg-red-600"
                  >
                    继续
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-lg font-semibold text-white">第二次确认</h3>
                <p className="mt-2 text-sm text-neutral-300">
                  请输入世界号 <span className="font-mono text-amber-300">{deleteTarget.worldNumberLabel}</span>{" "}
                  以确认删除「{deleteTarget.name}」。
                </p>
                <input
                  value={confirmNumber}
                  onChange={(e) => setConfirmNumber(e.target.value)}
                  placeholder={deleteTarget.worldNumberLabel}
                  className="mt-4 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-sm text-white"
                />
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelDelete}
                    className="rounded-lg border border-neutral-600 px-3 py-1.5 text-sm text-neutral-200"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={deleting || !confirmNumber.trim()}
                    onClick={() => void confirmDeleteStep2()}
                    className="rounded-lg bg-red-700 px-3 py-1.5 text-sm text-white hover:bg-red-600 disabled:opacity-50"
                  >
                    {deleting ? "删除中…" : "确认删除"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
