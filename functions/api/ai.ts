interface Env { GEMINI_API_KEY?: string; }
export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  if (!env.GEMINI_API_KEY) {
    return Response.json({ error: 'Kunci AI belum dipasang di Cloudflare Pages. Tambahkan GEMINI_API_KEY pada Settings > Environment variables.' }, { status: 503 });
  }
  try {
    const body = await request.json() as { message?: string; settings?: Record<string, unknown> };
    const message = String(body.message || '').trim().slice(0, 1500);
    if (!message) return Response.json({ error: 'Perintah masih kosong.' }, { status: 400 });
    const prompt = [
      'Anda adalah Asisten ATURKAS PRO berbahasa Indonesia.',
      'Bantu pengguna memahami aplikasi dan mengubah pengaturan identitas toko/nota.',
      'Keluarkan HANYA JSON valid dengan bentuk: {"message":"jawaban singkat","changes":{}}.',
      'Perubahan yang diizinkan hanya shopName, shopAddress, shopPhone, footerNote, defaultWarrantyDays.',
      'Masukkan hanya field yang memang diminta pengguna. defaultWarrantyDays harus angka 0 sampai 3650.',
      'Jangan mengubah nilai lain, jangan membuat transaksi atau nota palsu, jangan mengaku sudah menyimpan.',
      'Jika pengguna meminta tindakan di luar daftar yang diizinkan, jelaskan batasannya di message dan changes harus kosong.',
      'Pengguna harus menyetujui perubahan di aplikasi sebelum perubahan disimpan.',
      'Pengaturan saat ini: ' + JSON.stringify(body.settings || {}),
      'Perintah pengguna: ' + message,
    ].join('\n');
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(env.GEMINI_API_KEY), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 700 },
      }),
    });
    const result = await upstream.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; error?: { message?: string } };
    if (!upstream.ok) return Response.json({ error: result.error?.message || 'Layanan AI sedang bermasalah.' }, { status: 502 });
    const raw = result.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
    const parsed = JSON.parse(raw);
    const allowed = ['shopName', 'shopAddress', 'shopPhone', 'footerNote', 'defaultWarrantyDays'];
    const changes: Record<string, unknown> = {};
    if (parsed.changes && typeof parsed.changes === 'object') {
      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(parsed.changes, key)) changes[key] = parsed.changes[key];
      }
    }
    if (typeof changes.defaultWarrantyDays === 'number') changes.defaultWarrantyDays = Math.max(0, Math.min(3650, Math.round(changes.defaultWarrantyDays)));
    return Response.json({ message: String(parsed.message || 'Baik, saya bantu.'), changes });
  } catch {
    return Response.json({ error: 'Tidak dapat memproses jawaban AI. Coba tulis perintah lebih singkat.' }, { status: 400 });
  }
}
