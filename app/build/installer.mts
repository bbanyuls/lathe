// Run node build/installer.mts after changing installer.html.
// electron-builder combines these two sizes into one Retina TIFF.
import { unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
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
  // Native NSIS wizard artwork, in the same logical sizes as its dialog resources.
  for (const [name, width, height] of [["Sidebar", 164, 314], ["Header", 150, 57]] as const) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(new URL("installer.html#" + name.toLowerCase(), import.meta.url).href);
    const file = fileURLToPath(new URL("installer" + name + ".bmp", import.meta.url));
    const png = file + ".png";
    await page.screenshot({ path: png });
    try { execFileSync("sips", ["-s", "format", "bmp", png, "--out", file]); }
    finally { unlinkSync(png); }
  }
} finally { await browser.close(); }
