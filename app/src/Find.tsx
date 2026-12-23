import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { num, unfold } from "./ui";

const paintWith = (all: Range[], at: Range[]) => { CSS.highlights.set("found", new Highlight(...all)); CSS.highlights.set("found-at", new Highlight(...at)); };

/** Find in the thread, like a browser's: marks every match and steps through them. */
export function Find({ close, changed }: { close: () => void; changed: unknown }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [found, setFound] = useState<Range[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const again = () => input.current?.select(); addEventListener("lathe-find", again); return () => { removeEventListener("lathe-find", again); paintWith([], []); }; }, []);
  // Before the next key is handled, so Enter right after typing steps through these matches and not the last word's.
  useLayoutEffect(() => {
    const out: Range[] = [], needle = q.toLowerCase(), root = document.querySelector(".thread .col");
    if (needle && root) for (const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); walk.nextNode();) {
      const text = walk.currentNode.textContent!.toLowerCase();
      if (walk.currentNode.parentElement?.closest("[aria-hidden], .katex-mathml, .acts, .ins")) continue;
      for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) { const r = document.createRange(); r.setStart(walk.currentNode, i); r.setEnd(walk.currentNode, i + needle.length); out.push(r); }
    }
    setFound(out);
  }, [q, changed]);
  const here = found.length ? at % found.length : 0;
  useEffect(() => {
    paintWith(found, found.length ? [found[here]] : []);
    const match = found[here], area = document.querySelector(".thread > .scroll");
    if (!match || !area) return;
    const parent = match.startContainer.parentElement;
    const look = () => {
      const box = match.getBoundingClientRect(), view = area.getBoundingClientRect();
      if (box.top < view.top + 60 || box.bottom > view.bottom - 40) area.scrollTop += box.top - view.top - view.height / 2; // no animation: it's a key press
    };
    if (parent && !match.getClientRects().length) { unfold(parent); const next = requestAnimationFrame(look); return () => cancelAnimationFrame(next); }
    look();
  }, [found, here]);
  const step = (by: number) => { if (found.length) setAt((here + by + found.length) % found.length); };
  return <div className="find-bar" role="search">
    <Icon.search />
    <input ref={input} autoFocus value={q} placeholder="Find in this thread" aria-label="Find in this thread" onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={(e) => {
      if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
      if (e.key === "Escape") { e.stopPropagation(); close(); }
    }} />
    <span className="dim" role="status">{q ? (found.length ? `${num(here + 1)} of ${num(found.length)}` : "None") : ""}</span>
    <button className="icon-b" title="Previous  ⇧↵" disabled={!found.length} onClick={() => step(-1)}><Icon.down className="down" /></button>
    <button className="icon-b" title="Next  ↵" disabled={!found.length} onClick={() => step(1)}><Icon.down /></button>
    <button className="icon-b" title="Close  Esc" onClick={close}><Icon.x /></button>
  </div>;
}
