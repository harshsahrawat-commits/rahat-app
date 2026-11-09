"use client";

/**
 * The school's own document, beside the draft Rahat rebuilt from it (the
 * documents' core, pull request 9, the owner's answer 1a of 3 November 2026):
 * a PDF page after page and a photo as it is, both from a ten-minute link,
 * and a Word file as it reads in Rahat, all as the Workspace shows an upload
 * (FileView.tsx). It asks for the document once, as it opens
 * (exampleView, app/actions/setup-examples.ts), and only for looking at: it
 * is never edited, and it stays in view while the admin works down the draft
 * beside it, scrolling on its own when it is longer than the screen.
 */

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import RahatEditor from "@/components/documents/editor/RahatEditor";
import { exampleView, type ExampleView } from "@/app/actions/setup-examples";
import type { DocumentFont } from "@/lib/documents/fonts";
import { documentsCopy } from "./copy";

// PDF.js is large; only a PDF loads it, and only in the browser.
const PdfView = dynamic(() => import("../../workspace/[documentId]/PdfView"), { ssr: false });

type Body = Parameters<typeof RahatEditor>[0]["body"];

function Note({ alert = false, children }: { alert?: boolean; children: string }) {
  return (
    <p role={alert ? "alert" : "status"} className={`rounded-md px-4 py-3 text-[15px] ${alert ? "bg-error text-on-error" : "bg-surface text-text"}`}>
      {children}
    </p>
  );
}

type ViewWords = ReturnType<typeof documentsCopy>["cards"]["example"]["view"];

/** The server says what went wrong in the card's words; a document's pane says the same in its own. */
function saidAs(error: string, words: ViewWords): string {
  const card = documentsCopy().cards.example.view;
  if (error === card.none) return words.none;
  if (error === card.gone) return words.gone;
  if (error === card.unreadable) return words.unreadable;
  return error;
}

/** `words`: the card's by default, or one of the school's documents' ("Your document, as uploaded"). */
export default function ExamplePane({ school, layoutId, font, words = documentsCopy().cards.example.view }: { school: string; layoutId: string; font: DocumentFont; words?: ViewWords }) {
  const [shown, setShown] = useState<{ layoutId: string; view: ExampleView } | null>(null);

  useEffect(() => {
    let current = true;
    exampleView(school, { layoutId })
      .then((view) => {
        if (current) setShown({ layoutId, view });
      })
      .catch(() => {
        if (current) setShown({ layoutId, view: { ok: false, error: words.unreadable } });
      });
    return () => {
      current = false;
    };
  }, [school, layoutId, words.unreadable]);

  // Another version opened: its own document is asked for, and the last one's is not shown meanwhile.
  const view = shown?.layoutId === layoutId ? shown.view : null;

  return (
    <div className="flex flex-col gap-3 @min-[60rem]:sticky @min-[60rem]:top-6 @min-[60rem]:max-h-[calc(100dvh-3rem)] @min-[60rem]:overflow-y-auto @min-[60rem]:pr-1">
      <p className="text-[15px] font-medium text-text">{words.heading}</p>
      {view === null ? (
        <Note>{words.opening}</Note>
      ) : !view.ok ? (
        <Note alert>{saidAs(view.error, words)}</Note>
      ) : view.kind === "word" ? (
        <RahatEditor body={view.body as Body} editable={false} font={font} label={words.picture(view.name)} />
      ) : view.kind === "pdf" ? (
        <PdfView url={view.url} name={view.name} />
      ) : (
        // A signed link to the school's own photo, shown as it is: next/image would copy it through Rahat's server.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={view.url} alt={words.picture(view.name)} className="w-full border border-border bg-sheet shadow-sm" />
      )}
    </div>
  );
}
