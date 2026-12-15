import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizeLibrary, LIBRARY_LISTS } from "./aresriaLibrary";
import {
  CYBERPUNK_WORLDLINE_NAME,
  CYBERPUNK_LIBRARY_PRESET,
} from "./aresriaCyberpunkWorldlineShared";
import {
  checkNewWorldlineName,
  emptyCatalog,
  createWorldlineInCatalog,
  FANTASY_WORLDLINE_ID,
  FANTASY_WORLD_NUMBER,
} from "./aresriaWorldlines";

describe("cyberpunk library seed", () => {
  const raw = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "aresria", "library", "cyberpunk-library.json"),
      "utf8"
    )
  );
  const lib = normalizeLibrary(raw);

  it("has preset marker and chinese worldline name constant", () => {
    assert.equal(CYBERPUNK_WORLDLINE_NAME, "赛博朋克世界线");
    assert.equal(raw.preset, CYBERPUNK_LIBRARY_PRESET);
    assert.ok(String(raw.purpose || "").includes("赛博朋克"));
  });

  it("has enough city-resident entries in each list for gacha", () => {
    for (const key of LIBRARY_LISTS) {
      const city = lib[key].filter((e) => e.cityResident);
      assert.ok(city.length >= 20, key + " city entries " + city.length);
    }
  });

  it("keeps scores in -2..10 with unique names/ids per list", () => {
    for (const key of LIBRARY_LISTS) {
      const names = new Set<string>();
      const ids = new Set<string>();
      for (const e of lib[key]) {
        assert.ok(Number.isInteger(e.score));
        assert.ok(e.score >= -2 && e.score <= 10, e.name + " score");
        assert.ok(e.name.trim(), "empty name");
        assert.equal(names.has(e.name), false, "dup name " + e.name);
        assert.equal(ids.has(e.id), false, "dup id " + e.id);
        names.add(e.name);
        ids.add(e.id);
      }
    }
  });

  it("includes core Cyberpunk RED role occupations", () => {
    const names = new Set(lib.occupations.map((e) => e.nameEn.toLowerCase()));
    for (const role of [
      "rockerboy",
      "solo",
      "netrunner",
      "tech",
      "medtech",
      "media",
      "exec",
      "lawman",
      "fixer",
      "nomad",
    ]) {
      assert.ok(names.has(role), "missing role " + role);
    }
  });
});

describe("cyberpunk worldline naming", () => {
  it("accepts 赛博朋克世界线 on an empty catalog", () => {
    const catalog = emptyCatalog();
    const check = checkNewWorldlineName(catalog, CYBERPUNK_WORLDLINE_NAME);
    assert.equal(check.ok, true);
    const created = createWorldlineInCatalog(catalog, {
      name: CYBERPUNK_WORLDLINE_NAME,
      rng: () => 0.5,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.worldline.name, CYBERPUNK_WORLDLINE_NAME);
    assert.equal(created.worldline.characterWorld, CYBERPUNK_WORLDLINE_NAME);
    assert.notEqual(created.worldline.id, FANTASY_WORLDLINE_ID);
    assert.notEqual(created.worldline.worldNumber, FANTASY_WORLD_NUMBER);
  });
});
