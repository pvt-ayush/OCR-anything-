import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Cpu,
  Download,
  Globe,
  HardDriveDownload,
  Loader2,
  Monitor,
  Share,
  Smartphone,
} from 'lucide-react';
import type { OcrEngineMode, ScanLanguageCode } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getScanLanguageOption, SCAN_LANGUAGES } from '../utils/languages';
import {
  getCachedLocalLangCodes,
  isLocalOcrCached,
  prepareLocalOcrEngine,
  type LocalOcrProgress,
} from '../utils/localOcr';
import { buildWindowsShortcutContent } from '../utils/localOcrFormat';

interface DownloadViewProps {
  ocrEngine: OcrEngineMode;
  scanLanguage: ScanLanguageCode;
  onChangeOcrEngine: (mode: OcrEngineMode) => void;
  onChangeScanLanguage: (lang: ScanLanguageCode) => void;
  onOpenScanner: () => void;
}

export const DownloadView: React.FC<DownloadViewProps> = ({
  ocrEngine,
  scanLanguage,
  onChangeOcrEngine,
  onChangeScanLanguage,
  onOpenScanner,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isWindows,
    isInIframe,
    install,
  } = usePWAInstall();

  const [appUrl, setAppUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showWindowsSteps, setShowWindowsSteps] = useState(false);
  const [showMobileSteps, setShowMobileSteps] = useState(false);
  const [shortcutDownloaded, setShortcutDownloaded] = useState(false);

  // Offline local OCR engine caching state
  const [offlinePackLang, setOfflinePackLang] = useState<ScanLanguageCode>(() =>
    scanLanguage === 'auto' ? 'hi-en' : scanLanguage
  );
  const [localReady, setLocalReady] = useState(() =>
    isLocalOcrCached(scanLanguage === 'auto' ? 'hi-en' : scanLanguage)
  );
  const [cachedPacks, setCachedPacks] = useState<string[]>(() => getCachedLocalLangCodes());
  const [preparingLocal, setPreparingLocal] = useState(false);
  const [localProgress, setLocalProgress] = useState<LocalOcrProgress | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setLocalReady(isLocalOcrCached(offlinePackLang));
  }, [offlinePackLang]);

  useEffect(() => {
    const originUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://localhost:3000/';
    setAppUrl(originUrl);

    void QRCode.toDataURL(originUrl, {
      width: 176,
      margin: 1,
      color: {
        dark: '#1A1A18',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => {
        setQrDataUrl('');
      });
  }, []);

  const handleCopyAppLink = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadWindowsShortcut = () => {
    const content = buildWindowsShortcutContent(appUrl);
    const blob = new Blob([content], { type: 'application/internet-shortcut;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'InkSnap.url';
    a.click();
    URL.revokeObjectURL(url);
    setShortcutDownloaded(true);
    window.setTimeout(() => setShortcutDownloaded(false), 2400);
  };

  const handleWindowsInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowWindowsSteps(true);
    } else {
      setShowWindowsSteps((prev) => !prev);
    }
  };

  const handleMobileInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowMobileSteps(true);
    } else {
      setShowMobileSteps((prev) => !prev);
    }
  };

  const handlePrepareLocalOcr = async () => {
    if (preparingLocal) return;
    setPreparingLocal(true);
    setLocalError(null);
    const label = getScanLanguageOption(offlinePackLang).label;
    setLocalProgress({ status: `Preparing ${label} offline OCR…`, progress: 5 });
    try {
      await prepareLocalOcrEngine(offlinePackLang, (update) => {
        setLocalProgress(update);
      });
      setLocalReady(true);
      setCachedPacks(getCachedLocalLangCodes());
    } catch {
      setLocalError(
        'Could not download the offline OCR model right now. Connect to the internet once to cache it on this device.'
      );
    } finally {
      setPreparingLocal(false);
    }
  };

  const isMobileDevice = isAndroid || isIOS;

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-8 pb-28 md:px-8 md:py-12 md:pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-[#1A1A18] pb-5">
        <div>
          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.15em] text-[#5C5C56]">
            Download / Install Anywhere
          </span>
          <h1 className="mt-2 font-[var(--font-display)] text-3xl font-extrabold tracking-[-0.03em] text-[#1A1A18] md:text-4xl">
            Get InkSnap on Mobile, Windows &amp; Browser
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5C5C56]">
            Install InkSnap directly on Android, iPhone, or Windows to run as a standalone app with local on-device OCR for Hindi, English, and global scripts—or use it straight in any web browser.
          </p>
        </div>

        {isInstalled && (
          <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-700">
            <Check className="h-4 w-4 shrink-0" />
            <span>Installed on this device</span>
          </div>
        )}
      </div>

      {/* Offline Local On-Device OCR Setup Strip */}
      <section
        aria-label="Local Offline OCR Engine"
        className="mt-7 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-5 md:p-6"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#5C5C56] sm:text-[11px] sm:tracking-[0.12em]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-[#1A1A18]" />
                <span>Local On-Device OCR</span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline">/</span>
              <span className={`whitespace-nowrap ${localReady ? 'text-emerald-700' : 'text-[#5C5C56]'}`}>
                {localReady ? 'Cached for offline use' : 'Works offline once cached'}
              </span>
            </div>
            <h2 className="mt-2 font-[var(--font-display)] text-lg font-bold text-[#1A1A18]">
              Run Multilingual &amp; Hindi Scanning Locally on Your Device
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#5C5C56]">
              Cache an offline language pack once on Wi-Fi so InkSnap extracts Hindi, English, or other scripts directly on your phone or Windows PC—even with zero internet connection.
            </p>

            {/* Offline Language Pack Picker */}
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#5C5C56]">
                <span>Offline Pack:</span>
                <select
                  aria-label="Offline OCR language pack"
                  value={offlinePackLang}
                  onChange={(e) => {
                    const next = e.target.value as ScanLanguageCode;
                    setOfflinePackLang(next);
                    onChangeScanLanguage(next);
                  }}
                  className="cursor-pointer rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#1A1A18] focus:border-[#2563EB] focus:outline-none"
                >
                  {SCAN_LANGUAGES.filter((l) => l.code !== 'auto').map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>

              {cachedPacks.length > 0 && (
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-emerald-700">
                  Cached: {cachedPacks.join(', ')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-2.5 shrink-0 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="button"
              disabled={preparingLocal}
              onClick={() => {
                void handlePrepareLocalOcr();
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-2.5 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] disabled:opacity-55 whitespace-nowrap sm:w-auto"
            >
              {preparingLocal ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>
                    {localProgress ? `Caching ${localProgress.progress}%` : 'Caching…'}
                  </span>
                </>
              ) : localReady ? (
                <>
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Pack Ready Offline</span>
                </>
              ) : (
                <>
                  <HardDriveDownload className="h-4 w-4 shrink-0" />
                  <span>Cache Offline Pack</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeOcrEngine(ocrEngine === 'local' ? 'auto' : 'local')
              }
              aria-pressed={ocrEngine === 'local'}
              className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] transition-colors whitespace-nowrap sm:w-auto ${
                ocrEngine === 'local'
                  ? 'bg-[#2563EB] border-[#2563EB] text-white'
                  : 'bg-[#F8F7F4] text-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4]'
              }`}
            >
              <span>
                {ocrEngine === 'local' ? 'Local-Only Mode: On' : 'Switch to Local-Only Mode'}
              </span>
            </button>
          </div>
        </div>

        {/* Live Progress / Error */}
        {preparingLocal && localProgress && (
          <div className="mt-4 border-t border-[#1A1A18]/12 pt-3">
            <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5C56]">
              <span>{localProgress.status}</span>
              <span className="tabular-nums">{localProgress.progress}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#1A1A18]/10">
              <div
                className="h-full bg-[#2563EB] transition-all duration-150"
                style={{ width: `${Math.max(6, localProgress.progress)}%` }}
              />
            </div>
          </div>
        )}

        {localError && (
          <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
            {localError}
          </p>
        )}
      </section>

      {/* 3-Platform Download Cards */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-stretch">
        {/* CARD 1: Mobile (Android & iOS) */}
        <article className="flex flex-col justify-between rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#1A1A18] text-[#F8F7F4]">
                <Smartphone className="h-5 w-5" />
              </div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#5C5C56]">
                {isMobileDevice ? 'Current Device' : 'Android & iOS'}
              </span>
            </div>

            <h2 className="mt-5 font-[var(--font-display)] text-xl font-extrabold tracking-[-0.02em] text-[#1A1A18]">
              Mobile App
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5C5C56]">
              Install to your Android or iPhone Home Screen for full-screen camera scanning, local offline OCR, and 1-tap WhatsApp or Notes sharing.
            </p>

            {/* Phone QR Code for Desktop-to-Mobile handoff */}
            {qrDataUrl && (
              <div className="mt-5 flex items-center gap-4 rounded-[4px] border border-[#1A1A18]/15 bg-[#F8F7F4] p-3.5">
                <img
                  src={qrDataUrl}
                  alt="QR code to open and install InkSnap on your mobile phone"
                  referrerPolicy="no-referrer"
                  className="h-24 w-24 shrink-0 rounded-[2px] border border-[#1A1A18] bg-white p-1"
                />
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#1A1A18]">
                    Scan on Phone
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C5C56]">
                    Point your phone camera at this code to open InkSnap directly on mobile and install it locally.
                  </p>
                </div>
              </div>
            )}

            {showMobileSteps && (
              <div className="mt-4 space-y-2.5 rounded-[4px] border border-[#1A1A18]/20 bg-[#F8F7F4] p-3.5 text-xs leading-relaxed text-[#5C5C56]">
                <p>
                  <strong className="text-[#1A1A18]">Android (Chrome / Edge):</strong> Tap the browser menu (⋮) and choose <strong className="text-[#1A1A18]">Install app</strong> or <strong className="text-[#1A1A18]">Add to Home screen</strong>.
                </p>
                <p>
                  <strong className="text-[#1A1A18]">iPhone / iPad (Safari):</strong> Tap the{' '}
                  <strong className="inline-flex items-center gap-1 text-[#1A1A18]">
                    Share <Share className="inline h-3 w-3" />
                  </strong>{' '}
                  button and select <strong className="text-[#1A1A18]">Add to Home Screen</strong>.
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                void handleMobileInstallClick();
              }}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-2.5 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>
                {isInstallable && isAndroid
                  ? 'Install Android App'
                  : isIOS
                    ? 'Install on iPhone / iPad'
                    : showMobileSteps
                      ? 'Hide Mobile Steps'
                      : 'Install on Mobile'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                void handleCopyAppLink();
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0" />
                  <span>Copy Mobile Link</span>
                </>
              )}
            </button>
          </div>
        </article>

        {/* CARD 2: Windows Desktop App */}
        <article className="flex flex-col justify-between rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#1A1A18] text-[#F8F7F4]">
                <Monitor className="h-5 w-5" />
              </div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#5C5C56]">
                {isWindows ? 'Current Device' : 'Windows 10 / 11'}
              </span>
            </div>

            <h2 className="mt-5 font-[var(--font-display)] text-xl font-extrabold tracking-[-0.02em] text-[#1A1A18]">
              Windows App
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5C5C56]">
              Install as a standalone Windows desktop app in Edge or Chrome—pins to your Start Menu and Taskbar with Ctrl+V paste, drag-and-drop, and offline local OCR.
            </p>

            <ul className="mt-5 space-y-2 border-t border-[#1A1A18]/12 pt-4 text-xs text-[#5C5C56]">
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#1A1A18]">01</span>
                <span>Opens in its own clean Windows window without browser tabs.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#1A1A18]">02</span>
                <span>Works offline on Windows once the local OCR engine is cached above.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#1A1A18]">03</span>
                <span>Or download a portable <code className="font-mono text-[#1A1A18]">InkSnap.url</code> Desktop launcher shortcut.</span>
              </li>
            </ul>

            {showWindowsSteps && (
              <div className="mt-4 space-y-2 rounded-[4px] border border-[#1A1A18]/20 bg-[#F8F7F4] p-3.5 text-xs leading-relaxed text-[#5C5C56]">
                {isInIframe && (
                  <p>
                    <strong className="text-[#1A1A18]">Step 1:</strong> Open InkSnap in its own top-level Microsoft Edge or Google Chrome tab first.
                  </p>
                )}
                <p>
                  <strong className="text-[#1A1A18]">Microsoft Edge / Chrome:</strong> Click the{' '}
                  <strong className="text-[#1A1A18]">Install InkSnap</strong> icon in the right side of the address bar (or Menu → Apps → Install this site as an app).
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                void handleWindowsInstallClick();
              }}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-2.5 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>
                {isInstallable
                  ? 'Install Windows App'
                  : showWindowsSteps
                    ? 'Hide Windows Steps'
                    : 'Install Windows App'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWindowsShortcut}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] whitespace-nowrap"
            >
              {shortcutDownloaded ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>Saved InkSnap.url</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>Download Desktop Shortcut (.url)</span>
                </>
              )}
            </button>
          </div>
        </article>

        {/* CARD 3: Use in Browser */}
        <article className="flex flex-col justify-between rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#1A1A18] text-[#F8F7F4]">
                <Globe className="h-5 w-5" />
              </div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#5C5C56]">
                Zero Install
              </span>
            </div>

            <h2 className="mt-5 font-[var(--font-display)] text-xl font-extrabold tracking-[-0.02em] text-[#1A1A18]">
              Web Browser
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5C5C56]">
              Use InkSnap immediately in Chrome, Edge, Safari, or Firefox on any laptop, tablet, or phone—no installation required.
            </p>

            <ul className="mt-5 space-y-2 border-t border-[#1A1A18]/12 pt-4 text-xs text-[#5C5C56]">
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#1A1A18]">01</span>
                <span>Choose between Cloud AI (highest handwriting accuracy) or Local On-Device OCR (private &amp; offline).</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#1A1A18]">02</span>
                <span>Paste screenshots with Ctrl+V, drag images anywhere, or snap multi-page batches.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#1A1A18]">03</span>
                <span>Scan history stays stored locally in your browser for instant offline access.</span>
              </li>
            </ul>
          </div>

          <div className="mt-6">
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-4 py-2.5 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] whitespace-nowrap"
            >
              <Globe className="h-4 w-4 shrink-0" />
              <span>Use in Browser Now</span>
            </button>
          </div>
        </article>
      </div>
    </div>
  );
};
