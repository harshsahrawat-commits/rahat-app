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
 * the page asks it, as Quick links do (opensPage, app/[school]/quick-links.ts),
 * so Rahat never opens a page that turns the person away (#619). Two pages,
 * none, or one the person does not have: the model answers instead. The
 * pages' names and addresses are the Quick links' own (SCREEN_TITLES,
 * titleAbout, hrefFor), so a page is called the same everywhere.
 *
 * Pure: the Sections, the person's places and the pages' own check are
 * handed in.
 */

import { reachesScreen, SCREEN_TITLES, titleAbout, type QuickLinkReach } from "@/lib/habits/quick-links";
import { hrefFor } from "@/lib/habits/screens";
import { findSection, type SectionRef } from "./tools/context";

/**
 * A page and its words. `insteadOf` names the page this one stands in for:
 * it opens only for someone that page would turn away, so a person who may
 * open both is taken to the one they act on.
 */
type PageWords = { screen: string; words: readonly string[]; aboutSection?: true; insteadOf?: string };

const REGISTER_WORDS = ["register", "attendance", "attendance register"];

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
  { screen: "/memory", words: ["memory", "my memory", "diary", "my diary"] },
  { screen: "/me", words: ["my details", "my profile"] },
  { screen: "/admissions", words: ["admissions", "applications"] },
  { screen: "/admin", words: ["school set-up", "school setup", "set-up", "setup"] },
  { screen: "/admin/settings", words: ["school settings", "settings"] },
  { screen: "/admin/staff", words: ["staff", "staff list"] },
  { screen: "/sections/[sectionId]/attendance", words: REGISTER_WORDS, aboutSection: true },
  // The register as the principal and the admin read it, under Classes: they
  // do not take attendance, so the register itself turns them away (#619).
  { screen: "/classes/sections/[sectionId]/attendance", words: REGISTER_WORDS, aboutSection: true, insteadOf: "/sections/[sectionId]/attendance" },
  { screen: "/marks/sections/[sectionId]", words: ["results", "marks"], aboutSection: true },
  { screen: "/remarks/sections/[sectionId]", words: ["remarks"], aboutSection: true },
  { screen: "/report-cards/[sectionId]", words: ["report cards"], aboutSection: true },
  { screen: "/classes/sections/[sectionId]", words: [""], aboutSection: true },
  { screen: "/classes/sections/[sectionId]/children", words: ["children", "students"], aboutSection: true },
  { screen: "/classes/sections/[sectionId]/teachers", words: ["teachers"], aboutSection: true },
];

/** Words that only ask to go somewhere. */
const ONLY_GOING = new Set(["open", "go", "to", "take", "me", "show", "the", "page", "screen", "please", "bring", "up", "can", "you", "of", "for"]);

/** At most this many words: a longer question asks for more than a page. */
const MOST_WORDS = 8;

export type PageMatch = { screen: string; href: string; title: string };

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

/** Words that only say the next word is a Section's label: "class 8-B", "section 4 a". */
const BEFORE_A_SECTION = new Set(["class", "section"]);

/** The Section a question names and the words left without it; `section` null when none, "many" when more than one. */
function sectionIn(words: string[], sections: readonly SectionRef[]): { section: SectionRef | null | "many"; rest: string[] } {
  const found: SectionRef[] = [];
  const rest: string[] = [];
  const add = (s: SectionRef) => {
    found.push(s);
    if (BEFORE_A_SECTION.has(rest[rest.length - 1] ?? "")) rest.pop();
  };
  for (let i = 0; i < words.length; i++) {
    // "class 4" or "4 a": a Section's label written as two words.
    const pair = i + 1 < words.length ? findSection(sections, `${words[i]}${words[i + 1]}`) : null;
    const one = findSection(sections, words[i]);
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
  const words = pageWords(question);
  return words.length > 0 && words.length <= MOST_WORDS;
}

/** Whether the person may open a Section's page, asked the way the page itself asks it. */
export type OpensPage = (screen: string, sectionId: string) => Promise<boolean>;

/** The page a question asks to go to, when it is exactly one the person has; otherwise null. */
export async function matchPage(
  question: string,
  { school, sections, reach, opens }: { school: string; sections: readonly SectionRef[]; reach: QuickLinkReach; opens: OpensPage },
): Promise<PageMatch | null> {
  if (!mayNamePage(question)) return null;
  const words = pageWords(question);
  const { section, rest } = sectionIn(words, sections);
  if (section === "many") return null;
  const phrase = rest.filter((w) => !ONLY_GOING.has(w)).join(" ");
  const named = PAGE_WORDS.filter((p) => Boolean(p.aboutSection) === (section !== null) && p.words.includes(phrase) && reachesScreen(p.screen, reach));
  const open = section ? (await Promise.all(named.map(async (p) => ((await opens(p.screen, section.id)) ? [p] : [])))).flat() : named;
  const pages = open.filter((p) => !p.insteadOf || !open.some((o) => o.screen === p.insteadOf));
  if (pages.length !== 1) return null;
  const { screen } = pages[0];
  const href = hrefFor(school, screen, section ? section.id : null);
  const title = section ? titleAbout(screen, section.label) : screen === "/" ? "Home" : SCREEN_TITLES[screen];
  return href && title ? { screen, href, title } : null;
}
