import { describe, expect, it } from "vitest";
import type { WaitingItem } from "@/lib/waiting/items";
import { isLateWork, LATE_COMPOSE_WORDS, LATE_ITEM_WORDS, LATE_WORK_WORDS, lateAskPeople, lateAskRoute, lateWorkLine, withLateWork, type LateWorkRow } from "./late";
import type { RequestRecipient } from "./read";

const to = (kind: RequestRecipient["kind"]) => ({ kind }) as RequestRecipient;
const work = { askerKind: "staff" as const, neededBy: "2026-11-30", closesBy: null, recipient: to("staff"), lastMessageSide: "asker" as const };
const family = { askerKind: "family" as const, neededBy: null, closesBy: null, recipient: to("office"), lastMessageSide: "asker" as const };

describe("isLateWork", () => {
  it("is work a member of staff asked of a person, a department or the office, with a needed-by day, answered or not", () => {
    expect(isLateWork(work)).toBe(true);
    expect(isLateWork({ ...work, recipient: to("department") })).toBe(true);
    expect(isLateWork({ ...work, recipient: to("office") })).toBe(true);
    expect(isLateWork({ ...work, lastMessageSide: "recipient" })).toBe(true);
  });

  it("is a family's message to the office or a department until someone answers it", () => {
    expect(isLateWork(family)).toBe(true);
    expect(isLateWork({ ...family, recipient: to("department") })).toBe(true);
    expect(isLateWork({ ...family, lastMessageSide: "recipient" })).toBe(false);
  });

  it("is not a request with no needed-by day, a substitution request, a family's message to a member of staff, or one to a family", () => {
    expect(isLateWork({ ...work, neededBy: null })).toBe(false);
    expect(isLateWork({ ...work, closesBy: "register" })).toBe(false);
    expect(isLateWork({ ...family, recipient: to("staff") })).toBe(false);
    expect(isLateWork({ ...work, recipient: to("family") })).toBe(false);
    expect(isLateWork({ ...work, recipient: null })).toBe(false);
  });
});

describe("lateWorkLine", () => {
  it("says how long Rahat keeps each kind open, and nothing for the rest", () => {
    expect(lateWorkLine(work)).toBe(LATE_WORK_WORDS.staysOpen);
    expect(lateWorkLine(family)).toBe(LATE_WORK_WORDS.staysOpenTillAnswered);
    expect(lateWorkLine({ ...family, lastMessageSide: "recipient" })).toBeNull();
  });
});

describe("withLateWork", () => {
  const row = (o: Partial<LateWorkRow> = {}): LateWorkRow => ({
    request_id: "r1",
    reached_as: "principal",
    reached_at: "2026-11-26T03:00:00Z",
    kind: "question",
    title: "Payslip question",
    asker_kind: "staff",
    asker_name: "Mrs Sharma",
    holder_staff_id: "s-arun",
    holder_name: "Mr Arun",
    department_name: "Finance",
    needed_by: "2026-11-23",
    late_from: "2026-11-23",
    school_days_late: 3,
    opens: false,
    about_pay: false,
    department_id: "d-finance",
    holder_looks_after_salaries: true,
    ...o,
  });
  const conversation = (id: string) =>
    ({ key: `request:${id}`, what: "Mrs Sharma asked: Payslip question", detail: "For Finance · You're handling it", dueOn: null, arrivedOn: "2026-11-20", arrived: "Asked", urgent: false, href: `/s/messages/${id}`, action: "Reply" }) as WaitingItem;

  it("gives the principal one item, with who asked, how late and with whom, and 'Ask' in place of opening it", () => {
    const { items, conversations } = withLateWork("s", [row()], []);
    expect(conversations).toEqual([]);
    expect(items).toEqual([
      {
        key: "late:r1",
        what: "Late: Payslip question",
        detail: "From Mrs Sharma · 3 school days late · With Mr Arun (Finance)",
        dueOn: "2026-11-23",
        arrivedOn: "2026-11-26",
        arrived: null,
        urgent: false,
        href: "/s/messages/new?late=r1",
        action: "Ask Mr Arun",
      },
    ]);
  });

  it("opens the conversation for whoever may, and names a department nobody in which has taken it", () => {
    const [item] = withLateWork("s", [row({ reached_as: "head", holder_staff_id: null, holder_name: null, opens: true })], []).items;
    expect(item).toMatchObject({ detail: "From Mrs Sharma · 3 school days late · With Finance, nobody handling it yet", href: "/s/messages/r1", action: "Open" });
    const [office] = withLateWork("s", [row({ holder_staff_id: null, holder_name: null, department_name: "The office", needed_by: null, asker_kind: "family", asker_name: "Parent of Ravi" })], []).items;
    expect(office).toMatchObject({ detail: "From Parent of Ravi · 3 school days late · With the office, nobody handling it yet", action: "Ask the office", dueOn: null, arrived: "Reached you" });
  });

  it("puts the lateness on a conversation already waiting for the person instead of a second item", () => {
    const { items, conversations } = withLateWork("s", [row({ reached_as: "holder", school_days_late: 1, opens: true })], [conversation("r1"), conversation("r2")]);
    expect(items).toEqual([]);
    expect(conversations.map((c) => c.detail)).toEqual(["1 school day late · For Finance · You're handling it", "For Finance · You're handling it"]);
  });

  it("never names the holder to the holder, and names the office in lower case mid-line", () => {
    const [mine] = withLateWork("s", [row({ reached_as: "holder", school_days_late: 1, opens: true })], []).items;
    expect(mine).toMatchObject({ detail: "From Mrs Sharma · 1 school day late", action: "Open" });
    const [office] = withLateWork("s", [row({ department_name: "The office", holder_name: "Mrs Rao" })], []).items;
    expect(office.detail).toBe("From Mrs Sharma · 3 school days late · With Mrs Rao (the office)");
  });

  it("asks a department in words that say its people read it, and starts a sentence with a capital", () => {
    expect(LATE_COMPOSE_WORDS.intro("Bus pass", "2 school days late", "department")).toContain("everyone who handles the department's messages");
    expect(LATE_COMPOSE_WORDS.intro("Bus pass", "2 school days late", "person")).toContain("only you and they read it");
    expect(LATE_COMPOSE_WORDS.gone("the office")).toBe("The office can't be written to on Rahat now.");
  });

  it("the principal's Ask about Mrs Sharma's late salary question nobody in Finance has taken goes to Finance as a salary question, read only by those who look after salaries (audit F-034 b and F-129)", () => {
    const salary = row({ about_pay: true, holder_staff_id: null, holder_name: null });
    expect(lateAskRoute(salary)).toEqual({ to: "salaries", toJob: "payslips" });
    expect(LATE_COMPOSE_WORDS.intro("October 2026 salary not received", "3 school days late", "salaries")).toContain(
      "only those in the department who look after salaries",
    );
  });

  it("the principal's Ask goes to Mr Arun alone once he has taken the salary question, as a salary question for the Payslips job, so if he leaves only those who look after salaries read it; other late work goes to its holder, or to the whole department nobody in which has taken it (audit F-129; the second sensitive review of #1540)", () => {
    // Was { to: "person", toJob: null }: the Ask to Mr Arun was not marked as a salary question, so once he left and
    // it moved to the office, everyone there read it (the second sensitive review of #1540, lib/requests/late.ts).
    expect(lateAskRoute(row({ about_pay: true }))).toEqual({ to: "person", toJob: "payslips" });
    expect(lateAskRoute(row())).toEqual({ to: "person", toJob: null });
    expect(lateAskRoute(row({ holder_staff_id: null, holder_name: null }))).toEqual({ to: "department", toJob: null });
  });

  it("once Mr Arun no longer looks after salaries, the principal's Ask about the late salary question he still holds offers nobody and says why, since Rahat never sends him a salary question then (audit F-129)", () => {
    const arun = { kind: "staff" as const, staffId: "s-arun", studentId: null, departmentId: null, name: "Mr Arun", label: null, via: "colleague", sortOrder: 3 };
    const noLonger = row({ about_pay: true, holder_looks_after_salaries: false });
    expect(lateAskPeople(noLonger, [arun], [])).toEqual([]);
    expect(LATE_COMPOSE_WORDS.noSalaries("Mr Arun")).toBe("Mr Arun no longer looks after salaries, so this can't be asked of them on Rahat.");
    // Other late work he holds is asked of him as before.
    expect(lateAskPeople(row({ holder_looks_after_salaries: false }), [arun], [])).toEqual([arun]);
  });

  it("the principal's Ask about a late salary question waiting in the office, Finance switched off, offers the office for its salary readers only, never the whole office (audit F-129)", () => {
    const office = { kind: "office" as const, staffId: null, studentId: null, departmentId: null, name: "The office", label: "Admissions, fees", via: "office", sortOrder: 1 };
    const arun = { kind: "staff" as const, staffId: "s-arun", studentId: null, departmentId: null, name: "Mr Arun", label: null, via: "colleague", sortOrder: 3 };
    const finance = { kind: "department" as const, staffId: null, studentId: null, departmentId: "d-finance", name: "Finance", label: null, via: "department", sortOrder: 2 };
    const inOffice = row({ about_pay: true, holder_staff_id: null, holder_name: null, department_name: "The office", department_id: "d-office" });
    // Sent as a department, the office's own id, so the form can name the Payslips job (lateAskRoute()).
    expect(lateAskPeople(inOffice, [office, arun], [finance])).toEqual([{ ...office, kind: "department", departmentId: "d-office" }]);
    // Other late work in the office goes to the office as before.
    const plain = row({ holder_staff_id: null, holder_name: null, department_name: "The office", department_id: "d-office" });
    expect(lateAskPeople(plain, [office, arun], [finance])).toEqual([office]);
    // A department by its id, and a person who has it.
    expect(lateAskPeople(row({ about_pay: true, holder_staff_id: null, holder_name: null }), [office, arun], [finance])).toEqual([finance]);
    expect(lateAskPeople(row({ about_pay: true }), [office, arun], [finance])).toEqual([arun]);
    // Somewhere the form can no longer write to: nobody, so the page says so.
    expect(lateAskPeople(row({ holder_staff_id: null, holder_name: null, department_id: "d-gone" }), [office, arun], [finance])).toEqual([]);
  });

  it("keeps the asking title within a title's length", () => {
    expect(LATE_ITEM_WORDS.askTitle("Payslip")).toBe("About: Payslip");
    const long = LATE_ITEM_WORDS.askTitle("x".repeat(200));
    expect(long.length).toBe(120);
    expect(long.endsWith("…")).toBe(true);
  });
});
