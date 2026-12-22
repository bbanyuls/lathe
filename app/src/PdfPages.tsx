// The document stays local. Render pages near the viewport and release distant canvases.
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { lathe } from "./ui";

pdfjs.GlobalWorkerOptions.workerSrc = worker;

export function PdfPages({ file, version }: { file: string; version?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [count, setCount] = useState(0);
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    const el = box.current!;
    let gone = false;
    let task: ReturnType<typeof pdfjs.getDocument> | undefined;
    let observer: IntersectionObserver | undefined;
    const fail = (e: unknown) => { if (!gone) setError(String(e)); };
    setError(""); setCurrent(1); setCount(0);
    el.replaceChildren();
    (async () => {
      const data = await lathe.readPdf(file);
      if (gone) return;
      task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      if (gone) return;
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      if (gone) return;
      setCount(doc.numPages);
      const draw = async (slot: HTMLElement, canvas: HTMLCanvasElement) => {
        const page = await doc.getPage(Number(slot.dataset.page));
        if (gone || !slot.contains(canvas)) return;
        const width = Math.min(2400, Math.max(1000, slot.clientWidth * devicePixelRatio * 1.5));
        const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
        slot.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
      };
      observer = new IntersectionObserver(entries => {
        if (gone) return;
        for (const entry of entries) {
          const slot = entry.target as HTMLElement;
          if (!entry.isIntersecting) { slot.replaceChildren(); continue; }
          if (slot.childElementCount) continue;
          const canvas = document.createElement("canvas");
          canvas.setAttribute("aria-label", `Page ${slot.dataset.page} of ${doc.numPages}`);
          slot.appendChild(canvas);
          void draw(slot, canvas).catch(fail);
        }
      }, { root: el, rootMargin: "1000px 0px" });
      for (let i = 1; i <= doc.numPages; i++) {
        const slot = document.createElement("div");
        slot.dataset.page = String(i);
        slot.style.aspectRatio = `${first.width} / ${first.height}`;
        el.appendChild(slot);
        observer.observe(slot);
      }
    })().catch(fail);
    return () => { gone = true; observer?.disconnect(); void task?.destroy(); };
  }, [file, version]);

  const jump = (n: number) => {
    const target = box.current?.children[n - 1];
    if (!target) return;
    target.scrollIntoView({ block: "start", inline: "nearest" });
    setCurrent(n);
  };
  const resize = (next: number) => {
    setZoom(next);
    requestAnimationFrame(() => jump(current));
  };
  return <>
    <div className="pdf-controls">
      <button title="Previous page" disabled={current <= 1} onClick={() => jump(current - 1)}>‹</button>
      <span>{count ? `${current} / ${count}` : "…"}</span>
      <button title="Next page" disabled={current >= count} onClick={() => jump(current + 1)}>›</button>
      <span className="grow" />
      <button title="Zoom out" disabled={zoom <= 75} onClick={() => resize(zoom - 25)}>−</button>
      <button title="Fit width" onClick={() => resize(100)}>{zoom}%</button>
      <button title="Zoom in" disabled={zoom >= 250} onClick={() => resize(zoom + 25)}>+</button>
    </div>
    {error && <p className="say err">Couldn’t open this PDF. {error}</p>}
    <div className="pdf-pages" ref={box} style={{ "--page-width": zoom + "%" } as React.CSSProperties}
      onScroll={e => {
        const el = e.currentTarget;
        const top = el.getBoundingClientRect().top + el.clientHeight * .4;
        const index = Array.from(el.children).findIndex(child => child.getBoundingClientRect().bottom >= top);
        if (index >= 0) setCurrent(index + 1);
      }} />
  </>;
}
