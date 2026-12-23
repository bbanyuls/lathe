import { Icon } from "./icons";
import type { Settings, State } from "./types";
import { Menu, lathe } from "./ui";

/** How much the AI may do on its own, from least to most. */
export const LEVELS: [Settings["ask"], string, string][] = [
  ["talk", "Talk only", "Answers in words. No code runs."],
  ["always", "Ask every time", "You approve each step before it runs."],
  ["risky", "Ask when it matters", "Analysis just runs. Asks before writing files, going online, running programs or reading outside the project."],
  ["never", "Full access", "Runs everything without asking."],
];

export function Permissions({ s, privacy }: { s: State; privacy: () => void }) {
  const now = LEVELS.find(([id]) => id === s.settings.ask) ?? LEVELS[1];
  return <Menu align="right" className="compose-menu perms" button={(open, shown) => (
    <button className={`perm ${now[0] === "never" ? "full" : ""}`} title={`What the AI may do: ${now[2]}`} aria-label={`What the AI may do: ${now[1]}`} aria-haspopup="menu" aria-expanded={shown} onClick={open}><Icon.shield /><span>{now[1]}</span><Icon.down /></button>
  )}>{(close) => <>
    {LEVELS.map(([id, name, about]) => <button key={id} className="perm-i" role="menuitemradio" aria-checked={id === now[0]} onClick={() => { void lathe.settings({ ask: id }); close(); }}>
      <span><b>{name}</b><small>{about}</small></span>{id === now[0] && <Icon.check />}
    </button>)}
    <div className="m-sep" />
    <button className="m-i" onClick={() => { close(); privacy(); }}>What the AI sees<small>{s.settings.shareRows ? "Summaries and 20 rows" : "Columns only"}</small></button>
  </>}</Menu>;
}
