import React, { useEffect, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { daysToWarrantyParts, warrantyToDays } from '../lib/format';
import type { ShopSettings, WarrantyUnit } from '../types/receipt';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: ShopSettings;
  onSaveSettings: (updated: ShopSettings) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
}) => {
  const [shopName, setShopName] = useState(settings.shopName);
  const [shopAddress, setShopAddress] = useState(settings.shopAddress);
  const [shopPhone, setShopPhone] = useState(settings.shopPhone);
  const [warrantyValue, setWarrantyValue] = useState(1);
  const [warrantyUnit, setWarrantyUnit] = useState<WarrantyUnit>('bulan');
  const [footerNote, setFooterNote] = useState(settings.footerNote);
  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(
    settings.autoSendWhatsApp ?? true
  );
  const [autoIncludePdfLink, setAutoIncludePdfLink] = useState(
    settings.autoIncludePdfLink ?? true
  );
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setShopName(settings.shopName);
    setShopAddress(settings.shopAddress);
    setShopPhone(settings.shopPhone);
    if (
      settings.defaultWarrantyValue !== undefined &&
      settings.defaultWarrantyUnit
    ) {
      setWarrantyValue(settings.defaultWarrantyValue);
      setWarrantyUnit(settings.defaultWarrantyUnit);
    } else {
      const parts = daysToWarrantyParts(settings.defaultWarrantyDays);
      setWarrantyValue(parts.value);
      setWarrantyUnit(parts.unit);
    }
    setFooterNote(settings.footerNote);
    setAutoSendWhatsApp(settings.autoSendWhatsApp ?? true);
    setAutoIncludePdfLink(settings.autoIncludePdfLink ?? true);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanValue = Math.max(0, Math.round(warrantyValue || 0));
    await onSaveSettings({
      ...settings,
      shopName: shopName.trim() || 'Servis Elektronik',
      shopAddress: shopAddress.trim(),
      shopPhone: shopPhone.trim(),
      defaultWarrantyDays: warrantyToDays(cleanValue, warrantyUnit),
      defaultWarrantyValue: cleanValue,
      defaultWarrantyUnit: warrantyUnit,
      footerNote: footerNote.trim(),
      autoSendWhatsApp,
      autoIncludePdfLink,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Pengaturan Toko & Aplikasi Offline
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Informasi toko akan otomatis muncul di bagian atas nota cetak dan
          pesan WhatsApp pelanggan.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7"
        >
          <h2 className="text-base font-bold text-slate-900">
            Identitas Bengkel / Toko Servis
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nama Bengkel / Toko *
            </label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nomor WhatsApp / Telepon Toko
              </label>
              <input
                type="tel"
                value={shopPhone}
                onChange={(e) => setShopPhone(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Garansi Default
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={warrantyValue}
                  onChange={(e) =>
                    setWarrantyValue(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="h-11 w-24 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
                />
                <select
                  value={warrantyUnit}
                  onChange={(e) =>
                    setWarrantyUnit(e.target.value as WarrantyUnit)
                  }
                  className="h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value="hari">Hari</option>
                  <option value="bulan">Bulan</option>
                  <option value="tahun">Tahun</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Alamat Bengkel
            </label>
            <input
              type="text"
              value={shopAddress}
              onChange={(e) => setShopAddress(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Catatan Kaki Nota & Syarat Garansi
            </label>
            <textarea
              rows={3}
              value={footerNote}
              onChange={(e) => setFooterNote(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-bold text-slate-900">
              Pengiriman WhatsApp Otomatis
            </h3>
            <label className="flex cursor-pointer items-start gap-3 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={autoSendWhatsApp}
                onChange={(e) => setAutoSendWhatsApp(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span>
                <strong className="block font-semibold text-slate-900">
                  Siapkan kirim WA otomatis
                </strong>
                Langsung tampilkan tombol kirim WhatsApp ke nomor pelanggan
                setelah menyimpan nota atau saat status diubah ke Selesai /
                Diambil.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={autoIncludePdfLink}
                onChange={(e) => setAutoIncludePdfLink(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span>
                <strong className="block font-semibold text-slate-900">
                  Sertakan Link PDF Google Drive otomatis
                </strong>
                Buat file nota PDF dan sisipkan link Google Drive ke dalam pesan
                WhatsApp secara otomatis saat online & Drive terhubung.
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Check className="h-4 w-4" />
                Pengaturan disimpan
              </span>
            )}
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Save className="h-4 w-4" />
              Simpan Pengaturan
            </button>
          </div>
        </form>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900">
            Aplikasi Android (APK) & Mode Offline
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Pasang ServisNota langsung dari Chrome Android sebagai aplikasi
            layar penuh (WebAPK), atau kemas menjadi file <strong>.APK</strong>{' '}
            untuk diinstal manual ke HP kasir dan teknisi. Data tetap tersimpan
            aman di perangkat meski tanpa internet.
          </p>
          <div className="pt-2">
            <PWAInstallButton variant="card" />
          </div>
        </div>
      </div>
    </div>
  );
};
