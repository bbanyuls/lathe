"""How matplotlib figures look: a style to start from, and a last pass over each figure for what depends on what was drawn.

The last pass moves the unit under the title, names lines at their ends, keeps only the grid lines that help and
rounds bars. It leaves alone what the code placed itself, such as a legend given a position."""
import glob
import os
import re

import matplotlib
import matplotlib.pyplot as plt
import numpy as np
from matplotlib import colors, ticker
from matplotlib.collections import PathCollection, QuadMesh
from matplotlib.container import BarContainer
from matplotlib.patches import PathPatch, Rectangle
from matplotlib.path import Path

TITLE, TEXT = 15, 9.5
look = {"bg": "#ffffff", "fg": "#171717", "fg2": "#666669", "line": "#c9c9cc", "muted": "#b9b9bb"}

for _file in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts", "*.ttf")):
    matplotlib.font_manager.fontManager.addfont(_file)
plt.rcParams.update({
    "font.family": ["Schibsted Grotesk", "DejaVu Sans"], "font.size": TEXT, "figure.figsize": (7, 4.4),
    "axes.titlesize": TITLE, "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.titlepad": 14, "axes.labelpad": 8, "xaxis.labellocation": "right",
    "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False, "axes.grid": True, "grid.linewidth": .8, "axes.axisbelow": True,
    "xtick.major.size": 0, "ytick.major.size": 0, "xtick.minor.size": 0, "ytick.minor.size": 0, "xtick.major.pad": 6, "ytick.major.pad": 6,
    "lines.linewidth": 2, "lines.solid_capstyle": "round", "lines.solid_joinstyle": "round", "legend.frameon": False,
    "date.converter": "concise", "pdf.fonttype": 42,  # TrueType: journals reject the default, Type 3
})


def mix(a, b, t):
    return colors.to_hex((1 - t) * np.array(colors.to_rgb(a)) + t * np.array(colors.to_rgb(b)))


def style(msg):
    from cycler import cycler
    look.update({k: msg[k] for k in ("bg", "fg", "fg2", "line")}, muted=mix(msg["fg2"], msg["bg"], .62))
    bg, one = msg["bg"], msg["cycle"][0]
    far = "#000000" if sum(colors.to_rgb(bg)) > 1.5 else "#ffffff"
    ramp = colors.LinearSegmentedColormap.from_list("lathe", [mix(bg, one, .14), one, mix(one, far, .45)])
    matplotlib.colormaps.register(ramp, force=True)
    plt.rcParams.update({
        "figure.facecolor": bg, "axes.facecolor": bg, "savefig.facecolor": bg, "image.cmap": "lathe",
        "text.color": msg["fg"], "axes.titlecolor": msg["fg"], "axes.labelcolor": msg["fg2"],
        "xtick.color": msg["fg2"], "ytick.color": msg["fg2"], "axes.edgecolor": msg["line"], "legend.labelcolor": msg["fg2"],
        "grid.color": msg["grid"], "grid.alpha": 1, "legend.facecolor": bg, "legend.edgecolor": msg["line"], "axes.prop_cycle": cycler(color=msg["cycle"]),
        "boxplot.boxprops.color": msg["fg2"], "boxplot.whiskerprops.color": msg["fg2"], "boxplot.capprops.color": msg["fg2"],
        "boxplot.flierprops.markeredgecolor": msg["fg2"], "boxplot.medianprops.color": one, "boxplot.medianprops.linewidth": 2,
    })


def grey(color):
    """A light neutral, as code writes it for what is only there to compare with."""
    r, g, b = colors.to_rgb(color)
    return max(r, g, b) - min(r, g, b) < .06 and .5 < (r + g + b) / 3 < .93


def ink_on(color):
    """Black or white, whichever is read more easily on it."""
    rgb = np.array(colors.to_rgb(color))
    rgb = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)
    return "#1a1a1a" if rgb @ [.2126, .7152, .0722] > .18 else "#ffffff"


def drawn_lines(ax):
    """Lines of data, not reference lines such as axhline."""
    return [x for x in ax.lines if x.get_transform() == ax.transData and x.get_visible()]


def is_series(line):
    if line.get_linestyle() == "None" or isinstance(line.axes.yaxis.get_major_formatter(), matplotlib.category.StrCategoryFormatter):
        return False  # dots, or names down the side
    x = np.asarray(line.get_xdata(orig=False), dtype=float)
    return len(x) > 2 and np.all(np.diff(x) >= 0)


def number(v, places=0):
    return f"{v:,.{places}f}".replace("-", "−")


def write_numbers(ax, axis, unit):
    """1,200 rather than 1200 or 1e3, and the unit on the number when the axis is a percentage."""
    form, log = axis.get_major_formatter(), axis.get_scale() == "log"
    if not (type(form) is ticker.ScalarFormatter or (log and isinstance(form, ticker.LogFormatter))):
        return False
    low, high = sorted(axis.get_view_interval())
    at = [t for t in axis.get_majorticklocs() if low <= t <= high]
    if not at or max(map(abs, at)) >= 1e9 or (log and min(at) < 1e-3):
        return False
    years = not log and all(t == int(t) and 1500 <= t <= 2200 for t in at)
    if years or (not unit and not log and max(map(abs, at)) < 1000):
        return False
    axis.set_major_formatter(ticker.FuncFormatter(lambda v, _: number(v, len(f"{v:.8f}".rstrip("0").split(".")[1])) + unit))
    if log:
        axis.set_minor_formatter(ticker.NullFormatter())
    return True


def named(axis):
    return any(re.search(r"[^\W\d]", t.get_text()) for t in axis.get_ticklabels()) and isinstance(axis.get_major_formatter(), (ticker.FixedFormatter, matplotlib.category.StrCategoryFormatter))


def round_bars(ax, boxes, flat):
    """Rounded where a bar ends, square where it starts."""
    # Worked out in inches, so corners are round, and kept as shares of the axes, which move when the margins are trimmed.
    dpi = ax.figure.dpi
    corner, size = np.array([ax.bbox.x0, ax.bbox.y0]) / dpi, np.array([ax.bbox.width, ax.bbox.height]) / dpi
    for r in boxes:
        (x0, y0), (x1, y1) = r.get_transform().transform([(0, 0), (1, 1)]) / dpi
        if flat:
            x0, x1, y0, y1 = y0, y1, x0, x1  # drawn as if upright, then turned back
        c = min(.04, abs(x1 - x0) / 4, abs(y1 - y0))
        if not np.isfinite([x0, x1, y0, y1]).all() or c < .015 or r.get_hatch() or not r.get_visible():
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


def dress_marks(ax):
    """What is drawn, and the grid and lines behind it. Returns what the rest of the page needs to know."""
    bg, muted = look["bg"], look["muted"]
    info = {"flat": False, "round": [], "series": []}
    if ax.images or any(isinstance(c, QuadMesh) for c in ax.collections):  # a heat map: cells apart, no grid
        ax.grid(False)
        for s in ax.spines.values():
            s.set_visible(False)
        if len(ax.images) == 1 and ax.images[0].get_array().ndim == 2:  # numbers on the cells, in the ink that shows on each
            im, (left, right, low, high) = ax.images[0], ax.images[0].get_extent()
            rows, cols = im.get_array().shape
            for t in ax.texts:
                x, y = t.get_position()
                across, down = (x - left) / (right - left) * cols, ((y - high) if im.origin == "upper" else (y - low)) / abs(high - low) * rows
                down = abs(down)
                if colors.same_color(t.get_color(), plt.rcParams["text.color"]) and 0 <= across < cols and 0 <= down < rows and t.get_transform() == ax.transData:
                    t.set_color(ink_on(im.to_rgba(im.get_array()[int(down), int(across)])))
        cells = ax.images[0].get_array().shape if len(ax.images) == 1 else (99,)
        if max(cells[:2]) <= 40 and ax.images[0].get_extent()[0] == -.5:
            for k in range(1, cells[0]):
                ax.axhline(k - .5, color=bg, linewidth=1.5)
            for k in range(1, cells[1]):
                ax.axvline(k - .5, color=bg, linewidth=1.5)
        return info
    dots = [c for c in ax.collections if isinstance(c, PathCollection)]
    for c in dots:  # a thin ring keeps dots that overlap apart
        if len(c.get_offsets()) > 1 and len(c.get_edgecolors()) <= 1:
            c.set_edgecolor(bg)
            c.set_linewidth(.6)
        if len(c.get_facecolors()) == 1 and grey(c.get_facecolors()[0][:3]):
            c.set_facecolor(muted)
    for axis in (ax.xaxis, ax.yaxis):
        if named(axis):
            axis.grid(False)

    lines, bars = drawn_lines(ax), [c for c in ax.containers if isinstance(c, BarContainer) and len(c)]
    for x in lines:
        if is_series(x) and grey(x.get_color()):
            x.set_color(muted)
            x.set_zorder(1.9)  # behind the ones in colour
    if bars:
        boxes = [r for c in bars for r in c if isinstance(r, Rectangle)]
        flat = info["flat"] = bars[0].orientation == "horizontal"
        names, values = (ax.yaxis, ax.xaxis) if flat else (ax.xaxis, ax.yaxis)
        names.grid(False)
        for r in boxes:
            if grey(r.get_facecolor()[:3]) and r.get_facecolor()[3] == 1:
                r.set_facecolor(muted)
        starts = [r.get_x() if flat else r.get_y() for r in boxes]
        ends = [s + (r.get_width() if flat else r.get_height()) for s, r in zip(starts, boxes)]
        along = sorted((r.get_y(), r.get_y() + r.get_height()) if flat else (r.get_x(), r.get_x() + r.get_width()) for r in boxes)
        touching = any(b[0] - a[1] < 1e-9 * max(1, abs(b[0])) for a, b in zip(along, along[1:]))
        stacked = any(starts)
        if stacked or touching:
            for r in boxes:
                r.set_edgecolor(bg)
                r.set_linewidth(.8)
        elif not touching and len(boxes) <= 60 and "log" not in (ax.get_xscale(), ax.get_yscale()):
            info["round"] = boxes
        written = [t for t in ax.texts if t.get_text().strip()]
        if len(written) >= len(boxes):  # values on the bars say what the axis would
            ax.grid(False)
            values.set_tick_params(labelbottom=False, labelleft=False)
            for t in written:
                if t.get_fontweight() in ("normal", 400) and t.get_fontsize() == TEXT:
                    t.set_fontweight("bold")
        elif not flat and ax.get_autoscaley_on() and ax.get_yscale() == "linear":
            whole_steps(ax)
        ax.spines["left"].set_visible(flat and np.nanmin(ends) >= 0)
        ax.spines["bottom"].set_visible(not flat and np.nanmin(ends) >= 0)
        if np.nanmin(ends) < 0:
            (ax.axvline if flat else ax.axhline)(0, color=look["line"], linewidth=.9, zorder=3)
        # One bar in colour among grey ones is what the figure is about: its name is bold too.
        shown = [r for r in boxes if not colors.same_color(r.get_facecolor(), muted)]
        if 0 < len(shown) < len(boxes):
            for t, at in zip(names.get_ticklabels(), names.get_ticklocs()):
                if any(lo <= at <= hi for lo, hi in ((r.get_y(), r.get_y() + r.get_height()) if flat else (r.get_x(), r.get_x() + r.get_width()) for r in shown)):
                    t.set(fontweight="bold", color=look["fg"])
        return info
    if dots:
        ax.spines["bottom"].set_visible(False)
    elif lines and all(map(is_series, lines)):
        info["series"] = lines
        if not isinstance(ax.xaxis.get_major_formatter(), matplotlib.category.StrCategoryFormatter):
            ax.xaxis.grid(False)
        if ax.get_autoscalex_on():
            low, high = extent(ax, "x")
            if low < high:
                ax.set_xlim(low, high)
        if ax.get_autoscaley_on() and ax.get_yscale() == "linear":
            whole_steps(ax)
            for i in lines:
                i.set_clip_on(False)
    return info


def extent(ax, which):
    """From where to where anything is drawn, counting the panels that share the axis."""
    shared = (ax.get_shared_x_axes() if which == "x" else ax.get_shared_y_axes()).get_siblings(ax)
    spans = np.array([getattr(a.dataLim, "interval" + which) for a in shared])
    spans = spans[np.isfinite(spans).all(axis=1)]
    return (spans.min(), spans.max()) if len(spans) else (np.nan, np.nan)


def whole_steps(ax):
    """End the axis on a grid line, so the tallest value sits under one."""
    low, high = extent(ax, "y")
    if not np.isfinite([low, high]).all() or low == high:
        return
    at = ticker.MaxNLocator(6, steps=[1, 2, 2.5, 5, 10]).tick_values(low, high)
    ax.set_yticks(at)
    ax.set_ylim(at[0], at[-1])


def spread(at, gap, top):
    """Move labels as little as it takes to keep them apart."""
    order = np.argsort(at)
    out = np.array(at, dtype=float)[order]
    for _ in range(200):
        close = np.where(np.diff(out) < gap - .01)[0]
        if not len(close):
            break
        for k in close:
            push = (gap - (out[k + 1] - out[k])) / 2
            out[k] -= push
            out[k + 1] += push
        out = np.clip(out, 0, top)
    back = np.empty_like(out)
    back[order] = out
    return back


def dress_page(ax, info, fig, alone):
    """Title, unit and names. `alone`: nothing else to line up with, so the axes can take the width they need."""
    pen, px = fig.canvas.get_renderer(), fig.dpi / 72
    value, other = (ax.xaxis, ax.yaxis) if info["flat"] else (ax.yaxis, ax.xaxis)
    legend = ax.get_legend()
    if legend and not legend.get_texts():  # asked for, with nothing to list
        legend.remove()
        legend = None
    free = legend is None or getattr(legend, "_loc", 1) == 0  # not given a position
    handles, labels = (legend.legend_handles, [t.get_text() for t in legend.get_texts()]) if legend else ax.get_legend_handles_labels()
    heading = legend.get_title().get_text() if legend else ""

    unit = ""
    if ax.get_title(loc="left") and value.get_label_text() and value.get_visible():
        unit = value.get_label_text()
        value.label.set_text("")

    # Names at the ends of the lines, when that is where the lines end.
    ends = []
    lines = [x for x in info["series"] if not x.get_label().startswith("_")]
    if alone and free and not heading and 2 <= len(lines) <= 7 and len(lines) == len(labels or lines):
        high = ax.get_xlim()[1]
        reach = [(float(np.asarray(x.get_xdata(orig=False), dtype=float)[-1]), float(np.asarray(x.get_ydata(orig=False), dtype=float)[-1])) for x in lines]
        if all(x >= high - .02 * abs(high - ax.get_xlim()[0]) and np.isfinite(y) for x, y in reach) and 13 * len(lines) < ax.bbox.height / px:
            behind = [colors.same_color(x.get_color(), look["muted"]) for x in lines]
            for line, (_, y), back in zip(lines, reach, behind):
                ink = look["fg2"] if back else look["fg"] if any(behind) else mix(line.get_color(), look["fg"], .25)
                ends.append(ax.annotate(line.get_label(), (1, y), xycoords=ax.get_yaxis_transform(), xytext=(8, 0), textcoords="offset points",
                                        va="center", color=ink, fontweight="normal" if back else "bold", annotation_clip=False))
            if legend:
                legend.remove()
            legend = None

    if alone and ax.get_aspect() == "auto":  # use the whole width, whatever the names take
        aside = [x for x in (ax._left_title, legend) if x]
        for x in aside:
            x.set_visible(False)
        whole = ax.get_tightbbox(pen)
        for x in aside:
            x.set_visible(True)
        left, right = ax.bbox.x0 - whole.x0, max(whole.x1 - ax.bbox.x1, 4 * px)
        now = ax.get_position()
        ax.set_position([left / fig.bbox.width, now.y0, 1 - (left + right) / fig.bbox.width, now.height])

    if ends:
        at = [ax.transData.transform((0, e.xy[1]))[1] / px for e in ends]
        base = ax.bbox.y0 / px
        for e, was, now in zip(ends, at, spread([a - base for a in at], 13, ax.bbox.height / px)):
            e.set_position((8, now - (was - base)))

    names = ax.yaxis.get_tightbbox(pen)
    x = min(0, (names.x0 - ax.bbox.x0) / ax.bbox.width) if names is not None else 0
    up = 12 if info["flat"] else 15
    if legend and alone and free:
        start = x
        if heading:
            word = ax.annotate(heading, (x, 1), xycoords="axes fraction", xytext=(0, up + 1), textcoords="offset points", color=look["fg2"], va="bottom")
            start += (word.get_window_extent(pen).width + 8 * px) / ax.bbox.width
        square = not any(isinstance(h, matplotlib.lines.Line2D) for h in handles)
        for across in range(len(labels), 0, -1):
            legend = ax.legend(handles, labels, loc="lower left", bbox_to_anchor=(start, 1 + up * px / ax.bbox.height), ncols=across, borderaxespad=0, borderpad=0,
                               handlelength=.85 if square else 1.4, handleheight=.85, handletextpad=.5, columnspacing=1.4)
            size = legend.get_window_extent(pen)
            if size.x1 <= fig.bbox.width + 2:
                break
        up += size.height / px + 9
    if unit:
        ax.annotate(unit, (x, 1), xycoords="axes fraction", xytext=(0, up), textcoords="offset points", color=look["fg2"], va="bottom", fontsize=TEXT + .5)
        up += 17
    title = ax.get_title(loc="left")
    if title:
        def put(text):
            return ax.set_title(text, loc="left", x=x, pad=up)
        room, words, rows = fig.bbox.width, title.split(" "), [""]
        if alone and "\n" not in title and put(title).get_window_extent(pen).width > room:
            for word in words:  # a long title runs on to a second line
                longer = f"{rows[-1]} {word}".strip()
                if put(longer).get_window_extent(pen).width > room:
                    rows.append(word)
                else:
                    rows[-1] = longer
            title = "\n".join(rows)
        put(title)


def finish(fig):
    fig.canvas.draw()
    fig.set_layout_engine("none")  # it has done its work, and would undo what follows
    every = [ax for ax in fig.axes if ax.axison]
    keys = [ax for ax in every if getattr(ax, "_colorbar", None)]
    for ax in keys:
        ax._colorbar.outline.set_visible(False)
        ax.grid(False)
    axes = [ax for ax in every if ax not in keys and ax.name == "rectilinear"]
    alone = len(every) == 1 and len(axes) == 1
    infos = []
    for k, ax in enumerate(axes):
        infos.append(dress_marks(ax))
        if any(np.allclose(ax.bbox.bounds, b.bbox.bounds) for b in axes[:k]):  # a second scale on the same picture
            ax.grid(False)
        for axis in (ax.xaxis, ax.yaxis):
            said = re.search(r"\s*\((?:%|percent)\)$", axis.get_label_text())
            if write_numbers(ax, axis, "%" if said else "") and said:
                axis.label.set_text(axis.get_label_text()[:said.start()])
        if len(axes) > 1 and ax._left_title.get_fontsize() == TITLE:
            ax._left_title.set_fontsize(11.5)
    fig.canvas.draw()
    for ax, info in zip(axes, infos):
        if len(axes) == 1:
            dress_page(ax, info, fig, alone)
        if info["round"]:
            round_bars(ax, info["round"], info["flat"])
