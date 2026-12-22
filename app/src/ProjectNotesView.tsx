import { useState } from "react";
import type { Fact, State } from "./types";
import { MAX_FACT, MAX_FACTS } from "./projectNotes";
import { Icon } from "./icons";
import { ago, lathe } from "./ui";

export function ProjectNotesView({ s }: { s: State }) {
  const facts = s.workspace.facts;
  const [fresh, setFresh] = useState("");
  const add = () => { if (fresh.trim()) void lathe.addFact(fresh); setFresh(""); };
  return <div className="projectNotes">
    <section>
      <header className="p-h"><h2>Project notes</h2></header>
      <p className="lead">Every thread in this project starts with these. Write what the files don’t say: what a column means, a unit, a rule you follow.</p>
      <form className="fact-new" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={fresh} maxLength={MAX_FACT} placeholder="Income is net, yearly, in euros" aria-label="Something to know about this project" onChange={(e) => setFresh(e.target.value)} />
        <button className="btn sm" disabled={!fresh.trim() || facts.length >= MAX_FACTS}>{facts.length >= MAX_FACTS ? "Notes full" : "Add"}</button>
      </form>
      <div className="facts">{[...facts].reverse().map((f) => <FactRow key={f.id} f={f} />)}</div>
    </section>
  </div>;
}

function FactRow({ f }: { f: Fact }) {
  const [text, setText] = useState(f.text);
  const save = () => { if (!text.trim()) setText(f.text); else if (text !== f.text) void lathe.editFact(f.id, text); };
  return <div className="fact">
    <input value={text} maxLength={MAX_FACT} title={text} aria-label="What it knows" onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); setText(f.text); } }} />
    <small>{f.by === "ai" ? "Noted by the AI" : "You"} · {ago(f.at)}</small>
    <button className="icon-b" title="Forget this" aria-label={`Forget: ${f.text}`} onClick={() => lathe.forgetFact(f.id)}><Icon.x /></button>
  </div>;
}
