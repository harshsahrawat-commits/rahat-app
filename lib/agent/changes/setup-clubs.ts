/**
 * The admin's School set-up changes for houses, clubs and teams (the Rahat
 * bar; docs/school-architecture.md, "Houses, clubs and teams"): one added,
 * its name, colour or note changed, one closed or opened again, and points
 * given to the houses. Each is carried out by the page's own action once the
 * admin presses Approve (./setup-clubs-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. A house, club or team is never deleted, so adding one has
 * no Undo; closing one ends its children's places and its teachers' time in
 * charge, which opening it again does not bring back, so neither has one.
 * A name, a colour or a note is changed back, unless it changed since, and
 * points given are taken back, which leaves them on record as the page does.
 *
 * The words are the page's own (app/[school]/admin/clubs/copy.ts), so the
 * card says what the page says.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { closedComesBack, closingEnds, clubsCopy } from "@/app/[school]/admin/clubs/copy";
import { formatDate } from "@/lib/dates";
import { HOUSE_POINTS_MAX, HOUSE_POINTS_REASON_MAX, pointsInWords, typedPoints } from "@/lib/school/house-points";
import { HOUSE_COLOURS, STUDENT_GROUP_CALLED_MAX, STUDENT_GROUP_KINDS, STUDENT_GROUP_NAME_MAX, STUDENT_GROUP_NOTE_MAX, type HouseColour, type StudentGroupKind } from "@/lib/school/student-groups";
import { cleanName } from "@/lib/school/validate";
import { FIELD_LIMITS } from "@/lib/text-input";
import { andWords } from "./setup-teaching";
import type { ChangeField, ChangeSpec } from "./spec";

export const ADD_STUDENT_GROUP_TOOL = "add_student_group";
export const EDIT_STUDENT_GROUP_TOOL = "edit_student_group";
export const CLOSE_STUDENT_GROUP_TOOL = "close_student_group";
export const REOPEN_STUDENT_GROUP_TOOL = "reopen_student_group";
export const GIVE_HOUSE_POINTS_TOOL = "give_house_points";

const COPY = clubsCopy();

const Id = z.guid();
const Day = z.iso.date();
const Kind = z.enum(STUDENT_GROUP_KINDS);
const Name = z.string().transform(cleanName).pipe(z.string().min(1).max(STUDENT_GROUP_NAME_MAX));
const Colour = z.enum(Object.keys(HOUSE_COLOURS) as [HouseColour, ...HouseColour[]]).nullable();
/** An empty note is no note, as the page saves it. */
const Note = z
  .string()
  .nullable()
  .transform((v) => (v === null ? null : cleanName(v) || null))
  .pipe(z.string().max(STUDENT_GROUP_NOTE_MAX).nullable());

/** "Football team", when a club shares its name (studentGroupCalled()); missing when its name alone says which it is. */
const Called = z.string().trim().min(1).max(STUDENT_GROUP_CALLED_MAX).optional();
const calledOf = (g: { name: string; called?: string }) => g.called ?? g.name;

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);
const colourWord = (colour: HouseColour | null) => (colour === null ? COPY.fields.noColour : HOUSE_COLOURS[colour].label);

/** Only a house has a colour, as the page and the database have it. */
const houseColour = { check: (g: { kind: StudentGroupKind; colour: HouseColour | null }) => g.colour === null || g.kind === "house", words: "only a house has a colour" };

const DETAILS = (g: { kind: StudentGroupKind }): readonly ChangeField[] => [
  { key: "name", label: COPY.fields.name, kind: "text" },
  ...(g.kind === "house"
    ? [
        {
          key: "colour",
          label: COPY.fields.colour,
          kind: "choice" as const,
          optional: true,
          options: [{ value: "", label: COPY.fields.noColour }, ...Object.entries(HOUSE_COLOURS).map(([value, c]) => ({ value, label: c.label }))],
        },
      ]
    : []),
  { key: "note", label: COPY.fields.note, kind: "text", optional: true, hint: COPY.fields.noteHint },
];

// ── A house, club or team ───────────────────────────────────────────────────

export const GroupAdd = z.object({ schoolId: Id, kind: Kind, name: Name, colour: Colour, note: Note }).refine(houseColour.check, houseColour.words);
export type GroupAdd = z.infer<typeof GroupAdd>;

export const addStudentGroupChange: ChangeSpec<GroupAdd> = {
  tool: ADD_STUDENT_GROUP_TOOL,
  title: "Add a house, club or team",
  schema: GroupAdd,
  lines: (g) => [
    `${g.name} joins the school's ${COPY.kinds[g.kind].heading.toLowerCase()}${g.colour ? `, ${colourWord(g.colour).toLowerCase()}` : ""}`,
    ...(g.note ? [`Note: ${g.note}`, COPY.fields.noteHint] : []),
    "It starts with no children and nobody in charge.",
    `A ${g.kind} is never deleted, so this can't be undone from here: close it if it was a mistake.`,
  ],
  fields: DETAILS,
};

const Details = z.object({ name: Name, colour: Colour, note: Note });
export type GroupDetails = z.infer<typeof Details>;

export const GroupEdit = z.object({ schoolId: Id, groupId: Id, kind: Kind, called: Called, name: Name, colour: Colour, note: Note, before: Details }).refine(houseColour.check, houseColour.words);
export type GroupEdit = z.infer<typeof GroupEdit>;
/** What it was called before the change. */
const wasCalled = (g: GroupEdit) => calledOf({ name: g.before.name, called: g.called });

export const editStudentGroupChange: ChangeSpec<GroupEdit> = {
  tool: EDIT_STUDENT_GROUP_TOOL,
  title: "Change a house, club or team",
  schema: GroupEdit,
  lines: (g) => [
    g.name === g.before.name ? `${wasCalled(g)} keeps its name` : `${wasCalled(g)} is called ${g.name}`,
    ...(g.colour === g.before.colour ? [] : [`${COPY.fields.colour}: ${colourWord(g.colour)}, in place of ${g.before.colour === null ? "none" : colourWord(g.before.colour)}`]),
    ...(g.note === g.before.note ? [] : g.note === null ? [`Its note goes: ${g.before.note}`] : [`Note: ${g.note}`, COPY.fields.noteHint]),
  ],
  fields: DETAILS,
};

export const GroupClose = z.object({
  schoolId: Id,
  groupId: Id,
  kind: Kind,
  name: Name,
  called: Called,
  /** Who leaves it today, and who is in charge now or from a later day, as the card found them. */
  children: z.number().int().min(0),
  inCharge: z.array(z.string().trim().min(1).max(FIELD_LIMITS.fullName)).max(50),
});
export type GroupClose = z.infer<typeof GroupClose>;

export const closeStudentGroupChange: ChangeSpec<GroupClose> = {
  tool: CLOSE_STUDENT_GROUP_TOOL,
  title: "Close a house, club or team",
  schema: GroupClose,
  lines: (g) => {
    const ends = closingEnds(g.children, g.inCharge);
    return [`Close ${calledOf(g)}`, ...(ends ? [ends] : []), closedComesBack(g.children)];
  },
  fields: [],
};

/** Approve refused because children joined or left it since the card was made: how many it has now. Nothing closed. */
export const childrenMovedOn = (g: GroupClose, now: number) =>
  `${calledOf(g)} has ${now === 0 ? "no children" : now === 1 ? "1 child" : `${now} children`} now, not ${g.children}, so Rahat hasn't closed it. Ask Rahat again to close it as it stands now.`;

export const GroupReopen = z.object({ schoolId: Id, groupId: Id, kind: Kind, name: Name, called: Called, closedOn: Day });
export type GroupReopen = z.infer<typeof GroupReopen>;

export const reopenStudentGroupChange: ChangeSpec<GroupReopen> = {
  tool: REOPEN_STUDENT_GROUP_TOOL,
  title: "Open a house, club or team again",
  schema: GroupReopen,
  lines: (g) => [
    `Open ${calledOf(g)} again`,
    `It closed on ${formatDate(g.closedOn)}. It starts empty: put its children and the teacher in charge back in.`,
    "If it was a mistake, close it again.",
  ],
  fields: [],
};

// ── The houses' points ──────────────────────────────────────────────────────

/** A box of Edit as typed: "-5" takes points off, and an empty one or 0 gives that house nothing. */
const Points = z.preprocess(
  (v) => {
    const typed = typeof v === "string" ? typedPoints(v) : v;
    return typed === 0 ? null : typed;
  },
  z.number().int().min(-HOUSE_POINTS_MAX).max(HOUSE_POINTS_MAX).nullable(),
);

export const HousePoints = z
  .object({
    schoolId: Id,
    /** Every house the school runs, so Edit can give points to one Rahat left out. */
    houses: z.array(z.object({ houseId: Id, house: Name, points: Points })).min(1).max(100),
    reason: z
      .string()
      .nullable()
      .transform((v) => v?.trim() || null)
      .pipe(z.string().max(HOUSE_POINTS_REASON_MAX).nullable()),
    on: Day,
  })
  .refine((p) => p.houses.some((h) => h.points !== null), COPY.points.nothing);
export type HousePoints = z.infer<typeof HousePoints>;

/** The houses that get points, or lose some. */
export const housesGiven = (p: HousePoints) => p.houses.flatMap((h) => (h.points === null ? [] : [{ houseId: h.houseId, house: h.house, points: h.points }]));
const givenWords = (p: HousePoints) => housesGiven(p).map((h) => `${h.house} ${pointsInWords(h.points)}`);

export const giveHousePointsChange: ChangeSpec<HousePoints> = {
  tool: GIVE_HOUSE_POINTS_TOOL,
  title: "Give the houses points",
  schema: HousePoints,
  lines: (p) => [andWords(givenWords(p)), ...(p.reason ? [`${COPY.points.reason}: ${p.reason}`] : []), `${COPY.points.day}: ${formatDate(p.on)}`],
  fields: (p) => [
    ...p.houses.map((h, i) => ({ key: `houses.${i}.points`, label: h.house, kind: "number" as const, optional: true, ...(i === 0 ? { hint: "To take points off, write a minus first, like -5." } : {}) })),
    { key: "reason", label: COPY.points.reason, kind: "text", optional: true },
    { key: "on", label: COPY.points.day, kind: "date", hint: "A day of this session, up to today." },
  ],
  undone: "Taken back. These points no longer count: they stay under Points given, marked as taken back.",
};

// ── The words on the cards and in the record of what was done ───────────────

export const SETUP_CLUB_TITLES = {
  add: (name: string, kind: StudentGroupKind) => `Add ${name} to the school's ${COPY.kinds[kind].heading.toLowerCase()}`,
  edit: (g: GroupEdit) => (g.name === g.before.name ? `Change ${wasCalled(g)}` : `Rename ${wasCalled(g)} to ${g.name}`),
  close: (g: GroupClose) => `Close ${calledOf(g)}`,
  reopen: (g: GroupReopen) => `Open ${calledOf(g)} again`,
  points: "Give the houses points",
} as const;

export const SETUP_CLUB_SUMMARIES = {
  add: (g: GroupAdd) => cap(`Added ${g.name} to the school's ${COPY.kinds[g.kind].heading.toLowerCase()}`),
  edit: (g: GroupEdit) => cap(g.name === g.before.name ? `Changed ${wasCalled(g)}` : `Renamed ${wasCalled(g)} to ${g.name}`),
  close: (g: GroupClose) => cap(`Closed ${calledOf(g)}`),
  reopen: (g: GroupReopen) => cap(`Opened ${calledOf(g)} again`),
  points: (p: HousePoints) => cap(`Gave ${andWords(givenWords(p))} for ${formatDate(p.on)}`),
} as const;

export const SETUP_CLUB_CHANGES = [addStudentGroupChange, editStudentGroupChange, closeStudentGroupChange, reopenStudentGroupChange, giveHousePointsChange] as const;
