// What steps 3 and 4 of the thread printed, as Lathe kept it. Only the rows that matter here.
const steps = {
  3: { title: "Growth 1970–2003 against starting income", printed: `          coef  std err       z  P>|z|
const   1.8172    1.387   1.310  0.190
g0     -0.0382    0.165  -0.231  0.817

R2 0.0 N 152
corr -0.021

group           mean  median  count
Poorer in 1970  1.34    1.11     76
Richer in 1970  1.68    1.84     76` },
  4: { title: "Check the split and rank correlation", printed: `Richer minus poorer mean growth:
0.34 95% CI -0.3 0.99 p 0.291

Spearman rho 0.103 p 0.209

Trimmed slope 0.174 SE 0.124 N 136` },
};
const numbers = document.querySelectorAll("blockquote button");
const where = document.getElementById("where"), printed = document.getElementById("printed");

function show(button) {
  const { step, find } = button.dataset, { title, printed: text } = steps[step], at = text.indexOf(find), value = find.trim();
  for (const b of numbers) b.setAttribute("aria-pressed", String(b === button));
  const name = document.createElement("b"), mark = document.createElement("mark");
  name.textContent = title; mark.textContent = value;
  where.replaceChildren(name, `Printed by step ${step}, in Python`);
  printed.replaceChildren(text.slice(0, at), mark, text.slice(at + value.length));
}
for (const b of numbers) b.addEventListener("click", () => show(b));
show(numbers[2]);

const copy = document.getElementById("copy");
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(document.getElementById("commands").textContent); copy.textContent = "Copied"; }
  catch { getSelection().selectAllChildren(document.getElementById("commands")); copy.textContent = "Selected"; }
  setTimeout(() => { copy.textContent = "Copy"; }, 1500);
});
