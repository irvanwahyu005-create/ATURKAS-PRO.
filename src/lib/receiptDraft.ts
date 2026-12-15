import type {
  DeviceCategory,
  PaymentStatus,
  ServiceItem,
  ServiceStatus,
  WarrantyUnit,
} from '../types/receipt';

export interface ReceiptDraftData {
  receiptNo: string;
  receiptDate?: string;
  customerName: string;
  customerPhone: string;
  deviceCategory: DeviceCategory;
  deviceBrandModel: string;
  serialOrImei: string;
  completeness: string[];
  complaint: string;
  diagnosis: string;
  technicianName: string;
  status: ServiceStatus;
  items: ServiceItem[];
  discount: number;
  dpAmount: number;
  paymentStatus: PaymentStatus;
  warrantyValue: number;
  warrantyUnit: WarrantyUnit;
  estimatedDoneDate: string;
  notes: string;
  sendWaAfterSave: boolean;
  updatedAt: string;
}

const LS_RECEIPT_DRAFT = 'servisnota_receipt_draft_v1';

function emitDraftChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('servisnota:draft-change'));
  }
}

export function hasMeaningfulReceiptDraft(
  draft: Partial<ReceiptDraftData> | null | undefined
): boolean {
  if (!draft) return false;
  if (
    (draft.customerName && draft.customerName.trim() !== '') ||
    (draft.customerPhone && draft.customerPhone.trim() !== '') ||
    (draft.deviceBrandModel && draft.deviceBrandModel.trim() !== '') ||
    (draft.serialOrImei && draft.serialOrImei.trim() !== '') ||
    (draft.complaint && draft.complaint.trim() !== '') ||
    (draft.diagnosis && draft.diagnosis.trim() !== '') ||
    (draft.technicianName && draft.technicianName.trim() !== '') ||
    (draft.notes && draft.notes.trim() !== '') ||
    (draft.estimatedDoneDate && draft.estimatedDoneDate.trim() !== '') ||
    (draft.discount && draft.discount > 0) ||
    (draft.dpAmount && draft.dpAmount > 0)
  ) {
    return true;
  }

  if (Array.isArray(draft.items)) {
    for (const item of draft.items) {
      const desc = (item.description || '').trim();
      if (item.price > 0 || item.sparepartId) return true;
      if (desc !== '' && desc !== 'Jasa Pengecekan / Servis') return true;
    }
  }

  return false;
}

export function loadReceiptDraft(): ReceiptDraftData | null {
  try {
    const raw = localStorage.getItem(LS_RECEIPT_DRAFT);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReceiptDraftData;
    if (!hasMeaningfulReceiptDraft(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveReceiptDraft(draft: ReceiptDraftData): void {
  if (!hasMeaningfulReceiptDraft(draft)) return;
  try {
    localStorage.setItem(LS_RECEIPT_DRAFT, JSON.stringify(draft));
    emitDraftChange();
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function clearReceiptDraft(): void {
  try {
    localStorage.removeItem(LS_RECEIPT_DRAFT);
    emitDraftChange();
  } catch {
    // Abaikan
  }
}
