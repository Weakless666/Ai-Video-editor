// Renders build/icon.svg → build/icon.png (1024²). electron-builder derives .icns/.ico from it.
// Usage: node scripts/render-icon.cjs   (needs playwright + chromium)
const { chromium } = require("playwright");
const { readFileSync } = require("fs");
const { join } = require("path");
(async () => {
  const svg = readFileSync(join(__dirname, "..", "build", "icon.svg"), "utf8");
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await p.screenshot({ path: join(__dirname, "..", "build", "icon.png"), omitBackground: true });
  await b.close();
})();
