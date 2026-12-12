/**
 * Aresria claim cards are created on the server (claim) and their score
 * adjustment (aresriaScore) is written on the server (score API). The browser
 * keeps its own copy of the user's characters and saves the whole list, which
 * may be stale. This merge keeps server-side Aresria data from being lost by
 * such stale saves:
 *  - aresriaScore on an existing card: keep the copy with the newer updatedAt
 *    (ties go to the server).
 *  - a server-created claim card (id "aresria-<slot>-...") missing from the
 *    incoming list is kept, unless the incoming list deletes it on purpose
 *    (deletedIds) or the claim was rolled back.
 */
import type { Character } from "./types";

export const ARESRIA_CARD_ID_PREFIX = "aresria-";

function ts(v: string | undefined): number {
  const n = Date.parse(v || "");
  return Number.isFinite(n) ? n : 0;
}

export function mergeAresriaServerState(
  incoming: Character[],
  server: Character[],
  deletedIds: string[] = []
): Character[] {
  const serverById = new Map(server.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const out = incoming.map((c) => {
    seen.add(c.id);
    const s = serverById.get(c.id);
    if (s?.aresriaScore) {
      const inc = c.aresriaScore;
      if (!inc || ts(inc.updatedAt) <= ts(s.aresriaScore.updatedAt)) {
        return { ...c, aresriaScore: s.aresriaScore };
      }
    }
    return c;
  });
  const deleted = new Set(deletedIds);
  for (const s of server) {
    if (!s.id?.startsWith(ARESRIA_CARD_ID_PREFIX)) continue;
    if (seen.has(s.id) || deleted.has(s.id)) continue;
    out.push(s);
  }
  return out;
}
