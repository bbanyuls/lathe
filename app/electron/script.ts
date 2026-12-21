// Turns the kept steps into one Quarto file that reruns the analysis from the top.
// R and Python chunks share tables through reticulate: R reads py$name, Python reads r.name.
import type { Item, Step } from "../src/types.js";
import { relink, type Names } from "../src/links.js";

export function toQuarto(title: string, kept: Step[], items: Item[], steps: Record<string, Step>, names: Names): string {
  const keep = new Set(kept.map((s) => s.id));
  const linked = new Set<number>(); // steps the text points at get an anchor on their heading
  const text = (md: string) => relink(md, names, (t, label) => {
    if (t.kind !== "step" || !keep.has(t.id)) return t.kind === "table" ? `\`${label}\`` : label;
    linked.add(t.n);
    return `[${label}](#step-${t.n})`;
  });
  const words = new Map<Item, string>(items.flatMap((i) => (i.kind === "say" || i.kind === "note" ? [[i, text(i.text)] as const] : [])));
  const home: Record<string, "r" | "python"> = {}; // which language last wrote each table
  let duckdb = false;
  const out: string[] = [`---`, `title: "${title.replace(/"/g, "'")}"`, `format: html`, `---`, ``];

  for (const item of items) {
    const said = words.get(item);
    if (said !== undefined) { out.push(said, ""); continue; }
    if (item.kind !== "step" || !keep.has(item.id)) continue;
    const s = steps[item.id];
    const lang = s.lang === "r" ? "r" : "python";
    const handoff = s.uses.filter((t) => home[t] && home[t] !== lang)
      .map((t) => (lang === "r" ? `${t} <- py$${t}` : `${t} = r.${t}`));
    let body = s.code.trim();
    if (s.lang === "sql") {
      const pre = duckdb ? "" : "import duckdb\n";
      duckdb = true;
      body = `${pre}${s.saveAs ? `${s.saveAs} = ` : ""}duckdb.sql("""\n${body}\n""").df()${s.saveAs ? "" : ".head(20)"}`;
    }
    out.push(`## ${s.title}${linked.has(s.n) ? ` {#step-${s.n}}` : ""}`, "", "```{" + lang + "}", ...handoff, body, "```", "");
    for (const t of s.made) home[t.name] = lang;
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
