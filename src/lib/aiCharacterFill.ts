/**
 * Convert 「AI生成角色」 output JSON into a patch for an EXISTING character card.
 * Mirrors the field mapping used by the AI 生成角色卡 page, but never changes
 * the card's id, world, ownership, images, or Aresria score.
 */
import { parseCharacterJson } from "@/lib/aiConfig";
import { newId } from "@/lib/aiGenerateHelpers";
import { normalizeAppearance } from "@/lib/appearance";
import {
  defaultCharacter,
  defaultCombatAxes,
  defaultModules,
  type BipolarDotItem,
  type BipolarSliderItem,
  type Character,
  type DotItem,
  type PreferenceItem,
  type RadarModule,
  type SliderModule,
  type StoredPrompt,
  type TextListModule,
  type TimelineEvent,
} from "@/lib/types";

export interface AiFillOptions {
  /** Keep the drawn 种族 / 职业 / 姓氏 (origin combination) unchanged. */
  keepOrigin?: boolean;
}

export function aiOutputToCharacterPatch(
  output: string,
  target: Character,
  opts: AiFillOptions = {}
): Partial<Character> | null {
  const parsed = parseCharacterJson(output);
  if (!parsed) return null;
  const base = defaultCharacter();
  const mapBipolar = (arr: unknown, fb: BipolarSliderItem[]) =>
    Array.isArray(arr)
      ? (arr as BipolarSliderItem[]).map((t) => ({
          id: t.id || newId(),
          leftLabel: t.leftLabel || "左",
          rightLabel: t.rightLabel || "",
          value: Number(t.value) || 50,
        }))
      : fb;
  const mapPrefs = (arr: unknown, fb: PreferenceItem[]): PreferenceItem[] =>
    Array.isArray(arr)
      ? (arr as PreferenceItem[]).map((t) => ({
          id: t.id || newId(),
          title: t.title || "条目",
          content: t.content || "",
        }))
      : fb;
  const combat =
    parsed.combat && typeof parsed.combat === "object"
      ? {
          experience: Number((parsed.combat as Character["combat"]).experience) || 50,
          collaboration: Number((parsed.combat as Character["combat"]).collaboration) || 50,
          conflict: Number((parsed.combat as Character["combat"]).conflict) || 50,
          intelligence: Number((parsed.combat as Character["combat"]).intelligence) || 50,
          adaptability: Number((parsed.combat as Character["combat"]).adaptability) || 50,
        }
      : target.combat || base.combat;
  const mapDots = (arr: unknown, fb: DotItem[]): DotItem[] =>
    Array.isArray(arr)
      ? (arr as DotItem[]).map((t) => ({
          id: t.id || newId(),
          label: t.label || "项",
          value: Math.max(0, Math.min(5, Number(t.value) || 3)),
        }))
      : fb;
  const mapEmo = (arr: unknown, fb: BipolarDotItem[]): BipolarDotItem[] =>
    Array.isArray(arr)
      ? (arr as BipolarDotItem[]).map((t) => ({
          id: t.id || newId(),
          leftLabel: t.leftLabel || "左",
          rightLabel: t.rightLabel || "右",
          value: Math.max(1, Math.min(5, Number(t.value) || 3)),
        }))
      : fb;
  const str = (v: unknown, fb: string) =>
    v == null || String(v).trim() === "" ? fb : String(v);

  const traits = mapBipolar(parsed.traits, target.traits || base.traits);
  const preferences = mapPrefs(parsed.preferences, target.preferences || []);
  const baseModules = target.modules?.length ? target.modules : defaultModules();
  const modules = baseModules.map((m) => {
    if (m.type === "sliders" && Array.isArray(parsed.traits)) return { ...m, items: traits } as SliderModule;
    if (m.type === "radar" && parsed.combat) return { ...m, axes: defaultCombatAxes(combat) } as RadarModule;
    if (m.type === "text-list" && Array.isArray(parsed.preferences)) return { ...m, items: preferences } as TextListModule;
    return m;
  });

  const patch: Partial<Character> = {
    name: str(parsed.name, target.name),
    gender: str(parsed.gender, target.gender),
    age: (parsed.age as string | number) ?? target.age,
    height: str(parsed.height, target.height),
    weight: str(parsed.weight, target.weight),
    residence: str(parsed.residence, target.residence),
    faction: str(parsed.faction, target.faction),
    birthplace: str(parsed.birthplace, target.birthplace),
    story: str(parsed.story, target.story),
    traits,
    combat,
    preferences,
    emotions: mapEmo(parsed.emotions, target.emotions || base.emotions),
    happiness: mapDots(parsed.happiness, target.happiness || base.happiness),
    outward: mapDots(parsed.outward, target.outward || base.outward),
    modules,
  };
  if (!opts.keepOrigin) {
    patch.race = str(parsed.race, target.race);
    patch.identity = str(parsed.identity, target.identity);
    patch.affiliation = str(parsed.affiliation, target.affiliation);
  }
  if (Array.isArray(parsed.timeline)) {
    patch.timeline = (parsed.timeline as TimelineEvent[]).map((t) => ({
      id: t.id || newId(),
      date: String(t.date || ""),
      title: String(t.title || ""),
      description: String(t.description || ""),
      importance: t.importance === "major" || t.importance === "critical" ? t.importance : "normal",
    }));
  }
  if (Array.isArray(parsed.prompts)) {
    patch.prompts = (parsed.prompts as StoredPrompt[]).map((p) => ({
      id: p.id || newId(),
      label: p.label || "",
      text: String(p.text || ""),
      createdAt: p.createdAt || new Date().toISOString(),
    }));
  }
  if (parsed.appearance) patch.appearance = normalizeAppearance(parsed.appearance);
  return patch;
}

/** Short description of the card so the AI keeps the drawn combination. */
export function describeCardForAi(c: Character): string {
  return [
    "角色名：" + (c.name || ""),
    "种族：" + (c.race || ""),
    "职业/身份：" + (c.identity || ""),
    "所属（姓氏）：" + (c.affiliation || ""),
    "世界：" + (c.world || ""),
    c.story ? "已有背景：" + c.story.slice(0, 800) : "",
  ]
    .filter(Boolean)
    .join("\n");
}
