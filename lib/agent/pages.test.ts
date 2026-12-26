import { describe, expect, it } from "vitest";
import { SCREEN_TITLES, titleAbout, type QuickLinkReach } from "@/lib/habits/quick-links";
import { hrefFor } from "@/lib/habits/screens";
import scripts from "@/lib/speech/trial/scripts.json";
import { figureOf, matchPage, mayNamePage, MOST_CHOICES, PAGE_WORDS, pageWords, type OpensPage } from "./pages";
import { MAX_LINKS } from "./socket";

const SECTIONS = [
  { id: "s-4a", label: "4-A" },
  { id: "s-4b", label: "4-B" },
  { id: "s-8b", label: "8-B" },
  { id: "s-9", label: "Class 9" },
  { id: "s-5ah", label: "5-अ" },
];

const NONE: QuickLinkReach = {
  isAdmin: false,
  runsAdmissions: false,
  isClassTeacher: false,
  seesClasses: false,
  usesMarks: false,
  setsHomework: false,
  writesRemarks: false,
  writesNotices: false,
  looksAfterSalaries: false,
  keepsFees: false,
  keepsTransport: false,
  arrangesCover: false,
  entersTimetable: false,
  followsBoard: false,
};
const TEACHER: QuickLinkReach = { ...NONE, isClassTeacher: true, usesMarks: true, setsHomework: true, writesRemarks: true };
const PRINCIPAL: QuickLinkReach = { ...NONE, seesClasses: true, writesNotices: true, runsAdmissions: true };
const ADMIN: QuickLinkReach = { ...NONE, isAdmin: true, seesClasses: true, runsAdmissions: true };

/** The pages' own check: a teacher takes any Section's attendance, and so do the admin and the principal; here `takes(false)` stands for whoever reads the register without taking it, such as the office or the counsellor. */
const REGISTER = "/sections/[sectionId]/attendance";
const takes = (yes: boolean): OpensPage => async (screen, ids) => (screen !== REGISTER || yes ? ids : []);
/** The same check for someone who takes the attendance registers of these Sections alone, such as a teacher of two Sections. */
const takesOnly =
  (...mine: string[]): OpensPage =>
  async (screen, ids) =>
    screen === REGISTER ? ids.filter((id) => mine.includes(id)) : ids;

const match = (question: string, reach: QuickLinkReach, opens: OpensPage = takes(reach === TEACHER)) =>
  matchPage(question, { school: "dev-school", sections: SECTIONS, reach, opens });
/** The title of the page a match opens; null for none, and for Rahat's "Which Section?", which opens nothing. */
const opensTitle = (m: Awaited<ReturnType<typeof match>>) => (m && "title" in m ? m.title : null);

describe("going to a page with no model", () => {
  it("opens a Section's read-only attendance page for the principal and the admin, and never for Mrs Das (office), who has it by a link only (audit F-035; Harsh, 5 December 2026)", async () => {
    const readOnly = { screen: "/classes/sections/[sectionId]/attendance", href: "/dev-school/classes/sections/s-4a/attendance", title: "Attendance in 4-A" };
    expect(await match("open 4-A attendance", PRINCIPAL, takes(false))).toEqual(readOnly);
    expect(await match("open 4-A attendance", ADMIN, takes(false))).toEqual(readOnly);
    const office: QuickLinkReach = { ...NONE, writesNotices: true };
    expect(await match("open 4-A attendance", office, takes(false))).toBeNull();
  });

  it("opens a Section's register, however the Section is written", async () => {
    const register = { screen: "/sections/[sectionId]/attendance", href: "/dev-school/sections/s-8b/attendance", title: "8-B register" };
    expect(await match("Open 8-B's register", TEACHER)).toEqual(register);
    expect(await match("open 8B’s register", TEACHER)).toEqual(register);
    expect(await match("take me to class 8 b register", TEACHER)).toEqual(register);
    expect(await match("Show me the attendance register of 8-B please", TEACHER)).toEqual(register);
    expect(await match("open 5-अ register", TEACHER)).toMatchObject({ href: "/dev-school/sections/s-5ah/attendance", title: "5-अ register" });
  });

  it("opens People when Sunita (teacher) asks for staff or colleagues, and School set-up's Staff when Anita (admin) asks for staff (Harsh's answer (a), 14 December 2026)", async () => {
    const list = { screen: "/staff", href: "/dev-school/staff", title: "People" };
    expect(await match("people", TEACHER)).toEqual(list);
    expect(await match("staff", TEACHER)).toEqual(list);
    expect(await match("open colleagues", TEACHER)).toEqual(list);
    expect(await match("all staff", PRINCIPAL)).toEqual(list);
    expect(await match("staff", ADMIN)).toMatchObject({ screen: "/admin/staff", href: "/dev-school/admin/staff" });
  });

  it("opens the person's own pages by their names", async () => {
    expect(await match("take me to the notices page", PRINCIPAL)).toEqual({ screen: "/notices", href: "/dev-school/notices", title: "Notices" });
    expect(await match("Show me School set-up", ADMIN)).toEqual({ screen: "/admin", href: "/dev-school/admin", title: "School set-up" });
    expect(await match("school setup", ADMIN)).toMatchObject({ screen: "/admin" });
    expect(await match("Home", NONE)).toEqual({ screen: "/", href: "/dev-school", title: "Home" });
    expect(await match("open my class", TEACHER)).toEqual({ screen: "/your-class", href: "/dev-school/your-class", title: "Your Class" });
    expect(await match("the calendar", NONE)).toMatchObject({ screen: "/calendar", title: "Calendar" });
    expect(await match("open my calendar", NONE)).toMatchObject({ screen: "/calendar", title: "Calendar" });
    expect(await match("open marks", TEACHER)).toMatchObject({ screen: "/marks", title: "Marks" });
  });

  it("opens Cover only for whoever arranges cover, as the side menu shows it", async () => {
    expect(await match("open substitution", { ...NONE, arrangesCover: true })).toEqual({ screen: "/cover", href: "/dev-school/cover", title: "Substitution" });
    expect(await match("arrange substitutions", { ...NONE, arrangesCover: true })).toMatchObject({ screen: "/cover" });
    expect(await match("open substitution", NONE)).toBeNull();
  });

  it("opens a Section's own pages for whoever reaches them", async () => {
    expect(await match("open 8-B", PRINCIPAL)).toEqual({ screen: "/classes/sections/[sectionId]", href: "/dev-school/classes/sections/s-8b", title: "8-B" });
    expect(await match("open class 9", PRINCIPAL)).toMatchObject({ href: "/dev-school/classes/sections/s-9", title: "Class 9" });
    expect(await match("4-A children", PRINCIPAL)).toMatchObject({ title: "Children of 4-A" });
    // The principal reaches a Section's results through Classes.
    expect(await match("8-B marks", PRINCIPAL)).toMatchObject({ screen: "/marks/sections/[sectionId]", title: "Results, 8-B" });
  });

  it("opens the register the person can see: the principal's under Classes, a teacher's to take (#619)", async () => {
    expect(await match("Open 8-B's register", PRINCIPAL)).toEqual({
      screen: "/classes/sections/[sectionId]/attendance",
      href: "/dev-school/classes/sections/s-8b/attendance",
      title: "Attendance in 8-B",
    });
    expect(await match("4-A attendance", ADMIN)).toMatchObject({ screen: "/classes/sections/[sectionId]/attendance", title: "Attendance in 4-A" });
    // Someone who may open both is taken to the register they act on.
    expect(await match("Open 8-B's register", PRINCIPAL, takes(true))).toMatchObject({ screen: REGISTER, title: "8-B register" });
    // Neither page lets them in: the model answers.
    expect(await match("Open 8-B's register", NONE)).toBeNull();
  });

  it("leaves a Section's page that would turn the person away for the model to answer", async () => {
    const notTheirs: OpensPage = async (screen, ids) => (screen !== "/remarks/sections/[sectionId]" ? ids : []);
    expect(await match("8-B remarks", TEACHER, notTheirs)).toBeNull();
    expect(await match("8-B remarks", TEACHER)).toMatchObject({ screen: "/remarks/sections/[sectionId]" });
  });

  it("leaves a page the person's menu does not lead to for the model to answer", async () => {
    expect(await match("take me to the notices page", TEACHER)).toBeNull();
    expect(await match("Show me School set-up", PRINCIPAL)).toBeNull();
    expect(await match("open 8-B", TEACHER)).toBeNull();
    expect(await match("open my class", NONE)).toBeNull();
    expect(await match("admissions", TEACHER)).toBeNull();
  });

  it("leaves anything that asks for more than one page to the model", async () => {
    expect(await match("open 4-A and 4-B register", TEACHER)).toBeNull();
    expect(await match("open the register and mark Aarav absent", TEACHER)).toBeNull();
    expect(await match("who is absent in 4-A today", TEACHER)).toBeNull();
    expect(await match("open 7-C register", TEACHER)).toBeNull();
    expect(await match("open", TEACHER)).toBeNull();
    expect(await match("register", TEACHER)).toBeNull();
    expect(await match("please can you open the 4-A attendance register page now", TEACHER)).toBeNull();
    expect(await match("", TEACHER)).toBeNull();
  });

  it("reads a spoken request the same, less the sounds and words said around it", async () => {
    const register = { screen: "/sections/[sectionId]/attendance", href: "/dev-school/sections/s-8b/attendance", title: "8-B register" };
    expect(await match("Umm, Rahat, open 8-B's register.", TEACHER)).toEqual(register);
    expect(await match("Okay so just open the register for 8-B, please.", TEACHER)).toEqual(register);
    expect(await match("Go back to the home page.", NONE)).toMatchObject({ screen: "/", title: "Home" });
    expect(await match("Hey Rahat, uh, take me to my class", TEACHER)).toMatchObject({ screen: "/your-class" });
    // Fillers do not make a request too long to name a page, and a long one stays too long.
    expect(mayNamePage("Umm, Rahat, okay, so, can you open the notices page")).toBe(true);
    expect(await match("please can you open the 4-A attendance register page now", TEACHER)).toBeNull();
    // Words that open a request are left out only there: later they can carry the question's sense.
    expect(await match("8-B okay?", PRINCIPAL)).toBeNull();
    expect(await match("open 8-B marks ok", PRINCIPAL)).toBeNull();
    expect(await match("so open 8-B marks", PRINCIPAL)).toMatchObject({ title: "Results, 8-B" });
    expect(await match("back", NONE)).toBeNull();
    // Only a request to go somewhere is read as spoken: a reply to Rahat's "Which Section?" stays a reply.
    expect(await match("Just 8-B", PRINCIPAL)).toBeNull();
    expect(await match("Okay, 8-B", PRINCIPAL)).toBeNull();
    expect(await match("Umm, 8-B", PRINCIPAL)).toBeNull();
    expect(await match("eight B", PRINCIPAL)).toBeNull();
    // "Rahat" alone, or only fillers, names nothing.
    expect(await match("Rahat", TEACHER)).toBeNull();
    expect(await match("umm okay", TEACHER)).toBeNull();
    expect(await match("umm, open", TEACHER)).toBeNull();
  });

  it("reads a Section's number said as a word as its figure", async () => {
    const register = { screen: "/sections/[sectionId]/attendance", href: "/dev-school/sections/s-8b/attendance", title: "8-B register" };
    expect(await match("Open the register for eight B", TEACHER)).toEqual(register);
    expect(await match("open eight-B register", TEACHER)).toEqual(register);
    expect(await match("take me to class eight b register", TEACHER)).toEqual(register);
    expect(await match("open class nine", PRINCIPAL)).toMatchObject({ href: "/dev-school/classes/sections/s-9", title: "Class 9" });
    expect(await match("show me four A children", PRINCIPAL)).toMatchObject({ title: "Children of 4-A" });
    // Not asked to go anywhere, a number word is a word.
    expect(await match("four A children", PRINCIPAL)).toBeNull();
    // A number no Section has, or a Section with no letter said, is not guessed.
    expect(await match("open seven C register", TEACHER)).toBeNull();
    expect(await match("open the register for four", TEACHER)).toBeNull();
    expect(figureOf("eight")).toBe("8");
    expect(figureOf("twelve-a")).toBe("12-a");
    expect(figureOf("eighteen")).toBe("eighteen");
    expect(figureOf("register")).toBe("register");
    // A word that is also a name inside JavaScript's objects is a word, not a number.
    expect(figureOf("constructor")).toBe("constructor");
    expect(figureOf("tostring-a")).toBe("tostring-a");
  });

  it("opens a page for the trial's spoken requests that name exactly one, and leaves the rest to the model", async () => {
    // The thirty requests every voice in the trial reads (lib/speech/trial/scripts.json),
    // as a Class teacher of 4-A and as the principal would have them opened.
    const requests = scripts.lines.filter((l) => l.part === "requests");
    expect(requests).toHaveLength(30);
    const opened = async (reach: QuickLinkReach) =>
      Object.fromEntries(
        (await Promise.all(requests.map(async (l) => [l.id, opensTitle(await match(l.text, reach))] as const))).filter(([, title]) => title !== null),
      );
    expect(await opened(TEACHER)).toEqual({
      "request-2": "4-A register",
      "request-3": "Your Class",
      "request-7": "Home",
      "request-11": "My details",
      "request-15": "Students",
      "request-24": "Home",
    });
    expect(await opened(PRINCIPAL)).toEqual({
      "request-2": "Attendance in 4-A",
      "request-7": "Home",
      "request-9": "Applications",
      "request-11": "My details",
      "request-15": "Students",
      "request-23": "Write notice",
      "request-24": "Home",
    });
  });

  it("reads the person's Sections and menu only for a question short enough to name a page", () => {
    expect(mayNamePage("Open 4-A's register")).toBe(true);
    expect(mayNamePage("notices")).toBe(true);
    expect(mayNamePage("please can you open the 4-A attendance register page now")).toBe(false);
    expect(mayNamePage("  ?! ")).toBe(false);
  });

  it("reads a question as words, keeping a Section's label whole", () => {
    expect(pageWords("Open 8-B's register!")).toEqual(["open", "8-b", "register"]);
    expect(pageWords("the teachers' list, please")).toEqual(["the", "teachers", "list", "please"]);
    expect(pageWords("  -- 5-अ -- ")).toEqual(["5-अ"]);
  });

  it("names every page once in each kind, by its Quick links title and address", () => {
    for (const aboutSection of [false, true]) {
      const words = PAGE_WORDS.filter((p) => Boolean(p.aboutSection) === aboutSection && !p.insteadOf).flatMap((p) => p.words);
      expect(new Set(words).size).toBe(words.length);
    }
    // A page that stands in for another answers to the same words.
    for (const p of PAGE_WORDS.filter((p) => p.insteadOf)) {
      expect(PAGE_WORDS.find((o) => o.screen === p.insteadOf)?.words, p.screen).toEqual(p.words);
    }
    for (const p of PAGE_WORDS) {
      const title = p.aboutSection ? titleAbout(p.screen, "4-A") : p.screen === "/" ? "Home" : SCREEN_TITLES[p.screen];
      expect(title, p.screen).toBeTruthy();
      expect(hrefFor("dev-school", p.screen, p.aboutSection ? "s-4a" : null), p.screen).not.toBeNull();
    }
  });
});

describe("a request for a Section's page that names no Section (#1583; the coordinator's answer, 22 December 2026)", () => {
  it("opens 4-A's attendance register when Sunita (teacher), who takes only 4-A's, says \"Rahat, open the register\"", async () => {
    const register = { screen: REGISTER, href: "/dev-school/sections/s-4a/attendance", title: "4-A register" };
    expect(await match("Rahat, open the register.", TEACHER, takesOnly("s-4a"))).toEqual(register);
    expect(await match("open the attendance register", TEACHER, takesOnly("s-4a"))).toEqual(register);
    expect(await match("Okay, umm, show me the attendance register", TEACHER, takesOnly("s-4a"))).toEqual(register);
  });

  it("leaves \"Show me the attendance\" and \"Take the attendance\" to Rahat's answer, which reads Mrs Rao (principal) the whole school's day and hears from a Class teacher who is absent", async () => {
    // With no Section named, only "register" and "attendance register" open it: "attendance" alone often asks for more (the reviewer's first reading of #1788).
    expect(await match("Show me the attendance", PRINCIPAL, takes(false))).toBeNull();
    expect(await match("Show me the attendance", TEACHER, takesOnly("s-4a"))).toBeNull();
    expect(await match("Take the attendance", TEACHER, takesOnly("s-4a"))).toBeNull();
    expect(await match("Okay, umm, show me the attendance", TEACHER, takesOnly("s-4a"))).toBeNull();
    // Named with its Section, "attendance" still opens that Section's register.
    expect(await match("show me 4-A attendance", TEACHER, takesOnly("s-4a"))).toMatchObject({ screen: REGISTER, title: "4-A register" });
  });

  it("asks Sunita (teacher) which Section, with a button for each, when Sunita takes 4-A's and 8-B's attendance registers and names neither", async () => {
    expect(await match("Rahat, open the register.", TEACHER, takesOnly("s-4a", "s-8b"))).toEqual({
      ask: "Which Section?",
      links: [
        { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
        { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
      ],
    });
  });

  it("asks Mrs Rao (principal), who reads every Section's attendance, to ask again with the Section's name when more open than an answer has buttons for, and that request opens it", async () => {
    const ask = { ask: 'Which Section? Ask again with its name, such as "Open 4-A\'s register".', links: [] };
    expect(await match("open the register", PRINCIPAL, takes(false))).toEqual(ask);
    expect(await match("show me the attendance register", PRINCIPAL, takes(false))).toEqual(ask);
    expect(await match("Open 4-A's register", PRINCIPAL, takes(false))).toMatchObject({ href: "/dev-school/classes/sections/s-4a/attendance", title: "Attendance in 4-A" });
    // A long name is asked for whole, and asked again that way it opens.
    const named = [
      { id: "s-4rlb", label: "4-Rani Lakshmi Bai" },
      { id: "s-4ss", label: "4-Sarojini" },
      { id: "s-5rlb", label: "5-Rani Lakshmi Bai" },
      { id: "s-6t", label: "6-Tagore" },
      { id: "s-4r", label: "4-Rani" },
      { id: "s-4rl", label: "4-Rani Lakshmi" },
    ];
    const long = (question: string) => matchPage(question, { school: "dev-school", sections: named, reach: PRINCIPAL, opens: takes(false) });
    expect(await long("open the register")).toEqual({ ask: 'Which Section? Ask again with its name, such as "Open 4-Rani Lakshmi Bai\'s register".', links: [] });
    expect(await long("Open 4-Rani Lakshmi Bai's register")).toMatchObject({ href: "/dev-school/classes/sections/s-4rlb/attendance", title: "Attendance in 4-Rani Lakshmi Bai" });
    expect(await long("open four Rani Lakshmi Bai register")).toMatchObject({ href: "/dev-school/classes/sections/s-4rlb/attendance" });
    // The shorter names inside it are Sections of their own, and the whole name said wins.
    expect(await long("Open 4-Rani's register")).toMatchObject({ href: "/dev-school/classes/sections/s-4r/attendance" });
    expect(await long("open four Rani Lakshmi register")).toMatchObject({ href: "/dev-school/classes/sections/s-4rl/attendance" });
    // As many buttons as an answer shows, and no more.
    expect(MOST_CHOICES).toBe(MAX_LINKS);
  });

  it("never joins a word Mrs Rao (principal) says twice into another Section's name: \"open the register for one, one A\" opens no attendance register in a school with 1-A, 11-A and Class 9", async () => {
    const sections = [
      { id: "s-1a", label: "1-A" },
      { id: "s-11a", label: "11-A" },
      { id: "s-9", label: "Class 9" },
    ];
    const ask = (question: string) => matchPage(question, { school: "dev-school", sections, reach: PRINCIPAL, opens: takes(false) });
    // It goes to the model, which can ask which Section she meant; before this change it opened nothing too.
    expect(await ask("open the register for one, one A")).toBeNull();
    expect(await ask("open the register for eleven A")).toMatchObject({ href: "/dev-school/classes/sections/s-11a/attendance" });
  });

  it("reads Sunita's (teacher) reply \"8-B\" to \"Which Section?\" as a question of its own, and never opens an attendance register Rahat guessed", async () => {
    // Rahat keeps no record of its question, so the reply goes on as words of its own (the coordinator, 23 December 2026).
    for (const reply of ["8-B", "eight B", "yes, 8-B", "the 8-B one", "8-B please"]) {
      expect(await match(reply, TEACHER, takesOnly("s-4a", "s-8b")), reply).toBeNull();
    }
    // The whole request with its Section opens that register, as Rahat's question for four or more asks.
    expect(await match("open 8-B's register", TEACHER, takesOnly("s-4a", "s-8b"))).toEqual({ screen: REGISTER, href: "/dev-school/sections/s-8b/attendance", title: "8-B register" });
    // For Mrs Rao (principal), who has the Classes page, the typed "8-B" is 8-B's own page there, as before, and no attendance register.
    const typed = await match("8-B", PRINCIPAL);
    expect(typed).toMatchObject({ href: "/dev-school/classes/sections/s-8b" });
    expect(await match("eight B", PRINCIPAL)).toBeNull();
  });

  it("gives Sunita (teacher) a button for each of exactly three attendance registers, and asks her to ask again with the name of one of four", async () => {
    const buttons = await match("open the register", TEACHER, takesOnly("s-4a", "s-4b", "s-8b"));
    expect(buttons).toEqual({
      ask: "Which Section?",
      links: [
        { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
        { href: "/dev-school/sections/s-4b/attendance", title: "4-B register" },
        { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
      ],
    });
    expect(await match("open the register", TEACHER, takesOnly("s-4a", "s-4b", "s-8b", "s-9"))).toEqual({ ask: 'Which Section? Ask again with its name, such as "Open 4-A\'s register".', links: [] });
  });

  it("takes Mrs Rao (principal), who also takes 8-B's attendance register, to it rather than asking among every register Mrs Rao only reads", async () => {
    expect(await match("open the register", PRINCIPAL, takesOnly("s-8b"))).toEqual({ screen: REGISTER, href: "/dev-school/sections/s-8b/attendance", title: "8-B register" });
  });

  it("leaves a request that asks to go nowhere, names nothing, or reaches no Section's page to the model", async () => {
    // A bare word may ask about attendance rather than for its page.
    expect(await match("register", TEACHER, takesOnly("s-4a"))).toBeNull();
    expect(await match("attendance", PRINCIPAL, takes(false))).toBeNull();
    // "Open" alone is not a Section's page.
    expect(await match("Rahat, open", PRINCIPAL, takes(false))).toBeNull();
    // Mrs Das (office) reads attendance without taking it and has no Classes page (#619).
    expect(await match("open the register", { ...NONE, writesNotices: true }, takes(false))).toBeNull();
    // A page with no Section of that name still comes first.
    expect(await match("open marks", TEACHER, takesOnly("s-4a"))).toMatchObject({ screen: "/marks" });
    // Only the attendance register is asked for with no Section: "the teachers" may mean the staff list, "results" every Section's.
    expect(await match("show me the teachers", PRINCIPAL, takes(false))).toBeNull();
    expect(await match("open results", PRINCIPAL, takes(false))).toBeNull();
    expect(await match("open the children", PRINCIPAL, takes(false))).toMatchObject({ screen: "/students" });
  });
});
