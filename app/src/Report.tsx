import { useEffect, useMemo, useRef, useState } from "react";
import type { Grid, State } from "./types";
import type { Names } from "./links";
import { plotTheme } from "./theme";
import { keptSteps, reportHtml, reportTables } from "./reportHtml";
import { Lost, printTheme } from "./Results";
import { Icon } from "./icons";
import { Empty, Menu, fileUrl, lathe, revealInThread, saved, toast, useLocal } from "./ui";

/** The thread as a finished document, always up to date. Click a figure or paragraph's step to go to it in the thread. */
export function ReportView({ s, names, forms, systemDark }: { s: State; names: Names; forms: React.ReactNode; systemDark: boolean }) {
  const [code, setCode] = useLocal("lathe.reportCode", false);
  const [samples, setSamples] = useState<Record<string, Grid>>({});
  const [busy, setBusy] = useState(false);
  const wanted = reportTables(s).filter((t) => s.tables[t]);
  const missing = reportTables(s).filter((t) => !s.tables[t]);
  const versions = wanted.map((t) => `${t}:${s.tables[t].version}`).join();
  useEffect(() => {
    let live = true;
    void Promise.all(wanted.map(async (t) => [t, await lathe.sample(t)] as const)).then((x) => { if (live) setSamples(Object.fromEntries(x)); });
    return () => { live = false; };
  }, [versions]);
  const title = s.workspace.threads.find((t) => t.id === s.workspace.active)?.title ?? s.project.name;
  const dark = document.documentElement.dataset.mode === "dark";
  const look = plotTheme(s.settings, systemDark);
  const empty = !keptSteps(s).length && !s.items.some((i) => i.kind === "note" || i.kind === "say");
  const html = useMemo(() => empty ? "" : reportHtml(s, { title, names, samples, code, colors: look, dark: dark && s.settings.plotStyle !== "white", image: fileUrl }),
    [s.items, s.steps, names, samples, code, title, s.check.status, JSON.stringify(look), empty]);
  const scroll = useRef(0);
  if (empty) return <><div className="paper-intro">{forms}</div><Empty icon={<Icon.doc />} title="Your report will appear here" text="Notes, answers, figures and small result tables are gathered into one page as you work." /></>;

  const save = async (kind: "html" | "pdf") => {
    setBusy(true);
    try {
      // On a dark theme the figures are drawn again on white: a report is read on paper and in other people's browsers.
      const light = dark && s.settings.plotStyle !== "white";
      if (light && keptSteps(s).some((x) => x.plots.length)) toast("Redrawing the figures on white…");
      const redrawn = light ? await lathe.printFigures(printTheme(s)) : {};
      const page = reportHtml(s, { title, names, samples, code, colors: light ? printTheme(s) : look, dark: false, image: (p) => fileUrl(redrawn[p] ?? p) });
      saved(await lathe.exportReport(page, kind, title));
    } catch (e) { toast(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="paper">
      <div className="paper-intro">
        {forms}<span className="grow" />
        <label className="check-l"><input type="checkbox" checked={code} onChange={(e) => setCode(e.target.checked)} />Code</label>
        <Menu align="right" button={(open, on) => <button className="btn sm pri" aria-expanded={on} disabled={busy} onClick={open}>{busy ? <><span className="spin" />Exporting</> : <>Export<Icon.down /></>}</button>}>{(close) => <>
          <button className="m-i" onClick={() => { close(); void save("pdf"); }}>PDF</button>
          <button className="m-i" onClick={() => { close(); void save("html"); }}>Web page</button>
          <button className="m-i" onClick={async () => { close(); setBusy(true); try { saved(await lathe.saveLatex(printTheme(s))); } catch (e) { toast(String((e as Error).message ?? e)); } finally { setBusy(false); } }}>LaTeX and figures</button>
          <button className="m-i" onClick={async () => { close(); saved(await lathe.saveScript()); }}>Quarto script</button>
        </>}</Menu>
      </div>
      <Lost s={s} />
      {missing.length > 0 && <p className="paper-lost">Not loaded, so left out: {missing.join(", ")}. <button className="link-b" onClick={() => lathe.rebuild()}>Rerun the kept steps</button></p>}
      {/* No scripts can run in here. The clicks are handled from outside. */}
      <iframe className="report" title="Report" sandbox="allow-same-origin" srcDoc={html} onLoad={(e) => {
        const doc = e.currentTarget.contentDocument!, view = e.currentTarget.contentWindow!;
        view.scrollTo(0, scroll.current);
        doc.addEventListener("scroll", () => { scroll.current = view.scrollY; });
        doc.addEventListener("click", (ev) => {
          const el = ev.target as Element, link = el.closest("a");
          if (link) { ev.preventDefault(); doc.querySelector(link.getAttribute("href") ?? "none")?.scrollIntoView(); return; }
          const step = el.closest("[data-step]")?.getAttribute("data-step");
          if (step) revealInThread(`step-${step}`);
        });
      }} />
    </div>
  );
}
