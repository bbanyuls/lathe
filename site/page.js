// What steps 3 and 4 of the thread printed, as Lathe kept it. Only the rows that matter here.
const steps = {
  3: { title: "Growth by starting income", printed: `R2 0.0 N 152
corr -0.021

group          mean median count
Poorer in 1970 1.34   1.11    76
Richer in 1970 1.68   1.84    76` },
  4: { title: "Difference in mean growth", printed: `Richer minus poorer mean growth:
0.34 95% CI -0.3 0.99 p 0.291` },
};
const numbers = document.querySelectorAll("blockquote button");
const where = document.getElementById("where"), printed = document.getElementById("printed");

const interval = document.querySelector(".interval");
let pinned, current;
function show(button) {
  if (current === button) return;
  current = button;
  const { step, find } = button.dataset, { title, printed: text } = steps[step], at = text.indexOf(find), value = find.trim();
  for (const b of numbers) b.classList.toggle("current", b === button);
  interval.hidden = step !== "4";
  for (const tick of interval.querySelectorAll(".bounds span")) {
    tick.classList.toggle("current", Number(tick.textContent.replace("−", "-")) === Number(find));
  }
  const name = document.createElement("b"), mark = document.createElement("mark");
  name.textContent = title; mark.textContent = value;
  where.replaceChildren(name, `Step ${step} · Python output`);
  printed.replaceChildren(text.slice(0, at), mark, text.slice(at + value.length));
  printed.scrollLeft = mark.getBoundingClientRect().left - printed.getBoundingClientRect().left + printed.scrollLeft - printed.clientWidth / 2;
}
function pin(button) {
  pinned = button;
  for (const b of numbers) b.setAttribute("aria-pressed", String(b === button));
  show(button);
}
for (const b of numbers) {
  b.onpointerenter = e => { if (e.pointerType === "mouse") show(b); };
  b.onpointerleave = () => show(pinned);
  b.onfocus = () => show(b);
  b.onblur = () => show(pinned);
  b.onkeydown = e => { if (e.key === "Escape") show(pinned); };
  b.onclick = () => pin(b);
}
pin(document.querySelector('[data-find="0.34"]'));

const views = document.querySelector(".views");
const buttons = views.querySelectorAll("button");
const shots = document.querySelectorAll(".shot");
buttons.forEach((button, index) => {
  button.addEventListener("click", () => {
    buttons.forEach((option, i) => {
      option.setAttribute("aria-pressed", String(i === index));
      shots[i].hidden = i !== index;
    });
  });
});
views.hidden = false;

const metric = document.querySelector(".metric");
const chart = document.querySelector(".chart");
const statistics = [[1.34, 1.68], [1.11, 1.84]];
metric.querySelectorAll("button").forEach((button, index) => {
  button.addEventListener("click", () => {
    const values = statistics[index];
    const findings = document.querySelectorAll(".findings blockquote");
    findings.forEach((text, i) => { text.inert = i !== index; });
    pin(findings[index].querySelector(index === 0 ? '[data-find="0.34"]' : "button"));
    for (const option of metric.children) option.setAttribute("aria-pressed", String(option === button));
    chart.querySelectorAll("strong").forEach((label, group) => {
      label.textContent = values[group].toFixed(2) + "%";
      chart.querySelectorAll(".bar span")[group].style.transform = `scaleX(${values[group] / 2})`;
    });
    chart.querySelector(".gap").textContent =
      button.textContent + " gap of " + (values[1] - values[0]).toFixed(2) + " percentage points";
  });
});
metric.hidden = false;

const viewer = document.querySelector("dialog");
const canvas = viewer.querySelector(".canvas");
const zoom = viewer.querySelector("button");
function setZoom(expanded) {
  zoom.textContent = expanded ? "Fit image" : "Zoom in";
  canvas.classList.toggle("expanded", expanded);
  canvas.scrollTo(0, 0);
}
zoom.onclick = () => setZoom(!canvas.classList.contains("expanded"));
viewer.onclick = event => {
  if (event.target === viewer) viewer.close();
};
shots.forEach((figure, index) => {
  figure.addEventListener("click", event => {
    const link = event.target.closest('a[href$=".webp"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const image = canvas.querySelector("img");
    image.src = link.href;
    image.alt = link.querySelector("img").alt;
    viewer.querySelector("strong").textContent = buttons[index].textContent;
    viewer.showModal();
    setZoom(window.matchMedia("(max-width: 640px)").matches);
  });
});

// Use the same annualized log change as the growth study.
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
      growth: 100 * Math.log(end / start) / (series.length - 1) };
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
    const label = country + "  " + (growth > 0 ? "+" : "") + growth.toFixed(2) + "%";
    slider.value = index;
    slider.setAttribute("aria-valuetext", label);
    readout.textContent = label;
    points.querySelector(".selected")?.classList.remove("selected");
    dot.classList.add("selected");
    picker.value = index;
    first.textContent = formatIncome.format(start);
    last.textContent = formatIncome.format(end);
    rate.textContent = (growth > 0 ? "+" : "") + growth.toFixed(2) + "%";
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
    field.style.setProperty("--x", dot.style.left);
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

// Keep the current chapter visible in the sticky navigation.
const chapters = Array.from(document.querySelectorAll("nav a"), link => ({
  link, section: document.querySelector(link.hash)
}));
let currentChapter;
function trackChapter() {
  const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
  const active = atBottom ? chapters.at(-1) :
    chapters.findLast(({ section }) => section.getBoundingClientRect().top <= 110);
  if (active === currentChapter) return;
  currentChapter?.link.removeAttribute("aria-current");
  active?.link.setAttribute("aria-current", "location");
  currentChapter = active;
}
window.addEventListener("scroll", trackChapter, { passive: true });
window.addEventListener("resize", trackChapter);
trackChapter();

const appearance = document.querySelector(".appearance");
const root = document.documentElement;
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function currentTheme() {
  return root.style.colorScheme || (systemDark.matches ? "dark" : "light");
}
function applyTheme() {
  const dark = currentTheme() === "dark";
  for (const shot of shots) {
    const link = shot.querySelector("a");
    const name = link.dataset.view + (dark ? "-dark" : "");
    shot.querySelector("source").srcset = name + "-small.webp";
    link.href = shot.querySelector("img").src = name + ".webp";
  }
  appearance.title = dark ? "Switch to Paper" : "Switch to Graphite";
  appearance.setAttribute("aria-label", appearance.title);
}
appearance.onclick = () => {
  root.style.colorScheme = currentTheme() === "light" ? "dark" : "light";
  try { localStorage.setItem("lathe-theme", root.style.colorScheme); } catch {}
  applyTheme();
};
systemDark.addEventListener("change", applyTheme);
applyTheme();
appearance.hidden = false;

// Repeated elliptical cuts form a lathe engraving.
const engraving = document.querySelector(".engraving");
const turns = engraving.querySelector("g");
for (let angle = 0; angle < 180; angle += 5) {
  const cut = document.createElementNS(engraving.namespaceURI, "use");
  cut.setAttribute("href", "#cut");
  cut.setAttribute("transform", "rotate(" + angle + " 210 210)");
  turns.append(cut);
}
const opposite = engraving.cloneNode(true);
opposite.querySelector("defs").remove();
opposite.querySelector("g").removeAttribute("id");
engraving.after(opposite);
