import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildGachaPullCharacter,
  decideGachaOpen,
  findCardForPull,
  gachaPullMarker,
  parseGachaOpenRequest,
} from "./aresriaGachaOpenCard";
import type { AresriaRoster } from "./aresriaRoster";
import { applyPublishRewards, normalizeEconomyConfig, normalizeUserGachaState } from "./aresriaGachaEconomy";

const roster = {
  rows: [
    { id: 1, status: "已认领", characterId: "c-own", authorId: "u1" },
    { id: 2, status: "已认领", characterId: "c-other", authorId: "u2" },
    { id: 3, status: "未认领", characterId: "", authorId: "" },
  ],
} as unknown as AresriaRoster;

function req(extra: Record<string, unknown>) {
  const p = parseGachaOpenRequest({ resultKey: "123:0", ...extra });
  if ("error" in p) throw new Error(p.error);
  return p;
}

test("character pool result creates a card", () => {
  const d = decideGachaOpen(req({ pool: "character", card: { race: "人类", occupation: "骑士", surname: "林" } }), "u1", roster);
  assert.equal(d.kind, "create");
});

test("image pool: own card editable, other user's card read-only", () => {
  const own = decideGachaOpen(req({ pool: "image", card: { slotId: 1, characterId: "c-own", authorId: "u1" } }), "u1", roster);
  assert.deepEqual(own, { kind: "own", characterId: "c-own" });
  const other = decideGachaOpen(req({ pool: "event", card: { slotId: 2, characterId: "c-other", authorId: "u2" } }), "u1", roster);
  assert.deepEqual(other, { kind: "other", ownerId: "u2", characterId: "c-other" });
});

test("image pool: rejects cards not matching the worldline roster", () => {
  const d = decideGachaOpen(req({ pool: "image", card: { slotId: 3, characterId: "c-x", authorId: "u2" } }), "u1", roster);
  assert.equal(d.kind, "error");
  const e = decideGachaOpen(req({ pool: "image", card: { slotId: 2, characterId: "c-forged", authorId: "u2" } }), "u1", roster);
  assert.equal(e.kind, "error");
});

test("result key validation", () => {
  assert.ok("error" in parseGachaOpenRequest({ pool: "character", resultKey: "../x" }));
  assert.ok("error" in parseGachaOpenRequest({ pool: "nope", resultKey: "1:0" }));
});

test("new card from pull: worldline world, origin prefilled, no image, no coins", () => {
  const marker = gachaPullMarker("wl2", "55:3");
  const card = buildGachaPullCharacter({
    id: "aresria-gacha-wl2-abc",
    req: req({ pool: "character", card: { race: "精灵", occupation: "法师", surname: "月", surnameEn: "Moon", total: 12, rarity: "SSR" } }),
    marker,
    authorName: "A",
    characterWorld: "月之世界",
    worldlineName: "月世界线",
  });
  assert.equal(card.world, "月之世界");
  assert.equal(card.race, "精灵");
  assert.equal(card.identity, "法师");
  assert.ok(card.id.startsWith("aresria-"));
  assert.equal(card.aresriaScore, undefined);
  assert.equal(findCardForPull([card], marker)?.id, card.id);
  assert.equal(findCardForPull([card], gachaPullMarker("wl2", "55:4")), undefined);

  const state = { ...normalizeUserGachaState({}), publishInitialized: true };
  const res = applyPublishRewards(state, normalizeEconomyConfig({}), [card], new Date(), "月之世界", []);
  assert.equal(res.granted, 0);
});
