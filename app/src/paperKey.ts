import type { Item, Step } from "./types";

const digest = (t: string) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

/** What a built paper depends on: the conversation, your notes and the kept steps. If this changes, the PDF is out of date. */
export const paperKey = (kept: Pick<Step, "id" | "code" | "status">[], items: Item[]) => [
  items.filter((i) => i.kind !== "note").length,
  ...items.flatMap((i) => (i.kind === "note" && i.text ? [digest(i.text)] : [])),
  ...kept.map((s) => `${s.id}:${s.code.length}:${s.status}`),
].join("|");
