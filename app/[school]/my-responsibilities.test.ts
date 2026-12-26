// "Your responsibilities" on the staff home page (the owner, 26 October 2026):
// what the person holds today, in the owner's order, read from the same
// assignments School set-up shows. The page's own source is scanned for the
// rules the list depends on, because vitest in this repository has no DOM
// (see app/sign-up/page.test.ts).

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DutyItem, StaffWork, TeachingItem } from "./admin/staff/work-read";
import { homeCopy } from "./home-copy";
import { busLines, responsibilityLines, roleInSchool } from "./my-responsibilities";
import { termsFor } from "@/lib/terms";
import { ASK_ADMIN_WORDS, askAdminHref } from "@/lib/requests/ask-admin";

const here = path.dirname(fileURLToPath(import.meta.url));
const TODAY = "2026-10-26";
const words = homeCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).responsibilities;

const page = readFileSync(path.join(here, "page.tsx"), "utf8");

let n = 0;
function teaching(subject: string, sections: [string, number][], extra: Partial<TeachingItem> = {}): TeachingItem {
  n += 1;
  return {
    id: `t${n}`,
    groupId: `g${n}`,
    subject,
    sections: sections.map(([label]) => label).join(" and "),
    sectionList: sections.map(([label, place]) => ({ label, place })),
    groupName: null,
    closedOn: null,
    from: "2026-04-01",
    to: null,
    ...extra,
  };
}

function duty(code: string, label: string, where: string | null, extra: Partial<DutyItem> = {}): DutyItem {
  n += 1;
  return { id: `d${n}`, code, label, where, sectionId: null, groupClosedOn: null, studentGroupId: null, from: "2026-04-01", to: null, ...extra };
}

describe("the owner's example: Class teacher of 8-B who teaches Mathematics and runs the Robotics Club", () => {
  const work: StaffWork = {
    // Newest first, as the assignments are read: 8-B before the Classes below it.
    teaching: [
      teaching("Mathematics", [["8-B", 30]]),
      teaching("Mathematics", [["7-E", 24]]),
      teaching("Mathematics", [["6-A", 10]]),
      teaching("Mathematics", [["6-C", 12]]),
    ],
    duties: [
      duty("robotics_club", "In charge of the Robotics Club", null),
      duty("class_teacher", "Class teacher", "8-B", { sectionId: "s-8b" }),
    ],
  };
  const lines = responsibilityLines(work, words, new Map([["robotics_club", 40]]), TODAY);

  it("lists the Class teacher first, then the subject with its Sections, then the school's own responsibility", () => {
    expect(lines.map((l) => [l.what, l.where])).toEqual([
      ["Class teacher of 8-B", null],
      ["Subject teacher, Mathematics", "6-A, 6-C, 7-E and 8-B"],
      ["In charge of the Robotics Club", null],
    ]);
  });

  it("gives every line its own key", () => {
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
  });
});

describe("only what holds today is listed", () => {
  it("leaves out what ended yesterday and what starts tomorrow, and keeps what ends today", () => {
    const work: StaffWork = {
      teaching: [
        teaching("English", [["4-A", 1]], { to: "2026-10-25" }),
        teaching("Science", [["5-A", 2]], { from: "2026-10-27" }),
        teaching("Hindi", [["6-A", 3]], { to: TODAY }),
      ],
      duties: [
        duty("class_teacher", "Class teacher", "7-B", { from: "2025-04-01", to: "2026-03-31" }),
        duty("class_teacher", "Class teacher", "8-B", { from: "2026-04-01" }),
      ],
    };
    expect(responsibilityLines(work, words, new Map(), TODAY).map((l) => l.what)).toEqual([
      "Class teacher of 8-B",
      "Subject teacher, Hindi",
    ]);
  });

  it("leaves out a closed group, even when its assignment was given a later end date", () => {
    // Closing a group ends only its open assignments in the database, so this
    // one keeps its 31 October end after the group closed on 27 October.
    const work: StaffWork = {
      teaching: [
        teaching("Music", [["5-B", 2]], { closedOn: "2026-10-26", to: "2026-10-31" }),
        teaching("Art", [["5-B", 2]]),
      ],
      duties: [],
    };
    expect(responsibilityLines(work, words, new Map(), TODAY).map((l) => l.what)).toEqual(["Subject teacher, Art"]);
  });

  it("says nothing when the person holds nothing today", () => {
    expect(responsibilityLines({ teaching: [], duties: [] }, words, new Map(), TODAY)).toEqual([]);
  });
});

describe("subjects", () => {
  it("names a group of the school's own with its Sections, in the order of Classes, and a Section once", () => {
    const work: StaffWork = {
      teaching: [
        teaching("Physics", [["11-B", 41]]),
        teaching("Physics", [["11-A", 40], ["11-B", 41]], { groupName: "Physics practical, batch 2" }),
        teaching("Physics", [["11-B", 41]]),
        teaching("Physics", [["9-A", 20]]),
      ],
      duties: [],
    };
    expect(responsibilityLines(work, words, new Map(), TODAY)).toEqual([
      {
        key: "subject:Physics",
        what: "Subject teacher, Physics",
        where: "9-A, Physics practical, batch 2 (11-A and 11-B) and 11-B",
      },
    ]);
  });

  // #483: NextGen's groups were stored as "Mathematics practical, batch 1 (10-B)", and the card read "(10-B) (10-B)".
  it("names a group's Sections once when the group's own name already ends with them", () => {
    const work: StaffWork = {
      teaching: [
        teaching("Mathematics", [["10-B", 30]], { groupName: "Mathematics practical, batch 1 (10-B)" }),
        teaching("Biology", [["11-A", 40], ["11-B", 41]], { groupName: "Biology practical, batch 1 (11-B, 11-A)" }),
        teaching("Physics", [["11-A", 40], ["11-B", 41]], { groupName: "Physics practical (11-A)" }),
      ],
      duties: [],
    };
    expect(responsibilityLines(work, words, new Map(), TODAY).map((l) => l.where)).toEqual([
      "Biology practical, batch 1 (11-B, 11-A)",
      "Mathematics practical, batch 1 (10-B)",
      "Physics practical (11-A) (11-A and 11-B)",
    ]);
  });

  it("gives each subject its own line, in alphabetical order", () => {
    const work: StaffWork = {
      teaching: [teaching("Science", [["6-A", 1]]), teaching("English", [["6-A", 1]])],
      duties: [],
    };
    expect(responsibilityLines(work, words, new Map(), TODAY).map((l) => l.what)).toEqual([
      "Subject teacher, English",
      "Subject teacher, Science",
    ]);
  });
});

describe("other responsibilities", () => {
  it("follow the school's own order and say where they apply", () => {
    const work: StaffWork = {
      teaching: [],
      duties: [
        duty("head_of_department", "Head of department", "English"),
        duty("in_charge", "In charge of a part of the school", "Class I, Class II and Class III"),
      ],
    };
    const order = new Map([
      ["in_charge", 1],
      ["head_of_department", 5],
    ]);
    expect(responsibilityLines(work, words, order, TODAY).map((l) => [l.what, l.where])).toEqual([
      ["In charge of a part of the school", "Class I, Class II and Class III"],
      ["Head of department", "English"],
    ]);
  });
});

describe("in charge of a house, a club or a team", () => {
  it("Mrs Iyer's line for the Chess Club opens the club's page, and Head of department opens nothing", () => {
    const work: StaffWork = {
      teaching: [],
      duties: [duty("club_in_charge", "Club or activity in-charge", "Chess Club", { studentGroupId: "chess" }), duty("head_of_department", "Head of department", "English")],
    };
    const lines = responsibilityLines(work, words, new Map([["club_in_charge", 1], ["head_of_department", 2]]), TODAY);
    expect(lines.map((l) => [l.where, l.group])).toEqual([["Chess Club", "chess"], ["English", undefined]]);
    expect(page).toContain("href={`/${school}/clubs/${r.group}`}");
  });
});

describe("the person's role in the school comes first (#447)", () => {
  it("is their post title when the admin gave one, else their kind of account", () => {
    expect(roleInSchool({ designation: "Vice Principal", kind: "Principal" })).toBe("Vice Principal");
    expect(roleInSchool({ designation: null, kind: "Office" })).toBe("Office");
    expect(roleInSchool({ designation: " ", kind: "Counsellor" })).toBe("Counsellor");
    expect(roleInSchool({ designation: null, kind: null })).toBeNull();
    expect(roleInSchool(null)).toBeNull();
  });

  it("stands before everything else, so a Principal who teaches nothing still has a line", () => {
    expect(responsibilityLines({ teaching: [], duties: [] }, words, new Map(), TODAY, "Principal")).toEqual([
      { key: "role", what: "Principal", where: null },
    ]);
    const work: StaffWork = { teaching: [teaching("Mathematics", [["8-B", 30]])], duties: [duty("class_teacher", "Class teacher", "8-B")] };
    expect(responsibilityLines(work, words, new Map(), TODAY, "TGT").map((l) => l.what)).toEqual([
      "TGT",
      "Class teacher of 8-B",
      "Subject teacher, Mathematics",
    ]);
  });
});

describe("departments (docs/departments.md)", () => {
  it("come last, in the school's order of departments, as member or head, with the named jobs held beneath", () => {
    const work: StaffWork = { teaching: [teaching("Mathematics", [["8-B", 30]])], duties: [] };
    const lines = responsibilityLines(work, words, new Map(), TODAY, "TGT", [
      { id: "m-finance", department: "Finance", isHead: false, jobs: ["Payslips", "Fee desk"], order: 20 },
      { id: "m-office", department: "Office", isHead: true, jobs: [], order: 10 },
      { id: "m-sports", department: "Sports", isHead: true, jobs: [], order: 50 },
    ]);
    expect(lines.map((l) => [l.what, l.where])).toEqual([
      ["TGT", null],
      ["Subject teacher, Mathematics", "8-B"],
      ["Head of the Office", null],
      ["Finance department", "Fee desk and Payslips"],
      ["Head of the Sports department", null],
    ]);
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
    expect(responsibilityLines({ teaching: [], duties: [] }, words, new Map(), TODAY, null, [
      { id: "m-office", department: "Office", isHead: false, jobs: [], order: 10 },
    ])).toEqual([{ key: "department:m-office", what: "In the Office", where: null }]);
  });
});

describe("a teacher put on a bus (docs/transport.md, Driver and Marshal)", () => {
  it("sees which bus, as driver or marshal, and for which days, and the line opens Your bus, which is in no menu of hers", () => {
    const turn = { busId: "bus4", bus: "Bus 4", numberPlate: null, job: "marshal" as const, from: "2026-10-26", to: "2026-10-26" };
    expect(busLines([turn, { ...turn, busId: "bus7", bus: "Bus 7", job: "driver", from: "2026-10-28", to: null }], words, "dev-school")).toEqual([
      { key: "bus:bus4:marshal:2026-10-26", what: "Marshal of Bus 4", where: "26 October 2026", href: "/dev-school/your-bus" },
      { key: "bus:bus7:driver:2026-10-28", what: "Driver of Bus 7", where: "From 28 October 2026", href: "/dev-school/your-bus" },
    ]);
    expect(busLines([], words, "dev-school")).toEqual([]);
  });
});

describe("the home page", () => {
  it("reads the person's own work, as School set-up shows it, and nobody else's", () => {
    expect(page).toMatch(/readStaffWork\(supabase, schoolId, .*, actor\.staffId\);\n/);
    expect(page).toMatch(/responsibilityLines\(mine, words\.responsibilities/);
  });

  it("reads the role from the person's own staff record", () => {
    expect(page).toMatch(/\.select\("staff_designations\(name\), staff_kinds\(name\)"\)\s*\.eq\("id", actor\.staffId\)/);
    expect(page).toMatch(/today, role, places\);/);
  });

  it("reads the person's own places in departments that hold today, for the switched-on departments only", () => {
    expect(page).toMatch(/\.from\("department_members"\)[\s\S]{0,200}\.eq\("staff_id", actor\.staffId\)\s*\.lte\("valid_from", today\)/);
    expect(page).toMatch(/m\.departments\?\.is_on/);
  });

  it("always tells the person how to put right what is missing: asking the admin opens a message to them (requests, R9)", () => {
    expect(page).toMatch(/href=\{askAdminHref\(school\)\}/);
    expect(`${ASK_ADMIN_WORDS.home.before}${ASK_ADMIN_WORDS.home.link}${ASK_ADMIN_WORDS.home.after}`).toBe(
      "Something missing or wrong? Ask admin. The admin updates it in School set-up.",
    );
    expect(askAdminHref("dev-school")).toBe("/dev-school/messages/new?setup=1");
  });

  it("reads the buses the person is put on, and shows them after everything else they hold", () => {
    expect(page).toMatch(/busTurnsSoon\(\{ supabase, schoolId \}, today\)/);
    expect(page).toMatch(/\[\.\.\.holds, \.\.\.busLines\(busTurns, words\.responsibilities, school\)\]/);
    expect(page).toMatch(/r\.href \? \(\s*<a href=\{r\.href\}/);
  });
});
