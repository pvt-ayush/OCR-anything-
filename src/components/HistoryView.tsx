import React, { useState } from 'react';
import { Check, Copy, FileText, Trash2 } from 'lucide-react';
import type { ScanHistoryItem } from '../types';
import { computeTextStats, formatRelativeTime } from '../utils/scannerLogic';

interface HistoryViewProps {
  items: ScanHistoryItem[];
  onOpenItem: (item: ScanHistoryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  items,
  onOpenItem,
  onDeleteItem,
  onClearAll,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (e: React.MouseEvent, item: ScanHistoryItem) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(item.text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 pb-28 md:px-8 md:py-12 md:pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-[#1A1A18] pb-5">
        <div>
          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.15em] text-[#5C5C56]">
            Archive / Local Device
          </span>
          <h1 className="mt-2 font-[var(--font-display)] text-3xl font-extrabold tracking-[-0.03em] text-[#1A1A18] md:text-4xl">
            Recent Scans
          </h1>
          <p className="mt-1.5 text-sm text-[#5C5C56]">
            Saved locally on this device for quick offline reference.
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[40px] rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:border-rose-700 hover:bg-rose-700 hover:text-white whitespace-nowrap"
          >
            Clear All
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-12 flex flex-col items-center justify-center rounded-[4px] border-[1.5px] border-dashed border-[#1A1A18]/30 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#F8F7F4] text-[#1A1A18]">
            <FileText className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-[var(--font-display)] text-lg font-bold text-[#1A1A18]">
            No saved scans yet
          </h2>
          <p className="mt-1.5 max-w-sm text-sm text-[#5C5C56]">
            Every handwritten page you extract appears here automatically so you can revisit or share it anytime.
          </p>
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-[#1A1A18]/15">
          {items.map((item) => {
            const stats = computeTextStats(item.text);
            const isCopied = copiedId === item.id;
            return (
              <li key={item.id} className="flex items-center gap-4 py-4">
                <button
                  type="button"
                  onClick={() => onOpenItem(item)}
                  className="group flex min-w-0 flex-1 items-center gap-4 rounded-[4px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={`Thumbnail for ${item.title}`}
                      referrerPolicy="no-referrer"
                      className="h-14 w-11 shrink-0 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-11 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white text-[#5C5C56]">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-[var(--font-display)] text-base font-bold text-[#1A1A18] transition-colors group-hover:text-[#2563EB]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#5C5C56]">
                      {item.text.replace(/\s+/g, ' ').slice(0, 110)}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-[#5C5C56] tabular-nums">
                      <span>
                        {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'}
                      </span>
                      <span aria-hidden="true">/</span>
                      <span>{stats.words} words</span>
                      <span aria-hidden="true">/</span>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      void handleCopy(e, item);
                    }}
                    aria-label={`Copy text from ${item.title}`}
                    className="flex h-11 w-11 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 bg-white text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4]"
                  >
                    {isCopied ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteItem(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="flex h-11 w-11 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 bg-white text-[#5C5C56] transition-colors hover:border-rose-700 hover:bg-rose-700 hover:text-white"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
