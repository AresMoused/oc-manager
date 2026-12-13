/** Client helpers for gacha APIs scoped by worldline. */

export function aresriaQuery(worldId: string, extra?: Record<string, string | number | undefined | null>): string {
  const params = new URLSearchParams();
  params.set("worldId", worldId);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined || v === null || v === "") continue;
      params.set(k, String(v));
    }
  }
  return params.toString();
}

export function aresriaUrl(
  path: string,
  worldId: string,
  extra?: Record<string, string | number | undefined | null>
): string {
  const q = aresriaQuery(worldId, extra);
  return path.includes("?") ? path + "&" + q : path + "?" + q;
}

export function withWorldBody<T extends Record<string, unknown>>(worldId: string, body: T): T & { worldId: string } {
  return { ...body, worldId };
}
