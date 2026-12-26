/**
 * The admin's School set-up changes for the school's staff and its post
 * titles (the Rahat bar, pull request 13, part 1's last piece;
 * docs/staff-kinds.md; docs/school-architecture.md, parts 7 and 10). Each is
 * carried out by the Staff page's own action once the admin presses Approve
 * (./setup-staff-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap.
 * - A person added with a sign-in gets their sign-in and a welcome email the
 *   moment the admin approves: an email cannot be taken back, so the card
 *   has no Undo. A person whose kind of account has no sign-in (a driver on
 *   record) is removed again by Undo, unless they were given work since.
 * - A person's details changed are changed back, unless changed again since.
 * - Signing a person out of every device, and removing a person, cannot be
 *   undone from the card.
 * - A post title added is removed again, unless someone holds it since; one
 *   renamed is renamed back; one no longer used is used again, and back.
 *   A removal cannot be undone from the card.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { leavingEnds } from "@/lib/school/still-running";
import { FIELD_LIMITS } from "@/lib/text-input";
import { REMOVAL_LINE } from "./setup";
import type { ChangeField, ChangeSpec } from "./spec";

export const ADD_STAFF_TOOL = "add_staff_member";
export const EDIT_STAFF_TOOL = "edit_staff_member";
export const SIGN_OUT_TOOL = "sign_out_everywhere";
export const REMOVE_STAFF_TOOL = "remove_staff_member";
export const ADD_TITLE_TOOL = "add_post_title";
export const RENAME_TITLE_TOOL = "rename_post_title";
export const STOP_TITLE_TOOL = "stop_post_title";
export const RESTORE_TITLE_TOOL = "restore_post_title";
export const REMOVE_TITLE_TOOL = "remove_post_title";

const Id = z.guid();
const Day = z.iso.date();
const Name = (max: number) => z.string().trim().min(1).max(max);
const PersonName = Name(FIELD_LIMITS.fullName);
const KindName = Name(40);
const TitleName = Name(FIELD_LIMITS.designationName);

// ── A person ───────────────────────────────────────────────────────────────

export const StaffAdd = z
  .object({
    name: PersonName,
    /** Their sign-in's email; none for a kind of account with no sign-in. */
    email: z.string().trim().min(3).max(254).nullable(),
    kindId: Id,
    kind: KindName,
    noSignIn: z.boolean(),
    /** A driver or a marshal: the sign-in opens their own bus only, and may come later. */
    ownBus: z.boolean().optional(),
    designationId: Id.nullable(),
    designation: TitleName.nullable(),
    joinedOn: Day.nullable(),
  })
  .refine((s) => s.noSignIn === (s.email === null), { message: "an email only with a sign-in" })
  .refine((s) => (s.designationId === null) === (s.designation === null), { message: "a title with its name" });
export type StaffAdd = z.infer<typeof StaffAdd>;

/** The welcome a person with a sign-in is sent: said before the tap, since an email can't be taken back. */
export const WELCOME_LINE =
  "Rahat creates their sign-in and emails them a welcome; they sign in with a six-digit code. An email can't be taken back: if it was a mistake, remove them in School set-up.";

const titleWords = (t: string | null) => t ?? "none";

export const addStaffChange: ChangeSpec<StaffAdd> = {
  tool: ADD_STAFF_TOOL,
  title: "Add a member of staff",
  schema: StaffAdd,
  lines: (s) => [
    s.email ? `${s.name}, ${s.email}` : s.name,
    `Kind of account: ${s.kind}. Post title: ${titleWords(s.designation)}.`,
    ...(s.joinedOn ? [`Joined on ${formatDate(s.joinedOn)}`] : []),
    s.noSignIn
      ? s.ownBus
        ? "Nothing is emailed yet: they can sign in once you add their email on their page."
        : `${s.kind} has no sign-in, so nothing is emailed: they are on record only.`
      : WELCOME_LINE,
    ...(s.ownBus && !s.noSignIn ? ["Their sign-in opens their own bus only."] : []),
  ],
  fields: (s) => [
    { key: "name", label: "Name", kind: "text" },
    ...(s.noSignIn ? [] : [{ key: "email", label: "Email", kind: "text" as const, hint: "Where their six-digit sign-in code is sent." }]),
    { key: "joinedOn", label: "Joined on", kind: "date", optional: true },
  ],
};

const Details = {
  name: PersonName,
  kindId: Id,
  kind: KindName,
  designationId: Id.nullable(),
  designation: TitleName.nullable(),
  joinedOn: Day.nullable(),
  leftOn: Day.nullable(),
};
const DetailsObject = z.object(Details);
export type StaffDetails = z.infer<typeof DetailsObject>;

export const StaffEdit = z
  .object({ staffId: Id, before: DetailsObject, ...Details })
  .refine((s) => !s.joinedOn || !s.leftOn || s.joinedOn <= s.leftOn, { message: "left on or after joining" })
  .refine((s) => (Object.keys(Details) as (keyof StaffDetails)[]).some((k) => s[k] !== s.before[k]), { message: "a change" });
export type StaffEdit = z.infer<typeof StaffEdit>;

/** What a last day set, or moved earlier, does besides (#323); moving the day later, clearing it or the bar's Undo gives it back (#921). */
export const LEAVING_ENDS_LINE = "Their teaching, their responsibilities, Class teacher included, and their places in departments end on that day.";

/** A last day moved later or cleared gives back what it ended, up to the new day (#921). */
export const LEAVING_KEPT_LINE = "What their last day ended comes back, up to the new day, unless it was changed since or someone else holds it now.";

const dayWords = (d: string | null) => (d ? formatDate(d) : "none");

/** What a change to a person changes, a line each, with how it was. */
export function staffChanges(s: StaffDetails & { before: StaffDetails }): string[] {
  const out: string[] = [];
  if (s.name !== s.before.name) out.push(`Name: ${s.name} (it was ${s.before.name})`);
  if (s.kindId !== s.before.kindId) out.push(`Kind of account: ${s.kind} (it was ${s.before.kind}). What they can do in Rahat changes with it.`);
  if (s.designationId !== s.before.designationId) out.push(`Post title: ${titleWords(s.designation)} (it was ${titleWords(s.before.designation)})`);
  if (s.joinedOn !== s.before.joinedOn) out.push(`Joined on: ${dayWords(s.joinedOn)} (it was ${dayWords(s.before.joinedOn)})`);
  if (s.leftOn !== s.before.leftOn) {
    out.push(`Left on: ${dayWords(s.leftOn)} (it was ${dayWords(s.before.leftOn)})${s.leftOn ? ". After that day they can no longer sign in." : ""}`);
    if (leavingEnds(s.before.leftOn, s.leftOn)) out.push(LEAVING_ENDS_LINE);
    else if (s.before.leftOn) out.push(LEAVING_KEPT_LINE);
  }
  return out;
}

const DATE_FIELDS: readonly ChangeField[] = [
  { key: "joinedOn", label: "Joined on", kind: "date", optional: true },
  { key: "leftOn", label: "Left on", kind: "date", optional: true, hint: "The last day they work here. Leave it empty while they still do." },
];

export const editStaffChange: ChangeSpec<StaffEdit> = {
  tool: EDIT_STAFF_TOOL,
  title: "Change a member of staff",
  schema: StaffEdit,
  lines: (s) => [s.before.name, ...staffChanges(s)],
  fields: [{ key: "name", label: "Name", kind: "text" }, ...DATE_FIELDS],
};

export const StaffRef = z.object({ staffId: Id, name: PersonName });
export type StaffRef = z.infer<typeof StaffRef>;

export const signOutChange: ChangeSpec<StaffRef> = {
  tool: SIGN_OUT_TOOL,
  title: "Sign a person out everywhere",
  schema: StaffRef,
  lines: (s) => [
    `${s.name} is signed out of Rahat on every device, at once.`,
    "They can sign in again with a new six-digit code.",
  ],
  fields: [],
};

export const removeStaffChange: ChangeSpec<StaffRef> = {
  tool: REMOVE_STAFF_TOOL,
  title: "Remove a member of staff",
  schema: StaffRef,
  lines: (s) => [
    `${s.name} is signed out everywhere and leaves the staff list.`,
    "Only someone with no teaching or responsibilities on record can be removed; for someone who has left, give the day they left instead.",
    REMOVAL_LINE,
  ],
  fields: [],
  deletes: (s) => ({ what: s.name, verb: "remove" }),
};

// ── Post titles ────────────────────────────────────────────────────────────

export const TitleAdd = z.object({ name: TitleName });
export type TitleAdd = z.infer<typeof TitleAdd>;

export const addTitleChange: ChangeSpec<TitleAdd> = {
  tool: ADD_TITLE_TOOL,
  title: "Add a post title",
  schema: TitleAdd,
  lines: (t) => [t.name, "It goes with any kind of account, and can be given to people on their page."],
  fields: [{ key: "name", label: "Post title", kind: "text" }],
};

export const TitleRename = z
  .object({ designationId: Id, before: TitleName, name: TitleName })
  .refine((t) => t.name !== t.before, { message: "a change" });
export type TitleRename = z.infer<typeof TitleRename>;

export const renameTitleChange: ChangeSpec<TitleRename> = {
  tool: RENAME_TITLE_TOOL,
  title: "Rename a post title",
  schema: TitleRename,
  lines: (t) => [`${t.name} (it was ${t.before})`, "Everyone who holds it shows the new name."],
  fields: [{ key: "name", label: "Post title", kind: "text" }],
};

export const TitleRef = z.object({ designationId: Id, name: TitleName });
export type TitleRef = z.infer<typeof TitleRef>;

export const stopTitleChange: ChangeSpec<TitleRef> = {
  tool: STOP_TITLE_TOOL,
  title: "Stop using a post title",
  schema: TitleRef,
  lines: (t) => [t.name, "Those who hold it keep it; it is no longer offered for anyone else."],
  fields: [],
};

export const restoreTitleChange: ChangeSpec<TitleRef> = {
  tool: RESTORE_TITLE_TOOL,
  title: "Use a post title again",
  schema: TitleRef,
  lines: (t) => [t.name, "It is offered again when giving people their post title."],
  fields: [],
};

export const removeTitleChange: ChangeSpec<TitleRef> = {
  tool: REMOVE_TITLE_TOOL,
  title: "Remove a post title",
  schema: TitleRef,
  lines: (t) => [t.name, "Nobody holds it, so it leaves the list.", REMOVAL_LINE],
  fields: [],
  deletes: (t) => ({ what: `the post title ${t.name}` }),
};

// ── Titles and summaries ───────────────────────────────────────────────────

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

export const SETUP_STAFF_TITLES = {
  addStaff: (name: string) => `Add ${name} to the staff`,
  editStaff: (name: string) => `Change ${name}'s details`,
  signOut: (name: string) => `Sign ${name} out everywhere`,
  removeStaff: (name: string) => `Remove ${name} from the staff`,
  addTitle: (name: string) => `Add the post title ${name}`,
  renameTitle: (name: string) => `Rename the post title ${name}`,
  stopTitle: (name: string) => `Stop using the post title ${name}`,
  restoreTitle: (name: string) => `Use the post title ${name} again`,
  removeTitle: (name: string) => `Remove the post title ${name}`,
} as const;

export const SETUP_STAFF_SUMMARIES = {
  addStaff: (s: StaffAdd) => cap(`Added ${s.name} to the staff, as ${s.kind}`),
  editStaff: (s: StaffEdit) => cap(`Changed ${s.before.name}'s details`),
  signOut: (s: StaffRef) => cap(`Signed ${s.name} out on every device`),
  removeStaff: (s: StaffRef) => cap(`Removed ${s.name} from the staff`),
  addTitle: (t: TitleAdd) => cap(`Added the post title ${t.name}`),
  renameTitle: (t: TitleRename) => cap(`Renamed the post title ${t.before} to ${t.name}`),
  stopTitle: (t: TitleRef) => cap(`Stopped using the post title ${t.name}`),
  restoreTitle: (t: TitleRef) => cap(`Used the post title ${t.name} again`),
  removeTitle: (t: TitleRef) => cap(`Removed the post title ${t.name}`),
} as const;

export const SETUP_STAFF_CHANGES = [
  addStaffChange,
  editStaffChange,
  signOutChange,
  removeStaffChange,
  addTitleChange,
  renameTitleChange,
  stopTitleChange,
  restoreTitleChange,
  removeTitleChange,
] as const;
