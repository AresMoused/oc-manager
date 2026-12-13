/**
 * Aresria gacha economy storage — R2 when configured, else local data/aresria.
 *  - aresria/gacha-economy.json          admin config
 *  - aresria/gacha-users/<userId>.json   per-user wallet / pity / rewards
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

const ECONOMY_R2_KEY = "aresria/gacha-economy.json";
const USER_R2_PREFIX = "aresria/gacha-users/";

function economyLocalPath(): string {
  return path.join(process.cwd(), "data", "aresria", "gacha-economy.json");
}

function userLocalPath(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(process.cwd(), "data", "aresria", "gacha-users", safe + ".json");
}

function userR2Key(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return USER_R2_PREFIX + safe + ".json";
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

export async function readGachaEconomyConfig(): Promise<GachaEconomyConfig> {
  if (isR2Configured()) {
    const remote = await r2GetJson<GachaEconomyConfig>(ECONOMY_R2_KEY);
    if (remote) return normalizeEconomyConfig(remote);
    const seed = { ...ECONOMY_DEFAULT, updatedAt: new Date().toISOString() };
    await r2PutJson(ECONOMY_R2_KEY, seed);
    return normalizeEconomyConfig(seed);
  }
  const local = await readLocalJson(economyLocalPath());
  if (local) return normalizeEconomyConfig(local);
  const seed = { ...ECONOMY_DEFAULT, updatedAt: new Date().toISOString() };
  await writeLocal(economyLocalPath(), seed);
  return normalizeEconomyConfig(seed);
}

export async function writeGachaEconomyConfig(
  cfg: GachaEconomyConfig
): Promise<GachaEconomyConfig> {
  const next = normalizeEconomyConfig({
    ...cfg,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) await r2PutJson(ECONOMY_R2_KEY, next);
  else await writeLocal(economyLocalPath(), next);
  return next;
}

export async function writeGachaEconomyConfigIfRevision(
  expectedRevision: number,
  next: GachaEconomyConfig
): Promise<GachaEconomyConfig | null> {
  const current = await readGachaEconomyConfig();
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeGachaEconomyConfig({ ...next, revision: (current.revision || 0) + 1 });
}

export async function readUserGachaState(userId: string): Promise<UserGachaState> {
  if (!userId) return emptyUserGachaState();
  if (isR2Configured()) {
    const remote = await r2GetJson<UserGachaState>(userR2Key(userId));
    if (remote) return normalizeUserGachaState(remote);
    return emptyUserGachaState();
  }
  const local = await readLocalJson(userLocalPath(userId));
  if (local) return normalizeUserGachaState(local);
  return emptyUserGachaState();
}

export async function writeUserGachaState(
  userId: string,
  state: UserGachaState
): Promise<UserGachaState> {
  const next = normalizeUserGachaState({
    ...state,
    updatedAt: new Date().toISOString(),
  });
  if (isR2Configured()) await r2PutJson(userR2Key(userId), next);
  else await writeLocal(userLocalPath(userId), next);
  return next;
}

/**
 * Compare-and-swap write. Returns null if revision changed (concurrent pull / reward).
 */
export async function writeUserGachaStateIfRevision(
  userId: string,
  expectedRevision: number,
  next: UserGachaState
): Promise<UserGachaState | null> {
  const current = await readUserGachaState(userId);
  if ((current.revision || 0) !== expectedRevision) return null;
  return writeUserGachaState(userId, {
    ...next,
    revision: (current.revision || 0) + 1,
  });
}

/**
 * Load user state with daily free-pull refresh applied in memory (not persisted
 * until the next write). Persists the reset when the calendar day changed so
 * the date key sticks even if they only browse.
 */
export async function loadUserGachaStateForPull(
  userId: string
): Promise<{ state: UserGachaState; config: GachaEconomyConfig }> {
  const config = await readGachaEconomyConfig();
  let state = await readUserGachaState(userId);
  const refreshed = refreshDailyFreePulls(state, config);
  if (refreshed.freeTenPullsDate !== state.freeTenPullsDate) {
    // Persist day rollover so unused free pulls truly do not carry over across
    // a mere GET that then waits until after midnight.
    const saved = await writeUserGachaStateIfRevision(userId, state.revision, refreshed);
    state = saved || refreshed;
  } else {
    state = refreshed;
  }
  return { state, config };
}

export const ARESRIA_GACHA_ECONOMY_R2_KEY = ECONOMY_R2_KEY;
export const ARESRIA_GACHA_USER_R2_PREFIX = USER_R2_PREFIX;
