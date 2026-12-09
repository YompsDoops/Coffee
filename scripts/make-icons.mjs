// Renders public/icons/icon.svg to the three PNGs the app manifest needs, using Playwright's Chromium.
// Run with: node scripts/make-icons.mjs   (only needed when the SVG changes)
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icons/icon.svg', 'utf8');
const local = '/opt/pw-browsers/chromium';
const browser = await chromium.launch(existsSync(local) ? { executablePath: local } : {});

/** scale < 1 shrinks the mark towards the centre; the background is the same espresso-black, so it stays full-bleed. */
async function render(size, scale, out) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:#110f0e}svg{display:block;width:${size}px;height:${size}px;transform:scale(${scale})}</style>${svg}`,
  );
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
}

await render(192, 1, 'public/icons/icon-192.png');
await render(512, 1, 'public/icons/icon-512.png');
// Maskable: Android may crop to a circle of 80% diameter, so keep the mark well inside it.
await render(512, 0.8, 'public/icons/maskable-512.png');
await browser.close();
