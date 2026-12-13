/**
 * Resolve gacha worldline id from query / body. Defaults to fantasy "aresria".
 */
import { NextRequest } from "next/server";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import { requireWorldline } from "@/lib/aresriaWorldlinesServer";
import type { GachaWorldline } from "@/lib/aresriaWorldlines";

export function worldIdFromSearchParams(params: URLSearchParams): string {
  const raw = params.get("worldId") || params.get("world") || "";
  const id = String(raw).trim();
  return id || FANTASY_WORLDLINE_ID;
}

export function worldIdFromBody(body: { worldId?: unknown; world?: unknown } | null | undefined): string {
  const raw = body?.worldId ?? body?.world ?? "";
  const id = String(raw || "").trim();
  return id || FANTASY_WORLDLINE_ID;
}

export async function resolveWorldlineFromRequest(
  req: NextRequest,
  body?: { worldId?: unknown; world?: unknown } | null
): Promise<GachaWorldline> {
  const fromQuery = worldIdFromSearchParams(req.nextUrl.searchParams);
  const fromBody = body ? worldIdFromBody(body) : FANTASY_WORLDLINE_ID;
  // Body wins on POST when explicitly provided; otherwise query / default.
  const id =
    body && (body.worldId != null || body.world != null) ? fromBody : fromQuery;
  return requireWorldline(id);
}
