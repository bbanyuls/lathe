// A new version of Lathe: one quiet line at the foot of the sidebar, and Settings → About.
import { useEffect, useState } from "react";
import type { State, Update } from "./types";
import { Icon } from "./icons";
import { lathe, plain, toast } from "./ui";

export function useUpdate() {
  const [u, set] = useState<Update | null>(null);
  useEffect(() => { void lathe.update().then(set); return lathe.onUpdate(set); }, []);
  return u;
}
const fail = (e: unknown) => toast(plain(e));
const working = (s: State) => s.agent.status === "working" || Object.values(s.steps).some((x) => x.status === "running");

function Next({ s, u }: { s: State; u: Update }) {
  if (u.status === "available") return <button className="btn sm" onClick={() => lathe.updateDownload().catch(fail)}>Download</button>;
  if (u.status === "ready") return <button className="btn sm pri" disabled={working(s)} title={working(s) ? "When the work in this thread is done" : "Your threads are saved"} onClick={() => lathe.updateRestart().catch(fail)}>Restart</button>;
  return null;
}
const title = (u: Update) => u.status === "ready" ? `Restart to get ${u.next}` : u.status === "downloading" ? `Downloading ${u.next}` : `Version ${u.next} is out`;
const Bar = ({ u }: { u: Update }) => u.status === "downloading" ? <div className="meter" role="progressbar" aria-label="Downloading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.percent ?? 0}><i style={{ width: `${u.percent ?? 0}%` }} /></div> : null;

export function UpdateRow({ s }: { s: State }) {
  const u = useUpdate();
  if (!u || !["available", "downloading", "ready"].includes(u.status)) return null;
  return <div className="update" role="status"><div className="rt"><b>{title(u)}</b>{u.status !== "downloading" && <button className="link" onClick={() => lathe.updateNotes()}>What’s new</button>}<Bar u={u} /></div><Next s={s} u={u} /></div>;
}

export function About({ s }: { s: State }) {
  const u = useUpdate(), [busy, setBusy] = useState(false);
  if (!u) return null;
  const found = ["available", "downloading", "ready"].includes(u.status);
  return <>
    <h2>About</h2>
    <div className="s-row"><div className="rt"><b>Lathe {u.version}</b><small>{found ? title(u) : u.status === "off" ? "Run from its source, so it updates with the source" : u.failed ? "Couldn’t look for a new version. It tries again every hour" : u.checked ? "This is the newest version" : "Looks for a new version every hour"}</small><Bar u={u} /></div>
      {found ? <Next s={s} u={u} /> : u.status !== "off" && <button className="btn sm" disabled={busy} onClick={async () => { setBusy(true); await lathe.updateLook(); setBusy(false); }}>{busy && <span className="spin" />}Look now</button>}</div>
    <div className="s-row"><div className="rt"><b>What’s new</b><small>Every version and what changed in it</small></div><button className="btn sm ghost" onClick={() => lathe.updateNotes()}>Read<Icon.link /></button></div>
    <p className="lead">Lathe asks GitHub which version is newest and sends nothing about you or your work. Nothing downloads until you say so.</p>
  </>;
}
