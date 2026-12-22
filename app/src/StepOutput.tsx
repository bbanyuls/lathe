import { useMemo, useState } from "react";
import type { Step } from "./types";
import { cells } from "./cells";
import { InstallMissing, missingPackage } from "./Environment";
import { lathe, num } from "./ui";

/** What a step printed, with a table on its last line drawn as a table. `raws`: numbers to point at, in the printed text. */
export function StepOutput({ step, raws = [], open }: { step: Step; raws?: string[]; open?: (table: string) => void }) {
  const out = step.stdout.trim();
  if (!step.view || raws.length) return out ? <Output out={out} raws={raws} /> : null;
  const { view } = step, before = view.before.trim(), kept = step.made.find((t) => t.rows === view.total && t.cols === view.cols)?.name;
  return <>
    {before && <Output out={before} />}
    <Table view={view} open={open && kept ? () => open(kept) : undefined} />
  </>;
}

function Table({ view, open }: { view: NonNullable<Step["view"]>; open?: () => void }) {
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

/** Printed text, cut when it's long, unless it holds the numbers being pointed at. */
function Output({ out, raws = [] }: { out: string; raws?: string[] }) {
  const [all, setAll] = useState(false);
  const parts = raws.length ? out.split(new RegExp(`(?<![\\w.])(${raws.map((r) => r.replace(/[.+]/g, "\\$&")).join("|")})(?![\\w]|\\.\\d)`)) : [out];
  if (parts.length > 1) return <pre className="out">{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</pre>;
  const rows = lines(out), cut = !all && rows.length > 14;
  return <>
    <pre className={`out ${all ? "all" : ""}`}>{cut ? rows.slice(0, 10).join("\n") : out}</pre>
    {cut && <button className="more" onClick={() => setAll(true)}>Show all {num(rows.length)} lines</button>}
  </>;
}

/** What went wrong, and the way on: install the missing package, or ask the AI. */
export function StepError({ step, ask }: { step: Step; ask: (text: string) => void }) {
  if (!step.error) return null;
  return <>
    <pre className="out error">{step.error}</pre>
    {step.status === "error" && (missingPackage(step.error) ? <InstallMissing error={step.error} again={() => lathe.rerun(step.id)} />
      : <button className="link-b fix-l" onClick={() => ask(`Step ${step.n} (${step.title}) failed. Find out why and fix it.`)}>Ask the AI to fix it</button>)}
  </>;
}
