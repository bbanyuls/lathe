"""Charts of a whole table, file or database table: DuckDB reads every row, and only the points drawn are a sample."""
import math
import re

POINTS, GROUPS, BUCKETS = 1500, 12, 240
MISSING = "('', 'NA', 'NaN', 'nan', 'null', 'NULL', 'None', '.')"
ID = re.compile(r"(^|_|\b)(id|code|index|row)$|[a-z]Id$|^unnamed", re.I)
YEAR = re.compile(r"year|yr|año|anio|annee|année|jahr", re.I)


def q(name):
    return '"' + name.replace('"', '""') + '"'


def plain(c, text):
    """DuckDB moves a try_cast of a CSV column into its CSV reader, where one "NA" stops it. Not if the text is changed first."""
    return f"trim({c})" if text else c


def columns(con, source):
    head = con.sql(f"select * from {source} limit 0")
    names, types = head.columns, [str(t) for t in head.types]
    parts = ["count(*)"]
    for n, t in zip(names, types):
        c = q(n)
        text = t == "VARCHAR" or t.startswith("ENUM")
        num = f"try_cast({plain(c, text)} as double)"
        parts += [f"approx_count_distinct({c})",
                  f"count({c}) filter ({c}::varchar not in {MISSING})" if text else f"count({c})",
                  f"count(*) filter ({num} is not null and isfinite({num}))" if text else "0",
                  f"min({num}) filter (isfinite({num}))" if is_number(t) or text else "null",
                  f"max({num}) filter (isfinite({num}))" if is_number(t) or text else "null",
                  f"count(*) filter ({num} <> round({num}))" if is_number(t) or text else "0",
                  f"count(try_cast({plain(c, text)} as timestamp))" if text else "0"]
    row = con.sql(f"select {', '.join(parts)} from {source}").fetchall()[0]
    total, out = row[0], []
    for i, (n, t) in enumerate(zip(names, types)):
        distinct, filled, castable, lo, hi, broken, dated = row[1 + i * 7: 8 + i * 7]
        if not filled:
            continue
        number = is_number(t) or (castable > 0 and castable == filled)
        whole = number and broken == 0
        text = t == "VARCHAR" or t.startswith("ENUM")
        if t == "DATE" or t.startswith("TIMESTAMP") or (not number and dated == filled):
            kind = "date"
        elif whole and YEAR.search(n) and lo >= 1000 and hi <= 2999:
            kind = "year"
        elif number:
            kind = "number"
        elif t in ("VARCHAR", "BOOLEAN") or t.startswith("ENUM"):
            kind = "text"
        else:
            continue
        out.append({"name": n, "kind": kind, "distinct": distinct, "text": text, "id": bool(ID.search(n)) and distinct > 20,
                    "groups": 2 <= distinct <= 60 and distinct < .5 * total + 2 and (kind == "text" or (whole and distinct <= GROUPS)),
                    "wide": number and lo is not None and lo > 0 and hi / lo > 50})
    return out, total


def is_number(t):
    return t.startswith("DECIMAL") or t in ("TINYINT", "SMALLINT", "INTEGER", "BIGINT", "HUGEINT", "UTINYINT", "USMALLINT", "UINTEGER", "UBIGINT", "UHUGEINT", "FLOAT", "DOUBLE")


def first(cols):
    """The chart that says most without being asked: change over time, then groups, then two numbers together, then one."""
    nums = [c for c in cols if c["kind"] == "number" and not c["id"] and not c["groups"]] or [c for c in cols if c["kind"] == "number" and not c["id"]]
    times = [c for c in cols if c["kind"] in ("date", "year") and c["distinct"] > 2]
    groups = [c for c in cols if c["groups"] and c["kind"] == "text"]
    most = max(nums, key=lambda c: c["distinct"] or 0)["name"] if nums else None  # an income says more than an age or a count
    if times and nums:
        return {"kind": "trend", "x": times[0]["name"], "y": most}
    if groups and nums:
        return {"kind": "groups", "x": groups[0]["name"], "y": most}
    if len(nums) > 1:
        return {"kind": "scatter", "x": nums[0]["name"], "y": nums[1]["name"]}
    if nums:
        return {"kind": "hist", "x": nums[0]["name"]}
    return None


def t95(df):
    """The 97.5% point of Student's t (Cornish-Fisher), good to three digits from 4 degrees of freedom."""
    z = 1.959964
    return z + (z**3 + z) / (4 * df) + (5 * z**5 + 16 * z**3 + 3 * z) / (96 * df**2) + (3 * z**7 + 19 * z**5 + 17 * z**3 - 15 * z) / (384 * df**3)


def clean(v):
    """JSON has no NaN."""
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [clean(x) for x in v]
    return None if isinstance(v, float) and not math.isfinite(v) else v


def step_for(span, n):
    raw = span / n
    mag = 10 ** math.floor(math.log10(raw))
    return next(k * mag for k in (1, 2, 2.5, 5, 10) if k * mag >= raw * .999)


def number(name, cols, log=False):
    c = f"try_cast({plain(q(name), is_text(name, cols))} as double)"
    return f"case when isfinite({c}) and {c} > 0 then {c} end" if log else f"case when isfinite({c}) then {c} end"


def is_text(name, cols):
    return any(c["text"] for c in cols if c["name"] == name)


AGG = {"avg": "avg(y)", "median": "median(y)", "sum": "sum(y)"}


def draw(con, source, spec, cols):
    kind, x = spec["kind"], spec["x"]
    if kind == "hist":
        return hist(con, source, number(x, cols))
    if kind == "scatter":
        return scatter(con, source, spec, cols)
    agg = AGG[spec.get("agg") or "avg"]
    if kind == "groups":
        return groups(con, source, q(x), number(spec["y"], cols), agg)
    return trend(con, source, x, number(spec["y"], cols), agg, cols)


def hist(con, source, v):
    base = f"(select {v} as v from {source})"
    n, lo, q1, med, q3, hi, mean, distinct, broken = con.sql(
        f"select count(v), min(v), quantile_cont(v, .25), median(v), quantile_cont(v, .75), max(v), avg(v), approx_count_distinct(v), count(*) filter (v <> round(v)) from {base}").fetchall()[0]
    if not n:
        return {"n": 0}
    if lo == hi:
        width, start = 1, lo - .5
    elif not broken and hi - lo <= 24:
        width, start = 1, lo - .5  # whole numbers: one bar each
    else:
        width = step_for(hi - lo, 20)
        start = math.floor(lo / width) * width
    size = max(1, math.floor((hi - start) / width + 1e-9) + 1)
    if size > 1 and start + (size - 1) * width >= hi and broken:
        size -= 1  # the largest value sits on the last edge: it belongs to the bar before
    counts = [0] * size
    for b, c in con.sql(f"select least(greatest(floor((v - {start!r}) / {width!r}), 0), {size - 1})::int, count(*) from {base} where v is not null group by 1").fetchall():
        counts[b] = c
    return {"n": n, "bins": counts, "start": start, "width": width, "lo": lo, "q1": q1, "median": med, "q3": q3, "hi": hi, "mean": mean}


def scatter(con, source, spec, cols):
    lx, ly = spec.get("logX", False), spec.get("logY", False)
    names = [c for c in cols if c["kind"] == "text" and not c["groups"]]
    name = max(names, key=lambda c: c["distinct"])["name"] if names else None  # what tells the rows apart best
    base = f"(select row_number() over () as i, {number(spec['x'], cols, lx)} as x, {number(spec['y'], cols, ly)} as y, {q(name) + '::varchar' if name else 'null'} as l from {source})"
    fx, fy = ("ln(x)" if lx else "x"), ("ln(y)" if ly else "y")
    ok = f"(select * from {base} where x is not null and y is not null)"
    n, r, x0, x1, y0, y1 = con.sql(f"select count(*), corr({fx}, {fy}), min(x), max(x), min(y), max(y) from {ok}").fetchall()[0]
    if not n:
        return {"n": 0}
    out = {"n": n, "r": r if r is not None and math.isfinite(r) else None, "name": name}
    top = next((c["distinct"] for c in names if c["name"] == name), n)
    if n > 1.5 * top:
        out["repeats"] = True  # several rows for one country or person aren't separate evidence: no interval
    elif out["r"] is not None and n > 3 and abs(r) < 1:
        z, half = math.atanh(r), 1.959964 / math.sqrt(n - 3)
        out["lo"], out["hi"] = math.tanh(z - half), math.tanh(z + half)
    if out["r"] is not None and n <= 500_000:
        mid = lambda c: f"rank() over (order by {c}) + (count(*) over (partition by {c}) - 1) / 2.0"
        out["rank"] = con.sql(f"select corr(a, b) from (select {mid('x')} as a, {mid('y')} as b from {ok})").fetchall()[0][0]
    # The ends of both axes are always drawn; the rest is an even sample, the same one each time.
    out["points"] = [list(p) for p in con.sql(
        f"select x, y, l, i from {ok} order by (x in ({x0!r}, {x1!r}) or y in ({y0!r}, {y1!r})) desc, hash(i) limit {POINTS}").fetchall()]
    out["points"].sort(key=lambda p: p[3])
    return out


def interval(n, mean, sd):
    if n < 5 or sd is None:
        return None, None
    half = t95(n - 1) * sd / math.sqrt(n)
    return mean - half, mean + half


def groups(con, source, g, v, agg):
    base = f"(select {g}::varchar as g, {v} as y from {source})"
    rows = con.sql(f"select g, count(y), avg(y), stddev_samp(y), {agg} from {base} where g is not null and g not in {MISSING} and y is not null group by 1 order by 2 desc, 1").fetchall()
    n = sum(r[1] for r in rows)
    if not n:
        return {"n": 0}
    out = {"n": n, "count": len(rows), "groups": []}
    if agg == AGG["avg"] and len(rows) > 1 and n > len(rows):
        grand = sum(r[1] * r[2] for r in rows) / n
        between, within = sum(r[1] * (r[2] - grand) ** 2 for r in rows), sum((r[1] - 1) * (r[3] or 0) ** 2 for r in rows)
        if between + within > 0:
            out["share"] = between / (between + within)
    for name, k, mean, sd, value in sorted(rows[:GROUPS], key=lambda r: -r[4]):
        lo, hi = interval(k, mean, sd) if agg == AGG["avg"] else (None, None)
        out["groups"].append({"name": name, "n": k, "value": value, "lo": lo, "hi": hi})
    return out


def trend(con, source, x, v, agg, cols):
    if any(c["kind"] == "year" for c in cols if c["name"] == x):
        at, pos, unit = f"{number(x, cols)}::int", "k", "year"
    else:
        c = f"try_cast({plain(q(x), True)} as timestamp)" if is_text(x, cols) else q(x)
        span = con.sql(f"select date_diff('day', min({c})::timestamp, max({c})::timestamp) from {source}").fetchall()[0][0]
        unit = next((u for u, days in (("day", 1), ("week", 7), ("month", 30.4), ("quarter", 91.3), ("year", 365.2)) if (span or 0) / days <= BUCKETS), "year")
        at, pos = f"date_trunc('{unit}', {c})::date", "epoch(k)"
    rows = con.sql(f"select k::varchar, {pos}, count(y), {agg}, avg(y), stddev_samp(y) from (select {at} as k, {v} as y from {source}) where k is not null and y is not null group by k order by k").fetchall()
    out = {"n": sum(r[2] for r in rows), "unit": unit, "line": []}
    for label, p, k, value, mean, sd in rows:
        lo, hi = interval(k, mean, sd) if agg == AGG["avg"] else (None, None)
        out["line"].append({"name": label, "at": p, "n": k, "value": value, "lo": lo, "hi": hi})
    return out


def chart(con, source, spec=None, cols=None):
    """The first call finds out what the columns are and picks a chart; later ones send both back."""
    total = None
    if cols is None:
        cols, total = columns(con, source)
    spec = spec or first(cols)
    return clean({"columns": cols, "total": total, "spec": spec, "data": draw(con, source, spec, cols) if spec else None})
