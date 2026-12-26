import { describe, expect, it } from "vitest";
import { REQUEST_LIMITS } from "./compose";
import {
  COVER_DAYS_AHEAD,
  COVER_WORDS,
  coverDayOk,
  coverHref,
  colleaguesToAsk,
  coverTitleFromWords,
  coverTitleOn,
  coverWhen,
  goesToRegisterOnAccept,
  offersCover,
  offersIllDoIt,
  opensRegister,
  registerHref,
  registerRequestActions,
  takesRegisterWhenAsked,
} from "./cover";
import type { RequestPerson } from "./read";

/**
 * Cover (R8): asking a colleague to take a Section's attendance. When the
 * register offers it, which days may be asked, where it leads, and its
 * words. That it closes once the register is taken is requests_upkeep()'s,
 * proven in the tenant-isolation suite; that only a colleague may receive it
 * is send_request()'s.
 */

const TODAY = "2026-11-10";

describe("when the register offers it", () => {
  it("is today's register with someone not marked yet", () => {
    expect(offersCover(TODAY, TODAY, ["P", null])).toBe(true);
    expect(offersCover(TODAY, TODAY, ["P", "A"])).toBe(false);
    expect(offersCover(TODAY, TODAY, [])).toBe(false);
    expect(offersCover("2026-11-09", TODAY, [null])).toBe(false);
    expect(offersCover(null, TODAY, [null])).toBe(false);
  });
});

describe("which day may be asked", () => {
  it("is today or a day in the next two weeks, never one gone", () => {
    expect(coverDayOk(TODAY, TODAY)).toBe(true);
    expect(coverDayOk("2026-11-24", TODAY)).toBe(true);
    expect(COVER_DAYS_AHEAD).toBe(14);
    expect(coverDayOk("2026-11-25", TODAY)).toBe(false);
    expect(coverDayOk("2026-11-09", TODAY)).toBe(false);
    expect(coverDayOk("2026-02-30", TODAY)).toBe(false);
    expect(coverDayOk(undefined, TODAY)).toBe(false);
    expect(coverDayOk(["2026-11-10"], TODAY)).toBe(false);
  });
});

describe("where it leads", () => {
  it("opens New message as a cover request, and the register on its day", () => {
    expect(coverHref("dev-school", "sec-1", TODAY)).toBe("/dev-school/messages/new?register=sec-1&day=2026-11-10");
    expect(registerHref("dev-school", "sec-1", TODAY, TODAY)).toBe("/dev-school/sections/sec-1/attendance");
    expect(registerHref("dev-school", "sec-1", "2026-11-12", TODAY)).toBe("/dev-school/sections/sec-1/attendance");
    expect(registerHref("dev-school", "sec-1", "2026-11-09", TODAY)).toBe("/dev-school/sections/sec-1/attendance?day=2026-11-09");
  });
});

describe("its words", () => {
  it("says today, or the day in full", () => {
    expect(coverWhen(TODAY, TODAY)).toBe("today");
    expect(COVER_WORDS.title("4-A", TODAY, TODAY)).toBe("Take 4-A's attendance today");
    expect(COVER_WORDS.body("4-A", "2026-11-12", TODAY)).toBe("Could you take 4-A's attendance on Thursday, 12 November 2026?");
    expect(COVER_WORDS.conversation.closesByRegister("4-A", TODAY, TODAY)).toBe("Rahat closes this by itself once 4-A's register for today is taken.");
  });

  it("keeps a title within the 120 characters a request allows", () => {
    expect(COVER_WORDS.title("Nursery-Sunflower", "2026-11-12", TODAY).length).toBeLessThanOrEqual(120);
  });
});

describe("whoever said I'll do it (#718, a teacher only from 8 December 2026)", () => {
  it("offers the register to someone who takes it anyway, and to whoever took the cover on, on its day only", () => {
    expect(opensRegister({ takesIt: true, accepted: false, teacher: true, day: "2026-11-12", today: TODAY })).toBe(true);
    expect(opensRegister({ takesIt: false, accepted: false, teacher: true, day: TODAY, today: TODAY })).toBe(false);
    expect(opensRegister({ takesIt: false, accepted: true, teacher: true, day: TODAY, today: TODAY })).toBe(true);
    expect(opensRegister({ takesIt: false, accepted: true, teacher: true, day: "2026-11-12", today: TODAY })).toBe(false);
  });

  it("goes on to the register after I'll do it only when it opens at once", () => {
    expect(goesToRegisterOnAccept({ takesIt: false, teacher: true, day: TODAY, today: TODAY })).toBe(true);
    expect(goesToRegisterOnAccept({ takesIt: false, teacher: true, day: "2026-11-12", today: TODAY })).toBe(false);
    expect(goesToRegisterOnAccept({ takesIt: true, teacher: true, day: "2026-11-12", today: TODAY })).toBe(true);
  });

  it("says so in plain words, with no exclamation mark", () => {
    expect(COVER_WORDS.openToday.asked("4-A")).toBe(
      "You said you'd take 4-A's attendance today, so this register is open to you until the end of the day.",
    );
    expect(COVER_WORDS.openToday.named("4-A")).toBe(
      "You were named to take 4-A's attendance today, so this register is open to you until the end of the day.",
    );
    expect(COVER_WORDS.openToday.first_lesson("4-A")).toBe(
      "Nobody has taken 4-A's attendance yet and you teach its first lesson today, so this register is open to you until the end of the day.",
    );
    expect(COVER_WORDS.conversation.opensOnTheDay("4-A", "2026-11-12", TODAY)).toBe("4-A's register opens to you on Thursday, 12 November 2026.");
    expect(COVER_WORDS.compose.toHint).not.toMatch(/!/);
  });
});

describe("teachers only, asked as well as named (Harsh, 8 December 2026)", () => {
  const person = (staffId: string, name: string): RequestPerson => ({
    kind: "staff",
    staffId,
    studentId: null,
    departmentId: null,
    name,
    label: null,
    via: "person",
    sortOrder: 4,
  });
  const arun = person("st-arun", "Mr Arun");
  const kapoorPrincipal = person("st-principal", "Mrs Kapoor");
  const kapoorOffice = person("st-office", "Mr Kapoor");
  const gupta = person("st-accounts", "Mrs Gupta");
  const rao = person("st-admin", "Mrs Rao");
  const sharma = person("st-sharma", "Mrs Sharma");
  const office: RequestPerson = { ...person("", "The office"), kind: "office", staffId: null, via: "office", sortOrder: 3 };

  it("Mrs Sharma's Ask a colleague to take it offers Mr Arun the teacher and Mrs Kapoor the principal, never Mr Kapoor of the office, Mrs Gupta in accounts, Mrs Rao the admin, the office or herself", () => {
    const teacherStaffIds = new Set(["st-arun", "st-principal", "st-sharma"]);
    const offered = colleaguesToAsk([office, sharma, kapoorOffice, arun, gupta, rao, kapoorPrincipal, arun], { meStaffId: "st-sharma", teacherStaffIds });
    expect(offered.map((p) => p.name)).toEqual(["Mr Arun", "Mrs Kapoor"]);
  });

  it("only the Teacher and Principal kinds of account take a register when asked, never the office, the counsellor, accounts or the admin", () => {
    expect(takesRegisterWhenAsked("teacher")).toBe(true);
    expect(takesRegisterWhenAsked("principal")).toBe(true);
    for (const role of ["office", "counselor", "custom", "admin", "parent", ""]) expect(takesRegisterWhenAsked(role), role).toBe(false);
  });

  it("Mr Kapoor of the office, who said I'll do it to Mrs Sharma's request for 3-A today, is neither offered its register nor sent on to it, nor told it opens to him on a later day", () => {
    expect(opensRegister({ takesIt: false, accepted: true, teacher: false, day: TODAY, today: TODAY })).toBe(false);
    expect(goesToRegisterOnAccept({ takesIt: false, teacher: false, day: TODAY, today: TODAY })).toBe(false);
    // The admin keeps every register anyway, so she is offered it whatever her kind of account.
    expect(opensRegister({ takesIt: true, accepted: false, teacher: false, day: TODAY, today: TODAY })).toBe(true);
  });

  it("Mr Kapoor of the office, whom a request to take 3-A's attendance reached anyway, is not offered I'll do it and is told why; Mr Arun the teacher and Mrs Rao the admin are offered it", () => {
    expect(offersIllDoIt({ takesIt: false, teacher: false })).toBe(false);
    expect(offersIllDoIt({ takesIt: false, teacher: true })).toBe(true);
    expect(offersIllDoIt({ takesIt: true, teacher: false })).toBe(true);
    expect(COVER_WORDS.conversation.notATeacher("3-A")).toBe(
      "Only a teacher can take 3-A's attendance, so its register won't open to you. Decline this, and whoever asked can ask a teacher.",
    );
  });

  it("tells Mrs Sharma in plain words that only a teacher can be asked", () => {
    expect(COVER_WORDS.compose.toHint).toBe("Only a teacher can be asked. Whoever you ask can take this register on that day once they press Accept.");
    expect(COVER_WORDS.teachersOnly).toBe("Only a teacher can take a register. Choose a teacher.");
  });
});

describe("what a request to take an attendance register offers its recipient (#1263; Harsh, 8 December 2026)", () => {
  const offered = { reply: true, accept: true, done: true, decline: true, withdraw: false };

  it("Mr Dev (teacher; Maths, Class 6), moved to the office's kind of account after Mrs Sharma asked him to take 3-A's attendance, is offered only Reply and Decline, so he cannot press Done and close it as if 3-A's register were taken", () => {
    const actions = registerRequestActions(offered, { takesIt: false, teacher: false });
    expect(actions).toEqual({ reply: true, accept: false, done: false, decline: true, withdraw: false });
  });

  it("Mr Arun (teacher; Maths, Class 9), whom Mrs Sharma asks instead, is offered Accept, Done and Decline, nothing taken away", () => {
    expect(registerRequestActions(offered, { takesIt: false, teacher: true })).toEqual(offered);
  });

  it("Mrs Rao (admin), who takes every register anyway, is offered everything even though her kind of account is not a teacher's", () => {
    expect(registerRequestActions(offered, { takesIt: true, teacher: false })).toEqual(offered);
  });

  it("the button that takes the request on reads Accept, in one word", () => {
    expect(COVER_WORDS.conversation.accept).toBe("Accept");
  });

  it("the words that tell Mrs Sharma what her colleague will press say Accept, not I'll do it", () => {
    expect(COVER_WORDS.compose.intro("3-A", TODAY, TODAY)).toContain("Accept opens the register");
    expect(COVER_WORDS.compose.toHint).toContain("once they press Accept");
  });
});

describe("a substitution request's title once its day has passed (#753)", () => {
  // Mrs Rao (teacher; Class teacher of 4-A) asked Mr Khan on 9 November to take 4-A's attendance that day.
  const asked = { title: "Take 4-A's attendance today", closesBy: "register" as const, aboutOn: "2026-11-09", sentOn: "2026-11-09" };

  it("reads yesterday's request by its day: Take 4-A's attendance on Monday, 9 November 2026", () => {
    expect(coverTitleOn(asked, TODAY)).toBe("Take 4-A's attendance on Monday, 9 November 2026");
  });

  it("keeps today on the day itself", () => {
    expect(coverTitleOn(asked, "2026-11-09")).toBe("Take 4-A's attendance today");
  });

  it("leaves a request for a later day as it was sent, which already names its day", () => {
    const later = { ...asked, title: "Take 4-A's attendance on Thursday, 12 November 2026", aboutOn: "2026-11-12" };
    expect(coverTitleOn(later, TODAY)).toBe(later.title);
    expect(coverTitleOn(later, "2026-11-13")).toBe(later.title);
  });

  it("keeps a long title within a message title's 120 characters, its day whole, so Rahat's bar can still put a reply to it on a card", () => {
    const long = { ...asked, title: `${"Take 4-A's attendance, please, ".repeat(3)}and note the two children who came late from the bus today`.slice(-REQUEST_LIMITS.title) };
    expect(long.title.length).toBe(REQUEST_LIMITS.title);
    const read = coverTitleOn(long, TODAY);
    expect(read.length).toBeLessThanOrEqual(REQUEST_LIMITS.title);
    expect(read.endsWith("… on Monday, 9 November 2026")).toBe(true);
  });

  it("leaves alone a message that does not close by the attendance register, even if it says today", () => {
    expect(coverTitleOn({ ...asked, title: "Bring the sports kit today", closesBy: null }, TODAY)).toBe("Bring the sports kit today");
  });

  it("keeps the today Mrs Rao wrote on 9 November into a request for Thursday 12 November, which meant the day she sent it", () => {
    const later = { ...asked, title: "4-A attendance on Thursday, please confirm today", aboutOn: "2026-11-12", sentOn: "2026-11-09" };
    expect(coverTitleOn(later, "2026-11-13")).toBe(later.title);
  });

  it("never cuts an emoji in two when it shortens a long title: the emoji at the cut is left out whole", () => {
    const lead = "Take 4-A's attendance, please, ".repeat(3).slice(0, 91);
    const long = { ...asked, title: `${lead}🙏 thanks today` };
    const read = coverTitleOn(long, TODAY);
    expect(read).toBe(`${lead.trimEnd()}… on Monday, 9 November 2026`);
    expect(read.length).toBeLessThanOrEqual(REQUEST_LIMITS.title);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(read)).toBe(false);
  });
});

describe("a substitution request's title on the admin's list of what stands on a leaver, which has only its words and its day (#753)", () => {
  it("reads Take 4-A's attendance today by its day, Monday 9 November, from 10 November", () => {
    expect(coverTitleFromWords("Take 4-A's attendance today", "2026-11-09", TODAY)).toBe("Take 4-A's attendance on Monday, 9 November 2026");
    expect(coverTitleFromWords("Take Nursery-Sunflower's attendance today", "2026-11-09", TODAY)).toBe("Take Nursery-Sunflower's attendance on Monday, 9 November 2026");
  });

  it("keeps today on the day itself, and keeps a request for a later day as sent", () => {
    expect(coverTitleFromWords("Take 4-A's attendance today", "2026-11-09", "2026-11-09")).toBe("Take 4-A's attendance today");
    expect(coverTitleFromWords("Take 4-A's attendance on Thursday, 12 November 2026", "2026-11-12", "2026-11-13")).toBe("Take 4-A's attendance on Thursday, 12 November 2026");
  });

  it("leaves alone any other words that end in today, which may mean the day they were sent", () => {
    expect(coverTitleFromWords("Bring the sports kit today", "2026-11-09", TODAY)).toBe("Bring the sports kit today");
    expect(coverTitleFromWords("Please take 4-A's attendance today", "2026-11-12", "2026-11-13")).toBe("Please take 4-A's attendance today");
  });
});
