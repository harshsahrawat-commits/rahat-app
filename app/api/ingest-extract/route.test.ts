import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockExtractFields } = vi.hoisted(() => ({ mockExtractFields: vi.fn() }));
vi.mock("@/lib/ingestion/extract-fields", () => ({ extractFields: mockExtractFields }));

import { POST } from "./route";

function req(body: unknown): Request {
  return new Request("http://localhost/api/ingest-extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExtractFields.mockResolvedValue({ ok: true, documentType: "admission_form" });
});

describe("POST /api/ingest-extract", () => {
  it("401s when signed out and never runs extraction", async () => {
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }) as never);
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(401);
    expect(mockExtractFields).not.toHaveBeenCalled();
  });

  it("400s on a missing documentId", async () => {
    mockedCreateClient.mockResolvedValue(
      createMockSupabase({ user: { id: "u1" } }) as never,
    );
    const res = await POST(req({}) as never);
    expect(res.status).toBe(400);
    expect(mockExtractFields).not.toHaveBeenCalled();
  });

  it("400s on a malformed body", async () => {
    mockedCreateClient.mockResolvedValue(
      createMockSupabase({ user: { id: "u1" } }) as never,
    );
    const bad = new Request("http://localhost/api/ingest-extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });
    const res = await POST(bad as never);
    expect(res.status).toBe(400);
  });

  it("runs extraction and returns its result with 200", async () => {
    mockedCreateClient.mockResolvedValue(
      createMockSupabase({ user: { id: "u1" } }) as never,
    );
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, documentType: "admission_form" });
    expect(mockExtractFields).toHaveBeenCalledWith("d1");
  });

  it("still returns 200 (never a broken-capture error) when extraction isn't wired up", async () => {
    mockExtractFields.mockResolvedValue({ ok: false, reason: "not-wired-up" });
    mockedCreateClient.mockResolvedValue(
      createMockSupabase({ user: { id: "u1" } }) as never,
    );
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: false, reason: "not-wired-up" });
  });

  it("frees the rate slot on failure so a genuine retry isn't locked out", async () => {
    // 25 straight extract-failures for one user must all reach extractFields
    // (limit is 20/window) — the forgiveness path gives the slot back each time.
    mockExtractFields.mockResolvedValue({ ok: false, reason: "extract-failed" });
    const userId = "u-retry";
    for (let i = 0; i < 25; i++) {
      mockedCreateClient.mockResolvedValue(
        createMockSupabase({ user: { id: userId } }) as never,
      );
      const res = await POST(req({ documentId: "d1" }) as never);
      expect(res.status).toBe(200);
    }
    expect(mockExtractFields).toHaveBeenCalledTimes(25);
  });
});
