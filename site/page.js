// What the steps behind the three answers printed, cut to the lines the numbers come from.
const steps = {
  a: [
    ["Load the GDP file", "SQL", `       country  year        gdp
0  Afghanistan  1970  1731.1103
1  Afghanistan  1971  1748.3821
2  Afghanistan  1972  2119.6253
3  Afghanistan  1973  2119.4362
4  Afghanistan  1974  2148.0198`],
    ["Check coverage, gaps and duplicates", "SQL", `   rows_total  countries    y0    y1  non_missing_gdp  ...
0        5168        152  1970  2003             5168  ...`],
    ["Growth 1970 to 2003 by country", "SQL", `                country           g0           g1     ratio  cagr_pct
0                 China    500.02714   4970.45200  9.940364  7.207289
1     Equatorial Guinea   1212.51400  11600.34600  9.567185  7.083050
2              Maldives    626.64875   5153.89850  8.224541  6.593484
3                Taiwan   2872.18870  19885.64700  6.923517  6.038713
4              Botswana   1184.10900   8053.53840  6.801349  5.981522
5    Korea, Republic of   2621.30980  17595.13700  6.712345  5.939226
..                  ...          ...          ...       ...       ...`],
    ["Top ten growers, 1970 to 2003", "Python", `           country      g0       g1  cagr_pct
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
Correlation of log 1970 GDP with growth rate, all 152 countries: -0.02`],
  ],
  b: [
    ["Load and inspect the GDP file", "R", `...
rows: 5168
country missing: 0
year missing: 0
gdp missing: 0`],
    ["Check duplicates and country coverage", "R", `dup country-year: 0

 34
152
[1] 1970 2003
...`],
    ["Growth against starting income", "R", `...
countries: 152
corr(growth, log start): -0.021
                Estimate  Std. Error    t value  Pr(>|t|)
(Intercept)  0.018171769 0.012232834  1.4854914 0.1395124
loggdp0     -0.000381625 0.001499518 -0.2544985 0.7994590
slope 95% CI: -0.0033 0.0026
...`],
    ["Check convergence by sub-period", "R", `       period   n    slope   ci_low ci_high
l0  1970-1986 152 -0.00235 -0.00602 0.00132
l01 1986-2003 152  0.00383  0.00036 0.00730
l02 1970-2003 152 -0.00038 -0.00334 0.00258`],
    ["Test the later-period result for outliers", "R", `Spearman rho 1986-2003: 0.234
Trimmed (5-95% growth) slope: 0.00257  CI: 0.00031 0.00483  n= 136
                  grp    g
1 Poorer half in 1986 0.80
2 Richer half in 1986 1.74
...`],
    ["Growth 1986–2003 against 1986 income", "R", `...
  10%   50%   90%
-1.20  1.42  3.93`],
  ],
  c: [
    ["Load household file", "SQL", `      year     region           work  age  household_size  income
0     2015  Andalusia        Retired   38               1    <NA>
1     2016     Madrid        Retired   51               3   27892
2     2017  Catalonia       Employed   62               1   22484
3     2018    Galicia        Student   42               1   16026
...    ...        ...            ...  ...             ...     ...`],
    ["Check duplicates and raw gap", "R", `...
     region  income.n income.mean income.median income.sd
1 Andalusia   979.000   20722.425     20831.000  4857.036
2    Madrid   964.000   28094.878     27899.500  5082.436
...`],
    ["Adjust gap for composition", "R", `...
Madrid vs Andalusia: 7372 EUR, 95% CI [6930, 7815]
Madrid vs Andalusia: 7514 EUR, 95% CI [7153, 7876]
...`],
    ["Gap by year", "R", `     year n_and n_mad  gap   lo   hi
2015 2015   100    94 6944 5568 8319
2016 2016   101    88 6555 5170 7940
2017 2017    98    86 7344 5870 8818
2018 2018   101    96 6737 5316 8157
2019 2019    96    98 7616 6291 8941
2020 2020    99   108 7354 6059 8650
2021 2021   105    92 6798 5489 8107
2022 2022   101    81 7724 6296 9151
2023 2023    82   106 7201 5792 8610
2024 2024    96   115 8681 7415 9947
Years where Madrid > Andalusia: 10 of 10`],
  ],
};
const $ = (selector, within = document) => within.querySelector(selector), $$ = (selector, within = document) => [...within.querySelectorAll(selector)];
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const pills = new Map(); // a group of buttons, and what moves its highlight
const press = (buttons, on) => {
  buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === on)));
  pills.get(on?.parentElement)?.();
};
const comma = (value) => Math.round(value).toLocaleString("en-US");
const percent = (value) => value.toFixed(1).replace("-", "−") + "%";
const still = matchMedia("(prefers-reduced-motion: reduce)");

// Beside the answer are the steps it rests on. One is open; a number opens the step that printed it.
const where = $("#where"), list = $(".steps");
let thread, pinned;
function show({ step, number }, chosen) {
  const [title, language, text] = steps[thread][step], find = number?.dataset.find;
  $$(".answer button").forEach((b) => b.classList.toggle("current", b === number));
  const description = `Step ${step + 1}, ${title}, ${language} output`;
  $(".match").hidden = !number;
  $(".manual").hidden = !!number;
  if (number) {
    $(".origin").textContent = language + " output";
    $(".raw").textContent = find;
    $(".rounded").textContent = number.textContent;
    where.textContent = `${description} ${find}, shown as ${number.textContent}`;
  } else {
    $(".manual").textContent = `Step ${step + 1} of ${steps[thread].length} · ${language} output`;
    where.textContent = description;
  }
  $$("button", list).forEach((b, i) => b.setAttribute("aria-expanded", String(i === step)));
  $("#printed")?.remove();
  const printed = make("pre", { id: "printed", tabIndex: 0 }), sentence = text.lastIndexOf("\nCorr") + 1;
  const hit = find ? text.search(new RegExp("(?<![\\d.])" + find.replace(".", "\\.") + "(?!\\d)")) : -1, mark = make("mark", { textContent: find ?? "" });
  const part = (from, to) => (hit < from || hit >= to ? [text.slice(from, to)] : [text.slice(from, hit), mark, text.slice(hit + find.length, to)]);
  // A long last line wraps, so nothing hides at its end.
  // Keep the last column clear of the scroll edge, including in WebKit.
  printed.append(make("span", { className: "rows" }, ...part(0, sentence || text.length)));
  if (sentence) printed.append(make("span", { className: "sentence" }, ...part(sentence, text.length)));
  printed.style.setProperty("--chars", Math.max(...(sentence ? text.slice(0, sentence) : text).split("\n").map((l) => l.length)));
  if (chosen) printed.className = "swept";
  list.children[step].append(printed);
  const rounded = $(".rounded");
  rounded.classList.remove("swept-in");
  if (chosen && number) { rounded.offsetWidth; rounded.classList.add("swept-in"); }
  if (find) printed.scrollLeft = Math.max(0, mark.offsetLeft + mark.offsetWidth + 9 - printed.clientWidth);
}
function pin(state) {
  pinned = state;
  press($$(".answer button"), state.number);
  show(state, true);
}
// Where there is no room beside the answer, the steps come up from the bottom, and the number you tapped stays in view.
const source = $(".source"), narrow = matchMedia("(max-width: 960px)");
let trigger;
function sheet(open, under) {
  source.classList.toggle("open", open && narrow.matches);
  if (!open || !narrow.matches) return;
  trigger = under;
  source.scrollTop += $("#printed").parentElement.getBoundingClientRect().top - $(".grip").getBoundingClientRect().bottom;
  const mark = $("#printed mark"), below = mark ? mark.getBoundingClientRect().bottom + 16 - source.getBoundingClientRect().top - source.clientHeight : 0;
  if (below > 0) source.scrollTop += below;
  // For the opening answer, bring the question and its tabs into view together.
  const tabs = $(".asks").getBoundingClientRect().top - $("header").offsetHeight;
  const hidden = under.getBoundingClientRect().bottom + 28 - (innerHeight - source.offsetHeight);
  const shift = Math.max(hidden, tabs);
  if (under.matches(":focus-visible")) $(".grip button").focus({ preventScroll: true });
  if (shift > 0) scrollBy({ top: shift, behavior: still.matches ? "instant" : "smooth" });
}
document.addEventListener("click", (e) => { if (!e.target.closest(".source, .answer button, .ran")) sheet(false); });
function closeSheet() {
  sheet(false);
  trigger?.focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && source.classList.contains("open")) closeSheet(); });
$(".grip button").onclick = closeSheet;
narrow.addEventListener("change", () => sheet(false));
new IntersectionObserver(([e]) => { if (!e.isIntersecting) sheet(false); }).observe($(".threads"));
for (const b of $$(".ran")) b.onclick = () => { pin({ step: 0 }); sheet(true, b); };
const from = (number) => ({ number, step: number.dataset.step.slice(1) - 1 });
function setSteps(key) {
  thread = key;
  list.replaceChildren(...steps[key].map(([title, language], step) => {
    const b = make("button", {}, make("span", { textContent: step + 1 }), make("b", { textContent: title }), language);
    b.onclick = () => {
      pin({ step });
      if (narrow.matches) source.scrollTop += b.getBoundingClientRect().top - $(".grip").getBoundingClientRect().bottom;
    };
    return make("li", {}, b);
  }));
}
for (const b of $$(".answer button")) {
  b.onpointerenter = (e) => { if (hovers(e)) show(from(b)); };
  b.onpointerleave = b.onblur = () => show(pinned);
  b.onfocus = () => show(from(b));
  b.onclick = () => {
    pin(from(b));
    sheet(true, b);
  };
}

// Each line starts at 1× its own 1970 GDP per person. The largest value is just under 11×.
const years = 33, china = incomes.find(([name]) => name === "China")[1];
const ratio = (series, i) => series[i] / series[0];
const y = (value) => 1 - value / 12;
const path = (series) => "M" + series.map((_, i) => `${i * 1000 / years} ${(y(ratio(series, i)) * 1000).toFixed(1)}`).join(" L");
$(".paths .every").setAttribute("d", incomes.map(([, series]) => path(series)).join(""));
$(".paths .one").setAttribute("d", path(china));
// The headline underline is the same series in miniature.
const gain = china.at(-1) - china[0];
$(".stage em path").setAttribute("d", "M" + china.map((v, i) => `${196 * i / years} ${14 * (china.at(-1) - v) / gain}`).join(" L"));

// A line for each country, from the same series as the live chart. They sway slowly while they are in view.
const contours = incomes.slice().sort((a, b) => ratio(b[1], years) - ratio(a[1], years)).map(([, series], i) => {
  const t = i / incomes.length;
  return { t, heights: series.map((_, j) => 94 + 510 * t + 265 * Math.sin(Math.PI * j / years) ** 2 - 13 * Math.log(ratio(series, j))) };
});
const ridges = $$(".ridges").map((canvas) => {
  const pen = canvas.getContext("2d");
  let time = 0, drawn = 0, moving = 0, inView = false, last = 0, late = 0;
  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight, density = Math.min(devicePixelRatio, 1.5);
    if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
      canvas.width = Math.round(width * density); canvas.height = Math.round(height * density);
    }
    pen.setTransform(density, 0, 0, density, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.strokeStyle = getComputedStyle(canvas).color;
    const sway = .5 * Math.sin(time / 5);
    for (const { t, heights } of contours) {
      const x = (j) => width * j / years;
      const y = (j) => height / 650 * (heights[j] + 82 * Math.sin(14 * j / years - 5 * t + .4 + sway) + 9 * Math.sin(6 * j / years + 4 * t - time / 2.5));
      pen.globalAlpha = .22 + t * .45;
      pen.beginPath(); pen.moveTo(0, y(0));
      for (let j = 1, at = y(1); j < years; j++) { const next = y(j + 1); pen.quadraticCurveTo(x(j), at, (x(j) + x(j + 1)) / 2, (at + next) / 2); at = next; }
      pen.lineTo(width, y(years)); pen.stroke();
    }
  }
  function sway(now) {
    // A computer that can't keep up gets a still background, so the rest of the page stays smooth.
    late = Math.max(0, late + (now - last > 40 ? 1 : -1)); last = now;
    if (late > 8) return;
    moving = requestAnimationFrame(sway);
    if (now - drawn < 30) return; // 30 pictures a second are enough for something this slow
    time += Math.min(now - drawn, 100) / 1000; drawn = now;
    draw();
  }
  function set() { cancelAnimationFrame(moving); if (inView && !still.matches && late <= 8) moving = requestAnimationFrame(sway); }
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; set(); }).observe(canvas);
  new ResizeObserver(draw).observe(canvas);
  still.addEventListener("change", set);
  return draw;
});

// The four example graphs and the comparison keep their axes in place while the data is drawn over them.
if (!still.matches) for (const picture of $$(".kinds picture, .same figure:last-child picture")) {
  const axes = picture.cloneNode(true), bare = (name) => name.replace(/(kind|graph)-/, "axes-");
  for (const s of $$("source", axes)) s.srcset = bare(s.getAttribute("srcset"));
  const image = $("img", axes);
  image.src = bare(image.getAttribute("src")); image.alt = "";
  axes.className = "axes"; picture.classList.add("drawn"); picture.prepend(axes);
  $(":scope > img", picture).addEventListener("animationend", () => axes.remove(), { once: true });
}
// Graphs draw themselves when a good part of them is in view, not while they are still below the screen.
const reached = new Map(); // what else to do for some of them
const arrivals = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) { target.classList.remove("unseen"); reached.get(target)?.(); arrivals.unobserve(target); }
}, { rootMargin: "0px 0px -6% 0px", threshold: .25 });
for (const part of $$(".drawn, .examples .app, .changes, .papers, .card")) { part.classList.add("unseen"); arrivals.observe(part); }

const out = "cubic-bezier(.19, 1, .22, 1)";
// Show one of the views that share a place. The others wait on the side their button is on.
function stand(views, on) {
  views.forEach((view, i) => {
    view.classList.toggle("away", i !== on);
    view.inert = i !== on; view.hidden = false;
    view.style.setProperty("--side", Math.sign(i - on));
  });
}
const panels = (buttons) => buttons.map((b) => document.getElementById(b.getAttribute("aria-controls")));
function selectPanel(buttons, selected) {
  press(buttons, selected);
  stand(panels(buttons), buttons.indexOf(selected));
}
const tour = $$(".tour button");
selectPanel(tour, tour[0]);
tour.forEach((button, i) => {
  button.onclick = () => selectPanel(tour, button);
  button.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tour[(i + (event.key === "ArrowRight" ? 1 : -1) + tour.length) % tour.length];
    next.focus();
    selectPanel(tour, next);
  };
});

// Browsers follow a tap with a made-up mouse move at the same spot. Only a real mouse hovers.
let touched = -Infinity;
for (const type of ["pointerdown", "pointerup", "pointercancel"]) addEventListener(type, (e) => { if (e.pointerType === "touch") touched = e.timeStamp; }, true);
const hovers = (e) => e.pointerType !== "touch" && !e.buttons && e.timeStamp - touched > 500;

// A native range handles taps, dragging and arrow keys. Hover previews the year under the pointer.
function trackYears(input, draw, discrete = false) {
  function update() {
    const label = draw(input.valueAsNumber - Number(input.min));
    input.setAttribute("aria-valuetext", input.value + ", " + label);
  }
  input.oninput = update;
  input.onpointermove = (e) => {
    if (hovers(e)) {
      const span = input.max - input.min, x = e.offsetX / input.clientWidth;
      input.value = Number(input.min) + (discrete ? Math.floor((span + 1) * x) : Math.round(span * x));
      update();
    }
  };
  update();
}
const cursor = $(".cursor");
trackYears($(".plot input"), (i) => {
  const multiple = ratio(china, i);
  cursor.style.setProperty("--x", i / years * 100 + "%");
  cursor.style.setProperty("--y", y(multiple) * 100 + "%");
  cursor.classList.toggle("start", i < years / 2);
  $("output", cursor).textContent = `${1970 + i} · ${multiple.toFixed(1)}×`;
  return `${multiple.toFixed(1)} times the 1970 level`;
});

const gaps = $$(".gaps li");
gaps.forEach((point, i) => point.style.setProperty("--i", i));
trackYears($(".intervals input"), (i) => {
  const point = gaps[i], amount = "€" + $("b", point).textContent;
  $(".gaps .selected")?.classList.remove("selected");
  point.classList.add("selected");
  $(".intervals output").textContent = `${2015 + i} · ${amount}`;
  return amount;
}, true);

// Compare each year with its predecessor, starting in 1971.
const changes = china.slice(1).map((value, i) => 100 * (value / china[i] - 1));
const columns = changes.map((value, i) => {
  const bar = make("i", { className: value < 0 ? "decline" : "" });
  bar.style.height = Math.abs(value) / 16 * 100 + "%";
  bar.style.setProperty("--i", i);
  return bar;
});
$(".columns").append(...columns);
$(".readout span").textContent = `${changes.filter(v => v > 0).length} increases`;
trackYears($(".history input"), (i) => {
  const change = changes[i], amount = (change > 0 ? "+" : "−") + Math.abs(change).toFixed(2) + "%";
  $(".columns .selected")?.classList.remove("selected");
  columns[i].classList.add("selected");
  $(".readout output").textContent = `${1971 + i}  ${amount}`;
  return amount;
}, true);

// On a phone, the number in the first answer opens the view that checks it.
$(".said button").onclick = () => { selectPanel(tour, tour[1]); tour[1].focus({ preventScroll: true }); };

const views = $$(".views button");
selectPanel(views, views[0]);
for (const view of views) view.onclick = () => selectPanel(views, view);

// The scatter plot of the second answer, with the line and interval its figure drew.
function setupScatter(field) {
  const slider = $("input", field), readout = $("output", field), points = $(".points", field), from = 1986 - 1970;
  const rows = incomes.map(([country, s]) => ({ country, x: Math.log(s[from]), y: 100 * Math.log(s.at(-1) / s[from]) / (years - from) })).sort((a, b) => a.x - b.x);
  const min = rows[0].x, span = rows.at(-1).x - min, left = (x) => (x - min) / span * 100, top = (y) => 55 - y * 4.5;
  for (const { x, y } of rows) { const dot = make("span"); dot.style.cssText = `left:${left(x)}%;top:${top(y)}%`; points.append(dot); }
  const n = rows.length, mean = (f) => rows.reduce((t, r) => t + f(r), 0) / n, mx = mean((r) => r.x), my = mean((r) => r.y);
  const sxx = rows.reduce((t, r) => t + (r.x - mx) ** 2, 0), slope = rows.reduce((t, r) => t + (r.x - mx) * (r.y - my), 0) / sxx, at = (x) => my + slope * (x - mx);
  const se = Math.sqrt(rows.reduce((t, r) => t + (r.y - at(r.x)) ** 2, 0) / (n - 2)), half = (x) => 1.976 * se * Math.sqrt(1 / n + (x - mx) ** 2 / sxx);
  const xs = Array.from({ length: 25 }, (_, i) => min + span * i / 24), line = (f, list = xs) => list.map((x) => `${left(x)} ${top(f(x))}`).join(" L");
  $(".fit", field).setAttribute("d", "M" + line(at));
  $(".band", field).setAttribute("d", `M${line((x) => at(x) + half(x))} L${line((x) => at(x) - half(x), [...xs].reverse())}Z`);
  let chosen;
  function select(index) {
    const { country, x, y } = rows[index], dot = points.children[index];
    $(".selected", points)?.classList.remove("selected"); dot.classList.add("selected");
    slider.value = index; readout.textContent = `${country} ${percent(y)}`; slider.setAttribute("aria-valuetext", readout.textContent);
    const width = field.clientWidth, side = readout.offsetWidth / 2;
    readout.style.left = Math.max(side, Math.min(left(x) / 100 * width, width - side)) + "px"; readout.style.top = top(y) + "%";
    readout.classList.toggle("below", top(y) < 14);
  }
  const choose = (index) => select(chosen = index);
  const nearest = (e) => {
    const box = points.getBoundingClientRect(), px = e.clientX - box.left, py = e.clientY - box.top;
    const far = ({ x, y }) => (left(x) / 100 * box.width - px) ** 2 + (top(y) / 100 * box.height - py) ** 2;
    return rows.reduce((best, row, i) => (far(row) < far(rows[best]) ? i : best), 0);
  };
  field.onpointermove = (e) => { if (hovers(e)) select(nearest(e)); };
  field.onpointerleave = () => select(chosen);
  field.onclick = (e) => { slider.focus({ preventScroll: true }); choose(nearest(e)); };
  slider.oninput = () => choose(slider.valueAsNumber);
  chosen = rows.findIndex((r) => r.country === "China");
  new ResizeObserver(() => select(chosen)).observe(field);
  return () => select(chosen);
}
const scatter = setupScatter($(".field"));

const asks = $$(".asks button");
const answers = panels(asks), room = $(".threads");
function open(ask) {
  const before = asks.findIndex((b) => b.getAttribute("aria-pressed") === "true"), on = asks.indexOf(ask), tall = room.offsetHeight;
  press(asks, ask);
  stand(answers, on);
  const first = $(".answer button", answers[on]);
  setSteps(first.dataset.step[0]); pin(from(first));
  if (ask === asks[1]) scatter();
  if (still.matches || on === before) return;
  // On a phone the answers differ in height, so what follows moves along instead of jumping.
  if (room.offsetHeight !== tall) room.animate([{ height: tall + "px" }, { height: room.offsetHeight + "px" }], { duration: 400, easing: out });
  list.animate([{ opacity: 0, transform: `translateX(${Math.sign(on - before) * 28}px)` }, {}], { duration: 500, easing: out });
}
asks.forEach((b) => { b.onclick = () => open(b); });
open(asks[0]);

// Return to the GDP example even if the visitor has explored another question.
for (const link of $$('.screens a[href="#examples"]')) link.onclick = () => {
  open(asks[2]);
  selectPanel(views, link.closest("#analysis") ? views[1] : views[0]);
};

// Keep the chart counter in sync with both swipes and arrow presses.
const gallery = $(".kinds"), charts = $$("figure", gallery);
const [back, next] = $$(".gallery-controls button");
function chartIndex() {
  const stride = charts[1].offsetLeft - charts[0].offsetLeft;
  return stride ? Math.round(gallery.scrollLeft / stride) : 0;
}
function updateCounter() {
  const count = (chartIndex() + 1) + " of " + charts.length;
  const label = $(".gallery-controls span");
  if (label.textContent !== count) label.textContent = count;
}
function moveChart(delta) {
  const index = (chartIndex() + delta + charts.length) % charts.length;
  gallery.scrollTo({ left: charts[index].offsetLeft - charts[0].offsetLeft, behavior: still.matches ? "instant" : "smooth" });
}
back.onclick = () => moveChart(-1);
next.onclick = () => moveChart(1);
gallery.onscroll = updateCounter;
new ResizeObserver(updateCounter).observe(gallery);

// Each combination of survey filters has a precomputed set of results.
const regions = ["Andalusia", "Catalonia", "Galicia", "Madrid"], kinds = ["Employed", "Self-employed", "Retired", "Student"];
const picked = [undefined, undefined], [byYear, byRegion, bySize] = $$(".card svg"), svgNS = "http://www.w3.org/2000/svg";
// Keep the other regions as context when a single region is selected.
const flat = ([, , trend, , size]) => [trend.flat(), survey[`All|${picked[0] ?? "All"}`][3], size.flat()];
const draw = (svg, parts) => svg.replaceChildren(...parts.map(([tag, props, text]) => { const e = document.createElementNS(svgNS, tag); for (const k in props) e.setAttribute(k, props[k]); if (text != null) e.textContent = text; return e; }));
const cell = () => survey[`${picked[1] ?? "All"}|${picked[0] ?? "All"}`];
let now = flat(cell()), totals, frame;
const grown = [1, 1, 1]; // how much of each chart is drawn
function trend(values) {
  const W = byYear.clientWidth, H = byYear.clientHeight, L = 42, B = H - 28, x = (i) => L + 3 + i * (W - L - 21) / 9, y = (v) => 10 + (35000 - v) / 25000 * (B - 10);
  const mid = values.filter((_, i) => i % 2 === 0), half = values.filter((_, i) => i % 2);
  // The line is drawn from the left, with its dot in front.
  const at = 9 * grown[0], whole = Math.floor(at), between = (list) => (whole > 8 ? list[9] : list[whole] + (list[whole + 1] - list[whole]) * (at - whole));
  const upTo = (list) => (whole > 8 ? list : [...list.slice(0, whole + 1), between(list)]), tip = Math.min(9, at);
  const across = (i) => x(Math.min(i, tip)), line = upTo(mid), spread = upTo(half);
  draw(byYear, [
    ...[10, 15, 20, 25, 30, 35].flatMap((k) => [["line", { x1: L, x2: W, y1: y(k * 1000), y2: y(k * 1000), class: "grid" }], ["text", { x: L - 10, y: y(k * 1000) + 4, "text-anchor": "end" }, "€" + k + "k"]]),
    ["path", { class: "band", d: `M${line.map((v, i) => `${across(i)} ${y(v + spread[i])}`).join(" L")} L${line.map((v, i) => `${across(i)} ${y(v - spread[i])}`).reverse().join(" L")}Z` }],
    ["path", { class: "line", d: "M" + line.map((v, i) => `${across(i)} ${y(v)}`).join(" L") }],
    ["circle", { cx: x(tip), cy: y(between(mid)), r: 4 }],
    ...mid.flatMap((_, i) => (i % (W < 480 ? 3 : 1) ? [] : [["text", { x: x(i), y: H - 6, "text-anchor": "middle" }, 2015 + i]])),
  ]);
}
function compareRegions(values) {
  const width = byRegion.clientWidth, height = byRegion.clientHeight / regions.length;
  draw(byRegion, regions.flatMap((name, i) => {
    const top = i * height, active = !picked[1] || name === picked[1];
    return [
      ["text", { x: 0, y: top + 14 }, name],
      ["text", { x: width, y: top + 14, "text-anchor": "end", class: active ? "value" : "" }, "€" + comma(values[i])],
      ["rect", { x: 0, y: top + 22, height: 9, width: width * values[i] / 35000 * grown[1], rx: 3, class: active ? "primary" : "comparison" }],
    ];
  }));
}
function households(values) {
  const W = bySize.clientWidth, H = bySize.clientHeight, B = H - 28;
  const x = (v) => 38 + (v - 10000) / 25000 * (W - 68), y = (i) => (i + .5) * B / 5 + 6;
  draw(bySize, [
    ...[10, 20, 30].flatMap((k) => [["line", { x1: x(k * 1000), x2: x(k * 1000), y1: 0, y2: B, class: "grid" }], ["text", { x: x(k * 1000), y: H - 6, "text-anchor": "middle" }, "€" + k + "k"]]),
    ...[1, 2, 3, 4, 5].flatMap((size, i) => {
      const v = values[i * 2], half = values[i * 2 + 1] * grown[2];
      return [
        ["text", { x: 0, y: y(i) + 4 }, size],
        ["line", { x1: x(v - half), x2: x(v + half), y1: y(i), y2: y(i), class: "line" }],
        ["circle", { cx: x(v), cy: y(i), r: 4 }],
        ["text", { x: x(v), y: y(i) - 9, "text-anchor": "middle", class: "value" }, comma(v)],
      ];
    }),
  ]);
}
function paint() {
  trend(now[0]); compareRegions(now[1]); households(now[2]);
}
function filter() {
  const data = cell(), [answers, left, trendRows, region, size] = data;
  const to = flat(data), was = now, began = performance.now();
  const first = trendRows[0][0], last = trendRows[9][0], change = Math.round((last / first - 1) * 100);
  const best = Math.max(...region.filter(v => v != null)), place = regions[region.indexOf(best)];
  const largest = size.reduce((hi, row) => row[0] > hi[0] ? row : hi);
  const found = [
    [last, `${change < 0 ? "−" : "+"}${Math.abs(change)}% since 2015`],
    [best, picked[1] ? place : `${place} ranks first`],
    [largest[0], `Highest for ${size.indexOf(largest) + 1}-person households`],
  ];
  $$(".card").forEach((card, i) => {
    const [value, caption] = found[i];
    $("span", card).textContent = caption;
    $("svg", card).setAttribute("aria-label", `${$("figcaption", card).firstChild.textContent}. €${comma(value)}. ${caption}`);
  });
  $(".board [role=status]").textContent = `${comma(answers)} simulated responses with income data. Excluded ${left} missing values. Bands and whiskers show 95% confidence intervals.`;
  cancelAnimationFrame(frame);
  const goal = found.map(([value]) => value), start = totals ?? goal, heads = $$(".card b");
  const step = (time) => {
    const t = still.matches ? 1 : Math.min(1, Math.max(0, time - began) / 320), ease = 1 - (1 - t) ** 3;
    now = to.map((list, i) => list.map((v, k) => was[i][k] + (v - was[i][k]) * ease));
    totals = goal.map((v, i) => start[i] + (v - start[i]) * ease);
    heads.forEach((b, i) => { b.textContent = "€" + comma(totals[i]); });
    paint();
    if (t < 1) frame = requestAnimationFrame(step);
  };
  step(began);
}
$$(".by").forEach((group, i) => {
  const choices = [undefined, ...(i ? regions : kinds)];
  const select = make("select", {});
  select.setAttribute("aria-label", group.getAttribute("aria-label"));
  function choose(index) {
    picked[i] = choices[index];
    select.selectedIndex = index;
    const buttons = $$("button", group);
    press(buttons, buttons[index]);
    filter();
  }
  choices.forEach((name, index) => {
    const b = make("button", { textContent: name ?? "All", onclick: () => choose(index) });
    b.setAttribute("aria-pressed", String(!name)); group.append(b);
    select.add(new Option(name ?? "All"));
  });
  select.onchange = () => choose(select.selectedIndex);
  group.append(select);
});
filter();
new ResizeObserver(paint).observe($(".board"));
// Each chart is drawn once, when it comes into view.
if (!still.matches) {
  const cards = $$(".card"), began = cards.map(() => 0);
  let drawing = false;
  const step = (time) => {
    began.forEach((start, i) => { if (start) grown[i] = 1 - (1 - Math.min(1, Math.max(0, time - start) / 900)) ** 4; });
    paint();
    drawing = began.some((start, i) => start && grown[i] < 1);
    if (drawing) requestAnimationFrame(step);
  };
  cards.forEach((card, i) => {
    grown[i] = 0;
    reached.set(card, () => { began[i] = performance.now() + i * 80; if (!drawing) { drawing = true; requestAnimationFrame(step); } });
  });
}

// What each level of trust lets through without a question.
const levels = { "Talk only": "ynnn", "Ask every time": "yaaa", "Ask when it matters": "yyaa", "Full access": "yyyy" }, says = { y: "Goes ahead", a: "Asks you first", n: "Doesn’t" };
const modes = $$(".modes button"), results = $$(".allow dd");
const [run, skip] = $$(".decide button"), again = $(".again");
function stage(state, asked) {
  for (const part of $$("[data-in]")) part.hidden = !part.dataset.in.split(" ").includes(state);
  again.hidden = !asked;
}
// The button that was pressed goes away, so the keyboard continues from the one that replaces it.
run.onclick = () => { stage("ran", true); again.focus({ preventScroll: true }); };
skip.onclick = () => { stage("skip", true); again.focus({ preventScroll: true }); };
again.onclick = () => { stage("ask"); run.focus({ preventScroll: true }); };
function trust(mode) {
  press(modes, mode);
  stage({ y: "ran", a: "ask", n: "talk" }[levels[mode.textContent][1]]);
  results.forEach((dd, i) => {
    const k = levels[mode.textContent][i];
    if (dd.className && dd.className !== k && !still.matches) dd.animate([{ opacity: 0, transform: "translateY(8px)" }, {}], { duration: 320, delay: i * 40, fill: "backwards", easing: out });
    dd.className = k; dd.textContent = says[k];
  });
}
modes.forEach((b) => { b.onclick = () => trust(b); });
trust(modes[1]);

// The pictures of the app follow the page, whether your system or the button chose its theme.
const appearance = $(".appearance"), root = document.documentElement;
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (root.style.colorScheme || (systemDark.matches ? "dark" : "light")) === "dark";
function applyTheme() {
  const dark = isDark();
  for (const source of $$("source[data-dark]")) source.media = !dark ? "not all" : source.dataset.dark || "all";
  for (const link of $$("a.window")) link.href = link.href.replace(/(-dark)?\.webp$/, dark ? "-dark.webp" : ".webp");
  for (const draw of ridges) draw();
  appearance.title = dark ? "Use the light theme" : "Use the dark theme";
  appearance.setAttribute("aria-label", appearance.title);
}
function changeTheme() {
  root.style.colorScheme = isDark() ? "light" : "dark";
  try { localStorage.setItem("lathe-theme", root.style.colorScheme); } catch {}
  applyTheme();
}
// The whole page fades over at once, instead of each part in its own time.
appearance.onclick = () => (document.startViewTransition && !still.matches ? document.startViewTransition(changeTheme) : changeTheme());
systemDark.addEventListener("change", applyTheme);
applyTheme();
appearance.hidden = false;

// Keep the place the visitor tapped in view when enlarging the app.
const viewer = $(".viewer"), pan = $(".pan"), zoom = $(".zoom");
function magnify(on, x = .5, y = .5) {
  pan.classList.toggle("enlarged", on);
  zoom.setAttribute("aria-pressed", String(on));
  zoom.setAttribute("aria-label", on ? "Fit image" : "Zoom in");
  pan.scrollLeft = x * pan.scrollWidth - pan.clientWidth / 2;
  pan.scrollTop = y * pan.scrollHeight - pan.clientHeight / 2;
}
for (const link of $$("a.window")) {
  link.setAttribute("aria-haspopup", "dialog");
  link.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const image = $("img", link);
    $("#picture-title").textContent = link.dataset.title;
    pan.replaceChildren(make("img", { src: image.currentSrc, alt: image.alt }));
    viewer.showModal();
    magnify(false);
  };
}
zoom.onclick = () => magnify(!pan.classList.contains("enlarged"));
pan.onclick = (e) => {
  if (e.target.tagName !== "IMG") return;
  if (pan.classList.contains("enlarged")) magnify(false);
  else magnify(true, e.offsetX / e.target.clientWidth, e.offsetY / e.target.clientHeight);
};
$(".dismiss").onclick = () => viewer.close();
viewer.onclick = (e) => { if (e.target === viewer) viewer.close(); };

// On a phone the links fold into a menu.
const bar = $("header"), menu = $(".menu");
const unfold = (on) => { bar.classList.toggle("unfolded", on); menu.setAttribute("aria-expanded", String(on)); };
menu.onclick = () => {
  unfold(!bar.classList.contains("unfolded"));
  if (bar.classList.contains("unfolded") && menu.matches(":focus-visible")) $("nav a").focus();
};
bar.addEventListener("focusout", (e) => { if (e.relatedTarget && !bar.contains(e.relatedTarget)) unfold(false); });
narrow.addEventListener("change", () => unfold(false));
document.addEventListener("click", (e) => { if (!e.target.closest(".menu, .appearance")) unfold(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bar.classList.contains("unfolded")) { unfold(false); menu.focus(); } });

// The highlight of each group of buttons glides to the one that was chosen.
for (const group of $$(".tour, .asks, .views, .modes, .by")) {
  const inked = group.matches(".modes, .by"), buttons = $$("button", group), pill = make("i", { className: "pill" });
  const words = inked ? buttons.map((b) => pill.appendChild(make("b", { textContent: b.textContent }))) : [];
  pill.setAttribute("aria-hidden", "true");
  group.append(pill);
  const box = (b) => [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight];
  const size = (e, width, height) => { e.style.width = width + "px"; e.style.height = height + "px"; };
  const place = () => {
    const [x, y, w, h] = box($("[aria-pressed=true]", group));
    if (!inked) { size(pill, w, h); pill.style.transform = `translate(${x}px, ${y}px)`; return; }
    const all = buttons.map(box), width = Math.max(...all.map(([x, , w]) => x + w)), height = Math.max(...all.map(([, y, , h]) => y + h));
    size(pill, width, height);
    words.forEach((word, i) => { const [x, y, w, h] = all[i]; size(word, w, h); word.style.left = x + "px"; word.style.top = y + "px"; });
    pill.style.clipPath = `inset(${y}px ${width - x - w}px ${height - y - h}px ${x}px round 22px)`;
  };
  group.classList.add("glides"); group.classList.toggle("inked", inked);
  pills.set(group, place);
  // The buttons change width on their own when the font arrives.
  const resized = new ResizeObserver(() => { pill.style.transition = "none"; place(); pill.offsetWidth; pill.style.transition = ""; });
  for (const part of [group, ...buttons]) resized.observe(part);
}
