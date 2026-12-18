import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import {
  formatWorldNumber,
} from "@/lib/aresriaWorldlines";
import {
  createWorldline,
  deleteWorldline,
  readWorldlineCatalog,
} from "@/lib/aresriaWorldlinesServer";
import { ensureCyberpunkWorldlineIfConfigured } from "@/lib/aresriaCyberpunkWorldline";
import { ensurePresetWorldlines } from "@/lib/aresriaPresetWorldlines";
import { ensureLibraryEnrichment } from "@/lib/aresriaLibraryEnrich";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function publicWorldline(w: {
  id: string;
  name: string;
  worldNumber: number;
  characterWorld: string;
  protected: boolean;
  createdAt: string;
  updatedAt: string;
}) {
  return {
    id: w.id,
    name: w.name,
    worldNumber: w.worldNumber,
    worldNumberLabel: formatWorldNumber(w.worldNumber),
    characterWorld: w.characterWorld,
    protected: w.protected,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

/** GET — list worldlines (+ isAdmin). */
export async function GET() {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    if (isAdminUser(session.user)) {
      await ensureCyberpunkWorldlineIfConfigured();
      await ensurePresetWorldlines().catch((e) => console.error("[ensure-preset-worldlines]", e));
      await ensureLibraryEnrichment().catch((e) => console.error("[ensure-library-enrich]", e));
    }
    const catalog = await readWorldlineCatalog();
    return NextResponse.json({
      revision: catalog.revision || 0,
      worldlines: catalog.worldlines.map(publicWorldline),
      isAdmin: isAdminUser(session.user),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "list failed" },
      { status: 500 }
    );
  }
}

/**
 * POST — admin create or delete.
 * Create: { action: "create", name?: string, expectedRevision? }
 * Delete: { action: "delete", worldId, confirmDelete: true, confirmNumber, expectedRevision? }
 * Delete requires two client confirms; API checks confirmDelete + matching confirmNumber.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id || !isAdminUser(session.user)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json();
    const action = String(body.action || "").trim();

    if (action === "create") {
      const result = await createWorldline({
        name: body.name,
        expectedRevision:
          typeof body.expectedRevision === "number" ? body.expectedRevision : undefined,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status || 400 }
        );
      }
      return NextResponse.json({
        worldline: publicWorldline(result.worldline),
        revision: result.catalog.revision || 0,
        worldlines: result.catalog.worldlines.map(publicWorldline),
      });
    }

    if (action === "delete") {
      const result = await deleteWorldline({
        worldId: String(body.worldId || ""),
        confirmDelete: body.confirmDelete === true,
        confirmNumber: body.confirmNumber,
        expectedRevision:
          typeof body.expectedRevision === "number" ? body.expectedRevision : undefined,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status || 400 }
        );
      }
      return NextResponse.json({
        removed: publicWorldline(result.removed),
        revision: result.catalog.revision || 0,
        worldlines: result.catalog.worldlines.map(publicWorldline),
      });
    }

    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "worldline action failed" },
      { status: 500 }
    );
  }
}
