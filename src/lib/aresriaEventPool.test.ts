import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEventPool,
  isEventPoolOpen,
  eventPoolStatus,
  eventEntryRates,
  drawEventEntries,
  validateEventPoolEdit,
  claimedKeyFromIds,
  claimedKeyFromSlot,
} from "./aresriaEventPool";

test("normalize event pool defaults and entries", () => {
  const cfg = normalizeEventPool({
    startAt: " 2024-06-01T12:00:00.000Z ",
    title: "夏日",
    entries: [
      { characterId: "c1", authorId: "a1", weight: 2, slotId: 3 },
      { characterId: "", authorId: "a2", weight: 1 },
      null,
    ],
  });
  assert.equal(cfg.startAt, "2024-06-01T12:00:00.000Z");
  assert.equal(cfg.title, "夏日");
  assert.equal(cfg.entries.length, 1);
  assert.equal(cfg.entries[0]!.weight, 2);
});

test("open only after valid startAt; rates follow weights", () => {
  const cfg = normalizeEventPool({
    startAt: "2020-01-01T00:00:00.000Z",
    entries: [
      { characterId: "c1", authorId: "a1", weight: 1, slotId: 1 },
      { characterId: "c2", authorId: "a2", weight: 3, slotId: 2 },
      { characterId: "c3", authorId: "a3", weight: 0, slotId: 3 },
    ],
  });
  assert.equal(isEventPoolOpen(cfg), true);
  const rates = eventEntryRates(cfg);
  assert.equal(rates.length, 2);
  assert.ok(Math.abs(rates.find((r) => r.entry.characterId === "c2")!.rate - 0.75) < 1e-9);

  const noStart = normalizeEventPool({ entries: cfg.entries });
  assert.equal(eventPoolStatus(noStart).open, false);

  const draw = drawEventEntries(cfg, 5, 42);
  assert.equal(draw.ok, true);
  if (!draw.ok) return;
  assert.equal(draw.picks.length, 5);
});

test("validateEventPoolEdit rejects unknown and bad weights", () => {
  const keys = new Set([claimedKeyFromIds("a1", "c1"), claimedKeyFromSlot(1)]);
  const badWeight = validateEventPoolEdit(
    {
      startAt: "2020-01-01T00:00:00.000Z",
      entries: [{ characterId: "c1", authorId: "a1", weight: 0, slotId: 1 }],
    },
    keys
  );
  assert.equal(badWeight.ok, false);
});
