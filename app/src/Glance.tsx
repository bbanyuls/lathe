// The card beside the thread: what it has found so far, and how much of your plan is left.
import { isCodex } from "./providers";
import { useEffect, useState } from "react";
import type { PlanWindow, State } from "./types";
import type { Pane } from "./Panel";
import { Icon } from "./icons";
import { lathe, num } from "./ui";

// Kept for the whole window: asking starts Claude Code, so a new thread doesn't ask again.
let asked = 0, known: PlanWindow[] | null = null;
const FRESH = 3 * 60_000;

/** What is left of the plan. Looked up when the card opens and after an answer, at most every few minutes. */
function usePlan(working: boolean) {
  const [plan, set] = useState(known);
  useEffect(() => {
    if (working || Date.now() - asked < FRESH) return;
    asked = Date.now();
    let on = true;
    void lathe.usage().then((r) => { known = r.plan; if (on) set(r.plan); }).catch(() => { asked = 0; });
    return () => { on = false; };
  }, [working]);
  return plan;
}

const until = (iso: string) => { const t = new Date(iso); return t.getTime() - Date.now() < 20 * 36e5 ? t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : t.toLocaleDateString([], { weekday: "long" }); };

export function Glance({ s, open, usage }: { s: State; open: (p: Pane) => void; usage: () => void }) {
  const plan = usePlan(s.agent.status === "working" || isCodex(s.settings.model));
  const steps = s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : [])).filter((x) => x.kept && x.status === "done");
  const drawn = steps.filter((x) => x.plots.length), figures = drawn.reduce((n, x) => n + x.plots.length, 0);
  const models = steps.reduce((n, x) => n + (x.models?.length ?? 0), 0), tables = Object.values(s.tables);
  const row = (icon: React.ReactNode, name: string, n: number, pane: () => Pane, title: string) => n > 0 && <button title={title} onClick={() => open(pane())}>{icon}<span>{name}</span><b>{num(n)}</b></button>;
  return <aside className="glance" aria-label="This thread at a glance">
    <header><b className="ell">{s.project.name}</b><button className="icon-b" title="Show the project’s folder" aria-label="Show the project’s folder" onClick={() => lathe.reveal(s.project.dir)}><Icon.folder /></button></header>
    {steps.length > 0 && <div>
      {row(<Icon.plot />, "Figures", figures, () => ({ kind: "step", id: drawn.at(-1)!.id }), "Open the newest figure")}
      {row(<Icon.models />, "Models", models, () => ({ kind: "models", start: null }), "Check and compare the models")}
      {row(<Icon.table />, "Tables", tables.length, () => ({ kind: "table", view: { kind: "table", name: tables.at(-1)!.name } }), "Open the newest table")}
      {row(<Icon.map />, "Steps", steps.length, () => ({ kind: "map" }), "See what builds on what")}
    </div>}
    {!isCodex(s.settings.model) && plan && <div>{plan.slice(0, 2).map((w, i) => { const left = Math.max(0, 100 - Math.round(w.percent)); return (
      <button key={w.name} className={left <= 10 ? "low" : ""} title={`${w.name}: ${left}% of your plan is left${w.resets ? `. It starts again ${until(w.resets)}` : ""}`} onClick={usage}>
        {i ? <Icon.calendar /> : <Icon.clock />}<span>{w.name}</span><i className="left"><i style={{ width: `${left}%` }} /></i><b>{left}% <small>left</small></b>
      </button>); })}</div>}
  </aside>;
}
