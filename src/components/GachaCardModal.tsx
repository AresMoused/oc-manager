"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import CharacterSheet from "@/components/CharacterSheet";
import Gallery from "@/components/Gallery";
import PromptBank from "@/components/PromptBank";
import { useCharacters } from "@/hooks/useCharacters";
import { useWorldCatalog } from "@/hooks/useWorldCatalog";
import {
  chatCompletion,
  defaultApiConfig,
  defaultCharacterPreset,
  defaultModelParams,
  loadActivePresetId,
  loadApiConfig,
  loadModelParams,
  loadPresets,
  type AiApiConfig,
  type AiModelParams,
  type ContextPreset,
} from "@/lib/aiConfig";
import { aiOutputToCharacterPatch, describeCardForAi } from "@/lib/aiCharacterFill";
import { setAiAssistTarget } from "@/lib/aiAssistTarget";
import type { Character } from "@/lib/types";

export type GachaCardModalTarget =
  | { mode: "edit"; characterId: string; created: boolean; characterWorld: string }
  | {
      mode: "readonly";
      ownerId: string;
      ownerName: string;
      character: Character;
      characterWorld: string;
      worldlineId: string;
    };

function AiFillPanel({
  character,
  keepOrigin,
  onApply,
}: {
  character: Character;
  keepOrigin: boolean;
  onApply: (patch: Partial<Character>) => void;
}) {
  const [cfg, setCfg] = useState<AiApiConfig>(defaultApiConfig());
  const [params, setParams] = useState<AiModelParams>(defaultModelParams());
  const [preset, setPreset] = useState<ContextPreset | null>(null);
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [keep, setKeep] = useState(keepOrigin);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCfg(loadApiConfig());
    setParams(loadModelParams());
    const list = loadPresets();
    const aid = loadActivePresetId();
    setPreset(list.find((p) => p.id === aid) || list[0] || defaultCharacterPreset());
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const generate = async () => {
    if (!preset) return;
    if (!cfg.apiKey.trim()) {
      setError("尚未配置 API Key，请先到「AI生成角色」页面底部的「设定」中配置。");
      return;
    }
    setError("");
    setMsg("");
    setBusy(true);
    setOutput("");
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const text = await chatCompletion({
        config: cfg,
        params: { ...params, maxTokens: Math.max(params.maxTokens || 3000, 8192) },
        preset,
        userPrompt:
          "请根据下面这张已有角色卡补全并完善设定，输出一份完整的角色卡 JSON。" +
          (keep ? "必须保留角色卡已有的种族、职业/身份和所属（姓氏），不要更改它们。" : "") +
          "\n\n【当前角色卡】\n" +
          describeCardForAi(character) +
          (prompt.trim() ? "\n\n【补充要求】\n" + prompt.trim() : ""),
        signal: ac.signal,
        onDelta: (t) => setOutput(t),
        logSource: "AI生成角色",
        logTitle: "抽卡结果 · AI 辅助填写",
      });
      setOutput(text);
      setMsg("生成完成，检查后点「填入角色卡」。");
    } catch (e) {
      if ((e as Error).name === "AbortError") setMsg("已停止");
      else setError(e instanceof Error ? e.message : "生成失败");
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    const patch = aiOutputToCharacterPatch(output, character, { keepOrigin: keep });
    if (!patch) {
      setError("JSON 无法解析，请先修正生成结果");
      return;
    }
    onApply(patch);
    setMsg("已填入角色卡，可继续手动修改。");
    setError("");
  };

  return (
    <section className="rounded-xl border border-purple-800/50 bg-[#120f1a] p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-purple-200">AI 辅助填写</h3>
        <span className="text-[11px] text-neutral-500">
          使用「AI生成角色」的模型 · {cfg.model || "未选"} · 预设 · {preset?.name || "无"}
        </span>
      </div>
      <p className="mb-2 text-xs text-neutral-400">
        根据这张卡已有的种族、职业、姓氏生成设定，生成结果可修改后再填入。也可以用右下角的陪玩姬对话辅助填写。
      </p>
      <textarea
        className="w-full min-h-[72px] rounded-lg border border-purple-700/60 bg-[#1a1a1a] px-3 py-2 text-sm text-neutral-200 outline-none focus:border-purple-500 placeholder:text-neutral-600"
        placeholder="补充要求（可选），例如：性格温柔、有一段旅人经历…"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />
      <label className="mt-2 flex items-center gap-2 text-xs text-neutral-300">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
        保留抽到的种族、职业、姓氏
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {!busy ? (
          <button
            type="button"
            onClick={() => void generate()}
            className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500"
          >
            AI 生成设定
          </button>
        ) : (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="rounded-lg border border-neutral-600 px-4 py-1.5 text-sm text-neutral-200"
          >
            停止生成
          </button>
        )}
        <button
          type="button"
          disabled={!output.trim() || busy}
          onClick={apply}
          className="rounded-lg border border-purple-500/70 px-4 py-1.5 text-sm text-purple-200 hover:bg-purple-950/40 disabled:opacity-40"
        >
          填入角色卡
        </button>
        <Link href="/ai-generate" target="_blank" className="self-center text-xs text-neutral-500 hover:text-white">
          打开 AI生成角色 页面
        </Link>
      </div>
      {(output || busy) && (
        <textarea
          className="mt-2 w-full min-h-[140px] rounded-lg border border-neutral-700 bg-[#0c0c0c] px-3 py-2 font-mono text-xs text-neutral-300 outline-none"
          value={output}
          onChange={(e) => setOutput(e.target.value)}
          placeholder="生成中…"
        />
      )}
      {error && <p className="mt-2 break-all text-xs text-rose-400">{error}</p>}
      {msg && <p className="mt-2 text-xs text-emerald-300">{msg}</p>}
    </section>
  );
}

export default function GachaCardModal({
  target,
  onClose,
}: {
  target: GachaCardModalTarget;
  onClose: () => void;
}) {
  const { loaded, getCharacter, updateCharacter, reload } = useCharacters();
  const { worlds, createWorld, addFieldOption, optionsFor } = useWorldCatalog();
  const [tab, setTab] = useState<"sheet" | "gallery">("sheet");
  const [tries, setTries] = useState(0);

  const ownId = target.mode === "edit" ? target.characterId : "";
  const own = ownId ? getCharacter(ownId) : undefined;

  useEffect(() => {
    if (target.mode !== "edit" || !loaded || own || tries >= 10) return;
    const t = setTimeout(() => {
      reload().finally(() => setTries((n) => n + 1));
    }, 250);
    return () => clearTimeout(t);
  }, [target.mode, loaded, own, tries, reload]);

  // Let the existing 陪玩姬 assistant treat this card as the current character.
  useEffect(() => {
    if (target.mode !== "edit") return;
    setAiAssistTarget(target.characterId);
    return () => setAiAssistTarget("");
  }, [target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const readOnly = target.mode === "readonly";
  const character = readOnly ? target.character : own;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/75 p-2 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-2 w-full max-w-6xl rounded-2xl border border-neutral-700 bg-[#0c0b10] shadow-2xl">
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-neutral-800 bg-[#0c0b10]/95 px-4 py-3 backdrop-blur">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white">
              {character?.name || "角色卡"}
              <span className="ml-2 text-xs font-normal text-neutral-400">
                {readOnly
                  ? "作者 " + (target.ownerName || "未知") + " · 只读"
                  : target.created
                    ? "已根据抽卡结果新建 · 可编辑"
                    : "我的角色卡 · 可编辑"}
              </span>
            </h2>
            <p className="text-xs text-neutral-500">
              角色卡世界：{target.characterWorld}
              {!readOnly && " · 修改会自动保存"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!readOnly && own && (
              <Link
                href={"/character/" + encodeURIComponent(own.id)}
                target="_blank"
                className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
              >
                在角色页打开
              </Link>
            )}
            {readOnly && (
              <Link
                href={
                  "/shared-aresria/" +
                  encodeURIComponent(target.worldlineId) +
                  "/character/" +
                  encodeURIComponent(target.ownerId) +
                  "/" +
                  encodeURIComponent(target.character.id)
                }
                target="_blank"
                className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
              >
                在共用收藏中查看
              </Link>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-neutral-600 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800"
            >
              关闭，返回抽卡结果
            </button>
          </div>
        </div>

        <div className="space-y-4 p-3 sm:p-4">
          {!character ? (
            <p className="py-10 text-center text-sm text-neutral-500">
              {!loaded || tries < 10 ? "正在载入角色卡…" : "找不到这张角色卡，可能已被删除。"}
            </p>
          ) : (
            <>
              {readOnly ? (
                <p className="rounded-lg border border-sky-800/50 bg-sky-950/20 px-3 py-2 text-xs text-sky-100">
                  这是其他作者的角色卡，只能查看，不能修改。
                </p>
              ) : (
                <>
                  {target.created && (
                    <p className="rounded-lg border border-amber-800/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-100">
                      新角色卡还没有图片，暂不发放凑币；上传头像或图库图片并保存后，会按发布规则发放一次。
                    </p>
                  )}
                  <AiFillPanel
                    character={character}
                    keepOrigin={target.created}
                    onApply={(patch) => updateCharacter(character.id, patch)}
                  />
                </>
              )}

              <div className="flex gap-1 border-b border-neutral-800">
                {( 
                  [
                    ["sheet", "角色卡"],
                    ["gallery", "图库"],
                  ] as [typeof tab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={
                      "-mb-px border-b-2 px-4 py-2 text-sm transition " +
                      (tab === key
                        ? "border-purple-500 text-purple-300"
                        : "border-transparent text-neutral-400 hover:text-white")
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === "sheet" && (
                <CharacterSheet
                  character={character}
                  onChange={(updates) => {
                    if (!readOnly) updateCharacter(character.id, updates);
                  }}
                  editable={!readOnly}
                  worlds={worlds}
                  optionsFor={optionsFor}
                  onCreateWorld={createWorld}
                  onAddOption={addFieldOption}
                />
              )}
              {tab === "gallery" && (
                <>
                  <PromptBank
                    prompts={character.prompts || []}
                    appearance={character.appearance}
                    characterName={character.name}
                    onChange={(prompts) => {
                      if (!readOnly) updateCharacter(character.id, { prompts });
                    }}
                    onAppearanceChange={(appearance) => {
                      if (!readOnly) updateCharacter(character.id, { appearance });
                    }}
                    editable={!readOnly}
                  />
                  <Gallery
                    images={character.gallery || []}
                    onChange={(gallery) => {
                      if (!readOnly) updateCharacter(character.id, { gallery });
                    }}
                    editable={!readOnly}
                  />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
