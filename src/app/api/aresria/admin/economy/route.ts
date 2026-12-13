import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import {
  readGachaEconomyConfig,
  writeGachaEconomyConfigIfRevision,
} from "@/lib/aresriaGachaEconomyServer";
import { normalizeEconomyConfig, validateEconomyEdit } from "@/lib/aresriaGachaEconomy";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  return !!session?.user && isAdminUser(session.user);
}

/** GET — economy config (admin only). */
export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    const config = await readGachaEconomyConfig(worldId);
    return NextResponse.json({ config, revision: config.revision || 0 });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "economy read failed" },
      { status: 500 }
    );
  }
}

/**
 * POST { dailyFreeTenPulls, coinsPerPublish, commit?: boolean, expectedRevision?, worldId? }
 * Non-admin → 403. Validates non-negative integers.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const v = validateEconomyEdit(body.config ?? body);
    if (!v.ok) {
      return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 400 });
    }
    const current = await readGachaEconomyConfig(worldId);
    const next = normalizeEconomyConfig({
      ...v.config,
      revision: current.revision || 0,
    });
    if (body.commit !== true) {
      return NextResponse.json({ config: next, revision: current.revision || 0 });
    }
    if (typeof body.expectedRevision !== "number") {
      return NextResponse.json({ error: "请先预览再保存" }, { status: 400 });
    }
    const saved = await writeGachaEconomyConfigIfRevision(body.expectedRevision, next, worldId);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "经济配置已被他人更新，请重新加载后再修改" },
        { status: 409 }
      );
    }
    return NextResponse.json({ config: saved, revision: saved.revision || 0 });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "economy save failed" },
      { status: 500 }
    );
  }
}
