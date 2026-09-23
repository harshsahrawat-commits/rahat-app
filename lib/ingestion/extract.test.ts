import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockCurrentActor } = vi.hoisted(() => ({ mockCurrentActor: vi.fn() }));
vi.mock("@/lib/supabase/access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/access")>();
  const { fakeActorForAction } = await import("@/lib/test-utils/actor-for-action");
  return {
    ...actual,
    currentActor: mockCurrentActor,
    actorForAction: fakeActorForAction({ couldntReach: actual.COULDNT_REACH, currentActor: mockCurrentActor }),
  };
});

// Mock only the network call; keep the real OcrUnavailableError class so the
// `instanceof` branch in extractDocument still works.
const { mockRunOcr } = vi.hoisted(() => ({ mockRunOcr: vi.fn() }));
vi.mock("@/lib/ingestion/ocr/document-ai", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ingestion/ocr/document-ai")>();
  return { ...actual, runDocumentAiOcr: mockRunOcr };
});

const { mockHeicToJpeg } = vi.hoisted(() => ({ mockHeicToJpeg: vi.fn() }));
vi.mock("@/lib/ingestion/transcode", () => ({ heicToJpeg: mockHeicToJpeg }));

import { extractDocument } from "./extract";
import { OcrUnavailableError } from "./ocr/document-ai";

const SCHOOL = "school-1";
const STAFF = "staff-1";
const OCR_RESULT = {
  fullText: "Aarav",
  payload: {
    engine: "google-docai-ocr",
    processor: "p",
    extractedAt: "t",
    pages: [{ page: 1, width: 1, height: 1, unit: "pixels" }],
    words: [{ text: "Aarav", box: { x: 0, y: 0, w: 0.1, h: 0.1 }, confidence: 0.9, page: 1 }],
  },
};

const fakeBlob = {
  arrayBuffer: async () => new TextEncoder().encode("bytes").buffer,
};

function withDownload(
  mock: MockSupabase,
  blob: { arrayBuffer: () => Promise<ArrayBuffer> } | null,
  error: unknown = null,
): void {
  (mock as unknown as { storage: unknown }).storage = {
    from: () => ({ download: vi.fn().mockResolvedValue({ data: blob, error }) }),
  };
}

function docRow(status: string, mime = "image/jpeg") {
  return {
    id: "d1",
    storage_path: `${SCHOOL}/d1/original.jpg`,
    mime,
    extraction_status: status,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCurrentActor.mockResolvedValue({ schoolId: SCHOOL, staffId: STAFF });
  mockRunOcr.mockResolvedValue(OCR_RESULT);
  mockHeicToJpeg.mockResolvedValue(Buffer.from("jpeg-bytes"));
});

describe("extractDocument", () => {
  it("OCRs a pending doc: writes full_text + extraction.ocr, marks extracted, emits one event", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": { data: docRow("pending") },
        "documents.update": { data: [{ id: "d1" }] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractDocument("d1")).toEqual({ ok: true });

    const update = mock.callsFor("documents").find((c) => c.method === "update");
    const patch = update!.args[0] as Record<string, unknown>;
    expect(patch.full_text).toBe("Aarav");
    expect(patch.extraction_status).toBe("extracted");
    expect((patch.extraction as { ocr: unknown }).ocr).toBeTruthy();
    // conditional in-flight guard: only advances FROM pending
    const eqArgs = mock
      .callsFor("documents")
      .filter((c) => c.method === "eq")
      .map((c) => c.args);
    expect(eqArgs).toContainEqual(["extraction_status", "pending"]);
    expect(mock.callsFor("events").some((c) => c.method === "insert")).toBe(true);
  });

  it("never loses the document when OCR isn't configured", async () => {
    mockRunOcr.mockRejectedValue(new OcrUnavailableError("no creds"));
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: docRow("pending") } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractDocument("d1")).toEqual({ ok: false, reason: "not-wired-up" });
    expect(mock.callsFor("documents").some((c) => c.method === "update")).toBe(false);
    expect(mock.callsFor("events").some((c) => c.method === "insert")).toBe(false);
  });

  it("never loses the document when Document AI errors", async () => {
    mockRunOcr.mockRejectedValue(new Error("boom"));
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: docRow("pending") } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractDocument("d1")).toEqual({ ok: false, reason: "ocr-failed" });
    expect(mock.callsFor("documents").some((c) => c.method === "update")).toBe(false);
  });

  it("transcodes HEIC to JPEG before OCR (iPhone camera path)", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": { data: docRow("pending", "image/heic") },
        "documents.update": { data: [{ id: "d1" }] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractDocument("d1")).toEqual({ ok: true });
    expect(mockHeicToJpeg).toHaveBeenCalledTimes(1);
    // OCR runs on the transcoded JPEG, not the original HEIC.
    expect(mockRunOcr).toHaveBeenCalledWith(expect.any(String), "image/jpeg");
  });

  it("is idempotent: an already-extracted doc is a no-op success", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: docRow("extracted") } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractDocument("d1")).toEqual({ ok: true, alreadyDone: true });
    expect(mockRunOcr).not.toHaveBeenCalled();
  });

  it("treats a concurrent advance (zero-row update) as alreadyDone, no event", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": { data: docRow("pending") },
        "documents.update": { data: [] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractDocument("d1")).toEqual({ ok: true, alreadyDone: true });
    expect(mock.callsFor("events").some((c) => c.method === "insert")).toBe(false);
  });

  it("bails on a missing actor", async () => {
    mockCurrentActor.mockResolvedValue(null);
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }) as never);
    expect(await extractDocument("d1")).toEqual({
      ok: false,
      error: "Please sign in again.",
    });
  });

  it("returns not-found for a doc outside the school", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: null } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);
    expect(await extractDocument("d1")).toEqual({ ok: false, reason: "not-found" });
  });
});
