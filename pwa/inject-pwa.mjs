import { readFile, mkdir, copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const base = '/S-File-Transfer/';
const htmlPath = path.join(dist, 'index.html');

let html = await readFile(htmlPath, 'utf8');
if (!html.includes('</head>')) {
  throw new Error('Production dist/index.html has no closing </head> tag.');
}

// Add PWA metadata to the build output only; never edit the source index.html.
const pwaHead = `\n    <link rel="manifest" href="${base}manifest.webmanifest">\n    <meta name="theme-color" content="#0969da">\n    <meta name="mobile-web-app-capable" content="yes">\n    <meta name="apple-mobile-web-app-capable" content="yes">\n    <meta name="apple-mobile-web-app-status-bar-style" content="default">\n    <link rel="apple-touch-icon" href="${base}pwa-icons/icon-192.png">\n    <script defer src="${base}pwa-install.js"></script>\n`;
if (!html.includes('manifest.webmanifest')) {
  html = html.replace('</head>', `${pwaHead}</head>`);
}
await writeFile(htmlPath, html, 'utf8');

const iconDir = path.join(dist, 'pwa-icons');
await mkdir(iconDir, { recursive: true });
const files = [
  ['manifest.webmanifest', 'manifest.webmanifest'],
  ['sw.js', 'sw.js'],
  ['pwa-install.js', 'pwa-install.js'],
  ['icons/icon-192.png', 'pwa-icons/icon-192.png'],
  ['icons/icon-512.png', 'pwa-icons/icon-512.png'],
  ['icons/icon-512-maskable.png', 'pwa-icons/icon-512-maskable.png'],
];
for (const [source, target] of files) {
  const targetPath = path.join(dist, target);
  await mkdir(path.dirname(targetPath), { recursive: true });
  await copyFile(path.join(root, 'pwa', source), targetPath);
}
console.log('PWA overlay injected into dist/ successfully. Source project files were not modified.');
