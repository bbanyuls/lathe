// Run node build/installer.mts after changing installer.html.
// electron-builder combines these two sizes into one Retina TIFF.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const scale of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: scale });
    await page.goto(new URL("installer.html", import.meta.url).href);
    await page.evaluate(() => document.fonts.ready);
    const file = scale === 1 ? "background.png" : "background@2x.png";
    await page.screenshot({ path: fileURLToPath(new URL(file, import.meta.url)) });
  }
} finally { await browser.close(); }
