"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
  SHARED_ARESRIA_COLOR,
  SHARED_ARESRIA_PATH,
  type SharedWorldlineSummary,
} from "@/lib/sharedAresria";

interface EntrancePayload {
  worldlines: SharedWorldlineSummary[];
  totalWorldlines: number;
  totalCards: number;
}

export default function SharedAresriaEntrancePage() {
  const router = useRouter();
  const [worldlines, setWorldlines] = useState<SharedWorldlineSummary[]>([]);
  const [totalCards, setTotalCards] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch("/api/shared-aresria", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) {
          const e = await r.json().catch(() => ({}));
          throw new Error(e.error || "加载失败");
        }
        return r.json() as Promise<EntrancePayload>;
      })
      .then((d) => {
        setWorldlines(d.worldlines || []);
        setTotalCards(d.totalCards || 0);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "加载失败"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const accent = SHARED_ARESRIA_COLOR;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar worldColor={accent} />
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href="/"
              className="text-neutral-400 hover:text-white text-sm transition"
            >
              ← Worlds
            </Link>
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: accent }}
            />
            <h1 className="text-2xl font-bold text-white">Aresria</h1>
            <span className="text-xs text-violet-300 bg-violet-950/60 border border-violet-800/60 px-2 py-0.5 rounded">
              世界线入口
            </span>
          </div>
          <button
            type="button"
            onClick={load}
            className="px-3 py-1.5 text-sm border border-neutral-700 rounded-lg text-neutral-300 hover:bg-neutral-800 transition"
          >
            刷新
          </button>
        </div>

        <p className="text-sm text-neutral-500 mb-6">
          每个抽卡世界线有独立的共用角色卡收藏。奇幻世界线 0153 对应角色卡世界
          Aresria；其他世界线用各自的 characterWorld
          保存，互不混入。点进一条世界线查看并发布角色。
        </p>

        {loading ? (
          <div className="text-center py-20 text-neutral-500">Loading...</div>
        ) : error ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-rose-400">{error}</p>
            <button
              type="button"
              onClick={load}
              className="text-sm text-purple-400 hover:underline"
            >
              重试
            </button>
          </div>
        ) : worldlines.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-neutral-800 rounded-xl text-neutral-500">
            暂无可用世界线
          </div>
        ) : (
          <>
            <p className="text-xs text-neutral-600 mb-4">
              {worldlines.length} 条世界线 · 合计 {totalCards} 张已发布角色卡
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {worldlines.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => router.push(w.path || SHARED_ARESRIA_PATH + "/" + w.id)}
                  className="text-left bg-[#111] border border-neutral-800 hover:border-violet-600 rounded-xl p-5 space-y-3 transition"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: accent }}
                    />
                    <h2 className="font-semibold text-white truncate text-lg">
                      {w.name}
                    </h2>
                    <span className="text-[10px] text-neutral-400 bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 rounded tabular-nums">
                      {w.worldNumberLabel}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500">
                    角色卡世界 ·{" "}
                    <span className="text-violet-300/90">{w.characterWorld}</span>
                  </p>
                  <p className="text-xs text-neutral-600">
                    {w.cardCount == null ? "…" : w.cardCount} 张共用角色卡 ·
                    全体可见 · 仅可改自己的
                  </p>
                </button>
              ))}
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
