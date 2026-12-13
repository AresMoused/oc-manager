import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { formatWorldNumber } from "@/lib/aresriaWorldlines";
import { canEditSharedAresriaCard } from "@/lib/sharedAresria";
import {
  readPublishedWorldlineCharacter,
  requireActiveWorldline,
} from "@/lib/sharedAresriaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET one published card in a worldline collection.
 * Only returns the card if character.world matches that worldline's characterWorld.
 * No PUT — edits go through the owner's /api/data only.
 */
export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ worldId: string; ownerId: string; charId: string }> }
) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const { worldId, ownerId, charId } = await ctx.params;
    const worldline = await requireActiveWorldline(worldId);
    if (!worldline) {
      return NextResponse.json(
        { error: "worldline not found or deleted" },
        { status: 404 }
      );
    }
    const result = await readPublishedWorldlineCharacter(
      worldline,
      ownerId,
      charId
    );
    if (!result) {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }
    const isOwner = canEditSharedAresriaCard(
      session.user.id,
      result.owner.id
    );
    return NextResponse.json({
      character: result.character,
      owner: result.owner,
      worldline: {
        id: worldline.id,
        name: worldline.name,
        worldNumber: worldline.worldNumber,
        worldNumberLabel: formatWorldNumber(worldline.worldNumber),
        characterWorld: worldline.characterWorld,
      },
      canEdit: isOwner,
      isOwner,
      readOnly: !isOwner,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 }
    );
  }
}

export async function PUT() {
  return NextResponse.json(
    {
      error:
        "forbidden: shared worldline cards are edited only by their owner via /api/data",
    },
    { status: 403 }
  );
}

export async function PATCH() {
  return PUT();
}

export async function DELETE() {
  return PUT();
}
