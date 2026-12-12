import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LEAVE_COPY } from "./copy";

// The Leave page, "Waiting for you", the bell and "For your information" show
// the person's OWN leave and the leave of the people whose leave they approve
// today, nobody else's (docs/leave.md, "Who sees what"; the owner's follow-up
// A of 17 November 2026). The database's row rule lets the principal and the
// admin read the whole school's leave (staff_leaves_read), so a page that
// leaned on it alone would show them everyone's applications as theirs to
// decide and everyone's leave as their own. vitest here cannot render a page,
// so this reads the code: every read of staff_leaves in ./read.ts names this
// school and either the person's own staff row or the people
// staff_i_approve_leave() answers, and the pages read only through it.

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const read = (...p: string[]) => stripComments(readFileSync(path.join(...p), "utf8"));
const reads = read(here, "read.ts");
const screens = {
  "the Leave page": read(here, "page.tsx"),
  "Apply and Record": read(here, "ApplyForm.tsx"),
  "Your leave": read(here, "MyLeave.tsx"),
  "To decide": read(here, "ToDecide.tsx"),
  "Away at short notice": read(here, "EmergencyToDecide.tsx"),
  "the emergency items": read(here, "emergencies.ts"),
  "Approved leave": read(here, "ApprovedLeave.tsx"),
  "the waiting item": read(here, "waiting-item.ts"),
  "the news items": read(here, "info-items.ts"),
  "Waiting for you": read(root, "app", "[school]", "waiting.ts"),
  "For your information": read(root, "app", "[school]", "information.ts"),
  "My calendar": read(root, "app", "[school]", "calendar", "my-calendar-reads.ts"),
  "the home page's absences": read(root, "app", "[school]", "cover", "read.ts"),
  "the Rahat bar's leave tools": read(root, "lib", "agent", "tools", "leave.ts"),
  "the Rahat bar's calendar": read(root, "lib", "agent", "tools", "my-calendar.ts"),
  "the long-leave plan's reads": read(here, "plan-read.ts"),
  "the long-leave plan": read(here, "plan", "page.tsx"),
};
const actions = read(root, "app", "actions", "leave.ts");
const emergencyReads = read(here, "emergency-read.ts");

describe("the Leave page reads only the person's own leave and that of the people they approve", () => {
  it("every read of staff_leaves in read.ts is of this school and of her own row or the people she approves", () => {
    const chains = reads.split('.from("staff_leaves")').slice(1);
    // To decide, the approved leave theirs to end, her own leave, her own approved leave for My calendar, the news
    // (hers decided and ended, and theirs applied for and ended), her leave still to come for the Rahat bar, and the
    // long leaves of the people she approves.
    expect(chains.length).toBe(10);
    for (const chain of chains) {
      // The chain of the read, up to the statement's end.
      const query = chain.slice(0, chain.search(/[;\]]|\)\s*\?\?|\),\s*$/m) + 1 || undefined);
      expect(query).toMatch(/\.eq\("school_id", schoolId\)/);
      expect(query).toMatch(/\.eq\("staff_id", staffId\)|\.in\(\s*"staff_id",\s*(ids|approve\.map\(\(p\) => p\.id\))/);
    }
    // "ids" and "approve" are the people staff_i_approve_leave() answers, kept to this school.
    expect(reads).toMatch(/const ids = readData\(await supabase\.rpc\("staff_i_approve_leave"\)\)/);
    expect(reads).toMatch(/const approve = people \?\? \(await readPeopleIApprove\(supabase, schoolId, today\)\);/);
    expect(reads).toMatch(/const ids = people\.map\(\(p\) => p\.id\);/);
    // Her days left are her own.
    expect(reads).toMatch(/supabase\.rpc\("leave_balances", \{ p_school: schoolId, p_staff: staffId, p_day: today \}\)/);
    // Through the person's own client, never the service role.
    expect(reads).not.toMatch(/createAdminClient|service_role/);
  });

  it("same-day emergencies are read for the people she approves, or for herself, and their leave only through those", () => {
    const emergencies = emergencyReads.split('.from("leave_emergencies")').slice(1);
    // Every report of a day reported more than once, to decide, and the decisions on her own, made or corrected since (D-2).
    expect(emergencies.length).toBe(4);
    for (const chain of emergencies) {
      const query = chain.slice(0, chain.search(/;/) + 1);
      expect(query).toMatch(/\.eq\("school_id", schoolId\)/);
      expect(query).toMatch(/\.eq\("staff_id", staffId\)|\.in\(\s*"staff_id",\s*people\.map\(\(p\) => p\.id\)/);
    }
    // Their leave rows, by the emergencies just read and this school: the approver's, and her own, also by her own staff row.
    const leaves = emergencyReads.split('.from("staff_leaves")').slice(1);
    expect(leaves.length).toBe(2);
    const queries = leaves.map((chain) => chain.slice(0, chain.search(/\)\s*,\s*(?:supabase\.from|\]\))/) + 1));
    for (const query of queries) {
      expect(query).toMatch(/\.eq\("school_id", schoolId\)[\s\S]*\.in\(\s*"absence_id",\s*rows\.map\(\(r\) => r\.absence_id\)/);
    }
    expect(queries[1]).toMatch(/\.eq\("staff_id", staffId\)/);
    // "everyone" is what readPeopleIApprove() answered for the caller, with those who have left, whose emergencies are
    // still decided within 14 days of the emergency's own last day (#919); everything else on the page is of the people
    // still on the staff.
    expect(reads).toMatch(/readPeopleIApprove\(supabase, schoolId, today, \{ withLeavers: true \}\)/);
    expect(reads).toMatch(/const people = stillHere\(everyone, today\);/);
    expect(reads).toMatch(/emergencies: await readEmergenciesToDecide\(actor, today, everyone\)/);
    expect(screens["Waiting for you"]).toMatch(
      /readPeopleIApprove\(actor\.supabase, actor\.schoolId, today, \{ withLeavers: true \}\)\.then\(async \(everyone\) =>/,
    );
    expect(screens["Waiting for you"]).toMatch(/people: stillHere\(everyone, today\)/);
    // Which reports of a day still stand comes from the database, for the reports just read.
    expect(emergencyReads).toMatch(/supabase\.rpc\("leave_emergency_reports", \{ p_absences: \[\.\.\.new Set\(several\.flatMap\(\(s\) => s\.reports\.map\(\(r\) => r\.absence_id\)\)\)\] \}\)/);
    expect(emergencyReads).not.toMatch(/createAdminClient|service_role/);
  });

  for (const [name, src] of Object.entries(screens)) {
    it(`${name}: reads leave only through read.ts, as the signed-in member of staff`, () => {
      expect(src, name).not.toMatch(/\.from\(\s*["']staff_leaves["']\s*\)/);
      expect(src, name).not.toMatch(/createAdminClient|service_role/);
    });
  }

  it("the page names the person by their own session before reading anything", () => {
    expect(screens["the Leave page"]).toMatch(/const actor = await staffForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    expect(screens["the Leave page"]).toMatch(/await Promise\.all\(\[readLeavePage\(actor, today\), readLongLeavesIPlan\(actor, today\)\]\)/);
    // The plan finds the leave among the person's own long leaves before reading any timetable.
    expect(screens["the long-leave plan"]).toMatch(/const actor = await staffForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    expect(screens["the long-leave plan"]).toMatch(/await readLongLeavesIPlan\(actor, today\)/);
    expect(screens["the long-leave plan"]).toMatch(/if \(!leave\) \{/);
  });

  it("Apply's words outlast its card: they are said on the plan page's line, which stays once nothing is left to apply", () => {
    const apply = read(here, "plan", "ApplyPlan.tsx");
    expect(apply).toMatch(/applyLongLeavePlan\([^)]*\), \{\s*doneMessage: \(r\) => A\.done\(r\.applied\),\s*aloud: true,/);
    const page = screens["the long-leave plan"];
    expect(page).toMatch(/<CoverVoice>[\s\S]*<VoiceLine className="mt-6" \/>[\s\S]*<ApplyPlan[\s\S]*<\/CoverVoice>/);
  });

  it("she applies by her own staff row; only a named person is someone else's, and the database checks she approves them", () => {
    expect(actions).toMatch(/const \{ supabase, schoolId, staffId \} = g\.actor;/);
    expect(actions).toMatch(/p_staff: input\.staffId \?\? staffId,/);
    expect(actions).not.toMatch(/createAdminClient|service_role/);
  });
});

describe("Her own absence and leave stop at her last day (#1124)", () => {
  const home = read(root, "app", "[school]", "page.tsx");
  const absenceForm = read(root, "app", "[school]", "cover", "AbsenceForm.tsx");
  const ownRow = /\.from\("staff"\)\.select\("left_on"\)\.eq\("id", staffId\)\.eq\("school_id", schoolId\)/;

  it("the home page's Can't come is given her last day, read from her own staff row", () => {
    expect(screens["the home page's absences"]).toMatch(ownRow);
    expect(home).toMatch(/mode="self"[\s\S]*?leftOn=\{myAbsences\.leftOn\}[\s\S]*?\/>/);
    expect(absenceForm).toMatch(/: props\.leftOn\);/);
    // Its limits come from lib/leave/form-days.ts, the ones the database suite checks.
    expect(absenceForm).toMatch(/absenceFormDays\(today, leftOn\(staffId\), keepsLeave\)/);
    expect(absenceForm).toMatch(/max=\{days\(props\.mode === "self" \? teacher : ""\)\.fromMax\}/);
    expect(absenceForm).toMatch(/max=\{lastTo\(from \|\| today, teacher\)\}/);
  });

  it("the Leave page's Apply for leave is given her last day, read from her own staff row, and Record leave each person's", () => {
    expect(reads).toMatch(ownRow);
    expect(screens["the Leave page"]).toMatch(/<ApplyForm id="apply" mode="self"[^>]*leftOn=\{page\.myLeftOn\}/);
    expect(screens["Apply and Record"]).toMatch(/props\.people\.find\(\(p\) => p\.id === who\)\?\.leftOn \?\? null\) : props\.leftOn\)/);
    // Its limits, and the day it opens on, come from lib/leave/form-days.ts, the ones the database suite checks.
    expect(screens["Apply and Record"]).toMatch(/const ownLastDay = props\.mode === "self" \? props\.leftOn : null;/);
    expect(screens["Apply and Record"]).toMatch(/const opensOn = leaveFormDays\(props\.today, recording, ownLastDay\)\.opensOn;/);
    expect(screens["Apply and Record"]).toMatch(/leaveFormDays\(today, recording, lastDayOf\(who\)\)\.toMax\(day\)/);
    expect(screens["Apply and Record"]).toMatch(/max=\{days\.fromMax\}/);
    expect(screens["Apply and Record"]).toMatch(/max=\{lastTo\(from \|\| today, person\)\}/);
  });
});

describe("On her last day, Apply for leave does not tell her to apply for the rest from tomorrow (#1128)", () => {
  it("the emergency keeps \"An emergency that starts today lasts at most 31 days.\" and adds \"For longer, apply for the rest from tomorrow.\" only when her days go on past the 31", () => {
    const form = screens["Apply and Record"];
    expect(LEAVE_COPY.apply.todayLongest).toBe("An emergency that starts today lasts at most 31 days.");
    expect(LEAVE_COPY.apply.todayRest).toBe("For longer, apply for the rest from tomorrow.");
    expect(form).toMatch(/\{a\.todayWhole\} \{a\.todayLongest\}/);
    expect(form).toMatch(/\{emergencyCanRunLonger\(today, ownLastDay\) \? ` \$\{a\.todayRest\}` : null\}/);
    expect(form.match(/a\.todayRest/g)?.length).toBe(1);
  });
});

describe("a training she chose has kinds of leave to choose from (D-3, audit F-178)", () => {
  it("the Leave page and the home page's Apply build their kinds with leaveTypeChoices(), which marks those that use her paid days", () => {
    expect(reads).toMatch(/types: leaveTypeChoices\(types\),/);
    expect(reads).toMatch(/return leaveTypeChoices\(await schoolTypes\(supabase, schoolId\)\);/);
    expect(reads).not.toMatch(/\.map\(\(t\) => \(\{ id: t\.id, name: t\.name \}\)\)/);
  });
});

describe("Mrs Kapoor decides Mrs Sharma's training where the Leave page calls it (D-3, audit F-178)", () => {
  const decide = read(here, "ToDecide.tsx");
  const apply = read(here, "ApplyForm.tsx");

  it("Mrs Sharma's Training box sends her application as a training, and only her own", () => {
    expect(apply).toMatch(/const asTraining = !recording && training;/);
    expect(apply).toMatch(/\.\.\.\(asTraining \? \{ training: true \} : \{\}\)/);
    expect(apply).toMatch(/types\.filter\(\(t\) => recording \|\| !training \|\| t\.paidDays\)/);
  });

  it("a training carries Paid leave, approved as she applied, and Unpaid leave, approved as Leave without pay, in place of Approve", () => {
    expect(decide).toMatch(/decideLeave\(slug, item\.id, true, null\), \{ doneMessage: D\.approvedPaid\(item\.name\)/);
    expect(decide).toMatch(/decideLeave\(slug, item\.id, true, null, true\), \{ doneMessage: D\.approvedUnpaid\(item\.name\)/);
    expect(decide).toMatch(/\{over \|\| !item\.training \? null : \(/);
    expect(decide).toMatch(/\{over \|\| item\.training \? null : \(/);
  });
});
