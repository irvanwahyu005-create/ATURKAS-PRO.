# ATURKAS PRO — Paket Proyek Terpadu

Paket ini menggabungkan proyek AturKas dan ServisNota yang sebelumnya tersimpan.

## Modul yang sudah ada di source
- Nota servis: pelanggan, perangkat, keluhan/diagnosis, item jasa dan sparepart, DP/pembayaran, status servis, garansi, dan cetak nota.
- Jadwal servis dan pengingat.
- Inventaris/stok sparepart.
- Buku kas: ringkasan, transaksi pemasukan/pengeluaran, alokasi dan simulasi, tutup buku.
- Hutang/piutang.
- Penyimpanan lokal/offline.
- Modul backup/sinkronisasi Google Drive.
- PWA dan source Android (Kotlin/Jetpack Compose), termasuk workflow GitHub Actions untuk membangun APK.

## Catatan penting
- Ini **paket source code**, bukan APK siap instal.
- Asisten AI yang dapat mengubah aplikasi melalui percakapan **belum dibuat/diaktifkan**.
- Google Drive memerlukan konfigurasi OAuth/Google Cloud. Tidak otomatis aktif hanya dengan mengekstrak ZIP.
- Data offline disimpan lokal. Sinkronisasi lintas perangkat perlu diuji setelah konfigurasi Drive.
- Build belum berhasil diverifikasi di lingkungan ini karena pemasangan dependensi npm mengalami timeout. Jangan anggap APK sudah berhasil dibuat.

## Menjalankan versi web
1. Ekstrak ZIP.
2. Pasang Node.js yang kompatibel dengan Vite 8.
3. Jalankan `npm install`.
4. Jalankan `npm run dev` untuk pengujian.
5. Jalankan `npm run build` untuk membuat versi produksi.

## Membuat APK
Source Android tersedia di folder `android/`, workflow build tersedia di `.github/workflows/`.
1. Unggah isi proyek ke repositori GitHub.
2. Buka tab **Actions**.
3. Jalankan workflow build Android.
4. Unduh artifact APK setelah workflow sukses.

## Pengujian sebelum dipakai
Uji simpan/edit/hapus nota, stok, transaksi kas, backup, restore, dan sinkronisasi menggunakan data percobaan. Buat backup terpisah sebelum memindahkan data lama.
