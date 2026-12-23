// Several threads at once: what the sidebar says each one needs, where a step waits for you, and the card beside the thread.
import { APP, ELECTRON, FIX, S, SHOTS, MOD, _electron, until } from "../lib.ts";
import { existsSync, mkdirSync, rmSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/needs-you", U = S + "/ud-needs-you";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
await until(w, (s) => s.kernels.python.status === "idle");
await L("settings", { appearance: "light", ask: "risky" });
const box = w.locator(".composer textarea"), ask = async (...lines: object[]) => { await box.fill(lines.map((l) => JSON.stringify(l)).join("\n")); await box.press("Enter"); };
const py = (title: string, code: string) => ({ run_python: { title, code } }), here = async () => (await L("state")).workspace.active;
const fresh = async () => { await L("newThread"); await until(w, (s) => s.items.length === 0 && s.kernels.python.status === "idle"); };
const group = (name: string) => w.locator(`.inbox[aria-label="${name}"]`);

// One thread answers while you are in another.
const home = await here(); await L("renameThread", home, "Home");
await ask(py("Make a table", "d = pd.DataFrame({'x': [1, 2, 3]})\nd"), { say: "Three rows." }); await until(w, (s) => s.agent.status === "idle" && s.items.length > 2);
ok("nothing to list while only this thread is in use", await w.locator(".inbox").count() === 0);
await fresh(); const slow = await here(); await L("renameThread", slow, "Slow one");
await ask(py("Wait a little", "import time\ntime.sleep(4)\nprint(1)"), { say: "**All** done, it is 1." });
await w.waitForFunction(() => /^Working\s*[2-9]s$/.test(document.querySelector<HTMLElement>(".at-work")?.innerText ?? ""), null, { timeout: 4000 }).catch(() => {});
ok("while it works, a label over the message box counts the seconds", await w.locator(".at-work").evaluate((e: Element) => { const r = e.getBoundingClientRect(), c = document.querySelector(".composer")!.getBoundingClientRect(); return Math.abs(r.left + r.right - c.left - c.right) < 3 && r.bottom <= c.top && c.top - r.bottom < 40 && /Working\s*[2-9]s/.test((e as HTMLElement).innerText); }));
await L("openThread", home); await group("Working").getByText("Wait a little").waitFor({ timeout: 4000 }).catch(() => {});
ok("a thread at work elsewhere is listed with the step it is running", (await group("Working").innerText()).includes("Wait a little"));
await group("Needs you").waitFor({ timeout: 20000 });
ok("once it answers it needs you, and the row shows the answer in plain text", (await group("Needs you").innerText()).includes("All done, it is 1.") && await group("Working").count() === 0);
for (let i = 0; i < 4; i++) { await fresh(); await L("addNote"); await L("renameThread", await here(), `Other ${i}`); } await L("openThread", home); await w.waitForTimeout(300);
ok("the answer stays there after its R and Python were stopped to save memory", !(await L("state")).workspace.threads.find((t: any) => t.id === slow).live && (await group("Needs you").innerText()).includes("All done, it is 1.") && await w.locator(".in-i").evaluateAll((b: Element[]) => b.every((x) => x.scrollWidth <= x.clientWidth)));
ok("it is listed once", await w.locator(".side .ell", { hasText: "Slow one" }).count() === 1);
await group("Needs you").locator("button").click(); await until(w, (s) => s.workspace.threads.find((t: any) => t.title === "Slow one").id === s.workspace.active); await w.waitForTimeout(200);
ok("opening it is reading it", await here() === slow && await w.locator(".inbox").count() === 0 && await w.locator(".thread-i.on", { hasText: "Slow one" }).count() === 1);

// A step that waits.
await fresh(); const save = await here(); await L("renameThread", save, "Saving");
await ask(py("Save a file", "open('out.txt', 'w').write('x')\n" + Array.from({ length: 80 }, (_, i) => `x${i} = ${i}`).join("\n")), { say: "Saved." }); await w.waitForSelector(".next");
const boxes = await w.evaluate(() => { const r = (q: string) => document.querySelector(q)!.getBoundingClientRect(); return { next: r(".next"), composer: r(".composer"), inThread: !!document.querySelector(".scroll .next") }; });
ok("a step that waits sits right above the message box, not in the thread", !boxes.inThread && boxes.composer.top - boxes.next.bottom >= 0 && boxes.composer.top - boxes.next.bottom < 14);
await w.locator(".next .more").click(); await w.setViewportSize({ width: 1000, height: 640 }); await w.waitForTimeout(300);
ok("with long code its buttons stay in view", await w.locator(".next .btns").evaluate((e: Element) => { const r = e.getBoundingClientRect(), n = e.closest(".next")!.getBoundingClientRect(); return n.top >= 44 && r.bottom <= n.bottom + 1 && r.bottom < innerHeight; }));
await w.screenshot({ path: SHOTS + "/needs-1-long.png" }); await w.setViewportSize({ width: 1440, height: 900 });
await L("openThread", home); await group("Needs you").waitFor();
ok("from another thread, its row says which step wants a yes", (await group("Needs you").innerText()).includes("Save a file") && !existsSync(P + "/out.txt"));

// The card.
await L("rebuild"); await until(w, (s) => Object.keys(s.tables).length === 1); // its Python was stopped above
await w.waitForSelector(".glance .low");
const card = await w.locator(".glance").innerText();
ok("the card counts what the thread has and what is left of the plan", /Tables\s*1/.test(card) && /Steps\s*1/.test(card) && /66% left/.test(card) && /9% left/.test(card));
const lined = () => w.evaluate(() => { const c = document.querySelector(".composer")!.getBoundingClientRect(), t = document.querySelector(".col")!.getBoundingClientRect(), g = document.querySelector(".glance")?.getBoundingClientRect(); return Math.abs((c.left + c.right) - (t.left + t.right)) < 3 && (!g || c.right < g.left); });
ok("the thread and the message box stay in line beside it", await lined());
await w.screenshot({ path: SHOTS + "/needs-2-card.png" });
await w.click(".glance-b"); ok("one click puts it away", await w.locator(".glance").count() === 0 && await lined()); await w.click(".glance-b");
await w.locator(".glance button", { hasText: "Tables" }).click(); await w.waitForSelector(".results"); ok("a row opens what it counts, and the card makes room", await w.locator(".glance").count() === 0);
await w.keyboard.press(`${MOD}+j`); await w.setViewportSize({ width: 1000, height: 700 }); await w.waitForTimeout(200);
ok("a narrow window starts without it", await w.locator(".glance").count() === 0); await w.click(".glance-b"); ok("and shows it when asked", await w.locator(".glance").count() === 1);
await w.setViewportSize({ width: 1440, height: 900 }); await w.waitForTimeout(200);

// Settings leave the threads in view.
await w.keyboard.press(`${MOD}+,`); await w.waitForSelector(".settings"); await w.waitForTimeout(200); await w.screenshot({ path: SHOTS + "/needs-3-settings.png" });
ok("settings take the thread's place, beside the sidebar", await w.locator(".shade").count() === 0 && await group("Needs you").isVisible());
await group("Needs you").locator("button").click(); await w.waitForSelector(".next");
ok("choosing a thread leaves them", await w.locator(".settings").count() === 0 && await here() === save);
await w.keyboard.press(`${MOD}+,`); await w.waitForSelector(".settings"); await w.keyboard.press("Escape"); await w.waitForSelector(".next");
ok("Escape goes back without stopping the AI", (await L("state")).agent.status === "working");
await w.waitForTimeout(500); await w.locator(".next .btn.pri").click(); await until(w, (s) => s.agent.status === "idle"); ok("and it runs when you say so", existsSync(P + "/out.txt") && await w.locator(".next").count() === 0);
await app.close(); console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
