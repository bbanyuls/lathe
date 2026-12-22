import { useLayoutEffect, useState } from "react";
import type { State, StepLang, Trial } from "./types";
import { Editor } from "./Editor";
import { InstallMissing } from "./Environment";
import { DataGrid } from "./Results";
import { Icon } from "./icons";
import { LANG, Seg, fileUrl, keys, lathe, toast, useLocal } from "./ui";

type Pad = { lang: StepLang; code: Record<StepLang, string>; name: string };
type Result = Trial & { code: string };
const results = new Map<string, Partial<Record<StepLang, Result>>>(); // the last results of each thread's scratchpad, kept while you look at something else
const HINT: Record<StepLang, string> = { sql: "select * from … limit 100", r: "summary(…)", python: "….describe()" };

/** A place to try code on the thread's tables. Nothing it does stays, until you keep it as a step. */
export function Scratchpad({ s, id, zoom }: { s: State; id: string; zoom: (p: string) => void }) {
  const [pad, setPad] = useLocal<Pad>(`lathe.scratch.${id}`, { lang: "sql", code: { sql: "", r: "", python: "" }, name: "" });
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(""); // the code that was last kept, so it isn't added twice
  const code = pad.code[pad.lang], blank = !code.trim();
  const edit = (t: string) => setPad((p) => ({ ...p, code: { ...p.code, [p.lang]: t } }));
  const run = async () => {
    if (blank || busy) return;
    setBusy(true);
    try {
      const r = await lathe.tryCode(pad.lang, code);
      results.set(id, { ...results.get(id), [pad.lang]: { ...r, code } });
      redraw((n) => n + 1);
    } finally { setBusy(false); }
  };
  const keep = () => {
    const name = pad.lang === "sql" ? pad.name.trim() : "";
    if (name && !/^[A-Za-z_]\w*$/.test(name)) { toast("A table's name can have letters, digits and _, and can't start with a digit"); return; }
    void lathe.runCode(pad.lang, code, name || undefined);
    setKept(pad.lang + code);
    toast(name ? `Added as a step that makes ${name}` : "Added to the thread as a step");
  };
  const tables = Object.keys(s.tables), shown = results.get(id)?.[pad.lang];
  useLayoutEffect(() => { if (!code && tables.length && pad.lang === "sql") edit(`select *\nfrom ${tables.at(-1)}\nlimit 100`); }, []);
  return <div className="scratch">
    <p className="models-lead">Try something on this thread’s tables. Nothing here changes them or joins your script until you keep it.</p>
    <div className="ed-h">
      <Seg value={pad.lang} set={(lang) => setPad((p) => ({ ...p, lang }))} options={[["sql", "SQL"], ["r", "R"], ["python", "Python"]] as const} />
      <span className="grow" />
      <button className="btn sm pri" disabled={blank || busy} onClick={run} title={keys("Run  ⌘↵")}>{busy ? <><span className="spin" />Running</> : "Run"}</button>
    </div>
    <Editor key={pad.lang} focus lang={pad.lang} code={code} edit={edit} run={run} label={`${LANG[pad.lang]} to try`} placeholder={tables.length ? HINT[pad.lang].replace("…", tables.at(-1)!) : HINT[pad.lang]} />
    {s.restored && <p className="holds-lead">The tables from last time aren’t loaded yet. <button className="link-b" onClick={() => lathe.rebuild()}>Rerun the kept steps</button></p>}
    {shown && <div className={`tried ${busy ? "busy" : ""}`} aria-live="polite">
      <div className="tried-h"><span>{shown.ok ? `Ran in ${shown.ms < 1000 ? `${shown.ms} ms` : `${(shown.ms / 1000).toFixed(1)} s`}` : "It stopped with an error"}{shown.code !== code && " · you’ve changed the code since"}</span>
        <span className="grow" />
        {shown.ok && !blank && <>
          {pad.lang === "sql" && <input className="as-name" aria-label="Name of the table it makes, if you want one" placeholder="save as table…" value={pad.name} onChange={(e) => setPad((p) => ({ ...p, name: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") keep(); }} />}
          <button className="btn sm" disabled={kept === pad.lang + code} onClick={keep} title="Add this code to the thread and run it there">{kept === pad.lang + code ? <><Icon.check />Kept</> : "Keep as a step"}</button>
        </>}
      </div>
      {shown.error && <><pre className="out error">{shown.error}</pre><InstallMissing error={shown.error} again={run} /></>}
      {shown.plots.map((p, i) => <button key={p} className="plot-frame" title="Click to enlarge" onClick={() => zoom(p)}><img src={fileUrl(p)} alt={`Figure ${i + 1} from the scratchpad`} /></button>)}
      {shown.stdout.trim() && <pre className="out">{shown.stdout.trim()}</pre>}
      {shown.grid && "rows" in shown.grid && <DataGrid grid={shown.grid} total={shown.grid.total ?? null} />}
      {shown.ok && !shown.stdout.trim() && !shown.grid && !shown.plots.length && <p className="dim">It ran, and showed nothing. End with a value to see it.</p>}
    </div>}
  </div>;
}
