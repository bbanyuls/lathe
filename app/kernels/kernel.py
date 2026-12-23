"""Lathe's Python kernel: one JSON command per line on stdin, one JSON reply per line on stdout.

ops:
  run   {code, lang: "python" | "sql", save_as?}  run code, keep state between runs
  run   {…, trial: true}                          the same, but leave tables, variables, packages and random numbers as they were
  load  {name, path}                              read a table another language made (Parquet or CSV)
  export {name, format}                           write a table for the other language, only when it needs it
  save  {name, path}                              write a table into the project as Parquet
  attach {name, kind, target}                     open a database read-only for SQL steps (duckdb, sqlite, postgres, mysql)
  detach {name}
  design {step, index}                            the columns of a model a step logged, and what can be varied about it
  refit {step, index, column, versions}           fit that model again with columns or rows left out
  peek  {sql, n}                                  run a query only to look at it; nothing is kept
"""
import ast, contextlib, copy, importlib, importlib.util, io, json, math, os, random, re, sys, time, traceback, warnings

# A Python without what the kernel needs says so, instead of failing on import; Lathe offers to install it.
_missing = [m for m in ("pandas", "duckdb", "matplotlib") if importlib.util.find_spec(m) is None]
if _missing:
    sys.stdout.write(json.dumps({"ready": False, "missing": _missing, "version": sys.version.split()[0]}) + "\n")
    sys.exit(0)

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
# Quiet by default: a grid to read values from, no box and no tick marks, and the title where reading starts.
plt.rcParams.update({"axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False, "axes.grid": True, "grid.linewidth": .8,
                     "xtick.major.size": 0, "ytick.major.size": 0, "xtick.minor.size": 0, "ytick.minor.size": 0, "xtick.major.pad": 6, "ytick.major.pad": 6,
                     "font.size": 10, "axes.titlesize": 12, "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.titlepad": 14, "axes.labelpad": 8,
                     "lines.linewidth": 2, "lines.solid_capstyle": "round", "lines.solid_joinstyle": "round", "legend.frameon": False, "figure.figsize": (7, 4.4)})
# The font of the page around it, where there is one, with matplotlib's own for the signs it lacks.
_fonts = {f.name for f in matplotlib.font_manager.fontManager.ttflist}
plt.rcParams["font.family"] = [f for f in ("Segoe UI", "Arial", "Liberation Sans") if f in _fonts][:1] + ["DejaVu Sans"]
import duckdb
import pandas as pd
import numpy as np
with contextlib.suppress(Exception):
    np.set_printoptions(legacy="1.25")  # print 0.9, not np.float64(0.9)

sys.stdin.reconfigure(encoding="utf-8")  # Lathe writes UTF-8; Windows would read it as cp1252 and break "é"
OUT = sys.stdout
sys.stdout = sys.stderr  # stray prints from libraries must never break the protocol
WORK = sys.argv[1]
PLOTS, TABLES = os.path.join(WORK, "plots"), os.path.join(WORK, "tables")
os.makedirs(PLOTS, exist_ok=True); os.makedirs(TABLES, exist_ok=True)

ns: dict = {"__name__": "__main__", "pd": pd}  # log_model is added once it's defined
seen: dict = {}  # name -> copy of the table as it was after the last step, to spot changes
pd.set_option("display.width", 120); pd.set_option("display.max_columns", 20)


def one_line_warning(message, category, filename, lineno, line=None):
    """A warning on one line, naming the line of the step it came from, so the window can set it apart."""
    where = f", line {lineno}" if filename == "<step>" else ""
    return f"Warning: {' '.join(str(message).split())} ({category.__name__}{where})\n"


warnings.formatwarning = one_line_warning


FIGURE_FILES: list = []  # what the current step drew


def finish(fig):
    """What a style sheet can't say, as it depends on what was drawn. Only what is still at its default is touched."""
    from matplotlib.container import BarContainer
    from matplotlib.patches import PathPatch, Rectangle
    from matplotlib.path import Path
    fig.canvas.draw()
    edge = fig.get_facecolor()
    for ax in fig.axes:
        if ax.name != "rectilinear" or not ax.axison:
            continue
        for dots in ax.collections:  # a thin ring keeps dots that overlap apart
            if isinstance(dots, matplotlib.collections.PathCollection) and len(dots.get_offsets()) > 1 and len(dots.get_edgecolors()) <= 1:
                dots.set_edgecolor(edge)
                dots.set_linewidth(.6)
        bars = [c for c in ax.containers if isinstance(c, BarContainer) and len(c)]
        if not bars:
            continue
        flat = bars[0].orientation == "horizontal"
        (ax.yaxis if flat else ax.xaxis).grid(False)  # names need no grid
        if sum(1 for t in ax.texts if t.get_text().strip()) >= sum(len(c) for c in bars):
            ax.grid(False)  # nor do bars with their values written on them
        if flat:
            ax.spines["left"].set_visible(True)
            ax.spines["bottom"].set_visible(False)
        # Rounded where a bar ends, square where it starts. Not for stacks, histograms or thin bars.
        boxes = sorted((r for c in bars for r in c if isinstance(r, Rectangle)), key=lambda r: r.get_y() if flat else r.get_x())
        starts = [r.get_x() if flat else r.get_y() for r in boxes]
        along = [(r.get_y(), r.get_y() + r.get_height()) if flat else (r.get_x(), r.get_x() + r.get_width()) for r in boxes]
        touching = any(b[0] - a[1] < 1e-9 * max(1, abs(b[0])) for a, b in zip(along, along[1:]))
        stacked = any(starts)
        if stacked or (touching and len(bars) == 1):
            for r in boxes:
                r.set_edgecolor(edge)
                r.set_linewidth(.8)
        if touching or stacked or len(boxes) > 60 or "log" in (ax.get_xscale(), ax.get_yscale()):
            continue
        # Worked out in inches, so corners are round, and kept as shares of the axes, which move when the margins are trimmed.
        corner, size = np.array([ax.bbox.x0, ax.bbox.y0]) / fig.dpi, np.array([ax.bbox.width, ax.bbox.height]) / fig.dpi
        for r in boxes:
            (x0, y0), (x1, y1) = r.get_transform().transform([(0, 0), (1, 1)]) / fig.dpi
            if flat:
                x0, x1, y0, y1 = y0, y1, x0, x1  # drawn as if upright, then turned back
            c = min(.045, abs(x1 - x0) / 4, abs(y1 - y0))
            if c < .015 or r.get_hatch() or not r.get_visible():
                continue
            v, h = (c if y1 > y0 else -c), (c if x1 > x0 else -c)
            points = [(x0, y0), (x0, y1 - v), (x0, y1), (x0 + h, y1), (x1 - h, y1), (x1, y1), (x1, y1 - v), (x1, y0), (x0, y0)]
            codes = [Path.MOVETO, Path.LINETO, Path.CURVE3, Path.CURVE3, Path.LINETO, Path.CURVE3, Path.CURVE3, Path.LINETO, Path.CLOSEPOLY]
            spots = (np.array([(b, a) if flat else (a, b) for a, b in points]) - corner) / size
            end = PathPatch(Path(spots, codes), transform=ax.transAxes, facecolor=r.get_facecolor(),
                            edgecolor=r.get_edgecolor(), linewidth=r.get_linewidth(), zorder=r.get_zorder(),
                            clip_on=bool(spots.min() < 0 or spots.max() > 1))  # cut where the axis starts above zero
            ax.add_artist(end)
            r.set_visible(False)
    if len(fig.axes) == 1 and fig.axes[0].get_title(loc="left"):  # over the names of the bars, not beside them
        ax = fig.axes[0]
        box, names = ax.get_window_extent(), ax.yaxis.get_tightbbox(fig.canvas.get_renderer())
        if names is not None and names.x0 < box.x0:
            ax.set_title(ax.get_title(loc="left"), loc="left", x=(names.x0 - box.x0) / box.width)


def collect(*_, **__):
    """Save the open figures and close them, as a notebook does, so what is drawn next starts on a clean figure."""
    for num in plt.get_fignums():
        with contextlib.suppress(Exception):  # looks never stop a step
            finish(plt.figure(num))
        path = os.path.join(PLOTS, f"{RUN}-{len(FIGURE_FILES)}.{FIGURES}")
        plt.figure(num).savefig(path, dpi=216, bbox_inches="tight")
        FIGURE_FILES.append(path)
    plt.close("all")


plt.show = collect


def frames():
    return {k: v for k, v in ns.items() if isinstance(v, pd.DataFrame) and not k.startswith("_")}


def describe(name, df):
    return {"name": name, "rows": int(df.shape[0]), "cols": int(df.shape[1]),
            "columns": [{"name": str(c), "type": str(t)} for c, t in df.dtypes.items()]}


def _num(x):
    x = float(x)
    return x if math.isfinite(x) else None


def profile(df, bins=24, most=200):
    """Per column: missing, distinct, and either the distribution (numbers, times) or the most common values."""
    out = []
    for c in list(df.columns)[:most]:
        s = df[c]
        d = {"name": str(c), "type": str(s.dtype), "missing": int(s.isna().sum()), "distinct": None, "kind": "other"}
        try:
            d["distinct"] = int(s.nunique(dropna=True))
        except TypeError:
            pass
        v = s.dropna()
        if pd.api.types.is_bool_dtype(s):
            d["kind"] = "cat"
            d["top"] = [[str(k), int(n)] for k, n in v.value_counts().head(5).items()]
        elif pd.api.types.is_numeric_dtype(s):
            d["kind"] = "num"
            v = v.astype(float)
            v = v[np.isfinite(v)]
            if len(v):
                q = np.quantile(v, [0.25, 0.5, 0.75])
                d.update(min=_num(v.min()), max=_num(v.max()), mean=_num(v.mean()), sd=_num(v.std()) if len(v) > 1 else None,
                         q1=_num(q[0]), median=_num(q[1]), q3=_num(q[2]))
                k = int(min(bins, max(1, d["distinct"] or 1)))
                if np.all(v == np.round(v)) and 1 < v.max() - v.min() + 1 <= 60:
                    k = int(v.max() - v.min() + 1)  # whole numbers in a small range: one bin per value
                d["hist"] = [int(x) for x in np.histogram(v, bins=k)[0]]
        elif pd.api.types.is_datetime64_any_dtype(s):
            d["kind"] = "time"
            if len(v):
                d.update(min=str(v.min()), max=str(v.max()))
                d["hist"] = [int(x) for x in np.histogram(v.astype("int64"), bins=bins)[0]]
        else:
            d["kind"] = "cat"
            d["top"] = [[str(k), int(n)] for k, n in v.astype(str).value_counts().head(5).items()]
        out.append(d)
    return out


CUT: dict = {}  # table -> how many rows there were before the query's LIMIT cut it, for tables made by this step
LOOPS: set = set()  # names this step's loops leave behind: `for g, part in d.groupby(...)`


def changed_tables(step):
    out = []
    for name, df in frames().items():
        old = seen.get(name)
        if old is not None and old.shape == df.shape and old.equals(df):
            continue
        if old is None and name in LOOPS:
            seen[name] = df.copy()
            continue
        diff = None
        if old is not None:
            diff = {"cols_before": int(old.shape[1]), "rows_before": int(old.shape[0]), "rows_after": int(df.shape[0]),
                    "added_columns": [str(c) for c in df.columns if c not in old.columns],
                    "removed_columns": [str(c) for c in old.columns if c not in df.columns]}
        seen[name] = df.copy()
        out.append({**describe(name, df), "diff": diff, **({"of": CUT[name]} if name in CUT else {})})
    return out


MODELS: list = []  # what log_model() recorded during the current step
FITS: dict = {}  # step -> the fitted models it logged, in the same order, so they can be fitted again another way
STEP = ""  # the step that is running
RUN = ""  # this run of it
FIGURES = "png"  # or "pdf", for print


def _number(v):
    try:
        v = float(v)
        return v if math.isfinite(v) else None
    except (TypeError, ValueError):
        return None


def _sig(xs, most=1500):
    """At most `most` evenly spaced values, at 4 significant figures: enough to draw and check, small to send."""
    xs = np.asarray(xs, dtype=float)
    if len(xs) > most:
        xs = xs[np.linspace(0, len(xs) - 1, most).astype(int)]
    return [float(f"{v:.4g}") if math.isfinite(v) else None for v in xs]


def _coefs(model):
    """statsmodels: estimate, 95% interval and p-value per term."""
    try:
        ci = np.asarray(model.conf_int(0.05))
        names = list(getattr(model.model, "exog_names", None) or [f"x{i}" for i in range(len(model.params))])
        est, p, se, stat = (np.asarray(v, dtype=float) for v in (model.params, model.pvalues, model.bse, model.tvalues))
        return [{"term": str(t), "est": _number(est[i]), "se": _number(se[i]), "stat": _number(stat[i]), "lo": _number(ci[i][0]), "hi": _number(ci[i][1]), "p": _number(p[i])}
                for i, t in enumerate(names[:40])]
    except Exception:
        return None


def log_model(name, model=None, *, X_test=None, y_test=None, metrics=None, params=None, task=None, target=None):
    """Record a fitted model so Lathe can compare it with the others under Results.
    With a scikit-learn model and a test set, the usual metrics are worked out here. statsmodels results work too."""
    m, p, coefs, resid = {}, {}, None, None
    if model is not None and hasattr(model, "predict") and X_test is not None and y_test is not None:
        from sklearn import metrics as sk
        pred = model.predict(X_test)
        if task is None:
            task = "classification" if hasattr(model, "predict_proba") or getattr(model, "_estimator_type", "") == "classifier" else "regression"
        if task == "classification":
            m["accuracy"] = sk.accuracy_score(y_test, pred)
            m["f1"] = sk.f1_score(y_test, pred, average="binary" if len(set(y_test)) == 2 else "macro")
            if hasattr(model, "predict_proba") and len(set(y_test)) == 2:
                m["auc"] = sk.roc_auc_score(y_test, model.predict_proba(X_test)[:, 1])
        else:
            m["r2"] = sk.r2_score(y_test, pred)
            m["rmse"] = sk.mean_squared_error(y_test, pred) ** 0.5
            m["mae"] = sk.mean_absolute_error(y_test, pred)
            pred = np.asarray(pred, dtype=float).ravel()
            resid = {"fitted": _sig(pred), "resid": _sig(np.asarray(y_test, dtype=float).ravel() - pred), "test": True}
        if target is None and hasattr(y_test, "name"):
            target = y_test.name
    elif model is not None and hasattr(model, "rsquared"):  # statsmodels OLS and friends
        task = task or "regression"
        m.update(r2=model.rsquared, adj_r2=model.rsquared_adj, aic=model.aic, bic=model.bic)
        target = target or getattr(getattr(model, "model", None), "endog_names", None)
        coefs = _coefs(model)
        if hasattr(model, "fittedvalues") and hasattr(model, "resid"):
            resid = {"fitted": _sig(model.fittedvalues), "resid": _sig(model.resid), "test": False}
    elif model is not None and hasattr(model, "aic"):
        m.update(aic=model.aic, bic=getattr(model, "bic", None))
        coefs = _coefs(model)
    if model is not None and hasattr(model, "get_params"):
        p.update({k: v for k, v in model.get_params(deep=False).items() if isinstance(v, (int, float, str, bool)) or v is None})
        p = {"model": type(model).__name__, **dict(list(p.items())[:10])}
    elif model is not None:  # statsmodels wraps its results: name the model (OLS, Logit), not the wrapper
        p["model"] = type(getattr(model, "model", model)).__name__
    m.update(metrics or {}); p.update(params or {})
    n = len(y_test) if y_test is not None else _number(getattr(model, "nobs", None))
    FITS.setdefault(STEP, []).append(model)
    robust = getattr(model, "cov_type", None)  # statsmodels: "nonrobust", "HC3", "HAC", "cluster", …
    robust = str(robust) if robust and robust != "nonrobust" else None
    MODELS.append({"name": str(name), "lang": "python", "task": task or "", "target": str(target or ""),
                   "metrics": {k: v for k, v in ((k, _number(v)) for k, v in m.items()) if v is not None},
                   "params": {k: (v if isinstance(v, (int, float, bool)) or v is None else str(v)) for k, v in p.items()},
                   "n": int(n) if n is not None else None, "coefs": coefs, "resid": resid, "robust": robust if coefs else None,
                   "k": len(coefs) if coefs else (int(np.size(getattr(model, "coef_", []))) + 1 if hasattr(model, "coef_") else None)})


REFITS = {"OLS", "Logit", "Probit", "Poisson", "GLM"}


def _refittable(step, index):
    """A logged model with its data, checked to be one whose refits mean what they say. Raises ValueError with the reason."""
    fits = FITS.get(step, [])
    if index >= len(fits):
        raise LookupError("not in memory")
    fit = fits[index]
    model = getattr(fit, "model", None)
    kind = type(model).__name__
    if kind not in REFITS or not hasattr(model, "exog"):
        raise ValueError("This works for linear, logistic and count regressions: OLS, Logit, Probit, Poisson and GLM from statsmodels.")
    # statsmodels fills in weights of 1 when there are none; only real weights and offsets are in the way.
    nothing = {"offset": 0, "exposure": 0, "weights": 1, "freq_weights": 1, "var_weights": 1, "n_trials": 1}
    extra = model._get_init_kwds()
    special = [k for k, none in nothing.items() if extra.get(k) is not None and np.any(np.asarray(extra[k]) != none)]
    if special or getattr(fit, "cov_type", "nonrobust") not in ("nonrobust", "HC0", "HC1", "HC2", "HC3", "cluster"):
        raise ValueError(f"This doesn't work yet for a model with {' and '.join(special) or fit.cov_type + ' errors'}.")
    if fit.cov_type == "cluster" and np.ndim((fit.cov_kwds or {}).get("groups")) != 1:
        raise ValueError("This doesn't work yet for errors clustered in more than one way.")
    X = np.asarray(model.exog, dtype=float)
    if np.linalg.matrix_rank(X) < X.shape[1]:
        raise ValueError("Some terms of this model are exact combinations of others, so it can't be refitted one term at a time.")
    return fit, model, X, np.asarray(model.endog, dtype=float)


def _influential(fit, X):
    """Rows with a Cook's distance above 4/n, the usual rule of thumb. None when it can't be worked out."""
    try:
        if type(fit.model).__name__ == "OLS":
            h = np.einsum("ij,ij->i", X @ np.linalg.inv(X.T @ X), X)
            e = np.asarray(fit.resid, dtype=float)
            d = e**2 / (X.shape[1] * (e @ e) / (len(e) - X.shape[1])) * h / (1 - h) ** 2
        else:
            d = np.asarray(fit.get_influence().cooks_distance[0], dtype=float)
        return d > 4 / len(d)
    except Exception:
        return None


def design(step, index):
    """What a logged model is made of: its columns, and what else about it can be varied."""
    fit, model, X, _ = _refittable(step, index)
    out = _influential(fit, X)
    if out is not None and out.any() and np.linalg.matrix_rank(X[~out]) < X.shape[1]:
        out = None  # without those rows some term can't be estimated at all
    formula = hasattr(model, "formula")
    names = [str(c) for c in model.exog_names]
    # In a formula, the levels of a category are one term: C(g)[T.b] and C(g)[T.c] both belong to C(g).
    terms = [re.sub(r"\[[^\]]*\]", "", c) if formula else c for c in names]
    own = "usual" if fit.cov_type == "nonrobust" else fit.cov_type
    return {"ok": True, "columns": names, "terms": terms, "formula": formula, "n": len(X), "influential": int(out.sum()) if out is not None else 0,
            "own": own, "errors": list(dict.fromkeys([own, "usual", "HC3"])) if type(model).__name__ == "OLS" and own != "cluster" else [own]}


def refit(step, index, column, versions, seconds=20):
    """Fit the model again with some columns or rows left out. Each version answers with one estimate per kind of error."""
    import warnings
    fit, model, X, y = _refittable(step, index)
    out, end, results = _influential(fit, X), time.time() + seconds, []
    init = {k: v for k, v in model._get_init_kwds().items() if k == "family" and v is not None}
    groups = np.asarray(fit.cov_kwds["groups"]) if fit.cov_type == "cluster" else None
    for v in versions:
        if results and time.time() > end:
            break
        rows = ~out if v["calm"] else np.ones(len(y), dtype=bool)
        made = []
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                again = type(model)(y[rows], X[rows][:, v["columns"]], **init)
                at = v["columns"].index(column)
                for kind in v["errors"]:
                    how = {} if kind == "usual" else {"cov_type": kind}
                    if kind == "cluster":
                        how["cov_kwds"] = {"groups": groups[rows]}
                    r = again.fit(**how, **({} if type(model).__name__ in ("OLS", "GLM") else {"disp": 0}))
                    if not getattr(r, "converged", (getattr(r, "mle_retvals", None) or {}).get("converged", True)):
                        break
                    lo, hi = np.asarray(r.conf_int(0.05))[at]
                    one = {"errors": kind, "est": _number(r.params[at]), "lo": _number(lo), "hi": _number(hi), "p": _number(r.pvalues[at]), "n": int(rows.sum())}
                    if None not in one.values():
                        made.append(one)
        except Exception:
            made = []
        results.append(made)
    return {"ok": True, "results": results}


MODEL_TITLES = {"OLS": "Linear regression", "WLS": "Weighted linear regression", "Logit": "Logistic regression", "Probit": "Probit regression", "Poisson": "Poisson regression"}
TEST_TITLES = {"TtestResult": "t-test", "PearsonRResult": "Pearson correlation", "SignificanceResult": "Rank correlation", "MannwhitneyuResult": "Mann–Whitney U test",
               "WilcoxonResult": "Wilcoxon signed-rank test", "KruskalResult": "Kruskal–Wallis test", "F_onewayResult": "One-way ANOVA", "ShapiroResult": "Shapiro–Wilk test",
               "Chi2ContingencyResult": "Chi-squared test", "Power_divergenceResult": "Chi-squared test", "KstestResult": "Kolmogorov–Smirnov test",
               "LeveneResult": "Levene test", "BartlettResult": "Bartlett test", "NormaltestResult": "Normality test"}


def stats_of(value):
    """A fitted statsmodels model or a scipy test, as what a reader looks for: its estimates and a few facts. None for anything else."""
    fact = lambda label, v: [] if v is None else [{"label": label, "value": v}]
    kind = type(value)
    if kind.__module__.startswith("scipy.stats") and np.ndim(getattr(value, "statistic", [0])) == 0 and np.ndim(getattr(value, "pvalue", [0])) == 0:
        facts = fact("Statistic", _number(value.statistic))
        df = getattr(value, "df", getattr(value, "dof", None))
        facts += fact("df", _number(df) if np.ndim(df) == 0 else None) + fact("p", _number(value.pvalue))
        with contextlib.suppress(Exception):
            ci = [_number(x) for x in value.confidence_interval(0.95)]
            if None not in ci:
                facts += fact("95% interval", ci)
        return {"title": TEST_TITLES.get(kind.__name__, re.sub(r"_?(Result|_)$", "", kind.__name__)), "facts": facts}
    model = getattr(value, "model", None)
    if not kind.__module__.startswith("statsmodels") or not hasattr(value, "params") or model is None:
        return None
    coefs, name = _coefs(value), type(model).__name__
    if not coefs:
        return None
    get = lambda k: _number(getattr(value, k, None))
    facts = fact("n", get("nobs"))
    if hasattr(value, "rsquared"):
        facts += fact("R²", get("rsquared")) + fact("Adj. R²", get("rsquared_adj"))
        with contextlib.suppress(Exception):
            facts += fact(f"F({value.df_model:g}, {value.df_resid:g})", get("fvalue")) + fact("p of F", get("f_pvalue"))
        facts += fact("Residual SE", _number(math.sqrt(value.scale)))
    else:
        for label, k in (("Pseudo R²", "prsquared"), ("Deviance", "deviance"), ("Log-likelihood", "llf"), ("AIC", "aic")):
            with contextlib.suppress(Exception):
                facts += fact(label, get(k))
    robust = getattr(value, "cov_type", "nonrobust")
    notes = [f"{robust} standard errors"] if robust != "nonrobust" else []
    if np.size(value.params) > len(coefs):
        notes.append(f"The first {len(coefs)} of {np.size(value.params)} terms")
    if (getattr(value, "mle_retvals", None) or {}).get("converged") is False:
        notes.append("The fit did not converge")
    return {"title": MODEL_TITLES.get(name, name), "about": str(getattr(model, "formula", None) or f"Outcome: {model.endog_names}"),
            "coefs": coefs, "stat": "t" if getattr(value, "use_t", False) else "z", "facts": facts, "note": ". ".join(notes)}


def evaluate(node, space):
    """The value of an expression. For `fit.summary()`, the fitted model too: its summary is only text."""
    of = lambda n: eval(compile(ast.Expression(n), "<step>", "eval"), space)
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "summary" and not node.args and not node.keywords:
        fit = of(node.func.value)
        return fit.summary(), fit
    value = of(node)
    return value, value


def is_print(node):
    """`print(x)`, with nothing else in it: it shows x as the last line of a step would."""
    return isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "print" and len(node.args) == 1 and not node.keywords and not isinstance(node.args[0], ast.Starred)


def show(value, fit, buf, blocks, most, printed=False):
    """Print a value, and remember where in the output a table or a statistical result is."""
    start, stats = buf.tell(), None
    table = isinstance(value, (pd.DataFrame, pd.Series))
    if not table:
        with contextlib.suppress(Exception):
            stats = stats_of(fit)
    if table:  # the text is what the AI reads, and what numbers in answers are traced to
        text = value.to_string(max_rows=12) if isinstance(value, pd.DataFrame) and not printed else str(value)
    elif stats and value is fit and hasattr(fit, "summary"):
        text = str(fit.summary())  # a fitted model prints as "<… object at 0x10…>"
    else:
        text = str(value) if printed or stats else repr(value)
    print(text, file=buf)
    if type(value).__name__ == "SimpleTable" and len(value.data) > 1 and not str(value.data[0][0]).strip():  # fit.summary().tables[1]
        head, *rows = [[str(c).strip() for c in row] for row in value.data]
        table, value = True, pd.DataFrame(rows, columns=head)
    if table:
        blocks.append((start, buf.tell(), {"kind": "table", "table": shown(value, most)}))
    elif stats:
        blocks.append((start, buf.tell(), {"kind": "stats", "stats": stats}))


def run_python(code, buf, space, blocks, most):
    """Run the code in a namespace, and show its last line and what it prints."""
    tree, waiting = ast.parse(code), []
    LOOPS.update(n.id for loop in ast.walk(tree) if isinstance(loop, ast.For) for n in ast.walk(loop.target) if isinstance(n, ast.Name))

    def flush():
        if waiting:
            exec(compile(ast.Module(list(waiting), tree.type_ignores), "<step>", "exec"), space)
            waiting.clear()

    for i, node in enumerate(tree.body):
        value = node.value if isinstance(node, ast.Expr) else None
        printed = value is not None and "print" not in space and is_print(value)
        if not printed and (value is None or i < len(tree.body) - 1):
            waiting.append(node)
            continue
        flush()
        result, fit = evaluate(value.args[0] if printed else value, space)
        if printed or (result is not None and not quiet(result)):
            show(result, fit, buf, blocks, most, printed)
    flush()


def in_order(blocks, text):
    """The whole output as blocks: tables and results where they came, and the text between them."""
    out, at = [], 0
    for start, end, block in [*blocks, (len(text), len(text), None)]:
        if text[at:start].strip():
            out.append({"kind": "text", "text": text[at:start]})
        if block:
            out.append({**block, "text": text[start:end]})
        at = end
    return out


ns["log_model"] = log_model

# One DuckDB connection for the whole session, so attached databases stay attached.
CON = duckdb.connect()
registered: set = set()


def sync_frames():
    """Every data frame in the session is a table SQL can read, under its own name."""
    current = frames()
    for name in list(registered - current.keys()):
        with contextlib.suppress(Exception):
            CON.unregister(name)
        registered.discard(name)
    for name, df in current.items():
        CON.register(name, df)
        registered.add(name)


def quiet(value):
    """The last line returned a matplotlib object (a title, a line, a list of bars): that's a plot call, not a result."""
    first = value[0] if isinstance(value, (list, tuple)) and value else value
    return type(first).__module__.startswith("matplotlib")


def rows_before_limit(code, rows):
    """How many rows a query had before its last LIMIT cut it, or None if it cut nothing. A top ten (ORDER BY … LIMIT 10) is whole as it is."""
    end = re.search(r"\blimit\s+(\d+)\s*;?\s*$", re.sub(r"--[^\n]*", "", code), re.I)
    if not end or rows != int(end[1]) or re.search(r"\border\s+by\b[^()]*$", end.string[:end.start()], re.I):
        return None
    with contextlib.suppress(duckdb.Error):  # a query that can't stand inside another
        total = CON.sql(f"select count(*) from ({end.string[:end.start()]})").fetchall()[0][0]
        return int(total) if total > rows else None


def run_sql(code, save_as, buf, blocks, most):
    sync_frames()
    rel = CON.sql(code)
    if rel is None:
        print("Done.", file=buf)
        return
    result = rel.df()
    if save_as:
        ns[save_as] = result
        CUT.update({save_as: total} if (total := rows_before_limit(code, len(result))) else {})
    show(result, None, buf, blocks, most)


def own_copy(value):
    """A copy of a list, dict, array or column, so changing it in place can't reach the original. Tables are put back instead."""
    if isinstance(value, (list, dict, set, np.ndarray, pd.Series)):
        with contextlib.suppress(Exception):  # it may hold something that can't be copied, such as an open file
            return copy.deepcopy(value)
    return value


def attempt(code, lang, buf, blocks, most):
    """Run code on the session's tables and variables, then put everything back."""
    words = set(re.findall(r"\w+", code))
    space = {k: own_copy(v) if k in words else v for k, v in ns.items()}
    chance, chance_np, folder = random.getstate(), np.random.get_state(), os.getcwd()
    try:
        with plt.rc_context():
            if lang != "sql":
                return run_python(code, buf, space, blocks, most)
            sync_frames()
            CON.begin()
            try:
                return run_sql(code, None, buf, blocks, most)
            finally:
                with contextlib.suppress(Exception):
                    CON.rollback()
    finally:
        random.setstate(chance); np.random.set_state(chance_np); os.chdir(folder)
        FITS.pop("", None)
        for name, df in frames().items():
            old = seen.get(name)
            if old is not None and not (old.shape == df.shape and old.equals(df)):
                ns[name] = old.copy()


def shown(value, most=200):
    """A table to look at: its size, column types and first rows. A meaningful index becomes columns."""
    df = value.to_frame("value" if value.name is None else value.name) if isinstance(value, pd.Series) else value
    if not isinstance(df.index, pd.RangeIndex) and (df.index.name or df.index.nlevels > 1 or not pd.api.types.is_numeric_dtype(df.index) or isinstance(value, pd.Series)):
        with contextlib.suppress(Exception):
            df = df.reset_index() if df.index.name or df.index.nlevels > 1 else df.rename_axis("").reset_index()
    return {**describe("trial", df), "sample": df.head(most).to_csv(index=False)}


def sql(statement, params=None):
    """Run a statement and read its whole result; DuckDB 2 blocks the connection until a result is consumed."""
    return CON.execute(statement, params or []).fetchall()


def seconds(col):
    """Seconds since 1970 in UTC, whatever unit pandas stores the times in (pandas 3 uses microseconds)."""
    if col.dt.tz is not None:
        col = col.dt.tz_convert("UTC").dt.tz_localize(None)
    return (col - pd.Timestamp(0)) / pd.Timedelta(seconds=1)


def quote(s):
    return "'" + str(s).replace("'", "''") + "'"


def attach(name, kind, target):
    with contextlib.suppress(Exception):
        sql(f'DETACH DATABASE IF EXISTS "{name}"')
    if kind != "duckdb":
        sql(f"INSTALL {kind}")
        sql(f"LOAD {kind}")
    options = "READ_ONLY" if kind == "duckdb" else f"TYPE {kind}, READ_ONLY"
    sql(f'ATTACH {quote(target)} AS "{name}" ({options})')
    return schema(name, kind)


def schema(name, kind):
    rows = sql("""select table_schema, table_name, column_name, data_type from information_schema.columns
                  where table_catalog = ? order by table_schema, table_name, ordinal_position""", [name])
    tables: dict = {}
    for sch, table, col, typ in rows:
        tables.setdefault((sch, table), []).append({"name": col, "type": typ})
    out = []
    for (sch, table), cols in tables.items():
        item = {"schema": sch, "name": table, "columns": cols, "rows": None}
        if kind in ("duckdb", "sqlite") and len(tables) <= 80:  # counting is cheap in a local file, not on a server
            with contextlib.suppress(Exception):
                item["rows"] = sql(f'select count(*) from "{name}"."{sch}"."{table}"')[0][0]
        out.append(item)
    return out


def user_error(e):
    """The error as the user's code caused it, without this kernel's own frames."""
    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<step>"]
    where = f"line {frames[-1].lineno}: " if frames else ""
    return f"{where}{type(e).__name__}: {e}"


def handle(msg):
    global STEP, FIGURES, RUN
    op, sid = msg["op"], msg.get("id", "")
    if op in ("design", "refit"):
        try:
            return design(msg["step"], msg["index"]) if op == "design" else refit(msg["step"], msg["index"], msg["column"], msg["versions"])
        except LookupError:
            return {"ok": False, "gone": True, "error": "The model isn't in memory."}
        except ValueError as e:
            return {"ok": False, "error": str(e)}
    if op == "export":
        df = frames().get(msg["name"])
        if df is None:
            return {"ok": False, "error": f"No table called {msg['name']}"}
        if msg.get("format") == "parquet":
            path = os.path.join(TABLES, f"{msg['name']}.parquet")
            df.to_parquet(path, index=False)
        else:
            path = os.path.join(TABLES, f"{msg['name']}.csv")
            # Times as seconds since 1970: R turns numbers back into times instantly, but parses text slowly.
            out = df.assign(**{c: seconds(df[c]) for c in df.columns if pd.api.types.is_datetime64_any_dtype(df[c])})
            CON.from_df(out).write_csv(path)  # several threads; pandas' writer uses one
        return {"ok": True, "path": path}
    if op == "save":
        df = frames().get(msg["name"])
        if df is None:
            return {"ok": False, "error": f"No table called {msg['name']}"}
        os.makedirs(os.path.dirname(msg["path"]), exist_ok=True)
        out = CON.from_df(df)
        out.write_csv(msg["path"]) if msg["path"].endswith(".csv") else out.write_parquet(msg["path"])
        return {"ok": True}
    if op == "load":
        # DuckDB's CSV reader is multi-threaded and spots dates; pandas' is neither.
        df = pd.read_parquet(msg["path"]) if msg["path"].endswith(".parquet") else CON.read_csv(msg["path"]).df()
        ns[msg["name"]] = df
        seen[msg["name"]] = df.copy()
        return {"ok": True}
    if op == "run":
        buf, t = io.StringIO(), time.time()
        error, blocks, most = None, [], 200 if msg.get("trial") else 10
        RUN = sid
        MODELS.clear(); FIGURE_FILES.clear(); CUT.clear(); LOOPS.clear()
        ns.pop("__warningregistry__", None)  # a step run again warns again
        STEP = msg.get("step", "")
        FITS.pop(STEP, None)
        importlib.invalidate_caches()  # packages installed since the last step can be imported now
        try:
            with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
                if msg.get("trial"):
                    attempt(msg["code"], msg.get("lang"), buf, blocks, most)
                elif msg.get("lang") == "sql":
                    run_sql(msg["code"], msg.get("save_as"), buf, blocks, most)
                else:
                    run_python(msg["code"], buf, ns, blocks, most)
        except Exception as e:
            error = user_error(e)
        collect()
        text, trial = buf.getvalue(), msg.get("trial")
        return {"ok": error is None, "stdout": text, "blocks": in_order(blocks, text), "error": error, "plots": list(FIGURE_FILES),
                "tables": [] if trial else changed_tables(sid), "ms": int((time.time() - t) * 1000), "models": [] if trial else list(MODELS)}
    if op == "style":
        from cycler import cycler
        FIGURES = msg.get("format", "png")
        plt.rcParams["pdf.fonttype"] = 42  # TrueType: journals reject the default, Type 3
        plt.rcParams.update({
            "figure.facecolor": msg["bg"], "axes.facecolor": msg["bg"], "savefig.facecolor": msg["bg"],
            "text.color": msg["fg"], "axes.titlecolor": msg["fg"], "axes.labelcolor": msg["fg2"],
            "xtick.color": msg["fg2"], "ytick.color": msg["fg2"], "axes.edgecolor": msg["line"], "legend.labelcolor": msg["fg2"],
            "grid.color": msg["grid"], "grid.alpha": 1, "legend.facecolor": msg["bg"], "legend.edgecolor": msg["line"],
            "axes.prop_cycle": cycler(color=msg["cycle"]), "axes.axisbelow": True,
            "boxplot.boxprops.color": msg["fg2"], "boxplot.whiskerprops.color": msg["fg2"], "boxplot.capprops.color": msg["fg2"],
            "boxplot.flierprops.markeredgecolor": msg["fg2"], "boxplot.medianprops.color": msg["cycle"][0], "boxplot.medianprops.linewidth": 2,
        })
        return {"ok": True}
    if op == "attach":
        try:
            return {"ok": True, "tables": attach(msg["name"], msg["kind"], msg["target"])}
        except Exception as e:
            return {"ok": False, "error": str(e).split("\n")[0]}
    if op == "detach":
        with contextlib.suppress(Exception):
            sql(f'DETACH DATABASE IF EXISTS "{msg["name"]}"')
        return {"ok": True}
    if op == "peek":
        try:
            sync_frames()
            df = CON.sql(msg["sql"]).df()
        except Exception as e:
            return {"ok": False, "error": str(e).split("\n")[0]}
        return {"ok": True, "table": describe("peek", df), "sample": df.head(msg.get("n", 200)).to_csv(index=False)}
    if op == "chart":
        from lathe_chart import chart
        try:
            sync_frames()
            return {"ok": True, **chart(CON, msg["source"], msg.get("spec"), msg.get("columns"))}
        except Exception as e:
            return {"ok": False, "error": str(e).split("\n")[0]}
    if op == "profile":
        df = frames().get(msg["name"])
        if df is None:
            return {"ok": False, "error": f"No table called {msg['name']}"}
        return {"ok": True, "rows": int(df.shape[0]), "columns": profile(df)}
    if op == "sample":
        df = frames().get(msg["name"])
        if df is None:
            return {"ok": False, "error": f"No table called {msg['name']}"}
        return {"ok": True, "table": describe(msg["name"], df),
                "sample": df.head(msg.get("n", 20)).to_csv(index=False)}
    return {"ok": False, "error": f"unknown op {op}"}


import importlib.util
OUT.write(json.dumps({"ready": True, "version": sys.version.split()[0], "parquet": importlib.util.find_spec("pyarrow") is not None}) + "\n"); OUT.flush()
for line in sys.stdin:
    if not line.strip():
        continue
    msg = json.loads(line)
    try:
        reply = handle(msg)
    except Exception:
        reply = {"ok": False, "error": traceback.format_exc(limit=-2)}
    OUT.write(json.dumps({"id": msg.get("id"), **reply}, default=str) + "\n"); OUT.flush()
