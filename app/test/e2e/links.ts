import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
// Web pages: the AI may open a link you wrote and no other, and the thread shows what it read.
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
const D = S + "/links", P = D + "/project", SCRIPT = D + "/script.json", LOG = D + "/log.txt";
rmSync(D, { recursive: true, force: true }); mkdirSync(P, { recursive: true });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: D + "/userdata", LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_SCRIPT: SCRIPT, LATHE_CLAUDE_LOG: LOG } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const last = () => JSON.parse(readFileSync(LOG, "utf8").trim().split("\n").at(-1)!) as { web: string; may: boolean };
const reads = async () => (await L("state")).items.filter((i: any) => i.kind === "read").map((i: any) => i.url);
try {
  await w.waitForSelector(".welcome", { timeout: 15000 });
  const send = async (text: string, url: string, page = "", answer = "Done.") => {
    writeFileSync(SCRIPT, JSON.stringify({ [text]: [{ web: { url, text: page } }, { say: answer }] }));
    await L("ask", text);
    await until(w, (s) => s.agent.status === "idle");
  };
  await app.evaluate(({ session }) => {
    session.fromPartition("lathe-reader").protocol.handle("https", (req) => req.url.endsWith("/blocked") ? new Response("Access denied", { status: 403 }) : new Response(
      "<nav>Menu</nav><article>Daily survey https://other.example/</article>", { headers: { "Content-Type": "text/html" } }));
  });
  const draft = w.locator(".composer textarea");
  await draft.fill("Read https://example.org/story");
  await w.click(".compose-tools");
  const openReader = () => app.waitForEvent("window", { predicate: async page => { try { await page.waitForURL("data:**", {timeout: 3000}); return true; } catch { return false; } }, timeout: 5000 });
  const opening = openReader();
  await w.getByText("Read link in browser…").click();
  const reader = await opening;
  await reader.getByText("Add to draft").click({ timeout: 5000 });
  await w.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.value.includes("Daily survey"));
  const imported = await draft.inputValue();
  ok("only the article is quoted, still unsent", imported.includes("> Daily survey") && !imported.includes("Menu") && !(await L("state")).items.length);
  await draft.fill("https://example.org/blocked");
  await w.click(".compose-tools");
  const blocked = openReader();
  await w.getByText("Read link in browser…").click();
  const errorPage = await blocked;
  await errorPage.getByText("Open in browser").waitFor({ timeout: 5000 });
  ok("no import for a blocked page", !await errorPage.getByText("Add to draft").count());
  await errorPage.getByText("Cancel").click();
  ok("cancel preserves the draft", await draft.inputValue() === "https://example.org/blocked");
  await draft.fill("");
  await send("Read (https://example.org/story).", "https://example.org/story", "Young people spend 137 minutes on screens.", "They spend 137 minutes on screens.");
  ok("opens a link you wrote, whatever stands around it", last().may && (await reads()).length === 1);
  ok("the thread shows the page", (await w.locator(".learned .link").innerText()) === "example.org/story");
  await w.locator(".nref", { hasText: "137" }).hover();
  ok("the number names the page as its source", (await w.locator(".source-preview").innerText()).includes("example.org/story"));
  await w.screenshot({ path: `${SHOTS}/links.png` });
  await send(imported.trim(), "https://other.example/");
  ok("links inside an imported quote grant no permission", !last().may);
  await send("And more?", "https://example.org/story?rows=secret");
  ok("not one with something added", !last().may);
  await send("Credentials", "https://secret@example.org/story");
  ok("no credentials added", !last().may);
  await send("Another", "https://evil.example/story");
  ok("nor another site", !last().may);
  await send("A local file", "file:///etc/hosts");
  ok("nor a file", !last().may && (await reads()).length === 1);
  await send("And again", "https://example.org/story/");
  ok("a link from an earlier message still counts", last().may);
  const lookup = async (url: string) => {
    const question = "Look that up " + (url.includes("example.org") ? "again" : "elsewhere");
    writeFileSync(SCRIPT, JSON.stringify({ [question]: [{ search_web: { url } }] }));
    await L("ask", question);
    return (await L("state")).items.filter((i: any) => i.kind === "search").length;
  };
  ok("native search only gets the supplied link", await lookup("https://example.org/story") === 1);
  ok("quoted links cannot trigger search", await lookup("https://other.example/") === 1);
  await L("settings", { ask: "never" }); await send("Go on", "https://other.example/");
  ok("full access opens any", last().may);
} catch (e) { bad++; console.log("FAIL", e); await w.screenshot({ path: `${SHOTS}/links-fail.png` }); }
await app.close(); console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
