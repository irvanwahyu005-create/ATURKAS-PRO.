import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BookUser,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  FilePlus2,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  getScheduleStatusColor,
  getScheduleVisitTypeColor,
} from '../lib/categoryColors';
import {
  isEmbeddedIframe,
  isNativeContactPickerSupported,
  normalizeContactPhoneForMatch,
  normalizePhoneInput,
  pickFromDeviceContacts,
} from '../lib/contacts';
import { buildWhatsAppUrl, formatRupiah } from '../lib/format';
import { generateId } from '../lib/id';
import {
  getDueActiveSchedules,
  getNotificationPermissionState,
  loadReminderSettings,
  requestPwaNotificationPermission,
  saveReminderSettings,
  sendScheduleReminderNow,
  type NotificationPermissionState,
  type ReminderFrequency,
  type ScheduleReminderSettings,
} from '../lib/scheduleNotifications';
import type {
  CustomerContact,
  ScheduleStatus,
  ScheduleVisitType,
  ServiceSchedule,
  ToolShoppingItem,
} from '../types/receipt';
import { ConfirmDialog } from './ConfirmDialog';
import { RupiahInput } from './RupiahInput';

interface ScheduleViewProps {
  schedules: ServiceSchedule[];
  contacts: CustomerContact[];
  prefillContact?: { name: string; phone: string } | null;
  externalAddSignal?: number;
  onClearPrefillContact?: () => void;
  onOpenContactsSync?: () => void;
  onSaveSchedule: (schedule: ServiceSchedule) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  onImportContacts: (items: Array<{ name: string; phone: string }>) => Promise<void>;
  onCreateReceiptFromSchedule: (schedule: ServiceSchedule) => void;
  onPushToolsExpenseToAturKas: (
    schedule: ServiceSchedule,
    items: ToolShoppingItem[]
  ) => Promise<void>;
}

type ScheduleFilter = 'semua' | 'hari_ini' | 'mendatang' | 'selesai';

const STATUS_OPTIONS: ScheduleStatus[] = [
  'Terjadwal',
  'Proses',
  'Selesai',
  'Batal',
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatScheduleDateLabel(isoDate: string): string {
  if (!isoDate) return '-';
  const today = getTodayIso();
  if (isoDate === today) return 'Hari Ini';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dateObj);
}

function getScheduleStatusClass(status: ScheduleStatus): string {
  return getScheduleStatusColor(status).textClass;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  schedules,
  contacts,
  prefillContact,
  externalAddSignal = 0,
  onClearPrefillContact,
  onOpenContactsSync,
  onSaveSchedule,
  onDeleteSchedule,
  onImportContacts,
  onCreateReceiptFromSchedule,
  onPushToolsExpenseToAturKas,
}) => {
  const todayIso = getTodayIso();
  const [filter, setFilter] = useState<ScheduleFilter>('semua');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ServiceSchedule | null>(
    null
  );
  const [scheduleToDelete, setScheduleToDelete] =
    useState<ServiceSchedule | null>(null);

  // Form states
  const [scheduledDate, setScheduledDate] = useState(todayIso);
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [visitType, setVisitType] =
    useState<ScheduleVisitType>('Datang ke Lokasi');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [deviceBrandModel, setDeviceBrandModel] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [toolsNeeded, setToolsNeeded] = useState<ToolShoppingItem[]>([]);
  const [status, setStatus] = useState<ScheduleStatus>('Terjadwal');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [showContactList, setShowContactList] = useState(false);
  const [showNameAutocomplete, setShowNameAutocomplete] = useState(false);
  const [showPhoneAutocomplete, setShowPhoneAutocomplete] = useState(false);
  const [contactPickerSearch, setContactPickerSearch] = useState('');
  const [contactHint, setContactHint] = useState('');

  const matchingNameSuggestions = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    const normQ = normalizeContactPhoneForMatch(customerName);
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
  }, [customerName, contacts]);

  const matchingPhoneSuggestions = useMemo(() => {
    const rawQ = customerPhone.trim().toLowerCase();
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
  }, [customerPhone, contacts]);

  const [reminderSettings, setReminderSettings] =
    useState<ScheduleReminderSettings>(() => loadReminderSettings());
  const [notifPermission, setNotifPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermissionState());

  const inIframe = useMemo(() => isEmbeddedIframe(), []);
  const supportsNativeContacts = useMemo(
    () => isNativeContactPickerSupported(),
    []
  );

  // Open modal automatically when prefillContact arrives from ContactsSyncModal
  React.useEffect(() => {
    if (!prefillContact) return;
    setEditingSchedule(null);
    setScheduledDate(todayIso);
    setScheduledTime('09:00');
    setVisitType('Datang ke Lokasi');
    setCustomerName(prefillContact.name);
    setCustomerPhone(prefillContact.phone);
    setAddress('');
    setDeviceBrandModel('');
    setJobDescription('');
    setToolsNeeded([]);
    setStatus('Terjadwal');
    setNotes('');
    setFormError('');
    setModalOpen(true);
    onClearPrefillContact?.();
  }, [prefillContact, todayIso, onClearPrefillContact]);

  const lastExternalAddRef = React.useRef(externalAddSignal);
  React.useEffect(() => {
    if (externalAddSignal !== lastExternalAddRef.current) {
      lastExternalAddRef.current = externalAddSignal;
      openAddModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalAddSignal]);

  const metrics = useMemo(() => {
    let todayCount = 0;
    let upcomingCount = 0;
    let unboughtToolsCount = 0;
    let unboughtToolsBudget = 0;

    for (const s of schedules) {
      if (s.status !== 'Batal' && s.status !== 'Selesai') {
        if (s.scheduledDate === todayIso) todayCount += 1;
        else if (s.scheduledDate > todayIso) upcomingCount += 1;
      }
      if (s.status !== 'Batal') {
        for (const t of s.toolsNeeded) {
          if (!t.purchased) {
            unboughtToolsCount += 1;
            unboughtToolsBudget += Math.max(1, t.qty) * Math.max(0, t.estimatedCost);
          }
        }
      }
    }

    return {
      todayCount,
      upcomingCount,
      unboughtToolsCount,
      unboughtToolsBudget,
    };
  }, [schedules, todayIso]);

  const dueReminderSummary = useMemo(
    () =>
      getDueActiveSchedules(
        schedules,
        reminderSettings.frequency === 'weekly'
          ? 7
          : reminderSettings.daysBeforeVisit
      ),
    [schedules, reminderSettings.frequency, reminderSettings.daysBeforeVisit]
  );

  const handleChangeReminderFrequency = async (freq: ReminderFrequency) => {
    const next: ScheduleReminderSettings = {
      ...reminderSettings,
      frequency: freq,
    };
    setReminderSettings(next);
    saveReminderSettings(next);
    if (freq !== 'off' && notifPermission === 'default') {
      const perm = await requestPwaNotificationPermission();
      setNotifPermission(perm);
    }
  };

  const handleChangeDaysBefore = (days: number) => {
    const next: ScheduleReminderSettings = {
      ...reminderSettings,
      daysBeforeVisit: days,
    };
    setReminderSettings(next);
    saveReminderSettings(next);
  };

  const handleRequestOrTestNotification = async () => {
    let perm = getNotificationPermissionState();
    if (perm === 'default') {
      perm = await requestPwaNotificationPermission();
      setNotifPermission(perm);
    }
    if (perm === 'unsupported') {
      setNotice('Browser ini belum mendukung notifikasi PWA.');
      return;
    }
    if (perm === 'denied') {
      setNotice(
        'Izin notifikasi diblokir browser. Aktifkan melalui pengaturan situs/aplikasi.'
      );
      return;
    }
    const res = await sendScheduleReminderNow(
      schedules,
      reminderSettings.frequency === 'weekly'
        ? 7
        : reminderSettings.daysBeforeVisit,
      reminderSettings.frequency === 'off' ? 'daily' : reminderSettings.frequency
    );
    if (res.sent) {
      setNotice(
        `Notifikasi pengingat dikirim untuk ${res.count} jadwal servis aktif.`
      );
    } else {
      setNotice(
        res.reason ||
          'Notifikasi aktif. Pengingat akan muncul saat ada jadwal aktif mendekati kunjungan.'
      );
    }
  };

  const upcomingDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of schedules) {
      if (s.scheduledDate && s.status !== 'Batal') {
        set.add(s.scheduledDate);
      }
    }
    return Array.from(set).sort().slice(0, 10);
  }, [schedules]);

  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedules.filter((s) => {
      if (selectedDate && s.scheduledDate !== selectedDate) return false;
      if (filter === 'hari_ini' && s.scheduledDate !== todayIso) return false;
      if (
        filter === 'mendatang' &&
        (s.scheduledDate < todayIso || s.status === 'Selesai' || s.status === 'Batal')
      ) {
        return false;
      }
      if (filter === 'selesai' && s.status !== 'Selesai') return false;
      if (!q) return true;
      return (
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q) ||
        s.deviceBrandModel.toLowerCase().includes(q) ||
        s.jobDescription.toLowerCase().includes(q) ||
        s.toolsNeeded.some((t) => t.name.toLowerCase().includes(q))
      );
    });
  }, [schedules, filter, selectedDate, searchQuery, todayIso]);

  const openAddModal = () => {
    setEditingSchedule(null);
    setScheduledDate(selectedDate || getTodayIso());
    setScheduledTime('09:00');
    setVisitType('Datang ke Lokasi');
    setCustomerName('');
    setCustomerPhone('');
    setAddress('');
    setDeviceBrandModel('');
    setJobDescription('');
    setToolsNeeded([
      {
        id: generateId(),
        name: '',
        qty: 1,
        estimatedCost: 0,
        purchased: false,
      },
    ]);
    setStatus('Terjadwal');
    setNotes('');
    setFormError('');
    setShowContactList(false);
    setContactPickerSearch('');
    setContactHint('');
    setModalOpen(true);
  };

  const openEditModal = (s: ServiceSchedule) => {
    setEditingSchedule(s);
    setScheduledDate(s.scheduledDate);
    setScheduledTime(s.scheduledTime || '09:00');
    setVisitType(s.visitType);
    setCustomerName(s.customerName);
    setCustomerPhone(s.customerPhone);
    setAddress(s.address || '');
    setDeviceBrandModel(s.deviceBrandModel);
    setJobDescription(s.jobDescription);
    setToolsNeeded(s.toolsNeeded.map((t) => ({ ...t })));
    setStatus(s.status);
    setNotes(s.notes || '');
    setFormError('');
    setShowContactList(false);
    setContactPickerSearch('');
    setContactHint('');
    setModalOpen(true);
  };

  const handlePickAndroidContact = async () => {
    setContactHint('');
    if (inIframe || !supportsNativeContacts) {
      setShowContactList(true);
      setContactHint(
        inIframe
          ? 'Kontak HP langsung diblokir di mode pratinjau. Pilih kontak tersimpan di bawah atau impor .VCF di menu Kontak HP.'
          : 'Pilih kontak tersimpan di bawah atau impor .VCF melalui menu Kontak HP.'
      );
      return;
    }
    try {
      const picked = await pickFromDeviceContacts();
      if (picked) {
        setCustomerName(picked.name);
        setCustomerPhone(picked.phone);
        await onImportContacts([picked]);
      }
    } catch (err) {
      setShowContactList(true);
      setContactHint(
        err instanceof Error
          ? err.message
          : 'Pilih kontak tersimpan di bawah atau impor file .VCF.'
      );
    }
  };

  const handleAddToolRow = () => {
    setToolsNeeded((prev) => [
      ...prev,
      {
        id: generateId(),
        name: '',
        qty: 1,
        estimatedCost: 0,
        purchased: false,
      },
    ]);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduledDate) {
      setFormError('Tanggal jadwal servis wajib diisi.');
      return;
    }
    if (!customerName.trim()) {
      setFormError('Nama pelanggan wajib diisi.');
      return;
    }
    if (!deviceBrandModel.trim()) {
      setFormError('Perangkat elektronik wajib diisi.');
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanedTools = toolsNeeded
      .filter((t) => t.name.trim() !== '')
      .map((t) => ({
        ...t,
        name: t.name.trim(),
        qty: Math.max(1, Math.round(t.qty || 1)),
        estimatedCost: Math.max(0, Math.round(t.estimatedCost || 0)),
      }));

    const normalizedPhone =
      normalizePhoneInput(customerPhone.trim()) || customerPhone.trim();

    const payload: ServiceSchedule = {
      id: editingSchedule?.id ?? generateId(),
      scheduledDate,
      scheduledTime: scheduledTime || '09:00',
      visitType,
      customerName: customerName.trim(),
      customerPhone: normalizedPhone,
      address: address.trim(),
      deviceBrandModel: deviceBrandModel.trim(),
      jobDescription: jobDescription.trim(),
      toolsNeeded: cleanedTools,
      status,
      notes: notes.trim(),
      linkedReceiptId: editingSchedule?.linkedReceiptId,
      createdAt: editingSchedule?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    if (customerName.trim()) {
      await onImportContacts([
        { name: customerName.trim(), phone: normalizedPhone },
      ]);
    }
    await onSaveSchedule(payload);
    setModalOpen(false);
    setNotice(
      editingSchedule
        ? `Jadwal servis ${payload.customerName} diperbarui.`
        : `Jadwal servis ${payload.customerName} ditambahkan.`
    );
  };

  const handleToggleToolPurchased = async (
    schedule: ServiceSchedule,
    toolId: string
  ) => {
    const updated: ServiceSchedule = {
      ...schedule,
      updatedAt: new Date().toISOString(),
      toolsNeeded: schedule.toolsNeeded.map((t) =>
        t.id === toolId ? { ...t, purchased: !t.purchased } : t
      ),
    };
    await onSaveSchedule(updated);
  };

  const handleQuickChangeStatus = async (
    schedule: ServiceSchedule,
    nextStatus: ScheduleStatus
  ) => {
    await onSaveSchedule({
      ...schedule,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
  };

  const handlePushPurchasedToolsToAturKas = async (
    schedule: ServiceSchedule
  ) => {
    const readyItems = schedule.toolsNeeded.filter(
      (t) => t.purchased && t.estimatedCost > 0 && !t.pushedToAturKas
    );
    if (readyItems.length === 0) return;

    await onPushToolsExpenseToAturKas(schedule, readyItems);
    const totalPushed = readyItems.reduce(
      (sum, it) => sum + Math.max(1, it.qty) * Math.max(0, it.estimatedCost),
      0
    );
    const pushedIds = new Set(readyItems.map((i) => i.id));
    await onSaveSchedule({
      ...schedule,
      updatedAt: new Date().toISOString(),
      toolsNeeded: schedule.toolsNeeded.map((t) =>
        pushedIds.has(t.id) ? { ...t, pushedToAturKas: true } : t
      ),
    });
    setNotice(
      `Belanja alat (${formatRupiah(
        totalPushed
      )}) dicatat otomatis ke Pengeluaran Harian AturKas.`
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Jadwal Servis &amp; Belanja Alat
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 sm:text-sm">
            Rencanakan kunjungan servis, pengingat pelanggan, dan daftar belanja
            alat/bahan sebelum pengerjaan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenContactsSync && (
            <button
              type="button"
              onClick={onOpenContactsSync}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Smartphone className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              Kontak HP ({contacts.length})
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Tambah Jadwal
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:underline dark:text-emerald-300"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Compact 4-Card KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Hari Ini</span>
            <CalendarClock className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {metrics.todayCount} jadwal
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Mendatang</span>
            <Calendar className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {metrics.upcomingCount} jadwal
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Alat Perlu Dibeli</span>
            <ShoppingBag className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {metrics.unboughtToolsCount} item
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Est. Belanja Alat</span>
            <Wallet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {formatRupiah(metrics.unboughtToolsBudget)}
          </div>
        </div>
      </div>

      {/* Pengingat Notifikasi PWA Harian / Mingguan */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
            {reminderSettings.frequency === 'off' ? (
              <BellOff className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span>Pengingat Jadwal (Notifikasi PWA)</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                {dueReminderSummary.allDue.length > 0
                  ? `${dueReminderSummary.allDue.length} jadwal aktif mendekati kunjungan`
                  : 'Semua jadwal aman'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {notifPermission === 'denied'
                ? 'Izin notifikasi diblokir browser. Pengingat tetap tampil di dalam aplikasi.'
                : reminderSettings.frequency === 'weekly'
                ? 'Mengingatkan setiap minggu untuk jadwal servis aktif 7 hari ke depan.'
                : reminderSettings.frequency === 'daily'
                ? `Mengingatkan setiap hari untuk jadwal aktif s.d. H+${reminderSettings.daysBeforeVisit}.`
                : 'Pengingat notifikasi otomatis dimatikan.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
            {(
              [
                ['off', 'Mati'],
                ['daily', 'Harian'],
                ['weekly', 'Mingguan'],
              ] as const
            ).map(([freq, label]) => (
              <button
                key={freq}
                type="button"
                onClick={() => void handleChangeReminderFrequency(freq)}
                className={`min-h-[30px] rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  reminderSettings.frequency === freq
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {reminderSettings.frequency === 'daily' && (
            <select
              value={reminderSettings.daysBeforeVisit}
              onChange={(e) => handleChangeDaysBefore(Number(e.target.value))}
              aria-label="Rentang hari pengingat jadwal"
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value={0}>Hari Ini Saja</option>
              <option value={1}>H-1 Kunjungan</option>
              <option value={2}>H-2 Kunjungan</option>
              <option value={3}>H-3 Kunjungan</option>
            </select>
          )}

          {notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleRequestOrTestNotification()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5" />
              {notifPermission === 'granted'
                ? 'Tes Notifikasi'
                : 'Aktifkan Notifikasi'}
            </button>
          )}
        </div>
      </div>

      {/* Filter & Calendar Date Strip */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 lg:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pelanggan, unit, atau alat..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Filter tanggal jadwal"
                className="h-10 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="h-10 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
            {(
              [
                ['semua', 'Semua'],
                ['hari_ini', 'Hari Ini'],
                ['mendatang', 'Mendatang'],
                ['selesai', 'Selesai'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filter === key
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {upcomingDates.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
              Tanggal:
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                selectedDate === ''
                  ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Semua
            </button>
            {upcomingDates.map((dt) => (
              <button
                key={dt}
                type="button"
                onClick={() =>
                  setSelectedDate((prev) => (prev === dt ? '' : dt))
                }
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                  selectedDate === dt
                    ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {formatScheduleDateLabel(dt)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Schedules List */}
      {filteredSchedules.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <CalendarClock className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            {schedules.length === 0
              ? 'Belum Ada Jadwal Servis'
              : 'Jadwal Tidak Ditemukan'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Catat jadwal kunjungan servis rumah atau pengerjaan di bengkel
            lengkap dengan daftar belanja alat &amp; sparepart yang perlu
            disiapkan.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Plus className="h-4 w-4" />
            Buat Jadwal Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredSchedules.map((schedule) => {
            const totalToolCost = schedule.toolsNeeded.reduce(
              (sum, t) => sum + Math.max(1, t.qty) * Math.max(0, t.estimatedCost),
              0
            );
            const purchasedReadyToPush = schedule.toolsNeeded.filter(
              (t) => t.purchased && t.estimatedCost > 0 && !t.pushedToAturKas
            );
            const waText = [
              `Halo Kak *${schedule.customerName}*, kami mengingatkan jadwal servis unit *${schedule.deviceBrandModel}* pada *${formatScheduleDateLabel(
                schedule.scheduledDate
              )}* pukul *${schedule.scheduledTime || '09:00'}* (${
                schedule.visitType
              }).`,
              schedule.jobDescription
                ? `Pengerjaan: ${schedule.jobDescription}`
                : null,
              'Terima kasih.',
            ]
              .filter(Boolean)
              .join('\n');

            return (
              <div
                key={schedule.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatScheduleDateLabel(schedule.scheduledDate)} ·{' '}
                          {schedule.scheduledTime || '09:00'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        {(() => {
                          const statusColor = getScheduleStatusColor(
                            schedule.status
                          );
                          const visitColor = getScheduleVisitTypeColor(
                            schedule.visitType
                          );
                          return (
                            <>
                              <span
                                className={`inline-flex items-center gap-1.5 font-bold ${getScheduleStatusClass(
                                  schedule.status
                                )}`}
                              >
                                <span
                                  className="h-2 w-2 rounded-sm shrink-0"
                                  style={{ backgroundColor: statusColor.hex }}
                                  aria-hidden="true"
                                />
                                {schedule.status}
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-700"
                              >
                                ·
                              </span>
                              <span
                                className={`inline-flex items-center gap-1.5 font-semibold ${visitColor.textClass}`}
                              >
                                <MapPin className="h-3 w-3 shrink-0" />
                                {schedule.visitType}
                              </span>
                            </>
                          );
                        })()}
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                        {schedule.customerName} — {schedule.deviceBrandModel}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {schedule.customerPhone && (
                          <span className="font-mono tabular-nums">
                            {schedule.customerPhone}
                          </span>
                        )}
                        {schedule.address && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{schedule.address}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(schedule)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        aria-label="Edit jadwal"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleToDelete(schedule)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
                        aria-label="Hapus jadwal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {schedule.jobDescription && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                      {schedule.jobDescription}
                    </p>
                  )}

                  {/* Checklist Belanja Alat Servis */}
                  {schedule.toolsNeeded.length > 0 && (
                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                          Belanja Alat &amp; Bahan Servis
                        </span>
                        <span className="font-mono tabular-nums">
                          Total {formatRupiah(totalToolCost)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {schedule.toolsNeeded.map((tool) => (
                          <button
                            key={tool.id}
                            type="button"
                            onClick={() =>
                              handleToggleToolPurchased(schedule, tool.id)
                            }
                            className="flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-xs hover:bg-white dark:hover:bg-slate-900"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                className={`inline-flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                                  tool.purchased
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                                }`}
                              >
                                {tool.purchased && <Check className="h-3 w-3" />}
                              </span>
                              <span
                                className={`truncate ${
                                  tool.purchased
                                    ? 'text-slate-400 line-through dark:text-slate-500'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {tool.name} ({tool.qty}x)
                              </span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400 shrink-0">
                              {formatRupiah(
                                Math.max(1, tool.qty) *
                                  Math.max(0, tool.estimatedCost)
                              )}
                              {tool.pushedToAturKas ? ' · Tercatat' : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {schedule.status !== 'Selesai' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickChangeStatus(schedule, 'Selesai')
                        }
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Selesai
                      </button>
                    )}
                    {schedule.customerPhone && (
                      <a
                        href={buildWhatsAppUrl(schedule.customerPhone, waText)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        WA
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onCreateReceiptFromSchedule(schedule)}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      Buat Nota
                    </button>
                  </div>

                  {purchasedReadyToPush.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handlePushPurchasedToolsToAturKas(schedule)}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Catat Alat ke AturKas
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Schedule Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2
                id="schedule-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {editingSchedule
                  ? 'Edit Jadwal & Belanja Alat'
                  : 'Tambah Jadwal Servis Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitForm}
              className="flex-1 space-y-4 overflow-y-auto p-5"
            >
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Jam
                  </label>
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Lokasi Servis
                    </label>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        getScheduleVisitTypeColor(visitType).textClass
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor:
                            getScheduleVisitTypeColor(visitType).hex,
                        }}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <select
                    value={visitType}
                    onChange={(e) =>
                      setVisitType(e.target.value as ScheduleVisitType)
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="Datang ke Lokasi">Datang ke Lokasi</option>
                    <option value="Bengkel / Toko">Bengkel / Toko</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Data Pelanggan
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePickAndroidContact}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      <BookUser className="h-3.5 w-3.5" />
                      Ambil Kontak HP
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowContactList((p) => !p)}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Pilih ({contacts.length})
                    </button>
                  </div>
                </div>

                {contactHint && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-medium text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
                    <span>{contactHint}</span>
                      {onOpenContactsSync && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalOpen(false);
                            onOpenContactsSync();
                          }}
                          className="font-semibold text-blue-700 underline dark:text-blue-300 shrink-0"
                        >
                          Impor .VCF / .CSV / Kontak HP
                        </button>
                      )}
                  </div>
                )}

                {showContactList && contacts.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950">
                    {contacts.length > 6 && (
                      <div className="border-b border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                        <input
                          type="search"
                          value={contactPickerSearch}
                          onChange={(e) => setContactPickerSearch(e.target.value)}
                          placeholder="Cari nama atau nomor kontak..."
                          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    )}
                    <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                      {contacts
                        .filter((c) => {
                          const q = contactPickerSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            c.name.toLowerCase().includes(q) ||
                            c.phone.toLowerCase().includes(q)
                          );
                        })
                        .slice(0, 50)
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setCustomerName(c.name);
                              setCustomerPhone(c.phone);
                              setShowContactList(false);
                              setShowNameAutocomplete(false);
                              setShowPhoneAutocomplete(false);
                              setContactPickerSearch('');
                              setContactHint('');
                            }}
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-blue-50 dark:hover:bg-slate-800"
                          >
                            <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                              <span
                                className="h-2 w-2 rounded-sm bg-teal-600 shrink-0"
                                aria-hidden="true"
                              />
                              {c.name}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {c.phone || '-'}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="relative">
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={customerName}
                      onFocus={() => setShowNameAutocomplete(true)}
                      onBlur={() => {
                        setTimeout(() => setShowNameAutocomplete(false), 160);
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerName(val);
                        setShowNameAutocomplete(true);
                        const trimmed = val.trim().toLowerCase();
                        if (trimmed.length >= 3 && !customerPhone.trim()) {
                          const match = contacts.find(
                            (c) =>
                              c.name.trim().toLowerCase() === trimmed && c.phone
                          );
                          if (match) setCustomerPhone(match.phone);
                        }
                      }}
                      placeholder="Nama pelanggan * (ketik untuk cari kontak HP)"
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {showNameAutocomplete && matchingNameSuggestions.length > 0 && (
                      <div className="absolute right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                        {matchingNameSuggestions.map((c) => (
                          <button
                            key={`sched-name-${c.id}`}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setCustomerName(c.name);
                              setCustomerPhone(c.phone);
                              setShowNameAutocomplete(false);
                              setShowPhoneAutocomplete(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800"
                          >
                            <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                              <span
                                className="h-2 w-2 rounded-sm bg-teal-600 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{c.name}</span>
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400 shrink-0">
                              {c.phone || '-'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="tel"
                      autoComplete="off"
                      value={customerPhone}
                      onFocus={() => setShowPhoneAutocomplete(true)}
                      onBlur={() => {
                        setTimeout(() => setShowPhoneAutocomplete(false), 160);
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerPhone(val);
                        setShowPhoneAutocomplete(true);
                        const norm = normalizeContactPhoneForMatch(val);
                        if (norm.length >= 8 && !customerName.trim()) {
                          const match = contacts.find(
                            (c) =>
                              normalizeContactPhoneForMatch(c.phone) === norm &&
                              c.name
                          );
                          if (match) setCustomerName(match.name);
                        }
                      }}
                      placeholder="No. WhatsApp (08...)"
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {showPhoneAutocomplete &&
                      matchingPhoneSuggestions.length > 0 && (
                        <div className="absolute right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                          {matchingPhoneSuggestions.map((c) => (
                            <button
                              key={`sched-tel-${c.id}`}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setCustomerName(c.name);
                                setCustomerPhone(c.phone);
                                setShowPhoneAutocomplete(false);
                                setShowNameAutocomplete(false);
                              }}
                              className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                  {c.phone}
                                </div>
                                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {c.name}
                                </div>
                              </div>
                              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                                Pilih
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Unit Elektronik *
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceBrandModel}
                    onChange={(e) => setDeviceBrandModel(e.target.value)}
                    placeholder="Contoh: Kulkas 2 Pintu LG / Mesin Cuci"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Alamat Kunjungan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Alamat rumah pelanggan"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Rencana Pengerjaan / Keluhan
                  </label>
                  <input
                    type="text"
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    placeholder="Contoh: Cek freon bocor, ganti thermostat, pasang kapasitor"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Status Jadwal
                    </label>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${getScheduleStatusClass(
                        status
                      )}`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: getScheduleStatusColor(status).hex,
                        }}
                        aria-hidden="true"
                      />
                      {status}
                    </span>
                  </div>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as ScheduleStatus)
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Daftar Belanja Alat & Bahan */}
              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Daftar Belanja Alat &amp; Sparepart Servis
                  </span>
                  <button
                    type="button"
                    onClick={handleAddToolRow}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Alat
                  </button>
                </div>

                <div className="mt-2 space-y-2">
                  {toolsNeeded.map((tool) => (
                    <div
                      key={tool.id}
                      className="grid grid-cols-12 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="col-span-1 flex justify-center">
                        <input
                          type="checkbox"
                          checked={tool.purchased}
                          onChange={(e) =>
                            setToolsNeeded((prev) =>
                              prev.map((it) =>
                                it.id === tool.id
                                  ? { ...it, purchased: e.target.checked }
                                  : it
                              )
                            )
                          }
                          aria-label="Sudah dibeli"
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                        />
                      </div>
                      <div className="col-span-11 sm:col-span-5">
                        <input
                          type="text"
                          value={tool.name}
                          onChange={(e) =>
                            setToolsNeeded((prev) =>
                              prev.map((it) =>
                                it.id === tool.id
                                  ? { ...it, name: e.target.value }
                                  : it
                              )
                            )
                          }
                          placeholder="Nama alat / bahan (misal: Timah, Freon, Bimetal)"
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          value={tool.qty}
                          onChange={(e) =>
                            setToolsNeeded((prev) =>
                              prev.map((it) =>
                                it.id === tool.id
                                  ? {
                                      ...it,
                                      qty: Math.max(
                                        1,
                                        Number(e.target.value) || 1
                                      ),
                                    }
                                  : it
                              )
                            )
                          }
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-3">
                        <RupiahInput
                          value={tool.estimatedCost}
                          onChange={(val) =>
                            setToolsNeeded((prev) =>
                              prev.map((it) =>
                                it.id === tool.id
                                  ? { ...it, estimatedCost: val }
                                  : it
                              )
                            )
                          }
                          placeholder="Harga"
                          ariaLabel="Estimasi harga alat"
                        />
                      </div>
                      <div className="col-span-2 flex justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() =>
                            setToolsNeeded((prev) =>
                              prev.filter((it) => it.id !== tool.id)
                            )
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50"
                          aria-label="Hapus alat"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={scheduleToDelete !== null}
        title="Hapus Jadwal Servis?"
        description={
          scheduleToDelete
            ? `Jadwal servis ${scheduleToDelete.customerName} (${scheduleToDelete.deviceBrandModel}) pada ${scheduleToDelete.scheduledDate} akan dihapus.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        destructive
        onConfirm={async () => {
          if (scheduleToDelete) {
            await onDeleteSchedule(scheduleToDelete.id);
          }
          setScheduleToDelete(null);
        }}
        onCancel={() => setScheduleToDelete(null)}
      />
    </div>
  );
};
