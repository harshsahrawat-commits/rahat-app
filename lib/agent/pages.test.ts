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
  registersBoard: false,
  isClassTeacher: false,
  seesClasses: false,
  usesMarks: false,
  setsHomework: false,
  writesRemarks: false,
  writesNotices: false,
  opensNotices: false,
  looksAfterSalaries: false,
  keepsFees: false,
  keepsTransport: false,
  keepsLibrary: false,
  opensMedicalRoom: false,
  arrangesCover: false,
  entersTimetable: false,
  followsBoard: false,
};
const TEACHER: QuickLinkReach = { ...NONE, isClassTeacher: true, usesMarks: true, setsHomework: true, writesRemarks: true };
const PRINCIPAL: QuickLinkReach = { ...NONE, seesClasses: true, writesNotices: true, opensNotices: true, runsAdmissions: true };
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
    const office: QuickLinkReach = { ...NONE, writesNotices: true, opensNotices: true };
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

  it("opens Board registration for whoever admits children at a CBSE school, and not for a teacher (Harsh, 22 December 2026)", async () => {
    const office: QuickLinkReach = { ...NONE, runsAdmissions: true, registersBoard: true };
    expect(await match("open board registration", office)).toEqual({ screen: "/students/board-registration", href: "/dev-school/students/board-registration", title: "Board registration" });
    expect(await match("CBSE registration", office)).toMatchObject({ screen: "/students/board-registration" });
    expect(await match("open board registration", TEACHER)).toBeNull();
    expect(await match("open board registration", { ...office, registersBoard: false })).toBeNull();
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

  it("asks Mrs Rao (principal), who reads every Section's attendance, to say or type the Section's name when more open than an answer has buttons for, and the whole request with it opens it", async () => {
    const ask = { ask: 'Which Section? Say or type its name, such as "4-A".', links: [] };
    expect(await match("open the register", PRINCIPAL, takes(false))).toEqual(ask);
    expect(await match("show me the attendance register", PRINCIPAL, takes(false))).toEqual(ask);
    expect(await match("Open 4-A's register", PRINCIPAL, takes(false))).toMatchObject({ href: "/dev-school/classes/sections/s-4a/attendance", title: "Attendance in 4-A" });
    // A long name is asked for whole, and the request with it opens it.
    const named = [
      { id: "s-4rlb", label: "4-Rani Lakshmi Bai" },
      { id: "s-4ss", label: "4-Sarojini" },
      { id: "s-5rlb", label: "5-Rani Lakshmi Bai" },
      { id: "s-6t", label: "6-Tagore" },
      { id: "s-4r", label: "4-Rani" },
      { id: "s-4rl", label: "4-Rani Lakshmi" },
    ];
    const long = (question: string) => matchPage(question, { school: "dev-school", sections: named, reach: PRINCIPAL, opens: takes(false) });
    expect(await long("open the register")).toEqual({ ask: 'Which Section? Say or type its name, such as "4-Rani Lakshmi Bai".', links: [] });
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

  it("reads Sunita's (teacher) bare \"8-B\" as a question of its own when the bar sends no request with it, and never opens an attendance register Rahat guessed", async () => {
    // Rahat keeps no record of its question: only the request the bar sends back makes words a reply.
    for (const reply of ["8-B", "eight B", "yes, 8-B", "the 8-B one", "8-B please"]) {
      expect(await match(reply, TEACHER, takesOnly("s-4a", "s-8b")), reply).toBeNull();
    }
    // The whole request with its Section opens that register.
    expect(await match("open 8-B's register", TEACHER, takesOnly("s-4a", "s-8b"))).toEqual({ screen: REGISTER, href: "/dev-school/sections/s-8b/attendance", title: "8-B register" });
    // For Mrs Rao (principal), who has the Classes page, the typed "8-B" is 8-B's own page there, as before, and no attendance register.
    const typed = await match("8-B", PRINCIPAL);
    expect(typed).toMatchObject({ href: "/dev-school/classes/sections/s-8b" });
    expect(await match("eight B", PRINCIPAL)).toBeNull();
  });

  it("gives Sunita (teacher) a button for each of exactly three attendance registers, and asks for the name of one of four", async () => {
    const buttons = await match("open the register", TEACHER, takesOnly("s-4a", "s-4b", "s-8b"));
    expect(buttons).toEqual({
      ask: "Which Section?",
      links: [
        { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
        { href: "/dev-school/sections/s-4b/attendance", title: "4-B register" },
        { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
      ],
    });
    expect(await match("open the register", TEACHER, takesOnly("s-4a", "s-4b", "s-8b", "s-9"))).toEqual({ ask: 'Which Section? Say or type its name, such as "4-A".', links: [] });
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

describe("a Section's name read word by word, with the Class number a word of its own (#1813, #1818)", () => {
  /** Mrs Rao (principal), who reads every Section's attendance register, asking among these Sections. */
  const asks = (question: string, labels: readonly string[]) =>
    matchPage(question, { school: "dev-school", sections: labels.map((label, i) => ({ id: `s${i}`, label })), reach: PRINCIPAL, opens: takes(false) });
  const opened = async (m: ReturnType<typeof asks>) => {
    const found = await m;
    return found && "title" in found ? found.title : found && "ask" in found ? found.ask : null;
  };

  it("opens 4-St Mary's attendance register for Mrs Rao (principal) however the apostrophe is written, and asks for it by its own name (#1813)", async () => {
    const names = ["4-St Mary's", "4-A", "4-B", "8-B"];
    expect(await opened(asks("open the register", names))).toBe('Which Section? Say or type its name, such as "4-St Mary\'s".');
    for (const question of ["Open 4-St Mary's register", "Open 4-St Marys register", "open the register for 4-St Mary's", "open 4 St Mary’s register"]) {
      expect(await opened(asks(question, names)), question).toBe("Attendance in 4-St Mary's");
    }
  });

  it("opens the longer of two names that begin alike, 4-Rani Lakshmi beside 4-Rani and 11-Science PCM beside 11-Science, and the shorter for its own name (#1813)", async () => {
    const names = ["4-Rani", "4-Rani Lakshmi", "11-Science", "11-Science PCM"];
    expect(await opened(asks("Open 4-Rani Lakshmi's register", names))).toBe("Attendance in 4-Rani Lakshmi");
    expect(await opened(asks("Open 4-Rani's register", names))).toBe("Attendance in 4-Rani");
    expect(await opened(asks("Open 11-Science PCM's register", names))).toBe("Attendance in 11-Science PCM");
    expect(await opened(asks("open eleven Science register", names))).toBe("Attendance in 11-Science");
  });

  it("opens VIII-B's attendance register in a school that writes its Classes in Roman numerals, for \"eight B\", \"8-B\" or \"VIII-B\" (#1813)", async () => {
    const names = ["IV-A", "VIII-A", "VIII-B", "IX-A"];
    for (const question of ["Open eight B's register", "Open 8-B's register", "Open VIII-B's register", "open the register for class eight b"]) {
      expect(await opened(asks(question, names)), question).toBe("Attendance in VIII-B");
    }
    expect(await opened(asks("Open nine A's register", names))).toBe("Attendance in IX-A");
    // A Class of one Section is called by its own name, "Class X" for Class 10.
    for (const question of ["open the register for class ten", "Open Class 10's register", "open class X register"]) {
      expect(await opened(asks(question, [...names, "Class X"])), question).toBe("Attendance in Class X");
    }
    // Typed, the figure names VIII-B's own page under Classes, as "8-B" names 8-B's.
    expect(await opened(asks("8-B", names))).toBe("VIII-B");
    // In a school that writes Class 8 both ways, "8-B" is 8-B, and "eight B" names both and opens neither.
    expect(await opened(asks("Open 8-B's register", ["8-B", "VIII-B"]))).toBe("Attendance in 8-B");
    expect(await opened(asks("Open eight B's register", ["8-B", "VIII-B"]))).toBeNull();
    // Not asked to go anywhere, a number word is still a word.
    expect(await opened(asks("eight B", names))).toBeNull();
  });

  it("never joins two numbers Mrs Rao (principal) says one after the other: \"open the register for Class 1, 2\" opens no attendance register, and never Class 12's (#1818)", async () => {
    const classes = Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`);
    for (const question of ["Open the register for Class 1, 2", "open the register for class one, two", "Open the register for Class one, one", "open class 1 2 register"]) {
      expect(await opened(asks(question, classes)), question).toBeNull();
    }
    expect(await opened(asks("Open the register for Class 12", classes))).toBe("Attendance in Class 12");
    expect(await opened(asks("open the register for class twelve", classes))).toBe("Attendance in Class 12");
    const sections = ["1-A", "2-A", "11-A", "12-A"];
    for (const question of ["Open the register for 1, 1-A", "Open the register for 1, 2-A", "open the register for one, one A", "open the register for 1 1 a"]) {
      expect(await opened(asks(question, sections)), question).toBeNull();
    }
    expect(await opened(asks("Open 12-A's register", sections))).toBe("Attendance in 12-A");
    expect(await opened(asks("open the register for twelve A", sections))).toBe("Attendance in 12-A");
  });

  it("never joins two Classes Mrs Rao (principal) names in Roman numerals: \"open the register for Class I, II\" opens no attendance register, and never Class III's (#1818; part 62's first reading of #1831)", async () => {
    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
    const classes = roman.map((r) => `Class ${r}`);
    for (const question of ["open the register for Class I, II", "open the register for Class I, I", "open the register for Class V, I", "open the register for Class X, I"]) {
      expect(await opened(asks(question, classes)), question).toBeNull();
    }
    expect(await opened(asks("open the register for Class III", classes))).toBe("Attendance in Class III");
    expect(await opened(asks("open the register for Class VI", classes))).toBe("Attendance in Class VI");
    // Classes the school calls by the numeral alone.
    expect(await opened(asks("open the register for Class I, II", roman))).toBeNull();
    const sections = roman.map((r) => `${r}-A`);
    for (const question of ["open the register for I, II-A", "open the register for I, I-A", "open the register for V, I-A", "open the register for X, II-A"]) {
      expect(await opened(asks(question, sections)), question).toBeNull();
    }
    expect(await opened(asks("open the register for III-A", sections))).toBe("Attendance in III-A");
    expect(await opened(asks("open the register for VI-A", sections))).toBe("Attendance in VI-A");
    // Section I of Class VIII is still VIII-I, however its two numerals are spaced.
    for (const question of ["open the register for VIII-I", "open the register for VIII I", "open the register for 8 I", "open the register for eight I"]) {
      expect(await opened(asks(question, ["VIII-A", "VIII-I", "IX-A"])), question).toBe("Attendance in VIII-I");
    }
  });

  it("opens a Class written in Roman numerals for its number whichever word the school uses for Class: Class, Grade or Standard (Std) (part 62's first reading of #1831)", async () => {
    const schools: [string, string, string[]][] = [
      ["Class", "Class IX", ["open the register for class nine", "open the register for Class 9", "open Class IX register"]],
      ["Grade", "Grade IX", ["open the register for grade nine", "open the register for Grade 9", "open Grade IX register"]],
      ["Standard", "Standard IX", ["open the register for Standard nine", "open the register for Standard 9", "open Standard IX register"]],
      ["Std", "Std IX", ["open the register for Std nine", "open the register for Std 9", "open Std IX register"]],
      ["Std.", "Std. IX", ["open the register for Std. nine", "open the register for std 9", "open Std. IX register"]],
    ];
    for (const [word, nine, questions] of schools) {
      for (const question of questions) {
        expect(await opened(asks(question, [`${word} VIII`, nine])), question).toBe(`Attendance in ${nine}`);
      }
      expect(await opened(asks("open the register for nine", [`${word} VIII`, nine]))).toBeNull();
    }
    // The school's word for Class before a Section's own name only says a Section follows, as "class" does.
    for (const question of ["open the register for class 8-B", "open the register for Grade 8-B", "open the register for Standard 8 B", "open the register for Std 8B"]) {
      expect(await opened(asks(question, ["8-A", "8-B", "9-A"])), question).toBe("Attendance in 8-B");
    }
  });

  it("opens Pre-Nursery-A's attendance register for \"Pre nursery A\", a name of three words written apart (#1818)", async () => {
    const names = ["Pre-Nursery-A", "Pre-Nursery-B", "Nursery-A"];
    for (const question of ["open the register for Pre nursery A", "Open Pre-Nursery-A's register", "open prenursery a register"]) {
      expect(await opened(asks(question, names)), question).toBe("Attendance in Pre-Nursery-A");
    }
    expect(await opened(asks("open the register for Nursery A", names))).toBe("Attendance in Nursery-A");
    expect(await opened(asks("open the register for L K G A", ["LKG-A", "LKG-B", "UKG-A"]))).toBe("Attendance in LKG-A");
  });
});

describe("a reply to Rahat's \"Which Section?\" (#1583; the coordinator, 23 December 2026: compared only with the Sections Rahat just offered, opened only when exactly one fits the whole reply)", () => {
  const REQUEST = "Rahat, open the register.";
  /** A reply to "Which Section?", with the request the bar sends back, among these Sections, as this person. */
  const reply = (words: string, labels: readonly string[], opens: OpensPage = async (_screen, ids) => ids, reach: QuickLinkReach = TEACHER, after: string = REQUEST) =>
    matchPage(words, { school: "dev-school", sections: labels.map((label, i) => ({ id: `s${i}`, label })), reach, opens, after });
  const opened = async (m: ReturnType<typeof reply>) => {
    const found = await m;
    return found && "title" in found ? found.title : found && "ask" in found ? `ASK ${found.links.map((l) => l.title).join(" / ")}` : null;
  };

  it("opens the Section Sunita (teacher), who takes 4-A's and 8-B's attendance registers, answers with by its whole name, typed or said", async () => {
    for (const words of ["8-B", "8b", "8 B", "eight B", "umm, eight B", "Okay, 8-B", "8-B.", "EIGHT-B"]) {
      expect(await opened(reply(words, ["4-A", "8-B"])), words).toBe("8-B register");
    }
    expect(await opened(reply("4-A", ["4-A", "8-B"]))).toBe("4-A register");
    expect(await opened(reply("four a", ["4-A", "8-B"]))).toBe("4-A register");
  });

  it("compares Sunita's (teacher) reply only with the Sections Rahat just offered her, so a Section of the school she does not take opens nothing", async () => {
    const sections = ["4-A", "4-B", "8-B", "Class 9"];
    const mine = takesOnly("s0", "s2");
    expect(await opened(reply("4-B", sections, mine))).toBeNull();
    expect(await opened(reply("Class 9", sections, mine))).toBeNull();
    expect(await opened(reply("8-B", sections, mine))).toBe("8-B register");
    // A school with both 8-B and VIII-B, where Sunita takes VIII-B's and 9-A's: among those two, "8-B" names VIII-B.
    expect(await opened(reply("8-B", ["8-B", "VIII-B", "9-A"], takesOnly("s1", "s2")))).toBe("VIII-B register");
  });

  it("reads a reply that says more than one offered Section's whole name as a question of its own", async () => {
    for (const words of ["yes, 8-B", "the 8-B one", "8-B please", "8-B on Monday", "not 8-B", "4-A and 8-B", "8-B's report card", "B", "8", "yes", "the one", "Who is absent today?"]) {
      expect(await opened(reply(words, ["4-A", "8-B"])), words).toBeNull();
    }
  });

  it("asks again, with a button to only those Sections, when the reply is the whole name of more than one Section Rahat offered", async () => {
    // 8-A and 8-A+ are written alike once their marks are set aside, so "8-A" names both and opens neither.
    for (const words of ["8-A", "8-A+", "eight A"]) {
      expect(await opened(reply(words, ["8-A", "8-A+", "8-B"])), words).toBe("ASK 8-A register / 8-A+ register");
    }
    // A school that writes Class 8 both ways: "eight B" names both, "VIII-B" only VIII-B.
    expect(await opened(reply("eight B", ["8-B", "VIII-B", "9-A"]))).toBe("ASK 8-B register / VIII-B register");
    expect(await opened(reply("VIII-B", ["8-B", "VIII-B", "9-A"]))).toBe("VIII-B register");
    // A name typed as the school writes it is that Section, and "8-B" is 8-B's.
    expect(await opened(reply("8-B", ["8-B", "VIII-B", "9-A"]))).toBe("8-B register");
  });

  it("asks again about Sunita's (teacher) own request, which the bar sends back with her next reply, and a request's own \"Which Section?\" about none", async () => {
    const again = await reply("eight B", ["8-B", "VIII-B", "9-A"]);
    expect(again && "ask" in again ? again.about : "no question").toBe(REQUEST);
    const first = await matchPage(REQUEST, { school: "dev-school", sections: [{ id: "s0", label: "8-B" }, { id: "s1", label: "VIII-B" }], reach: TEACHER, opens: async (_screen, ids) => ids });
    expect(first && "ask" in first ? first.about : "no question").toBeUndefined();
  });

  it("opens VIII-B's and IV-A's in a school that writes Roman numerals, for the Class said as a word or a figure, and V-B's for \"five B\"", async () => {
    for (const words of ["eight B", "8-B", "8 B", "VIII-B", "VIIIB", "viii b"]) {
      expect(await opened(reply(words, ["IV-A", "VIII-B", "V-B"])), words).toBe("VIII-B register");
    }
    expect(await opened(reply("four A", ["IV-A", "VIII-B", "V-B"]))).toBe("IV-A register");
    expect(await opened(reply("five B", ["IV-A", "VIII-B", "V-B"]))).toBe("V-B register");
    // A school that typed its Roman Classes in small letters: a one-letter "v" in its own label is still Class 5.
    expect(await opened(reply("five B", ["iv-a", "v-b"]))).toBe("v-b register");
  });

  it("opens a long or unusual name written whole, joined or spaced another way: 4-St Mary's, 4-Rani Lakshmi Bai, 5-Rani of Jhansi, LKG-A", async () => {
    const names = ["4-St Mary's", "4-Rani Lakshmi Bai", "5-Rani of Jhansi"];
    for (const words of ["4-St Mary's", "4-St Marys", "4 st marys"]) expect(await opened(reply(words, names)), words).toBe("4-St Mary's register");
    for (const words of ["4-Rani Lakshmi Bai", "4-Rani Lakshmibai", "four Rani Lakshmi Bai"]) expect(await opened(reply(words, names)), words).toBe("4-Rani Lakshmi Bai register");
    expect(await opened(reply("5-Rani of Jhansi", names))).toBe("5-Rani of Jhansi register");
    expect(await opened(reply("Rani Lakshmi Bai", names))).toBeNull();
    // A reply is the whole name: "4-St Mary" is not 4-St Mary's.
    expect(await opened(reply("4-St Mary", names))).toBeNull();
    // The speech service may write a name's letters apart: "L K G A".
    for (const words of ["LKGA", "lkg a", "LKG-A", "L K G A", "L.K.G. A"]) expect(await opened(reply(words, ["LKG-A", "VIII-A", "VIII-B"])), words).toBe("LKG-A register");
  });

  it("tells 9-I from \"the Class 9 one\", and 8-I from \"eight one\": the letter of a name is never read as a number", async () => {
    for (const words of ["the Class 9 one", "Class 9 one", "Class 9", "the 9 one"]) expect(await opened(reply(words, ["9-A", "9-H", "9-I"])), words).toBeNull();
    expect(await opened(reply("nine I", ["9-A", "9-H", "9-I"]))).toBe("9-I register");
    for (const words of ["eight I", "8 I", "8I", "8-I"]) expect(await opened(reply(words, ["8-A", "8-I", "8-V"])), words).toBe("8-I register");
    expect(await opened(reply("eight V", ["8-A", "8-I", "8-V"]))).toBe("8-V register");
    expect(await opened(reply("eight one", ["8-A", "8-I", "8-V"]))).toBeNull();
  });

  it("opens Class 9 and Class 8 Section B, names the school writes with a Class in them, for that whole name", async () => {
    for (const words of ["Class 9", "class nine"]) expect(await opened(reply(words, ["4-A", "Class 9"])), words).toBe("Class 9 register");
    expect(await opened(reply("yes, Class 9", ["4-A", "Class 9"]))).toBeNull();
    for (const words of ["Class 8 Section B", "class eight section b"]) expect(await opened(reply(words, ["Class 8 Section B", "Class 8 Section A"])), words).toBe("Class 8 Section B register");
    expect(await opened(reply("8 section B", ["Class 8 Section B", "Class 8 Section A"]))).toBeNull();
  });

  it("never reads Sunita's (teacher) reply \"Class 1, 2\" as Class 12, and opens 4-Rani's or 4-Rani Lakshmi's for its own whole name (#1813, #1818)", async () => {
    for (const words of ["Class 1, 2", "1, 2", "class one two", "Class 1 2"]) {
      expect(await opened(reply(words, ["Class 1", "Class 2", "Class 12"])), words).toBeNull();
    }
    expect(await opened(reply("Class 12", ["Class 1", "Class 2", "Class 12"]))).toBe("Class 12 register");
    expect(await opened(reply("class twelve", ["Class 1", "Class 2", "Class 12"]))).toBe("Class 12 register");
    for (const words of ["1, 1-A", "one, one A", "1 1 A"]) expect(await opened(reply(words, ["1-A", "11-A"])), words).toBeNull();
    expect(await opened(reply("4-Rani", ["4-Rani", "4-Rani Lakshmi"]))).toBe("4-Rani register");
    expect(await opened(reply("4-Rani Lakshmi", ["4-Rani", "4-Rani Lakshmi"]))).toBe("4-Rani Lakshmi register");
    expect(await opened(reply("Pre nursery A", ["Pre-Nursery-A", "Nursery-A"]))).toBe("Pre-Nursery-A register");
  });

  it("never reads Sunita's (teacher) reply \"Class I, II\" as Class III, nor \"8-I, II\" as 8-III: two Roman numerals stay two (part 62's first reading of #1831)", async () => {
    const classes = ["Class I", "Class II", "Class III", "Class V", "Class VI"];
    for (const words of ["Class I, II", "Class I, I", "Class V, I", "I, II"]) expect(await opened(reply(words, classes)), words).toBeNull();
    expect(await opened(reply("Class III", classes))).toBe("Class III register");
    expect(await opened(reply("class three", classes))).toBe("Class III register");
    for (const words of ["I, II-A", "V, I-A"]) expect(await opened(reply(words, ["I-A", "II-A", "III-A", "V-A", "VI-A"])), words).toBeNull();
    expect(await opened(reply("8-I, II", ["8-I", "8-II", "8-III"]))).toBeNull();
    expect(await opened(reply("8-III", ["8-I", "8-II", "8-III"]))).toBe("8-III register");
    for (const words of ["VIII-I", "VIII I", "8 I", "eight I"]) expect(await opened(reply(words, ["VIII-A", "VIII-I", "IX-A"])), words).toBe("VIII-I register");
  });

  it("opens Class IX, Grade IX or Standard IX for the reply that says its word for Class and its number (part 62's first reading of #1831)", async () => {
    expect(await opened(reply("class nine", ["Class VIII", "Class IX"]))).toBe("Class IX register");
    expect(await opened(reply("Grade 9", ["Grade VIII", "Grade IX"]))).toBe("Grade IX register");
    expect(await opened(reply("grade nine", ["Grade VIII", "Grade IX"]))).toBe("Grade IX register");
    for (const words of ["Standard nine", "Standard 9", "standard IX"]) expect(await opened(reply(words, ["Standard VIII", "Standard IX"])), words).toBe("Standard IX register");
    for (const words of ["Std 9", "std. nine"]) expect(await opened(reply(words, ["Std. VIII", "Std. IX"])), words).toBe("Std. IX register");
    // The reply is the whole name: the number alone is not Standard IX.
    expect(await opened(reply("nine", ["Standard VIII", "Standard IX"]))).toBeNull();
  });

  it("cuts a very long reply off before reading anything for it, so it is a question of its own", async () => {
    let asked = 0;
    const counting: OpensPage = async (_screen, ids) => {
      asked++;
      return ids;
    };
    const many = Array.from({ length: 40 }, (_, i) => `${(i % 12) + 1}-${"ABCD"[Math.floor(i / 12)]}`);
    for (const words of ["to ".repeat(1300), `8-B ${"to ".repeat(30)}`]) {
      expect(await opened(reply(words, many, counting))).toBeNull();
    }
    expect(asked).toBe(0);
    expect(await opened(reply("8-B", many, counting))).toBe("8-B register");
  });

  it("reads no reply when the request sent back no longer asks \"Which Section?\": it names a Section, asks for another page, or opens for one Section", async () => {
    expect(await opened(reply("8-B", ["4-A", "8-B"], undefined, TEACHER, "open 4-A's register"))).toBeNull();
    expect(await opened(reply("8-B", ["4-A", "8-B"], undefined, TEACHER, "open marks"))).toBeNull();
    expect(await opened(reply("8-B", ["4-A", "8-B"], takesOnly("s0"), TEACHER))).toBeNull();
    // Rahat opened 4-A's at once and asked nothing, so "4-A" next is a question of its own.
    expect(await opened(reply("4-A", ["4-A", "8-B"], takesOnly("s0"), TEACHER))).toBeNull();
  });

  it("opens 8-B's attendance for Mrs Rao (principal), asked to say or type the name among more registers than an answer has buttons for", async () => {
    const all = ["4-A", "4-B", "8-B", "Class 9", "5-अ"];
    expect(await opened(reply("8-B", all, takes(false), PRINCIPAL))).toBe("Attendance in 8-B");
    expect(await opened(reply("eight B", all, takes(false), PRINCIPAL))).toBe("Attendance in 8-B");
    expect(await opened(reply("5-अ", all, takes(false), PRINCIPAL))).toBe("Attendance in 5-अ");
  });
});

