import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import {
  appendGeneratedRows,
  generateAdditionalRows,
  nextSlotId,
  normalizeGenerateOptions,
} from "@/lib/aresriaGenerate";
import {
  readAresriaRoster,
  writeAresriaRosterIfRevision,
} from "@/lib/aresriaRosterServer";
import { readAresriaLibrary } from "@/lib/aresriaLibraryServer";
import type { AresriaLibrary } from "@/lib/aresriaRoster";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  return !!session?.user && isAdminUser(session.user);
}

/** GET — library choices (from the stored, possibly edited library) for the generation form (admin only). */
export async function GET(req: NextRequest) {
  try {
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const lib: AresriaLibrary = await readAresriaLibrary(worldId);
    const pick = (rows: AresriaLibrary["races"]) =>
      (rows || [])
        .filter((r) => r.cityResident !== false)
        .map((r) => ({ name: r.name, nameEn: r.nameEn || "", score: Number(r.score) }))
        .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name, "zh-Hans-CN"));
    const roster = await readAresriaRoster(worldId);
    return NextResponse.json({
      races: pick(lib.races),
      occupations: pick(lib.occupations),
      surnames: pick(lib.surnames),
      scoreWeights: lib.scoreWeights,
      nextId: nextSlotId(roster),
      revision: roster.revision || 0,
      total: roster.rows.length,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "library read failed" },
      { status: 500 }
    );
  }
}

/**
 * POST { options, commit?: boolean, seed?, expectedRevision? }
 * commit=false: preview only, nothing is written.
 * commit=true: regenerate with the previewed seed and append after the highest id.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json();
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const opts = normalizeGenerateOptions(body.options || body);
    if ("error" in opts) {
      return NextResponse.json({ error: opts.error }, { status: 400 });
    }
    const commit = body.commit === true;
    if (commit && (body.seed === undefined || body.seed === null)) {
      return NextResponse.json({ error: "请先预览再追加" }, { status: 400 });
    }
    if (body.seed !== undefined && body.seed !== null) {
      opts.seed = Math.trunc(Number(body.seed)) >>> 0;
    } else if (opts.seed === undefined) {
      opts.seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    }

    const roster = await readAresriaRoster(worldId);
    const startId = nextSlotId(roster);
    const lib: AresriaLibrary = await readAresriaLibrary(worldId);
    const gen = generateAdditionalRows(lib, opts, startId);
    if (!gen.ok) {
      return NextResponse.json({ error: gen.error }, { status: 400 });
    }

    if (!commit) {
      return NextResponse.json({
        preview: gen.rows,
        seed: gen.seed,
        startId,
        revision: roster.revision || 0,
      });
    }

    const expected =
      typeof body.expectedRevision === "number" ? body.expectedRevision : roster.revision || 0;
    if (typeof body.startId === "number" && body.startId !== startId) {
      return NextResponse.json(
        { error: "conflict", detail: "名单已变化，请重新预览" },
        { status: 409 }
      );
    }
    const next = appendGeneratedRows(roster, gen.rows);
    const saved = await writeAresriaRosterIfRevision(expected, next, worldId);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "名单已被他人更新，请重新预览" },
        { status: 409 }
      );
    }
    return NextResponse.json({
      appended: saved.rows.slice(roster.rows.length),
      seed: gen.seed,
      roster: saved,
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "generate failed" },
      { status: 500 }
    );
  }
}
