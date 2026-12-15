import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookUser,
  CalendarClock,
  Check,
  ClipboardPaste,
  Copy,
  Database,
  ExternalLink,
  FilePlus2,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  hasContactsManagerApi,
  isEmbeddedIframe,
  isNativeContactPickerSupported,
  normalizeContactPhoneForMatch,
  normalizePhoneInput,
  parseBulkTextContacts,
  parseContactsFileContent,
  pickMultipleDeviceContacts,
} from '../lib/contacts';
import type {
  CustomerContact,
  ServiceReceipt,
  ServiceSchedule,
} from '../types/receipt';
import { ConfirmDialog } from './ConfirmDialog';

interface ContactsSyncModalProps {
  open: boolean;
  contacts: CustomerContact[];
  receipts?: ServiceReceipt[];
  schedules?: ServiceSchedule[];
  onImportContacts: (items: Array<{ name: string; phone: string }>) => Promise<void>;
  onDeleteContacts?: (ids: string[]) => Promise<void>;
  onCreateReceiptForContact?: (contact: { name: string; phone: string }) => void;
  onCreateScheduleForContact?: (contact: { name: string; phone: string }) => void;
  onClose: () => void;
}

type ContactUsageFilter = 'semua' | 'terpakai' | 'tak_terpakai';

interface ContactUsageInfo {
  receiptCount: number;
  scheduleCount: number;
  total: number;
}

type DeletePromptState =
  | { kind: 'single'; contact: CustomerContact; usage: ContactUsageInfo }
  | { kind: 'unused'; ids: string[]; count: number }
  | null;

export const ContactsSyncModal: React.FC<ContactsSyncModalProps> = ({
  open,
  contacts,
  receipts = [],
  schedules = [],
  onImportContacts,
  onDeleteContacts,
  onCreateReceiptForContact,
  onCreateScheduleForContact,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [usageFilter, setUsageFilter] = useState<ContactUsageFilter>('semua');
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [showManualForm, setShowManualForm] = useState(false);
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isSyncingDevice, setIsSyncingDevice] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [deletePrompt, setDeletePrompt] = useState<DeletePromptState>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'info' | 'err';
    text: string;
  } | null>(null);
  const vcfInputRef = useRef<HTMLInputElement | null>(null);

  const inIframe = useMemo(() => isEmbeddedIframe(), []);
  const hasNativeApi = useMemo(() => hasContactsManagerApi(), []);
  const supportsNativePicker = useMemo(() => isNativeContactPickerSupported(), []);
  const appUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletePrompt) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, deletePrompt]);

  const usageByContactId = useMemo(() => {
    const receiptEntries = receipts.map((r) => ({
      phone: normalizeContactPhoneForMatch(r.customerPhone || ''),
      name: (r.customerName || '').trim().toLowerCase(),
    }));
    const scheduleEntries = schedules.map((s) => ({
      phone: normalizeContactPhoneForMatch(s.customerPhone || ''),
      name: (s.customerName || '').trim().toLowerCase(),
    }));

    const map = new Map<string, ContactUsageInfo>();
    for (const c of contacts) {
      const cPhone = normalizeContactPhoneForMatch(c.phone || '');
      const cName = (c.name || '').trim().toLowerCase();

      let receiptCount = 0;
      for (const r of receiptEntries) {
        const phoneMatch = cPhone !== '' && r.phone !== '' && cPhone === r.phone;
        const nameMatchWithoutConflict =
          cName !== '' &&
          r.name === cName &&
          (cPhone === '' || r.phone === '');
        if (phoneMatch || nameMatchWithoutConflict) {
          receiptCount += 1;
        }
      }

      let scheduleCount = 0;
      for (const s of scheduleEntries) {
        const phoneMatch = cPhone !== '' && s.phone !== '' && cPhone === s.phone;
        const nameMatchWithoutConflict =
          cName !== '' &&
          s.name === cName &&
          (cPhone === '' || s.phone === '');
        if (phoneMatch || nameMatchWithoutConflict) {
          scheduleCount += 1;
        }
      }

      map.set(c.id, {
        receiptCount,
        scheduleCount,
        total: receiptCount + scheduleCount,
      });
    }
    return map;
  }, [contacts, receipts, schedules]);

  const unusedContacts = useMemo(
    () =>
      contacts.filter((c) => (usageByContactId.get(c.id)?.total ?? 0) === 0),
    [contacts, usageByContactId]
  );

  const usedCount = contacts.length - unusedContacts.length;

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const normQ = normalizeContactPhoneForMatch(q);

    return contacts.filter((c) => {
      const usage = usageByContactId.get(c.id);
      const isUsed = (usage?.total ?? 0) > 0;
      if (usageFilter === 'terpakai' && !isUsed) return false;
      if (usageFilter === 'tak_terpakai' && isUsed) return false;

      if (!q) return true;
      const nameMatch = c.name.toLowerCase().includes(q);
      const phoneMatch = c.phone.toLowerCase().includes(q);
      const digitsMatch =
        normQ.length >= 3 &&
        normalizeContactPhoneForMatch(c.phone).includes(normQ);
      return nameMatch || phoneMatch || digitsMatch;
    });
  }, [contacts, search, usageFilter, usageByContactId]);

  if (!open) return null;

  const handleSyncFromAndroid = async () => {
    setFeedback(null);
    if (inIframe) {
      setFeedback({
        kind: 'info',
        text: 'Sinkronisasi kontak HP langsung tidak diizinkan saat dibuka di jendela pratinjau. Ketuk "Buka Tab Penuh" untuk membuka di Chrome, atau gunakan "Impor File .VCF" / "Tempel Daftar".',
      });
      return;
    }

    if (!supportsNativePicker) {
      setFeedback({
        kind: 'info',
        text: 'Browser ini belum mendukung Contact Picker langsung. Ekspor kontak dari aplikasi Kontak Android Anda (.vcf) lalu klik "Impor File .VCF", atau gunakan "Tempel Daftar".',
      });
      return;
    }

    setIsSyncingDevice(true);
    try {
      const picked = await pickMultipleDeviceContacts(true);
      if (picked.length === 0) {
        setFeedback({
          kind: 'info',
          text: 'Tidak ada kontak yang dipilih.',
        });
        return;
      }
      await onImportContacts(picked);
      setFeedback({
        kind: 'ok',
        text: `${picked.length} kontak dari HP Android berhasil disinkronkan ke ServisNota.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan kontak dari HP Android.',
      });
    } finally {
      setIsSyncingDevice(false);
    }
  };

  const handleImportContactFiles = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setFeedback(null);
    try {
      const merged: Array<{ name: string; phone: string }> = [];
      for (const file of files) {
        const text = await file.text();
        const parsed = parseContactsFileContent(file.name, text);
        merged.push(...parsed);
      }
      if (merged.length === 0) {
        setFeedback({
          kind: 'err',
          text: 'Tidak ada kontak valid di dalam file .vcf / .csv tersebut.',
        });
      } else {
        await onImportContacts(merged);
        setFeedback({
          kind: 'ok',
          text: `${merged.length} kontak berhasil diimpor dari ${
            files.length === 1 ? files[0].name : `${files.length} file`
          } dan disimpan ke IndexedDB.`,
        });
      }
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Gagal membaca file kontak (.vcf / .csv).',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleCopyAppLink = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedAppLink(true);
      setTimeout(() => setCopiedAppLink(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = manualName.trim();
    const phone = normalizePhoneInput(manualPhone.trim());
    if (!name) return;
    await onImportContacts([{ name, phone }]);
    setManualName('');
    setManualPhone('');
    setShowManualForm(false);
    setFeedback({
      kind: 'ok',
      text: `Kontak "${name}" disimpan ke daftar pelanggan.`,
    });
  };

  const handleImportBulkText = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseBulkTextContacts(bulkText);
    if (parsed.length === 0) {
      setFeedback({
        kind: 'err',
        text: 'Tempel minimal 1 baris kontak (contoh: Pak Budi - 081234567890).',
      });
      return;
    }
    await onImportContacts(parsed);
    setBulkText('');
    setShowBulkPaste(false);
    setFeedback({
      kind: 'ok',
      text: `${parsed.length} kontak berhasil ditambahkan ke daftar pelanggan.`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletePrompt || !onDeleteContacts) {
      setDeletePrompt(null);
      return;
    }
    setIsDeleting(true);
    try {
      if (deletePrompt.kind === 'single') {
        await onDeleteContacts([deletePrompt.contact.id]);
        setFeedback({
          kind: 'ok',
          text: `Kontak "${deletePrompt.contact.name}" berhasil dihapus.`,
        });
      } else {
        await onDeleteContacts(deletePrompt.ids);
        setFeedback({
          kind: 'ok',
          text: `${deletePrompt.count} kontak yang tidak dipakai berhasil dihapus.`,
        });
        if (usageFilter === 'tak_terpakai') {
          setUsageFilter('semua');
        }
      }
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Gagal menghapus kontak dari perangkat.',
      });
    } finally {
      setIsDeleting(false);
      setDeletePrompt(null);
    }
  };

  const formatUsageSummary = (usage?: ContactUsageInfo): string => {
    if (!usage || usage.total === 0) return 'Belum dipakai';
    const parts: string[] = [];
    if (usage.receiptCount > 0) parts.push(`${usage.receiptCount} nota`);
    if (usage.scheduleCount > 0) parts.push(`${usage.scheduleCount} jadwal`);
    return parts.join(' · ');
  };

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contacts-sync-modal-title"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl"
        >
          {/* Fixed Modal Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800 shrink-0">
            <div>
              <h2
                id="contacts-sync-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Sinkronisasi Kontak Pelanggan HP
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                <Database className="h-3 w-3 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>
                  {contacts.length} tersimpan offline (IndexedDB) · {usedCount} terpakai ·{' '}
                  {unusedContacts.length} tak terpakai
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              aria-label="Tutup daftar kontak"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Scrollable Body (Controls + Contact List together so mobile never squishes the list) */}
          <div className="flex-1 overflow-y-auto">
            <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center gap-2">
                {!inIframe && (
                  <button
                    type="button"
                    disabled={isSyncingDevice}
                    onClick={handleSyncFromAndroid}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    {isSyncingDevice ? 'Membuka Kontak...' : 'Sinkron Kontak HP Android'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => vcfInputRef.current?.click()}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    inIframe
                      ? 'bg-blue-700 text-white hover:bg-blue-800'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Impor .VCF / .CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowBulkPaste((p) => !p);
                    setShowManualForm(false);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Tempel Daftar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowManualForm((p) => !p);
                    setShowBulkPaste(false);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Manual
                </button>
                <input
                  ref={vcfInputRef}
                  type="file"
                  accept=".vcf,.csv,text/vcard,text/csv"
                  multiple
                  onChange={handleImportContactFiles}
                  className="hidden"
                />
              </div>

              {inIframe && (
                <div className="flex flex-col justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center">
                  <div className="leading-relaxed">
                    {hasNativeApi
                      ? 'Sinkron kontak HP langsung hanya aktif di tab utama Chrome Android (diblokir di mode pratinjau). Gunakan "Impor .VCF / .CSV" atau buka langsung di Chrome.'
                      : 'Ekspor kontak dari aplikasi Kontak Android (.vcf) atau Google Contacts (.csv) lalu klik "Impor .VCF / .CSV", atau buka langsung di Chrome Android.'}
                  </div>
                  {appUrl && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyAppLink}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 whitespace-nowrap shrink-0"
                      >
                        {copiedAppLink ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedAppLink ? 'Tersalin' : 'Salin Link'}
                      </button>
                      <a
                        href={appUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Buka Tab Penuh
                      </a>
                    </div>
                  )}
                </div>
              )}

              {showBulkPaste && (
                <form
                  onSubmit={handleImportBulkText}
                  className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
                >
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Tempel daftar nama &amp; nomor WA (1 kontak per baris):
                  </label>
                  <textarea
                    rows={3}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={'Contoh:\nPak Budi - 081234567890\nBu Siti, 085678901234'}
                    className="w-full rounded-md border border-slate-300 bg-white p-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkPaste(false)}
                      className="h-8 rounded-md border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="h-8 rounded-md bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Simpan Daftar
                    </button>
                  </div>
                </form>
              )}

              {showManualForm && (
                <form
                  onSubmit={handleAddManual}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Nama pelanggan"
                    className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-5"
                  />
                  <input
                    type="tel"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="No. HP / WhatsApp"
                    className="h-9 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-5"
                  />
                  <button
                    type="submit"
                    className="h-9 rounded-md bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 sm:col-span-2"
                  >
                    Simpan
                  </button>
                </form>
              )}

              {feedback && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    feedback.kind === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : feedback.kind === 'err'
                      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300'
                      : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama atau nomor WhatsApp..."
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Usage Filter & Unused Contacts Cleanup Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setUsageFilter('semua')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      usageFilter === 'semua'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Semua ({contacts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUsageFilter('terpakai')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      usageFilter === 'terpakai'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Terpakai ({usedCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUsageFilter('tak_terpakai')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      usageFilter === 'tak_terpakai'
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Tak Terpakai ({unusedContacts.length})
                  </button>
                </div>

                {onDeleteContacts && unusedContacts.length > 0 && (
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() =>
                      setDeletePrompt({
                        kind: 'unused',
                        ids: unusedContacts.map((c) => c.id),
                        count: unusedContacts.length,
                      })
                    }
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Tak Terpakai ({unusedContacts.length})
                  </button>
                )}
              </div>
            </div>

            <div className="px-5 py-3">
              {filteredContacts.length === 0 ? (
                <div className="py-10 text-center">
                  <BookUser className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {contacts.length === 0
                      ? 'Belum Ada Kontak Pelanggan'
                      : usageFilter === 'tak_terpakai' && !search.trim()
                      ? 'Tidak Ada Kontak Tak Terpakai'
                      : 'Kontak Tidak Ditemukan'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {contacts.length === 0
                      ? 'Impor file .vcf, tempel daftar, atau gunakan Sinkron Kontak HP Android untuk mengisi daftar pelanggan tanpa mengetik ulang.'
                      : usageFilter === 'tak_terpakai' && !search.trim()
                      ? 'Semua kontak yang tersimpan saat ini sudah terhubung dengan nota servis atau jadwal servis.'
                      : 'Coba ubah kata kunci pencarian atau filter status kontak.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredContacts.map((c) => {
                    const usage = usageByContactId.get(c.id) ?? {
                      receiptCount: 0,
                      scheduleCount: 0,
                      total: 0,
                    };
                    const isUsed = usage.total > 0;
                    return (
                      <div
                        key={c.id}
                        className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-sm shrink-0"
                              style={{
                                backgroundColor: isUsed ? '#15803d' : '#64748b',
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {c.name}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                isUsed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {formatUsageSummary(usage)}
                            </span>
                          </div>
                          <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {c.phone || 'Belum ada nomor'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onCreateScheduleForContact && (
                            <button
                              type="button"
                              onClick={() => {
                                onCreateScheduleForContact({
                                  name: c.name,
                                  phone: c.phone,
                                });
                                onClose();
                              }}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                              Jadwal
                            </button>
                          )}
                          {onCreateReceiptForContact && (
                            <button
                              type="button"
                              onClick={() => {
                                onCreateReceiptForContact({
                                  name: c.name,
                                  phone: c.phone,
                                });
                                onClose();
                              }}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              Buat Nota
                            </button>
                          )}
                          {onDeleteContacts && (
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() =>
                                setDeletePrompt({
                                  kind: 'single',
                                  contact: c,
                                  usage,
                                })
                              }
                              title={`Hapus kontak ${c.name}`}
                              aria-label={`Hapus kontak ${c.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deletePrompt !== null}
        title={
          deletePrompt?.kind === 'unused'
            ? `Hapus ${deletePrompt.count} Kontak Tak Terpakai?`
            : deletePrompt?.kind === 'single'
            ? `Hapus Kontak "${deletePrompt.contact.name}"?`
            : ''
        }
        description={
          deletePrompt?.kind === 'unused'
            ? `${deletePrompt.count} kontak yang belum pernah dipakai di Nota Servis maupun Jadwal Servis akan dihapus dari perangkat ini. Kontak yang sudah dipakai tetap aman.`
            : deletePrompt?.kind === 'single'
            ? deletePrompt.usage.total > 0
              ? `Kontak ini sedang dipakai di ${formatUsageSummary(
                  deletePrompt.usage
                )}. Menghapusnya dari daftar kontak tidak akan menghapus nota atau jadwal servis yang sudah ada.`
              : `Kontak "${deletePrompt.contact.name}" belum dipakai di nota maupun jadwal servis dan akan dihapus dari perangkat ini.`
            : ''
        }
        confirmLabel={
          deletePrompt?.kind === 'unused'
            ? `Hapus ${deletePrompt.count} Kontak`
            : 'Hapus Kontak'
        }
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletePrompt(null)}
      />
    </>
  );
};
