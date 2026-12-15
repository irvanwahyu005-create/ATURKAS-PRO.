import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Edit3,
  Minus,
  Package,
  PackageX,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getDeviceCategoryColor } from '../lib/categoryColors';
import { formatRupiah } from '../lib/format';
import { generateId } from '../lib/id';
import {
  DEVICE_CATEGORIES,
  SparepartCategory,
  SparepartItem,
} from '../types/receipt';
import { ConfirmDialog } from './ConfirmDialog';
import { RupiahInput } from './RupiahInput';

interface InventarisViewProps {
  spareparts: SparepartItem[];
  onSaveSparepart: (item: SparepartItem) => Promise<void>;
  onDeleteSparepart: (id: string) => Promise<void>;
  onAdjustStock: (id: string, delta: number) => Promise<void>;
  onSeedExamples: () => Promise<void>;
}

type StockFilter = 'Semua' | 'Menipis' | 'Habis';

const CATEGORY_OPTIONS: SparepartCategory[] = ['Umum', ...DEVICE_CATEGORIES];
const UNIT_OPTIONS = ['pcs', 'buah', 'set', 'meter', 'roll'] as const;

function getStockStatus(item: SparepartItem): {
  label: 'Aman' | 'Menipis' | 'Habis';
  textClass: string;
} {
  if (item.stock <= 0) {
    return { label: 'Habis', textClass: 'text-red-700' };
  }
  if (item.stock <= item.minStock) {
    return { label: 'Menipis', textClass: 'text-amber-700' };
  }
  return { label: 'Aman', textClass: 'text-emerald-700' };
}

export const InventarisView: React.FC<InventarisViewProps> = ({
  spareparts,
  onSaveSparepart,
  onDeleteSparepart,
  onAdjustStock,
  onSeedExamples,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'Semua' | SparepartCategory
  >('Semua');
  const [stockFilter, setStockFilter] = useState<StockFilter>('Semua');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SparepartItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<SparepartItem | null>(null);

  // Modal Form State
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SparepartCategory>('Umum');
  const [stock, setStock] = useState(5);
  const [minStock, setMinStock] = useState(2);
  const [unit, setUnit] = useState('pcs');
  const [buyPrice, setBuyPrice] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [formError, setFormError] = useState('');

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let lowCount = 0;
    let outCount = 0;
    const alertItems: SparepartItem[] = [];

    for (const s of spareparts) {
      totalUnits += Math.max(0, s.stock);
      if (s.stock <= 0) {
        outCount += 1;
        alertItems.push(s);
      } else if (s.stock <= s.minStock) {
        lowCount += 1;
        alertItems.push(s);
      }
    }

    return {
      totalKinds: spareparts.length,
      totalUnits,
      lowCount,
      outCount,
      alertItems,
    };
  }, [spareparts]);

  const filteredSpareparts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return spareparts.filter((s) => {
      if (categoryFilter !== 'Semua' && s.category !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'Habis' && s.stock > 0) return false;
      if (
        stockFilter === 'Menipis' &&
        (s.stock <= 0 || s.stock > s.minStock)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [spareparts, searchQuery, categoryFilter, stockFilter]);

  const openCreateModal = () => {
    setEditingItem(null);
    setCode(`SPR-${String(spareparts.length + 1).padStart(3, '0')}`);
    setName('');
    setCategory('Umum');
    setStock(5);
    setMinStock(2);
    setUnit('pcs');
    setBuyPrice(0);
    setSellPrice(0);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: SparepartItem) => {
    setEditingItem(item);
    setCode(item.code);
    setName(item.name);
    setCategory(item.category);
    setStock(item.stock);
    setMinStock(item.minStock);
    setUnit(item.unit || 'pcs');
    setBuyPrice(item.buyPrice);
    setSellPrice(item.sellPrice);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama sparepart wajib diisi.');
      return;
    }

    const payload: SparepartItem = {
      id: editingItem?.id ?? generateId(),
      code: code.trim(),
      name: name.trim(),
      category,
      stock: Math.max(0, Math.round(stock || 0)),
      minStock: Math.max(0, Math.round(minStock || 0)),
      unit: unit.trim() || 'pcs',
      buyPrice: Math.max(0, Math.round(buyPrice || 0)),
      sellPrice: Math.max(0, Math.round(sellPrice || 0)),
      updatedAt: new Date().toISOString(),
    };

    await onSaveSparepart(payload);
    setModalOpen(false);
    setEditingItem(null);
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    await onDeleteSparepart(itemToDelete.id);
    setItemToDelete(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Inventaris Sparepart
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola stok suku cadang. Stok otomatis terpotong saat dipakai pada
            nota servis.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Tambah Sparepart
        </button>
      </div>

      {/* Low / Out of Stock Alert Banner */}
      {metrics.alertItems.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-700 shrink-0" />
            <div>
              <div className="font-bold">
                Peringatan Stok Menipis / Habis ({metrics.alertItems.length}{' '}
                item)
              </div>
              <p className="mt-0.5 text-xs text-amber-900">
                {metrics.alertItems
                  .slice(0, 4)
                  .map(
                    (it) =>
                      `${it.name} (${it.stock <= 0 ? 'Habis' : `${it.stock} ${it.unit}`})`
                  )
                  .join(' · ')}
                {metrics.alertItems.length > 4
                  ? ` · +${metrics.alertItems.length - 4} lainnya`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setStockFilter(metrics.outCount > 0 ? 'Habis' : 'Menipis')
            }
            className="min-h-[38px] rounded-lg bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap shrink-0"
          >
            Tampilkan Item
          </button>
        </div>
      )}

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Jenis Sparepart</span>
            <Package className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalKinds}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Unit Stok</span>
            <Boxes className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalUnits}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
            <span>Stok Menipis</span>
            <AlertTriangle className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {metrics.lowCount}
          </div>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-red-800">
            <span>Stok Habis</span>
            <PackageX className="h-4 w-4 text-red-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-red-800 tabular-nums">
            {metrics.outCount}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama atau kode sparepart..."
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'Semua' | SparepartCategory)
            }
            aria-label="Filter kategori sparepart"
            className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-blue-700 focus:outline-none sm:w-56"
          >
            <option value="Semua">Semua Kategori</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {(['Semua', 'Menipis', 'Habis'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStockFilter(tab)}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                stockFilter === tab
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table / Empty State */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredSpareparts.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500">
              <Package className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              {spareparts.length === 0
                ? 'Belum Ada Data Sparepart'
                : 'Sparepart Tidak Ditemukan'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
              {spareparts.length === 0
                ? 'Catat stok suku cadang toko Anda agar bisa langsung dipilih pada nota servis dan terpotong otomatis.'
                : 'Coba ubah kata kunci pencarian atau pilih filter status stok lainnya.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Tambah Sparepart Pertama
              </button>
              {spareparts.length === 0 && (
                <button
                  type="button"
                  onClick={onSeedExamples}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Muat Contoh Sparepart
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-3">Kode & Nama Sparepart</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3 text-right">Harga Jual</th>
                    <th className="px-4 py-3 text-center">Stok</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSpareparts.map((item) => {
                    const st = getStockStatus(item);
                    return (
                      <tr
                        key={item.id}
                        className="transition-colors hover:bg-slate-50"
                      >
                        <td className="px-5 py-3.5 align-middle">
                          <div className="font-semibold text-slate-900">
                            {item.name}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                            {item.code || '-'}
                            {item.buyPrice > 0
                              ? ` · Modal ${formatRupiah(item.buyPrice)}`
                              : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle text-xs">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              getDeviceCategoryColor(item.category).textClass
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-sm shrink-0"
                              style={{
                                backgroundColor: getDeviceCategoryColor(
                                  item.category
                                ).hex,
                              }}
                              aria-hidden="true"
                            />
                            {item.category}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right align-middle font-mono font-bold text-slate-900 tabular-nums">
                          {formatRupiah(item.sellPrice)}
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => onAdjustStock(item.id, -1)}
                              disabled={item.stock <= 0}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                              aria-label={`Kurangi stok ${item.name}`}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[68px] text-center font-mono text-sm font-bold text-slate-900 tabular-nums">
                              {item.stock} {item.unit}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAdjustStock(item.id, 1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                              aria-label={`Tambah stok ${item.name}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className={`text-xs font-bold ${st.textClass}`}>
                            {st.label}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            Min: {item.minStock} {item.unit}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right align-middle">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemToDelete(item)}
                              className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-red-600 hover:bg-red-50"
                              aria-label={`Hapus ${item.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="divide-y divide-slate-100 md:hidden">
              {filteredSpareparts.map((item) => {
                const st = getStockStatus(item);
                return (
                  <div key={item.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-slate-900">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          {item.code && (
                            <span className="font-mono tabular-nums">
                              {item.code} ·
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              getDeviceCategoryColor(item.category).textClass
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-sm shrink-0"
                              style={{
                                backgroundColor: getDeviceCategoryColor(
                                  item.category
                                ).hex,
                              }}
                              aria-hidden="true"
                            />
                            {item.category}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatRupiah(item.sellPrice)}
                        </div>
                        <div className={`mt-0.5 text-xs font-bold ${st.textClass}`}>
                          {st.label} (Min {item.minStock})
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAdjustStock(item.id, -1)}
                          disabled={item.stock <= 0}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40"
                          aria-label={`Kurangi stok ${item.name}`}
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-[64px] text-center font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {item.stock} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdjustStock(item.id, 1)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
                          aria-label={`Tambah stok ${item.name}`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemToDelete(item)}
                          className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-red-600"
                          aria-label={`Hapus ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Sparepart Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sparepart-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2
                id="sparepart-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                {editingItem ? 'Edit Sparepart' : 'Tambah Sparepart Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Tutup modal sparepart"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitForm}
              className="flex-1 space-y-4 overflow-y-auto p-5"
            >
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Kode / SKU
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="SPR-001"
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Nama Sparepart *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Kapasitor Kipas 1.5uF / Heater Kulkas"
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Kategori Perangkat
                    </label>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                        getDeviceCategoryColor(category).textClass
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: getDeviceCategoryColor(category).hex,
                        }}
                        aria-hidden="true"
                      />
                      {category}
                    </span>
                  </div>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as SparepartCategory)
                    }
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Satuan
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Jumlah Stok Saat Ini
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={stock}
                    onChange={(e) =>
                      setStock(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Batas Minimum (Peringatan)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minStock}
                    onChange={(e) =>
                      setMinStock(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Harga Modal (Opsional)
                  </label>
                  <div className="mt-1.5">
                    <RupiahInput
                      value={buyPrice}
                      onChange={setBuyPrice}
                      ariaLabel="Harga modal sparepart"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Harga Jual / Pasang *
                  </label>
                  <div className="mt-1.5">
                    <RupiahInput
                      value={sellPrice}
                      onChange={setSellPrice}
                      ariaLabel="Harga jual sparepart"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Simpan Sparepart'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={itemToDelete !== null}
        title="Hapus Sparepart?"
        description={
          itemToDelete
            ? `Sparepart "${itemToDelete.name}" akan dihapus dari daftar inventaris.`
            : ''
        }
        confirmLabel="Hapus"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
};
