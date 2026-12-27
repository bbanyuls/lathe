/** A local file as a URL the window can load, also on Windows. */
export const fileUrl = (p: string) => "file://" + (/^[A-Za-z]:/.test(p) ? "/" : "") + p.replace(/\\/g, "/").split("/").map((x, i) => (i <= 1 && /^[A-Za-z]:$/.test(x) ? x : encodeURIComponent(x))).join("/");
