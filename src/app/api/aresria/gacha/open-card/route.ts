import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createId } from "@/lib/storage";
import { readUserAppData, writeUserAppData } from "@/lib/serverStore";
import { displayAuthorName } from "@/lib/aresriaRoster";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";
import { readPublishedWorldlineCharacter } from "@/lib/sharedAresriaServer";
import {
  GACHA_CARD_ID_PREFIX,
  buildGachaPullCharacter,
  decideGachaOpen,
  ensureWorldForGachaCard,
  findCardForPull,
  gachaPullMarker,
  parseGachaOpenRequest,
} from "@/lib/aresriaGachaOpenCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { worldId, pool, resultKey, card }
 * Called only after the user confirms on the gacha result screen.
 * Never writes the roster, never claims, never grants 凑币 directly.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const worldline = await resolveWorldlineFromRequest(req, body);
    const parsed = parseGachaOpenRequest(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const roster = await readAresriaRoster(worldline.id);
    const decision = decideGachaOpen(parsed, userId, roster);
    if (decision.kind === "error") {
      return NextResponse.json({ error: decision.error }, { status: decision.status });
    }

    if (decision.kind === "own") {
      const data = await readUserAppData(userId);
      const card = (data.characters || []).find((c) => c.id === decision.characterId);
      if (!card) {
        return NextResponse.json({ error: "这张角色卡已不在你的账号中" }, { status: 404 });
      }
      return NextResponse.json({
        mode: "edit",
        created: false,
        characterId: card.id,
        characterWorld: worldline.characterWorld,
      });
    }

    if (decision.kind === "other") {
      const published = await readPublishedWorldlineCharacter(
        worldline,
        decision.ownerId,
        decision.characterId
      );
      if (!published) {
        return NextResponse.json(
          { error: "这张角色卡目前不在本世界线的共用收藏中，无法查看" },
          { status: 404 }
        );
      }
      return NextResponse.json({
        mode: "readonly",
        created: false,
        ownerId: decision.ownerId,
        ownerName: published.owner.name,
        character: published.character,
        characterWorld: worldline.characterWorld,
      });
    }

    // character pool: create (or reopen) the viewer's own card for this result.
    const marker = gachaPullMarker(worldline.id, parsed.resultKey);
    const data = await readUserAppData(userId);
    const existing = findCardForPull(data.characters || [], marker);
    if (existing) {
      return NextResponse.json({
        mode: "edit",
        created: false,
        characterId: existing.id,
        characterWorld: worldline.characterWorld,
      });
    }
    const id = GACHA_CARD_ID_PREFIX + worldline.id + "-" + createId();
    const card = buildGachaPullCharacter({
      id,
      req: parsed,
      marker,
      authorName: displayAuthorName(session.user),
      characterWorld: worldline.characterWorld,
      worldlineName: worldline.name,
    });
    // Re-read right before writing to narrow the window for concurrent saves.
    const latest = await readUserAppData(userId);
    const again = findCardForPull(latest.characters || [], marker);
    if (again) {
      return NextResponse.json({
        mode: "edit",
        created: false,
        characterId: again.id,
        characterWorld: worldline.characterWorld,
      });
    }
    await writeUserAppData(userId, {
      ...latest,
      worlds: ensureWorldForGachaCard(latest.worlds || [], worldline.characterWorld),
      characters: [...(latest.characters || []), card],
    });
    return NextResponse.json({
      mode: "edit",
      created: true,
      characterId: id,
      characterWorld: worldline.characterWorld,
    });
  } catch (e) {
    const missing = worldlineNotFoundResponse(e);
    if (missing) return missing;
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "打开角色卡失败" },
      { status: 500 }
    );
  }
}
