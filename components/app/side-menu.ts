/**
 * The words and rules of the side menu down the left of every page, staff and
 * parent alike (components/app/MenuFrame.tsx). Decided by the owner on 7
 * October 2026, with the bell's place, beside the Rahat name, and the parents'
 * same menu decided on 26 October 2026; the whole design is
 * docs/product-look.md, "The side menu".
 *
 * Kept out of the component so a test can read them: vitest here cannot render
 * a component. Plain strings, written out in full, so Tailwind's source scan
 * sees every class.
 */

export const MENU_COPY = {
  /** The menu's name, read by a screen reader. */
  label: "Main menu",
  /** The Rahat name at the top, which leads home, read by a screen reader. */
  wordmark: "Rahat — home",
  home: "Home",
  yourClass: "Your Class",
  students: "Students",
  /** Everyone at the school today, each name opening that person's page (Harsh's answer (a), 14 December 2026). */
  staff: "People",
  marks: "Marks",
  /** What a teacher sets her classes, for whoever sets it today (docs/homework.md; the owner, 22 December 2026). */
  homework: "Homework",
  remarks: "Remarks",
  notices: "Notices",
  /** Every conversation the person sent or received (requests, the owner's answer 20, 9 November 2026). */
  messages: "Messages",
  /** Two tabs: My calendar and the School calendar (app/[school]/calendar/page.tsx). */
  calendar: "Calendar",
  workspace: "Workspace",
  /** Who is away and who covers their classes, for whoever arranges cover (docs/timetable.md; the owner's 3a, 15 November 2026). */
  cover: "Substitution",
  timetable: "Timetable",
  /** Her days left, Apply and her own leave; for whoever approves leave, what waits for them (docs/leave.md; the owner, 17 November 2026). */
  leave: "Leave",
  /** The rules the school's heads agreed, the ones for each person; the admin reads and corrects them all (audit F-045; Harsh's answer a, 8 December 2026). */
  rules: "School rules",
  admissions: "Admissions",
  /** Every employee's pay, for whoever looks after salaries (docs/pay.md; the owner's 3a, 15 November 2026). */
  salaries: "Salaries",
  /** The school's fee plan, for whoever keeps fees and the admin (docs/fees.md; the owner, 21 December 2026). */
  fees: "Fees",
  /** The school's buses, routes and the children on them, for whoever keeps transport and the admin (docs/transport.md; the owner, 22 December 2026). */
  transport: "Transport",
  /** The school's books and who has them, for whoever keeps the library and the admin (docs/library.md; the owner, 22 December 2026). */
  library: "Library",
  /** Each child's visit, for the medical room and the admin (Harsh, 22 December 2026). */
  medicalRoom: "Medical room",
  setUp: "School set-up",
  /** The admin asks Rahat for a change to her school in her own words, beside School set-up (docs/fit-my-school.md; decision card D-0010). button-words-allow: the owner's own name for it, "Fit my school sounds good" (8 December 2026). */
  fit: "Fit my school",
  chats: "Your chats",
  /** The person's own pay, month by month, at the foot above My details (docs/pay.md; the owner's 1b). */
  myPay: "My pay",
  /** What the person tells the Rahat team, at the foot above My details; read by the Rahat team alone (docs/adapting-plan.md, section 5.8; the owner, 28 November 2026). */
  feedback: "Feedback and ideas",
  collapse: "Collapse menu",
  expand: "Expand menu",
} as const;

/**
 * The cookie that remembers, on this computer, that the person collapsed the
 * menu (the owner: "Rahat remembers it on that computer"). A cookie and not
 * local storage, because the server reads it before it draws the page: the
 * menu then arrives already collapsed instead of jumping shut after load.
 * Expanded is the default, so expanding clears it.
 */
export const MENU_COOKIE = "rahat_menu";
const COLLAPSED = "collapsed";
const ONE_YEAR = 60 * 60 * 24 * 365;

/** Whether the stored choice is a collapsed menu. Anything else, or nothing, opens it expanded. */
export function menuCollapsed(value: string | undefined): boolean {
  return value === COLLAPSED;
}

/** What the browser is told to store when the person collapses or expands the menu. */
export function menuCookie(collapsed: boolean): string {
  return collapsed
    ? `${MENU_COOKIE}=${COLLAPSED}; path=/; max-age=${ONE_YEAR}; samesite=lax`
    : `${MENU_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** The places in the menu a page can belong to. */
export type MenuPlace =
  | "home"
  | "yourClass"
  | "classes"
  | "students"
  | "staff"
  | "marks"
  | "homework"
  | "remarks"
  | "notices"
  | "messages"
  | "calendar"
  | "cover"
  | "timetable"
  | "leave"
  | "rules"
  | "workspace"
  | "admissions"
  | "salaries"
  | "fees"
  | "transport"
  | "library"
  | "medicalRoom"
  | "setUp"
  | "fit"
  | "chats"
  | "memory"
  | "pay"
  | "feedback"
  | "me";

/**
 * Which place in the menu the page at this address belongs to, so the menu
 * can raise it as the current page. A register belongs to Home, where a
 * teacher opens it. A Section's report cards for whoever issues them belong
 * to Classes, which holds them (Harsh, 3 November 2026: "a nested section",
 * not a row of their own). A page that belongs to no place raises none.
 */
export function currentPlace(pathname: string, school: string): MenuPlace | null {
  const base = `/${school}`;
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const under = (part: string) => path === `${base}/${part}` || path.startsWith(`${base}/${part}/`);
  if (path === base || under("sections")) return "home";
  if (under("your-class")) return "yourClass";
  if (under("classes") || under("report-cards")) return "classes";
  if (under("students")) return "students";
  if (under("staff")) return "staff";
  if (under("marks")) return "marks";
  if (under("homework")) return "homework";
  if (under("remarks")) return "remarks";
  if (under("notices")) return "notices";
  if (under("messages")) return "messages";
  if (under("calendar")) return "calendar";
  if (under("cover")) return "cover";
  if (under("timetable")) return "timetable";
  if (under("leave")) return "leave";
  if (under("rules")) return "rules";
  if (under("workspace")) return "workspace";
  if (under("admissions")) return "admissions";
  if (under("salaries")) return "salaries";
  if (under("fees")) return "fees";
  if (under("transport")) return "transport";
  if (under("library")) return "library";
  if (under("medical-room")) return "medicalRoom";
  if (under("admin")) return "setUp";
  if (under("fit")) return "fit";
  if (under("chats")) return "chats";
  if (under("memory")) return "memory";
  if (under("pay")) return "pay";
  if (under("feedback")) return "feedback";
  if (under("me")) return "me";
  return null;
}

/**
 * How far the open menu's scrolling part must scroll so the current page's
 * row is wholly in view, given where the part and the row sit on screen
 * (getBoundingClientRect) and how far the part is already scrolled. On a
 * short screen, a 1440 x 900 laptop with the admin's menu, the last place
 * (School set-up) sits below the fold, so on its own pages no row in view
 * looked chosen (#1383). A row already in view leaves the scroll as it is;
 * a row below is brought up to sit just above the bottom edge, past the
 * soft shadow that says there is more (app/globals.css, .menu-scroll).
 */
export const MENU_SHADOW_ROOM = 12;

export function scrollToShow(
  box: { top: number; bottom: number },
  row: { top: number; bottom: number },
  scrollTop: number,
): number {
  if (row.bottom > box.bottom - MENU_SHADOW_ROOM) {
    return scrollTop + (row.bottom - (box.bottom - MENU_SHADOW_ROOM));
  }
  if (row.top < box.top) return Math.max(0, scrollTop - (box.top - row.top));
  return scrollTop;
}

/**
 * A row of the menu: an icon and its word, 44px tall, with 8px corners
 * (docs/product-look.md). An idle row takes ink at 6% on hover and 12% when
 * pressed, in 150 ms; the current page is raised on the deeper wine tint, in
 * bold, and keeps its tint under the pointer. Collapsed, the row is the icon
 * alone, centred.
 */
export function rowClass(current: boolean, collapsed: boolean): string {
  const base =
    "group/row relative flex min-h-[44px] w-full items-center gap-3 rounded-lg text-left text-[18px] leading-[1.2] text-text transition-colors duration-150 cursor-pointer";
  const shape = collapsed ? "justify-center px-0" : "px-3";
  const state = current
    ? "bg-current-page shadow-current-page font-semibold"
    : "font-medium hover:bg-text/[0.06] active:bg-text/[0.12]";
  return `${base} ${shape} ${state}`;
}

/**
 * Each icon's small move when the pointer reaches its row (the owner, 7
 * October 2026): the house hops, the people lean in, the clipboard tilts, the
 * gear turns, the person grows a little, the arrows slide; and Notices'
 * megaphone, added with notices on 29 October 2026, calls out; Your Class's
 * cap tips and Marks' pen writes, added with marks on 30 October 2026;
 * Remarks' speech bubble nods, added with remarks the same day; and the
 * School calendar's page turns, added with the calendar the same day; and
 * My memory's book lifts, added with memory on 1 November 2026; and the
 * Workspace's folder opens, added with documents on 2 November 2026; and
 * Classes' school rises, added with Classes on 3 November 2026; and Your
 * chats' speech bubbles bob, added with them on 4 November 2026; and
 * Messages' envelope flies up and on, added with requests on 10 November
 * 2026; and Salaries' note slides out and My pay's wallet opens a little,
 * added with salaries on 16 November 2026; and Cover's person with a tick
 * steps up, added with cover the same day; and Leave's suitcase rolls on,
 * added with leave on 17 November 2026; and Feedback and ideas' bubble with
 * a heart beats once, added with it on 28 November 2026; and School rules'
 * scroll unrolls a little, added with it on 12 December 2026; and Transport's
 * bus drives on, added with transport on 22 December 2026; and Medical room's
 * stethoscope beats once, added with it the same day. Once,
 * in about a third of a second; the row itself never moves. motion-safe: when
 * the computer asks for less motion, nothing moves.
 */
export const ICON_MOVES = {
  hop: "motion-safe:group-hover/row:-translate-y-[3px]",
  tip: "motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:rotate-12",
  lean: "motion-safe:group-hover/row:translate-x-[2px] motion-safe:group-hover/row:-rotate-6",
  call: "motion-safe:group-hover/row:scale-110 motion-safe:group-hover/row:-rotate-12",
  tilt: "motion-safe:group-hover/row:-rotate-10",
  write: "motion-safe:group-hover/row:translate-x-[1px] motion-safe:group-hover/row:-rotate-12",
  nod: "motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:-rotate-6",
  page: "motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:rotate-6",
  turn: "motion-safe:group-hover/row:rotate-90",
  grow: "motion-safe:group-hover/row:scale-112",
  lift: "motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:scale-110",
  open: "motion-safe:group-hover/row:-translate-y-[1px] motion-safe:group-hover/row:-rotate-6 motion-safe:group-hover/row:scale-105",
  rise: "motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:scale-y-110",
  slide: "motion-safe:group-hover/row:translate-x-1",
  talk: "motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:scale-105",
  fly: "motion-safe:group-hover/row:translate-x-[2px] motion-safe:group-hover/row:-translate-y-[2px] motion-safe:group-hover/row:-rotate-6",
  count: "motion-safe:group-hover/row:translate-x-[2px] motion-safe:group-hover/row:rotate-6",
  fill: "motion-safe:group-hover/row:-translate-y-[1px] motion-safe:group-hover/row:scale-110 motion-safe:group-hover/row:rotate-6",
  step: "motion-safe:group-hover/row:translate-x-[2px] motion-safe:group-hover/row:-translate-y-[1px] motion-safe:group-hover/row:scale-105",
  roll: "motion-safe:group-hover/row:translate-x-[3px] motion-safe:group-hover/row:rotate-6",
  drive: "motion-safe:group-hover/row:translate-x-1 motion-safe:group-hover/row:-translate-y-[1px]",
  beat: "motion-safe:group-hover/row:scale-115",
  unroll: "motion-safe:group-hover/row:-translate-y-[1px] motion-safe:group-hover/row:scale-y-110",
} as const;

export type IconMove = keyof typeof ICON_MOVES;

/** A menu icon: Lucide at 22px and line weight 2; wine on the current page and under the pointer. */
export function iconClass(move: IconMove, current: boolean): string {
  const colour = current ? "text-primary" : "text-text group-hover/row:text-primary";
  return `shrink-0 transition-[color,translate,rotate,scale] duration-[320ms] ease-[cubic-bezier(.2,.8,.2,1)] ${colour} ${ICON_MOVES[move]}`;
}

/**
 * The name beside an icon when the menu is collapsed (the owner, 7 October
 * 2026, after WCAG 1.4.13 and NN/g's advice to wait 0.3 to 0.5 seconds): it
 * appears after 0.3 seconds on hover and on keyboard focus, stays while the
 * pointer is on it (the transparent left padding bridges the gap from the
 * icon), and Escape hides it at once (the row is then marked data-hush). It
 * also stays out of the way of the sign-out panel its row has opened. A screen
 * reader hears the row's own hidden word instead, so this is aria-hidden.
 */
export const TIP =
  "pointer-events-none invisible absolute left-full top-1/2 z-50 -translate-y-1/2 pl-4 opacity-0 transition-[opacity,visibility] duration-150 group-hover/row:pointer-events-auto group-hover/row:visible group-hover/row:opacity-100 group-hover/row:delay-300 group-focus-visible/row:visible group-focus-visible/row:opacity-100 group-focus-visible/row:delay-300 group-data-[hush]/row:invisible! group-data-[hush]/row:opacity-0! group-data-[hush]/row:transition-none! group-aria-expanded/row:invisible! group-aria-expanded/row:opacity-0! group-aria-expanded/row:transition-none!";

/** The dark bubble inside the tip, with its small point towards the icon. */
export const TIP_BUBBLE =
  "relative block whitespace-nowrap rounded-md bg-text px-3 py-[7px] text-[15px] font-medium leading-[1.2] text-bg shadow-[0_6px_16px_rgba(42,21,24,0.18)] before:absolute before:-left-[5px] before:top-1/2 before:size-2.5 before:-translate-y-1/2 before:rotate-45 before:bg-text";
