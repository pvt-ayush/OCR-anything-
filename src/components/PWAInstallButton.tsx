import React, { useState } from 'react';
import { Check, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'inline' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
          <Check className="h-4 w-4 shrink-0" />
          <span>InkSnap is installed as a standalone app on this device.</span>
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0"
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>Add to Home Screen</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install InkSnap on iPhone or iPad"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1A18]/65 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-sm rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-[var(--font-display)] text-lg font-bold text-[#1A1A18]">
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="flex h-9 w-9 items-center justify-center rounded-[4px] text-[#5C5C56] hover:bg-[#1A1A18]/10 hover:text-[#1A1A18]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-[#5C5C56]">
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 font-mono text-xs font-bold text-[#2563EB]">01</span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-[#1A1A18]">Share <Share className="inline h-3.5 w-3.5" /></strong> button in the Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 font-mono text-xs font-bold text-[#2563EB]">02</span>
                  <span>
                    Scroll down and tap <strong className="text-[#1A1A18]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 font-mono text-xs font-bold text-[#2563EB]">03</span>
                  <span>
                    Launch InkSnap from your Home Screen for full-screen scanning without the browser bar.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 min-h-[44px] w-full rounded-[4px] bg-[#1A1A18] py-2.5 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowIOSGuide((prev) => !prev)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] whitespace-nowrap"
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>{showIOSGuide ? 'Hide Install Steps' : 'How to Install on Phone'}</span>
        </button>
        {showIOSGuide && (
          <div className="space-y-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-4 text-sm text-[#5C5C56]">
            <p>
              <strong className="text-[#1A1A18]">Android (Chrome):</strong> Open the browser menu (⋮) and tap <strong className="text-[#1A1A18]">Install app</strong> or <strong className="text-[#1A1A18]">Add to Home screen</strong>.
            </p>
            <p>
              <strong className="text-[#1A1A18]">iPhone / iPad (Safari):</strong> Tap the <strong className="text-[#1A1A18]">Share</strong> button and choose <strong className="text-[#1A1A18]">Add to Home Screen</strong>.
            </p>
          </div>
        )}
      </div>
    );
  }

  return null;
};
