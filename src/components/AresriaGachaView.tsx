"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  GACHA_RARITY_STYLE,
  GACHA_REVEAL_FLASH,
  highestRarity,
  rarityBandDescriptions,
  type GachaCard,
  type GachaPullCount,
  type GachaRarity,
} from "@/lib/aresriaGacha";

type Phase = "banner" | "revealing" | "results";

interface HistoryEntry {
  at: string;
  count: GachaPullCount;
  cards: GachaCard[];
  seed: number;
}

const BANNERS = [
  { id: "main", title: "居民出身池", subtitle: "常驻 · 按出身总分分稀有度", accent: "#fbbf24" },
  { id: "city", title: "城市常住池", subtitle: "仅抽取城市常住条目", accent: "#a78bfa" },
  { id: "event", title: "活动预告", subtitle: "占位 · 暂无限定池", accent: "#38bdf8" },
];

function PlaceholderArt({
  label,
  rarity,
  className = "",
  imageUrl,
  href,
}: {
  label: string;
  rarity?: GachaRarity;
  className?: string;
  imageUrl?: string | null;
  href?: string | null;
}) {
  const style = rarity ? GACHA_RARITY_STYLE[rarity] : null;
  const inner = (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-gradient-to-br from-neutral-800 via-neutral-900 to-neutral-950 ${style?.border || "border-neutral-600"} ${className}`}
      aria-label={"占位图：" + label}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={label}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <>
          <div
            className="absolute inset-0 opacity-30"
            style={{
              background:
                rarity === "UR"
                  ? "radial-gradient(circle at 30% 30%, #ef444488, transparent 45%), radial-gradient(circle at 55% 40%, #fbbf2488, transparent 45%), radial-gradient(circle at 75% 65%, #22d3ee77, transparent 45%), radial-gradient(circle at 45% 80%, #e879f977, transparent 40%)"
                  : rarity === "SSR"
                    ? "radial-gradient(circle at 50% 40%, #fbbf2477, transparent 55%)"
                    : rarity === "SR"
                      ? "radial-gradient(circle at 50% 40%, #a855f777, transparent 55%)"
                      : rarity === "R"
                        ? "radial-gradient(circle at 50% 40%, #2563eb77, transparent 55%)"
                        : "radial-gradient(circle at 50% 40%, #d4d4d855, transparent 55%)",
            }}
          />
          <span className="relative z-10 text-xs tracking-widest text-neutral-400">占位图</span>
          <span className="relative z-10 mt-1 max-w-[90%] truncate px-2 text-center text-sm font-medium text-neutral-200">
            {label}
          </span>
        </>
      )}
      {rarity && (
        <span
          className={`relative z-10 mt-2 rounded px-2 py-0.5 text-xs font-bold ${style?.badge}`}
        >
          {rarity}
        </span>
      )}
      {imageUrl && (
        <span className="absolute bottom-2 left-2 z-10 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/90">
          {label}
        </span>
      )}
    </div>
  );
  if (href) {
    return (
      <Link href={href} className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/60">
        {inner}
      </Link>
    );
  }
  return inner;
}

function ResultCard({
  card,
  index,
  animate,
  reducedMotion,
}: {
  card: GachaCard;
  index: number;
  animate: boolean;
  reducedMotion: boolean;
}) {
  const style = GACHA_RARITY_STYLE[card.rarity];
  const delay = reducedMotion ? 0 : index * 80;
  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-xl border-2 bg-[#121018] ${style.border} shadow-lg ${style.glow} ${
        animate && !reducedMotion ? "gacha-card-in" : ""
      }`}
      style={animate && !reducedMotion ? { animationDelay: `${delay}ms` } : undefined}
    >
            <PlaceholderArt
        label={card.character || card.surname + "·" + card.race}
        rarity={card.rarity}
        imageUrl={card.imageUrl}
        href={card.href}
        className="aspect-[3/4] w-full rounded-none border-0 border-b border-dashed"
      />
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${style.badge}`}>
            {card.rarity}
          </span>
          <span className="text-xs text-amber-200/90">总分 {card.total}</span>
        </div>
        <p className="truncate text-sm font-semibold text-white">{card.surname}</p>
        <p className="truncate text-xs text-neutral-300">
          {card.race}
          <span className="text-neutral-500"> · </span>
          {card.occupation}
        </p>
        <p className="mt-auto text-[10px] text-neutral-500">
          #{card.slotId} · 种 {card.raceScore} / 职 {card.occupationScore} / 姓 {card.surnameScore}
        </p>
        {card.character ? (
          <p className="truncate text-[10px] text-violet-300/90">
            {card.character}
            {card.href ? " · 点击图片打开角色卡" : card.imageUrl ? " · 角色卡在作者账号中" : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default function AresriaGachaView() {
  const [phase, setPhase] = useState<Phase>("banner");
  const [activeBanner, setActiveBanner] = useState(BANNERS[0]!.id);
  const [pulling, setPulling] = useState(false);
  const [error, setError] = useState("");
  const [cards, setCards] = useState<GachaCard[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [revealFlash, setRevealFlash] = useState<GachaRarity | null>(null);
  const [skipRequested, setSkipRequested] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [bands] = useState(() => rarityBandDescriptions());
  const skipRef = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReducedMotion(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = window.setTimeout(() => resolve(), ms);
      timers.current.push(id);
    });

  const bestRarity = useMemo(() => highestRarity(cards), [cards]);

  const runReveal = useCallback(
    async (nextCards: GachaCard[]) => {
      skipRef.current = false;
      setSkipRequested(false);
      setPhase("revealing");
      setCards(nextCards);
      const best = highestRarity(nextCards);
      setRevealFlash(best);

      const flashMs = reducedMotion
        ? 200
        : best === "UR"
          ? 1600
          : best === "SSR"
            ? 1200
            : best === "SR"
              ? 900
              : 600;
      const step = 80;
      let elapsed = 0;
      while (elapsed < flashMs) {
        if (skipRef.current) break;
        await wait(step);
        elapsed += step;
      }
      setRevealFlash(null);
      setPhase("results");
    },
    [reducedMotion]
  );

  const pull = async (count: GachaPullCount) => {
    if (pulling) return;
    setPulling(true);
    setError("");
    setShowHistory(false);
    try {
      const res = await fetch("/api/aresria/gacha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "抽取失败");
      const nextCards = j.cards as GachaCard[];
      setHistory((h) => [
        {
          at: new Date().toISOString(),
          count,
          cards: nextCards,
          seed: j.seed,
        },
        ...h,
      ].slice(0, 30));
      await runReveal(nextCards);
    } catch (e) {
      setError(e instanceof Error ? e.message : "抽取失败");
      setPhase("banner");
    } finally {
      setPulling(false);
    }
  };

  const skipReveal = () => {
    skipRef.current = true;
    setSkipRequested(true);
    clearTimers();
    setRevealFlash(null);
    setPhase("results");
  };

  const banner = BANNERS.find((b) => b.id === activeBanner) || BANNERS[0]!;

  return (
    <div className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
      <style>{`
        @keyframes gacha-flash {
          0% { opacity: 0; transform: scale(0.92); }
          35% { opacity: 1; transform: scale(1.04); }
          100% { opacity: 0.85; transform: scale(1); }
        }
        @keyframes gacha-card-in {
          from { opacity: 0; transform: translateY(24px) rotateY(18deg); }
          to { opacity: 1; transform: translateY(0) rotateY(0); }
        }
        @keyframes gacha-shimmer {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        .gacha-card-in {
          animation: gacha-card-in 0.45s ease-out both;
        }
        .gacha-flash-layer {
          animation: gacha-flash 0.9s ease-out both;
        }
        .gacha-shimmer {
          background-size: 200% 200%;
          animation: gacha-shimmer 2.4s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .gacha-card-in, .gacha-flash-layer, .gacha-shimmer {
            animation: none !important;
          }
        }
      `}</style>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Aresria 抽卡</h1>
          <p className="mt-1 text-sm text-neutral-400">
            从居民资料库抽取出身组合 · 稀有度按出身总分 ·{" "}
            <span className="text-amber-200/90">不写入名单、不认领空位</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/aresria"
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
          >
            返回名单
          </Link>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="rounded-lg border border-amber-700/60 bg-amber-950/30 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-900/40"
          >
            抽取记录
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        {bands.map((b) => (
          <span
            key={b.rarity}
            className={`rounded-full border px-2.5 py-1 ${GACHA_RARITY_STYLE[b.rarity].border} ${GACHA_RARITY_STYLE[b.rarity].badge}`}
          >
            {b.rarity} · {b.rule}
          </span>
        ))}
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-800 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">
          {error}
        </div>
      )}

      {showHistory && (
        <div className="mb-4 max-h-56 overflow-auto rounded-xl border border-neutral-700 bg-[#121018] p-3 text-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium text-neutral-200">本次会话抽取记录</span>
            <button
              type="button"
              className="text-xs text-neutral-400 hover:text-white"
              onClick={() => setHistory([])}
            >
              清空
            </button>
          </div>
          {history.length === 0 ? (
            <p className="text-neutral-500">还没有抽取记录。</p>
          ) : (
            <ul className="space-y-2">
              {history.map((h, i) => (
                <li key={`${h.at}-${i}`} className="border-t border-neutral-800 pt-2 first:border-0 first:pt-0">
                  <div className="flex flex-wrap gap-2 text-xs text-neutral-400">
                    <span>{new Date(h.at).toLocaleString("zh-CN", { hour12: false })}</span>
                    <span>×{h.count}</span>
                    <span>seed {h.seed}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {h.cards.map((c, j) => (
                      <span
                        key={j}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${GACHA_RARITY_STYLE[c.rarity].badge}`}
                      >
                        {c.rarity} {c.surname}/{c.race}/{c.occupation} ({c.total})
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Banner stage */}
      {phase === "banner" && (
        <div className="overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 shadow-[0_0_40px_rgba(251,191,36,0.25)]">
          <div className="grid min-h-[420px] grid-cols-1 md:grid-cols-[200px_1fr]">
            <aside className="flex flex-row gap-2 overflow-x-auto bg-black/25 p-3 md:flex-col md:overflow-y-auto">
              {BANNERS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveBanner(b.id)}
                  className={`min-w-[140px] rounded-lg border p-2 text-left transition ${
                    activeBanner === b.id
                      ? "border-white/80 bg-black/40 text-white"
                      : "border-black/20 bg-black/20 text-black/80 hover:bg-black/30"
                  }`}
                >
                  <PlaceholderArt label={b.title} className="mb-2 aspect-video w-full rounded-md border-neutral-500/50" />
                  <div className="text-xs font-semibold">{b.title}</div>
                  <div className="text-[10px] opacity-80">{b.subtitle}</div>
                </button>
              ))}
            </aside>

            <div className="relative flex flex-col p-4 sm:p-6">
              <div
                className="gacha-shimmer absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    "linear-gradient(110deg, transparent 20%, rgba(255,255,255,0.45) 45%, transparent 70%)",
                }}
              />
              <div className="relative z-10 mb-3">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-950/70">
                  Aresria Banner
                </p>
                <h2 className="text-2xl font-black text-amber-950 drop-shadow-sm sm:text-3xl">
                  {banner.title}
                </h2>
                <p className="text-sm text-amber-950/80">{banner.subtitle}</p>
              </div>

              <PlaceholderArt
                label="角色立绘占位图"
                className="relative z-10 mx-auto aspect-[4/5] w-full max-w-sm flex-1 border-amber-800/40 bg-gradient-to-b from-amber-100/30 to-amber-900/20"
              />

              <div className="relative z-10 mt-4 flex flex-wrap items-end justify-between gap-3">
                <p className="max-w-sm text-xs text-amber-950/70">
                  图片均为占位图，不含任何二游原画或角色。抽取结果仅供娱乐预览。
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pulling}
                    onClick={() => void pull(1)}
                    className="rounded-full bg-gradient-to-b from-white to-amber-100 px-5 py-2.5 text-sm font-bold text-amber-950 shadow-lg ring-2 ring-amber-700/40 disabled:opacity-50"
                  >
                    抽取 1 次
                  </button>
                  <button
                    type="button"
                    disabled={pulling}
                    onClick={() => void pull(10)}
                    className="rounded-full bg-gradient-to-b from-rose-400 to-amber-400 px-5 py-2.5 text-sm font-bold text-amber-950 shadow-lg ring-2 ring-rose-700/30 disabled:opacity-50"
                  >
                    抽取 10 次
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reveal overlay */}
      {phase === "revealing" && (
        <div className="relative flex min-h-[420px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-neutral-700 bg-black">
          <div
            className={`gacha-flash-layer absolute inset-0 ${
              revealFlash ? GACHA_REVEAL_FLASH[revealFlash] : GACHA_REVEAL_FLASH.N
            }`}
          />
          <div className="relative z-10 text-center">
            <p className="text-sm tracking-[0.3em] text-white/80">REVEAL</p>
            <p className="mt-2 text-4xl font-black text-white drop-shadow-lg sm:text-5xl">
              {revealFlash || "..."}
            </p>
            <p className="mt-2 text-sm text-white/70">
              {revealFlash
                ? `${GACHA_RARITY_STYLE[revealFlash].label} · ${GACHA_RARITY_STYLE[revealFlash].colorName}`
                : "正在揭示"}
            </p>
          </div>
          <button
            type="button"
            onClick={skipReveal}
            className="absolute bottom-4 right-4 z-20 rounded-lg border border-white/40 bg-black/40 px-3 py-1.5 text-sm text-white hover:bg-black/60"
          >
            {skipRequested ? "跳过中…" : "跳过"}
          </button>
        </div>
      )}

      {/* Results */}
      {phase === "results" && (
        <div className="rounded-2xl border border-neutral-700 bg-[#0c0b10] p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                抽取结果 · {cards.length} 张
                <span className="ml-2 text-sm font-normal text-neutral-400">
                  最高 {bestRarity}
                </span>
              </h2>
              <p className="text-xs text-neutral-500">卡片立绘均为占位图</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pulling}
                onClick={() => void pull(1)}
                className="rounded-lg border border-amber-600/50 bg-amber-950/40 px-3 py-1.5 text-sm text-amber-100 disabled:opacity-50"
              >
                再抽 1 次
              </button>
              <button
                type="button"
                disabled={pulling}
                onClick={() => void pull(10)}
                className="rounded-lg border border-rose-600/50 bg-rose-950/40 px-3 py-1.5 text-sm text-rose-100 disabled:opacity-50"
              >
                再抽 10 次
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase("banner");
                  setCards([]);
                }}
                className="rounded-lg border border-neutral-600 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
              >
                返回卡池
              </button>
            </div>
          </div>

          <div
            className={`grid gap-3 ${
              cards.length === 1
                ? "mx-auto max-w-xs grid-cols-1"
                : "grid-cols-2 sm:grid-cols-3 md:grid-cols-5"
            }`}
          >
            {cards.map((c, i) => (
              <ResultCard
                key={`${i}-${c.surname}-${c.race}-${c.occupation}-${c.total}`}
                card={c}
                index={i}
                animate
                reducedMotion={reducedMotion}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
