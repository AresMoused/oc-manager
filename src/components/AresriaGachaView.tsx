"use client";

import { aresriaUrl, withWorldBody } from "@/lib/aresriaClient";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import GachaCardModal, { type GachaCardModalTarget } from "@/components/GachaCardModal";
import { useAppData } from "@/context/AppDataContext";
import {
  GACHA_POOL_META,
  GACHA_RARITY_STYLE,
  GACHA_REVEAL_FLASH,
  highestRarity,
  rarityBandDescriptions,
  type GachaCard,
  type GachaPoolId,
  type GachaPullCount,
  type GachaRarity,
  type PoolPreview,
} from "@/lib/aresriaGacha";

type Phase = "banner" | "revealing" | "results";

interface PoolInfo {
  id: GachaPoolId;
  title: string;
  subtitle: string;
  accent: string;
  open: boolean;
  closedReason?: string;
}

interface HistoryEntry {
  at: string;
  pool: GachaPoolId;
  count: GachaPullCount;
  cards: GachaCard[];
  seed: number;
}

interface WalletInfo {
  coins: number;
  freeTenPullsRemaining: number;
  dailyFreeTenPulls: number;
  coinsPerPublish: number;
  freeTenPullsDate: string;
  characterPity: { ur: number; ssr: number };
  coinName: string;
  coinsPerPull: number;
  coinsPerTenPull: number;
}

function pct(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return "0%";
  const p = rate * 100;
  if (p >= 10) return p.toFixed(2).replace(/\.?0+$/, "") + "%";
  if (p >= 1) return p.toFixed(3).replace(/\.?0+$/, "") + "%";
  return p.toFixed(4).replace(/\.?0+$/, "") + "%";
}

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
        <img src={imageUrl} alt={label} className="absolute inset-0 h-full w-full object-cover" />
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
        <span className={`relative z-10 mt-2 rounded px-2 py-0.5 text-xs font-bold ${style?.badge}`}>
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
  onOpen,
  opened,
}: {
  card: GachaCard;
  index: number;
  animate: boolean;
  reducedMotion: boolean;
  onOpen?: () => void;
  opened?: boolean;
}) {
  const style = GACHA_RARITY_STYLE[card.rarity];
  const delay = reducedMotion ? 0 : index * 80;
  const isCharacterPool = card.pool === "character";
  return (
    <div
      onClick={onOpen}
      title={onOpen ? "点击并确认后弹窗打开角色卡" : undefined}
      className={`${onOpen ? "cursor-pointer transition hover:-translate-y-0.5 " : ""}relative flex flex-col overflow-hidden rounded-xl border-2 bg-[#121018] ${style.border} shadow-lg ${style.glow} ${
        animate && !reducedMotion ? "gacha-card-in" : ""
      }`}
      style={animate && !reducedMotion ? { animationDelay: `${delay}ms` } : undefined}
    >
      <PlaceholderArt
        label={card.character || card.surname + "·" + card.race}
        rarity={card.rarity}
        imageUrl={card.imageUrl}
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
          {isCharacterPool
            ? `新组合 · 种 ${card.raceScore} / 职 ${card.occupationScore} / 姓 ${card.surnameScore}`
            : `#${card.slotId} · 种 ${card.raceScore} / 职 ${card.occupationScore} / 姓 ${card.surnameScore}`}
        </p>
        {card.character ? (
          <p className="truncate text-[10px] text-violet-300/90">{card.character}</p>
        ) : null}
        {onOpen && (
          <button
            type="button"
            onClick={onOpen}
            className="mt-1 rounded-lg border border-amber-600/50 bg-amber-950/30 px-2 py-1 text-[11px] text-amber-100 hover:bg-amber-900/40"
          >
            {opened
              ? "再次打开角色卡"
              : isCharacterPool
                ? "创建并打开角色卡"
                : "打开角色卡"}
          </button>
        )}
      </div>
    </div>
  );
}

function RarityRateTable({ rates }: { rates: { rarity: GachaRarity; rate: number; rule: string }[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-700">
      <table className="w-full text-sm">
        <thead className="bg-neutral-900/80 text-neutral-400">
          <tr>
            <th className="px-3 py-2 text-left font-medium">稀有度</th>
            <th className="px-3 py-2 text-left font-medium">规则</th>
            <th className="px-3 py-2 text-right font-medium">出现概率</th>
          </tr>
        </thead>
        <tbody>
          {rates.map((r) => (
            <tr key={r.rarity} className="border-t border-neutral-800">
              <td className="px-3 py-2">
                <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${GACHA_RARITY_STYLE[r.rarity].badge}`}>
                  {r.rarity}
                </span>
              </td>
              <td className="px-3 py-2 text-neutral-400">{r.rule}</td>
              <td className="px-3 py-2 text-right font-mono text-amber-100">{pct(r.rate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PreviewPanel({
  preview,
  loading,
}: {
  preview: PoolPreview | null;
  loading: boolean;
}) {
  if (loading) return <p className="text-sm text-neutral-500">加载几率预览…</p>;
  if (!preview) return <p className="text-sm text-neutral-500">暂无预览数据。</p>;

  return (
    <div className="space-y-4 text-sm">
      <p className="text-neutral-300">{preview.note}</p>
      {preview.pool === "character" && "pityRules" in preview && Array.isArray(preview.pityRules) && (
        <ul className="list-disc space-y-1 rounded-lg border border-amber-900/50 bg-amber-950/20 px-5 py-2 text-amber-100/90">
          {preview.pityRules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      )}
      {preview.pool === "character" && "lowerTierSplit" in preview && Array.isArray(preview.lowerTierSplit) && (
        <div className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-400">
          <p className="mb-1 font-medium text-neutral-300">低稀有度（N/R/SR）在 93.2% 内的资料库比例</p>
          <div className="flex flex-wrap gap-3">
            {preview.lowerTierSplit.map((x) => (
              <span key={x.rarity}>
                {x.rarity}: {(x.shareOfLower * 100).toFixed(2)}% 段内 · 基础约 {(x.absoluteBase * 100).toFixed(2)}%
              </span>
            ))}
          </div>
        </div>
      )}
      {"closedReason" in preview && preview.closedReason && (
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-100">
          {preview.closedReason}
        </div>
      )}
      {"startAt" in preview && (
        <p className="text-neutral-400">
          开始时间：{" "}
          <span className="text-sky-200">
            {preview.startAt
              ? new Date(preview.startAt).toLocaleString("zh-CN", { hour12: false, timeZone: "Asia/Hong_Kong" }) + "（香港时间）"
              : "未设定"}
          </span>
        </p>
      )}

      <div>
        <h3 className="mb-2 font-medium text-white">稀有度概率</h3>
        <RarityRateTable rates={preview.rarityRates} />
      </div>

      {preview.pool === "character" && (
        <>
          {(
            [
              ["种族抽取概率", preview.races],
              ["职业抽取概率", preview.occupations],
              ["姓氏抽取概率", preview.surnames],
            ] as const
          ).map(([title, rows]) => (
            <div key={title}>
              <h3 className="mb-2 font-medium text-white">{title}</h3>
              <div className="max-h-56 overflow-auto rounded-lg border border-neutral-700">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-neutral-900 text-neutral-400">
                    <tr>
                      <th className="px-2 py-1.5 text-left">名称</th>
                      <th className="px-2 py-1.5 text-right">分数</th>
                      <th className="px-2 py-1.5 text-right">概率</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id + r.name} className="border-t border-neutral-800">
                        <td className="px-2 py-1 text-neutral-200">{r.name}</td>
                        <td className="px-2 py-1 text-right text-neutral-400">{r.score}</td>
                        <td className="px-2 py-1 text-right font-mono text-amber-100/90">{pct(r.rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}

      {(preview.pool === "image" || preview.pool === "event") && (
        <div>
          <h3 className="mb-2 font-medium text-white">
            {preview.pool === "event" ? "活动角色出现几率" : "卡池角色（等概率）"}
          </h3>
          <div className="max-h-72 overflow-auto rounded-lg border border-neutral-700">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-neutral-900 text-neutral-400">
                <tr>
                  <th className="px-2 py-1.5 text-left">稀有度</th>
                  <th className="px-2 py-1.5 text-left">角色</th>
                  <th className="px-2 py-1.5 text-left">作者</th>
                  <th className="px-2 py-1.5 text-right">总分</th>
                  {preview.pool === "event" && (
                    <th className="px-2 py-1.5 text-right">权重</th>
                  )}
                  <th className="px-2 py-1.5 text-right">概率</th>
                </tr>
              </thead>
              <tbody>
                {preview.characters.map((c) => (
                  <tr key={(c.slotId || 0) + ":" + (c.characterId || c.id)} className="border-t border-neutral-800">
                    <td className="px-2 py-1">
                      {c.rarity && (
                        <span className={`rounded px-1 py-0.5 text-[10px] font-bold ${GACHA_RARITY_STYLE[c.rarity].badge}`}>
                          {c.rarity}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1 text-neutral-200">
                      {c.name}
                      {c.slotId ? <span className="text-neutral-500"> #{c.slotId}</span> : null}
                    </td>
                    <td className="px-2 py-1 text-neutral-400">{c.author || "—"}</td>
                    <td className="px-2 py-1 text-right text-neutral-400">{c.score ?? "—"}</td>
                    {preview.pool === "event" && (
                      <td className="px-2 py-1 text-right text-neutral-400">{c.weight ?? "—"}</td>
                    )}
                    <td className="px-2 py-1 text-right font-mono text-amber-100/90">{pct(c.rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AresriaGachaView({ worldId }: { worldId: string }) {
  const [phase, setPhase] = useState<Phase>("banner");
  const [pools, setPools] = useState<PoolInfo[]>(
    (Object.values(GACHA_POOL_META) as PoolInfo[]).map((p) => ({ ...p, open: true }))
  );
  const [activePool, setActivePool] = useState<GachaPoolId>("character");
  const [pulling, setPulling] = useState(false);
  const [error, setError] = useState("");
  const [cards, setCards] = useState<GachaCard[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [preview, setPreview] = useState<PoolPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [revealFlash, setRevealFlash] = useState<GachaRarity | null>(null);
  const [skipRequested, setSkipRequested] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [bands] = useState(() => rarityBandDescriptions());
  const [isAdmin, setIsAdmin] = useState(false);
  const [worldlineName, setWorldlineName] = useState("");
  const [worldNumberLabel, setWorldNumberLabel] = useState("");
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  /** Server says: viewer is an admin and this worldline's admin unlimited switch is ON. */
  const [adminUnlimited, setAdminUnlimited] = useState(false);
  const [resultSeed, setResultSeed] = useState(0);
  /** Result index awaiting confirmation. */
  const [pendingOpen, setPendingOpen] = useState<number | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const [cardModal, setCardModal] = useState<GachaCardModalTarget | null>(null);
  /** Result indexes already opened in this draw (button label only). */
  const [openedIdx, setOpenedIdx] = useState<number[]>([]);
  const { reload: reloadAppData } = useAppData();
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

  useEffect(() => {
    void fetch(aresriaUrl("/api/aresria/roster", worldId), { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j && typeof j.isAdmin === "boolean") setIsAdmin(!!j.isAdmin);
        if (j?.worldline?.name) setWorldlineName(String(j.worldline.name));
        if (j?.worldline?.worldNumber != null) {
          const n = Number(j.worldline.worldNumber);
          setWorldNumberLabel(String(n).padStart(4, "0"));
        }
      })
      .catch(() => {});
  }, [worldId]);

  const loadPreview = useCallback(async (pool: GachaPoolId) => {
    setPreviewLoading(true);
    try {
      const res = await fetch(aresriaUrl("/api/aresria/gacha", worldId, { pool }), { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "加载失败");
      if (Array.isArray(j.pools)) setPools(j.pools);
      setPreview(j.preview || null);
      if (j.wallet) setWallet(j.wallet as WalletInfo);
      setAdminUnlimited(j.adminUnlimited === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载几率预览失败");
    } finally {
      setPreviewLoading(false);
    }
  }, [worldId]);

  useEffect(() => {
    void loadPreview(activePool);
  }, [activePool, loadPreview]);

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
  const banner = pools.find((b) => b.id === activePool) || pools[0]!;
  const poolOpen = banner?.open !== false;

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
    if (pulling || !poolOpen) return;
    setPulling(true);
    setError("");
    setShowHistory(false);
    try {
      const res = await fetch("/api/aresria/gacha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withWorldBody(worldId, { pool: activePool, count })),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "抽取失败");
      const nextCards = j.cards as GachaCard[];
      setResultSeed(Number(j.seed) >>> 0);
      setOpenedIdx([]);
      setPendingOpen(null);
      if (j.wallet) setWallet(j.wallet as WalletInfo);
      if (typeof j.adminUnlimited === "boolean") setAdminUnlimited(j.adminUnlimited);
      setHistory((h) =>
        [
          {
            at: new Date().toISOString(),
            pool: activePool,
            count,
            cards: nextCards,
            seed: j.seed,
          },
          ...h,
        ].slice(0, 30)
      );
      await runReveal(nextCards);
    } catch (e) {
      setError(e instanceof Error ? e.message : "抽取失败");
      setPhase("banner");
    } finally {
      setPulling(false);
    }
  };

  const confirmOpen = async () => {
    if (pendingOpen == null || opening) return;
    const index = pendingOpen;
    const card = cards[index];
    if (!card) return;
    setOpening(true);
    setOpenError("");
    try {
      const res = await fetch("/api/aresria/gacha/open-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          withWorldBody(worldId, {
            pool: card.pool,
            resultKey: card.pool + ":" + String(resultSeed) + ":" + String(index),
            card: {
              slotId: card.slotId,
              race: card.race,
              occupation: card.occupation,
              surname: card.surname,
              surnameEn: card.surnameEn,
              raceScore: card.raceScore,
              occupationScore: card.occupationScore,
              surnameScore: card.surnameScore,
              total: card.total,
              rarity: card.rarity,
              characterId: card.characterId,
              authorId: card.authorId,
            },
          })
        ),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "打开角色卡失败");
      if (j.mode === "readonly") {
        setCardModal({
          mode: "readonly",
          ownerId: String(j.ownerId || ""),
          ownerName: String(j.ownerName || ""),
          character: j.character,
          characterWorld: String(j.characterWorld || ""),
          worldlineId: worldId,
        });
      } else {
        if (j.created) await reloadAppData();
        setCardModal({
          mode: "edit",
          characterId: String(j.characterId),
          created: j.created === true,
          characterWorld: String(j.characterWorld || ""),
        });
      }
      setOpenedIdx((prev) => (prev.includes(index) ? prev : [...prev, index]));
      setPendingOpen(null);
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : "打开角色卡失败");
    } finally {
      setOpening(false);
    }
  };

  const skipReveal = () => {
    skipRef.current = true;
    setSkipRequested(true);
    clearTimers();
    setRevealFlash(null);
    setPhase("results");
  };

  const pendingCard = pendingOpen != null ? cards[pendingOpen] : undefined;

  return (
    <div className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
      {pendingCard && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-3 rounded-xl border border-neutral-700 bg-[#111] p-5">
            <h3 className="text-lg font-semibold text-white">
              {pendingCard.pool === "character" ? "用这个抽卡结果创建角色卡？" : "打开这张角色卡？"}
            </h3>
            <div className="rounded-lg border border-neutral-800 bg-[#0c0c0c] px-3 py-2 text-sm text-neutral-200">
              <div className="flex items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${GACHA_RARITY_STYLE[pendingCard.rarity].badge}`}>
                  {pendingCard.rarity}
                </span>
                <span className="font-medium">
                  {pendingCard.character || pendingCard.surname + "·" + pendingCard.race}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-400">
                种族 {pendingCard.race} · 职业 {pendingCard.occupation} · 姓氏 {pendingCard.surname} · 总分 {pendingCard.total}
              </p>
              {pendingCard.author && pendingCard.pool !== "character" && (
                <p className="mt-1 text-xs text-neutral-500">作者：{pendingCard.author}</p>
              )}
            </div>
            <p className="text-xs text-neutral-400">
              {pendingCard.pool === "character"
                ? "确认后会在本世界线的角色卡世界中新建一张你的角色卡（预填种族、职业、姓氏），并以弹窗打开，可用 AI 辅助填写。不会写入名单、不会认领；新卡没有图片，暂不发放凑币。"
                : "确认后以弹窗打开这张角色卡。如果是你自己的卡，可以直接编辑并用 AI 辅助填写；如果是其他作者的卡，只能查看。"}
            </p>
            {openError && <p className="break-all text-xs text-rose-400">{openError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={opening}
                onClick={() => setPendingOpen(null)}
                className="px-4 py-2 text-sm text-neutral-400 hover:text-white"
              >
                取消
              </button>
              <button
                type="button"
                disabled={opening}
                onClick={() => void confirmOpen()}
                className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {opening ? "打开中…" : "确认并打开"}
              </button>
            </div>
          </div>
        </div>
      )}
      {cardModal && <GachaCardModal target={cardModal} onClose={() => setCardModal(null)} />}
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
        .gacha-card-in { animation: gacha-card-in 0.45s ease-out both; }
        .gacha-flash-layer { animation: gacha-flash 0.9s ease-out both; }
        .gacha-shimmer {
          background-size: 200% 200%;
          animation: gacha-shimmer 2.4s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .gacha-card-in, .gacha-flash-layer, .gacha-shimmer { animation: none !important; }
        }
      `}</style>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Aresria 卡池</h1>
        <p className="mt-2 text-sm text-neutral-400">
          {worldlineName ? (
            <>
              {worldlineName}
              {worldNumberLabel ? <> · 世界号 {worldNumberLabel}</> : null}
              <span className="mx-2 text-neutral-600">·</span>
            </>
          ) : null}
          <Link href="/aresria" className="text-neutral-400 hover:text-white">← 选择世界线</Link>
        </p>
          <p className="mt-1 text-sm text-neutral-400">
            三个卡池独立抽取 · 稀有度按出身总分 ·{" "}
            <span className="text-amber-200/90">不写入名单、不认领 · 消耗每日免费十连或凑币</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="rounded-lg border border-sky-700/60 bg-sky-950/30 px-3 py-1.5 text-sm text-sky-100 hover:bg-sky-900/40"
          >
            {showPreview ? "收起几率预览" : "几率预览"}
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="rounded-lg border border-amber-700/60 bg-amber-950/30 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-900/40"
          >
            抽取记录
          </button>
          {isAdmin && (
            <Link
              href={"/aresria/w/" + encodeURIComponent(worldId) + "/admin"}
              className="rounded-lg border border-violet-700 bg-violet-950/40 px-3 py-1.5 text-sm text-violet-200 hover:bg-violet-900/40"
            >
              管理
            </Link>
          )}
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

      {wallet && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-800/40 bg-[#0c1410] px-4 py-3 text-sm">
          <div>
            <span className="text-neutral-400">{wallet.coinName}</span>{" "}
            <span className="font-mono text-lg font-semibold text-emerald-200">{wallet.coins}</span>
          </div>
          <div className="text-neutral-400">
            今日免费十连{" "}
            <span className="font-mono text-amber-200">
              {wallet.freeTenPullsRemaining}/{wallet.dailyFreeTenPulls}
            </span>
            <span className="ml-2 text-[11px] text-neutral-500">香港日 {wallet.freeTenPullsDate}</span>
          </div>
          <div className="text-xs text-neutral-500">
            单抽 {wallet.coinsPerPull} 币 · 十连 {wallet.coinsPerTenPull} 币（优先消耗免费十连）
          </div>
          <div className="text-xs text-neutral-500">
            发布到 Aresria 获得 {wallet.coinsPerPublish} 币/角色（角色卡需有图片，补上图片后发放）
          </div>
          {activePool === "character" && (
            <div className="text-xs text-violet-300/90">
              角色池保底：UR 垫 {wallet.characterPity.ur}/80 · SSR+ 垫 {wallet.characterPity.ssr}/10
            </div>
          )}
        </div>
      )}

      {adminUnlimited && (
        <div className="mb-4 rounded-xl border border-violet-600/60 bg-violet-950/30 px-4 py-2 text-sm text-violet-100">
          <span className="font-semibold">管理员无限抽卡已开启</span>
          <span className="ml-2 text-xs text-violet-200/80">
            本世界线管理员抽卡不消耗每日免费十连、不扣凑币、不限次数；普通用户不受影响。
          </span>
        </div>
      )}

      {showHistory && (
        <div className="mb-4 max-h-56 overflow-auto rounded-xl border border-neutral-700 bg-[#121018] p-3 text-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium text-neutral-200">本次会话抽取记录</span>
            <button type="button" className="text-xs text-neutral-400 hover:text-white" onClick={() => setHistory([])}>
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
                    <span>{GACHA_POOL_META[h.pool]?.title || h.pool}</span>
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

      {showPreview && (
        <div className="mb-4 rounded-xl border border-sky-800/50 bg-[#0c1218] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-white">
              卡池几率预览 · {banner?.title || ""}
            </h2>
            <button
              type="button"
              onClick={() => void loadPreview(activePool)}
              className="text-xs text-sky-300 hover:underline"
            >
              刷新
            </button>
          </div>
          <PreviewPanel preview={preview} loading={previewLoading} />
        </div>
      )}

      {phase === "banner" && (
        <div className="overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 shadow-[0_0_40px_rgba(251,191,36,0.25)]">
          <div className="grid min-h-[420px] grid-cols-1 md:grid-cols-[200px_1fr]">
            <aside className="flex flex-row gap-2 overflow-x-auto bg-black/25 p-3 md:flex-col md:overflow-y-auto">
              {pools.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setActivePool(b.id);
                    setPhase("banner");
                  }}
                  className={`min-w-[140px] rounded-lg border p-2 text-left transition ${
                    activePool === b.id
                      ? "border-white/80 bg-black/40 text-white"
                      : "border-black/20 bg-black/20 text-black/80 hover:bg-black/30"
                  }`}
                >
                  <PlaceholderArt label={b.title} className="mb-2 aspect-video w-full rounded-md border-neutral-500/50" />
                  <div className="text-xs font-semibold">{b.title}</div>
                  <div className="text-[10px] opacity-80">{b.subtitle}</div>
                  {!b.open && (
                    <div className="mt-1 text-[10px] font-medium text-rose-200">未开放</div>
                  )}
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
                {!poolOpen && banner.closedReason && (
                  <p className="mt-2 rounded-lg bg-black/30 px-2 py-1 text-xs text-rose-100">
                    {banner.closedReason}
                  </p>
                )}
              </div>

              <PlaceholderArt
                label={
                  activePool === "character"
                    ? "组合预览占位图"
                    : activePool === "image"
                      ? "角色立绘（有图时结果卡显示）"
                      : "活动角色立绘"
                }
                className="relative z-10 mx-auto aspect-[4/5] w-full max-w-sm flex-1 border-amber-800/40 bg-gradient-to-b from-amber-100/30 to-amber-900/20"
              />

              <div className="relative z-10 mt-4 flex flex-wrap items-end justify-between gap-3">
                <p className="max-w-sm text-xs text-amber-950/70">
                  {activePool === "character"
                    ? "角色创作卡池按二游式稀有度与保底抽取新组合；抽完后可点结果，确认后弹窗创建并打开角色卡。"
                    : activePool === "image"
                      ? "图片创作卡池从已认领角色卡抽取；有图则显示，抽卡结束后可点结果，确认后弹窗打开角色卡。"
                      : "活动限定卡池由管理员设定开始时间与各角色出现权重。"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={
                      pulling ||
                      !poolOpen ||
                      (!adminUnlimited && wallet != null && wallet.coins < (wallet.coinsPerPull || 1))
                    }
                    onClick={() => void pull(1)}
                    className="rounded-full bg-gradient-to-b from-white to-amber-100 px-5 py-2.5 text-sm font-bold text-amber-950 shadow-lg ring-2 ring-amber-700/40 disabled:opacity-50"
                  >
                    抽取 1 次
                    <span className="ml-1 text-[11px] font-medium opacity-70">
                      {adminUnlimited ? "(免费·管理员)" : "(" + String(wallet?.coinsPerPull ?? 1) + "币)"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      pulling ||
                      !poolOpen ||
                      (!adminUnlimited &&
                        wallet != null &&
                        wallet.freeTenPullsRemaining <= 0 &&
                        wallet.coins < (wallet.coinsPerTenPull || 10))
                    }
                    onClick={() => void pull(10)}
                    className="rounded-full bg-gradient-to-b from-rose-400 to-amber-400 px-5 py-2.5 text-sm font-bold text-amber-950 shadow-lg ring-2 ring-rose-700/30 disabled:opacity-50"
                  >
                    抽取 10 次
                    <span className="ml-1 text-[11px] font-medium opacity-70">
                      {adminUnlimited
                        ? "(免费·管理员)"
                        : wallet && wallet.freeTenPullsRemaining > 0
                        ? "(免费)"
                        : "(" + String(wallet?.coinsPerTenPull ?? 10) + "币)"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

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

      {phase === "results" && (
        <div className="rounded-2xl border border-neutral-700 bg-[#0c0b10] p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                抽取结果 · {cards.length} 张
                <span className="ml-2 text-sm font-normal text-neutral-400">最高 {bestRarity}</span>
              </h2>
              <p className="text-xs text-neutral-500">
                {activePool === "character"
                  ? "角色创作结果为新组合占位图；点「创建并打开角色卡」并确认后，会弹窗打开角色卡并用 AI 辅助填写"
                  : "已认领角色有图时显示角色图；点「打开角色卡」并确认后弹窗打开，自己的卡可编辑，别人的卡只读"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pulling || !poolOpen}
                onClick={() => void pull(1)}
                className="rounded-lg border border-amber-600/50 bg-amber-950/40 px-3 py-1.5 text-sm text-amber-100 disabled:opacity-50"
              >
                再抽 1 次
              </button>
              <button
                type="button"
                disabled={pulling || !poolOpen}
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
                key={`${i}-${c.pool}-${c.surname}-${c.race}-${c.occupation}-${c.characterId}-${c.total}`}
                card={c}
                index={i}
                animate
                reducedMotion={reducedMotion}
                onOpen={() => {
                  setOpenError("");
                  setPendingOpen(i);
                }}
                opened={openedIdx.includes(i)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
