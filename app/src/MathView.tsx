import { useMemo } from "react";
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
  const formulas: string[] = [], fragments: string[] = [];
  const marked = text.replaceAll("\uE000", "").replace(
    /`[^`\n]*`|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|\$\$([\s\S]+?)\$\$|(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g,
    (original, display, inline, block, dollar) => {
      if (original.startsWith("`")) return original;
      const tex = (display ?? inline ?? block ?? dollar).trim();
      const wide = !!(display || block);
      const html = render(tex, wide);
      if (!html) return original;
      const index = formulas.push(tex) - 1;
      fragments.push(`<button class="formula-link${wide ? " wide" : ""}" data-formula="${index}" title="Open in LaTeX">${html}</button>`);
      return "\uE000" + index + "\uE000";
    });
  const html = prose(marked).replace(/\uE000(\d+)\uE000/g, (_, n) => fragments[Number(n)]);
  return { html, formulas };
}

export function Answer({ text, open }: { text: string; open: (tex: string) => void }) {
  const result = useMemo(() => response(text), [text]);
  return <article className="answer">
    <div className="speaker"><img src={new URL("./lathe.png", import.meta.url).href} alt="" />Lathe
      <button className="icon-btn" title="Copy answer" onClick={async () => { await navigator.clipboard.writeText(text); toast("Copied answer"); }}><Icon.copy /></button>
    </div>
    <div className="say" onClick={e => {
      const i = (e.target as Element).closest("button")?.dataset.formula;
      if (i !== undefined) open(result.formulas[Number(i)]);
    }} dangerouslySetInnerHTML={{ __html: result.html }} />
  </article>;
}

const examples = {
  Growth: String.raw`g = \left(\frac{Y_T}{Y_0}\right)^{1/T} - 1`,
  Regression: String.raw`y_i = \beta_0 + \beta_1 x_i + \varepsilon_i`,
  Mean: String.raw`\bar{x} = \frac{1}{n}\sum_{i=1}^{n} x_i`,
};

export function MathView({ tex, change, insert }: { tex: string; change: (s: string) => void; insert: (s: string) => void }) {
  const raw = tex.trim().replace(/^\$\$([\s\S]*)\$\$$|^\\\[([\s\S]*)\\\]$|^\\\(([\s\S]*)\\\)$|^\$([\s\S]*)\$$/, "$1$2$3$4");
  const html = useMemo(() => raw ? render(raw, true) : null, [raw]);
  return <div className="math-view">
    <h3>Equation preview</h3>
    <p>Click a formula in the conversation or write one below.</p>
    <div className="math-sheet" aria-live="polite">
      {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : raw ? "Check the brackets and LaTeX commands." : "Your equation will appear here."}
    </div>
    <label>LaTeX source<textarea value={tex} onChange={e => change(e.target.value)} spellCheck={false} placeholder={examples.Mean} /></label>
    <div className="math-actions">{Object.entries(examples).map(([label, sample]) =>
      <button className="btn sm" key={label} onClick={() => change(sample)}>{label}</button>)}</div>
    <div className="math-actions">
      <button className="btn" disabled={!tex} onClick={async () => { await navigator.clipboard.writeText(tex); toast("Copied LaTeX"); }}>Copy source</button>
      <button className="btn pri" disabled={!html} onClick={() => insert(raw)}>Add to message</button>
    </div>
    <p>For a full document with figures and tables, use Export → Paper.</p>
  </div>;
}
