import { BrowserWindow, WebContentsView, session, shell } from "electron";

// Keep remote content in a separate, unsaved session with no Lathe preload or IPC.
export async function readInBrowser(parent: BrowserWindow, link: string): Promise<string> {
  const url = new URL(link);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Choose a public HTTPS link.");
  const isolated = session.fromPartition("lathe-reader", { cache: false });
  isolated.setPermissionCheckHandler(() => false);
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  const reader = new BrowserWindow({ parent, modal: true, width: 940, height: 760, minWidth: 560, minHeight: 360,
    title: url.host, autoHideMenuBar: true, webPreferences: { sandbox: true, javascript: false } });
  const page = new WebContentsView({ webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const web = page.webContents;
  const blockDownload = (event: Electron.Event) => event.preventDefault();
  isolated.on("will-download", blockDownload);
  web.setWindowOpenHandler(() => ({ action: "deny" }));
  const stay = (e: Electron.Event, target: string) => {
    if (!URL.canParse(target) || new URL(target).origin !== url.origin) e.preventDefault();
  };
  web.on("will-navigate", stay);
  web.on("will-redirect", stay);
  reader.contentView.addChildView(page);
  const resize = () => {
    const [width, height] = reader.getContentSize();
    page.setBounds({ x: 0, y: 54, width, height: height - 54 });
  };
  resize();
  reader.on("resize", resize);
  const toolbar = (status: number) => `<!DOCTYPE html><meta charset="utf-8"><style>
    :root{color-scheme:light dark}body{display:flex;align-items:center;gap:14px;height:54px;margin:0 16px;font:14px system-ui}
    span{flex:1}a{color:inherit;text-decoration:none;padding:7px 12px;border-radius:8px}a:last-child{background:Highlight;color:HighlightText}
    </style><span>${status >= 400 ? `HTTP ${status} · Copy a passage from your browser.` : "Select a passage or use the visible article."}</span><a href="lathe:cancel">Cancel</a>${status >= 400 ? '<a href="lathe:external">Open in browser</a>' : !status ? "<b>Loading…</b>" : '<a href="lathe:use">Add to draft</a>'}`;
  return new Promise((resolve, reject) => {
    reader.on("closed", () => {
      isolated.removeListener("will-download", blockDownload);
      if (!web.isDestroyed()) web.close();
      resolve("");
    });
    let status = 0;
    reader.webContents.on("will-navigate", async (event, target) => {
      event.preventDefault();
      if (target === "lathe:cancel") return reader.close();
      if (target === "lathe:external" && status >= 400) {
        try { await shell.openExternal(url.href); } catch (e) { reject(e); }
        return reader.close();
      }
      if (target !== "lathe:use" || !status || status >= 400) return;
      try {
        const source = web.getURL();
        if (new URL(source).origin !== url.origin) throw new Error("No article loaded.");
        const text: string = await web.executeJavaScriptInIsolatedWorld(1, [{ code: `
          (window.getSelection()?.toString().trim() ||
            (document.querySelector("article") || document.querySelector("main") || document.body).innerText.trim()).slice(0, 40000)
        ` }]);
        if (!text) throw new Error("No readable text. Copy a passage from your browser instead.");
        resolve(text);
      } catch (e) { reject(e); }
      reader.close();
    });
    const show = () => {
      if (!reader.isDestroyed()) void reader.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(toolbar(status))).catch(() => {});
    };
    web.on("did-start-navigation", ({ isSameDocument, isMainFrame }) => { if (isMainFrame && !isSameDocument) { status = 0; show(); } });
    web.on("did-navigate", (_event, _url, code) => { status = code; });
    web.on("dom-ready", show);
    void web.loadURL(url.href).catch(() => {
      if (!reader.isDestroyed()) { reject(new Error("Page unavailable. Copy a passage from your browser instead.")); reader.close(); }
    });
  });
}
