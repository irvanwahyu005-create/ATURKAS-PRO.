# AturKas Android (Kotlin & Jetpack Compose Material 3)

Paket proyek native Android untuk **AturKas** beserta workflow otomatis **GitHub Actions**:

- `android/` — Source code Kotlin + Jetpack Compose Material 3 (Ringkasan, Buku Kas, Alokasi & Simulasi 12 Bulan, Mode Gelap, Ekspor/Impor JSON & CSV).
- `.github/workflows/build-android-apk.yml` — Workflow GitHub Actions untuk menghasilkan `AturKas-Android.apk`.
- `.github/workflows/deploy-web-pwa.yml` — Workflow GitHub Actions untuk deploy Web PWA ke GitHub Pages.

## Cara Build APK Otomatis di GitHub
1. Unggah isi ZIP ini (bersama source web jika ingin sekaligus Web PWA) ke repositori GitHub branch `main`.
2. Buka tab **Actions** → pilih **Build AturKas Android APK** → klik **Run workflow** (atau otomatis berjalan saat ada push).
3. Setelah selesai, unduh artifact **AturKas-Android-APK** yang berisi `AturKas-Android.apk`.
