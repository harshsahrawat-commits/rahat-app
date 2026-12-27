import { describe, expect, it } from "vitest";
import {
  CHILD_STAND_ORDER,
  LEAVING_LIST_WORDS,
  STAND_ORDER,
  andNames,
  cameBackWords,
  childStandLine,
  standLine,
  splitStands,
  standsHeading,
  waitingNowLine,
  type BackItem,
  type ChildStandItem,
  type StandItem,
} from "./leaving-stands";

describe("what stands on a person after their last day (#921)", () => {
  it("joins names as a sentence says them", () => {
    expect(andNames([])).toBe("");
    expect(andNames(["Asha"])).toBe("Asha");
    expect(andNames(["Asha", "Ravi"])).toBe("Asha and Ravi");
    expect(andNames(["Asha", "Ravi", "Meena"])).toBe("Asha, Ravi and Meena");
  });

  it("heads the list with how many things stand on them, in words up to ten", () => {
    expect(standsHeading("Arun Mehta", "2026-11-30", 1)).toBe("One thing stands on Arun Mehta after Monday, 30 November 2026");
    expect(standsHeading("Arun Mehta", "2026-11-30", 3)).toBe("Three things stand on Arun Mehta after Monday, 30 November 2026");
    expect(standsHeading("Arun Mehta", "2026-11-30", 12)).toBe("12 things stand on Arun Mehta after Monday, 30 November 2026");
  });

  it("orders every kind of item, each once", () => {
    const kinds: StandItem["kind"][] = ["substitution", "meeting", "leave", "request", "handling", "job", "head", "lesson", "classTeacher", "studentGroup", "bus", "signature", "notice", "book", "files"];
    expect([...STAND_ORDER].sort()).toEqual([...kinds].sort());
  });

  it("says who arranges another substitute, or that someone must be given Substitution in Charge", () => {
    const one = standLine({ kind: "substitution", on: "2026-12-02", lesson: "English for 3-A, Period 2", takers: ["Asha"] });
    expect(one.what).toBe("Substitution: English for 3-A, Period 2, Wednesday, 2 December 2026");
    expect(one.then).toBe("It needs another substitute: Asha arranges one.");
    expect(standLine({ kind: "substitution", on: "2026-12-02", lesson: "a lesson", takers: ["Asha", "Ravi"] }).then).toBe(
      "It needs another substitute: Asha and Ravi arrange one.",
    );
    expect(standLine({ kind: "substitution", on: "2026-12-02", lesson: "a lesson", takers: [] }).then).toContain("give someone Substitution in Charge");
  });

  it("says a meeting they organise is not held after their last day, weekly or once", () => {
    expect(standLine({ kind: "meeting", next: "2026-12-03", until: "2027-03-25", title: "Staff meeting" }).what).toBe(
      "Staff meeting, which they organise, next on Thursday, 3 December 2026, weekly until 25 March 2027",
    );
    const once = standLine({ kind: "meeting", next: "2026-12-03", until: null, title: "Parents' evening" });
    expect(once.what).toBe("Parents' evening, which they organise, on Thursday, 3 December 2026");
    expect(once.then).toBe("It is not held after their last day.");
  });

  it("says who decides a leave waiting on them, or that someone must be given Leave approver", () => {
    const leave = standLine({ kind: "leave", person: "Meena", from: "2026-12-07", to: "2026-12-09", takers: ["the principal"] });
    expect(leave.what).toBe("Meena's leave, 7 December 2026 to 9 December 2026, waits on them to decide");
    expect(leave.then).toBe("After their last day the principal decides it.");
    expect(standLine({ kind: "leave", person: "Meena", from: "2026-12-07", to: "2026-12-07", takers: [] }).what).toBe(
      "Meena's leave, 7 December 2026, waits on them to decide",
    );
    expect(standLine({ kind: "leave", person: "Meena", from: "2026-12-07", to: "2026-12-07", takers: [] }).then).toContain("give someone Leave approver");
  });

  it("says where a request to them, or one they handle, goes", () => {
    expect(standLine({ kind: "request", title: "Fee receipt", takers: ["Ravi"] })).toEqual({
      what: "“Fee receipt”, a request to them",
      then: "Rahat moves it to Ravi after their last day.",
    });
    expect(standLine({ kind: "request", title: "Fee receipt", takers: [] }).then).toBe("Rahat moves it to the office after their last day.");
    expect(standLine({ kind: "handling", title: "Bus pass", dept: "the office" })).toEqual({
      what: "“Bus pass”, which they are handling for the office",
      then: "It goes back to everyone in the office after their last day.",
    });
  });

  it("says a salary question they hold goes to Finance after their last day, where the clock will send it (#1561)", () => {
    expect(standLine({ kind: "request", title: "October 2026 salary not received", takers: [], dept: "Finance" }).then).toBe(
      "Rahat moves it to Finance after their last day.",
    );
  });

  it("says who holds a named job or heads a department after them, or what the admin can do", () => {
    expect(standLine({ kind: "job", title: "Salary questions", dept: "Finance", takers: ["Ravi"] }).then).toBe("Ravi holds it after them.");
    expect(standLine({ kind: "job", title: "Salary questions", dept: "Finance", takers: [] }).then).toContain("give it to someone on the Departments page");
    expect(standLine({ kind: "head", dept: "Finance", takers: ["Ravi", "Asha"] })).toEqual({
      what: "Head of Finance",
      then: "Ravi and Asha head it after them.",
    });
    expect(standLine({ kind: "head", dept: "Finance", takers: [] }).then).toBe("Finance has no head after their last day: name one on the Departments page.");
  });

  it("names the Chess Club a teacher is in charge of, and who is in charge of it after her, or that nobody is and where the admin adds someone", () => {
    expect(standLine({ kind: "studentGroup", name: "Chess Club", of: "club", takers: [] })).toEqual({
      what: "Chess Club, a club they are in charge of",
      then: "Nobody is in charge of it after their last day: add someone in Clubs, houses and teams, in School set-up.",
    });
    expect(standLine({ kind: "studentGroup", name: "Udaigiri", of: "house", takers: ["Vikram Rao"] })).toEqual({
      what: "Udaigiri, a house they are in charge of",
      then: "Vikram Rao is in charge of it after them.",
    });
    expect(standLine({ kind: "studentGroup", name: "Football", of: "team", takers: ["Asha", "Ravi"] }).then).toBe("Asha and Ravi are in charge of it after them.");
  });
});

describe("what a last day moved later or cleared gave back (#921)", () => {
  const item = (label: string, change: BackItem["change"], extra: Partial<BackItem> = {}): BackItem => ({ label, change, headStaysEnded: false, ...extra });

  it("says nothing when the save touched nothing", () => {
    expect(cameBackWords([])).toBeNull();
    expect(cameBackWords([item("English (3-A), 3-A", "ended")])).toBeNull();
  });

  it("names what came back, what stays ended as someone else holds it, and what was changed since", () => {
    expect(
      cameBackWords([
        item("English (3-A), 3-A", "back"),
        item("Class teacher, 3-A", "taken"),
        item("Leave approver", "partly_back"),
        item("Exam duty", "changed_since"),
      ]),
    ).toBe(
      "Given back: English (3-A), 3-A and Leave approver. Stays ended, as someone else holds it now: Class teacher, 3-A. Left as it was changed after their last day: Exam duty.",
    );
  });

  it("says an old department place stays ended when they were put back in the department by hand", () => {
    expect(cameBackWords([item("their place in Finance", "taken", { dept: "Finance" })])).toBe(
      "Their old place in Finance stays ended, as they were put back in Finance after their last day.",
    );
  });

  it("says why an old place in Finance stays ended when the rule on the Office, Finance, HR and IT refused it, not that they were put back in Finance", () => {
    const place = (over: Partial<BackItem>) => cameBackWords([item("their place in Finance", "taken", { dept: "Finance", ...over })]);
    expect(place({ keptOut: "teacher" })).toBe("Their old place in Finance stays ended, as a teacher can't be in the Office, Finance, HR or IT.");
    expect(place({ keptOut: "admin" })).toBe("Their old place in Finance stays ended, as the admin can't be in Finance, HR or IT.");
    expect(place({ inOther: "the Office" })).toBe(
      "Their old place in Finance stays ended, as they have a place in the Office and a person is in only one of the Office, Finance, HR and IT at a time.",
    );
  });

  it("says Mrs Sharma's charge of the Chess Club stays ended because the club has closed, not that someone else holds it, whether it was refused or the closing had ended it (#1791)", () => {
    const charge = (change: BackItem["change"]) => item("Club or activity in-charge, Chess Club", change, { groupClosed: true });
    const said = "Stays ended, as that house, club or team has closed: Club or activity in-charge, Chess Club.";
    expect(cameBackWords([charge("taken")])).toBe(said);
    expect(cameBackWords([charge("changed_since")])).toBe(said);
    expect(cameBackWords([charge("back")])).toBe("Given back: Club or activity in-charge, Chess Club.");
    expect(cameBackWords([item("Class teacher, 3-A", "taken"), charge("taken")])).toBe(
      `Stays ended, as someone else holds it now: Class teacher, 3-A. ${said}`,
    );
  });

  it("says a department place came back without the headship when someone else heads it now", () => {
    expect(cameBackWords([item("their place in Finance", "back", { headStaysEnded: true, dept: "Finance" })])).toBe(
      "Given back: their place in Finance. Their place in Finance came back without the headship, as someone else heads Finance now.",
    );
  });
});

describe("the list before Save (L7b)", () => {
  it("heads the list with the day being typed, and says when nothing stands", () => {
    expect(LEAVING_LIST_WORDS.staffHeading("2026-12-31", 3)).toBe("If Thursday, 31 December 2026 is their last day, three things stand on them after it:");
    expect(LEAVING_LIST_WORDS.staffHeading("2026-12-31", 0)).toBe("If Thursday, 31 December 2026 is their last day, nothing stands on them after it.");
    expect(LEAVING_LIST_WORDS.childHeading("Aarav", "2026-12-31", 1)).toBe("If Thursday, 31 December 2026 is Aarav's last day, one thing depends on them after it:");
  });

  it("says Mr Rao signs Aarav's TC in Mrs Sharma's place and whoever sent it is told", () => {
    expect(standLine({ kind: "signature", title: "Transfer certificate", takers: ["Arjun Rao"] })).toEqual({
      what: "“Transfer certificate”, waiting for their signature",
      then: "Arjun Rao signs it in their place after their last day, and whoever sent it is told.",
    });
  });

  it("says Mr Rao and the admin can remind about her notice to 3-A or withdraw it", () => {
    expect(standLine({ kind: "notice", title: "Trip money", due: "2027-01-04", takers: ["Arjun Rao"] })).toEqual({
      what: "“Trip money”, a notice of theirs still collecting answers until 4 January 2027",
      then: "After their last day Arjun Rao and the admin can remind about it or withdraw it.",
    });
    expect(standLine({ kind: "notice", title: "Trip money", due: "2027-01-04", takers: [] }).then).toBe("After their last day the admin can remind about it or withdraw it.");
  });

  it("says each working file goes with its part and one with no part to Mr Rao, and that her diary and chats never pass (F-068)", () => {
    // Before F-068 all her files passed to one colleague; Harsh approved files following their parts on 12 December 2026.
    const line = standLine({ kind: "files", count: 3, takers: ["Arjun Rao"] });
    expect(line.what).toBe("3 working files in their Workspace");
    expect(line.then).toBe(
      "The day after their last day Rahat sends each to whoever takes the part of their work it belongs to, and any with no part to Arjun Rao. Their diary and their chats with Rahat never pass.",
    );
    expect(standLine({ kind: "files", count: 1, takers: ["Arjun Rao"] }).then).toBe(
      "The day after their last day Rahat sends it to whoever takes the part of their work it belongs to, or to Arjun Rao if it has none. Their diary and their chats with Rahat never pass.",
    );
  });

  it("says who is 3-A's Class teacher after her, or that the admin must choose one", () => {
    expect(standLine({ kind: "classTeacher", section: "3-A", takers: ["Arjun Rao"] }).then).toBe("Arjun Rao is 3-A's Class teacher after them.");
    expect(standLine({ kind: "classTeacher", section: "3-A", takers: [] }).then).toContain("3-A has no Class teacher after their last day");
  });

  it("says a class handed over goes to its colleague, and one not handed over needs a substitute each time", () => {
    expect(standLine({ kind: "lesson", lesson: "English, 3-A", handedTo: "Arjun Rao", from: "2027-01-01", takers: [] }).then).toBe(
      "Handed over: Arjun Rao teaches it from Friday, 1 January 2027.",
    );
    const open = standLine({ kind: "lesson", lesson: "English, 3-A", handedTo: null, from: null, takers: ["Meena Iyer"] });
    expect(open.what).toBe("English, 3-A, which they teach, not handed over");
    expect(open.then).toContain("it needs a substitute each time it runs: Meena Iyer arranges them");
  });

  it("says from which day Bus 4 has no driver after Ramesh (driver), where to choose one, and who has it after that", () => {
    const bus = { kind: "bus", bus: "Bus 4", job: "driver", from: "2027-02-21", to: null, after: null } as const;
    expect(standLine(bus)).toEqual({
      what: "Driver of Bus 4",
      then: "Bus 4 has no driver from Sunday, 21 February 2027: choose one on the bus's page, under Transport.",
    });
    expect(standLine({ ...bus, to: "2027-02-28", after: "Suresh" }).then).toBe(
      "Bus 4 has no driver from Sunday, 21 February 2027 to Sunday, 28 February 2027: choose one on the bus's page, under Transport. After that Suresh is its driver.",
    );
    expect(standLine({ ...bus, to: "2027-02-21" }).then).toBe(
      "Bus 4 has no driver on Sunday, 21 February 2027: choose one on the bus's page, under Transport.",
    );
    expect(standLine({ ...bus, job: "marshal", to: "2027-02-28", after: "Lata" })).toEqual({
      what: "Marshal of Bus 4",
      then: "Bus 4 has no marshal from Sunday, 21 February 2027 to Sunday, 28 February 2027: choose one on the bus's page, under Transport. After that Lata is its marshal.",
    });
  });

  it("orders every kind of the child's list, each once, the test that refuses the save first", () => {
    const kinds: ChildStandItem["kind"][] = ["group", "studentGroup", "test", "book", "notice", "signing", "meeting", "request"];
    expect([...CHILD_STAND_ORDER].sort()).toEqual([...kinds].sort());
    expect(CHILD_STAND_ORDER[0]).toBe("test");
  });

  it("says a test after Aarav's last day with his mark refuses the day, and his club ends", () => {
    expect(childStandLine({ kind: "test", title: "Chess quiz", group: "Chess club", on: "2027-01-02" })).toEqual({
      what: "Chess quiz in Chess club, held Saturday, 2 January 2027, has a mark for them",
      then: "Rahat refuses this last day while the mark stands: choose a later day, or ask the teacher about the mark.",
    });
    expect(childStandLine({ kind: "group", group: "Chess club" }).then).toBe("Their place in it ends on their last day.");
    expect(childStandLine({ kind: "signing", title: "Transfer certificate" }).then).toBe("The signing carries on after their last day.");
  });

  it("names Aarav's house, club and team, each by what it is to him, and says his place in it ends on his last day", () => {
    const ends = "Their place in it ends on their last day.";
    expect(childStandLine({ kind: "studentGroup", name: "Nilgiri", of: "house" })).toEqual({ what: "Nilgiri, their house", then: ends });
    expect(childStandLine({ kind: "studentGroup", name: "Chess Club", of: "club" })).toEqual({ what: "Chess Club, their club", then: ends });
    expect(childStandLine({ kind: "studentGroup", name: "Football", of: "team" })).toEqual({ what: "Football, their team", then: ends });
  });

  it("marks Mr Rao, chosen before he stopped being on offer, without promising him Mrs Sharma's files, and says when he would still receive them", () => {
    expect(LEAVING_LIST_WORDS.filesEarlier("Vikram Rao")).toBe("Vikram Rao (chosen before; no longer on offer)");
    expect(LEAVING_LIST_WORDS.filesEarlierStays("Vikram Rao")).toContain("only if still at the school, signing in, the day after this person's last day");
  });

  it("check 8 of the library's plan: the list says The Blue Umbrella, copy 1041, is still out, for Aarav and for Mrs Sharma (teacher), and the last day can still be saved", () => {
    const book = { kind: "book", title: "The Blue Umbrella", number: "1041", due: "2027-01-18" } as const;
    for (const line of [childStandLine(book), standLine(book)]) {
      expect(line).toEqual({
        what: "“The Blue Umbrella”, library copy 1041, is still out, due back on Monday, 18 January 2027",
        then: "Nobody takes it over, so ask for it back. The last day can be saved all the same, and the book stays on the library's list until it comes back.",
      });
    }
  });

  it("tells the office that a test in Chess club it may not open yet holds Aarav's mark, without its name or day", () => {
    expect(childStandLine({ kind: "test", title: null, group: "Chess club", on: null }).what).toBe("A test in Chess club has a mark for them");
  });
});


// #988 item 1, the coordinator's choice (a), 16 December 2026: when the last day is more than a week away,
// what waits on the person today (leave to decide, requests to them, work they are handling) goes under its own line.
describe("a last day more than a week away puts what waits on them today under its own line (#988)", () => {
  const leave: StandItem = { kind: "leave", person: "Ravi Kumar", from: "2026-12-21", to: "2026-12-22", takers: ["Asha Rao"] };
  const request: StandItem = { kind: "request", title: "Bus pass", takers: ["Asha Rao"] };
  const handling: StandItem = { kind: "handling", title: "Lab order", dept: "Science" };
  const meeting: StandItem = { kind: "meeting", next: "2027-04-05", until: null, title: "Science meeting" };
  const classTeacher: StandItem = { kind: "classTeacher", section: "8-B", takers: ["Meena Iyer"] };
  const all = [handling, classTeacher, leave, meeting, request];

  it("Mr Arun's last day is 31 March and today is 16 December: Ravi's leave, the bus pass request and the lab order wait on him now", () => {
    const { after, now } = splitStands(all, "2027-03-31", "2026-12-16");
    expect(now.map((i) => i.kind)).toEqual(["leave", "request", "handling"]);
    expect(after.map((i) => i.kind)).toEqual(["meeting", "classTeacher"]);
  });

  it("a last day exactly a week away, or nearer, keeps everything in one list", () => {
    for (const leftOn of ["2026-12-23", "2026-12-16"]) {
      const { after, now } = splitStands(all, leftOn, "2026-12-16");
      expect(now).toEqual([]);
      expect(after.map((i) => i.kind)).toEqual(["meeting", "leave", "request", "handling", "classTeacher"]);
    }
  });

  it("a last day eight days away splits them", () => {
    expect(splitStands(all, "2026-12-24", "2026-12-16").now.map((i) => i.kind)).toEqual(["leave", "request", "handling"]);
  });

  it("the line names the person, or says them before Save", () => {
    expect(waitingNowLine("Arun Mehta")).toBe("Waiting on Arun Mehta now: they may settle these before they leave.");
    expect(LEAVING_LIST_WORDS.waitingNow).toBe("Waiting on them now: they may settle these before they leave.");
  });
});
