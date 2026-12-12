import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialScoreState,
  lowerBound,
  normalizeScoreState,
  pointsAssigned,
  pointsEarned,
  slotIdFromStory,
  validateScoreAdjustment,
} from "./aresriaScore";
import { mergeAresriaServerState } from "./aresriaMerge";
import { buildClaimCharacter, normalizeRow } from "./aresriaRoster";
import type { Character } from "./types";

const base = () => initialScoreState(7, { race: 3, occupation: 0, surname: -1 });

test("initial state mirrors originals with no points", () => {
  const s = base();
  assert.deepEqual(s.current, s.original);
  assert.equal(pointsEarned(s), 0);
  assert.equal(pointsAssigned(s), 0);
});

test("claim card stores original scores on the author's card", () => {
  const row = normalizeRow({ id: 4, race: "天狗", raceScore: 4, occupation: "行会师傅", occupationScore: 4, surname: "湿草", surnameScore: -1 });
  const c = buildClaimCharacter({ id: "aresria-4-x", row, authorName: "A" });
  assert.ok(c.aresriaScore);
  assert.deepEqual(c.aresriaScore!.original, { race: 4, occupation: 4, surname: -1 });
  assert.deepEqual(c.aresriaScore!.current, { race: 4, occupation: 4, surname: -1 });
});

test("lowering earns one point per point lowered and allows assignment", () => {
  const r = validateScoreAdjustment(base(), {
    current: { race: 1, occupation: -2, surname: -2 },
    assigned: { wealth: 3, fame: 1, level: 1 },
  });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(pointsEarned(r.state), 2 + 2 + 1);
  assert.equal(pointsAssigned(r.state), 5);
  assert.deepEqual(r.state.original, { race: 3, occupation: 0, surname: -1 });
});

test("unassigned remainder is allowed", () => {
  const r = validateScoreAdjustment(base(), {
    current: { race: 0, occupation: 0, surname: -1 },
    assigned: { wealth: 1, fame: 0, level: 0 },
  });
  assert.equal(r.ok, true);
});

test("cannot raise above original", () => {
  const r = validateScoreAdjustment(base(), { current: { race: 4, occupation: 0, surname: -1 } });
  assert.equal(r.ok, false);
});

test("cannot go below -2 unless original is lower", () => {
  assert.equal(lowerBound(3), -2);
  assert.equal(lowerBound(-3), -3);
  const r = validateScoreAdjustment(base(), { current: { race: -3, occupation: 0, surname: -1 } });
  assert.equal(r.ok, false);
  const low = initialScoreState(9, { race: -3, occupation: 0, surname: 0 });
  const ok = validateScoreAdjustment(low, { current: { race: -3, occupation: 0, surname: 0 } });
  assert.equal(ok.ok, true);
  const bad = validateScoreAdjustment(low, { current: { race: -4, occupation: 0, surname: 0 } });
  assert.equal(bad.ok, false);
});

test("assigned points cannot exceed earned; negatives and fractions rejected", () => {
  const over = validateScoreAdjustment(base(), {
    current: { race: 2, occupation: 0, surname: -1 },
    assigned: { wealth: 2, fame: 0, level: 0 },
  });
  assert.equal(over.ok, false);
  const neg = validateScoreAdjustment(base(), {
    current: { race: 0, occupation: 0, surname: -1 },
    assigned: { wealth: -1, fame: 0, level: 0 },
  });
  assert.equal(neg.ok, false);
  const frac = validateScoreAdjustment(base(), { current: { race: 1.5, occupation: 0, surname: -1 } });
  assert.equal(frac.ok, false);
});

test("client cannot change the stored originals or slot id", () => {
  const r = validateScoreAdjustment(base(), {
    slotId: 99,
    original: { race: 10, occupation: 10, surname: 10 },
    current: { race: 3, occupation: 0, surname: -1 },
  });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.state.slotId, 7);
  assert.deepEqual(r.state.original, { race: 3, occupation: 0, surname: -1 });
});

test("raising a lowered score back toward original reduces earned points", () => {
  const lowered = validateScoreAdjustment(base(), { current: { race: 0, occupation: 0, surname: -1 }, assigned: { wealth: 3, fame: 0, level: 0 } });
  assert.equal(lowered.ok, true);
  if (!lowered.ok) return;
  const back = validateScoreAdjustment(lowered.state, { current: { race: 2, occupation: 0, surname: -1 } });
  assert.equal(back.ok, false, "assigned 3 > earned 1");
});

test("slotIdFromStory reads legacy claim note", () => {
  assert.equal(slotIdFromStory("Aresria 认领空位 #42。原始分数"), 42);
  assert.equal(slotIdFromStory("nothing"), null);
  assert.equal(normalizeScoreState(undefined), null);
});

test("merge keeps server aresriaScore against stale client save", () => {
  const serverState = { ...base(), current: { race: 1, occupation: 0, surname: -1 }, updatedAt: "2026-12-13T02:00:00.000Z" };
  const stale = { ...base(), updatedAt: "2026-12-13T01:00:00.000Z" };
  const server = [{ id: "aresria-7-a", aresriaScore: serverState } as Character];
  const incoming = [{ id: "aresria-7-a", aresriaScore: stale } as Character, { id: "aresria-7-a2" } as Character];
  const out = mergeAresriaServerState(incoming, server);
  assert.equal(out[0]!.aresriaScore!.current.race, 1);
  const missing = mergeAresriaServerState([{ id: "aresria-7-a" } as Character], server);
  assert.equal(missing[0]!.aresriaScore!.current.race, 1);
});

test("merge keeps server-created claim card missing from stale save unless deleted", () => {
  const server = [{ id: "aresria-7-a" } as Character, { id: "plain" } as Character];
  const kept = mergeAresriaServerState([{ id: "other" } as Character], server);
  assert.ok(kept.some((c) => c.id === "aresria-7-a"));
  assert.ok(!kept.some((c) => c.id === "plain"), "ordinary cards follow the client list");
  const deleted = mergeAresriaServerState([{ id: "other" } as Character], server, ["aresria-7-a"]);
  assert.ok(!deleted.some((c) => c.id === "aresria-7-a"));
});
