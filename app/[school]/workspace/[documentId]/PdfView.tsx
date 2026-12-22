"use client";

/**
 * An uploaded PDF shown inside Rahat (the documents' core, pull request 6;
 * docs/documents-plan.md, "Reading files"), page after page at the width of
 * the column, through PDF.js (react-pdf 11 on pdfjs-dist 6.3). Its words can
 * be selected and copied; its links are not drawn, so nothing in a file
 * takes the person elsewhere. PDF.js runs in its own worker, built from the
 * package with the page, so nothing loads from another site. A page is drawn
 * when it comes near the screen, so a long handbook does not draw a hundred
 * pages at once. Loaded only on a PDF's page (FileView.tsx), so no other page
 * carries PDF.js.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Document, Page, PasswordResponses, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import { PDF_PAGES_SHOWN } from "@/lib/documents/reading/kinds";
import { askForPassword } from "@/lib/documents/pdf-password";
import { FILE_WORDS as words } from "@/lib/documents/words";
import { PdfDecoders } from "./pdf-decoders";

// Set here, beside the components, as react-pdf's README asks.
pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

// The whole file is fetched at once: its ten-minute link may lapse while the person reads.
const OPTIONS = { disableRange: true, disableStream: true, isEvalSupported: false, BinaryDataFactory: PdfDecoders };

/** The widest a page is drawn, in pixels: about an A4 page at its natural size on a desktop. */
const PAGE_MAX_WIDTH = 900;

export default function PdfView({ url, name }: { url: string; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [pages, setPages] = useState(0);
  /** Locked with a password the person does not have, so its pages are not shown. */
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.min(PAGE_MAX_WIDTH, Math.floor(el.clientWidth)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const shown = Math.min(pages, PDF_PAGES_SHOWN);
  const status = <p className="rounded-md bg-surface px-4 py-3 text-[15px] text-text">{words.opening}</p>;

  return (
    <div ref={box} className="flex flex-col items-center gap-6">
      {locked ? (
        <p className="w-full rounded-md bg-surface px-4 py-3 text-[15px] text-text">{words.locked}</p>
      ) : width ? (
        <Document
          file={url}
          options={OPTIONS}
          suspense={false}
          loading={status}
          error={<p className="rounded-md bg-error px-4 py-3 text-[15px] text-on-error">{words.unreadable}</p>}
          onPassword={(open, reason) =>
            askForPassword((question) => window.prompt(question), reason === PasswordResponses.INCORRECT_PASSWORD ? words.wrongPassword : words.askPassword, {
              open,
              giveUp: () => setLocked(true),
            })
          }
          onLoadSuccess={(doc) => setPages(doc.numPages)}
          className="flex w-full flex-col items-center gap-6"
        >
          {Array.from({ length: shown }, (_, i) => (
            <figure key={i} className="flex flex-col items-center gap-2">
              <div className="border border-border bg-white shadow-sm">
                <NearScreen width={width}>
                  <Page pageNumber={i + 1} width={width} renderAnnotationLayer={false} loading={<Blank width={width} />} />
                </NearScreen>
              </div>
              <figcaption className="text-[15px] text-muted">
                {name}, {words.page(i + 1, pages)}
              </figcaption>
            </figure>
          ))}
        </Document>
      ) : (
        status
      )}
      {pages > shown ? <p className="text-[15px] text-muted">{words.pagesShown(shown, pages)}</p> : null}
    </div>
  );
}

/** An empty A4 page's space, held while a page is drawn. */
function Blank({ width }: { width: number }) {
  return <div style={{ width, height: Math.round(width * 1.414) }} />;
}

/** Draws its page once it comes within a screen or so of being seen, and keeps it. */
function NearScreen({ width, children }: { width: number; children: ReactNode }) {
  const spot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = spot.current;
    if (!el || near) return;
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((s) => s.isIntersecting)) setNear(true);
    }, { rootMargin: "1200px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [near]);
  return near ? <>{children}</> : <div ref={spot}><Blank width={width} /></div>;
}
