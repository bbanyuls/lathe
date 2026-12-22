// The Python that draws a chart you put together by hand, so it can become a step of the thread.
// Its names start with _ so it neither overwrites yours nor lists them as tables.
import type { ChartColumn, ChartSpec, ChartStyle } from "./types";

const AGG = { avg: "mean", median: "median", sum: "sum" }, WORD = { avg: "Average", median: "Median", sum: "Total" };
export const measure = (s: ChartSpec) => WORD[s.agg ?? "avg"];
export const titleOf = (s: ChartSpec) => s.kind === "hist" ? `Distribution of ${s.x}` : s.kind === "scatter" ? `${s.y} against ${s.x}` : `${measure(s)} ${s.y} by ${s.x}`;

export function chartCode(table: string, s: ChartSpec, cols: ChartColumn[], unit?: string, style?: ChartStyle): string {
  const x = JSON.stringify(s.x), y = JSON.stringify(s.y ?? ""), kind = cols.find((c) => c.name === s.x)?.kind;
  const number = (c: string) => `_d[${c}] = pd.to_numeric(_d[${c}], errors="coerce")`;
  const start = ["import matplotlib.pyplot as plt"], color = style?.color ? `, color=${JSON.stringify(style.color)}` : "";
  const end = [...(style?.title.trim() ? [`_ax.set_title(${JSON.stringify(style.title.trim())})`] : []), ...(style && !style.grid ? ["_ax.grid(False)"] : []), "plt.tight_layout()", "plt.show()"];
  const labels = (a: string, b: string) => `_ax.set(xlabel=${a}, ylabel=${b})`;
  if (s.kind === "hist") return [...start, `_d = ${table}[[${x}]].copy()`, number(x), `_d = _d.dropna()`, `print(_d[${x}].describe())`, `_fig, _ax = plt.subplots()`, `_ax.hist(_d[${x}], bins=20${color})`, labels(x, `"Rows"`), ...end].join("\n");
  if (s.kind === "scatter") {
    const logs = [s.logX && x, s.logY && y].filter(Boolean) as string[];
    return [...start, ...(logs.length ? ["import numpy as np"] : []), `_d = ${table}[[${x}, ${y}]].copy()`, number(x), number(y), `_d = _d.dropna()`,
      ...logs.map((c) => `_d = _d[_d[${c}] > 0]`), `_r = ${s.logX ? `np.log(_d[${x}])` : `_d[${x}]`}.corr(${s.logY ? `np.log(_d[${y}])` : `_d[${y}]`})`, `print(f"r = {_r:.3f} from {len(_d)} pairs")`,
      `_fig, _ax = plt.subplots()`, `_ax.scatter(_d[${x}], _d[${y}], s=18, alpha=.7${color})`, ...(s.logX ? [`_ax.set_xscale("log")`] : []), ...(s.logY ? [`_ax.set_yscale("log")`] : []), labels(x, y), ...end].join("\n");
  }
  const agg = AGG[s.agg ?? "avg"], ylabel = JSON.stringify(`${measure(s)} ${s.y}`);
  const head = [...start, `_d = ${table}[[${x}, ${y}]].copy()`, number(y)];
  if (s.kind === "trend") {
    const code = { day: "D", week: "W", month: "M", quarter: "Q", year: "Y" }[unit ?? "day"] ?? "D";
    return [...head, ...(kind === "date" ? [`_d[${x}] = pd.to_datetime(_d[${x}]).dt.to_period("${code}").dt.start_time`] : [number(x)]), `_d = _d.dropna()`,
      `_line = _d.groupby(${x})[${y}].agg(["${agg}", "count"])`, `print(_line)`, `_fig, _ax = plt.subplots()`, `_ax.plot(_line.index, _line["${agg}"]${color})`, labels(x, ylabel), ...end].join("\n");
  }
  return [...head, `_d = _d.dropna()`, `_g = _d.groupby(${x})[${y}].agg(["${agg}", "count", "sem"])`, `_g = _g.nlargest(12, "count").sort_values("${agg}")`, `print(_g)`, `_fig, _ax = plt.subplots()`,
    s.agg === "sum" ? `_ax.barh(_g.index.astype(str), _g["sum"]${color})` : s.agg === "median" ? `_ax.plot(_g["median"], _g.index.astype(str), "o"${color})` : `_ax.errorbar(_g["mean"], _g.index.astype(str), xerr=1.96 * _g["sem"], fmt="o"${color})  # about 95% intervals`,
    labels(ylabel, x), ...end].join("\n");
}
