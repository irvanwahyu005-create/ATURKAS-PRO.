import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { RupiahInput } from '../../components/RupiahInput';
import {
  getAllocationColorHex,
  getDailyJenisColor,
} from '../../lib/categoryColors';
import { generateId } from '../../lib/id';
import {
  DAILY_EXPENSE_PRESETS,
  formatMonthLabel,
  getAllocations,
  getLocalDateIso,
  isMonthClosed,
} from '../storage';
import type {
  AturKasConfig,
  KasTransaction,
  TransactionCategory,
  TransactionType,
} from '../types';

interface AturKasTxModalProps {
  open: boolean;
  config: AturKasConfig;
  initialTx: KasTransaction | null;
  presetType?: TransactionType;
  presetCategory?: TransactionCategory;
  presetTitle?: string;
  onSave: (tx: KasTransaction) => void;
  onClose: () => void;
}

export const AturKasTxModal: React.FC<AturKasTxModalProps> = ({
  open,
  config,
  initialTx,
  presetType = 'pengeluaran',
  presetCategory = 'belanja',
  presetTitle = '',
  onSave,
  onClose,
}) => {
  const allocations = useMemo(() => getAllocations(config), [config]);
  const fallbackCategory = allocations[0]?.key || 'belanja';
  const [type, setType] = useState<TransactionType>('pengeluaran');
  const [category, setCategory] = useState<TransactionCategory>('belanja');
  const [dailyTag, setDailyTag] = useState<string>('');
  const [date, setDate] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const initSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initSignatureRef.current = null;
      return;
    }
    const sig = initialTx
      ? `edit:${initialTx.id}`
      : `new:${presetType}:${presetCategory}:${presetTitle}`;
    if (initSignatureRef.current === sig) return;
    initSignatureRef.current = sig;

    setError('');
    const today = getLocalDateIso();
    if (initialTx) {
      const nextType: TransactionType =
        initialTx.type === 'pemasukan' ? 'pemasukan' : 'pengeluaran';
      const validCategories = new Set(allocations.map((m) => m.key));
      const normalizedCat: TransactionCategory =
        nextType === 'pemasukan'
          ? 'pemasukan_umum'
          : validCategories.has(initialTx.category)
          ? initialTx.category
          : fallbackCategory;
      setType(nextType);
      setCategory(normalizedCat);
      setDailyTag(initialTx.dailyTag || '');
      setDate(
        initialTx.date && initialTx.date.length >= 10
          ? initialTx.date.slice(0, 10)
          : today
      );
      setTitle(initialTx.title || '');
      setAmount(Number(initialTx.amount) || 0);
      setNotes(initialTx.notes || '');
    } else {
      const validCategories = new Set(allocations.map((m) => m.key));
      setType(presetType);
      setCategory(
        presetType === 'pemasukan'
          ? 'pemasukan_umum'
          : presetCategory !== 'pemasukan_umum' && validCategories.has(presetCategory)
          ? presetCategory
          : fallbackCategory
      );
      setDailyTag('');
      setDate(today);
      setTitle(presetTitle);
      setAmount(0);
      setNotes('');
    }
  }, [open, initialTx, presetType, presetCategory, presetTitle, allocations, fallbackCategory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'pemasukan') {
      setCategory('pemasukan_umum');
    } else if (category === 'pemasukan_umum') {
      setCategory(fallbackCategory);
    }
  };

  const initialMonthLocked = Boolean(
    initialTx && isMonthClosed(config, initialTx.date)
  );
  const selectedMonthLocked = Boolean(date && isMonthClosed(config, date));
  const isLocked = initialMonthLocked || selectedMonthLocked;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (initialMonthLocked && initialTx) {
      setError(
        `Transaksi bulan ${formatMonthLabel(
          initialTx.date.slice(0, 7)
        )} sudah Tutup Buku dan dikunci. Buka kembali buku di tab Tutup Buku jika ingin mengubah.`
      );
      return;
    }
    if (selectedMonthLocked) {
      setError(
        `Bulan ${formatMonthLabel(
          date.slice(0, 7)
        )} sudah Tutup Buku. Pilih tanggal di bulan yang terbuka atau buka kembali buku bulan tersebut.`
      );
      return;
    }
    if (!title.trim()) {
      setError('Keterangan transaksi wajib diisi.');
      return;
    }
    if (!amount || amount <= 0) {
      setError('Nominal harus lebih dari Rp 0.');
      return;
    }
    if (!date) {
      setError('Tanggal transaksi wajib diisi.');
      return;
    }

    const nowIso = new Date().toISOString();
    onSave({
      id: initialTx?.id ?? generateId(),
      date,
      type,
      category: type === 'pemasukan' ? 'pemasukan_umum' : category,
      dailyTag: type === 'pengeluaran' && dailyTag ? dailyTag : undefined,
      title: title.trim(),
      amount: Math.round(amount),
      notes: notes.trim(),
      sourceReceiptId: initialTx?.sourceReceiptId,
      createdAt: initialTx?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aturkas-tx-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-6">
          <h2
            id="aturkas-tx-modal-title"
            className="text-lg font-bold text-slate-900 dark:text-slate-100"
          >
            {initialTx ? 'Edit Transaksi Kas' : 'Catat Transaksi Kas'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Tutup modal transaksi"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {isLocked && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>
                Bulan{' '}
                <strong>
                  {formatMonthLabel(
                    (initialMonthLocked && initialTx
                      ? initialTx.date
                      : date
                    ).slice(0, 7)
                  )}
                </strong>{' '}
                sudah Tutup Buku. Buka kembali buku di tab <strong>Tutup Buku</strong> jika perlu mengubah atau menambah transaksi bulan ini.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Jenis Transaksi
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => handleTypeChange('pemasukan')}
                className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                  type === 'pemasukan'
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Pemasukan
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('pengeluaran')}
                className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                  type === 'pengeluaran'
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Pengeluaran / Alokasi
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tanggal *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {type === 'pengeluaran' ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Pos Alokasi *
                  </label>
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{
                      backgroundColor: getAllocationColorHex(category, config),
                    }}
                    aria-hidden="true"
                  />
                </div>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as TransactionCategory)
                  }
                  className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {allocations.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Kategori
                </label>
                <input
                  type="text"
                  readOnly
                  value={`Pemasukan (Dibagi Otomatis ke ${allocations.length} Pos)`}
                  className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400"
                />
              </div>
            )}
          </div>

          {type === 'pengeluaran' && (
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Kategori Harian (Opsional)
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {DAILY_EXPENSE_PRESETS.map((preset) => {
                  const selected = dailyTag === preset.tag;
                  const colorSpec = getDailyJenisColor(
                    preset.tag,
                    preset.defaultCategory,
                    config
                  );
                  return (
                    <button
                      key={preset.tag}
                      type="button"
                      onClick={() => {
                        if (selected) {
                          setDailyTag('');
                        } else {
                          setDailyTag(preset.tag);
                          const validKeys = new Set(allocations.map((m) => m.key));
                          if (validKeys.has(preset.defaultCategory)) {
                            setCategory(preset.defaultCategory);
                          }
                          if (!title.trim()) setTitle(preset.tag);
                        }
                      }}
                      style={
                        selected
                          ? {
                              backgroundColor: colorSpec.hex,
                              borderColor: colorSpec.hex,
                              color: '#ffffff',
                            }
                          : undefined
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? ''
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {!selected && (
                        <span
                          className="h-2 w-2 rounded-sm shrink-0"
                          style={{ backgroundColor: colorSpec.hex }}
                          aria-hidden="true"
                        />
                      )}
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Keterangan *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'pemasukan'
                  ? 'Contoh: Gaji bulanan atau hasil servis'
                  : 'Contoh: Belanja kebutuhan dapur mingguan'
              }
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Nominal (Rp) *
            </label>
            <RupiahInput
              value={amount}
              onChange={setAmount}
              placeholder="0"
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Catatan Tambahan (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detail rekening, toko, atau penerima"
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLocked}
              className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Simpan Transaksi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
