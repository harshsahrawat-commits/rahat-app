/**
 * The words of the Fee plan page (docs/fees.md, part 2), kept in one place so
 * a test can read every one of them: vitest here cannot render a component.
 * Buttons and labels are one or two words (CLAUDE.md).
 */

export const FEE_PLAN_WORDS = {
  title: "Fee plan",
  intro: (session: string) =>
    `The school's own fees for ${session}, head by head. Rahat charges only what is typed here, and works out what each child owes from it.`,
  back: "Fees",
  noSession: "This school has no current session yet. The admin sets one in School set-up first.",

  // No plan yet for the session.
  startTitle: "Start the plan",
  startHint: "First choose how two concessions for one child count. You can change it later.",
  combine: "Concessions",
  combineLarger: "Larger counts",
  combineLargerHint: "A child with a 10% and a 50% concession pays 50% less.",
  combineAdd: "Add up",
  combineAddHint: "A child with a 10% and a 50% concession pays 60% less, never more than 100%.",
  start: "Start plan",
  combineNow: (larger: boolean) => (larger ? "Two concessions for one child: the larger counts." : "Two concessions for one child: they add up, never past 100%."),
  change: "Change",

  // Heads.
  headsTitle: "Fee heads",
  noHeads: "No fee heads yet. Add the first one below, such as tuition.",
  headName: "Head",
  headNameHint: "As it reads on the school's receipt, such as Tuition or Transport.",
  chargedBy: "Charged by",
  byClass: "Class",
  byClassHint: "Every child pays their Class's amount.",
  byChoice: "Choice",
  byChoiceHint: "Only children on one of its choices pay, such as a bus band.",
  months: "Months",
  monthsHint: "The months it is charged.",
  dueDay: "Due day",
  dueDayHint: "Day of the month, 1 to 28.",
  dueOn: (day: number) => `Due on day ${day}`,
  addHead: "Add head",
  remove: "Remove",
  // A head or a concession goes with every child's choice or concession of
  // it, for good, so its button says so (CLAUDE.md, buttons and labels).
  deleteForever: "Delete forever",
  removeHint: "Deletes the head, its amounts and every child's choice of it.",
  removeConcessionHint: "Deletes the concession and takes it off every child given it.",

  // Amounts.
  amountsTitle: "Amounts a month",
  classHeadHint: "An amount for each Class it charges. Leave a Class empty and it pays nothing for this head.",
  choiceHeadHint: "One amount for each choice. Children are put on a choice from the Fees page.",
  noClasses: "This school has no Classes yet.",
  noChoices: "No choices yet.",
  choice: "Choice",
  amount: "Amount",
  amountFor: (name: string) => `Amount for ${name}`,
  saveAmounts: "Save amounts",
  addChoice: "Add choice",
  rupeesHint: "In rupees, such as 5000.",

  // Concessions.
  concessionsTitle: "Concessions",
  noConcessions: "No concessions yet.",
  concessionName: "Concession",
  concessionNameHint: "Such as Sibling or Staff child.",
  percent: "Percent",
  percentHint: "Above 0 and up to 100.",
  reduces: "Reduces",
  reducesHint: "The heads it takes off.",
  reducesNothing: "Reduces no head yet.",
  addConcession: "Add concession",
  percentOff: (pct: string, heads: string) => `${pct}% off ${heads}`,

  // After a save, and refusals.
  saved: "Saved.",
  signIn: "Sign in again to change the fee plan.",
  notYours: "Only whoever keeps fees at this school, and the admin, changes the fee plan.",
  couldntSave: "Couldn't save just now. Try again.",
  badName: "Type a name of 1 to 60 letters.",
  nameTaken: "That name is already used in this plan.",
  badAmount: "Type an amount in rupees, such as 5000 or 1500.50, under one crore.",
  badPercent: "Type a percentage above 0 and up to 100, such as 10.",
  badDueDay: "Choose a due day from 1 to 28.",
  badMonths: "Tick at least one month.",
  badChoice: "Type the choice's name and its amount.",
  choiceInUse: "Children are on this choice, so its amount for their Class can't be renamed or removed. Move them first.",
  headKind: "A head charged by Class can't change to choice while it has amounts, nor the other way. Remove it and add it again.",
  noHeadPicked: "Tick at least one head it reduces.",
} as const;

/** The errors a save can come back with, by the short word the address carries. */
export const FEE_PLAN_ERRORS = {
  sign_in: FEE_PLAN_WORDS.signIn,
  not_yours: FEE_PLAN_WORDS.notYours,
  try_again: FEE_PLAN_WORDS.couldntSave,
  name: FEE_PLAN_WORDS.badName,
  name_taken: FEE_PLAN_WORDS.nameTaken,
  amount: FEE_PLAN_WORDS.badAmount,
  percent: FEE_PLAN_WORDS.badPercent,
  due_day: FEE_PLAN_WORDS.badDueDay,
  months: FEE_PLAN_WORDS.badMonths,
  choice: FEE_PLAN_WORDS.badChoice,
  choice_in_use: FEE_PLAN_WORDS.choiceInUse,
  head_kind: FEE_PLAN_WORDS.headKind,
  heads: FEE_PLAN_WORDS.noHeadPicked,
} as const;

export type FeePlanError = keyof typeof FEE_PLAN_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function feePlanError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEE_PLAN_ERRORS ? FEE_PLAN_ERRORS[raw as FeePlanError] : null;
}

/** The words of the Fees page by Class, a Section's fees and one child's fees (docs/fees.md, part 2). */
export const FEES_WORDS = {
  title: "Fees",
  intro: (session: string) =>
    `What each Class owes for ${session}, worked out from the fee plan. Open a Section for its children, and a child to set their choices and concessions. Payments come next.`,
  back: "Home",
  plan: "Fee plan",
  noSession: FEE_PLAN_WORDS.noSession,
  noPlan: "No fee plan for this session yet. Start it on the Fee plan page.",
  noSections: "This session has no Sections yet.",
  thisMonth: (month: string) => `Due in ${month}`,
  soFar: "Due so far",
  session: "Whole session",
  children: (n: number) => (n === 1 ? "1 child" : `${n} children`),
  section: "Section",
  open: (label: string) => `Open ${label}`,

  // A Section.
  backToFees: "Fees",
  sectionTitle: (label: string) => `${label} fees`,
  noChildren: "No child is in this Section today.",
  child: "Child",
  admissionNo: (no: string) => `Admission no. ${no}`,

  // One child.
  backToSection: "Fees",
  childTitle: (name: string) => `${name}'s fees`,
  linesTitle: "Month by month",
  noLines: "Nothing is charged for this child in this session yet.",
  month: "Month",
  head: "Head",
  amount: "Amount",
  concessionOff: "Concession",
  due: "Due",
  dueBy: "Due by",
  monthTotal: (month: string) => `${month} total`,
  choicesTitle: "Choices",
  choicesHint: "Heads charged by choice, such as transport by bus band.",
  noChoiceHeads: "The fee plan has no head charged by choice.",
  noChoicesYet: "No choices yet.",
  concessionsTitle: "Concessions",
  noConcessionsInPlan: "The fee plan has no concessions.",
  noConcessionsYet: "No concessions yet.",
  from: "From",
  until: "Until",
  untilHint: "Leave empty while it goes on.",
  fromUntil: (from: string, until: string | null) => (until ? `${from} to ${until}` : `From ${from}`),
  add: "Add",
  remove: "Remove",
  choose: "Choose",

  // After a save, and refusals.
  saved: "Saved.",
  signIn: "Sign in again to change a child's fees.",
  notYours: "Only whoever keeps fees at this school, and the admin, changes a child's fees.",
  couldntSave: "Couldn't save just now. Try again.",
  badMonth: "Choose the months, the last one not before the first.",
  badChoice: "Choose one of the head's choices that has an amount for this child's Class.",
  overlap: "This child already has that for some of those months. End the one they have first.",
} as const;

export const FEES_CHILD_ERRORS = {
  sign_in: FEES_WORDS.signIn,
  not_yours: FEES_WORDS.notYours,
  try_again: FEES_WORDS.couldntSave,
  months: FEES_WORDS.badMonth,
  choice: FEES_WORDS.badChoice,
  overlap: FEES_WORDS.overlap,
} as const;

export type FeesChildError = keyof typeof FEES_CHILD_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function feesChildError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEES_CHILD_ERRORS ? FEES_CHILD_ERRORS[raw as FeesChildError] : null;
}
