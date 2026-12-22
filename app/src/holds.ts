// Does a result hold? The same model fitted again under other choices a careful reader could have made:
// other controls, without the most influential rows, with other standard errors. The outcome and the term in
// question never change, so every version answers the same question. The kernels only fit what is planned here.
import type { Design, Holds, Version } from "./types";

const INTERCEPT = /^\(?intercept\)?$|^const$/i;
export const isIntercept = (term: string) => INTERCEPT.test(term);

/** The variables a term is made of: log(x):z has x and z. A plain column name is one variable. */
export function variables(term: string, formula: boolean): string[] {
  if (!formula) return [term];
  const quoted = [...term.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const rest = term.replace(/`[^`]+`|"[^"]*"|'[^']*'/g, " ");
  // Names, without functions such as log( and arguments such as df=.
  const names = [...rest.matchAll(/(?<![\w.])[A-Za-z_.][\w.]*(?!\w|\.|\s*\(|\s*=(?!=))/g)].map((m) => m[0]).filter((n) => !/^(TRUE|FALSE|True|False|NULL|None)$/.test(n));
  return [...new Set([...quoted, ...names])];
}

type Control = { label: string; columns: number[] };
export type Spec = { without: string[]; calm: boolean; columns: number[] };
const MOST = 6; // controls: up to this many are tried in every combination

/** The versions to fit, the most telling first, in case time runs out. */
export function plan(d: Design, term: string): { column: number; tied: string[]; controls: Control[]; specs: Spec[]; every: boolean } | { error: string } {
  const column = d.columns.indexOf(term);
  if (column < 0) return { error: `The model has no term called ${term}.` };
  // Terms that share a variable (z, z^2, x:z) go in or out together: dropping only one would change what the others mean.
  const groups: { vars: Set<string>; terms: Set<string> }[] = [];
  for (const t of new Set(d.terms.filter((t) => !isIntercept(t)))) {
    const vars = new Set(variables(t, d.formula)), touching = groups.filter((g) => [...g.vars].some((v) => vars.has(v)));
    const g = { vars: new Set([...vars, ...touching.flatMap((x) => [...x.vars])]), terms: new Set([...touching.flatMap((x) => [...x.terms]), t]) };
    for (const x of touching) groups.splice(groups.indexOf(x), 1);
    groups.push(g);
  }
  const own = groups.find((g) => g.terms.has(d.terms[column]));
  const tied = own ? [...own.terms].filter((t) => t !== d.terms[column]) : [];
  const controls = groups.filter((g) => g !== own).map((g) => {
    const ts = [...g.terms], main = ts.filter((t) => !t.includes(":"));
    return { label: (main.length ? main : ts).join(", "), columns: d.terms.flatMap((t, i) => (g.terms.has(t) ? [i] : [])) };
  });
  const every = controls.length <= MOST, k = controls.length;
  const sets: number[][] = every
    ? Array.from({ length: 2 ** k }, (_, bits) => controls.flatMap((_, i) => (bits & (1 << i) ? [i] : []))).sort((a, b) => a.length - b.length)
    : [[], ...controls.map((_, i) => [i]), controls.map((_, i) => i), ...controls.map((_, i) => controls.flatMap((_, j) => (j === i ? [] : [j])))]; // all, all but one, none, only one
  const specs = sets.flatMap((out) => {
    const gone = new Set(out.flatMap((i) => controls[i].columns)), columns = d.columns.flatMap((_, i) => (gone.has(i) ? [] : [i]));
    const without = out.map((i) => controls[i].label);
    return [{ without, calm: false, columns }, ...(d.influential ? [{ without, calm: true, columns }] : [])];
  });
  return { column, tied, controls, specs, every };
}

export const crosses = (v: Pick<Version, "lo" | "hi">) => v.lo <= 0 && v.hi >= 0;
export const isOwn = (h: Holds, v: Version) => !v.without.length && !v.calm && v.errors === h.own;

/** The versions left when some choices are held at what the model itself does. */
export const within = (h: Holds, held: Set<string>) => h.versions.filter((v) =>
  !v.without.some((c) => held.has("c:" + c)) && !(v.calm && held.has("rows")) && !(v.errors !== h.own && held.has("errors")));

export const errorsName = (e: string) => (e === "usual" ? "usual errors" : e === "cluster" ? "clustered errors" : `${e} errors`);

export type Verdict = { kind: "holds" | "size" | "mostly" | "flips" | "unclear" | "alone"; n: number; same: number; sure: number; min: number; max: number; driver?: string };

/** What the versions say together, and which single choice matters most when they don't agree. */
export function verdict(h: Holds, vs: Version[]): Verdict {
  const own = h.versions.find((v) => isOwn(h, v))!;
  const sign = Math.sign(own.est), agrees = (v: Version) => Math.sign(v.est) === sign, sure = (v: Version) => agrees(v) && !crosses(v);
  const n = vs.length, same = vs.filter(agrees).length, firm = vs.filter(sure).length;
  const est = vs.map((v) => v.est), out = { n, same, sure: firm, min: Math.min(...est), max: Math.max(...est) };
  const kind = n < 2 ? "alone" : crosses(own) ? "unclear" : firm === n ? (Math.max(...est.map(Math.abs)) > 2 * Math.min(...est.map(Math.abs)) ? "size" : "holds") : same < n ? "flips" : "mostly";
  if (kind === "alone" || kind === "holds") return { kind, ...out };

  // Split the versions by each choice in turn; the one with the widest gap is what the answer hangs on.
  const splits: [string, string, (v: Version) => boolean][] = [
    ...h.controls.map((c): [string, string, (v: Version) => boolean] => [`with ${c}`, "without it", (v) => !v.without.includes(c)]),
    [`on all ${h.n.toLocaleString("en-US")} rows`, `without the ${h.influential} most influential ones`, (v) => !v.calm],
    [`with ${errorsName(h.own)}`, `with ${errorsName(h.errors.find((e) => e !== h.own) ?? "")}`, (v) => v.errors === h.own],
  ];
  const mean = (x: Version[]) => x.reduce((a, v) => a + v.est, 0) / x.length;
  let driver: string | undefined, widest = kind === "size" ? 0 : 0.25;
  for (const [a, b, test] of splits) {
    const yes = vs.filter(test), no = vs.filter((v) => !test(v));
    if (!yes.length || !no.length) continue;
    if (kind === "size") {
      const gap = Math.abs(mean(yes) - mean(no));
      if (gap > widest) { widest = gap; driver = `The estimate averages ${g3(mean(yes))} ${a}, and ${g3(mean(no))} ${b}.`; }
      continue;
    }
    const y = yes.filter(sure).length, z = no.filter(sure).length, gap = Math.abs(y / yes.length - z / no.length);
    if (gap > widest) { widest = gap; driver = `The interval stays clear of zero in ${y} of ${yes.length} versions ${a}, and in ${z} of ${no.length} ${b}.`; }
  }
  return { kind, ...out, driver };
}

/** Rounded for reading: three significant digits. */
export const g3 = (v: number) => { const a = Math.abs(v); return a !== 0 && (a < 0.001 || a >= 1e5) ? v.toExponential(2) : Number(v.toPrecision(3)).toString(); };

export function sentence(h: Holds, v: Verdict): { head: string; text: string } {
  const own = h.versions.find((x) => isOwn(h, x))!, dir = own.est > 0 ? "positive" : "negative";
  const range = `Estimates run from ${g3(v.min)} to ${g3(v.max)}; this model says ${g3(own.est)}.`;
  switch (v.kind) {
    case "alone": return { head: "Nothing varies", text: "Every choice is held as it is in the model. Let at least one vary." };
    case "holds": return { head: "It holds", text: `All ${v.n} versions are ${dir}, and every 95% interval stays clear of zero. ${range}` };
    case "size": return { head: "The direction holds, the size doesn’t", text: `All ${v.n} versions are ${dir}, and every 95% interval stays clear of zero, but the largest estimate is more than twice the smallest. ${range}` };
    case "mostly": return { head: "The direction holds, the certainty doesn’t", text: `All ${v.n} versions are ${dir}, but the 95% interval stays clear of zero in ${v.sure} of them. ${range}` };
    case "flips": return { head: "It depends on the choices", text: `${v.same} of ${v.n} versions are ${dir}; the others point the other way. The 95% interval stays clear of zero in ${v.sure}. ${range}` };
    case "unclear": return { head: "The model itself isn’t sure", text: `Its 95% interval includes zero. ${v.sure ? `${v.sure} of ${v.n} versions give a clear ${dir} effect: be wary of picking one of those.` : `So do the intervals of all ${v.n} versions, or they point the other way.`} ${range}` };
  }
}

/** The check in words, to keep in the thread. It says how many versions there were, so nobody can report only the best. */
export function holdsNote(h: Holds, vs: Version[], held: Set<string>, model: string, step: number) {
  const v = verdict(h, vs), s = sentence(h, v), own = h.versions.find((x) => isOwn(h, x))!;
  const varied = [...h.controls.filter((c) => !held.has("c:" + c)).map((c) => `\`${c}\` in or out`),
    ...(h.influential && !held.has("rows") ? [`with or without the ${h.influential} most influential rows`] : []),
    ...(h.errors.length > 1 && !held.has("errors") ? [h.errors.map(errorsName).join(" or ")] : [])];
  return `**Does it hold?** The estimate for \`${h.term}\` in “${model}” ([[Step ${step}]]) is ${g3(own.est)} (95% interval ${g3(own.lo)} to ${g3(own.hi)}). Fitted ${v.n} ways: ${varied.join(", ")}.\n\n**${s.head}.** ${s.text}${v.driver ? ` ${v.driver}` : ""}`;
}
