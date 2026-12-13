import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readAresriaRoster } from "@/lib/aresriaRosterServer";
import { readAresriaLibrary } from "@/lib/aresriaLibraryServer";
import { readAresriaEventPool } from "@/lib/aresriaEventPoolServer";
import { listShares, readUserAppData } from "@/lib/serverStore";
import {
  loadUserGachaStateForPull,
  writeUserGachaStateIfRevision,
} from "@/lib/aresriaGachaEconomyServer";
import {
  planPullCharge,
  walletPublicView,
  type UserGachaState,
} from "@/lib/aresriaGachaEconomy";
import {
  drawCharacterPool,
  drawEventPool,
  drawImagePool,
  isGachaPoolId,
  isGachaPullCount,
  pickCharacterImage,
  poolAvailability,
  previewCharacterPool,
  previewEventPool,
  previewImagePool,
  rarityBandDescriptions,
  resolveGachaHref,
  GACHA_POOL_META,
  type GachaCard,
  type GachaPoolId,
  type GachaPullCount,
} from "@/lib/aresriaGacha";
import { resolveWorldlineFromRequest } from "@/lib/aresriaWorldId";
import { isAdminUser } from "@/lib/admin";
import { readAdminGachaSettings } from "@/lib/aresriaAdminGachaServer";
import {
  adminUnlimitedApplies,
  planAdminUnlimitedPull,
} from "@/lib/aresriaAdminGacha";
import { worldlineNotFoundResponse } from "@/lib/aresriaWorldlineErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function enrichCards(cards: GachaCard[], viewerId: string, characterWorld: string, worldlineId: string): Promise<GachaCard[]> {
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
            (s.worldName === characterWorld || s.worldId === characterWorld)
        ) || null;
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
        sharedWorldlineId: worldlineId,
      });
    }
    out.push({ ...card, imageUrl, href });
  }
  return out;
}

function GACHA_POOL_IDS_PAYLOAD(
  availability: Record<GachaPoolId, { open: boolean; reason: string }>
) {
  return (["character", "image", "event"] as GachaPoolId[]).map((id) => ({
    ...GACHA_POOL_META[id],
    open: availability[id].open,
    closedReason: availability[id].reason || undefined,
  }));
}

/** GET — pool list + probability preview + wallet for ?pool= */
export async function GET(req: NextRequest) {
  try {
    const worldline = await resolveWorldlineFromRequest(req);
    const worldId = worldline.id;
    const characterWorld = worldline.characterWorld;
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const viewerIsAdmin = isAdminUser(session.user);
    const poolParam = req.nextUrl.searchParams.get("pool") || "character";
    const pool: GachaPoolId = isGachaPoolId(poolParam) ? poolParam : "character";

    const [library, roster, eventCfg, economy, adminSettings] = await Promise.all([
      readAresriaLibrary(worldId),
      readAresriaRoster(worldId),
      readAresriaEventPool(worldId),
      loadUserGachaStateForPull(session.user.id, worldId),
      viewerIsAdmin ? readAdminGachaSettings(worldId) : Promise.resolve(null),
    ]);
    const adminUnlimited = adminUnlimitedApplies(viewerIsAdmin, adminSettings);

    const availability = {
      character: poolAvailability("character", roster, eventCfg),
      image: poolAvailability("image", roster, eventCfg),
      event: poolAvailability("event", roster, eventCfg),
    };

    let preview;
    if (pool === "character") preview = previewCharacterPool(library);
    else if (pool === "image") preview = previewImagePool(roster);
    else preview = previewEventPool(roster, eventCfg);

    return NextResponse.json({
      pools: GACHA_POOL_IDS_PAYLOAD(availability),
      bands: rarityBandDescriptions(),
      pool,
      preview,
      wallet: walletPublicView(economy.state, economy.config),
      // True only for an authenticated admin while this worldline's switch is ON.
      adminUnlimited,
      note:
        "三个卡池共用凑币与每日免费十连。角色创作卡池按二游式稀有度与保底抽取；抽卡不写入名单、不认领。",
    });
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 }
    );
  }
}

const MAX_CAS_RETRIES = 8;

/**
 * POST { pool: "character"|"image"|"event", count: 1|10, seed? }
 * Charges free 10-pull or 凑币 for all open pools. Never writes roster / never claims.
 * Does not charge if the draw fails or the pool is closed.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const viewerIsAdmin = isAdminUser(session.user);
    const body = await req.json().catch(() => ({}));
    const worldline = await resolveWorldlineFromRequest(req, body);
    const worldId = worldline.id;
    const characterWorld = worldline.characterWorld;
    const pool = body.pool;
    if (!isGachaPoolId(pool)) {
      return NextResponse.json({ error: "请选择有效卡池" }, { status: 400 });
    }
    const count = Number(body.count);
    if (!isGachaPullCount(count)) {
      return NextResponse.json({ error: "抽取次数只能是 1 或 10" }, { status: 400 });
    }
    let seed: number | undefined;
    if (body.seed !== undefined && body.seed !== null && body.seed !== "") {
      seed = Math.trunc(Number(body.seed)) >>> 0;
    }

    const [library, roster, eventCfg] = await Promise.all([
      readAresriaLibrary(worldId),
      readAresriaRoster(worldId),
      readAresriaEventPool(worldId),
    ]);

    const availability = poolAvailability(pool, roster, eventCfg);
    if (!availability.open) {
      return NextResponse.json({ error: availability.reason || "卡池未开放" }, { status: 400 });
    }

    // Admin-exclusive unlimited mode: decided on the server from the session's
    // admin identity and this worldline's stored switch. Client flags are ignored.
    const adminUnlimited = viewerIsAdmin
      ? adminUnlimitedApplies(true, await readAdminGachaSettings(worldId))
      : false;

    for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
      const { state, config } = await loadUserGachaStateForPull(userId, worldId);
      const charge = adminUnlimited
        ? planAdminUnlimitedPull(state, config)
        : planPullCharge(state, config, count as GachaPullCount);
      if (!charge.ok) {
        return NextResponse.json(
          { error: charge.error, wallet: walletPublicView(state, config) },
          { status: 400 }
        );
      }

      let result;
      if (pool === "character") {
        result = drawCharacterPool(library, count as GachaPullCount, {
          seed,
          pity: state.characterPity,
        });
      } else if (pool === "image") {
        result = drawImagePool(roster, count as GachaPullCount, seed);
      } else {
        result = drawEventPool(roster, eventCfg, count as GachaPullCount, seed);
      }

      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, wallet: walletPublicView(state, config) },
          { status: 400 }
        );
      }

      let next: UserGachaState = {
        ...charge.next,
        updatedAt: new Date().toISOString(),
      };
      if (pool === "character" && result.characterPity) {
        next = { ...next, characterPity: result.characterPity };
      }

      const saved = await writeUserGachaStateIfRevision(userId, state.revision, next, worldId);
      if (!saved) continue;

      const cards = await enrichCards(result.cards, userId, characterWorld, worldId);
      return NextResponse.json({
        pool: result.pool,
        cards,
        seed: result.seed,
        count: result.count,
        bands: rarityBandDescriptions(),
        wallet: walletPublicView(saved, config),
        charged: {
          useFreeTenPull: charge.useFreeTenPull,
          coinCost: charge.coinCost,
          adminUnlimited,
        },
        adminUnlimited,
      });
    }

    return NextResponse.json(
      { error: "抽卡繁忙，请稍后重试（并发冲突）" },
      { status: 409 }
    );
  } catch (e) {
    {
      const missing = worldlineNotFoundResponse(e);
      if (missing) return missing;
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "draw failed" },
      { status: 500 }
    );
  }
}
