export const MAX_PAGES = 5;
export const DEFAULT_MAX_EDGE = 1800;

export interface Dimensions {
  width: number;
  height: number;
}

export interface TextStats {
  words: number;
  characters: number;
  lines: number;
}

/**
 * Computes aspect-ratio-preserving dimensions capped at maxEdge on the longest side.
 * Never upscales images that are already smaller than maxEdge.
 */
export function computeResizedDimensions(
  width: number,
  height: number,
  maxEdge: number = DEFAULT_MAX_EDGE
): Dimensions {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxEdge) {
    return { width: safeW, height: safeH };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Adaptive ink enhancement on an RGBA pixel buffer (mutates in place and returns buffer).
 * Estimates paper white point (92nd percentile luminance) and dark ink floor (5th percentile),
 * stretches contrast cleanly so dim desk lighting becomes bright paper with crisp dark ink.
 */
export function enhanceInkPixels(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount === 0) return rgba;

  const histogram = new Uint32Array(256);
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
    histogram[lum]++;
  }

  const lowTarget = Math.floor(pixelCount * 0.04);
  const highTarget = Math.floor(pixelCount * 0.90);

  let cumulative = 0;
  let blackPoint = 20;
  let whitePoint = 235;
  let foundLow = false;

  for (let v = 0; v < 256; v++) {
    cumulative += histogram[v];
    if (!foundLow && cumulative >= lowTarget) {
      blackPoint = v;
      foundLow = true;
    }
    if (cumulative >= highTarget) {
      whitePoint = v;
      break;
    }
  }

  // Avoid extreme division on flat/solid images
  const range = Math.max(40, whitePoint - blackPoint);

  for (let i = 0; i < rgba.length; i += 4) {
    // Preserve subtle ink tint (e.g. blue pen) while whitening paper background
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    const norm = Math.max(0, Math.min(1, (lum - blackPoint) / range));
    // Gentle S-curve gamma that darkens ink strokes (<0.55) and pushes paper (>0.78) clean white
    const curved = norm > 0.82 ? 0.94 + (norm - 0.82) * 0.33 : Math.pow(norm, 1.18);
    const targetLum = Math.max(0, Math.min(255, curved * 255));
    const ratio = lum > 1 ? targetLum / lum : 1;

    // Blend slightly toward neutral luminance on bright background to remove yellow lamp cast
    const desat = norm > 0.72 ? 0.75 : 0.25;
    for (let c = 0; c < 3; c++) {
      const scaled = rgba[i + c] * ratio;
      const mixed = scaled * (1 - desat) + targetLum * desat;
      rgba[i + c] = Math.max(0, Math.min(255, Math.round(mixed)));
    }
  }

  return rgba;
}

export function addPageToBatch<T>(
  pages: readonly T[],
  newPage: T,
  maxPages: number = MAX_PAGES
): { pages: T[]; added: boolean } {
  if (pages.length >= maxPages) {
    return { pages: [...pages], added: false };
  }
  return { pages: [...pages, newPage], added: true };
}

export function removePageFromBatch<T extends { id: string }>(
  pages: readonly T[],
  id: string
): T[] {
  return pages.filter((p) => p.id !== id);
}

export function computeTextStats(text: string): TextStats {
  const trimmed = text.trim();
  if (!trimmed) {
    return { words: 0, characters: 0, lines: 0 };
  }
  const words = trimmed
    .split(/\s+/)
    .filter((token) => /[A-Za-z0-9\p{L}\p{N}]/u.test(token)).length;
  const lines = trimmed.split(/\r?\n/).length;
  return {
    words,
    characters: text.length,
    lines,
  };
}

export function deriveNoteTitle(text: string): string {
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').trim())
    .find((line) => line.length > 0);
  if (!firstLine) return 'Untitled Scan';
  return firstLine.length > 56 ? `${firstLine.slice(0, 55).trimEnd()}…` : firstLine;
}

export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
