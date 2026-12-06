import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  Languages,
  Loader2,
  Lock,
  RefreshCw,
  Settings,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ActiveTab,
  OcrEngineMode,
  OutputFormat,
  PinStatus,
  ScanHistoryItem,
  ScanLanguageCode,
  ScannedPage,
  TranslateTargetCode,
} from './types';
import { CameraScanner } from './components/CameraScanner';
import { DownloadView } from './components/DownloadView';
import { HistoryView } from './components/HistoryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinLockScreen } from './components/PinLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { ZoomablePageViewer } from './components/ZoomablePageViewer';
import {
  getActivePageDataUrl,
  processImageBlobToPage,
  processImageUrlToPage,
} from './utils/imageProcessing';
import {
  detectContainsDevanagari,
  getScanLanguageOption,
  getTranslateTargetOption,
  normalizeScanLanguage,
  SCAN_LANGUAGES,
  TRANSLATE_TARGETS,
} from './utils/languages';
import { extractPagesLocally, type LocalOcrProgress } from './utils/localOcr';
import {
  addPageToBatch,
  computeTextStats,
  deriveNoteTitle,
  MAX_PAGES,
  removePageFromBatch,
} from './utils/scannerLogic';

const SAMPLE_NOTE_IMAGE = '/src/assets/images/sample_handwritten_note_1796377732502.jpg';
const HISTORY_STORAGE_KEY = 'inksnap_scan_history_v1';
const PREFS_STORAGE_KEY = 'inksnap_prefs_v1';

interface StoredPrefs {
  defaultEnhanceInk: boolean;
  defaultFormat: OutputFormat;
  monospaceEditor: boolean;
  ocrEngine: OcrEngineMode;
  scanLanguage: ScanLanguageCode;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
      return {
        defaultEnhanceInk: typeof parsed.defaultEnhanceInk === 'boolean' ? parsed.defaultEnhanceInk : true,
        defaultFormat:
          parsed.defaultFormat === 'markdown' || parsed.defaultFormat === 'bullets'
            ? parsed.defaultFormat
            : 'verbatim',
        monospaceEditor: Boolean(parsed.monospaceEditor),
        ocrEngine:
          parsed.ocrEngine === 'local' || parsed.ocrEngine === 'cloud' ? parsed.ocrEngine : 'auto',
        scanLanguage: normalizeScanLanguage(parsed.scanLanguage),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    defaultEnhanceInk: true,
    defaultFormat: 'verbatim',
    monospaceEditor: false,
    ocrEngine: 'auto',
    scanLanguage: 'auto',
  };
}

function loadHistory(): ScanHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 25);
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');

  // Scanner preferences
  const [defaultEnhanceInk, setDefaultEnhanceInk] = useState(initialPrefs.defaultEnhanceInk);
  const [format, setFormat] = useState<OutputFormat>(initialPrefs.defaultFormat);
  const [monospaceEditor, setMonospaceEditor] = useState(initialPrefs.monospaceEditor);
  const [ocrEngine, setOcrEngine] = useState<OcrEngineMode>(initialPrefs.ocrEngine);
  const [scanLanguage, setScanLanguage] = useState<ScanLanguageCode>(initialPrefs.scanLanguage);

  // PIN Auth state (session token kept strictly in React memory — never localStorage)
  const [pinStatus, setPinStatus] = useState<PinStatus>({
    enabled: false,
    source: 'none',
    unlocked: true,
  });
  const [pinChecked, setPinChecked] = useState(false);
  const sessionTokenRef = useRef<string>('');

  // Active scan workspace state
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [extractedText, setExtractedText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractStatusNote, setExtractStatusNote] = useState<string | null>(null);
  const [lastUsedEngine, setLastUsedEngine] = useState<'local' | 'cloud' | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);

  // Translation state (preserves original script e.g. Hindi alongside English translation)
  const [translateTarget, setTranslateTarget] = useState<TranslateTargetCode>('en');
  const [translatedText, setTranslatedText] = useState('');
  const [translatedTo, setTranslatedTo] = useState<TranslateTargetCode | null>(null);
  const [editorView, setEditorView] = useState<'original' | 'translated'>('original');
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  // Viewfinder & interactions
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraAppendMode, setCameraAppendMode] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Local scan history
  const [history, setHistory] = useState<ScanHistoryItem[]>(() => loadHistory());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);

  // Persist user preferences
  useEffect(() => {
    try {
      const payload: StoredPrefs = {
        defaultEnhanceInk,
        defaultFormat: format,
        monospaceEditor,
        ocrEngine,
        scanLanguage,
      };
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [defaultEnhanceInk, format, monospaceEditor, ocrEngine, scanLanguage]);

  // Persist history
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 25)));
    } catch {
      // Ignore quota errors
    }
  }, [history]);

  // Fetch initial PIN lock status from server
  const refreshPinStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (sessionTokenRef.current) {
        headers.Authorization = `Bearer ${sessionTokenRef.current}`;
      }
      const res = await fetch('/api/pin/status', { headers });
      if (res.ok) {
        const data = (await res.json()) as PinStatus;
        setPinStatus(data);
      }
    } catch {
      // Offline or unreachable server — keep unlocked for local history reading
    } finally {
      setPinChecked(true);
    }
  }, []);

  useEffect(() => {
    void refreshPinStatus();
  }, [refreshPinStatus]);

  const handleUnlockPin = useCallback(async (pin: string) => {
    const res = await fetch('/api/pin/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = (await res.json()) as {
      unlocked?: boolean;
      token?: string;
      status?: PinStatus;
      error?: string;
    };
    if (!res.ok || !data.unlocked) {
      return { ok: false, error: data.error ?? 'Incorrect PIN.' };
    }
    sessionTokenRef.current = data.token ?? '';
    if (data.status) {
      setPinStatus(data.status);
    } else {
      setPinStatus((prev) => ({ ...prev, unlocked: true }));
    }
    return { ok: true };
  }, []);

  const handleConfigurePin = useCallback(
    async (params: { enabled: boolean; newPin?: string }) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (sessionTokenRef.current) {
        headers.Authorization = `Bearer ${sessionTokenRef.current}`;
      }
      const res = await fetch('/api/pin/configure', {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
      const data = (await res.json()) as {
        status?: PinStatus;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.status) {
        return { ok: false, error: data.error ?? 'Could not update PIN settings.' };
      }
      sessionTokenRef.current = data.token ?? '';
      setPinStatus(data.status);
      return { ok: true };
    },
    []
  );

  const handleLockNow = useCallback(async () => {
    const headers: Record<string, string> = {};
    if (sessionTokenRef.current) {
      headers.Authorization = `Bearer ${sessionTokenRef.current}`;
    }
    try {
      const res = await fetch('/api/pin/lock', { method: 'POST', headers });
      if (res.ok) {
        const next = (await res.json()) as PinStatus;
        setPinStatus(next);
      } else {
        setPinStatus((prev) => ({ ...prev, unlocked: false }));
      }
    } catch {
      setPinStatus((prev) => ({ ...prev, unlocked: false }));
    } finally {
      sessionTokenRef.current = '';
      setCameraOpen(false);
    }
  }, []);

  // Core extraction pipeline: supports Cloud AI, Local On-Device OCR (offline), Auto fallback, and any language
  const runExtraction = useCallback(
    async (
      targetPages: ScannedPage[],
      targetFormat: OutputFormat,
      overrideEngine?: OcrEngineMode,
      overrideLanguage?: ScanLanguageCode
    ) => {
      if (targetPages.length === 0) return;
      const engine = overrideEngine ?? ocrEngine;
      const lang = overrideLanguage ?? scanLanguage;
      setIsExtracting(true);
      setExtractError(null);
      setTranslateError(null);
      setExtractStatusNote(null);

      const saveResultToHistory = (text: string, usedEngine: 'local' | 'cloud') => {
        setExtractedText(text);
        setTranslatedText('');
        setTranslatedTo(null);
        setEditorView('original');
        setLastUsedEngine(usedEngine);
        const firstThumb = targetPages[0].useEnhanced
          ? targetPages[0].enhancedDataUrl
          : targetPages[0].originalDataUrl;
        const entry: ScanHistoryItem = {
          id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: deriveNoteTitle(text),
          text,
          language: lang,
          format: targetFormat,
          pageCount: targetPages.length,
          thumbnailDataUrl: firstThumb.length < 350_000 ? firstThumb : '',
          createdAt: Date.now(),
        };
        setHistory((prev) => [entry, ...prev].slice(0, 25));
      };

      const runLocalPipeline = async (pageDataUrls: string[]) => {
        const langLabel = getScanLanguageOption(lang).label;
        setExtractStatusNote(`Starting local ${langLabel} OCR…`);
        const text = await extractPagesLocally(
          pageDataUrls,
          targetFormat,
          lang,
          (update: LocalOcrProgress) => {
            setExtractStatusNote(
              update.progress > 0 && update.progress < 100
                ? `${update.status} (${update.progress}%)`
                : update.status
            );
          }
        );
        if (!text.trim()) {
          setExtractError(
            'Local OCR could not detect readable text. Try selecting the document language, enabling Ink Enhance, or switching to Cloud AI when online.'
          );
          return;
        }
        saveResultToHistory(text, 'local');
      };

      try {
        const pageDataUrls = await Promise.all(
          targetPages.map((page) => getActivePageDataUrl(page))
        );

        const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
        const shouldUseLocalFirst = engine === 'local' || (engine === 'auto' && isOffline);

        if (shouldUseLocalFirst) {
          await runLocalPipeline(pageDataUrls);
          return;
        }

        // Cloud AI path (supports any language in native script including Hindi Devanagari)
        const langLabel =
          lang === 'auto' ? 'text' : `${getScanLanguageOption(lang).nativeLabel} text`;
        setExtractStatusNote(
          `Reading ${langLabel} across ${targetPages.length} ${
            targetPages.length === 1 ? 'page' : 'pages'
          }…`
        );

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (sessionTokenRef.current) {
          headers.Authorization = `Bearer ${sessionTokenRef.current}`;
        }

        try {
          const res = await fetch('/api/extract', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              pages: pageDataUrls.map((dataUrl) => ({ dataUrl })),
              format: targetFormat,
              language: lang,
            }),
          });

          const payload = (await res.json().catch(() => ({}))) as {
            text?: string;
            error?: string;
            pinRequired?: boolean;
          };

          if (res.status === 401 && payload.pinRequired) {
            sessionTokenRef.current = '';
            setPinStatus((prev) => ({ ...prev, enabled: true, unlocked: false }));
            setExtractError('PIN lock is active. Unlock InkSnap or switch to Local OCR.');
            return;
          }

          if (!res.ok || !payload.text) {
            if (engine === 'auto' && (res.status >= 500 || res.status === 429)) {
              await runLocalPipeline(pageDataUrls);
              return;
            }
            setExtractError(payload.error ?? 'Text extraction failed. Please try again.');
            return;
          }

          saveResultToHistory(payload.text, 'cloud');
        } catch {
          // Automatic offline fallback in Auto mode
          if (engine === 'auto') {
            try {
              await runLocalPipeline(pageDataUrls);
              return;
            } catch {
              setExtractError(
                'Offline local OCR model is not cached yet. Open the Download tab while online once to cache it for offline use.'
              );
              return;
            }
          }
          setExtractError('Network error while extracting text. Switch to Local OCR or retry online.');
        }
      } catch {
        setExtractError(
          'Local OCR could not start. Make sure the offline language pack is cached in the Download tab.'
        );
      } finally {
        setIsExtracting(false);
        setExtractStatusNote(null);
      }
    },
    [ocrEngine, scanLanguage]
  );

  // Translate extracted text (e.g., Hindi -> English or any language -> target language)
  const handleTranslate = useCallback(
    async (overrideTarget?: TranslateTargetCode) => {
      const sourceText = extractedText.trim();
      if (!sourceText || isTranslating) return;

      const target = overrideTarget ?? translateTarget;
      setTranslateTarget(target);
      setIsTranslating(true);
      setTranslateError(null);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsTranslating(false);
        setTranslateError(
          'Translation requires an internet connection. Your original scanned text is saved locally.'
        );
        return;
      }

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (sessionTokenRef.current) {
          headers.Authorization = `Bearer ${sessionTokenRef.current}`;
        }

        const res = await fetch('/api/translate', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            text: sourceText,
            targetLanguage: target,
            format,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          translatedText?: string;
          targetLanguage?: TranslateTargetCode;
          error?: string;
          pinRequired?: boolean;
        };

        if (res.status === 401 && payload.pinRequired) {
          sessionTokenRef.current = '';
          setPinStatus((prev) => ({ ...prev, enabled: true, unlocked: false }));
          setTranslateError('PIN lock is active. Unlock InkSnap to translate.');
          return;
        }

        if (!res.ok || !payload.translatedText) {
          setTranslateError(payload.error ?? 'Translation failed. Please try again.');
          return;
        }

        const converted = payload.translatedText;
        setTranslatedText(converted);
        setTranslatedTo(target);
        setEditorView('translated');

        // Attach translation to the matching top history item if present
        setHistory((prev) => {
          if (prev.length > 0 && prev[0].text === extractedText) {
            const updated = [...prev];
            updated[0] = {
              ...updated[0],
              translatedText: converted,
              translatedTo: target,
            };
            return updated;
          }
          return prev;
        });
      } catch {
        setTranslateError('Network error while translating. Check your connection and retry.');
      } finally {
        setIsTranslating(false);
      }
    },
    [extractedText, format, isTranslating, translateTarget]
  );

  // Ingest image blobs from upload, drag-drop, or Ctrl+V paste
  const ingestImageBlobs = useCallback(
    async (blobs: Blob[], append: boolean = false) => {
      const imageBlobs = blobs.filter((b) => b.type.startsWith('image/'));
      if (imageBlobs.length === 0) return;

      setActiveTab('scanner');
      setExtractError(null);

      const currentPages = append ? pages : [];
      const slotsLeft = MAX_PAGES - currentPages.length;
      if (slotsLeft <= 0) {
        setExtractError(`Maximum of ${MAX_PAGES} pages per scan reached.`);
        return;
      }

      const selected = imageBlobs.slice(0, slotsLeft);
      try {
        let nextPages = [...currentPages];
        for (const blob of selected) {
          const processed = await processImageBlobToPage(blob, {
            enhanceInk: defaultEnhanceInk,
          });
          const res = addPageToBatch(nextPages, processed, MAX_PAGES);
          nextPages = res.pages;
        }
        setPages(nextPages);
        setActivePageIndex(append ? currentPages.length : 0);
        void runExtraction(nextPages, format);
      } catch {
        setExtractError('Could not read that image. Try JPEG, PNG, or WebP.');
      }
    },
    [pages, defaultEnhanceInk, format, runExtraction]
  );

  // Handle Camera Viewfinder completion
  const handleCameraComplete = useCallback(
    (capturedPages: ScannedPage[]) => {
      setCameraOpen(false);
      if (capturedPages.length === 0) return;

      setActiveTab('scanner');
      const nextPages = cameraAppendMode
        ? [...pages, ...capturedPages].slice(0, MAX_PAGES)
        : capturedPages.slice(0, MAX_PAGES);
      setPages(nextPages);
      setActivePageIndex(cameraAppendMode ? pages.length : 0);
      setCameraAppendMode(false);
      void runExtraction(nextPages, format);
    },
    [cameraAppendMode, pages, format, runExtraction]
  );

  // Load bundled realistic handwritten sample notebook page
  const handleTrySample = useCallback(async () => {
    setActiveTab('scanner');
    setExtractError(null);
    try {
      const samplePage = await processImageUrlToPage(SAMPLE_NOTE_IMAGE, {
        enhanceInk: defaultEnhanceInk,
      });
      const nextPages = [samplePage];
      setPages(nextPages);
      setActivePageIndex(0);
      void runExtraction(nextPages, format);
    } catch {
      setExtractError('Could not load the sample notebook page.');
    }
  }, [defaultEnhanceInk, format, runExtraction]);

  // Global Ctrl+V / Cmd+V paste listener for desktop workflow
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (pinStatus.enabled && !pinStatus.unlocked) return;
      if (cameraOpen) return;

      const items = e.clipboardData?.items;
      if (!items) return;
      const imageBlobs: Blob[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) imageBlobs.push(file);
        }
      }
      if (imageBlobs.length > 0) {
        e.preventDefault();
        void ingestImageBlobs(imageBlobs, false);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [pinStatus.enabled, pinStatus.unlocked, cameraOpen, ingestImageBlobs]);

  // Desktop drag-and-drop handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      void ingestImageBlobs(files, false);
    }
  };

  // Page viewer actions
  const handleToggleEnhancePage = (pageId: string) => {
    setPages((prev) =>
      prev.map((p) => (p.id === pageId ? { ...p, useEnhanced: !p.useEnhanced } : p))
    );
  };

  const handleRotatePage = (pageId: string) => {
    setPages((prev) =>
      prev.map((p) => (p.id === pageId ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const handleRemovePage = (pageId: string) => {
    setPages((prev) => {
      const updated = removePageFromBatch(prev, pageId);
      setActivePageIndex((idx) => Math.max(0, Math.min(idx, updated.length - 1)));
      if (updated.length === 0) {
        setExtractedText('');
        setTranslatedText('');
        setTranslatedTo(null);
        setEditorView('original');
        setExtractError(null);
        setTranslateError(null);
      }
      return updated;
    });
  };

  const handleClearWorkspace = () => {
    setPages([]);
    setActivePageIndex(0);
    setExtractedText('');
    setTranslatedText('');
    setTranslatedTo(null);
    setEditorView('original');
    setExtractError(null);
    setTranslateError(null);
  };

  const isViewingTranslation = editorView === 'translated' && Boolean(translatedText);
  const activeEditorText = isViewingTranslation ? translatedText : extractedText;
  const containsHindiScript = useMemo(
    () => detectContainsDevanagari(extractedText),
    [extractedText]
  );

  // Copy & 1-Tap Native Share (WhatsApp, Notes, Docs)
  const handleCopyText = async () => {
    if (!activeEditorText.trim()) return;
    try {
      await navigator.clipboard.writeText(activeEditorText);
      setCopiedFeedback(true);
      window.setTimeout(() => setCopiedFeedback(false), 1800);
    } catch {
      setShareFeedback('Clipboard permission blocked.');
      window.setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  const handleShareText = async () => {
    if (!activeEditorText.trim()) return;
    const title = deriveNoteTitle(activeEditorText);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: activeEditorText,
        });
        setShareFeedback('Shared');
        window.setTimeout(() => setShareFeedback(null), 1800);
        return;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    // Graceful fallback when Web Share API is unavailable (e.g. desktop browsers)
    try {
      await navigator.clipboard.writeText(activeEditorText);
      setShareFeedback('Copied to share');
      window.setTimeout(() => setShareFeedback(null), 2000);
    } catch {
      setShareFeedback('Use Download to export');
      window.setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  const handleDownloadText = () => {
    if (!activeEditorText.trim()) return;
    const ext = format === 'markdown' ? 'md' : 'txt';
    const rawSlug = deriveNoteTitle(activeEditorText)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const suffix = isViewingTranslation && translatedTo ? `-${translatedTo}` : '';
    const slug = `${rawSlug || 'inksnap-note'}${suffix}`;
    const blob = new Blob([activeEditorText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openCameraFresh = () => {
    setCameraAppendMode(false);
    setCameraOpen(true);
  };

  const openCameraAppend = () => {
    setCameraAppendMode(true);
    setCameraOpen(true);
  };

  const textStats = useMemo(() => computeTextStats(activeEditorText), [activeEditorText]);
  const isLocked = pinChecked && pinStatus.enabled && !pinStatus.unlocked;
  const hasContent = pages.length > 0 || extractedText.trim().length > 0;

  return (
    <div
      className={`flex min-h-dvh flex-col bg-[#F8F7F4] text-[#1A1A18] ${
        activeTab === 'scanner' ? 'md:h-dvh md:overflow-hidden' : ''
      }`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden file picker for upload / add page */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Upload handwritten page images"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            void ingestImageBlobs(files, false);
          }
          e.target.value = '';
        }}
      />

      {/* Top Navigation Bar (Compact 48px on mobile for <=15% sticky cap, architectural 3-zone contract on desktop) */}
      <header className="sticky top-0 z-30 h-12 shrink-0 border-b-[1.5px] border-[#1A1A18] bg-[#F8F7F4]/95 backdrop-blur-sm md:h-[68px]">
        <div className="flex h-full w-full items-center justify-between gap-4 px-4 md:gap-8 md:px-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#1A1A18] font-[var(--font-display)] text-xs font-extrabold text-[#F8F7F4] md:h-8 md:w-8 md:text-sm"
            >
              S
            </span>
            <span className="font-[var(--font-display)] text-base font-extrabold uppercase tracking-[-0.02em] text-[#1A1A18] md:text-lg">
              InkSnap
            </span>
          </button>

          {/* Zone 2: Desktop Navigation Links (4 concise single-line links) */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-8 lg:gap-10">
            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              aria-current={activeTab === 'scanner' ? 'page' : undefined}
              className={`py-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB] ${
                activeTab === 'scanner'
                  ? 'text-[#1A1A18] underline decoration-[1.5px] underline-offset-4'
                  : 'text-[#5C5C56] hover:text-[#1A1A18]'
              }`}
            >
              Scanner
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              aria-current={activeTab === 'history' ? 'page' : undefined}
              className={`py-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB] ${
                activeTab === 'history'
                  ? 'text-[#1A1A18] underline decoration-[1.5px] underline-offset-4'
                  : 'text-[#5C5C56] hover:text-[#1A1A18]'
              }`}
            >
              History{history.length > 0 ? ` (${history.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('download')}
              aria-current={activeTab === 'download' ? 'page' : undefined}
              className={`py-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB] ${
                activeTab === 'download'
                  ? 'text-[#1A1A18] underline decoration-[1.5px] underline-offset-4'
                  : 'text-[#5C5C56] hover:text-[#1A1A18]'
              }`}
            >
              Download
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-current={activeTab === 'settings' ? 'page' : undefined}
              className={`py-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB] ${
                activeTab === 'settings'
                  ? 'text-[#1A1A18] underline decoration-[1.5px] underline-offset-4'
                  : 'text-[#5C5C56] hover:text-[#1A1A18]'
              }`}
            >
              Settings
            </button>
          </nav>

          {/* Zone 3: Desktop Primary Action & Mobile Utility Icons */}
          <div className="flex items-center gap-1 md:gap-3 shrink-0">
            {/* Desktop Install button (only renders when browser offers beforeinstallprompt) */}
            <div className="hidden lg:block">
              <PWAInstallButton variant="inline" />
            </div>

            {pinStatus.enabled && pinStatus.unlocked && (
              <button
                type="button"
                onClick={() => {
                  void handleLockNow();
                }}
                aria-label="Lock InkSnap"
                className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4]"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}

            {/* Mobile compact nav icon triggers (44x44px hitboxes) */}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'download' ? 'scanner' : 'download')}
              aria-label="Download app for mobile and Windows"
              aria-pressed={activeTab === 'download'}
              className={`flex h-11 w-11 items-center justify-center rounded-[4px] transition-colors md:hidden ${
                activeTab === 'download'
                  ? 'bg-[#1A1A18] text-[#F8F7F4]'
                  : 'text-[#1A1A18] hover:bg-[#1A1A18]/10'
              }`}
            >
              <Download className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'history' ? 'scanner' : 'history')}
              aria-label="Scan history"
              aria-pressed={activeTab === 'history'}
              className={`flex h-11 w-11 items-center justify-center rounded-[4px] transition-colors md:hidden ${
                activeTab === 'history'
                  ? 'bg-[#1A1A18] text-[#F8F7F4]'
                  : 'text-[#1A1A18] hover:bg-[#1A1A18]/10'
              }`}
            >
              <Clock className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'settings' ? 'scanner' : 'settings')}
              aria-label="Settings"
              aria-pressed={activeTab === 'settings'}
              className={`flex h-11 w-11 items-center justify-center rounded-[4px] transition-colors md:hidden ${
                activeTab === 'settings'
                  ? 'bg-[#1A1A18] text-[#F8F7F4]'
                  : 'text-[#1A1A18] hover:bg-[#1A1A18]/10'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>

            {/* Desktop Primary CTA */}
            <button
              type="button"
              onClick={openCameraFresh}
              className="hidden md:inline-flex min-h-[38px] items-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-2 font-[var(--font-display)] text-[11px] font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>Scan with Camera</span>
            </button>
          </div>
        </div>
      </header>

      {/* Drag-and-drop full-window overlay on desktop */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#F8F7F4]/90 backdrop-blur-sm">
          <div className="rounded-[4px] border-2 border-dashed border-[#1A1A18] bg-white px-10 py-8 text-center shadow-sm">
            <Upload className="mx-auto h-8 w-8 text-[#2563EB]" />
            <p className="mt-3 font-[var(--font-display)] text-lg font-bold tracking-tight text-[#1A1A18]">
              Drop notebook pages to extract
            </p>
            <p className="mt-1 font-mono text-xs uppercase tracking-[0.1em] text-[#5C5C56]">
              Supports up to {MAX_PAGES} images at once
            </p>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className={`flex flex-1 flex-col min-h-0 ${activeTab === 'scanner' ? '' : 'overflow-y-auto'}`}>
        {activeTab === 'history' && (
          <HistoryView
            items={history}
            onOpenItem={(item) => {
              setExtractedText(item.text);
              setTranslatedText(item.translatedText ?? '');
              setTranslatedTo(item.translatedTo ?? null);
              setEditorView('original');
              if (item.language) {
                setScanLanguage(item.language);
              }
              setFormat(item.format);
              setPages([]);
              setExtractError(null);
              setTranslateError(null);
              setActiveTab('scanner');
            }}
            onDeleteItem={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
            onClearAll={() => setHistory([])}
          />
        )}

        {activeTab === 'download' && (
          <DownloadView
            ocrEngine={ocrEngine}
            scanLanguage={scanLanguage}
            onChangeOcrEngine={setOcrEngine}
            onChangeScanLanguage={setScanLanguage}
            onOpenScanner={() => setActiveTab('scanner')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            pinStatus={pinStatus}
            defaultEnhanceInk={defaultEnhanceInk}
            defaultFormat={format}
            monospaceEditor={monospaceEditor}
            ocrEngine={ocrEngine}
            onChangeDefaultEnhanceInk={setDefaultEnhanceInk}
            onChangeDefaultFormat={setFormat}
            onChangeMonospaceEditor={setMonospaceEditor}
            onChangeOcrEngine={setOcrEngine}
            onOpenDownloadHub={() => setActiveTab('download')}
            onConfigurePin={handleConfigurePin}
            onLockNow={handleLockNow}
          />
        )}

        {activeTab === 'scanner' && (
          <div className="flex flex-1 min-h-0 w-full flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
            {/* Mobile Compact Collapsible Preview (shown above editor when pages exist on <768px) */}
            {pages.length > 0 && (
              <div className="shrink-0 border-b-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-3.5 py-3 md:hidden">
                <ZoomablePageViewer
                  pages={pages}
                  activeIndex={activePageIndex}
                  onSelectIndex={setActivePageIndex}
                  onToggleEnhance={handleToggleEnhancePage}
                  onRotatePage={handleRotatePage}
                  onRemovePage={handleRemovePage}
                  onAddPage={openCameraAppend}
                  mobileCollapsible
                />
              </div>
            )}

            {/* Desktop Full-Bleed Architectural Split-View Grid (Left: Source Document | Right: Extracted Text) */}
            <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-2">
              {/* LEFT PANE: Source Image / Capture Editorial Canvas */}
              <section
                aria-label="Source Document"
                className={`relative min-h-0 bg-[#F8F7F4] md:border-r-[1.5px] md:border-[#1A1A18] md:flex md:flex-col ${
                  hasContent ? 'hidden md:flex' : 'flex flex-1 flex-col'
                }`}
              >
                {pages.length > 0 ? (
                  <ZoomablePageViewer
                    pages={pages}
                    activeIndex={activePageIndex}
                    onSelectIndex={setActivePageIndex}
                    onToggleEnhance={handleToggleEnhancePage}
                    onRotatePage={handleRotatePage}
                    onRemovePage={handleRemovePage}
                    onAddPage={openCameraAppend}
                  />
                ) : (
                  <div className="relative flex flex-1 flex-col justify-center overflow-y-auto px-6 py-10 md:px-12 lg:px-16">
                    {/* Subtle architectural dot-grid paper background */}
                    <div
                      aria-hidden="true"
                      className="ink-dot-grid pointer-events-none absolute inset-0 opacity-70"
                    />

                    <div className="relative z-10 w-full max-w-[440px]">
                      <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.15em] text-[#5C5C56]">
                        Step 01 / Capture
                      </span>

                      <h1 className="mt-3 font-[var(--font-display)] text-[clamp(2.1rem,4.2vw,3.55rem)] font-extrabold leading-[0.94] tracking-[-0.04em] text-[#1A1A18]">
                        Capture Handwritten Pages
                      </h1>

                      <p className="mt-4 max-w-[400px] text-[15px] leading-[1.6] text-[#5C5C56]">
                        Point your camera at a notebook page, snap up to {MAX_PAGES} pages back-to-back, or paste and drop images on desktop.
                      </p>

                      <div className="mt-8 flex w-full max-w-[400px] flex-col gap-3">
                        <button
                          type="button"
                          onClick={openCameraFresh}
                          className="inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-[4px] bg-[#1A1A18] px-5 py-3.5 font-[var(--font-display)] text-sm font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                        >
                          <Camera className="h-4 w-4 shrink-0" />
                          <span>Scan with Camera</span>
                        </button>

                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-3 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] active:scale-[0.99] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                          >
                            <Upload className="h-3.5 w-3.5 shrink-0" />
                            <span>Upload Photo</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              void handleTrySample();
                            }}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-3 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] active:scale-[0.99] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                          >
                            <BookOpen className="h-3.5 w-3.5 shrink-0" />
                            <span>Try Sample</span>
                          </button>
                        </div>
                      </div>

                      {/* Desktop keyboard & drag cue */}
                      <p className="mt-10 hidden font-mono text-[11px] uppercase tracking-[0.12em] text-[#5C5C56] md:block">
                        Shortcut:{' '}
                        <kbd className="mx-1 rounded-[2px] bg-[#1A1A18] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#F8F7F4]">
                          Ctrl + V
                        </kbd>{' '}
                        to paste screenshot
                      </p>
                    </div>
                  </div>
                )}
              </section>

              {/* RIGHT PANE: Clean White Editable Extracted Text Workspace */}
              <section
                aria-label="Extracted Text"
                className={`flex min-h-0 flex-1 flex-col bg-white ${
                  !hasContent && !isExtracting && !extractError ? 'hidden md:flex' : 'flex'
                }`}
              >
                {/* Editor Header & Format Tabs */}
                <div className="shrink-0 px-5 pt-5 pb-2 md:px-10 md:pt-8 md:pb-3">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="min-w-[200px] flex-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.15em] text-[#5C5C56]">
                          Output / Extracted
                        </span>
                        <div
                          role="group"
                          aria-label="OCR engine mode"
                          className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em]"
                        >
                          <span className="text-[#5C5C56]">Engine:</span>
                          {(
                            [
                              { id: 'auto', label: 'Auto' },
                              { id: 'local', label: 'Local' },
                              { id: 'cloud', label: 'Cloud' },
                            ] as const
                          ).map((eng) => (
                            <button
                              key={eng.id}
                              type="button"
                              onClick={() => {
                                setOcrEngine(eng.id);
                                if (pages.length > 0 && !isExtracting) {
                                  void runExtraction(pages, format, eng.id);
                                }
                              }}
                              aria-pressed={ocrEngine === eng.id}
                              className={`transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                                ocrEngine === eng.id
                                  ? 'font-bold text-[#2563EB] underline underline-offset-4'
                                  : 'font-medium text-[#5C5C56] hover:text-[#1A1A18]'
                              }`}
                            >
                              {eng.label}
                            </button>
                          ))}
                        </div>

                        <label className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#5C5C56]">
                          <span>Lang:</span>
                          <select
                            aria-label="Document scan language"
                            value={scanLanguage}
                            onChange={(e) => {
                              const nextLang = e.target.value as ScanLanguageCode;
                              setScanLanguage(nextLang);
                              if (pages.length > 0 && !isExtracting) {
                                void runExtraction(pages, format, undefined, nextLang);
                              }
                            }}
                            className="cursor-pointer rounded-[4px] border border-[#1A1A18]/25 bg-[#F8F7F4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1A1A18] focus:border-[#2563EB] focus:outline-none"
                          >
                            {SCAN_LANGUAGES.map((lang) => (
                              <option key={lang.code} value={lang.code}>
                                {lang.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div
                        role="group"
                        aria-label="Extraction format"
                        className="mt-3 flex items-center gap-3.5 border-b border-[#1A1A18]/12 sm:gap-5"
                      >
                        {(
                          [
                            { id: 'verbatim', label: 'Verbatim' },
                            { id: 'markdown', label: 'Markdown' },
                            { id: 'bullets', label: 'Bullets' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setFormat(opt.id);
                              if (pages.length > 0 && !isExtracting) {
                                void runExtraction(pages, opt.id);
                              }
                            }}
                            className={`-mb-px pb-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                              format === opt.id
                                ? 'border-b-2 border-[#1A1A18] text-[#1A1A18]'
                                : 'border-b-2 border-transparent text-[#5C5C56] hover:text-[#1A1A18]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex shrink-0 items-center gap-1.5 pb-1">
                      {pages.length > 0 && (
                        <button
                          type="button"
                          disabled={isExtracting}
                          onClick={() => {
                            void runExtraction(pages, format);
                          }}
                          aria-label="Re-extract handwriting"
                          className="inline-flex h-9 min-w-[36px] items-center justify-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] disabled:opacity-40 whitespace-nowrap"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isExtracting ? 'animate-spin' : ''}`} />
                          <span className="hidden sm:inline">Re-extract</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!activeEditorText.trim()}
                        onClick={() => {
                          void handleCopyText();
                        }}
                        className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-3 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] disabled:opacity-35 whitespace-nowrap"
                      >
                        {copiedFeedback ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={!activeEditorText.trim()}
                        onClick={() => {
                          void handleShareText();
                        }}
                        aria-label="Share extracted text"
                        className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-3 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] disabled:opacity-35 whitespace-nowrap"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>{shareFeedback ?? 'Share'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!activeEditorText.trim()}
                        onClick={handleDownloadText}
                        aria-label="Download extracted text"
                        className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4] disabled:opacity-35"
                      >
                        <Download className="h-4 w-4" />
                      </button>

                      {hasContent && (
                        <button
                          type="button"
                          onClick={handleClearWorkspace}
                          aria-label="Clear current scan"
                          className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 text-[#5C5C56] transition-colors hover:border-rose-700 hover:bg-rose-700 hover:text-white"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Language Conversion Strip (appears whenever text exists — e.g., Hindi -> English) */}
                {(extractedText.trim().length > 0 || translatedText.trim().length > 0) && (
                  <div className="mx-5 mt-1 flex flex-wrap items-center justify-between gap-2 border-b border-[#1A1A18]/12 pb-2.5 md:mx-10">
                    <div className="flex items-center gap-1.5">
                      {translatedText ? (
                        <div
                          role="group"
                          aria-label="Text language view"
                          className="inline-flex items-center gap-1"
                        >
                          <button
                            type="button"
                            onClick={() => setEditorView('original')}
                            aria-pressed={editorView === 'original'}
                            className={`rounded-[4px] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] transition-colors whitespace-nowrap ${
                              editorView === 'original'
                                ? 'bg-[#1A1A18] text-[#F8F7F4]'
                                : 'border border-[#1A1A18]/25 bg-white text-[#5C5C56] hover:border-[#1A1A18] hover:text-[#1A1A18]'
                            }`}
                          >
                            {containsHindiScript ? 'Original (हिन्दी)' : 'Original'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditorView('translated')}
                            aria-pressed={editorView === 'translated'}
                            className={`rounded-[4px] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] transition-colors whitespace-nowrap ${
                              editorView === 'translated'
                                ? 'bg-[#2563EB] text-white'
                                : 'border border-[#1A1A18]/25 bg-white text-[#5C5C56] hover:border-[#1A1A18] hover:text-[#1A1A18]'
                            }`}
                          >
                            {translatedTo
                              ? getTranslateTargetOption(translatedTo).nativeLabel
                              : 'English'}
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#5C5C56]">
                          {containsHindiScript ? 'Original · हिन्दी' : 'Original Script'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Convert text to language"
                        value={translateTarget}
                        onChange={(e) => setTranslateTarget(e.target.value as TranslateTargetCode)}
                        className="h-8 cursor-pointer rounded-[4px] border border-[#1A1A18]/25 bg-[#F8F7F4] px-2 font-mono text-[10px] font-bold text-[#1A1A18] focus:border-[#2563EB] focus:outline-none"
                      >
                        {TRANSLATE_TARGETS.map((t) => (
                          <option key={t.code} value={t.code}>
                            {t.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isTranslating || isExtracting || !extractedText.trim()}
                        onClick={() => {
                          void handleTranslate(translateTarget);
                        }}
                        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-white transition-colors hover:bg-[#1A1A18] disabled:opacity-45 whitespace-nowrap"
                      >
                        {isTranslating ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            <span>Converting…</span>
                          </>
                        ) : (
                          <>
                            <Languages className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {translateTarget === 'en'
                                ? 'Convert to English'
                                : `To ${getTranslateTargetOption(translateTarget).nativeLabel}`}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Error Banners */}
                {extractError && (
                  <div
                    role="alert"
                    className="mx-5 mt-2 flex shrink-0 items-start justify-between gap-3 rounded-[4px] border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 md:mx-10"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                      <p className="leading-relaxed">{extractError}</p>
                    </div>
                    {pages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          void runExtraction(pages, format);
                        }}
                        className="shrink-0 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-rose-900 underline underline-offset-2 hover:text-rose-700"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}

                {translateError && (
                  <div
                    role="alert"
                    className="mx-5 mt-2 flex shrink-0 items-start justify-between gap-3 rounded-[4px] border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 md:mx-10"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <p className="leading-relaxed">{translateError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTranslateError(null)}
                      className="shrink-0 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-amber-900 underline underline-offset-2"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Text Editor Surface */}
                <div className="relative flex min-h-0 flex-1 flex-col">
                  {isExtracting && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mx-5 mt-2 flex shrink-0 items-center gap-2.5 rounded-[4px] border border-[#2563EB]/25 bg-[#2563EB]/[0.06] px-4 py-2.5 text-xs font-medium text-[#1D4ED8] md:mx-10"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      <span>
                        {extractStatusNote ??
                          `Reading text across ${pages.length} ${
                            pages.length === 1 ? 'page' : 'pages'
                          }…`}
                      </span>
                    </div>
                  )}

                  <textarea
                    value={activeEditorText}
                    onChange={(e) => {
                      if (isViewingTranslation) {
                        setTranslatedText(e.target.value);
                      } else {
                        setExtractedText(e.target.value);
                      }
                    }}
                    placeholder={
                      isExtracting
                        ? 'Transcribing your document in its original script…'
                        : 'Extracted text in any language (Hindi, English, etc.) will appear here. Edit freely or convert to English.'
                    }
                    aria-label={
                      isViewingTranslation
                        ? 'Translated document text'
                        : 'Extracted document text'
                    }
                    spellCheck
                    className={`min-h-[340px] w-full flex-1 resize-none bg-transparent px-5 py-4 text-base leading-[1.75] text-[#1A1A18] placeholder:text-[#76766E] focus:outline-none md:min-h-0 md:px-10 md:py-5 ${
                      monospaceEditor ? 'font-mono text-sm' : 'font-sans'
                    }`}
                  />
                </div>

                {/* Quiet Unboxed Metadata Footer */}
                <div className="mx-5 flex shrink-0 items-center justify-between gap-2 border-t border-[#1A1A18]/12 py-3 font-mono text-[10px] uppercase tracking-[0.06em] text-[#5C5C56] sm:text-[11px] sm:tracking-[0.12em] md:mx-10 md:py-3.5">
                  <div className="flex items-center gap-1.5 whitespace-nowrap tabular-nums sm:gap-2">
                    <span className="shrink-0">{textStats.words} words</span>
                    <span aria-hidden="true">/</span>
                    <span className="shrink-0">{textStats.characters} chars</span>
                    {pages.length > 0 && (
                      <>
                        <span aria-hidden="true">/</span>
                        <span className="shrink-0">
                          {pages.length} {pages.length === 1 ? 'page' : 'pages'}
                        </span>
                      </>
                    )}
                  </div>
                  <span
                    className={`shrink-0 whitespace-nowrap text-[#5C5C56] ${
                      shareFeedback || copiedFeedback ? 'inline' : 'hidden sm:inline'
                    }`}
                  >
                    {shareFeedback
                      ? shareFeedback
                      : copiedFeedback
                        ? 'Copied to clipboard'
                        : isViewingTranslation && translatedTo
                          ? `Translated · ${getTranslateTargetOption(translatedTo).englishName}`
                          : lastUsedEngine === 'local'
                            ? 'Local OCR · Editable'
                            : lastUsedEngine === 'cloud'
                              ? 'Cloud AI · Editable'
                              : 'Editable note'}
                  </span>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Desktop Architectural Bottom Rule Footer */}
      <footer className="hidden shrink-0 items-center justify-between border-t-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-8 py-3 md:flex">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#5C5C56]">
          InkSnap · Handwriting OCR Workspace
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#5C5C56]">
          Drag images anywhere · Up to {MAX_PAGES} pages per scan
        </span>
      </footer>

      {/* Mobile Fixed Bottom Thumb Action Bar (<768px, compact 64px + safe-area) */}
      {activeTab === 'scanner' && (
        <div
          aria-label="Quick scanner actions"
          className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-[#1A1A18] bg-[#F8F7F4]/95 backdrop-blur-sm pb-safe md:hidden"
        >
          <div className="flex h-16 items-center gap-2 px-3">
            {/* Primary Thumb Camera Button */}
            <button
              type="button"
              onClick={openCameraFresh}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.05em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] active:scale-[0.98] whitespace-nowrap"
            >
              <Camera className="h-4 w-4 shrink-0" />
              <span>{hasContent ? 'Scan Next Page' : 'Scan with Camera'}</span>
            </button>

            {/* Copy Text Button */}
            <button
              type="button"
              disabled={!activeEditorText.trim()}
              onClick={() => {
                void handleCopyText();
              }}
              aria-label="Copy extracted text"
              className="flex min-h-[48px] min-w-[72px] items-center justify-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-3 font-mono text-[11px] font-bold uppercase text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] active:scale-[0.98] disabled:opacity-35 whitespace-nowrap"
            >
              {copiedFeedback ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {/* 1-Tap Native Share Button */}
            <button
              type="button"
              disabled={!activeEditorText.trim()}
              onClick={() => {
                void handleShareText();
              }}
              aria-label="Share extracted text"
              className="flex min-h-[48px] min-w-[72px] items-center justify-center gap-1.5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-3 font-mono text-[11px] font-bold uppercase text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] active:scale-[0.98] disabled:opacity-35 whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" />
              <span>{shareFeedback === 'Shared' ? 'Sent' : 'Share'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen In-App Live Camera Viewfinder */}
      <CameraScanner
        isOpen={cameraOpen}
        defaultEnhanceInk={defaultEnhanceInk}
        existingPageCount={cameraAppendMode ? pages.length : 0}
        onClose={() => {
          setCameraOpen(false);
          setCameraAppendMode(false);
        }}
        onCaptureComplete={handleCameraComplete}
      />

      {/* Optional 4-Digit PIN Lock Gate */}
      {isLocked && <PinLockScreen onUnlock={handleUnlockPin} />}

      {/* Offline Status Toast */}
      <OfflineIndicator />
    </div>
  );
}
