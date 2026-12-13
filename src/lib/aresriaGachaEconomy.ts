/**
 * Aresria gacha economy — 凑币, daily free 10-pulls, and character-pool pity rates
 * modelled on Wuthering Waves published bases + community soft-pity estimate.
 *
 * Rarity mapping (this app's top tier is UR):
 *  - UR  ≈ 5-star: base 0.8%, hard pity 80, soft pity from pull 66
 *  - SSR ≈ 4-star: base 6.0%, every 10 pulls guarantees SSR or better
 *  - SR / R / N share the remaining 93.2%, split by library-derived proportions
 *
 * Soft-pity ramp is a community estimate (not published by Kuro):
 *  pulls 1–65 stay 0.8%; from pull 66 add ~6% per pull
 *  (66≈6.8%, 70≈30.8%, 75≈60.8%, 79≈84.8%, 80=100%).
 *
 * No 50/50 UP — the character creation pool has no featured character.
 */

/** Local copies to avoid a circular import with aresriaGacha. */
export type GachaPullCount = 1 | 10;
export type GachaRarity = "N" | "R" | "SR" | "SSR" | "UR";

export const GACHA_COIN_NAME = "凑币";

/** 1 凑币 = 1 抽；10 凑币 = 一次十连 */
export const COINS_PER_PULL = 1;
export const COINS_PER_TEN_PULL = 10;

export const DEFAULT_DAILY_FREE_TEN_PULLS = 1;
export const DEFAULT_COINS_PER_PUBLISH = 100;

/** Published WW bases (absolute). */
export const UR_BASE_RATE = 0.008;
export const SSR_BASE_RATE = 0.06;
export const LOWER_BASE_RATE = 0.932; // 1 - 0.008 - 0.06

/** Display consolidated rates (with pity), as published for WW. */
export const UR_CONSOLIDATED_RATE = 0.018;
export const SSR_CONSOLIDATED_RATE = 0.12;

export const UR_HARD_PITY = 80;
/** First pull where soft pity begins (1-based pulls-since-last-UR). */
export const UR_SOFT_PITY_START = 66;
/** Community estimate: +6% absolute per pull from soft-pity start. */
export const UR_SOFT_PITY_STEP = 0.06;
export const SSR_PITY = 10;

export const HK_TZ = "Asia/Hong_Kong";

export interface GachaEconomyConfig {
  version: 1;
  revision: number;
  updatedAt: string;
  /** How many free 10-pulls each user gets per Hong Kong calendar day. */
  dailyFreeTenPulls: number;
  /** 凑币 granted the first time a character appears in the Aresria world. */
  coinsPerPublish: number;
}

export const ECONOMY_DEFAULT: GachaEconomyConfig = {
  version: 1,
  revision: 0,
  updatedAt: new Date(0).toISOString(),
  dailyFreeTenPulls: DEFAULT_DAILY_FREE_TEN_PULLS,
  coinsPerPublish: DEFAULT_COINS_PER_PUBLISH,
};

export interface CharacterPoolPity {
  /** Pulls since last UR (0 right after a UR). Next pull uses ur+1. */
  ur: number;
  /** Pulls since last SSR-or-UR (0 right after SSR+). Force SSR+ when reaching 10. */
  ssr: number;
}

export interface UserGachaState {
  version: 1;
  revision: number;
  updatedAt: string;
  coins: number;
  /** Remaining free 10-pulls for freeTenPullsDate (HK). */
  freeTenPullsRemaining: number;
  /** Hong Kong calendar date YYYY-MM-DD the free counter applies to. */
  freeTenPullsDate: string;
  characterPity: CharacterPoolPity;
  /** Character ids that already granted (or were grandfathered for) publish reward. */
  rewardedCharacterIds: string[];
  /**
   * When false, the next sync marks every character already in Aresria as rewarded
   * without paying, so existing cards are not a windfall.
   */
  publishInitialized: boolean;
}

export function emptyCharacterPity(): CharacterPoolPity {
  return { ur: 0, ssr: 0 };
}

export function emptyUserGachaState(now = new Date()): UserGachaState {
  return {
    version: 1,
    revision: 0,
    updatedAt: now.toISOString(),
    coins: 0,
    freeTenPullsRemaining: DEFAULT_DAILY_FREE_TEN_PULLS,
    freeTenPullsDate: hongKongDateKey(now),
    characterPity: emptyCharacterPity(),
    rewardedCharacterIds: [],
    publishInitialized: false,
  };
}

export function hongKongDateKey(d: Date = new Date()): string {
  // en-CA → YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: HK_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function intNonNeg(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.trunc(n);
}

export function normalizeEconomyConfig(raw: unknown): GachaEconomyConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    version: 1,
    revision: intNonNeg(r.revision, 0),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date(0).toISOString(),
    dailyFreeTenPulls: intNonNeg(r.dailyFreeTenPulls, DEFAULT_DAILY_FREE_TEN_PULLS),
    coinsPerPublish: intNonNeg(r.coinsPerPublish, DEFAULT_COINS_PER_PUBLISH),
  };
}

export function normalizeUserGachaState(raw: unknown): UserGachaState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pity = (r.characterPity && typeof r.characterPity === "object"
    ? r.characterPity
    : {}) as Record<string, unknown>;
  const ids = Array.isArray(r.rewardedCharacterIds)
    ? [...new Set(r.rewardedCharacterIds.map((x) => String(x)).filter(Boolean))]
    : [];
  return {
    version: 1,
    revision: intNonNeg(r.revision, 0),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date(0).toISOString(),
    coins: intNonNeg(r.coins, 0),
    freeTenPullsRemaining: intNonNeg(r.freeTenPullsRemaining, 0),
    freeTenPullsDate:
      typeof r.freeTenPullsDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.freeTenPullsDate)
        ? r.freeTenPullsDate
        : hongKongDateKey(new Date(0)),
    characterPity: {
      ur: intNonNeg(pity.ur, 0),
      ssr: intNonNeg(pity.ssr, 0),
    },
    rewardedCharacterIds: ids,
    publishInitialized: r.publishInitialized === true,
  };
}

/**
 * Apply Hong Kong daily reset for free 10-pulls. Unused free pulls do not carry over.
 */
export function refreshDailyFreePulls(
  state: UserGachaState,
  config: GachaEconomyConfig,
  now = new Date()
): UserGachaState {
  const today = hongKongDateKey(now);
  if (state.freeTenPullsDate === today) return state;
  return {
    ...state,
    freeTenPullsDate: today,
    freeTenPullsRemaining: config.dailyFreeTenPulls,
  };
}

/** Soft/hard pity UR rate for the upcoming pull (pity.ur = pulls since last UR). */
export function urRateForPity(pullsSinceLastUr: number): number {
  const n = pullsSinceLastUr + 1; // 1-based index of this pull in the dry streak
  if (n >= UR_HARD_PITY) return 1;
  if (n >= UR_SOFT_PITY_START) {
    return Math.min(1, UR_BASE_RATE + UR_SOFT_PITY_STEP * (n - (UR_SOFT_PITY_START - 1)));
  }
  return UR_BASE_RATE;
}

/**
 * Soft pity check: pull 66 with pullsSinceLastUr=65 → 0.008 + 0.06*1 = 0.068.
 * Formula uses (n - 65) = (n - (SOFT_START - 1)).
 */
export function urSoftPityRate(pullNumber1Based: number): number {
  if (pullNumber1Based >= UR_HARD_PITY) return 1;
  if (pullNumber1Based < UR_SOFT_PITY_START) return UR_BASE_RATE;
  return Math.min(
    1,
    UR_BASE_RATE + UR_SOFT_PITY_STEP * (pullNumber1Based - (UR_SOFT_PITY_START - 1))
  );
}

export type RarityRoll = {
  rarity: GachaRarity;
  pity: CharacterPoolPity;
  forcedUr: boolean;
  forcedSsr: boolean;
};

/**
 * Roll one rarity for the character pool, then update pity.
 * lowerWeights must be probabilities for N/R/SR that sum to ~1.
 */
export function rollCharacterRarity(
  rng: () => number,
  pity: CharacterPoolPity,
  lowerWeights: Record<"N" | "R" | "SR", number>
): RarityRoll {
  const nextUr = pity.ur + 1;
  const nextSsr = pity.ssr + 1;
  const urRate = urRateForPity(pity.ur);
  const r1 = rng();

  if (r1 < urRate) {
    return {
      rarity: "UR",
      pity: { ur: 0, ssr: 0 },
      forcedUr: nextUr >= UR_HARD_PITY,
      forcedSsr: false,
    };
  }

  const forceSsr = nextSsr >= SSR_PITY;
  const r2 = rng();
  if (forceSsr || r2 < SSR_BASE_RATE) {
    return {
      rarity: "SSR",
      pity: { ur: nextUr, ssr: 0 },
      forcedUr: false,
      forcedSsr: forceSsr,
    };
  }

  // Lower tier: N / R / SR
  const nW = Math.max(0, lowerWeights.N || 0);
  const rW = Math.max(0, lowerWeights.R || 0);
  const sW = Math.max(0, lowerWeights.SR || 0);
  const sum = nW + rW + sW;
  let rarity: GachaRarity = "N";
  if (sum <= 0) {
    const pick = Math.floor(rng() * 3);
    rarity = pick === 0 ? "N" : pick === 1 ? "R" : "SR";
  } else {
    let x = rng() * sum;
    if (x < nW) rarity = "N";
    else if (x < nW + rW) rarity = "R";
    else rarity = "SR";
  }

  return {
    rarity,
    pity: { ur: nextUr, ssr: nextSsr },
    forcedUr: false,
    forcedSsr: false,
  };
}

export type ChargePlan =
  | {
      ok: true;
      useFreeTenPull: boolean;
      coinCost: number;
      next: UserGachaState;
    }
  | { ok: false; error: string };

/**
 * Plan a charge without writing. Free 10-pull only applies to count=10 and is
 * consumed whole (never split into singles). Coins: 1 per pull.
 */
export function planPullCharge(
  state: UserGachaState,
  config: GachaEconomyConfig,
  count: GachaPullCount,
  now = new Date()
): ChargePlan {
  const refreshed = refreshDailyFreePulls(state, config, now);
  if (count === 10 && refreshed.freeTenPullsRemaining > 0) {
    return {
      ok: true,
      useFreeTenPull: true,
      coinCost: 0,
      next: {
        ...refreshed,
        freeTenPullsRemaining: refreshed.freeTenPullsRemaining - 1,
      },
    };
  }
  const coinCost = count * COINS_PER_PULL;
  if (refreshed.coins < coinCost) {
    if (count === 10) {
      return {
        ok: false,
        error:
          "凑币不足（需要 " +
          coinCost +
          "，当前 " +
          refreshed.coins +
          "），且今日免费十连已用完",
      };
    }
    return {
      ok: false,
      error: "凑币不足（需要 " + coinCost + "，当前 " + refreshed.coins + "）",
    };
  }
  return {
    ok: true,
    useFreeTenPull: false,
    coinCost,
    next: {
      ...refreshed,
      coins: refreshed.coins - coinCost,
    },
  };
}

export type EconomyValidation =
  | { ok: true; config: GachaEconomyConfig }
  | { ok: false; errors: string[] };

export function validateEconomyEdit(raw: unknown): EconomyValidation {
  const errors: string[] = [];
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const daily = Number(r.dailyFreeTenPulls);
  const coins = Number(r.coinsPerPublish);
  if (!Number.isInteger(daily) || daily < 0) {
    errors.push("每日免费十连次数必须是 0 或正整数");
  }
  if (!Number.isInteger(coins) || coins < 0) {
    errors.push("发布角色获得的凑币必须是 0 或正整数");
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    config: normalizeEconomyConfig({
      ...r,
      dailyFreeTenPulls: daily,
      coinsPerPublish: coins,
    }),
  };
}

export function isAresriaWorldName(world: string | undefined | null): boolean {
  return matchesGachaCharacterWorld(world, "Aresria");
}

/** True when character.world equals this worldline's characterWorld string. */
export function matchesGachaCharacterWorld(
  world: string | undefined | null,
  characterWorld: string
): boolean {
  return String(world || "").trim() === String(characterWorld || "").trim();
}

/** Image fields of a character card that count for the publish-reward image check. */
export interface PublishRewardImageSource {
  avatar?: string | null;
  gallery?: { url?: string | null; thumbUrl?: string | null }[] | null;
}

/**
 * A stored image reference: http(s) URL, app upload path (/uploads/...), or an
 * inline data:image URL. Empty strings, plain text, and placeholder-only values
 * (e.g. placeholder image services) do not count.
 */
export function isRealCharacterImageRef(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (!v) return false;
  const isRef =
    /^https?:\/\/[^\s/]+/i.test(v) ||
    /^\/uploads\/[^\s]+/i.test(v) ||
    /^data:image\/[a-z0-9.+-]+[;,]/i.test(v);
  if (!isRef) return false;
  if (/placeholder|placehold\.(co|it)|dummyimage|no[-_ ]?avatar|default[-_ ]?avatar/i.test(v)) {
    return false;
  }
  return true;
}

/**
 * True when the character has an image: a real `avatar`, or a gallery entry with a
 * real `url` / `thumbUrl`. Same fields the gacha uses for a card's picture.
 */
export function characterHasPublishImage(c: PublishRewardImageSource | null | undefined): boolean {
  if (!c) return false;
  if (isRealCharacterImageRef(c.avatar)) return true;
  const gallery = Array.isArray(c.gallery) ? c.gallery : [];
  return gallery.some((g) => g && (isRealCharacterImageRef(g.url) || isRealCharacterImageRef(g.thumbUrl)));
}

/**
 * Detect first-time appearances in a gacha characterWorld and award coins.
 * On first init: mark existing matching characters as already rewarded (no pay).
 * Later: each new character id in that world pays coinsPerPublish once.
 * Edits do not re-pay.
 * Image rule: a character with no image is not paid and is NOT recorded as
 * rewarded, so adding an image later (while still in that world) pays once.
 * Isekai copies are recorded without paying regardless of image. Returns updated state + how many coins were granted this call.
 */
export function applyPublishRewards(
  state: UserGachaState,
  config: GachaEconomyConfig,
  characters: ({ id: string; world?: string } & PublishRewardImageSource)[],
  now = new Date(),
  characterWorld = "Aresria",
  /**
   * Ids recorded as rewarded without paying (异世界转生 copies: same template,
   * not a new publication). Applied on init and on later syncs.
   */
  exemptIds: string[] = []
): { state: UserGachaState; granted: number; newlyRewardedIds: string[] } {
  const rewarded = new Set(state.rewardedCharacterIds);
  let granted = 0;
  const newlyRewardedIds: string[] = [];
  const match = (w: string | undefined) => matchesGachaCharacterWorld(w, characterWorld);
  const exempt = new Set(exemptIds);

  if (!state.publishInitialized) {
    for (const c of characters) {
      if (!c?.id) continue;
      if (match(c.world)) rewarded.add(c.id);
    }
    return {
      state: {
        ...state,
        publishInitialized: true,
        rewardedCharacterIds: [...rewarded],
        updatedAt: now.toISOString(),
      },
      granted: 0,
      newlyRewardedIds: [],
    };
  }

  for (const c of characters) {
    if (!c?.id) continue;
    if (exempt.has(c.id)) {
      rewarded.add(c.id);
      continue;
    }
    if (!match(c.world)) continue;
    if (rewarded.has(c.id)) continue;
    // No image yet: do not pay and do not record, so a later image can still pay once.
    if (!characterHasPublishImage(c)) continue;
    rewarded.add(c.id);
    newlyRewardedIds.push(c.id);
    granted += config.coinsPerPublish;
  }

  if (!newlyRewardedIds.length) {
    const exemptAdded = rewarded.size !== state.rewardedCharacterIds.length;
    return {
      state: exemptAdded
        ? { ...state, rewardedCharacterIds: [...rewarded], updatedAt: now.toISOString() }
        : state,
      granted: 0,
      newlyRewardedIds: [],
    };
  }

  return {
    state: {
      ...state,
      coins: state.coins + granted,
      rewardedCharacterIds: [...rewarded],
      updatedAt: now.toISOString(),
    },
    granted,
    newlyRewardedIds,
  };
}

/** Public wallet snapshot for the gacha UI. */
export function walletPublicView(
  state: UserGachaState,
  config: GachaEconomyConfig,
  now = new Date()
): {
  coins: number;
  freeTenPullsRemaining: number;
  dailyFreeTenPulls: number;
  coinsPerPublish: number;
  freeTenPullsDate: string;
  characterPity: CharacterPoolPity;
  coinName: string;
  coinsPerPull: number;
  coinsPerTenPull: number;
} {
  const refreshed = refreshDailyFreePulls(state, config, now);
  return {
    coins: refreshed.coins,
    freeTenPullsRemaining: refreshed.freeTenPullsRemaining,
    dailyFreeTenPulls: config.dailyFreeTenPulls,
    coinsPerPublish: config.coinsPerPublish,
    freeTenPullsDate: refreshed.freeTenPullsDate,
    characterPity: { ...refreshed.characterPity },
    coinName: GACHA_COIN_NAME,
    coinsPerPull: COINS_PER_PULL,
    coinsPerTenPull: COINS_PER_TEN_PULL,
  };
}
