// Printing a fee receipt once the database has numbered it (docs/fees.md,
// part 4), with the database, the printer and the file store stood in for.

import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { mayPrintAgain, mayShowFamily } from "./reads";
import { printFeeIssue, type FeePrintDeps } from "./receipts";

type Call = { fn: string; args: Record<string, unknown> };

function fakeAdmin(answers: Record<string, (args: Record<string, unknown>) => { data?: unknown; error?: unknown }>) {
  const calls: Call[] = [];
  const admin = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const a = answers[fn];
      return a ? { data: null, error: null, ...a(args) } : { data: null, error: null };
    },
  };
  return { admin: admin as unknown as FeePrintDeps["admin"], calls };
}

const LOOK = { font: "noto-serif", letterhead: null, schoolName: "NextGen Public School" } as unknown as Awaited<ReturnType<FeePrintDeps["look"]>>;

const DATA = {
  kind: "fee_receipt",
  number: "NGPS/FR/2026-27/0001",
  issued_on: "2026-12-21",
  school: "NextGen Public School",
  name: "Kabir Mehta",
  admission_no: "NG-0731",
  class_label: "5-B",
  session: "2026-27",
  received_on: "2026-12-21",
  way: "cheque",
  reference: "004512",
  payer: "Sunita Mehta",
  amount: 21000,
  recorded_by: "Arun Kumar",
  lines: [{ month: "2026-10-01", head: "Tuition", amount: 21000 }],
  status: "received",
  status_on: null,
  status_note: null,
  receipt_number: "NGPS/FR/2026-27/0001",
  receipt_issued_on: "2026-12-21",
};

const WHO = { schoolId: "sch", userId: "arun", studentId: "kabir" };
const ISSUE = { id: "iss-1", number: "NGPS/FR/2026-27/0001", issued_on: "2026-12-21", code: "K7P29QXM4DHT" };

function deps(admin: FeePrintDeps["admin"], over: Partial<FeePrintDeps> = {}): FeePrintDeps {
  return {
    admin,
    look: vi.fn(async () => LOOK),
    print: vi.fn(async () => new Uint8Array([1, 2, 3])),
    file: vi.fn(async () => "file-1"),
    ...over,
  };
}

describe("Rahat prints a fee receipt once it is numbered", () => {
  it("check 5: Kabir's receipt is read, printed with its number and code, filed in his documents and shown to his family", async () => {
    const { admin, calls } = fakeAdmin({ fees_receipt_data: () => ({ data: DATA }) });
    const d = deps(admin);
    expect(await printFeeIssue(d, WHO, ISSUE)).toBe("printed");
    expect(calls.map((c) => c.fn)).toEqual(["fees_receipt_data", "finish_issue", "fees_issue_shown"]);
    expect(calls[0].args).toEqual({ p_issue: "iss-1" });
    expect(calls[1].args).toEqual({ p_issue: "iss-1", p_file: "file-1" });
    const [input, issue] = (d.print as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(input).toMatchObject({ schoolId: "sch", userId: "arun", studentId: "kabir", title: "Fee receipt for Kabir Mehta", sourceDocumentId: null });
    expect(issue).toEqual(ISSUE);
    expect((d.file as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      schoolId: "sch",
      userId: "arun",
      path: "sch/issued/iss-1.pdf",
      name: "NGPS-FR-2026-27-0001 Fee receipt for Kabir Mehta.pdf",
    });
  });

  it("a receipt whose printing fails is never filed, so it stays unprinted for Print again", async () => {
    const { admin, calls } = fakeAdmin({ fees_receipt_data: () => ({ data: DATA }) });
    expect(await printFeeIssue(deps(admin, { print: vi.fn(async () => null) }), WHO, ISSUE)).toBe("failed");
    expect(calls.map((c) => c.fn)).toEqual(["fees_receipt_data"]);
  });

  it("an issue no longer its payment's (the database answers nothing) is not printed", async () => {
    const { admin, calls } = fakeAdmin({ fees_receipt_data: () => ({ data: null }) });
    const d = deps(admin);
    expect(await printFeeIssue(d, WHO, ISSUE)).toBe("failed");
    expect(d.print).not.toHaveBeenCalled();
    expect(calls.map((c) => c.fn)).toEqual(["fees_receipt_data"]);
  });

  it("a filing the database refuses, or a file store that throws, comes back failed and is never shown", async () => {
    const refused = fakeAdmin({ fees_receipt_data: () => ({ data: DATA }), finish_issue: () => ({ error: { code: "23514", hint: "fees_print_not_due" } }) });
    expect(await printFeeIssue(deps(refused.admin), WHO, ISSUE)).toBe("failed");
    expect(refused.calls.map((c) => c.fn)).not.toContain("fees_issue_shown");
    const throws = fakeAdmin({ fees_receipt_data: () => ({ data: DATA }) });
    expect(
      await printFeeIssue(
        deps(throws.admin, {
          file: vi.fn(async () => {
            throw new Error("storage down");
          }),
        }),
        WHO,
        ISSUE,
      ),
    ).toBe("failed");
    expect(throws.calls.map((c) => c.fn)).toEqual(["fees_receipt_data"]);
  });

  it("filed but not shown after three tries says so, and the receipt still stands", async () => {
    const { admin, calls } = fakeAdmin({ fees_receipt_data: () => ({ data: DATA }), fees_issue_shown: () => ({ error: { code: "XX000", message: "down" } }) });
    expect(await printFeeIssue(deps(admin), WHO, ISSUE)).toBe("not_shown");
    expect(calls.filter((c) => c.fn === "fees_issue_shown")).toHaveLength(3);
  });

  it("offers Print again only for an unprinted receipt numbered more than ten minutes ago, as fees_print_again() decides", () => {
    const now = new Date("2026-12-21T10:30:00Z");
    expect(mayPrintAgain({ id: "a", number: "n", printed: false, shown: false, numberedAt: "2026-12-21T10:19:59Z" }, now)).toBe(true);
    expect(mayPrintAgain({ id: "a", number: "n", printed: false, shown: false, numberedAt: "2026-12-21T10:20:00Z" }, now)).toBe(false);
    expect(mayPrintAgain({ id: "a", number: "n", printed: true, shown: true, numberedAt: "2026-12-21T09:00:00Z" }, now)).toBe(false);
    expect(mayPrintAgain(null, now)).toBe(false);
  });

  it("offers Show family only for a printed receipt the family can't see yet, because showing it failed", () => {
    expect(mayShowFamily({ id: "a", number: "DEV/FR/2026-27/0007", printed: true, shown: false, numberedAt: "2026-12-21T10:00:00Z" })).toBe(true);
    expect(mayShowFamily({ id: "a", number: "DEV/FR/2026-27/0007", printed: true, shown: true, numberedAt: "2026-12-21T10:00:00Z" })).toBe(false);
    expect(mayShowFamily({ id: "a", number: "DEV/FR/2026-27/0007", printed: false, shown: false, numberedAt: "2026-12-21T10:00:00Z" })).toBe(false);
    expect(mayShowFamily(null)).toBe(false);
  });
});
