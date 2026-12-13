import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import {
  readAresriaEventPool,
  writeAresriaEventPoolIfRevision,
} from "@/lib/aresriaEventPoolServer";
import {
  claimedCharacterRows,
  previewEventPool,
} from "@/lib/aresriaGacha";
import {
  claimedKeyFromIds,
  claimedKeyFromSlot,
  normalizeEventPool,
  validateEventPoolEdit,
} from "@/lib/aresriaEventPool";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  return !!session?.user && isAdminUser(session.user);
}

function claimedKeySet(roster: Awaited<ReturnType<typeof readAresriaRoster>>) {
  const keys = new Set<string>();
  for (const r of claimedCharacterRows(roster)) {
    keys.add(claimedKeyFromIds(r.authorId, r.characterId));
    keys.add(claimedKeyFromSlot(r.id));
  }
  return keys;
}

/** GET — event pool config + claimed candidates (admin only). */
export async function GET(req: NextRequest) {
  try {
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const [config, roster] = await Promise.all([readAresriaEventPool(worldId), readAresriaRoster(worldId)]);
    const candidates = claimedCharacterRows(roster).map((r) => ({
      slotId: r.id,
      characterId: r.characterId,
      authorId: r.authorId,
      author: r.author,
      character: r.character,
      race: r.race,
      occupation: r.occupation,
      surname: r.surname,
      total: r.total,
    }));
    return NextResponse.json({
      config,
      candidates,
      preview: previewEventPool(roster, config),
      revision: config.revision || 0,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "event pool read failed" },
      { status: 500 }
    );
  }
}

/**
 * POST { config, commit?: boolean, expectedRevision? }
 * Non-admin → 403. commit=false validates only.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const roster = await readAresriaRoster(worldId);
    const keys = claimedKeySet(roster);
    const v = validateEventPoolEdit(body.config ?? body, keys);
    if (!v.ok) {
      return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 400 });
    }
    const current = await readAresriaEventPool(worldId);
    const next = normalizeEventPool({
      ...v.config,
      revision: current.revision || 0,
    });
    if (body.commit !== true) {
      return NextResponse.json({
        config: next,
        preview: previewEventPool(roster, next),
        revision: current.revision || 0,
      });
    }
    if (typeof body.expectedRevision !== "number") {
      return NextResponse.json({ error: "请先预览再保存" }, { status: 400 });
    }
    const saved = await writeAresriaEventPoolIfRevision(body.expectedRevision, next, worldId);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "活动卡池已被他人更新，请重新加载后再修改" },
        { status: 409 }
      );
    }
    return NextResponse.json({
      config: saved,
      preview: previewEventPool(roster, saved),
      revision: saved.revision || 0,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "event pool save failed" },
      { status: 500 }
    );
  }
}
