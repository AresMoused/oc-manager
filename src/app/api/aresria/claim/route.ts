import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createId } from "@/lib/storage";
import { readUserAppData, writeUserAppData } from "@/lib/serverStore";
import {
  applyClaim,
  buildClaimCharacter,
  displayAuthorName,
  ensureAresriaWorld,
} from "@/lib/aresriaRoster";
import {
  readAresriaRoster,
  writeAresriaRosterIfRevision,
} from "@/lib/aresriaRosterServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { id: number }
 * Claim an unclaimed slot. Creates a character under the caller's Aresria world.
 * Concurrent claims: first successful revision write wins; loser gets 409.
 *
 * The character card is created BEFORE the roster write, with a deterministic
 * id per (user, slot). Browsers keep a local copy of the user's characters and
 * save the whole list, so a card that only exists on the server could be
 * overwritten by a later client save; the client reloads its data after a claim
 * to pick the card up. If the roster write loses a race, the card is removed.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const body = await req.json();
    const slotId = Number(body.id);
    if (!Number.isInteger(slotId) || slotId < 1) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const roster = await readAresriaRoster();
    const expectedRevision = roster.revision || 0;
    const authorName = displayAuthorName(session.user);
    const row = roster.rows.find((r) => r.id === slotId);
    if (!row) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    if (row.status === "已认领" || row.authorId) {
      return NextResponse.json({ error: "already_claimed" }, { status: 409 });
    }

    const characterId = `aresria-${slotId}-${createId()}`;
    const character = buildClaimCharacter({
      id: characterId,
      row,
      authorName,
    });

    // 1) Create the card in the caller's private data first
    const userData = await readUserAppData(userId);
    const worlds = ensureAresriaWorld(userData.worlds || []);
    const hadCard = (userData.characters || []).some((c) => c.id === characterId);
    await writeUserAppData(userId, {
      ...userData,
      worlds,
      characters: [
        ...(userData.characters || []).filter((c) => c.id !== characterId),
        character,
      ],
    });

    const rollback = async () => {
      if (hadCard) return;
      try {
        const cur = await readUserAppData(userId);
        await writeUserAppData(userId, {
          ...cur,
          characters: (cur.characters || []).filter((c) => c.id !== characterId),
        });
      } catch (e) {
        console.error("aresria claim rollback failed", e);
      }
    };

    // 2) Exclusivity gate on the public roster
    const claimed = applyClaim(roster, slotId, {
      authorId: userId,
      authorName,
      characterId,
      characterName: character.name,
    });
    if (!claimed.ok) {
      await rollback();
      const status = claimed.reason === "not_found" ? 404 : 409;
      return NextResponse.json({ error: claimed.reason }, { status });
    }
    let saved;
    try {
      saved = await writeAresriaRosterIfRevision(expectedRevision, claimed.roster);
    } catch (e) {
      await rollback();
      throw e;
    }
    if (!saved) {
      // Someone else changed the roster first. If it was this same slot claimed
      // by someone else, roll back. If our own write actually landed, keep it.
      const after = await readAresriaRoster();
      const mine = after.rows.find((r) => r.id === slotId);
      if (mine && mine.authorId === userId && mine.characterId === characterId) {
        saved = after;
      } else {
        await rollback();
        return NextResponse.json(
          { error: "already_claimed", detail: "revision conflict" },
          { status: 409 }
        );
      }
    }

    return NextResponse.json({
      roster: saved,
      row: saved.rows.find((r) => r.id === slotId) || claimed.row,
      characterId,
      characterName: character.name,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "claim failed" },
      { status: 500 }
    );
  }
}
