import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ScannedPage } from '../types';
import { MAX_PAGES } from '../utils/scannerLogic';

interface ZoomablePageViewerProps {
  pages: ScannedPage[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  onToggleEnhance: (pageId: string) => void;
  onRotatePage: (pageId: string) => void;
  onRemovePage: (pageId: string) => void;
  onAddPage: () => void;
  /** On mobile (<768px), renders as a compact collapsible strip above the editor */
  mobileCollapsible?: boolean;
}

export const ZoomablePageViewer: React.FC<ZoomablePageViewerProps> = ({
  pages,
  activeIndex,
  onSelectIndex,
  onToggleEnhance,
  onRotatePage,
  onRemovePage,
  onAddPage,
  mobileCollapsible = false,
}) => {
  const safeIndex = Math.min(activeIndex, Math.max(0, pages.length - 1));
  const activePage = pages[safeIndex];

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  // Reset zoom/pan when active page changes
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activePage?.id]);

  if (!activePage) return null;

  const activeSrc = activePage.useEnhanced
    ? activePage.enhancedDataUrl
    : activePage.originalDataUrl;

  const clampZoom = (val: number) => Math.max(1, Math.min(3.5, Number(val.toFixed(2))));

  const handleZoomIn = () => setZoom((z) => clampZoom(z + 0.5));
  const handleZoomOut = () => {
    setZoom((z) => {
      const next = clampZoom(z - 0.5);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Pinch-to-zoom & single-finger pan on touch devices
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistanceRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoom;
      dragStartRef.current = null;
    } else if (e.touches.length === 1 && zoom > 1) {
      dragStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistanceRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scaleFactor = dist / pinchStartDistanceRef.current;
      const nextZoom = clampZoom(pinchStartZoomRef.current * scaleFactor);
      setZoom(nextZoom);
      if (nextZoom <= 1) setPan({ x: 0, y: 0 });
    } else if (e.touches.length === 1 && dragStartRef.current && zoom > 1) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setPan({
        x: Math.max(-280, Math.min(280, dragStartRef.current.panX + dx)),
        y: Math.max(-280, Math.min(280, dragStartRef.current.panY + dy)),
      });
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistanceRef.current = null;
    dragStartRef.current = null;
  };

  // Pointer drag for desktop pan when zoomed
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.preventDefault();
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || zoom <= 1) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: Math.max(-280, Math.min(280, dragStartRef.current.panX + dx)),
      y: Math.max(-280, Math.min(280, dragStartRef.current.panY + dy)),
    });
  };

  const handleMouseUp = () => {
    dragStartRef.current = null;
  };

  const viewerCanvas = (
    <div className="flex h-full min-h-0 flex-col bg-[#F8F7F4]">
      {/* Viewer Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#1A1A18]/15 bg-[#F8F7F4] px-4 py-2.5 md:px-6">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= 1}
            aria-label="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-transparent text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-white disabled:opacity-30"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[48px] text-center font-mono text-[11px] font-bold text-[#1A1A18] tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= 3.5}
            aria-label="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-transparent text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-white disabled:opacity-30"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset zoom"
              className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-transparent text-[#5C5C56] transition-colors hover:border-[#1A1A18] hover:bg-white hover:text-[#1A1A18]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleEnhance(activePage.id)}
            aria-pressed={activePage.useEnhanced}
            className={`inline-flex h-9 items-center gap-1.5 rounded-[4px] border-[1.5px] px-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.05em] transition-colors whitespace-nowrap ${
              activePage.useEnhanced
                ? 'border-[#1A1A18] bg-[#1A1A18] text-[#F8F7F4]'
                : 'border-[#1A1A18]/30 bg-white text-[#1A1A18] hover:border-[#1A1A18]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{activePage.useEnhanced ? 'Ink Enhanced' : 'Original'}</span>
          </button>

          <button
            type="button"
            onClick={() => onRotatePage(activePage.id)}
            aria-label="Rotate page 90 degrees"
            className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 bg-white text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4]"
          >
            <RotateCw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onRemovePage(activePage.id)}
            aria-label={`Remove page ${safeIndex + 1}`}
            className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#1A1A18]/20 bg-white text-[#5C5C56] transition-colors hover:border-rose-700 hover:bg-rose-700 hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Zoom / Pinch Viewport */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`ink-dot-grid relative flex flex-1 min-h-0 items-center justify-center overflow-hidden bg-[#EFECE6] p-4 md:p-6 ${
          mobileCollapsible ? 'h-[280px]' : ''
        } ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
        style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
      >
        <img
          src={activeSrc}
          alt={`Scanned notebook page ${safeIndex + 1} of ${pages.length}`}
          referrerPolicy="no-referrer"
          draggable={false}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotate(${activePage.rotation}deg)`,
          }}
          className="max-h-full max-w-full rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white object-contain shadow-md transition-transform duration-100 ease-out select-none"
        />
      </div>

      {/* Multi-Page Strip Footer */}
      <div className="flex shrink-0 items-center gap-2.5 overflow-x-auto border-t border-[#1A1A18]/15 bg-[#F8F7F4] px-4 py-2.5 md:px-6">
        {pages.map((p, idx) => {
          const selected = idx === safeIndex;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectIndex(idx)}
              aria-label={`View page ${idx + 1}`}
              aria-current={selected ? 'true' : undefined}
              className={`relative h-12 w-10 shrink-0 overflow-hidden rounded-[4px] border-[1.5px] bg-white transition-all ${
                selected
                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25'
                  : 'border-[#1A1A18]/25 opacity-75 hover:border-[#1A1A18] hover:opacity-100'
              }`}
            >
              <img
                src={p.useEnhanced ? p.enhancedDataUrl : p.originalDataUrl}
                alt={`Page ${idx + 1} thumbnail`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-0.5 right-0.5 rounded-[2px] bg-[#1A1A18] px-1 font-mono text-[9px] font-bold text-[#F8F7F4] tabular-nums">
                {idx + 1}
              </span>
            </button>
          );
        })}

        {pages.length < MAX_PAGES && (
          <button
            type="button"
            onClick={onAddPage}
            aria-label="Add another page"
            className="flex h-12 shrink-0 items-center gap-1 rounded-[4px] border-[1.5px] border-dashed border-[#1A1A18]/45 bg-white/70 px-3 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1A1A18] transition-colors hover:border-[#1A1A18] hover:bg-[#1A1A18] hover:text-[#F8F7F4] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        )}

        <span className="ml-auto shrink-0 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#5C5C56] tabular-nums whitespace-nowrap">
          Page {safeIndex + 1} / {pages.length}
        </span>
      </div>
    </div>
  );

  // Mobile Collapsible Compact Strip
  if (mobileCollapsible) {
    return (
      <div className="overflow-hidden rounded-[4px] border-[1.5px] border-[#1A1A18] bg-white">
        <button
          type="button"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={mobileExpanded}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-[#F8F7F4]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={activeSrc}
              alt={`Preview of scanned page ${safeIndex + 1}`}
              referrerPolicy="no-referrer"
              className="h-10 w-8 shrink-0 rounded-[2px] border border-[#1A1A18] object-cover"
            />
            <div className="min-w-0">
              <p className="truncate font-[var(--font-display)] text-sm font-bold text-[#1A1A18]">
                Scanned Page {safeIndex + 1} of {pages.length}
              </p>
              <p className="truncate text-xs text-[#5C5C56]">
                {mobileExpanded
                  ? 'Pinch or use controls to inspect handwriting'
                  : 'Tap to expand & pinch-zoom original page'}
              </p>
            </div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] text-[#1A1A18]">
            {mobileExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {mobileExpanded && (
          <div className="border-t-[1.5px] border-[#1A1A18]">{viewerCanvas}</div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F8F7F4]">
      {viewerCanvas}
    </div>
  );
};
