import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  SHARED_ARESRIA_COLOR,
  SHARED_ARESRIA_PATH,
  SHARED_ARESRIA_WORLD_ID,
} from "@/lib/sharedAresria";
import { listWorldlinesWithCounts } from "@/lib/sharedAresriaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET — Aresria entrance: active gacha worldlines with shared collection paths.
 * Deleted worldlines are omitted. Each line is its own card collection.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const worldlines = await listWorldlinesWithCounts(session.user.id);
    return NextResponse.json({
      entrance: {
        id: SHARED_ARESRIA_WORLD_ID,
        name: "Aresria",
        color: SHARED_ARESRIA_COLOR,
        path: SHARED_ARESRIA_PATH,
        shared: true,
      },
      worldlines,
      totalWorldlines: worldlines.length,
      totalCards: worldlines.reduce((n, w) => n + (w.cardCount || 0), 0),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "list failed" },
      { status: 500 }
    );
  }
}
