// The public check of an issued document (check.ts), with the secret-key
// client mocked: a code is read back as people type it, only a code Rahat
// could give reaches the database, and the answer carries the school, the
// kind, the number, the date and valid, replaced, being signed, withdrawn or no longer valid,
// with a form's signed copies, never the child. Which issues
// verify_document() answers for is the tenant-isolation suite's.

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
      signedCopies: [],
    });
    expect(mockRpc).toHaveBeenCalledWith("verify_document", { p_code: "K7P29QXM4DHT" });
  });

  it("says when a correction replaced it, and with which number", async () => {
    mockRpc.mockResolvedValue({ data: [{ ...ROW, status: "replaced", replaced_by: "GVPS/CT/2026-27/0009" }], error: null });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toMatchObject({ state: "replaced", replacedBy: "GVPS/CT/2026-27/0009" });
  });

  it("says a document still being signed, or withdrawn before it completed, is not issued, and never valid", async () => {
    const about = { schoolName: ROW.school_name, kind: ROW.kind, number: ROW.number, issuedOn: ROW.issued_on };
    for (const status of ["waiting", "withdrawn"] as const) {
      mockRpc.mockResolvedValueOnce({ data: [{ ...ROW, status, signed_copies: [] }], error: null });
      expect(await checkIssuedDocument("K7P29QXM4DHT")).toEqual({ state: status, ...about });
    }
    mockRpc.mockResolvedValueOnce({ data: [{ ...ROW, status: "something new" }], error: null });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toEqual({ state: "not_found" });
  });

  // The plan's check 6 for the yearly fee certificate for income tax (docs/fees.md, part 9).
  it("check 6: once the bank returns a cheque that Kabir's fee certificate counted, its code says it is no longer valid, never valid, and never why", async () => {
    const { CHECK_WORDS } = await import("./words");
    mockRpc.mockResolvedValue({ data: [{ ...ROW, kind: "fee_tax_certificate", number: "GVPS/FT/2026-27/0004", status: "lapsed" }], error: null });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toEqual({
      state: "lapsed",
      schoolName: "Green Valley Public School",
      kind: "fee_tax_certificate",
      number: "GVPS/FT/2026-27/0004",
      issuedOn: "2026-11-03",
    });
    expect(CHECK_WORDS.kinds.fee_tax_certificate).toBe("Fee certificate for income tax");
    expect(CHECK_WORDS.lapsed).toBe("No longer valid");
    expect(CHECK_WORDS.lapsedHint).not.toMatch(/cheque|bounced|returned|paid|payment/i);
  });

  it("lists a form's signed copies with the day each completed and its fingerprint, leaving out anything else", async () => {
    const sha = "ab".repeat(32);
    mockRpc.mockResolvedValue({
      data: [{ ...ROW, signed_copies: [{ completed_on: "2026-11-12", sha256: sha }, { completed_on: "2026-11-13", sha256: "<b>" }, null] }],
      error: null,
    });
    expect(await checkIssuedDocument("K7P29QXM4DHT")).toMatchObject({ state: "valid", signedCopies: [{ completedOn: "2026-11-12", sha256: sha }] });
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

describe("the check page names a leaving child's documents Rahat makes itself", () => {
  it("a new school scanning Aarav's progress record or cover page reads their names, never a code", async () => {
    const { CHECK_WORDS } = await import("./words");
    expect(CHECK_WORDS.kinds.progress_record).toBe("Progress record");
    expect(CHECK_WORDS.kinds.transfer_cover).toBe("School transfer package (cover page)");
  });
});
