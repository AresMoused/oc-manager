"use client";

import { useCallback, useMemo } from "react";
import {
  WorldMeta,
  createWorldId,
  migrateWorldsFromCharacters,
  WORLD_COLOR_PALETTE,
} from "@/lib/worlds";
import { useAppData } from "@/context/AppDataContext";
import { DEFAULT_SPELL_PRESETS } from "@/systems/dnd5e/spellPresets";
import { ARESRIA_WORLD } from "@/lib/aresriaRoster";

export function useWorlds() {
  const {
    worlds,
    characters,
    loaded,
    setWorlds,
    setCharacters,
    flush,
    reload,
  } = useAppData();

  // Display helper only — does not auto-write deleted worlds back
  const ensured = useMemo(
    () =>
      migrateWorldsFromCharacters(
        worlds,
        characters.map((c) => c.world || "").filter(Boolean)
      ),
    [worlds, characters]
  );

  const addWorld = useCallback(
    (name: string, color?: string, system?: WorldMeta["system"]) => {
      const now = new Date().toISOString();
      const trimmed = name.trim();
      if (trimmed === ARESRIA_WORLD) {
        // Shared world — do not create a private duplicate entry.
        return (
          worlds.find((x) => x.name.trim() === ARESRIA_WORLD) ||
          ({
            id: "shared-aresria-blocked",
            name: ARESRIA_WORLD,
            color: color || WORLD_COLOR_PALETTE[0],
            system: "generic",
            dmRoster: [],
            spellPresets: [],
            createdAt: now,
            updatedAt: now,
          } as WorldMeta)
        );
      }
      const w: WorldMeta = {
        id: createWorldId(),
        name: trimmed,
        color: color || WORLD_COLOR_PALETTE[0],
        system: system || "generic",
        dmRoster: [],
        spellPresets:
          system === "dnd5e" ? DEFAULT_SPELL_PRESETS.map((p) => ({ ...p })) : [],
        createdAt: now,
        updatedAt: now,
      };
      setWorlds((prev) => {
        if (prev.some((x) => x.name === w.name)) return prev;
        return [...prev, w];
      });
      return w;
    },
    [setWorlds, worlds]
  );

  const updateWorld = useCallback(
    (
      id: string,
      updates: Partial<Pick<WorldMeta, "name" | "color" | "system" | "dmRoster" | "spellPresets">>
    ) => {
      setWorlds((prev) =>
        prev.map((w) => {
          if (w.id !== id) return w;
          // Do not rename the personal Aresria WorldMeta away from / to Aresria
          // via this path — shared world identity is the name string.
          if (
            updates.name !== undefined &&
            (w.name.trim() === ARESRIA_WORLD ||
              String(updates.name).trim() === ARESRIA_WORLD)
          ) {
            const { name: _ignored, ...rest } = updates;
            return { ...w, ...rest, updatedAt: new Date().toISOString() };
          }
          return { ...w, ...updates, updatedAt: new Date().toISOString() };
        })
      );
    },
    [setWorlds]
  );

  const deleteWorld = useCallback(
    async (id: string) => {
      const target = worlds.find((w) => w.id === id);
      if (!target) return;
      // Deleting a personal Aresria WorldMeta must not mass-unassign published
      // cards (that would yank them from the shared world for everyone else's view).
      // Drop the meta only; characters keep world "Aresria".
      if (target.name.trim() === ARESRIA_WORLD) {
        const nextWorlds = worlds.filter((w) => w.id !== id);
        setWorlds(nextWorlds);
        await flush({ worlds: nextWorlds });
        return;
      }
      const nextWorlds = worlds.filter((w) => w.id !== id);
      // Unassign characters so the world is not recreated from character.world
      const nextChars = characters.map((c) =>
        c.world?.trim() === target.name
          ? { ...c, world: "", updatedAt: new Date().toISOString() }
          : c
      );
      setCharacters(nextChars);
      setWorlds(nextWorlds);
      await flush({ worlds: nextWorlds, characters: nextChars });
    },
    [worlds, characters, setWorlds, setCharacters, flush]
  );

  const getWorld = useCallback(
    (id: string) =>
      worlds.find((w) => w.id === id) ?? ensured.find((w) => w.id === id),
    [worlds, ensured]
  );

  const getWorldByName = useCallback(
    (name: string) =>
      worlds.find((w) => w.name === name.trim()) ??
      ensured.find((w) => w.name === name.trim()),
    [worlds, ensured]
  );

  const replaceAll = useCallback(
    async (list: WorldMeta[]) => {
      await flush({ worlds: list });
    },
    [flush]
  );

  return {
    worlds,
    loaded,
    reload,
    addWorld,
    updateWorld,
    deleteWorld,
    getWorld,
    getWorldByName,
    replaceAll,
  };
}
