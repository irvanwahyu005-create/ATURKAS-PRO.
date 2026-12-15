import fs from 'node:fs';
import path from 'node:path';

const resRoot = path.resolve('android/app/src/main/res');
const icon512 = path.resolve('public/pwa-512x512.png');
const icon192 = path.resolve('public/pwa-192x192.png');
const iconMask = path.resolve('public/pwa-maskable-512x512.png');

if (!fs.existsSync(resRoot)) {
  console.log('Folder android/app/src/main/res belum ada, dilewati.');
  process.exit(0);
}

const mipmapFolders = [
  { dir: 'mipmap-mdpi', src: icon192 },
  { dir: 'mipmap-hdpi', src: icon192 },
  { dir: 'mipmap-xhdpi', src: icon192 },
  { dir: 'mipmap-xxhdpi', src: icon512 },
  { dir: 'mipmap-xxxhdpi', src: icon512 },
];

for (const { dir, src } of mipmapFolders) {
  const targetDir = path.join(resRoot, dir);
  if (!fs.existsSync(targetDir)) continue;
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher_round.png'));
  }
  if (fs.existsSync(iconMask)) {
    fs.copyFileSync(iconMask, path.join(targetDir, 'ic_launcher_foreground.png'));
  }
}

const bgFile = path.join(resRoot, 'values', 'ic_launcher_background.xml');
if (fs.existsSync(bgFile)) {
  fs.writeFileSync(
    bgFile,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1D4ED8</color>\n</resources>\n`,
    'utf8'
  );
}

console.log('Ikon & warna latar ServisNota berhasil disalin ke proyek Android Capacitor.');
