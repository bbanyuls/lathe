// Light syntax colouring. Everything is escaped first, so code from the AI can never inject HTML.
import { nameOf, target, type Names } from "./links";
import { fileUrl } from "./fileUrl";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const KW: Record<string, RegExp> = {
  sql: /\b(SELECT|FROM|WHERE|BETWEEN|AND|OR|NOT|IN|ORDER BY|GROUP BY|AS|JOIN|LEFT|ON|LIMIT|WITH|CASE|WHEN|THEN|ELSE|END|DISTINCT|HAVING|select|from|where|and|or|as|join|on|group by|order by|limit|with)\b/g,
  r: /\b(library|function|if|else|for|in|TRUE|FALSE|NULL|NA)\b|\|&gt;|&lt;-/g,
  python: /\b(import|from|as|def|return|for|in|if|else|elif|None|True|False|lambda|with|print)\b/g,
};

function line(text: string, lang: string) {
  let s = esc(text);
  const c = lang === "sql" ? s.indexOf("--") : s.search(/(^|\s)#/);
  let comment = "";
  if (c >= 0) { comment = `<i class="cm">${s.slice(c)}</i>`; s = s.slice(0, c); }
  s = s.replace(/("[^"]*"|'[^']*')/g, '<i class="st">$1</i>');
  s = s.replace(/(?<![\w#">.])(\d+(\.\d+)?)(?![\w"])/g, '<i class="nu">$1</i>');
  if (KW[lang]) s = s.replace(KW[lang], '<i class="kw">$&</i>');
  s = s.replace(/\b([a-zA-Z_][\w.]*)(?=\()/g, '<i class="fn">$1</i>');
  return s + comment;
}

export function paint(code: string, lang: string): string {
  if (lang !== "qmd") return code.split("\n").map((l) => line(l, lang)).join("\n");
  let inside: string | null = null;
  return code.split("\n").map((l) => {
    const fence = l.match(/^```(\{(\w+)[^}]*\})?/);
    if (fence) { inside = fence[2] ?? null; return `<i class="fence">${esc(l)}</i>`; }
    if (inside) return line(l, inside);
    if (/^(---|title:|format:)/.test(l)) return `<i class="cm">${esc(l)}</i>`;
    if (l.startsWith("## ")) return `<i class="h">${esc(l)}</i>`;
    return `<i class="prose">${esc(l)}</i>`;
  }).join("\n");
}

const attr = (s: string) => esc(s).replace(/"/g, "&quot;");

/** Markdown for answers and notes: headings, paragraphs, lists, quotes, tables, code, **bold**, *italic* and [[links]]. Escaped first. */
export function prose(text: string, names?: Names): string {
  const style = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\s](?:[^*]*[^*\s])?)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>");
  const inline = (s: string) => s.split(/(`[^`]+`|\[\[[^[\]\n]+\]\]|!?\[[^\]\n]*\]\([^)\s]+\))/).map((part, i) => {
    if (!(i % 2)) return style(part);
    if (part.startsWith("`")) return `<code>${esc(part.slice(1, -1))}</code>`;
    if (part.startsWith("[[")) {
      const [raw, label] = part.slice(2, -2).split("|");
      // [[figure 4]]: the figure step 4 drew, inside the answer. Outside Lathe there is no picture to show, so it stays words.
      const fig = /^\s*(?:figure|fig\.?|chart|figura|gráfico|grafico)\s+(\d+)(?:\.(\d+))?\s*$/i.exec(raw);
      if (fig) {
        const step = names?.steps.find((x) => x.n === Number(fig[1])), file = step?.plots?.[Number(fig[2] ?? 1) - 1];
        if (!step || !file) return esc(label?.trim() || "");
        return `<button type="button" class="fig-in" data-link="${step.n}" title="Open step ${step.n}"><img src="${attr(fileUrl(file))}" alt="${attr(label?.trim() || step.title)}"></button>`;
      }
      const t = names && target(raw, names);
      return t ? `<button type="button" class="wl" data-link="${attr(raw)}">${esc(label?.trim() || nameOf(t))}</button>` : esc(part);
    }
    const m = /^!?\[([^\]]*)\]\((.+)\)$/.exec(part)!;
    return `<span class="ext" title="${attr(m[2])}">${style(m[1] || m[2])}</span>`;
  }).join("");
  const out: string[] = [];
  let list: string[] = [], tag = "ul";
  const flush = () => { if (list.length) { out.push(`<${tag}>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</${tag}>`); list = []; } };
  text.split(/^((?:```|~~~)[^\n]*\n[\s\S]*?(?:^(?:```|~~~)[ \t]*$|$(?![\s\S])))/m).forEach((piece, i) => {
    if (i % 2) {
      const [open, ...rest] = piece.split("\n");
      const lang = open.slice(3).trim().toLowerCase();
      out.push(`<pre class="code">${rest.slice(0, /^(```|~~~)/.test(rest.at(-1) ?? "") ? -1 : undefined).map((l) => (KW[lang] ? line(l, lang) : esc(l))).join("\n")}</pre>`);
      return;
    }
    for (const block of piece.split(/\n{2,}/)) {
      const rows = block.split("\n").filter((l) => l.trim());
      if (rows.length >= 2 && rows.every((l) => l.trim().startsWith("|"))) {
        const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const body = rows.filter((l) => !/^\|?\s*:?-{2,}/.test(l.trim()));
        const [head, ...rest] = body.map(cells);
        out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rest.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
        continue;
      }
      if (rows.length && rows.every((l) => l.startsWith(">"))) { out.push(`<blockquote>${rows.map((l) => inline(l.replace(/^>\s?/, ""))).join("<br>")}</blockquote>`); continue; }
      for (const l of rows) {
        const head = l.match(/^(#{1,6})\s+(.*)/), item = l.match(/^\s*([-*•]|\d+\.)\s+(.*)/);
        if (head) { flush(); const h = `h${Math.min(4, head[1].length + 1)}`; out.push(`<${h}>${inline(head[2])}</${h}>`); }
        else if (item) { const next = /\d/.test(item[1]) ? "ol" : "ul"; if (next !== tag) flush(); tag = next; list.push(item[2]); }
        else if (list.length) list[list.length - 1] += " " + l.trim();
        else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) out.push("<hr>");
        else out.push(`<p>${inline(l)}</p>`);
      }
      flush();
    }
  });
  return out.join("");
}
