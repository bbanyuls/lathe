// Only offer complete public releases. Keep the source link when GitHub is unavailable.
(async () => {
  const response = await fetch("https://api.github.com/repos/bbanyuls/lathe/releases", { credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) return;
  const releases = await response.json();
  const platforms = [["Mac (Apple silicon)", "arm64.dmg"], ["Mac (Intel)", "x64.dmg"], ["Windows (x64)", "x64.exe"]];
  const release = releases.find(r => !r.draft && /^v\d+\.\d+\.\d+(-beta\.\d+)?$/.test(r.tag_name) &&
    platforms.every(([, suffix]) => r.assets.some(a => a.state === "uploaded" && a.name === "Lathe-" + r.tag_name.slice(1) + "-" + suffix)));
  if (!release) return;

  const version = release.tag_name.slice(1);
  const title = release.prerelease || version.includes("-beta.") ? "Lathe beta" : "Lathe";
  const list = document.querySelector("#installers");
  const windows = /Windows/.test(navigator.userAgent);
  const mac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2;
  if (windows) platforms.unshift(platforms.pop());
  for (const [label, suffix] of platforms) {
    const link = document.createElement("a");
    link.textContent = label + " ↓";
    link.href = "https://github.com/bbanyuls/lathe/releases/download/v" + version + "/Lathe-" + version + "-" + suffix;
    list.append(link);
  }
  // Safari and other browsers may report Intel even on Apple silicon. Always show both.
  const action = document.querySelector(".actions a");
  action.href = "#download";
  action.querySelector("span").textContent = windows ? "Download for Windows" : mac ? "Download for Mac" : "Downloads";
  document.querySelector("#download h2").textContent = "Download " + title;
  document.querySelector("#download p").textContent = "Version " + version + ". On a Mac, check the chip in About This Mac.";
  document.querySelector("#try-lathe").innerHTML = 'Choose a <a href="#download">Mac or Windows installer</a>. Lathe can set up Python for you. Connect your own Claude Code or Codex account to ask questions.';
})().catch(() => { /* The page also works offline and from a local checkout. */ });
