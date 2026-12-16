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
    // Coba model utama terlebih dahulu, lalu model Flash-Lite jika sedang padat.
    let result: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; error?: { message?: string } } = {};
    let lastError = 'Layanan AI sedang bermasalah.';
    let succeeded = false;
    for (const model of ['gemini-3.8-flash', 'gemini-3.5-flash-lite']) {
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 700 },
        }),
      });
      result = await upstream.json() as typeof result;
      if (upstream.ok) { succeeded = true; break; }
      lastError = result.error?.message || `Gemini mengembalikan HTTP ${upstream.status}.`;
      if (upstream.status !== 429 && upstream.status < 500) break;
    }
    if (!succeeded) return Response.json({ error: lastError }, { status: 502 });
    const raw = result.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
    const parsed = JSON.parse(raw);
    const changes: Record<string, unknown> = {};
    const limits: Record<string, number> = { shopName: 100, shopAddress: 240, shopPhone: 40, footerNote: 180 };
    if (parsed.changes && typeof parsed.changes === 'object' && !Array.isArray(parsed.changes)) {
      for (const [key, value] of Object.entries(parsed.changes as Record<string, unknown>)) {
        if (key in limits && typeof value === 'string') {
          changes[key] = value.trim().slice(0, limits[key]);
        } else if (key === 'defaultWarrantyDays' && typeof value === 'number' && Number.isFinite(value)) {
          changes[key] = Math.max(0, Math.min(3650, Math.round(value)));
        }
      }
    }
    return Response.json({ message: String(parsed.message || 'Baik, saya bantu.'), changes });
  } catch {
    return Response.json({ error: 'Tidak dapat memproses jawaban AI. Coba tulis perintah lebih singkat.' }, { status: 400 });
  }
}
