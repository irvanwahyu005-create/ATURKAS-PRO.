import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookUser, ExternalLink, Plus, Search, Smartphone, Trash2, Upload, X } from 'lucide-react';
import {
  getDeviceCategoryColor,
  getPaymentStatusColor,
  getServiceItemTypeColor,
  getServiceStatusColor,
} from '../lib/categoryColors';
import {
  isEmbeddedIframe,
  isNativeContactPickerSupported,
  normalizeContactPhoneForMatch,
  parseContactsFileContent,
  pickFromDeviceContacts,
  pickMultipleDeviceContacts,
} from '../lib/contacts';
import {
  calculateReceiptTotals,
  daysToWarrantyParts,
  formatRupiah,
  formatWaktuLengkap,
  formatWhatsAppNumber,
  generateReceiptNo,
  getLocalDateKey,
  warrantyToDays,
} from '../lib/format';
import { generateId } from '../lib/id';
import {
  clearReceiptDraft,
  hasMeaningfulReceiptDraft,
  loadReceiptDraft,
  saveReceiptDraft,
} from '../lib/receiptDraft';
import {
  CustomerContact,
  DEVICE_CATEGORIES,
  DeviceCategory,
  PaymentStatus,
  ServiceItem,
  ServiceReceipt,
  ServiceStatus,
  SparepartItem,
  StatusLogEntry,
  WarrantyUnit,
} from '../types/receipt';
import { RupiahInput } from './RupiahInput';

export interface ReceiptPrefill {
  name: string;
  phone: string;
  deviceBrandModel?: string;
  complaint?: string;
  notes?: string;
}

interface ReceiptFormModalProps {
  open: boolean;
  initialReceipt: ServiceReceipt | null;
  prefillCustomer?: ReceiptPrefill | null;
  existingReceipts: ServiceReceipt[];
  contacts: CustomerContact[];
  spareparts: SparepartItem[];
  defaultWarrantyDays: number;
  defaultWarrantyValue?: number;
  defaultWarrantyUnit?: WarrantyUnit;
  defaultAutoSendWhatsApp?: boolean;
  onImportContacts: (items: Array<{ name: string; phone: string }>) => Promise<void>;
  onSave: (receipt: ServiceReceipt, options?: { sendWhatsApp: boolean }) => void;
  onClose: () => void;
}

const CATEGORIES = DEVICE_CATEGORIES;

const STATUSES: ServiceStatus[] = [
  'Masuk',
  'Dicek',
  'Proses',
  'Selesai',
  'Diambil',
  'Dibatalkan',
];

const PAYMENT_STATUSES: PaymentStatus[] = ['Belum Bayar', 'DP', 'Lunas'];

export const ReceiptFormModal: React.FC<ReceiptFormModalProps> = ({
  open,
  initialReceipt,
  prefillCustomer,
  existingReceipts,
  contacts,
  spareparts,
  defaultWarrantyDays,
  defaultWarrantyValue,
  defaultWarrantyUnit,
  defaultAutoSendWhatsApp = true,
  onImportContacts,
  onSave,
  onClose,
}) => {
  const [receiptNo, setReceiptNo] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deviceCategory, setDeviceCategory] =
    useState<DeviceCategory>('Kulkas / Freezer');
  const [deviceBrandModel, setDeviceBrandModel] = useState('');
  const [serialOrImei, setSerialOrImei] = useState('');
  const [completeness, setCompleteness] = useState<string[]>(['Unit Saja']);
  const [complaint, setComplaint] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [technicianName, setTechnicianName] = useState('');
  const [status, setStatus] = useState<ServiceStatus>('Masuk');
  const [items, setItems] = useState<ServiceItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [dpAmount, setDpAmount] = useState(0);
  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatus>('Belum Bayar');
  const [warrantyValue, setWarrantyValue] = useState(1);
  const [warrantyUnit, setWarrantyUnit] = useState<WarrantyUnit>('bulan');
  const [estimatedDoneDate, setEstimatedDoneDate] = useState('');
  const [notes, setNotes] = useState('');
  const [sendWaAfterSave, setSendWaAfterSave] = useState(
    defaultAutoSendWhatsApp
  );
  const [formError, setFormError] = useState('');

  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [showPhoneAutocomplete, setShowPhoneAutocomplete] = useState(false);
  const [autoMatchedBanner, setAutoMatchedBanner] = useState<{
    name: string;
    phone: string;
    receiptCount: number;
    applied: boolean;
  } | null>(null);
  const [showContactDrawer, setShowContactDrawer] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contactFeedback, setContactFeedback] = useState('');
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const nameAutoFilledRef = useRef(false);
  const sessionInitKeyRef = useRef<string | null>(null);

  const inIframe = useMemo(() => isEmbeddedIframe(), []);
  const supportsDevicePicker = useMemo(() => isNativeContactPickerSupported(), []);
  const appUrl = typeof window !== 'undefined' ? window.location.href : '';

  const applyBlankDefaults = () => {
    const today = getLocalDateKey();
    setReceiptDate(today);
    setReceiptNo(generateReceiptNo(existingReceipts, today));
    setCustomerName('');
    setCustomerPhone('');
    setDeviceCategory('Kulkas / Freezer');
    setDeviceBrandModel('');
    setSerialOrImei('');
    setCompleteness([]);
    setComplaint('');
    setDiagnosis('');
    setTechnicianName('');
    setStatus('Masuk');
    setItems([
      {
        id: generateId(),
        description: 'Jasa Pengecekan / Servis',
        type: 'jasa',
        qty: 1,
        price: 0,
      },
    ]);
    setDiscount(0);
    setDpAmount(0);
    setPaymentStatus('Belum Bayar');
    if (defaultWarrantyValue !== undefined && defaultWarrantyUnit) {
      setWarrantyValue(defaultWarrantyValue);
      setWarrantyUnit(defaultWarrantyUnit);
    } else {
      const parts = daysToWarrantyParts(defaultWarrantyDays);
      setWarrantyValue(parts.value);
      setWarrantyUnit(parts.unit);
    }
    setEstimatedDoneDate('');
    setNotes('');
    setSendWaAfterSave(defaultAutoSendWhatsApp);
  };

  useEffect(() => {
    if (!open) {
      sessionInitKeyRef.current = null;
      return;
    }

    const sessionKey = initialReceipt
      ? `edit:${initialReceipt.id}`
      : prefillCustomer
      ? `prefill:${prefillCustomer.name}|${prefillCustomer.phone}|${
          prefillCustomer.deviceBrandModel ?? ''
        }|${prefillCustomer.complaint ?? ''}`
      : 'new';

    if (sessionInitKeyRef.current === sessionKey) {
      return;
    }
    sessionInitKeyRef.current = sessionKey;

    setFormError('');
    setShowAutocomplete(false);
    setShowPhoneAutocomplete(false);
    setAutoMatchedBanner(null);
    nameAutoFilledRef.current = false;
    setShowContactDrawer(false);
    setContactSearch('');
    setContactFeedback('');

    if (initialReceipt) {
      setRestoredFromDraft(false);
      setDraftSavedAt(null);
      setSendWaAfterSave(defaultAutoSendWhatsApp);
      setReceiptNo(initialReceipt.receiptNo);
      setReceiptDate(getLocalDateKey(initialReceipt.createdAt));
      setCustomerName(initialReceipt.customerName);
      setCustomerPhone(initialReceipt.customerPhone);
      setDeviceCategory(
        CATEGORIES.includes(initialReceipt.deviceCategory)
          ? initialReceipt.deviceCategory
          : 'Lainnya'
      );
      setDeviceBrandModel(initialReceipt.deviceBrandModel);
      setSerialOrImei(initialReceipt.serialOrImei);
      setCompleteness(initialReceipt.completeness);
      setComplaint(initialReceipt.complaint);
      setDiagnosis(initialReceipt.diagnosis);
      setTechnicianName(initialReceipt.technicianName);
      setStatus(initialReceipt.status);
      setItems(
        initialReceipt.items.length > 0
          ? initialReceipt.items
          : [
              {
                id: generateId(),
                description: '',
                type: 'jasa',
                qty: 1,
                price: 0,
              },
            ]
      );
      setDiscount(initialReceipt.discount);
      setDpAmount(initialReceipt.dpAmount);
      setPaymentStatus(initialReceipt.paymentStatus);
      if (
        initialReceipt.warrantyValue !== undefined &&
        initialReceipt.warrantyUnit
      ) {
        setWarrantyValue(initialReceipt.warrantyValue);
        setWarrantyUnit(initialReceipt.warrantyUnit);
      } else {
        const parts = daysToWarrantyParts(initialReceipt.warrantyDays);
        setWarrantyValue(parts.value);
        setWarrantyUnit(parts.unit);
      }
      setEstimatedDoneDate(initialReceipt.estimatedDoneDate);
      setNotes(initialReceipt.notes);
    } else if (prefillCustomer) {
      setRestoredFromDraft(false);
      setDraftSavedAt(null);
      setSendWaAfterSave(defaultAutoSendWhatsApp);
      const today = getLocalDateKey();
      setReceiptDate(today);
      setReceiptNo(generateReceiptNo(existingReceipts, today));
      setCustomerName(prefillCustomer.name || '');
      setCustomerPhone(prefillCustomer.phone || '');
      setDeviceCategory('Kulkas / Freezer');
      setDeviceBrandModel(prefillCustomer.deviceBrandModel || '');
      setSerialOrImei('');
      setCompleteness([]);
      setComplaint(prefillCustomer.complaint || '');
      setDiagnosis('');
      setTechnicianName('');
      setStatus('Masuk');
      setItems([
        {
          id: generateId(),
          description: 'Jasa Pengecekan / Servis',
          type: 'jasa',
          qty: 1,
          price: 0,
        },
      ]);
      setDiscount(0);
      setDpAmount(0);
      setPaymentStatus('Belum Bayar');
      if (defaultWarrantyValue !== undefined && defaultWarrantyUnit) {
        setWarrantyValue(defaultWarrantyValue);
        setWarrantyUnit(defaultWarrantyUnit);
      } else {
        const parts = daysToWarrantyParts(defaultWarrantyDays);
        setWarrantyValue(parts.value);
        setWarrantyUnit(parts.unit);
      }
      setEstimatedDoneDate('');
      setNotes(prefillCustomer.notes || '');
    } else {
      const existingDraft = loadReceiptDraft();
      if (existingDraft) {
        const draftDate =
          existingDraft.receiptDate && /^\d{4}-\d{2}-\d{2}$/.test(existingDraft.receiptDate)
            ? existingDraft.receiptDate
            : getLocalDateKey();
        setReceiptDate(draftDate);
        const noConflict = existingReceipts.some(
          (r) => r.receiptNo === existingDraft.receiptNo
        );
        setReceiptNo(
          noConflict || !existingDraft.receiptNo
            ? generateReceiptNo(existingReceipts, draftDate)
            : existingDraft.receiptNo
        );
        setCustomerName(existingDraft.customerName || '');
        setCustomerPhone(existingDraft.customerPhone || '');
        setDeviceCategory(
          CATEGORIES.includes(existingDraft.deviceCategory)
            ? existingDraft.deviceCategory
            : 'Kulkas / Freezer'
        );
        setDeviceBrandModel(existingDraft.deviceBrandModel || '');
        setSerialOrImei(existingDraft.serialOrImei || '');
        setCompleteness(
          Array.isArray(existingDraft.completeness)
            ? existingDraft.completeness
            : []
        );
        setComplaint(existingDraft.complaint || '');
        setDiagnosis(existingDraft.diagnosis || '');
        setTechnicianName(existingDraft.technicianName || '');
        setStatus(existingDraft.status || 'Masuk');
        setItems(
          Array.isArray(existingDraft.items) && existingDraft.items.length > 0
            ? existingDraft.items
            : [
                {
                  id: generateId(),
                  description: 'Jasa Pengecekan / Servis',
                  type: 'jasa',
                  qty: 1,
                  price: 0,
                },
              ]
        );
        setDiscount(existingDraft.discount || 0);
        setDpAmount(existingDraft.dpAmount || 0);
        setPaymentStatus(existingDraft.paymentStatus || 'Belum Bayar');
        setWarrantyValue(existingDraft.warrantyValue ?? 1);
        setWarrantyUnit(existingDraft.warrantyUnit || 'bulan');
        setEstimatedDoneDate(existingDraft.estimatedDoneDate || '');
        setNotes(existingDraft.notes || '');
        setSendWaAfterSave(
          existingDraft.sendWaAfterSave ?? defaultAutoSendWhatsApp
        );
        setRestoredFromDraft(true);
        setDraftSavedAt(existingDraft.updatedAt || null);
      } else {
        setRestoredFromDraft(false);
        setDraftSavedAt(null);
        applyBlankDefaults();
      }
    }
  }, [
    open,
    initialReceipt,
    prefillCustomer,
    existingReceipts,
    defaultWarrantyDays,
    defaultWarrantyValue,
    defaultWarrantyUnit,
    defaultAutoSendWhatsApp,
  ]);

  // Auto-simpan draf nota baru ke penyimpanan lokal agar tidak pernah hilang saat keluar sebentar atau belum ada nomor WA
  useEffect(() => {
    if (!open || initialReceipt) return;
    const draftPayload = {
      receiptNo,
      receiptDate,
      customerName,
      customerPhone,
      deviceCategory,
      deviceBrandModel,
      serialOrImei,
      completeness,
      complaint,
      diagnosis,
      technicianName,
      status,
      items,
      discount,
      dpAmount,
      paymentStatus,
      warrantyValue,
      warrantyUnit,
      estimatedDoneDate,
      notes,
      sendWaAfterSave,
      updatedAt: new Date().toISOString(),
    };
    if (hasMeaningfulReceiptDraft(draftPayload)) {
      saveReceiptDraft(draftPayload);
    }
  }, [
    open,
    initialReceipt,
    receiptNo,
    receiptDate,
    customerName,
    customerPhone,
    deviceCategory,
    deviceBrandModel,
    serialOrImei,
    completeness,
    complaint,
    diagnosis,
    technicianName,
    status,
    items,
    discount,
    dpAmount,
    paymentStatus,
    warrantyValue,
    warrantyUnit,
    estimatedDoneDate,
    notes,
    sendWaAfterSave,
  ]);

  const handleDiscardDraftAndReset = () => {
    clearReceiptDraft();
    setRestoredFromDraft(false);
    setDraftSavedAt(null);
    setFormError('');
    setAutoMatchedBanner(null);
    applyBlankDefaults();
  };

  const normalizePhoneKey = normalizeContactPhoneForMatch;

  const customerHistoryOptions = useMemo(() => {
    interface CustomerOption {
      id: string;
      name: string;
      phone: string;
      normalizedPhone: string;
      receiptCount: number;
      lastDevice: string;
      source: 'riwayat' | 'kontak';
    }

    const byKey = new Map<string, CustomerOption>();

    const sortedReceipts = [...existingReceipts].sort((a, b) =>
      (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
    );

    for (const r of sortedReceipts) {
      const cleanName = r.customerName.trim();
      const cleanPhone = r.customerPhone.trim();
      if (!cleanName && !cleanPhone) continue;

      const normPhone = normalizePhoneKey(cleanPhone);
      const key = normPhone || `name:${cleanName.toLowerCase()}`;
      const existing = byKey.get(key);

      if (existing) {
        existing.receiptCount += 1;
        if (!existing.name && cleanName) existing.name = cleanName;
        if (!existing.phone && cleanPhone) existing.phone = cleanPhone;
        if (!existing.lastDevice && r.deviceBrandModel) {
          existing.lastDevice = r.deviceBrandModel;
        }
      } else {
        byKey.set(key, {
          id: `hist-${key}`,
          name: cleanName || cleanPhone,
          phone: cleanPhone,
          normalizedPhone: normPhone,
          receiptCount: 1,
          lastDevice: r.deviceBrandModel || '',
          source: 'riwayat',
        });
      }
    }

    for (const c of contacts) {
      const cleanName = c.name.trim();
      const cleanPhone = c.phone.trim();
      if (!cleanName && !cleanPhone) continue;

      const normPhone = normalizePhoneKey(cleanPhone);
      const key = normPhone || `name:${cleanName.toLowerCase()}`;
      const existing = byKey.get(key);

      if (!existing) {
        byKey.set(key, {
          id: `contact-${c.id}`,
          name: cleanName || cleanPhone,
          phone: cleanPhone,
          normalizedPhone: normPhone,
          receiptCount: 0,
          lastDevice: '',
          source: 'kontak',
        });
      } else if (!existing.phone && cleanPhone) {
        existing.phone = cleanPhone;
      }
    }

    return Array.from(byKey.values());
  }, [existingReceipts, contacts]);

  const matchingSuggestions = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    const normQ = normalizePhoneKey(customerName);
    if (!q || customerHistoryOptions.length === 0) return [];
    return customerHistoryOptions
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (normQ.length >= 3 && c.normalizedPhone.includes(normQ))
      )
      .slice(0, 6);
  }, [customerName, customerHistoryOptions]);

  const matchingPhoneSuggestions = useMemo(() => {
    const rawQ = customerPhone.trim().toLowerCase();
    const digitsQ = rawQ.replace(/\D/g, '');
    const normQ = normalizePhoneKey(rawQ);
    if ((!rawQ && !digitsQ) || customerHistoryOptions.length === 0) return [];
    return customerHistoryOptions
      .filter((c) => {
        if (!c.phone && !c.normalizedPhone) return false;
        return (
          (digitsQ.length >= 2 &&
            (c.normalizedPhone.includes(digitsQ) ||
              (normQ.length >= 3 && c.normalizedPhone.includes(normQ)))) ||
          c.phone.toLowerCase().includes(rawQ) ||
          c.name.toLowerCase().includes(rawQ)
        );
      })
      .slice(0, 6);
  }, [customerPhone, customerHistoryOptions]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return customerHistoryOptions;
    return customerHistoryOptions.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [contactSearch, customerHistoryOptions]);

  const oldUsageBySparepart = useMemo(() => {
    const map: Record<string, number> = {};
    if (initialReceipt && initialReceipt.status !== 'Dibatalkan') {
      for (const it of initialReceipt.items) {
        if (it.sparepartId) {
          map[it.sparepartId] = (map[it.sparepartId] || 0) + Math.max(0, it.qty);
        }
      }
    }
    return map;
  }, [initialReceipt]);

  if (!open) return null;

  const handleApplyContact = (
    name: string,
    phone: string,
    receiptCount = 0
  ) => {
    setCustomerName(name);
    setCustomerPhone(phone);
    nameAutoFilledRef.current = false;
    setShowAutocomplete(false);
    setShowPhoneAutocomplete(false);
    setShowContactDrawer(false);
    setContactFeedback('');
    if (phone && receiptCount > 0) {
      setAutoMatchedBanner({
        name,
        phone,
        receiptCount,
        applied: true,
      });
    } else {
      setAutoMatchedBanner(null);
    }
  };

  const handlePhoneInputChange = (val: string) => {
    setCustomerPhone(val);
    setShowPhoneAutocomplete(true);

    const normVal = normalizePhoneKey(val);
    if (normVal.length >= 8) {
      const exact = customerHistoryOptions.find(
        (c) => c.normalizedPhone && c.normalizedPhone === normVal
      );
      if (exact && exact.name) {
        if (!customerName.trim() || nameAutoFilledRef.current) {
          setCustomerName(exact.name);
          nameAutoFilledRef.current = true;
          setAutoMatchedBanner({
            name: exact.name,
            phone: exact.phone || val,
            receiptCount: exact.receiptCount,
            applied: true,
          });
        } else if (
          customerName.trim().toLowerCase() !== exact.name.toLowerCase()
        ) {
          setAutoMatchedBanner({
            name: exact.name,
            phone: exact.phone || val,
            receiptCount: exact.receiptCount,
            applied: false,
          });
        }
        return;
      }
    }

    if (nameAutoFilledRef.current) {
      setCustomerName('');
      nameAutoFilledRef.current = false;
    }
    setAutoMatchedBanner(null);
  };

  const handleNameInputChange = (val: string) => {
    setCustomerName(val);
    nameAutoFilledRef.current = false;
    setAutoMatchedBanner(null);
    setShowAutocomplete(true);

    const trimmed = val.trim().toLowerCase();
    if (trimmed.length >= 3 && !customerPhone.trim()) {
      const exactNameMatch = customerHistoryOptions.find(
        (c) => c.name.trim().toLowerCase() === trimmed && c.phone
      );
      if (exactNameMatch) {
        setCustomerPhone(exactNameMatch.phone);
        setAutoMatchedBanner({
          name: exactNameMatch.name,
          phone: exactNameMatch.phone,
          receiptCount: exactNameMatch.receiptCount,
          applied: true,
        });
      }
    }
  };

  const handlePickDeviceContact = async () => {
    setContactFeedback('');
    if (inIframe) {
      setContactFeedback(
        'Akses kontak HP langsung diblokir oleh jendela pratinjau. Buka di Tab Penuh Chrome, pilih dari daftar tersimpan di bawah, atau impor file .vcf.'
      );
      setShowContactDrawer(true);
      return;
    }
    if (!supportsDevicePicker) {
      setContactFeedback(
        'Akses kontak HP langsung tersedia di browser Android (Chrome/Edge atau PWA terinstal). Anda dapat memilih kontak tersimpan di bawah atau impor file .vcf dari Kontak Google.'
      );
      setShowContactDrawer(true);
      return;
    }
    try {
      const picked = await pickFromDeviceContacts();
      if (picked) {
        await onImportContacts([picked]);
        handleApplyContact(picked.name, picked.phone);
      }
    } catch (err) {
      setContactFeedback(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil kontak dari perangkat.'
      );
      setShowContactDrawer(true);
    }
  };

  const handleBulkSyncDeviceContacts = async () => {
    setContactFeedback('');
    if (inIframe) {
      setContactFeedback(
        'Sinkronisasi massal kontak HP langsung hanya aktif di tab utama Chrome. Silakan buka Tab Penuh atau gunakan Impor .VCF.'
      );
      return;
    }
    if (!supportsDevicePicker) {
      setContactFeedback(
        'Sinkronisasi massal langsung tersedia di Android Chrome/Edge. Silakan impor file .vcf dari HP Anda.'
      );
      return;
    }
    try {
      const list = await pickMultipleDeviceContacts(true);
      if (list.length === 0) return;
      await onImportContacts(list);
      setContactFeedback(
        `${list.length} kontak dari HP Android berhasil disinkronkan ke daftar.`
      );
      if (list.length === 1) {
        handleApplyContact(list[0].name, list[0].phone);
      }
    } catch (err) {
      setContactFeedback(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan banyak kontak dari perangkat.'
      );
    }
  };

  const handleImportVcf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    try {
      const combined: Array<{ name: string; phone: string }> = [];
      for (const file of files) {
        const text = await file.text();
        combined.push(...parseContactsFileContent(file.name, text));
      }
      if (combined.length === 0) {
        setContactFeedback(
          'Tidak ada kontak yang terbaca dari file (.vcf / .csv) tersebut.'
        );
      } else {
        await onImportContacts(combined);
        setContactFeedback(
          `Berhasil menyimpan ${combined.length} kontak ke IndexedDB (siap pilih offline).`
        );
      }
    } catch {
      setContactFeedback('Gagal membaca file kontak (.vcf / .csv).');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: generateId(),
        description: '',
        type: 'sparepart',
        qty: 1,
        price: 0,
      },
    ]);
  };

  const handleAddSparepartFromStock = (sparepartId: string) => {
    if (!sparepartId) return;
    const sp = spareparts.find((s) => s.id === sparepartId);
    if (!sp) return;
    setItems((prev) => [
      ...prev,
      {
        id: generateId(),
        description: sp.name,
        type: 'sparepart',
        qty: 1,
        price: sp.sellPrice,
        sparepartId: sp.id,
      },
    ]);
  };

  const handleUpdateItem = (
    id: string,
    patch: Partial<Omit<ServiceItem, 'id'>>
  ) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const computeCreatedAtIso = (dateStr: string, fallbackIso: string) => {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return fallbackIso;
    if (initialReceipt && getLocalDateKey(initialReceipt.createdAt) === dateStr) {
      return initialReceipt.createdAt;
    }
    if (!initialReceipt && dateStr === getLocalDateKey()) {
      return fallbackIso;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0).toISOString();
  };

  const handleReceiptDateChange = (nextDate: string) => {
    setReceiptDate(nextDate);
    if (!initialReceipt && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      setReceiptNo(generateReceiptNo(existingReceipts, nextDate));
    }
  };

  const cleanItems = items.filter((item) => item.description.trim() !== '');
  const cleanWarrantyValue = Math.max(0, Math.round(warrantyValue || 0));
  const previewReceipt: ServiceReceipt = {
    id: initialReceipt?.id ?? 'preview',
    receiptNo,
    createdAt: computeCreatedAtIso(
      receiptDate,
      initialReceipt?.createdAt ?? new Date().toISOString()
    ),
    updatedAt: new Date().toISOString(),
    customerName,
    customerPhone,
    deviceCategory,
    deviceBrandModel,
    serialOrImei,
    completeness,
    complaint,
    diagnosis,
    technicianName,
    status,
    items: cleanItems,
    discount,
    dpAmount,
    paymentStatus,
    warrantyDays: warrantyToDays(cleanWarrantyValue, warrantyUnit),
    warrantyValue: cleanWarrantyValue,
    warrantyUnit,
    estimatedDoneDate,
    notes,
    syncStatus: 'pending',
  };

  const totals = calculateReceiptTotals(previewReceipt);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setFormError('Nama pelanggan wajib diisi.');
      return;
    }
    if (!deviceBrandModel.trim()) {
      setFormError('Merek & tipe perangkat wajib diisi.');
      return;
    }
    if (!complaint.trim()) {
      setFormError('Keluhan / kerusakan wajib diisi.');
      return;
    }

    const nowIso = new Date().toISOString();
    const existingLogs: StatusLogEntry[] = initialReceipt?.statusLogs?.length
      ? initialReceipt.statusLogs
      : initialReceipt
      ? [
          {
            id: `${initialReceipt.id}-init`,
            status: 'Masuk',
            timestamp: initialReceipt.createdAt,
          },
        ]
      : [];

    let nextLogs: StatusLogEntry[];
    if (!initialReceipt) {
      nextLogs = [
        {
          id: generateId(),
          status,
          timestamp: nowIso,
        },
      ];
    } else if (initialReceipt.status !== status) {
      nextLogs = [
        ...existingLogs,
        {
          id: generateId(),
          status,
          timestamp: nowIso,
        },
      ];
    } else {
      nextLogs = existingLogs;
    }

    const createdAtIso = computeCreatedAtIso(receiptDate, nowIso);
    const finalReceipt: ServiceReceipt = {
      ...previewReceipt,
      id: initialReceipt?.id ?? generateId(),
      createdAt: createdAtIso,
      updatedAt: nowIso,
      statusLogs: nextLogs,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      deviceBrandModel: deviceBrandModel.trim(),
      serialOrImei: serialOrImei.trim(),
      complaint: complaint.trim(),
      diagnosis: diagnosis.trim(),
      technicianName: technicianName.trim(),
      notes: notes.trim(),
      syncStatus: 'pending',
    };

    if (!initialReceipt) {
      clearReceiptDraft();
    }

    onSave(finalReceipt, {
      sendWhatsApp: sendWaAfterSave && Boolean(customerPhone.trim()),
    });
  };

  const waPreview = formatWhatsAppNumber(customerPhone);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-form-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="receipt-form-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg"
            >
              {initialReceipt ? 'Edit Nota Servis' : 'Buat Nota Servis Baru'}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <span>{receiptNo}</span>
              <span aria-hidden="true">·</span>
              <label className="inline-flex items-center gap-1.5 font-sans">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Tgl Masuk:
                </span>
                <input
                  type="date"
                  value={receiptDate}
                  onChange={(e) => handleReceiptDateChange(e.target.value)}
                  aria-label="Tanggal masuk nota"
                  className="h-7 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Tutup form nota"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5">
          {restoredFromDraft && !initialReceipt && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-200">
              <span>
                Draf nota terakhir dipulihkan otomatis
                {draftSavedAt ? ` (${formatWaktuLengkap(draftSavedAt)})` : ''}.
              </span>
              <button
                type="button"
                onClick={handleDiscardDraftAndReset}
                className="font-semibold text-blue-700 underline hover:text-blue-900 dark:text-blue-300 whitespace-nowrap shrink-0"
              >
                Mulai Nota Kosong
              </button>
            </div>
          )}

          {formError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="space-y-5">
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  1. Pelanggan &amp; Perangkat
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePickDeviceContact}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 whitespace-nowrap shrink-0"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Ambil Kontak HP
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowContactDrawer((prev) => !prev)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <BookUser className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                    Pilih Kontak ({customerHistoryOptions.length})
                  </button>
                </div>
              </div>

              {showContactDrawer && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-950/70">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={contactSearch}
                        onChange={(e) => setContactSearch(e.target.value)}
                        placeholder="Cari nama atau nomor kontak..."
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-8 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!inIframe && (
                        <button
                          type="button"
                          onClick={handleBulkSyncDeviceContacts}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                        >
                          <Smartphone className="h-3.5 w-3.5" />
                          Sinkron Banyak Kontak
                        </button>
                      )}
                      {inIframe && appUrl && (
                        <a
                          href={appUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 whitespace-nowrap shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Buka Tab Penuh
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => vcfInputRef.current?.click()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Impor .VCF / .CSV
                      </button>
                      <input
                        ref={vcfInputRef}
                        type="file"
                        accept=".vcf,.csv,text/vcard,text/csv"
                        multiple
                        onChange={handleImportVcf}
                        className="hidden"
                      />
                    </div>
                  </div>

                  {contactFeedback && (
                    <p className="mt-2 text-xs font-medium text-blue-700 dark:text-blue-400">
                      {contactFeedback}
                    </p>
                  )}

                  {filteredContacts.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      Belum ada kontak tersimpan. Kontak pelanggan akan otomatis
                      tersimpan di IndexedDB saat Anda membuat nota, sinkron
                      dari Kontak HP, atau impor file (.vcf / .csv) dari HP.
                    </p>
                  ) : (
                    <div className="mt-3 max-h-44 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                      {filteredContacts.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            handleApplyContact(c.name, c.phone, c.receiptCount)
                          }
                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-blue-50 dark:hover:bg-slate-800"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-sm shrink-0 ${
                                c.source === 'kontak'
                                  ? 'bg-teal-600'
                                  : 'bg-blue-600'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {c.name}
                            </span>
                            {c.receiptCount > 0 ? (
                              <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0">
                                ({c.receiptCount}x nota)
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400 shrink-0">
                                Kontak HP
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-slate-600 tabular-nums dark:text-slate-300 shrink-0">
                            {c.phone || 'Tanpa nomor'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nama Pelanggan *
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={customerName}
                    onFocus={() => setShowAutocomplete(true)}
                    onBlur={() => {
                      setTimeout(() => setShowAutocomplete(false), 160);
                    }}
                    onChange={(e) => handleNameInputChange(e.target.value)}
                    placeholder="Ketik nama atau pilih dari kontak/riwayat"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {showAutocomplete && matchingSuggestions.length > 0 && (
                    <div className="absolute right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                      {matchingSuggestions.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleApplyContact(c.name, c.phone, c.receiptCount);
                          }}
                          className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-sm shrink-0 ${
                                c.source === 'kontak'
                                  ? 'bg-teal-600'
                                  : 'bg-blue-600'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {c.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {c.receiptCount > 0
                                  ? `${c.receiptCount}x transaksi${
                                      c.lastDevice ? ` · ${c.lastDevice}` : ''
                                    }`
                                  : 'Kontak HP (IndexedDB)'}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-slate-600 tabular-nums dark:text-slate-300 shrink-0">
                            {c.phone || '-'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nomor WhatsApp Pelanggan
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="tel"
                      autoComplete="off"
                      value={customerPhone}
                      onFocus={() => setShowPhoneAutocomplete(true)}
                      onBlur={() => {
                        setTimeout(() => setShowPhoneAutocomplete(false), 160);
                      }}
                      onChange={(e) => handlePhoneInputChange(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handlePickDeviceContact}
                      title="Ambil nomor langsung dari Kontak HP"
                      className="inline-flex h-10 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 shrink-0"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Kontak</span>
                    </button>
                  </div>
                  {showPhoneAutocomplete && matchingPhoneSuggestions.length > 0 && (
                    <div className="absolute right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                      {matchingPhoneSuggestions.map((c) => (
                        <button
                          key={`phone-${c.id}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleApplyContact(c.name, c.phone, c.receiptCount);
                          }}
                          className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {c.phone}
                            </div>
                            <div className="truncate text-[11px] text-slate-600 dark:text-slate-400">
                              {c.name}
                              {c.receiptCount > 0
                                ? ` · ${c.receiptCount}x transaksi`
                                : ''}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                            Pilih
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {autoMatchedBanner && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-200">
                      <span>
                        {autoMatchedBanner.applied ? (
                          <>
                            Terdeteksi pelanggan lama:{' '}
                            <strong>{autoMatchedBanner.name}</strong>
                            {autoMatchedBanner.receiptCount > 0
                              ? ` (${autoMatchedBanner.receiptCount}x transaksi)`
                              : ''}
                          </>
                        ) : (
                          <>
                            Nomor terdaftar atas nama{' '}
                            <strong>{autoMatchedBanner.name}</strong>
                          </>
                        )}
                      </span>
                      {!autoMatchedBanner.applied && (
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyContact(
                              autoMatchedBanner.name,
                              autoMatchedBanner.phone,
                              autoMatchedBanner.receiptCount
                            )
                          }
                          className="font-semibold text-blue-700 underline dark:text-blue-300 shrink-0"
                        >
                          Isi Otomatis
                        </button>
                      )}
                    </div>
                  )}
                  {waPreview ? (
                    <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Format WA: +{waPreview}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Boleh dikosongkan dulu jika nomor WA belum ada — nota
                      tetap bisa disimpan &amp; draf form tersimpan otomatis.
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Kategori Elektronik Rumah Tangga
                    </label>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                        getDeviceCategoryColor(deviceCategory).textClass
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor:
                            getDeviceCategoryColor(deviceCategory).hex,
                        }}
                        aria-hidden="true"
                      />
                      {deviceCategory}
                    </span>
                  </div>
                  <select
                    value={deviceCategory}
                    onChange={(e) =>
                      setDeviceCategory(e.target.value as DeviceCategory)
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Merek &amp; Tipe Perangkat *
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceBrandModel}
                    onChange={(e) => setDeviceBrandModel(e.target.value)}
                    placeholder="Contoh: Kulkas Sharp 2 Pintu / Mesin Cuci Samsung"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nomor Seri / Kode Model (Opsional)
                  </label>
                  <input
                    type="text"
                    value={serialOrImei}
                    onChange={(e) => setSerialOrImei(e.target.value)}
                    placeholder="Nomor seri atau kode model unit"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Teknisi Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={technicianName}
                    onChange={(e) => setTechnicianName(e.target.value)}
                    placeholder="Nama teknisi"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            </section>

            <section className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                2. Keluhan &amp; Status
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Keluhan / Kerusakan *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    placeholder="Contoh: Kulkas tidak dingin, mesin cuci tidak bisa buang air, kipas mati total..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Hasil Pengecekan / Tindakan
                  </label>
                  <textarea
                    rows={2}
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="Contoh: Ganti kapasitor, isi freon, perbaikan modul PCB..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Status Servis
                    </label>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                        getServiceStatusColor(status).textClass
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: getServiceStatusColor(status).hex,
                        }}
                        aria-hidden="true"
                      />
                      {status}
                    </span>
                  </div>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ServiceStatus)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Estimasi Selesai
                    </label>
                    <input
                      type="date"
                      value={estimatedDoneDate}
                      onChange={(e) => setEstimatedDoneDate(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Garansi (0 = Tanpa)
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={warrantyValue}
                        onChange={(e) =>
                          setWarrantyValue(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="h-10 w-16 rounded-lg border border-slate-300 bg-white px-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        aria-label="Lama garansi"
                      />
                      <select
                        value={warrantyUnit}
                        onChange={(e) =>
                          setWarrantyUnit(e.target.value as WarrantyUnit)
                        }
                        className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        aria-label="Satuan garansi"
                      >
                        <option value="hari">Hari</option>
                        <option value="bulan">Bulan</option>
                        <option value="tahun">Tahun</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  3. Biaya Jasa &amp; Sparepart
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {spareparts.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        handleAddSparepartFromStock(e.target.value);
                      }}
                      aria-label="Ambil sparepart dari stok"
                      className="h-9 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 focus:border-blue-700 focus:outline-none dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      <option value="">+ Ambil dari Stok Sparepart</option>
                      {spareparts.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.name} (Stok: {sp.stock} {sp.unit}) —{' '}
                          {formatRupiah(sp.sellPrice)}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Item
                  </button>
                </div>
              </div>

              <div className="mt-2.5 space-y-2">
                {items.map((item) => {
                  const linkedSparepart = item.sparepartId
                    ? spareparts.find((s) => s.id === item.sparepartId)
                    : undefined;
                  const availableStock = linkedSparepart
                    ? linkedSparepart.stock +
                      (oldUsageBySparepart[linkedSparepart.id] || 0)
                    : 0;
                  const remainingAfterSave = linkedSparepart
                    ? availableStock - Math.max(0, item.qty)
                    : 0;

                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="grid grid-cols-12 items-center gap-2">
                        <div className="col-span-12 sm:col-span-4">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                description: e.target.value,
                              })
                            }
                            placeholder="Nama jasa atau sparepart"
                            className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <select
                            value={item.type}
                            onChange={(e) => {
                              const nextType = e.target.value as
                                | 'jasa'
                                | 'sparepart';
                              handleUpdateItem(item.id, {
                                type: nextType,
                                sparepartId:
                                  nextType === 'jasa'
                                    ? undefined
                                    : item.sparepartId,
                              });
                            }}
                            className={`h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 ${
                              getServiceItemTypeColor(item.type).textClass
                            }`}
                          >
                            <option value="jasa">Jasa</option>
                            <option value="sparepart">Sparepart</option>
                          </select>
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <input
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                qty: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
                            aria-label="Jumlah"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-3">
                          <RupiahInput
                            value={item.price}
                            onChange={(val) =>
                              handleUpdateItem(item.id, { price: val })
                            }
                            placeholder="Harga"
                            ariaLabel="Harga satuan"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50"
                            aria-label="Hapus item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {linkedSparepart && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">
                            Terkait stok: <strong>{linkedSparepart.name}</strong>{' '}
                            (Tersedia:{' '}
                            <span className="font-mono font-semibold tabular-nums">
                              {availableStock} {linkedSparepart.unit}
                            </span>
                            )
                          </span>
                          {remainingAfterSave < 0 ? (
                            <span className="font-semibold text-red-700 dark:text-red-400">
                              Stok kurang (stok akan jadi 0)
                            </span>
                          ) : remainingAfterSave <= linkedSparepart.minStock ? (
                            <span className="font-semibold text-amber-700 dark:text-amber-400">
                              Stok menipis setelah nota ini (sisa{' '}
                              {remainingAfterSave} {linkedSparepart.unit})
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Otomatis potong {item.qty} {linkedSparepart.unit}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Diskon (Rp)
                  </label>
                  <div className="mt-1">
                    <RupiahInput
                      value={discount}
                      onChange={setDiscount}
                      ariaLabel="Diskon"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Uang Muka / DP (Rp)
                  </label>
                  <div className="mt-1">
                    <RupiahInput
                      value={dpAmount}
                      onChange={setDpAmount}
                      ariaLabel="Uang Muka atau DP"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Status Pembayaran
                    </label>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                        getPaymentStatusColor(paymentStatus).textClass
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor:
                            getPaymentStatusColor(paymentStatus).hex,
                        }}
                        aria-hidden="true"
                      />
                      {paymentStatus}
                    </span>
                  </div>
                  <select
                    value={paymentStatus}
                    onChange={(e) =>
                      setPaymentStatus(e.target.value as PaymentStatus)
                    }
                    className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {PAYMENT_STATUSES.map((ps) => (
                      <option key={ps} value={ps}>
                        {ps}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-3 text-sm dark:border-slate-800">
                <div className="text-slate-600 dark:text-slate-400">
                  Total Biaya:{' '}
                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatRupiah(totals.grandTotal)}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  Sisa Tagihan:{' '}
                  <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {paymentStatus === 'Lunas'
                      ? formatRupiah(0)
                      : formatRupiah(totals.remaining)}
                  </span>
                </div>
              </div>

              <div className="mt-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Casing ada retak halus, kabel power tidak ada..."
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </section>
          </div>

          <div className="mt-5 flex flex-col justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:items-center">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={sendWaAfterSave}
                onChange={(e) => setSendWaAfterSave(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              <span>Siapkan kirim WhatsApp setelah simpan</span>
            </label>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 sm:text-sm"
              >
                {!initialReceipt &&
                hasMeaningfulReceiptDraft({
                  customerName,
                  customerPhone,
                  deviceBrandModel,
                  serialOrImei,
                  complaint,
                  diagnosis,
                  technicianName,
                  notes,
                  estimatedDoneDate,
                  discount,
                  dpAmount,
                  items,
                })
                  ? 'Simpan Draf & Tutup'
                  : 'Batal'}
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 sm:text-sm"
              >
                {initialReceipt ? 'Simpan Perubahan' : 'Simpan Nota'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
