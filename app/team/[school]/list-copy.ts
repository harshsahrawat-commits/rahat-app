/**
 * The words of a staff list's and a student list's reading on a school's
 * case file (docs/adapting-plan.md, section 5.2, step 2; pull request A4):
 * what each column can hold, where a post can belong, why a row does not
 * fit, and what Rahat noticed. Kept apart from the code that works a reading
 * out (list-view.ts), so the form in the browser carries the words alone.
 *
 * The case file is the Rahat team's alone (the owner's decisions 8 and 18):
 * these words are never shown to anyone at a school.
 */

import type { ColumnRole as StaffRole } from "@/lib/adapting/staff-list";
import type { ColumnRole as StudentRole, Parent } from "@/lib/adapting/student-list";

/** "rows 4, 9 and 12", or the first twenty and how many more. */
export function rowsInWords(rows: readonly number[]): string {
  const shown = rows.slice(0, 20).map(String);
  const more = rows.length - shown.length;
  if (rows.length === 1) return `row ${shown[0]}`;
  if (more > 0) return `rows ${shown.join(", ")} and ${more} more`;
  return `rows ${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

const PARENT: Record<Parent, string> = { father: "father", mother: "mother", guardian: "guardian" };

export const LIST_COPY = {
  staffRoles: {
    skip: "Not used",
    name: "Full name",
    firstName: "First name",
    middleName: "Middle name",
    lastName: "Last name",
    code: "Employee code",
    post: "Post",
    category: "Teaching or non-teaching",
    department: "Department",
    email: "Email address",
    phone: "Phone",
    joinedOn: "Day of joining",
    leftOn: "Last day",
  } satisfies Record<StaffRole, string>,
  studentRoles: {
    skip: "Not used",
    name: "Child's full name",
    firstName: "Child's first name",
    middleName: "Child's middle name",
    lastName: "Child's last name",
    admissionNo: "Admission number",
    rollNo: "Roll number",
    class: "Class",
    section: "Section",
    dateOfBirth: "Date of birth",
    admittedOn: "Admission day",
    admittedClass: "Class admitted into",
    fatherName: "Father's name",
    fatherPhone: "Father's phone",
    fatherEmail: "Father's email",
    motherName: "Mother's name",
    motherPhone: "Mother's phone",
    motherEmail: "Mother's email",
    guardianName: "Guardian's name",
    guardianRelation: "Guardian's relation",
    guardianPhone: "Guardian's phone",
    guardianEmail: "Guardian's email",
    phone: "A phone, not said whose",
    email: "An email, not said whose",
  } satisfies Record<StudentRole, string>,

  how: {
    title: "How the list was read",
    headings: (row: number, from: "csv" | "excel") => `The headings are in row ${row} of the ${from === "csv" ? "CSV file" : "Excel sheet"}.`,
    columnsLabel: "The columns",
    columns: ["Column", "Heading", "Read as"],
    yours: "The columns are read your way.",
    twoColumns: (role: string) => `Two columns are both read as ${role}. Choose Not used for one of them.`,
    noName: "No column holds a name. Say which one does.",
    cutShort: (most: number) => `The list is longer than Rahat reads in one go: only its first ${most.toLocaleString("en-IN")} rows were read.`,
  },

  staff: {
    title: "Staff list",
    line: (people: number, fit: number, look: number) => `Staff list: ${people === 1 ? "1 person" : `${people} people`}, ${fit} fit${look > 0 ? `, ${look === 1 ? "1 row" : `${look} rows`} to look at` : ""}`,
    people: {
      title: "The people",
      counts: (people: number, fit: number) => `${people === 1 ? "1 row is a person" : `${people} rows are people`}; ${fit} of them fit.`,
      byKind: (kind: string, n: number) => `${kind}: ${n}`,
      admin: (name: string) => `${name} is given as the school's admin. That account is made when the school is created, not from this list.`,
    },
    posts: {
      title: "Posts",
      label: "Each post title of the list, and where Rahat places it",
      columns: ["Post, as the list writes it", "Placed as", "Title Rahat writes", "People"],
      notPlaced: "Not placed",
      couldBe: (kinds: string[]) => `Could be ${kinds.join(" or ")}`,
      yours: " (your answer)",
    },
    problems: {
      noName: "No name.",
      longName: (words: string) => `The name is over 120 characters: "${words}".`,
      post: (words: string) => (words ? `Rahat can't place the post "${words}". Say where it belongs below.` : "No post, and nothing else on the row says what this person does."),
      postCouldBe: (words: string, kinds: string[]) => `"${words}" could be ${kinds.join(" or ")}. Say which below.`,
      longPost: (words: string) => `The post's title is over 40 characters: "${words}".`,
      admin: "The school's admin: that account is made when the school is created, not from this list.",
      day: (heading: string, words: string) => `"${words}" under "${heading}" is not a day Rahat can read.`,
      leftBeforeJoined: "The last day is before the day of joining.",
      phone: (words: string) => `"${words}" is not a phone number Rahat can read.`,
      email: (words: string) => `"${words}" is not an email address.`,
      longCode: (words: string) => `The employee code is too long: "${words}".`,
      sameCode: (code: string) => `The code ${code} is on more than one row.`,
    },
    notes: {
      sameName: (name: string, rows: readonly number[]) => `${name} is on ${rowsInWords(rows)}: kept as ${rows.length} people. Check it is not one person entered twice.`,
      vacant: (row: number) => `Row ${row} is a vacant post, left out.`,
      group: (row: number, words: string) => `Row ${row} is a heading ("${words}"), not a person.`,
      guessed: (row: number, by: "department" | "group" | "category") =>
        `Row ${row} was placed by ${by === "department" ? "its department" : by === "group" ? "the heading it sits under" : "its teaching or non-teaching column"}, not by its post. Check it.`,
    },
  },

  students: {
    title: "Student list",
    line: (children: number, fit: number, sections: number, look: number) =>
      `Student list: ${children === 1 ? "1 child" : `${children} children`}, ${fit} fit in ${sections === 1 ? "1 Section" : `${sections} Sections`}${look > 0 ? `, ${look === 1 ? "1 row" : `${look} rows`} to look at` : ""}`,
    children: {
      title: "The children",
      counts: (children: number, fit: number) => `${children === 1 ? "1 row is a child" : `${children} rows are children`}; ${fit} of them fit.`,
      session: (id: string, day: string) => `Their places are in the session ${id}, which begins on ${day}.`,
      admittedOn: (day: string) => `Children whose row gives no admission day are given ${day}, the day you named.`,
      noAdmittedOn: "You named no admission day for children whose row gives none, so those rows do not fit.",
      under: (words: string) => `The whole sheet is read as ${words}.`,
      classWord: (word: string) => `The school's word is ${word}.`,
      parents: (guardians: number, links: number) => `${guardians === 1 ? "1 parent or guardian record" : `${guardians} parent and guardian records`}, with ${links === 1 ? "1 link" : `${links} links`} to children.`,
    },
    classes: {
      title: "Classes and Sections",
      label: "Each Class of the list as Rahat read it, with the children who fit in each Section",
      columns: ["Class", "As the list writes it", "Read from", "Sections, with children who fit"],
      placedBy: { numeral: "Its numeral", name: "A name Rahat knows", chosen: "Your answer" },
      oneSection: "One Section, unnamed",
      none: "No child fits",
    },
    unread: {
      title: "Words Rahat can't read as a Class",
      line: (words: string, rows: readonly number[]) => `"${words}", in ${rowsInWords(rows)}. Say which Class it is below.`,
    },
    problems: {
      noName: "No name.",
      longName: (words: string) => `The name is too long: "${words}".`,
      name: (words: string) => `"${words}" in the name column is not a child's name.`,
      notAChild: (words: string) => `Not a child's row: "${words}". The rows under it are not placed by the heading above.`,
      noClass: "No Class.",
      class: (heading: string, words: string) => `Rahat can't read "${words}" under "${heading}" as a Class. Say which Class it is below.`,
      longClass: (words: string) => `The Class's name is over 40 characters: "${words}".`,
      classShortName: (words: string) => `"${words}" needs a short name of up to 12 characters for its Sections' labels. Give one below.`,
      sameClassName: (words: string) => `"${words}" would get the same name or short name as another Class of the list. Give one of them another below.`,
      twoSections: (words: string, sectionName: string) => `The Class cell says "${words}" and the Section column says "${sectionName}".`,
      noSection: "No Section, in a Class whose other rows name theirs.",
      longSection: (words: string) => `The Section's name is too long: "${words}".`,
      day: (heading: string, words: string) => `"${words}" under "${heading}" is not a day Rahat can read.`,
      noAdmissionDay: "No admission day. Name one day for such rows below, or say which column holds it.",
      bornAfterAdmission: "The date of birth is after the admission day.",
      longAdmissionNo: (words: string) => `The admission number is too long: "${words}".`,
      sameAdmissionNo: (admissionNo: string) => `The admission number ${admissionNo} is on more than one row.`,
      longRollNo: (words: string) => `The roll number is too long: "${words}".`,
      longParentName: (who: Parent, words: string) => `The ${PARENT[who]}'s name is too long: "${words}".`,
      longRelation: (words: string) => `The guardian's relation is too long: "${words}".`,
      phone: (heading: string, words: string) => `"${words}" under "${heading}" is not a phone number Rahat can read.`,
      email: (heading: string, words: string) => `"${words}" under "${heading}" is not an email address.`,
    },
    notes: {
      group: (row: number, words: string) => `Row ${row} names the Class and Section of the rows under it: "${words}".`,
      total: (row: number, words: string) => `Row ${row} counts children ("${words}"), left out.`,
      admittedOnChosen: (rows: readonly number[]) => `The admission day you named, not the list's, is written for the ${rows.length === 1 ? "child" : `${rows.length} children`} in ${rowsInWords(rows)}.`,
      classOnAdmission: (rows: readonly number[]) =>
        `Admitted before this session, and the list does not say into which Class: the Class they are in now is written, for the school to correct. ${rows.length === 1 ? "One child" : `${rows.length} children`}, in ${rowsInWords(rows)}.`,
      contactOfWhom: (what: "phone" | "email", rows: readonly number[]) => `${what === "phone" ? "A phone" : "An email"} the list does not say whose it is was left off, in ${rowsInWords(rows)}.`,
      secondContact: (what: "phone" | "email", rows: readonly number[]) => `A second ${what} for a parent the guardian column names again was left off, in ${rowsInWords(rows)}.`,
      contactNoName: (who: Parent, rows: readonly number[]) => `A phone or an email for a ${PARENT[who]} the row does not name was left off, in ${rowsInWords(rows)}.`,
      placeholderPhone: (rows: readonly number[]) => `A phone that is nobody's (such as 9999999999) was left off, in ${rowsInWords(rows)}.`,
      lateParent: (rows: readonly number[]) => `A parent the list marks as having died keeps their name on the child's record and gets no record, phone or email of their own, in ${rowsInWords(rows)}.`,
      noParent: (rows: readonly number[]) => `No living parent or guardian is named, in ${rowsInWords(rows)}.`,
      sameParent: (name: string, rows: readonly number[]) => `One parent record, ${name}, for the children in ${rowsInWords(rows)}: the same name, and the same phone or email.`,
      sameEmail: (rows: readonly number[]) => `One email address is on two people's records, in ${rowsInWords(rows)}: only one of them can sign in with it.`,
      maybeSiblings: (rows: readonly number[]) => `The same father's and mother's names with nothing else to join them by, in ${rowsInWords(rows)}: they may be one family, and are not joined.`,
      sameName: (name: string, rows: readonly number[]) => `${name} is on ${rowsInWords(rows)}: perhaps one child entered twice.`,
    },
  },

  problems: {
    title: "Rows that do not fit",
    label: "Each row that does not fit, with why",
    columns: ["Row", "Why"],
    none: "Every row fits.",
  },
  notes: { title: "What Rahat noticed" },

  files: {
    title: "The import files",
    lead: "What this reading makes, in Rahat's import format, made again from the file each time one is opened. Nothing is loaded into the school from here.",
    name: (kind: string, count: number) => `${kind}.jsonl, ${count === 1 ? "1 record" : `${count.toLocaleString("en-IN")} records`}`,
    aria: (kind: string) => `Download ${kind}.jsonl`,
    none: "No row fits yet, so there is nothing to make.",
  },

  /** The download of an import file, when it cannot be made: plain words in the new tab. */
  download: {
    gone: "That reading is not in this case file.",
    setAside: "That reading was set aside, so nothing is made from it. Put it back, or read the list again.",
    notAList: "That reading makes no import file.",
    noFile: "The list's file is no longer in this case file.",
    fetch: "The list's file couldn't be fetched. Try again.",
    changed: "The stored file is not the one the case recorded, so nothing was made from it. Upload it again.",
    differs: "Rahat reads this list differently now than when this reading was made, so the file would not be what was checked. Read the list again.",
    tooMany: "Too many downloads just now. Wait a minute and try again.",
    failed: "That couldn't be made just now. Try again.",
  },

  again: {
    title: "Read it again your way",
    lead: "Change what Rahat read wrongly, answer what it asks, and read the list again. The new reading is kept and this one set aside.",
    columnsTitle: "What each column holds",
    column: (letter: string, heading: string) => `Column ${letter}, "${heading}", holds`,
    postsTitle: "Where each post belongs",
    postsLead: "Rahat's own placing stands unless you choose another.",
    post: (post: string, people: number) => `"${post}", ${people === 1 ? "1 person" : `${people} people`}`,
    asPlaced: (kind: string) => `As Rahat placed it: ${kind}`,
    notPlaced: "Not placed yet",
    answered: (words: string) => `"${words}", answered before`,
    session: "Session",
    sessionHint: "As the school writes it: 2026-27. The children's places are in this session.",
    sessionStartsOn: "First day of the session",
    admittedOn: "Admission day for rows that give none",
    admittedOnHint: "One day for every child whose row has no admission day. Leave empty and those rows do not fit. Each child it is used for is listed.",
    under: "The whole sheet is for",
    underHint: "Only when the sheet is one Class and Section and its rows do not say so: VIII-B.",
    classWord: "The school's word for Class",
    classWordFromList: "As the list says",
    classesTitle: "Which Class each of these is",
    classIs: (words: string, rows: number) => `"${words}", ${rows === 1 ? "1 row" : `${rows} rows`}`,
    classNotAnswered: "Not answered",
    classNumbered: (numeral: string) => `Class ${numeral}`,
    classNamed: "A Class of its own, named as the list writes it",
    level: "Where it sits among the Classes",
    levels: {
      none: "Not in the order of Classes",
      "-3": "Four years before Class I (before Nursery)",
      "-2": "Three years before Class I (as Nursery)",
      "-1": "Two years before Class I (as LKG)",
      "0": "The year before Class I (as UKG)",
    } as Record<string, string>,
    levelOf: (numeral: string) => `Beside Class ${numeral}`,
    shortName: "Short name",
    shortNameHint: "Up to 12 characters, for its Sections' labels. Needed when the name is longer.",
    optional: "Optional",
    submit: "Read it again with these",
  },
} as const;
