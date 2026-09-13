import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockExtract } = vi.hoisted(() => ({ mockExtract: vi.fn() }));
vi.mock("@/lib/ingestion/extract", () => ({ extractDocument: mockExtract }));

import { POST } from "./route";

function req(body: unknown): Request {
  return new Request("http://localhost/api/extract-document", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExtract.mockResolvedValue({ ok: true });
});

describe("POST /api/extract-document", () => {
  it("401s when signed out and never runs extraction", async () => {
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }) as never);
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(401);
    expect(mockExtract).not.toHaveBeenCalled();
  });

  it("400s on a missing documentId", async () => {
    mockedCreateClient.mockResolvedValue(
      createMockSupabase({ user: { id: "u1" } }) as never,
    );
    const res = await POST(req({}) as never);
    expect(res.status).toBe(400);
    expect(mockExtract).not.toHaveBeenCalled();
  });

  it("runs extraction for the document and returns its result", async () => {
    mockedCreateClient.mockResolvedValue(
      createMockSupabase({ user: { id: "u1" } }) as never,
    );
    const res = await POST(req({ documentId: "d1" }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockExtract).toHaveBeenCalledWith("d1");
  });
});
