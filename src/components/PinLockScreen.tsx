import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Lock } from 'lucide-react';

interface PinLockScreenProps {
  onUnlock: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ onUnlock }) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitPin = useCallback(
    async (pinValue: string) => {
      if (submitting || pinValue.length !== 4) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await onUnlock(pinValue);
        if (!res.ok) {
          setError(res.error ?? 'Incorrect PIN.');
          setDigits('');
        }
      } catch {
        setError('Unable to verify PIN right now. Please try again.');
        setDigits('');
      } finally {
        setSubmitting(false);
      }
    },
    [onUnlock, submitting]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (submitting) return;
      setError(null);
      setDigits((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          void submitPin(next);
        }
        return next;
      });
    },
    [submitPin, submitting]
  );

  const backspace = useCallback(() => {
    if (submitting) return;
    setError(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [submitting]);

  const clear = useCallback(() => {
    if (submitting) return;
    setError(null);
    setDigits('');
  }, [submitting]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        clear();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [appendDigit, backspace, clear]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="InkSnap PIN Lock"
      className="ink-dot-grid fixed inset-0 z-50 flex min-h-dvh flex-col items-center justify-center bg-[#F8F7F4] px-6 py-10 pb-safe"
    >
      <div className="w-full max-w-xs rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[4px] bg-[#1A1A18] text-[#F8F7F4]">
          <Lock className="h-5 w-5" />
        </div>

        <h1 className="font-[var(--font-display)] text-2xl font-extrabold tracking-[-0.03em] text-[#1A1A18]">
          Unlock InkSnap
        </h1>
        <p className="mt-1.5 text-sm text-[#5C5C56]">
          Enter your 4-digit PIN to scan and extract notes.
        </p>

        {/* 4-dot PIN indicator */}
        <div
          className="mt-7 flex items-center justify-center gap-4"
          aria-label={`${digits.length} of 4 digits entered`}
          data-testid="pin-dots"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length;
            return (
              <div
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border-[1.5px] transition-all duration-150 ${
                  filled
                    ? 'scale-110 border-[#1A1A18] bg-[#1A1A18]'
                    : 'border-[#1A1A18]/35 bg-transparent'
                }`}
              />
            );
          })}
        </div>

        {/* Error / Status message */}
        <div className="mt-4 min-h-[24px]">
          {error ? (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {error}
            </p>
          ) : submitting ? (
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-[#5C5C56]">
              Verifying PIN…
            </p>
          ) : null}
        </div>

        {/* Numeric keypad */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {KEYPAD_ROWS.flat().map((num) => (
            <button
              key={num}
              type="button"
              disabled={submitting}
              onClick={() => appendDigit(num)}
              className="flex min-h-[56px] items-center justify-center rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] font-mono text-xl font-bold text-[#1A1A18] tabular-nums transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] active:scale-[0.97] disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              {num}
            </button>
          ))}

          <button
            type="button"
            disabled={submitting || digits.length === 0}
            onClick={clear}
            className="flex min-h-[56px] items-center justify-center rounded-[4px] font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#5C5C56] transition-colors hover:bg-[#F8F7F4] hover:text-[#1A1A18] disabled:opacity-35"
          >
            Clear
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => appendDigit('0')}
            className="flex min-h-[56px] items-center justify-center rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] font-mono text-xl font-bold text-[#1A1A18] tabular-nums transition-colors hover:bg-[#1A1A18] hover:text-[#F8F7F4] active:scale-[0.97] disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            0
          </button>

          <button
            type="button"
            disabled={submitting || digits.length === 0}
            onClick={backspace}
            aria-label="Delete last digit"
            className="flex min-h-[56px] items-center justify-center rounded-[4px] text-[#5C5C56] transition-colors hover:bg-[#F8F7F4] hover:text-[#1A1A18] disabled:opacity-35"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
