import type { protos } from "@google-cloud/documentai";

// The Document AI response shape we map FROM (proto types from the client lib).
type IDocument = protos.google.cloud.documentai.v1.IDocument;
type IBoundingPoly = protos.google.cloud.documentai.v1.IBoundingPoly;

/** A bounding box as fractions [0,1] of the page — resolution-independent, so a
 * later crop just multiplies by the rendered size. */
export type OcrBox = { x: number; y: number; w: number; h: number };

/** One OCR word: its text, where it sits, and how sure the engine is. */
export type OcrWord = {
  text: string;
  box: OcrBox;
  confidence: number;
  page: number; // 1-based
};

export type OcrPage = {
  page: number;
  width: number;
  height: number;
  unit: string;
  /**
   * Degrees to rotate the image AFTER sharp's EXIF auto-orient to reach Google's
   * upright box space — the space `words[].box` is normalized in. 0 for the
   * common portrait-upright capture; 90/180/270 when the photo was taken
   * sideways or upside-down (Google uprights internally but never reports it).
   * Measured from the pixels at OCR time (`page-rotation.ts`) and applied by
   * every consumer that maps a box back onto the original photo. Legacy payloads
   * predate this field and omit it — every consumer treats an absent value as 0
   * (via {@link pageRotate}), so they behave exactly as before.
   */
  rotate: 0 | 90 | 180 | 270;
  /**
   * Google's `page.layout.orientation` enum (PAGE_UP / PAGE_RIGHT / …), captured
   * for telemetry and as a cheap gate on whether to bother measuring. NEVER
   * drives geometry — the pixel measurement is the validated authority.
   */
  docaiOrientation?: string;
};

export type OcrMeta = {
  engine: string;
  /** the processor that produced this — provenance for an engine-swap/re-extract */
  processor: string;
  extractedAt: string;
};

/** The raw OCR layer we store under `documents.extraction.ocr`. PR3's typed
 * field extraction writes a sibling `documents.extraction.fields` and never
 * touches this. */
export type OcrPayload = OcrMeta & { pages: OcrPage[]; words: OcrWord[] };

/** Reduce a polygon (preferring normalized vertices; else absolute ÷ page dims)
 * to a normalized 0..1 bounding rectangle. Returns null when it can't be placed. */
function boundingBox(
  poly: IBoundingPoly | null | undefined,
  pageWidth: number,
  pageHeight: number,
): OcrBox | null {
  if (!poly) return null;
  let pts: { x: number; y: number }[];
  if (poly.normalizedVertices && poly.normalizedVertices.length > 0) {
    pts = poly.normalizedVertices.map((v) => ({
      x: Number(v.x ?? 0),
      y: Number(v.y ?? 0),
    }));
  } else if (
    poly.vertices &&
    poly.vertices.length > 0 &&
    pageWidth > 0 &&
    pageHeight > 0
  ) {
    pts = poly.vertices.map((v) => ({
      x: Number(v.x ?? 0) / pageWidth,
      y: Number(v.y ?? 0) / pageHeight,
    }));
  } else {
    return null;
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    w: Math.max(...xs) - minX,
    h: Math.max(...ys) - minY,
  };
}

/**
 * Pure mapper: a Document AI `Document` → normalized `{fullText, payload}`. No
 * network, so it's fully fixture-testable. Token (word) granularity. Tokens with
 * no resolvable text or no placeable box are skipped, never crash the mapping.
 */
export function documentAiToPayload(
  document: IDocument,
  meta: OcrMeta,
): { fullText: string; payload: OcrPayload } {
  const fullText = document.text ?? "";
  const pages: OcrPage[] = [];
  const words: OcrWord[] = [];

  for (const page of document.pages ?? []) {
    const pageNum = Number(page.pageNumber ?? 1);
    const width = Number(page.dimension?.width ?? 0);
    const height = Number(page.dimension?.height ?? 0);
    // Pure mapper: no image bytes here, so the rotation defaults to 0. The
    // pixel measurement that sets it happens in document-ai.ts, which has the
    // raw blob. Google's own orientation enum is captured for telemetry only.
    const orientation = page.layout?.orientation;
    pages.push({
      page: pageNum,
      width,
      height,
      unit: page.dimension?.unit ?? "pixels",
      rotate: 0,
      ...(orientation != null ? { docaiOrientation: String(orientation) } : {}),
    });

    for (const token of page.tokens ?? []) {
      const layout = token.layout;
      // Resolve the token's text by slicing document.text via its anchor
      // segments. int64 indices arrive as strings; an index of 0 is omitted.
      let text = "";
      for (const seg of layout?.textAnchor?.textSegments ?? []) {
        text += fullText.slice(Number(seg.startIndex ?? 0), Number(seg.endIndex ?? 0));
      }
      text = text.trim();
      if (!text) continue;

      const box = boundingBox(layout?.boundingPoly, width, height);
      if (!box) continue;

      words.push({
        text,
        box,
        confidence: Number(layout?.confidence ?? 0),
        page: pageNum,
      });
    }
  }

  return { fullText, payload: { ...meta, pages, words } };
}

/**
 * The stored post-EXIF rotation for a given 1-based page — 0 for a legacy
 * payload that predates the field, an unknown page, or any unexpected value.
 * The single reader every geometry consumer (extract, crop-fidelity, the clerk
 * crop) uses, so the legacy default lives in exactly one place.
 */
export function pageRotate(
  ocr: { pages?: readonly Pick<OcrPage, "page" | "rotate">[] } | null | undefined,
  page: number,
): 0 | 90 | 180 | 270 {
  const r = ocr?.pages?.find((p) => p.page === page)?.rotate;
  return r === 90 || r === 180 || r === 270 ? r : 0;
}
