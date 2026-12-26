/**
 * Going to a page with no model (the router's table, "Going to a page": "No
 * model: Rahat's own matching"; pull request 4 of the Rahat bar). Before a
 * question is answered (since 6 November 2026, every question; before that,
 * one the router read as going to a page), Rahat first tries to match it
 * here: "open 8-B's register", "take me to the notices page", "show me
 * School set-up". A match opens the page at once, with nothing spent and
 * nothing recorded; anything this does not match is answered by the model.
 *
 * The match is strict on purpose. The question, less the words that only ask
 * to go somewhere ("open", "take me to", "the", "page") and a Section's label,
 * must be exactly one page's words, and the page must be one the person's
 * own side menu leads to (app/[school]/menu-reach.ts, the Quick links' rule
 * in lib/habits/quick-links.ts). A Section's page that asks more than that
 * (its register asks "Take attendance" for that Section) is asked it the way
 * the page asks it, as Quick links do (opensPages, app/[school]/quick-links.ts),
 * so Rahat never opens a page that turns the person away (#619). Two pages,
 * none, or one the person does not have: the model answers instead. The
 * pages' names and addresses are the Quick links' own (SCREEN_TITLES,
 * titleAbout, hrefFor), so a page is called the same everywhere.
 *
 * A spoken request that asks to go somewhere ("open", "go", "show", "take",
 * "bring") reads the same (voice, docs/voice.md): the sounds a speaker makes
 * ("umm", "uh") and the words said before the request starts ("Okay, so,
 * Rahat, ...") are left out before anything else, so they neither make it
 * too long nor stop a match, and a Section's number said as a word ("eight
 * B", "class nine") is read as its figure, as the speech service may write
 * it either way. Words that do not ask to go anywhere are read as they are:
 * every message is tried as a page, replies in a chat included, and "Okay,
 * 8-B" or "eight B" is no request to open 8-B's page; it opens it only as
 * the reply to Rahat's own "Which Section?", below.
 *
 * A Section's name is read word by word (#1813, #1818): its letters and
 * numbers in order, the spaces and marks between them aside ("4 a" is 4-A,
 * "4-St Marys" is 4-St Mary's), but never two numbers joined into one
 * ("Class 1, 2" is not Class 12), the longest whole name first ("4-Rani
 * Lakshmi" before 4-Rani), and a Class written in Roman numerals by its
 * number too ("8-B" is VIII-B), though a name written as the school writes
 * it is that Section ("8-B" beside VIII-B is 8-B).
 *
 * A request that asks to go to the attendance register but names no
 * Section ("Rahat, open the register") opens it for the one Section the
 * person may open it for, as the page itself asks it; a register they take
 * comes before those they only read under Classes. When it opens for two or
 * three Sections, Rahat asks "Which Section?" with a button to each, and
 * past that asks for the Section's name (#1583; the coordinator's answer,
 * 22 December 2026). Rahat's question is not kept in the chat, so the bar
 * sends the request it asked about with the next words (`after`). Rahat
 * never guesses the Section (the coordinator, 23 December 2026): the reply
 * is compared only with the Sections Rahat just offered, and opens one only
 * when the whole reply is that one Section's name and no other's; when it is
 * the name of more than one, Rahat asks again with only those, and any other
 * reply is a question of its own. Words that do not ask to go anywhere
 * ("register") are read as they are, and other Sections' pages ("the
 * teachers", which may mean the staff list) still need a Section.
 *
 * Pure: the Sections, the person's places and the pages' own check are
 * handed in.
 */

import { reachesScreen, SCREEN_TITLES, titleAbout, type QuickLinkReach } from "@/lib/habits/quick-links";
import { hrefFor } from "@/lib/habits/screens";
import { BAR_WORDS } from "./bar-words";
import { classNumber, isRomanClass, type SectionRef } from "./tools/context";

/**
 * A page and its words. `insteadOf` names the page this one stands in for:
 * it opens only for someone that page would turn away, so a person who may
 * open both is taken to the one they act on.
 */
type PageWords = { screen: string; words: readonly string[]; aboutSection?: true; insteadOf?: string; withoutSection?: readonly string[] };

const REGISTER_WORDS = ["register", "attendance", "attendance register"];

/**
 * The register's names when no Section is named. "Attendance" alone is left
 * to the model: "show me the attendance" may ask for the whole school's day
 * (lib/agent/tools/register.ts) and "take the attendance" tells Rahat who is
 * absent (the reviewer's first reading of #1788).
 */
const UNNAMED_REGISTER_WORDS = ["register", "attendance register"];

/** What a person may call each page. A Section's pages need its label in the question. */
export const PAGE_WORDS: readonly PageWords[] = [
  { screen: "/", words: ["home", "home page", "dashboard"] },
  { screen: "/your-class", words: ["your class", "my class"] },
  { screen: "/classes", words: ["classes", "all classes"] },
  { screen: "/students", words: ["students", "children", "all students", "all children", "students list"] },
  { screen: "/students/admit", words: ["admit a child", "admit a student"] },
  { screen: "/students/board-registration", words: ["board registration", "cbse registration"] },
  { screen: "/marks", words: ["marks", "mark sheets"] },
  { screen: "/homework", words: ["homework", "my homework", "set homework"] },
  { screen: "/remarks", words: ["remarks"] },
  { screen: "/report-cards", words: ["report cards", "report cards to issue"] },
  { screen: "/notices", words: ["notices", "circulars"] },
  { screen: "/notices/new", words: ["new notice", "write a notice"] },
  { screen: "/messages", words: ["messages", "my messages", "inbox"] },
  { screen: "/messages/new", words: ["new message", "write a message"] },
  { screen: "/calendar", words: ["calendar", "my calendar", "school calendar", "holiday list"] },
  { screen: "/workspace", words: ["workspace"] },
  { screen: "/cover", words: ["substitution", "substitution page", "arrange substitutions", "substitutions", "cover", "cover page", "arrange cover"] },
  { screen: "/memory", words: ["memory", "my memory", "diary", "my diary"] },
  { screen: "/me", words: ["my details", "my profile"] },
  { screen: "/admissions", words: ["admissions", "applications"] },
  { screen: "/admin", words: ["school set-up", "school setup", "set-up", "setup"] },
  { screen: "/admin/settings", words: ["school settings", "settings"] },
  { screen: "/admin/staff", words: ["staff"] },
  // People, the staff list, stands in for School set-up's Staff for everyone else (Harsh's answer (a), 14 December 2026).
  { screen: "/staff", words: ["staff"], insteadOf: "/admin/staff" },
  { screen: "/staff", words: ["people", "colleagues", "all staff"] },
  { screen: "/admin/staff/people", words: ["staff list", "your staff"] },
  // The register may be asked for with no Section: "open the register" opens the one the person takes (#1583).
  { screen: "/sections/[sectionId]/attendance", words: REGISTER_WORDS, aboutSection: true, withoutSection: UNNAMED_REGISTER_WORDS },
  // The register as it is read under Classes, for whoever reads it without
  // taking it, such as the office or the counsellor (#619); the admin (#1051)
  // and the principal (20261128000000) take any, so open the register itself.
  { screen: "/classes/sections/[sectionId]/attendance", words: REGISTER_WORDS, aboutSection: true, insteadOf: "/sections/[sectionId]/attendance", withoutSection: UNNAMED_REGISTER_WORDS },
  { screen: "/marks/sections/[sectionId]", words: ["results", "marks"], aboutSection: true },
  { screen: "/remarks/sections/[sectionId]", words: ["remarks"], aboutSection: true },
  { screen: "/report-cards/[sectionId]", words: ["report cards"], aboutSection: true },
  { screen: "/classes/sections/[sectionId]", words: [""], aboutSection: true },
  { screen: "/classes/sections/[sectionId]/children", words: ["children", "students"], aboutSection: true },
  { screen: "/classes/sections/[sectionId]/teachers", words: ["teachers"], aboutSection: true },
];

/** Words that only ask to go somewhere. */
const ONLY_GOING = new Set(["open", "go", "to", "take", "me", "show", "the", "page", "screen", "please", "bring", "up", "can", "you", "of", "for"]);

/** Words that ask to go somewhere: only a request with one is read as a spoken request. */
const GOING = new Set(["open", "go", "show", "take", "bring"]);

/**
 * Sounds a speaker makes that are never words: left out wherever they fall
 * in a spoken request, before it is counted or matched.
 */
const SPOKEN_SOUNDS = new Set(["um", "umm", "uh", "uhh", "er", "erm", "hmm", "ah"]);

/**
 * Words a speaker says before a request starts ("Okay, so, Rahat, open ..."):
 * left out only there, since later in a question they can carry its sense
 * ("8-B okay?" asks something; it does not name 8-B's page). "Rahat" is said
 * to the bar, not about a page.
 */
const SPOKEN_OPENERS = new Set(["rahat", "hey", "okay", "ok", "so", "just", "kindly"]);

/** At most this many words, less what a speaker says around a request: a longer question asks for more than a page. */
const MOST_WORDS = 8;

export type PageMatch = { screen: string; href: string; title: string };

/**
 * Rahat's question when a request names a Section's page but no Section and
 * the page opens for more than one: `links` holds a button to each, or none
 * when more open than an answer shows.
 */
/**
 * Rahat's own "Which Section?", with a button to each Section's page. When it
 * asks again because a reply named more than one Section offered, `about` is
 * the request it still answers, which the bar sends back with the next reply.
 */
export type PageChoice = { ask: string; links: { href: string; title: string }[]; about?: string };

/** The most Sections offered as buttons: as many as one answer shows (MAX_LINKS in socket.ts). */
export const MOST_CHOICES = 3;

/**
 * The question as words: lower case, possessives and punctuation gone, a
 * hyphen kept inside a word. Letters of any script stay, so a Section called
 * "4-अ" can be named.
 */
export function pageWords(question: string): string[] {
  return question
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/'s\b|s'(?=\s|$)/g, (m) => (m === "'s" ? "" : "s"))
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter((w) => w.length > 0);
}

/**
 * The question's words, and whether it asks to go somewhere; when it does,
 * less what a speaker says around a request: sounds anywhere, openers before
 * the request starts, and "back" in "go back to".
 */
function saidWords(question: string): { words: string[]; going: boolean } {
  const all = pageWords(question);
  if (!all.some((w) => GOING.has(w))) return { words: all, going: false };
  const words = all.filter((w) => !SPOKEN_SOUNDS.has(w));
  let start = 0;
  while (start < words.length && SPOKEN_OPENERS.has(words[start])) start++;
  return { words: words.slice(start).filter((w, i, rest) => !(w === "back" && rest[i - 1] === "go")), going: true };
}

/**
 * Words that only say the next word is a Section's label: "class 8-B", "section 4 a", and the
 * other words a school may use for Class (`CLASS_WORDS` in lib/settings/registry.ts): "Standard 8-B".
 */
const BEFORE_A_SECTION = new Set(["class", "grade", "standard", "std", "section"]);

/** Class numbers as they are said, for a Section's label spoken as words. */
const NUMBER_WORDS: Readonly<Record<string, string>> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
};

/** A word with a Class number said as a word at its start, as its figure: "eight" is "8", "eight-b" is "8-b". */
export function figureOf(word: string): string {
  const [head, ...tail] = word.split("-");
  return Object.hasOwn(NUMBER_WORDS, head) ? [NUMBER_WORDS[head], ...tail].join("-") : word;
}

/** A word of a Section's name: a run of letters (with their vowel signs) or numbers, of any script. */
const NAME_PART = /[\p{L}\p{M}\p{N}]+/gu;

/**
 * Whether two words side by side are two numbers of one kind, which joined would read as a
 * third: figures ("1", "2") or Roman numerals ("I", "II"). A figure beside a numeral ("8 I") is
 * no number when joined, so "8I" stays 8-I's.
 */
const twoNumbers = (before: string, word: string) => (/\p{N}$/u.test(before) && /^\p{N}/u.test(word)) || (isRomanClass(before) && isRomanClass(word));

/**
 * A Section's name as Rahat compares it, word by word: its letters and
 * numbers in order, in capitals, with what stands between them left out, so
 * "4-A", "4 a" and "4A" are one name, and "St Mary's" is "St Marys". Two
 * numbers one after the other stay two, with a mark between them, so "Class
 * 1, 2" is never Class 12, "1, 1-A" never 11-A (#1818) and "Class I, II"
 * never Class III (part 62's first reading of #1831), while VIII-I is still
 * "VIII I".
 */
function nameKey(words: string): string {
  const parts = words.normalize("NFC").toUpperCase().match(NAME_PART) ?? [];
  return parts.reduce((key, part, i) => key + (i > 0 && twoNumbers(parts[i - 1], part) ? "·" : "") + part, "");
}

/**
 * A Section's name with its Class, written in Roman numerals or as a word, as
 * a figure: "VIII-B" as "8-B", "Class IV" as "Class 4", "Standard IX" as
 * "Standard 9", after any of the words a school may use for Class (`CLASS_WORDS`
 * in lib/settings/registry.ts, and "Std" as results.ts reads it); none when its
 * Class is a figure already or is no number ("LKG-A", "4-A").
 */
function classAsFigure(label: string): string[] {
  const m = label.match(/^((?:class|grade|standard|std\.?)\s+)?(\p{L}+)(?=$|[^\p{L}\p{M}])(.*)$/isu);
  const figure = m ? classNumber(m[2], true) : null;
  return figure === null ? [] : [`${m![1] ?? ""}${figure}${m![3]}`];
}

/** A Section with the ways its name may be written: as written, and with its Class as a figure. */
type Named = { section: SectionRef; own: readonly string[]; figured: readonly string[] };

/**
 * The Sections with the ways each name may be written: as the school writes
 * it and, for a request, as a request is read, with a possessive's "'s" gone
 * ("4-St Mary's" as "4-St Mary"), since "Open 4-St Mary's register" loses it
 * too; and each with its Class as a figure (#1813).
 */
function namesOf(sections: readonly SectionRef[], asRequested: boolean): Named[] {
  const keys = (names: readonly string[]) => [...new Set(names.map(nameKey).filter((k) => k.length > 0))];
  return sections.map((section) => {
    const written = asRequested ? [section.label, pageWords(section.label).join(" ")] : [section.label];
    return { section, own: keys(written), figured: keys(written.flatMap(classAsFigure)) };
  });
}

/**
 * Of these Sections, those whose whole name these words are. Words that
 * write a Section's name as the school writes it, spacing and marks aside,
 * name that Section ("8-B" beside VIII-B). Only when they write none so are
 * they read with a Class said as a word as its figure, when `figured`
 * ("eight B"), and compared with names whose Class is in Roman numerals too
 * ("8-B" for VIII-B), and then they may name more than one.
 */
function namedBy(names: readonly Named[], words: readonly string[], figured: boolean): SectionRef[] {
  const written = nameKey(words.join(" "));
  if (written.length === 0) return [];
  const exact = names.filter((n) => n.own.includes(written));
  if (exact.length > 0) return exact.map((n) => n.section);
  const said = new Set([written, ...(figured ? [nameKey(words.map(figureOf).join(" "))] : [])]);
  return names.filter((n) => [...n.own, ...n.figured].some((k) => said.has(k))).map((n) => n.section);
}

/**
 * The Section a question names and the words left without it; `section` null
 * when none, "many" when more than one. Each place in the question is read
 * for the longest whole name that starts there, so "4-Rani Lakshmi" is read
 * before 4-Rani (#1813); words that name more than one Section ("8-A" beside
 * "8-A+") name many.
 */
function sectionIn(words: string[], sections: readonly SectionRef[], going: boolean): { section: SectionRef | null | "many"; rest: string[] } {
  const names = namesOf(sections, true);
  const found: SectionRef[] = [];
  const rest: string[] = [];
  for (let i = 0; i < words.length; ) {
    let fits: SectionRef[] = [];
    let size = 0;
    for (let n = Math.min(MOST_WORDS, words.length - i); n > 0 && fits.length === 0; n--) {
      fits = namedBy(names, words.slice(i, i + n), going);
      size = n;
    }
    if (fits.length === 0) {
      rest.push(words[i]);
      i += 1;
      continue;
    }
    found.push(...fits);
    // "class 8-B", "section 4 a": the word before only says a Section's name follows.
    if (BEFORE_A_SECTION.has(rest[rest.length - 1] ?? "")) rest.pop();
    i += size;
  }
  const distinct = new Set(found.map((s) => s.id));
  return { section: distinct.size === 0 ? null : distinct.size === 1 ? found[0] : "many", rest };
}

/**
 * Whether a question is short enough to name a page, read before anything
 * else: with no router (socket.ts) every question is tried, and a longer one
 * should not cost the reads of the person's Sections and menu.
 */
export function mayNamePage(question: string): boolean {
  const { words } = saidWords(question);
  return words.length > 0 && words.length <= MOST_WORDS;
}

/** Of some Sections, those whose page the person may open, asked the way the page itself asks it. */
export type OpensPage = (screen: string, sectionIds: readonly string[]) => Promise<readonly string[]>;

/** Of the pages that open, those left once a page that stands in for another that also opens is set aside. */
const actedOn = (open: readonly PageWords[]) => open.filter((p) => !p.insteadOf || !open.some((o) => o.screen === p.insteadOf));

/** What the page match is handed: the school, the person's Sections and places, and the pages' own check. */
type MatchContext = { school: string; sections: readonly SectionRef[]; reach: QuickLinkReach; opens: OpensPage };

/** A Section Rahat offers in its "Which Section?", with the page it opens. */
type Offered = { section: SectionRef; page: PageMatch };

/**
 * The page a question asks to go to, when it is exactly one the person has;
 * Rahat's question when it asks for the attendance register, names no
 * Section and the register opens for several of theirs; otherwise null.
 * `after`: the request Rahat last asked "Which Section?" about, sent back by
 * the bar with the next words, which may answer it.
 */
export async function matchPage(question: string, { after = null, ...ctx }: MatchContext & { after?: string | null }): Promise<PageMatch | PageChoice | null> {
  if (after) {
    const answer = await sectionReply(question, after, ctx);
    if (answer) return answer;
  }
  return (await requestPage(question, ctx)).found;
}

/** The page a request asks for, with the Sections Rahat offers when it asks "Which Section?" (none otherwise). */
async function requestPage(question: string, { school, sections, reach, opens }: MatchContext): Promise<{ found: PageMatch | PageChoice | null; offered: readonly Offered[] }> {
  const only = (found: PageMatch | PageChoice | null) => ({ found, offered: [] });
  if (!mayNamePage(question)) return only(null);
  const { words, going } = saidWords(question);
  const { section, rest } = sectionIn(words, sections, going);
  if (section === "many") return only(null);
  const phrase = rest.filter((w) => !ONLY_GOING.has(w)).join(" ");
  const named = (aboutSection: boolean) => PAGE_WORDS.filter((p) => Boolean(p.aboutSection) === aboutSection && p.words.includes(phrase) && reachesScreen(p.screen, reach));
  if (section) {
    const asked = named(true);
    const open = (await Promise.all(asked.map(async (p) => ((await opens(p.screen, [section.id])).includes(section.id) ? [p] : [])))).flat();
    const pages = actedOn(open);
    return only(pages.length === 1 ? sectionPage(school, pages[0].screen, section) : null);
  }
  const pages = actedOn(named(false));
  if (pages.length > 0) {
    if (pages.length !== 1) return only(null);
    const { screen } = pages[0];
    const href = hrefFor(school, screen, null);
    const title = screen === "/" ? "Home" : SCREEN_TITLES[screen];
    return only(href && title ? { screen, href, title } : null);
  }
  // No page without a Section answers to these words: a request to go to the register that names no Section.
  if (!going) return only(null);
  const unnamed = PAGE_WORDS.filter((p) => p.aboutSection && p.withoutSection?.includes(phrase) && reachesScreen(p.screen, reach));
  const offered = await sectionsOffered(school, sections, unnamed, opens);
  return { found: whichOf(offered), offered: offered.length > 1 ? offered : [] };
}

/** At most this many characters in a reply to "Which Section?": a longer one is cut off before any of it is read, and is a question of its own. */
const MOST_REPLY_CHARS = 80;

/**
 * A reply's words, as the bar's request is read: in small letters, with the
 * marks around each word, the sounds a speaker makes ("umm") and the words
 * said before it starts ("Okay, Rahat, ...") left out. Its words are kept as
 * typed, so "4-St Mary's" stays whole.
 */
function replyWords(reply: string): string[] {
  const words = reply
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ""))
    .filter((w) => w.length > 0 && !SPOKEN_SOUNDS.has(w));
  let start = 0;
  while (start < words.length && SPOKEN_OPENERS.has(words[start])) start++;
  return words.slice(start);
}

/** Whether a reply is short enough, and has words enough, to be read as an answer to "Which Section?". */
export function mayReply(reply: string): boolean {
  return reply.length <= MOST_REPLY_CHARS && replyWords(reply).length > 0;
}

/**
 * A reply to Rahat's "Which Section?" for `after`, the request it asked
 * about: that request's page for the one Section Rahat offered whose whole
 * name the reply is, as written ("4-St Mary's", "VIIIB", "4 a" for 4-A) or
 * with its Class said as a word ("eight B"); the question again with only
 * the Sections it names when it names more than one ("8-A" in a school with
 * 8-A and 8-A+); otherwise null, and the reply is a question of its own.
 */
async function sectionReply(reply: string, after: string, ctx: MatchContext): Promise<PageMatch | PageChoice | null> {
  if (!mayReply(reply)) return null;
  const { offered } = await requestPage(after, ctx);
  const fits = new Set(namedBy(namesOf(offered.map((o) => o.section), false), replyWords(reply), true).map((s) => s.id));
  const answer = whichOf(offered.filter((o) => fits.has(o.section.id)));
  return answer && "ask" in answer ? { ...answer, about: after } : answer;
}

/** A Section's page as the bar opens it, called as Quick links call it. */
function sectionPage(school: string, screen: string, section: SectionRef): PageMatch | null {
  const href = hrefFor(school, screen, section.id);
  const title = titleAbout(screen, section.label);
  return href && title ? { screen, href, title } : null;
}

/**
 * For a request for one of these Section's pages that names no Section, the
 * Sections it opens for, each with its page; a register the person takes
 * comes first. Each page is asked once for every Section.
 */
async function sectionsOffered(school: string, sections: readonly SectionRef[], asked: readonly PageWords[], opens: OpensPage): Promise<Offered[]> {
  if (asked.length === 0 || sections.length === 0) return [];
  const ids = sections.map((s) => s.id);
  const openFor = new Map(await Promise.all(asked.map(async (p) => [p.screen, new Set(await opens(p.screen, ids))] as const)));
  const found = sections.flatMap((s) => {
    const pages = actedOn(asked.filter((p) => openFor.get(p.screen)!.has(s.id)));
    const page = pages.length === 1 ? sectionPage(school, pages[0].screen, s) : null;
    return page ? [{ section: s, page, actsOn: !pages[0].insteadOf }] : [];
  });
  // The register a principal takes comes before the many they only read, as one Section's page does before its stand-in.
  const theirs = found.some((f) => f.actsOn) ? found.filter((f) => f.actsOn) : found;
  return theirs.map(({ section, page }) => ({ section, page }));
}

/** The page for the one Section offered, Rahat's question when there are more, null when there are none. */
function whichOf(theirs: readonly Offered[]): PageMatch | PageChoice | null {
  if (theirs.length === 0) return null;
  if (theirs.length === 1) return theirs[0].page;
  if (theirs.length <= MOST_CHOICES) return { ask: BAR_WORDS.whichSection, links: theirs.map(({ page }) => ({ href: page.href, title: page.title })) };
  return { ask: BAR_WORDS.nameSection(theirs[0].section.label), links: [] };
}
