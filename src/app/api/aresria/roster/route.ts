import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import { isAdminUser } from "@/lib/admin";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET public roster for ?worldId= (default fantasy aresria). */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    let worldline;
    try {
      worldline = await resolveWorldlineFromRequest(req);
    } catch (e) {
      const status = (e as { status?: number })?.status || 500;
      if (status === 404) {
        return NextResponse.json({ error: "worldline_not_found" }, { status: 404 });
      }
      throw e;
    }
    const roster = await readAresriaRoster(worldline.id);
    return NextResponse.json({
      roster,
      worldId: worldline.id,
      worldline: {
        id: worldline.id,
        name: worldline.name,
        worldNumber: worldline.worldNumber,
        characterWorld: worldline.characterWorld,
      },
      isAdmin: isAdminUser(session.user),
      me: {
        id: session.user.id,
        name: session.user.globalName || session.user.username,
      },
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
