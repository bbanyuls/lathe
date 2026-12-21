// Light syntax colouring. Everything is escaped first, so code from the AI can never inject HTML.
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

/** The AI's short answers: paragraphs, bullet lists, **bold** and `code`. Escaped first. */
export function prose(text: string): string {
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`); list = []; } };
  for (const block of text.split(/\n{2,}/)) {
    const rows = block.split("\n").filter((l) => l.trim());
    if (rows.length >= 2 && rows.every((l) => l.trim().startsWith("|"))) {
      flush();
      const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const body = rows.filter((l) => !/^\|?\s*:?-{2,}/.test(l.trim()));
      const [head, ...rest] = body.map(cells);
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rest.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    for (const l of block.split("\n")) {
      const item = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
      if (item) list.push(item[1]);
      else if (list.length && l.trim()) list[list.length - 1] += " " + l.trim();
      else if (l.trim()) { flush(); out.push(`<p>${inline(l)}</p>`); }
    }
    flush();
  }
  return out.join("");
}
