export type DirtyModelKey =
  | 'receipts'
  | 'schedules'
  | 'spareparts'
  | 'contacts'
  | 'debts'
  | 'settings'
  | 'kasTransactions'
  | 'kasConfig';

export interface DirtySyncState {
  dirtyModels: Record<DirtyModelKey, boolean>;
  lastDirtyAt: string | null;
  lastSyncedAt: string | null;
  queuedFlushPending: boolean;
}

const LS_DIRTY_SYNC = 'aturkas_dirty_sync_v1';

const EMPTY_MODELS: Record<DirtyModelKey, boolean> = {
  receipts: false,
  schedules: false,
  spareparts: false,
  contacts: false,
  debts: false,
  settings: false,
  kasTransactions: false,
  kasConfig: false,
};

export const DIRTY_MODEL_LABELS: Record<DirtyModelKey, string> = {
  receipts: 'Nota Servis',
  schedules: 'Jadwal Servis',
  spareparts: 'Stok Sparepart',
  contacts: 'Kontak Pelanggan',
  debts: 'Catatan Hutang',
  settings: 'Pengaturan Toko',
  kasTransactions: 'Buku Kas',
  kasConfig: 'Alokasi Keuangan',
};

function emitDirtyChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aturkas:dirty-change'));
  }
}

export function loadDirtySyncState(): DirtySyncState {
  try {
    const raw = localStorage.getItem(LS_DIRTY_SYNC);
    if (!raw) {
      return {
        dirtyModels: { ...EMPTY_MODELS },
        lastDirtyAt: null,
        lastSyncedAt: null,
        queuedFlushPending: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<DirtySyncState>;
    return {
      dirtyModels: {
        ...EMPTY_MODELS,
        ...(parsed.dirtyModels || {}),
      },
      lastDirtyAt: parsed.lastDirtyAt ?? null,
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      queuedFlushPending: Boolean(parsed.queuedFlushPending),
    };
  } catch {
    return {
      dirtyModels: { ...EMPTY_MODELS },
      lastDirtyAt: null,
      lastSyncedAt: null,
      queuedFlushPending: false,
    };
  }
}

function saveDirtySyncState(state: DirtySyncState) {
  try {
    localStorage.setItem(LS_DIRTY_SYNC, JSON.stringify(state));
  } catch {
    // Abaikan jika penyimpanan lokal penuh
  }
}

export function markModelsDirty(models: DirtyModelKey[]): DirtySyncState {
  const current = loadDirtySyncState();
  const nextModels = { ...current.dirtyModels };
  for (const key of models) {
    nextModels[key] = true;
  }
  const next: DirtySyncState = {
    ...current,
    dirtyModels: nextModels,
    lastDirtyAt: new Date().toISOString(),
  };
  saveDirtySyncState(next);
  emitDirtyChange();
  return next;
}

export function markQueuedFlushPending(): DirtySyncState {
  const current = loadDirtySyncState();
  const next: DirtySyncState = {
    ...current,
    queuedFlushPending: true,
  };
  saveDirtySyncState(next);
  emitDirtyChange();
  return next;
}

export function clearAllDirtyModels(syncedAt?: string): DirtySyncState {
  const current = loadDirtySyncState();
  const next: DirtySyncState = {
    dirtyModels: { ...EMPTY_MODELS },
    lastDirtyAt: current.lastDirtyAt,
    lastSyncedAt: syncedAt ?? new Date().toISOString(),
    queuedFlushPending: false,
  };
  saveDirtySyncState(next);
  emitDirtyChange();
  return next;
}

export function hasAnyDirtyModel(state: DirtySyncState): boolean {
  return (
    state.queuedFlushPending ||
    Object.values(state.dirtyModels).some((dirty) => Boolean(dirty))
  );
}

export function getDirtyModelLabels(state: DirtySyncState): string[] {
  return (Object.keys(EMPTY_MODELS) as DirtyModelKey[])
    .filter((key) => state.dirtyModels[key])
    .map((key) => DIRTY_MODEL_LABELS[key]);
}
