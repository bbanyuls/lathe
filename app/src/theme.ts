// Themes are data: the live app and the little previews in Settings read the same values.
import type { PlotTheme, Settings } from "./types";

export type Theme = {
  name: string; mode: "dark" | "light";
  bg: string; side: string; surface: string; raised: string; raised2: string; code: string; pop: string;
  line: string; line2: string; text: string; text2: string; text3: string;
  accent: string; green: string; amber: string; red: string;
  r: string; py: string; sql: string;
  kw: string; st: string; nu: string; fn: string; cm: string;
};

const dark = { green: "#6cc59b", amber: "#e0b661", red: "#e58a8a", r: "#86b5ee", py: "#e2c36d", sql: "#8ccfb5", kw: "#c5a8f0", st: "#a9d39a", nu: "#e9b07c", fn: "#8fbdf0" };
const light = { green: "#2f8a5f", amber: "#a8741a", red: "#b3261e", r: "#2a62b0", py: "#8a6a07", sql: "#23775a", kw: "#6b3fb5", st: "#3d7a2c", nu: "#b0571b", fn: "#2a62b0" };

export const THEMES: Record<string, Theme> = {
  graphite: { name: "Graphite", mode: "dark", ...dark,
    bg: "#0e0f11", side: "#111215", surface: "#141518", raised: "#1a1c20", raised2: "#222429", code: "#101114", pop: "#18191d",
    line: "#24262b", line2: "#30333a", text: "#e7e7e4", text2: "#a4a7ad", text3: "#6f737b", accent: "#b1b4e0", cm: "#6f737b" },
  ink: { name: "Ink", mode: "dark", ...dark,
    bg: "#090c12", side: "#0c1017", surface: "#0f141c", raised: "#141a24", raised2: "#1b222e", code: "#0b0f16", pop: "#121823",
    line: "#1b2330", line2: "#273142", text: "#e3e8f1", text2: "#97a3b8", text3: "#5f6c84", accent: "#7cc4e8", fn: "#7cc4e8", cm: "#5b6880" },
  moss: { name: "Moss", mode: "dark", ...dark,
    bg: "#0c0f0d", side: "#0f1310", surface: "#121713", raised: "#171e19", raised2: "#1e2720", code: "#0e120f", pop: "#151b16",
    line: "#1f2922", line2: "#2b372e", text: "#e4eae3", text2: "#9faca0", text3: "#6a776c", accent: "#a6d49c", cm: "#66726a" },
  ember: { name: "Ember", mode: "dark", ...dark,
    bg: "#100e0c", side: "#13110f", surface: "#171411", raised: "#1e1a16", raised2: "#26211c", code: "#120f0d", pop: "#1b1814",
    line: "#29241f", line2: "#363029", text: "#ece6de", text2: "#ada498", text3: "#776e63", accent: "#eaa77a", cm: "#766d62" },
  classic: { name: "Classic Dark", mode: "dark", ...dark,
    bg: "#000000", side: "#000000", surface: "#000000", raised: "#111111", raised2: "#1e1e1e", code: "#101010", pop: "#111111",
    line: "#252525", line2: "#393939", text: "#f5f5f5", text2: "#c5c5c5", text3: "#a1a1a1", accent: "#79a7ff", cm: "#909090" },
  paper: { name: "Paper", mode: "light", ...light,
    bg: "#f4f1eb", side: "#f3f0ea", surface: "#fdfcf8", raised: "#ffffff", raised2: "#eeebe3", code: "#f7f5ef", pop: "#ffffff",
    line: "#e8e4db", line2: "#d9d4c9", text: "#1f1d1a", text2: "#5b5751", text3: "#8a857c", accent: "#4b45a0", cm: "#8a857c" },
  chalk: { name: "Chalk", mode: "light", ...light,
    bg: "#f1f3f6", side: "#edf0f4", surface: "#fafbfc", raised: "#ffffff", raised2: "#e7ebf0", code: "#f4f6f9", pop: "#ffffff",
    line: "#e0e4ea", line2: "#d0d6df", text: "#17202b", text2: "#4e5a6a", text3: "#8590a0", accent: "#2f6bd0", cm: "#8590a0" },
  sand: { name: "Sand", mode: "light", ...light,
    bg: "#f1ebe1", side: "#ede6da", surface: "#f9f5ee", raised: "#fffdf9", raised2: "#e8e0d2", code: "#f4eee3", pop: "#fffdf9",
    line: "#e2d8c7", line2: "#d3c7b3", text: "#29221a", text2: "#635a4c", text3: "#958979", accent: "#9a552a", cm: "#958979" },
};

/** Accents come in pairs: a light tint for dark themes, a deep shade for light ones. */
export const ACCENTS: Record<string, { name: string; dark: string; light: string }> = {
  violet: { name: "Violet", dark: "#b1b4e0", light: "#4b45a0" },
  blue: { name: "Blue", dark: "#8db8f2", light: "#2a62b0" },
  teal: { name: "Teal", dark: "#7fd1c7", light: "#1f766c" },
  green: { name: "Green", dark: "#9fd3a8", light: "#2f7d45" },
  amber: { name: "Amber", dark: "#e8c07c", light: "#94600f" },
  rose: { name: "Rose", dark: "#eba3b5", light: "#a8385a" },
};

export const CODE_FONTS: Record<string, { name: string; css: string }> = {
  sf: { name: "SF Mono", css: `ui-monospace, "SF Mono", Menlo, monospace` },
  menlo: { name: "Menlo", css: `Menlo, ui-monospace, monospace` },
  monaco: { name: "Monaco", css: `Monaco, ui-monospace, monospace` },
};

export function resolveTheme(s: Settings, systemDark: boolean): Theme {
  const darkMode = s.appearance === "dark" || (s.appearance === "system" && systemDark);
  return THEMES[darkMode ? s.darkTheme : s.lightTheme] ?? THEMES[darkMode ? "graphite" : "paper"];
}

/** Colours for plots, checked against each background for colour blindness between neighbours. */
const CYCLE = {
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
  light: ["#0b84a5", "#f0703a", "#6a4ce2", "#e0a100", "#e4619b", "#1f8a4c", "#2f5fd0", "#c43d3d"],
};

/** Other colours for plots. Okabe and Ito's set stays apart for every kind of colour blindness; greys survive any printer. */
export const PLOT_COLORS: Record<Settings["plotColors"], { name: string; about: string; dark: string[]; light: string[] }> = {
  lathe: { name: "Lathe", about: "Bright and well apart", ...CYCLE },
  safe: { name: "Okabe–Ito", about: "Safe for colour blindness, asked for by many journals",
    dark: ["#56b4e9", "#e69f00", "#009e73", "#f0e442", "#d55e00", "#cc79a7", "#0072b2", "#b8bcc4"],
    light: ["#0072b2", "#e69f00", "#009e73", "#d55e00", "#cc79a7", "#56b4e9", "#1d1f22", "#8a857c"] },
  greys: { name: "Greys", about: "For print. Best with up to four groups",
    dark: ["#f2f2f2", "#a8a8a8", "#6f6f6f", "#cfcfcf"], light: ["#1a1a1a", "#7a7a7a", "#b5b5b5", "#4a4a4a"] },
};

export function plotTheme(s: Settings, systemDark: boolean): PlotTheme {
  const t = resolveTheme(s, systemDark);
  if (s.plotStyle === "white") return { bg: "#ffffff", fg: "#1d1f22", fg2: "#575b61", line: "#b9bcc2", grid: s.plotGrid ? "#ececec" : "#ffffff", cycle: PLOT_COLORS[s.plotColors].light };
  return { bg: t.surface, fg: t.text, fg2: t.text2, line: t.line2, grid: s.plotGrid ? t.line : t.surface, cycle: PLOT_COLORS[s.plotColors][t.mode] };
}

export function applyTheme(s: Settings, systemDark: boolean) {
  const t = resolveTheme(s, systemDark);
  const accent = ACCENTS[s.accent]?.[t.mode] ?? t.accent;
  const root = document.documentElement;
  const classic = t === THEMES.classic && s.accent === "theme";
  const vars: Record<string, string> = {
    bg: t.bg, side: t.side, surface: t.surface, raised: t.raised, raised2: t.raised2, code: t.code, pop: t.pop,
    line: t.line, line2: t.line2, text: t.text, text2: t.text2, text3: t.text3,
    accent, green: t.green, amber: t.amber, red: t.red, r: t.r, py: t.py, sql: t.sql,
    kw: t.kw, st: t.st, nu: t.nu, fn: t.fn, cm: t.cm,
    chart: PLOT_COLORS[s.plotColors][t.mode][0], // Lathe's own charts match what R and Python draw
    action: classic ? "#346bf1" : accent,
    "action-text": classic ? "#ffffff" : t.mode === "dark" ? t.bg : "#ffffff",
    "ink-on": t.mode === "dark" ? t.bg : t.surface,
    shade: t.mode === "dark" ? "#05060899" : "#1d1f2255",
    shadow: t.mode === "dark" ? "0 24px 70px #000000b0, 0 0 0 1px #ffffff08" : "0 24px 70px #2a2a2a30, 0 0 0 1px #00000008",
    fs: `${s.fontSize}px`,
    mono: CODE_FONTS[s.codeFont]?.css ?? CODE_FONTS.sf.css,
    pad: s.density === "compact" ? "4px" : "6px",
    gap: s.density === "compact" ? "9px" : "13px",
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(`--${k}`, v);
  root.dataset.mode = t.mode;
}
