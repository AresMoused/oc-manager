import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  claimedCharacterRows,
  drawCharacterPool,
  drawEventPool,
  drawImagePool,
  highestRarity,
  isGachaPoolId,
  isGachaPullCount,
  pickCharacterImage,
  previewCharacterPool,
  lowerTierWeightsFromLibrary,
  libraryRarityRates,
  previewEventPool,
  previewImagePool,
  rarityBandDescriptions,
  rarityForTotal,
  resolveGachaHref,
  rosterRowToGachaCard,
  GACHA_POOL_IDS,
  GACHA_RARITY_BANDS,
  GACHA_REVEAL_FLASH,
  GACHA_RARITY_STYLE,
} from "./aresriaGacha";
import {
  normalizeEventPool,
  isEventPoolOpen,
  eventPoolStatus,
  validateEventPoolEdit,
  claimedKeyFromIds,
  claimedKeyFromSlot,
} from "./aresriaEventPool";
import { normalizeRoster, applyClaim, type AresriaRoster, type AresriaLibrary } from "./aresriaRoster";

const seedRoster = (): AresriaRoster =>
  normalizeRoster(
    JSON.parse(readFileSync(path.join(process.cwd(), "aresria", "seed", "roster.json"), "utf8"))
  );

const lib = JSON.parse(
  readFileSync(path.join(process.cwd(), "aresria", "library", "aresria-library.json"), "utf8")
) as AresriaLibrary;

function claimFirst(n = 3): AresriaRoster {
  let roster = seedRoster();
  for (let i = 0; i < n; i++) {
    const id = roster.rows[i]!.id;
    const claimed = applyClaim(roster, id, {
      authorId: "author-" + (i + 1),
      authorName: "作者" + (i + 1),
      characterId: "char-" + (i + 1),
      characterName: "角色" + (i + 1),
    });
    assert.ok(claimed.ok);
    if (!claimed.ok) throw new Error("claim failed");
    roster = claimed.roster;
  }
  return roster;
}

test("rarity bands: provisional cutoffs by 出身总分", () => {
  assert.equal(rarityForTotal(-6), "N");
  assert.equal(rarityForTotal(2), "N");
  assert.equal(rarityForTotal(3), "R");
  assert.equal(rarityForTotal(6), "R");
  assert.equal(rarityForTotal(7), "SR");
  assert.equal(rarityForTotal(10), "SR");
  assert.equal(rarityForTotal(11), "SSR");
  assert.equal(rarityForTotal(15), "SSR");
  assert.equal(rarityForTotal(16), "UR");
  assert.equal(GACHA_RARITY_BANDS.length, 5);
  assert.ok(rarityBandDescriptions().every((d) => d.rule.includes("总分")));
});

test("pull count and pool id validation", () => {
  assert.equal(isGachaPullCount(1), true);
  assert.equal(isGachaPullCount(10), true);
  assert.equal(isGachaPullCount(2), false);
  assert.equal(isGachaPoolId("character"), true);
  assert.equal(isGachaPoolId("image"), true);
  assert.equal(isGachaPoolId("event"), true);
  assert.equal(isGachaPoolId("main"), false);
  assert.deepEqual([...GACHA_POOL_IDS], ["character", "image", "event"]);
});

test("character pool: new combinations from library, deterministic, no claim fields", () => {
  const a = drawCharacterPool(lib, 1, 4242);
  const b = drawCharacterPool(lib, 1, 4242);
  assert.equal(a.ok, true);
  if (!a.ok || !b.ok) return;
  assert.equal(a.pool, "character");
  assert.equal(a.cards.length, 1);
  assert.deepEqual(a.cards, b.cards);
  const c = a.cards[0]!;
  assert.equal(c.total, c.raceScore + c.occupationScore + c.surnameScore);
  assert.equal(c.rarity, rarityForTotal(c.total));
  assert.equal(c.status, "未认领");
  assert.equal(c.characterId, "");
  assert.equal(c.imageUrl, null);
  assert.equal(c.href, null);
  assert.equal(c.slotId, 0);
});

test("character pool 10-pull deterministic", () => {
  const a = drawCharacterPool(lib, 10, 99);
  const b = drawCharacterPool(lib, 10, 99);
  assert.equal(a.ok, true);
  if (!a.ok || !b.ok) return;
  assert.equal(a.cards.length, 10);
  assert.deepEqual(a.cards, b.cards);
});

test("image pool requires claimed cards; samples claimed only", () => {
  const empty = drawImagePool(seedRoster(), 1, 1);
  assert.equal(empty.ok, false);
  if (empty.ok) return;
  assert.match(empty.error, /已认领/);

  const roster = claimFirst(3);
  assert.equal(claimedCharacterRows(roster).length, 3);
  const a = drawImagePool(roster, 10, 7);
  const b = drawImagePool(roster, 10, 7);
  assert.equal(a.ok, true);
  if (!a.ok || !b.ok) return;
  assert.deepEqual(a.cards, b.cards);
  for (const c of a.cards) {
    assert.equal(c.pool, "image");
    assert.ok(c.characterId);
    assert.equal(c.status, "已认领");
    assert.ok(roster.rows.some((r) => r.id === c.slotId && r.characterId === c.characterId));
  }
});

test("event pool: closed before start / open after; weighted draw", () => {
  const roster = claimFirst(3);
  const future = normalizeEventPool({
    startAt: "2099-01-01T00:00:00.000Z",
    entries: [
      { slotId: roster.rows[0]!.id, characterId: "char-1", authorId: "author-1", weight: 1 },
      { slotId: roster.rows[1]!.id, characterId: "char-2", authorId: "author-2", weight: 9 },
    ],
  });
  assert.equal(isEventPoolOpen(future), false);
  const closed = drawEventPool(roster, future, 1, 1);
  assert.equal(closed.ok, false);

  const openCfg = normalizeEventPool({
    startAt: "2020-01-01T00:00:00.000Z",
    entries: future.entries,
  });
  assert.equal(eventPoolStatus(openCfg).open, true);
  const a = drawEventPool(roster, openCfg, 10, 123);
  assert.equal(a.ok, true);
  if (!a.ok) return;
  assert.equal(a.cards.length, 10);
  // weight 9 vs 1 → char-2 should dominate
  const n2 = a.cards.filter((c) => c.characterId === "char-2").length;
  assert.ok(n2 >= 5, "expected char-2 to appear often, got " + n2);
});

test("event validate: only claimed; weights > 0", () => {
  const roster = claimFirst(1);
  const keys = new Set<string>([
    claimedKeyFromIds("author-1", "char-1"),
    claimedKeyFromSlot(roster.rows[0]!.id),
  ]);
  const bad = validateEventPoolEdit(
    {
      startAt: "2020-01-01T00:00:00.000Z",
      entries: [{ characterId: "nope", authorId: "x", weight: 1, slotId: 999 }],
    },
    keys
  );
  assert.equal(bad.ok, false);

  const good = validateEventPoolEdit(
    {
      startAt: "2020-01-01T00:00:00.000Z",
      entries: [
        {
          characterId: "char-1",
          authorId: "author-1",
          weight: 2.5,
          slotId: roster.rows[0]!.id,
        },
      ],
    },
    keys
  );
  assert.equal(good.ok, true);
});

test("probability preview: character WW bases; image equal rates; event weights", () => {
  const cp = previewCharacterPool(lib);
  const ur = cp.rarityRates.find((x) => x.rarity === "UR")!;
  const ssr = cp.rarityRates.find((x) => x.rarity === "SSR")!;
  assert.ok(Math.abs(ur.rate - 0.008) < 1e-12);
  assert.ok(Math.abs(ssr.rate - 0.06) < 1e-12);
  assert.ok(ur.rule.includes("1.8"));
  assert.ok(ssr.rule.includes("12"));
  assert.ok(cp.pityRules.some((r) => r.includes("80")));
  assert.ok(cp.pityRules.some((r) => r.includes("社群")));
  const sumLower = cp.lowerTierSplit.reduce((a, x) => a + x.shareOfLower, 0);
  assert.ok(Math.abs(sumLower - 1) < 1e-9, String(sumLower));
  const sumAbs = cp.rarityRates.reduce((a, x) => a + x.rate, 0);
  assert.ok(Math.abs(sumAbs - 1) < 1e-9, String(sumAbs));
  const sumRace = cp.races.reduce((a, x) => a + x.rate, 0);
  assert.ok(Math.abs(sumRace - 1) < 1e-6, String(sumRace));
  assert.ok(cp.note.includes("稀有度"));

  const emptyImg = previewImagePool(seedRoster());
  assert.equal(emptyImg.open, false);

  const roster = claimFirst(2);
  const ip = previewImagePool(roster);
  assert.equal(ip.open, true);
  assert.equal(ip.characters.length, 2);
  assert.ok(ip.characters.every((c) => Math.abs(c.rate - 0.5) < 1e-9));

  const ep = previewEventPool(
    roster,
    normalizeEventPool({
      startAt: "2020-01-01T00:00:00.000Z",
      entries: [
        { slotId: roster.rows[0]!.id, characterId: "char-1", authorId: "author-1", weight: 1 },
        { slotId: roster.rows[1]!.id, characterId: "char-2", authorId: "author-2", weight: 3 },
      ],
    })
  );
  assert.equal(ep.open, true);
  assert.equal(ep.characters.length, 2);
  const r1 = ep.characters.find((c) => c.characterId === "char-1")!.rate;
  const r2 = ep.characters.find((c) => c.characterId === "char-2")!.rate;
  assert.ok(Math.abs(r1 - 0.25) < 1e-9);
  assert.ok(Math.abs(r2 - 0.75) < 1e-9);
});

test("claimed row maps; pickCharacterImage and href privacy", () => {
  const roster = claimFirst(1);
  const card = rosterRowToGachaCard(roster.rows[0]!, "image");
  assert.equal(card.characterId, "char-1");
  assert.equal(pickCharacterImage({ avatar: " https://img/a.png " }), "https://img/a.png");
  assert.equal(
    pickCharacterImage({ avatar: "", gallery: [{ url: "https://g/1.png", thumbUrl: "https://g/1-t.png" }] }),
    "https://g/1-t.png"
  );
  assert.equal(
    resolveGachaHref({ viewerId: "author-1", authorId: "author-1", characterId: "char-1", shareId: null }),
    "/character/char-1"
  );
  assert.equal(
    resolveGachaHref({ viewerId: "other", authorId: "author-1", characterId: "char-1", shareId: "share-9" }),
    "/shared/share-9/character/char-1"
  );
  assert.equal(
    resolveGachaHref({ viewerId: "other", authorId: "author-1", characterId: "char-1", shareId: null }),
    null
  );
  assert.equal(
    resolveGachaHref({
      viewerId: "other",
      authorId: "author-1",
      characterId: "char-1",
      shareId: null,
      sharedWorldlineId: "w-sci",
    }),
    "/shared-aresria/w-sci/character/author-1/char-1"
  );
  assert.equal(
    resolveGachaHref({
      viewerId: "other",
      authorId: "author-1",
      characterId: "char-1",
      shareId: null,
      sharedWorldlineId: "aresria",
    }),
    "/shared-aresria/aresria/character/author-1/char-1"
  );
});

test("highest rarity and standard gacha color language", () => {
  assert.equal(highestRarity([{ rarity: "N" }, { rarity: "SR" }]), "SR");
  assert.equal(highestRarity([{ rarity: "SSR" }, { rarity: "UR" }]), "UR");
  assert.ok(GACHA_RARITY_STYLE.N.colorName.includes("灰"));
  assert.equal(GACHA_RARITY_STYLE.UR.colorName, "彩虹");
  assert.match(GACHA_REVEAL_FLASH.SSR, /amber|yellow/);
});

test("character pool: pity hard-forces UR; 10-pull has SSR+ when dry", () => {
  const lower = lowerTierWeightsFromLibrary(lib);
  assert.ok(Math.abs(lower.N + lower.R + lower.SR - 1) < 1e-9);
  const libRates = libraryRarityRates(lib);
  assert.ok(libRates.N + libRates.R + libRates.SR > 0.5);

  const forced = drawCharacterPool(lib, 1, { seed: 1, pity: { ur: 79, ssr: 0 } });
  assert.equal(forced.ok, true);
  if (!forced.ok) return;
  assert.equal(forced.cards[0]!.rarity, "UR");
  assert.deepEqual(forced.characterPity, { ur: 0, ssr: 0 });

  const ten = drawCharacterPool(lib, 10, { seed: 42, pity: { ur: 0, ssr: 9 } });
  assert.equal(ten.ok, true);
  if (!ten.ok) return;
  assert.ok(["SSR", "UR"].includes(ten.cards[0]!.rarity));
  assert.ok(ten.characterPity);
});

