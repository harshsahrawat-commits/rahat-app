import { describe, expect, it } from "vitest";
import type { OfficeCertificateRequest } from "@/lib/documents/certificate-requests";
import type { RequestSummary } from "@/lib/requests/read";
import { familiesWritingToOffice, joiningPlaces, messagesShown, OFFICE_CERTIFICATES_SHOWN, OFFICE_MESSAGES_SHOWN, OFFICE_TODAY_WORDS as w, officeMessages, officeTodayLines } from "./office-today";

const SLUG = "nextgen";
const OFFICE = "11111111-1111-4111-8111-111111111111";
const FINANCE = "22222222-2222-4222-8222-222222222222";

let n = 0;
/** A message on the receiving side of a department, as Messages reads it for someone in it. */
function message(
  over: {
    askerKind?: "family" | "staff";
    kind?: "office" | "department";
    departmentId?: string;
    claimedBy?: string | null;
    state?: "open" | "closed";
    title?: string;
    askerName?: string;
    sentAt?: string;
  } = {},
): RequestSummary {
  n += 1;
  return {
    id: `r${n}`,
    schoolId: "s",
    kind: "question",
    title: over.title ?? "A question",
    state: over.state ?? "open",
    side: "recipient",
    askerKind: over.askerKind ?? "family",
    askerName: over.askerName ?? "Sunita Mehta",
    askerStaffId: null,
    askerStudentId: "kabir",
    recipient: {
      kind: over.kind ?? "office",
      staffId: null,
      studentId: null,
      name: "the office",
      label: null,
      departmentId: over.departmentId ?? OFFICE,
      claimedBy: over.claimedBy ?? null,
      handedAt: null,
      accepted: false,
      acceptedBy: null,
      firstReplyAt: null,
      reachedAt: "2026-12-02T02:00:00Z",
    },
    aboutStudentId: null,
    aboutSectionId: null,
    aboutOn: null,
    neededBy: null,
    closesBy: null,
    sentAt: over.sentAt ?? "2026-12-02T02:00:00Z",
    sentOn: "2026-12-02",
    lastMessageAt: "2026-12-02T02:00:00Z",
    lastMessageSide: "asker",
    expiresOn: "2026-12-16",
    closedAt: null,
    closedSide: null,
    declineReason: null,
    declineWords: null,
  } as RequestSummary;
}

describe("The office today, on the office's home page", () => {
  // Harsh, 5 December 2026 (audit F-170): nobody "takes" a message and no screen says "taken" or "not taken". Whoever
  // is handling one is named beside it; the ones nobody is handling stay in the list as still to do. This replaces the
  // line "4 families' messages not taken" of 2 December 2026.
  const gupta = "mrs-gupta";
  const names = new Map([["mrs-das", "Mrs Das"]]);
  const lines = (list: RequestSummary[], staff = gupta, known = names) =>
    officeTodayLines({ messages: officeMessages(familiesWritingToOffice(list, OFFICE), staff, known), moreMessages: 0, applications: null, certificates: [], joining: [] }, SLUG, "2026-12-10");

  it("On Thursday 10 December four families write to the office: Mrs Gupta's home box lists the four messages, one line each, and no line says taken or not taken", () => {
    const four = ["Fee receipt for Aarav", "Bus stop change", "Lost water bottle", "Sports day form"].map((title, i) =>
      message({ title, askerName: `Parent ${i + 1}`, sentAt: `2026-12-10T0${i + 1}:00:00Z` }),
    );
    // Not in the box: a colleague's message to the office, a family's to Finance (Rahat answered the parents' simple
    // questions itself, so those never became messages).
    const list = [...four, message({ askerKind: "staff" }), message({ kind: "department", departmentId: FINANCE })];
    const shown = lines(list);
    expect(shown.map((l) => l.href)).toEqual(four.map((r) => `/${SLUG}/messages/${r.id}`));
    expect(shown.map((l) => l.text)).toEqual(["Fee receipt for Aarav · From Parent 1", "Bus stop change · From Parent 2", "Lost water bottle · From Parent 3", "Sports day form · From Parent 4"]);
    for (const l of shown) expect(`${l.text} ${l.note ?? ""}`).not.toMatch(/taken/i);
    expect(shown.map((l) => l.note)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("Mrs Das is handling one: the box shows 'Mrs Das is handling it' beside that message, and 'You're handling it' beside Mrs Gupta's own", () => {
    const list = [message({ title: "Fee receipt" }), message({ title: "Bus stop change", claimedBy: "mrs-das" }), message({ title: "Lost bottle", claimedBy: gupta })];
    const byTitle = Object.fromEntries(lines(list).map((l) => [l.text.split(" · ")[0], l.note]));
    expect(byTitle).toEqual({ "Fee receipt": undefined, "Bus stop change": "Mrs Das is handling it", "Lost bottle": "You're handling it" });
    // A colleague whose name cannot be read is still said to be handling it.
    expect(lines([message({ claimedBy: "someone-new" })])[0]!.note).toBe("A colleague is handling it");
  });

  it("keeps the three nobody is handling in the list as still to do, ahead of the one Mrs Das is handling, the longest waiting first", () => {
    const list = [
      message({ title: "Handled by Mrs Das", claimedBy: "mrs-das", sentAt: "2026-12-10T01:00:00Z" }),
      message({ title: "Third", sentAt: "2026-12-10T04:00:00Z" }),
      message({ title: "First", sentAt: "2026-12-10T02:00:00Z" }),
      message({ title: "Second", sentAt: "2026-12-10T03:00:00Z" }),
    ];
    const shown = lines(list);
    expect(shown.map((l) => l.text.split(" · ")[0])).toEqual(["First", "Second", "Third", "Handled by Mrs Das"]);
    expect(shown.map((l) => l.note)).toEqual([undefined, undefined, undefined, "Mrs Das is handling it"]);
  });

  it("a closed message leaves the box", () => {
    const list = [message({ title: "Still open" }), message({ title: "Answered", state: "closed", claimedBy: "mrs-das" })];
    expect(lines(list).map((l) => l.text.split(" · ")[0])).toEqual(["Still open"]);
  });

  it("leaves the box with no message lines when no family has written, and the rest of the box unchanged", () => {
    expect(officeTodayLines({ messages: [], moreMessages: 0, applications: null, certificates: [], joining: [] }, SLUG, "2026-12-10")).toEqual([]);
  });

  it("counts the applications to decide for whoever admits children, opening the new applications", () => {
    const lines = officeTodayLines({ messages: [], moreMessages: 0, applications: 2, certificates: [], joining: [] }, SLUG, "2026-12-02");
    expect(lines).toEqual([{ text: "2 applications to decide", href: `/${SLUG}/admissions?status=submitted` }]);
    expect(officeTodayLines({ messages: [], moreMessages: 0, applications: 1, certificates: [], joining: [] }, SLUG, "2026-12-02")[0]!.text).toBe(
      "1 application to decide",
    );
  });

  it("names each child joining the school in the next week with the Section and the day, opening the child's record", () => {
    const lines = officeTodayLines(
      {
        messages: [],
        moreMessages: 0,
        applications: 0,
        certificates: [],
        joining: [
          { studentId: "riya", name: "Riya Sharma", sectionLabel: "5-A", firstDay: "2026-12-07" },
          { studentId: "aarav", name: "Aarav Mehta", sectionLabel: "4-A", firstDay: "2026-12-03" },
        ],
      },
      SLUG,
      "2026-12-02",
    );
    expect(lines).toEqual([
      { text: "Aarav Mehta joins 4-A tomorrow", href: `/${SLUG}/students/aarav` },
      { text: "Riya Sharma joins 5-A on Monday 7 December", href: `/${SLUG}/students/riya` },
    ]);
  });

  it("says plainly when nothing is waiting for the office", () => {
    expect(officeTodayLines({ messages: [], moreMessages: 0, applications: 0, certificates: [], joining: [] }, SLUG, "2026-12-02")).toEqual([]);
    expect(w.none).toBe("Nothing is waiting for the office right now.");
  });
});

describe("The office today, when many families have written at once", () => {
  // The box is a glance, never a long page: at the end of a term or when a fee reminder goes out, a hundred families
  // can write, and Mrs Gupta's home page keeps its other boxes in view. (Self-check of 8 December 2026, audit F-170.)
  const gupta = "mrs-gupta";
  const box = (list: RequestSummary[]) => {
    const { shown, more } = messagesShown(familiesWritingToOffice(list, OFFICE));
    const known = new Map([["mrs-das", "Mrs Das"]]);
    return officeTodayLines({ messages: officeMessages(shown, gupta, known), moreMessages: more, applications: null, certificates: [], joining: [] }, SLUG, "2026-12-10");
  };
  const families = (count: number, first: Partial<Parameters<typeof message>[0]> = {}) =>
    Array.from({ length: count }, (_, i) =>
      message({ title: `Question ${i + 1}`, askerName: `Parent ${i + 1}`, sentAt: `2026-12-10T${String(i + 1).padStart(2, "0")}:00:00Z`, ...(i === 0 ? first : {}) }),
    );

  it("on 10 December, when twelve families have written to the office, Mrs Gupta's box lists eight of them, the longest waiting that nobody is handling first, then one line 'and 4 more messages' opening Messages", () => {
    // Question 1 waited longest but Mrs Das is handling it, so the ones still to do come first and it is among the four left out.
    const lines = box(families(12, { claimedBy: "mrs-das" }));
    expect(OFFICE_MESSAGES_SHOWN).toBe(8);
    expect(lines).toHaveLength(9);
    expect(lines.slice(0, 8).map((l) => l.text.split(" · ")[0])).toEqual(["Question 2", "Question 3", "Question 4", "Question 5", "Question 6", "Question 7", "Question 8", "Question 9"]);
    expect(lines[8]).toEqual({ text: "and 4 more messages", href: `/${SLUG}/messages` });
  });

  it("when exactly eight families have written, the box lists all eight and has no 'and more' line", () => {
    const lines = box(families(8));
    expect(lines).toHaveLength(8);
    expect(lines.some((l) => /more message/.test(l.text))).toBe(false);
  });

  it("when nine families have written, the ninth is 'and 1 more message', not 'and 1 more messages'", () => {
    expect(box(families(9)).at(-1)).toEqual({ text: "and 1 more message", href: `/${SLUG}/messages` });
  });
});

describe("Which children join the school in the next week", () => {
  const admission = (id: string, section: string, from: string, status = "active") => ({ admission_id: id, section_id: section, valid_from: from, status });

  it("keeps a child's first place in the next seven days, and leaves out a move between Sections and a child already started", () => {
    const places = [
      { student_id: "riya", admission_id: "a1", section_id: "5a", valid_from: "2026-12-07" },
      { student_id: "rohan", admission_id: "a2", section_id: "6a", valid_from: "2026-12-07" },
      { student_id: "ira", admission_id: "a3", section_id: "4b", valid_from: "2026-12-02" },
      { student_id: "late", admission_id: "a4", section_id: "4b", valid_from: "2026-12-10" },
    ];
    const all = [
      admission("a1", "5a", "2026-12-07"),
      admission("a2", "6b", "2026-04-01", "section_changed"),
      admission("a2", "6a", "2026-12-07"),
      admission("a3", "4b", "2026-12-02"),
      admission("a4", "4b", "2026-12-10"),
    ];
    expect(joiningPlaces(places, all, "2026-12-02").map((p) => p.student_id)).toEqual(["riya"]);
  });
});

describe("The office today, with the certificates families asked for", () => {
  const asked = (over: Partial<OfficeCertificateRequest> = {}): OfficeCertificateRequest => ({
    id: "c1",
    studentId: "zoya",
    childName: "Zoya Khan",
    certificate: "Bonafide certificate",
    purpose: "her passport",
    askedByName: "Imran Khan",
    askedAt: "2026-12-04T05:00:00Z",
    documentId: null,
    documentState: "none",
    documentOpens: false,
    madeByName: null,
    takenBackAt: null,
    closedAt: null,
    closedByName: null,
    outcome: null,
    reply: null,
    ...over,
  });
  const lines = (certificates: OfficeCertificateRequest[], everyCertificate = false) =>
    officeTodayLines({ messages: [], moreMessages: 0, applications: 0, certificates, everyCertificate, joining: [] }, SLUG, "2026-12-07");

  it("on Monday 7 December names the bonafide certificate Mr Khan asked for on Friday for Zoya, opening it on her record", () => {
    expect(lines([asked()])).toEqual([{ text: "Bonafide certificate for Zoya Khan · Asked by Imran Khan", href: `/${SLUG}/students/zoya#certificate-requests` }]);
  });

  it("says who has started one", () => {
    expect(lines([asked({ documentState: "making", madeByName: "Mrs Das" })])[0]!.note).toBe("Mrs Das has started it");
    expect(lines([asked({ documentState: "making" })])[0]!.note).toBe("A colleague has started it");
  });

  it("lists eight, then says how many more wait and opens Waiting for you, which has them all", () => {
    const list = (count: number) => lines(Array.from({ length: count }, (_, i) => asked({ id: `c${i}` })));
    expect(OFFICE_CERTIFICATES_SHOWN).toBe(8);
    expect(list(8)).toHaveLength(8);
    expect(list(9)[8]).toEqual({ text: "and 1 more certificate", href: `/${SLUG}#waiting` });
    expect(list(10)[8]!.text).toBe("and 2 more certificates");
  });

  it("lists all ten for Anita, the admin in the Office beside Mrs Iyer, whose Waiting for you holds none of them (#1867)", () => {
    const all = lines(Array.from({ length: 10 }, (_, i) => asked({ id: `c${i}` })), true);
    expect(all.map((l) => l.text)).toEqual(Array(10).fill("Bonafide certificate for Zoya Khan · Asked by Imran Khan"));
  });
});
