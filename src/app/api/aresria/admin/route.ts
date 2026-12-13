import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import {
  applyAdminEdit,
  findRosterRows,
  type AdminPatch,
  type ClaimStatus,
} from "@/lib/aresriaRoster";
import {
  readAresriaRoster,
  writeAresriaRosterIfRevision,
} from "@/lib/aresriaRosterServer";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?q= — find entries (admin only) */
export async function GET(req: NextRequest) {
  try {
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    const session = await getSession();
    if (!session?.user || !isAdminUser(session.user)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const q = req.nextUrl.searchParams.get("q") || "";
    const roster = await readAresriaRoster(worldId);
    // Empty query lists every entry so the admin can browse and pick any one.
    const matches = q.trim() ? findRosterRows(roster, q) : roster.rows;
    return NextResponse.json({
      matches,
      count: matches.length,
      revision: roster.revision || 0,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "find failed" },
      { status: 500 }
    );
  }
}

/**
 * PATCH { id, patch, expectedRevision? }
 * Edit a single roster entry. Recomputes total. Admin only.
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user || !isAdminUser(session.user)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json();
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const slotId = Number(body.id);
    if (!Number.isInteger(slotId) || slotId < 1) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }
    const patchIn = (body.patch || {}) as AdminPatch;
    const patch: AdminPatch = {};
    for (const key of [
      "race",
      "raceEn",
      "occupation",
      "occupationEn",
      "surname",
      "surnameEn",
      "character",
      "characterId",
      "author",
      "authorId",
      "claimedAt",
    ] as const) {
      if (key in patchIn) patch[key] = String(patchIn[key] ?? "");
    }
    for (const key of ["raceScore", "occupationScore", "surnameScore"] as const) {
      if (key in patchIn) patch[key] = Number(patchIn[key]);
    }
    if ("status" in patchIn) {
      patch.status = (patchIn.status === "已认领" ? "已认领" : "未认领") as ClaimStatus;
    }

    const roster = await readAresriaRoster(worldId);
    const expected =
      typeof body.expectedRevision === "number"
        ? body.expectedRevision
        : roster.revision || 0;

    const edited = applyAdminEdit(roster, slotId, patch);
    if (!edited.ok) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    const saved = await writeAresriaRosterIfRevision(expected, edited.roster, worldId);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "revision mismatch; reload and retry" },
        { status: 409 }
      );
    }

    return NextResponse.json({
      before: edited.before,
      after: edited.after,
      roster: saved,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "admin edit failed" },
      { status: 500 }
    );
  }
}
