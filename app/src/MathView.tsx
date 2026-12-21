import { useMemo, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { prose } from "./paint";
import { toast } from "./ui";
import { Icon } from "./icons";

function render(tex: string, displayMode: boolean) {
  try {
    return katex.renderToString(tex, { displayMode, trust: false, maxExpand: 300, maxSize: 10, throwOnError: true });
  } catch { return null; }
}

// Keep code literals and prose separate from the trusted renderer's HTML.
function response(text: string) {
  const fragments: string[] = [];
  const marked = text.replaceAll("\uE000", "").replace(
    /`[^`\n]*`|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|\$\$([\s\S]+?)\$\$|(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g,
    (original, display, inline, block, dollar) => {
      if (original.startsWith("`")) return original;
      const tex = (display ?? inline ?? block ?? dollar).trim();
      const wide = !!(display || block);
      const html = render(tex, wide);
      if (!html) return original;
      const index = fragments.length;
      fragments.push(`<span class="formula-link${wide ? " wide" : ""}">${html}</span>`);
      return "\uE000" + index + "\uE000";
    });
  const html = prose(marked).replace(/\uE000(\d+)\uE000/g, (_, n) => fragments[Number(n)]);
  return html;
}

export function Answer({ text, suggest }: { suggest: (text: string) => void; text: string }) {
  const result = useMemo(() => response(text), [text]);
  const body = useRef<HTMLDivElement>(null);
  function quote() {
    const selection = window.getSelection();
    const excerpt = selection && body.current?.contains(selection.anchorNode) && body.current.contains(selection.focusNode)
      ? selection.toString().trim() : "";
    suggest((excerpt || text).split("\n").map(line => "> " + line).join("\n") + "\n\n");
  }
  return <article className="answer">
    <div className="speaker"><img src={new URL("./lathe.png", import.meta.url).href} alt="" />Lathe
      <span className="grow" />
      <button className="quote" title="Quote selected text or the entire answer" onMouseDown={e => e.preventDefault()} onClick={quote}>Quote</button>
      <button className="icon-btn" title="Copy answer" onClick={async () => { await navigator.clipboard.writeText(text); toast("Copied answer"); }}><Icon.copy /></button>
    </div>
    <div ref={body} className="say" dangerouslySetInnerHTML={{ __html: result }} />
  </article>;
}
