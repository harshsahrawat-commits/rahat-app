import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockResolveDocument } = vi.hoisted(() => ({ mockResolveDocument: vi.fn() }));
vi.mock("@/lib/ingestion/resolve-document", () => ({
  resolveDocument: mockResolveDocument,
}));

const { mockRunTriage } = vi.hoisted(() => ({ mockRunTriage: vi.fn() }));
vi.mock("@/lib/ingestion/triage-engine", () => ({
  runTriage: mockRunTriage,
}));

const { mockRevalidatePath } = vi.hoisted(() => ({ mockRevalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { POST } from "./route";

function req(body: unknown): Request {
  return new Request("http://localhost/api/ingest-resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function signedIn() {
  mockedCreateClient.mockResolvedValue(
    createMockSupabase({ user: { id: `u-${Math.random()}` } }) as never,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockResolveDocument.mockResolvedValue({ ok: true, outcome: "matched" });
  mockRunTriage.mockResolvedValue({ ok: true, outcome: "queued", taskCount: 1 });
});

describe("POST /api/ingest-resolve", () => {
  it("401s when signed out and never runs resolution", async () => {
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }) as never);
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(401);
    expect(mockResolveDocument).not.toHaveBeenCalled();
  });

  it("400s on an unparsable body", async () => {
    signedIn();
    const raw = new Request("http://localhost/api/ingest-resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{nope",
    });
    const res = await POST(raw as never);
    expect(res.status).toBe(400);
    expect(mockResolveDocument).not.toHaveBeenCalled();
  });

  it("400s on a missing documentId", async () => {
    signedIn();
    const res = await POST(req({}) as never);
    expect(res.status).toBe(400);
    expect(mockResolveDocument).not.toHaveBeenCalled();
  });

  it("runs resolution, then triage in the same request, and returns both with 200", async () => {
    signedIn();
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      outcome: "matched",
      triage: { ok: true, outcome: "queued", taskCount: 1 },
    });
    expect(mockResolveDocument).toHaveBeenCalledWith("d1");
    expect(mockRunTriage).toHaveBeenCalledWith("d1");
  });

  it("a commit outcome revalidates the product pages", async () => {
    signedIn();
    mockRunTriage.mockResolvedValue({ ok: true, outcome: "committed", studentId: "s1" });
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("a queued outcome does not revalidate (nothing on the surfaces changed)", async () => {
    signedIn();
    await POST(req({ documentId: "d1" }) as never);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("still returns 200 (silent background step) when resolution fails softly — triage never runs", async () => {
    signedIn();
    mockResolveDocument.mockResolvedValue({ ok: false, reason: "resolve-failed" });
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: false, reason: "resolve-failed", triage: null });
    expect(mockRunTriage).not.toHaveBeenCalled();
  });

  it("a throw out of triage still returns 200 — never a 500 on a saved record", async () => {
    // The throw can land AFTER triage's commit rpc has already saved the
    // student. A 500 would tell the capturer their form failed while the record
    // is on the register; the document is safely committed or staged and the
    // chain re-runs, so this stays the silent background step it always was.
    signedIn();
    // Restored explicitly: this config sets no restoreMocks, so a spy left in
    // place would silence console.error for every test that follows.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockRunTriage.mockRejectedValue(new Error("post-commit boom"));
    try {
      const res = await POST(req({ documentId: "d1" }) as never);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, outcome: "matched", triage: null });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("a skipped resolution (non-identity doc, already done) never triggers triage", async () => {
    signedIn();
    mockResolveDocument.mockResolvedValue({ ok: true, skipped: "not-an-identity-form" });
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(mockRunTriage).not.toHaveBeenCalled();
  });

  it("frees the rate slot on a soft failure so a big batch never locks out", async () => {
    const user = { id: "forgiven-user" };
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user }) as never);
    mockResolveDocument.mockResolvedValue({ ok: false, reason: "resolve-failed" });

    // Well past the 60-slot window: every failure returns its slot, so a
    // teacher's large batch with transient failures keeps getting 200s.
    for (let i = 0; i < 70; i++) {
      const res = await POST(req({ documentId: "d1" }) as never);
      expect(res.status).toBe(200);
    }
  });

  it("rate-limits per user with a Retry-After header", async () => {
    const user = { id: "same-user" };
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user }) as never);
    // not-found does NOT give the slot back, so it burns through the window
    mockResolveDocument.mockResolvedValue({ ok: false, reason: "not-found" });

    let last: Response | null = null;
    for (let i = 0; i < 61; i++) {
      last = (await POST(req({ documentId: "d1" }) as never)) as unknown as Response;
    }
    expect(last!.status).toBe(429);
    expect(last!.headers.get("Retry-After")).toBeTruthy();
  });
});
