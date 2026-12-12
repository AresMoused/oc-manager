import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { filterAndSortRows, matchesFilter, sortRows } from "./aresriaView";
import { applyBatchEdit, normalizeBatchIds, normalizeBatchPatch } from "./aresriaBatch";
import { applyClaim, normalizeRoster } from "./aresriaRoster";

const seed = () =>
  normalizeRoster(JSON.parse(readFileSync(path.join(process.cwd(), "aresria", "seed", "roster.json"), "utf8")));

test("filter by id range, race, status, author and score ranges", () => {
  const rows = seed().rows;
  const byId = rows.filter((r) => matchesFilter(r, { idMin: "10", idMax: "20" }));
  assert.equal(byId.length, 11);
  const humans = rows.filter((r) => matchesFilter(r, { race: "人类" }));
  assert.ok(humans.length > 0 && humans.every((r) => r.race.includes("人类")));
  const claimed = rows.filter((r) => matchesFilter(r, { status: "已认领" }));
  assert.equal(claimed.length, 0);
  const high = rows.filter((r) => matchesFilter(r, { totalMin: "8" }));
  assert.ok(high.every((r) => r.total >= 8));
  const raceScore = rows.filter((r) => matchesFilter(r, { raceScoreMin: "0", raceScoreMax: "0" }));
  assert.ok(raceScore.every((r) => r.raceScore === 0));
  const job = rows.filter((r) => matchesFilter(r, { occupation: "裁缝", surnameScoreMax: "0" }));
  assert.ok(job.every((r) => r.occupation.includes("裁缝") && r.surnameScore <= 0));
});

test("text search matches across fields, case-insensitive for English", () => {
  const rows = seed().rows;
  const hit = rows.filter((r) => matchesFilter(r, { q: "human" }));
  assert.ok(hit.length > 0 && hit.every((r) => r.raceEn === "Human"));
  const none = rows.filter((r) => matchesFilter(r, { q: "不存在xyz" }));
  assert.equal(none.length, 0);
});

test("sorting asc/desc, default id asc, does not mutate input", () => {
  const rows = seed().rows;
  const snapshot = JSON.stringify(rows);
  const def = filterAndSortRows(rows, {});
  assert.deepEqual(def.map((r) => r.id), rows.map((r) => r.id).sort((a, b) => a - b));
  const desc = sortRows(rows, "total", "desc");
  for (let i = 1; i < desc.length; i++) assert.ok(desc[i - 1]!.total >= desc[i]!.total);
  const asc = sortRows(rows, "raceScore", "asc");
  for (let i = 1; i < asc.length; i++) assert.ok(asc[i - 1]!.raceScore <= asc[i]!.raceScore);
  const byName = sortRows(rows, "surname", "asc");
  assert.equal(byName.length, rows.length);
  assert.equal(JSON.stringify(rows), snapshot);
});

test("batch patch: blank fields ignored, invalid scores rejected, empty patch rejected", () => {
  const p = normalizeBatchPatch({ race: " 矮人 ", occupation: "", raceScore: "2", surnameScore: "" });
  assert.ok(p.ok);
  if (p.ok) assert.deepEqual(p.patch, { race: "矮人", raceScore: 2 });
  assert.equal(normalizeBatchPatch({ raceScore: "1.5" }).ok, false);
  assert.equal(normalizeBatchPatch({ race: "" }).ok, false);
  assert.deepEqual(normalizeBatchIds([3, "2", 3, -1, "x"]), [3, 2]);
});

test("batch edit changes only selected entries and recomputes totals", () => {
  const roster = seed();
  const before = JSON.stringify(roster.rows);
  const res = applyBatchEdit(roster, [2, 5, 9], { raceScore: 1, occupation: "铁匠", occupationScore: 2 });
  assert.ok(res.ok);
  if (!res.ok) return;
  assert.equal(res.changes.length, 3);
  for (const c of res.changes) {
    assert.equal(c.after.raceScore, 1);
    assert.equal(c.after.occupation, "铁匠");
    assert.equal(c.after.total, 1 + 2 + c.before.surnameScore);
  }
  for (const r of res.roster.rows) {
    if ([2, 5, 9].includes(r.id)) continue;
    const orig = roster.rows.find((x) => x.id === r.id);
    assert.deepEqual(r, orig);
  }
  assert.equal(res.roster.revision, roster.revision + 1);
  assert.equal(JSON.stringify(roster.rows), before, "input roster not mutated");
});

test("batch release clears claim fields; missing ids rejected", () => {
  let roster = seed();
  for (const id of [4, 6]) {
    const c = applyClaim(roster, id, { authorId: "u" + id, authorName: "A" + id, characterId: "c" + id, characterName: "卡" });
    assert.ok(c.ok);
    if (c.ok) roster = c.roster;
  }
  const res = applyBatchEdit(roster, [4, 6], { status: "未认领" });
  assert.ok(res.ok);
  if (res.ok) {
    for (const c of res.changes) {
      assert.equal(c.after.status, "未认领");
      assert.equal(c.after.author, "");
      assert.equal(c.after.characterId, "");
    }
  }
  const missing = applyBatchEdit(roster, [4, 9999], { race: "人类" });
  assert.equal(missing.ok, false);
});
