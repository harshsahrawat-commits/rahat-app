import { beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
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

// Mock only the model call; keep IDENTITY_FORM_MODEL real.
const { mockRunModel } = vi.hoisted(() => ({ mockRunModel: vi.fn() }));
vi.mock("@/lib/ingestion/identity-form", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ingestion/identity-form")>();
  return { ...actual, runIdentityFormModel: mockRunModel };
});

const { mockHeicToJpeg } = vi.hoisted(() => ({ mockHeicToJpeg: vi.fn() }));
vi.mock("@/lib/ingestion/transcode", () => ({ heicToJpeg: mockHeicToJpeg }));

// Stub only the I/O half of the region-read arbiter (sharp crop + the model
// call); keep arbitrateField / blindReadAgrees REAL so the grounding decision
// under test is the shipped one, not a mock.
const { mockOrient, mockCrop, mockReadCrops } = vi.hoisted(() => ({
  mockOrient: vi.fn(),
  mockCrop: vi.fn(),
  mockReadCrops: vi.fn(),
}));
vi.mock("@/lib/ingestion/region-read", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ingestion/region-read")>();
  return {
    ...actual,
    orientImage: mockOrient,
    cropRegion: mockCrop,
    readCropsBlind: mockReadCrops,
  };
});

import { extractFields } from "./extract-fields";

const SCHOOL = "school-1";
const STAFF = "staff-1";

const WORDS = [
  { text: "Aarav", box: { x: 0.3, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 }, // 0
  { text: "Gupta", box: { x: 0.42, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 }, // 1
  { text: "Suresh", box: { x: 0.3, y: 0.2, w: 0.1, h: 0.02 }, confidence: 0.8, page: 1 }, // 2
  { text: "2014-05-12", box: { x: 0.3, y: 0.3, w: 0.15, h: 0.02 }, confidence: 0.85, page: 1 }, // 3
  { text: "4521", box: { x: 0.3, y: 0.4, w: 0.08, h: 0.02 }, confidence: 0.95, page: 1 }, // 4
];

const OCR_LAYER = {
  engine: "google-docai-ocr",
  processor: "p",
  extractedAt: "t",
  pages: [{ page: 1, width: 100, height: 100, unit: "pixels" }],
  words: WORDS,
};

const ADMISSION_FORM_OUTPUT = {
  document_type: { type: "admission_form", label: "admission form", confidence: 0.98 },
  full_name: { value: "Aarav Gupta", source_token_ids: [0, 1] },
  date_of_birth: { value: "2014-05-12", source_token_ids: [3] },
  admission_no: { value: "4521", source_token_ids: [4] },
  father_name: { value: "Suresh", source_token_ids: [2] },
  mother_name: { value: null, source_token_ids: [] },
};

// An ID-card performa the way real ones are written: typed labels, handwritten
// values, DOB as D-M-YYYY on the page while the model returns ISO. Values are
// synthetic — never real students from the gold corpus.
const ID_CARD_WORDS = [
  { text: "KAVYA", box: { x: 0.3, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 }, // 0
  { text: "REDDY", box: { x: 0.42, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 }, // 1
  { text: "410233", box: { x: 0.3, y: 0.2, w: 0.1, h: 0.02 }, confidence: 0.95, page: 1 }, // 2
  { text: "8-11-2017", box: { x: 0.3, y: 0.3, w: 0.12, h: 0.02 }, confidence: 0.8, page: 1 }, // 3
  { text: "RAKESH", box: { x: 0.3, y: 0.4, w: 0.1, h: 0.02 }, confidence: 0.85, page: 1 }, // 4
  { text: "SUNITA", box: { x: 0.3, y: 0.5, w: 0.1, h: 0.02 }, confidence: 0.85, page: 1 }, // 5
];

const ID_CARD_OUTPUT = {
  document_type: { type: "id_card_form", label: "ID card form", confidence: 0.97 },
  full_name: { value: "KAVYA REDDY", source_token_ids: [0, 1] },
  date_of_birth: { value: "2017-11-08", source_token_ids: [3] },
  admission_no: { value: "410233", source_token_ids: [2] },
  father_name: { value: "RAKESH", source_token_ids: [4] },
  mother_name: { value: "SUNITA", source_token_ids: [5] },
};

const fakeBlob = { arrayBuffer: async () => new TextEncoder().encode("bytes").buffer };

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
    full_text: "Aarav Gupta ... Suresh ... 2014-05-12 ... 4521",
    extraction: { ocr: OCR_LAYER },
  };
}

function extractedDoc(overrides?: Record<string, unknown>) {
  return createMockSupabase({
    user: { id: "u1" },
    responses: {
      "documents.select": { data: docRow("extracted") },
      "documents.update": { data: [{ id: "d1" }] },
      "events.insert": { error: null },
      ...overrides,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-test-fake");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mockCurrentActor.mockResolvedValue({ schoolId: SCHOOL, staffId: STAFF });
  mockRunModel.mockResolvedValue(ADMISSION_FORM_OUTPUT);
  mockHeicToJpeg.mockResolvedValue(Buffer.from("jpeg-bytes"));
  // Default arbiter: every crop reads null (unreadable) → nothing grounds via
  // region_read, so a test that doesn't opt in behaves exactly as before.
  mockOrient.mockResolvedValue({ oriented: Buffer.from("o"), width: 100, height: 100 });
  mockCrop.mockResolvedValue(Buffer.from("crop"));
  mockReadCrops.mockImplementation(async (_client: unknown, crops: Buffer[]) =>
    crops.map(() => null),
  );
});

describe("extractFields — happy path", () => {
  it("writes grounded fields, marks staged, emits one event", async () => {
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: true, documentType: "admission_form" });

    const update = mock.callsFor("documents").find((c) => c.method === "update");
    const patch = update!.args[0] as Record<string, unknown>;
    expect(patch.extraction_status).toBe("staged");
    expect(patch.doc_type).toBe("admission_form");
    const fields = (patch.extraction as { fields: { fields: Record<string, { value: unknown; grounded: boolean }> } })
      .fields.fields;
    expect(fields.full_name.value).toBe("Aarav Gupta");
    expect(fields.full_name.grounded).toBe(true);
    expect(fields.mother_name.value).toBeNull();

    // ocr layer preserved untouched
    expect((patch.extraction as { ocr: unknown }).ocr).toEqual(OCR_LAYER);

    // conditional guard: only advances FROM 'extracted'
    const eqArgs = mock
      .callsFor("documents")
      .filter((c) => c.method === "eq")
      .map((c) => c.args);
    expect(eqArgs).toContainEqual(["extraction_status", "extracted"]);

    // event with grounded_count = 4 (all but mother), non-PII
    const event = mock.callsFor("events").find((c) => c.method === "insert");
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.doc_type).toBe("admission_form");
    expect(payload.grounded_count).toBe(4);
    // no values in the event
    expect(JSON.stringify(payload)).not.toContain("Aarav");
  });

  it("stamps an ID-card form's doc_type and grounds its ISO DOB against the D-M-YYYY token", async () => {
    mockRunModel.mockResolvedValue(ID_CARD_OUTPUT);
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": {
          data: {
            ...docRow("extracted"),
            extraction: { ocr: { ...OCR_LAYER, words: ID_CARD_WORDS } },
          },
        },
        "documents.update": { data: [{ id: "d1" }] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: true, documentType: "id_card_form" });

    const patch = mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as Record<string, unknown>;
    expect(patch.doc_type).toBe("id_card_form");
    expect(patch.extraction_status).toBe("staged");
    const fields = (patch.extraction as { fields: { fields: Record<string, { value: unknown; grounded: boolean; confidence: number }> } })
      .fields.fields;
    // the whole point of the date gate: form says 8-11-2017, model says ISO
    expect(fields.date_of_birth.value).toBe("2017-11-08");
    expect(fields.date_of_birth.grounded).toBe(true);
    expect(fields.date_of_birth.confidence).toBeGreaterThan(0);
    expect(fields.admission_no.value).toBe("410233");
    expect(fields.admission_no.grounded).toBe(true);

    const event = mock.callsFor("events").find((c) => c.method === "insert");
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.doc_type).toBe("id_card_form");
    expect(payload.grounded_count).toBe(5);
    expect(JSON.stringify(payload)).not.toContain("KAVYA");
  });
});

describe("extractFields — the grounding gate", () => {
  it("keeps an ungrounded value but flags it (grounded=false, confidence 0)", async () => {
    mockRunModel.mockResolvedValue({
      ...ADMISSION_FORM_OUTPUT,
      // model claims father = 'Rajesh' but cites the real Suresh token
      father_name: { value: "Rajesh", source_token_ids: [2] },
    });
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");
    const patch = mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { extraction: { fields: { fields: Record<string, { value: unknown; grounded: boolean; confidence: number }> } } };
    const father = patch.extraction.fields.fields.father_name;
    expect(father.value).toBe("Rajesh"); // preserved, never dropped
    expect(father.grounded).toBe(false);
    expect(father.confidence).toBe(0);
  });
});

describe("extractFields — the blind crop-read arbiter", () => {
  // father cited to the real Suresh token, so token grounding fails — the exact
  // shape the arbiter exists for (OCR garbled the handwriting the model read).
  const ungroundedFather = {
    ...ADMISSION_FORM_OUTPUT,
    father_name: { value: "Rajesh", source_token_ids: [2] },
  };

  it("grounds an ungrounded value when the blind crop read agrees, at region-read confidence", async () => {
    mockRunModel.mockResolvedValue(ungroundedFather);
    mockReadCrops.mockResolvedValue(["Rajesh"]); // the crop confirms the model
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");

    expect(mockReadCrops).toHaveBeenCalledTimes(1);
    const patch = mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { extraction: { fields: { fields: Record<string, {
        value: unknown; grounded: boolean; grounded_via?: string; confidence: number;
        region_read?: { text: string | null };
      }> } } };
    const father = patch.extraction.fields.fields.father_name;
    expect(father.value).toBe("Rajesh");
    expect(father.grounded).toBe(true);
    expect(father.grounded_via).toBe("region_read");
    expect(father.confidence).toBe(0.7);
    expect(father.region_read?.text).toBe("Rajesh");

    // Event counts: one doubted field read, one grounded — non-PII.
    const payload = (mock.callsFor("events").find((c) => c.method === "insert")!
      .args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.region_read_count).toBe(1);
    expect(payload.region_grounded_count).toBe(1);
    expect(payload.grounded_count).toBe(4); // full_name, dob, admission, father(via arbiter)
    expect(JSON.stringify(payload)).not.toContain("Rajesh");
  });

  it("records the blind read but leaves the value ungrounded when it disagrees", async () => {
    mockRunModel.mockResolvedValue(ungroundedFather);
    mockReadCrops.mockResolvedValue(["Suresh"]); // crop matches the OCR, not the model
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");

    const patch = mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { extraction: { fields: { fields: Record<string, {
        grounded: boolean; grounded_via?: string; confidence: number;
        region_read?: { text: string | null };
      }> } } };
    const father = patch.extraction.fields.fields.father_name;
    expect(father.grounded).toBe(false); // second opinion did not confirm it
    expect(father.grounded_via).toBeUndefined();
    expect(father.confidence).toBe(0);
    expect(father.region_read?.text).toBe("Suresh"); // recorded as evidence either way

    const payload = (mock.callsFor("events").find((c) => c.method === "insert")!
      .args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.region_read_count).toBe(1);
    expect(payload.region_grounded_count).toBe(0);
  });

  it("never grounds on a null (unreadable) blind read", async () => {
    mockRunModel.mockResolvedValue(ungroundedFather);
    mockReadCrops.mockResolvedValue([null]);
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");
    const father = (mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { extraction: { fields: { fields: Record<string, {
        grounded: boolean; region_read?: { text: string | null };
      }> } } }).extraction.fields.fields.father_name;
    expect(father.grounded).toBe(false);
    expect(father.region_read?.text).toBeNull();
  });

  it("does not run the arbiter when every value is already token-grounded", async () => {
    const mock = extractedDoc(); // ADMISSION_FORM_OUTPUT: all present fields grounded
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");
    expect(mockReadCrops).not.toHaveBeenCalled();
    const payload = (mock.callsFor("events").find((c) => c.method === "insert")!
      .args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.region_read_count).toBe(0);
    expect(payload.region_grounded_count).toBe(0);
  });

  it("skips the arbiter entirely for a PDF (no serverless rasterizer)", async () => {
    mockRunModel.mockResolvedValue(ungroundedFather);
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": { data: docRow("extracted", "application/pdf") },
        "documents.update": { data: [{ id: "d1" }] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");
    expect(mockReadCrops).not.toHaveBeenCalled();
    const payload = (mock.callsFor("events").find((c) => c.method === "insert")!
      .args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.region_read_count).toBe(0);
  });

  it("is soft: an arbiter throw leaves the fields exactly as assembled, still staged", async () => {
    mockRunModel.mockResolvedValue(ungroundedFather);
    mockReadCrops.mockRejectedValue(new Error("boom"));
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: true, documentType: "admission_form" });
    const patch = mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as Record<string, unknown>;
    expect(patch.extraction_status).toBe("staged");
    const father = (patch.extraction as { fields: { fields: Record<string, { grounded: boolean }> } })
      .fields.fields.father_name;
    expect(father.grounded).toBe(false); // untouched by the failed arbiter
  });
});

describe("extractFields — 'other' documents", () => {
  it("flags a non-form with null fields and doc_type null, still staged", async () => {
    mockRunModel.mockResolvedValue({
      document_type: { type: "other", label: "fee receipt", confidence: 0.9 },
      full_name: { value: null, source_token_ids: [] },
      date_of_birth: { value: null, source_token_ids: [] },
      admission_no: { value: null, source_token_ids: [] },
      father_name: { value: null, source_token_ids: [] },
      mother_name: { value: null, source_token_ids: [] },
    });
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: true, documentType: "other" });
    const patch = mock.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as Record<string, unknown>;
    expect(patch.doc_type).toBeNull();
    expect(patch.extraction_status).toBe("staged");
  });
});

describe("extractFields — HEIC path", () => {
  it("transcodes HEIC to JPEG before the model call", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": { data: docRow("extracted", "image/heic") },
        "documents.update": { data: [{ id: "d1" }] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: true, documentType: "admission_form" });
    expect(mockHeicToJpeg).toHaveBeenCalledTimes(1);
    const modelInput = mockRunModel.mock.calls[0]![1] as { imageMediaType: string; isPdf: boolean };
    expect(modelInput.imageMediaType).toBe("image/jpeg");
    expect(modelInput.isPdf).toBe(false);
  });

  it("passes a PDF through as a document block", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.select": { data: docRow("extracted", "application/pdf") },
        "documents.update": { data: [{ id: "d1" }] },
        "events.insert": { error: null },
      },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    await extractFields("d1");
    const modelInput = mockRunModel.mock.calls[0]![1] as { isPdf: boolean };
    expect(modelInput.isPdf).toBe(true);
  });
});

describe("extractFields — safe failure paths (document never lost)", () => {
  it("degrades to not-wired-up when the API key is unset, no write, no model call", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: false, reason: "not-wired-up" });
    expect(mockRunModel).not.toHaveBeenCalled();
    expect(mock.callsFor("documents").some((c) => c.method === "update")).toBe(false);
  });

  it("returns rate-limited on a RateLimitError, no write", async () => {
    const err = Object.create(Anthropic.RateLimitError.prototype);
    err.status = 429;
    mockRunModel.mockRejectedValue(err);
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: false, reason: "rate-limited" });
    expect(mock.callsFor("documents").some((c) => c.method === "update")).toBe(false);
  });

  it("returns extract-failed on an APIError, no write", async () => {
    const err = Object.create(Anthropic.APIError.prototype);
    err.status = 500;
    mockRunModel.mockRejectedValue(err);
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: false, reason: "extract-failed" });
  });

  it("returns extract-failed when structured output can't be parsed (AnthropicError)", async () => {
    mockRunModel.mockRejectedValue(new AnthropicError("no parsed_output"));
    const mock = extractedDoc();
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: false, reason: "extract-failed" });
  });

  it("returns extract-failed when the blob download fails", async () => {
    const mock = extractedDoc();
    withDownload(mock, null, { message: "gone" });
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(await extractFields("d1")).toEqual({ ok: false, reason: "extract-failed" });
    expect(mockRunModel).not.toHaveBeenCalled();
  });
});

describe("extractFields — state machine guards", () => {
  it("returns no-ocr for a still-pending document", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: docRow("pending") } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);
    expect(await extractFields("d1")).toEqual({ ok: false, reason: "no-ocr" });
    expect(mockRunModel).not.toHaveBeenCalled();
  });

  it("returns no-ocr when the extraction has no ocr words", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: { ...docRow("extracted"), extraction: { ocr: { ...OCR_LAYER, words: [] } } } } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);
    expect(await extractFields("d1")).toEqual({ ok: false, reason: "no-ocr" });
  });

  it("is a calm no-op for an already-staged document", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: docRow("staged") } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);
    expect(await extractFields("d1")).toEqual({ ok: true, alreadyDone: true });
    expect(mockRunModel).not.toHaveBeenCalled();
  });

  it("treats a concurrent advance (zero-row update) as alreadyDone, no event", async () => {
    const mock = extractedDoc({ "documents.update": { data: [] } });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);
    expect(await extractFields("d1")).toEqual({ ok: true, alreadyDone: true });
    expect(mock.callsFor("events").some((c) => c.method === "insert")).toBe(false);
  });

  it("returns not-found for a doc outside the school", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: null } },
    });
    withDownload(mock, fakeBlob);
    mockedCreateClient.mockResolvedValue(mock as never);
    expect(await extractFields("d1")).toEqual({ ok: false, reason: "not-found" });
  });

  it("bails on a missing actor", async () => {
    mockCurrentActor.mockResolvedValue(null);
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }) as never);
    expect(await extractFields("d1")).toEqual({ ok: false, error: "Please sign in again." });
  });
});
