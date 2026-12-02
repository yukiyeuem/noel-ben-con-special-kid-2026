import {CANVAS_SIZE, EXPORT_SIZE, PHOTO_BLEED, PHOTO_RECT, PHOTO_TOP_RADIUS} from './campaign';

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface PhotoTransform {
  rotation: RotationDegrees;
  zoom: number;
  /** Offset in 1080px canvas coordinates relative to PHOTO_RECT center */
  cx: number;
  /** Offset in 1080px canvas coordinates relative to PHOTO_RECT center */
  cy: number;
}

export interface LoadedPhoto {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  isLowResolution: boolean;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3.5;
const MAX_WORKING_EDGE = 2600;
const LOW_RES_THRESHOLD = 700;

export const INITIAL_TRANSFORM: PhotoTransform = {
  rotation: 0,
  zoom: 1,
  cx: 0,
  cy: 0,
};

const SUPPORTED_EXTENSIONS = /\.(jpe?g|png|webp|heic|heif|bmp|gif|avif)$/i;

export async function loadNormalizedImage(file: File): Promise<LoadedPhoto> {
  const hasImageMime = Boolean(file.type && file.type.startsWith('image/'));
  const hasImageExt = SUPPORTED_EXTENSIONS.test(file.name);
  if (!hasImageMime && !hasImageExt) {
    throw new Error('Định dạng ảnh chưa được hỗ trợ, ba mẹ vui lòng chọn ảnh JPG hoặc PNG nhé!');
  }

  let source: CanvasImageSource;
  let origW = 0;
  let origH = 0;
  let cleanup: (() => void) | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'});
        source = bitmap;
        origW = bitmap.width;
        origH = bitmap.height;
        cleanup = () => bitmap.close();
      } catch {
        // Fallback for browsers that do not support imageOrientation option or specific formats
        const fallback = await loadViaImageElement(file);
        source = fallback.img;
        origW = fallback.width;
        origH = fallback.height;
        cleanup = fallback.cleanup;
      }
    } else {
      const fallback = await loadViaImageElement(file);
      source = fallback.img;
      origW = fallback.width;
      origH = fallback.height;
      cleanup = fallback.cleanup;
    }

    if (origW <= 0 || origH <= 0) {
      throw new Error('INVALID_DIMENSIONS');
    }

    // Downscale working copy to <= 2000px longest edge to prevent iOS Safari tab crash on 15-25MB photos
    const longEdge = Math.max(origW, origH);
    const scale = longEdge > MAX_WORKING_EDGE ? MAX_WORKING_EDGE / longEdge : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const offscreen = document.createElement('canvas');
    offscreen.width = targetW;
    offscreen.height = targetH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) {
      throw new Error('CANVAS_CONTEXT_UNAVAILABLE');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetW, targetH);

    return {
      canvas: offscreen,
      width: targetW,
      height: targetH,
      originalWidth: origW,
      originalHeight: origH,
      isLowResolution: Math.min(origW, origH) < LOW_RES_THRESHOLD,
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Định dạng')) {
      throw err;
    }
    throw new Error('Định dạng ảnh chưa được hỗ trợ, ba mẹ vui lòng chọn ảnh JPG hoặc PNG nhé!');
  } finally {
    if (cleanup) cleanup();
  }
}

function loadViaImageElement(file: File): Promise<{img: HTMLImageElement; width: number; height: number; cleanup: () => void}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('IMAGE_LOAD_ERROR'));
    };
    img.src = objectUrl;
  });
}

/**
 * Returns the effective width and height of the image after applying a 90-degree step rotation.
 */
function getRotatedDimensions(imgW: number, imgH: number, rotation: RotationDegrees): {w: number; h: number} {
  if (rotation === 90 || rotation === 270) {
    return {w: imgH, h: imgW};
  }
  return {w: imgW, h: imgH};
}

/**
 * Computes the base scale required so the rotated photo completely covers
 * PHOTO_RECT expanded by PHOTO_BLEED on all 4 sides.
 */
export function computeCoverScale(imgW: number, imgH: number, rotation: RotationDegrees): number {
  const {w, h} = getRotatedDimensions(imgW, imgH, rotation);
  const targetW = PHOTO_RECT.w + PHOTO_BLEED * 2;
  const targetH = PHOTO_RECT.h + PHOTO_BLEED * 2;
  return Math.max(targetW / w, targetH / h);
}

/**
 * Strictly clamps zoom and center offset so the photo always covers
 * PHOTO_RECT + PHOTO_BLEED with zero blank gaps.
 */
export function clampTransform(state: PhotoTransform, imgW: number, imgH: number): PhotoTransform {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, state.zoom));
  const baseScale = computeCoverScale(imgW, imgH, state.rotation);
  const totalScale = baseScale * zoom;
  const {w: rotW, h: rotH} = getRotatedDimensions(imgW, imgH, state.rotation);

  const drawnW = rotW * totalScale;
  const drawnH = rotH * totalScale;
  const targetW = PHOTO_RECT.w + PHOTO_BLEED * 2;
  const targetH = PHOTO_RECT.h + PHOTO_BLEED * 2;

  const maxOffsetX = Math.max(0, (drawnW - targetW) / 2);
  const maxOffsetY = Math.max(0, (drawnH - targetH) / 2);

  return {
    rotation: state.rotation,
    zoom,
    cx: Math.min(maxOffsetX, Math.max(-maxOffsetX, state.cx)),
    cy: Math.min(maxOffsetY, Math.max(-maxOffsetY, state.cy)),
  };
}

function buildClipPath(ctx: CanvasRenderingContext2D) {
  const x = PHOTO_RECT.x - PHOTO_BLEED;
  const y = PHOTO_RECT.y - PHOTO_BLEED;
  const w = PHOTO_RECT.w + PHOTO_BLEED * 2;
  const h = PHOTO_RECT.h + PHOTO_BLEED * 2;
  const r = PHOTO_TOP_RADIUS;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders the 2-layer composite (clipped photo underneath + transparent frame on top)
 * using normalized 1080x1080 coordinates so preview and exported PNG match 100%.
 */
export function renderFramedPhoto(
  ctx: CanvasRenderingContext2D,
  photo: LoadedPhoto | null,
  frameImg: HTMLImageElement | null,
  transform: PhotoTransform,
  outputSize: number,
  debug: boolean = false,
): void {
  const ratio = outputSize / CANVAS_SIZE;
  ctx.save();
  ctx.clearRect(0, 0, outputSize, outputSize);
  ctx.scale(ratio, ratio);

  // Solid festive red backing for outer top region (covers any 1px outer border alpha)
  ctx.fillStyle = '#B70E11';
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE * 0.86);
  // Neutral backing behind the photo window when no image is selected yet
  ctx.fillStyle = '#FAF7F5';
  ctx.fillRect(PHOTO_RECT.x - PHOTO_BLEED, PHOTO_RECT.y - PHOTO_BLEED, PHOTO_RECT.w + PHOTO_BLEED * 2, PHOTO_RECT.h + PHOTO_BLEED * 2);

  // Layer 1: Clipped user photo underneath the frame
  if (photo) {
    const safe = clampTransform(transform, photo.width, photo.height);
    const baseScale = computeCoverScale(photo.width, photo.height, safe.rotation);
    const totalScale = baseScale * safe.zoom;
    const centerX = PHOTO_RECT.x + PHOTO_RECT.w / 2 + safe.cx;
    const centerY = PHOTO_RECT.y + PHOTO_RECT.h / 2 + safe.cy;

    ctx.save();
    buildClipPath(ctx);
    ctx.clip();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(centerX, centerY);
    ctx.rotate((safe.rotation * Math.PI) / 180);
    ctx.scale(totalScale, totalScale);
    ctx.drawImage(photo.canvas, -photo.width / 2, -photo.height / 2);
    ctx.restore();
  }

  // Layer 2: Transparent Noel Hổ Max frame on top (ribbon, red bow, candy cane overlap photo)
  if (frameImg && frameImg.complete && frameImg.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frameImg, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
  }

  // Optional ?debug=1 alignment overlay
  if (debug) {
    ctx.save();
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.strokeStyle = '#06B6D4';
    ctx.strokeRect(PHOTO_RECT.x, PHOTO_RECT.y, PHOTO_RECT.w, PHOTO_RECT.h);

    ctx.lineWidth = 2;
    ctx.strokeStyle = '#F59E0B';
    ctx.strokeRect(
      PHOTO_RECT.x - PHOTO_BLEED,
      PHOTO_RECT.y - PHOTO_BLEED,
      PHOTO_RECT.w + PHOTO_BLEED * 2,
      PHOTO_RECT.h + PHOTO_BLEED * 2,
    );

    const cx = PHOTO_RECT.x + PHOTO_RECT.w / 2;
    const cy = PHOTO_RECT.y + PHOTO_RECT.h / 2;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#06B6D4';
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy);
    ctx.lineTo(cx + 24, cy);
    ctx.moveTo(cx, cy - 24);
    ctx.lineTo(cx, cy + 24);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export function exportFramedPngBlob(
  photo: LoadedPhoto,
  frameImg: HTMLImageElement,
  transform: PhotoTransform,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = EXPORT_SIZE;
    exportCanvas.height = EXPORT_SIZE;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Không thể khởi tạo bộ xử lý ảnh trên trình duyệt.'));
      return;
    }

    renderFramedPhoto(ctx, photo, frameImg, transform, EXPORT_SIZE, false);
    exportCanvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Không thể xuất file ảnh PNG. Ba mẹ vui lòng thử lại nhé!'));
          return;
        }
        resolve(blob);
      },
      'image/png',
    );
  });
}
