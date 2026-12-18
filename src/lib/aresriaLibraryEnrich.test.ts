import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizeLibrary } from "./aresriaLibrary";
import {
  ENRICH_SEED_BY_WORLD_ID,
  LIBRARY_ENRICH_MARKER_FILE,
  LIBRARY_ENRICH_VERSION,
  mergeLibraryAppendOnly,
} from "./aresriaLibraryEnrich";
import { FANTASY_WORLDLINE_ID } from "./aresriaWorldlines";
import { PRESET_WORLDLINES } from "./aresriaPresetWorldlinesShared";

function loadSeed(file: string) {
  return normalizeLibrary(
    JSON.parse(
      readFileSync(path.join(process.cwd(), "aresria", "library", file), "utf8")
    )
  );
}

describe("library enrich merge", () => {
  it("exposes enrich-v1 marker and seed map for all known worldlines", () => {
    assert.equal(LIBRARY_ENRICH_VERSION, "v1");
    assert.equal(LIBRARY_ENRICH_MARKER_FILE, "library-enrich-v1.json");
    assert.equal(ENRICH_SEED_BY_WORLD_ID[FANTASY_WORLDLINE_ID], "aresria-library.json");
    assert.equal(ENRICH_SEED_BY_WORLD_ID["w-4901"], "cyberpunk-library.json");
    for (const s of PRESET_WORLDLINES) {
      assert.equal(ENRICH_SEED_BY_WORLD_ID[s.id], s.seedFile);
    }
  });

  it("append-only merge keeps existing entries and adds only new ids/names", () => {
    const current = normalizeLibrary({
      world: "t",
      scoreMin: -2,
      scoreMax: 10,
      scoreWeights: { "0": 1 },
      races: [
        {
          id: "a",
          name: "已有",
          nameEn: "Have",
          score: 0,
          cityResident: true,
          note: "keep-me",
        },
      ],
      occupations: [],
      surnames: [],
      revision: 3,
      updatedAt: "2020-01-01T00:00:00.000Z",
    });
    const seed = normalizeLibrary({
      world: "seed-world-should-not-overwrite",
      scoreMin: -2,
      scoreMax: 10,
      scoreWeights: { "0": 1 },
      races: [
        {
          id: "a",
          name: "已有改名也不覆盖",
          nameEn: "X",
          score: 9,
          cityResident: true,
          note: "should-not-apply",
        },
        {
          id: "b",
          name: "已有",
          nameEn: "DupName",
          score: 1,
          cityResident: true,
          note: "name clash skipped",
        },
        {
          id: "c",
          name: "新增",
          nameEn: "New",
          score: 2,
          cityResident: true,
          note: "added",
        },
      ],
      occupations: [
        {
          id: "o1",
          name: "新职业",
          nameEn: "Job",
          score: 1,
          cityResident: true,
          note: "job",
        },
      ],
      surnames: [],
      revision: 0,
      updatedAt: "2020-01-01T00:00:00.000Z",
    });
    const { library, added } = mergeLibraryAppendOnly(current, seed);
    assert.equal(library.revision, 3);
    assert.equal(library.world, "t");
    assert.equal(library.races.length, 2);
    assert.equal(library.races[0].note, "keep-me");
    assert.equal(library.races[0].name, "已有");
    assert.equal(library.races[1].id, "c");
    assert.equal(library.occupations.length, 1);
    assert.deepEqual(added, { races: 1, occupations: 1, surnames: 0 });
  });

  it("enriched seeds roughly double prior counts and stay unique", () => {
    const expectations: Record<string, { races: number; occupations: number; surnames: number }> = {
      "aresria-library.json": { races: 150, occupations: 110, surnames: 70 },
      "cyberpunk-library.json": { races: 70, occupations: 100, surnames: 90 },
      "ming-library.json": { races: 80, occupations: 100, surnames: 100 },
      "wuxia-library.json": { races: 70, occupations: 100, surnames: 100 },
      "modern-asia-library.json": { races: 70, occupations: 100, surnames: 120 },
      "magitech-library.json": { races: 70, occupations: 110, surnames: 100 },
    };
    for (const [file, min] of Object.entries(expectations)) {
      const lib = loadSeed(file);
      assert.ok(lib.races.length >= min.races, `${file} races ${lib.races.length}`);
      assert.ok(lib.occupations.length >= min.occupations, `${file} occ ${lib.occupations.length}`);
      assert.ok(lib.surnames.length >= min.surnames, `${file} sur ${lib.surnames.length}`);
      for (const key of ["races", "occupations", "surnames"] as const) {
        const names = lib[key].map((e) => e.name);
        const ids = lib[key].map((e) => e.id);
        assert.equal(new Set(names).size, names.length, `${file} ${key} name dup`);
        assert.equal(new Set(ids).size, ids.length, `${file} ${key} id dup`);
        for (const e of lib[key]) {
          assert.ok(e.name.trim(), `${file} empty name`);
          assert.ok(Number.isInteger(e.score), `${file} bad score`);
        }
      }
    }
  });
});
