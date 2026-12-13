/**
 * Browser-side compression for gallery uploads that would exceed the hosting
 * request-body limit.
 *
 * Vercel Functions reject request bodies over about 4.5 MB (measured on
 * oc.aresmoused.com: 4,400,000 bytes passes, 4,500,000 bytes returns
 * 413 FUNCTION_PAYLOAD_TOO_LARGE) before /api/upload runs. Files above
 * UPLOAD_COMPRESS_THRESHOLD are re-encoded in the browser, keeping the
 * original pixel dimensions; dimensions are only reduced if encoding alone
 * cannot get under the target size.
 */

/** Files at or below this size are uploaded unchanged. */
export const UPLOAD_COMPRESS_THRESHOLD = 4 * 1024 * 1024;

/** Target size for a compressed upload (leaves room for multipart overhead). */
export const UPLOAD_COMPRESS_TARGET = 3.8 * 1024 * 1024;

const WEBP_QUALITIES = [0.95, 0.92, 0.9, 0.86, 0.82, 0.78];
const JPEG_QUALITIES = [0.95, 0.92, 0.9, 0.86, 0.82, 0.78];
const MIN_SCALE = 0.25;

function rename(name: string, ext: string): string {
  const base =
    String(name || "image")
      .replace(/\.[^.]+$/, "")
      .slice(0, 80) || "image";
  return `${base}.${ext}`;
}

function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // fall through to <img>
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function sizeOf(src: ImageBitmap | HTMLImageElement): { w: number; h: number } {
  if ("naturalWidth" in src) {
    return { w: src.naturalWidth, h: src.naturalHeight };
  }
  return { w: src.width, h: src.height };
}

/**
 * Returns the file unchanged when it is small enough for one request.
 * Otherwise returns a WebP (or JPEG if the browser cannot encode WebP)
 * version under UPLOAD_COMPRESS_TARGET, at the original dimensions when
 * possible.
 */
export async function compressImageForUpload(file: File): Promise<File> {
  if (file.size <= UPLOAD_COMPRESS_THRESHOLD) return file;
  if (typeof document === "undefined") return file;

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await loadBitmap(file);
  } catch {
    throw new Error(
      "图片较大，需要先压缩才能上传，但浏览器无法读取这种图片格式，请先转成 PNG / JPG / WebP"
    );
  }
  const { w, h } = sizeOf(source);
  if (!w || !h) {
    throw new Error("图片较大，需要先压缩才能上传，但浏览器无法读取这张图片");
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 不可用，无法压缩图片");

  let best: Blob | null = null;
  const consider = (blob: Blob | null) => {
    if (blob?.size && (!best || blob.size < best.size)) best = blob;
    return !!blob?.size && blob.size <= UPLOAD_COMPRESS_TARGET;
  };

  for (let scale = 1; scale >= MIN_SCALE; scale *= 0.85) {
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    canvas.width = cw;
    canvas.height = ch;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(source, 0, 0, cw, ch);

    // Prefer WebP: keeps transparency and is usually smaller than JPEG.
    let webpSupported = true;
    for (const q of WEBP_QUALITIES) {
      const blob = await toBlob(canvas, "image/webp", q);
      if (!blob || blob.type !== "image/webp") {
        webpSupported = false;
        break;
      }
      if (consider(blob)) {
        return new File([blob], rename(file.name, "webp"), {
          type: "image/webp",
        });
      }
    }
    if (!webpSupported) {
      // JPEG has no alpha: paint white behind transparent pixels.
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, cw, ch);
      ctx.globalCompositeOperation = "source-over";
      for (const q of JPEG_QUALITIES) {
        const blob = await toBlob(canvas, "image/jpeg", q);
        if (!blob?.size) break;
        if (consider(blob)) {
          return new File([blob], rename(file.name, "jpg"), {
            type: "image/jpeg",
          });
        }
      }
    }
  }

  if ("close" in source && typeof source.close === "function") source.close();

  // Nothing reached the target: use the smallest result if it still fits
  // under the threshold, otherwise report a clear error.
  const fallback = best as Blob | null;
  if (fallback && fallback.size <= UPLOAD_COMPRESS_THRESHOLD) {
    const ext = fallback.type === "image/webp" ? "webp" : "jpg";
    return new File([fallback], rename(file.name, ext), { type: fallback.type });
  }
  throw new Error("图片压缩后仍然太大，无法上传，请先缩小图片再试");
}
