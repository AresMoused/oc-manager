/**
 * Gacha economy storage — R2 when configured, else local data.
 * Fantasy worldline keeps legacy aresria/gacha-economy.json and gacha-users/.
 */
import { promises as fs } from "fs";
import path from "path";
import { isR2Configured, r2GetJson, r2PutJson } from "@/lib/r2";
import {
  ECONOMY_DEFAULT,
  emptyUserGachaState,
  normalizeEconomyConfig,
  normalizeUserGachaState,
  refreshDailyFreePulls,
  type GachaEconomyConfig,
  type UserGachaState,
} from "@/lib/aresriaGachaEconomy";
import { FANTASY_WORLDLINE_ID } from "@/lib/aresriaWorldlines";
import {
  resolveGachaStorageScope,
  scopeLocalFile,
  scopeR2Key,
} from "@/lib/aresriaStorageScope";

function userSafe(userId: string): string {
  return userId.replace(/[^a-zA-Z0-9_-]/g, "_");
}

async function writeLocal(fp: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = fp + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tmp, fp);
}

async function readLocalJson(fp: string): Promise<unknown | null> {
  try {
    return JSON.parse(await fs.readFile(fp, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw e;
  }
}

export async function readGachaEconomyConfig(
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<GachaEconomyConfig> {
  const scope = resolveGachaStorageScope(worldId);
  const r2Key = scopeR2Key(scope, "gacha-economy.json");
  const local = scopeLocalFile(scope, "gacha-economy.json");
  if (isR2Configured()) {
    const remote = await r2GetJson<GachaEconomyConfig>(r2Key);
    if (remote) return normalizeEconomyConfig(remote);
    const seed = { ...ECONOMY_DEFAULT, updatedAt: new Date().toISOString() };
    await r2PutJson(r2Key, seed);
    return normalizeEconomyConfig(seed);
  }
  const existing = await readLocalJson(local);
  if (existing) return normalizeEconomyConfig(existing);
  const seed = { ...ECONOMY_DEFAULT, updatedAt: new Date().toISOString() };
  await writeLocal(local, seed);
  return normalizeEconomyConfig(seed);
}

export async function writeGachaEconomyConfig(
  cfg: GachaEconomyConfig,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<GachaEconomyConfig> {
  const scope = resolveGachaStorageScope(worldId);
  const next = normalizeEconomyConfig({
    ...cfg,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) await r2PutJson(scopeR2Key(scope, "gacha-economy.json"), next);
  else await writeLocal(scopeLocalFile(scope, "gacha-economy.json"), next);
  return next;
}

export async function writeGachaEconomyConfigIfRevision(
  expectedRevision: number,
  next: GachaEconomyConfig,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<GachaEconomyConfig | null> {
  const current = await readGachaEconomyConfig(worldId);
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeGachaEconomyConfig(
    { ...next, revision: (current.revision || 0) + 1 },
    worldId
  );
}

export async function readUserGachaState(
  userId: string,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<UserGachaState> {
  if (!userId) return emptyUserGachaState();
  const scope = resolveGachaStorageScope(worldId);
  const safe = userSafe(userId);
  const r2Key = scopeR2Key(scope, `gacha-users/${safe}.json`);
  const local = scopeLocalFile(scope, path.join("gacha-users", safe + ".json"));
  if (isR2Configured()) {
    const remote = await r2GetJson<UserGachaState>(r2Key);
    if (remote) return normalizeUserGachaState(remote);
    return emptyUserGachaState();
  }
  const existing = await readLocalJson(local);
  if (existing) return normalizeUserGachaState(existing);
  return emptyUserGachaState();
}

export async function writeUserGachaState(
  userId: string,
  state: UserGachaState,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<UserGachaState> {
  const scope = resolveGachaStorageScope(worldId);
  const safe = userSafe(userId);
  const next = normalizeUserGachaState({
    ...state,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) {
    await r2PutJson(scopeR2Key(scope, `gacha-users/${safe}.json`), next);
  } else {
    await writeLocal(scopeLocalFile(scope, path.join("gacha-users", safe + ".json")), next);
  }
  return next;
}

export async function writeUserGachaStateIfRevision(
  userId: string,
  expectedRevision: number,
  next: UserGachaState,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<UserGachaState | null> {
  const current = await readUserGachaState(userId, worldId);
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeUserGachaState(
    userId,
    { ...next, revision: (current.revision || 0) + 1 },
    worldId
  );
}

export async function loadUserGachaStateForPull(
  userId: string,
  worldId: string = FANTASY_WORLDLINE_ID
): Promise<{ state: UserGachaState; config: GachaEconomyConfig }> {
  const config = await readGachaEconomyConfig(worldId);
  let state = await readUserGachaState(userId, worldId);
  const refreshed = refreshDailyFreePulls(state, config);
  if (refreshed.freeTenPullsDate !== state.freeTenPullsDate) {
    const saved = await writeUserGachaStateIfRevision(
      userId,
      state.revision,
      refreshed,
      worldId
    );
    state = saved || refreshed;
  } else {
    state = refreshed;
  }
  return { state, config };
}

export const ARESRIA_GACHA_ECONOMY_R2_KEY = "aresria/gacha-economy.json";
export const ARESRIA_GACHA_USER_R2_PREFIX = "aresria/gacha-users/";
