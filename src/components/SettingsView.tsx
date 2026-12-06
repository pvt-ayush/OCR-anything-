import React, { useState } from 'react';
import { Check, Download, Lock, ShieldCheck, ShieldOff } from 'lucide-react';
import type { OcrEngineMode, OutputFormat, PinStatus } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  pinStatus: PinStatus;
  defaultEnhanceInk: boolean;
  defaultFormat: OutputFormat;
  monospaceEditor: boolean;
  ocrEngine: OcrEngineMode;
  onChangeDefaultEnhanceInk: (val: boolean) => void;
  onChangeDefaultFormat: (val: OutputFormat) => void;
  onChangeMonospaceEditor: (val: boolean) => void;
  onChangeOcrEngine: (val: OcrEngineMode) => void;
  onOpenDownloadHub: () => void;
  onConfigurePin: (params: {
    enabled: boolean;
    newPin?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onLockNow: () => Promise<void>;
}

const FORMAT_OPTIONS: Array<{ value: OutputFormat; label: string; desc: string }> = [
  { value: 'verbatim', label: 'Verbatim', desc: 'Exact word-for-word transcription' },
  { value: 'markdown', label: 'Markdown', desc: 'Headings, checklists & clean structure' },
  { value: 'bullets', label: 'Bullet Notes', desc: 'Concise study points from your pages' },
];

const ENGINE_OPTIONS: Array<{ value: OcrEngineMode; label: string; desc: string }> = [
  { value: 'auto', label: 'Auto (Recommended)', desc: 'Cloud AI online, Local OCR automatically when offline' },
  { value: 'local', label: 'Local On-Device', desc: 'Runs 100% locally on your phone or Windows PC' },
  { value: 'cloud', label: 'Cloud AI Only', desc: 'Always uses server Gemini AI for cursive notes' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  pinStatus,
  defaultEnhanceInk,
  defaultFormat,
  monospaceEditor,
  ocrEngine,
  onChangeDefaultEnhanceInk,
  onChangeDefaultFormat,
  onChangeMonospaceEditor,
  onChangeOcrEngine,
  onOpenDownloadHub,
  onConfigurePin,
  onLockNow,
}) => {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMessage, setPinMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  const handleEnableOrUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMessage(null);
    if (!/^\d{4}$/.test(newPin)) {
      setPinMessage({ type: 'error', text: 'Enter a 4-digit numeric PIN (e.g. 2480).' });
      return;
    }
    if (newPin !== confirmPin) {
      setPinMessage({ type: 'error', text: 'PIN confirmation does not match.' });
      return;
    }

    setPinBusy(true);
    try {
      const res = await onConfigurePin({ enabled: true, newPin });
      if (res.ok) {
        setNewPin('');
        setConfirmPin('');
        setPinMessage({
          type: 'success',
          text: '4-digit PIN lock is now active. Scans require unlocking first.',
        });
      } else {
        setPinMessage({ type: 'error', text: res.error ?? 'Could not save PIN.' });
      }
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setPinMessage(null);
    setPinBusy(true);
    try {
      const res = await onConfigurePin({ enabled: false });
      if (res.ok) {
        setPinMessage({ type: 'success', text: 'PIN lock turned off.' });
      } else {
        setPinMessage({ type: 'error', text: res.error ?? 'Could not disable PIN.' });
      }
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 pb-28 md:px-8 md:py-12 md:pb-16">
      <div className="border-b-[1.5px] border-[#1A1A18] pb-5">
        <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.15em] text-[#5C5C56]">
          Preferences / Security
        </span>
        <h1 className="mt-2 font-[var(--font-display)] text-3xl font-extrabold tracking-[-0.03em] text-[#1A1A18] md:text-4xl">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#5C5C56]">
          Configure scanner defaults, phone installation, and private PIN access.
        </p>
      </div>

      {/* Section 1: Private 4-Digit PIN Lock */}
      <section className="border-b-[1.5px] border-[#1A1A18] py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-lg">
            <h2 className="font-[var(--font-display)] text-lg font-bold text-[#1A1A18]">
              Private 4-Digit PIN Lock
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#5C5C56]">
              Optional quota guard for public URLs. When enabled, scanning requires unlocking with your 4-digit PIN. Off by default.
            </p>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em]">
            {pinStatus.enabled ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
                Active ({pinStatus.source === 'env' ? 'Env Variable' : 'Settings'})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#5C5C56]">
                <ShieldOff className="h-4 w-4" />
                Off
              </span>
            )}
          </div>
        </div>

        {pinStatus.source === 'env' ? (
          <div className="mt-5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-5 text-sm text-[#1A1A18]">
            <p>
              PIN lock is enforced by the server <code className="rounded-[2px] bg-[#1A1A18] px-1.5 py-0.5 font-mono text-xs text-[#F8F7F4]">INKSNAP_PIN</code> environment variable.
            </p>
            <button
              type="button"
              onClick={() => {
                void onLockNow();
              }}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4]"
            >
              <Lock className="h-4 w-4" />
              <span>Lock App Now</span>
            </button>
          </div>
        ) : (
          <div className="mt-5 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-5 md:p-6">
            <form onSubmit={handleEnableOrUpdatePin} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="pin-new"
                    className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#1A1A18]"
                  >
                    {pinStatus.enabled ? 'New 4-Digit PIN' : 'Set 4-Digit PIN'}
                  </label>
                  <input
                    id="pin-new"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    autoComplete="off"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="min-h-[44px] w-full rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-3.5 font-mono text-base tracking-[0.35em] text-[#1A1A18] placeholder:text-[#8A8A82] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pin-confirm"
                    className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#1A1A18]"
                  >
                    Confirm 4-Digit PIN
                  </label>
                  <input
                    id="pin-confirm"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    autoComplete="off"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="min-h-[44px] w-full rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] px-3.5 font-mono text-base tracking-[0.35em] text-[#1A1A18] placeholder:text-[#8A8A82] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {pinMessage && (
                <p
                  role={pinMessage.type === 'error' ? 'alert' : 'status'}
                  className={`text-xs font-medium ${
                    pinMessage.type === 'error' ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {pinMessage.text}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={pinBusy}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-2 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{pinStatus.enabled ? 'Update PIN' : 'Enable PIN Lock'}</span>
                </button>

                {pinStatus.enabled && (
                  <>
                    <button
                      type="button"
                      disabled={pinBusy}
                      onClick={() => {
                        void onLockNow();
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Lock className="h-4 w-4 shrink-0" />
                      <span>Lock Now</span>
                    </button>

                    <button
                      type="button"
                      disabled={pinBusy}
                      onClick={() => {
                        void handleDisablePin();
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[4px] px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      Disable PIN
                    </button>
                  </>
                )}
              </div>
            </form>

            <p className="mt-4 border-t border-[#1A1A18]/12 pt-3 text-xs text-[#5C5C56]">
              Tip: You can also configure a persistent lock via the <code className="rounded-[2px] bg-[#F8F7F4] px-1 py-0.5 font-mono text-[#1A1A18]">INKSNAP_PIN</code> secret in your deployment environment.
            </p>
          </div>
        )}
      </section>

      {/* Section 2: Scanner & Editor Preferences */}
      <section className="space-y-6 border-b-[1.5px] border-[#1A1A18] py-8">
        <h2 className="font-[var(--font-display)] text-lg font-bold text-[#1A1A18]">
          Scanner & Editor Defaults
        </h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#1A1A18]">Auto Ink Enhancement</p>
            <p className="mt-0.5 text-xs text-[#5C5C56]">
              Boosts contrast and whitens dim desk shadows on newly captured pages.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={defaultEnhanceInk}
            aria-label="Toggle auto ink enhancement"
            onClick={() => onChangeDefaultEnhanceInk(!defaultEnhanceInk)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-[1.5px] border-[#1A1A18] transition-colors ${
              defaultEnhanceInk ? 'bg-[#1A1A18]' : 'bg-white'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                defaultEnhanceInk
                  ? 'translate-x-6 bg-[#F8F7F4]'
                  : 'translate-x-1 bg-[#1A1A18]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#1A1A18]">Monospace Editor Font</p>
            <p className="mt-0.5 text-xs text-[#5C5C56]">
              Use JetBrains Mono for aligned tables, code snippets, and equations.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={monospaceEditor}
            aria-label="Toggle monospace editor font"
            onClick={() => onChangeMonospaceEditor(!monospaceEditor)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-[1.5px] border-[#1A1A18] transition-colors ${
              monospaceEditor ? 'bg-[#1A1A18]' : 'bg-white'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                monospaceEditor
                  ? 'translate-x-6 bg-[#F8F7F4]'
                  : 'translate-x-1 bg-[#1A1A18]'
              }`}
            />
          </button>
        </div>

        <div>
          <p className="mb-3 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#5C5C56]">
            Default Extraction Style
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {FORMAT_OPTIONS.map((opt) => {
              const active = defaultFormat === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeDefaultFormat(opt.value)}
                  className={`rounded-[4px] border-[1.5px] p-4 text-left transition-colors ${
                    active
                      ? 'border-[#1A1A18] bg-[#1A1A18] text-[#F8F7F4]'
                      : 'border-[#1A1A18]/25 bg-white text-[#1A1A18] hover:border-[#1A1A18]'
                  }`}
                >
                  <p className="font-[var(--font-display)] text-sm font-bold">{opt.label}</p>
                  <p
                    className={`mt-1 text-xs ${
                      active ? 'text-[#F8F7F4]/80' : 'text-[#5C5C56]'
                    }`}
                  >
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className="mb-3 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#5C5C56]">
            OCR Engine Mode
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {ENGINE_OPTIONS.map((opt) => {
              const active = ocrEngine === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeOcrEngine(opt.value)}
                  className={`rounded-[4px] border-[1.5px] p-4 text-left transition-colors ${
                    active
                      ? 'border-[#1A1A18] bg-[#1A1A18] text-[#F8F7F4]'
                      : 'border-[#1A1A18]/25 bg-white text-[#1A1A18] hover:border-[#1A1A18]'
                  }`}
                >
                  <p className="font-[var(--font-display)] text-sm font-bold">{opt.label}</p>
                  <p
                    className={`mt-1 text-xs ${
                      active ? 'text-[#F8F7F4]/80' : 'text-[#5C5C56]'
                    }`}
                  >
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Download for Mobile & Windows */}
      <section className="py-8">
        <h2 className="font-[var(--font-display)] text-lg font-bold text-[#1A1A18]">
          Download for Mobile &amp; Windows
        </h2>
        <p className="mt-1 max-w-lg text-sm leading-relaxed text-[#5C5C56]">
          Install InkSnap as a standalone app on Android, iPhone, or Windows, download a Windows Desktop shortcut, and cache the offline local OCR engine.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenDownloadHub}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] bg-[#1A1A18] px-4 py-2 font-[var(--font-display)] text-xs font-bold uppercase tracking-[0.06em] text-[#F8F7F4] transition-colors hover:bg-[#2563EB] whitespace-nowrap"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Open Download Hub</span>
          </button>
          <PWAInstallButton variant="settings" />
        </div>
      </section>
    </div>
  );
};
