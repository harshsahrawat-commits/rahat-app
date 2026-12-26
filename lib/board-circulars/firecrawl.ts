/**
 * Fetching CBSE's page and its circulars through Firecrawl's scrape API
 * (https://docs.firecrawl.dev, v2 /scrape; docs/board-circulars.md). CBSE's
 * site answers 403 to a request that names Rahat (checked on 29 November
 * 2026), and Harsh chose Firecrawl over passing Rahat off as a browser
 * (29 November 2026). Firecrawl fetches the page fresh (`maxAge: 0`) and
 * hands back its HTML; a PDF comes back unparsed as base64 (`parsers: []`,
 * 1 credit flat), which is Rahat's copy.
 *
 * Each call is one credit, also when CBSE answers with an error page, so the
 * target's own status (`metadata.statusCode`) is checked and a refusal is a
 * failed check that waits for the next day, never a retry.
 *
 * The key is FIRECRAWL_API_KEY. Without it every fetch fails with a plain
 * reason, which the watcher records as the day's failed check.
 */

import { CBSE_PAGE_URL } from "./cbse-page";
import { looksLikePdf, MOST_BYTES, type FileAnswer, type PageAnswer } from "./watch";

export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";

/** Kept short so a fetch never outlasts the clock's run (it stops starting work 30 seconds before its end). */
const PAGE_TIMEOUT_MS = 25_000;
const FILE_TIMEOUT_MS = 20_000;

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

/** A refusal only the Rahat team can put right, with Firecrawl's own words for it. */
export type FirecrawlRefusal = {
  /** A 402, a 401, or a 403, which Firecrawl also gives for a site or a feature it does not allow. */
  kind: "ran_out" | "key_refused" | "not_allowed";
  /** What was being fetched: CBSE's page, or a circular's PDF. */
  what: "page" | "file";
  said: string | null;
};

/** The last such refusal since it was taken, in this server process: the clock's parts run in one. */
let lastRefusal: FirecrawlRefusal | null = null;

/** The refusal met so far, handed over once, for the warning (./firecrawl-credit.ts). */
export function takeFirecrawlRefusal(): FirecrawlRefusal | null {
  const taken = lastRefusal;
  lastRefusal = null;
  return taken;
}

async function noteRefusal(kind: FirecrawlRefusal["kind"], what: FirecrawlRefusal["what"], res: Response, key: string): Promise<void> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  const said = typeof body?.error === "string" ? body.error.replaceAll(key, "[key]").replace(/\s+/g, " ").trim().slice(0, 200) : "";
  lastRefusal = { kind, what, said: said || null };
}

type ScrapeData = {
  rawHtml?: string;
  markdown?: string;
  html?: string;
  metadata?: { statusCode?: number; contentType?: string };
};

type Scraped = { kind: "data"; data: ScrapeData } | { kind: "failed"; reason: string };

async function scrape(env: Env, fetchImpl: Fetch, body: Record<string, unknown>, timeoutMs: number, what: "page" | "file"): Promise<Scraped> {
  const key = env.FIRECRAWL_API_KEY?.trim();
  if (!key) return { kind: "failed", reason: "Rahat has no Firecrawl key." };
  const subject = what === "page" ? "The page" : "The file";
  try {
    const res = await fetchImpl(FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 402) {
      await noteRefusal("ran_out", what, res, key);
      return { kind: "failed", reason: "Firecrawl's credits ran out." };
    }
    if (res.status === 401 || res.status === 403) {
      await noteRefusal(res.status === 401 ? "key_refused" : "not_allowed", what, res, key);
      return { kind: "failed", reason: "Firecrawl refused Rahat's key." };
    }
    if (!res.ok) return { kind: "failed", reason: `Firecrawl answered ${res.status}.` };
    const json = (await res.json()) as { success?: boolean; data?: ScrapeData };
    if (!json.success || !json.data) return { kind: "failed", reason: `Firecrawl could not fetch ${what === "page" ? "the page" : "the file"}.` };
    const status = json.data.metadata?.statusCode;
    if (typeof status === "number" && (status < 200 || status >= 300)) return { kind: "failed", reason: `${subject} answered ${status}.` };
    return { kind: "data", data: json.data };
  } catch (e) {
    return {
      kind: "failed",
      reason: e instanceof Error && e.name === "TimeoutError" ? `${subject} did not answer in time.` : "Firecrawl could not be reached.",
    };
  }
}

/** CBSE's page, fresh: Firecrawl takes no If-None-Match, so the page is read whole each day and keeps no ETag. */
export function firecrawlPage(env: Env = process.env, fetchImpl: Fetch = fetch): () => Promise<PageAnswer> {
  return async () => {
    const got = await scrape(env, fetchImpl, { url: CBSE_PAGE_URL, formats: ["rawHtml"], maxAge: 0, storeInCache: false }, PAGE_TIMEOUT_MS, "page");
    if (got.kind === "failed") return got;
    const html = got.data.rawHtml ?? got.data.html;
    if (!html) return { kind: "failed", reason: "Firecrawl gave no HTML for the page." };
    return { kind: "page", html, etag: null };
  };
}

/** Base64 (with or without a data: prefix) as bytes, or null when it is not base64. */
export function fromBase64(text: string): Uint8Array | null {
  const bare = text.trim().replace(/^data:[^,]*;base64,/i, "").replace(/\s+/g, "");
  if (bare === "" || !/^[A-Za-z0-9+/]+={0,2}$/.test(bare)) return null;
  return new Uint8Array(Buffer.from(bare, "base64"));
}

/** One circular's PDF, unparsed, refused when it is not a PDF or is larger than the bucket keeps. */
export function firecrawlFile(env: Env = process.env, fetchImpl: Fetch = fetch): (url: string) => Promise<FileAnswer> {
  return async (url: string) => {
    const got = await scrape(env, fetchImpl, { url, parsers: [], maxAge: 0, storeInCache: false }, FILE_TIMEOUT_MS, "file");
    if (got.kind === "failed") return got;
    // The docs say only "returns the PDF as base64": take the first field that holds it.
    const bytes = [got.data.rawHtml, got.data.markdown, got.data.html].map((t) => (t ? fromBase64(t) : null)).find((b) => b !== null) ?? null;
    if (!bytes) return { kind: "failed", reason: "Firecrawl gave no copy of the file." };
    if (bytes.length > MOST_BYTES) return { kind: "failed", reason: "The file is larger than Rahat keeps." };
    if (!looksLikePdf(bytes)) return { kind: "failed", reason: "The file is not a PDF." };
    return { kind: "file", bytes };
  };
}
