// Side-effect import: sets globalThis.pdfjsWorker so pdf.js can run on the main thread (see lib/qr-decode.ts).
declare module "pdfjs-dist/legacy/build/pdf.worker.min.mjs";
