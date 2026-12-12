import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import { ARESRIA_WORLD } from "@/lib/aresriaRoster";
import { listShares, readUserAppData } from "@/lib/serverStore";
import {
  drawGacha,
  isGachaPullCount,
  pickCharacterImage,
  rarityBandDescriptions,
  resolveGachaHref,
  type GachaCard,
  type GachaPullCount,
} from "@/lib/aresriaGacha";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    return NextResponse.json({
      bands: rarityBandDescriptions(),
      note: "稀有度按名单行出身总分划分（暂定规则）。抽卡从名单抽样，不写入名单、不认领空位。认领后的角色若有图会显示。",
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 }
    );
  }
}

async function enrichCards(cards: GachaCard[], viewerId: string): Promise<GachaCard[]> {
  const shares = await listShares();
  const authorCache = new Map<string, Awaited<ReturnType<typeof readUserAppData>> | null>();

  async function loadAuthor(authorId: string) {
    if (!authorId) return null;
    if (authorCache.has(authorId)) return authorCache.get(authorId)!;
    try {
      const data = await readUserAppData(authorId);
      authorCache.set(authorId, data);
      return data;
    } catch (e) {
      console.error(e);
      authorCache.set(authorId, null);
      return null;
    }
  }

  const out: GachaCard[] = [];
  for (const card of cards) {
    let imageUrl: string | null = null;
    let href: string | null = null;
    if (card.characterId && card.authorId) {
      const data = await loadAuthor(card.authorId);
      const character = data?.characters?.find((c) => c.id === card.characterId);
      if (character) {
        imageUrl = pickCharacterImage(character);
      }
      const share =
        shares.find(
          (s) =>
            s.ownerId === card.authorId &&
            (s.worldName === ARESRIA_WORLD || s.worldId === ARESRIA_WORLD)
        ) || null;
      // Only offer a shared link if the character actually belongs to that shared world.
      let shareId: string | null = null;
      if (share && character) {
        const worldName =
          data?.worlds?.find((w) => w.id === share.worldId)?.name || share.worldName;
        if ((character.world || "").trim() === (worldName || "").trim()) {
          shareId = share.id;
        }
      }
      href = resolveGachaHref({
        viewerId,
        authorId: card.authorId,
        characterId: card.characterId,
        shareId,
      });
    }
    out.push({ ...card, imageUrl, href });
  }
  return out;
}

/**
 * POST { count: 1 | 10, seed? }
 * Sample roster rows; enrich claimed rows with display image + click href.
 * Never writes roster / never claims. Only returns display media fields.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const count = Number(body.count);
    if (!isGachaPullCount(count)) {
      return NextResponse.json({ error: "抽取次数只能是 1 或 10" }, { status: 400 });
    }
    let seed: number | undefined;
    if (body.seed !== undefined && body.seed !== null && body.seed !== "") {
      seed = Math.trunc(Number(body.seed)) >>> 0;
    }
    const roster = await readAresriaRoster();
    const result = drawGacha(roster, count as GachaPullCount, seed);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const cards = await enrichCards(result.cards, session.user.id);
    return NextResponse.json({
      cards,
      seed: result.seed,
      count: result.count,
      bands: rarityBandDescriptions(),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "draw failed" },
      { status: 500 }
    );
  }
}
