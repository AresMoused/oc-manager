import type { Character } from "./types";
import type { WorldMeta } from "./worlds";
import type { WorldCatalog } from "./worldCatalog";
import type { LoreMap } from "./worldLore";
import type { Storyboard } from "./storyboard";
import { makeThumbnailFile } from "./imageThumb";
import { compressImageForUpload } from "./uploadCompress";

export interface AppData {
  characters: Character[];
  worlds: WorldMeta[];
  catalog: WorldCatalog;
  lore?: LoreMap;
  storyboards?: Storyboard[];
  updatedAt: string;
}

export async function fetchAppData(): Promise<AppData> {
  const res = await fetch("/api/data", { cache: "no-store" });
  if (!res.ok) throw new Error(`Fetch data failed: ${res.status}`);
  return res.json();
}

export async function putCharacters(characters: Character[]): Promise<AppData> {
  const res = await fetch("/api/data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ characters }),
  });
  if (!res.ok) throw new Error(`Save characters failed: ${res.status}`);
  return res.json();
}

export async function putWorlds(worlds: WorldMeta[]): Promise<AppData> {
  const res = await fetch("/api/data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ worlds }),
  });
  if (!res.ok) throw new Error(`Save worlds failed: ${res.status}`);
  return res.json();
}

export async function putCatalog(catalog: WorldCatalog): Promise<AppData> {
  const res = await fetch("/api/data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalog }),
  });
  if (!res.ok) throw new Error(`Save catalog failed: ${res.status}`);
  return res.json();
}

export async function migrateLocalToServer(payload: {
  characters: Character[];
  worlds: WorldMeta[];
  catalog: WorldCatalog;
}): Promise<AppData> {
  const res = await fetch("/api/data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, replace: true }),
  });
  if (!res.ok) throw new Error(`Migrate failed: ${res.status}`);
  return res.json();
}

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/avif",
  "image/heic",
  "image/heif",
]);

export function assertImageFile(file: File): void {
  const type = (file.type || "").toLowerCase();
  const looksImage =
    ALLOWED_IMAGE_TYPES.has(type) ||
    (type.startsWith("image/") && type !== "image/svg+xml");
  if (!looksImage) {
    throw new Error("只能上传图片（png / jpg / gif / webp 等）");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("图片不能超过 10MB");
  }
}

export async function uploadImage(file: File): Promise<string> {
  assertImageFile(file);
  // Large files are compressed in the browser first; Vercel rejects request
  // bodies over about 4.5 MB with 413 before /api/upload runs.
  const payload = await compressImageForUpload(file);
  const form = new FormData();
  form.append("file", payload);
  const res = await fetch("/api/upload", { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (!err.error && res.status === 413) {
      throw new Error("上传失败：图片太大，服务器拒绝接收（413）");
    }
    throw new Error(err.error || `Upload failed: ${res.status}`);
  }
  const data = await res.json();
  return data.url as string;
}

export async function uploadImageWithThumb(
  file: File
): Promise<{ url: string; thumbUrl: string }> {
  assertImageFile(file);
  const url = await uploadImage(file);
  try {
    const thumbFile = await makeThumbnailFile(file, { nameHint: file.name || "image" });
    const thumbUrl = await uploadImage(thumbFile);
    return { url, thumbUrl };
  } catch (error) {
    console.warn("thumbnail upload failed, falling back to original", error);
    return { url, thumbUrl: url };
  }
}
