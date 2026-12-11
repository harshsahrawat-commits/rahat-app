import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { inLastDaysAt } from "@/lib/leaving/leaver-school";
import { createRateLimiter } from "@/lib/rate-limit";
import { readDocumentLook } from "@/lib/documents/look-read";
import { readDocument } from "@/lib/documents/reads";
import { attachmentHeader, DOWNLOAD_KINDS, downloadName, downloadsFor, isDownloadKind, type DownloadKind } from "@/lib/documents/print/downloads";
import { printablePage } from "@/lib/documents/print/page";
import { printPdf } from "@/lib/documents/print/pdf";
import { documentWord } from "@/lib/documents/print/word";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";
import { tabCsv } from "@/lib/sheets/csv";
import { sheetExcel } from "@/lib/sheets/excel";
import { checkSheet } from "@/lib/sheets/model";
import { checkDeck, deckPictureFiles } from "@/lib/slides/model";
import { readDeckPictures } from "@/lib/slides/pictures-read";
import { deckPowerPoint } from "@/lib/slides/pptx";
import { printableDeck, printedSlides } from "@/lib/slides/print";

export const runtime = "nodejs";
// A cold function unpacks Chromium (about three seconds) before the first print,
// and a print is tried twice, so the route keeps Vercel's default of five minutes,
// as the Calendar page states it.
export const maxDuration = 300;

// Printing starts a browser tab, so one person's downloads are kept to a
// steady pace: more than anyone clicks, fewer than a script would send.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/documents/<id>/download?school=<id>&as=pdf|docx — a Workspace
 * document's newest saved version as a PDF or a Word file (the documents'
 * core, pull request 5); &as=xlsx|csv[&tab=<tab id>] — a Rahat
 * sheet's as an Excel file of every tab, charts included, or a CSV file of
 * the tab in view (the sheet plan, pull request 5; lib/sheets/excel.ts and
 * lib/sheets/csv.ts). A tab no longer in the sheet gives its first tab.
 * &as=pptx|pdf — a Rahat presentation's as a PowerPoint file, or as a PDF of
 * its shown slides one a page, in its theme, with its pictures and the
 * school's logo and name in the school's own theme (the slides plan, pull
 * request 5; lib/slides/pptx.ts, lib/slides/print.ts). The pictures are read
 * through the caller's own client too (lib/slides/pictures-read.ts).
 *
 * A read, so a route and not a server action, as /api/notices/reach is. The
 * document is read through the caller's own client, so the database decides
 * who may download it, exactly as it decides who may open it: the owner,
 * the colleagues it is shared with, and nobody else. A deleted document is
 * put back before it is downloaded, and an uploaded file is opened as it is
 * ("Open the file"), never remade. Nothing is stored: each download is made
 * afresh from the saved version, and issuing (pull request 10) is what
 * prints a document once and keeps it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { documentId } = await params;
  const url = new URL(req.url);
  const school = url.searchParams.get("school") ?? "";
  const kind = url.searchParams.get("as");
  if (!isUuid(documentId) || !isUuid(school)) return problem(words.gone, 400);
  // A kind Rahat makes no more (plain text went on 5 December 2026) is said so, in words, to a page opened before the change.
  if (!isDownloadKind(kind)) return problem(words.kind, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  }

  let view, look;
  try {
    [view, look] = await Promise.all([
      readDocument(session.supabase, { schoolId: school, documentId, userId: session.user.id }),
      readDocumentLook(session.supabase, school),
    ]);
    // In a leaver's last days the school's look is closed to them; their own file still prints on its letterhead.
    if (view?.access === "view" && !look.schoolName && (await inLastDaysAt(session.supabase, school))) {
      look = await readDocumentLook(createAdminClient(), school);
    }
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[documents/download] read failed:", error);
    return problem(words.failed, 502);
  }
  if (!view) return problem(words.gone, 404);
  if (view.kind === "upload") return problem(words.upload, 409);
  // A sheet downloads as Excel or CSV, a presentation as PowerPoint, and a document as a PDF or a Word file.
  if (!downloadsFor(view.kind).includes(kind)) return problem(view.kind === "sheet" ? words.sheet : view.kind === "slides" ? words.slides : words.document, 409);
  if (view.deletedAt) return problem(words.deleted, 409);

  try {
    let bytes: Uint8Array;
    let name: string;
    if (view.kind === "sheet") {
      const checked = checkSheet(view.body);
      if (!checked.ok) throw new Error(`the saved sheet did not pass its check (${checked.problem})`);
      const sheet = checked.sheet;
      if (kind === "xlsx") {
        bytes = await sheetExcel(sheet, view.title);
        name = downloadName(view.title, kind);
      } else {
        const tab = sheet.tabs.find((t) => t.id === url.searchParams.get("tab")) ?? sheet.tabs[0]!;
        bytes = new TextEncoder().encode(tabCsv(sheet, tab.id));
        // Named as Google Sheets names one tab's CSV: the sheet's title, then the tab's.
        name = downloadName(`${view.title} - ${tab.name}`, kind);
      }
    } else if (view.kind === "slides") {
      const checked = checkDeck(view.body);
      if (!checked.ok) throw new Error(`the saved presentation did not pass its check (${checked.problem})`);
      const deck = checked.deck;
      // A PDF prints the slides a show would show, as PowerPoint's own PDF does.
      const printed = kind === "pdf" ? { ...deck, slides: printedSlides(deck) } : deck;
      if (printed.slides.length === 0) return problem(words.allHidden, 409);
      const pictures = await readDeckPictures(session.supabase, school, deckPictureFiles(printed));
      // The school's own theme carries the letterhead's name and logo, as the deck's page draws them.
      const brand = { name: look.letterhead.name, logo: look.letterhead.logo };
      const d = { title: view.title, font: look.font, headingColour: look.headingColour, brand, pictures };
      bytes = kind === "pptx" ? await deckPowerPoint(deck, d) : await printPdf(await printableDeck(deck, d));
      name = downloadName(view.title, kind);
    } else {
      bytes = await make(kind, { title: view.title, body: view.body, font: look.font, letterhead: look.letterhead });
      name = downloadName(view.title, kind);
    }
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": DOWNLOAD_KINDS[kind].type,
        "Content-Disposition": attachmentHeader(name),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(`[documents/download] making the ${kind} failed:`, error);
    return problem(words.failed, 502);
  }
}

/** A document's file; the route has already refused a sheet's kinds for a document. */
async function make(kind: DownloadKind, d: Parameters<typeof documentWord>[0]): Promise<Uint8Array> {
  if (kind === "pdf") return printPdf(await printablePage(d));
  if (kind === "docx") return documentWord(d);
  throw new Error(`a document is never made as ${kind}`);
}

/** A refusal the page shows as it is; about one person's document, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
