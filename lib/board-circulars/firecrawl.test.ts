// Fetching CBSE through Firecrawl (./firecrawl.ts), against a stand-in for
// Firecrawl's scrape API: what is sent, and how each answer becomes the
// watcher's page or file or a plain failure.
import { describe, expect, it } from "vitest";
import { CBSE_PAGE_URL } from "./cbse-page";
import { FIRECRAWL_SCRAPE_URL, firecrawlFile, firecrawlPage, fromBase64 } from "./firecrawl";

const ENV = { FIRECRAWL_API_KEY: "fc-test" };
const PDF = Buffer.from("%PDF-1.7 a small circular").toString("base64");

function fake(status: number, json: unknown) {
  const sent: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { impl, sent };
}

describe("Firecrawl for CBSE's page", () => {
  it("asks for the page fresh, as raw HTML, with the key, and keeps no ETag", async () => {
    const f = fake(200, { success: true, data: { rawHtml: "<h2>Latest @ CBSE</h2>", metadata: { statusCode: 200 } } });
    expect(await firecrawlPage(ENV, f.impl)()).toEqual({ kind: "page", html: "<h2>Latest @ CBSE</h2>", etag: null });
    expect(f.sent[0]!.url).toBe(FIRECRAWL_SCRAPE_URL);
    expect((f.sent[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer fc-test");
    expect(JSON.parse(String(f.sent[0]!.init.body))).toEqual({ url: CBSE_PAGE_URL, formats: ["rawHtml"], maxAge: 0, storeInCache: false });
  });

  it("fails plainly with no key, when CBSE refuses, when credits run out, or when Firecrawl cannot fetch", async () => {
    expect(await firecrawlPage({}, fake(200, {}).impl)()).toEqual({ kind: "failed", reason: "Rahat has no Firecrawl key." });
    expect(await firecrawlPage(ENV, fake(200, { success: true, data: { rawHtml: "denied", metadata: { statusCode: 403 } } }).impl)()).toEqual({
      kind: "failed",
      reason: "The page answered 403.",
    });
    expect(await firecrawlPage(ENV, fake(402, { success: false }).impl)()).toEqual({ kind: "failed", reason: "Firecrawl's credits ran out." });
    expect(await firecrawlPage(ENV, fake(401, { success: false }).impl)()).toEqual({ kind: "failed", reason: "Firecrawl refused Rahat's key." });
    expect(await firecrawlPage(ENV, fake(200, { success: false }).impl)()).toEqual({ kind: "failed", reason: "Firecrawl could not fetch the page." });
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await firecrawlPage(ENV, down)()).toEqual({ kind: "failed", reason: "Firecrawl could not be reached." });
  });
});

describe("Firecrawl for a circular's PDF", () => {
  it("asks for the file unparsed and keeps its bytes when they are a PDF", async () => {
    const f = fake(200, { success: true, data: { rawHtml: PDF, metadata: { statusCode: 200 } } });
    const got = await firecrawlFile(ENV, f.impl)("https://www.cbse.gov.in/cbsenew/documents/A.pdf");
    expect(got.kind).toBe("file");
    expect(Buffer.from((got as { bytes: Uint8Array }).bytes).toString()).toBe("%PDF-1.7 a small circular");
    expect(JSON.parse(String(f.sent[0]!.init.body))).toEqual({ url: "https://www.cbse.gov.in/cbsenew/documents/A.pdf", parsers: [], maxAge: 0, storeInCache: false });
  });

  it("finds the base64 in whichever field holds it, and refuses what is not a PDF", async () => {
    const inMarkdown = fake(200, { success: true, data: { markdown: `data:application/pdf;base64,${PDF}` } });
    expect((await firecrawlFile(ENV, inMarkdown.impl)("u")).kind).toBe("file");
    const html = fake(200, { success: true, data: { rawHtml: Buffer.from("<html>").toString("base64") } });
    expect(await firecrawlFile(ENV, html.impl)("u")).toEqual({ kind: "failed", reason: "The file is not a PDF." });
    const none = fake(200, { success: true, data: { markdown: "# A parsed page, not base64" } });
    expect(await firecrawlFile(ENV, none.impl)("u")).toEqual({ kind: "failed", reason: "Firecrawl gave no copy of the file." });
    const refused = fake(200, { success: true, data: { rawHtml: "", metadata: { statusCode: 404 } } });
    expect(await firecrawlFile(ENV, refused.impl)("u")).toEqual({ kind: "failed", reason: "The file answered 404." });
  });

  it("reads base64 with or without a data: prefix, and nothing else", () => {
    expect(Buffer.from(fromBase64(` data:application/pdf;base64,${PDF}\n`)!).toString()).toBe("%PDF-1.7 a small circular");
    expect(fromBase64("not base64!")).toBeNull();
    expect(fromBase64("")).toBeNull();
  });
});
