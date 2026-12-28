import { contextBridge, ipcRenderer, webUtils } from "electron";

const call = (name: string) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args);
const names = [
  "state", "codexModels", "effortLevels", "claude", "signIn", "usage", "readInBrowser", "openLink", "update", "updateLook", "updateDownload", "updateRestart", "updateNotes", "git", "gitDiff", "gitStart", "gitCommit", "gitPush", "gitPull", "gitPublish", "gitHubSignIn", "ask", "askAgain", "articleSources", "moveQueued", "unqueue", "restoreQueued", "sendNow", "fix", "stop", "decide", "runCode", "tryCode", "rerun", "settings", "sample", "chart", "script", "saveScript", "paper", "saveLatex", "buildPaper", "readPdf", "rerunStale", "runReady", "addNote", "editNote", "openNotebook", "profile", "check", "keep", "restart", "reveal", "rebuild", "copyPlot", "exportFigure", "holds", "exportTable", "saveResult", "tableTex", "modelsTex", "printFigures", "exportReport", "plotTheme",
  "newThread", "overview", "library", "figures", "messages", "template", "pin", "unpin", "keepPicture", "article", "saveArticle", "addToArticle", "settleArticle", "articleParts", "articlePrints", "articleTex", "star", "addFact", "editFact", "forgetFact", "openThread", "renameThread", "deleteThread", "openProject", "newProject", "addFiles", "saveTable", "interpreters", "setupRuntime", "setEnv", "packages", "install", "uninstall", "cacheSizes", "clearCache",
  "addDb", "testDb", "dbName", "projectOutline", "forgetProject", "removeDb", "refreshDb", "peekDb", "pickDbFile", "titleBar",
];

// The window's CSS needs to know the platform: the Mac title bar leaves room for the traffic lights on the left,
// Windows and Linux for their window buttons on the right.
window.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.os = process.platform; });

contextBridge.exposeInMainWorld("lathe", {
  ...Object.fromEntries(names.map((n) => [n, call(n)])),
  onState: (cb: (s: unknown) => void) => {
    const listener = (_e: unknown, s: unknown) => cb(s);
    ipcRenderer.on("state", listener);
    return () => ipcRenderer.off("state", listener);
  },
  onUpdate: (cb: (u: unknown) => void) => {
    const f = (_e: unknown, u: unknown) => cb(u);
    ipcRenderer.on("update", f); return () => ipcRenderer.removeListener("update", f);
  },
  onLive: (cb: (l: unknown) => void) => {
    const listener = (_e: unknown, l: unknown) => cb(l);
    ipcRenderer.on("live", listener);
    return () => ipcRenderer.off("live", listener);
  },
  onArticle: (cb: (a: unknown, edit: unknown) => void) => {
    const listener = (_e: unknown, a: unknown, edit: unknown) => cb(a, edit);
    ipcRenderer.on("article", listener);
    return () => ipcRenderer.off("article", listener);
  },
  pathFor: (file: File) => webUtils.getPathForFile(file),
});
