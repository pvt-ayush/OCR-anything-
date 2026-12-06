import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Layers,
  RefreshCw,
  Sparkles,
  Upload,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import type { ScannedPage } from '../types';
import {
  captureVideoFrameToPage,
  processImageBlobToPage,
  stopMediaStream,
} from '../utils/imageProcessing';
import { addPageToBatch, MAX_PAGES, removePageFromBatch } from '../utils/scannerLogic';

interface CameraScannerProps {
  isOpen: boolean;
  defaultEnhanceInk: boolean;
  existingPageCount?: number;
  onClose: () => void;
  onCaptureComplete: (pages: ScannedPage[]) => void;
}

type FacingMode = 'environment' | 'user';

export const CameraScanner: React.FC<CameraScannerProps> = ({
  isOpen,
  defaultEnhanceInk,
  existingPageCount = 0,
  onClose,
  onCaptureComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'fallback'>('starting');
  const [fallbackNote, setFallbackNote] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [enhanceInk, setEnhanceInk] = useState(defaultEnhanceInk);
  const [multiPageMode, setMultiPageMode] = useState(false);
  const [capturedBatch, setCapturedBatch] = useState<ScannedPage[]>([]);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const maxAllowedBatch = Math.max(1, MAX_PAGES - existingPageCount);

  const shutdownCamera = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: FacingMode) => {
      shutdownCamera();
      setCameraState('starting');
      setFallbackNote('');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraState('fallback');
        setFallbackNote(
          'Live camera preview is unavailable in this browser. Tap below to open your device camera or choose a photo.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const capabilities = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(capabilities.torch));
        } else {
          setTorchSupported(false);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Autoplay promise can resolve after metadata event
          });
        }
        setCameraState('active');
      } catch (err: unknown) {
        shutdownCamera();
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setFallbackNote(
            'Camera permission was denied. You can still scan using your device camera or pick an existing photo.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setFallbackNote(
            'No live camera was detected on this device. Use the native camera capture or upload a notebook photo below.'
          );
        } else {
          setFallbackNote(
            'Could not start the live camera stream. Use the native camera capture or pick a photo below.'
          );
        }
        setCameraState('fallback');
      }
    },
    [shutdownCamera]
  );

  // Sync enhanceInk default when opening
  useEffect(() => {
    if (isOpen) {
      setEnhanceInk(defaultEnhanceInk);
      setCapturedBatch([]);
      setMultiPageMode(false);
      setFacingMode('environment');
    }
  }, [isOpen, defaultEnhanceInk]);

  // Manage live stream lifecycle
  useEffect(() => {
    if (!isOpen) {
      shutdownCamera();
      return;
    }

    void startCamera(facingMode);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        shutdownCamera();
      }
    };

    const handlePageHide = () => {
      shutdownCamera();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        shutdownCamera();
        onClose();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('keydown', handleKeyDown);
      shutdownCamera();
    };
  }, [isOpen, facingMode, startCamera, shutdownCamera, onClose]);

  const toggleTorch = async () => {
    const stream = streamRef.current;
    if (!stream || !torchSupported) return;
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleClose = () => {
    shutdownCamera();
    onClose();
  };

  const handleShutterCapture = () => {
    if (!videoRef.current || cameraState !== 'active' || isProcessing) return;
    if (multiPageMode && capturedBatch.length >= maxAllowedBatch) return;

    setIsProcessing(true);
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 160);

    try {
      const page = captureVideoFrameToPage(videoRef.current, { enhanceInk });

      if (!multiPageMode) {
        // Immediately stop hardware camera stream before handing off to extraction
        shutdownCamera();
        onCaptureComplete([page]);
        return;
      }

      const next = addPageToBatch(capturedBatch, page, maxAllowedBatch);
      setCapturedBatch(next.pages);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDoneMultiPage = () => {
    if (capturedBatch.length === 0) return;
    shutdownCamera();
    onCaptureComplete(capturedBatch);
  };

  const handleRemoveCapturedPage = (id: string) => {
    setCapturedBatch((prev) => removePageFromBatch(prev, id));
  };

  const handleFallbackFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsProcessing(true);
    try {
      const files = Array.from(fileList)
        .filter((f) => f.type.startsWith('image/'))
        .slice(0, maxAllowedBatch);
      if (files.length === 0) return;

      const pages: ScannedPage[] = [];
      for (const file of files) {
        const processed = await processImageBlobToPage(file, { enhanceInk });
        pages.push(processed);
      }

      if (multiPageMode && cameraState === 'active') {
        let updated = capturedBatch;
        for (const p of pages) {
          const res = addPageToBatch(updated, p, maxAllowedBatch);
          updated = res.pages;
        }
        setCapturedBatch(updated);
      } else {
        shutdownCamera();
        onCaptureComplete(pages);
      }
    } finally {
      setIsProcessing(false);
      if (nativeCameraInputRef.current) nativeCameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  if (!isOpen) return null;

  const batchFull = capturedBatch.length >= maxAllowedBatch;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live Camera Scanner"
      className="fixed inset-0 z-50 flex flex-col bg-black text-white select-none"
    >
      {/* Hidden fallback inputs */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Native device camera capture"
        onChange={(e) => {
          void handleFallbackFiles(e.target.files);
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Choose photos from device"
        onChange={(e) => {
          void handleFallbackFiles(e.target.files);
        }}
      />

      {/* Top Viewfinder Bar */}
      <div
        className={`relative z-20 flex items-center justify-between gap-2 px-4 pb-3.5 pt-[max(0.85rem,env(safe-area-inset-top))] ${
          cameraState === 'fallback'
            ? 'border-b-[1.5px] border-[#1A1A18] bg-[#F8F7F4] text-[#1A1A18]'
            : 'bg-gradient-to-b from-black/80 via-black/45 to-transparent text-white'
        }`}
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close camera scanner"
          className={`flex h-11 w-11 items-center justify-center transition-colors ${
            cameraState === 'fallback'
              ? 'rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white text-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4]'
              : 'rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-white/20'
          }`}
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEnhanceInk((prev) => !prev)}
            aria-pressed={enhanceInk}
            className={`inline-flex min-h-[44px] items-center gap-1.5 px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] transition-colors whitespace-nowrap ${
              cameraState === 'fallback'
                ? enhanceInk
                  ? 'rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#1A1A18] text-[#F8F7F4]'
                  : 'rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white text-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4]'
                : enhanceInk
                  ? 'rounded-full bg-[#2563EB] text-white backdrop-blur-md'
                  : 'rounded-full bg-black/55 text-white/85 backdrop-blur-md hover:bg-white/15'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Ink Enhance {enhanceInk ? 'On' : 'Off'}</span>
          </button>

          {cameraState === 'active' && torchSupported && (
            <button
              type="button"
              onClick={() => {
                void toggleTorch();
              }}
              aria-label={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
              aria-pressed={torchOn}
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md transition-colors ${
                torchOn
                  ? 'bg-amber-400 text-black'
                  : 'bg-black/55 text-white hover:bg-white/20'
              }`}
            >
              {torchOn ? <Zap className="h-5 w-5" /> : <ZapOff className="h-5 w-5" />}
            </button>
          )}

          {cameraState === 'active' && (
            <button
              type="button"
              onClick={handleSwitchCamera}
              aria-label="Switch camera"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-white/20"
            >
              <RefreshCw className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Viewfinder Surface */}
      <div className="relative flex-1 overflow-hidden bg-[#080A0E]">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`h-full w-full object-cover transition-opacity duration-200 ${
            cameraState === 'active' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Shutter Flash Feedback */}
        {shutterFlash && (
          <div className="pointer-events-none absolute inset-0 z-30 bg-white/75 transition-opacity duration-150" />
        )}

        {/* Page Alignment Corner Frame Guides */}
        {cameraState === 'active' && (
          <div
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-6 sm:p-10"
            data-testid="page-alignment-frame"
          >
            <div className="relative aspect-[3/4] max-h-full w-full max-w-[440px]">
              {/* Top-left bracket */}
              <div className="absolute left-0 top-0 h-10 w-10 rounded-tl-xl border-l-[3px] border-t-[3px] border-white/90 drop-shadow" />
              {/* Top-right bracket */}
              <div className="absolute right-0 top-0 h-10 w-10 rounded-tr-xl border-r-[3px] border-t-[3px] border-white/90 drop-shadow" />
              {/* Bottom-left bracket */}
              <div className="absolute bottom-0 left-0 h-10 w-10 rounded-bl-xl border-b-[3px] border-l-[3px] border-white/90 drop-shadow" />
              {/* Bottom-right bracket */}
              <div className="absolute bottom-0 right-0 h-10 w-10 rounded-br-xl border-b-[3px] border-r-[3px] border-white/90 drop-shadow" />
              {/* Subtle inner rule line */}
              <div className="absolute inset-3 rounded-lg border border-white/15" />
            </div>
            <p className="mt-3 rounded-md bg-black/55 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-sm">
              Align notebook page inside corner brackets
            </p>
          </div>
        )}

        {/* Starting State */}
        {cameraState === 'starting' && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center">
            <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-[#3B82F6]" />
            <p className="mt-4 text-sm text-[#C7CEDB]">Opening rear camera…</p>
          </div>
        )}

        {/* Graceful Fallback State (No camera / Blocked / Desktop without webcam) */}
        {cameraState === 'fallback' && (
          <div className="ink-dot-grid absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#F8F7F4] px-6 text-center text-[#1A1A18]">
            <div className="w-full max-w-sm rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-6 shadow-sm">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-[4px] bg-[#1A1A18] text-[#F8F7F4]">
                <Camera className="h-6 w-6" />
              </div>
              <h2 className="font-[var(--font-display)] text-lg font-extrabold tracking-[-0.02em] text-[#1A1A18]">
                Use Device Camera or Photo
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#5C5C56]">
                {fallbackNote}
              </p>

              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  disabled={isProcessing}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-3 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] disabled:opacity-50"
                >
                  <Camera className="h-4 w-4 shrink-0" />
                  <span>Open Native Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={isProcessing}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] disabled:opacity-50"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Choose Photos (up to {maxAllowedBatch})</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Shutter & Multi-Page Deck (live camera mode only) */}
      {cameraState !== 'fallback' && (
      <div className="relative z-20 bg-gradient-to-t from-black via-black/90 to-black/60 px-4 pt-3 pb-[max(1.1rem,env(safe-area-inset-bottom))]">
        {/* Multi-page thumbnail strip when in multi-page mode */}
        {multiPageMode && (
          <div className="mx-auto mb-3.5 max-w-md">
            <div className="flex items-center justify-between text-xs text-[#9BA3B4] mb-2">
              <span className="font-medium text-white/90">
                Multi-Page Batch
              </span>
              <span className="font-mono tabular-nums">
                {capturedBatch.length} / {maxAllowedBatch} pages
              </span>
            </div>

            {capturedBatch.length > 0 ? (
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {capturedBatch.map((page, idx) => (
                  <div
                    key={page.id}
                    className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-white/25 bg-[#13161D]"
                  >
                    <img
                      src={page.useEnhanced ? page.enhancedDataUrl : page.originalDataUrl}
                      alt={`Captured page ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/75 px-1 font-mono text-[10px] font-medium text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCapturedPage(page.id)}
                      aria-label={`Remove captured page ${idx + 1}`}
                      className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/80 text-white hover:bg-rose-500"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleDoneMultiPage}
                  className="ml-auto inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl bg-[#3B82F6] px-4 py-2 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#2563EB] whitespace-nowrap"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Done & Extract ({capturedBatch.length})</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-[#9BA3B4]">
                Tap the shutter to snap up to {maxAllowedBatch} notebook pages in a row.
              </p>
            )}
          </div>
        )}

        {/* Mode Segmented Toggle */}
        <div className="mx-auto mb-4 flex w-fit items-center rounded-lg bg-white/10 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setMultiPageMode(false)}
            className={`min-h-[36px] rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              !multiPageMode ? 'bg-white text-[#0B0D11]' : 'text-white/80 hover:text-white'
            }`}
          >
            Single Page
          </button>
          <button
            type="button"
            onClick={() => setMultiPageMode(true)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              multiPageMode ? 'bg-white text-[#0B0D11]' : 'text-white/80 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>Multi-Page (up to {maxAllowedBatch})</span>
          </button>
        </div>

        {/* Shutter Action Row */}
        <div className="mx-auto flex max-w-md items-center justify-between px-4">
          {/* Quick photo picker on left */}
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            aria-label="Import photo from gallery"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <ImagePlus className="h-5 w-5" />
          </button>

          {/* Primary Shutter Button */}
          <button
            type="button"
            onClick={handleShutterCapture}
            disabled={cameraState !== 'active' || isProcessing || (multiPageMode && batchFull)}
            aria-label={
              multiPageMode
                ? `Capture page ${capturedBatch.length + 1} of ${maxAllowedBatch}`
                : 'Capture page and extract text'
            }
            className="group flex h-[74px] w-[74px] items-center justify-center rounded-full border-[4px] border-white p-1 transition-transform active:scale-95 disabled:opacity-40"
          >
            <span className="h-full w-full rounded-full bg-white transition-transform group-hover:scale-[0.96]" />
          </button>

          {/* Right slot: Done button shortcut or camera switch placeholder for balance */}
          {multiPageMode && capturedBatch.length > 0 ? (
            <button
              type="button"
              onClick={handleDoneMultiPage}
              aria-label={`Extract ${capturedBatch.length} captured pages`}
              className="flex h-12 min-w-[48px] items-center justify-center rounded-full bg-[#3B82F6] px-3 font-mono text-sm font-semibold text-white tabular-nums hover:bg-[#2563EB]"
            >
              {capturedBatch.length}→
            </button>
          ) : (
            <div className="h-12 w-12" aria-hidden="true" />
          )}
        </div>
      </div>
      )}
    </div>
  );
};
