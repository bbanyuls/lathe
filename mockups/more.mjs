// Screens 4–7: branches, data changes, command palette, light mode. Called from make.mjs.
export default function more({ page, workspace, card, tag, icon, paint, plot, here, writeFileSync, readFileSync, thread, results, toggle }) {
  const robust = JSON.parse(readFileSync(here + "robust.json", "utf8"));
  const third = { 0.25: "¼", 0.333: "⅓" };

  /* ---------- 4. branches: same steps, six settings ---------- */
  const branchRows = robust.map((r) => {
    const main = r.lamb === 400 && r.tt === 0.333;
    const n = r.sizes.reduce((a, b) => a + b, 0);
    const segs = r.sizes.map((s, i) => `<span class="seg-b ${i === 0 ? "top" : ""}" style="flex:${s}">${s / n > 0.11 ? s : ""}</span>`).join("");
    return `<div class="brow ${main ? "main" : ""}">
      <span class="blabel">λ ${r.lamb} · trim ${third[r.tt]}${main ? ' <span class="mainchip">main</span>' : ""}</span>
      <span class="bar">${segs}</span>
      <span class="bnum"><b>${r.clubs}</b> clubs</span>
      <span class="bnum dim">${r.div ? `${r.div} left out` : "none left out"}</span>
    </div>`;
  }).join("");
  const branchThread = `<main class="thread">
    <div class="scroll">
      <div class="earlier"><span class="dim">Earlier in this thread</span>
        <div class="mini-step">${tag("sql")}Load the GDP panel<span class="grow"></span><span class="dim">152 × 34</span></div>
        <div class="mini-step">${tag("r")}Test for catching-up<span class="grow"></span><span class="dim">β = −0.0004</span></div>
        <div class="mini-step">${tag("python")}Look for convergence clubs<span class="grow"></span><span class="dim">7 clubs</span></div>
        <div class="mini-step">${tag("python")}Merge neighbouring clubs<span class="grow"></span><span class="dim">6 clubs</span></div>
      </div>
      <div class="you">Is this robust? Try other smoothing and trimming settings.</div>
      <p class="say">I'll rerun step 3 in six branches, one per setting, side by side. Your main line stays as it is.</p>
      <div class="card">
        <div class="card-h"><span class="branch-i">⑂</span><span class="card-t">6 branches from “Look for convergence clubs”</span><span class="grow"></span><span class="time">2.4 s</span><span class="ok">${icon.check}</span></div>
        <div class="blist">
          ${robust.map((r) => `<div class="bl"><span class="ok">${icon.check}</span><code>lamb=${r.lamb}, time_trim=${r.tt === 0.25 ? "1/4" : "1/3"}</code><span class="grow"></span><span class="dim">${r.clubs} clubs</span></div>`).join("")}
        </div>
      </div>
      <p class="say">The <b>number</b> of clubs depends on the settings: anywhere from 4 to 9. The <b>top</b> doesn't: 49 of the 50 countries in Club 1 stay there in every branch, Spain included.</p>
      <div class="next">
        <div class="next-t"><span class="dim">What now?</span></div>
        <div class="btns"><button class="pri">Add robustness table to the script</button><button>Change main line</button><button class="ghost">Discard</button></div>
      </div>
    </div>
    <div class="composer">
      <div class="ph">Ask a follow-up, or type <code>@</code> to point at a table</div>
      <div class="cbar"><span class="chip">@branches</span><span class="grow"></span><span class="pick">Any language ${icon.chev}</span><span class="pick">Sonnet 5.5 ${icon.chev}</span><button class="send">${icon.send}</button></div>
    </div>
  </main>`;
  const branchResults = `<section class="results">
    <div class="tabs"><span>Plot</span><span>Table</span><span class="on">Compare <i>6</i></span><span>Script</span></div>
    <div class="pane">
      <h3>Same steps, six settings</h3>
      <p class="sub">Each bar is one run, split into its clubs from richest to poorest. Club 1 is coloured. λ is the smoothing, trim is the share of early years ignored.</p>
      <div class="branches">${branchRows}</div>
      <h4>In Club 1 in all six</h4>
      <p class="stable"><b>49</b> <span class="dim">of 50 countries</span></p>
      <div class="chips">${["Australia", "Austria", "Belgium", "Canada", "Chile", "China", "Denmark", "Spain", "…41 more"].map((c) => `<span class="chip ${c === "Spain" ? "hi" : ""}">${c}</span>`).join("")}</div>
      <p class="src">find_clubs on the same GDP panel · real results</p>
    </div>
  </section>`;
  writeFileSync(here + "4-branches.html", page("Branches", workspace("Do poorer countries catch up?", branchThread, branchResults)));

  /* ---------- 5. what a step changed in the data ---------- */
  const diffThread = `<main class="thread">
    <div class="scroll">
      <div class="earlier"><span class="dim">Earlier in this thread</span>
        <div class="mini-step">${tag("sql")}Load survey_2023.csv<span class="grow"></span><span class="dim">4,812 × 38</span></div>
        <div class="mini-step">${tag("r")}Summarise every column<span class="grow"></span><span class="dim">3 problems found</span></div>
      </div>
      <div class="you">Clean this: drop duplicate answers, fix impossible ages, and add income per month.</div>
      ${card({ lang: "sql", title: "Drop duplicate answers", time: "0.1 s", open: false,
        result: `<span class="out">−37 rows</span><span class="sep2">·</span><span>same person, same answers, sent twice</span>` })}
      ${card({ lang: "r", title: "Fix impossible ages", time: "0.3 s",
        code: `survey <- survey |>\n  mutate(age = if_else(age < 16 | age > 105, NA, age))`,
        result: `<span class="out">12 ages</span>&nbsp;set to missing<span class="link">See changes ↗</span>` })}
      ${card({ lang: "python", title: "Add income per month", time: "0.2 s",
        code: `survey["income_month"] = survey["income_year"] / 12`,
        result: `<span class="out">+1 column</span>&nbsp;income_month` })}
      <p class="say">Done. 12 people had ages like 212 or 7, probably typos, so I left them blank rather than guessing. Want me to check whether they share anything else?</p>
    </div>
    <div class="composer">
      <div class="ph">Ask a follow-up, or type <code>@</code> to point at a table</div>
      <div class="cbar"><span class="chip">@survey</span><span class="grow"></span><span class="pick">Any language ${icon.chev}</span><span class="pick">Sonnet 5.5 ${icon.chev}</span><button class="send">${icon.send}</button></div>
    </div>
  </main>`;
  const rows = [
    ["r-0412", "Madrid", "34", "", "28,400", "2,367", ""],
    ["r-0413", "Sevilla", "212", "NA", "19,800", "1,650", "chg"],
    ["r-0413", "Sevilla", "212", "", "19,800", "", "del"],
    ["r-0587", "Valencia", "51", "", "41,000", "3,417", ""],
    ["r-0601", "Bizkaia", "7", "NA", "36,200", "3,017", "chg"],
    ["r-0733", "A Coruña", "27", "", "22,900", "1,908", ""],
    ["r-0733", "A Coruña", "27", "", "22,900", "", "del"],
    ["r-0890", "Murcia", "388", "NA", "17,300", "1,442", "chg"],
  ];
  const diffResults = `<section class="results">
    <div class="tabs"><span>Plot</span><span>Table</span><span class="on">Changes</span><span>Script</span></div>
    <div class="pane">
      <h3>What the cleaning changed in <code class="h">survey</code></h3>
      <div class="stats">
        <div><b>4,812 → 4,775</b><small>rows</small></div>
        <div><b class="del-t">−37</b><small>duplicates</small></div>
        <div><b class="chg-t">12</b><small>ages blanked</small></div>
        <div><b class="add-t">+1</b><small>column</small></div>
      </div>
      <div class="dt-bar"><span class="seg"><span class="on">Only changed</span><span>All rows</span></span><span class="grow"></span><span class="dim">8 of 49 shown</span></div>
      <table class="dt">
        <thead><tr><th>id</th><th>province</th><th>age</th><th>income_year</th><th class="add">income_month</th></tr></thead>
        <tbody>${rows.map(([id, prov, age, nw, inc, mon, k]) => `<tr class="${k}">
          <td>${id}</td><td>${prov}</td>
          <td>${nw ? `<s>${age}</s> <span class="chg-t">${nw}</span>` : age}</td>
          <td class="n">${inc}</td><td class="n add">${mon || (k === "del" ? "" : "")}</td></tr>`).join("")}</tbody>
      </table>
      <div class="legend"><span><i class="sw del"></i>removed</span><span><i class="sw chg"></i>changed</span><span><i class="sw add"></i>new column</span><span class="grow"></span><button>Rewind to before cleaning</button></div>
      <p class="src">example data</p>
    </div>
  </section>`;
  writeFileSync(here + "5-changes.html", page("What changed", workspace("Clean the 2023 survey", diffThread, diffResults, 1)));

  /* ---------- 6. command palette (⌘K) ---------- */
  const k = (...keys) => keys.map((x) => `<kbd class="key">${x}</kbd>`).join("");
  const prow = (text, sub, keys = "", on = false) => `<div class="prow ${on ? "on" : ""}"><span class="pt">${text}</span>${sub ? `<span class="ps">${sub}</span>` : ""}<span class="grow"></span>${keys}</div>`;
  const palette = `<div class="shade light-shade"></div>
  <div class="palette">
    <div class="pin"><span class="caret"></span><span class="dim">Type a command, a table, or a step</span></div>
    <div class="pg">Steps</div>
    ${prow("Rewind to step 2 · Test for catching-up", "brings back <code>panel</code> and <code>growth</code>, drops <code>clubs</code>", k("⌘", "Z"), true)}
    ${prow("Branch from step 3", "try another setting without touching the main line", k("⌘", "B"))}
    ${prow("Explain this output", "the last result, in plain words", k("⌘", "E"))}
    <div class="pg">Run</div>
    ${prow("Rerun everything in a fresh session", "", k("⌘", "⇧", "R"))}
    ${prow("Run on uni-server", "64 cores, over SSH · R 4.5, Python 3.13 found")}
    <div class="pg">Tables</div>
    ${prow("<code>panel</code>", "SQL · 5,168 × 3")}
    ${prow("<code>clubs</code>", "Python · 152 × 2")}
    <div class="pg">AI</div>
    ${prow("Hand this thread to ChatGPT (Codex)", "keeps the steps and tables")}
  </div>`;
  writeFileSync(here + "6-palette.html", page("Command palette", workspace("Do poorer countries catch up?") + palette));

  /* ---------- 7. light mode ---------- */
  const LIGHT = ["#312381", "#413a8f", "#524f9d", "#6464aa", "#7779b7", "#8c8ec4", "#a1a3d1"]; // validated --ordinal on #FBFBF8
  const lightResults = results.replace(/<svg[\s\S]*<\/svg>/, plot(512, 300, LIGHT));
  writeFileSync(here + "7-light.html", page("Light", workspace("Do poorer countries catch up?", thread, lightResults), "light"));
}
