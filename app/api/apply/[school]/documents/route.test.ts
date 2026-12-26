import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { POST } from "./route";

// The service-role client is mocked; record_application_documents' own rules
// (what counts as arrived, the folder, the sizes) are proven in the
// tenant-isolation suite.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
const mockedAdmin = vi.mocked(createAdminClient);

function wire(result: { data?: unknown; error?: unknown }) {
  // The folder is asked for first, so its photos can be made clean (#1916).
  const rpc = vi.fn(async (fn: string, _args?: unknown) =>
    fn === "admission_upload_target" ? { data: { school_id: "s", application_id: "a" }, error: null } : { data: null, error: null, ...result },
  );
  const storage = { from: () => ({ list: async () => ({ data: [], error: null }) }) };
  mockedAdmin.mockReturnValue({ rpc, storage } as unknown as ReturnType<typeof createAdminClient>);
  return rpc;
}

let ip = 0;
function post(body: unknown, school = "sunrise", contentType = "application/json") {
  ip += 1;
  const req = new NextRequest(`http://localhost/api/apply/${school}/documents`, {
    method: "POST",
    headers: { "content-type": contentType, "x-real-ip": `10.2.0.${ip}` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return POST(req, { params: Promise.resolve({ school }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/apply/<school>/documents", () => {
  it("records what arrived for the reference and says what the application has", async () => {
    const rpc = wire({ data: [{ kind: "photo", n: 1 }] });
    const res = await post({ reference: "ADM-7F3A-91C2" });
    expect(await res.json()).toEqual({ ok: true, received: [{ kind: "photo", n: 1 }] });
    expect(rpc).toHaveBeenCalledWith("record_application_documents", { p_slug: "sunrise", p_reference: "ADM-7F3A-91C2" });
  });

  it("takes only the JSON media type, not a type that merely contains the words (#353)", async () => {
    const rpc = wire({ data: [] });
    expect((await post({ reference: "ADM-7F3A-91C2" }, "sunrise", "application/x-www-form-urlencoded; x=application/json")).status).toBe(415);
    expect(rpc).not.toHaveBeenCalled();
    wire({ data: [{ kind: "photo", n: 1 }] });
    expect((await post({ reference: "ADM-7F3A-91C2" }, "sunrise", "application/json; charset=utf-8")).status).toBe(200);
  });

  it("refuses anything that isn't a reference, and an unknown one", async () => {
    const rpc = wire({ data: [] });
    expect((await post({ reference: "ADM-7f3a-91c2" })).status).toBe(400);
    expect((await post({ reference: "anything" })).status).toBe(400);
    expect((await post({ reference: "ADM-7F3A-91C2" }, "Not A School")).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
    wire({ error: { hint: "application_unknown", code: "P0002", message: "" } });
    expect((await post({ reference: "ADM-7F3A-91C2" })).status).toBe(404);
    wire({ error: { hint: null, code: "08006", message: "down" } });
    expect(await (await post({ reference: "ADM-7F3A-91C2" })).json()).toEqual({ ok: false, error: "save_failed" });
  });
});
