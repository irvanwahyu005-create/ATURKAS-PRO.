import React, { useState } from 'react';
import type { ShopSettings } from '../types/receipt';
import { getFirebaseIdToken } from '../lib/googleAuth';

type Props = {
  settings: ShopSettings;
  onApply: (settings: ShopSettings) => Promise<void>;
};

type Reply = {
  message: string;
  changes?: Partial<Pick<ShopSettings, 'shopName' | 'shopAddress' | 'shopPhone' | 'footerNote' | 'defaultWarrantyDays'>>;
};

export const AIAssistant: React.FC<Props> = ({ settings, onApply }) => {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState('');
  const [proposal, setProposal] = useState<Reply['changes']>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ask = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError('');
    setProposal(undefined);
    setReply('');
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Silakan login dengan akun Google pemilik terlebih dahulu.');
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          message: prompt.trim(),
          settings: {
            shopName: settings.shopName,
            shopAddress: settings.shopAddress,
            shopPhone: settings.shopPhone,
            footerNote: settings.footerNote,
            defaultWarrantyDays: settings.defaultWarrantyDays,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Asisten AI belum siap.');
      const result = data as Reply;
      setReply(result.message || 'Tidak ada jawaban.');
      if (result.changes && Object.keys(result.changes).length) {
        setProposal(result.changes);
      }
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi asisten AI.');
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!proposal) return;
    setBusy(true);
    try {
      const next = { ...settings, ...proposal };
      if (typeof proposal.defaultWarrantyDays === 'number') {
        next.defaultWarrantyValue = proposal.defaultWarrantyDays;
        next.defaultWarrantyUnit = 'hari';
      }
      await onApply(next);
      setReply((old) => old + '\n\nPerubahan sudah diterapkan dan disimpan.');
      setProposal(undefined);
    } catch {
      setError('Perubahan gagal disimpan. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="no-print fixed bottom-20 right-4 z-50 md:bottom-6">
      {open ? (
        <section className="w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <header className="flex items-center justify-between bg-blue-700 px-4 py-3 text-white">
            <div><strong>Asisten AI ATURKAS PRO</strong><p className="text-xs text-blue-100">Asisten pengembang aplikasi ATURKAS PRO</p></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Tutup asisten" className="rounded-lg px-2 py-1 text-xl">×</button>
          </header>
          <div className="max-h-64 space-y-3 overflow-y-auto p-4 text-sm">
            <p className="rounded-xl bg-slate-100 p-3 text-slate-700 dark:bg-slate-800 dark:text-slate-200">Saya bisa membantu merancang fitur, memahami modul, menganalisis error, menyusun perbaikan kode, dan mengembangkan ATURKAS PRO. Perubahan kode harus melalui GitHub dan persetujuan Anda. Contoh: “Bagaimana memperbaiki sinkronisasi Google Drive?” atau “Rancang fitur laporan laba rugi”.</p>
            {reply && <p className="whitespace-pre-wrap rounded-xl bg-blue-50 p-3 text-slate-800 dark:bg-blue-950 dark:text-blue-100">{reply}</p>}
            {proposal && <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-slate-800"><strong>Perubahan yang diusulkan:</strong><pre className="mt-2 whitespace-pre-wrap text-xs">{JSON.stringify(proposal, null, 2)}</pre><button type="button" disabled={busy} onClick={apply} className="mt-3 w-full rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-50">Setujui & Terapkan</button></div>}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="flex gap-2 border-t border-slate-200 p-3 dark:border-slate-700">
            <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Tulis perintah untuk AI..." className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-800" />
            <button disabled={busy || !prompt.trim()} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? '...' : 'Kirim'}</button>
          </form>
        </section>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full bg-blue-700 px-4 py-3 font-semibold text-white shadow-lg"><span aria-hidden="true">✦</span> Asisten AI</button>
      )}
    </div>
  );
};
