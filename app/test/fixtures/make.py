"""Build the test databases from demo/gdp.csv: growth.duckdb (gdp, countries) and growth.sqlite (gdp).
Usage: python3 test/fixtures/make.py <out-dir>"""
import os, sqlite3, sys
import duckdb

here = os.path.dirname(os.path.abspath(__file__))
csv = os.path.join(here, "..", "..", "demo", "gdp.csv")
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for f in ("growth.duckdb", "growth.sqlite"):
    if os.path.exists(os.path.join(out, f)):
        os.remove(os.path.join(out, f))

con = duckdb.connect(os.path.join(out, "growth.duckdb"))
con.execute(f"create table gdp as select country, year::bigint as year, gdp::double as gdp from read_csv('{csv}')")
# Average growth: 100 x the mean yearly change in log GDP per capita.
con.execute("""create table countries as
  select country, min(year) as first_year, max(year) as last_year,
         arg_min(gdp, year) as gdp_first, arg_max(gdp, year) as gdp_last,
         round(100 * ln(arg_max(gdp, year) / arg_min(gdp, year)) / (max(year) - min(year)), 3) as avg_growth_pct
  from gdp group by country""")
rows = con.execute("select * from gdp").fetchall()
con.close()

lite = sqlite3.connect(os.path.join(out, "growth.sqlite"))
lite.execute('create table gdp ("country" TEXT, "year" INTEGER, "gdp" REAL)')
lite.executemany("insert into gdp values (?, ?, ?)", rows)
lite.commit()
print("made", out)
