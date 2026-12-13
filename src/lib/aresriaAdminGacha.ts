/**
 * Admin-exclusive unlimited gacha switch (管理员专属无限抽卡).
 *
 * Stored per worldline (fantasy "aresria" → aresria/admin-gacha.json,
 * other worldlines → gacha-worlds/<id>/admin-gacha.json). Default OFF.
 *
 * Unlimited mode only ever applies when BOTH hold:
 *  - the worldline switch is ON, and
 *  - the viewer is an authenticated admin (ADMIN_USER_IDS / ADMIN_ROLE_IDS).
 * Regular users are charged normally regardless of the switch.
 */
import {
  refreshDailyFreePulls,
  type ChargePlan,
  type GachaEconomyConfig,
  type UserGachaState,
} from "@/lib/aresriaGachaEconomy";

export interface AdminGachaSettings {
  version: 1;
  revision: number;
  updatedAt: string;
  /** When true, admins of this worldline can pull without free pulls / 凑币 limits. */
  adminUnlimitedGacha: boolean;
}

export const ADMIN_GACHA_DEFAULT: AdminGachaSettings = {
  version: 1,
  revision: 0,
  updatedAt: new Date(0).toISOString(),
  adminUnlimitedGacha: false,
};

export function normalizeAdminGachaSettings(raw: unknown): AdminGachaSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rev = Number(r.revision);
  return {
    version: 1,
    revision: Number.isFinite(rev) && rev >= 0 ? Math.trunc(rev) : 0,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date(0).toISOString(),
    // Strict: only a real boolean true turns it on.
    adminUnlimitedGacha: r.adminUnlimitedGacha === true,
  };
}

export type AdminGachaEditValidation =
  | { ok: true; adminUnlimitedGacha: boolean }
  | { ok: false; error: string };

export function validateAdminGachaEdit(raw: unknown): AdminGachaEditValidation {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof r.adminUnlimitedGacha !== "boolean") {
    return { ok: false, error: "管理员无限抽卡开关必须是 true 或 false" };
  }
  return { ok: true, adminUnlimitedGacha: r.adminUnlimitedGacha };
}

/** Server-side decision: unlimited only for an admin while the worldline switch is on. */
export function adminUnlimitedApplies(
  isAdmin: boolean,
  settings: Pick<AdminGachaSettings, "adminUnlimitedGacha"> | null | undefined
): boolean {
  return isAdmin === true && settings?.adminUnlimitedGacha === true;
}

/**
 * Charge plan for an admin unlimited pull: never fails, consumes no free
 * 10-pull and no 凑币. Only the Hong Kong daily free-pull reset is applied,
 * exactly as a normal pull would.
 */
export function planAdminUnlimitedPull(
  state: UserGachaState,
  config: GachaEconomyConfig,
  now = new Date()
): Extract<ChargePlan, { ok: true }> {
  const refreshed = refreshDailyFreePulls(state, config, now);
  return {
    ok: true,
    useFreeTenPull: false,
    coinCost: 0,
    next: refreshed,
  };
}
