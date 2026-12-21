import type { Step } from "./types";

/** What a built paper depends on: which steps are kept and their code. If this changes, the PDF is out of date. */
export const paperKey = (kept: Pick<Step, "id" | "code" | "status">[]) => kept.map((s) => `${s.id}:${s.code.length}:${s.status}`).join("|");
