import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  patchUserAppData,
  readUserAppData,
  writeUserAppData,
} from "@/lib/serverStore";
import { mergeAresriaServerState } from "@/lib/aresriaMerge";
import type { Character } from "@/lib/types";
import {
  applyPublishRewards,
} from "@/lib/aresriaGachaEconomy";
import {
  readGachaEconomyConfig,
  readUserGachaState,
  writeUserGachaStateIfRevision,
} from "@/lib/aresriaGachaEconomyServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-side 凑币 grant when a character first appears in the Aresria world.
 * Wallet lives outside the client-owned character list; stale clients cannot mint.
 */
async function syncAresriaPublishRewards(userId: string, characters: Character[]) {
  const config = await readGachaEconomyConfig();
  for (let attempt = 0; attempt < 8; attempt++) {
    const state = await readUserGachaState(userId);
    const result = applyPublishRewards(state, config, characters);
    const unchanged =
      result.granted === 0 &&
      result.newlyRewardedIds.length === 0 &&
      result.state.publishInitialized === state.publishInitialized &&
      result.state.rewardedCharacterIds.length === state.rewardedCharacterIds.length;
    if (unchanged) return;
    const saved = await writeUserGachaStateIfRevision(userId, state.revision, result.state);
    if (saved) return;
  }
}

/** GET current user's dataset */
export async function GET() {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const data = await readUserAppData(session.user.id);
    return NextResponse.json(data);
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 }
    );
  }
}

/**
 * PUT body:
 * { characters?, worlds?, catalog?, replace?: boolean }
 * If replace=true, missing fields become empty; otherwise merge/patch provided keys.
 */
export async function PUT(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const body = await req.json();
    const deletedIds: string[] = Array.isArray(body.deletedCharacterIds)
      ? body.deletedCharacterIds.map(String)
      : [];
    const mergeChars = async (list: unknown): Promise<Character[]> => {
      const incoming = (Array.isArray(list) ? list : []) as Character[];
      const current = await readUserAppData(userId);
      return mergeAresriaServerState(incoming, current.characters || [], deletedIds);
    };
    if (body.replace === true) {
      const characters = await mergeChars(body.characters);
      const data = await writeUserAppData(userId, {
        characters,
        worlds: body.worlds || [],
        catalog: body.catalog || {},
        lore: body.lore || {},
        storyboards: body.storyboards || [],
        updatedAt: new Date().toISOString(),
      });
      await syncAresriaPublishRewards(userId, data.characters || []);
      return NextResponse.json(data);
    }
    const partial: Record<string, unknown> = {};
    if ("characters" in body) partial.characters = await mergeChars(body.characters);
    if ("worlds" in body) partial.worlds = body.worlds;
    if ("catalog" in body) partial.catalog = body.catalog;
    if ("lore" in body) partial.lore = body.lore;
    if ("storyboards" in body) partial.storyboards = body.storyboards;
    const data = await patchUserAppData(userId, partial);
    if ("characters" in body) {
      await syncAresriaPublishRewards(userId, data.characters || []);
    }
    return NextResponse.json(data);
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "write failed" },
      { status: 500 }
    );
  }
}
