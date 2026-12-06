import type { Worker } from 'tesseract.js';
import type { OutputFormat, ScanLanguageCode } from '../types';
import { getScanLanguageOption, getTesseractLangCode } from './languages';
import { combineLocalPages, formatLocalOcrText } from './localOcrFormat';

const LOCAL_OCR_READY_KEY = 'inksnap_local_ocr_ready_v1';
const LOCAL_OCR_LANGS_KEY = 'inksnap_local_ocr_langs_v2';

export interface LocalOcrProgress {
  status: string;
  progress: number; // 0..100
  pageIndex?: number;
  totalPages?: number;
}

let workerPromise: Promise<Worker> | null = null;
let loadedTessLang: string | null = null;
let activeProgressCallback: ((update: LocalOcrProgress) => void) | null = null;

export function getCachedLocalLangCodes(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_OCR_LANGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string');
      }
    }
    if (localStorage.getItem(LOCAL_OCR_READY_KEY) === '1') {
      return ['eng'];
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

export function isLocalOcrCached(scanLang?: ScanLanguageCode): boolean {
  const cached = new Set(getCachedLocalLangCodes());
  if (!scanLang) {
    return cached.size > 0;
  }
  const requiredParts = getTesseractLangCode(scanLang).split('+');
  return requiredParts.every((part) => cached.has(part));
}

function markLocalLangCached(tessLang: string): void {
  try {
    const existing = new Set(getCachedLocalLangCodes());
    for (const part of tessLang.split('+')) {
      if (part) existing.add(part);
    }
    localStorage.setItem(LOCAL_OCR_LANGS_KEY, JSON.stringify([...existing]));
    localStorage.setItem(LOCAL_OCR_READY_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

function humanizeTesseractStatus(rawStatus: string, langLabel: string): string {
  const s = rawStatus.toLowerCase();
  if (s.includes('loading tesseract core')) return 'Loading local OCR engine…';
  if (s.includes('initializing tesseract')) return 'Starting on-device OCR…';
  if (s.includes('loading language traineddata')) return `Caching ${langLabel} offline model…`;
  if (s.includes('initializing api')) return 'Preparing local recognizer…';
  if (s.includes('recognizing text')) return `Reading ${langLabel} locally on device…`;
  return 'Processing on device…';
}

async function getOrCreateWorker(
  scanLang: ScanLanguageCode,
  onProgress?: (update: LocalOcrProgress) => void
): Promise<Worker> {
  activeProgressCallback = onProgress ?? null;
  const tessLang = getTesseractLangCode(scanLang);
  const langLabel = getScanLanguageOption(scanLang).label;

  if (workerPromise && loadedTessLang !== tessLang) {
    const previousPromise = workerPromise;
    workerPromise = null;
    loadedTessLang = null;
    try {
      const prevWorker = await previousPromise;
      await prevWorker.terminate();
    } catch {
      // Ignore cleanup errors when switching language packs
    }
  }

  if (!workerPromise) {
    loadedTessLang = tessLang;
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(tessLang, 1, {
        logger: (message) => {
          if (!activeProgressCallback) return;
          const pct = Math.max(0, Math.min(100, Math.round((message.progress ?? 0) * 100)));
          activeProgressCallback({
            status: humanizeTesseractStatus(message.status ?? '', langLabel),
            progress: pct,
          });
        },
      });
      markLocalLangCached(tessLang);
      return worker;
    })().catch((err) => {
      workerPromise = null;
      loadedTessLang = null;
      throw err;
    });
  }

  return workerPromise;
}

/**
 * Downloads and caches the WebAssembly OCR core and language traineddata into the
 * browser/PWA cache so future scans work 100% locally offline on mobile and Windows.
 */
export async function prepareLocalOcrEngine(
  scanLang: ScanLanguageCode = 'hi-en',
  onProgress?: (update: LocalOcrProgress) => void
): Promise<void> {
  await getOrCreateWorker(scanLang, onProgress);
  const langLabel = getScanLanguageOption(scanLang).label;
  onProgress?.({ status: `${langLabel} offline OCR ready on this device`, progress: 100 });
}

/**
 * Runs OCR 100% locally in the browser/PWA across 1..5 page data URLs with zero server calls.
 */
export async function extractPagesLocally(
  pageDataUrls: readonly string[],
  format: OutputFormat,
  scanLang: ScanLanguageCode = 'auto',
  onProgress?: (update: LocalOcrProgress) => void
): Promise<string> {
  if (pageDataUrls.length === 0) return '';

  const totalPages = pageDataUrls.length;
  const worker = await getOrCreateWorker(scanLang, onProgress);

  const pageResults: string[] = [];
  for (let i = 0; i < totalPages; i++) {
    activeProgressCallback = (update) => {
      onProgress?.({
        status:
          totalPages > 1
            ? `Reading page ${i + 1} of ${totalPages} locally…`
            : update.status,
        progress: update.progress,
        pageIndex: i + 1,
        totalPages,
      });
    };

    const result = await worker.recognize(pageDataUrls[i]);
    const formatted = formatLocalOcrText(result.data.text ?? '', format);
    if (formatted) {
      pageResults.push(formatted);
    }
  }

  activeProgressCallback = null;
  return combineLocalPages(pageResults);
}
