/**
 * Reads an uploaded PDF into a Rahat document's blocks in this browser
 * (lib/documents/reading/pdf.ts), with the PDF.js that already shows the file
 * (PdfView.tsx). Loaded only when Make document is pressed.
 */

import { pdfjs } from "react-pdf";
import { readPdf, type PdfReading } from "@/lib/documents/reading/pdf";
import { PdfDecoders } from "./pdf-decoders";

export async function readPdfHere(url: string, o: { onPage: (page: number, pages: number) => void; signal: AbortSignal }): Promise<PdfReading> {
  // As the viewer sets it: the worker built from the package, so nothing loads from another site.
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  // The whole file is fetched at once: its ten-minute link may lapse while a long file is read.
  const task = pdfjs.getDocument({ url, disableRange: true, disableStream: true, BinaryDataFactory: PdfDecoders });
  return readPdf(task, {
    OPS: pdfjs.OPS,
    canvas: (width, height) => Object.assign(document.createElement("canvas"), { width, height }),
    ...o,
  });
}
