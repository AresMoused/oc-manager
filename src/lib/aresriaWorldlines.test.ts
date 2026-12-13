import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FANTASY_CHARACTER_WORLD,
  FANTASY_WORLD_NUMBER,
  FANTASY_WORLDLINE_ID,
  createWorldlineInCatalog,
  deleteWorldlineFromCatalog,
  emptyCatalog,
  formatWorldNumber,
  normalizeCatalog,
  parseWorldNumber,
  pickUnusedWorldNumber,
  resolveWorldlineName,
  findWorldline,
  usedWorldNumbers,
} from "./aresriaWorldlines";

describe("aresriaWorldlines numbering", () => {
  it("zero-pads to 4 digits", () => {
    assert.equal(formatWorldNumber(153), "0153");
    assert.equal(formatWorldNumber(1), "0001");
    assert.equal(formatWorldNumber(9999), "9999");
  });

  it("parses padded and bare numbers", () => {
    assert.equal(parseWorldNumber("0153"), 153);
    assert.equal(parseWorldNumber(153), 153);
    assert.equal(parseWorldNumber("0"), null);
    assert.equal(parseWorldNumber("10000"), null);
    assert.equal(parseWorldNumber("abc"), null);
  });

  it("picks unused numbers and skips used", () => {
    const used = new Set([1, 2, 3]);
    const n = pickUnusedWorldNumber(used, () => 0);
    assert.equal(n, 4);
    const only = pickUnusedWorldNumber(new Set([9999]), () => 0.999999);
    assert.ok(only != null && only !== 9999);
  });
});

describe("aresriaWorldlines catalog", () => {
  it("seeds fantasy 0153 / Aresria", () => {
    const c = emptyCatalog("2026-01-01T00:00:00.000Z");
    assert.equal(c.worldlines.length, 1);
    const f = c.worldlines[0]!;
    assert.equal(f.id, FANTASY_WORLDLINE_ID);
    assert.equal(f.worldNumber, FANTASY_WORLD_NUMBER);
    assert.equal(formatWorldNumber(f.worldNumber), "0153");
    assert.equal(f.characterWorld, FANTASY_CHARACTER_WORLD);
    assert.equal(f.protected, true);
    assert.equal(f.name, "奇幻世界线");
  });

  it("normalizeCatalog always re-injects fantasy if missing", () => {
    const c = normalizeCatalog({ worldlines: [] });
    assert.ok(c.worldlines.some((w) => w.id === FANTASY_WORLDLINE_ID));
  });

  it("create assigns unused random number and names by number when blank", () => {
    const base = emptyCatalog();
    // Force number 7
    const rng = () => (7 - 1) / 9999; // index into free list starting at 1 (fantasy uses 153)
    const r = createWorldlineInCatalog(base, { name: "  ", rng: () => 0, now: "t0" });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.ok(r.worldline.worldNumber !== FANTASY_WORLD_NUMBER);
    assert.equal(r.worldline.name, resolveWorldlineName("", r.worldline.worldNumber));
    assert.equal(r.worldline.characterWorld, r.worldline.name);
    assert.equal(r.worldline.protected, false);
    assert.equal(r.catalog.worldlines.length, 2);
    assert.ok(!usedWorldNumbers(r.catalog).has(0));
  });

  it("create uses entered name as characterWorld", () => {
    const r = createWorldlineInCatalog(emptyCatalog(), {
      name: "测试世界线",
      rng: () => 0.5,
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.worldline.name, "测试世界线");
    assert.equal(r.worldline.characterWorld, "测试世界线");
  });

  it("isolation: two worlds get distinct numbers and characterWorlds", () => {
    let cat = emptyCatalog();
    const a = createWorldlineInCatalog(cat, { name: "甲", rng: () => 0 });
    assert.ok(a.ok);
    if (!a.ok) return;
    cat = a.catalog;
    const b = createWorldlineInCatalog(cat, { name: "乙", rng: () => 0 });
    assert.ok(b.ok);
    if (!b.ok) return;
    assert.notEqual(a.worldline.worldNumber, b.worldline.worldNumber);
    assert.notEqual(a.worldline.characterWorld, b.worldline.characterWorld);
    assert.notEqual(a.worldline.id, b.worldline.id);
  });
});

describe("aresriaWorldlines double-confirm delete", () => {
  it("refuses protected fantasy world", () => {
    const cat = emptyCatalog();
    const r = deleteWorldlineFromCatalog(cat, {
      worldId: FANTASY_WORLDLINE_ID,
      confirmDelete: true,
      confirmNumber: "0153",
    });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.status, 403);
  });

  it("requires confirmDelete and matching number", () => {
    let cat = emptyCatalog();
    const created = createWorldlineInCatalog(cat, { name: "可删", rng: () => 0 });
    assert.ok(created.ok);
    if (!created.ok) return;
    cat = created.catalog;
    const id = created.worldline.id;
    const num = created.worldline.worldNumber;

    const noFlag = deleteWorldlineFromCatalog(cat, {
      worldId: id,
      confirmDelete: false,
      confirmNumber: num,
    });
    assert.equal(noFlag.ok, false);

    const wrongNum = deleteWorldlineFromCatalog(cat, {
      worldId: id,
      confirmDelete: true,
      confirmNumber: "0001" === formatWorldNumber(num) ? "0002" : "0001",
    });
    assert.equal(wrongNum.ok, false);

    const ok = deleteWorldlineFromCatalog(cat, {
      worldId: id,
      confirmDelete: true,
      confirmNumber: formatWorldNumber(num),
    });
    assert.equal(ok.ok, true);
    if (!ok.ok) return;
    assert.equal(ok.catalog.worldlines.length, 1);
    assert.ok(ok.catalog.worldlines.every((w) => w.id === FANTASY_WORLDLINE_ID));
  });
});

describe("aresriaWorldlines retired numbers", () => {
  it("deleted world numbers are recorded and never reassigned", () => {
    let cat = emptyCatalog();
    const a = createWorldlineInCatalog(cat, { name: "将被删除", rng: () => 0 });
    assert.ok(a.ok);
    if (!a.ok) return;
    cat = a.catalog;
    const num = a.worldline.worldNumber;
    const del = deleteWorldlineFromCatalog(cat, {
      worldId: a.worldline.id,
      confirmDelete: true,
      confirmNumber: formatWorldNumber(num),
    });
    assert.equal(del.ok, true);
    if (!del.ok) return;
    cat = del.catalog;
    assert.equal(cat.worldlines.length, 1);
    assert.ok(cat.retired.some((r) => r.worldNumber === num && r.id === a.worldline.id));
    assert.ok(usedWorldNumbers(cat).has(num));

    // Same rng draw that produced the deleted number must now land elsewhere.
    const again = createWorldlineInCatalog(cat, { name: "新世界", rng: () => 0 });
    assert.ok(again.ok);
    if (!again.ok) return;
    assert.notEqual(again.worldline.worldNumber, num);
    assert.notEqual(again.worldline.id, a.worldline.id);

    // Retired list survives normalization (storage round-trip).
    const reloaded = normalizeCatalog(JSON.parse(JSON.stringify(again.catalog)));
    assert.ok(reloaded.retired.some((r) => r.worldNumber === num));
    assert.ok(usedWorldNumbers(reloaded).has(num));
  });

  it("deleted world id is no longer found (requireWorldline → 404)", () => {
    let cat = emptyCatalog();
    const a = createWorldlineInCatalog(cat, { name: "临时", rng: () => 0.3 });
    assert.ok(a.ok);
    if (!a.ok) return;
    const del = deleteWorldlineFromCatalog(a.catalog, {
      worldId: a.worldline.id,
      confirmDelete: true,
      confirmNumber: a.worldline.worldNumber,
    });
    assert.ok(del.ok);
    if (!del.ok) return;
    assert.equal(findWorldline(del.catalog, a.worldline.id), null);
    assert.ok(findWorldline(del.catalog, FANTASY_WORLDLINE_ID));
  });

  it("fantasy 0153 stays protected", () => {
    const r = deleteWorldlineFromCatalog(emptyCatalog(), {
      worldId: FANTASY_WORLDLINE_ID,
      confirmDelete: true,
      confirmNumber: 153,
    });
    assert.equal(r.ok, false);
  });
});

describe("aresriaWorldlines duplicate characterWorld rejection", () => {
  it("rejects the display name Aresria", () => {
    const r = createWorldlineInCatalog(emptyCatalog(), { name: " Aresria ", rng: () => 0 });
    assert.equal(r.ok, false);
  });

  it("rejects a name already used by another worldline", () => {
    const a = createWorldlineInCatalog(emptyCatalog(), { name: "星海", rng: () => 0 });
    assert.ok(a.ok);
    if (!a.ok) return;
    const b = createWorldlineInCatalog(a.catalog, { name: "星海", rng: () => 0.5 });
    assert.equal(b.ok, false);
    const c = createWorldlineInCatalog(a.catalog, { name: "奇幻世界线", rng: () => 0.5 });
    assert.equal(c.ok, false);
  });

  it("rejects reusing a deleted worldline's characterWorld", () => {
    const a = createWorldlineInCatalog(emptyCatalog(), { name: "旧世界", rng: () => 0 });
    assert.ok(a.ok);
    if (!a.ok) return;
    const del = deleteWorldlineFromCatalog(a.catalog, {
      worldId: a.worldline.id,
      confirmDelete: true,
      confirmNumber: a.worldline.worldNumber,
    });
    assert.ok(del.ok);
    if (!del.ok) return;
    const b = createWorldlineInCatalog(del.catalog, { name: "旧世界", rng: () => 0 });
    assert.equal(b.ok, false);
  });

  it("blank names get 世界XXXX and skip labels already used as characterWorld", () => {
    // Occupy the label of the number rng 0 would draw.
    const probe = createWorldlineInCatalog(emptyCatalog(), { name: "", rng: () => 0 });
    assert.ok(probe.ok);
    if (!probe.ok) return;
    const label = probe.worldline.name;
    let cat = emptyCatalog();
    const named = createWorldlineInCatalog(cat, { name: label, rng: () => 0.9 });
    assert.ok(named.ok);
    if (!named.ok) return;
    cat = named.catalog;
    const blank = createWorldlineInCatalog(cat, { name: "", rng: () => 0 });
    assert.ok(blank.ok);
    if (!blank.ok) return;
    assert.notEqual(blank.worldline.characterWorld, label);
    assert.equal(blank.worldline.name, resolveWorldlineName("", blank.worldline.worldNumber));
  });
});
