import json, subprocess, os, shutil, sys
K=sys.argv[1]; w=sys.argv[2]; shutil.rmtree(w, ignore_errors=True); os.makedirs(w)
def k(c,f):
    p=subprocess.Popen([c,f"{K}/{f}",w],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,cwd=w); print(f, json.loads(p.stdout.readline())); return p
def send(p,m): p.stdin.write(json.dumps(m)+"\n"); p.stdin.flush(); return json.loads(p.stdout.readline())
py=k("python3","kernel.py"); r=k("Rscript","kernel.R")
a=send(py,{"op":"run","id":"a","code":"t = pd.DataFrame({'local': pd.to_datetime(['2026-07-01 09:30']).tz_localize('Europe/Madrid'), 'naive': pd.to_datetime(['2026-07-01 09:30']), 'd': pd.to_datetime(['2026-07-01']).date, 'n':[None]}); print(t.dtypes.to_dict())"})
print(a["stdout"])
for fmt in ("csv","parquet"):
    e=send(py,{"op":"export","name":"t","format":fmt}); send(r,{"op":"load","name":"t","path":e["path"],"types":a["tables"][0]["columns"]})
    print(fmt, send(r,{"op":"run","id":"b"+fmt,"code":"cat(format(t$local, '%H:%M %Z'), format(t$naive, '%H:%M %Z'), class(t$d), sep=' | ')"})["stdout"])
