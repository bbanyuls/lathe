// "Does it hold?" under a model: every version's estimate and interval, sorted, with the choices behind each one
// in rows below (a specification curve). Choices you wouldn't defend can be held as the model has them.
import { useLayoutEffect, useRef, useState } from "react";
import type { Holds, Model, State, Version } from "./types";
import { crosses, errorsName, g3, holdsNote, isIntercept, isOwn, sentence, verdict, within } from "./holds";
import { Icon } from "./icons";
import { ticks } from "./ticks";
import { lathe, num, revealInThread, toast } from "./ui";

const found = new Map<string, Holds>(); // finished checks, kept while you look at something else
const ROW = 22, TOP = 14, CURVE = 150;

export function HoldsView({ m, at, step, s }: { m: Model; at: number; step: { id: string; n: number }; s: State }) {
  const terms = (m.coefs ?? []).filter((c) => c.est != null && !isIntercept(c.term)).map((c) => c.term);
  const [term, setTerm] = useState(terms[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; gone?: boolean } | null>(null);
  const [held, setHeld] = useState<Set<string>>(new Set());
  const [, redraw] = useState(0);
  const key = JSON.stringify([s.workspace.active, step.id, at, term, m.coefs?.map((c) => c.est), m.n]); // a refit model is a new check
  const h = found.get(key);
  if (!terms.length) return null;

  const run = async () => {
    setBusy(true); setError(null);
    try {
      const r = await lathe.holds(step.id, at, term);
      if ("error" in r) setError({ text: r.error, gone: r.gone });
      else { found.set(key, r); redraw((n) => n + 1); }
    } finally { setBusy(false); }
  };
  const load = async () => {
    setBusy(true); setError(null);
    try { if (s.restored) await lathe.rebuild(); else await lathe.rerun(step.id); } finally { setBusy(false); }
    await run();
  };
  const choose = (t: string) => { setTerm(t); setHeld(new Set()); setError(null); };
  const vs = h ? within(h, held) : [], v = h && verdict(h, vs), words = h && v && sentence(h, v);
  const keep = async () => {
    const place = s.items.findIndex((i) => i.kind === "step" && i.id === step.id);
    await lathe.addNote(place < 0 ? undefined : place + 1, holdsNote(h!, vs, held, m.name, step.n));
    toast(`Added under step ${step.n}`);
    requestAnimationFrame(() => revealInThread(`step-${step.id}`));
  };
  return (
    <section className="holds" aria-label="Does it hold?">
      <header>
        <b>Does it hold?</b>
        <label>Estimate for {terms.length > 1 ? <select value={term} onChange={(e) => choose(e.target.value)}>{terms.map((t) => <option key={t}>{t}</option>)}</select> : <code>{term}</code>}</label>
        <span className="grow" />
        {!h && <button className="btn sm" disabled={busy} onClick={run}>{busy ? <><span className="spin" />Fitting</> : "Check"}</button>}
        {h && v && v.n > 1 && <button className="btn sm ghost" onClick={keep} title="Put this result in the thread, so the report and paper include it"><Icon.plus />Add to notes</button>}
      </header>
      {!h && !error && <p className="holds-lead">Fits the model again with other controls, without its most influential rows and with other standard errors, then shows whether the answer changes. No AI, and nothing in the thread moves.</p>}
      {error && <p className="holds-lead">{error.gone ? <>The model isn’t in memory. <button className="link-b" disabled={busy} onClick={load}>{s.restored ? "Rerun the kept steps and check" : `Run step ${step.n} again and check`}</button></> : error.text}</p>}
      {h && v && words && <>
        <p className="holds-say" role="status"><b>{words.head}.</b> {words.text}{v.driver && <> {v.driver}</>}</p>
        <Curve h={h} vs={vs} held={held} toggle={(k) => setHeld((o) => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; })} />
        <small className="md-note">
          Leaving out a control can change what the estimate means, so a different number isn’t always a problem. Untick any choice you wouldn’t defend.
          {h.tied.length > 0 && <> Always kept, because {h.tied.length === 1 ? "it shares" : "they share"} a variable with <code>{h.term}</code>: {h.tied.map((t, i) => <span key={t}>{i > 0 && ", "}<code>{t}</code></span>)}.</>}
          {!h.every && <> With {h.controls.length} controls, each is left out alone, kept alone, and all are left out together.</>}
          {h.failed > 0 && <> {num(h.failed)} more {h.failed === 1 ? "version" : "versions"} couldn’t be fitted in time or at all.</>}
        </small>
      </>}
    </section>
  );
}

function Curve({ h, vs, held, toggle }: { h: Holds; vs: Version[]; held: Set<string>; toggle: (k: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(400);
  const [on, setOn] = useState<number | null>(null);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(120, Math.floor(e.contentRect.width))));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const sorted = [...vs].sort((a, b) => a.est - b.est || a.lo - b.lo);
  const gap = W / sorted.length, x = (i: number) => (i + 0.5) * gap, thick = Math.max(1, Math.min(2, gap * 0.6)), r = Math.max(1.2, Math.min(3.5, gap * 0.4));
  const lo = Math.min(0, ...sorted.map((v) => v.lo)), hi = Math.max(0, ...sorted.map((v) => v.hi)), pad = (hi - lo || 1) * 0.05;
  const y = (v: number) => TOP + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (CURVE - TOP);
  const marks = ticks(lo, hi, 4);
  const choices: { key: string; label: React.ReactNode; name: string; yes: (v: Version) => boolean }[] = [
    ...h.controls.map((c) => ({ key: "c:" + c, name: c, label: <code>{c}</code>, yes: (v: Version) => !v.without.includes(c) })),
    ...(h.influential ? [{ key: "rows", name: "influential rows", label: <>{num(h.influential)} influential rows</>, yes: (v: Version) => !v.calm }] : []),
    ...(h.errors.length > 1 ? [{ key: "errors", name: errorsName("HC3"), label: errorsName("HC3"), yes: (v: Version) => v.errors === "HC3" }] : []),
  ];
  const own = sorted.findIndex((v) => isOwn(h, v)), shown = on != null && on < sorted.length ? on : own, cur = sorted[shown];
  const H = CURVE + 10 + choices.length * ROW;
  const move = (d: number) => setOn(Math.max(0, Math.min(sorted.length - 1, shown + d)));
  return (
    <div className="curve">
      <div className="curve-now"><b>{g3(cur.est)}</b> <span>95% {g3(cur.lo)} to {g3(cur.hi)}</span><span className="dim">{shown === own ? "This model" : [cur.without.length ? `without ${cur.without.join(", ")}` : h.controls.length ? "all controls" : "", errorsName(cur.errors), cur.calm ? `${num(cur.n)} rows` : ""].filter(Boolean).join(" · ")}</span></div>
      <div className="curve-l">
        <div style={{ height: CURVE + 10, position: "relative" }}>{marks.map((t) => <span key={t} className="zero-l" style={{ top: y(t) }}>{g3(t)}</span>)}</div>
        {choices.map((c) => <label key={c.key} style={{ height: ROW }} title={held.has(c.key) ? `Held as the model has it. Tick to try both.` : `Tried both ways. Untick to hold it as the model has it.`}><input type="checkbox" checked={!held.has(c.key)} onChange={() => { toggle(c.key); setOn(null); }} /><span className="ell">{c.label}</span></label>)}
      </div>
      <div className="curve-p" ref={box}>
        <svg width={W} height={H} tabIndex={0} role="img" aria-label={`${sorted.length} versions of the estimate for ${h.term}, from ${g3(sorted[0].est)} to ${g3(sorted.at(-1)!.est)}. Use the arrow keys to read each.`}
          onPointerMove={(e) => setOn(Math.max(0, Math.min(sorted.length - 1, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / gap))))} onPointerLeave={() => setOn(null)}
          onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); move(1); } if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); } }}>
          <rect className="band" x={x(shown) - Math.max(gap, 6) / 2} y={0} width={Math.max(gap, 6)} height={H} rx={3} />
          {marks.map((t) => t !== 0 && <line key={t} className="grid" x1={0} x2={W} y1={y(t)} y2={y(t)} />)}
          <line className="zero" x1={0} x2={W} y1={y(0)} y2={y(0)} />
          {sorted.map((v, i) => <g key={i} className={`ver ${crosses(v) ? "weak" : ""} ${i === own ? "own" : ""}`}>
            <line x1={x(i)} x2={x(i)} y1={y(v.lo)} y2={y(v.hi)} strokeWidth={i === own ? Math.max(2, thick) : thick} />
            <circle cx={x(i)} cy={y(v.est)} r={i === own ? Math.max(3.5, r) : r} />
          </g>)}
          {choices.map((c, j) => sorted.map((v, i) => <rect key={c.key + i} className={`tick ${c.yes(v) ? "in" : ""} ${i === own ? "own" : ""}`} x={x(i) - Math.max(1, Math.min(gap * 0.76, 14)) / 2} y={CURVE + 10 + j * ROW + ROW / 2 - 3} width={Math.max(1, Math.min(gap * 0.76, 14))} height={6} rx={Math.min(2, gap / 4)} />))}
        </svg>
      </div>
    </div>
  );
}
