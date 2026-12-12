import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  appendGeneratedRows,
  generateAdditionalRows,
  nextSlotId,
  normalizeGenerateOptions,
} from "./aresriaGenerate";
import { applyClaim, normalizeRoster, type AresriaLibrary } from "./aresriaRoster";

const lib = JSON.parse(
  readFileSync(path.join(process.cwd(), "aresria", "library", "aresria-library.json"), "utf8")
) as AresriaLibrary;
const seedRoster = () =>
  normalizeRoster(JSON.parse(readFileSync(path.join(process.cwd(), "aresria", "seed", "roster.json"), "utf8")));

const cityNames = (rows: { name: string; cityResident?: boolean }[]) =>
  new Set(rows.filter((r) => r.cityResident !== false).map((r) => r.name));

test("unconstrained generation: count, determinism by seed, city residents only", () => {
  const a = generateAdditionalRows(lib, { count: 25, seed: 123 }, 101);
  const b = generateAdditionalRows(lib, { count: 25, seed: 123 }, 101);
  assert.equal(a.ok, true);
  if (!a.ok || !b.ok) return;
  assert.equal(a.rows.length, 25);
  assert.deepEqual(a.rows, b.rows);
  assert.equal(a.rows[0]!.id, 101);
  assert.equal(a.rows[24]!.id, 125);
  const races = cityNames(lib.races);
  for (const r of a.rows) {
    assert.ok(races.has(r.race), r.race);
    assert.equal(r.status, "未认领");
    assert.equal(r.total, r.raceScore + r.occupationScore + r.surnameScore);
  }
});

test("count 100 unconstrained uses exact score counts from weights", () => {
  const g = generateAdditionalRows(lib, { count: 100, seed: 7 }, 1);
  assert.ok(g.ok);
  if (!g.ok) return;
  const tally = new Map<number, number>();
  for (const r of g.rows) tally.set(r.raceScore, (tally.get(r.raceScore) || 0) + 1);
  for (const [s, n] of Object.entries(lib.scoreWeights)) {
    assert.equal(tally.get(Number(s)) || 0, Number(n), `score ${s}`);
  }
});

test("limit race / occupation / surname and score ranges", () => {
  const g = generateAdditionalRows(
    lib,
    {
      count: 40,
      seed: 5,
      races: ["人类", "矮人"],
      occupations: ["铁匠"],
      surnameScore: { min: 3 },
    },
    101
  );
  assert.ok(g.ok, g.ok ? "" : g.error);
  if (!g.ok) return;
  for (const r of g.rows) {
    assert.ok(["人类", "矮人"].includes(r.race), r.race);
    assert.equal(r.occupation, "铁匠");
    assert.ok(r.surnameScore >= 3, String(r.surnameScore));
  }
});

test("combination limits: every row matches at least one allowed combination", () => {
  const combos = [
    { race: "人类", occupation: "铁匠" },
    { surname: "王室" },
  ];
  const g = generateAdditionalRows(lib, { count: 60, seed: 9, combinations: combos }, 101);
  assert.ok(g.ok, g.ok ? "" : g.error);
  if (!g.ok) return;
  for (const r of g.rows) {
    const ok =
      (r.race === "人类" && r.occupation === "铁匠") || r.surname === "王室";
    assert.ok(ok, `#${r.id} ${r.race}/${r.occupation}/${r.surname}`);
  }
});

test("impossible constraints return an error instead of rows", () => {
  const g = generateAdditionalRows(lib, { count: 5, races: ["不存在的种族"] }, 101);
  assert.equal(g.ok, false);
  const c = generateAdditionalRows(
    lib,
    { count: 5, races: ["人类"], combinations: [{ race: "矮人" }] },
    101
  );
  assert.equal(c.ok, false);
});

test("normalizeGenerateOptions validates count and cleans combinations", () => {
  assert.ok("error" in normalizeGenerateOptions({ count: 0 }));
  assert.ok("error" in normalizeGenerateOptions({ count: 501 }));
  const o = normalizeGenerateOptions({ count: 3, combinations: [{ race: "人类" }, {}, null] });
  assert.ok(!("error" in o));
  if ("error" in o) return;
  assert.deepEqual(o.combinations, [{ race: "人类" }]);
});

test("append adds after highest id and leaves existing rows and claims untouched", () => {
  let roster = seedRoster();
  const claimed = applyClaim(roster, 3, {
    authorId: "u1",
    authorName: "Alice",
    characterId: "c1",
    characterName: "？·沟渠",
  });
  assert.ok(claimed.ok);
  if (!claimed.ok) return;
  roster = claimed.roster;
  const before = JSON.stringify(roster.rows);
  assert.equal(nextSlotId(roster), 101);
  const g = generateAdditionalRows(lib, { count: 10, seed: 1 }, nextSlotId(roster));
  assert.ok(g.ok);
  if (!g.ok) return;
  const next = appendGeneratedRows(roster, g.rows);
  assert.equal(next.rows.length, 110);
  assert.equal(JSON.stringify(next.rows.slice(0, 100)), before);
  assert.equal(next.rows[100]!.id, 101);
  assert.equal(next.rows[109]!.id, 110);
  assert.equal(next.rows[2]!.status, "已认领");
  assert.equal(next.revision, roster.revision + 1);
  assert.ok(next.rows.slice(100).every((r) => r.status === "未认领" && !r.authorId));
});
