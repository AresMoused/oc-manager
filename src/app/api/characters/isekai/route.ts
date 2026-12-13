import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readUserAppData, writeUserAppData } from "@/lib/serverStore";
import { readWorldlineCatalog } from "@/lib/aresriaWorldlinesServer";
import { ensureAresriaWorld } from "@/lib/aresriaRoster";
import { ISEKAI_CARD_ID_PREFIX, planIsekai } from "@/lib/characterIsekai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { characterId, targetWorldId }
 * 异世界转生: copy one of the caller's own character cards into another gacha
 * worldline's character-card world. The source card is left unchanged.
 * The copy is marked isekaiCopy, so publish-reward sync does not pay 凑币 for it.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const body = await req.json().catch(() => ({}));
    const catalog = await readWorldlineCatalog();
    const data = await readUserAppData(userId);
    const characters = data.characters || [];
    const newId = ISEKAI_CARD_ID_PREFIX + randomUUID();
    const plan = planIsekai(
      characters,
      catalog.worldlines,
      {
        characterId: String(body?.characterId || ""),
        targetWorldId: String(body?.targetWorldId || ""),
      },
      newId
    );
    if (!plan.ok) {
      return NextResponse.json({ error: plan.error }, { status: plan.status });
    }
    await writeUserAppData(userId, {
      ...data,
      worlds: ensureAresriaWorld(data.worlds || [], undefined, plan.target.characterWorld),
      characters: [...characters, plan.copy],
    });
    return NextResponse.json({
      character: plan.copy,
      target: {
        id: plan.target.id,
        name: plan.target.name,
        worldNumber: plan.target.worldNumber,
        characterWorld: plan.target.characterWorld,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "isekai failed" },
      { status: 500 }
    );
  }
}
