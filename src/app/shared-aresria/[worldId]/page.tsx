"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CharacterCard from "@/components/CharacterCard";
import { useCharacters } from "@/hooks/useCharacters";
import { useWorlds } from "@/hooks/useWorlds";
import { useAppData } from "@/context/AppDataContext";
import { ensureAresriaWorld } from "@/lib/aresriaRoster";
import {
  SHARED_ARESRIA_COLOR,
  SHARED_ARESRIA_PATH,
  sharedWorldlineCharacterHref,
  type SharedAresriaCardSummary,
} from "@/lib/sharedAresria";
import { defaultCharacter } from "@/lib/types";

interface WorldlineMeta {
  id: string;
  name: string;
  worldNumberLabel: string;
  characterWorld: string;
}

interface ListPayload {
  worldline: WorldlineMeta;
  cards: SharedAresriaCardSummary[];
  total: number;
}

export default function SharedWorldlineCollectionPage({
  params,
}: {
  params: Promise<{ worldId: string }>;
}) {
  const { worldId } = use(params);
  const router = useRouter();
  const { addCharacter } = useCharacters();
  const { worlds } = useWorlds();
  const { setWorlds, flush } = useAppData();

  const [worldline, setWorldline] = useState<WorldlineMeta | null>(null);
  const [cards, setCards] = useState<SharedAresriaCardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [meId, setMeId] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [creatingBusy, setCreatingBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch("/api/shared-aresria/" + encodeURIComponent(worldId), {
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) {
          const e = await r.json().catch(() => ({}));
          throw new Error(e.error || "加载失败");
        }
        return r.json() as Promise<ListPayload>;
      })
      .then((d) => {
        setWorldline(d.worldline);
        setCards(d.cards || []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "加载失败"))
      .finally(() => setLoading(false));
  }, [worldId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const id = d?.user?.id || "";
        if (id) setMeId(id);
      })
      .catch(() => {});
  }, []);

  const ensureOwnWorld = async (characterWorld: string) => {
    if (worlds.some((w) => w.name.trim() === characterWorld.trim())) return;
    const next = ensureAresriaWorld(worlds, undefined, characterWorld);
    setWorlds(next);
    await flush({ worlds: next });
  };

  const handleCreate = async () => {
    if (!worldline || !newName.trim() || creatingBusy) return;
    setCreatingBusy(true);
    try {
      await ensureOwnWorld(worldline.characterWorld);
      const newId = await addCharacter({
        name: newName.trim(),
        world: worldline.characterWorld,
        sheetRole: "pc",
      });
      setCreating(false);
      setNewName("");
      if (newId) {
        router.push("/character/" + newId);
        return;
      }
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "创建失败，请重试");
    } finally {
      setCreatingBusy(false);
    }
  };

  const accent = SHARED_ARESRIA_COLOR;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar worldColor={accent} />
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href={SHARED_ARESRIA_PATH}
              className="text-neutral-400 hover:text-white text-sm transition"
            >
              ← Aresria
            </Link>
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: accent }}
            />
            <h1 className="text-2xl font-bold text-white">
              {worldline?.name || "世界线"}
            </h1>
            {worldline && (
              <span className="text-[10px] text-neutral-400 bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 rounded tabular-nums">
                {worldline.worldNumberLabel}
              </span>
            )}
            <span className="text-xs text-violet-300 bg-violet-950/60 border border-violet-800/60 px-2 py-0.5 rounded">
              共用收藏
            </span>
            <span className="text-xs text-neutral-500 bg-neutral-800 px-2 py-0.5 rounded">
              {cards.length} characters
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={load}
              className="px-3 py-1.5 text-sm border border-neutral-700 rounded-lg text-neutral-300 hover:bg-neutral-800 transition"
            >
              刷新
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              disabled={!worldline}
              className="px-4 py-1.5 text-sm rounded-lg text-white font-medium transition flex items-center gap-1.5 disabled:opacity-40"
              style={{ backgroundColor: accent }}
            >
              <span className="text-lg leading-none">+</span> 发布角色
            </button>
          </div>
        </div>

        {worldline && (
          <p className="text-sm text-neutral-500 mb-6">
            角色卡世界{" "}
            <span className="text-violet-300">{worldline.characterWorld}</span>
            。全体登录用户可见；每人只能改自己的卡。移出该世界或删除后会从这里消失。
          </p>
        )}

        {loading ? (
          <div className="text-center py-20 text-neutral-500">Loading...</div>
        ) : error ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-rose-400">{error}</p>
            <Link
              href={SHARED_ARESRIA_PATH}
              className="text-sm text-purple-400 hover:underline"
            >
              返回世界线列表
            </Link>
          </div>
        ) : cards.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-neutral-800 rounded-xl">
            <p className="text-neutral-500 mb-4">
              这条世界线还没有发布的角色卡
            </p>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="px-4 py-2 rounded-lg text-white text-sm"
              style={{ backgroundColor: accent }}
            >
              + 发布第一张
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {cards.map((c) => {
              const asCharacter = {
                ...defaultCharacter(),
                id: c.characterId,
                name: c.name,
                race: c.race,
                identity: c.identity,
                gender: c.gender,
                age: c.age,
                residence: c.residence,
                avatar: c.avatar,
                world: c.characterWorld,
                createdAt: c.createdAt || "",
                updatedAt: c.updatedAt || "",
              };
              const href = sharedWorldlineCharacterHref(
                meId,
                c.ownerId,
                c.characterId,
                worldId
              );
              return (
                <CharacterCard
                  key={c.ownerId + ":" + c.characterId}
                  character={asCharacter}
                  accentColor={accent}
                  href={href}
                  authorLabel={c.isOwn ? "我" : c.ownerName || "未知作者"}
                />
              );
            })}
          </div>
        )}
      </main>
      <Footer />

      {creating && worldline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#111] border border-neutral-700 rounded-xl p-5 space-y-4">
            <h2 className="text-lg font-semibold text-white">
              发布到 {worldline.name}
            </h2>
            <p className="text-xs text-neutral-500">
              卡会写到你账号里，character.world =「{worldline.characterWorld}
              」。首次进入该世界线角色卡世界仍按现有规则发放凑币；角色卡需有图片才结算凑币，之后补上图片时再发放。
            </p>
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreate();
              }}
              placeholder="角色名"
              className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setNewName("");
                }}
                className="px-3 py-1.5 text-sm text-neutral-400 hover:text-white"
              >
                取消
              </button>
              <button
                type="button"
                disabled={!newName.trim() || creatingBusy}
                onClick={() => void handleCreate()}
                className="px-4 py-1.5 text-sm rounded-lg text-white disabled:opacity-40"
                style={{ backgroundColor: accent }}
              >
                {creatingBusy ? "发布中…" : "发布"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
