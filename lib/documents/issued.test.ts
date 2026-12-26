import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { replaceableOf } from "./corrections";
import { readCorrecting, readIssuesOf, readIssueStart, readStandingRelievingLetter } from "./issued";

/**
 * What a Workspace document's page reads of its issued copies, with Supabase
 * mocked: each copy says which printed correction replaced it, wherever that
 * was issued from; what a new issue can replace; and the copy "Correct it"
 * names, only while it can still be replaced. Who may read each issue is
 * row-level security's answer, proven in the tenant-isolation suite.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const ME = id(2);
const DOC = id(3);
const CHILD = id(4);

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(100 + n),
  kind: "certificate",
  number: `DPS/CT/2026-27/000${n}`,
  title: "Bonafide certificate",
  issued_on: "2026-11-03",
  issued_by: ME,
  student_id: CHILD,
  printed_at: "2026-11-03T06:00:00Z",
  family_visible_from: null,
  ...extra,
});

const db = (responses: MockResponses) =>
  createMockSupabase({ user: { id: ME }, responses: { "staff.select": { data: [] }, "students.select": { data: [{ id: CHILD, full_name: "Aarav Test" }] }, ...responses } });

describe("readIssuesOf", () => {
  it("says which printed correction replaced each copy, and what a new issue can still replace", async () => {
    // The first read is this document's copies; the second, the printed corrections naming them.
    let reads = 0;
    const supabase = db({
      "issued_documents.select": () => {
        reads += 1;
        return reads === 1
          ? { data: [row(2, { family_visible_from: "2026-11-03T07:00:00Z" }), row(1), row(3, { printed_at: null })] }
          : { data: [{ number: "DPS/CT/2026-27/0002", replaces_id: id(101) }] };
      },
    });
    const issues = await readIssuesOf(supabase as never, { schoolId: SCHOOL, documentId: DOC, userId: ME });
    expect(issues.map((x) => [x.number, x.replacedBy])).toEqual([
      ["DPS/CT/2026-27/0002", null],
      ["DPS/CT/2026-27/0001", "DPS/CT/2026-27/0002"],
      ["DPS/CT/2026-27/0003", null],
    ]);
    expect(supabase.callsFor("issued_documents")).toContainEqual(expect.objectContaining({ method: "in", args: ["replaces_id", [id(102), id(101), id(103)]] }));
    // Only a printed copy no correction replaced: not the replaced one, not the unprinted one.
    expect(replaceableOf(issues)).toEqual([
      { id: id(102), number: "DPS/CT/2026-27/0002", kind: "certificate", studentId: CHILD, issuedOn: "2026-11-03", shownToFamily: true },
    ]);
  });
});

describe("readIssuesOf, for an issue sent for signing (the signing tail's S2b)", () => {
  it("says where its signing stands and how many have signed", async () => {
    let reads = 0;
    const supabase = db({
      "issued_documents.select": () => {
        reads += 1;
        return reads === 1 ? { data: [row(3, { printed_at: null }), row(1)] } : { data: [] };
      },
      "document_signings.select": { data: [{ id: id(900), issue_id: id(103), completed_at: null, withdrawn_at: null }] },
      "document_signers.select": { data: [{ id: id(901), signing_id: id(900) }, { id: id(902), signing_id: id(900) }, { id: id(903), signing_id: id(900) }] },
      "document_signatures.select": { data: [{ signer_id: id(901) }] },
    });
    const issues = await readIssuesOf(supabase as never, { schoolId: SCHOOL, documentId: DOC, userId: ME });
    expect(issues.map((x) => [x.number, x.printed, x.signing])).toEqual([
      ["DPS/CT/2026-27/0003", false, { id: id(900), status: "waiting", signed: 1, of: 3 }],
      ["DPS/CT/2026-27/0001", true, null],
    ]);
  });
});

describe("readCorrecting", () => {
  const ask = (responses: MockResponses) => readCorrecting(db(responses) as never, { schoolId: SCHOOL, issueId: id(101) });

  it("names the copy while it is printed and no printed correction replaced it", async () => {
    let reads = 0;
    const answer = await ask({
      "issued_documents.select": () => {
        reads += 1;
        return reads === 1 ? { data: { ...row(1), pdf_file_id: id(9) } } : { data: [] };
      },
    });
    expect(answer).toEqual({ id: id(101), number: "DPS/CT/2026-27/0001", kind: "certificate", studentId: CHILD, issuedOn: "2026-11-03", shownToFamily: false });
  });

  it("names nothing for a copy replaced already, one not printed, or one the person can't read", async () => {
    let a = 0;
    expect(
      await ask({
        "issued_documents.select": () => {
          a += 1;
          return a === 1 ? { data: { ...row(1), pdf_file_id: id(9) } } : { data: [{ id: id(102) }] };
        },
      }),
    ).toBeNull();
    let b = 0;
    expect(
      await ask({
        "issued_documents.select": () => {
          b += 1;
          return b === 1 ? { data: { ...row(1), pdf_file_id: null } } : { data: [] };
        },
      }),
    ).toBeNull();
    expect(await ask({ "issued_documents.select": { data: null } })).toBeNull();
  });
});

describe("the relieving letter that stands about Mr Khan, which a second letter's Issue replaces (audit F-062)", () => {
  const KHAN = id(50);
  const letter = (n: number, extra: Record<string, unknown> = {}) => ({
    ...row(n, { kind: "letter", student_id: null, title: "Relieving letter", number: `DPS/LT/2026-27/000${n}` }),
    source_document_id: id(60 + n),
    ...extra,
  });
  /** The page's read: its printed letters about him, then which of them a printed correction replaced. */
  const ask = (printed: unknown[], replaced: unknown[], documentId = DOC) => {
    let reads = 0;
    return readStandingRelievingLetter(
      db({
        "issued_documents.select": () => {
          reads += 1;
          return reads === 1 ? { data: printed } : { data: replaced };
        },
      }) as never,
      { schoolId: SCHOOL, staffId: KHAN, documentId },
    );
  };

  it("names the printed letter about him that no printed correction replaced, whoever issued it", async () => {
    expect(await ask([letter(2), letter(1)], [{ replaces_id: id(101) }])).toEqual({
      id: id(102),
      number: "DPS/LT/2026-27/0002",
      kind: "letter",
      studentId: null,
      issuedOn: "2026-11-03",
      shownToFamily: false,
    });
  });

  it("names nothing when none is printed, every one is replaced, or the one that stands was issued from this very letter, whose own copies its Issue offers already", async () => {
    expect(await ask([], [])).toBeNull();
    expect(await ask([letter(1)], [{ replaces_id: id(101) }])).toBeNull();
    expect(await ask([letter(1)], [], id(61))).toBeNull();
  });

  it("asks only for printed letters about him, of this school, and then which of those a printed correction replaced", async () => {
    let reads = 0;
    const mock = db({
      "issued_documents.select": () => {
        reads += 1;
        return reads === 1 ? { data: [letter(1)] } : { data: [] };
      },
    });
    await readStandingRelievingLetter(mock as never, { schoolId: SCHOOL, staffId: KHAN, documentId: DOC });
    const asked = mock.callsFor("issued_documents").map((c) => [c.method, ...c.args]);
    expect(asked).toEqual(
      expect.arrayContaining([
        ["eq", "school_id", SCHOOL],
        ["eq", "staff_id", KHAN],
        ["eq", "kind", "letter"],
        ["not", "pdf_file_id", "is", null],
        ["in", "replaces_id", [id(101)]],
      ]),
    );
  });

  it("its first read asks for printed letters itself, so a letter still with Mrs Kapoor (principal) for signing is never offered as the one to correct (part 46's third review of #1573)", async () => {
    let reads = 0;
    let first: { method: string; args: unknown[] }[] = [];
    await readStandingRelievingLetter(
      db({
        "issued_documents.select": (chain: { method: string; args: unknown[] }[]) => {
          reads += 1;
          if (reads === 1) first = [...chain];
          return reads === 1 ? { data: [letter(1)] } : { data: [] };
        },
      }) as never,
      { schoolId: SCHOOL, staffId: KHAN, documentId: DOC },
    );
    expect(first.map((c) => [c.method, ...c.args])).toEqual(
      expect.arrayContaining([
        ["eq", "staff_id", KHAN],
        ["eq", "kind", "letter"],
        ["not", "pdf_file_id", "is", null],
      ]),
    );
  });
});

describe("what the Issue panel starts from for Mr Khan's relieving letter (L11b)", () => {
  const KHAN = id(50);
  const relieving = (isAdmin: boolean) =>
    createMockSupabase({
      user: { id: ME },
      responses: {
        "rpc.documents_may_issue_kind": { data: isAdmin, error: null },
        "rpc.documents_kinds_i_issue": { data: ["certificate", "letter", "circular", "form", "other"], error: null },
        "staff.select": { data: { id: KHAN, full_name: "Imran Khan", email: null }, error: null },
      },
    });

  it("check 2: a letter about Mr Khan, which whoever holds 'Issue relieving letters' may issue (by default the admin)", async () => {
    const db = relieving(true);
    expect(await readIssueStart(db as never, { schoolId: SCHOOL, layoutId: null, studentId: null, staffId: KHAN })).toEqual({
      mayIssue: true,
      kinds: ["letter"],
      kind: "letter",
      layoutName: null,
      child: null,
      staff: { id: KHAN, name: "Imran Khan" },
    });
    // Who may issue a letter about a member of staff is whoever holds "Issue relieving letters" (start_issue(),
    // 20261221230000), so the panel asks for that tick, not which kinds may be issued for children.
    expect(db.callsFor("rpc.documents_may_issue_kind")[0]!.args[0]).toEqual({ s: SCHOOL, p_student: null, p_kind: "letter", p_about_staff: true });
    expect(db.calls.some((c) => c.table === "rpc.documents_kinds_i_issue")).toBe(false);
  });

  it("the principal, who may issue the school's other documents, is not offered Issue for Mr Khan's relieving letter", async () => {
    const db = relieving(false);
    expect((await readIssueStart(db as never, { schoolId: SCHOOL, layoutId: null, studentId: null, staffId: KHAN })).mayIssue).toBe(false);
  });

  it("a document about nobody starts as before, about no member of staff", async () => {
    const db = relieving(false);
    const start = await readIssueStart(db as never, { schoolId: SCHOOL, layoutId: null, studentId: null, staffId: null });
    expect(start).toEqual({ mayIssue: true, kinds: ["certificate", "letter", "circular", "form", "other"], kind: null, layoutName: null, child: null, staff: null });
  });

  it("check 4: Mr Verma (office), given only 'Issue certificates', is offered Issue as a certificate and nothing else; someone who may issue no kind is not offered Issue", async () => {
    const only = (kinds: string[]) =>
      createMockSupabase({ user: { id: ME }, responses: { "rpc.documents_kinds_i_issue": { data: kinds, error: null } } });
    const verma = await readIssueStart(only(["certificate"]) as never, { schoolId: SCHOOL, layoutId: null, studentId: null, staffId: null });
    expect(verma).toMatchObject({ mayIssue: true, kinds: ["certificate"] });
    const nobody = await readIssueStart(only([]) as never, { schoolId: SCHOOL, layoutId: null, studentId: null, staffId: null });
    expect(nobody).toMatchObject({ mayIssue: false, kinds: [] });
  });
});
