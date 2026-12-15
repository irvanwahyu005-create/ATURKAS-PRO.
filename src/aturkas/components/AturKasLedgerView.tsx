import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  getAllocationColorHex,
  getDailyJenisColor,
} from '../../lib/categoryColors';
import { calculateReceiptTotals, formatRupiah } from '../../lib/format';
import { generateId } from '../../lib/id';
import type { ServiceReceipt } from '../../types/receipt';
import {
  formatDateId,
  formatMonthLabel,
  getAllocations,
  getCategoryLabel,
  getClosingForMonth,
  getCurrentMonthIso,
  getLocalDateIso,
  getMonthlyClosings,
  isMonthClosed,
  resolveOpenTransactionDate,
} from '../storage';
import type {
  AturKasBackupPayload,
  AturKasConfig,
  KasTransaction,
  TransactionCategory,
  TransactionType,
} from '../types';

interface AturKasLedgerViewProps {
  transactions: KasTransaction[];
  config: AturKasConfig;
  serviceReceipts: ServiceReceipt[];
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  onAddTx: () => void;
  onEditTx: (tx: KasTransaction) => void;
  onDeleteTx: (id: string) => void;
  onImportServisIncome: (newTxs: KasTransaction[]) => void;
  onImportJsonBackup: (payload: AturKasBackupPayload) => void;
}

export const AturKasLedgerView: React.FC<AturKasLedgerViewProps> = ({
  transactions,
  config,
  serviceReceipts,
  selectedPeriod,
  onChangePeriod,
  onAddTx,
  onEditTx,
  onDeleteTx,
  onImportServisIncome,
  onImportJsonBackup,
}) => {
  const allocations = useMemo(() => getAllocations(config), [config]);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'semua' | TransactionType>(
    'semua'
  );
  const [categoryFilter, setCategoryFilter] = useState<
    'semua' | TransactionCategory
  >('semua');
  const [jenisFilter, setJenisFilter] = useState<string>('semua');
  const periodFilter = selectedPeriod;
  const setPeriodFilter = onChangePeriod;

  const [txToDelete, setTxToDelete] = useState<KasTransaction | null>(null);
  const [pendingJsonImport, setPendingJsonImport] =
    useState<AturKasBackupPayload | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([getCurrentMonthIso()]);
    if (periodFilter && periodFilter !== 'semua') {
      set.add(periodFilter);
    }
    for (const tx of transactions) {
      if (tx.date.length >= 7) set.add(tx.date.slice(0, 7));
    }
    for (const c of getMonthlyClosings(config)) {
      set.add(c.month);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, config, periodFilter]);

  const activeClosing =
    periodFilter !== 'semua' ? getClosingForMonth(config, periodFilter) : null;

  const availableJenisList = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.type !== 'pengeluaran') continue;
      const key =
        tx.dailyTag?.trim() ||
        `Alokasi ${getCategoryLabel(tx.category, config)}`;
      set.add(key);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id-ID'));
  }, [transactions, config]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt)
      )
      .filter((tx) => {
        if (typeFilter !== 'semua' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'semua' && tx.category !== categoryFilter) {
          return false;
        }
        if (jenisFilter !== 'semua') {
          if (tx.type !== 'pengeluaran') return false;
          const key =
            tx.dailyTag?.trim() ||
            `Alokasi ${getCategoryLabel(tx.category, config)}`;
          if (key !== jenisFilter) return false;
        }
        if (periodFilter !== 'semua' && !tx.date.startsWith(periodFilter)) {
          return false;
        }
        if (!q) return true;
        return (
          tx.title.toLowerCase().includes(q) ||
          tx.notes.toLowerCase().includes(q) ||
          (tx.dailyTag || '').toLowerCase().includes(q) ||
          getCategoryLabel(tx.category, config).toLowerCase().includes(q)
        );
      });
  }, [
    transactions,
    config,
    searchQuery,
    typeFilter,
    categoryFilter,
    jenisFilter,
    periodFilter,
  ]);

  const filteredTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'pemasukan') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filteredTransactions]);

  const unimportedServisIncome = useMemo(() => {
    const existingIds = new Set(
      transactions.map((t) => t.sourceReceiptId).filter(Boolean)
    );
    return serviceReceipts.filter((r) => {
      if (r.status === 'Dibatalkan') return false;
      if (existingIds.has(r.id)) return false;
      const paid =
        r.paymentStatus === 'Lunas'
          ? calculateReceiptTotals(r).grandTotal
          : r.paymentStatus === 'DP'
          ? r.dpAmount || 0
          : 0;
      return paid > 0;
    });
  }, [serviceReceipts, transactions]);

  const handlePullServisIncome = () => {
    if (unimportedServisIncome.length === 0) return;
    const nowIso = new Date().toISOString();
    const todayLocal = getLocalDateIso();
    const newTxs: KasTransaction[] = unimportedServisIncome.map((r) => {
      const paid =
        r.paymentStatus === 'Lunas'
          ? calculateReceiptTotals(r).grandTotal
          : r.dpAmount || 0;
      const parsedDate = new Date(r.updatedAt || r.createdAt);
      const origDate = Number.isNaN(parsedDate.getTime())
        ? todayLocal
        : getLocalDateIso(parsedDate);
      const finalDate = resolveOpenTransactionDate(config, origDate);
      const shiftedBecauseClosed = finalDate !== origDate;
      return {
        id: generateId(),
        date: finalDate,
        type: 'pemasukan',
        category: 'pemasukan_umum',
        title: `Hasil Servis ${r.receiptNo} (${r.customerName})`,
        amount: Math.round(paid),
        notes: `${r.deviceBrandModel} · Status ${r.paymentStatus}${
          shiftedBecauseClosed ? ` (Nota tgl ${origDate})` : ''
        }`,
        sourceReceiptId: r.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });
    onImportServisIncome(newTxs);
    setFeedback({
      kind: 'ok',
      text: `${newTxs.length} transaksi pemasukan dari ServisNota berhasil ditambahkan ke Buku Kas.`,
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Tanggal',
      'Jenis',
      'Pos Alokasi',
      'Kategori Harian',
      'Keterangan',
      'Nominal (Rp)',
      'Catatan',
    ];
    const escapeCsv = (val: string | number) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;

    const rows = filteredTransactions.map((tx) =>
      [
        tx.date,
        tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
        getCategoryLabel(tx.category, config),
        tx.dailyTag || '',
        tx.title,
        tx.amount,
        tx.notes,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AturKas-BukuKas-${
      periodFilter !== 'semua' ? periodFilter : getLocalDateIso()
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload: AturKasBackupPayload = {
      app: 'AturKas',
      version: 1,
      exportedAt: new Date().toISOString(),
      config,
      transactions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aturkas-backup-${getLocalDateIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AturKasBackupPayload;
      if (!parsed || !Array.isArray(parsed.transactions)) {
        throw new Error('File JSON bukan format cadangan AturKas.');
      }
      setPendingJsonImport(parsed);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file JSON.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Buku Kas &amp; Ekspor Data
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Kelola catatan pemasukan dan pengeluaran tiap pos alokasi serta
            ekspor laporan CSV / cadangan JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unimportedServisIncome.length > 0 && (
            <button
              type="button"
              onClick={handlePullServisIncome}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
            >
              <Wrench className="h-3.5 w-3.5" />
              Tarik {unimportedServisIncome.length} Omzet ServisNota
            </button>
          )}
          <button
            type="button"
            onClick={onAddTx}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Catat Transaksi
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search, Filters & Export Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari keterangan atau catatan..."
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'semua' | TransactionType)
              }
              aria-label="Filter tipe transaksi"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="semua">Semua Tipe</option>
              <option value="pemasukan">Pemasukan</option>
              <option value="pengeluaran">Pengeluaran</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={jenisFilter}
              onChange={(e) => setJenisFilter(e.target.value)}
              aria-label="Filter jenis pengeluaran"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="semua">Semua Jenis Pengeluaran</option>
              {availableJenisList.map((jenis) => (
                <option key={jenis} value={jenis}>
                  {jenis}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value as 'semua' | TransactionCategory
                )
              }
              aria-label="Filter pos alokasi"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="semua">Semua Pos Alokasi</option>
              <option value="pemasukan_umum">Pemasukan</option>
              {allocations.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              aria-label="Filter bulan"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="semua">Semua Bulan</option>
              {availablePeriods.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <span>
              {filteredTransactions.length} dari {transactions.length} transaksi
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400">
              Masuk +{formatRupiah(filteredTotals.income)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-800 dark:text-slate-200">
              Keluar -{formatRupiah(filteredTotals.expense)}
            </span>
            {activeClosing && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                  <Lock className="h-3 w-3" />
                  Tutup Buku ({formatMonthLabel(activeClosing.month)})
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Ekspor CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              Unduh JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Impor JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleSelectJson}
              className="hidden"
            />
          </div>
        </div>
      </div>

      {/* Ledger Table / List */}
      {filteredTransactions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tidak ada transaksi yang cocok
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Coba ubah filter pencarian atau catat transaksi kas baru.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTransactions.map((tx) => {
              const txLocked = isMonthClosed(config, tx.date);
              return (
              <div
                key={tx.id}
                className="flex flex-col justify-between gap-3 px-5 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tx.title}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {formatDateId(tx.date)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        tx.type === 'pemasukan'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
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
                      {getCategoryLabel(tx.category, config)}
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

                <div className="flex items-center justify-between gap-4 shrink-0 sm:justify-end">
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      tx.type === 'pemasukan'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tx.type === 'pemasukan' ? '+' : '-'}
                    {formatRupiah(tx.amount)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={txLocked}
                      onClick={() => onEditTx(tx)}
                      title={
                        txLocked
                          ? 'Bulan ini sudah tutup buku'
                          : `Edit ${tx.title}`
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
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
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
                      aria-label={`Hapus ${tx.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={txToDelete !== null}
        title="Hapus Transaksi Kas?"
        description={
          txToDelete
            ? `Transaksi "${txToDelete.title}" sebesar ${formatRupiah(
                txToDelete.amount
              )} akan dihapus dari Buku Kas.`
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

      <ConfirmDialog
        open={pendingJsonImport !== null}
        title="Impor & Ganti Data Buku Kas?"
        description={
          pendingJsonImport
            ? `Data Buku Kas saat ini (${transactions.length} transaksi) akan diganti dengan ${pendingJsonImport.transactions.length} transaksi dari file JSON yang dipilih.`
            : ''
        }
        confirmLabel="Impor & Ganti Data"
        destructive
        onConfirm={() => {
          if (pendingJsonImport) {
            onImportJsonBackup(pendingJsonImport);
            setFeedback({
              kind: 'ok',
              text: `${pendingJsonImport.transactions.length} transaksi berhasil dipulihkan dari cadangan JSON.`,
            });
          }
          setPendingJsonImport(null);
        }}
        onCancel={() => setPendingJsonImport(null)}
      />
    </div>
  );
};
