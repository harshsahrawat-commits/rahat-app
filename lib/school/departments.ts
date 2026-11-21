/**
 * The work departments every school starts with (the owner, 20 November 2026;
 * docs/groundwork-plan.md, section 2). A department is a team the admin sets
 * up: Finance, the Office, Medical. A school renames, adds or switches off
 * any of them; these are only where it starts. Every one starts switched off
 * except the Office, which is on from the school's first admin and is never
 * switched off.
 *
 * The database seeds the same list into every school
 * (seed_default_departments in
 * supabase/migrations/20261120220000_departments.sql); a test keeps the two
 * equal. Rahat's own keys are how its routing finds a department whatever the
 * school calls it: a salary question goes to the department keyed "finance",
 * and inside it to whoever holds the job keyed "payslips".
 *
 * Subject departments (the Science department) are not on this list and have
 * no rows: they are whoever teaches the subject today
 * (subject_department_staff in the same migration).
 *
 * Pure: no Supabase, no React.
 */

/** A department Rahat ships: its fixed key, the name it starts with, and what it is for. */
export type PresetDepartment = {
  /** departments.built_in_key: fixed, so a renamed department is still recognised. */
  key: string;
  name: string;
  /** One line the admin reads beside the name. */
  purpose: string;
  /** departments.sort_order: the order the list starts in. */
  sortOrder: number;
};

export const PRESET_DEPARTMENTS: readonly PresetDepartment[] = [
  { key: "office", name: "Office", purpose: "Admissions, certificates and families' questions", sortOrder: 10 },
  { key: "finance", name: "Finance", purpose: "Fees, salaries and payslips", sortOrder: 20 },
  { key: "hr", name: "HR", purpose: "Staff records, joining and leaving", sortOrder: 30 },
  { key: "medical", name: "Medical", purpose: "The sick room and children's health", sortOrder: 40 },
  { key: "sports", name: "Sports", purpose: "Games, sports days and teams", sortOrder: 50 },
  {
    key: "exam_cell",
    name: "Exam cell",
    purpose: "The exam timetable, invigilation, question papers and result sheets",
    sortOrder: 60,
  },
  { key: "transport", name: "Transport", purpose: "Buses, routes and drivers", sortOrder: 70 },
  { key: "library", name: "Library", purpose: "Books and the reading room", sortOrder: 80 },
  { key: "it", name: "IT", purpose: "Computers, the network and sign-ins", sortOrder: 90 },
];

/** The one department that is on from a school's first admin and is never switched off. */
export const OFFICE_KEY = "office";

/** A named job inside a department that Rahat ships: work Rahat can send to whoever holds it. */
export type PresetDepartmentJob = {
  /** The department's built-in key. */
  department: string;
  /** department_jobs.built_in_key. */
  key: string;
  name: string;
};

export const PRESET_DEPARTMENT_JOBS: readonly PresetDepartmentJob[] = [
  { department: "finance", key: "payslips", name: "Payslips" },
];
