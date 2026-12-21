const byId = id => document.getElementById(id);
const country = byId("country"), year = byId("year");
for (const name of Object.keys(series)) country.add(new Option(name, name));
country.value = "Spain";
function update() {
  const values = series[country.value].slice(Number(year.value) - 1970);
  const index = values.map(v => v / values[0] * 100);
  const rate = (index.at(-1) / 100) ** (1 / (values.length - 1)) - 1;
  byId("rate").textContent = rate.toLocaleString("en", { style: "percent", minimumFractionDigits: 2 });
  const min = Math.floor(Math.min(...index) / 25) * 25;
  const max = Math.ceil(Math.max(...index) / 25) * 25;
  const y = n => 156 - (n - min) / (max - min) * 136;
  const points = index.map((n,i) => [42 + 403 * i / (index.length - 1), y(n)].join(",")).join(" ");
  const grid = [min, (min + max)/2, max].map(n =>
    `<path d="M42 ${y(n)}H445" stroke="#dedce7"/><text x="34" y="${y(n)+4}" text-anchor="end">${n}</text>`).join("");
  byId("chart").innerHTML = `${grid}<polygon points="42,156 ${points} 445,156" fill="#8064ee" opacity=".10"/>
    <polyline points="${points}" fill="none" stroke="#6543ca" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="445" cy="${y(index.at(-1))}" r="5" fill="#6543ca"/>
    <text x="42" y="181">${year.value}</text><text x="445" y="181" text-anchor="end">2003</text>`;
}
country.onchange = year.onchange = update;
update();
const shots = [
  ["show-3-light", byId("caption").textContent, byId("screen").alt],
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
  byId("screen").src = byId("full").href = file + ".png";
});
