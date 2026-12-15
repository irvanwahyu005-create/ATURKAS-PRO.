import type {
  CustomerContact,
  DebtRecord,
  ServiceReceipt,
  ServiceSchedule,
  ShopSettings,
  SparepartItem,
} from '../types/receipt';
import {
  normalizeContactPhoneForMatch,
  normalizePhoneInput,
} from './contacts';

const DB_NAME = 'servisnota_offline_db';
const DB_VERSION = 5;
const STORE_RECEIPTS = 'receipts';
const STORE_SETTINGS = 'settings';
const STORE_CONTACTS = 'contacts';
const STORE_SPAREPARTS = 'spareparts';
const STORE_SCHEDULES = 'schedules';
const STORE_DEBTS = 'debts';

export const DEFAULT_SETTINGS: ShopSettings = {
  id: 'default',
  shopName: 'Servis Elektronik Maju Jaya',
  shopAddress: 'Jl. Merdeka No. 45, Surabaya',
  shopPhone: '081234567890',
  footerNote:
    'Garansi berlaku untuk kerusakan yang sama dengan menunjukkan nota ini. Unit yang tidak diambil >30 hari di luar tanggung jawab kami.',
  defaultWarrantyDays: 30,
  autoBackupEnabled: false,
  driveFileId: null,
  lastBackupAt: null,
  lastBackupCount: 0,
  autoSendWhatsApp: true,
  autoIncludePdfLink: true,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }

    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      dbPromise = null;
      reject(err);
    };

    const timeoutId = window.setTimeout(() => {
      fail(new Error('Waktu buka database lokal habis.'));
    }, 2500);

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      fail(
        err instanceof Error ? err : new Error('Gagal membuka IndexedDB.')
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_RECEIPTS)) {
        const store = db.createObjectStore(STORE_RECEIPTS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CONTACTS)) {
        const contactStore = db.createObjectStore(STORE_CONTACTS, {
          keyPath: 'id',
        });
        contactStore.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SPAREPARTS)) {
        const sparepartStore = db.createObjectStore(STORE_SPAREPARTS, {
          keyPath: 'id',
        });
        sparepartStore.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SCHEDULES)) {
        const scheduleStore = db.createObjectStore(STORE_SCHEDULES, {
          keyPath: 'id',
        });
        scheduleStore.createIndex('scheduledDate', 'scheduledDate', {
          unique: false,
        });
      }
      if (!db.objectStoreNames.contains(STORE_DEBTS)) {
        const debtStore = db.createObjectStore(STORE_DEBTS, {
          keyPath: 'id',
        });
        debtStore.createIndex('dueDate', 'dueDate', { unique: false });
        debtStore.createIndex('type', 'type', { unique: false });
      }
    };

    request.onblocked = () => {
      fail(new Error('Database lokal sedang digunakan oleh tab lain.'));
    };

    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      fail(request.error ?? new Error('Gagal membuka database lokal.'));
    };
  });

  return dbPromise;
}

export async function getAllReceipts(): Promise<ServiceReceipt[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECEIPTS, 'readonly');
      const store = tx.objectStore(STORE_RECEIPTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as ServiceReceipt[]) || [];
        rows.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem('servisnota_receipts_fallback');
    if (!raw) return [];
    try {
      return JSON.parse(raw) as ServiceReceipt[];
    } catch {
      return [];
    }
  }
}

export async function saveReceipt(receipt: ServiceReceipt): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
      tx.objectStore(STORE_RECEIPTS).put(receipt);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllReceipts();
    const idx = existing.findIndex((r) => r.id === receipt.id);
    if (idx >= 0) existing[idx] = receipt;
    else existing.unshift(receipt);
    localStorage.setItem(
      'servisnota_receipts_fallback',
      JSON.stringify(existing)
    );
  }
}

export async function deleteReceiptById(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
      tx.objectStore(STORE_RECEIPTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllReceipts();
    const filtered = existing.filter((r) => r.id !== id);
    localStorage.setItem(
      'servisnota_receipts_fallback',
      JSON.stringify(filtered)
    );
  }
}

export async function bulkReplaceReceipts(
  receipts: ServiceReceipt[]
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
      const store = tx.objectStore(STORE_RECEIPTS);
      store.clear();
      for (const r of receipts) {
        store.put(r);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(
      'servisnota_receipts_fallback',
      JSON.stringify(receipts)
    );
  }
}

export async function markAllReceiptsSynced(): Promise<ServiceReceipt[]> {
  const receipts = await getAllReceipts();
  const updated = receipts.map((r) =>
    r.syncStatus === 'synced' ? r : { ...r, syncStatus: 'synced' as const }
  );
  await bulkReplaceReceipts(updated);
  return updated;
}

export async function getAllContacts(): Promise<CustomerContact[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CONTACTS, 'readonly');
      const req = tx.objectStore(STORE_CONTACTS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as CustomerContact[]) || [];
        rows.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem('servisnota_contacts_fallback');
    if (!raw) return [];
    try {
      const rows = JSON.parse(raw) as CustomerContact[];
      rows.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
      return rows;
    } catch {
      return [];
    }
  }
}

function makeContactKey(name: string, phone: string): string {
  const normPhone = normalizeContactPhoneForMatch(phone);
  if (normPhone.length >= 6) {
    return `tel:${normPhone}`;
  }
  return `name:${name.trim().toLowerCase()}`;
}

export async function upsertContact(
  name: string,
  phone: string
): Promise<CustomerContact | null> {
  const cleanName = name.trim();
  const cleanPhone = normalizePhoneInput(phone.trim()) || phone.trim();
  if (!cleanName) return null;

  const id = makeContactKey(cleanName, cleanPhone);
  const staleNameKey = id.startsWith('tel:')
    ? `name:${cleanName.toLowerCase()}`
    : null;

  const contact: CustomerContact = {
    id,
    name: cleanName,
    phone: cleanPhone,
    updatedAt: new Date().toISOString(),
  };

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONTACTS, 'readwrite');
      const store = tx.objectStore(STORE_CONTACTS);
      if (staleNameKey && staleNameKey !== id) {
        store.delete(staleNameKey);
      }
      store.put(contact);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllContacts();
    const filtered = staleNameKey
      ? existing.filter((c) => c.id !== staleNameKey)
      : existing;
    const idx = filtered.findIndex((c) => c.id === contact.id);
    if (idx >= 0) filtered[idx] = contact;
    else filtered.push(contact);
    localStorage.setItem(
      'servisnota_contacts_fallback',
      JSON.stringify(filtered)
    );
  }
  return contact;
}

export async function bulkUpsertContacts(
  items: Array<{ name: string; phone: string }>
): Promise<CustomerContact[]> {
  const now = new Date().toISOString();
  const deduped = new Map<string, CustomerContact>();
  const staleNameKeys = new Set<string>();

  for (const it of items) {
    const cleanName = it.name.trim();
    if (!cleanName) continue;
    const cleanPhone = normalizePhoneInput(it.phone.trim()) || it.phone.trim();
    const id = makeContactKey(cleanName, cleanPhone);
    const nameKey = `name:${cleanName.toLowerCase()}`;
    if (id.startsWith('tel:')) {
      staleNameKeys.add(nameKey);
      deduped.delete(nameKey);
    } else if (staleNameKeys.has(nameKey)) {
      continue;
    }
    deduped.set(id, {
      id,
      name: cleanName,
      phone: cleanPhone,
      updatedAt: now,
    });
  }
  const contacts = Array.from(deduped.values());

  if (contacts.length === 0) return getAllContacts();

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONTACTS, 'readwrite');
      const store = tx.objectStore(STORE_CONTACTS);
      for (const staleKey of staleNameKeys) {
        store.delete(staleKey);
      }
      for (const c of contacts) {
        store.put(c);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllContacts();
    const map = new Map(
      existing
        .filter((c) => !staleNameKeys.has(c.id))
        .map((c) => [c.id, c])
    );
    for (const c of contacts) map.set(c.id, c);
    localStorage.setItem(
      'servisnota_contacts_fallback',
      JSON.stringify(Array.from(map.values()))
    );
  }

  return getAllContacts();
}

export async function deleteContactsByIds(
  ids: string[]
): Promise<CustomerContact[]> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return getAllContacts();

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONTACTS, 'readwrite');
      const store = tx.objectStore(STORE_CONTACTS);
      for (const id of uniqueIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const idSet = new Set(uniqueIds);
    const existing = await getAllContacts();
    const filtered = existing.filter((c) => !idSet.has(c.id));
    localStorage.setItem(
      'servisnota_contacts_fallback',
      JSON.stringify(filtered)
    );
  }

  return getAllContacts();
}

export async function deleteContactById(
  id: string
): Promise<CustomerContact[]> {
  return deleteContactsByIds([id]);
}

export async function getSettings(): Promise<ShopSettings> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get('default');
      req.onsuccess = () => {
        const res = req.result as ShopSettings | undefined;
        resolve(res ? { ...DEFAULT_SETTINGS, ...res } : DEFAULT_SETTINGS);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem('servisnota_settings_fallback');
    if (!raw) return DEFAULT_SETTINGS;
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }
}

export async function saveSettings(settings: ShopSettings): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      tx.objectStore(STORE_SETTINGS).put({ ...settings, id: 'default' });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(
      'servisnota_settings_fallback',
      JSON.stringify({ ...settings, id: 'default' })
    );
  }
}

export async function getAllSpareparts(): Promise<SparepartItem[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SPAREPARTS, 'readonly');
      const req = tx.objectStore(STORE_SPAREPARTS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as SparepartItem[]) || [];
        rows.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem('servisnota_spareparts_fallback');
    if (!raw) return [];
    try {
      return JSON.parse(raw) as SparepartItem[];
    } catch {
      return [];
    }
  }
}

export async function saveSparepart(item: SparepartItem): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SPAREPARTS, 'readwrite');
      tx.objectStore(STORE_SPAREPARTS).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllSpareparts();
    const idx = existing.findIndex((s) => s.id === item.id);
    if (idx >= 0) existing[idx] = item;
    else existing.push(item);
    localStorage.setItem(
      'servisnota_spareparts_fallback',
      JSON.stringify(existing)
    );
  }
}

export async function deleteSparepartById(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SPAREPARTS, 'readwrite');
      tx.objectStore(STORE_SPAREPARTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllSpareparts();
    const filtered = existing.filter((s) => s.id !== id);
    localStorage.setItem(
      'servisnota_spareparts_fallback',
      JSON.stringify(filtered)
    );
  }
}

export async function bulkReplaceSpareparts(
  items: SparepartItem[]
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SPAREPARTS, 'readwrite');
      const store = tx.objectStore(STORE_SPAREPARTS);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(
      'servisnota_spareparts_fallback',
      JSON.stringify(items)
    );
  }
}

export async function applySparepartStockDeltas(
  deltas: Record<string, number>
): Promise<{
  spareparts: SparepartItem[];
  touchedLowStock: SparepartItem[];
}> {
  const entries = Object.entries(deltas).filter(([, delta]) => delta !== 0);
  const current = await getAllSpareparts();
  if (entries.length === 0) {
    return { spareparts: current, touchedLowStock: [] };
  }

  const nowIso = new Date().toISOString();
  const touchedLowStock: SparepartItem[] = [];

  const updated = current.map((item) => {
    const delta = deltas[item.id];
    if (!delta) return item;
    const nextStock = Math.max(0, Math.round(item.stock + delta));
    const nextItem: SparepartItem = {
      ...item,
      stock: nextStock,
      updatedAt: nowIso,
    };
    if (delta < 0 && nextStock <= item.minStock) {
      touchedLowStock.push(nextItem);
    }
    return nextItem;
  });

  await bulkReplaceSpareparts(updated);
  return {
    spareparts: updated.sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
    touchedLowStock,
  };
}

export async function getAllSchedules(): Promise<ServiceSchedule[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SCHEDULES, 'readonly');
      const req = tx.objectStore(STORE_SCHEDULES).getAll();
      req.onsuccess = () => {
        const rows = (req.result as ServiceSchedule[]) || [];
        rows.sort((a, b) => {
          const cmpDate = a.scheduledDate.localeCompare(b.scheduledDate);
          if (cmpDate !== 0) return cmpDate;
          return (a.scheduledTime || '').localeCompare(b.scheduledTime || '');
        });
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem('servisnota_schedules_fallback');
    if (!raw) return [];
    try {
      return JSON.parse(raw) as ServiceSchedule[];
    } catch {
      return [];
    }
  }
}

export async function saveSchedule(schedule: ServiceSchedule): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SCHEDULES, 'readwrite');
      tx.objectStore(STORE_SCHEDULES).put(schedule);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllSchedules();
    const idx = existing.findIndex((s) => s.id === schedule.id);
    if (idx >= 0) existing[idx] = schedule;
    else existing.push(schedule);
    localStorage.setItem(
      'servisnota_schedules_fallback',
      JSON.stringify(existing)
    );
  }
}

export async function deleteScheduleById(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SCHEDULES, 'readwrite');
      tx.objectStore(STORE_SCHEDULES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllSchedules();
    const filtered = existing.filter((s) => s.id !== id);
    localStorage.setItem(
      'servisnota_schedules_fallback',
      JSON.stringify(filtered)
    );
  }
}

export async function bulkReplaceSchedules(
  schedules: ServiceSchedule[]
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SCHEDULES, 'readwrite');
      const store = tx.objectStore(STORE_SCHEDULES);
      store.clear();
      for (const item of schedules) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(
      'servisnota_schedules_fallback',
      JSON.stringify(schedules)
    );
  }
}

function sortDebtsList(rows: DebtRecord[]): DebtRecord[] {
  return [...rows].sort((a, b) => {
    const aDone = a.status === 'Lunas' ? 1 : 0;
    const bDone = b.status === 'Lunas' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return (
      new Date(b.updatedAt || b.createdAt).getTime() -
      new Date(a.updatedAt || a.createdAt).getTime()
    );
  });
}

export async function getAllDebts(): Promise<DebtRecord[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DEBTS, 'readonly');
      const req = tx.objectStore(STORE_DEBTS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as DebtRecord[]) || [];
        resolve(sortDebtsList(rows));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem('servisnota_debts_fallback');
    if (!raw) return [];
    try {
      return sortDebtsList(JSON.parse(raw) as DebtRecord[]);
    } catch {
      return [];
    }
  }
}

export async function saveDebt(debt: DebtRecord): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DEBTS, 'readwrite');
      tx.objectStore(STORE_DEBTS).put(debt);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllDebts();
    const idx = existing.findIndex((d) => d.id === debt.id);
    if (idx >= 0) existing[idx] = debt;
    else existing.unshift(debt);
    localStorage.setItem(
      'servisnota_debts_fallback',
      JSON.stringify(existing)
    );
  }
}

export async function deleteDebtById(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DEBTS, 'readwrite');
      tx.objectStore(STORE_DEBTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await getAllDebts();
    const filtered = existing.filter((d) => d.id !== id);
    localStorage.setItem(
      'servisnota_debts_fallback',
      JSON.stringify(filtered)
    );
  }
}

export async function bulkReplaceDebts(debts: DebtRecord[]): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DEBTS, 'readwrite');
      const store = tx.objectStore(STORE_DEBTS);
      store.clear();
      for (const item of debts) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem('servisnota_debts_fallback', JSON.stringify(debts));
  }
}
