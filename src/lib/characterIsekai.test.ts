import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCharacter, type Character } from "./types";
import {
  ISEKAI_CARD_ID_PREFIX,
  buildIsekaiCopy,
  isekaiExemptIds,
  isekaiTargetsFor,
  planIsekai,
  preserveServerIsekaiCopies,
} from "./characterIsekai";
import {
  applyPublishRewards,
  emptyUserGachaState,
  ECONOMY_DEFAULT,
} from "./aresriaGachaEconomy";
import { fantasyWorldline, type GachaWorldline } from "./aresriaWorldlines";

const now = "2026-12-13T00:00:00.000Z";

function other(id: string, n: number, name: string): GachaWorldline {
  return {
    id,
    name,
    worldNumber: n,
    characterWorld: name,
    protected: false,
    createdAt: now,
    updatedAt: now,
  };
}

function card(id: string, world: string, extra: Partial<Character> = {}): Character {
  return {
    id,
    ...defaultCharacter(),
    name: "测试角色",
    world,
    avatar: "https://cdn.example/a.png",
    gallery: [{ id: "g1", url: "https://cdn.example/g1.png", thumbUrl: "https://cdn.example/g1t.png" }],
    story: "背景故事",
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

const lines = [fantasyWorldline(now), other("w-2000", 2000, "科幻世界线")];

test("isekai copy: new id, target world, source unchanged, art references kept", () => {
  const src = card("c1", "Aresria");
  const before = JSON.stringify(src);
  const plan = planIsekai([src], lines, { characterId: "c1", targetWorldId: "w-2000" }, ISEKAI_CARD_ID_PREFIX + "x", now);
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.notEqual(plan.copy.id, src.id);
  assert.ok(plan.copy.id.startsWith(ISEKAI_CARD_ID_PREFIX));
  assert.equal(plan.copy.world, "科幻世界线");
  assert.equal(plan.copy.name, src.name);
  assert.equal(plan.copy.avatar, src.avatar);
  assert.deepEqual(plan.copy.gallery, src.gallery);
  assert.notEqual(plan.copy.gallery, src.gallery);
  assert.equal(plan.copy.isekaiCopy, true);
  assert.equal(plan.copy.isekaiFrom?.characterId, "c1");
  assert.equal(plan.copy.isekaiFrom?.worldlineId, "aresria");
  assert.equal(JSON.stringify(src), before);
});

test("isekai refuses the source's own worldline, unknown/deleted targets, unknown card", () => {
  const src = card("c1", "Aresria");
  const same = planIsekai([src], lines, { characterId: "c1", targetWorldId: "aresria" }, "isekai-1");
  assert.equal(same.ok, false);
  const gone = planIsekai([src], lines, { characterId: "c1", targetWorldId: "w-9999" }, "isekai-1");
  assert.equal(gone.ok, false);
  if (!gone.ok) assert.equal(gone.status, 404);
  const missing = planIsekai([src], lines, { characterId: "nope", targetWorldId: "w-2000" }, "isekai-1");
  assert.equal(missing.ok, false);
  assert.deepEqual(isekaiTargetsFor(lines, "Aresria").map((w) => w.id), ["w-2000"]);
  assert.deepEqual(isekaiTargetsFor(lines, "别的").map((w) => w.id), ["aresria", "w-2000"]);
});

test("isekai from a non-gacha world into fantasy sets world Aresria; claim score is detached", () => {
  const src = card("c2", "我的世界", {
    story: "Aresria 认领空位 #7。内容",
    aresriaScore: {
      version: 1,
      slotId: 7,
      original: { race: 1, occupation: 1, surname: 1 },
      current: { race: 1, occupation: 1, surname: 1 },
      assigned: { wealth: 0, fame: 0, level: 0 },
      updatedAt: now,
    },
  });
  const copy = buildIsekaiCopy(src, lines[0]!, "isekai-2", now);
  assert.equal(copy.world, "Aresria");
  assert.equal(copy.aresriaScore, undefined);
  assert.equal(/Aresria 认领空位 #(\d+)/.test(copy.story), false);
  assert.ok(src.aresriaScore);
});

test("stale client save keeps server isekai copies unless deleted on purpose", () => {
  const src = card("c1", "Aresria");
  const copy = buildIsekaiCopy(src, lines[1]!, "isekai-3", now);
  const kept = preserveServerIsekaiCopies([src], [src, copy], []);
  assert.deepEqual(kept.map((c) => c.id), ["c1", "isekai-3"]);
  const removed = preserveServerIsekaiCopies([src], [src, copy], ["isekai-3"]);
  assert.deepEqual(removed.map((c) => c.id), ["c1"]);
});

test("isekai copies do not grant 凑币, normal new cards still do", () => {
  const cfg = { ...ECONOMY_DEFAULT, coinsPerPublish: 100 };
  const base = { ...emptyUserGachaState(), publishInitialized: true };
  const src = card("c1", "Aresria");
  const copy = buildIsekaiCopy(src, lines[1]!, "isekai-4", now);
  const chars = [src, copy, card("c9", "科幻世界线")];
  const exempt = isekaiExemptIds(chars);
  assert.deepEqual(exempt, ["isekai-4"]);
  const r = applyPublishRewards(base, cfg, chars, new Date(), "科幻世界线", exempt);
  assert.equal(r.granted, 100);
  assert.deepEqual(r.newlyRewardedIds, ["c9"]);
  assert.ok(r.state.rewardedCharacterIds.includes("isekai-4"));
  // Only the copy is new: nothing granted, but the copy is recorded.
  const only = applyPublishRewards(base, cfg, [src, copy], new Date(), "科幻世界线", exempt);
  assert.equal(only.granted, 0);
  assert.ok(only.state.rewardedCharacterIds.includes("isekai-4"));
  // Source world wallet unaffected by the copy.
  const srcWallet = applyPublishRewards(
    { ...base, rewardedCharacterIds: ["c1"] },
    cfg,
    chars,
    new Date(),
    "Aresria",
    exempt
  );
  assert.equal(srcWallet.granted, 0);
});

test("isekai copy with an image still never gets 凑币, even after later saves", () => {
  const cfg = { ...ECONOMY_DEFAULT, coinsPerPublish: 100 };
  const base = { ...emptyUserGachaState(), publishInitialized: true };
  const src = card("c1", "Aresria");
  const copy = buildIsekaiCopy(src, lines[1]!, "isekai-img", now);
  assert.ok(copy.avatar);
  const exempt = isekaiExemptIds([src, copy]);
  const r = applyPublishRewards(base, cfg, [src, copy], new Date(), "科幻世界线", exempt);
  assert.equal(r.granted, 0);
  assert.ok(r.state.rewardedCharacterIds.includes("isekai-img"));
  const changed = { ...copy, avatar: "https://cdn.example/new.png" };
  const again = applyPublishRewards(r.state, cfg, [src, changed], new Date(), "科幻世界线", isekaiExemptIds([src, changed]));
  assert.equal(again.granted, 0);
  assert.equal(again.state.coins, 0);

  // Copy without an image is still recorded, so adding an image later pays nothing.
  const bare = { ...copy, id: "isekai-bare", avatar: "", gallery: [] };
  const b1 = applyPublishRewards(base, cfg, [src, bare], new Date(), "科幻世界线", isekaiExemptIds([src, bare]));
  assert.equal(b1.granted, 0);
  const imaged = { ...bare, avatar: "https://cdn.example/late.png" };
  const b2 = applyPublishRewards(b1.state, cfg, [src, imaged], new Date(), "科幻世界线", isekaiExemptIds([src, imaged]));
  assert.equal(b2.granted, 0);
});
