// Client-side product image optimization.
// All resizing/re-encoding runs in the browser via canvas + native codecs —
// the Supabase edge runtime cannot run native image libraries (no sharp),
// and the project's Image Transformations add-on is not enabled.

export interface OptimizedVariant {
  blob: Blob;
  width: number;
  height: number;
}

export interface CompressionResult {
  blob: Blob;
  width: number;
  height: number;
  originalSize: number;
  optimizedSize: number;
  skipped: boolean;
}

const MIME_WEBP = 'image/webp';
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

const isRasterImage = (file: File | Blob): boolean =>
  ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);

async function loadBitmap(file: File | Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
      // Safari < 15 and some browsers reject createImageBitmap on some blobs.
    } catch {
      // fall through to <img> decoding
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

function drawToCanvas(
  source: ImageBitmap | HTMLImageElement,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported in this browser');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, targetW, targetH);
  return canvas;
}

export function calculateTargetDimensions(
  srcW: number,
  srcH: number,
  maxSide: number,
): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) return { width: maxSide, height: maxSide };
  if (srcW <= maxSide && srcH <= maxSide) return { width: srcW, height: srcH };
  const ratio = Math.min(maxSide / srcW, maxSide / srcH);
  return { width: Math.round(srcW * ratio), height: Math.round(srcH * ratio) };
}

async function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => {
        if (!blob) {
          reject(new Error('Browser could not encode WebP'));
          return;
        }
        resolve(blob);
      },
      MIME_WEBP,
      quality,
    );
  });
}

/**
 * Compress an image file for upload: longest side capped at `maxSide`, encoded
 * as WebP at `quality`. Preserves aspect ratio and orientation. PNG
 * transparency survives the round trip (WebP supports alpha).
 * If the source is already small enough, returns it unchanged.
 */
export async function compressImageFile(
  file: File,
  maxSide: number,
  quality: number,
): Promise<CompressionResult> {
  if (!isRasterImage(file)) {
    throw new Error('Only JPEG, PNG and WebP images can be compressed');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large to process (over 20MB)');
  }

  const bitmap = await loadBitmap(file);
  const srcW = 'width' in bitmap ? bitmap.width : 0;
  const srcH = 'height' in bitmap ? bitmap.height : 0;
  const { width, height } = calculateTargetDimensions(srcW, srcH, maxSide);

  // Already small and already WebP? Keep the original bytes untouched.
  if (file.type === MIME_WEBP && srcW <= maxSide && srcH <= maxSide) {
    return {
      blob: file,
      width: srcW,
      height: srcH,
      originalSize: file.size,
      optimizedSize: file.size,
      skipped: true,
    };
  }

  const canvas = drawToCanvas(bitmap, srcW, srcH, width, height);
  let blob = await canvasToWebp(canvas, quality);
  // Rare encoders can produce a bigger file for tiny/flat images; fall back
  // gracefully rather than failing the upload.
  if (blob.size >= file.size && file.type === MIME_WEBP && width === srcW && height === srcH) {
    blob = file;
  }
  return {
    blob,
    width,
    height,
    originalSize: file.size,
    optimizedSize: blob.size,
    skipped: false,
  };
}

/** Detail image used on product pages: max 1200px side, WebP q0.85. */
export function compressDetail(file: File): Promise<CompressionResult> {
  return compressImageFile(file, 1200, 0.85);
}

/** Catalogue thumbnail: max 480px side, WebP q0.8. */
export function compressThumb(file: File): Promise<CompressionResult> {
  return compressImageFile(file, 480, 0.8);
}

/**
 * Generate both variants (detail + thumb) for the bulk workflow.
 * Transparency (PNG alpha) is preserved; JPEG sources are simply re-encoded.
 */
export async function generateVariants(
  file: File | Blob,
): Promise<{ detail: OptimizedVariant; thumb: OptimizedVariant }> {
  if (!isRasterImage(file)) {
    throw new Error('Only JPEG, PNG and WebP images can be optimized');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large to process (over 20MB)');
  }
  const bitmap = await loadBitmap(file);
  const srcW = 'width' in bitmap ? bitmap.width : 0;
  const srcH = 'height' in bitmap ? bitmap.height : 0;

  const detailDims = calculateTargetDimensions(srcW, srcH, 1200);
  const thumbDims = calculateTargetDimensions(srcW, srcH, 480);
  const detailCanvas = drawToCanvas(bitmap, srcW, srcH, detailDims.width, detailDims.height);
  const thumbCanvas = drawToCanvas(bitmap, srcW, srcH, thumbDims.width, thumbDims.height);
  const [detailBlob, thumbBlob] = await Promise.all([
    canvasToWebp(detailCanvas, 0.85),
    canvasToWebp(thumbCanvas, 0.8),
  ]);
  return {
    detail: { blob: detailBlob, width: detailDims.width, height: detailDims.height },
    thumb: { blob: thumbBlob, width: thumbDims.width, height: thumbDims.height },
  };
}

export const formatBytes = (bytes: number | null | undefined): string => {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};
