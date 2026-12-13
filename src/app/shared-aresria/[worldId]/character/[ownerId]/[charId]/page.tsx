"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CharacterSheet from "@/components/CharacterSheet";
import Timeline from "@/components/Timeline";
import RelationshipsPanel from "@/components/RelationshipsPanel";
import Gallery from "@/components/Gallery";
import PromptBank from "@/components/PromptBank";
import CharacterChatDock from "@/components/CharacterChatDock";
import type { Character } from "@/lib/types";
import { CheckHost } from "@/systems/check/CheckHost";
import DndRuleSheet from "@/systems/dnd5e/DndRuleSheet";
import {
  SHARED_ARESRIA_COLOR,
  SHARED_ARESRIA_PATH,
  worldlineCollectionPath,
} from "@/lib/sharedAresria";

type Tab = "sheet" | "timeline" | "relations" | "gallery" | "prompts" | "rules";

interface OwnerRef {
  id: string;
  name: string;
  avatarUrl: string;
}

interface WorldlineMeta {
  id: string;
  name: string;
  worldNumberLabel: string;
  characterWorld: string;
}

export default function SharedWorldlineCharacterPage({
  params,
}: {
  params: Promise<{ worldId: string; ownerId: string; charId: string }>;
}) {
  const { worldId, ownerId, charId } = use(params);
  const router = useRouter();
  const [character, setCharacter] = useState<Character | null>(null);
  const [owner, setOwner] = useState<OwnerRef | null>(null);
  const [worldline, setWorldline] = useState<WorldlineMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("sheet");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch(
      "/api/shared-aresria/" +
        encodeURIComponent(worldId) +
        "/characters/" +
        encodeURIComponent(ownerId) +
        "/" +
        encodeURIComponent(charId),
      { cache: "no-store" }
    )
      .then(async (r) => {
        if (!r.ok) {
          const e = await r.json().catch(() => ({}));
          throw new Error(e.error || "加载失败");
        }
        return r.json();
      })
      .then((d) => {
        if (d.isOwner) {
          router.replace("/character/" + charId);
          return;
        }
        setCharacter(d.character);
        setOwner(d.owner);
        setWorldline(d.worldline);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "加载失败"))
      .finally(() => setLoading(false));
  }, [worldId, ownerId, charId, router]);

  useEffect(() => {
    load();
  }, [load]);

  const backHref = worldlineCollectionPath(worldId);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar worldColor={SHARED_ARESRIA_COLOR} />
        <div className="flex-1 flex items-center justify-center text-neutral-500">
          Loading...
        </div>
      </div>
    );
  }

  if (error || !character) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar worldColor={SHARED_ARESRIA_COLOR} />
        <div className="flex-1 flex flex-col items-center justify-center gap-4">
          <p className="text-rose-400">
            {error || "角色不存在或不属于这条世界线"}
          </p>
          <Link href={backHref} className="text-purple-400 hover:underline text-sm">
            ← 返回收藏
          </Link>
          <Link
            href={SHARED_ARESRIA_PATH}
            className="text-neutral-500 hover:underline text-xs"
          >
            Aresria 入口
          </Link>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "sheet", label: "角色卡" },
    ...(character.play?.system === "dnd5e"
      ? [{ id: "rules" as const, label: "规则卡" }]
      : []),
    { id: "timeline", label: "时间线" },
    { id: "relations", label: "关系" },
    { id: "gallery", label: "图库" },
    { id: "prompts", label: "提示词" },
  ];

  const noop = () => {};

  return (
    <CheckHost>
      <div className="min-h-screen flex flex-col">
        <Navbar worldColor={SHARED_ARESRIA_COLOR} />
        <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3 flex-wrap">
              <Link
                href={backHref}
                className="text-neutral-400 hover:text-white transition text-sm"
              >
                ← {worldline?.name || "世界线"}
              </Link>
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: SHARED_ARESRIA_COLOR }}
              />
              <h1 className="text-xl font-bold text-white">{character.name}</h1>
              {character.race && (
                <span className="text-xs text-neutral-500 px-2 py-0.5 rounded bg-neutral-800">
                  {character.race}
                </span>
              )}
              <span className="text-[10px] px-2 py-0.5 rounded-full border border-neutral-700 text-neutral-500">
                唯读
              </span>
              {owner && (
                <span className="text-xs text-violet-300/90">
                  作者 · {owner.name}
                </span>
              )}
              {worldline && (
                <span className="text-[10px] text-neutral-500">
                  {worldline.characterWorld}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1 mb-4 border-b border-neutral-800 pb-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-xs rounded-lg transition ${
                  tab === t.id
                    ? "bg-neutral-800 text-white"
                    : "text-neutral-500 hover:text-neutral-300"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "sheet" && (
            <CharacterSheet
              character={character}
              onChange={noop}
              editable={false}
            />
          )}
          {tab === "rules" && (
            <DndRuleSheet
              character={character}
              editable={false}
              canWrite={false}
              onChange={() => {}}
              onMeta={() => {}}
            />
          )}
          {tab === "timeline" && (
            <Timeline
              events={character.timeline || []}
              editable={false}
              onAdd={noop}
              onUpdate={noop}
              onDelete={noop}
            />
          )}
          {tab === "relations" && (
            <RelationshipsPanel
              character={character}
              allCharacters={[character]}
              editable={false}
              onAdd={noop}
              onUpdate={noop}
              onDelete={noop}
            />
          )}
          {tab === "gallery" && (
            <Gallery
              images={character.gallery || []}
              editable={false}
              onChange={noop}
            />
          )}
          {tab === "prompts" && (
            <PromptBank
              prompts={character.prompts || []}
              appearance={character.appearance}
              characterName={character.name}
              editable={false}
              onChange={noop}
            />
          )}
        </main>
        <Footer />
        <CharacterChatDock
          host={character}
          characters={[character]}
          localOnly
          canEditCard={false}
          sessionKey={`shared-aresria:${worldId}:${ownerId}:${charId}`}
          onWriteTimeline={() => {}}
          onPatchCharacter={() => {}}
        />
      </div>
    </CheckHost>
  );
}
