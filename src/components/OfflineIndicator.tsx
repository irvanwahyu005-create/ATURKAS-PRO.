import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  pendingCount: number;
  isDirty?: boolean;
  dirtyLabels?: string[];
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  pendingCount,
  isDirty = false,
  dirtyLabels = [],
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  const hasPending = isDirty || pendingCount > 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-200"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>
            Mode Offline Aktif — Data kas, pengeluaran harian, jadwal servis, &amp;
            nota tersimpan aman di perangkat dan siap sinkron saat online.
          </span>
        </div>
        {hasPending && (
          <span
            title={dirtyLabels.join(', ')}
            className="font-mono tabular-nums whitespace-nowrap shrink-0 text-amber-800 dark:text-amber-300"
          >
            Menunggu Sinkronisasi
            {pendingCount > 0 ? ` (${pendingCount})` : ''}
          </span>
        )}
      </div>
    </div>
  );
};
