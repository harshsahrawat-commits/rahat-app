import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({
  mockedCreateClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

// currentActor() normally runs its own staff query; stub it so these tests
// isolate the action's own logic (dedup, validation, field mapping, events).
const { mockCurrentActor } = vi.hoisted(() => ({ mockCurrentActor: vi.fn() }));
vi.mock("@/lib/supabase/access", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/supabase/access")>();
  const { fakeActorForAction } = await import("@/lib/test-utils/actor-for-action");
  return {
    ...actual,
    currentActor: mockCurrentActor,
    actorForAction: fakeActorForAction({ couldntReach: actual.COULDNT_REACH, currentActor: mockCurrentActor }),
  };
});

import { prepareDocumentUpload, finalizeDocument } from "./ingestion";

const HASH = "a".repeat(64);
const SCHOOL = "school-1";
const STAFF = "staff-1";
// prepareDocumentUpload mints this with crypto.randomUUID; finalize now
// shape-checks it, so the fixtures use a real uuid.
const DOC_ID = "11111111-2222-4333-8444-555555555555";

// The shared mock stubs auth + from(); attach a storage stub for the signed-URL
// mint (createSignedUploadUrl) without widening the shared util.
function attachStorage(
  mock: MockSupabase,
  createSignedUploadUrl: ReturnType<typeof vi.fn>,
): void {
  (mock as unknown as { storage: unknown }).storage = {
    from: () => ({ createSignedUploadUrl }),
  };
}

// finalize asks Storage whether the just-uploaded object is really at the path
// it's about to record; stub that listing.
function attachStorageList(
  mock: MockSupabase,
  list: ReturnType<typeof vi.fn>,
): void {
  (mock as unknown as { storage: unknown }).storage = { from: () => ({ list }) };
}

/** Storage says the object IS at the derived path — the happy path. */
function blobAt(filename: string) {
  return vi.fn().mockResolvedValue({ data: [{ name: filename }], error: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCurrentActor.mockResolvedValue({ schoolId: SCHOOL, staffId: STAFF });
});

describe("prepareDocumentUpload", () => {
  it("returns already-on-file on a dedup hit and never mints a URL", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: { id: "doc-existing" } } },
    });
    const createSignedUploadUrl = vi.fn();
    attachStorage(mock, createSignedUploadUrl);
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await prepareDocumentUpload({
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1000,
    });

    expect(res).toEqual({
      ok: true,
      alreadyOnFile: true,
      documentId: "doc-existing",
    });
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("mints a signed URL under a path whose first folder is the school", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.select": { data: null } },
    });
    const createSignedUploadUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: "https://x/y", token: "tok", path: "p" },
      error: null,
    });
    attachStorage(mock, createSignedUploadUrl);
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await prepareDocumentUpload({
      contentHash: HASH,
      mime: "image/png",
      byteSize: 2000,
    });

    if (!res.ok || res.alreadyOnFile) throw new Error("expected a fresh upload");
    expect(res.path.startsWith(`${SCHOOL}/`)).toBe(true);
    expect(res.path.endsWith("/original.png")).toBe(true);
    expect(res.token).toBe("tok");
    expect(createSignedUploadUrl).toHaveBeenCalledTimes(1);
  });

  it("bails when signed out", async () => {
    const mock = createMockSupabase({ user: null });
    attachStorage(mock, vi.fn());
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await prepareDocumentUpload({
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 10,
    });
    expect(res).toEqual({ ok: false, error: expect.any(String) });
  });

  it("rejects a bad hash, unsupported type, or oversize file without touching the DB", async () => {
    const mock = createMockSupabase({ user: { id: "u1" } });
    attachStorage(mock, vi.fn());
    mockedCreateClient.mockResolvedValue(mock as never);

    expect(
      (await prepareDocumentUpload({ contentHash: "xyz", mime: "image/jpeg", byteSize: 10 })).ok,
    ).toBe(false);
    expect(
      (await prepareDocumentUpload({ contentHash: HASH, mime: "application/zip", byteSize: 10 })).ok,
    ).toBe(false);
    expect(
      (await prepareDocumentUpload({ contentHash: HASH, mime: "image/jpeg", byteSize: 99 * 1024 * 1024 })).ok,
    ).toBe(false);

    expect(mock.callsFor("documents")).toHaveLength(0);
  });
});

describe("finalizeDocument", () => {
  it("inserts the pointer row, leaves status at the default, and records one capture event", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.upsert": { data: [{ id: DOC_ID }] },
        "events.insert": { error: null },
      },
    });
    attachStorageList(mock, blobAt("original.jpg"));
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: DOC_ID,
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1234,
    });
    expect(res).toEqual({ ok: true, documentId: DOC_ID, alreadyOnFile: false });

    const upsert = mock
      .callsFor("documents")
      .find((c) => c.method === "upsert");
    expect(upsert).toBeTruthy();
    const row = upsert!.args[0] as Record<string, unknown>;
    expect(row).toMatchObject({
      id: DOC_ID,
      school_id: SCHOOL,
      content_hash: HASH,
      mime: "image/jpeg",
      byte_size: 1234,
      uploaded_by: STAFF,
      storage_path: `${SCHOOL}/${DOC_ID}/original.jpg`,
    });
    // never auto-advances the extraction state machine
    expect(row).not.toHaveProperty("extraction_status");

    const event = mock.callsFor("events").find((c) => c.method === "insert");
    expect((event!.args[0] as { action: string }).action).toBe(
      "document.captured",
    );
  });

  it("treats a unique-violation race as already-on-file — never an error, no event", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.upsert": { data: [] }, // ON CONFLICT DO NOTHING → zero rows
        "documents.select": { data: { id: "doc-existing" } },
        "events.insert": { error: null },
      },
    });
    attachStorageList(mock, blobAt("original.jpg"));
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: DOC_ID,
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1,
    });
    expect(res).toEqual({
      ok: true,
      documentId: "doc-existing",
      alreadyOnFile: true,
    });
    expect(
      mock.callsFor("events").some((c) => c.method === "insert"),
    ).toBe(false);
  });

  it("bails when signed out and never inserts", async () => {
    const mock = createMockSupabase({ user: null });
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: "d",
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1,
    });
    expect(res.ok).toBe(false);
    expect(mock.callsFor("documents")).toHaveLength(0);
  });

  // ── finalize re-validates its own input; prepare having run is not assumed ──
  it("rejects a documentId that isn't a uuid, before anything is written", async () => {
    const mock = createMockSupabase({ user: { id: "u1" } });
    attachStorageList(mock, blobAt("original.jpg"));
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: "../../someone-elses-folder",
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1234,
    });
    expect(res).toEqual({ ok: false, error: expect.any(String) });
    expect(mock.callsFor("documents")).toHaveLength(0);
  });

  it("rejects an out-of-range byte size, before anything is written", async () => {
    for (const byteSize of [0, -1, Number.NaN, 99 * 1024 * 1024]) {
      const mock = createMockSupabase({ user: { id: "u1" } });
      attachStorageList(mock, blobAt("original.jpg"));
      mockedCreateClient.mockResolvedValue(mock as never);

      const res = await finalizeDocument({
        documentId: DOC_ID,
        contentHash: HASH,
        mime: "image/jpeg",
        byteSize,
      });
      expect(res.ok, `byteSize ${byteSize}`).toBe(false);
      expect(mock.callsFor("documents")).toHaveLength(0);
    }
  });

  it("refuses to record a pointer row when no blob sits at the derived path", async () => {
    // The bytes went up as a jpeg (prepare's mime); this finalize claims a PDF,
    // so the path it would store — original.pdf — holds nothing. Recording it
    // would strand the row at 'pending' forever and, via the content-hash
    // dedup, shadow every later re-capture of the same file.
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: { "documents.upsert": { data: [{ id: DOC_ID }] } },
    });
    attachStorageList(mock, blobAt("original.jpg"));
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: DOC_ID,
      contentHash: HASH,
      mime: "application/pdf",
      byteSize: 1234,
    });
    expect(res).toEqual({
      ok: false,
      error: "That upload didn't finish. Try again.",
    });
    expect(mock.callsFor("documents")).toHaveLength(0);
  });

  it("refuses when the storage listing errors — unverifiable is not verified", async () => {
    // No documents row exists before finalize, so Storage is the only authority
    // on where the bytes landed. A listing that errors proves nothing, and the
    // row it would mint is permanent: via the (school_id, content_hash) dedup it
    // shadows every later re-capture of the same file. A retry costs one tap.
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.upsert": { data: [{ id: DOC_ID }] },
        "events.insert": { error: null },
      },
    });
    attachStorageList(
      mock,
      vi.fn().mockResolvedValue({ data: null, error: { message: "network" } }),
    );
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: DOC_ID,
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1234,
    });
    expect(res).toEqual({
      ok: false,
      error: "Couldn't verify the upload. Try again.",
    });
    expect(mock.callsFor("documents")).toHaveLength(0);
  });

  it("refuses when the storage client throws, and never mints the pointer row", async () => {
    const mock = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "documents.upsert": { data: [{ id: DOC_ID }] },
        "events.insert": { error: null },
      },
    });
    attachStorageList(
      mock,
      vi.fn().mockRejectedValue(new Error("storage unreachable")),
    );
    mockedCreateClient.mockResolvedValue(mock as never);

    const res = await finalizeDocument({
      documentId: DOC_ID,
      contentHash: HASH,
      mime: "image/jpeg",
      byteSize: 1234,
    });
    expect(res).toEqual({
      ok: false,
      error: "Couldn't verify the upload. Try again.",
    });
    expect(mock.callsFor("documents")).toHaveLength(0);
  });
});
