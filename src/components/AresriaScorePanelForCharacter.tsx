"use client";

import { useEffect, useState } from "react";
import AresriaScorePanel from "@/components/AresriaScorePanel";
import { FANTASY_CHARACTER_WORLD, FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";

/** Resolve gacha worldline id from character.world, then render score panel. */
export default function AresriaScorePanelForCharacter({
  slotId,
  characterWorld,
  compact,
}: {
  slotId: number;
  characterWorld?: string;
  compact?: boolean;
}) {
  const cw = String(characterWorld || "").trim();
  const [worldId, setWorldId] = useState(
    !cw || cw === FANTASY_CHARACTER_WORLD ? FANTASY_WORLDLINE_ID : ""
  );

  useEffect(() => {
    if (!cw || cw === FANTASY_CHARACTER_WORLD) {
      setWorldId(FANTASY_WORLDLINE_ID);
      return;
    }
    let cancelled = false;
    void fetch("/api/aresria/worldlines", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        const hit = (j.worldlines || []).find(
          (w: { characterWorld?: string; id?: string }) =>
            String(w.characterWorld || "").trim() === cw
        );
        setWorldId(hit?.id || FANTASY_WORLDLINE_ID);
      })
      .catch(() => {
        if (!cancelled) setWorldId(FANTASY_WORLDLINE_ID);
      });
    return () => {
      cancelled = true;
    };
  }, [cw]);

  if (!worldId) return null;
  return <AresriaScorePanel worldId={worldId} slotId={slotId} compact={compact} />;
}
