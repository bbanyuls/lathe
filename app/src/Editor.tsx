import { useLayoutEffect, useRef } from "react";
import type { StepLang } from "./types";
import { paint } from "./paint";
import { modKey } from "./ui";

/** A small code editor: a text box over its own coloured copy. It grows with the code; ⌘↵ runs it. */
export function Editor({ lang, code, edit, run, label, placeholder, focus }: { lang: StepLang; code: string; edit: (t: string) => void; run: () => void; label: string; placeholder?: string; focus?: boolean }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = area.current!; el.style.height = "0"; el.style.height = el.scrollHeight + "px"; }, [code]);
  return <div className="ed">
    <pre aria-hidden dangerouslySetInnerHTML={{ __html: paint(code, lang) + "\n" }} />
    <textarea ref={area} aria-label={label} value={code} spellCheck={false} placeholder={placeholder} autoFocus={focus} onChange={(e) => edit(e.target.value)} onKeyDown={(e) => {
      if (e.key === "Enter" && modKey(e)) { e.preventDefault(); e.stopPropagation(); run(); }
      if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); document.execCommand("insertText", false, "  "); }
    }} />
  </div>;
}
