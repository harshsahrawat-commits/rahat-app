/**
 * The words of School set-up › Clubs, houses and teams
 * (docs/school-architecture.md, "Houses, clubs and teams"). A school's own
 * names (Udaigiri, Chess Club) are its own; everything else is here. The
 * page's words are checked with the rest of School set-up's
 * (../copy.test.ts).
 */

import { CLUB_LINE_MAX, CLUB_PLACES_MAX, type ClubPlacesBy } from "@/lib/school/club-choices";
import { HOUSE_POINTS_MAX, HOUSE_POINTS_REASON_MAX } from "@/lib/school/house-points";
import type { StudentGroupKind } from "@/lib/school/student-groups";
import { STUDENT_GROUP_NAME_MAX, STUDENT_GROUP_NOTE_MAX } from "@/lib/school/student-groups";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

const andNames = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Each person's name once, however many times in charge they have here: until 31 December, and again from 5 January. */
export const eachOnce = (inCharge: readonly { staffId: string; name: string }[]): string[] => [...new Map(inCharge.map((p) => [p.staffId, p.name] as const)).values()];

/** What closing one ends today, in a sentence; null when it has no child and nobody in charge. */
export function closingEnds(children: number, teachers: readonly string[]): string | null {
  const leave = children === 0 ? null : children === 1 ? "Its 1 child leaves it today" : `Its ${children} children leave it today`;
  const end = teachers.length === 0 ? null : `${andNames(teachers)} ${teachers.length === 1 ? "is" : "are"} no longer in charge`;
  return leave && end ? `${leave}, and ${end}.` : leave || end ? `${leave ?? end}.` : null;
}
export const CLOSED_COMES_BACK = "You can open it again later; it then starts empty.";
/** The same on Rahat's card, which is the whole question: Approve closes it with no second box, so it also says that nobody comes back by themselves. */
export const closedComesBack = (children: number) =>
  children === 0 ? CLOSED_COMES_BACK : `You can open it again later, but it then starts empty: ${children === 1 ? "the child doesn't" : "its children don't"} come back by themselves.`;

export function clubsCopy(t: Terms = DEFAULT_TERMS) {
  const kinds: Record<StudentGroupKind, { heading: string; one: string; none: string; add: string; example: string }> = {
    house: { heading: "Houses", one: "house", none: "No houses yet.", add: "Add house", example: "Udaigiri" },
    club: { heading: "Clubs", one: "club", none: "No clubs yet.", add: "Add club", example: "Chess Club" },
    team: { heading: "Teams", one: "team", none: "No teams yet.", add: "Add team", example: "Football" },
  };
  return {
    title: "Clubs, houses and teams",
    intro: `The groups your children belong to across ${t.Classes} and ${t.Sections}: your houses, your clubs and your teams, and who is in charge of each.`,
    kinds,
    card: {
      children: (n: number) => (n === 0 ? "No children yet" : n === 1 ? "1 child" : `${n} children`),
      inCharge: "In charge",
      nobody: "Nobody yet",
      since: (day: string) => `since ${day}`,
      from: (day: string) => `from ${day}`,
      until: (from: string, to: string) => `${from} to ${to}`,
      /** The link to its own page: its children, and its captains. */
      page: "Children",
      pageAria: (name: string) => `Children of ${name}`,
    },
    fields: {
      name: "Name",
      colour: "Colour",
      noColour: "No colour",
      note: "Note",
      noteExample: "Fridays, last period",
      /** The note is on the child's page for staff and in the family's app (app/parent/GroupsSection.tsx). */
      noteHint: "All staff and the children's families read this.",
      optional: "Optional",
    },
    add: {
      adding: "Adding…",
      added: (name: string) => `${name} added.`,
    },
    edit: {
      button: "Edit",
      aria: (name: string) => `Edit ${name}`,
      saved: (name: string) => `${name} saved.`,
    },
    close: {
      button: "Close",
      aria: (name: string) => `Close ${name}`,
      /** Said before anything ends: who leaves it today, and that it can come back. */
      question: (name: string, children: number, inCharge: readonly { staffId: string; name: string }[]) => {
        const ends = closingEnds(children, eachOnce(inCharge));
        return `Close ${name}? ${ends ? `${ends} ` : ""}${CLOSED_COMES_BACK}`;
      },
      closing: "Closing…",
      closed: (name: string) => `${name} closed.`,
    },
    closed: {
      summary: (n: number) => `Closed (${n})`,
      on: (day: string) => `closed on ${day}`,
      open: "Reopen",
      openAria: (name: string) => `Reopen ${name}`,
      opening: "Opening…",
      opened: (name: string) => `${name} is open again, with no children in it and nobody in charge.`,
    },
    lead: {
      button: "Add in-charge",
      aria: (name: string) => `Put someone in charge of ${name}`,
      person: "Person",
      from: "From",
      saving: "Saving…",
      saved: (person: string, name: string) => `${person} is in charge of ${name}.`,
      savedFrom: (person: string, name: string, day: string) => `${person} is in charge of ${name} from ${day}.`,
      end: "End",
      endAria: (person: string, name: string) => `End ${person}'s time in charge of ${name}`,
      lastDay: "Last day",
      ending: "Ending…",
      ended: (person: string, name: string, day: string) => `${person}'s last day in charge of ${name}: ${day}.`,
      noStaff: "Nobody on your Staff page can sign in yet.",
      allInCharge: (name: string) => `Everyone who can sign in is already in charge of ${name}.`,
      stopped: (label: string) => `Your school has stopped using “${label}”, so nobody new can be put in charge. Use it again under Staff, Other responsibilities.`,
    },
    houses: {
      /** The link beside Houses, and the page it opens. */
      link: "Give houses",
      title: "Give children their houses",
      intro: `Choose a ${t.Section}, then a house for each child. “Share evenly” fills in only the children who have no house. Nothing changes until you save.`,
      sections: t.Sections,
      /** A child admitted and not placed in a Section yet is on no list here, so the words speak of the Sections alone. */
      without: (n: number) => (n === 0 ? `Every child in your ${t.Sections} has a house.` : n === 1 ? `1 child in your ${t.Sections} has no house yet.` : `${n} children in your ${t.Sections} have no house yet.`),
      left: (n: number) => (n === 1 ? "1 with no house" : `${n} with no house`),
      allGiven: "All given",
      empty: "No children",
      none: "None",
      noneCount: "No house",
      counts: (section: string) => `Houses in ${section}`,
      children: (section: string) => `Children of ${section}`,
      share: "Share evenly",
      next: `Next ${t.Section}`,
      undo: "Undo",
      /** Pressed another Section while this one has choices not saved. */
      saveFirst: (section: string) => `Save ${section} first, or undo its changes.`,
      unsaved: (n: number) => (n === 1 ? "1 child not saved yet" : `${n} children not saved yet`),
      saved: (section: string, n: number) =>
        n === 0 ? `${section} saved: these children already had no house.` : n === 1 ? `${section} saved: 1 child changed.` : `${section} saved: ${n} children changed.`,
      noHouses: "Your school has no houses yet.",
      noHousesLink: "Add your houses first",
      noSession: "Your school has no session running yet.",
      noSessionLink: "Set up the session",
      noSections: `This session has no ${t.Sections} yet.`,
      noSectionsLink: `Add your ${t.Classes} and ${t.Sections}`,
      noChildren: (section: string) => `No children in ${section} yet.`,
    },
    points: {
      /** The link beside Houses, and the page it opens. */
      title: "House points",
      intro: "What each house earned this year. You and the principal see every house: whoever is in charge of a house, and the families of its children, see that house's total alone.",
      totals: (session: string) => `Points in ${session}`,
      add: "Add points",
      hint: "Fill in only the houses that earned some. To take points off, write a minus first, like -5.",
      reason: "What for",
      reasonExample: "Inter-house quiz",
      day: "Day",
      saving: "Saving…",
      /** `given`: "Udaigiri +20", each house. */
      saved: (given: readonly string[]) => `Saved: ${andNames(given)}.`,
      nothing: "Write the points of at least one house.",
      wrong: `A whole number up to ${HOUSE_POINTS_MAX}, or a minus for points off.`,
      given: "Points given",
      none: "No points yet this year.",
      closed: "closed",
      takeBack: {
        button: "Take back",
        aria: (house: string, points: string, day: string) => `Take back ${house} ${points} of ${day}`,
        question: (house: string, points: string) => `Take back ${house} ${points}? It no longer counts. It stays in this list, marked as taken back.`,
        taking: "Taking back…",
        taken: (house: string, points: string) => `${house} ${points} taken back.`,
        on: (day: string) => `Taken back on ${day}`,
      },
      showAll: "Show all",
      noHouses: "Your school has no houses yet.",
      noHousesLink: "Add your houses first",
      noSession: "Your school has no session running yet.",
      noSessionLink: "Set up the session",
      notStarted: (session: string, day: string) => `${session} begins on ${day}. You can add points from that day.`,
    },
    choices: {
      /** The link beside Clubs, and the page it opens. */
      title: "Club choices",
      intro: "Write what each club is and what children learn there, then ask families to choose clubs for their children.",
      heading: "What families read",
      ready: (ready: number, all: number) => (ready === all ? "Every club has both lines." : `${ready} of ${all} clubs have both lines.`),
      columns: { club: "Club", about: "About", learns: "Learning", places: "Places", classes: t.Classes },
      notWritten: "Not written yet",
      places: (n: number | null) => (n === null ? "No limit on places" : n === 1 ? "1 place" : `${n} places`),
      everyClass: `Every ${t.Class}`,
      noClass: `No ${t.Class}`,
      aboutHint: "What the club is.",
      aboutExample: "Learn to play chess and enter the school's tournament",
      learnsHint: "What a child learns there.",
      learnsExample: "Openings, endgames and thinking ahead",
      placesHint: "How many children it has room for. Leave it empty for no limit.",
      edit: "Edit",
      editAria: (name: string) => `Edit what families read about ${name}`,
      saved: (name: string) => `${name} saved.`,
      ask: {
        heading: "Ask families",
        intro: "Every family sees these clubs in Rahat at once, and gives each child a first, a second and a third choice until the end of the last day.",
        clubs: "Clubs",
        /** Clubs whose two lines are not both written yet. */
        notReady: (names: string) => `Not ready: ${names}. Write About and Learning for each below.`,
        noneReady: "Write About and Learning for a club below, then ask the families here.",
        lastDay: "Last day",
        placesBy: "Giving places",
        placesByHint: "For a club more children choose than it has places. Families read it before they choose, and it can't change once they are asked.",
        ways: {
          draw: { label: "Fair draw", hint: "After the last day Rahat puts the children in one random order, and each in turn gets the highest choice that still has a place." },
          first_come: { label: "First come", hint: "The children whose families chose first go first. A family that changes its choices goes behind those who chose before." },
          school: { label: "School decides", hint: "You give each child a club yourself." },
        } satisfies Record<ClubPlacesBy, { label: string; hint: string }>,
        turns: "Take turns",
        turnsHint: "A child who came late in the last draw comes early in this one.",
        button: "Ask families",
        asking: "Asking…",
        asked: "Families are asked. They see it in Rahat now.",
        placed: (day: string) => `The last places were given on ${day}.`,
      },
      round: {
        going: "Families are choosing",
        over: "Choosing is over",
        until: (day: string) => `Until the end of ${day}.`,
        was: (day: string) => `Families chose until the end of ${day}.`,
        answered: (answered: number, asked: number) => `${answered} of ${asked} ${asked === 1 ? "child's family has" : "children's families have"} answered.`,
        nobody: "None of these clubs is for a child of the school today.",
        /** How the places will be given. */
        ways: { draw: "Places go by a fair draw.", turns: "Places go by a fair draw, taking turns.", first_come: "Places go first to those who chose first.", school: "You give each child a club yourself." },
        drawn: (day: string) => `The draw was made on ${day}, so no family can choose any more.`,
        notOnRahat: (n: number) => (n === 1 ? "1 child's family isn't on Rahat yet." : `${n} children's families aren't on Rahat yet.`),
        columns: { club: "Club", places: "Places", first: "First choice", second: "Second choice", third: "Third choice", now: "In it now" },
        noLimit: "No limit",
        closed: "Closed",
        change: "Change day",
        changed: (day: string) => `Families can choose until the end of ${day}.`,
        stop: "Stop asking",
        /** Stopping is for good: a new asking starts with no choices. */
        stopQuestion: (over: boolean) =>
          `${over ? "Stop without giving the places? The choices families made can't be used after this." : "Stop asking? Families can no longer choose, and the choices made so far can't be used after this."} Every child stays in the clubs they are in. To give places by choice, you would ask every family again.`,
        stopping: "Stopping…",
        stopped: "Families are no longer asked.",
        missing: "Not answered",
        noSection: `No ${t.Section}`,
        offRahat: "not on Rahat",
        /** Once the last day is over; it opens the page below. */
        give: "Give places",
      },
      /** The page that gives the places, once the last day is over. */
      giving: {
        title: "Club places",
        /** How the list below was made, by the way the admin picked when asking. */
        order: {
          draw: "Rahat put the children whose families chose in one random order, and each in turn got the highest choice that still had a place. The order stays the same however often you open this page.",
          turns: "Children who came late in the last draw came early in this one, and each in turn got the highest choice that still had a place. The order stays the same however often you open this page.",
          first_come: "The children whose families chose first went first, and each in turn got the highest choice that still had a place.",
          school: "Your school gives every place itself, so each child starts without one. Choose a club for each.",
        },
        /** Before the draw is made. */
        draw: {
          how: {
            draw: "Rahat puts the children whose families chose in one random order, and each in turn gets the highest choice that still has a place.",
            turns: "Children who came late in the last draw come early in this one, and each in turn gets the highest choice that still has a place.",
          },
          more: "To give families more time, change the day on Club choices first: once the draw is made, nobody can choose any more.",
          button: "Draw now",
          question: "Make the draw? It is made only once, and no family can choose after it.",
          drawing: "Drawing…",
        },
        intro: "Read the list and change what you like: nothing is saved, and no family is told, until you give the places. What you change is kept in this browser until then.",
        turn: (n: number, of: number) => `Turn ${n} of ${of}`,
        early: (day: string) => `Families choose until the end of ${day}. The places can be given from the next day.`,
        none: "No choice of clubs is waiting for its places.",
        lists: "Clubs and the children in none",
        children: (n: number) => (n === 1 ? "1 child" : `${n} children`),
        of: (n: number, places: number) => `${n} of ${places} places`,
        noPlace: "No place",
        noPlaceHint: "These children have no place. Choose a club that has room, or leave them in none.",
        /** Where the school gives every place itself. */
        noPlaceYet: "Choose a club for each child, or leave them in none.",
        notAnswered: "Not answered",
        notAnsweredHint: "Their families did not answer, and they are in none of these clubs. You may still choose one.",
        noClub: "No club",
        noClubHint: "Their families want no club this time.",
        empty: "No children.",
        columns: { child: "Child", chose: "Family chose", place: "Club" },
        placeOf: (child: string) => `Club for ${child}`,
        noAnswer: "No answer",
        nowIn: (clubs: string) => `Now in ${clubs}`,
        closed: (club: string) => `${club} (closed)`,
        full: (club: string) => `${club} (full)`,
        keep: "No change",
        changed: (n: number) => (n === 1 ? "1 child changed by you" : `${n} children changed by you`),
        undo: "Undo",
        undoQuestion: (n: number) => `Undo? ${n === 1 ? "The child you changed goes" : `All ${n} children you changed go`} back to how this list began.`,
        give: "Give places",
        question: (placed: number, none: number) =>
          `${placed === 1 ? "1 child gets a club" : `${placed} children get a club`}${none === 0 ? "" : none === 1 ? ", and 1 has no place" : `, and ${none} have no place`}. Their families read it in Rahat at once. Places are given only once; later changes are made on each club's own page.`,
        confirm: "Give now",
        giving: "Giving…",
      },
      noClubs: "Your school has no clubs yet.",
      noClubsLink: "Add your clubs first",
    },
    errors: {
      nameMissing: "Give it a name.",
      nameTooLong: `Keep the name to ${STUDENT_GROUP_NAME_MAX} characters.`,
      noteTooLong: `Keep the note to ${STUDENT_GROUP_NOTE_MAX} characters.`,
      colour: "Choose one of the colours.",
      nameTaken: (one: string) => `Your school already has a ${one} with that name.`,
      gone: "That is no longer there. Reload the page.",
      closed: "That is closed. Reload the page.",
      houseClosed: "One of these houses is closed now. Reload the page.",
      childLeft: "One of these children has left the school. Reload the page.",
      pointsDay: "Choose a day of this session, up to today.",
      pointsReason: `Keep it to ${HOUSE_POINTS_REASON_MAX} characters.`,
      /** The boxes of the houses that got their points are emptied with it, so saving again gives them nothing twice. */
      pointsSaved: "Your last save was kept, as Points given shows, so its boxes are empty again. This one was not kept. Save again with what is still missing.",
      pointsTakenBack: "Your last save was kept and then taken back, as Points given shows. This one was not kept. Save again to give these points.",
      line: `Keep it to ${CLUB_LINE_MAX} characters.`,
      places: `A whole number from 1 to ${CLUB_PLACES_MAX}, or nothing for no limit.`,
      noClass: `Tick at least one ${t.Class}, or “Every ${t.Class}”.`,
      linesKept: "Families are choosing clubs now, so About and Learning can change but not be empty.",
      noClub: "Tick at least one club.",
      lastDay: "Choose today or a later day.",
      placesBy: "Choose how the places are given.",
      linesMissing: "One of these clubs has no About or no Learning any more. Reload the page.",
      roundRunning: "Families are already being asked. Reload the page.",
      roundClubs: "One of these clubs is closed now. Reload the page.",
      roundEarly: "Families may still choose. Reload the page.",
      roundDrawn: "The draw is made, so the last day can't change any more. Reload the page.",
      roundUndrawn: "The draw isn't made yet. Reload the page.",
      placesOld: "Families were given another day after you opened this page, so this list may be old. Reload the page.",
      placesBad: "The children or the clubs have changed since you opened this page. Reload it, then give the places.",
      roundOver: "The clubs already have their places, or asking was stopped. Reload the page.",
      detailsBad: `One of these ${t.Classes} is no longer there. Reload the page.`,
      pointsGone: "These points are taken back already. Reload the page.",
    },
  };
}

export type ClubsCopy = ReturnType<typeof clubsCopy>;
