/**
 * What a School set-up action returns to the page that called it. Kept out of
 * the "use server" action files, which may export only async functions.
 *
 * A refusal may name the field at fault, so the form can mark that field
 * invalid and move the focus to it (a screen reader then hears why).
 */
export type SetupField =
  | "name"
  | "shortName"
  | "level"
  | "dates"
  | "startsOn"
  | "endsOn"
  | "capacity"
  | "value"
  | "board"
  | "udise"
  | "affiliation"
  // Staff (step 4a)
  | "email"
  | "kind"
  | "designation"
  | "joinedOn"
  | "leftOn"
  | "description"
  | "codes"
  /** A kind of staff's own notice days (audit F-153). */
  | "noticeDays"
  // Class teachers, responsibilities and teaching groups (step 4b)
  | "staff"
  // The notice period's family box (docs/leaving-plan.md, Part 1)
  | "family"
  // The notice period's box for the days after a member of staff's last day (Part 9)
  | "leaver"
  // Its box for the days a family keeps after their child's last day (#1187)
  | "familyLeaver"
  | "responsibility"
  | "section"
  | "sections"
  | "classLevel"
  | "departments"
  | "subject"
  // The house, club or team a teacher is in charge of (20261223080000)
  | "studentGroup"
  // What a club is, before families choose (20261223230000)
  | "about"
  | "learns"
  | "places"
  // Asking the families to choose their clubs (20261223230000)
  | "clubs"
  | "lastDay"
  | "placesBy"
  | "from"
  | "endsOn"
  | "label"
  // The school calendar (20261030140000)
  | "saturdays"
  | "classes"
  | "marksDue"
  // School set-up › Documents (the documents' core, pull request 7)
  | "preset"
  | "lines"
  | "logo"
  | "boardLogo"
  | "font"
  | "prefix"
  // School set-up › Timetable (docs/timetable.md)
  | "times"
  | "room"
  // School set-up › Settings, whom families ask about their data (docs/parents-consent.md)
  | "phone"
  // Settings, parent-teacher meeting times by roll number (audit F-286); "from" is the first slot's box
  | "perSlot"
  | "minutes";

export type SetupResult =
  | { ok: true; id?: string }
  | { ok: false; error: string; field?: SetupField };

/** A save that went through with something the admin should still read beside the usual confirmation. */
export type SetupResultWithNote = { ok: true; id?: string; note?: string } | { ok: false; error: string; field?: SetupField };
