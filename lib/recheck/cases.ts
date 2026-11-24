/**
 * The re-check's table of cases (docs/recheck.md, "The table of
 * cases"): for each thing the registry answers for, a
 * change, what had been arranged, what Rahat does, and the test that holds
 * it to that. Every test named here runs in CI with no model, and
 * cases.test.ts fails when a registered flow has no case, when a case names
 * no registered flow, or when its test is renamed or removed.
 *
 * A flow built later adds its rows here in the pull request that builds it,
 * beside its rows in registry.ts.
 *
 * Pure: no Supabase, no React.
 */
import type { RecheckChange } from "./registry";

const RLS = "supabase/rls.integration.test.ts";
const DATED = "lib/recheck/dated.test.ts";
const REACH = "lib/recheck/reach-notes.test.ts";

export type RecheckCase = {
  /** The registry row this case belongs to: its flow and its change. */
  flow: string;
  change: RecheckChange;
  /** What changes. */
  when: string;
  /** What had been arranged. */
  given: string;
  /** What Rahat does. */
  then: string;
  /** The test that holds it: its file from the repository's root, and its name word for word. */
  test: { file: string; name: string };
};

export const RECHECK_CASES: readonly RecheckCase[] = [
  // A day of the school calendar.
  {
    flow: "cover",
    change: "day",
    when: "The admin makes a day a holiday for the lesson's Class",
    given: "A substitution confirmed for a lesson that day",
    then: "Whoever arranges substitutions for the Section gets one card, Call off or Keep. Call off ends the substitution with its own reason, and the holiday taken back offers it back",
    test: { file: RLS, name: "a holiday that closes the lesson's Class asks whoever arranges the cover, once; Call off gives the cover its own reason; taken back, it is offered back" },
  },
  {
    flow: "cover",
    change: "day",
    when: "The holiday is renamed, taken back, or the day is closed a second time",
    given: "A card answered with Keep",
    then: "The substitution stays. A rename asks nothing new, taking the holiday back lets the answer lapse, and closing the day again asks again",
    test: { file: RLS, name: "Keep leaves the cover; editing the holiday asks nothing new; taking it back lapses the choice, and closing the day again asks again" },
  },
  {
    flow: "cover",
    change: "day",
    when: "The day opens again, or the substitution ends another way",
    given: "A card nobody has answered",
    then: "The card is withdrawn, at the change or on Rahat's clock",
    test: { file: RLS, name: "a card nobody answered is withdrawn when the day opens again or the cover ends another way, on the clock too" },
  },
  {
    flow: "meeting",
    change: "day",
    when: "A break is added to the calendar after the meeting was set up",
    given: "A weekly class with days inside the break",
    then: "Its organiser gets one card naming every day the break closes, to cancel those days or keep them",
    test: { file: DATED, name: "raises one card for the organiser with every day the closure closes" },
  },
  {
    flow: "meeting",
    change: "day",
    when: "A break covers two of the class's Saturdays, one the school's week already had off when the class was set up",
    given: "A weekly class on Saturdays, in a school whose week has some Saturdays off",
    then: "The card names only the Saturday that was a school day. The other is left out: the organiser chose it knowing it was off",
    test: { file: DATED, name: "leaves out a Saturday the school's week had off before the class was set up" },
  },
  {
    flow: "meeting",
    change: "day",
    when: "The closure is taken back",
    given: "A card nobody has answered",
    then: "The card is withdrawn, and nothing is offered back",
    test: { file: DATED, name: "withdraws the card once the closure is taken back" },
  },
  {
    flow: "test",
    change: "day",
    when: "The calendar closes the test's day for every Class of its group",
    given: "A test not yet held, with a Marks due by after it",
    then: "The teachers who keep its marks are asked to move it to the group's next school day, and a Marks due by that still comes after it is kept",
    test: { file: DATED, name: "proposes the group's next school day, keeping a Marks due by that still comes after it" },
  },
  {
    flow: "exam",
    change: "day",
    when: "The calendar closes the day an exam week's marks are due",
    given: "An exam week whose Marks due by is still to come",
    then: "Whoever sets the date is asked to move it to the next school day",
    test: { file: DATED, name: "proposes the next school day to whoever sets it" },
  },
  {
    flow: "notice",
    change: "day",
    when: "The calendar closes a notice's deadline for every Class it reached",
    given: "A notice sent, not withdrawn, with its deadline still to come",
    then: "Its sender is told once for each closure, and the notice is not changed",
    test: { file: DATED, name: "tells the sender, once for each closure" },
  },
  {
    flow: "covers counted this month",
    change: "day",
    when: "The school makes a day a holiday",
    given: "A substitution confirmed for that day and kept on the record",
    then: "It is left out of the month's count, with no card",
    test: { file: "lib/timetable/cover-count.test.ts", name: "leaves out a cover on a day the school made a holiday after it was confirmed" },
  },
  {
    flow: "the bell's two school days",
    change: "day",
    when: "The school's week has Saturday off",
    given: "Something due on Monday",
    then: "The bell counts it from the Thursday before, in the school's own days",
    test: { file: "lib/waiting/items.test.ts", name: "counts an item due on Monday from the Thursday before when Saturday is off" },
  },
  {
    flow: "a member of staff's leave days",
    change: "day",
    when: "The admin makes a day inside the leave a holiday, and later takes it back",
    given: "An approved leave of a kind counted on school days",
    then: "The day stops counting against her leave and counts again once the holiday is taken back; a kind counted on every day keeps it",
    test: { file: RLS, name: "a day the calendar closes inside an approved leave is no longer counted, and counts again once the closure is taken back; a kind counted on every day does not follow the calendar" },
  },
  {
    flow: "a child's leave in the register",
    change: "day",
    when: "A day inside the leave is one the school is closed",
    given: "A child whose family told the school of a leave",
    then: "The register offers no Approved leave to save for that day",
    test: { file: "lib/children-leave/on-register.test.ts", name: "offers nothing to save on a day the school is closed, such as a Sunday inside a leave, but still the change of an absence" },
  },

  // A person's last day.
  {
    flow: "cover",
    change: "person",
    when: "The admin saves a teacher's last day",
    given: "A substitution she is to take after that day",
    then: "The admin is told on her page, with whoever arranges substitutions for the Section",
    test: { file: RLS, name: "what stands on a leaver after their last day, each with who takes it on, read by the admin alone" },
  },
  {
    flow: "meeting",
    change: "person",
    when: "The admin saves a teacher's last day",
    given: "A weekly class she organises with days after that day",
    then: "The admin is told it is not held after her last day",
    test: { file: RLS, name: "what stands on a leaver after their last day, each with who takes it on, read by the admin alone" },
  },
  {
    flow: "leave application",
    change: "person",
    when: "The admin saves a teacher's last day",
    given: "A colleague's leave application waiting on her to decide",
    then: "The admin is told who decides it the day after she leaves",
    test: { file: RLS, name: "what stands on a leaver after their last day, each with who takes it on, read by the admin alone" },
  },
  {
    flow: "request",
    change: "person",
    when: "The admin saves a teacher's last day",
    given: "An open question to her as a Class teacher, and one of a department's that she is handling",
    then: "The admin is told whom Rahat moves the first to, and that the second goes back to the department",
    test: { file: RLS, name: "what stands on a leaver after their last day, each with who takes it on, read by the admin alone" },
  },
  {
    flow: "department work",
    change: "person",
    when: "The admin saves a teacher's last day",
    given: "A named job or a headship she holds past that day",
    then: "The admin is told who holds it after her",
    test: { file: RLS, name: "what stands on a leaver after their last day, each with who takes it on, read by the admin alone" },
  },
  {
    flow: "what a last day ended",
    change: "person",
    when: "The admin moves a last day later, or clears it",
    given: "Teaching, a Class teacher post, responsibilities and department places the day ended",
    then: "They come back up to the new day, or in full; what the admin ended herself stays ended",
    test: { file: RLS, name: "moving a last day later stretches back what it ended, clearing it gives it back in full, and what the admin ended stays ended" },
  },
  {
    flow: "what a last day ended",
    change: "person",
    when: "The admin clears a last day",
    given: "A class a colleague has taken over since",
    then: "The class stays with the colleague, and the save says it did not come back",
    test: { file: RLS, name: "a class someone else took over stays ended, a colleague teaching beside them does not stop it, and a headship kept ended is told once" },
  },
  {
    flow: "what a last day ended",
    change: "person",
    when: "The admin clears a last day",
    given: "A class her long-leave plan gave to a stand-in for the weeks she is away",
    then: "The class comes back to her: a stand-in is not someone who took it over",
    test: { file: RLS, name: "the stand-in a long-leave plan gave the class to is not someone who took it over: Apply itself, before the wrong last day" },
  },

  // Who is in a group.
  {
    flow: "meeting",
    change: "group",
    when: "A teaching group closes",
    given: "A weekly class that invites the group, with days after the group's last day",
    then: "Its organiser is told once in For your information, with the first day still to come",
    test: { file: REACH, name: "tells its organiser once, with the first day still to come after the group's last day" },
  },
  {
    flow: "meeting",
    change: "group",
    when: "Nothing: the group is open",
    given: "A weekly class that invites the group",
    then: "Nothing is said",
    test: { file: REACH, name: "says nothing while the group is open" },
  },
  {
    flow: "whom a meeting invites",
    change: "group",
    when: "A child moves to another Section",
    given: "A meeting for the old Section's families and one for the new Section's",
    then: "The family is invited to the new Section's and no longer to the old one's, with nobody changing either meeting",
    test: { file: RLS, name: "a child who moves Section is invited by the new Section from then on, and no longer by the old" },
  },
  {
    flow: "whom a meeting invites",
    change: "group",
    when: "A child leaves the school",
    given: "An extra-lessons group the admin ticked the child into",
    then: "The child's place in the group ends on their last day, and what invites the group stops reaching the family",
    test: { file: RLS, name: "the membership ends on their last day, the group stops reaching the family, and the admin can save its list" },
  },
  {
    flow: "whom a meeting invites",
    change: "group",
    when: "A whole Section's subject group closes before a leaving child's last day",
    given: "A child whose leaving the office recorded for a day ahead",
    then: "The child leaves the group on its closing day with everyone else, so what invites the group stops reaching the family from then",
    test: { file: RLS, name: "takes the leaver out on its closing day, as it does everyone else" },
  },
];
