/**
 * Server helpers for Aresria entrance + per-worldline shared collections.
 */
import { listUsers, readUserAppData } from "@/lib/serverStore";
import { readWorldlineCatalog } from "@/lib/aresriaWorldlinesServer";
import {
  findWorldline,
  type GachaWorldline,
} from "@/lib/aresriaWorldlines";
import {
  collectWorldlineCardsFromUser,
  findPublishedWorldlineCharacter,
  sortSharedAresriaCards,
  summarizeWorldlines,
  type SharedAresriaCardSummary,
  type SharedAresriaOwnerRef,
  type SharedWorldlineSummary,
} from "@/lib/sharedAresria";
import type { Character } from "@/lib/types";

function ownerDisplayName(u: {
  globalName?: string | null;
  username?: string;
}): string {
  return (u.globalName || u.username || "未知用户").trim() || "未知用户";
}

export async function listActiveSharedWorldlines(): Promise<SharedWorldlineSummary[]> {
  const catalog = await readWorldlineCatalog();
  return summarizeWorldlines(catalog.worldlines || []);
}

/**
 * Scan every user and collect cards for one worldline's characterWorld.
 * Deleted worldlines are not accepted (caller must resolve from active catalog).
 */
export async function listPublishedWorldlineCards(
  viewerId: string,
  worldline: Pick<GachaWorldline, "id" | "characterWorld">
): Promise<SharedAresriaCardSummary[]> {
  const users = await listUsers();
  const batches = await Promise.all(
    users.map(async (u) => {
      const owner: SharedAresriaOwnerRef = {
        id: u.id,
        name: ownerDisplayName(u),
        avatarUrl: u.avatarUrl || "",
      };
      try {
        const data = await readUserAppData(u.id);
        return collectWorldlineCardsFromUser(
          owner,
          data.characters || [],
          viewerId,
          worldline
        );
      } catch (e) {
        console.error(
          "shared worldline: failed to read user",
          worldline.id,
          u.id,
          e
        );
        return [] as SharedAresriaCardSummary[];
      }
    })
  );
  return sortSharedAresriaCards(batches.flat());
}

/** Resolve an active worldline or null if missing/deleted. */
export async function requireActiveWorldline(
  worldId: string
): Promise<GachaWorldline | null> {
  const catalog = await readWorldlineCatalog();
  return findWorldline(catalog, worldId) || null;
}

export async function readPublishedWorldlineCharacter(
  worldline: Pick<GachaWorldline, "id" | "characterWorld">,
  ownerId: string,
  characterId: string
): Promise<{
  character: Character;
  owner: SharedAresriaOwnerRef;
} | null> {
  const oid = String(ownerId || "").trim();
  const cid = String(characterId || "").trim();
  if (!oid || !cid) return null;
  const users = await listUsers();
  const u = users.find((x) => x.id === oid);
  const owner: SharedAresriaOwnerRef = {
    id: oid,
    name: u ? ownerDisplayName(u) : "未知用户",
    avatarUrl: u?.avatarUrl || "",
  };
  try {
    const data = await readUserAppData(oid);
    const character = findPublishedWorldlineCharacter(
      data.characters || [],
      cid,
      worldline.characterWorld
    );
    if (!character) return null;
    return { character, owner };
  } catch (e) {
    console.error(
      "shared worldline: failed to read character",
      worldline.id,
      oid,
      cid,
      e
    );
    return null;
  }
}

/** Optional counts for the entrance list (one scan per worldline). */
export async function listWorldlinesWithCounts(
  viewerId: string
): Promise<SharedWorldlineSummary[]> {
  const lines = await listActiveSharedWorldlines();
  const withCounts = await Promise.all(
    lines.map(async (line) => {
      const cards = await listPublishedWorldlineCards(viewerId, {
        id: line.id,
        characterWorld: line.characterWorld,
      });
      return { ...line, cardCount: cards.length };
    })
  );
  return withCounts;
}
