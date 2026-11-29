"use client";

// Decode a QR from an uploaded image or PDF (first page), fully in the browser.
// jsqr and pdfjs-dist are imported on demand, so they never land in a page's first-load bundle.

export class QrDecodeError extends Error {
  constructor(public reason: "no_qr" | "unreadable" | "unsupported") {
    super(reason);
    this.name = "QrDecodeError";
  }
}

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

function canvasFrom(src: CanvasImageSource, w: number, h: number, maxSide: number) {
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Try jsQR on a canvas at a few sizes (big photos decode better downscaled, tiny QRs better upscaled). */
export async function decodeCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  for (const side of [1400, 900, 2200, 600]) {
    const c = Math.max(canvas.width, canvas.height) === side ? canvas : canvasFrom(canvas, canvas.width, canvas.height, side);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const r = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    if (r?.data) return r.data;
  }
  return null;
}

async function imageToCanvas(file: File): Promise<HTMLCanvasElement> {
  try {
    const bmp = await createImageBitmap(file);
    const c = canvasFrom(bmp, bmp.width, bmp.height, 2200);
    bmp.close?.();
    return c;
  } catch {
    // Safari/HEIC fallbacks: let an <img> try.
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new QrDecodeError("unreadable"));
        el.src = url;
      });
      return canvasFrom(img, img.naturalWidth, img.naturalHeight, 2200);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

// The legacy build: the modern one needs very new JS (Map#getOrInsertComputed, Uint8Array.fromBase64) that
// most phones/Safari don't have yet.
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjsPromise: Promise<PdfJs> | null = null;

/** pdf.js with its worker emitted as a separate asset by the bundler (works in `next build`). */
function loadPdfjs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
    }
    return pdfjs;
  });
  return pdfjsPromise;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("timeout")), ms);
    p.then(
      (v) => (clearTimeout(t), res(v)),
      (e) => (clearTimeout(t), rej(e)),
    );
  });
}

export async function renderPdfFirstPage(data: ArrayBuffer, scale = 3): Promise<HTMLCanvasElement> {
  const pdfjs = await loadPdfjs();
  let task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await withTimeout(task.promise, 10000);
  } catch {
    // Worker blocked (CSP, old browser, bad asset URL): run pdf.js on the main thread instead.
    void task.destroy();
    await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
    task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
    doc = await withTimeout(task.promise, 15000);
  }
  try {
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    return canvas;
  } finally {
    void task.destroy();
  }
}

/** Returns the QR text in an image (png/jpg/webp/…) or a PDF's first page. */
export async function decodeQrFile(file: File): Promise<string> {
  let canvas: HTMLCanvasElement;
  try {
    if (isPdf(file)) canvas = await renderPdfFirstPage(await file.arrayBuffer());
    else if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(file.name)) canvas = await imageToCanvas(file);
    else throw new QrDecodeError("unsupported");
  } catch (e) {
    if (e instanceof QrDecodeError) throw e;
    throw new QrDecodeError("unreadable");
  }
  const text = await decodeCanvas(canvas);
  if (!text) throw new QrDecodeError("no_qr");
  return text;
}
