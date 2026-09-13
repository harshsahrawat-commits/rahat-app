import { describe, expect, it } from "vitest";
import { documentAiToPayload, pageRotate, type OcrPage } from "./ocr";

const META = {
  engine: "google-docai-ocr",
  processor: "proc-1",
  extractedAt: "2026-06-30T00:00:00Z",
};

// A minimal Document AI `Document` fixture: text "Aarav Sharma", one page, two
// tokens with normalized boxes + confidence.
const fixture = {
  text: "Aarav Sharma",
  pages: [
    {
      pageNumber: 1,
      dimension: { width: 1000, height: 1400, unit: "pixels" },
      tokens: [
        {
          layout: {
            textAnchor: { textSegments: [{ startIndex: "0", endIndex: "5" }] },
            boundingPoly: {
              normalizedVertices: [
                { x: 0.1, y: 0.2 },
                { x: 0.3, y: 0.2 },
                { x: 0.3, y: 0.24 },
                { x: 0.1, y: 0.24 },
              ],
            },
            confidence: 0.97,
          },
        },
        {
          layout: {
            textAnchor: { textSegments: [{ startIndex: "6", endIndex: "12" }] },
            boundingPoly: {
              normalizedVertices: [
                { x: 0.32, y: 0.2 },
                { x: 0.55, y: 0.2 },
                { x: 0.55, y: 0.24 },
                { x: 0.32, y: 0.24 },
              ],
            },
            confidence: 0.99,
          },
        },
      ],
    },
  ],
};

describe("documentAiToPayload", () => {
  it("maps tokens to normalized words (text, box, confidence, page)", () => {
    const { fullText, payload } = documentAiToPayload(fixture as never, META);

    expect(fullText).toBe("Aarav Sharma");
    expect(payload.words).toHaveLength(2);
    expect(payload.words[0]).toMatchObject({
      text: "Aarav",
      confidence: 0.97,
      page: 1,
    });
    expect(payload.words[0].box.x).toBeCloseTo(0.1);
    expect(payload.words[0].box.y).toBeCloseTo(0.2);
    expect(payload.words[0].box.w).toBeCloseTo(0.2);
    expect(payload.words[0].box.h).toBeCloseTo(0.04);
    expect(payload.words[1].text).toBe("Sharma");
    expect(payload.pages[0]).toMatchObject({
      page: 1,
      width: 1000,
      height: 1400,
      unit: "pixels",
    });
    expect(payload.engine).toBe("google-docai-ocr");
  });

  it("skips whitespace-only / un-placeable tokens without crashing", () => {
    const f = {
      text: "  ",
      pages: [
        {
          pageNumber: 1,
          dimension: { width: 100, height: 100, unit: "pixels" },
          tokens: [
            {
              layout: {
                textAnchor: { textSegments: [{ startIndex: "0", endIndex: "2" }] },
                boundingPoly: { normalizedVertices: [] },
              },
            },
          ],
        },
      ],
    };
    expect(documentAiToPayload(f as never, META).payload.words).toHaveLength(0);
  });

  it("falls back to absolute vertices ÷ page dims when normalized are absent", () => {
    const f = {
      text: "Hi",
      pages: [
        {
          pageNumber: 1,
          dimension: { width: 200, height: 100, unit: "pixels" },
          tokens: [
            {
              layout: {
                textAnchor: { textSegments: [{ startIndex: "0", endIndex: "2" }] },
                boundingPoly: {
                  vertices: [
                    { x: 20, y: 10 },
                    { x: 60, y: 10 },
                    { x: 60, y: 30 },
                    { x: 20, y: 30 },
                  ],
                },
                confidence: 0.5,
              },
            },
          ],
        },
      ],
    };
    const word = documentAiToPayload(f as never, META).payload.words[0];
    expect(word.box.x).toBeCloseTo(0.1); // 20 / 200
    expect(word.box.w).toBeCloseTo(0.2); // (60 - 20) / 200
    expect(word.box.y).toBeCloseTo(0.1); // 10 / 100
    expect(word.box.h).toBeCloseTo(0.2); // (30 - 10) / 100
  });

  it("defaults rotate to 0 (the pixel measurement happens later) and omits orientation when absent", () => {
    // The base fixture's page carries no layout.orientation.
    const page = documentAiToPayload(fixture as never, META).payload.pages[0];
    expect(page.rotate).toBe(0);
    expect(page.docaiOrientation).toBeUndefined();
  });

  it("captures Google's page.layout.orientation as docaiOrientation (telemetry only)", () => {
    const f = {
      text: "Hi",
      pages: [
        {
          pageNumber: 1,
          dimension: { width: 100, height: 140, unit: "pixels" },
          layout: { orientation: "PAGE_RIGHT" },
          tokens: [
            {
              layout: {
                textAnchor: { textSegments: [{ startIndex: "0", endIndex: "2" }] },
                boundingPoly: {
                  normalizedVertices: [
                    { x: 0.1, y: 0.1 },
                    { x: 0.2, y: 0.1 },
                    { x: 0.2, y: 0.2 },
                    { x: 0.1, y: 0.2 },
                  ],
                },
                confidence: 0.9,
              },
            },
          ],
        },
      ],
    };
    const page = documentAiToPayload(f as never, META).payload.pages[0];
    expect(page.rotate).toBe(0); // still the pure-mapper default
    expect(page.docaiOrientation).toBe("PAGE_RIGHT");
  });
});

describe("pageRotate — the single legacy-default reader", () => {
  // Build a loosely-typed ocr payload so we can exercise absent/malformed rotate.
  const ocr = (pages: Array<{ page: number; rotate?: unknown }>) =>
    ({ pages } as unknown as { pages?: readonly Pick<OcrPage, "page" | "rotate">[] });

  it("returns 0 for a null/undefined payload", () => {
    expect(pageRotate(null, 1)).toBe(0);
    expect(pageRotate(undefined, 1)).toBe(0);
  });

  it("returns 0 for a legacy page with no rotate field", () => {
    expect(pageRotate(ocr([{ page: 1 }]), 1)).toBe(0);
  });

  it("returns 0 for an unknown page number", () => {
    expect(pageRotate(ocr([{ page: 1, rotate: 270 }]), 2)).toBe(0);
  });

  it("returns 0 for a malformed (string) rotate value", () => {
    expect(pageRotate(ocr([{ page: 1, rotate: "90" }]), 1)).toBe(0);
  });

  it("returns the stored rotation for a real rotated page", () => {
    expect(pageRotate(ocr([{ page: 1, rotate: 270 }]), 1)).toBe(270);
    expect(pageRotate(ocr([{ page: 1, rotate: 90 }]), 1)).toBe(90);
    expect(pageRotate(ocr([{ page: 1, rotate: 180 }]), 1)).toBe(180);
    expect(pageRotate(ocr([{ page: 1, rotate: 0 }]), 1)).toBe(0);
  });
});
