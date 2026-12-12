import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import { isAdminUser } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET public Aresria roster (login required by middleware/session). */
export async function GET() {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const roster = await readAresriaRoster();
    return NextResponse.json({
      roster,
      isAdmin: isAdminUser(session.user),
      me: {
        id: session.user.id,
        name: session.user.globalName || session.user.username,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 }
    );
  }
}
