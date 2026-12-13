import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import {
  applyBatchEdit,
  normalizeBatchIds,
  normalizeBatchPatch,
} from "@/lib/aresriaBatch";
import {
  readAresriaRoster,
  writeAresriaRosterIfRevision,
} from "@/lib/aresriaRosterServer";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { ids: number[], patch, commit?: boolean, expectedRevision? }
 * commit=false returns before/after for each selected entry without writing.
 * commit=true writes only if the roster revision still equals expectedRevision.
 * Admin only.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user || !isAdminUser(session.user)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json();
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const ids = normalizeBatchIds(body.ids);
    const norm = normalizeBatchPatch(body.patch);
    if (!norm.ok) {
      return NextResponse.json({ error: norm.error }, { status: 400 });
    }
    const roster = await readAresriaRoster(worldId);
    const result = applyBatchEdit(roster, ids, norm.patch);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, missing: result.missing }, { status: 404 });
    }
    if (body.commit !== true) {
      return NextResponse.json({
        changes: result.changes,
        revision: roster.revision || 0,
        patch: norm.patch,
      });
    }
    if (typeof body.expectedRevision !== "number") {
      return NextResponse.json({ error: "请先预览再保存" }, { status: 400 });
    }
    const saved = await writeAresriaRosterIfRevision(body.expectedRevision, result.roster, worldId);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "名单已被他人更新，请重新预览" },
        { status: 409 }
      );
    }
    return NextResponse.json({ changes: result.changes, roster: saved });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "batch edit failed" },
      { status: 500 }
    );
  }
}
