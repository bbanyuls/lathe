import { useMemo, useState } from "react";
import type { Block, Stats, Step, View } from "./types";
import { cells } from "./cells";
import { coefRows, factTexts } from "./stats";
import { InstallMissing, missingPackage } from "./Environment";
import { lathe, num } from "./ui";

/** What a step printed, in order: text as text, tables as tables, and models and tests as results. `raws`: numbers to point at, in the printed text. */
export function StepOutput({ step, raws = [], open }: { step: Step; raws?: string[]; open?: (table: string) => void }) {
  if (raws.length || !step.blocks?.some((b) => b.kind !== "text")) return step.stdout.trim() ? <Output out={step.stdout} raws={raws} /> : null;
  return <Blocks blocks={step.blocks} open={(v) => { const name = open && step.made.find((t) => t.rows === v.total && t.cols === v.cols)?.name; return name ? () => open(name) : undefined; }} />;
}

/** `open`: how to see all of a table, when it can be. */
export function Blocks({ blocks, open }: { blocks: Block[]; open?: (v: View) => (() => void) | undefined }) {
  return <>{blocks.map((b, i) => b.kind === "text" ? <Output key={i} out={b.text} /> : b.kind === "table" ? <Table key={i} view={b.table} open={open?.(b.table)} /> : <Result key={i} stats={b.stats} text={b.text} />)}</>;
}

/** A fitted model or a test: its estimates, then the facts about it. The printed version is one click away. */
function Result({ stats, text }: { stats: Stats; text: string }) {
  const [raw, setRaw] = useState(false);
  const table = coefRows(stats);
  return <section className="res" aria-label={stats.title}>
    <header><b>{stats.title}</b>{stats.about && <code title={stats.about}>{stats.about}</code>}<button onClick={() => setRaw(!raw)}>{raw ? "Show as a table" : "Show as printed"}</button></header>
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

function Table({ view, open }: { view: View; open?: () => void }) {
  const { header, rows, total, cols } = view;
  const { numeric, text } = useMemo(() => cells(header, rows), [view]);
  const less = [rows.length < total && `First ${num(rows.length)} of ${num(total)} rows`, header.length < cols && `${header.length} of ${num(cols)} columns`].filter(Boolean).join(", ");
  return <div className="rt-w">
    <div className="rt-s"><table className="rt-t">
      <thead><tr>{header.map((h, j) => <th key={j} className={numeric[j] ? "num" : ""}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => { const t = text(c, j); return <td key={j} className={numeric[j] ? "num" : ""}>{t ?? <span className="na">NA</span>}</td>; })}</tr>)}</tbody>
    </table></div>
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
