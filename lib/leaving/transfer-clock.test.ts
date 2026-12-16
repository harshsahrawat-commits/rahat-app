// Rahat issuing a leaving child's progress record and cover page on the
// clock (L8b of docs/leaving-plan.md, Part 7), with the database and the
// printer stood in for.

import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { batchOf, runTransferClock, TRANSFER_PER_RUN, transferOutcome, type TransferDeps } from "./transfer-clock";

type Call = { fn: string; args: Record<string, unknown> };

/** A stand-in database: each rpc answers from `answers`, and every call is kept. */
function fakeDb(answers: Record<string, (args: Record<string, unknown>) => { data?: unknown; error?: unknown }>) {
  const calls: Call[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const a = answers[fn];
      return a ? { data: null, error: null, ...a(args) } : { data: null, error: null };
    },
  };
  return { db: db as unknown as Parameters<typeof runTransferClock>[0], calls };
}

const LOOK = { font: "noto-serif", letterhead: null, schoolName: "NextGen Public School" } as unknown as Awaited<ReturnType<TransferDeps["look"]>>;

function deps(over: Partial<TransferDeps> = {}): TransferDeps {
  return {
    look: vi.fn(async () => LOOK),
    print: vi.fn(async () => new Uint8Array([1, 2, 3])),
    file: vi.fn(async () => "file-1"),
    stopBy: Date.now() + 60_000,
    ...over,
  };
}

const PROGRESS = { name: "Aarav Mehta", admission_no: "NG-0412", last_day: "2026-12-15", session: "2026-27", from: "2026-04-01", class_label: "3-A", attendance: {}, marks: [] };

describe("Rahat issues a leaving child's progress record and cover page on the clock", () => {
  it("on the evening of Aarav's last day, each due document is numbered, printed, filed and shown to his family", async () => {
    const { db, calls } = fakeDb({
      transfer_packages_due: () => ({ data: [{ school_id: "sch", student_id: "aarav", last_day: "2026-12-15", kind: "progress_record" }] }),
      transfer_progress_data: () => ({ data: PROGRESS }),
      transfer_issue_start: () => ({ data: [{ id: "iss-1", number: "NGPS/PR/2026-27/0001", issued_on: "2026-12-15" }] }),
    });
    const d = deps();
    const r = await runTransferClock(db, d);
    expect(r).toEqual({ issued: 1, failed: 0 });
    // It first asks for anything an earlier hour filed but could not show (#1160); here there is none.
    expect(calls.map((c) => c.fn)).toEqual([
      "transfer_issues_unshown",
      "transfer_packages_due",
      "transfer_progress_data",
      "transfer_issue_start",
      "finish_issue",
      "transfer_issue_shown",
    ]);
    expect(calls[3].args).toMatchObject({ p_school: "sch", p_student: "aarav", p_kind: "progress_record" });
    expect(String(calls[3].args.p_code_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[4].args).toEqual({ p_issue: "iss-1", p_file: "file-1" });
    expect(d.file).toHaveBeenCalledWith(expect.objectContaining({ schoolId: "sch", path: "sch/issued/iss-1.pdf" }));
    expect(transferOutcome(r)).toBe("ok");
  });

  it("a page that fails to print is counted as failed, nothing is shown, and the next hour tries again", async () => {
    const { db, calls } = fakeDb({
      transfer_packages_due: () => ({ data: [{ school_id: "sch", student_id: "aarav", last_day: "2026-12-15", kind: "transfer_cover" }] }),
      transfer_cover_data: () => ({ data: { ...PROGRESS, date_of_birth: null, apaar_id: null, pen: null, school: "NGPS", board: null, affiliation_no: null, udise_code: null, documents: [] } }),
      transfer_issue_start: () => ({ data: [{ id: "iss-2", number: "NGPS/TP/2026-27/0001", issued_on: "2026-12-15" }] }),
    });
    const r = await runTransferClock(db, deps({ print: vi.fn(async () => null) }));
    expect(r).toEqual({ issued: 0, failed: 1 });
    expect(calls.map((c) => c.fn)).not.toContain("transfer_issue_shown");
    expect(transferOutcome(r)).toBe("failed");
  });

  it("showing a filed progress record to Aarav's family is tried again at once when it fails, since it is no longer due next hour", async () => {
    let tries = 0;
    const { db, calls } = fakeDb({
      transfer_packages_due: () => ({ data: [{ school_id: "sch", student_id: "aarav", last_day: "2026-12-15", kind: "progress_record" }] }),
      transfer_progress_data: () => ({ data: PROGRESS }),
      transfer_issue_start: () => ({ data: [{ id: "iss-1", number: "NGPS/PR/2026-27/0001", issued_on: "2026-12-15" }] }),
      transfer_issue_shown: () => (++tries < 3 ? { error: { code: "08006", message: "connection lost" } } : {}),
    });
    expect(await runTransferClock(db, deps())).toEqual({ issued: 1, failed: 0 });
    expect(calls.filter((c) => c.fn === "transfer_issue_shown")).toHaveLength(3);
  });

  it("Aarav's progress record, filed an hour ago but never shown because all three tries failed, is shown to his family on the next hour without being printed again (#1160)", async () => {
    const { db, calls } = fakeDb({
      transfer_issues_unshown: () => ({ data: [{ issue_id: "iss-1" }] }),
      transfer_packages_due: () => ({ data: [] }),
    });
    const d = deps();
    expect(await runTransferClock(db, d)).toEqual({ issued: 0, failed: 0 });
    expect(calls.filter((c) => c.fn === "transfer_issue_shown").map((c) => c.args)).toEqual([{ p_issue: "iss-1" }]);
    expect(d.print).not.toHaveBeenCalled();
    expect(calls.map((c) => c.fn)).not.toContain("transfer_issue_start");
  });

  it("when showing it again fails too, the hour counts it as failed and the next hour tries again (#1160)", async () => {
    const { db } = fakeDb({
      transfer_issues_unshown: () => ({ data: [{ issue_id: "iss-1" }] }),
      transfer_issue_shown: () => ({ error: { code: "08006", message: "connection lost" } }),
      transfer_packages_due: () => ({ data: [] }),
    });
    const r = await runTransferClock(db, deps());
    expect(r).toEqual({ issued: 0, failed: 1 });
    expect(transferOutcome(r)).toBe("failed");
  });

  it("when the school's look cannot be read, no number is used up", async () => {
    const { db, calls } = fakeDb({
      transfer_packages_due: () => ({ data: [{ school_id: "sch", student_id: "aarav", last_day: "2026-12-15", kind: "progress_record" }] }),
      transfer_progress_data: () => ({ data: PROGRESS }),
    });
    const r = await runTransferClock(db, deps({ look: vi.fn(async () => { throw new Error("logo download failed"); }) }));
    expect(r).toEqual({ issued: 0, failed: 1 });
    expect(calls.map((c) => c.fn)).not.toContain("transfer_issue_start");
  });

  it("with more due than one run issues, the run takes a fair share at random, so one school's failing children cannot hold up the rest, and keeps a child's progress record before his cover page", () => {
    const due = Array.from({ length: 30 }, (_, i) => i);
    const first = batchOf(due, TRANSFER_PER_RUN, () => 0.5);
    expect(first).toHaveLength(TRANSFER_PER_RUN);
    let n = 0;
    const later = batchOf(due, TRANSFER_PER_RUN, () => ((n = (n * 7 + 3) % 31) / 31));
    expect(later).toHaveLength(TRANSFER_PER_RUN);
    expect(later.some((x) => x >= TRANSFER_PER_RUN)).toBe(true);
    expect([...later].sort((a, b) => a - b)).toEqual(later);
    expect(batchOf([1, 2, 3], TRANSFER_PER_RUN)).toEqual([1, 2, 3]);
  });

  it("when the list itself cannot be read, nothing is issued and the clock carries on", async () => {
    const { db } = fakeDb({ transfer_packages_due: () => ({ error: { code: "42501", message: "denied" } }) });
    const r = await runTransferClock(db, deps());
    expect(r).toEqual({ issued: 0, failed: 1 });
  });
});
