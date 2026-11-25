/**
 * Who said it, without naming anyone (capability 6; docs/adapting-plan.md,
 * section 5.5, and the owner's decision 8 of 20 November 2026: "I don't want
 * the principal or any school head to see what the staff said or what
 * different employees of the school said").
 *
 * The week-two plan the school's heads read (pull request A11), and the card
 * the admin sees for a suggestion after go-live (A14), may say who backs a
 * finding only by role, and only by a role that cannot point at one person. A
 * role counts only when at least three people in the group hold it: of the
 * people the owner chose, for the plan; of the school's people, for a
 * suggestion. Then the finding carries the role with a count ("three Class
 * teachers say the leave form is not used"). Where fewer hold it (one person
 * in Accounts, one vice principal, one admin), the role is the person, so that
 * backer is left out, and a finding with no countable backer is given with no
 * source at all ("payslips are prepared outside Rahat"). Nor is a role shown
 * when all of its holders, or all but one, back the finding, because then the
 * count names them: "three Clerks say" in a school of three clerks names all
 * three, and "two Headmistresses say" tells the third which two.
 *
 * The rule is code, applied when the plan or the card is made, and never left
 * to the wording of a model. Who said what stays in the case file, which only
 * the Rahat team reads.
 *
 * Pure: no Supabase, no React.
 */

/** A role must be held by at least this many people in the group before it may be shown. */
export const MIN_ROLE_HOLDERS = 3;

/**
 * One person in the group, by the case's own id for them, with their role as
 * the Rahat team wrote it, and the role's plural where Rahat's own guess
 * would be wrong ("PGTs (Maths)" for "PGT Maths").
 */
export type GroupMember = { id: string; role: string; plural?: string };

/** One role a finding may show: the role as written for the group, its plural if one was given, and how many of its backers hold it. */
export type RoleCount = { role: string; plural?: string; count: number };

/** A role's words without case or extra spaces, so "Class teacher" and "class  Teacher" are one role. */
export function roleKey(role: string): string {
  return role.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * The roles a finding may show, given the group and who backs the finding
 * (ids of people in the group). Each backer counts once, whatever their id's
 * repeats. A backer whose role fewer than MIN_ROLE_HOLDERS hold, whose role
 * is blank, or who is not in the group at all, is left out, so they can never
 * be told apart; so is a role that all of its holders, or all but one, back.
 * An empty list means the finding is given with no source.
 *
 * Roles come most backers first, then in the order of the group, and each is
 * written as the group's first member with that role wrote it, with the first
 * plural given for it.
 */
export function rolesToShow(group: readonly GroupMember[], backers: readonly string[]): RoleCount[] {
  const holders = new Map<string, { role: string; plural?: string; members: Set<string>; first: number }>();
  const roleOf = new Map<string, string>();
  group.forEach((member, index) => {
    // One role per person: a member listed twice keeps the first role written,
    // and a blank first role leaves them with none.
    if (roleOf.has(member.id)) return;
    const key = roleKey(member.role);
    roleOf.set(member.id, key);
    if (key === "") return;
    const plural = member.plural?.replace(/\s+/g, " ").trim() || undefined;
    const entry = holders.get(key);
    if (entry) {
      entry.members.add(member.id);
      entry.plural ??= plural;
    } else holders.set(key, { role: member.role.replace(/\s+/g, " ").trim(), plural, members: new Set([member.id]), first: index });
  });

  const counts = new Map<string, number>();
  for (const id of new Set(backers)) {
    const key = roleOf.get(id);
    if (key === undefined || key === "") continue;
    if (holders.get(key)!.members.size < MIN_ROLE_HOLDERS) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([key, count]) => ({ count, ...holders.get(key)! }))
    // All of a role's holders, or all but one: the count would name them.
    .filter(({ count, members }) => count <= members.size - 2)
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .map(({ role, plural, count }) => (plural ? { role, plural, count } : { role, count }));
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** A count as a schoolteacher writes it in a sentence: words up to twelve, figures after. */
export function countWords(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n]! : String(n);
}

const IRREGULAR = new Map([
  ["person", "people"],
  ["child", "children"],
  ["staff", "staff"],
]);

/** Words ending in "man" that are not a man: "German" stays "Germans". */
const NOT_MAN = new Set(["german", "human", "roman", "shaman", "talisman", "ottoman", "caiman"]);

/**
 * Post titles written in capitals that hold a vowel but are short for words,
 * not words: their plural takes a small s ("HODs", "UDCs"). One with no vowel
 * (PGT, LDC, MTS) is read as short for words without being listed.
 */
const ABBREVIATIONS = new Set(["hod", "pet", "pti", "ict", "udc", "ao", "aao", "pa", "oa", "deo", "so", "aso"]);

/** The plural's ending in the word's own case: "TEACHER" to "TEACHERS", "Teacher" to "Teachers". */
function inCase(word: string, plural: string): string {
  return word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase() ? plural.toUpperCase() : plural;
}

/**
 * One word made plural: "teacher" to "teachers", "secretary" to "secretaries",
 * "Watchman" to "Watchmen", "Teacher-in-charge" to "Teachers-in-charge",
 * "PGT" to "PGTs".
 */
function pluralWord(word: string): string {
  const joined = /^(.+?)(-(?:in|of|on)-.+)$/i.exec(word);
  if (joined) return pluralWord(joined[1]!) + joined[2]!;
  const lower = word.toLowerCase();
  const irregular = IRREGULAR.get(lower);
  if (irregular) return inCase(word, word[0] === word[0]!.toUpperCase() ? irregular[0]!.toUpperCase() + irregular.slice(1) : irregular);
  // An abbreviation in capitals: one with no vowel (PGT, TGT, LDC, MTS), or a known one (HOD, PET).
  if (/^[A-Z]{2,5}$/.test(word) && (!/[AEIOU]/.test(word) || ABBREVIATIONS.has(lower))) return `${word}s`;
  if (/man$/i.test(word) && !NOT_MAN.has(lower)) return inCase(word, `${word.slice(0, -3)}${word.slice(-3, -2)}en`);
  // "Accounts", "Sports": a word ending in one s is most often already plural, or a department's name.
  if (/[^s]s$/i.test(word)) return word;
  if (/(ss|x|z|ch|sh)$/i.test(word)) return inCase(word, `${word}es`);
  if (/[^aeiou]y$/i.test(word)) return inCase(word, `${word.slice(0, -1)}ies`);
  return inCase(word, `${word}s`);
}

/** Words after which a role's noun has already been said: "Head of department", "Teacher on probation". */
const PREPOSITIONS = new Set(["of", "on", "in", "for", "to", "at", "with", "under", "from", "by"]);

/**
 * Things a post can be in charge of. "Teacher in charge", "Vice Principal in
 * charge" and "Hostel warden in charge" are a teacher, a vice principal and a
 * warden, so the plural goes on them ("Teachers in charge"). After one of
 * these words, "in charge" is the post itself and the word is what it has
 * charge of: "Exam in charge" is an exam in-charge, so its plural is "Exam in
 * charges".
 */
const IN_CHARGE_OF = new Set([
  "exam", "exams", "examination", "examinations", "result", "results", "class", "classes", "section", "wing", "block", "campus",
  "primary", "secondary", "junior", "senior", "middle", "nursery", "sports", "sport", "games", "pe", "transport", "bus", "buses",
  "discipline", "house", "houses", "cca", "activity", "activities", "event", "events", "cultural", "assembly", "club", "clubs",
  "lab", "labs", "laboratory", "library", "computer", "computers", "it", "ict", "website", "science", "hostel", "mess", "canteen",
  "kitchen", "admission", "admissions", "store", "stores", "office", "reception", "accounts", "fee", "fees", "admin", "record",
  "records", "timetable", "attendance", "maintenance", "security", "estate", "purchase", "medical", "health", "safety",
  "uniform", "ncc", "nss", "scouts", "guides", "music", "art", "dance", "yoga", "garden", "magazine", "alumni",
]);

/**
 * Rahat's guess at a role's plural, used where no plural was given beside the
 * role. The plural goes on the role's noun: the word before a comma
 * ("Teacher, Primary" to "Teachers, Primary"), the word before "of", "on" or
 * the like ("Head of department" to "Heads of department"), or else the last
 * plain word, so a Section, a number or a bracketed part after it stays as
 * written ("Lab assistant (Physics)" to "Lab assistants (Physics)"). "In
 * charge" after a thing it has charge of is the post: "Exam in charge" to
 * "Exam in charges". A word
 * that already ends in one s ("Accounts"), or a role with no plain word in
 * Latin letters, is kept as it is. No spelling rule is right for every role,
 * which is why a plural can be given beside it.
 */
export function pluralRole(role: string): string {
  const bracket = /^(.*?)(\s*\([^()]*\))$/.exec(role);
  const words = (bracket ? bracket[1]! : role).split(" ");
  const comma = words.findIndex((w) => w.endsWith(","));
  const prep = words.findIndex((w, i) => i > 0 && PREPOSITIONS.has(w.toLowerCase()));
  let at: number;
  if (comma >= 0 && (prep < 0 || comma < prep)) at = comma;
  else if (prep > 0) {
    const inCharge = words[prep]!.toLowerCase() === "in" && words[prep + 1]?.replace(/,$/, "").toLowerCase() === "charge";
    at = inCharge && IN_CHARGE_OF.has(words[prep - 1]!.toLowerCase()) ? prep + 1 : prep - 1;
  } else {
    at = words.length - 1;
    // Step back over a trailing Section or number: "Class teacher 4-A".
    while (at > 0 && /\d/.test(words[at]!)) at -= 1;
  }
  const word = (words[at] ?? "").replace(/,$/, "");
  if (!/^[a-z]+(?:-[a-z]+)*$/i.test(word)) return role;
  words[at] = pluralWord(word) + (words[at]!.endsWith(",") ? "," : "");
  return words.join(" ") + (bracket ? bracket[2]! : "");
}

/**
 * The words that open a finding's sentence, or null when it has no source:
 * "Three Class teachers say", "One parent says", "Four Class teachers and
 * three parents say". The first letter is a capital, as a sentence starts.
 */
export function whoSays(roles: readonly RoleCount[]): string | null {
  // A blank role says nobody, and a blank plural is no plural: Rahat's own guess is used.
  const shown = roles
    .map((r) => ({ role: r.role.replace(/\s+/g, " ").trim(), plural: r.plural?.replace(/\s+/g, " ").trim(), count: r.count }))
    .filter((r) => r.count > 0 && r.role !== "");
  const parts = shown.map((r) => `${countWords(r.count)} ${r.count === 1 ? r.role : r.plural || pluralRole(r.role)}`);
  if (parts.length === 0) return null;
  const total = shown.reduce((sum, r) => sum + r.count, 0);
  const list = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  const words = `${list} ${total === 1 ? "says" : "say"}`;
  return words[0]!.toUpperCase() + words.slice(1);
}
