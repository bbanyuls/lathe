// What two steps of the thread in the first picture printed. `years`: the columns that leave on a phone, where the
// table would be cut in the middle of a number.
const steps = {
  3: { title: "Growth 1970 to 2003 by country", years: [23, 48], text: `                country           g0           g1     ratio  cagr_pct
0                 China    500.02714   4970.45200  9.940364  7.207289
1     Equatorial Guinea   1212.51400  11600.34600  9.567185  7.083050
2              Maldives    626.64875   5153.89850  8.224541  6.593484
3                Taiwan   2872.18870  19885.64700  6.923517  6.038713
4              Botswana   1184.10900   8053.53840  6.801349  5.981522
5    Korea, Republic of   2621.30980  17595.13700  6.712345  5.939226
..                  ...          ...          ...       ...       ...` },
  4: { title: "Top ten growers, 1970 to 2003", years: [18, 35], text: `           country      g0       g1  cagr_pct
          Thailand 1748.07  7275.02      4.42
             Macao 7004.75 30419.53      4.55
          Malaysia 2571.76 12130.75      4.81
             Malta 3015.74 18786.72      5.70
Korea, Republic of 2621.31 17595.14      5.94
          Botswana 1184.11  8053.54      5.98
            Taiwan 2872.19 19885.65      6.04
          Maldives  626.65  5153.90      6.59
 Equatorial Guinea 1212.51 11600.35      7.08
             China  500.03  4970.45      7.21
Correlation of log 1970 GDP with growth rate, all 152 countries: -0.02` },
};
const numbers = document.querySelectorAll(".demo button");
const where = document.getElementById("where"), printed = document.getElementById("printed");
let pinned;
function show(button) {
  const { find, step = 4 } = button.dataset, { title, years, text } = steps[step];
  for (const b of numbers) b.classList.toggle("current", b === button);
  const name = document.createElement("b"), mark = document.createElement("mark");
  name.textContent = title; mark.textContent = find;
  where.replaceChildren(name, `Step ${step}, what the Python printed`);
  const marked = (part) => { const hit = part.indexOf(find); return hit < 0 ? [part] : [part.slice(0, hit), mark, part.slice(hit + find.length)]; };
  printed.replaceChildren(...text.split("\n").map((line) => {
    const row = document.createElement("span"), aside = document.createElement("span");
    if (/^Corr/.test(line)) { row.className = "sentence"; row.append(...marked(line)); return row; }
    aside.textContent = line.slice(...years);
    row.append(line.slice(0, years[0]), aside, ...marked(line.slice(years[1])));
    return row;
  }));
}
function pin(button) {
  pinned = button;
  for (const b of numbers) b.setAttribute("aria-pressed", String(b === button));
  show(button);
}
for (const b of numbers) {
  b.onpointerenter = (e) => { if (e.pointerType === "mouse") show(b); };
  b.onpointerleave = () => show(pinned);
  b.onfocus = () => show(b);
  b.onblur = () => show(pinned);
  b.onclick = () => pin(b);
}
pin(numbers[0]);

// Growth is the constant yearly rate from the first value to the last, as in the thread at the top.
function setupPlot(plot) {
  const field = plot.querySelector(".field");
  const slider = plot.querySelector("input");
  const readout = plot.querySelector("output");
  const points = plot.querySelector(".points");
  const picker = plot.querySelector("select");
  const rate = plot.querySelector(".rate strong");
  const [first, last] = plot.querySelectorAll("dd");
  const trend = plot.querySelector(".trend");
  const area = plot.querySelector(".area");
  const formatIncome = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const percent = (value) => value.toFixed(1).replace("-", "−") + "%";
  const observations = incomes.map(([country, series], index) => {
    const start = series[0], end = series.at(-1);
    return { country, index, series, start, end, income: Math.log(start),
      growth: 100 * ((end / start) ** (1 / (series.length - 1)) - 1) };
  });
  for (const { country, index } of [...observations].sort((a,b) => a.country.localeCompare(b.country, "en"))) {
    picker.add(new Option(country, index));
  }
  const min = observations[0].income;
  const span = observations.at(-1).income - min;
  slider.max = observations.length - 1;
  const landmarks = ["Equatorial Guinea", "Liberia", "Kuwait"];
  for (const { country, income, growth } of observations) {
    const dot = document.createElement("span");
    dot.style.left = (income - min) / span * 100 + "%";
    dot.style.top = (8 - growth) / 14 * 100 + "%";
    if (landmarks.includes(country)) dot.dataset.name = country;
    points.append(dot);
  }
  function selectCountry(index) {
    if (points.children[index].classList.contains("selected")) return;
    const { country, growth, start, end, series } = observations[index];
    const dot = points.children[index];
    const label = country + " " + percent(growth);
    slider.value = index;
    slider.setAttribute("aria-valuetext", label);
    readout.textContent = label;
    points.querySelector(".selected")?.classList.remove("selected");
    dot.classList.add("selected");
    picker.value = index;
    first.textContent = formatIncome.format(start);
    last.textContent = formatIncome.format(end);
    rate.textContent = percent(growth);
    const low = Math.min(...series), range = Math.max(...series) - low || 1;
    const line = series.map((value, i) =>
      (i * 300 / (series.length - 1)).toFixed(2) + " " + (86 - (value - low) * 80 / range).toFixed(2)
    ).join(" L");
    trend.setAttribute("d", "M" + line);
    area.setAttribute("d", "M" + line + " V92 H0 Z");
    trend.parentElement.setAttribute("aria-label", country + ", GDP per person from " +
      first.textContent + " in 1970 to " + last.textContent + " in 2003");
    positionLabel();
    field.style.setProperty("--y", dot.style.top);
    readout.classList.toggle("below", parseFloat(dot.style.top) < 24);
  }
  let chosen;
  function choose(index) {
    points.children[chosen]?.classList.remove("chosen");
    chosen = index;
    points.children[index].classList.add("chosen");
    selectCountry(index);
  }
  picker.onchange = () => choose(Number(picker.value));
  slider.oninput = () => choose(slider.valueAsNumber);
  function positionLabel() {
    const x = points.querySelector(".selected").offsetLeft;
    const half = readout.offsetWidth / 2;
    field.style.setProperty("--tip", Math.max(half, Math.min(x, field.clientWidth - half)) + "px");
  }
  function inspectPoint(event) {
    const box = points.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    let nearest = 0, distance = Infinity;
    observations.forEach(({ income, growth }, index) => {
      const dx = (x - (income - min) / span) * box.width;
      const dy = (y - (8 - growth) / 14) * box.height;
      const d = dx * dx + dy * dy;
      if (d < distance) {
        nearest = index;
        distance = d;
      }
    });
    return nearest;
  }
  field.onpointermove = event => {
    if (event.pointerType !== "touch") selectCountry(inspectPoint(event));
  };
  field.onpointerleave = () => selectCountry(chosen);
  field.onclick = event => {
    slider.focus({ preventScroll: true });
    choose(inspectPoint(event));
  };
  plot.hidden = false;
  choose(observations.findIndex(row => row.country === "China"));
  new ResizeObserver(positionLabel).observe(field);
}
setupPlot(document.querySelector(".plot"));

// The pictures of the app follow the page, whether your system or the button chose its theme.
const appearance = document.querySelector(".appearance"), root = document.documentElement;
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (root.style.colorScheme || (systemDark.matches ? "dark" : "light")) === "dark";
function applyTheme() {
  const dark = isDark();
  for (const source of document.querySelectorAll("source[data-dark]")) source.media = !dark ? "not all" : source.dataset.dark || "all";
  for (const link of document.querySelectorAll("a.window")) link.href = link.href.replace(/(-dark)?\.webp$/, dark ? "-dark.webp" : ".webp");
  appearance.title = dark ? "Use the light theme" : "Use the dark theme";
  appearance.setAttribute("aria-label", appearance.title);
}
appearance.onclick = () => {
  root.style.colorScheme = isDark() ? "light" : "dark";
  try { localStorage.setItem("lathe-theme", root.style.colorScheme); } catch {}
  applyTheme();
};
systemDark.addEventListener("change", applyTheme);
applyTheme();
appearance.hidden = false;
