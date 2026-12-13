import { test } from "node:test";
import assert from "node:assert/strict";
import {
  UR_BASE_RATE,
  UR_HARD_PITY,
  SSR_PITY,
  applyPublishRewards,
  emptyUserGachaState,
  hongKongDateKey,
  normalizeEconomyConfig,
  planPullCharge,
  refreshDailyFreePulls,
  rollCharacterRarity,
  urRateForPity,
  urSoftPityRate,
  characterHasPublishImage,
  validateEconomyEdit,
  walletPublicView,
} from "./aresriaGachaEconomy";

test("UR soft pity community ramp", () => {
  assert.equal(urSoftPityRate(1), UR_BASE_RATE);
  assert.equal(urSoftPityRate(65), UR_BASE_RATE);
  assert.ok(Math.abs(urSoftPityRate(66) - 0.068) < 1e-12);
  assert.ok(Math.abs(urSoftPityRate(70) - 0.308) < 1e-12);
  assert.ok(Math.abs(urSoftPityRate(75) - 0.608) < 1e-12);
  assert.ok(Math.abs(urSoftPityRate(79) - 0.848) < 1e-12);
  assert.equal(urSoftPityRate(80), 1);
  assert.ok(Math.abs(urRateForPity(65) - 0.068) < 1e-12);
  assert.equal(urRateForPity(79), 1);
});

test("rollCharacterRarity hard pity and 10-pull SSR guarantee", () => {
  const lower = { N: 0.5, R: 0.3, SR: 0.2 };
  const never = () => 0.999;
  let pity = { ur: UR_HARD_PITY - 1, ssr: 0 };
  const hard = rollCharacterRarity(never, pity, lower);
  assert.equal(hard.rarity, "UR");
  assert.equal(hard.forcedUr, true);
  assert.deepEqual(hard.pity, { ur: 0, ssr: 0 });

  pity = { ur: 0, ssr: SSR_PITY - 1 };
  const forced = rollCharacterRarity(never, pity, lower);
  assert.equal(forced.rarity, "SSR");
  assert.equal(forced.forcedSsr, true);
  assert.equal(forced.pity.ssr, 0);
  assert.equal(forced.pity.ur, 1);
});

test("planPullCharge: free ten before coins; singles never use free", () => {
  const cfg = normalizeEconomyConfig({ dailyFreeTenPulls: 1, coinsPerPublish: 100 });
  const today = hongKongDateKey(new Date("2026-12-13T04:00:00+08:00"));
  let state = emptyUserGachaState(new Date("2026-12-13T04:00:00+08:00"));
  state = { ...state, coins: 5, freeTenPullsRemaining: 1, freeTenPullsDate: today };

  const ten = planPullCharge(state, cfg, 10, new Date("2026-12-13T04:00:00+08:00"));
  assert.equal(ten.ok, true);
  if (!ten.ok) return;
  assert.equal(ten.useFreeTenPull, true);
  assert.equal(ten.coinCost, 0);
  assert.equal(ten.next.freeTenPullsRemaining, 0);
  assert.equal(ten.next.coins, 5);

  const single = planPullCharge(state, cfg, 1, new Date("2026-12-13T04:00:00+08:00"));
  assert.equal(single.ok, true);
  if (!single.ok) return;
  assert.equal(single.useFreeTenPull, false);
  assert.equal(single.coinCost, 1);
  assert.equal(single.next.coins, 4);
  assert.equal(single.next.freeTenPullsRemaining, 1);

  const broke = planPullCharge(
    { ...state, coins: 0, freeTenPullsRemaining: 0 },
    cfg,
    10,
    new Date("2026-12-13T04:00:00+08:00")
  );
  assert.equal(broke.ok, false);
});

test("daily free pulls reset at Hong Kong midnight and do not carry over", () => {
  const cfg = normalizeEconomyConfig({ dailyFreeTenPulls: 2, coinsPerPublish: 100 });
  const state = {
    ...emptyUserGachaState(),
    freeTenPullsDate: "2026-12-12",
    freeTenPullsRemaining: 0,
  };
  const next = refreshDailyFreePulls(state, cfg, new Date("2026-12-13T00:30:00+08:00"));
  assert.equal(next.freeTenPullsDate, "2026-12-13");
  assert.equal(next.freeTenPullsRemaining, 2);
});

test("publish rewards: grandfather existing, pay once per new id", () => {
  const cfg = normalizeEconomyConfig({ coinsPerPublish: 100, dailyFreeTenPulls: 1 });
  let state = emptyUserGachaState();
  assert.equal(state.publishInitialized, false);
  const init = applyPublishRewards(state, cfg, [
    { id: "old-1", world: "Aresria" },
    { id: "other", world: "Elsewhere" },
  ]);
  assert.equal(init.granted, 0);
  assert.equal(init.state.publishInitialized, true);
  assert.ok(init.state.rewardedCharacterIds.includes("old-1"));
  assert.ok(!init.state.rewardedCharacterIds.includes("other"));
  state = init.state;

  const pay = applyPublishRewards(state, cfg, [
    { id: "old-1", world: "Aresria" },
    { id: "new-2", avatar: "https://cdn.example/x.png", world: "Aresria" },
    { id: "new-2", avatar: "https://cdn.example/x.png", world: "Aresria" },
  ]);
  assert.equal(pay.granted, 100);
  assert.deepEqual(pay.newlyRewardedIds, ["new-2"]);
  assert.equal(pay.state.coins, 100);

  const again = applyPublishRewards(pay.state, cfg, [{ id: "new-2", avatar: "https://cdn.example/x.png", world: "Aresria" }]);
  assert.equal(again.granted, 0);
  assert.equal(again.state.coins, 100);
});

test("economy admin validation rejects negatives", () => {
  const bad = validateEconomyEdit({ dailyFreeTenPulls: -1, coinsPerPublish: 10 });
  assert.equal(bad.ok, false);
  const bad2 = validateEconomyEdit({ dailyFreeTenPulls: 1, coinsPerPublish: 1.5 });
  assert.equal(bad2.ok, false);
  const good = validateEconomyEdit({ dailyFreeTenPulls: 0, coinsPerPublish: 0 });
  assert.equal(good.ok, true);
});

test("walletPublicView refreshes free pulls for display", () => {
  const cfg = normalizeEconomyConfig({ dailyFreeTenPulls: 3, coinsPerPublish: 50 });
  const state = {
    ...emptyUserGachaState(),
    freeTenPullsDate: "2000-01-01",
    freeTenPullsRemaining: 0,
    coins: 12,
  };
  const view = walletPublicView(state, cfg, new Date("2026-12-13T12:00:00+08:00"));
  assert.equal(view.freeTenPullsRemaining, 3);
  assert.equal(view.coins, 12);
  assert.equal(view.coinName, "凑币");
});

test("publish rewards are per worldline: each world pays only its own characters", () => {
  const cfg = normalizeEconomyConfig({ coinsPerPublish: 100, dailyFreeTenPulls: 1 });
  const chars = [
    { id: "a-old", world: "Aresria" },
    { id: "b-old", world: "星海" },
  ];
  // First sync of each world's wallet grandfathers characters already in that world.
  const fa = applyPublishRewards(emptyUserGachaState(), cfg, chars, new Date(), "Aresria");
  const fb = applyPublishRewards(emptyUserGachaState(), cfg, chars, new Date(), "星海");
  assert.equal(fa.granted, 0);
  assert.equal(fb.granted, 0);
  assert.deepEqual(fa.state.rewardedCharacterIds, ["a-old"]);
  assert.deepEqual(fb.state.rewardedCharacterIds, ["b-old"]);

  const later = [...chars, { id: "a-new", avatar: "https://cdn.example/x.png", world: "Aresria" }, { id: "b-new", avatar: "https://cdn.example/x.png", world: "星海" }];
  const pa = applyPublishRewards(fa.state, cfg, later, new Date(), "Aresria");
  const pb = applyPublishRewards(fb.state, cfg, later, new Date(), "星海");
  assert.equal(pa.granted, 100);
  assert.deepEqual(pa.newlyRewardedIds, ["a-new"]);
  assert.equal(pb.granted, 100);
  assert.deepEqual(pb.newlyRewardedIds, ["b-new"]);
  assert.equal(pa.state.coins, 100);
  assert.equal(pb.state.coins, 100);

  // Publishing again pays nothing more in either world.
  assert.equal(applyPublishRewards(pa.state, cfg, later, new Date(), "Aresria").granted, 0);
  assert.equal(applyPublishRewards(pb.state, cfg, later, new Date(), "星海").granted, 0);
});

test("publish rewards require an image: no image means no coins and not recorded", () => {
  const cfg = normalizeEconomyConfig({ coinsPerPublish: 100, dailyFreeTenPulls: 1 });
  const base = { ...emptyUserGachaState(), publishInitialized: true };
  const r = applyPublishRewards(base, cfg, [
    { id: "no-img", world: "Aresria" },
    { id: "empty-img", world: "Aresria", avatar: "   ", gallery: [] },
    {
      id: "placeholder",
      world: "Aresria",
      avatar: "https://via.placeholder.com/150",
      gallery: [{ url: "placeholder" }],
    },
    { id: "with-img", world: "Aresria", avatar: "/uploads/abc.png" },
  ]);
  assert.equal(r.granted, 100);
  assert.deepEqual(r.newlyRewardedIds, ["with-img"]);
  for (const id of ["no-img", "empty-img", "placeholder"]) {
    assert.ok(!r.state.rewardedCharacterIds.includes(id));
  }

  // Adding an image later, while still in the worldline's character world, pays once.
  const later = applyPublishRewards(r.state, cfg, [
    { id: "no-img", world: "Aresria", gallery: [{ url: "https://cdn.example/g.png" }] },
    { id: "empty-img", world: "Aresria", avatar: "https://cdn.example/a.png" },
    { id: "placeholder", world: "Elsewhere", avatar: "https://cdn.example/p.png" },
  ]);
  assert.equal(later.granted, 200);
  assert.deepEqual(later.newlyRewardedIds.sort(), ["empty-img", "no-img"]);
  assert.equal(later.state.coins, 300);

  // Already rewarded: never paid twice, even if the image changes or is removed.
  const again = applyPublishRewards(later.state, cfg, [
    { id: "no-img", world: "Aresria", avatar: "https://cdn.example/other.png" },
    { id: "with-img", world: "Aresria" },
  ]);
  assert.equal(again.granted, 0);
  assert.equal(again.state.coins, 300);

  // Image added after leaving the world does not pay until back in that world.
  const moved = applyPublishRewards(later.state, cfg, [
    { id: "placeholder", world: "星海", avatar: "https://cdn.example/p.png" },
  ]);
  assert.equal(moved.granted, 0);
  const back = applyPublishRewards(moved.state, cfg, [
    { id: "placeholder", world: "Aresria", avatar: "https://cdn.example/p.png" },
  ]);
  assert.equal(back.granted, 100);
});

test("characterHasPublishImage: avatar or gallery image counts; empty/placeholder do not", () => {
  assert.equal(characterHasPublishImage({}), false);
  assert.equal(characterHasPublishImage({ avatar: "", gallery: [] }), false);
  assert.equal(characterHasPublishImage({ avatar: "https://placehold.co/600x400" }), false);
  assert.equal(characterHasPublishImage({ avatar: "some text" }), false);
  assert.equal(characterHasPublishImage({ avatar: " https://cdn.example/a.png " }), true);
  assert.equal(characterHasPublishImage({ avatar: "data:image/png;base64,AAAA" }), true);
  assert.equal(
    characterHasPublishImage({ avatar: "", gallery: [{ url: "", thumbUrl: "/uploads/t.webp" }] }),
    true
  );
});
