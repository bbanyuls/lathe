import type { Item, Step } from "./types";

/** What a built paper depends on: the conversation and kept steps. If this changes, the PDF is out of date. */
export const paperKey = (kept: Pick<Step, "id" | "code" | "status">[], items: Item[]) => items.length + "|" + kept.map((s) => `${s.id}:${s.code.length}:${s.status}`).join("|");
