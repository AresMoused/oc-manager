import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { formatWorldNumber } from "@/lib/aresriaWorldlines";
import { worldlineCollectionPath } from "@/lib/sharedAresria";
import {
  listPublishedWorldlineCards,
  requireActiveWorldline,
} from "@/lib/sharedAresriaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET cards published into one worldline's characterWorld (across users). */
export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ worldId: string }> }
) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const { worldId } = await ctx.params;
    const worldline = await requireActiveWorldline(worldId);
    if (!worldline) {
      return NextResponse.json(
        { error: "worldline not found or deleted" },
        { status: 404 }
      );
    }
    const cards = await listPublishedWorldlineCards(
      session.user.id,
      worldline
    );
    return NextResponse.json({
      worldline: {
        id: worldline.id,
        name: worldline.name,
        worldNumber: worldline.worldNumber,
        worldNumberLabel: formatWorldNumber(worldline.worldNumber),
        characterWorld: worldline.characterWorld,
        protected: worldline.protected,
        path: worldlineCollectionPath(worldline.id),
      },
      cards,
      total: cards.length,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "list failed" },
      { status: 500 }
    );
  }
}
