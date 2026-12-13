import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_GACHA_DEFAULT,
  adminUnlimitedApplies,
  normalizeAdminGachaSettings,
  planAdminUnlimitedPull,
  validateAdminGachaEdit,
} from "./aresriaAdminGacha";
import {
  ECONOMY_DEFAULT,
  emptyUserGachaState,
  hongKongDateKey,
  planPullCharge,
} from "./aresriaGachaEconomy";
import { resolveGachaStorageScope } from "./aresriaStorageScope";

test("admin unlimited switch defaults OFF and only a real true enables it", () => {
  assert.equal(ADMIN_GACHA_DEFAULT.adminUnlimitedGacha, false);
  assert.equal(normalizeAdminGachaSettings(null).adminUnlimitedGacha, false);
  assert.equal(normalizeAdminGachaSettings({}).adminUnlimitedGacha, false);
  assert.equal(normalizeAdminGachaSettings({ adminUnlimitedGacha: "true" }).adminUnlimitedGacha, false);
  assert.equal(normalizeAdminGachaSettings({ adminUnlimitedGacha: 1 }).adminUnlimitedGacha, false);
  assert.equal(normalizeAdminGachaSettings({ adminUnlimitedGacha: true }).adminUnlimitedGacha, true);
});

test("admin switch edit validation requires a boolean", () => {
  assert.equal(validateAdminGachaEdit({ adminUnlimitedGacha: true }).ok, true);
  assert.equal(validateAdminGachaEdit({ adminUnlimitedGacha: false }).ok, true);
  assert.equal(validateAdminGachaEdit({}).ok, false);
  assert.equal(validateAdminGachaEdit({ adminUnlimitedGacha: "on" }).ok, false);
});

test("unlimited applies only to an admin while the switch is on", () => {
  assert.equal(adminUnlimitedApplies(true, { adminUnlimitedGacha: true }), true);
  assert.equal(adminUnlimitedApplies(true, { adminUnlimitedGacha: false }), false);
  // Regular user: switch on changes nothing.
  assert.equal(adminUnlimitedApplies(false, { adminUnlimitedGacha: true }), false);
  assert.equal(adminUnlimitedApplies(true, null), false);
});

test("admin unlimited pull never consumes free ten-pulls or coins and never fails", () => {
  const now = new Date("2026-12-13T04:00:00Z");
  const state = {
    ...emptyUserGachaState(now),
    coins: 0,
    freeTenPullsRemaining: 0,
    freeTenPullsDate: hongKongDateKey(now),
  };
  // Normal rule would refuse a broke user with no free ten-pull left.
  assert.equal(planPullCharge(state, ECONOMY_DEFAULT, 10, now).ok, false);
  assert.equal(planPullCharge(state, ECONOMY_DEFAULT, 1, now).ok, false);

  for (const count of [1, 10] as const) {
    void count;
    const plan = planAdminUnlimitedPull(state, ECONOMY_DEFAULT, now);
    assert.equal(plan.ok, true);
    assert.equal(plan.useFreeTenPull, false);
    assert.equal(plan.coinCost, 0);
    assert.equal(plan.next.coins, 0);
    assert.equal(plan.next.freeTenPullsRemaining, 0);
  }

  const rich = { ...state, coins: 50, freeTenPullsRemaining: 1 };
  const plan = planAdminUnlimitedPull(rich, ECONOMY_DEFAULT, now);
  assert.equal(plan.next.coins, 50);
  assert.equal(plan.next.freeTenPullsRemaining, 1);
  assert.deepEqual(plan.next.characterPity, rich.characterPity);
});

test("admin unlimited pull still applies the Hong Kong daily free-pull reset", () => {
  const now = new Date("2026-12-13T04:00:00Z");
  const state = {
    ...emptyUserGachaState(now),
    freeTenPullsRemaining: 0,
    freeTenPullsDate: "2026-12-01",
  };
  const plan = planAdminUnlimitedPull(state, ECONOMY_DEFAULT, now);
  assert.equal(plan.next.freeTenPullsDate, hongKongDateKey(now));
  assert.equal(plan.next.freeTenPullsRemaining, ECONOMY_DEFAULT.dailyFreeTenPulls);
});

test("regular users with the switch on are still charged by the normal rules", () => {
  const now = new Date("2026-12-13T04:00:00Z");
  const state = {
    ...emptyUserGachaState(now),
    coins: 3,
    freeTenPullsRemaining: 1,
    freeTenPullsDate: hongKongDateKey(now),
  };
  assert.equal(adminUnlimitedApplies(false, { adminUnlimitedGacha: true }), false);
  const ten = planPullCharge(state, ECONOMY_DEFAULT, 10, now);
  assert.ok(ten.ok && ten.useFreeTenPull && ten.next.freeTenPullsRemaining === 0);
  const single = planPullCharge({ ...state, freeTenPullsRemaining: 0 }, ECONOMY_DEFAULT, 1, now);
  assert.ok(single.ok && single.next.coins === 2);
  const broke = planPullCharge({ ...state, coins: 0 }, ECONOMY_DEFAULT, 1, now);
  assert.equal(broke.ok, false);
});

test("admin switch storage is per worldline", () => {
  const fantasy = resolveGachaStorageScope("aresria");
  const other = resolveGachaStorageScope("w-0007");
  assert.equal(fantasy.r2Prefix + "/admin-gacha.json", "aresria/admin-gacha.json");
  assert.equal(other.r2Prefix + "/admin-gacha.json", "gacha-worlds/w-0007/admin-gacha.json");
  assert.notEqual(fantasy.localDir, other.localDir);
});
