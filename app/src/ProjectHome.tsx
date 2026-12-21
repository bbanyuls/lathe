// The project at a glance: every thread with its newest plot, the question it started from and what the AI found,
// every model the project has fitted with its checks, and the data with where each saved table came from.
import { useEffect, useState } from "react";
import type { State, ThreadSummary } from "./types";
import { Icon } from "./icons";
import { ago, bytes, fileUrl, home, lathe, num, useLocal } from "./ui";

const LABEL: Record<string, string> = { r2: "R²", adj_r2: "Adj. R²", accuracy: "Accuracy", f1: "F1", auc: "AUC", rmse: "RMSE", mae: "MAE", aic: "AIC", bic: "BIC" };
const metric = ([k, v]: [string, number]) => `${LABEL[k] ?? k} ${Math.abs(v) >= 1000 ? num(Math.round(v)) : ["r2", "adj_r2", "accuracy", "f1", "auc"].includes(k) ? v.toFixed(3) : v.toPrecision(3)}`;
const LANG = { sql: "SQL", r: "R", python: "Python" } as const;
const plural = (n: number, one: string, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
/** The AI's answer without markdown marks, for a short preview. */
const plain = (t: string) => t.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();

export function ProjectHome({ s, open }: { s: State; open: (thread: string) => void }) {
  const [list, setList] = useState<ThreadSummary[] | null>(null);
  const [compact, setCompact] = useLocal("lathe.overview.list", false);
  const ws = s.workspace;
  // Read again whenever the project or any thread changes.
  const stamp = ws.threads.map((t) => `${t.id}:${t.updated}:${t.steps}`).join(",");
  useEffect(() => { let on = true; void lathe.overview().then((l) => on && setList(l)); return () => { on = false; }; }, [s.project.dir, stamp]);

  const files = s.project.files.filter((f) => !f.name.startsWith("data/derived/"));
  const models = (list ?? []).flatMap((t) => t.models.map((m) => ({ ...m, thread: t })));
  const py = ws.env.config.python, r = ws.env.config.r;
  return (
    <div className="home">
      <header className="home-h">
        <div>
          <h1>{s.project.name}</h1>
          <p className="dim">
            <span className="mono">{home(s.project.dir)}</span>
            <span>Python {ws.env.python.version || s.kernels.python.version} · {py.mode === "uv" ? "uv environment" : "system Python"}</span>
            <span>R {ws.env.r.version || s.kernels.r.version} · {r.mode === "project" ? "project library" : "shared library"}</span>
          </p>
        </div>
        <button className="btn pri" onClick={() => void lathe.newThread()}><Icon.plus />New thread</button>
      </header>

      <section>
        <div className="h-toolbar">
          <h2>Threads <i>{list?.length ?? ""}</i></h2>
          <div className="seg mini" role="group" aria-label="Thread layout">
            {(["Cards", "List"] as const).map(label => <button key={label} aria-pressed={compact === (label === "List")}
              className={compact === (label === "List") ? "on" : ""} onClick={() => setCompact(label === "List")}>{label}</button>)}
          </div>
        </div>
        {list && list.length === 0 && <p className="dim home-empty">No threads yet. Start one with a question about your data.</p>}
        <div className={compact ? "h-list" : "h-grid"}>
          {(list ?? []).map((t) => <ThreadCard compact={compact} key={t.id} t={t} here={t.id === ws.active} onOpen={() => open(t.id)} />)}
        </div>
      </section>

      {models.length > 0 && (
        <section>
          <h2>Models <i>{models.length}</i></h2>
          <table className="mt h-models">
            <thead><tr><th>Model</th><th>Thread</th><th className="num">Score</th><th>Checks</th></tr></thead>
            <tbody>
              {models.map((m, i) => (
                <tr key={i} onClick={() => open(m.thread.id)}>
                  <td><b>{m.name}</b><small className="dim">{m.target ? `predicts ${m.target} · ` : ""}{m.lang === "r" ? "R" : "Python"}</small></td>
                  <td className="dim ell">{m.thread.title}</td>
                  <td className="num">{m.metric ? metric(m.metric) : "–"}</td>
                  <td>{!m.checked ? <span className="dim">–</span> : m.problems ? <span className="m-flag warn">{m.problems} to check</span> : <span className="m-flag ok">✓ fine</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Data <i>{files.length + ws.saved.length + ws.connections.length || ""}</i></h2>
        <div className="h-data">
          {files.map((f) => <div className="h-row" key={f.name}><Icon.file /><span className="ell">{f.name}</span><span className="dim">{bytes(f.size)}</span></div>)}
          {ws.saved.map((t) => {
            const from = ws.threads.find((x) => x.id === t.thread);
            return (
              <div className="h-row" key={t.name}><Icon.keep /><span className="ell mono">{t.name}</span>
                <span className="dim ell">{num(t.rows)} × {t.cols} · made in {from ? <button className="link" onClick={() => open(t.thread)}>{from.title}</button> : "a deleted thread"}, step “{t.step}”</span>
              </div>
            );
          })}
          {ws.connections.map((c) => <div className="h-row" key={c.id}><Icon.db /><span className="ell mono">{c.name}</span><span className="dim ell">{c.label} · {plural(c.tables.length, "table")}</span></div>)}
          {!files.length && !ws.saved.length && !ws.connections.length && <p className="dim home-empty">No data yet. Drop CSV, Parquet or database files on the window.</p>}
        </div>
      </section>
    </div>
  );
}

function ThreadCard({ t, here, onOpen, compact }: { compact: boolean; t: ThreadSummary; here: boolean; onOpen: () => void }) {
  const problems = t.models.reduce((n, m) => n + m.problems, 0);
  return (
    <button className={`h-card ${here ? "here" : ""}`} onClick={onOpen}>
      {!compact && <Preview t={t} key={t.plot} />}
      <div className="h-body">
        <b className="h-title">{t.title}</b>
        {t.answer ? <p className="h-ans">{plain(t.answer)}</p> : t.question && t.question !== t.title ? <p className="h-ans dim">“{t.question}”</p> : null}
        <div className="h-meta">
          <span>{plural(t.steps, "step")}</span>
          {t.models.length > 0 && <span>{plural(t.models.length, "model")}</span>}
          {problems > 0 && <span className="m-flag warn">{problems} to check</span>}
          {t.errors > 0 && <span className="h-err">{plural(t.errors, "error")}</span>}
          {t.paper && <span className="h-paper" title={`Paper built ${ago(t.paper.built)}`}><Icon.doc />PDF</span>}
          <span className="grow" />
          <span className="dim">{ago(t.updated)}</span>
        </div>
      </div>
    </button>
  );
}

function Preview({ t }: { t: ThreadSummary }) {
  const [failed, setFailed] = useState(false);
  if (t.plot && !failed) return <div className="h-plot">
    <img src={fileUrl(t.plot)} alt={`Latest plot for ${t.title}`} loading="lazy" onError={() => setFailed(true)} />
  </div>;

  const model = t.models.at(-1), table = t.output;
  if (model || table) {
    const headline = model ? (model.metric ? metric(model.metric) : model.name) : table?.name;
    const caption = model
      ? [model.metric && model.name !== t.title && model.name, model.target && `Predicts ${model.target}`].filter(Boolean).join(" · ")
      : table && `${plural(table.rows, "row")} × ${plural(table.cols, "column")}`;
    return (
      <div className="h-plot h-result">
        <span>{model ? <><Icon.plot />Model · {LANG[model.lang]}</> : <><Icon.table />Table</>}</span>
        <strong className="ell" title={headline}>{headline}</strong>
        {caption && <small className="ell" title={caption}>{caption}</small>}
      </div>
    );
  }

  if (t.outline.length) return (
    <ol className="h-plot h-outline">
      {t.outline.map((o, i) => <li key={i} className={o.status}><span className="n">{i + 1}</span><span className="ell">{o.title}</span><span className="lang">{LANG[o.lang]}</span></li>)}
      {t.steps > t.outline.length && <li className="more">{t.steps - t.outline.length} more</li>}
    </ol>
  );
  return <div className="h-plot h-result h-chat"><span><Icon.thread />{t.question || t.answer ? "Conversation" : "Start a question"}</span></div>;
}
