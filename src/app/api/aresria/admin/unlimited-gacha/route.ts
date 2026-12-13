import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import {
  readAdminGachaSettings,
  writeAdminGachaSettingsIfRevision,
} from "@/lib/aresriaAdminGachaServer";
import { validateAdminGachaEdit } from "@/lib/aresriaAdminGacha";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  return !!session?.user && isAdminUser(session.user);
}

/** GET — per-worldline admin unlimited gacha switch (admin only). */
export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const worldline = await resolveWorldlineFromRequest(req);
    const settings = await readAdminGachaSettings(worldline.id);
    return NextResponse.json({
      settings,
      adminUnlimitedGacha: settings.adminUnlimitedGacha,
      revision: settings.revision || 0,
      worldId: worldline.id,
    });
  } catch (e) {
    const missing = worldlineNotFoundResponse(e);
    if (missing) return missing;
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 }
    );
  }
}

/**
 * POST { adminUnlimitedGacha: boolean, expectedRevision?, worldId? }
 * Non-admin → 403. Saves the switch for this worldline only.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const worldline = await resolveWorldlineFromRequest(req, body);
    const v = validateAdminGachaEdit(body);
    if (!v.ok) {
      return NextResponse.json({ error: v.error }, { status: 400 });
    }
    const current = await readAdminGachaSettings(worldline.id);
    const expected =
      typeof body.expectedRevision === "number" ? body.expectedRevision : current.revision || 0;
    const saved = await writeAdminGachaSettingsIfRevision(expected, v.adminUnlimitedGacha, worldline.id);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "设置已被他人更新，请重新加载后再修改" },
        { status: 409 }
      );
    }
    return NextResponse.json({
      settings: saved,
      adminUnlimitedGacha: saved.adminUnlimitedGacha,
      revision: saved.revision || 0,
      worldId: worldline.id,
    });
  } catch (e) {
    const missing = worldlineNotFoundResponse(e);
    if (missing) return missing;
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "save failed" },
      { status: 500 }
    );
  }
}
