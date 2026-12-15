import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { RupiahInput } from '../../components/RupiahInput';
import { formatRupiah } from '../../lib/format';
import {
  ALLOCATION_COLOR_PALETTE,
  ALLOCATION_PRESETS,
  computeAllocations,
  createAllocationKey,
  DEFAULT_ALLOCATIONS,
  formatPercent,
  getAllocations,
  sumPercentages,
} from '../storage';
import type {
  AllocationCadence,
  AllocationItem,
  AllocationKey,
  AllocationPercentages,
  AllocationPreset,
  AturKasConfig,
  ZakatMode,
} from '../types';

interface AturKasAllocationSimViewProps {
  config: AturKasConfig;
  onSaveConfig: (next: AturKasConfig) => void;
}

type DraftPercentageText = Record<AllocationKey, string>;

function percentagesToText(
  p: AllocationPercentages,
  allocations: AllocationItem[]
): DraftPercentageText {
  const out: DraftPercentageText = {};
  for (const item of allocations) {
    out[item.key] = String(p[item.key] ?? 0);
  }
  return out;
}

function parseDraftNumber(raw: string): number {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized || normalized === '.') return 0;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 100) / 100));
}

function getCadenceLabel(cadence: AllocationCadence): string {
  if (cadence === 'bulanan') return 'Bulanan';
  if (cadence === 'mingguan') return 'Mingguan';
  return 'Fleksibel';
}

export const AturKasAllocationSimView: React.FC<
  AturKasAllocationSimViewProps
> = ({ config, onSaveConfig }) => {
  const configAllocations = useMemo(() => getAllocations(config), [config]);

  const [isEditing, setIsEditing] = useState(false);
  const [draftAllocations, setDraftAllocations] =
    useState<AllocationItem[]>(configAllocations);
  const [draftPercentages, setDraftPercentages] =
    useState<AllocationPercentages>(config.percentages);
  const [draftText, setDraftText] = useState<DraftPercentageText>(() =>
    percentagesToText(config.percentages, configAllocations)
  );
  const [draftZakatMode, setDraftZakatMode] = useState<ZakatMode>(
    config.zakatMode
  );
  const [editError, setEditError] = useState('');
  const [lockHint, setLockHint] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Modal Tambah / Edit Pos Alokasi
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AllocationItem | null>(null);
  const [formLabel, setFormLabel] = useState('');
  const [formShortLabel, setFormShortLabel] = useState('');
  const [formCadence, setFormCadence] = useState<AllocationCadence>('fleksibel');
  const [formColor, setFormColor] = useState(ALLOCATION_COLOR_PALETTE[0]);
  const [formPctText, setFormPctText] = useState('0');
  const [formDeductFromKey, setFormDeductFromKey] = useState<string>('');
  const [formModalError, setFormModalError] = useState('');

  // Modal Hapus Pos Alokasi
  const [deleteTarget, setDeleteTarget] = useState<AllocationItem | null>(null);
  const [deleteTransferToKey, setDeleteTransferToKey] = useState<string>('');

  const [pendingPreset, setPendingPreset] = useState<AllocationPreset | null>(
    null
  );
  const [simIncome, setSimIncome] = useState<number>(6000000);
  const [simZakatMode, setSimZakatMode] = useState<ZakatMode>(config.zakatMode);

  useEffect(() => {
    if (!isEditing) {
      setDraftAllocations(configAllocations);
      setDraftPercentages(config.percentages);
      setDraftText(percentagesToText(config.percentages, configAllocations));
      setDraftZakatMode(config.zakatMode);
    }
    setSimZakatMode(config.zakatMode);
  }, [config, configAllocations, isEditing]);

  const showSavedBanner = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => {
      setSavedNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const currentAllocations = isEditing ? draftAllocations : configAllocations;
  const activePercentages = isEditing ? draftPercentages : config.percentages;

  const draftTotal = sumPercentages(draftPercentages, draftAllocations);
  const isTotalValid = Math.abs(draftTotal - 100) < 0.01;
  const totalDelta = Math.round((100 - draftTotal) * 100) / 100;

  const handleStartEdit = () => {
    setDraftAllocations(configAllocations.map((a) => ({ ...a })));
    setDraftPercentages({ ...config.percentages });
    setDraftText(percentagesToText(config.percentages, configAllocations));
    setDraftZakatMode(config.zakatMode);
    setEditError('');
    setLockHint(false);
    setSavedNotice(null);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraftAllocations(configAllocations.map((a) => ({ ...a })));
    setDraftPercentages({ ...config.percentages });
    setDraftText(percentagesToText(config.percentages, configAllocations));
    setDraftZakatMode(config.zakatMode);
    setEditError('');
    setLockHint(false);
    setIsEditing(false);
  };

  const sanitizePercentInput = (raw: string): string | null => {
    const cleaned = raw.replace(/[^0-9.,]/g, '');
    const separatorMatch = cleaned.match(/[.,]/);
    let sanitized = cleaned;
    if (separatorMatch && separatorMatch.index !== undefined) {
      const idx = separatorMatch.index;
      const intPart = cleaned.slice(0, idx);
      const decPart = cleaned
        .slice(idx + 1)
        .replace(/[.,]/g, '')
        .slice(0, 2);
      sanitized = `${intPart}${separatorMatch[0]}${decPart}`;
    }
    const normalized = sanitized.replace(',', '.').trim();
    if (normalized && normalized !== '.') {
      const rawNum = Number(normalized);
      if (!Number.isFinite(rawNum) || rawNum > 100) return null;
    }
    return sanitized;
  };

  const handlePercentageChange = (key: AllocationKey, raw: string) => {
    const sanitized = sanitizePercentInput(raw);
    if (sanitized === null) return;
    const parsed = parseDraftNumber(sanitized);

    setDraftText((prev) => ({
      ...prev,
      [key]: sanitized,
    }));
    setDraftPercentages((prev) => ({
      ...prev,
      [key]: parsed,
    }));
    setEditError('');
  };

  const handlePercentageBlur = (key: AllocationKey) => {
    setDraftText((prev) => ({
      ...prev,
      [key]: String(draftPercentages[key] ?? 0),
    }));
  };

  const handleSaveEdit = () => {
    if (!isTotalValid) {
      setEditError(
        `Total persentase saat ini ${formatPercent(
          draftTotal
        )}. Total wajib tepat 100% sebelum disimpan.`
      );
      return;
    }
    setEditError('');
    onSaveConfig({
      ...config,
      allocations: draftAllocations.map((a) => ({ ...a })),
      percentages: { ...draftPercentages },
      zakatMode: draftZakatMode,
    });
    setIsEditing(false);
    showSavedBanner('Pengaturan pos dan persentase alokasi berhasil disimpan.');
  };

  const openAddAllocationModal = () => {
    const baseList = isEditing ? draftAllocations : configAllocations;
    const basePcts = isEditing ? draftPercentages : config.percentages;
    const firstNonZero =
      baseList.find((a) => (basePcts[a.key] ?? 0) > 0)?.key ?? '';
    setEditingItem(null);
    setFormLabel('');
    setFormShortLabel('');
    setFormCadence('fleksibel');
    setFormColor(
      ALLOCATION_COLOR_PALETTE[baseList.length % ALLOCATION_COLOR_PALETTE.length]
    );
    setFormPctText('0');
    setFormDeductFromKey(firstNonZero);
    setFormModalError('');
    setEditorModalOpen(true);
  };

  const openEditAllocationModal = (item: AllocationItem) => {
    const basePcts = isEditing ? draftPercentages : config.percentages;
    setEditingItem(item);
    setFormLabel(item.label);
    setFormShortLabel(item.shortLabel);
    setFormCadence(item.cadence);
    setFormColor(item.color);
    setFormPctText(String(basePcts[item.key] ?? 0));
    setFormDeductFromKey('');
    setFormModalError('');
    setEditorModalOpen(true);
  };

  const handleSaveAllocationModal = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = formLabel.trim();
    if (!cleanLabel) {
      setFormModalError('Nama pos alokasi wajib diisi.');
      return;
    }
    const cleanShort = (formShortLabel.trim() || cleanLabel).slice(0, 24);
    const parsedPct = parseDraftNumber(formPctText);

    const baseList = (isEditing ? draftAllocations : configAllocations).map(
      (a) => ({ ...a })
    );
    const basePcts: AllocationPercentages = {
      ...(isEditing ? draftPercentages : config.percentages),
    };

    const duplicateName = baseList.some(
      (a) =>
        a.key !== editingItem?.key &&
        a.label.toLowerCase() === cleanLabel.toLowerCase()
    );
    if (duplicateName) {
      setFormModalError(`Pos "${cleanLabel}" sudah ada.`);
      return;
    }

    if (editingItem) {
      const updatedList = baseList.map((a) =>
        a.key === editingItem.key
          ? {
              ...a,
              label: cleanLabel,
              shortLabel: cleanShort,
              color: formColor,
              cadence: formCadence,
              quickActionLabel: `Catat ${cleanShort}`,
            }
          : a
      );
      const oldPct = basePcts[editingItem.key] ?? 0;
      const updatedPcts = { ...basePcts, [editingItem.key]: parsedPct };
      const newTotal = sumPercentages(updatedPcts, updatedList);
      const isBalanced = Math.abs(newTotal - 100) < 0.01;

      if (!isEditing && (parsedPct === oldPct || isBalanced)) {
        onSaveConfig({
          ...config,
          allocations: updatedList,
          percentages: updatedPcts,
        });
        setEditorModalOpen(false);
        showSavedBanner(`Pos alokasi "${cleanLabel}" berhasil diperbarui.`);
      } else {
        setDraftAllocations(updatedList);
        setDraftPercentages(updatedPcts);
        setDraftText(percentagesToText(updatedPcts, updatedList));
        setIsEditing(true);
        setEditError('');
        setEditorModalOpen(false);
      }
      return;
    }

    // Mode Tambah Pos Baru
    const newKey = createAllocationKey(
      cleanLabel,
      baseList.map((a) => a.key)
    );
    const newItem: AllocationItem = {
      key: newKey,
      label: cleanLabel,
      shortLabel: cleanShort,
      color: formColor,
      quickActionLabel: `Catat ${cleanShort}`,
      cadence: formCadence,
    };
    const updatedList = [...baseList, newItem];
    const updatedPcts: AllocationPercentages = {
      ...basePcts,
      [newKey]: parsedPct,
    };

    if (parsedPct > 0 && formDeductFromKey && updatedPcts[formDeductFromKey] !== undefined) {
      const donorPct = updatedPcts[formDeductFromKey];
      if (donorPct >= parsedPct) {
        updatedPcts[formDeductFromKey] =
          Math.round((donorPct - parsedPct) * 100) / 100;
      }
    }

    const newTotal = sumPercentages(updatedPcts, updatedList);
    const isBalanced = Math.abs(newTotal - 100) < 0.01;

    if (!isEditing && isBalanced) {
      onSaveConfig({
        ...config,
        allocations: updatedList,
        percentages: updatedPcts,
      });
      setEditorModalOpen(false);
      showSavedBanner(`Pos alokasi "${cleanLabel}" berhasil ditambahkan.`);
    } else {
      setDraftAllocations(updatedList);
      setDraftPercentages(updatedPcts);
      setDraftText(percentagesToText(updatedPcts, updatedList));
      setIsEditing(true);
      setEditError('');
      setEditorModalOpen(false);
    }
  };

  const openDeleteAllocationModal = (item: AllocationItem) => {
    const baseList = isEditing ? draftAllocations : configAllocations;
    if (baseList.length <= 1) return;
    const firstRemaining =
      baseList.find((a) => a.key !== item.key)?.key ?? '';
    setDeleteTarget(item);
    setDeleteTransferToKey(firstRemaining);
  };

  const handleConfirmDeleteAllocation = () => {
    if (!deleteTarget) return;
    const baseList = (isEditing ? draftAllocations : configAllocations).map(
      (a) => ({ ...a })
    );
    if (baseList.length <= 1) {
      setDeleteTarget(null);
      return;
    }

    const basePcts: AllocationPercentages = {
      ...(isEditing ? draftPercentages : config.percentages),
    };
    const deletedPct = Number(basePcts[deleteTarget.key] ?? 0);
    const updatedList = baseList.filter((a) => a.key !== deleteTarget.key);
    delete basePcts[deleteTarget.key];

    if (deletedPct > 0 && deleteTransferToKey && basePcts[deleteTransferToKey] !== undefined) {
      basePcts[deleteTransferToKey] =
        Math.round((basePcts[deleteTransferToKey] + deletedPct) * 100) / 100;
    }

    const nextArchived = {
      ...(config.archivedLabels ?? {}),
      [deleteTarget.key]: deleteTarget.label,
    };

    const newTotal = sumPercentages(basePcts, updatedList);
    const isBalanced = Math.abs(newTotal - 100) < 0.01;
    const deletedName = deleteTarget.label;
    setDeleteTarget(null);

    if (!isEditing && isBalanced) {
      onSaveConfig({
        ...config,
        allocations: updatedList,
        percentages: basePcts,
        archivedLabels: nextArchived,
      });
      showSavedBanner(`Pos alokasi "${deletedName}" berhasil dihapus.`);
    } else {
      setDraftAllocations(updatedList);
      setDraftPercentages(basePcts);
      setDraftText(percentagesToText(basePcts, updatedList));
      setIsEditing(true);
      setEditError('');
      if (!isBalanced) {
        onSaveConfig({
          ...config,
          archivedLabels: nextArchived,
        });
      }
    }
  };

  const handleConfirmPreset = () => {
    if (!pendingPreset) return;
    const nextAllocations = DEFAULT_ALLOCATIONS.map((def) => {
      const existing = configAllocations.find((a) => a.key === def.key);
      return existing ? { ...existing } : { ...def };
    });
    const nextPercentages: AllocationPercentages = {};
    for (const item of nextAllocations) {
      nextPercentages[item.key] = pendingPreset.percentages[item.key] ?? 0;
    }

    const nextConfig: AturKasConfig = {
      ...config,
      allocations: nextAllocations,
      percentages: nextPercentages,
      zakatMode: config.zakatMode,
    };
    onSaveConfig(nextConfig);
    setDraftAllocations(nextAllocations);
    setDraftPercentages(nextPercentages);
    setDraftText(percentagesToText(nextPercentages, nextAllocations));
    setIsEditing(false);
    setEditError('');
    setLockHint(false);
    setPendingPreset(null);
    showSavedBanner(`Preset "${pendingPreset.name}" berhasil diterapkan.`);
  };

  const simulation = useMemo(() => {
    const monthly = computeAllocations(
      simIncome,
      activePercentages,
      simZakatMode,
      currentAllocations
    );
    const rows = currentAllocations.map((meta) => {
      const pct = activePercentages[meta.key] ?? 0;
      const oneMonth = monthly[meta.key] ?? 0;
      const twelveMonths = oneMonth * 12;
      return {
        ...meta,
        pct,
        oneMonth,
        twelveMonths,
      };
    });
    return {
      rows,
      oneMonthTotal: rows.reduce((s, r) => s + r.oneMonth, 0),
      twelveMonthsTotal: rows.reduce((s, r) => s + r.twelveMonths, 0),
      netoSaving1M: monthly.netoZakatSaving,
      netoSaving12M: monthly.netoZakatSaving * 12,
    };
  }, [simIncome, activePercentages, simZakatMode, currentAllocations]);

  const hasZakatPos = currentAllocations.some((a) => a.key === 'zakat');

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Alokasi Persentase &amp; Simulasi 12 Bulan
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Tambah, edit, hapus pos alokasi sesuai kebutuhan keluarga atau cicilan,
          atur rasio pemasukan (total wajib 100%), dan hitung proyeksi 1 tahun.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Pengaturan Daftar Pos & Persentase */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                {isEditing ? (
                  <Unlock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Lock className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                )}
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Pos Alokasi ({currentAllocations.length} Pos · Total 100%)
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isEditing
                  ? 'Mode ubah aktif. Pastikan jumlah seluruh pos tepat 100%.'
                  : 'Persentase terkunci. Anda bisa menambah, mengedit nama/warna, atau menghapus pos.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openAddAllocationModal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Pos
              </button>

              {!isEditing ? (
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                    lockHint
                      ? 'border-blue-700 bg-blue-700 text-white ring-2 ring-blue-300 dark:ring-blue-800'
                      : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Ubah Persentase
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Simpan
                  </button>
                </div>
              )}
            </div>
          </div>

          {lockHint && !isEditing && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
              <span>
                Kotak persentase terkunci. Tekan{' '}
                <strong>Ubah Persentase</strong> atau ikon pensil di baris pos
                untuk mengedit.
              </span>
              <button
                type="button"
                onClick={handleStartEdit}
                className="rounded-md bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                Buka Kunci
              </button>
            </div>
          )}

          {savedNotice && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
              {savedNotice}
            </div>
          )}

          {editError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {editError}
            </div>
          )}

          <div className="mt-5 space-y-2.5">
            {currentAllocations.map((meta) => (
              <div
                key={meta.key}
                onClick={() => {
                  if (!isEditing) setLockHint(true);
                }}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-sm shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {meta.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {meta.key === 'zakat'
                        ? `Basis: ${
                            (isEditing ? draftZakatMode : config.zakatMode) ===
                            'neto'
                              ? 'Neto (setelah belanja pokok)'
                              : 'Bruto (total pemasukan)'
                          }`
                        : meta.cadence === 'bulanan'
                        ? 'Rutin bulanan'
                        : meta.cadence === 'mingguan'
                        ? 'Rutin mingguan (estimasi 4x/bulan)'
                        : 'Alokasi fleksibel'}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!isEditing}
                    aria-label={`Persentase ${meta.label}`}
                    value={
                      isEditing
                        ? draftText[meta.key] ?? '0'
                        : String(config.percentages[meta.key] ?? 0)
                    }
                    onChange={(e) =>
                      handlePercentageChange(meta.key, e.target.value)
                    }
                    onBlur={() => handlePercentageBlur(meta.key)}
                    className="h-10 w-20 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900 dark:disabled:text-slate-400 sm:w-24"
                  />
                  <span className="font-mono text-sm font-semibold text-slate-500 dark:text-slate-400">
                    %
                  </span>

                  <button
                    type="button"
                    onClick={() => openEditAllocationModal(meta)}
                    title={`Edit pos ${meta.label}`}
                    aria-label={`Edit pos ${meta.label}`}
                    className="inline-flex h-10 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={currentAllocations.length <= 1}
                    onClick={() => openDeleteAllocationModal(meta)}
                    title={
                      currentAllocations.length <= 1
                        ? 'Minimal harus ada 1 pos alokasi'
                        : `Hapus pos ${meta.label}`
                    }
                    aria-label={`Hapus pos ${meta.label}`}
                    className="inline-flex h-10 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-sm dark:border-slate-800">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Total Persentase
            </span>
            <div className="flex items-center gap-2">
              {isEditing && !isTotalValid && (
                <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {totalDelta > 0
                    ? `Kurang ${formatPercent(totalDelta)}`
                    : `Lebih ${formatPercent(Math.abs(totalDelta))}`}
                </span>
              )}
              <span
                className={`font-mono font-bold tabular-nums ${
                  (isEditing ? isTotalValid : Math.abs(sumPercentages(config.percentages, configAllocations) - 100) < 0.01)
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatPercent(
                  isEditing
                    ? draftTotal
                    : sumPercentages(config.percentages, configAllocations)
                )}
              </span>
            </div>
          </div>

          {/* Pilihan Perhitungan Zakat Bruto vs Neto */}
          {hasZakatPos && (
            <div
              onClick={() => {
                if (!isEditing) setLockHint(true);
              }}
              className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Metode Perhitungan Zakat
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Aktifkan mode ubah untuk mengganti perhitungan zakat Bruto atau
                Neto.
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!isEditing}
                  onClick={() => setDraftZakatMode('bruto')}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:opacity-70 ${
                    (isEditing ? draftZakatMode : config.zakatMode) === 'bruto'
                      ? 'border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Bruto</div>
                  <div className="font-normal text-[11px] opacity-80">
                    Dari total pemasukan
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!isEditing}
                  onClick={() => setDraftZakatMode('neto')}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:opacity-70 ${
                    (isEditing ? draftZakatMode : config.zakatMode) === 'neto'
                      ? 'border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Neto</div>
                  <div className="font-normal text-[11px] opacity-80">
                    Setelah anggaran belanja pokok
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Preset Rasio Cepat & Simulasi 1 Bulan / 12 Bulan */}
        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Preset Rasio Cepat
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Pilih pola pembagian siap pakai (7 pos standar). Konfirmasi akan
              diminta sebelum menerapkan preset.
            </p>

            <div className="mt-4 space-y-2.5">
              {ALLOCATION_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {preset.name}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {preset.description}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      Tabungan {formatPercent(preset.percentages.tabungan)} ·
                      Belanja {formatPercent(preset.percentages.belanja)} ·
                      Jalan {formatPercent(preset.percentages.uangJalan)} · Istri{' '}
                      {formatPercent(preset.percentages.istri)} · Bank{' '}
                      {formatPercent(preset.percentages.bank)} · Mekar{' '}
                      {formatPercent(preset.percentages.mekar)} · Zakat{' '}
                      {formatPercent(preset.percentages.zakat)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingPreset(preset)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                    Terapkan
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Kalkulator Simulasi &amp; Proyeksi 12 Bulan
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Uji nominal pemasukan lain untuk melihat hasil pembagian 1 bulan
              dan akumulasi 12 bulan.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Simulasi Pemasukan Bulanan (Rp)
                </label>
                <RupiahInput
                  value={simIncome}
                  onChange={setSimIncome}
                  placeholder="6.000.000"
                  className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Simulasi Zakat
                </label>
                <select
                  value={simZakatMode}
                  onChange={(e) => setSimZakatMode(e.target.value as ZakatMode)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="bruto">Bruto (Total Pemasukan)</option>
                  <option value="neto">Neto (Setelah Belanja)</option>
                </select>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-semibold">Pos Alokasi</th>
                    <th className="py-2 text-right font-semibold">Rasio</th>
                    <th className="py-2 text-right font-semibold">1 Bulan</th>
                    <th className="py-2 text-right font-semibold">12 Bulan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {simulation.rows.map((row) => (
                    <tr key={row.key}>
                      <td className="py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <span>{row.label}</span>
                        </div>
                        {row.cadence === 'mingguan' && row.oneMonth > 0 && (
                          <div className="ml-4 font-mono text-[11px] font-normal text-rose-700 tabular-nums dark:text-rose-400">
                            ≈ {formatRupiah(Math.round(row.oneMonth / 4))}/minggu
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {formatPercent(row.pct)}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatRupiah(row.oneMonth)}
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                        {formatRupiah(row.twelveMonths)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 font-bold dark:border-slate-700">
                    <td className="py-2.5 text-slate-900 dark:text-slate-100">
                      Total Tersalurkan
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {formatPercent(
                        sumPercentages(activePercentages, currentAllocations)
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-900 tabular-nums dark:text-slate-100">
                      {formatRupiah(simulation.oneMonthTotal)}
                    </td>
                    <td className="py-2.5 text-right font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                      {formatRupiah(simulation.twelveMonthsTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {hasZakatPos && simZakatMode === 'neto' && simulation.netoSaving1M > 0 && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Dengan Zakat Neto, terdapat selisih{' '}
                <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {formatRupiah(simulation.netoSaving1M)}/bulan
                </strong>{' '}
                (atau{' '}
                <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {formatRupiah(simulation.netoSaving12M)}/tahun
                </strong>
                ) yang tetap aman di kas umum.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Modal Tambah / Edit Pos Alokasi */}
      {editorModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="allocation-editor-title"
          onClick={() => setEditorModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3
                id="allocation-editor-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {editingItem ? 'Edit Pos Alokasi' : 'Tambah Pos Alokasi Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorModalOpen(false)}
                aria-label="Tutup modal pos alokasi"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAllocationModal} className="space-y-4 p-5">
              {formModalError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                  {formModalError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nama Pos Alokasi *
                </label>
                <input
                  type="text"
                  required
                  value={formLabel}
                  onChange={(e) => setFormLabel(e.target.value)}
                  placeholder="Contoh: Cicilan Motor / Biaya Sekolah"
                  className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nama Singkat (Tombol)
                  </label>
                  <input
                    type="text"
                    value={formShortLabel}
                    onChange={(e) => setFormShortLabel(e.target.value)}
                    placeholder="Opsional (otomatis)"
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Jadwal / Periode
                  </label>
                  <select
                    value={formCadence}
                    onChange={(e) =>
                      setFormCadence(e.target.value as AllocationCadence)
                    }
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="fleksibel">
                      {getCadenceLabel('fleksibel')}
                    </option>
                    <option value="bulanan">
                      {getCadenceLabel('bulanan')} (Per Bulan)
                    </option>
                    <option value="mingguan">
                      {getCadenceLabel('mingguan')} (Estimasi ÷ 4)
                    </option>
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Warna Penanda
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ALLOCATION_COLOR_PALETTE.map((hex) => {
                    const active = formColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setFormColor(hex)}
                        aria-label={`Pilih warna ${hex}`}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-transform ${
                          active
                            ? 'scale-110 border-slate-900 ring-2 ring-blue-600 dark:border-white'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {active && <Check className="h-4 w-4 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Persentase (%)
                  </label>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={formPctText}
                      onChange={(e) => {
                        const sanitized = sanitizePercentInput(e.target.value);
                        if (sanitized !== null) setFormPctText(sanitized);
                      }}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <span className="font-mono text-sm font-semibold text-slate-500">
                      %
                    </span>
                  </div>
                </div>

                {!editingItem && parseDraftNumber(formPctText) > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ambil Porsi Dari Pos
                    </label>
                    <select
                      value={formDeductFromKey}
                      onChange={(e) => setFormDeductFromKey(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">Atur manual nanti</option>
                      {currentAllocations
                        .filter(
                          (a) =>
                            (activePercentages[a.key] ?? 0) >=
                            parseDraftNumber(formPctText)
                        )
                        .map((a) => (
                          <option key={a.key} value={a.key}>
                            {a.label} ({formatPercent(activePercentages[a.key] ?? 0)})
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditorModalOpen(false)}
                  className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Tambahkan Pos'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Pos Alokasi */}
      {deleteTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-allocation-title"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="delete-allocation-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Hapus Pos &ldquo;{deleteTarget.label}&rdquo;?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Pos ini akan dihapus dari daftar pembagian alokasi baru.
                  Riwayat transaksi lama di Buku Kas tetap aman dan tidak ikut
                  terhapus.
                </p>
              </div>
            </div>

            {(activePercentages[deleteTarget.key] ?? 0) > 0 && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Pindahkan sisa{' '}
                  <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                    {formatPercent(activePercentages[deleteTarget.key] ?? 0)}
                  </span>{' '}
                  ke pos lain agar total tetap 100%:
                </label>
                <select
                  value={deleteTransferToKey}
                  onChange={(e) => setDeleteTransferToKey(e.target.value)}
                  className="mt-2 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {currentAllocations
                    .filter((a) => a.key !== deleteTarget.key)
                    .map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label} ({formatPercent(activePercentages[a.key] ?? 0)}{' '}
                        →{' '}
                        {formatPercent(
                          (activePercentages[a.key] ?? 0) +
                            (activePercentages[deleteTarget.key] ?? 0)
                        )}
                        )
                      </option>
                    ))}
                  <option value="">
                    Jangan pindahkan (atur ulang manual di mode ubah)
                  </option>
                </select>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAllocation}
                className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Ya, Hapus Pos
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingPreset !== null}
        title={`Terapkan Preset "${pendingPreset?.name || ''}"?`}
        description={
          pendingPreset
            ? `Daftar pos akan disesuaikan ke 7 pos standar dengan rasio: Tabungan ${formatPercent(
                pendingPreset.percentages.tabungan
              )}, Belanja ${formatPercent(
                pendingPreset.percentages.belanja
              )}, Uang Jalan ${formatPercent(
                pendingPreset.percentages.uangJalan
              )}, Istri ${formatPercent(
                pendingPreset.percentages.istri
              )}, Bank ${formatPercent(
                pendingPreset.percentages.bank
              )}, Mekar ${formatPercent(
                pendingPreset.percentages.mekar
              )}, dan Zakat ${formatPercent(pendingPreset.percentages.zakat)}.`
            : ''
        }
        confirmLabel="Ya, Terapkan Preset"
        onConfirm={handleConfirmPreset}
        onCancel={() => setPendingPreset(null)}
      />
    </div>
  );
};
