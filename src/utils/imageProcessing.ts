import type { ScannedPage } from '../types';
import { computeResizedDimensions, DEFAULT_MAX_EDGE, enhanceInkPixels } from './scannerLogic';

function generatePageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Cleanly stops every track on a MediaStream so the camera hardware LED turns off immediately.
 */
export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore individual track stop errors during teardown
      }
    });
  } catch {
    // Ignore stream teardown errors
  }
}

function renderSourceToPage(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  options: { enhanceInk: boolean; maxEdge?: number; jpegQuality?: number }
): ScannedPage {
  const { width, height } = computeResizedDimensions(
    sourceWidth,
    sourceHeight,
    options.maxEdge ?? DEFAULT_MAX_EDGE
  );
  const quality = options.jpegQuality ?? 0.88;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  ctx.drawImage(source, 0, 0, width, height);
  const originalDataUrl = canvas.toDataURL('image/jpeg', quality);

  // Compute ink-enhanced version so the user can toggle seamlessly
  const imageData = ctx.getImageData(0, 0, width, height);
  enhanceInkPixels(imageData.data);
  ctx.putImageData(imageData, 0, 0);
  const enhancedDataUrl = canvas.toDataURL('image/jpeg', quality);

  return {
    id: generatePageId(),
    originalDataUrl,
    enhancedDataUrl,
    width,
    height,
    rotation: 0,
    useEnhanced: options.enhanceInk,
    createdAt: Date.now(),
  };
}

export function captureVideoFrameToPage(
  video: HTMLVideoElement,
  options: { enhanceInk: boolean; maxEdge?: number }
): ScannedPage {
  const width = video.videoWidth || video.clientWidth || 1280;
  const height = video.videoHeight || video.clientHeight || 720;
  return renderSourceToPage(video, width, height, options);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export async function processImageBlobToPage(
  blob: Blob,
  options: { enhanceInk: boolean; maxEdge?: number }
): Promise<ScannedPage> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl);
    return renderSourceToPage(img, img.naturalWidth || img.width, img.naturalHeight || img.height, options);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function processImageUrlToPage(
  url: string,
  options: { enhanceInk: boolean; maxEdge?: number }
): Promise<ScannedPage> {
  const img = await loadImageElement(url);
  return renderSourceToPage(img, img.naturalWidth || img.width, img.naturalHeight || img.height, options);
}

/**
 * Produces a rotated JPEG dataUrl when the user rotates a page in the preview before re-extracting.
 */
export async function getActivePageDataUrl(page: ScannedPage): Promise<string> {
  const baseUrl = page.useEnhanced ? page.enhancedDataUrl : page.originalDataUrl;
  const normalizedRot = ((page.rotation % 360) + 360) % 360;
  if (normalizedRot === 0) return baseUrl;

  const img = await loadImageElement(baseUrl);
  const swap = normalizedRot === 90 || normalizedRot === 270;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? img.naturalHeight : img.naturalWidth;
  canvas.height = swap ? img.naturalWidth : img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return baseUrl;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normalizedRot * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas.toDataURL('image/jpeg', 0.88);
}
