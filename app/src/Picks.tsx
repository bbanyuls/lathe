/** Names offered while you type, under a note or above the message box. */
export type Pick = { insert: string; name: string; detail: string };

/** The best few for what's typed: that very name, then names that start with it, then the rest. */
export function match(all: Pick[], q: string, most = 7): Pick[] {
  const typed = q.toLowerCase(), rank = (o: Pick) => { const n = o.name.toLowerCase(); return n === typed ? 0 : n.startsWith(typed) ? 1 : 2; };
  return all.filter((o) => `${o.name} ${o.detail}`.toLowerCase().includes(typed)).sort((a, b) => rank(a) - rank(b)).slice(0, most);
}

export function Picks({ options, at, choose, above }: { options: Pick[]; at: number; choose: (o: Pick) => void; above?: boolean }) {
  return options.length === 0 ? null : <div className={`link-menu ${above ? "above" : ""}`} id={above ? "composer-picks" : undefined} role="listbox">{options.map((o, i) => (
    <button id={above ? "composer-pick-" + i : undefined} key={o.insert + i} role="option" aria-selected={i === at} className={i === at ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}><b>{o.name}</b><span className="ell">{o.detail}</span></button>
  ))}</div>;
}
