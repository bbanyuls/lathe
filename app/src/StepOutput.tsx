import { useMemo, useState } from "react";
import type { Block, Stats, Step, View } from "./types";
import { readable } from "./cells";
import { coefRows, factTexts } from "./stats";
import { InstallMissing, missingPackage } from "./Environment";
import { copyTable, lathe, num } from "./ui";

/** What a step printed, in order: text as text, tables as tables, and models and tests as results. `raws`: numbers to point at, in the printed text. */
export function StepOutput({ step, raws = [], open, add }: { step: Step; raws?: string[]; open?: (table: string) => void; add?: (part: string) => void }) {
  if (raws.length || !step.blocks?.some((b) => b.kind !== "text")) return step.stdout.trim() ? <Output out={step.stdout} raws={raws} /> : null;
  return <Blocks blocks={step.blocks} add={add} open={(v) => { const name = open && step.made.find((t) => t.rows === v.total && t.cols === v.cols)?.name; return name ? () => open(name) : undefined; }} />;
}

/** `open`: how to see all of a table, when it can be. `add`: put a result in the article, by the name `partsOf` gives it. */
export function Blocks({ blocks, open, add }: { blocks: Block[]; add?: (part: string) => void; open?: (v: View) => (() => void) | undefined }) {
  const adds = (i: number) => add && (() => add(`result-${blocks.slice(0, i + 1).filter((b) => b.kind !== "text").length}`));
  return <>{blocks.map((b, i) => b.kind === "text" ? <Output key={i} out={b.text} /> : b.kind === "table" ? <Table key={i} view={b.table} open={open?.(b.table)} add={adds(i)} /> : <Result key={i} stats={b.stats} text={b.text} add={adds(i)} />)}</>;
}

/** A fitted model or a test: its estimates, then the facts about it. The printed version is one click away. */
function Result({ stats, text, add }: { stats: Stats; text: string; add?: () => void }) {
  const [raw, setRaw] = useState(false);
  const table = coefRows(stats);
  return <section className="res" aria-label={stats.title}>
    <header><b>{stats.title}</b>{stats.about && <code title={stats.about}>{stats.about}</code>}<span className="rt-a">{table && <button onClick={() => copyTable(table.header, table.rows)}>Copy</button>}{add && <button onClick={add}>Add to article</button>}</span><button onClick={() => setRaw(!raw)}>{raw ? "Show as a table" : "Show as printed"}</button></header>
    {raw ? <pre className="out all">{tidy(text)}</pre> : <>
      {table && <div className="rt-s"><table className="rt-t">
        <thead><tr>{table.header.map((h, j) => <th key={h} className={j ? "num" : ""}>{h}</th>)}</tr></thead>
        <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? "num" : "term"}>{c}</td>)}</tr>)}</tbody>
      </table></div>}
      <dl>{factTexts(stats).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {stats.note && <p>{stats.note}.</p>}
    </>}
  </section>;
}

function Table({ view, open, add }: { view: View; open?: () => void; add?: () => void }) {
  const { header, rows, total, cols } = view;
  const { numeric, text } = useMemo(() => readable(header, rows), [view]);
  const less = [rows.length < total && `First ${num(rows.length)} of ${num(total)} rows`, header.length < cols && `${header.length} of ${num(cols)} columns`].filter(Boolean).join(", ");
  return <div className="rt-w">
    <div className="rt-s"><table className="rt-t">
      <thead><tr>{header.map((h, j) => <th key={j} className={numeric[j] ? "num" : ""}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => { const t = text(c, j, r); return <td key={j} className={numeric[j] ? "num" : ""} title={t !== null && t !== c && t.replace(/,/g, "") !== c ? c : undefined}>{t ?? <span className="na">{c ? "NA" : "–"}</span>}</td>; })}</tr>)}</tbody>
    </table></div>
    <span className="rt-a"><button title="With every digit, to paste in a spreadsheet or a document" onClick={() => copyTable(header, rows)}>Copy</button>{add && <button onClick={add}>Add to article</button>}</span>
    {less && <p className="rt-f">{less}{open && <button onClick={open}>See all</button>}</p>}
  </div>;
}

const lines = (t: string) => t.split("\n");
/** Without the empty lines around it. Spaces before the first line stay: they line its columns up. */
const tidy = (t: string) => t.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();

/** Printed text, cut when it's long, unless it holds the numbers being pointed at. Warnings are set apart from what was printed. */
function Output({ out: all, raws = [] }: { out: string; raws?: string[] }) {
  const [whole, setWhole] = useState(false);
  const warnings = raws.length ? [] : lines(all).filter((l) => l.startsWith("Warning: "));
  const out = tidy(warnings.length ? lines(all).filter((l) => !l.startsWith("Warning: ")).join("\n") : all);
  const parts = raws.length ? out.split(new RegExp(`(?<![\\w.])(${raws.map((r) => r.replace(/[.+]/g, "\\$&")).join("|")})(?![\\w]|\\.\\d)`)) : [out];
  if (parts.length > 1) return <pre className="out">{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</pre>;
  const rows = lines(out), cut = !whole && rows.length > 24;
  const said = [...new Set(warnings)].slice(0, 5);
  return <>
    {said.map((w) => <p className="warned" key={w}><b>Warning</b> {w.slice(9)}</p>)}
    {out && <pre className={`out ${whole ? "all" : ""}`}>{cut ? rows.slice(0, 18).join("\n") : out}</pre>}
    {cut && <button className="more" onClick={() => setWhole(true)}>Show all {num(rows.length)} lines</button>}
  </>;
}

/** What went wrong, and the way on: install the missing package, or have the AI correct the code where it is. */
export function StepError({ step, busy }: { step: Step; busy?: boolean }) {
  if (!step.error) return null;
  return <>
    <pre className="out error">{step.error}</pre>
    {step.status === "error" && (missingPackage(step.error) ? <InstallMissing error={step.error} again={() => lathe.rerun(step.id)} />
      : <button className="btn sm fix-l" disabled={busy} title="The AI corrects the code, and you see what changed" onClick={() => lathe.fix(step.id)}>Fix it</button>)}
  </>;
}
