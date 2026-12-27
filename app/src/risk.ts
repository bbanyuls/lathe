// What a step could do beyond analysing data in memory, read from its code. "Ask when it matters" runs a step only when
// this finds nothing. It knows what is safe and reports the rest, so code it doesn't recognise is asked about.
// It reads the code; it doesn't fence it in. Someone set on hiding what code does could.
import type { StepLang } from "./types";

export const RISKS = { files: "Writes or deletes files", outside: "Reads files outside the project", web: "Uses the internet", programs: "Could run other programs", packages: "Uses a package Lathe doesn't know" } as const;
export type Risk = keyof typeof RISKS;

const PY = new Set("pandas numpy scipy statsmodels sklearn matplotlib seaborn patsy linearmodels xgboost lightgbm math cmath statistics random re json datetime calendar time itertools functools collections operator string textwrap decimal fractions typing dataclasses enum warnings unicodedata difflib bisect heapq".split(" "));
const R = new Set("base stats graphics grDevices datasets methods utils splines stats4 parallel MASS nlme lattice survival mgcv boot class cluster rpart nnet dplyr tidyr ggplot2 tibble stringr forcats lubridate purrr readr readxl haven broom scales patchwork cowplot ggrepel lmtest sandwich car lme4 lmerTest emmeans multcomp fixest estimatr plm AER ivreg margins marginaleffects modelsummary glmnet ranger randomForest e1071 caret gbm xgboost pROC data.table zoo xts forecast tseries vars urca psych GGally corrplot skimr janitor glue magrittr rlang jsonlite rdrobust did MatchIt cobalt WeightIt survey quantreg praise".split(" "));

const URL_ = /\b(?:https?|ftp|s3|gs):\/\//i;
const OUTSIDE = /(["'])(?:\/[\w.]|~|\.\.(?:[\\/]|\1)|[A-Za-z]:[\\/])/;

const rules: Record<StepLang, [Risk, RegExp][]> = {
  python: [
    ["files", /\bopen\s*\(|\.to_(?:csv|parquet|excel|sql|json|pickle|feather|hdf|stata|html|latex|markdown|xml|gbq|clipboard|orc)\s*\(\s*[^)\s]|\.(?:savefig|tofile|dump|unlink|rmdir|mkdir|save_model|imsave)\s*\(|\bnp\.save\w*|\.save\s*\(|\.write\w*\s*\(|\bExcelWriter\b/],
    ["web", /\bfetch_\w+\s*\(|\bload_dataset\s*\(|\burlopen\b|\brequests\b/],
    ["programs", /\b(?:exec|eval|compile|globals|locals|vars|getattr|setattr|delattr|breakpoint|input|help)\s*\(|__\w+__|\b(?:os|sys|io|subprocess|importlib|ctypes|shutil|pathlib|builtins|f2py|popen)\b|\bsystem\s*\(|\bread_pickle\b|\bnp\.load\b|\bget_ipython\b/],
  ],
  r: [
    ["files", /\bwrite[\w.]*\s*\(|\b(?:fwrite|saveRDS|save|save\.image|sink|dump|dput|ggsave|unlink|dir\.create|setwd|cairo_pdf|pdf|png|svg|jpeg|tiff|bmp|postscript|Rprof|tar|unzip|zip)\s*\(|\bfile(?:\.(?:remove|rename|copy|append|create|symlink|link|edit)|)\s*\(|\bcat\s*\([^\n]*\bfile\s*=/],
    ["web", /\b(?:download\.file|url|curl|socketConnection|install\.packages|update\.packages|remove\.packages|available\.packages|url\.show|browseURL)\b\s*\(/],
    ["programs", /\b(?:system2?|shell|shell\.exec|pipe|fifo|source|sys\.source|eval|evalq|parse|str2lang|str2expression|dyn\.load|library\.dynam|Sys\.set\w+|get0?|mget|match\.fun|getFromNamespace|getNamespace|asNamespace|getAnywhere|quit|q|readline|\.C|\.Call|\.External2?|\.Internal|\.Primitive)\s*\(|\b(?:system2?|shell\.exec|unlink)\b|\bdo\.call\s*\(\s*(?:["']|paste)|:::/],
  ],
  sql: [
    ["files", /\b(?:copy|export\s+database|import\s+database)\b/i],
    ["programs", /\b(?:attach|detach|install|load|pragma|set|reset|call|getenv|create|insert|update|delete|drop|alter|truncate|vacuum|checkpoint|query|query_table)\b(?=\s*[\w('"])/i],
  ],
};

const noComments = (code: string, lang: StepLang) => code.split("\n").map((l) => { // a # or -- inside quotes isn't a comment
  let q = "";
  for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === "\\" && lang !== "sql") i++; else if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (lang === "sql" ? l.startsWith("--", i) : c === "#") return l.slice(0, i); }
  return l;
}).join("\n");

export function risks(code: string, lang: StepLang): Risk[] {
  const text = noComments(code, lang), found = new Set<Risk>();
  if (URL_.test(text)) found.add("web");
  if (OUTSIDE.test(text)) found.add("outside");
  // Words in SQL's quotes are values and names, not commands. In R and Python a quoted name can still be called, so they count.
  const read = lang === "sql" ? text.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"/g, "''") : text;
  for (const [risk, rule] of rules[lang]) if (rule.test(read)) found.add(risk);
  if (lang === "sql" && !/^\s*\(*\s*(?:select|with|from|describe|summarize|show|explain|values|pivot|unpivot|table)\b/i.test(read)) found.add("programs");
  if (lang === "sql" && /;\s*\S/.test(read)) found.add("programs");
  // An install reaches the internet and adds code nobody has read yet, whichever way it is written.
  if (lang === "python" && /^\s*[%!]\s*(?:pip|uv|conda)\b/m.test(read)) { found.add("packages"); found.add("web"); }
  if (lang === "r" && /\b(?:install\.packages|remotes::|devtools::|pak::)/.test(read)) { found.add("packages"); found.add("web"); }
  if (lang === "python") for (const m of read.matchAll(/(?:^|[;:])\s*(?:from\s+([\w.]+)\s+import|import\s+([^\n;]+))/gm))
    for (const name of (m[1] ?? m[2]).split(",")) if (!PY.has(name.trim().split(/[.\s]/)[0])) found.add("packages");
  if (lang === "r") {
    for (const m of read.matchAll(/\b(?:library|require|requireNamespace|loadNamespace)\s*\(\s*(?:package\s*=\s*)?["']?([\w.]*)/g)) if (!R.has(m[1])) found.add("packages");
    for (const m of read.matchAll(/([\w.]+)\s*::/g)) if (!R.has(m[1])) found.add("packages");
  }
  return [...found];
}
