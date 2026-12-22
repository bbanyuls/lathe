import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { response, told } from "./MathView";
import type { Names } from "./links";
import type { Source } from "./trace";
import { Icon } from "./icons";
import { lathe } from "./ui";

type Option = { insert: string; name: string; detail: string };

/** Your own Markdown in the thread. Click to write; it saves as you type and an emptied note goes away. */
export function Note({ id, text, from, names, go, show }: { id: string; text: string; from: Source[]; names: Names; go: (link: string) => void; show: (step: string, raws: string[], model: boolean) => void }) {
  const [draft, setDraft] = useState<string | null>(text ? null : "");
  const area = useRef<HTMLTextAreaElement>(null);
  const [link, setLink] = useState<{ from: number; q: string } | null>(null); // a [[ being typed
  const [at, setAt] = useState(0);
  const { html, nums } = useMemo(() => response(text, from, names), [text, from, names]);
  const editing = draft !== null;

  // Placed before the next key press can land, or fast typing after picking a link ends up in the wrong spot.
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!editing) return;
    const el = area.current!;
    if (caret.current != null) { el.setSelectionRange(caret.current, caret.current); caret.current = null; }
    el.style.height = "auto"; el.style.height = el.scrollHeight + "px";
    el.parentElement!.scrollIntoView({ block: "nearest" });
  }, [draft, editing, link]);
  useEffect(() => { if (editing) { const el = area.current!; el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); } }, [editing]);
  useEffect(() => {
    if (!draft?.trim() || draft.trim() === text) return;
    const t = setTimeout(() => void lathe.editNote(id, draft), 300);
    return () => clearTimeout(t);
  }, [draft]);

  const starts = (o: Option) => o.name.toLowerCase().startsWith(link?.q.toLowerCase() ?? "");
  const options: Option[] = !link ? [] : [
    ...names.steps.map((s) => ({ insert: `step ${s.n}`, name: `Step ${s.n}`, detail: s.title })),
    ...names.tables.map((t) => ({ insert: t, name: t, detail: "table" })),
    ...names.threads.map((t) => ({ insert: t.title, name: t.title, detail: "thread" })),
  ].filter((o) => `${o.name} ${o.detail}`.toLowerCase().includes(link.q.toLowerCase()))
    .sort((a, b) => Number(starts(b)) - Number(starts(a))).slice(0, 7);
  const type = (el: HTMLTextAreaElement) => {
    setDraft(el.value);
    const open = /\[\[([^[\]\n]*)$/.exec(el.value.slice(0, el.selectionStart));
    setLink(open ? { from: open.index, q: open[1] } : null); setAt(0);
  };
  const choose = (o: Option) => {
    const el = area.current!, end = el.selectionStart, rest = el.value.slice(end).replace(/^\]\]/, "");
    const head = el.value.slice(0, link!.from) + `[[${o.insert}]]`;
    caret.current = head.length;
    setDraft(head + rest); setLink(null);
  };
  const close = () => { if (draft === null) return; void lathe.editNote(id, draft); setDraft(null); setLink(null); };

  if (editing) return (
    <div className="note editing">
      <textarea ref={area} value={draft} rows={1} aria-label="Note" placeholder="Write in Markdown. Type [[ to link a step, table or thread."
        onChange={(e) => type(e.currentTarget)}
        onBlur={() => { if (document.hasFocus()) close(); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setAt((at + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length); }
          else if (options.length && (e.key === "Enter" || e.key === "Tab")) { e.preventDefault(); choose(options[at]); }
          else if (e.key === "Escape") { e.stopPropagation(); if (link) setLink(null); else close(); }
          else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); close(); }
        }} />
      {options.length > 0 && <div className="link-menu" role="listbox">{options.map((o, i) => (
        <button key={o.insert + i} role="option" aria-selected={i === at} className={i === at ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}><b>{o.name}</b><span className="ell">{o.detail}</span></button>
      ))}</div>}
      <small>Goes into the script and the paper. The AI reads your notes too.</small>
    </div>
  );
  return (
    <div className="note" title="Click to edit" onClick={(e) => {
      const el = e.target as HTMLElement;
      const to = el.closest<HTMLElement>("[data-link]"), num = el.closest<HTMLElement>("[data-num]");
      if (to) return go(to.dataset.link!);
      const n = num && nums[Number(num.dataset.num)];
      if (n?.source?.step) return show(n.source.step, [n.source, ...n.also].map((x) => x.raw), !!n.source.model);
      if (!window.getSelection()?.toString()) setDraft(text);
    }} onMouseOver={(e) => { const num = (e.target as HTMLElement).closest<HTMLElement>("[data-num]"); if (num) num.title = told(nums[Number(num.dataset.num)]); }}>
      <div className="say" dangerouslySetInnerHTML={{ __html: html }} />
      <span className="note-acts">
        <button className="icon-btn" title="Edit note" onClick={(e) => { e.stopPropagation(); setDraft(text); }}><Icon.pencil /></button>
        <button className="icon-btn" title="Delete note" onClick={(e) => { e.stopPropagation(); void lathe.editNote(id, ""); }}><Icon.trash /></button>
      </span>
    </div>
  );
}
