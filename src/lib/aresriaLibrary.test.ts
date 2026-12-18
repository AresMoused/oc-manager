import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  diffLibrary,
  libraryScoreOptions,
  normalizeLibrary,
  validateLibraryEdit,
  type StoredLibrary,
} from "./aresriaLibrary";
import {
  readAresriaLibrary,
  writeAresriaLibraryIfRevision,
} from "./aresriaLibraryServer";
import { appendGeneratedRows, generateAdditionalRows } from "./aresriaGenerate";
import { normalizeRoster } from "./aresriaRoster";

const seedRaw = () =>
  JSON.parse(readFileSync(path.join(process.cwd(), "aresria", "library", "aresria-library.json"), "utf8"));
const seed = () => normalizeLibrary({ ...seedRaw(), revision: 0 });

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function payload(lib: StoredLibrary) {
  return {
    races: clone(lib.races),
    occupations: clone(lib.occupations),
    surnames: clone(lib.surnames),
    scoreWeights: clone(lib.scoreWeights),
  };
}

test("seed library validates unchanged and has no diff", () => {
  const cur = seed();
  const v = validateLibraryEdit(payload(cur), cur);
  assert.equal(v.ok, true, v.ok ? "" : v.errors.join("; "));
  if (!v.ok) return;
  assert.deepEqual(diffLibrary(cur, v.library), []);
  assert.equal(cur.races.length, seedRaw().races.length);
  assert.deepEqual(libraryScoreOptions(cur), [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("edit, add and delete entries; diff reports before/after; id and source preserved", () => {
  const cur = seed();
  const p = payload(cur);
  const goblin = p.races.find((r) => r.name === "地精")!;
  goblin.score = -1;
  goblin.note = "改过";
  p.races = p.races.filter((r) => r.name !== "狗头人");
  p.surnames.push({ id: "", name: "新姓", nameEn: "New", score: 2, cityResident: false, note: "" } as never);
  p.scoreWeights["0"] = 30;
  const v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, true, v.ok ? "" : v.errors.join("; "));
  if (!v.ok) return;
  const g = v.library.races.find((r) => r.name === "地精")!;
  assert.equal(g.id, goblin.id);
  assert.equal(g.source, "user-text");
  const added = v.library.surnames.find((r) => r.name === "新姓")!;
  assert.ok(added.id && !cur.surnames.some((s) => s.id === added.id));
  assert.equal(added.cityResident, false);
  assert.deepEqual(v.library.drawRule, cur.drawRule);
  const changes = diffLibrary(cur, v.library);
  const labels = changes.map((c) => `${c.kind}:${c.label}`);
  assert.ok(labels.includes("modified:修改种族「地精」"), labels.join("|"));
  assert.ok(labels.includes("removed:删除种族「狗头人」"), labels.join("|"));
  assert.ok(labels.includes("added:新增姓氏「新姓」"), labels.join("|"));
  const w = changes.find((c) => c.list === "scoreWeights")!;
  assert.equal(w.before, "36");
  assert.equal(w.after, "30");
  assert.equal(changes.length, 4);
});

test("validation rejects empty names, duplicates, non-integer and out-of-range scores", () => {
  const cur = seed();
  let p = payload(cur);
  p.races[0]!.name = "   ";
  let v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
  if (!v.ok) assert.ok(v.errors.some((e) => e.includes("名称不能为空")));

  p = payload(cur);
  p.occupations[1]!.name = ` ${p.occupations[0]!.name} `;
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
  if (!v.ok) assert.ok(v.errors.some((e) => e.includes("名称重复")));

  p = payload(cur);
  (p.surnames[0] as { score: unknown }).score = 1.5;
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
  if (!v.ok) assert.ok(v.errors.some((e) => e.includes("必须是整数")));

  p = payload(cur);
  (p.surnames[0] as { score: unknown }).score = "";
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);

  p = payload(cur);
  p.races[0]!.score = 11;
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
  if (!v.ok) assert.ok(v.errors.some((e) => e.includes("超出范围")));

  p = payload(cur);
  p.races.push({ id: "", name: "越界新种族", nameEn: "", score: -3, cityResident: true, note: "" } as never);
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);

  p = payload(cur);
  p.races = [];
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
});

test("same name allowed in different lists; legacy out-of-range score kept only if unchanged", () => {
  const cur = seed();
  const p = payload(cur);
  p.surnames[0]!.name = p.races[0]!.name + "X";
  p.occupations.push({ ...clone(p.races[0]!), id: "", name: p.races[0]!.name } as never);
  const v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, true, v.ok ? "" : v.errors.join("; "));

  const legacyRaw = seedRaw();
  legacyRaw.races[0].score = -3;
  const legacy = normalizeLibrary(legacyRaw);
  const lp = payload(legacy);
  lp.races[0]!.note = "只改备注";
  const lv = validateLibraryEdit(lp, legacy);
  assert.equal(lv.ok, true, lv.ok ? "" : lv.errors.join("; "));
  lp.races[0]!.score = -4;
  assert.equal(validateLibraryEdit(lp, legacy).ok, false);
  assert.ok(libraryScoreOptions(legacy).includes(-3));
});

test("weights must be non-negative numbers and not all zero", () => {
  const cur = seed();
  let p = payload(cur);
  p.scoreWeights["3"] = -1;
  let v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
  if (!v.ok) assert.ok(v.errors.some((e) => e.includes("负数")));

  p = payload(cur);
  (p.scoreWeights as Record<string, unknown>)["3"] = "abc";
  assert.equal(validateLibraryEdit(p, cur).ok, false);

  p = payload(cur);
  for (const k of Object.keys(p.scoreWeights)) p.scoreWeights[k] = 0;
  v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, false);
  if (!v.ok) assert.ok(v.errors.some((e) => e.includes("全部为 0")));

  p = payload(cur);
  p.scoreWeights["3"] = 1.5;
  assert.equal(validateLibraryEdit(p, cur).ok, true);
});

test("storage: local fallback seeds from committed JSON, revision conflict check", async () => {
  const savedEnv: Record<string, string | undefined> = {};
  for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"]) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  const cwd = process.cwd();
  const dir = mkdtempSync(path.join(tmpdir(), "aresria-lib-"));
  try {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(path.join(dir, "aresria", "library"), { recursive: true });
    writeFileSync(path.join(dir, "aresria", "library", "aresria-library.json"), JSON.stringify(seedRaw()));
    process.chdir(dir);
    assert.equal(existsSync(path.join(dir, "data", "aresria", "library.json")), false);
    const first = await readAresriaLibrary();
    assert.equal(first.revision, 0);
    assert.equal(first.races.length, seedRaw().races.length);
    assert.ok(existsSync(path.join(dir, "data", "aresria", "library.json")), "seeded local file");

    const p = payload(first);
    p.races.push({ id: "", name: "测试族", nameEn: "Testkin", score: 0, cityResident: true, note: "" } as never);
    const v = validateLibraryEdit(p, first);
    assert.equal(v.ok, true);
    if (!v.ok) return;
    const saved = await writeAresriaLibraryIfRevision(0, v.library);
    assert.ok(saved);
    assert.equal(saved!.revision, 1);
    const again = await readAresriaLibrary();
    assert.equal(again.revision, 1);
    assert.ok(again.races.some((r) => r.name === "测试族"));

    const stale = await writeAresriaLibraryIfRevision(0, v.library);
    assert.equal(stale, null, "stale revision rejected");
    assert.equal((await readAresriaLibrary()).revision, 1);
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
    for (const [k, val] of Object.entries(savedEnv)) if (val !== undefined) process.env[k] = val;
  }
});

test("generation uses the edited library; existing roster rows untouched", () => {
  const cur = seed();
  const p = payload(cur);
  // Make every city race non-resident except a newly added one.
  for (const r of p.races) r.cityResident = false;
  p.races.push({ id: "", name: "唯一新种族", nameEn: "Only", score: 0, cityResident: true, note: "" } as never);
  const renamed = p.occupations.find((o) => o.cityResident !== false)!;
  renamed.name = "改名职业";
  const v = validateLibraryEdit(p, cur);
  assert.equal(v.ok, true, v.ok ? "" : v.errors.join("; "));
  if (!v.ok) return;

  const roster = normalizeRoster(
    JSON.parse(readFileSync(path.join(process.cwd(), "aresria", "seed", "roster.json"), "utf8"))
  );
  const before = clone(roster.rows);
  const gen = generateAdditionalRows(v.library, { count: 40, seed: 99 }, roster.rows.length + 1);
  assert.equal(gen.ok, true, gen.ok ? "" : gen.error);
  if (!gen.ok) return;
  assert.ok(gen.rows.every((r) => r.race === "唯一新种族"));
  const oldJobs = new Set(cur.occupations.map((o) => o.name));
  for (const r of gen.rows) assert.ok(r.occupation === "改名职业" || oldJobs.has(r.occupation));
  const next = appendGeneratedRows(roster, gen.rows);
  assert.deepEqual(next.rows.slice(0, before.length), before);
  assert.equal(next.rows.length, before.length + 40);

  // Weights edited to a single score restrict draws to that score.
  const p2 = payload(cur);
  for (const k of Object.keys(p2.scoreWeights)) p2.scoreWeights[k] = k === "5" ? 1 : 0;
  const v2 = validateLibraryEdit(p2, cur);
  assert.equal(v2.ok, true);
  if (!v2.ok) return;
  const g2 = generateAdditionalRows(v2.library, { count: 30, seed: 5 }, 1);
  assert.equal(g2.ok, true);
  if (!g2.ok) return;
  assert.ok(g2.rows.every((r) => r.raceScore === 5 && r.occupationScore === 5 && r.surnameScore === 5));
});

test("generate route reads the stored library, not the bundled JSON", () => {
  const src = readFileSync(path.join(process.cwd(), "src", "app", "api", "aresria", "admin", "generate", "route.ts"), "utf8");
  assert.ok(src.includes("readAresriaLibrary"));
  assert.ok(!src.includes("aresria-library.json"));
  assert.equal((src.match(/await readAresriaLibrary\(/g) || []).length, 2);
});
