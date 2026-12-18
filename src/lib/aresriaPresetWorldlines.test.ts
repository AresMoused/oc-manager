import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizeLibrary, LIBRARY_LISTS } from "./aresriaLibrary";
import { PRESET_WORLDLINES } from "./aresriaPresetWorldlinesShared";
import {
  checkNewWorldlineName,
  emptyCatalog,
  worldlineIdForNumber,
  FANTASY_WORLDLINE_ID,
  FANTASY_WORLD_NUMBER,
} from "./aresriaWorldlines";

function seed(file: string) {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), "aresria", "library", file), "utf8")
  );
}

describe("preset worldline specs", () => {
  it("has four distinct fixed numbers and ids, none clashing with fantasy or cyberpunk", () => {
    assert.equal(PRESET_WORLDLINES.length, 4);
    const nums = new Set(PRESET_WORLDLINES.map((s) => s.worldNumber));
    const names = new Set(PRESET_WORLDLINES.map((s) => s.name));
    assert.equal(nums.size, 4);
    assert.equal(names.size, 4);
    for (const s of PRESET_WORLDLINES) {
      assert.equal(worldlineIdForNumber(s.worldNumber), s.id);
      assert.notEqual(s.worldNumber, FANTASY_WORLD_NUMBER);
      assert.notEqual(s.worldNumber, 4901);
      assert.notEqual(s.id, FANTASY_WORLDLINE_ID);
      assert.notEqual(s.name, "Aresria");
      assert.equal(checkNewWorldlineName(emptyCatalog(), s.name).ok, true);
    }
  });

  it("keeps the two ancient China lines separate and distinguishable", () => {
    const ming = PRESET_WORLDLINES.find((s) => s.key === "ming")!;
    const wuxia = PRESET_WORLDLINES.find((s) => s.key === "wuxia")!;
    assert.notEqual(ming.id, wuxia.id);
    assert.ok(ming.name.includes("明代"));
    assert.ok(wuxia.name.includes("武侠"));
  });
});

describe("preset library seeds", () => {
  for (const spec of PRESET_WORLDLINES) {
    describe(spec.key, () => {
      const raw = seed(spec.seedFile);
      const lib = normalizeLibrary(raw);

      it("carries its preset marker and world name", () => {
        assert.equal(raw.preset, spec.preset);
        assert.equal(raw.world, spec.name);
      });

      it("has enough drawable entries in each list", () => {
        for (const key of LIBRARY_LISTS) {
          const drawable = lib[key].filter((e) => e.cityResident !== false);
          assert.ok(drawable.length >= 30, key + " drawable " + drawable.length);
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
    });
  }

  it("ming occupations avoid 镖局-style escorts and include Ming institutions", () => {
    const names = normalizeLibrary(seed("ming-library.json")).occupations.map((e) => e.name);
    assert.equal(names.some((n) => n.includes("镖")), false);
    for (const n of ["知县", "卫所千户", "锦衣卫校尉", "盐商"]) assert.ok(names.includes(n), n);
  });

  it("wuxia occupations include core jianghu roles", () => {
    const names = normalizeLibrary(seed("wuxia-library.json")).occupations.map((e) => e.name);
    for (const n of ["侠客", "镖师", "捕快", "医者", "刺客"]) assert.ok(names.includes(n), n);
  });

  it("magitech occupations include magitech, alchemy and airship roles", () => {
    const names = normalizeLibrary(seed("magitech-library.json")).occupations.map((e) => e.name);
    for (const n of ["魔导工匠", "炼金术士", "飞空艇驾驶员"]) assert.ok(names.includes(n), n);
  });
});
