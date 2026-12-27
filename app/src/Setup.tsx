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
  if (!claude && !python) return null;
  const lang = (l: "python" | "r", name: string, why: string, url: string) => {
    const k = s.kernels[l];
    return k.missing?.length
      ? <div className="setup-row"><div className="rt"><b>Add {k.missing.join(", ")} to {name}</b><small>{why}</small></div><button className="btn sm" onClick={showEnv}>Open Environment</button></div>
      : <div className="setup-row"><div className="rt"><b>Install {name}</b><small>{why} Restart Lathe when it’s done.</small></div><button className="btn sm" onClick={() => lathe.openLink(url)}>Get {name}</button></div>;
  };
  return <section className="setup" aria-label="Finish setting up">
    <h2>{only ? "Claude isn’t ready" : "Finish setting up"}</h2>
    {claude && <ClaudeRow c={c} />}
    {python && lang("python", "Python", "It opens your data, and runs Python and SQL.", "https://www.python.org/downloads/")}
    {python && r.problem && lang("r", "R", "Only if you work in R.", "https://cran.r-project.org/")}
  </section>;
}
