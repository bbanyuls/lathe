// The Environment dialog: where this project's Python and R come from, and their packages.
import { useEffect, useMemo, useState } from "react";
import type { EnvConfig, Interpreter, Pkg, State } from "./types";
import { Icon } from "./icons";
import { Dot, home, lathe, toast } from "./ui";

type Lang = "python" | "r";

export function EnvDialog({ s, lang, setLang, close }: { s: State; lang: Lang; setLang: (l: Lang) => void; close: () => void }) {
  return (
    <>
      <div className="shade" onClick={close} />
      <div className="modal env" role="dialog" aria-label="Environment">
        <button className="modal-x" onClick={close} aria-label="Close"><Icon.x /></button>
        <header className="env-head">
          <h2>Environment</h2>
          <div className="seg">
            {(["python", "r"] as Lang[]).map((l) => <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>{l === "r" ? "R" : "Python"}</button>)}
          </div>
        </header>
        <Side key={lang} s={s} lang={lang} />
      </div>
    </>
  );
}

function Side({ s, lang }: { s: State; lang: Lang }) {
  const e = s.workspace.env;
  const k = s.kernels[lang];
  const job = e.job?.lang === lang ? e.job : null;
  const running = e.job?.status === "running";
  const [pkgs, setPkgs] = useState<Pkg[] | { error: string } | null>(null);
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const reload = () => lathe.packages(lang).then(setPkgs);
  // Read the packages again whenever a job finishes or the environment changes.
  useEffect(() => { void reload(); }, [lang, JSON.stringify(e.config[lang]), job?.status === "running" ? "busy" : job?.status ?? "", k.version]);

  const name = lang === "r" ? "R" : "Python";
  const list = Array.isArray(pkgs) ? pkgs : [];
  const shown = list.filter((p) => (all || p.direct || q) && p.name.toLowerCase().includes(q.toLowerCase()));
  const names = q.trim().split(/[\s,]+/).filter(Boolean);
  const exact = names.length === 1 && list.some((p) => p.name.toLowerCase() === names[0].toLowerCase());
  const install = async (n: string[]) => {
    const r = await lathe.install(lang, n);
    if (r.ok) { toast(`Installed ${n.join(", ")}`); setQ(""); } else toast(r.error ?? "Install failed");
  };

  return (
    <div className="env-body">
      <div className="env-now">
        <Dot status={k.status} />
        <div className="env-now-t">
          <b>{name} {k.version || "…"}</b>
          <small className="mono" title={lang === "r" ? e.r.path : e.python.path}>{middle(home(lang === "r" ? e.r.path : e.python.path), 56)}</small>
        </div>
        <span className="grow" />
        <button className="btn sm ghost" onClick={() => { void lathe.restart(lang); toast(`Restarted ${name}`); }}><Icon.rerun />Restart</button>
      </div>

      {k.missing && k.missing.length > 0 && (
        <div className="env-warn">
          <Icon.bolt /><span>This {name} lacks <b>{k.missing.join(", ")}</b>, which Lathe needs to run steps.</span>
          <button className="btn sm pri" disabled={running} onClick={() => install(k.missing!)}>Install {k.missing.length > 1 ? "them" : "it"}</button>
        </div>
      )}

      {lang === "r" && s.kernels.python.parquet && k.status === "idle" && k.parquet === false && (
        <div className="env-warn faster">
          <Icon.bolt /><span>Tables reach R as CSV, which is slow for big data. <b>nanoparquet</b> makes it 5 to 15× faster.</span>
          <button className="btn sm" disabled={running} onClick={() => install(["nanoparquet"])}>Install it</button>
        </div>
      )}

      <Source s={s} lang={lang} busy={running} />

      <section className="pk">
        <div className="pk-head">
          <h3>Packages {Array.isArray(pkgs) && <i>{list.filter((p) => p.direct).length}</i>}</h3>
          <span className="grow" />
          {lang === "python" && <label className="pk-all"><input type="checkbox" checked={all} onChange={(ev) => setAll(ev.target.checked)} />Show dependencies too</label>}
        </div>
        <div className="pk-add">
          <Icon.search />
          <input value={q} placeholder={lang === "r" ? "Search, or name packages to install: ranger glmnet" : "Search, or name packages to install: scikit-learn xgboost"} spellCheck={false}
            onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter" && names.length && !exact && !running) void install(names); }} />
          <button className="btn sm pri" disabled={!names.length || exact || running} onClick={() => install(names)}>Install</button>
        </div>
        {job && <JobLog job={job} />}
        <div className="pk-list">
          {pkgs === null && <div className="pk-empty"><span className="spin" />Reading packages</div>}
          {pkgs && "error" in pkgs && <div className="pk-empty err">{pkgs.error}</div>}
          {Array.isArray(pkgs) && shown.length === 0 && <div className="pk-empty">{q ? (exact ? "Already installed." : `Nothing called “${q}” yet. Press Install to add it.`) : "No packages yet."}</div>}
          {shown.map((p) => (
            <div className="pk-row" key={p.name}>
              <span className="mono pk-n">{p.name}</span>
              {!p.direct && <span className="pk-dep">dependency</span>}
              <span className="grow" />
              <span className="mono dim">{p.version}</span>
              <button className="row-x" title={`Remove ${p.name}`} disabled={running} onClick={async () => { const r = await lathe.uninstall(lang, p.name); toast(r.ok ? `Removed ${p.name}` : r.error ?? "Couldn't remove it"); }}><Icon.x /></button>
            </div>
          ))}
        </div>
        <Shared lang={lang} job={job?.status} />
      </section>
    </div>
  );
}

const size = (n: number) => (n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`);

/** The one copy of each package that projects share, how much it takes, and a way to clear it. */
function Shared({ lang, job }: { lang: Lang; job?: string }) {
  const [n, setN] = useState<number | null>(null);
  const read = () => lathe.cacheSizes().then((c) => setN(c[lang]));
  useEffect(() => { if (job !== "running") void read(); }, [lang, job]);
  if (!n || n < 1e6) return null;
  return <p className="pk-shared">
    <span>Projects share one copy of each package: {size(n)} on this computer, not per project.</span>
    <button className="link-b" title={lang === "r" ? "Projects keep their packages. New ones download theirs again." : "Removes what no environment uses any more (uv cache prune)"}
      onClick={async () => { const r = await lathe.clearCache(lang); toast(r.ok ? (lang === "r" ? "Cleared. Projects keep their packages." : "Removed what nothing uses any more.") : r.error ?? "Couldn't clear it"); void read(); }}>{lang === "r" ? "Clear" : "Clear unused"}</button>
  </p>;
}

/** Where the packages come from: this project's own environment, or one shared with the rest of the computer. */
function Source({ s, lang, busy }: { s: State; lang: Lang; busy: boolean }) {
  const c = s.workspace.env.config;
  const [found, setFound] = useState<Interpreter[] | null>(null);
  useEffect(() => { void lathe.interpreters(lang).then(setFound); }, [lang]);
  const mode = lang === "python" ? c.python.mode : c.r.mode;
  const minor = (v: string) => v.split(".").slice(0, 2).join(".");
  const versions = useMemo(() => [...new Set((found ?? []).map((i) => minor(i.version)))].sort((a, b) => +b.split(".")[1] - +a.split(".")[1]), [found]);
  const [pick, setPick] = useState<string>("");
  const [changing, setChanging] = useState(false);
  const apply = async (choice: EnvConfig["python"] | EnvConfig["r"]) => {
    setChanging(true);
    const r = await lathe.setEnv(lang, choice);
    setChanging(false);
    const lost = Object.values(s.tables).some((t) => t.owner === lang);
    toast(r.error ?? `${lang === "r" ? "R" : "Python"} restarted with the new environment.${lost ? " Rerun the kept steps to get its tables back." : ""}`);
  };
  const disabled = busy || changing;

  if (lang === "python") {
    const uvVersion = c.python.mode === "uv" ? c.python.version : versions[0] ?? "3.13";
    const installed = (found ?? []).filter((i) => i.installed && i.path);
    const sysPath = c.python.mode === "system" ? c.python.path : "";
    return (
      <section className="src">
        <Opt on={mode === "uv"} title="This project's own environment"
          text={<>Made with uv. Packages live in <code>.venv</code>. <code>pyproject.toml</code> and <code>uv.lock</code> record them, so anyone can rebuild it with <code>uv sync</code>.</>}>
          <select value={pick || uvVersion} disabled={disabled} onChange={(ev) => setPick(ev.target.value)}>
            {(versions.length ? versions : ["3.13"]).map((v) => {
              const has = (found ?? []).some((i) => i.installed && minor(i.version) === v);
              return <option key={v} value={v}>Python {v}{has ? "" : " (uv downloads it)"}</option>;
            })}
          </select>
          {(mode !== "uv" || (pick && pick !== uvVersion)) && <button className="btn sm pri" disabled={disabled} onClick={() => apply({ mode: "uv", version: pick || uvVersion })}>{changing ? <><span className="spin" />Setting up</> : mode === "uv" ? "Switch" : "Use it"}</button>}
        </Opt>
        <Opt on={mode === "system"} title="A Python on this computer" text="Shared with everything else that uses it. Quick to start with, harder for someone else to repeat.">
          <select value={sysPath} disabled={disabled} onChange={(ev) => ev.target.value && apply({ mode: "system", path: ev.target.value })}>
            {c.python.mode !== "system" && <option value="">Choose a Python…</option>}
            {sysPath && !installed.some((i) => i.path === sysPath) && <option value={sysPath}>{home(sysPath)}</option>}
            {installed.map((i) => <option key={i.path!} value={i.path!}>{i.version} · {i.source} · {home(i.path!)}</option>)}
          </select>
        </Opt>
      </section>
    );
  }
  const rs = found ?? [];
  return (
    <section className="src">
      <Opt on={mode === "project"} title="This project's own library" tag="per project"
        text={<>Packages go into <code>.lathe/r-library</code>, and <code>r-packages.json</code> records their versions. Other projects aren't affected.</>}>
        {mode !== "project" && <button className="btn sm pri" disabled={disabled} onClick={() => apply({ mode: "project", path: c.r.path })}>Use it</button>}
      </Opt>
      <Opt on={mode === "shared"} title="The shared R library" text="Packages you install are there for every project on this computer.">
        {mode !== "shared" && <button className="btn sm" disabled={disabled} onClick={() => apply({ mode: "shared", path: c.r.path })}>Use it</button>}
      </Opt>
      <div className="src-r">
        <span>R version</span>
        <select value={c.r.path} disabled={disabled || rs.length < 2} onChange={(ev) => apply({ mode: c.r.mode, path: ev.target.value })}>
          {!rs.some((i) => i.path === c.r.path) && <option value={c.r.path}>{home(c.r.path)}</option>}
          {rs.map((i) => <option key={i.path!} value={i.path!}>R {i.version} · {i.source}</option>)}
        </select>
        {rs.length === 1 && <small className="dim">Only one R on this computer. <a href="https://github.com/r-lib/rig" target="_blank" rel="noreferrer">rig</a> installs more side by side.</small>}
      </div>
    </section>
  );
}

function Opt({ on, title, tag, text, children }: { on: boolean; title: string; tag?: string; text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className={`opt ${on ? "on" : ""}`}>
      <span className="radio" aria-hidden />
      <div className="opt-t">
        <b>{title}{tag && <span className="opt-tag">{tag}</span>}</b>
        <small>{text}</small>
      </div>
      <div className="opt-c">{children}</div>
    </div>
  );
}

function JobLog({ job }: { job: NonNullable<State["workspace"]["env"]["job"]> }) {
  const [open, setOpen] = useState(job.status !== "done");
  // A job that worked folds its log away; one that failed keeps it open.
  useEffect(() => { if (job.status === "done") setOpen(false); if (job.status === "failed") setOpen(true); }, [job.status]);
  return (
    <div className={`job ${job.status}`}>
      <button className="job-h" onClick={() => setOpen(!open)}>
        {job.status === "running" ? <span className="spin" /> : job.status === "done" ? <Icon.check /> : <Icon.x />}
        <span className="ell">{job.title}{job.status === "failed" ? ": failed" : job.status === "done" ? ": done" : "…"}</span>
        <span className="grow" /><Icon.chev className={`fold ${open ? "open" : ""}`} />
      </button>
      {job.status === "running" && <div className="bar"><i /></div>}
      {open && <pre className="job-log" ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>{job.log.slice(-80).join("\n") || "Starting…"}</pre>}
    </div>
  );
}

/** A step failed for want of a package: which one, in the name its installer knows. */
const PY_NAMES: Record<string, string> = { sklearn: "scikit-learn", cv2: "opencv-python", PIL: "pillow", yaml: "pyyaml", bs4: "beautifulsoup4", skimage: "scikit-image", dateutil: "python-dateutil" };
export function missingPackage(error: string | null): { lang: Lang; name: string } | null {
  if (!error) return null;
  const py = error.match(/No module named ['"]([A-Za-z0-9_]+)/);
  if (py) return { lang: "python", name: PY_NAMES[py[1]] ?? py[1] };
  const r = error.match(/there is no package called [‘'"]([A-Za-z0-9.]+)[’'"]/);
  if (r) return { lang: "r", name: r[1] };
  return null;
}

/** Shorten a path in the middle, so both the root and the file name stay visible. */
function middle(p: string, n: number) { return p.length <= n ? p : p.slice(0, Math.ceil(n / 2) - 1) + "…" + p.slice(p.length - Math.floor(n / 2)); }

/** Code failed because a package isn't installed: offer to install it into this project's environment and run the code again. */
export function InstallMissing({ error: from, again }: { error: string | null; again: () => Promise<void> }) {
  const m = missingPackage(from);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!m) return null;
  // Homebrew's and macOS's own Python refuse packages: the way on is one that belongs to the project.
  const refused = m.lang === "python" && !!error?.startsWith("This Python is managed");
  const install = async () => {
    setBusy(true); setError(null);
    const own = refused ? await lathe.setEnv("python", { mode: "uv", version: (await lathe.state()).kernels.python.version.split(".").slice(0, 2).join(".") }) : {};
    const r = own.error ? { ok: false, error: own.error } : await lathe.install(m.lang, [m.name]);
    if (!r.ok) setError(r.error ?? "The install failed.");
    else if (refused) await lathe.rebuild(); // a new Python starts empty: run what came before, too
    if (r.ok) await again();
    setBusy(false);
  };
  return (
    <div className="fix">
      <Icon.bolt />
      <span>{refused ? <>This computer's own Python doesn't take packages. The project can have its own, which shares files with your other projects and takes little space.</> : error ?? <><code>{m.name}</code> isn't installed in this project's {m.lang === "r" ? "R" : "Python"}.</>}</span>
      <button className="btn sm pri" disabled={busy} onClick={install}>{busy ? <><span className="spin" />Installing {m.name}</> : refused ? "Give it its own Python" : `Install ${m.name} and run again`}</button>
    </div>
  );
}
