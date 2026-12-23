import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { trace, type Num, type Source } from "./trace";
import katex from "katex";
import "katex/dist/katex.min.css";
import { prose } from "./paint";
import { settle } from "./settle";
import type { Names } from "./links";
import { toast } from "./ui";
import { Icon } from "./icons";
import { AnswerTables, framed } from "./Share";
import type { Spent } from "./types";
import { short, spent } from "./Usage";

function render(tex: string, displayMode: boolean, output: "htmlAndMathml" | "mathml") {
  try {
    return katex.renderToString(tex, { displayMode, output, trust: false, maxExpand: 300, maxSize: 10, throwOnError: true });
  } catch { return null; }
}

/** from: what numbers can be traced to; null leaves numbers alone and writes formulas any browser can draw, for documents that leave Lathe. */
// Keep code literals and prose separate from the trusted renderer's HTML.
export function response(text: string, from: Source[] | null, names?: Names, output: "htmlAndMathml" | "mathml" = from ? "htmlAndMathml" : "mathml") {
  const nums: Num[] = [];
  const fragments: string[] = [];
  const marked = text.replaceAll("\uE000", "").replace(
    /```[\s\S]*?```|`[^`\n]*`|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|\$\$([\s\S]+?)\$\$|(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g,
    (original, display, inline, block, dollar) => {
      if (original.startsWith("`")) return original;
      const tex = (display ?? inline ?? block ?? dollar).trim();
      const wide = !!(display || block);
      const html = render(tex, wide, output);
      if (!html) return original;
      const index = fragments.length;
      fragments.push(`<span class="formula-link${wide ? " wide" : ""}">${html}</span>`);
      return "\uE000" + index + "\uE000";
    });
  // Mark the numbers in the text itself: never inside a tag, code, an entity or a formula.
  const html = prose(marked, names).split(/(<pre[\s\S]*?<\/pre>|<button[\s\S]*?<\/button>|<code>[\s\S]*?<\/code>|<[^>]+>|&\w+;|\uE000\d+\uE000)/).map((part, i) => {
    if (i % 2 || !from) return part;
    let out = "", at = 0;
    for (const n of trace(part, from)) {
      out += part.slice(at, n.start) + `<button type="button" class="nref${n.source ? "" : " lost"}" data-num="${nums.length}">${n.text}</button>`;
      at = n.end; nums.push(n);
    }
    return out + part.slice(at);
  }).join("")
    // A number is a button, and a line can break beside a button: keep "$" and "(" or "%" and ")" on its line.
    .replace(/([$€£(]*)(<button type="button" class="nref[^>]*>[^<]*<\/button>)([%).,;:]*)/g, (all, before, number, after) => before || after ? `<span class="nobr">${all}</span>` : number)
    .replace(/\uE000(\d+)\uE000/g, (_, n) => fragments[Number(n)]);
  return { html, nums };
}

export const told = (n: Num) => !n.source ? "No step above printed this"
  : n.also.length ? `Fits ${[n.source, ...n.also].slice(0, 4).map((s) => `${s.raw} (${s.where})`).join(" and ")}` : `${n.source.raw === n.text ? "" : `${n.source.raw}, `}from ${n.source.where}`;

type Preview = { el: HTMLElement; n: Num };

function SourcePreview({ el, n, close }: Preview & { close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = box.current!;
    if (!el.isConnected) return close();
    tip.showPopover({ source: el });
    // The focused control can also handle Escape, but the app should not stop the analysis.
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close();
    }
    window.addEventListener("keydown", escape, true);
    // Tabbing to a number can scroll it into view after focus.
    if (!el.matches(":focus-visible")) window.addEventListener("scroll", close, true);
    return () => {
      tip.hidePopover();
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("scroll", close, true);
    };
  }, [el, close]);
  const matches = n.source ? [n.source, ...n.also] : [];
  const shared = matches.every(s => s.where === n.source?.where);
  return <div ref={box} role="tooltip" popover="manual" className="source-preview">
    {!n.source ? <span>No step above printed {n.text}.</span> : <>
      {matches.length > 1 && <strong>{matches.length} possible matches for {n.text}</strong>}
      {shared
        ? <div><code>{matches.slice(0, 4).map(s => s.raw).join(", ")}</code><span>{n.source.where}</span></div>
        : matches.slice(0, 4).map(s => <div key={s.raw}><code>{s.raw}</code><span>{s.where}</span></div>)}
      {matches.length > 4 && <span>+{matches.length - 4} more matches</span>}
    </>}
  </div>;
}

/** An answer as it is being written: no buttons, and its numbers are checked once it's whole. */
export function Writing({ text, names }: { text: string; names: Names }) {
  const { html } = useMemo(() => response(settle(text), null, names, "htmlAndMathml"), [text, names]);
  return <article className="answer brief" aria-busy="true"><div className="say" dangerouslySetInnerHTML={{ __html: html }} /></article>;
}

/** `brief`: said on the way, with more to come, so it has no buttons of its own. */
export function Answer({ text, used, from, suggest, show, names, go, last, brief }: { last: boolean; brief?: boolean; names: Names; used?: Spent; go: (link: string) => void; suggest: (text: string) => void; text: string; from: Source[]; show: (step: string, raws: string[], model: boolean) => void }) {
  const { html, nums } = useMemo(() => { const r = response(text, from, names); return { ...r, html: framed(r.html) }; }, [text, from, names]);
  const lost = [...new Set(nums.filter((n) => !n.source).map((n) => n.text))];
  const numAt = (e: React.SyntheticEvent) => { const el = (e.target as HTMLElement).closest<HTMLElement>("[data-num]"); return el ? { el, n: nums[Number(el.dataset.num)] } : null; };
  const [preview, setPreview] = useState<Preview | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  useLayoutEffect(closePreview, [html, closePreview]);
  const body = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  function quote() {
    const selection = window.getSelection();
    const excerpt = selection && body.current?.contains(selection.anchorNode) && body.current.contains(selection.focusNode)
      ? selection.toString().trim() : "";
    suggest((excerpt || text).split("\n").map(line => "> " + line).join("\n") + "\n\n");
  }
  return <article className={`answer ${last ? "last" : ""} ${brief ? "brief" : ""}`} aria-label="Answer">
    <div ref={body} className="say" dangerouslySetInnerHTML={{ __html: html }}
      onMouseOver={e => setPreview(numAt(e))} onMouseOut={closePreview}
      onFocus={e => {
        const x = numAt(e);
        if (!x) return;
        x.el.setAttribute("aria-label", `${x.n.text}, ${told(x.n)}`);
        if (x.el.matches(":focus-visible")) setPreview(x);
      }}
      onBlur={closePreview}
      onClick={(e) => { closePreview(); const link = (e.target as HTMLElement).closest<HTMLElement>("[data-link]"); if (link) return go(link.dataset.link!); const x = numAt(e); if (!x) return; if (x.n.source?.step) show(x.n.source.step, [x.n.source, ...x.n.also].map((s) => s.raw), !!x.n.source.model); else toast(x.n.source ? `${x.n.text}: ${told(x.n)}` : `No step above printed ${x.n.text}`); }} />
    {preview && <SourcePreview {...preview} close={closePreview} />}
    <AnswerTables within={body} html={html} />
    {(!brief || lost.length > 0) && <div className="answer-foot">{nums.length > 0 && <p className="traced">
      {lost.length === 0 ? <><Icon.check />{nums.length === 1 ? "The number appears" : `All ${nums.length} numbers appear`} in the results above.</>
        : <><span>No step above printed <b>{lost.slice(0, 4).join(", ")}</b>{lost.length > 4 ? ` and ${lost.length - 4} more` : ""}.</span>
          <button onClick={() => suggest(`No step printed ${lost.join(", ")} from your answer. Work ${lost.length === 1 ? "it" : "them"} out in a step so I can see where ${lost.length === 1 ? "it comes" : "they come"} from, and correct the answer if needed.`)}>Ask to show the working</button></>}
    </p>}
      <span className="answer-acts">
        {used && <span className="used" title={spent(used)}>{short(used.read + used.again + used.wrote)} tokens</span>}
        <button title="Quote the selected text, or the whole answer" onMouseDown={e => e.preventDefault()} onClick={quote}>Quote</button>
        <button title="Copy the answer" onClick={copy}>{copied ? <><Icon.check />Copied</> : "Copy"}</button>
      </span>
    </div>}
  </article>;
}
