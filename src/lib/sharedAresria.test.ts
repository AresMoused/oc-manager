import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCharacter, type Character } from "./types";
import {
  canEditSharedAresriaCard,
  collectWorldlineCardsFromUser,
  findPublishedWorldlineCharacter,
  isWorldlineCharacterWorldEntry,
  sharedWorldlineCharacterHref,
  sortSharedAresriaCards,
  summarizeWorldlines,
  worldlineCollectionPath,
} from "./sharedAresria";
import {
  FANTASY_CHARACTER_WORLD,
  FANTASY_WORLDLINE_ID,
  fantasyWorldline,
  type GachaWorldline,
} from "./aresriaWorldlines";

const now = "2026-12-13T00:00:00.000Z";

function card(id: string, world: string, name = id): Character {
  return {
    id,
    ...defaultCharacter(),
    name,
    world,
    race: "精灵",
    identity: "法师",
    avatar: "https://cdn.example/" + id + ".png",
    createdAt: now,
    updatedAt: now,
  };
}

function line(
  id: string,
  n: number,
  name: string,
  characterWorld: string
): GachaWorldline {
  return {
    id,
    name,
    worldNumber: n,
    characterWorld,
    protected: false,
    createdAt: now,
    updatedAt: now,
  };
}

test("entrance summarizes only active worldlines with collection paths", () => {
  const fantasy = fantasyWorldline(now);
  const sciFi = line("w-sci", 2000, "科幻世界线", "科幻世界线");
  const list = summarizeWorldlines([fantasy, sciFi]);
  assert.equal(list.length, 2);
  assert.equal(list[0]!.id, FANTASY_WORLDLINE_ID);
  assert.equal(list[0]!.characterWorld, FANTASY_CHARACTER_WORLD);
  assert.equal(list[0]!.path, worldlineCollectionPath(FANTASY_WORLDLINE_ID));
  assert.equal(list[1]!.characterWorld, "科幻世界线");
  assert.equal(list[1]!.worldNumberLabel, "2000");
});

test("aggregation is per characterWorld — no cross-worldline mixing", () => {
  const alice = { id: "u-alice", name: "Alice", avatarUrl: "https://a" };
  const bob = { id: "u-bob", name: "Bob", avatarUrl: "https://b" };
  const fantasy = { id: FANTASY_WORLDLINE_ID, characterWorld: "Aresria" };
  const sciFi = { id: "w-sci", characterWorld: "科幻世界线" };

  const aliceFantasy = collectWorldlineCardsFromUser(
    alice,
    [
      card("a1", "Aresria", "艾拉"),
      card("a2", "科幻世界线", "不该进奇幻"),
      card("a3", "私密", "私人"),
    ],
    "u-viewer",
    fantasy
  );
  const bobFantasy = collectWorldlineCardsFromUser(
    bob,
    [card("b1", "Aresria", "鲍勃"), card("b2", "科幻世界线")],
    "u-viewer",
    fantasy
  );
  const fantasyCards = sortSharedAresriaCards([
    ...aliceFantasy,
    ...bobFantasy,
  ]);
  assert.equal(fantasyCards.length, 2);
  assert.ok(fantasyCards.every((c) => c.characterWorld === "Aresria"));
  assert.ok(fantasyCards.every((c) => c.worldlineId === FANTASY_WORLDLINE_ID));
  assert.ok(!fantasyCards.some((c) => c.characterId === "a2"));

  const sciCards = collectWorldlineCardsFromUser(
    alice,
    [card("a1", "Aresria"), card("a2", "科幻世界线", "星舰")],
    "u-viewer",
    sciFi
  );
  assert.equal(sciCards.length, 1);
  assert.equal(sciCards[0]!.characterId, "a2");
  assert.equal(sciCards[0]!.worldlineId, "w-sci");
});

test("non-owner cannot edit; owner can; href is worldline-scoped", () => {
  assert.equal(canEditSharedAresriaCard("u1", "u2"), false);
  assert.equal(canEditSharedAresriaCard("u1", "u1"), true);
  assert.equal(
    sharedWorldlineCharacterHref("viewer", "author", "c1", "w-sci"),
    "/shared-aresria/w-sci/character/author/c1"
  );
  assert.equal(
    sharedWorldlineCharacterHref("author", "author", "c1", "w-sci"),
    "/character/c1"
  );
});

test("findPublishedWorldlineCharacter refuses wrong worldline and private worlds", () => {
  const list = [card("c1", "Aresria"), card("c2", "科幻世界线"), card("c3", "私密")];
  assert.equal(
    findPublishedWorldlineCharacter(list, "c1", "Aresria")?.id,
    "c1"
  );
  assert.equal(findPublishedWorldlineCharacter(list, "c2", "Aresria"), null);
  assert.equal(
    findPublishedWorldlineCharacter(list, "c2", "科幻世界线")?.id,
    "c2"
  );
  assert.equal(findPublishedWorldlineCharacter(list, "c3", "Aresria"), null);
  assert.equal(findPublishedWorldlineCharacter(list, "missing", "Aresria"), null);
});

test("home page hides personal worlds that duplicate worldline characterWorlds", () => {
  const lines = [
    fantasyWorldline(now),
    line("w-sci", 2000, "科幻世界线", "科幻世界线"),
  ];
  assert.equal(
    isWorldlineCharacterWorldEntry({ name: "Aresria" }, lines),
    true
  );
  assert.equal(
    isWorldlineCharacterWorldEntry({ name: "科幻世界线" }, lines),
    true
  );
  assert.equal(
    isWorldlineCharacterWorldEntry({ name: "我的私密世界" }, lines),
    false
  );
});
