import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-[4px] border-[1.5px] border-[#1A1A18] bg-[#1A1A18] px-3.5 py-2 font-mono text-[11px] font-medium text-[#F8F7F4] shadow-lg md:bottom-14 md:left-6 md:translate-x-0"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
      <span className="whitespace-nowrap">Offline — Local on-device OCR &amp; saved notes remain active.</span>
    </div>
  );
};
