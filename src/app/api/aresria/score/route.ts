import { NextRequest, NextResponse } from "next/server";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { getSession } from "@/lib/auth";
import { readUserAppData, writeUserAppData } from "@/lib/serverStore";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import {
  initialScoreState,
  normalizeScoreState,
  slotIdFromStory,
  validateScoreAdjustment,
  type AresriaScoreState,
} from "@/lib/aresriaScore";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Loaded =
  | { ok: true; slotId: number; characterId: string; state: AresriaScoreState; exists: boolean }
  | { ok: false; status: number; error: string };

/**
 * Resolve the caller's own claimed slot + card. Only the claimer (author of the
 * created card) may read or change the adjustment.
 */
async function loadForUser(userId: string, slotId: number, worldId: string): Promise<Loaded> {
  if (!Number.isInteger(slotId) || slotId < 1) {
    return { ok: false, status: 400, error: "id required" };
  }
  const roster = await readAresriaRoster(worldId);
  const row = roster.rows.find((r) => r.id === slotId);
  if (!row) return { ok: false, status: 404, error: "not_found" };
  if (row.status !== "已认领" || row.authorId !== userId) {
    return { ok: false, status: 403, error: "not_author" };
  }
  const data = await readUserAppData(userId);
  const chars = data.characters || [];
  const card =
    chars.find((c) => c.id === row.characterId) ||
    chars.find((c) => slotIdFromStory(c.story) === slotId);
  if (!card) return { ok: false, status: 404, error: "card_not_found" };

  const stored = normalizeScoreState(card.aresriaScore);
  if (stored && stored.slotId === slotId) {
    return { ok: true, slotId, characterId: card.id, state: stored, exists: true };
  }
  // Legacy cards claimed before this feature: originals come from the roster row
  // (the roster keeps the original drawn scores unless an admin edited them).
  const state = initialScoreState(slotId, {
    race: row.raceScore,
    occupation: row.occupationScore,
    surname: row.surnameScore,
  });
  return { ok: true, slotId, characterId: card.id, state, exists: false };
}

/** GET ?id=<slotId> — the author's current adjustment for that slot. */
export async function GET(req: NextRequest) {
  try {
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const slotId = Number(req.nextUrl.searchParams.get("id"));
    const loaded = await loadForUser(session.user.id, slotId, worldId);
    if (!loaded.ok) {
      return NextResponse.json({ error: loaded.error }, { status: loaded.status });
    }
    return NextResponse.json({
      slotId: loaded.slotId,
      characterId: loaded.characterId,
      state: loaded.state,
      saved: loaded.exists,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 }
    );
  }
}

/**
 * PUT { id, current: {race, occupation, surname}, assigned: {wealth, fame, level} }
 * Saves on the author's own character card only. Public roster is not modified.
 */
export async function PUT(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const slotId = Number(body.id);
    const userId = session.user.id;
    const loaded = await loadForUser(userId, slotId, worldId);
    if (!loaded.ok) {
      return NextResponse.json({ error: loaded.error }, { status: loaded.status });
    }
    const result = validateScoreAdjustment(loaded.state, body);
    if (!result.ok) {
      return NextResponse.json({ error: "invalid", errors: result.errors }, { status: 400 });
    }
    // Re-read right before writing to reduce the window for concurrent card edits
    const data = await readUserAppData(userId);
    let found = false;
    const characters = (data.characters || []).map((c) => {
      if (c.id !== loaded.characterId) return c;
      found = true;
      return { ...c, aresriaScore: result.state, updatedAt: new Date().toISOString() };
    });
    if (!found) {
      return NextResponse.json({ error: "card_not_found" }, { status: 404 });
    }
    await writeUserAppData(userId, { ...data, characters });
    return NextResponse.json({
      slotId,
      characterId: loaded.characterId,
      state: result.state,
      saved: true,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "save failed" },
      { status: 500 }
    );
  }
}
