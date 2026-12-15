import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Filter, Lock, Pencil } from 'lucide-react';
import {
  getAllocationColorHex,
  getDailyJenisColor,
} from '../../lib/categoryColors';
import { formatRupiah } from '../../lib/format';
import {
  formatDateId,
  getCategoryLabel,
  isMonthClosed,
} from '../storage';
import type { AturKasConfig, KasTransaction } from '../types';

export type ExpenseBreakdownMode = 'jenis' | 'pos';

interface AturKasExpenseBreakdownCardProps {
  transactions: KasTransaction[];
  config?: AturKasConfig;
  periodLabel: string;
  selectedJenisFilter?: string;
  onSelectJenisFilter?: (jenis: string) => void;
  onEditTx?: (tx: KasTransaction) => void;
  className?: string;
}

function resolveJenisKey(
  tx: KasTransaction,
  config?: AturKasConfig
): string {
  const tag = tx.dailyTag?.trim();
  if (tag) return tag;
  return `Alokasi ${getCategoryLabel(tx.category, config)}`;
}

function getJenisColor(
  key: string,
  idx: number,
  mode: ExpenseBreakdownMode,
  config?: AturKasConfig,
  sampleCategory?: string
): string {
  if (mode === 'pos' && sampleCategory) {
    return getAllocationColorHex(sampleCategory, config);
  }
  return getDailyJenisColor(key, sampleCategory, config, idx).hex;
}

export const AturKasExpenseBreakdownCard: React.FC<
  AturKasExpenseBreakdownCardProps
> = ({
  transactions,
  config,
  periodLabel,
  selectedJenisFilter,
  onSelectJenisFilter,
  onEditTx,
  className = '',
}) => {
  const [mode, setMode] = useState<ExpenseBreakdownMode>('jenis');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const { totalExpense, totalCount, groups } = useMemo(() => {
    const expenses = transactions
      .filter((tx) => tx.type === 'pengeluaran' && tx.amount > 0)
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt)
      );

    let sum = 0;
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        total: number;
        items: KasTransaction[];
      }
    >();

    for (const tx of expenses) {
      sum += tx.amount;
      const key =
        mode === 'jenis'
          ? resolveJenisKey(tx, config)
          : getCategoryLabel(tx.category, config);
      const current = map.get(key) || {
        key,
        label: key,
        total: 0,
        items: [],
      };
      current.total += tx.amount;
      current.items.push(tx);
      map.set(key, current);
    }

    const sortedGroups = Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .map((g, idx) => ({
        ...g,
        count: g.items.length,
        avg: Math.round(g.total / g.items.length),
        sharePct: sum > 0 ? (g.total / sum) * 100 : 0,
        color: getJenisColor(g.key, idx, mode, config, g.items[0]?.category),
      }));

    return {
      totalExpense: sum,
      totalCount: expenses.length,
      groups: sortedGroups,
    };
  }, [transactions, mode, config]);

  const topGroup = groups[0] ?? null;

  return (
    <section
      aria-label="Perincian pengeluaran berdasarkan jenisnya"
      className={`rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {/* Header & Mode Switch */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
            Perincian Pengeluaran Berdasarkan Jenisnya
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{periodLabel}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{totalCount} transaksi</span>
            <span aria-hidden="true"> · </span>
            <span>Klik jenis untuk lihat rincian item</span>
          </p>
        </div>

        <div
          role="group"
          aria-label="Mode pengelompokan pengeluaran"
          className="inline-flex self-start rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950 shrink-0"
        >
          <button
            type="button"
            onClick={() => {
              setMode('jenis');
              setExpandedKey(null);
            }}
            className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'jenis'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            Per Jenis
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('pos');
              setExpandedKey(null);
            }}
            className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'pos'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            Per Pos Alokasi
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Belum ada pengeluaran tercatat untuk periode {periodLabel.toLowerCase()}.
        </div>
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-1 gap-3 border-b border-slate-100 py-3.5 dark:border-slate-800 sm:grid-cols-3">
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Total Pengeluaran
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatRupiah(totalExpense)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {mode === 'jenis' ? 'Jumlah Jenis Pengeluaran' : 'Pos Alokasi Terpakai'}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {groups.length} {mode === 'jenis' ? 'jenis' : 'pos'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Porsi Terbesar
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                <span className="truncate">{topGroup?.label ?? '-'}</span>
                {topGroup && (
                  <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-400 shrink-0">
                    ({topGroup.sharePct.toFixed(1).replace('.', ',')}%)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Breakdown Rows */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {groups.map((group) => {
              const isExpanded = expandedKey === group.key;
              const isFiltered =
                mode === 'jenis' &&
                selectedJenisFilter !== undefined &&
                selectedJenisFilter === group.key;
              const barWidth = Math.min(100, Math.max(3, group.sharePct));
              const pctText = `${group.sharePct.toFixed(1).replace('.', ',')}%`;

              return (
                <div key={group.key} className="py-3 first:pt-3.5 last:pb-1">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedKey((prev) =>
                          prev === group.key ? null : group.key
                        )
                      }
                      className="group flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <span className="mt-1 text-slate-400 transition-colors group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200 shrink-0">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                      <span
                        className="mt-1.5 h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: group.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <span className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                            {group.label}
                          </span>
                          <div className="flex items-baseline gap-2 shrink-0">
                            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                              {formatRupiah(group.total)}
                            </span>
                            <span className="font-mono text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                              {pctText}
                            </span>
                          </div>
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono tabular-nums">
                            {group.count} transaksi
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            rata-rata {formatRupiah(group.avg)}
                          </span>
                        </div>

                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full transition-all duration-200"
                            style={{
                              width: `${barWidth}%`,
                              backgroundColor: group.color,
                            }}
                          />
                        </div>
                      </div>
                    </button>

                    {onSelectJenisFilter && mode === 'jenis' && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectJenisFilter(isFiltered ? 'semua' : group.key)
                        }
                        title={
                          isFiltered
                            ? 'Tampilkan semua riwayat'
                            : `Filter riwayat hanya ${group.label}`
                        }
                        className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isFiltered
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Filter className="h-3 w-3" />
                        {isFiltered ? 'Aktif' : 'Filter'}
                      </button>
                    )}
                  </div>

                  {/* Expanded Itemized Details */}
                  {isExpanded && (
                    <div className="mt-3 ml-6 border-t border-slate-100 pt-2 dark:border-slate-800">
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {group.items.map((tx) => {
                          const txLocked = isMonthClosed(config, tx.date);
                          return (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-800 dark:text-slate-200">
                                {tx.title}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="font-mono tabular-nums">
                                  {formatDateId(tx.date)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    className="h-1.5 w-1.5 rounded-sm shrink-0"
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
                                {mode === 'pos' && tx.dailyTag && (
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
                                      <Lock className="h-2.5 w-2.5" />
                                      Tutup Buku
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                {formatRupiah(tx.amount)}
                              </span>
                              {onEditTx && (
                                <button
                                  type="button"
                                  disabled={txLocked}
                                  onClick={() => onEditTx(tx)}
                                  title={
                                    txLocked
                                      ? 'Bulan ini sudah tutup buku'
                                      : `Edit ${tx.title}`
                                  }
                                  aria-label={`Edit ${tx.title}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
