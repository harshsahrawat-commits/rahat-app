// The public check of an issued document (check.ts), with the secret-key
// client mocked: a code is read back as people type it, only a code Rahat
// could give reaches the database, and the answer carries the school, the
// kind, the number, the date and valid or replaced, never the child. Which
// issues verify_document() answers for (printed ones only) is the
// tenant-isolation suite's.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mockRpc }) }));

import { checkIssuedDocument } from "./check";

const ROW = { school_name: "Green Valley Public School", kind: "certificate", number: "GVPS/CT/2026-27/0007", issued_on: "2026-11-03", status: "valid", replaced_by: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("checking a code", () => {
  it("asks the database with the code as it hashed it, and answers what it says", async () => {
    mockRpc.mockResolvedValue({ data: [ROW], error: null });
    expect(await checkIssuedDocument("k7p2-9qxm-4dht")).toEqual({
      state: "valid",
      schoolName: "Green Valley Public School",
      kind: "certificate",
      number: "GVPS/CT/2026-27/0007",
      issuedOn: "2026-11-03",
      replacedBy: null,
    });
    expect(mockRpc).toHaveBeenCalledWith("verify_document", { p_code: "K7P29QXM4DHT" });
  });

  it("says when a correction replaced it, and with which number", async () => {
    mockRpc.mockResolvedValue({ data: [{ ...ROW, status: "replaced", replaced_by: "GVPS/CT/2026-27/0009" }], error: null });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toMatchObject({ state: "replaced", replacedBy: "GVPS/CT/2026-27/0009" });
  });

  it("never shows a document still being signed, or a withdrawn one, as valid", async () => {
    for (const status of ["waiting", "withdrawn", "something new"]) {
      mockRpc.mockResolvedValueOnce({ data: [{ ...ROW, status }], error: null });
      expect(await checkIssuedDocument("K7P29QXM4DHT")).toEqual({ state: "not_found" });
    }
  });

  it("never asks for what cannot be a code, and tells nothing found from a failed check", async () => {
    for (const typed of ["", "K7P2", "K7P29QXM4DH0", "<script>", 42, null]) {
      expect(await checkIssuedDocument(typed)).toEqual({ state: "not_a_code" });
    }
    expect(mockRpc).not.toHaveBeenCalled();
    mockRpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toEqual({ state: "not_found" });
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toEqual({ state: "failed" });
  });
});
