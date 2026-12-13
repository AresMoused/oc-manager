import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import { diffLibrary, libraryScoreOptions, validateLibraryEdit } from "@/lib/aresriaLibrary";
import {
  readAresriaLibrary,
  writeAresriaLibraryIfRevision,
} from "@/lib/aresriaLibraryServer";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  return !!session?.user && isAdminUser(session.user);
}

/** GET — the stored draw library (admin only). */
export async function GET(req: NextRequest) {
  try {
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const library = await readAresriaLibrary(worldId);
    return NextResponse.json({ library, scoreOptions: libraryScoreOptions(library) });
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
 * POST { library, commit?: boolean, expectedRevision? }
 * commit=false validates and returns before/after changes without writing.
 * commit=true writes only if the library revision still equals expectedRevision.
 * Never touches the roster. Admin only.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const current = await readAresriaLibrary(worldId);
    const v = validateLibraryEdit(body.library, current);
    if (!v.ok) {
      return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 400 });
    }
    const changes = diffLibrary(current, v.library);
    if (body.commit !== true) {
      return NextResponse.json({ changes, library: v.library, revision: current.revision || 0 });
    }
    if (typeof body.expectedRevision !== "number") {
      return NextResponse.json({ error: "请先预览再保存" }, { status: 400 });
    }
    if (!changes.length) {
      return NextResponse.json({ changes, library: current, unchanged: true });
    }
    const saved = await writeAresriaLibraryIfRevision(body.expectedRevision, v.library, worldId);
    if (!saved) {
      return NextResponse.json(
        { error: "conflict", detail: "资料库已被他人更新，请重新加载后再修改" },
        { status: 409 }
      );
    }
    return NextResponse.json({ changes, library: saved, scoreOptions: libraryScoreOptions(saved) });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "library save failed" },
      { status: 500 }
    );
  }
}
