import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  ARESRIA_SEED,
  ARESRIA_WORLD,
  applyAdminEdit,
  applyClaim,
  computeTotal,
  findRosterRows,
  generateRosterFromLibrary,
  normalizeRoster,
  normalizeRow,
  type AresriaLibrary,
  type AresriaRoster,
} from "./aresriaRoster";

const seedPath = path.join(process.cwd(), "aresria", "seed", "roster.json");
const libraryPath = path.join(process.cwd(), "aresria", "library", "aresria-library.json");

test("committed seed roster: 100 rows, seed 20261213, from generate_roster.py", () => {
  const raw = JSON.parse(readFileSync(seedPath, "utf8"));
  const roster = normalizeRoster(raw);
  assert.equal(roster.world, ARESRIA_WORLD);
  assert.equal(roster.seed, ARESRIA_SEED);
  assert.equal(roster.count, 100);
  assert.equal(roster.rows.length, 100);
  assert.equal(raw.generatedBy, "generate_roster.py");
  assert.equal(roster.rows[0]!.id, 1);
  assert.equal(roster.rows[0]!.race, "人类");
  assert.equal(roster.rows[0]!.surname, "银帆");
  assert.equal(roster.rows[99]!.id, 100);
  for (const row of roster.rows) {
    assert.equal(row.total, computeTotal(row.raceScore, row.occupationScore, row.surnameScore));
    assert.equal(row.status, "未认领");
  }
});

test("generateRosterFromLibrary: count matches listSize and is deterministic", () => {
  const library = JSON.parse(readFileSync(libraryPath, "utf8")) as AresriaLibrary;
  const a = generateRosterFromLibrary(library, ARESRIA_SEED);
  const b = generateRosterFromLibrary(library, ARESRIA_SEED);
  assert.equal(a.count, 100);
  assert.equal(b.count, 100);
  assert.deepEqual(
    a.rows.map((r) => [r.race, r.occupation, r.surname, r.total]),
    b.rows.map((r) => [r.race, r.occupation, r.surname, r.total])
  );
  // Score weight counts sum to 100
  const weights = library.scoreWeights;
  const sum = Object.values(weights).reduce((x, y) => x + Number(y), 0);
  assert.equal(sum, 100);
});

test("claim exclusivity: second claim on same slot fails", () => {
  const roster = normalizeRoster({
    world: ARESRIA_WORLD,
    seed: ARESRIA_SEED,
    generatedBy: "test",
    rows: [
      normalizeRow({
        id: 1,
        race: "人类",
        raceScore: 0,
        occupation: "裁缝",
        occupationScore: 1,
        surname: "银帆",
        surnameScore: 4,
      }),
    ],
  });
  const first = applyClaim(roster, 1, {
    authorId: "u1",
    authorName: "Alice",
    characterId: "c1",
    characterName: "？·银帆",
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.row.status, "已认领");
  assert.equal(first.row.authorId, "u1");
  assert.equal(first.roster.revision, 1);

  const second = applyClaim(first.roster, 1, {
    authorId: "u2",
    authorName: "Bob",
    characterId: "c2",
    characterName: "？·银帆",
  });
  assert.equal(second.ok, false);
  if (second.ok) return;
  assert.equal(second.reason, "already_claimed");
});

test("admin edit updates only one entry and recomputes total", () => {
  const roster: AresriaRoster = normalizeRoster({
    world: ARESRIA_WORLD,
    seed: ARESRIA_SEED,
    rows: [
      normalizeRow({
        id: 1,
        race: "人类",
        raceScore: 0,
        occupation: "裁缝",
        occupationScore: 1,
        surname: "银帆",
        surnameScore: 4,
      }),
      normalizeRow({
        id: 2,
        race: "萨特",
        raceScore: 2,
        occupation: "抄写员",
        occupationScore: 3,
        surname: "煤灰",
        surnameScore: -1,
      }),
    ],
  });
  const untouched = { ...roster.rows[1]! };
  const edited = applyAdminEdit(roster, 1, {
    race: "矮人",
    raceScore: 1,
    occupationScore: 2,
    surnameScore: 0,
  });
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  assert.equal(edited.before.race, "人类");
  assert.equal(edited.after.race, "矮人");
  assert.equal(edited.after.total, 1 + 2 + 0);
  assert.equal(edited.roster.rows[1]!.race, untouched.race);
  assert.equal(edited.roster.rows[1]!.total, untouched.total);
  assert.equal(edited.roster.rows.length, 2);
});

test("admin release clears claim fields", () => {
  let roster = normalizeRoster({
    rows: [
      normalizeRow({
        id: 3,
        race: "人类",
        raceScore: 0,
        occupation: "园丁",
        occupationScore: 0,
        surname: "贝克",
        surnameScore: 0,
        status: "已认领",
        character: "？·贝克",
        characterId: "c3",
        author: "Carol",
        authorId: "u3",
        claimedAt: "2026-12-13T00:00:00.000Z",
      }),
    ],
  });
  const released = applyAdminEdit(roster, 3, { status: "未认领" });
  assert.equal(released.ok, true);
  if (!released.ok) return;
  assert.equal(released.after.status, "未认领");
  assert.equal(released.after.author, "");
  assert.equal(released.after.characterId, "");
});

test("findRosterRows by id / race / author", () => {
  const roster = normalizeRoster({
    rows: [
      normalizeRow({ id: 7, race: "天罚天界裔", occupation: "裁缝", surname: "煤灰", author: "Dana" }),
      normalizeRow({ id: 8, race: "人类", occupation: "酒馆侍者", surname: "长桥" }),
    ],
  });
  assert.equal(findRosterRows(roster, "7")[0]!.id, 7);
  assert.equal(findRosterRows(roster, "天罚")[0]!.id, 7);
  assert.equal(findRosterRows(roster, "Dana")[0]!.id, 7);
  assert.equal(findRosterRows(roster, "长桥")[0]!.id, 8);
});
