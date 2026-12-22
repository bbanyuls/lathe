/** Title a step by its opening comment, its plot's title, or else its first line that does something (not a library or import line). */
export function stepTitle(code: string): string {
  const lines = code.split("\n").map((l) => l.trim()).filter(Boolean);
  const comment = lines[0]?.match(/^(?:#+|--)\s*(.+)$/)?.[1];
  // A step that draws is best named by what the plot is called; it's also the figure's caption in the paper.
  const plotted = code.match(/(?:\bmain\s*=|\bset_title\(|\bplt\.title\(|\bggtitle\(|\blabs\((?:[^()]*,)?\s*title\s*=)\s*(["'])([^\n]+?)\1/)?.[2];
  const first = comment ?? plotted ?? lines.find((l) => !/^(library|require|import|from|#|--)\b/.test(l)) ?? lines[0] ?? "";
  return first.length > 120 ? first.slice(0, 119) + "…" : first;
}
