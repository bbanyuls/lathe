import { useMemo, useState } from "react";
import type { State } from "./types";
import { lanes, reach, stepMap } from "./stepMap";
import { staleSteps } from "./stale";
import { Icon } from "./icons";
import { Empty, LANG, revealInThread } from "./ui";

const ROW = 34, DOT = 3.5;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const stepsText = (ns: number[]) => (ns.length === 1 ? `step ${ns[0]}` : `steps ${list(ns.map(String))}`);

/** Which steps build on which, from the data down. Choose one to see what it rests on and what rests on it. */
export function MapView({ s, openStep }: { s: State; openStep: (id: string) => void }) {
  const [at, setAt] = useState<string | null>(null);
  const order = useMemo(() => s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : [])).filter((x) => x.status !== "skipped" && x.status !== "proposed"), [s.items, s.steps]);
  const map = useMemo(() => stepMap(order, s.project.files.map((f) => f.name), s.workspace.connections.map((c) => c.name)), [order, s.project.files, s.workspace.connections]);
  if (!order.length) return <Empty icon={<Icon.map />} title="No steps yet" text="Once the thread has steps, this shows which ones build on which." />;

  const rows = [...map.sources.map((x) => x.name), ...order.map((x) => x.id)];
  const { lanes: ls, width } = lanes(map, rows);
  const gap = Math.min(11, 130 / Math.max(1, width)), dot = width * gap + 8, w = dot + DOT + 3;
  const chosen = at && rows.includes(at) ? at : null, step = chosen ? s.steps[chosen] : undefined;
  const up = chosen ? reach(map, chosen, "up") : new Set<string>(), down = chosen ? reach(map, chosen, "down") : new Set<string>();
  const lit = (id: string) => !chosen || id === chosen || up.has(id) || down.has(id);
  const onPath = (from: string, to: string) => !!chosen && (((to === chosen || up.has(to)) && up.has(from)) || ((from === chosen || down.has(from)) && down.has(to)));
  const stale = staleSteps(order, s.tables, s.steps);
  const numbers = (ids: Iterable<string>) => [...ids].flatMap((id) => (s.steps[id] ? [s.steps[id].n] : [])).sort((a, b) => a - b);
  const say = () => {
    if (!chosen) return `${order.length} ${order.length === 1 ? "step" : "steps"}${map.sources.length ? `, starting from ${list(map.sources.map((x) => x.name))}` : ""}. Choose one to see what it rests on and what rests on it.`;
    const later = numbers(down);
    if (!step) return `${chosen} feeds ${stepsText(later)}. If the data changes, run ${later.length === 1 ? "it" : "them"} again.`;
    const reads = map.links.filter((l) => l.to === chosen).map((l) => (s.steps[l.from] ? `${list(l.names)} from step ${s.steps[l.from].n}` : l.from));
    return `Step ${step.n} ${reads.length ? `reads ${list(reads)}` : "reads nothing from the steps above"}. ${later.length ? `If you change it, ${stepsText(later)} may change too.` : "Nothing below uses it."}`;
  };
  const x = (lane: number) => dot - 8 - lane * gap, y = (row: number) => row * ROW + ROW / 2;
  return <div className="map">
    <header className="p-h"><h2>Step map</h2></header>
    <div className="map-say" role="status">
      <p>{say()}</p>
      {step && <span><button className="btn sm" onClick={() => revealInThread(`step-${step.id}`)}>Show in thread</button><button className="btn sm" onClick={() => openStep(step.id)}>Open step</button></span>}
    </div>
    <div className="map-rows" style={{ "--w": `${w}px`, "--row": `${ROW}px` } as React.CSSProperties}>
      <svg width={w} height={rows.length * ROW} aria-hidden>
        {[false, true].map((top) => ls.flatMap((l) => l.stops.map((stop) => ({ l, stop, on: onPath(l.from, rows[stop]) })).filter((p) => p.on === top).map(({ l, stop, on }) => {
          const r = Math.min(5, gap);
          return <path key={l.from + stop} className={on ? "on" : chosen ? "off" : ""} d={`M${dot} ${y(l.top)}H${x(l.lane) + r}q${-r} 0 ${-r} ${r}V${y(stop) - r}q0 ${r} ${r} ${r}H${dot}`} />;
        })))}
        {rows.map((id, i) => <circle key={id} cx={dot} cy={y(i)} r={DOT} className={`${id === chosen ? "on" : lit(id) ? "" : "off"} ${s.steps[id] ? "" : "source"}`} />)}
      </svg>
      {rows.map((id) => {
        const x = s.steps[id], src = map.sources.find((o) => o.name === id);
        return <button key={id} aria-pressed={id === chosen} className={lit(id) ? "" : "off"} onClick={() => setAt(id === chosen ? null : id)}>
          {x ? <><span className="n">{x.n}</span><span className="ell">{x.title}</span></> : <><span className="n">{src?.kind === "database" ? <Icon.db /> : <Icon.file />}</span><span className="ell">{id}</span></>}
          <span className="grow" />
          {x && x.made.slice(0, 2).map((t) => <code key={t.name}>{t.name}</code>)}
          {x && (x.models ?? []).length > 0 && <span className="dim">{x.models!.length === 1 ? "1 model" : `${x.models!.length} models`}</span>}
          {x && x.plots.length > 0 && <span className="dim" title="Draws a figure"><Icon.plot /></span>}
          {x && (stale.has(id) ? <span className="flag">out of date</span> : x.status === "error" ? <span className="flag bad">failed</span> : x.status === "ready" ? <span className="dim">not run</span> : !x.kept ? <span className="dim">left out</span> : null)}
          {x && <span className="lang-m">{LANG[x.lang]}</span>}
        </button>;
      })}
    </div>
  </div>;
}
