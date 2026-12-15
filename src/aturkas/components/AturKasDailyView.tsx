import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  Wallet,
} from 'lucide-react';
import { RupiahInput } from '../../components/RupiahInput';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  getAllocationColorHex,
  getDailyJenisColor,
} from '../../lib/categoryColors';
import { formatRupiah } from '../../lib/format';
import { generateId } from '../../lib/id';
import {
  DAILY_EXPENSE_PRESETS,
  formatDateId,
  formatMonthLabel,
  getAllocations,
  getCategoryLabel,
  getLocalDateIso,
  isMonthClosed,
} from '../storage';
import type { AllocationKey, AturKasConfig, KasTransaction } from '../types';
import { AturKasExpenseBreakdownCard } from './AturKasExpenseBreakdownCard';

interface AturKasDailyViewProps {
  transactions: KasTransaction[];
  config: AturKasConfig;
  onSaveTx: (tx: KasTransaction) => void;
  onEditTx: (tx: KasTransaction) => void;
  onDeleteTx: (id: string) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const AturKasDailyView: React.FC<AturKasDailyViewProps> = ({
  transactions,
  config,
  onSaveTx,
  onEditTx,
  onDeleteTx,
}) => {
  const allocations = useMemo(() => getAllocations(config), [config]);
  const [todayIso, setTodayIso] = useState(() => getLocalDateIso());
  const currentMonth = todayIso.slice(0, 7);

  const [selectedTag, setSelectedTag] = useState<string>(
    DAILY_EXPENSE_PRESETS[0].tag
  );
  const [category, setCategory] = useState<AllocationKey>(() => {
    const def = DAILY_EXPENSE_PRESETS[0].defaultCategory;
    return allocations.some((a) => a.key === def)
      ? def
      : allocations[0]?.key || 'belanja';
  });
  const [date, setDate] = useState(todayIso);
  const [title, setTitle] = useState(DAILY_EXPENSE_PRESETS[0].tag);

  useEffect(() => {
    const syncDate = () => {
      const fresh = getLocalDateIso();
      setTodayIso((prev) => {
        if (prev !== fresh) {
          setDate((curDate) => (curDate === prev ? fresh : curDate));
        }
        return fresh;
      });
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') syncDate();
    };
    window.addEventListener('focus', syncDate);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', syncDate);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  const [amount, setAmount] = useState(0);
  const [notes, setNotes] = useState('');
  const [viewFilter, setViewFilter] = useState<'hari_ini' | 'bulan_ini' | 'semua'>(
    'bulan_ini'
  );
  const [tagFilter, setTagFilter] = useState<string>('semua');
  const [txToDelete, setTxToDelete] = useState<KasTransaction | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSelectPreset = (preset: (typeof DAILY_EXPENSE_PRESETS)[number]) => {
    setSelectedTag(preset.tag);
    if (allocations.some((a) => a.key === preset.defaultCategory)) {
      setCategory(preset.defaultCategory);
    }
    setTitle(preset.tag);
    setFormError(null);
  };

  const dailyTransactions = useMemo(() => {
    return [...transactions]
      .filter((tx) => tx.type === 'pengeluaran')
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt)
      );
  }, [transactions]);

  const stats = useMemo(() => {
    let todayTotal = 0;
    let monthTotal = 0;
    const byTag = new Map<string, number>();

    for (const tx of dailyTransactions) {
      if (tx.date === todayIso) {
        todayTotal += tx.amount;
      }
      if (tx.date.startsWith(currentMonth)) {
        monthTotal += tx.amount;
        const label =
          tx.dailyTag?.trim() ||
          `Alokasi ${getCategoryLabel(tx.category, config)}`;
        byTag.set(label, (byTag.get(label) || 0) + tx.amount);
      }
    }

    const breakdown = Array.from(byTag.entries())
      .map(([tag, total]) => ({ tag, total }))
      .sort((a, b) => b.total - a.total);

    return {
      todayTotal,
      monthTotal,
      topItem: breakdown[0] ?? null,
      breakdown,
    };
  }, [dailyTransactions, todayIso, currentMonth, config]);

  const periodFilteredDaily = useMemo(() => {
    return dailyTransactions.filter((tx) => {
      if (viewFilter === 'hari_ini' && tx.date !== todayIso) return false;
      if (viewFilter === 'bulan_ini' && !tx.date.startsWith(currentMonth)) {
        return false;
      }
      return true;
    });
  }, [dailyTransactions, viewFilter, todayIso, currentMonth]);

  const visibleList = useMemo(() => {
    return periodFilteredDaily.filter((tx) => {
      if (tagFilter !== 'semua') {
        const jenisKey =
          tx.dailyTag?.trim() ||
          `Alokasi ${getCategoryLabel(tx.category, config)}`;
        if (jenisKey !== tagFilter) return false;
      }
      return true;
    });
  }, [periodFilteredDaily, tagFilter, config]);

  const activePeriodLabel =
    viewFilter === 'hari_ini'
      ? `Hari Ini (${formatDateId(todayIso)})`
      : viewFilter === 'bulan_ini'
      ? formatMonthLabel(currentMonth)
      : 'Semua Periode';

  const selectedDateLocked = isMonthClosed(config, date || todayIso);

  const handleQuickSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const targetDate = date || todayIso;
    if (isMonthClosed(config, targetDate)) {
      setFormError(
        `Bulan ${formatMonthLabel(
          targetDate.slice(0, 7)
        )} sudah Tutup Buku. Pilih tanggal di bulan yang masih terbuka atau buka kembali buku di menu Keuangan → Tutup Buku.`
      );
      return;
    }
    if (!amount || amount <= 0) {
      setFormError('Masukkan nominal pengeluaran lebih dari Rp 0.');
      return;
    }
    const cleanTitle = title.trim() || selectedTag;
    const nowIso = new Date().toISOString();
    onSaveTx({
      id: generateId(),
      date: targetDate,
      type: 'pengeluaran',
      category,
      dailyTag: selectedTag,
      title: cleanTitle,
      amount: Math.round(amount),
      notes: notes.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setAmount(0);
    setNotes('');
    setTitle(selectedTag);
    setFeedback(
      `${cleanTitle} (${formatRupiah(amount)}) dicatat ke pos ${getCategoryLabel(
        category,
        config
      )} & Ringkasan Bulanan.`
    );
  };

  const activePreset =
    DAILY_EXPENSE_PRESETS.find((p) => p.tag === selectedTag) ??
    DAILY_EXPENSE_PRESETS[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Pengeluaran Harian
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 sm:text-sm">
            Catat cepat rokok, bensin, jajan, &amp; belanja alat servis —
            otomatis mengurangi sisa pos dan terintegrasi ke Ringkasan Bulanan.
          </p>
        </div>
        <div className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400 shrink-0">
          {formatMonthLabel(currentMonth)}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Keluar Hari Ini</span>
            <CalendarDays className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {formatRupiah(stats.todayTotal)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Bulan Ini</span>
            <Wallet className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {formatRupiah(stats.monthTotal)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Terbesar Bulan Ini</span>
            <Receipt className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
              {stats.topItem && (
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{
                    backgroundColor: getDailyJenisColor(
                      stats.topItem.tag,
                      undefined,
                      config
                    ).hex,
                  }}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">
                {stats.topItem ? stats.topItem.tag : '-'}
              </span>
            </span>
            <span className="font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-100 shrink-0">
              {stats.topItem ? formatRupiah(stats.topItem.total) : 'Rp 0'}
            </span>
          </div>
        </div>
      </div>

      {/* Fast Daily Entry Card */}
      <form
        onSubmit={handleQuickSave}
        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Catat Cepat Pengeluaran
          </h2>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pilih kategori lalu isi nominal
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {DAILY_EXPENSE_PRESETS.map((preset) => {
            const active = selectedTag === preset.tag;
            const colorSpec = getDailyJenisColor(
              preset.tag,
              preset.defaultCategory,
              config
            );
            return (
              <button
                key={preset.tag}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                style={
                  active
                    ? {
                        backgroundColor: colorSpec.hex,
                        borderColor: colorSpec.hex,
                        color: '#ffffff',
                      }
                    : undefined
                }
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? ''
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {active ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: colorSpec.hex }}
                    aria-hidden="true"
                  />
                )}
                {preset.label}
              </button>
            );
          })}
        </div>

        {selectedDateLocked && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              Bulan <strong>{formatMonthLabel((date || todayIso).slice(0, 7))}</strong> sudah Tutup Buku. Pilih tanggal di bulan yang terbuka untuk mencatat pengeluaran.
            </span>
          </div>
        )}

        {formError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {formError}
          </div>
        )}

        {feedback && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Nominal (Rp) *
            </label>
            <div className="mt-1">
              <RupiahInput
                value={amount}
                onChange={setAmount}
                placeholder="15000"
                ariaLabel="Nominal pengeluaran harian"
              />
            </div>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Keterangan *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={activePreset.placeholder}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-center justify-between gap-1.5">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Potong Pos
              </label>
              <span
                className="h-2 w-2 rounded-sm shrink-0"
                style={{
                  backgroundColor: getAllocationColorHex(category, config),
                }}
                aria-hidden="true"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AllocationKey)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {allocations.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Tanggal
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Catat
            </button>
          </div>
        </div>

        <div className="mt-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan singkat (opsional, misal: warung depan / toko teknik)"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </form>

      {/* Breakdown & Recent Daily List */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Perincian Pengeluaran Berdasarkan Jenisnya */}
        <AturKasExpenseBreakdownCard
          transactions={periodFilteredDaily}
          config={config}
          periodLabel={activePeriodLabel}
          selectedJenisFilter={tagFilter}
          onSelectJenisFilter={setTagFilter}
          onEditTx={onEditTx}
          className="lg:col-span-5"
        />

        {/* Recent Daily List */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Riwayat Pengeluaran
                {tagFilter !== 'semua' ? ` · ${tagFilter}` : ''}
              </h2>
              {tagFilter !== 'semua' && (
                <button
                  type="button"
                  onClick={() => setTagFilter('semua')}
                  className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              {(
                [
                  ['hari_ini', 'Hari Ini'],
                  ['bulan_ini', 'Bulan Ini'],
                  ['semua', 'Semua'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setViewFilter(k)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    viewFilter === k
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {visibleList.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada catatan pengeluaran untuk filter ini.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {visibleList.slice(0, 25).map((tx) => {
                const txLocked = isMonthClosed(config, tx.date);
                return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100 sm:text-sm">
                      {tx.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {formatDateId(tx.date)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="h-2 w-2 rounded-sm shrink-0"
                          style={{
                            backgroundColor: getAllocationColorHex(
                              tx.category,
                              config
                            ),
                          }}
                          aria-hidden="true"
                        />
                        Pos {getCategoryLabel(tx.category, config)}
                      </span>
                      {tx.dailyTag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className="font-semibold"
                            style={{
                              color: getDailyJenisColor(
                                tx.dailyTag,
                                tx.category,
                                config
                              ).hex,
                            }}
                          >
                            {tx.dailyTag}
                          </span>
                        </>
                      )}
                      {tx.notes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{tx.notes}</span>
                        </>
                      )}
                      {txLocked && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <Lock className="h-3 w-3" />
                            Tutup Buku
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-slate-100 sm:text-sm">
                      -{formatRupiah(tx.amount)}
                    </span>
                    <button
                      type="button"
                      disabled={txLocked}
                      onClick={() => onEditTx(tx)}
                      title={
                        txLocked
                          ? 'Bulan ini sudah tutup buku'
                          : `Edit ${tx.title}`
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      aria-label={`Edit ${tx.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={txLocked}
                      onClick={() => setTxToDelete(tx)}
                      title={
                        txLocked
                          ? 'Bulan ini sudah tutup buku'
                          : `Hapus ${tx.title}`
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
                      aria-label={`Hapus ${tx.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={txToDelete !== null}
        title="Hapus Pengeluaran Harian?"
        description={
          txToDelete
            ? `"${txToDelete.title}" sebesar ${formatRupiah(
                txToDelete.amount
              )} akan dihapus dan saldo pos ${getCategoryLabel(
                txToDelete.category,
                config
              )} disesuaikan.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        destructive
        onConfirm={() => {
          if (txToDelete) onDeleteTx(txToDelete.id);
          setTxToDelete(null);
        }}
        onCancel={() => setTxToDelete(null)}
      />
    </div>
  );
};
