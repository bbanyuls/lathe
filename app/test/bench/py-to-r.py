# Drive Lathe's kernels directly: a big table made in Python, a small step after it, then the table used in R.
import json, subprocess, sys, time, os, shutil
K = sys.argv[1]; work = sys.argv[2]; shutil.rmtree(work, ignore_errors=True); os.makedirs(work)
def kernel(cmd, file):
    p = subprocess.Popen([cmd, f"{K}/{file}", work], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, cwd=work, env={**os.environ})
    json.loads(p.stdout.readline()); return p
def send(p, msg):
    t = time.time(); p.stdin.write(json.dumps(msg) + "\n"); p.stdin.flush()
    r = json.loads(p.stdout.readline()); return r, (time.time() - t) * 1000
py = kernel("python3", "kernel.py"); r = kernel("Rscript", "kernel.R")
N = int(sys.argv[3])
make = f"""import numpy as np
rng = np.random.default_rng(1)
big = pd.DataFrame({{'id': np.arange({N}), 'g': rng.integers(0, 200, {N}), 'x': rng.normal(size={N}), 'y': rng.normal(size={N}),
  'when': pd.date_range('2000-01-01', periods={N}, freq='min'), 'name': rng.choice(['alpha','beta','gamma'], {N})}})"""
res, ms = send(py, {"op": "run", "id": "a", "code": make}); types = res["tables"][0]["columns"]; print(f"python: make {N:,} rows step      {ms:7.0f} ms (kernel says {res['ms'] if 'ms' in res else '?'})", res.get("error") or "")
res, ms = send(py, {"op": "run", "id": "b", "code": "small = big.groupby('g').x.mean().reset_index()"}); print(f"python: next small step          {ms:7.0f} ms")
res, ms = send(py, {"op": "run", "id": "c", "code": "z = 1 + 1"}); print(f"python: trivial step             {ms:7.0f} ms")
path = os.path.join(work, "tables")
for ext in ("csv", "parquet"):
    f = os.path.join(path, f"big.{ext}")
    if os.path.exists(f): print(f"  big.{ext} on disk: {os.path.getsize(f)/1e6:.0f} MB")
# R needs it: in the app the owner exports on demand (new) or the file already exists (old)
fmt = sys.argv[5] if len(sys.argv) > 5 else "csv"
exp, ems = send(py, {"op": "export", "name": "big", "format": fmt}) if len(sys.argv) > 4 else ({"path": os.path.join(path, "big.csv")}, 0)
if ems: print(f"python: export big on demand     {ems:7.0f} ms  -> {os.path.basename(exp.get('path',''))}", exp.get("error") or "")
res, ms = send(r, {"op": "load", "name": "big", "path": exp["path"], "types": types}); print(f"R:      load big                 {ms:7.0f} ms", res.get("error") or "")
res, ms = send(r, {"op": "run", "id": "d", "code": "cat(nrow(big), class(big$when)[1], format(big$when[2], '%Y-%m-%d %H:%M'), format(big$when[2000000], '%Y-%m-%d %H:%M'))"}); print(f"R:      use it -> {res['stdout'].strip()}      {ms:7.0f} ms")
res, ms = send(r, {"op": "run", "id": "e", "code": "m <- aggregate(x ~ g, big, mean)"}); print(f"R:      aggregate step           {ms:7.0f} ms")
import resource
for p in (py, r): p.kill()
