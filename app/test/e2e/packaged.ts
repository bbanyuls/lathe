import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron } from "../lib.ts";
// A bare PATH, like an app opened from the Finder gets.
const app = await _electron.launch({ executablePath: PACKAGED, env: { HOME: process.env.HOME!, SHELL: "/bin/zsh", PATH: "/usr/bin:/bin:/usr/sbin:/sbin", LATHE_PROJECT: S + "/lathe-v2", LATHE_USER_DATA: S + "/lathe-userdata" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
try {
  await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 30000 });
  console.log("ok   kernels found from the Finder-style PATH:", await w.locator(".side .kernel").allInnerTexts());
  const env = await app.evaluate(({ app }: any) => ({ claude: process.env.LATHE_CLAUDE, packaged: app.isPackaged }));
  console.log("ok   claude:", env.claude, "packaged:", env.packaged);
  await w.click("text=Rerun the kept steps").catch(() => {});
  await w.waitForTimeout(3000);
  await w.screenshot({ path: SHOTS + "/p0.png" });
} finally { await app.close(); }
