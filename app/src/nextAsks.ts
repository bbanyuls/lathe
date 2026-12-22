// What to ask next, worked out from what the thread holds. No AI call: each idea comes from something
// Lathe can see, such as a failed step or a model whose residuals need work, so it is specific and free.
import { checks, type Check } from "./modelChecks";
import type { Model, State, Step } from "./types";

export type Ask = { label: string; text: string };

/** What a step made that is worth showing. A one-letter table beside a named one, in the AI's code, is left over from a loop. */
export const results = (x: Step) => (x.by === "ai" ? x.made.filter((t) => t.name.length > 1) : x.made);

export const fixAsk = (m: Model, c: Check, step?: number) =>
  `The checks of “${m.name}”${step ? ` (step ${step})` : ""} found a problem. ${c.title}: ${c.detail}\nRefit it to deal with this, log the new model next to the old one, and tell me whether the conclusions change.`;

/** At most three, the most pressing first. */
export function nextAsks(s: State): Ask[] {
  const steps = s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : []));
  const last = steps.at(-1);
  if (!last || s.restored || s.agent.status === "working" || steps.some((x) => x.status === "running" || x.status === "proposed")) return [];
  if (last.status === "error") return []; // the error itself offers the way on

  const out: Ask[] = [];
  const done = steps.filter((x) => x.status === "done");
  const models = done.flatMap((x) => (x.models ?? []).map((m) => ({ m, n: x.n })));
  const newest = models.at(-1);
  if (newest) {
    const bad = checks(newest.m).find((c) => !c.ok);
    if (bad) out.push({ label: `Fix: ${bad.title.charAt(0).toLowerCase()}${bad.title.slice(1)}`, text: fixAsk(newest.m, bad, newest.n) });
    if (models.length === 1) out.push({ label: "Compare with another model", text: `Fit one sensible alternative to “${newest.m.name}” on the same rows, log both, and tell me which to prefer and why.` });
    if (newest.m.coefs?.length) out.push({ label: "Explain the estimates", text: `Explain the estimates of “${newest.m.name}” in plain words: how big each effect is in real units, how sure we are, and what they can't tell us.` });
  }
  const table = done.flatMap(results).filter((t) => s.tables[t.name] && t.rows > 1).at(-1);
  if (table && !done.some((x) => x.plots.length)) out.push({ label: `Plot ${table.name}`, text: `Draw the plot that best shows what matters in ${table.name}, and say what it shows.` });
  if (!newest) {
    if (table) out.push({ label: `Check ${table.name} for problems`, text: `Check ${table.name} for missing values, duplicates and odd values, and tell me which could change the results.` });
    if (s.items.some((i) => i.kind === "say")) out.push({ label: "How sure is this?", text: "How sure can we be of your last answer? Give the uncertainty (a 95% interval where it makes sense) and what could make it wrong." });
  }
  return out.slice(0, 3);
}
