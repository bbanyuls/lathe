// Which steps are out of date. A step remembers the version of each table it read. If an earlier step
// has since made a newer version (it was rerun or edited), the step's results no longer follow from the
// steps above it: the "hidden state" problem notebooks are known for. Later steps changing a table don't count.
import type { Step, Table } from "./types";

export type Stale = { step: string; table: string; by: string };

/** For each done step that read an outdated table: which table, and which earlier step changed it. */
export function staleSteps(order: Step[], tables: Record<string, Table>, steps: Record<string, Step>): Map<string, Stale> {
  const out = new Map<string, Stale>();
  for (const s of order) {
    if (s.status !== "done" || !s.read) continue;
    for (const [name, version] of Object.entries(s.read)) {
      const t = tables[name];
      const maker = t?.madeBy ? steps[t.madeBy] : undefined;
      if (t && maker && t.version !== version && maker.n < s.n) { out.set(s.id, { step: s.id, table: name, by: maker.id }); break; }
      // A step that reads what a stale step made is stale too, even though that table looks current.
      const up = maker && out.get(maker.id);
      if (up && maker.n < s.n) { out.set(s.id, { step: s.id, table: name, by: maker.id }); break; }
    }
  }
  return out;
}
