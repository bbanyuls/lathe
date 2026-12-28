// Pictures that go with a question: a chart from a paper, a table in a scan. Made small enough to read cheaply before they are kept.
import { lathe } from "./ui";

export const MAX_PICTURES = 4;
const LONG = 1400; // px on the long side: text stays readable, and it costs about 1,500 tokens
export const isPicture = (f: File) => /^image\/(png|jpeg|webp|gif)$/.test(f.type);

/** Keep each one with the thread and return where. */
export async function keepPictures(files: File[], current: () => boolean): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) {
    const img = await createImageBitmap(f), k = Math.min(1, LONG / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height); img.close();
    const as = (type: string) => new Promise<Blob>((done, no) => c.toBlob((b) => (b ? done(b) : no(new Error("The picture couldn’t be read"))), type, .88));
    const png = await as("image/png"), blob = png.size < 1.5e6 ? png : await as("image/jpeg"); // sharp for text and charts, smaller for photos
    if (!current()) break;
    out.push(await lathe.keepPicture(new Uint8Array(await blob.arrayBuffer()), blob.type === "image/png" ? "png" : "jpg"));
  }
  return out;
}
