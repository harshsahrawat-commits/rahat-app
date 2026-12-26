import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { PARENT_NOTICE_COPY } from "./parent-items";
import {
  audienceKinds,
  audienceLabel,
  checkNotice,
  isNoticeAudience,
  mayWriteToGroup,
  noticesCopy,
  peopleCount,
  reachesAChild,
  reachesParents,
  repliesCloseOn,
  sentInWords,
  targetsFor,
  type AudienceRow,
  type NoticeInput,
} from "./compose";

/**
 * Writing a notice, without the database: the order and words of the
 * audiences a person is offered, the checks a notice passes before it is
 * sent (the same limits send_notice() holds), and the words the pages say.
 * Who may write to whom, and who a notice reaches, is proven in the
 * tenant-isolation suite.
 */

const words = noticesCopy(DEFAULT_TERMS);
const TODAY = "2026-10-29";
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

const row = (audience: string, target: string | null, label: string, sort: number): AudienceRow => ({
  audience,
  target_id: target,
  label,
  sort_order: sort,
});

const base: NoticeInput = { audience: "school", targets: [], title: "School closed tomorrow", body: "", dueOn: "", leadDays: "", urgent: false };
const check = (patch: Partial<NoticeInput>) => checkNotice({ ...base, ...patch }, TODAY, words.errors);

describe("the audiences a person is offered", () => {
  it("puts parents first and staff after, each kind's choices in the school's order", () => {
    const kinds = audienceKinds(
      [
        row("staff", null, "All staff", 0),
        row("section", B, "8-B", 8),
        row("section", A, "8-A", 8),
        row("classes", B, "Class VIII", 8),
        row("classes", A, "Class III", 3),
        row("school", null, "Parents of the whole school", 0),
      ],
      true,
    );
    expect(kinds.map((k) => k.audience)).toEqual(["school", "classes", "section", "child", "staff"]);
    expect(kinds.find((k) => k.audience === "classes")?.options.map((o) => o.label)).toEqual(["Class III", "Class VIII"]);
    expect(kinds.find((k) => k.audience === "section")?.options.map((o) => o.label)).toEqual(["8-A", "8-B"]);
    expect(kinds.find((k) => k.audience === "school")?.options).toEqual([]);
  });

  it("offers one child's parents only when the person may find a child", () => {
    const rows = [row("group", A, "Mathematics, 8-B", 8)];
    expect(audienceKinds(rows, true).map((k) => k.audience)).toEqual(["group", "child"]);
    expect(audienceKinds(rows, false).map((k) => k.audience)).toEqual(["group"]);
    expect(audienceKinds([], false)).toEqual([]);
  });

  it("offers the families of a house, club or team after a teaching group's, the houses first", () => {
    const rows = [row("student_group", A, "Chess Club", 1), row("student_group", B, "Udaigiri", 0), row("group", A, "Mathematics, 8-B", 8)];
    const kinds = audienceKinds(rows, true);
    expect(kinds.map((k) => k.audience)).toEqual(["group", "student_group", "child"]);
    expect(kinds[1]!.options.map((o) => o.label)).toEqual(["Udaigiri", "Chess Club"]);
    expect(words.kinds.student_group).toBe("Parents of a house, club or team");
  });

  it("opens the form on the Chess Club from its own page only for someone who may write to it", () => {
    const sunita = audienceKinds([row("student_group", A, "Chess Club", 0)], false);
    expect(mayWriteToGroup(sunita, A)).toBe(true);
    expect(mayWriteToGroup(sunita, B)).toBe(false);
    // A teaching group of the same id is another audience.
    expect(mayWriteToGroup(audienceKinds([row("group", A, "Mathematics, 8-B", 8)], true), A)).toBe(false);
    expect(mayWriteToGroup([], A)).toBe(false);
  });

  it("says a child is within reach for whoever writes to a Section or a group, and for a teacher whose one group is out of reach while a child of it is not; never for the teacher in charge of a club alone, or for staff", () => {
    const reach = (...audiences: string[]) => reachesAChild(audiences.map((a) => row(a, A, a, 0)));
    for (const audience of ["school", "classes", "section", "group", "child"]) expect(reach("staff", audience), audience).toBe(true);
    expect(reach("student_group", "staff", "staff_subject")).toBe(false);
    expect(reach()).toBe(false);
  });

  it("knows which audiences reach parents, and how many choices each takes", () => {
    expect(["school", "classes", "section", "group", "student_group", "child"].every((a) => isNoticeAudience(a) && reachesParents(a))).toBe(true);
    expect(["staff", "staff_classes", "staff_subject", "staff_department"].some((a) => isNoticeAudience(a) && reachesParents(a))).toBe(false);
    expect(isNoticeAudience("everyone")).toBe(false);
    expect(targetsFor("school")).toBe("none");
    expect(targetsFor("staff_classes")).toBe("many");
    expect(targetsFor("child")).toBe("one");
    expect(targetsFor("student_group")).toBe("one");
    expect(targetsFor("staff_department")).toBe("one");
  });

  it("names the audience as the database does", () => {
    expect(audienceLabel("school", [])).toBe("Parents of the whole school");
    expect(audienceLabel("classes", ["Class III", "Class VIII"])).toBe("Parents of Class III, Class VIII");
    expect(audienceLabel("section", ["8-B"])).toBe("Parents of 8-B");
    expect(audienceLabel("student_group", ["Chess Club"])).toBe("Parents of Chess Club");
    expect(audienceLabel("child", ["Aarav Sharma"])).toBe("Aarav Sharma's parents");
    expect(audienceLabel("staff", [])).toBe("All staff");
    expect(audienceLabel("staff_classes", ["Class VI"])).toBe("Teachers of Class VI");
    expect(audienceLabel("staff_subject", ["English"])).toBe("English teachers");
    expect(audienceLabel("staff_department", ["Finance"])).toBe("Finance");
  });
});

describe("the checks before a notice is sent", () => {
  it("accepts a plain notice, cleaned", () => {
    expect(check({ title: "  School   closed  tomorrow ", body: "  Rain.  " })).toEqual({
      ok: true,
      notice: { audience: "school", targets: [], title: "School closed tomorrow", body: "Rain.", dueOn: null, leadDays: null, urgent: false, asksReply: false },
    });
    expect(check({ audience: "classes", targets: [A, B, A], dueOn: "2026-11-14", leadDays: "6", urgent: true })).toMatchObject({
      ok: true,
      notice: { targets: [A, B], dueOn: "2026-11-14", leadDays: 6, urgent: true },
    });
  });

  it("asks for a reply only from one child's parents", () => {
    expect(check({ audience: "child", targets: [A], asksReply: true })).toMatchObject({ ok: true, notice: { asksReply: true } });
    expect(check({ audience: "section", targets: [A], asksReply: true })).toEqual({
      ok: false,
      field: "audience",
      error: "Only a notice to one child's parents can ask for a reply.",
    });
  });

  it("asks for who it is for, with the right number of choices", () => {
    expect(check({ audience: "" })).toMatchObject({ ok: false, field: "audience" });
    expect(check({ audience: "everyone" })).toMatchObject({ ok: false, field: "audience" });
    expect(check({ audience: "section", targets: [] })).toMatchObject({ ok: false, field: "targets", error: "Choose the Section." });
    expect(check({ audience: "section", targets: [A, B] })).toMatchObject({ ok: false, field: "targets" });
    expect(check({ audience: "classes", targets: [] })).toMatchObject({ ok: false, field: "targets", error: "Choose at least one Class." });
    expect(check({ audience: "student_group", targets: [] })).toMatchObject({ ok: false, field: "targets", error: "Choose the house, club or team." });
    expect(check({ audience: "child", targets: [] })).toMatchObject({ ok: false, error: "Find the child whose parents it's for." });
    expect(check({ audience: "school", targets: [A] })).toMatchObject({ ok: false, field: "targets" });
    expect(check({ audience: "group", targets: ["not-an-id"] })).toMatchObject({ ok: false, field: "targets" });
  });

  it("holds the title, the text, the deadline and the days of work to send_notice()'s limits", () => {
    expect(check({ title: "   " })).toMatchObject({ ok: false, field: "title" });
    expect(check({ title: "x".repeat(121) })).toMatchObject({ ok: false, field: "title" });
    expect(check({ title: "x".repeat(120) })).toMatchObject({ ok: true });
    expect(check({ body: "x".repeat(5001) })).toMatchObject({ ok: false, field: "body" });
    expect(check({ dueOn: "2026-10-28" })).toMatchObject({ ok: false, field: "dueOn", error: "The deadline can't be before today." });
    expect(check({ dueOn: "2026-02-30" })).toMatchObject({ ok: false, field: "dueOn" });
    expect(check({ dueOn: TODAY })).toMatchObject({ ok: true });
    expect(check({ leadDays: "3" })).toMatchObject({ ok: false, field: "leadDays", error: "Set a deadline first." });
    for (const lead of ["0", "61", "2.5", "-1", "six"]) {
      expect(check({ dueOn: "2026-11-14", leadDays: lead }), lead).toMatchObject({ ok: false, field: "leadDays" });
    }
    expect(check({ dueOn: "2026-11-14", leadDays: "60" })).toMatchObject({ ok: true });
  });
});

describe("the words", () => {
  it("counts families and staff in plain words", () => {
    expect(peopleCount(1, true)).toBe("1 family");
    expect(peopleCount(1234, true)).toBe("1,234 families");
    expect(peopleCount(1, false)).toBe("1 member of staff");
    expect(peopleCount(12, false)).toBe("12 members of staff");
    expect(words.reach.reaches(34, true)).toBe("Reaches 34 families today.");
    expect(words.reach.offRahat(2)).toBe("2 of them have no parent on Rahat yet, so they won't see it until they sign in.");
    expect(words.page.done(30, 34)).toBe("30 of 34 done.");
  });

  it("says when a notice was sent in India's time, day first", () => {
    expect(sentInWords("2026-10-29T10:40:00Z")).toBe("29 October 2026 at 4:10 pm");
    expect(sentInWords("2026-10-29T19:00:00Z")).toBe("30 October 2026 at 12:30 am");
  });

  it("uses the school's own words for Class and Section", () => {
    const grades = noticesCopy(termsFor({ termForClass: "Grade", termForSection: "Division" }));
    expect(grades.kinds.classes).toBe("Parents of some Grades");
    expect(grades.kinds.section).toBe("Parents of a Division");
    expect(grades.errors.targets("classes")).toBe("Choose at least one Grade.");
  });
});

// Harsh, 5 December 2026 (audit F-284, follow-up card Q9, option a): a notice that needs action reads
// "Needs you" for whoever received it and "Needs them" for whoever sent it; the other two levels read
// the same for both. The received page (app/[school]/notices/[noticeId]/page.tsx) shows the word of
// `received.levels`, the sender's page and lists the word of `levels`.
describe("the word a notice's level reads as, for the person who got it and the person who sent it", () => {
  it("is 'Needs you' for Mr Dev, who must act on the marks notice Mrs Kapoor sent for Friday 11 December", () => {
    expect(words.received.levels.waiting).toBe("Needs you");
  });

  it("is 'Needs them' for Mrs Kapoor, who sent that notice, on the same notice", () => {
    expect(words.levels.waiting).toBe("Needs them");
  });

  it("is still 'Needs you' for Aarav's mother on a notice that asks her for a consent form", () => {
    expect(PARENT_NOTICE_COPY.page.levels.waiting).toBe("Needs you");
  });

  it("is 'For information' for both Mr Dev and Mrs Kapoor on a notice sent for information, and 'Urgent' for both on an urgent one", () => {
    expect(words.received.levels.information).toBe("For information");
    expect(words.levels.information).toBe("For information");
    expect(words.received.levels.urgent).toBe("Urgent");
    expect(words.levels.urgent).toBe("Urgent");
  });
});

describe("when replies close", () => {
  it("is seven days after sending in India, or the deadline when that is later", () => {
    expect(repliesCloseOn("2026-10-29T04:30:00Z", null)).toBe("2026-11-05");
    // 11 pm in India on 29 October is still the 29th there.
    expect(repliesCloseOn("2026-10-29T17:30:00Z", null)).toBe("2026-11-05");
    expect(repliesCloseOn("2026-10-29T19:00:00Z", null)).toBe("2026-11-06");
    expect(repliesCloseOn("2026-10-29T04:30:00Z", "2026-11-14")).toBe("2026-11-14");
    expect(repliesCloseOn("2026-10-29T04:30:00Z", "2026-10-31")).toBe("2026-11-05");
  });
});
