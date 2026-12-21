import json, subprocess, os, shutil, sys, time
K=sys.argv[1]; w=sys.argv[2]; fmt=sys.argv[3]; shutil.rmtree(w, ignore_errors=True); os.makedirs(w)
def k(c,f):
    p=subprocess.Popen([c,f"{K}/{f}",w],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,cwd=w); json.loads(p.stdout.readline()); return p
def send(p,m):
    t=time.time(); p.stdin.write(json.dumps(m)+"\n"); p.stdin.flush(); return json.loads(p.stdout.readline()), (time.time()-t)*1000
py=k("python3","kernel.py"); r=k("Rscript","kernel.R")
a,ms=send(r,{"op":"run","id":"a","code":"n <- 2e6; big <- data.frame(id = seq_len(n), g = sample(200, n, TRUE), x = rnorm(n), when = as.POSIXct('2000-01-01', tz = 'UTC') + 60 * seq_len(n), name = sample(c('alpha','beta'), n, TRUE))"})
print(f"R make step      {ms:6.0f} ms", a.get("error") or "")
e,ms=send(r,{"op":"export","name":"big","format":fmt}); print(f"R export {fmt:8s}{ms:6.0f} ms")
l,ms=send(py,{"op":"load","name":"big","path":e["path"],"types":a["tables"][0]["columns"]}); print(f"Python load      {ms:6.0f} ms", l.get("error") or "")
o,_=send(py,{"op":"run","id":"b","code":"print(len(big), big.when.dtype, big.when.iloc[0])"}); print("  ", o["stdout"].strip(), o.get("error") or "")
