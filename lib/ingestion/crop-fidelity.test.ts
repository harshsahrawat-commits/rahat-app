import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CROP_READ_MODEL } from "@/lib/ai-models";
import type { ExtractedField, FieldKey } from "./fields";
import {
  collectCheckableFields,
  missingFromCropReads,
  verifyCropFidelity,
  type FidelityCheck,
  type FidelityDeps,
} from "./crop-fidelity";

// Stub only the I/O half of the region read (sharp orient + crop, and the model
// call); keep blindReadAgrees REAL so the shipped comparators still decide every
// match. Used by the real-`readRegions` tests below, which run verifyCropFidelity
// with its DEFAULT deps; every other test here injects its own readRegions and
// never reaches these.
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

// Synthetic values only.
function field(value: string | null, over: Partial<ExtractedField> = {}): ExtractedField {
  return {
    value,
    confidence: value === null ? 0 : 0.9,
    grounded: value !== null,
    source_region: value === null ? null : { page: 1, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.04 } },
    ...over,
  };
}

const region = { page: 1, box: { x: 0, y: 0, w: 1, h: 1 } };
function check(fieldKey: FieldKey, value: string): FidelityCheck {
  return { field: fieldKey, value, region };
}

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-test-fake");
  mockOrient.mockReset();
  mockCrop.mockReset();
  mockReadCrops.mockReset();
  // Each page orients into its OWN buffer, and a crop carries the buffer it was
  // cut from — so a test can prove which page's orientation a field was read at.
  mockOrient.mockImplementation(async (_bytes: Buffer, rotate: number) => ({
    oriented: Buffer.from(`oriented-${rotate}`),
    width: 100,
    height: 100,
  }));
  mockCrop.mockImplementation(async (oriented: Buffer) =>
    Buffer.from(`crop-of-${oriented.toString()}`),
  );
  mockReadCrops.mockImplementation(async (_client: unknown, crops: Buffer[]) =>
    crops.map((c) => c.toString()),
  );
});

describe("collectCheckableFields — only committed document reads with a crop", () => {
  it("skips nulls, ungrounded values, and region-less fields", () => {
    const checks = collectCheckableFields({
      full_name: field("AROHI SEN"),
      date_of_birth: field(null),
      admission_no: field("707", { grounded: false }),
      father_name: field("RAJAT SEN", { source_region: null }),
    });
    expect(checks.map((c) => c.field)).toEqual(["full_name"]);
  });

  it("includes a value grounded by the region-read arbiter (post-commit double-check applies to it too)", () => {
    const checks = collectCheckableFields({
      full_name: field("AROHI SEN", { grounded_via: "region_read", confidence: 0.7 }),
    });
    expect(checks.map((c) => c.field)).toEqual(["full_name"]);
  });
});

describe("missingFromCropReads — each value against ITS OWN crop's blind read", () => {
  const checks = [check("full_name", "AROHI SEN"), check("date_of_birth", "2017-10-31")];

  it("a value readable in its crop is not missing — DOBs via the date-aware compare", () => {
    expect(missingFromCropReads(checks, ["AROHI SEN", "31 OCTOBER 2017"])).toEqual([]);
  });

  it("a value its crop does not confirm is flagged (a different DOB)", () => {
    expect(missingFromCropReads(checks, ["AROHI SEN", "30 OCTOBER 2017"])).toEqual([
      "date_of_birth",
    ]);
  });

  it("a null (unreadable) crop read flags its field", () => {
    expect(missingFromCropReads(checks, ["AROHI SEN", null])).toEqual(["date_of_birth"]);
  });

  it("per-crop attribution: each numeric field is confirmed in its own crop, and a merged mobile cell still agrees via rule 2", () => {
    // The old stitched strip abutted every field's digits, forcing
    // requireDigitRun:false. Now each field is read from its OWN crop, so the
    // strict digit-run rule is correct again: admission and each mobile confirm
    // as complete runs, and a father_mobile whose crop is the fused
    // father/mother cell ("9876543210/9123456780") still agrees via rule 2.
    const numericChecks = [
      check("admission_no", "707123"),
      check("father_mobile", "9876543210"),
      check("mother_mobile", "9123456780"),
    ];
    const texts = ["707123", "9876543210/9123456780", "9123456780"];
    expect(missingFromCropReads(numericChecks, texts)).toEqual([]);
  });

  it("a mobile whose crop reads a different number is flagged", () => {
    expect(
      missingFromCropReads([check("father_mobile", "9876543210")], ["9998887776"]),
    ).toEqual(["father_mobile"]);
  });
});

// ── the I/O half, with an injected region-read dep ───────────────────────────

function fidelityMock(responses: MockResponses = {}) {
  const base = createMockSupabase({
    user: { id: "u1" },
    responses: {
      "verification_tasks.insert": { error: null },
      "events.insert": { error: null },
      // The doc's existing extraction jsonb the fidelity evidence merges into.
      "documents.select": {
        data: { extraction: { ocr: { words: [] }, fields: { schema: "identity_form" } } },
      },
      "documents.update": { data: [{ id: "d1" }] },
      ...responses,
    },
  });
  return {
    ...base,
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([Buffer.from("img")]), error: null }),
      }),
    },
  };
}

const INPUT = {
  schoolId: "school-1",
  staffId: "staff-1",
  documentId: "d1",
  studentId: "stu-1",
  storagePath: "school-1/d1/original.jpg",
  mime: "image/jpeg",
  fields: {
    full_name: field("AROHI SEN"),
    admission_no: field("707123"),
  },
};

// checks come back in FIELD_KEYS order: [full_name, admission_no].
function deps(texts: (string | null)[]): FidelityDeps {
  return { readRegions: vi.fn(async () => texts) };
}

describe("verifyCropFidelity — soft, never throws, mismatches become routed tasks", () => {
  it("a crop that no longer confirms the committed value files a crop_mismatch task + event", async () => {
    const rls = fidelityMock();
    await verifyCropFidelity(rls as never, INPUT, deps(["AROHI SEN", null]));

    const insert = rls.callsFor("verification_tasks").find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reason: "crop_mismatch",
      field: "admission_no",
      route_target: "clerk",
      student_id: "stu-1",
      details: { check: "model_crop_read" },
    });
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload).toMatchObject({
      checked_count: 2,
      mismatch_count: 1,
      check: "model_crop_read",
    });
    // never the values themselves
    expect(JSON.stringify(payload)).not.toContain("AROHI");
    expect(JSON.stringify(payload)).not.toContain("707123");
  });

  it("a clean re-read files no tasks, just the checked event", async () => {
    const rls = fidelityMock();
    await verifyCropFidelity(rls as never, INPUT, deps(["AROHI SEN", "707123"]));
    expect(
      rls.callsFor("verification_tasks").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    expect((event!.args[0] as { payload: { mismatch_count: number } }).payload.mismatch_count).toBe(0);
  });

  it("persists the blind reads as fidelity evidence beside ocr/fields, touching neither", async () => {
    const rls = fidelityMock();
    await verifyCropFidelity(rls as never, INPUT, deps(["AROHI SEN", null]));

    const update = rls.callsFor("documents").find((c) => c.method === "update");
    const patch = update!.args[0] as {
      extraction: {
        ocr: unknown;
        fields: unknown;
        fidelity: { model: string; reads: Record<string, { text: string | null; matched: boolean }> };
      };
    };
    // ocr + fields preserved untouched
    expect(patch.extraction.ocr).toEqual({ words: [] });
    expect(patch.extraction.fields).toEqual({ schema: "identity_form" });
    // fidelity sibling carries the per-field blind reads (PII lives only here)
    expect(patch.extraction.fidelity.model).toBe(CROP_READ_MODEL);
    expect(patch.extraction.fidelity.reads.full_name).toEqual({ text: "AROHI SEN", matched: true });
    expect(patch.extraction.fidelity.reads.admission_no).toEqual({ text: null, matched: false });
  });

  it("a PDF is skipped honestly in the ledger — no crop is possible", async () => {
    const rls = fidelityMock();
    const d = deps([]);
    await verifyCropFidelity(rls as never, { ...INPUT, mime: "application/pdf" }, d);
    expect(d.readRegions).not.toHaveBeenCalled();
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    expect((event!.args[0] as { payload: { skipped: string } }).payload.skipped).toBe(
      "unsupported-mime",
    );
  });

  it("no ANTHROPIC_API_KEY → a silent soft skip: no read, no event, doc untouched", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const rls = fidelityMock();
    const d = deps(["AROHI SEN", "707123"]);
    await verifyCropFidelity(rls as never, INPUT, d);
    expect(d.readRegions).not.toHaveBeenCalled();
    expect(rls.callsFor("events").filter((c) => c.method === "insert")).toHaveLength(0);
    expect(rls.callsFor("documents").filter((c) => c.method === "update")).toHaveLength(0);
  });

  it("a region-read failure is a silent soft skip, never a throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rls = fidelityMock();
    await expect(
      verifyCropFidelity(rls as never, INPUT, {
        readRegions: vi.fn(async () => {
          throw new Error("boom");
        }),
      }),
    ).resolves.toBeUndefined();
  });

  it("an already-queued mismatch (unique open-doubt index) is a calm dedupe", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rls = fidelityMock({
      "verification_tasks.insert": { error: { code: "23505", message: "duplicate" } },
    });
    await expect(
      verifyCropFidelity(rls as never, INPUT, deps(["AROHI SEN", null])),
    ).resolves.toBeUndefined();
  });

  it("all regions uncroppable → soft-skip entirely: no task, no event, no persist", async () => {
    // readRegions returns null when it could crop NOTHING — the check examined
    // nothing, so it must not flag every field (up to 7 junk tasks).
    const rls = fidelityMock();
    const d: FidelityDeps = { readRegions: vi.fn(async () => null) };
    await verifyCropFidelity(rls as never, INPUT, d);
    expect(d.readRegions).toHaveBeenCalledTimes(1);
    expect(rls.callsFor("verification_tasks").filter((c) => c.method === "insert")).toHaveLength(0);
    expect(rls.callsFor("events").filter((c) => c.method === "insert")).toHaveLength(0);
    expect(rls.callsFor("documents").filter((c) => c.method === "update")).toHaveLength(0);
  });

  it("forwards the page-rotation map to the region read (empty when the input carries none)", async () => {
    const rls = fidelityMock();
    const d = deps(["AROHI SEN", "707123"]);
    const pageRotations: Record<number, 0 | 90 | 180 | 270> = { 1: 90, 2: 270 };
    await verifyCropFidelity(rls as never, { ...INPUT, pageRotations }, d);
    expect(d.readRegions).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      1: 90,
      2: 270,
    });

    const legacy = deps(["AROHI SEN", "707123"]);
    await verifyCropFidelity(rls as never, INPUT, legacy);
    expect(legacy.readRegions).toHaveBeenCalledWith(expect.anything(), expect.anything(), {});
  });

  it("per-row insert: a 23505 on the first mismatch does not drop the second (invariant 7b)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let n = 0;
    const rls = fidelityMock({
      "verification_tasks.insert": () =>
        n++ === 0 ? { error: { code: "23505", message: "dup" } } : { error: null },
    });
    // Both fields mismatch → two INDIVIDUAL inserts; the first 23505s.
    await verifyCropFidelity(rls as never, INPUT, deps([null, null]));
    const inserts = rls.callsFor("verification_tasks").filter((c) => c.method === "insert");
    expect(inserts).toHaveLength(2); // the second was still attempted
    expect((inserts[0]!.args[0] as unknown[]).length).toBe(1); // one row per statement
    expect((inserts[1]!.args[0] as unknown[]).length).toBe(1);
  });
});

// ── the REAL region read (default deps), with sharp + the model stubbed ──────
// These exercise the shipped readRegions: one orient per DISTINCT page, each
// crop cut from its own page's oriented buffer.

const onPage = (page: number) => ({ page, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.04 } });

/** The oriented buffer each crop was cut from, in call order. */
const cropSources = () =>
  mockCrop.mock.calls.map((c) => (c[0] as Buffer).toString());

/** Per-field blind reads, as persisted into extraction.fidelity. */
function persistedReads(rls: ReturnType<typeof fidelityMock>) {
  const update = rls.callsFor("documents").find((c) => c.method === "update");
  return (
    update!.args[0] as {
      extraction: { fidelity: { reads: Record<string, { text: string | null }> } };
    }
  ).extraction.fidelity.reads;
}

describe("readRegions — rotation matched to each region's OWN page", () => {
  it("orients once per distinct page and crops each region from its page's buffer", async () => {
    const rls = fidelityMock();
    const pageRotations: Record<number, 0 | 90 | 180 | 270> = { 1: 90, 2: 270 };
    await verifyCropFidelity(rls as never, {
      ...INPUT,
      fields: {
        full_name: field("AROHI SEN", { source_region: onPage(1) }),
        date_of_birth: field("2017-10-31", { source_region: onPage(1) }),
        admission_no: field("707123", { source_region: onPage(2) }),
      },
      pageRotations,
    });

    // Two pages, two orients — not one per check, and not one for the batch.
    expect(mockOrient).toHaveBeenCalledTimes(2);
    expect(mockOrient.mock.calls.map((c) => c[1])).toEqual([90, 270]);
    // Both page-1 regions cut from the 90° buffer, the page-2 region from 270°.
    expect(cropSources()).toEqual(["oriented-90", "oriented-90", "oriented-270"]);
    // Attribution survives the grouping: each value is compared against the text
    // of the crop taken from ITS OWN page.
    const reads = persistedReads(rls);
    expect(reads.full_name!.text).toBe("crop-of-oriented-90");
    expect(reads.date_of_birth!.text).toBe("crop-of-oriented-90");
    expect(reads.admission_no!.text).toBe("crop-of-oriented-270");
  });

  it("a page missing from the map rotates 0 — the map is not all-or-nothing", async () => {
    const rls = fidelityMock();
    const pageRotations: Record<number, 0 | 90 | 180 | 270> = { 1: 180 };
    await verifyCropFidelity(rls as never, {
      ...INPUT,
      fields: {
        full_name: field("AROHI SEN", { source_region: onPage(1) }),
        admission_no: field("707123", { source_region: onPage(2) }),
      },
      pageRotations,
    });

    expect(mockOrient.mock.calls.map((c) => c[1])).toEqual([180, 0]);
    expect(cropSources()).toEqual(["oriented-180", "oriented-0"]);
  });

  it("a legacy input with no map at all behaves exactly as today: one orient at 0", async () => {
    const rls = fidelityMock();
    // INPUT's fields both sit on page 1 and it carries no pageRotations.
    await verifyCropFidelity(rls as never, INPUT);

    expect(mockOrient).toHaveBeenCalledTimes(1);
    expect(mockOrient.mock.calls[0]![1]).toBe(0);
    expect(cropSources()).toEqual(["oriented-0", "oriented-0"]);
    // And the reads still land on the right fields, in checks order.
    const reads = persistedReads(rls);
    expect(reads.full_name!.text).toBe("crop-of-oriented-0");
    expect(reads.admission_no!.text).toBe("crop-of-oriented-0");
  });
});
