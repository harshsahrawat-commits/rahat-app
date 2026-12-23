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
 * 8-B" or "eight B" answering Rahat's "Which Section?" is not a request to
 * open 8-B's page.
 *
 * A request that asks to go to the attendance register but names no
 * Section ("Rahat, open the register") opens it for the one Section the
 * person may open it for, as the page itself asks it; a register they take
 * comes before those they only read under Classes. When it opens for two or
 * three Sections, Rahat asks "Which Section?" with a button to each, and
 * past that asks for the Section's name (#1583; the coordinator's answer,
 * 22 December 2026). Rahat's question is not kept in the chat, so the bar
 * sends the request it asked about with the next words (`after`): a reply
 * that names only a Section ("8-B", "umm, eight B") is that request with
 * the Section. Words that do not ask to go anywhere ("register") are read
 * as they are, and other Sections' pages ("the teachers", which may mean
 * the staff list) still need a Section.
 *
 * Pure: the Sections, the person's places and the pages' own check are
 * handed in.
 */

import { reachesScreen, SCREEN_TITLES, titleAbout, type QuickLinkReach } from "@/lib/habits/quick-links";
import { hrefFor } from "@/lib/habits/screens";
import { BAR_WORDS } from "./bar-words";
import { classNumber, findSection, type SectionRef } from "./tools/context";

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
  { screen: "/marks", words: ["marks", "mark sheets"] },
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
export type PageChoice = { ask: string; links: { href: string; title: string }[] };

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

/** Words that only say the next word is a Section's label: "class 8-B", "section 4 a". */
const BEFORE_A_SECTION = new Set(["class", "section"]);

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

/** The Section a label names, as written or, in a request to go somewhere, with a number said as a word read as its figure. */
function sectionCalled(sections: readonly SectionRef[], parts: readonly string[], going: boolean): SectionRef | null {
  const written = parts.join("");
  const figured = going ? parts.map(figureOf).join("") : written;
  return findSection(sections, written) ?? (figured === written ? null : findSection(sections, figured));
}

/** The Section a question names and the words left without it; `section` null when none, "many" when more than one. */
function sectionIn(words: string[], sections: readonly SectionRef[], going: boolean): { section: SectionRef | null | "many"; rest: string[] } {
  const found: SectionRef[] = [];
  const rest: string[] = [];
  const add = (s: SectionRef) => {
    found.push(s);
    if (BEFORE_A_SECTION.has(rest[rest.length - 1] ?? "")) rest.pop();
  };
  for (let i = 0; i < words.length; i++) {
    // "class 4" or "4 a": a Section's label written as two words.
    const pair = i + 1 < words.length ? sectionCalled(sections, [words[i], words[i + 1]], going) : null;
    const one = sectionCalled(sections, [words[i]], going);
    if (pair && !one) {
      add(pair);
      i += 1;
    } else if (one) {
      add(one);
    } else {
      rest.push(words[i]);
    }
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

/**
 * Words a reply to "Which Section?" may say around the Section's name and
 * still ask nothing more, wherever they fall: the register's own words
 * ("eight B's register", "the attendance register for 8-B") and "it's".
 */
const REPLY_ASIDE = new Set([...REGISTER_WORDS.flatMap((w) => w.split(" ")), "it", "is", "its", "that"]);

/**
 * Words a reply may say before the Section's name ("yes, 8-B", "class 8-B")
 * and after it ("the 4-A one"): set aside only when the reply as it is names
 * no Section, so "one A", "Class one" and a Section called "Class 9" are read
 * as they are said.
 */
const REPLY_BEFORE = new Set(["yes", "class", "section"]);
const REPLY_AFTER = new Set(["one"]);

/**
 * A name as words, read the same way for a Section's label and for a reply:
 * by pageWords, then a number and a letter joined ("8B") as two words.
 */
const nameWords = (name: string) => pageWords(name).flatMap((w) => w.match(/\p{N}+|[\p{L}\p{M}]+/gu) ?? []);

/**
 * Whether these words are a Section's whole name, word by word: the same
 * word, or the same Class number (so "eight", "8" and "VIII" are one, as
 * sectionNamedIn in ./tools/context.ts reads them). A letter of the label is
 * read as a number only where the reply says a number there, so "eight I"
 * names 8-I and "8-I" names VIII-I.
 */
function isWholeName(said: readonly string[], label: string): boolean {
  const name = nameWords(label);
  return (
    name.length === said.length &&
    name.every((w, i) => w === said[i] || (classNumber(said[i], false) !== null && classNumber(said[i], false) === classNumber(w, true)))
  );
}

/**
 * The one Section whose whole name these words are, "many" when they are the
 * whole name of more than one, or null. A school that writes one Class two
 * ways ("8-B", "VIII-B") is told apart as the reply writes it.
 */
function sectionNamed(said: readonly string[], sections: readonly SectionRef[]): SectionRef | "many" | null {
  if (said.length === 0) return null;
  const found = sections.filter((s) => isWholeName(said, s.label));
  if (found.length <= 1) return found[0] ?? null;
  return found.find((s) => nameWords(s.label).join(" ") === said.join(" ")) ?? "many";
}

/** Words a reply may say before a Section's name and after it: the register's own words, a request's going words, and "yes", "class" or "one". */
const saidBefore = (w: string) => SPOKEN_OPENERS.has(w) || ONLY_GOING.has(w) || REPLY_ASIDE.has(w) || REPLY_BEFORE.has(w);
const saidAfter = (w: string) => SPOKEN_OPENERS.has(w) || ONLY_GOING.has(w) || REPLY_ASIDE.has(w) || REPLY_AFTER.has(w);

/**
 * A reply to Rahat's "Which Section?": the Section, when the reply names one
 * and asks nothing more; otherwise null, and the reply is a question of its
 * own. The reply as said is tried first, then with the words said around a
 * name taken off its two ends one at a time, so a name that holds one of
 * them ("Class 9", "11-IT", "5-Rani of Jhansi") is read as Rahat asked for
 * it; "section" after a Class number ("Class 8 Section B") is tried last.
 * Sounds ("umm") are left out wherever they fall.
 */
function sectionReply(reply: string, sections: readonly SectionRef[]): SectionRef | null {
  const words = nameWords(reply).filter((w) => !SPOKEN_SOUNDS.has(w));
  const withoutSection = words.filter((w, i) => !(w === "section" && i > 0 && classNumber(words[i - 1], false) !== null));
  for (const said of withoutSection.length < words.length ? [words, withoutSection] : [words]) {
    for (let start = 0; start === 0 || (start < said.length && saidBefore(said[start - 1])); start++) {
      for (let end = said.length; end > start && (end === said.length || saidAfter(said[end])); end--) {
        const found = sectionNamed(said.slice(start, end), sections);
        if (found === "many") return null;
        if (found) return found;
      }
    }
  }
  return null;
}

/**
 * The page a question asks to go to, when it is exactly one the person has;
 * Rahat's question when it asks for the attendance register, names no
 * Section and the register opens for several of theirs; otherwise null.
 * `after`: the request Rahat last asked "Which Section?" about, sent back by
 * the bar with the next words.
 */
export async function matchPage(
  question: string,
  {
    school,
    sections,
    reach,
    opens,
    after = null,
  }: { school: string; sections: readonly SectionRef[]; reach: QuickLinkReach; opens: OpensPage; after?: string | null },
): Promise<PageMatch | PageChoice | null> {
  // A reply to "Which Section?" is the request it answers, about the Section it names (#1583); that request was
  // short enough to name a page, and the Section is added as found, so a long name never makes it too long.
  const answered = after && mayNamePage(after) ? sectionReply(question, sections) : null;
  if (!answered && !mayNamePage(question)) return null;
  const { words, going } = saidWords(answered ? after! : question);
  const { section, rest } = answered ? { section: answered, rest: words } : sectionIn(words, sections, going);
  if (section === "many") return null;
  const phrase = rest.filter((w) => !ONLY_GOING.has(w)).join(" ");
  const named = (aboutSection: boolean) => PAGE_WORDS.filter((p) => Boolean(p.aboutSection) === aboutSection && p.words.includes(phrase) && reachesScreen(p.screen, reach));
  if (section) {
    const asked = named(true);
    const open = (await Promise.all(asked.map(async (p) => ((await opens(p.screen, [section.id])).includes(section.id) ? [p] : [])))).flat();
    const pages = actedOn(open);
    return pages.length === 1 ? sectionPage(school, pages[0].screen, section) : null;
  }
  const pages = actedOn(named(false));
  if (pages.length > 0) {
    if (pages.length !== 1) return null;
    const { screen } = pages[0];
    const href = hrefFor(school, screen, null);
    const title = screen === "/" ? "Home" : SCREEN_TITLES[screen];
    return href && title ? { screen, href, title } : null;
  }
  // No page without a Section answers to these words: a request to go to the register that names no Section.
  if (!going) return null;
  const unnamed = PAGE_WORDS.filter((p) => p.aboutSection && p.withoutSection?.includes(phrase) && reachesScreen(p.screen, reach));
  return sectionUnnamed(school, sections, unnamed, opens);
}

/** A Section's page as the bar opens it, called as Quick links call it. */
function sectionPage(school: string, screen: string, section: SectionRef): PageMatch | null {
  const href = hrefFor(school, screen, section.id);
  const title = titleAbout(screen, section.label);
  return href && title ? { screen, href, title } : null;
}

/**
 * A request for one of these Section's pages that names no Section: the page
 * for the one Section it opens for, Rahat's question when it opens for more,
 * null when it opens for none. Each page is asked once for every Section.
 */
async function sectionUnnamed(school: string, sections: readonly SectionRef[], asked: readonly PageWords[], opens: OpensPage): Promise<PageMatch | PageChoice | null> {
  if (asked.length === 0 || sections.length === 0) return null;
  const ids = sections.map((s) => s.id);
  const openFor = new Map(await Promise.all(asked.map(async (p) => [p.screen, new Set(await opens(p.screen, ids))] as const)));
  const found = sections.flatMap((s) => {
    const pages = actedOn(asked.filter((p) => openFor.get(p.screen)!.has(s.id)));
    const page = pages.length === 1 ? sectionPage(school, pages[0].screen, s) : null;
    return page ? [{ section: s, page, actsOn: !pages[0].insteadOf }] : [];
  });
  // The register a principal takes comes before the many they only read, as one Section's page does before its stand-in.
  const theirs = found.some((f) => f.actsOn) ? found.filter((f) => f.actsOn) : found;
  if (theirs.length === 0) return null;
  if (theirs.length === 1) return theirs[0].page;
  if (theirs.length <= MOST_CHOICES) return { ask: BAR_WORDS.whichSection, links: theirs.map(({ page }) => ({ href: page.href, title: page.title })) };
  return { ask: BAR_WORDS.nameSection(theirs[0].section.label), links: [] };
}
