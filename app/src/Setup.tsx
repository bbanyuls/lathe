// What Lathe needs from this computer, shown only while something is missing: Claude Code, signed in, and Python.
import { isCodex } from "./providers";
import { useEffect, useState } from "react";
import type { ClaudeState, State } from "./types";
import { Icon } from "./icons";
import { IS_WIN, lathe, plain, toast } from "./ui";

const INSTALL = IS_WIN ? "irm https://claude.ai/install.ps1 | iex" : "curl -fsSL https://claude.ai/install.sh | bash";

/** Checked again whenever you come back to the window, so finishing in the terminal is enough. */
export function useClaude(): ClaudeState | null {
  const [c, set] = useState<ClaudeState | null>(null);
  useEffect(() => {
    let last = 0;
    const look = () => { const n = ++last; void lathe.claude().then((x) => { if (n === last) set(x); }); };
    look(); window.addEventListener("focus", look);
    return () => { last = -1; window.removeEventListener("focus", look); };
  }, []);
  return c;
}

export function ClaudeRow({ c }: { c: ClaudeState }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { await navigator.clipboard.writeText(INSTALL); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  if (!c.installed) return <div className="setup-row"><div className="rt"><b>Install Claude Code</b><small>Lathe uses it to answer you, with your own account. Paste this in {IS_WIN ? "PowerShell" : "Terminal"}, then come back.</small>
    <div className="setup-cmd"><code>{INSTALL}</code><button onClick={copy}>{copied ? <><Icon.check />Copied</> : "Copy"}</button></div></div>
    <button className="btn sm ghost" onClick={() => lathe.openLink("https://claude.com/claude-code")}>Read the guide</button></div>;
  if (!c.signedIn) return <div className="setup-row"><div className="rt"><b>Sign in to Claude</b><small>Claude Code is installed. Signing in opens a terminal and your browser. Lathe never sees your password. Anthropic asks apps like this one to use an API key.</small></div>
    <button className="btn sm pri" onClick={() => lathe.signIn().catch((e) => toast(plain(e)))}>Sign in</button></div>;
  return null;
}

/** `only`: just Claude, for under a failed answer. */
export function Setup({ s, only, showEnv }: { s: State; only?: boolean; showEnv?: () => void }) {
  const c = useClaude(), py = s.kernels.python, r = s.kernels.r;
  const claude = !isCodex(s.settings.model) && c && !(c.installed && c.signedIn), python = !only && !!py.problem;
  const [pending, setPending] = useState<"python" | "r" | null>(null);
  const optionalR = !only && !!r.problem;
  if (!claude && !python && !optionalR) return null;
  const setup = async (lang: "python" | "r") => {
    setPending(lang);
    try {
      const { error } = await lathe.setupRuntime(lang);
      if (error) toast(error);
    } catch (e) { toast(plain(e)); }
    finally { setPending(null); }
  };
  const button = (lang: "python" | "r", label: string) =>
    <button className="btn sm pri" disabled={!!pending || s.workspace.env.job?.status === "running"} onClick={() => setup(lang)}>
      {pending === lang ? "Installing…" : label}
    </button>;
  return <section className="setup" aria-label="Finish setting up">
    <h2>{only ? "Claude isn’t ready" : "Finish setting up"}</h2>
    {claude && <ClaudeRow c={c} />}
    {python && <div className="setup-row"><div className="rt"><b>Install Python for this project</b>
      <small>Downloads uv if needed, then sets up Python and the packages for data and SQL in this folder.</small></div>
      <button className="btn sm ghost" onClick={showEnv}>Environment</button>{button("python", "Set up Python")}</div>}
    {optionalR && <div className="setup-row"><div className="rt"><b>R (optional)</b>
      <small>{r.missing?.includes("jsonlite") ? "Install jsonlite in this project to run R steps." : "Run the official R installer, then restart Lathe."}</small></div>
      {r.missing?.includes("jsonlite") ? button("r", "Install jsonlite") :
        <button className="btn sm" onClick={() => lathe.openLink(IS_WIN ? "https://cran.r-project.org/bin/windows/base/" : "https://cran.r-project.org/bin/macosx/")}>Get R</button>}</div>}
  </section>;
}
