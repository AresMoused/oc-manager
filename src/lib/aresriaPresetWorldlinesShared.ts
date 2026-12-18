/** Shared constants for the four preset gacha worldlines (fixed numbers). */

export interface PresetWorldlineSpec {
  /** Stable key, also used in logs. */
  key: "ming" | "wuxia" | "modern-asia" | "magitech";
  /** Display name (also character.world). */
  name: string;
  /** Fixed world number, never drawn at random. */
  worldNumber: number;
  /** Fixed worldline id, derived from the number (w-XXXX). */
  id: string;
  /** Seed file under aresria/library/. */
  seedFile: string;
  /** preset marker written into the library. */
  preset: string;
}

export const PRESET_WORLDLINES: readonly PresetWorldlineSpec[] = [
  {
    key: "ming",
    name: "中国架空古代·明代世界线",
    worldNumber: 1368,
    id: "w-1368",
    seedFile: "ming-library.json",
    preset: "ming-inspired",
  },
  {
    key: "wuxia",
    name: "中国架空古代·武侠世界线",
    worldNumber: 1420,
    id: "w-1420",
    seedFile: "wuxia-library.json",
    preset: "wuxia-inspired",
  },
  {
    key: "modern-asia",
    name: "现代亚洲都市世界线",
    worldNumber: 2026,
    id: "w-2026",
    seedFile: "modern-asia-library.json",
    preset: "modern-asia-urban",
  },
  {
    key: "magitech",
    name: "魔导科技世界线",
    worldNumber: 7077,
    id: "w-7077",
    seedFile: "magitech-library.json",
    preset: "magitech-inspired",
  },
];

/** Sidecar file written once the preset library decision is made; its presence blocks any later reseed. */
export const PRESET_SEED_MARKER_FILE = "library-preset-seeded.json";
