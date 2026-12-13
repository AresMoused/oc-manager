/**
 * Character card currently open in an in-page popup (e.g. from a gacha result).
 * The 陪玩姬 dock uses it as the "current character" when the URL is not a
 * /character/<id> page, so AI-assisted edits target the popup card.
 */
let targetId = "";
const listeners = new Set<() => void>();

export function setAiAssistTarget(id: string) {
  const next = String(id || "");
  if (next === targetId) return;
  targetId = next;
  listeners.forEach((l) => l());
}

export function getAiAssistTarget(): string {
  return targetId;
}

export function subscribeAiAssistTarget(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
