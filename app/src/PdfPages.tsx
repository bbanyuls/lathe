// Renders a PDF's pages onto canvases with pdf.js, so the paper preview looks like the rest of the app
// (Chromium's own viewer brings a dark frame and toolbar of its own) and works the same on every platform.
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { lathe } from "./ui";

pdfjs.GlobalWorkerOptions.workerSrc = worker;

export function PdfPages({ file, version }: { file: string; version?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let gone = false;
    (async () => {
      const task = pdfjs.getDocument({ data: await lathe.readPdf(file) });
      const doc = await task.promise;
      const el = box.current;
      if (!el || gone) return;
      el.replaceChildren();
      const width = Math.max(320, el.clientWidth);
      for (let i = 1; i <= doc.numPages && !gone; i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * devicePixelRatio });
        const c = document.createElement("canvas");
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.setAttribute("aria-label", `Page ${i} of ${doc.numPages}`);
        el.appendChild(c);
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
      }
      void task.destroy();
    })().catch((e) => !gone && setError(String(e?.message ?? e)));
    return () => { gone = true; };
  }, [file, version]);
  return <div className="pdf-pages" ref={box}>{error && <p className="dim">Couldn't show the PDF: {error}</p>}</div>;
}
