import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const OUT_ZIP = path.join(ROOT, 'public', 'AturKas-Android-Workflow.zip');

// Copy PWA icon as fallback mipmap PNGs for Android < 26
const srcIcon192 = path.join(ROOT, 'public', 'pwa-192x192.png');
if (fs.existsSync(srcIcon192)) {
  const mipmapDir = path.join(
    ROOT,
    'android',
    'app',
    'src',
    'main',
    'res',
    'mipmap-xxxhdpi'
  );
  fs.mkdirSync(mipmapDir, { recursive: true });
  fs.copyFileSync(srcIcon192, path.join(mipmapDir, 'ic_launcher.png'));
  fs.copyFileSync(srcIcon192, path.join(mipmapDir, 'ic_launcher_round.png'));
}

// Write concise README-ANDROID.md inside android/
const readmeAndroid = `# AturKas Android (Kotlin & Jetpack Compose Material 3)

Paket proyek native Android untuk **AturKas** beserta workflow otomatis **GitHub Actions**:

- \`android/\` — Source code Kotlin + Jetpack Compose Material 3 (Ringkasan, Buku Kas, Alokasi & Simulasi 12 Bulan, Mode Gelap, Ekspor/Impor JSON & CSV).
- \`.github/workflows/build-android-apk.yml\` — Workflow GitHub Actions untuk menghasilkan \`AturKas-Android.apk\`.
- \`.github/workflows/deploy-web-pwa.yml\` — Workflow GitHub Actions untuk deploy Web PWA ke GitHub Pages.

## Cara Build APK Otomatis di GitHub
1. Unggah isi ZIP ini (bersama source web jika ingin sekaligus Web PWA) ke repositori GitHub branch \`main\`.
2. Buka tab **Actions** → pilih **Build AturKas Android APK** → klik **Run workflow** (atau otomatis berjalan saat ada push).
3. Setelah selesai, unduh artifact **AturKas-Android-APK** yang berisi \`AturKas-Android.apk\`.
`;
fs.writeFileSync(path.join(ROOT, 'android', 'README-ANDROID.md'), readmeAndroid, 'utf8');

// CRC32 table for standard ZIP writer (no external deps)
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, baseRel) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.posix.join(baseRel, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.gradle' || entry.name === 'build') continue;
      results.push(...collectFiles(abs, rel));
    } else if (entry.isFile()) {
      results.push({ abs, rel });
    }
  }
  return results;
}

const filesToPack = [
  ...collectFiles(path.join(ROOT, 'android'), 'android'),
  ...collectFiles(path.join(ROOT, '.github'), '.github'),
];

const localChunks = [];
const centralChunks = [];
let offset = 0;

for (const item of filesToPack) {
  const data = fs.readFileSync(item.abs);
  const compressed = zlib.deflateRawSync(data);
  const crc = crc32(data);
  const nameBuf = Buffer.from(item.rel, 'utf8');

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0x0800, 6);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt16LE(0, 10);
  localHeader.writeUInt16LE(0x5421, 12);
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(data.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28);

  localChunks.push(localHeader, nameBuf, compressed);

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(0x0800, 8);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt16LE(0, 12);
  centralHeader.writeUInt16LE(0x5421, 14);
  centralHeader.writeUInt32LE(crc, 16);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(data.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt16LE(0, 30);
  centralHeader.writeUInt16LE(0, 32);
  centralHeader.writeUInt16LE(0, 34);
  centralHeader.writeUInt16LE(0, 36);
  centralHeader.writeUInt32LE(0, 38);
  centralHeader.writeUInt32LE(offset, 42);

  centralChunks.push(centralHeader, nameBuf);
  offset += localHeader.length + nameBuf.length + compressed.length;
}

const centralDirSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(0, 4);
eocd.writeUInt16LE(0, 6);
eocd.writeUInt16LE(filesToPack.length, 8);
eocd.writeUInt16LE(filesToPack.length, 10);
eocd.writeUInt32LE(centralDirSize, 12);
eocd.writeUInt32LE(offset, 16);
eocd.writeUInt16LE(0, 20);

fs.writeFileSync(OUT_ZIP, Buffer.concat([...localChunks, ...centralChunks, eocd]));
console.log(
  `Created ${path.relative(ROOT, OUT_ZIP)} (${filesToPack.length} files, ${Math.round(
    fs.statSync(OUT_ZIP).size / 1024
  )} KB)`
);
