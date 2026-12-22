const byId = id => document.getElementById(id);
const country = byId("country"), compare = byId("compare"), year = byId("year");
for (const name of Object.keys(series)) {
  country.add(new Option(name, name));
  compare.add(new Option(name, name));
}
country.value = "Spain";
compare.value = "Brazil";

function update(event) {
  if (country.value === compare.value) {
    const other = event?.target === compare ? country : compare;
    other.value = other.dataset.last;
  }
  country.dataset.last = compare.value;
  compare.dataset.last = country.value;
  const lines = [country, compare].map(select => {
    const values = series[select.value].slice(Number(year.value) - 1970);
    const index = values.map(v => v / values[0] * 100);
    const rate = (index.at(-1) / 100) ** (1 / (values.length - 1)) - 1;
    return { name: select.value, index, growth: rate, rate: rate.toLocaleString("en", { style: "percent", minimumFractionDigits: 2 }) };
  });
  byId("rate").innerHTML = lines.map(l => `<span>${l.name} <strong>${l.rate}</strong></span>`).join("");
  const [fast, slow] = [...lines].sort((a, b) => b.growth - a.growth);
  const gap = ((fast.growth - slow.growth) * 100).toFixed(2);
  byId("finding").textContent = `From ${year.value} to 2003, GDP per person grew faster in ${fast.name} than in ${slow.name} by ${gap} percentage points per year.`;
  byId("chart").setAttribute("aria-label", lines.map(l => `${l.name}: ${l.rate} annual growth`).join(", "));
  const all = lines.flatMap(l => l.index);
  const min = Math.floor(Math.min(...all) / 25) * 25;
  const max = Math.ceil(Math.max(...all) / 25) * 25;
  const y = n => 156 - (n - min) / (max - min) * 136;
  const grid = [min, (min + max)/2, max].map(n =>
    `<path d="M42 ${y(n)}H445" stroke="#dedce7"/><text x="34" y="${y(n)+4}" text-anchor="end">${n}</text>`).join("");
  const curves = lines.map(({name,index}, j) => {
    const points = index.map((n,i) => [42 + 403 * i / (index.length - 1), y(n)].join(",")).join(" ");
    return `<polyline points="${points}" fill="none" stroke="${j ? "#087765" : "#6543ca"}" stroke-dasharray="${j ? "7 4" : "none"}" stroke-width="3" stroke-linejoin="round"><title>${name}</title></polyline>`;
  }).join("");
  byId("chart").innerHTML = `${grid}${curves}<text x="42" y="181">${year.value}</text><text x="445" y="181" text-anchor="end">2003</text>`;
}
country.onchange = compare.onchange = year.onchange = update;
update();
const shots = [
  ["show-3-light", byId("caption").textContent, byId("screen").alt],
  ["conversation", "Ask how Lathe calculated the growth rate and check the formula in the same conversation.", "GDP growth chart and a follow-up question about annual growth"],
  ["chart", "Choose two numeric columns for a scatter plot or explore one with a histogram.", "Chart controls and a scatter plot for 152 countries"],
  ["paper-3-models", "Compare two R models and see why a small sample deserves a closer look.", "Model comparison with coefficients, checks and residuals"],
  ["paper-1-source", "Inspect the generated source and save an independent copy with its figures.", "Generated LaTeX beside the analysis steps"],
  ["paper-2-pdf", "Review the typeset tables, figures and code appendix inside Lathe.", "Preview of the compiled GDP growth paper"]
];
const buttons = document.querySelectorAll(".choices button");
buttons.forEach((button, i) => button.onclick = () => {
  buttons.forEach(b => b.setAttribute("aria-pressed", String(b === button)));
  const [file, text, alt] = shots[i];
  byId("caption").textContent = text;
  byId("screen").alt = alt;
  const viewport = document.querySelector(".viewport");
  viewport.scrollLeft = i < 2 ? (viewport.scrollWidth - viewport.clientWidth) / 3 : viewport.scrollWidth;
  byId("screen").src = byId("full").href = file + ".png";
});
buttons[0].click();
