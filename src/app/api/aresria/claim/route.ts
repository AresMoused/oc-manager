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
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const slotId = Number(body.id);
    if (!Number.isInteger(slotId) || slotId < 1) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const roster = await readAresriaRoster();
    const expectedRevision = roster.revision || 0;
    const authorName = displayAuthorName(session.user);
    const characterId = createId();
    const row = roster.rows.find((r) => r.id === slotId);
    if (!row) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    if (row.status === "已认领" || row.authorId) {
      return NextResponse.json({ error: "already_claimed" }, { status: 409 });
    }

    const character = buildClaimCharacter({
      id: characterId,
      row,
      authorName,
    });

    const claimed = applyClaim(roster, slotId, {
      authorId: session.user.id,
      authorName,
      characterId,
      characterName: character.name,
    });
    if (!claimed.ok) {
      const status = claimed.reason === "not_found" ? 404 : 409;
      return NextResponse.json({ error: claimed.reason }, { status });
    }

    // Write public roster first — exclusivity gate
    const saved = await writeAresriaRosterIfRevision(
      expectedRevision,
      claimed.roster
    );
    if (!saved) {
      return NextResponse.json(
        { error: "already_claimed", detail: "revision conflict" },
        { status: 409 }
      );
    }

    // Then create character + ensure world in the caller's private data
    const userData = await readUserAppData(session.user.id);
    const worlds = ensureAresriaWorld(userData.worlds || []);
    await writeUserAppData(session.user.id, {
      ...userData,
      worlds,
      characters: [...(userData.characters || []), character],
    });

    return NextResponse.json({
      roster: saved,
      row: claimed.row,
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
