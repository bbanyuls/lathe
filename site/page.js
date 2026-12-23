// What step 2 of the thread in the first picture printed for the ten fastest.
const title = "Compute 1970–2003 growth by country";
const text = `year                   1970      2003  growth_pct  cagr_pct
country
China                500.03   4970.45      894.04      7.21
Equatorial Guinea   1212.51  11600.35      856.72      7.08
Maldives             626.65   5153.90      722.45      6.59
Taiwan              2872.19  19885.65      592.35      6.04
Botswana            1184.11   8053.54      580.13      5.98
Korea, Republic of  2621.31  17595.14      571.23      5.94
Malta               3015.74  18786.72      522.96      5.70
Malaysia            2571.76  12130.75      371.69      4.81
Macao               7004.75  30419.53      334.27      4.55
Thailand            1748.07   7275.02      316.18      4.42`;
const numbers = document.querySelectorAll(".demo button");
const where = document.getElementById("where"), printed = document.getElementById("printed");
let pinned;
function show(button) {
  const { find } = button.dataset;
  for (const b of numbers) b.classList.toggle("current", b === button);
  const name = document.createElement("b"), mark = document.createElement("mark");
  name.textContent = title; mark.textContent = find;
  where.replaceChildren(name, "Step 2, what the Python printed");
  // The two yearly columns leave on a phone, where the table would be cut in the middle of a number.
  printed.replaceChildren(...text.split("\n").map((line) => {
    const row = document.createElement("span"), years = document.createElement("span"), rest = line.slice(37), hit = rest.indexOf(find);
    years.textContent = line.slice(18, 37);
    row.append(line.slice(0, 18).padEnd(18), years, ...(hit < 0 ? [rest] : [rest.slice(0, hit), mark, rest.slice(hit + find.length)]));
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
  for (const { income, growth } of observations) {
    const dot = document.createElement("span");
    dot.style.left = (income - min) / span * 100 + "%";
    dot.style.top = (8 - growth) / 14 * 100 + "%";
    dot.classList.toggle("loss", growth < 0);
    points.append(dot);
  }
  function selectCountry(index) {
    if (points.children[index].classList.contains("selected")) return;
    const { country, growth, start, end, series } = observations[index];
    const dot = points.children[index];
    const label = country + "  " + (growth > 0 ? "+" : "") + growth.toFixed(1) + "%";
    slider.value = index;
    slider.setAttribute("aria-valuetext", label);
    readout.textContent = label;
    points.querySelector(".selected")?.classList.remove("selected");
    dot.classList.add("selected");
    picker.value = index;
    first.textContent = formatIncome.format(start);
    last.textContent = formatIncome.format(end);
    rate.textContent = (growth > 0 ? "+" : "") + growth.toFixed(1) + "%";
    plot.classList.toggle("decline", growth < 0);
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
