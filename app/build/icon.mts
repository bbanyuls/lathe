// Renders build/icon.html to build/icon.png. Needs Playwright: `npm i -D playwright`, then `node build/icon.mts`.
import { createRequire } from "node:module";
import path from "node:path";
const here = import.meta.dirname;
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await p.goto("file://" + path.join(here, "icon.html"));
await p.screenshot({ path: path.join(here, "icon.png"), omitBackground: true });
await b.close();
