"""Figures the way code tends to write them. The last pass has to finish every one of them, not give up halfway,
without cutting off anything that was drawn or writing a name twice.

Prints the names of those that fail, or "all finished". Run by test/e2e/plots.ts inside the app's Python."""
import io
import traceback
import warnings

import lathe_figures as figures
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")
rng = np.random.default_rng(1)
years = np.arange(1990, 2021)
names = ["Alpha", "Beta", "Gamma", "Delta"]


def one(draw):
    def make():
        fig, ax = plt.subplots()
        draw(ax)
        return fig
    return make


def lines(ax, n=3, x=years):
    for k in range(n):
        ax.plot(x, np.cumsum(rng.normal(size=len(x))), label=names[k])
    ax.set(title="Three lines", ylabel="Index (%)")


def tight(ax):
    lines(ax)
    ax.legend()
    ax.figure.tight_layout()


def twin(ax):
    lines(ax, 1)
    other = ax.twinx()
    other.bar(years, rng.random(31), alpha=.3)
    other.set_ylabel("Share (%)")


def values(ax):
    ax.barh(names, [4, 3, 2, 1])
    for i, v in enumerate([4, 3, 2, 1]):
        ax.text(v, i, f" {v}%", va="center")
    ax.set(title="A title that says what was found, and that is long enough to need a second line on the page", xlabel="Growth (%)")
    ax.legend()


def grid():
    fig, axes = plt.subplots(2, 2, layout="constrained", sharex=True)
    for ax in axes.flat:
        lines(ax)
    fig.suptitle("Four panels")
    return fig


def shared():
    fig, axes = plt.subplots(1, 2, sharex=True, sharey=True)
    axes[0].plot(years, years * 3)
    axes[1].plot(years[5:9], years[5:9])
    return fig


def pandas_bars(ax):
    pd.DataFrame({"a": [1, 2, 3], "b": [3, 2, 1]}, index=names[:3]).plot.bar(ax=ax, title="From pandas", rot=0)


def shown(ax, kind):
    picture = getattr(ax, kind)(rng.random((5, 7)))
    ax.figure.colorbar(picture, label="Share (%)")
    ax.set_title("Heat")


def numbers_on_cells(ax):
    cells = np.arange(35).reshape(5, 7)
    ax.imshow(cells)
    for (row, col), v in np.ndenumerate(cells):
        ax.text(col, row, v, ha="center", va="center")


def error_bars(ax):
    ax.errorbar([1, 2, 3], names[:3], xerr=[.2, .3, .1], fmt="o", label="Estimate")
    ax.axvline(0, color="grey")
    ax.set(xlabel="Effect", title="Estimates")
    ax.legend()


def with_text(ax):
    lines(ax)
    ax.legend(title="Group", loc="upper left", bbox_to_anchor=(1, 1))
    ax.annotate("Peak", (2000, 0), xytext=(2005, 2), arrowprops={"arrowstyle": "->"})


def polar():
    fig = plt.figure()
    fig.add_subplot(projection="polar").plot([0, 1, 2], [1, 2, 3])
    return fig


def solid():
    fig = plt.figure()
    fig.add_subplot(projection="3d").scatter([0, 1, 2], [1, 2, 3], [1, 2, 3])
    return fig


cases = {
    "nothing at all": plt.figure,
    "empty axes": one(lambda ax: None),
    "empty legend": one(values),
    "names at line ends": one(lines),
    "tight layout": one(tight),
    "missing values": one(lambda ax: (ax.plot(years, np.where(years > 2010, np.nan, 1.0), label="a"), ax.plot(years, years * 0., label="b"), ax.legend(), ax.set_title("Gaps"))),
    "only missing values": one(lambda ax: (ax.plot(years, years * np.nan), ax.set(title="None", ylabel="y"))),
    "one value": one(lambda ax: (ax.plot([1], [1], label="a"), ax.legend())),
    "dates": one(lambda ax: lines(ax, x=pd.date_range("2020-01-01", periods=31))),
    "names along the bottom": one(lambda ax: lines(ax, x=np.array([f"n{i}" for i in range(9)]))),
    "log scale": one(lambda ax: (lines(ax), ax.set_yscale("log"), ax.legend())),
    "two axes": one(twin),
    "panels": grid,
    "panels on one scale": shared,
    "stacked bars": one(lambda ax: (ax.bar(names, [1, 2, 3, 4], label="a"), ax.bar(names, [2, 2, 2, 2], bottom=[1, 2, 3, 4], label="b"), ax.legend(title="Kind"), ax.set(title="Stacked", ylabel="Number"))),
    "bars below zero": one(lambda ax: (ax.bar(names, [1, -2, 3, 0]), ax.set(title="Both ways", ylabel="Change"))),
    "empty bars": one(lambda ax: (ax.bar([], []), ax.set_title("None"))),
    "bars with intervals": one(lambda ax: (ax.bar(names, [1, 2, 3, 4], yerr=[.5, .5, .5, 1.8], capsize=3), ax.set(title="Intervals", ylabel="Number"))),
    "bars without a value": one(lambda ax: (ax.bar(names, [1, np.nan, 2, 3]), ax.set(title="A gap", ylabel="Number"))),
    "upside down": one(lambda ax: (ax.barh(names, [1, 2, 3, 4]), ax.invert_yaxis(), ax.set(title="Upside down", xlabel="Number"))),
    "pandas": one(pandas_bars),
    "histograms": one(lambda ax: (ax.hist([rng.normal(size=99), rng.normal(size=99)], label=["a", "b"]), ax.legend(), ax.set_ylabel("Number"))),
    "boxes": one(lambda ax: (ax.boxplot([rng.normal(size=99)] * 3), ax.set(title="Boxes", ylabel="Value"))),
    "violins": one(lambda ax: ax.violinplot([rng.normal(size=99)] * 3)),
    "image": one(lambda ax: shown(ax, "imshow")),
    "numbers on cells": one(numbers_on_cells),
    "mesh": one(lambda ax: shown(ax, "pcolormesh")),
    "contours": one(lambda ax: shown(ax, "contourf")),
    "dots by value": one(lambda ax: ax.figure.colorbar(ax.scatter(rng.random(50), rng.random(50), c=rng.random(50)))),
    "estimates": one(error_bars),
    "bands": one(lambda ax: (ax.fill_between(years, 0, 1, alpha=.2, label="95% interval"), ax.plot(years, years * 0 + .5, label="Mean"), ax.legend())),
    "areas": one(lambda ax: (ax.stackplot(years, rng.random((3, 31)), labels=names[:3]), ax.legend(), ax.set_title("Areas"))),
    "pie": one(lambda ax: (ax.pie([1, 2, 3], labels=names[:3]), ax.set_title("Pie"))),
    "steps": one(lambda ax: (ax.step([1, 2, 3], [.9, .5, .2], where="post", label="a"), ax.legend(), ax.set(ylabel="Survival (%)", title="Steps"))),
    "placed by hand": one(with_text),
    "polar": polar,
    "three dimensions": solid,
}


def check(fig):
    fig.canvas.draw()
    for ax in fig.axes:
        if ax.name != "rectilinear" or not ax.axison:
            continue
        for axis, drawn in ((ax.xaxis, ax.dataLim.intervalx), (ax.yaxis, ax.dataLim.intervaly)):
            low, high = sorted(axis.get_view_interval())
            slack = 1e-6 * (high - low)
            if axis.get_scale() == "linear" and np.isfinite(drawn).all() and (min(drawn) < low - slack or max(drawn) > high + slack):
                raise ValueError(f"drawn from {min(drawn):.3g} to {max(drawn):.3g}, shown from {low:.3g} to {high:.3g}")
            said = [t.get_text() for t in axis.get_ticklabels() if t.get_text()]
            if len(set(said)) < len(said):
                raise ValueError(f"names twice: {said}")


failed = []
for name, make in cases.items():
    try:
        figures.finish(make())
        check(plt.gcf())
        if name == "numbers on cells":
            inks = [t.get_color() for t in plt.gca().texts]
            if inks[0] == inks[-1]:
                raise ValueError("the palest and the darkest cell have their number in the same ink")
        plt.gcf().savefig(io.BytesIO(), bbox_inches="tight")
    except Exception:
        failed.append(name + ": " + traceback.format_exc().strip().splitlines()[-1])
    plt.close("all")
print("; ".join(failed) or "all finished")
