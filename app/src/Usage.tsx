// Settings → Usage: what your plan has left, and what Lathe has used of it.
import { useEffect, useState } from "react";
import type { State, Used, UsageReport } from "./types";
import { lathe, modelName } from "./ui";

/** 1,234 → "1.2k", 5,600,000 → "5.6M" */
export const short = (n: number) => n < 1000 ? String(n) : n < 999_500 ? `${(n / 1000).toFixed(n < 99_500 ? 1 : 0).replace(/\.0$/, "")}k` : `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
export const spent = (u: { read: number; again: number; wrote: number }) => `Read ${short(u.read)} new, ${short(u.again)} again from what it kept (about a tenth of the price), and wrote ${short(u.wrote)}`;
const all = (u: Used) => u.read + u.again + u.wrote;
const sum = (us: Used[], f: (u: Used) => number) => us.reduce((n, u) => n + f(u), 0);
const DAY = 864e5;
const until = (iso: string) => { const t = new Date(iso), h = (t.getTime() - Date.now()) / 36e5; return h < 20 ? t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : t.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" }); };

function totals(used: Used[], key: (u: Used) => string) {
  const m = new Map<string, number>();
  for (const u of used) m.set(key(u), (m.get(key(u)) ?? 0) + all(u));
  return [...m].sort((a, b) => b[1] - a[1]);
}

export function Usage({ s }: { s: State }) {
  const [r, set] = useState<UsageReport | null>(null);
  useEffect(() => { let on = true; void lathe.usage().then((x) => { if (on) set(x); }); return () => { on = false; }; }, []);
  const used = r?.used ?? [], start = new Date().setHours(0, 0, 0, 0);
  const days = Array.from({ length: 30 }, (_, i) => { const from = new Date(start - (29 - i) * DAY); const key = from.toDateString(); return { from, n: sum(used.filter((u) => new Date(u.at).toDateString() === key), all) }; });
  const most = Math.max(1, ...days.map((d) => d.n));
  const here = used.filter((u) => u.thread === s.workspace.active), last = here.at(-1);
  return <>
    <h2>Usage</h2>
    <p className="lead">Your questions use your own Claude plan or key. Lathe adds nothing to it.</p>
    <h3>Your plan</h3>
    {!r ? <p className="lead">Asking Claude Code…</p> : !r.plan ? <p className="lead">Claude Code didn’t say how much of a plan is left. With an API key there is no plan: you pay for what you use.</p>
      : <div className="plan">{r.plan.map((w) => <div key={w.name}><div><b>{w.name}</b><span>{Math.round(w.percent)}% used{w.resets ? ` · starts again ${until(w.resets)}` : ""}</span></div>
        <div className={`meter ${w.percent >= 90 ? "high" : ""}`} role="meter" aria-label={w.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(w.percent)}><i style={{ width: `${Math.min(100, w.percent)}%` }} /></div></div>)}</div>}
    {r && <><h3>In Lathe, last 30 days</h3>
      {!used.length ? <p className="lead">Nothing yet. Each answer is counted from now on.</p> : <>
        <div className="use-days" role="img" aria-label={`${short(sum(used, all))} tokens in 30 days`}>{days.map((d) => { const day = d.from.toLocaleDateString([], { day: "numeric", month: "short" }); return <span key={day} title={`${day}: ${d.n ? `${short(d.n)} tokens` : "nothing"}`}><i style={{ height: d.n ? `max(3px, ${d.n / most * 100}%)` : 0 }} /></span>; })}</div>
        <div className="use-ends"><span>{days[0].from.toLocaleDateString([], { day: "numeric", month: "short" })}</span><span>Today</span></div>
        <div className="use-sum"><div><b>{short(sum(used, all))}</b><small>tokens in all</small></div><div><b>{Math.round(100 * sum(used, (u) => u.again) / sum(used, all))}%</b><small>read again, at about a tenth of the price</small></div><div><b>{short(sum(used, (u) => u.wrote))}</b><small>written by the AI</small></div></div>
        <div className="use-lists">{([["By project", totals(used, (u) => u.project.split(/[\\/]/).at(-1)!)], ["By model", totals(used, (u) => modelName(u.model))]] as const).map(([name, rows]) => <div key={name}><h4>{name}</h4>{rows.slice(0, 5).map(([k, n]) => <p key={k}><span title={k}>{k}</span><b>{short(n)}</b></p>)}</div>)}</div>
        {last && <p className="lead use-tip">This thread has used {short(sum(here, all))}. Its last answer read {short(last.read + last.again)}: a longer thread sends more with each question, so start a new one for a new subject.</p>}
      </>}</>}
  </>;
}
