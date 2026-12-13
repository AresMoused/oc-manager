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
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { id: number, worldId?: string }
 * Claim an unclaimed slot in the given worldline (default fantasy aresria).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const body = await req.json();
    let worldline;
    try {
      worldline = await resolveWorldlineFromRequest(req, body);
    } catch (e) {
      const status = (e as { status?: number })?.status || 500;
      if (status === 404) {
        return NextResponse.json({ error: "worldline_not_found" }, { status: 404 });
      }
      throw e;
    }
    const worldId = worldline.id;
    const characterWorld = worldline.characterWorld;
    const slotId = Number(body.id);
    if (!Number.isInteger(slotId) || slotId < 1) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const roster = await readAresriaRoster(worldId);
    const expectedRevision = roster.revision || 0;
    const authorName = displayAuthorName(session.user);
    const row = roster.rows.find((r) => r.id === slotId);
    if (!row) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    if (row.status === "已认领" || row.authorId) {
      return NextResponse.json({ error: "already_claimed" }, { status: 409 });
    }

    const characterId = worldId + "-" + slotId + "-" + createId();
    const character = buildClaimCharacter({
      id: characterId,
      row,
      authorName,
      characterWorld,
    });

    const userData = await readUserAppData(userId);
    const worlds = ensureAresriaWorld(userData.worlds || [], undefined, characterWorld);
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
        {
          const missing = worldlineNotFoundResponse(e);
          if (missing) return missing;
        }
        console.error("aresria claim rollback failed", e);
      }
    };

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
      saved = await writeAresriaRosterIfRevision(expectedRevision, claimed.roster, worldId);
    } catch (e) {
      {
        const missing = worldlineNotFoundResponse(e);
        if (missing) return missing;
      }
      await rollback();
      throw e;
    }
    if (!saved) {
      const after = await readAresriaRoster(worldId);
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
      row: saved.rows.find((r) => r.id === slotId),
      character,
      roster: saved,
      worldId,
      characterWorld,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "claim failed" },
      { status: 500 }
    );
  }
}
