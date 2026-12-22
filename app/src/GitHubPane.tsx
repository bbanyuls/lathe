// The project's versions on the right: what changed, a line about it, and GitHub.
import { useEffect, useRef, useState } from "react";
import type { Change, Repo, State } from "./types";
import { Icon } from "./icons";
import { lathe, plain, toast } from "./ui";

const size = (n: number) => n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} kB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
const WARN = { data: "Data. Left out unless you tick it", secret: "Looks like it holds a password or key", big: "Over 100 MB, which GitHub refuses" };
const ago = (t: number) => { const h = (Date.now() - t) / 36e5; return h < 1 ? "just now" : h < 24 ? `${Math.floor(h)} h` : h < 24 * 7 ? `${Math.floor(h / 24)} d` : new Date(t).toLocaleDateString([], { day: "numeric", month: "short" }); };
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function File({ c, on, set }: { c: Change; on: boolean; set: (on: boolean) => void }) {
  const [diff, setDiff] = useState<string | null>(null);
  const cut = c.path.lastIndexOf("/") + 1;
  const show = async () => setDiff(diff === null ? await lathe.gitDiff(c.path) || "Nothing to compare line by line." : null);
  return <li className={c.warn ?? ""}>
    <div><input type="checkbox" aria-label={`Include ${c.path}`} checked={on} disabled={c.warn === "big"} onChange={(e) => set(e.target.checked)} />
      <button className="g-file" title={c.kind === "changed" ? `${c.path}: see what changed` : c.path} disabled={c.kind !== "changed"} onClick={show}><span className="ell">{c.path.slice(cut)}</span>{cut > 0 && <small className="ell">{c.path.slice(0, cut - 1)}</small>}</button>
      <small className={`g-kind ${c.kind}`}>{c.kind}{c.kind === "new" ? ` · ${size(c.size)}` : ""}</small></div>
    {c.warn && <p>{WARN[c.warn]}</p>}
    {diff !== null && <pre className="g-diff">{diff.trimEnd().split("\n").map((l, i) => <span key={i} className={l[0] === "+" ? "plus" : l[0] === "-" ? "minus" : l.startsWith("@@") ? "at" : ""}>{l.startsWith("@@") ? "⋯" : l || " "}{"\n"}</span>)}</pre>}
  </li>;
}

type Act = (what: string, f: () => Promise<unknown>, said?: string) => Promise<void>;
/** One thing at a time: while one runs, the others wait. */
function Do({ x, id, label, f, said, pri, off }: { x: { busy: string; act: Act }; id: string; label: string; f: () => Promise<unknown>; said?: string; pri?: boolean; off?: boolean }) {
  return <button className={`btn sm ${pri ? "pri" : ""}`} disabled={!!x.busy || off} onClick={() => x.act(id, f, said)}>{x.busy === id && <span className="spin" />}{label}</button>;
}

export function GitHubPane({ s }: { s: State }) {
  const [r, setR] = useState<Repo | null>(null), [busy, setBusy] = useState("");
  const [text, setText] = useState(""), [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [name, setName] = useState(s.project.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "analysis");
  const last = useRef(0);
  const load = async (look: boolean) => { const n = ++last.current; try { const x = await lathe.git(look); if (n === last.current) setR(x); } catch (e) { if (n === last.current) toast(plain(e)); } };
  // What is here first, then what GitHub says. Coming back to the window looks at the files again.
  useEffect(() => { void load(false).then(() => load(true)); const back = () => void load(false); window.addEventListener("focus", back); return () => { last.current = -1e9; window.removeEventListener("focus", back); }; }, []);
  const done = s.items.length + Object.values(s.steps).filter((x) => x.status === "done").length;
  useEffect(() => { if (r) void load(false); }, [done]);
  const act: Act = async (what, f, said) => { setBusy(what); try { await f(); if (said) toast(said); } catch (e) { toast(plain(e)); } await load(false); setBusy(""); };
  const x = { busy, act };

  if (!r) return <div className="gh"><p className="dim">Looking…</p></div>;
  if (!r.git) return <div className="gh"><h2>Git isn’t on this computer</h2><p>Lathe uses it to keep versions of your project.</p><button className="btn sm" onClick={() => lathe.openLink("https://git-scm.com/downloads")}>Get Git</button></div>;
  if (r.inside) return <div className="gh"><h2>Part of another repository</h2><p>This project’s folder is inside <b>{r.inside}</b>, which already keeps its versions. Lathe leaves that one alone.</p></div>;
  if (!r.started) return <div className="gh"><h2>Keep versions of this project</h2>
    <p>Save your work as you go, look back at any version, and put it on GitHub when you want to. Nothing leaves this computer until you publish it.</p>
    <p>Your threads, passwords and installed packages stay out. Data files stay out unless you add them.</p><Do x={x} id="start" label="Start keeping versions" pri f={() => lathe.gitStart()} /></div>;

  const on = (c: Change) => c.warn !== "big" && (ticks[c.path] ?? !c.warn), chosen = r.changes.filter(on);
  const secret = chosen.filter((c) => c.warn === "secret").length;
  return <div className="gh">
    <header>
      {r.name ? <button className="g-repo" title="Open on GitHub" onClick={() => lathe.openLink(`https://github.com/${r.name}`)}><b>{r.name}</b></button> : <b>{r.remote ? "Your own server" : "On this computer"}</b>}
      {r.private !== undefined && <span className={`g-tag ${r.private ? "" : "pub"}`}>{r.private ? <><Icon.lock />Private</> : <><Icon.eye />Public</>}</span>}
      <span className="grow" /><span className="dim">{r.branch ?? "no branch"}</span>
      <button className="icon-btn" title="Look again" disabled={!!busy} onClick={() => act("look", () => load(true))}><Icon.refresh /></button>
    </header>
    {r.remote && <div className="g-sync">
      <span>{r.offline ? "GitHub couldn’t be reached" : r.ahead && r.behind ? `${r.ahead} to send, ${r.behind} new on GitHub` : r.ahead ? `${many(r.ahead, "commit")} to send` : r.behind ? `${many(r.behind, "new commit")} on GitHub` : r.log.length ? "Everything is on GitHub" : "Nothing sent yet"}</span>
      {r.behind > 0 && <Do x={x} id="pull" label="Get them" f={() => lathe.gitPull()} said="Up to date" />}
      {r.ahead > 0 && !r.behind && <Do x={x} id="push" label="Push" pri={!chosen.length} f={() => lathe.gitPush()} said="On GitHub" />}
    </div>}
    <section>
      <h3>Changes {r.changes.length > 0 && <i>{r.changes.length}</i>}</h3>
      {!r.changes.length ? <p className="dim">Nothing changed since the last commit.</p> : <>
        <ul>{r.changes.map((c) => <File key={c.path} c={c} on={on(c)} set={(v) => setTicks({ ...ticks, [c.path]: v })} />)}</ul>
        {r.private === false && <p className="g-note">This repository is public: anyone can read what you push.</p>}
        <div className="g-say"><textarea rows={2} aria-label="What changed" placeholder="What changed?" value={text} onChange={(e) => setText(e.target.value)} />
          <Do x={x} id="commit" pri off={!text.trim() || !chosen.length} label={!chosen.length ? "Commit" : secret ? `Commit ${many(chosen.length, "file")}, with a key` : `Commit ${many(chosen.length, "file")}`} f={async () => { await lathe.gitCommit(chosen.map((c) => c.path), text); setText(""); setTicks({}); }} said="Saved a version" /></div>
      </>}
    </section>
    {!r.remote && r.log.length > 0 && <section><h3>Put it on GitHub</h3>
      {r.gh.status === "missing" ? <><p>This needs GitHub’s command line tool. Install it, then come back.</p><button className="btn sm" onClick={() => lathe.openLink("https://cli.github.com")}>Get GitHub CLI</button></>
        : r.gh.status === "out" ? <><p>Signing in opens a terminal and your browser. Lathe never sees your password.</p><Do x={x} id="login" label="Sign in to GitHub" f={() => lathe.gitHubSignIn()} /></>
        : <><p>A private repository{r.gh.login ? <> in <b>{r.gh.login}</b></> : ""} that only you can open.</p>
          <div className="g-pub"><input aria-label="Name of the repository" value={name} onChange={(e) => setName(e.target.value)} /><Do x={x} id="publish" pri={!r.changes.length} off={!name.trim()} label="Publish privately" f={() => lathe.gitPublish(name.trim())} said="On GitHub, private" /></div></>}
    </section>}
    {r.log.length > 0 && <section><h3>Versions</h3><ol>{r.log.map((c, i) => <li key={c.id}><span title={`${c.id} · ${c.by}`}>{c.text}</span><small>{r.remote && i < r.ahead ? "not sent · " : ""}{ago(c.at)}</small></li>)}</ol></section>}
  </div>;
}
