import { useEffect, useState } from "react";
import type { DbKind, DbTable, Figure, NewConnection, Settings, State } from "./types";
import { ACCENTS, CODE_FONTS, PLOT_COLORS, THEMES, plotTheme, type Theme } from "./theme";
import { Icon } from "./icons";
import { LEVELS } from "./Permissions";
import { printTheme } from "./Results";
import type { Pane } from "./Panel";
import type { Page } from "./Sidebar";
import { IS_MAC, Kbd, MODELS, CodexOptions, Seg, Toggle, addFiles, fileUrl, home, lathe, num, toast } from "./ui";
import { sqlName } from "./sqlName";
import { ClaudeRow, useClaude } from "./Setup";
import { Usage } from "./Usage";
import { About } from "./Updates";

function Modal({ title, close, className = "", children }: { title: string; close: () => void; className?: string; children: React.ReactNode }) {
  return (
    <>
      <div className="shade" onClick={close} />
      <div className={`modal ${className}`} role="dialog" aria-label={title}>
        <button className="modal-x" onClick={close} aria-label="Close"><Icon.x /></button>
        {children}
      </div>
    </>
  );
}

/* ---------------- settings ---------------- */

export type SettingsSection = "appearance" | "plots" | "ai" | "usage" | "privacy" | "shortcuts" | "about";

const sections: [SettingsSection, string, React.ReactNode, string, string][] = [
  ["appearance", "Appearance", <Icon.palette />, "Appearance and themes", "font size density dark light accent code text"],
  ["plots", "Plots", <Icon.plot />, "Plot colours and grid", "chart colors palette style figures"],
  ["ai", "AI", <Icon.sparkle />, "AI and model", "sign in account permissions approval ask before running code"],
  ["usage", "Usage", <Icon.bolt />, "Usage and your plan", "tokens cost limits subscription"],
  ["privacy", "Privacy", <Icon.shield />, "What the AI can see", "sample 20 rows sharing data column names databases"],
  ["shortcuts", "Shortcuts", <Icon.command />, "Keyboard shortcuts", "hotkeys commands"],
  ["about", "About", <Icon.refresh />, "Version and updates", "download install release"],
];

/** Settings, in place of the thread: the sidebar stays, so you can go straight back to any thread. */
export function SettingsPage({ s, section, setSection, close, systemDark }: { s: State; section: SettingsSection; setSection: (x: SettingsSection) => void; close: () => void; systemDark: boolean }) {
  const set = (patch: Partial<Settings>) => lathe.settings(patch);
  const st = s.settings;
  const [query, search] = useState("");
  const matches = sections.filter(([id, label, , title, keywords]) =>
    query.toLowerCase().trim().split(/\s+/).every(word => `${id} ${label} ${title} ${keywords}`.toLowerCase().includes(word)));
  const current = matches.some(([id]) => id === section) ? section : matches[0]?.[0];
  const choose = (id: SettingsSection) => { setSection(id); search(""); };
  const darkNow = st.appearance === "dark" || (st.appearance === "system" && systemDark);
  return (
    <main className="settings" aria-label="Settings">
      <button className="modal-x" onClick={close} title="Close settings  Esc" aria-label="Close settings"><Icon.x /></button>
      <nav className="s-nav">
        <input type="search" aria-label="Search settings" placeholder="Search settings" value={query} onChange={e => search(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Escape" && query) { e.preventDefault(); e.stopPropagation(); search(""); }
            if (e.key === "Enter" && current) choose(current);
          }} />
        {matches.map(([k, label, icon]) => <button key={k} className={current === k ? "on" : ""} onClick={() => choose(k)}>{icon}{label}</button>)}
      </nav>
      <div className="s-body" key={current}>
        {!current && <p role="status">No matching settings. Try “privacy” or “tokens”.</p>}
        {current === "appearance" && (
          <>
            <h2>Appearance</h2>
            <div className="s-row"><div className="rt"><b>Mode</b><small>System follows your Mac, light by day and dark by night</small></div>
              <Seg value={st.appearance} set={(v) => set({ appearance: v })} options={[["system", "System"], ["light", <><Icon.sun />Light</>], ["dark", <><Icon.moon />Dark</>]] as const} />
            </div>
            <div className="s-group">Dark theme</div>
            <div className="themes">{Object.entries(THEMES).filter(([, t]) => t.mode === "dark").map(([k, t]) => (
              <ThemeCard key={k} t={t} on={st.darkTheme === k} active={darkNow && st.darkTheme === k} pick={() => set({ darkTheme: k, ...(!darkNow ? { appearance: "dark" } : {}) })} accent={st.accent} />
            ))}</div>
            <div className="s-group">Light theme</div>
            <div className="themes">{Object.entries(THEMES).filter(([, t]) => t.mode === "light").map(([k, t]) => (
              <ThemeCard key={k} t={t} on={st.lightTheme === k} active={!darkNow && st.lightTheme === k} pick={() => set({ lightTheme: k, ...(darkNow ? { appearance: "light" } : {}) })} accent={st.accent} />
            ))}</div>
            <div className="s-row"><div className="rt"><b>Accent</b><small>Buttons, focus, links and selection</small></div>
              <div className="swatches">
                <button className={`sw theme ${st.accent === "theme" ? "on" : ""}`} onClick={() => set({ accent: "theme" })} title="The theme's own">A</button>
                {Object.entries(ACCENTS).map(([k, a]) => (
                  <button key={k} className={`sw ${st.accent === k ? "on" : ""}`} title={a.name} style={{ background: darkNow ? a.dark : a.light }} onClick={() => set({ accent: k })} />
                ))}
              </div>
            </div>
            <div className="s-row"><div className="rt"><b>Text size</b></div>
              <Seg value={st.fontSize} set={(v) => set({ fontSize: v })} options={[[12, "Small"], [13, "Default"], [14, "Large"], [15, "Larger"]] as const} />
            </div>
            <div className="s-row"><div className="rt"><b>Density</b><small>How much fits in the sidebar and the thread</small></div>
              <Seg value={st.density} set={(v) => set({ density: v })} options={[["compact", "Compact"], ["cozy", "Comfortable"]] as const} />
            </div>
            <div className="s-row"><div className="rt"><b>Code font</b></div>
              <Seg value={st.codeFont} set={(v) => set({ codeFont: v })} options={Object.entries(CODE_FONTS).map(([k, f]) => [k, <span style={{ fontFamily: f.css }}>{f.name}</span>] as const)} />
            </div>
          </>
        )}
        {current === "plots" && (
          <>
            <h2>Plots</h2>
            <p className="lead">How R and Python draw from now on. Run a step again to redraw its figure.</p>
            <PlotSample s={s} systemDark={systemDark} />
            <div className="models plot-colors">{(Object.keys(PLOT_COLORS) as Settings["plotColors"][]).map((id) => { const p = PLOT_COLORS[id]; return (
              <button key={id} className={st.plotColors === id ? "on" : ""} aria-pressed={st.plotColors === id} onClick={() => set({ plotColors: id })}>
                <span className="chips">{p[darkNow && st.plotStyle === "theme" ? "dark" : "light"].slice(0, 6).map((c) => <i key={c} style={{ background: c }} />)}</span>
                <b>{p.name}</b><small>{p.about}</small></button>); })}</div>
            <div className="s-row"><div className="rt"><b>Background</b><small>White is for pasting into documents</small></div>
              <Seg value={st.plotStyle} set={(v) => set({ plotStyle: v })} options={[["theme", "Match theme"], ["white", "White paper"]] as const} />
            </div>
            <div className="s-row"><div className="rt"><b>Grid lines</b></div><Toggle on={st.plotGrid} set={(v) => set({ plotGrid: v })} label="Grid lines" /></div>
          </>
        )}
        {current === "ai" && (
          <>
            <h2>AI</h2>
            <p className="lead">Choose Claude Code or Codex. Both use your own sign-in on this computer.</p>
            <ClaudeStatus account={s.agent.account} />
            <div className="models levels">{MODELS.map(([id, name, sub]) => (
              <button key={id} className={st.model === id ? "on" : ""} onClick={() => set({ model: id })}><b>{name}</b><small>{sub}</small>{st.model === id && <Icon.check />}</button>
            ))}</div>
            <div className="prov"><span className="mono-b">G</span><div className="rt"><b>Codex</b><small>Sign in with ChatGPT or run codex login.</small></div>
              <select aria-label="Codex model" value={st.model.startsWith("codex") ? st.model : ""} onChange={(e) => set({ model: e.target.value })}>
                <option disabled value="">Choose model…</option>
                <CodexOptions model={st.model} />
              </select></div>
            <div className="prov soon"><span className="mono-b">O</span><div className="rt"><b>Ollama</b><small>Free and offline · not in this version yet</small></div></div>
            <h3>What the AI may do</h3>
            <div className="models levels">{LEVELS.map(([id, name, sub]) => (
              <button key={id} className={st.ask === id ? "on" : ""} aria-pressed={st.ask === id} onClick={() => set({ ask: id })}><b>{name}</b><small>{sub}</small>{st.ask === id && <Icon.check />}</button>
            ))}</div>
            <div className="s-row"><div className="rt"><b>Tell me when it’s done</b><small>A notification when an answer is ready or a step waits for you, if you are in another app</small></div><Toggle on={st.notify} set={(v) => set({ notify: v })} label="Tell me when it’s done" /></div>
            <p className="lead">Lathe decides what matters by reading the code. It doesn't fence it in: code that hides what it does could get past.</p>
          </>
        )}
        {current === "usage" && <Usage s={s} />}
        {current === "privacy" && (
          <>
            <h2>What the AI can see</h2>
            <p className="lead">Your code runs on this computer. The AI reads what you allow here, plus printed output and plots.</p>
            <div className="s-row"><div className="rt"><b>Column names and types</b><small>Always, so it writes code that runs</small></div><Toggle on set={() => {}} label="Column names" /></div>
            <div className="s-row"><div className="rt"><b>Summaries and sample rows</b><small>Counts, ranges and common values of the files a question is about, and 20 rows of a table it looks at</small></div><Toggle on={st.shareRows} set={(v) => set({ shareRows: v })} label="Sample rows" /></div>
            <div className="s-row"><div className="rt"><b>Whole tables</b><small>Lathe sends summaries unless you print the data in a step</small></div><Toggle on={false} set={() => {}} label="Whole tables" /></div>
            <div className="s-row"><div className="rt"><b>Web pages</b><small>The AI can open links you send in this thread. Full access also lets it choose other pages.</small></div></div>
            <div className="s-row"><div className="rt"><b>Databases</b><small>Attached read-only. Passwords are encrypted with the macOS Keychain</small></div><Icon.shield className="dim" /></div>
          </>
        )}
        {current === "about" && <About s={s} />}
        {current === "shortcuts" && (
          <>
            <h2>Shortcuts</h2>
            <div className="keys">{SHORTCUTS.map(([k, what]) => <div className="key-row" key={what}><span>{what}</span><Kbd k={k} /></div>)}</div>
          </>
        )}
      </div>
    </main>
  );
}

function ClaudeStatus({ account }: { account: string }) {
  const c = useClaude(), ready = c?.installed && c.signedIn;
  return <>
    <div className="prov on">
      <span className="mono-b">C</span>
      <div className="rt"><b>Claude</b><small>{!c ? "Checking Claude Code…" : !c.installed ? "Claude Code isn’t installed" : !c.signedIn ? "Not signed in" : `Through Claude Code · ${c.plan ? `your ${c.plan[0].toUpperCase() + c.plan.slice(1)} plan` : account || "signed in"}`}</small></div>
      {ready && <span className="state good"><Icon.check />Connected</span>}
    </div>
    {c && !ready && <section className="setup"><ClaudeRow c={c} /></section>}
  </>;
}

/** What the next plot will look like, drawn with the colours R and Python are given. */
function PlotSample({ s, systemDark }: { s: State; systemDark: boolean }) {
  const t = plotTheme(s.settings, systemDark), up = [[14, 30, 22, 46], [24, 38, 40, 58], [34, 52, 49, 70]];
  return <svg className="plot-sample" viewBox="0 0 420 130" role="img" aria-label="A sample plot in these colours" style={{ background: t.bg }}>
    {[25, 50, 75, 100].map((y) => <path key={y} d={`M24 ${y}H404`} stroke={t.grid} />)}
    <path d="M24 12V112H404" fill="none" stroke={t.line} />
    {up.map((row, g) => row.map((h, i) => <rect key={`${g}${i}`} x={36 + i * 46 + g * 11} y={112 - h * 1.2} width="9.5" height={h * 1.2} fill={t.cycle[g]} />))}
    {[0, 1, 2, 3].map((g) => <path key={g} fill="none" stroke={t.cycle[g]} strokeWidth="2" d={`M232 ${96 - g * 10}C270 ${90 - g * 22} 300 ${100 - g * 10} 330 ${74 - g * 14}S380 ${70 - g * 18} 398 ${62 - g * 14}`} />)}
  </svg>;
}

export const SHORTCUTS: [string, string][] = [
  ["⌘ K", "Commands and search"], ["⌘ N", "New thread"], ["⌘ ⇧ N", "New project"], ["⌘ O", "Open a project folder"],
  ["⌘ B", "Show or hide the sidebar"], ["⌘ J", "Show or hide the side panel"], ["⌘ 1", "Plots"], ["⌘ 2", "Table"], ["⌘ 3", "Data"], ["⌘ 4", "Models"], ["⌘ 5", "Quarto script"], ["⌘ 6", "LaTeX paper"],
  ["⌘ ⇧ E", "Choose reasoning effort"], ["Ctrl ⇧ ,", "Decrease effort"], ["Ctrl ⇧ .", "Increase effort"],
  ["⌘ L", "Focus the composer"], ["⌘ ,", "Settings"], ["⌘ ⇧ D", "Connect a database"], ["⌘ ⇧ L", "Switch light and dark"],
  ["↵", "Run the proposed step"], ["E", "Edit the proposed step"], ["S", "Skip the proposed step"], ["Esc", "Stop the AI or close"],
];

function ThemeCard({ t, on, active, pick, accent }: { t: Theme; on: boolean; active: boolean; pick: () => void; accent: string }) {
  const a = ACCENTS[accent]?.[t.mode] ?? t.accent;
  return (
    <button className={`theme-c ${on ? "on" : ""}`} onClick={pick} aria-pressed={on}>
      <span className="tp" style={{ background: t.bg, borderColor: t.line }}>
        <span className="tp-side" style={{ background: t.side, borderColor: t.line }}>
          <i style={{ background: t.raised2 }} /><i style={{ background: t.line2 }} /><i style={{ background: t.line2 }} />
        </span>
        <span className="tp-main" style={{ background: t.surface }}>
          <span className="tp-card" style={{ background: t.raised, borderColor: t.line }}>
            <i style={{ background: t.r, width: 10 }} /><i style={{ background: t.text2, width: 34 }} />
          </span>
          <span className="tp-code" style={{ background: t.code, borderColor: t.line }}>
            <i style={{ background: t.kw, width: 14 }} /><i style={{ background: t.st, width: 22 }} /><i style={{ background: t.fn, width: 12 }} />
          </span>
          <span className="tp-btn" style={{ background: a }} />
        </span>
      </span>
      <span className="tn">{t.name}{active && <small>in use</small>}</span>
    </button>
  );
}

/* ---------------- databases ---------------- */

const KINDS: { kind: DbKind; name: string; file: boolean; port?: string; ext?: string }[] = [
  { kind: "duckdb", name: "DuckDB", file: true, ext: ".duckdb" },
  { kind: "sqlite", name: "SQLite", file: true, ext: ".sqlite or .db" },
  { kind: "postgres", name: "PostgreSQL", file: false, port: "5432" },
  { kind: "mysql", name: "MySQL", file: false, port: "3306" },
];

/** postgresql://user:pass@host:5432/db or mysql://… into fields. Anything else is left alone. */
function parseUrl(text: string): Partial<NewConnection> | null {
  const m = text.trim().match(/^(postgres(?:ql)?|mysql):\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^:/?#]*)(?::(\d+))?(?:\/([^?#]*))?/i);
  if (!m) return null;
  const d = (x?: string) => (x ? decodeURIComponent(x) : "");
  return { kind: m[1].toLowerCase().startsWith("postgres") ? "postgres" : "mysql", user: d(m[2]), password: d(m[3]), host: d(m[4]), port: m[5] ?? "", database: d(m[6]) };
}
function buildUrl(c: NewConnection) {
  if (!c.host && !c.database && !c.user) return "";
  const scheme = c.kind === "postgres" ? "postgresql" : "mysql";
  return `${scheme}://${c.user ? encodeURIComponent(c.user) + (c.password ? ":•••" : "") + "@" : ""}${c.host || "localhost"}${c.port ? ":" + c.port : ""}/${c.database ?? ""}`;
}

type Test = { state: "idle" | "testing" | "ok" | "failed"; error?: string; tables?: DbTable[] };

export function AddDatabase({ s, close }: { s: State; close: () => void }) {
  const [c, setC] = useState<NewConnection>({ name: "", kind: "duckdb" });
  const [url, setUrl] = useState("");
  const [test, setTest] = useState<Test>({ state: "idle" });
  const [suggested, setSuggested] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const kind = KINDS.find((k) => k.kind === c.kind)!;
  const ready = kind.file ? !!c.path : !!c.database;
  const sqlAs = sqlName(c.name || suggested || "name");

  // Any change to where the database is makes the last test out of date.
  const change = (patch: Partial<NewConnection>) => { const next = { ...c, ...patch }; setC(next); setTest({ state: "idle" }); if (!kind.file) setUrl(buildUrl(next)); };
  const where = `${c.kind}|${c.path}|${c.host}|${c.port}|${c.database}|${c.user}`;
  useEffect(() => { const t = setTimeout(() => lathe.dbName({ ...c, name: "" }).then(setSuggested), 150); return () => clearTimeout(t); }, [where]);

  const run = async (input = c) => {
    setTest({ state: "testing" });
    const r = await lathe.testDb(input);
    setTest(r.ok ? { state: "ok", tables: r.tables ?? [] } : { state: "failed", error: r.error });
    return r.ok;
  };
  // A file is local, so check it as soon as it's chosen.
  const pickPath = (path: string) => { const next = { ...c, path, kind: /\.(sqlite3?|db)$/i.test(path) ? "sqlite" as const : /\.(duckdb|ddb)$/i.test(path) ? "duckdb" as const : c.kind }; setC(next); void run(next); };
  const connect = async () => {
    setBusy(true);
    const r = await lathe.addDb(c);
    setBusy(false);
    if (r.error) setTest({ state: "failed", error: r.error });
    else { toast(`Connected ${sqlAs}. Every thread can query it.`); close(); }
  };
  const field = (k: keyof NewConnection, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field"><span>{label}</span><input value={(c[k] as string) ?? ""} onChange={(e) => change({ [k]: e.target.value })} spellCheck={false} autoComplete="off" {...props} /></label>
  );
  const fileName = c.path?.split("/").pop();
  const folder = c.path ? home(c.path.slice(0, c.path.lastIndexOf("/"))) : "";

  return (
    <Modal title="Connect a database" close={close} className="add-db">
      <header className="db-head">
        <h2>Connect a database</h2>
        <p className="lead">Every thread in <b>{s.project.name}</b> can query it with SQL. Lathe only reads from it.</p>
      </header>

      <div className="seg db-kinds" role="tablist">
        {KINDS.map((k) => (
          <button key={k.kind} role="tab" aria-selected={c.kind === k.kind} className={c.kind === k.kind ? "on" : ""}
            onClick={() => { setC({ name: c.name, kind: k.kind, port: k.port, path: k.file && kind.file ? c.path : undefined }); setUrl(""); setTest({ state: "idle" }); }}>
            {k.file ? <Icon.dbfile /> : <Icon.server />}{k.name}
          </button>
        ))}
      </div>

      <div className="db-body">
        {kind.file ? (
          <div className={`drop-zone ${over ? "over" : ""} ${c.path ? "has" : ""}`}
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); const f = e.dataTransfer.files[0]; if (f) pickPath(lathe.pathFor(f)); }}>
            {c.path ? (
              <>
                <span className="dz-icon"><Icon.dbfile /></span>
                <span className="dz-t"><b className="mono">{fileName}</b><small>{folder}</small></span>
                <button className="btn sm" onClick={async () => { const p = await lathe.pickDbFile(); if (p) pickPath(p); }}>Change…</button>
              </>
            ) : (
              <>
                <span className="dz-icon"><Icon.upload /></span>
                <span className="dz-t"><b>Drop a {kind.ext} file here</b><small>It stays where it is. Lathe opens it read-only.</small></span>
                <button className="btn sm" onClick={async () => { const p = await lathe.pickDbFile(); if (p) pickPath(p); }}>Choose file…</button>
              </>
            )}
          </div>
        ) : (
          <>
            <label className="field url"><span>Connection URL <em>paste one, or fill in below</em></span>
              <div className="with-icon"><Icon.link /><input value={url} onBlur={() => { if (c.password && url) setUrl(buildUrl(c)); }} placeholder={`${c.kind === "postgres" ? "postgresql" : "mysql"}://user@host:${kind.port}/database`} spellCheck={false} autoComplete="off"
                onChange={(e) => { setUrl(e.target.value); const p = parseUrl(e.target.value); if (p) { setC({ ...c, ...p, password: p.password || c.password, port: p.port || KINDS.find((k) => k.kind === p.kind)!.port }); setTest({ state: "idle" }); } }} /></div>
            </label>
            <div className="grid-3">
              <div className="span-2">{field("host", "Host", { placeholder: "localhost" })}</div>{field("port", "Port", { placeholder: kind.port })}
              <div className="span-3">{field("database", "Database", { placeholder: "analytics" })}</div>
              <div className="span-2">{field("user", "User", { placeholder: "analyst" })}</div>{field("password", "Password", { type: "password" })}
            </div>
          </>
        )}

        <div className="db-name">
          <label htmlFor="db-name">Name in SQL</label>
          <input id="db-name" className="mono" value={c.name} placeholder={suggested || "name"} spellCheck={false} onChange={(e) => setC({ ...c, name: e.target.value })} />
          <span className="dim">Query it as <code>{sqlAs}.<i>table</i></code></span>
        </div>

        <TestResult t={test} name={sqlAs} />
      </div>

      <footer className="db-foot">
        <span className="db-note"><Icon.lock />{kind.file ? "Opened read-only. Nothing is copied." : "Read-only. The password is kept in your Mac's Keychain."}</span>
        <span className="grow" />
        {!kind.file && <button className="btn" onClick={() => run()} disabled={!ready || test.state === "testing"}>{test.state === "testing" ? <><span className="spin" />Testing</> : "Test"}</button>}
        <button className="btn pri" onClick={connect} disabled={!ready || busy || test.state === "testing" || test.state === "failed"}>{busy ? <><span className="spin" />Connecting</> : "Connect"}</button>
      </footer>
    </Modal>
  );
}

function TestResult({ t, name }: { t: Test; name: string }) {
  if (t.state === "idle") return null;
  if (t.state === "testing") return <div className="db-test testing"><span className="spin" />Looking inside…</div>;
  if (t.state === "failed") return <div className="db-test failed"><Icon.x /><span>{t.error}</span></div>;
  const tables = t.tables ?? [];
  const schemas = new Set(tables.map((x) => x.schema)).size;
  return (
    <div className="db-test ok">
      <div className="dt-h"><Icon.check /><b>It works.</b><span className="dim">{tables.length} {tables.length === 1 ? "table" : "tables"}{schemas > 1 ? ` in ${schemas} schemas` : ""}</span></div>
      {tables.length > 0 && (
        <div className="dt-list">
          {tables.slice(0, 8).map((x) => (
            <div key={x.schema + x.name} className="dt-row">
              <Icon.table /><span className="mono ell">{name}.{x.schema === "main" ? "" : x.schema + "."}{x.name}</span>
              <span className="dim">{x.columns.length} col{x.rows != null ? ` · ${num(x.rows)} rows` : ""}</span>
            </div>
          ))}
          {tables.length > 8 && <div className="dt-row dim">and {tables.length - 8} more</div>}
        </div>
      )}
    </div>
  );
}

/* ---------------- projects ---------------- */

export function NewProject({ close }: { close: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = async () => { const r = await lathe.newProject(name); if (r.error) setError(r.error); else close(); };
  return (
    <Modal title="New project" close={close} className="new-proj">
      <h2>New project</h2>
      <p className="lead">A project is a folder for one piece of work: its data, its databases and its threads.</p>
      <label className="field"><span>Name</span><input autoFocus value={name} placeholder="Housing prices 2026" onChange={(e) => { setName(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === "Enter") void create(); }} /></label>
      <p className="hint">Saved in <code>~/Documents/Lathe/{name.trim() || "…"}</code>. Add data files or connect a database next.</p>
      {error && <p className="form-err">{error}</p>}
      <div className="foot"><button className="btn ghost" onClick={() => { close(); void lathe.openProject(); }}>Use an existing folder…</button><span className="grow" /><button className="btn pri" onClick={create} disabled={!name.trim()}>Create</button></div>
    </Modal>
  );
}

export function Lightbox({ src, close }: { src: string; close: () => void }) {
  return <div className="lightbox" onClick={close}><img src={src} alt="" /></div>;
}

/* ---------------- palette ---------------- */

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export type PaletteActions = {
  message: (thread: string, at: number, text: string) => void;
  template: (text: string) => void;
  openFigure: (f: Figure) => void;
  thread: () => void;
  switchProject: () => void;
  mode: (m: "ai" | "sql" | "r" | "python") => void; open: (p: Pane) => void; openNotebook: () => void;
  settings: (x?: SettingsSection) => void; addDb: () => void; newProject: () => void; openDb: (conn: string, schema: string, table: string) => void; openTable: (n: string) => void;
  find: () => void; toggleSide: () => void; toggleResults: () => void; flipMode: () => void; env: (l: "python" | "r") => void; show: (p: Page) => void;
};

export function Palette({ s, close, a, projectsOnly }: { projectsOnly: boolean; s: State; close: () => void; a: PaletteActions }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  type Cmd = { saved?: string; stay?: boolean; keywords?: string; plot?: Figure; detail?: string; group: string; text: string; sub?: string; key?: string; run: () => void };
  const ws = s.workspace;
  const [figures, setFigures] = useState<Figure[]>([]);
  useEffect(() => {
    if (projectsOnly) return;
    let active = true;
    void lathe.figures().then((rows) => { if (active) setFigures(rows); });
    return () => { active = false; };
  }, [projectsOnly, s.project.dir]);
  const [messages, setMessages] = useState<(Awaited<ReturnType<typeof lathe.messages>>[number] & { body: string; key: string })[]>([]);
  const messagesOnly = /^messages:/i.test(q);
  const templatesOnly = q.trim().toLowerCase() === "templates";
  const searching = !projectsOnly && !templatesOnly && q.trim().length >= 2;
  useEffect(() => {
    if (!searching) return;
    let active = true;
    void lathe.messages().then(rows => { if (active) setMessages(rows.map(m => {
      const body = m.text.replace(/\s+/g, " ").trim();
      return { ...m, body, key: normalize(body) };
    })); });
    return () => { active = false; };
  }, [searching, s.project.dir]);
  const starters = [
    ["Check data quality", "Check what each row represents, missing values, duplicate keys and unusual ranges. Quantify each issue before suggesting any changes."],
    ["Compare groups", "Compare groups on the main outcome. Show group sizes, differences and uncertainty. Check whether a few observations drive the result."],
    ["Explore a trend", "Plot the main measure over time. Check for gaps and seasonality, and show how the trend changes with the starting date."],
  ];
  const recent = ws.recent.filter(r => r.dir !== s.project.dir);
  const projects: Cmd[] = [
    ...recent.map((r, i) => ({
      group: "Recent projects", text: r.name, sub: home(r.dir),
      detail: [i === 0 && "Previous", `${r.threads ?? 0} thread${r.threads === 1 ? "" : "s"}`].filter(Boolean).join(" · "),
      run: () => lathe.openProject(r.dir),
    })),
    { group: "Projects", text: "New project…", key: "⌘ ⇧ N", run: a.newProject },
    { group: "Projects", text: "Open a folder…", key: "⌘ O", run: () => lathe.openProject() },
  ];
  const all: Cmd[] = projectsOnly ? [
    ...projects,
    { group: "Current project", text: s.project.name, sub: home(s.project.dir), detail: "Open", run: () => {} },
    { group: "Current project", text: IS_MAC ? "Show in Finder" : "Show in folder", run: () => lathe.reveal(s.project.dir) },
  ] : [
    { group: "Write", text: "Ask the AI", key: "⌘ L", run: () => a.mode("ai") },
    { group: "Write", text: "Analysis templates…", sub: "Draft a question", stay: true, run: () => { setQ("templates"); setSel(0); document.querySelector<HTMLInputElement>(".palette input")?.focus(); } },
    { group: "Write", text: "Run SQL yourself", run: () => a.mode("sql") },
    { group: "Write", text: "Run R yourself", run: () => a.mode("r") },
    { group: "Write", text: "Run Python yourself", run: () => a.mode("python") },
    { group: "Write", text: "Write a note", sub: "Markdown", run: () => { a.thread(); void lathe.addNote(); } },
    { group: "Write", text: "Open the scratchpad", sub: "try code without adding a step", key: "⌘ ⇧ J", run: () => a.open({ kind: "scratch" }) },
    { group: "Write", text: "Article", sub: "the project’s own page, article.md", run: () => a.show("article") },
    { group: "View", text: "Dashboard", sub: "Pinned charts", run: () => a.show("dashboard") },
    { group: "View", text: "GitHub", sub: "versions of this project: commit, push, publish", run: () => a.open({ kind: "github" }) },
    { group: "View", text: "Project notes", sub: "definitions and units shared across threads", run: () => a.open({ kind: "projectNotes" }) },
    { group: "View", text: "Step map", sub: "which steps build on which", run: () => a.open({ kind: "map" }) },
    ...(q.trim() ? figures.map((f) => ({ group: "Plots", plot: f, text: f.title, sub: `Step ${f.n}`, run: () => a.openFigure(f) })) : []),
    { group: "Threads", text: "Search all messages", sub: "This project", stay: true, run: () => { setQ("messages: "); setSel(0); document.querySelector<HTMLInputElement>(".palette input")?.focus(); } },
    { group: "Threads", text: "Find in this thread", key: "⌘ F", run: a.find },
    { group: "Threads", text: "Project overview", sub: "every thread, model and table", key: "⌘ ⇧ H", run: () => a.show("home") },
    { group: "Threads", text: "New thread", key: "⌘ N", run: () => lathe.newThread() },
    { group: "Threads", text: "Open a notebook…", sub: "Rmd, Quarto, Jupyter, Markdown", run: a.openNotebook },
    ...ws.threads.filter((t) => t.id !== ws.active).map((t) => ({ group: "Threads", text: t.title, sub: `${t.steps} step${t.steps === 1 ? "" : "s"}`, run: () => lathe.openThread(t.id) })),
    ...(q.trim() ? s.project.files.map((f) => ({ group: "Files", text: f.name, run: () => a.open({ kind: "table", view: { kind: "file", name: f.name } }) })) : []),
    ...Object.values(s.tables).map((t) => ({ group: "Tables", text: t.name, sub: `${num(t.rows)} × ${t.cols}`, run: () => a.openTable(t.name) })),
    ...ws.connections.flatMap((c) => c.tables.map((t) => ({ group: "Databases", text: `${c.name}.${t.schema === "main" ? "" : t.schema + "."}${t.name}`, sub: t.rows != null ? `${num(t.rows)} rows` : `${t.columns.length} columns`, run: () => a.openDb(c.id, t.schema, t.name) }))),
    { group: "Data", text: "Add data files…", run: () => addFiles() },
    { group: "Data", text: "Connect a database…", key: "⌘ ⇧ D", run: a.addDb },
    { group: "Export", text: "See this thread as a report", sub: "PDF, web page, LaTeX, Quarto", run: () => a.open({ kind: "report", form: "report" }) },
    { group: "Export", text: "Make a Quarto script from this thread", run: () => a.open({ kind: "report", form: "script" }) },
    { group: "Export", text: "Write this thread up as a paper", sub: "LaTeX and PDF", run: () => { a.open({ kind: "report", form: "pdf" }); void lathe.buildPaper(printTheme(s)); } },
    { group: "Export", text: "Rerun everything from scratch", sub: "fresh R and Python", run: () => { a.open({ kind: "report", form: "script" }); void lathe.check(); } },
    { group: "Projects", text: "Switch project…", key: "⌘ ⇧ P", run: a.switchProject },
    ...projects,
    { group: "View", text: "Switch light and dark", key: "⌘ ⇧ L", run: a.flipMode },
    ...Object.entries(THEMES).map(([k, t]) => ({ group: "View", text: `Theme: ${t.name}`, sub: t.mode, run: () => lathe.settings(t.mode === "dark" ? { darkTheme: k, appearance: "dark" } : { lightTheme: k, appearance: "light" }) })),
    { group: "View", text: "Show or hide the sidebar", key: "⌘ B", run: a.toggleSide },
    { group: "View", text: "Show or hide results", key: "⌘ J", run: a.toggleResults },
    { group: "Environment", text: "Python packages and version", sub: "uv", run: () => a.env("python") },
    { group: "Environment", text: "R packages and version", run: () => a.env("r") },
    { group: "Environment", text: "Install a package…", run: () => a.env("python") },
    { group: "Sessions", text: "Restart R", run: () => lathe.restart("r") },
    { group: "Sessions", text: "Restart Python", run: () => lathe.restart("python") },
    ...sections.map(([id, label, , text, keywords]) => ({
      group: "Settings", text, keywords: label + " " + keywords, key: id === "appearance" ? "⌘ ," : undefined, run: () => a.settings(id),
    })),
    ...ws.templates.map(text => ({ group: "Project templates", saved: text, text, sub: "Use draft", run: () => a.template(text) })),
    ...starters.map(([text, prompt]) => ({ group: "Analysis templates", text, sub: "Use draft", run: () => a.template(prompt) })),
    ...LEVELS.filter(([id]) => id !== s.settings.ask).map(([id, name]) => ({ group: "What the AI may do", text: name, run: () => lathe.settings({ ask: id }) })),
  ];
  const words = normalize(projectsOnly ? q : q.replace(/^messages:/i, "")).split(/\s+/).filter(Boolean);
  const shown: Cmd[] = !projectsOnly && messagesOnly ? [] : all.filter((c) => {
    if (!projectsOnly && templatesOnly) return c.group.endsWith("templates");
    const label = normalize(`${c.text} ${c.group} ${c.keywords ?? ""} ${c.group === "Plots" ? "" : c.sub ?? ""}`);
    return words.every((w) => label.includes(w));
  }).slice(0, 60);
  if (searching) {
    const titles = new Map(ws.threads.map(t => [t.id, t.title]));
    for (const m of messages) {
      if (shown.length >= 60) break;
      const { body, key } = m;
      if (!titles.has(m.thread) || !words.every(word => key.includes(word))) continue;
      const start = !words.length ? 0 : Math.max(0, words.reduce((first, word) => Math.min(first, key.indexOf(word)), key.length) - 24);
      shown.push({ group: "Messages", text: (start ? "…" : "") + body.slice(start, start + 140),
        sub: `${m.kind === "you" ? "You" : m.kind === "say" ? "Answer" : "Note"} · ${titles.get(m.thread)}`,
        run: () => a.message(m.thread, m.at, m.text) });
    }
  }
  const preview = shown[sel]?.plot;
  const go = (c?: Cmd) => { if (c) { if (!c.stay) close(); c.run(); } };
  let last = "";
  return (
    <>
      <div className="shade clear" onClick={close} />
      <div className={projectsOnly ? "palette switcher" : "palette"} role="dialog" aria-label={projectsOnly ? "Switch project" : "Commands"}>
        <div className="p-in"><Icon.search /><input autoFocus value={q} placeholder={projectsOnly ? "Switch project by name or folder…" : "Search messages, templates, plots and commands…"} onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(Math.max(0, shown.length - 1), x + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
            if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); go(shown[sel]); }
          }} /></div>
        <div className={shown.some((c) => c.plot) ? "plist with-plots" : "plist"}>
          {shown.map((c, i) => {
            const head = c.group !== last ? <div className="pg">{c.group}</div> : null;
            last = c.group;
            return <div key={c.group + c.text + i}>{head}<button className={`prow ${i === sel ? "on" : ""}`} ref={i === sel ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined} onMouseMove={() => setSel(i)} onClick={() => go(c)}>
              {projectsOnly && c.sub ? <>
                <Icon.folder /><span className="switch-path" title={c.sub}><b>{c.text}</b><small>{c.sub}</small></span>
                <span className="ps">{c.detail}</span>
              </> : <><span className="pt">{c.text}</span>{c.sub && <span className="ps">{c.sub}</span>}</>}<span className="grow" />{c.key && <Kbd k={c.key} />}
            </button>{c.saved && <button className="icon-b remove-template" title="Remove template" aria-label={`Remove template: ${c.saved}`} onClick={() => { setSel(0); void lathe.template(c.saved!, false); }}><Icon.x /></button>}</div>;
          })}
          {shown.length === 0 && <div className="pg">{projectsOnly ? "No matching projects" : "Nothing matches"}</div>}
        </div>
        {preview && <button className="search-preview" onClick={() => go(shown[sel])}>
          <img key={preview.key} src={fileUrl(preview.file)} alt={preview.title} />
          <span className="ell">{preview.thread === ws.active ? "This thread" : `Thread · ${preview.from}`}</span>
          <Kbd k="↵" /> Open plot
        </button>}
      </div>
    </>
  );
}
