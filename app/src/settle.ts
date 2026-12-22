/** Text that is still being written, closed off so it reads right: an open **bold**, `code` or code block ends here for now, and half a formula waits. */
export function settle(text: string) {
  if ((text.match(/^```/gm)?.length ?? 0) % 2) return text.replace(/\n`{1,2}$/, "") + "\n```";
  const at = text.lastIndexOf("\n\n") + 1, before = text.slice(0, at);
  let last = text.slice(at);
  if ((last.match(/`/g)?.length ?? 0) % 2) return before + (last.endsWith("`") ? last.slice(0, -1) : last + "`");
  if ((last.match(/\$\$/g)?.length ?? 0) % 2) last = last.slice(0, last.lastIndexOf("$$"));
  else if (/(?<![\\$])\$(?![\s$\d])[^$\n]*$/.test(last) && (last.match(/(?<!\\)\$/g)?.length ?? 0) % 2) last = last.slice(0, last.lastIndexOf("$"));
  if ((last.match(/\*\*/g)?.length ?? 0) % 2) last = last.endsWith("**") ? last.slice(0, -2) : last.replace(/\*$/, "").trimEnd() + "**";
  return before + last;
}
