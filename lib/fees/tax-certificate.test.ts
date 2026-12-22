// Making the yearly fee certificate for income tax (docs/fees.md, part 9),
// with the database, the printer and the file store stood in for.

import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import type { FeePrintDeps } from "./receipts";
import { makeTaxCertificate } from "./tax-certificate";

type Answer = { data?: unknown; error?: unknown };
type Call = { fn: string; args: Record<string, unknown> };

function fake(answers: Record<string, Answer>) {
  const calls: Call[] = [];
  const client = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return { data: null, error: null, ...answers[fn] };
    },
  };
  return { client: client as unknown as FeePrintDeps["admin"], calls };
}

const LOOK = { font: "noto-serif", letterhead: null, schoolName: "NextGen Public School" } as unknown as Awaited<ReturnType<FeePrintDeps["look"]>>;
const DATA = {
  number: "NGPS/FT/2026-27/0001", issued_on: "2027-04-03", school: "NextGen Public School", name: "Kabir Mehta", admission_no: "NG-0731",
  class_label: "5-B", session: "2026-27", tax_year: 2026, paid_to: "2027-03-31", total: 60000, left_out: ["Transport"], replaces: null,
  receipts: [{ number: "NGPS/FR/2026-27/0001", received_on: "2026-04-08", payer: "Sunita Mehta", amount: 60000 }],
  heads: [{ head: "Tuition", amount: 60000 }],
};
const FOR = { schoolId: "sch", userId: "sunita", studentId: "kabir", year: 2026 };
const made = (is_new: boolean) => ({ data: [{ id: "iss-1", number: "NGPS/FT/2026-27/0001", issued_on: "2027-04-03", is_new }] });

function deps(admin: FeePrintDeps["admin"], over: Partial<FeePrintDeps> = {}): FeePrintDeps {
  return { admin, look: vi.fn(async () => LOOK), print: vi.fn(async () => new Uint8Array([1, 2, 3])), file: vi.fn(async () => "file-1"), ...over };
}

describe("making the fee certificate for income tax", () => {
  it("check 1: Sunita asks for Kabir's 2026-27 certificate: it is numbered as her, printed, filed in his documents and shown to the family", async () => {
    const mine = fake({ fees_make_tax_certificate: made(true) });
    const server = fake({ fees_tax_certificate_data: { data: DATA } });
    const d = deps(server.client);
    expect(await makeTaxCertificate(mine.client, () => d, FOR)).toEqual({ ok: true, id: "iss-1", number: "NGPS/FT/2026-27/0001", print: "printed" });
    expect(mine.calls).toEqual([
      { fn: "fees_make_tax_certificate", args: { p_school: "sch", p_student: "kabir", p_year: 2026, p_code_hash: expect.stringMatching(/^[0-9a-f]{64}$/) } },
    ]);
    expect(server.calls.map((c) => c.fn)).toEqual(["fees_tax_certificate_data", "finish_issue", "fees_issue_shown"]);
    const [input, issue] = (d.print as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(input).toMatchObject({ schoolId: "sch", userId: "sunita", studentId: "kabir", title: "Fee certificate for income tax 2026-27 for Kabir Mehta" });
    expect(issue).toMatchObject({ id: "iss-1", number: "NGPS/FT/2026-27/0001", code: expect.any(String) });
    expect((d.file as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      path: "sch/issued/iss-1.pdf",
      name: "NGPS-FT-2026-27-0001 Fee certificate for income tax 2026-27 for Kabir Mehta.pdf",
    });
  });

  it("check 5: asked again while it is still right, the same certificate comes back and nothing is printed, but it is shown in case that failed before", async () => {
    const mine = fake({ fees_make_tax_certificate: made(false) });
    const server = fake({});
    const d = deps(server.client);
    expect(await makeTaxCertificate(mine.client, () => d, FOR)).toMatchObject({ ok: true, number: "NGPS/FT/2026-27/0001", print: "printed" });
    expect(d.print).not.toHaveBeenCalled();
    expect(server.calls).toEqual([{ fn: "fees_issue_shown", args: { p_issue: "iss-1" } }]);
  });

  it("each reason the database gives for not making one arrives as its own word, and Rahat's server does nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [hint, word] of [
      ["fees_not_yours", "not_yours"],
      ["fees_tax_heads", "heads"],
      ["fees_tax_nothing", "nothing"],
      ["fees_tax_making", "making"],
      ["documents_no_prefix", "no_prefix"],
      ["something_else", "try_again"],
    ]) {
      const mine = fake({ fees_make_tax_certificate: { error: { code: "23514", hint } } });
      const server = vi.fn();
      expect(await makeTaxCertificate(mine.client, server, FOR)).toEqual({ ok: false, error: word });
      expect(server).not.toHaveBeenCalled();
    }
  });

  it("one whose page can't be read or printed is never filed or shown", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unread = fake({});
    expect(await makeTaxCertificate(fake({ fees_make_tax_certificate: made(true) }).client, () => deps(unread.client), FOR)).toMatchObject({ ok: true, print: "failed" });
    expect(unread.calls.map((c) => c.fn)).toEqual(["fees_tax_certificate_data"]);
    const unprinted = fake({ fees_tax_certificate_data: { data: DATA } });
    const d = deps(unprinted.client, { print: vi.fn(async () => null) });
    expect(await makeTaxCertificate(fake({ fees_make_tax_certificate: made(true) }).client, () => d, FOR)).toMatchObject({ ok: true, print: "failed" });
    expect(unprinted.calls.map((c) => c.fn)).toEqual(["fees_tax_certificate_data"]);
  });

  it("printed but not shown to the family after three tries says so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const server = fake({ fees_tax_certificate_data: { data: DATA }, fees_issue_shown: { error: { code: "XX000", message: "down" } } });
    expect(await makeTaxCertificate(fake({ fees_make_tax_certificate: made(true) }).client, () => deps(server.client), FOR)).toMatchObject({ ok: true, print: "not_shown" });
    expect(server.calls.filter((c) => c.fn === "fees_issue_shown")).toHaveLength(3);
  });
});
