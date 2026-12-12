import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  drawGacha,
  highestRarity,
  isGachaPullCount,
  pickCharacterImage,
  rarityBandDescriptions,
  rarityForTotal,
  resolveGachaHref,
  rosterRowToGachaCard,
  GACHA_RARITY_BANDS,
  GACHA_REVEAL_FLASH,
  GACHA_RARITY_STYLE,
} from "./aresriaGacha";
import { normalizeRoster, applyClaim, type AresriaRoster } from "./aresriaRoster";

const seedRoster = (): AresriaRoster =>
  normalizeRoster(
    JSON.parse(readFileSync(path.join(process.cwd(), "aresria", "seed", "roster.json"), "utf8"))
  );

test("rarity bands: provisional cutoffs by 出身总分", () => {
  assert.equal(rarityForTotal(-6), "N");
  assert.equal(rarityForTotal(0), "N");
  assert.equal(rarityForTotal(2), "N");
  assert.equal(rarityForTotal(3), "R");
  assert.equal(rarityForTotal(6), "R");
  assert.equal(rarityForTotal(7), "SR");
  assert.equal(rarityForTotal(10), "SR");
  assert.equal(rarityForTotal(11), "SSR");
  assert.equal(rarityForTotal(15), "SSR");
  assert.equal(rarityForTotal(16), "UR");
  assert.equal(rarityForTotal(30), "UR");
  assert.equal(GACHA_RARITY_BANDS.length, 5);
  assert.ok(rarityBandDescriptions().every((d) => d.rule.includes("总分")));
});

test("pull count validation: only 1 or 10", () => {
  assert.equal(isGachaPullCount(1), true);
  assert.equal(isGachaPullCount(10), true);
  assert.equal(isGachaPullCount(2), false);
  assert.equal(isGachaPullCount(0), false);
  assert.equal(isGachaPullCount(11), false);
});

test("draw 1 from roster: one card tied to a slot, deterministic by seed", () => {
  const roster = seedRoster();
  const a = drawGacha(roster, 1, 4242);
  const b = drawGacha(roster, 1, 4242);
  assert.equal(a.ok, true);
  if (!a.ok || !b.ok) return;
  assert.equal(a.cards.length, 1);
  assert.deepEqual(a.cards, b.cards);
  const c = a.cards[0]!;
  assert.ok(c.slotId >= 1);
  assert.equal(c.total, c.raceScore + c.occupationScore + c.surnameScore);
  assert.equal(c.rarity, rarityForTotal(c.total));
  const row = roster.rows.find((r) => r.id === c.slotId);
  assert.ok(row);
  assert.equal(c.race, row!.race);
  assert.equal(c.occupation, row!.occupation);
  assert.equal(c.surname, row!.surname);
  assert.equal(c.imageUrl, null);
  assert.equal(c.href, null);
});

test("draw 10 from roster: ten cards, same seed is deterministic", () => {
  const roster = seedRoster();
  const a = drawGacha(roster, 10, 99);
  const b = drawGacha(roster, 10, 99);
  assert.equal(a.ok, true);
  if (!a.ok || !b.ok) return;
  assert.equal(a.cards.length, 10);
  assert.deepEqual(a.cards, b.cards);
  assert.equal(a.count, 10);
  for (const c of a.cards) {
    assert.equal(c.total, c.raceScore + c.occupationScore + c.surnameScore);
    assert.equal(c.rarity, rarityForTotal(c.total));
    assert.ok(roster.rows.some((r) => r.id === c.slotId));
  }
});

test("draw does not invent invalid pull counts via cast", () => {
  const bad = drawGacha(seedRoster(), 5 as 1, 1);
  assert.equal(bad.ok, false);
  if (bad.ok) return;
  assert.match(bad.error, /1 或 10/);
});

test("empty roster fails", () => {
  const empty = normalizeRoster({ rows: [], world: "Aresria" });
  const r = drawGacha(empty, 1, 1);
  assert.equal(r.ok, false);
});

test("claimed row maps character fields; pickCharacterImage and href privacy", () => {
  let roster = seedRoster();
  const id = roster.rows[0]!.id;
  const claimed = applyClaim(roster, id, {
    authorId: "author-1",
    authorName: "作者甲",
    characterId: "char-1",
    characterName: "测试卡",
  });
  assert.ok(claimed.ok);
  if (!claimed.ok) return;
  roster = claimed.roster;
  const card = rosterRowToGachaCard(roster.rows.find((r) => r.id === id)!);
  assert.equal(card.characterId, "char-1");
  assert.equal(card.authorId, "author-1");
  assert.equal(card.character, "测试卡");

  assert.equal(pickCharacterImage({ avatar: " https://img/a.png " }), "https://img/a.png");
  assert.equal(
    pickCharacterImage({ avatar: "", gallery: [{ url: "https://g/1.png", thumbUrl: "https://g/1-t.png" }] }),
    "https://g/1-t.png"
  );
  assert.equal(pickCharacterImage({ avatar: "", gallery: [] }), null);

  assert.equal(
    resolveGachaHref({
      viewerId: "author-1",
      authorId: "author-1",
      characterId: "char-1",
      shareId: null,
    }),
    "/character/char-1"
  );
  assert.equal(
    resolveGachaHref({
      viewerId: "other",
      authorId: "author-1",
      characterId: "char-1",
      shareId: "share-9",
    }),
    "/shared/share-9/character/char-1"
  );
  assert.equal(
    resolveGachaHref({
      viewerId: "other",
      authorId: "author-1",
      characterId: "char-1",
      shareId: null,
    }),
    null
  );
});

test("highest rarity and standard gacha color language", () => {
  assert.equal(highestRarity([{ rarity: "N" }, { rarity: "R" }, { rarity: "SR" }]), "SR");
  assert.equal(highestRarity([{ rarity: "SSR" }, { rarity: "UR" }]), "UR");
  assert.equal(highestRarity([{ rarity: "N" }]), "N");
  assert.ok(GACHA_RARITY_STYLE.N.colorName.includes("灰"));
  assert.equal(GACHA_RARITY_STYLE.R.colorName, "蓝");
  assert.equal(GACHA_RARITY_STYLE.SR.colorName, "紫");
  assert.equal(GACHA_RARITY_STYLE.SSR.colorName, "金");
  assert.equal(GACHA_RARITY_STYLE.UR.colorName, "彩虹");
  assert.match(GACHA_REVEAL_FLASH.N, /neutral/);
  assert.match(GACHA_REVEAL_FLASH.R, /blue/);
  assert.match(GACHA_REVEAL_FLASH.SR, /purple/);
  assert.match(GACHA_REVEAL_FLASH.SSR, /amber|yellow/);
  assert.match(GACHA_REVEAL_FLASH.UR, /fuchsia|cyan|red/);
});
