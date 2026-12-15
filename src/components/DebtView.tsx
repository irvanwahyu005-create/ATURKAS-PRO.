import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookUser,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HandCoins,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { getAllocations } from '../aturkas/storage';
import type { AturKasConfig } from '../aturkas/types';
import {
  getDebtStatusColor,
  getDebtTypeColor,
} from '../lib/categoryColors';
import {
  isEmbeddedIframe,
  isNativeContactPickerSupported,
  normalizeContactPhoneForMatch,
  normalizePhoneInput,
  pickFromDeviceContacts,
} from '../lib/contacts';
import {
  buildWhatsAppUrl,
  formatRupiah,
  formatTanggalSingkat,
} from '../lib/format';
import { generateId } from '../lib/id';
import type {
  CustomerContact,
  DebtPaymentEntry,
  DebtRecord,
  DebtStatus,
  DebtType,
} from '../types/receipt';
import { ConfirmDialog } from './ConfirmDialog';
import { RupiahInput } from './RupiahInput';

interface DebtViewProps {
  debts: DebtRecord[];
  contacts: CustomerContact[];
  aturKasConfig: AturKasConfig;
  externalAddSignal?: number;
  onSaveDebt: (debt: DebtRecord) => Promise<void>;
  onDeleteDebt: (id: string) => Promise<void>;
  onRecordDebtPayment: (
    debtId: string,
    payment: DebtPaymentEntry,
    options: { recordToKas: boolean; kasCategory?: string }
  ) => Promise<void>;
  onImportContacts: (
    items: Array<{ name: string; phone: string }>
  ) => Promise<void>;
  onOpenContactsSync?: () => void;
}

type TypeFilter = 'semua' | DebtType;
type StatusFilter = 'aktif' | 'semua' | DebtStatus;

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = new Date(fy, (fm || 1) - 1, fd || 1).getTime();
  const toMs = new Date(ty, (tm || 1) - 1, td || 1).getTime();
  return Math.round((toMs - fromMs) / 86400000);
}

function computeDebtStatus(totalAmount: number, paidAmount: number): DebtStatus {
  if (totalAmount > 0 && paidAmount >= totalAmount) return 'Lunas';
  if (paidAmount > 0) return 'Dicicil';
  return 'Belum Lunas';
}

export const DebtView: React.FC<DebtViewProps> = ({
  debts,
  contacts,
  aturKasConfig,
  externalAddSignal = 0,
  onSaveDebt,
  onDeleteDebt,
  onRecordDebtPayment,
  onImportContacts,
  onOpenContactsSync,
}) => {
  const todayIso = getTodayIso();
  const soonIso = addDaysIso(todayIso, 3);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('semua');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('aktif');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPaymentIds, setExpandedPaymentIds] = useState<
    Record<string, boolean>
  >({});
  const [notice, setNotice] = useState<string | null>(null);

  // Form Modal State (Add / Edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);
  const [debtType, setDebtType] = useState<DebtType>('hutang');
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [description, setDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState(0);
  const [initialPaidAmount, setInitialPaidAmount] = useState(0);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Contact Picker & Autocomplete inside Add/Edit Modal
  const [showContactList, setShowContactList] = useState(false);
  const [contactPickerSearch, setContactPickerSearch] = useState('');
  const [showNameAutocomplete, setShowNameAutocomplete] = useState(false);
  const [showPhoneAutocomplete, setShowPhoneAutocomplete] = useState(false);
  const [contactHint, setContactHint] = useState('');

  // Payment / Installment Modal State
  const [paymentModalDebt, setPaymentModalDebt] = useState<DebtRecord | null>(
    null
  );
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(todayIso);
  const [payNote, setPayNote] = useState('');
  const [recordToKas, setRecordToKas] = useState(true);
  const [kasCategory, setKasCategory] = useState('belanja');
  const [paymentError, setPaymentError] = useState('');
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  // Delete Confirmation State
  const [debtToDelete, setDebtToDelete] = useState<DebtRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const allocations = useMemo(
    () => getAllocations(aturKasConfig),
    [aturKasConfig]
  );

  const inIframe = useMemo(() => isEmbeddedIframe(), []);
  const supportsNativeContacts = useMemo(
    () => isNativeContactPickerSupported(),
    []
  );

  const openAddModal = (presetType: DebtType = 'hutang') => {
    setEditingDebt(null);
    setDebtType(presetType);
    setPersonName('');
    setPersonPhone('');
    setDescription('');
    setTotalAmount(0);
    setInitialPaidAmount(0);
    setDueDate('');
    setNotes('');
    setFormError('');
    setContactHint('');
    setShowContactList(false);
    setContactPickerSearch('');
    setShowNameAutocomplete(false);
    setShowPhoneAutocomplete(false);
    setFormOpen(true);
  };

  const openEditModal = (debt: DebtRecord) => {
    setEditingDebt(debt);
    setDebtType(debt.type);
    setPersonName(debt.personName);
    setPersonPhone(debt.personPhone);
    setDescription(debt.description);
    setTotalAmount(debt.totalAmount);
    setInitialPaidAmount(debt.paidAmount);
    setDueDate(debt.dueDate || '');
    setNotes(debt.notes || '');
    setFormError('');
    setContactHint('');
    setShowContactList(false);
    setContactPickerSearch('');
    setShowNameAutocomplete(false);
    setShowPhoneAutocomplete(false);
    setFormOpen(true);
  };

  const lastExternalAddRef = useRef(externalAddSignal);
  useEffect(() => {
    if (externalAddSignal !== lastExternalAddRef.current) {
      lastExternalAddRef.current = externalAddSignal;
      openAddModal('hutang');
    }
  }, [externalAddSignal]);

  const matchingNameSuggestions = useMemo(() => {
    const q = personName.trim().toLowerCase();
    const normQ = normalizeContactPhoneForMatch(personName);
    if (!q || contacts.length === 0) return [];
    return contacts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (normQ.length >= 3 &&
            normalizeContactPhoneForMatch(c.phone).includes(normQ))
      )
      .slice(0, 6);
  }, [personName, contacts]);

  const matchingPhoneSuggestions = useMemo(() => {
    const rawQ = personPhone.trim().toLowerCase();
    const digitsQ = rawQ.replace(/\D/g, '');
    const normQ = normalizeContactPhoneForMatch(rawQ);
    if ((!rawQ && !digitsQ) || contacts.length === 0) return [];
    return contacts
      .filter((c) => {
        if (!c.phone) return false;
        const normC = normalizeContactPhoneForMatch(c.phone);
        return (
          (digitsQ.length >= 2 &&
            (normC.includes(digitsQ) ||
              (normQ.length >= 3 && normC.includes(normQ)))) ||
          c.phone.toLowerCase().includes(rawQ) ||
          c.name.toLowerCase().includes(rawQ)
        );
      })
      .slice(0, 6);
  }, [personPhone, contacts]);

  const filteredContactDirectory = useMemo(() => {
    const q = contactPickerSearch.trim().toLowerCase();
    const normQ = normalizeContactPhoneForMatch(contactPickerSearch);
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (normQ.length >= 3 &&
          normalizeContactPhoneForMatch(c.phone).includes(normQ))
    );
  }, [contacts, contactPickerSearch]);

  const handlePickNativeContact = async () => {
    setContactHint('');
    try {
      const picked = await pickFromDeviceContacts();
      if (!picked) {
        setContactHint('Tidak ada kontak yang dipilih.');
        return;
      }
      setPersonName(picked.name);
      setPersonPhone(picked.phone);
      setShowContactList(false);
      await onImportContacts([{ name: picked.name, phone: picked.phone }]);
      setContactHint(`Kontak "${picked.name}" dipilih dan disimpan ke daftar.`);
    } catch (err) {
      setContactHint(
        err instanceof Error ? err.message : 'Gagal mengambil kontak HP.'
      );
    }
  };

  const metrics = useMemo(() => {
    let totalRemainingHutang = 0;
    let totalRemainingPiutang = 0;
    let activeCount = 0;
    let paidOffCount = 0;
    let dueSoonOrOverdueCount = 0;

    for (const d of debts) {
      const remaining = Math.max(0, d.totalAmount - d.paidAmount);
      if (d.status === 'Lunas' || remaining <= 0) {
        paidOffCount += 1;
        continue;
      }
      activeCount += 1;
      if (d.type === 'hutang') {
        totalRemainingHutang += remaining;
      } else {
        totalRemainingPiutang += remaining;
      }
      if (d.dueDate && d.dueDate <= soonIso) {
        dueSoonOrOverdueCount += 1;
      }
    }

    return {
      totalRemainingHutang,
      totalRemainingPiutang,
      activeCount,
      paidOffCount,
      dueSoonOrOverdueCount,
    };
  }, [debts, soonIso]);

  const filteredDebts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return debts.filter((d) => {
      if (typeFilter !== 'semua' && d.type !== typeFilter) return false;
      if (statusFilter === 'aktif' && d.status === 'Lunas') return false;
      if (
        statusFilter !== 'aktif' &&
        statusFilter !== 'semua' &&
        d.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.personName.toLowerCase().includes(q) ||
        d.personPhone.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q)
      );
    });
  }, [debts, searchQuery, typeFilter, statusFilter]);

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = personName.trim();
    const cleanPhone = normalizePhoneInput(personPhone.trim()) || personPhone.trim();
    const cleanDesc = description.trim();

    if (!cleanName) {
      setFormError('Nama orang atau toko wajib diisi.');
      return;
    }
    if (totalAmount <= 0) {
      setFormError('Total nominal harus lebih besar dari Rp 0.');
      return;
    }
    if (!editingDebt && initialPaidAmount > totalAmount) {
      setFormError('Nominal sudah dibayar awal tidak boleh melebihi total nominal.');
      return;
    }

    setIsSavingForm(true);
    try {
      const nowIso = new Date().toISOString();
      if (editingDebt) {
        const clampedPaid = Math.min(editingDebt.paidAmount, totalAmount);
        const updated: DebtRecord = {
          ...editingDebt,
          type: debtType,
          personName: cleanName,
          personPhone: cleanPhone,
          description: cleanDesc || (debtType === 'hutang' ? 'Hutang' : 'Piutang'),
          totalAmount: Math.round(totalAmount),
          paidAmount: Math.round(clampedPaid),
          dueDate: dueDate.trim(),
          status: computeDebtStatus(totalAmount, clampedPaid),
          notes: notes.trim(),
          updatedAt: nowIso,
        };
        await onSaveDebt(updated);
        setNotice(`Catatan ${debtType === 'hutang' ? 'hutang' : 'piutang'} "${cleanName}" diperbarui.`);
      } else {
        const initPaid = Math.max(0, Math.round(initialPaidAmount));
        const payments: DebtPaymentEntry[] =
          initPaid > 0
            ? [
                {
                  id: generateId(),
                  date: todayIso,
                  amount: initPaid,
                  note: 'Pembayaran awal saat mencatat',
                  recordedToKas: false,
                  createdAt: nowIso,
                },
              ]
            : [];

        const created: DebtRecord = {
          id: generateId(),
          type: debtType,
          personName: cleanName,
          personPhone: cleanPhone,
          description: cleanDesc || (debtType === 'hutang' ? 'Hutang' : 'Piutang'),
          totalAmount: Math.round(totalAmount),
          paidAmount: initPaid,
          dueDate: dueDate.trim(),
          status: computeDebtStatus(totalAmount, initPaid),
          payments,
          notes: notes.trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await onSaveDebt(created);
        setNotice(`Catatan ${debtType === 'hutang' ? 'hutang' : 'piutang'} "${cleanName}" tersimpan.`);
      }

      if (cleanName) {
        await onImportContacts([{ name: cleanName, phone: cleanPhone }]);
      }
      setFormOpen(false);
      setEditingDebt(null);
    } finally {
      setIsSavingForm(false);
    }
  };

  const openPaymentModal = (debt: DebtRecord) => {
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    const defaultCat =
      allocations.find((a) => a.key === 'belanja')?.key ??
      allocations[0]?.key ??
      'belanja';
    setPaymentModalDebt(debt);
    setPayAmount(remaining);
    setPayDate(getTodayIso());
    setPayNote('');
    setRecordToKas(true);
    setKasCategory(defaultCat);
    setPaymentError('');
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalDebt) return;
    setPaymentError('');

    const remaining = Math.max(
      0,
      paymentModalDebt.totalAmount - paymentModalDebt.paidAmount
    );
    if (payAmount <= 0) {
      setPaymentError('Nominal pembayaran harus lebih besar dari Rp 0.');
      return;
    }
    if (payAmount > remaining) {
      setPaymentError(
        `Nominal melebihi sisa tagihan (${formatRupiah(remaining)}).`
      );
      return;
    }

    setIsSavingPayment(true);
    try {
      const nowIso = new Date().toISOString();
      const entry: DebtPaymentEntry = {
        id: generateId(),
        date: payDate || todayIso,
        amount: Math.round(payAmount),
        note: payNote.trim(),
        recordedToKas: recordToKas,
        createdAt: nowIso,
      };
      await onRecordDebtPayment(paymentModalDebt.id, entry, {
        recordToKas,
        kasCategory:
          paymentModalDebt.type === 'hutang' ? kasCategory : 'pemasukan_umum',
      });
      const isFullyPaid = payAmount >= remaining;
      setNotice(
        `${
          paymentModalDebt.type === 'hutang'
            ? 'Pembayaran hutang'
            : 'Penerimaan piutang'
        } ${formatRupiah(payAmount)} untuk "${paymentModalDebt.personName}" dicatat${
          isFullyPaid ? ' (Lunas)' : ''
        }${recordToKas ? ' & disinkronkan ke Buku Kas' : ''}.`
      );
      setPaymentModalDebt(null);
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!debtToDelete) return;
    setIsDeleting(true);
    try {
      await onDeleteDebt(debtToDelete.id);
      setNotice(`Catatan "${debtToDelete.personName}" dihapus.`);
      setDebtToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const buildDebtReminderUrl = (debt: DebtRecord): string => {
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    const lines = [
      `Halo Kak *${debt.personName}*, izin mengingatkan catatan piutang:`,
      '',
      `Keperluan : ${debt.description}`,
      `Total     : ${formatRupiah(debt.totalAmount)}`,
      debt.paidAmount > 0 ? `Terbayar  : ${formatRupiah(debt.paidAmount)}` : null,
      `*Sisa      : ${formatRupiah(remaining)}*`,
      debt.dueDate
        ? `Jatuh Tempo: ${formatTanggalSingkat(debt.dueDate)}`
        : null,
      '',
      'Terima kasih atas perhatiannya.',
    ]
      .filter(Boolean)
      .join('\n');
    return buildWhatsAppUrl(debt.personPhone, lines);
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Catatan Hutang &amp; Piutang
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Pantau hutang toko/pribadi dan piutang pelanggan beserta cicilan dan
            sinkronisasi Buku Kas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('hutang')}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Catat Hutang / Piutang
        </button>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200 sm:text-sm">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900/60 dark:bg-rose-950/35">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-800 dark:text-rose-300">
            <span>Sisa Hutang Saya</span>
            <span
              className="h-2.5 w-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: getDebtTypeColor('hutang').hex }}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2 font-mono text-lg font-bold text-rose-700 tabular-nums dark:text-rose-300 sm:text-xl">
            {formatRupiah(metrics.totalRemainingHutang)}
          </div>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/35">
          <div className="flex items-center justify-between text-xs font-semibold text-sky-800 dark:text-sky-300">
            <span>Sisa Piutang Orang</span>
            <span
              className="h-2.5 w-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: getDebtTypeColor('piutang').hex }}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2 font-mono text-lg font-bold text-sky-700 tabular-nums dark:text-sky-300 sm:text-xl">
            {formatRupiah(metrics.totalRemainingPiutang)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Catatan Aktif</span>
            <HandCoins className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {metrics.activeCount}
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              · {metrics.paidOffCount} lunas
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/35">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
            <span>Mendekati / Lewat Tempo</span>
            <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-amber-800 tabular-nums dark:text-amber-300">
            {metrics.dueSoonOrOverdueCount}
          </div>
        </div>
      </div>

      {/* Search & Segmented Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, nomor HP, atau keterangan..."
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Jenis (Hutang vs Piutang) */}
            <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
              {(
                [
                  { key: 'semua', label: 'Semua Jenis' },
                  { key: 'hutang', label: 'Hutang Saya' },
                  { key: 'piutang', label: 'Piutang' },
                ] as Array<{ key: TypeFilter; label: string }>
              ).map((tab) => {
                const active = typeFilter === tab.key;
                const colorSpec =
                  tab.key !== 'semua' ? getDebtTypeColor(tab.key) : null;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTypeFilter(tab.key)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? colorSpec
                          ? colorSpec.activeBgClass
                          : 'bg-blue-700 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                    }`}
                  >
                    {!active && colorSpec && (
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{ backgroundColor: colorSpec.hex }}
                        aria-hidden="true"
                      />
                    )}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Filter Status */}
            <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
              {(
                [
                  { key: 'aktif', label: 'Aktif' },
                  { key: 'Belum Lunas', label: 'Belum Lunas' },
                  { key: 'Dicicil', label: 'Dicicil' },
                  { key: 'Lunas', label: 'Lunas' },
                  { key: 'semua', label: 'Semua Status' },
                ] as Array<{ key: StatusFilter; label: string }>
              ).map((tab) => {
                const active = statusFilter === tab.key;
                const statusColor =
                  tab.key !== 'aktif' && tab.key !== 'semua'
                    ? getDebtStatusColor(tab.key)
                    : null;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? statusColor
                          ? statusColor.activeBgClass
                          : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                    }`}
                  >
                    {!active && statusColor && (
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{ backgroundColor: statusColor.hex }}
                        aria-hidden="true"
                      />
                    )}
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Debt List / Empty State */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {filteredDebts.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              <HandCoins className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-slate-100">
              {debts.length === 0
                ? 'Belum Ada Catatan Hutang atau Piutang'
                : 'Tidak Ada Catatan yang Cocok'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              {debts.length === 0
                ? 'Catat hutang pembelian alat/pinjaman maupun piutang pelanggan. Semua cicilan tersimpan offline di perangkat dan ikut dicadangkan ke Google Drive.'
                : 'Coba ubah kata kunci pencarian atau pilih filter status lainnya.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {debts.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => openAddModal('hutang')}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    Catat Hutang Pertama
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddModal('piutang')}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    Catat Piutang Pelanggan
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('semua');
                    setStatusFilter('semua');
                    setSearchQuery('');
                  }}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Reset Filter
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredDebts.map((debt) => {
              const typeColor = getDebtTypeColor(debt.type);
              const statusColor = getDebtStatusColor(debt.status);
              const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
              const pct =
                debt.totalAmount > 0
                  ? Math.min(100, Math.round((debt.paidAmount / debt.totalAmount) * 100))
                  : 0;
              const isOverdue =
                debt.status !== 'Lunas' &&
                Boolean(debt.dueDate) &&
                debt.dueDate < todayIso;
              const isDueSoon =
                debt.status !== 'Lunas' &&
                Boolean(debt.dueDate) &&
                debt.dueDate >= todayIso &&
                debt.dueDate <= soonIso;
              const overdueDays =
                isOverdue && debt.dueDate
                  ? Math.max(1, diffDaysIso(debt.dueDate, todayIso))
                  : 0;
              const paymentsExpanded = Boolean(expandedPaymentIds[debt.id]);

              return (
                <div
                  key={debt.id}
                  className="px-4 py-4 transition-colors hover:bg-slate-50/60 dark:hover:bg-slate-800/30 sm:px-6"
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    {/* Left Information Column */}
                    <div className="min-w-0 flex-1 space-y-2">
                      {/* Metadata inline line (zero static pills) */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 font-bold ${typeColor.textClass}`}
                        >
                          <span
                            className="h-2 w-2 rounded-sm shrink-0"
                            style={{ backgroundColor: typeColor.hex }}
                            aria-hidden="true"
                          />
                          {debt.type === 'hutang' ? 'Hutang Saya' : 'Piutang'}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-slate-300 dark:text-slate-700"
                        >
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${statusColor.textClass}`}
                        >
                          <span
                            className="h-2 w-2 rounded-sm shrink-0"
                            style={{ backgroundColor: statusColor.hex }}
                            aria-hidden="true"
                          />
                          {debt.status}
                        </span>
                        {debt.dueDate && (
                          <>
                            <span
                              aria-hidden="true"
                              className="text-slate-300 dark:text-slate-700"
                            >
                              ·
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                                isOverdue
                                  ? 'font-bold text-red-600 dark:text-red-400'
                                  : isDueSoon
                                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              <Calendar className="h-3 w-3 shrink-0" />
                              {isOverdue
                                ? `Lewat ${overdueDays} hr (${formatTanggalSingkat(
                                    debt.dueDate
                                  )})`
                                : debt.dueDate === todayIso
                                ? 'Jatuh tempo Hari Ini'
                                : `Tempo ${formatTanggalSingkat(debt.dueDate)}`}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Person & Phone */}
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {debt.personName}
                        </h3>
                        {debt.personPhone && (
                          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {debt.personPhone}
                          </span>
                        )}
                      </div>

                      {/* Description & Notes */}
                      <p className="text-sm text-slate-700 dark:text-slate-300">
                        {debt.description}
                      </p>
                      {debt.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Catatan: {debt.notes}
                        </p>
                      )}

                      {/* Progress Bar */}
                      <div className="max-w-md pt-0.5">
                        <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono tabular-nums">
                            Terbayar {formatRupiah(debt.paidAmount)} /{' '}
                            {formatRupiah(debt.totalAmount)}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                debt.status === 'Lunas'
                                  ? '#15803d'
                                  : typeColor.hex,
                            }}
                          />
                        </div>
                      </div>

                      {/* Payment History Toggle */}
                      {debt.payments.length > 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPaymentIds((prev) => ({
                                ...prev,
                                [debt.id]: !prev[debt.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                          >
                            {paymentsExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            Riwayat Cicilan ({debt.payments.length})
                          </button>
                          {paymentsExpanded && (
                            <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                              {debt.payments.map((p) => (
                                <div
                                  key={p.id}
                                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                                      {formatTanggalSingkat(p.date)}
                                    </span>
                                    {p.note && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{p.note}</span>
                                      </>
                                    )}
                                    {p.recordedToKas && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                          Tercatat di Kas
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                    +{formatRupiah(p.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right Amounts & Actions Column */}
                    <div className="flex flex-col items-start gap-3 sm:items-end sm:text-right shrink-0">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {debt.status === 'Lunas' ? 'Status Lunas' : 'Sisa Tagihan'}
                        </div>
                        <div
                          className={`font-mono text-lg font-bold tabular-nums ${
                            debt.status === 'Lunas'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : typeColor.textClass
                          }`}
                        >
                          {debt.status === 'Lunas'
                            ? formatRupiah(debt.totalAmount)
                            : formatRupiah(remaining)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {debt.status !== 'Lunas' && remaining > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(debt)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {debt.type === 'hutang'
                              ? 'Bayar / Cicil'
                              : 'Terima Cicilan'}
                          </button>
                        )}
                        {debt.type === 'piutang' &&
                          debt.status !== 'Lunas' &&
                          debt.personPhone.trim() && (
                            <a
                              href={buildDebtReminderUrl(debt)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              Ingatkan WA
                            </a>
                          )}
                        <button
                          type="button"
                          onClick={() => openEditModal(debt)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDebtToDelete(debt)}
                          aria-label={`Hapus catatan ${debt.personName}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Hutang & Piutang */}
      {formOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="debt-form-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2
                id="debt-form-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg"
              >
                {editingDebt
                  ? 'Edit Catatan Hutang / Piutang'
                  : 'Catat Hutang / Piutang Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup modal"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                  {formError}
                </div>
              )}

              {/* Jenis: Hutang Saya vs Piutang */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jenis Catatan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        key: 'hutang',
                        label: 'Hutang Saya',
                        desc: 'Saya pinjam / beli tempo',
                      },
                      {
                        key: 'piutang',
                        label: 'Piutang',
                        desc: 'Orang berhutang ke saya',
                      },
                    ] as Array<{ key: DebtType; label: string; desc: string }>
                  ).map((opt) => {
                    const active = debtType === opt.key;
                    const colorSpec = getDebtTypeColor(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setDebtType(opt.key)}
                        className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? colorSpec.activeBgClass
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          {!active && (
                            <span
                              className="h-2 w-2 rounded-sm shrink-0"
                              style={{ backgroundColor: colorSpec.hex }}
                              aria-hidden="true"
                            />
                          )}
                          <span>{opt.label}</span>
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] ${
                            active
                              ? 'text-white/90'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nama + Pilih Kontak HP */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {debtType === 'hutang'
                      ? 'Nama Pemberi Pinjaman / Toko *'
                      : 'Nama Pelanggan / Peminjam *'}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {supportsNativeContacts && (
                      <button
                        type="button"
                        onClick={() => void handlePickNativeContact()}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 whitespace-nowrap"
                      >
                        <Smartphone className="h-3 w-3" />
                        Pilih dari Kontak HP
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowContactList((v) => !v);
                        setContactHint('');
                      }}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                    >
                      <BookUser className="h-3 w-3" />
                      Kontak Tersimpan ({contacts.length})
                    </button>
                  </div>
                </div>

                {contactHint && (
                  <p className="text-[11px] text-blue-700 dark:text-blue-400">
                    {contactHint}
                  </p>
                )}

                {showContactList && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="search"
                        value={contactPickerSearch}
                        onChange={(e) => setContactPickerSearch(e.target.value)}
                        placeholder="Cari nama atau nomor kontak..."
                        className="h-9 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      {onOpenContactsSync && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowContactList(false);
                            onOpenContactsSync();
                          }}
                          className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 whitespace-nowrap shrink-0"
                        >
                          Impor Kontak
                        </button>
                      )}
                    </div>
                    {inIframe && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Jika kontak belum ada, klik &quot;Impor Kontak&quot; untuk
                        impor file .vcf dari HP Android.
                      </p>
                    )}
                    <div className="max-h-40 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                      {filteredContactDirectory.length === 0 ? (
                        <div className="px-3 py-4 text-center text-xs text-slate-500">
                          Kontak tidak ditemukan.
                        </div>
                      ) : (
                        filteredContactDirectory.slice(0, 30).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setPersonName(c.name);
                              setPersonPhone(c.phone);
                              setShowContactList(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {c.name}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {c.phone || '-'}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                <div className="relative">
                  <input
                    type="text"
                    value={personName}
                    onChange={(e) => {
                      setPersonName(e.target.value);
                      setShowNameAutocomplete(true);
                    }}
                    onFocus={() => setShowNameAutocomplete(true)}
                    onBlur={() =>
                      window.setTimeout(() => setShowNameAutocomplete(false), 150)
                    }
                    placeholder="Contoh: Toko Sinar Jaya / Pak Budi"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {showNameAutocomplete && matchingNameSuggestions.length > 0 && (
                    <div className="absolute right-0 left-0 z-20 mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                      {matchingNameSuggestions.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(ev) => ev.preventDefault()}
                          onClick={() => {
                            setPersonName(c.name);
                            if (c.phone) setPersonPhone(c.phone);
                            setShowNameAutocomplete(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {c.name}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                            {c.phone}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Nomor HP / WhatsApp */}
              <div className="relative">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nomor HP / WhatsApp (Opsional)
                </label>
                <input
                  type="tel"
                  value={personPhone}
                  onChange={(e) => {
                    setPersonPhone(e.target.value);
                    setShowPhoneAutocomplete(true);
                  }}
                  onFocus={() => setShowPhoneAutocomplete(true)}
                  onBlur={() =>
                    window.setTimeout(() => setShowPhoneAutocomplete(false), 150)
                  }
                  placeholder="0812..."
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {showPhoneAutocomplete && matchingPhoneSuggestions.length > 0 && (
                  <div className="absolute right-0 left-0 z-20 mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                    {matchingPhoneSuggestions.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={() => {
                          setPersonPhone(c.phone);
                          if (!personName.trim()) setPersonName(c.name);
                          setShowPhoneAutocomplete(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.name}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                          {c.phone}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Keterangan */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Keterangan / Keperluan
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    debtType === 'hutang'
                      ? 'Contoh: Tempo belanja sparepart kulkas'
                      : 'Contoh: Kasbon servis mesin cuci / pinjaman'
                  }
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {/* Total Nominal & Sudah Dibayar Awal */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Total Nominal (Rp) *
                  </label>
                  <RupiahInput
                    value={totalAmount}
                    onChange={setTotalAmount}
                    ariaLabel="Total nominal hutang atau piutang"
                  />
                </div>
                {!editingDebt ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Sudah Dibayar / DP Awal (Rp)
                    </label>
                    <RupiahInput
                      value={initialPaidAmount}
                      onChange={setInitialPaidAmount}
                      ariaLabel="Nominal sudah dibayar awal"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Sudah Terbayar Saat Ini
                    </label>
                    <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-semibold text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                      {formatRupiah(editingDebt.paidAmount)}
                    </div>
                  </div>
                )}
              </div>

              {/* Tanggal Jatuh Tempo */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tanggal Jatuh Tempo (Opsional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {/* Catatan Tambahan */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Catatan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Rincian kesepakatan atau catatan penting..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isSavingForm}
                  onClick={() => setFormOpen(false)}
                  className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {isSavingForm
                    ? 'Menyimpan...'
                    : editingDebt
                    ? 'Simpan Perubahan'
                    : 'Simpan Catatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Catat Cicilan / Pelunasan */}
      {paymentModalDebt && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="debt-payment-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2
                id="debt-payment-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {paymentModalDebt.type === 'hutang'
                  ? 'Catat Pembayaran / Cicilan Hutang'
                  : 'Catat Penerimaan Cicilan Piutang'}
              </h2>
              <button
                type="button"
                onClick={() => setPaymentModalDebt(null)}
                aria-label="Tutup modal"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {paymentModalDebt.personName}
              </div>
              <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                {paymentModalDebt.description}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">
                  Sisa Tagihan
                </span>
                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatRupiah(
                    Math.max(
                      0,
                      paymentModalDebt.totalAmount - paymentModalDebt.paidAmount
                    )
                  )}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmitPayment} className="mt-4 space-y-4">
              {paymentError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                  {paymentError}
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nominal Pembayaran (Rp) *
                  </label>
                  <div className="flex items-center gap-1">
                    {(() => {
                      const rem = Math.max(
                        0,
                        paymentModalDebt.totalAmount -
                          paymentModalDebt.paidAmount
                      );
                      return (
                        <>
                          {rem >= 4000 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPayAmount(Math.round(rem * 0.5))
                              }
                              className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              50%
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPayAmount(rem)}
                            className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                          >
                            Lunasi Penuh
                          </button>
                        </>
                      );
                    })()}
                  </div>
                </div>
                <RupiahInput
                  value={payAmount}
                  onChange={setPayAmount}
                  ariaLabel="Nominal pembayaran cicilan"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tanggal Pembayaran
                </label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Catatan Pembayaran (Opsional)
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Contoh: Transfer BRI / Tunai di bengkel"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {/* Sinkron ke Buku Kas AturKas */}
              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={recordToKas}
                    onChange={(e) => setRecordToKas(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      <Wallet className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                      Catat otomatis ke Buku Kas (AturKas)
                    </span>
                    {paymentModalDebt.type === 'hutang'
                      ? 'Masuk sebagai transaksi Pengeluaran di Buku Kas.'
                      : 'Masuk sebagai transaksi Pemasukan di Buku Kas.'}
                  </span>
                </label>

                {recordToKas && paymentModalDebt.type === 'hutang' && (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Ambil dari Pos Alokasi
                    </label>
                    <select
                      value={kasCategory}
                      onChange={(e) => setKasCategory(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {allocations.map((alloc) => (
                        <option key={alloc.key} value={alloc.key}>
                          {alloc.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isSavingPayment}
                  onClick={() => setPaymentModalDebt(null)}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingPayment}
                  className="min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {isSavingPayment ? 'Menyimpan...' : 'Simpan Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Hapus */}
      <ConfirmDialog
        open={debtToDelete !== null}
        title="Hapus Catatan Hutang / Piutang?"
        description={
          debtToDelete
            ? `Catatan ${
                debtToDelete.type === 'hutang' ? 'hutang' : 'piutang'
              } untuk "${debtToDelete.personName}" (${formatRupiah(
                debtToDelete.totalAmount
              )}) akan dihapus dari perangkat ini.`
            : ''
        }
        confirmLabel="Hapus Catatan"
        destructive
        isBusy={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDebtToDelete(null)}
      />
    </div>
  );
};
