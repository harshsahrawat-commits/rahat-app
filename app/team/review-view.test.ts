import { describe, expect, it } from "vitest";
import { PLACES } from "@/lib/adapting/night";
import { SCREEN_TITLES } from "@/lib/habits/quick-links";
import { REVIEW_COPY } from "./review-copy";
import { issueLink, isReviewId, NEW_ISSUE, placeWords, reviewList, reviewView, stateWords } from "./review-view";
import { dayInIndia } from "./team-view";

/**
 * The fortnightly review of Feedback and ideas as the team's screens read it
 * (docs/adapting-plan.md, section 5.8, F2): rows not in the expected shape are
 * left out, each group's counts, schools and openness come from its pieces and
 * its answer, and a GitHub issue is filled in only for a group the team chose
 * to build, from Rahat's summary alone: never a word anyone wrote, nor who
 * wrote it.
 */

const w = REVIEW_COPY;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REVIEW = id(1);
const EARLIER = id(2);
const G_BUILD = id(3);
const G_CLOSED = id(4);
const SUNRISE = id(5);
const HILLTOP = id(6);

const piece = (n: number, side: "staff" | "parent", school: string, schoolName: string, extra: Record<string, unknown> = {}) => ({
  id: id(100 + n),
  school_id: school,
  school_name: schoolName,
  side,
  writer_name: side === "staff" ? `Teacher ${n}` : `Parent ${n}`,
  writer_role: side === "staff" ? "Class teacher" : "Parent",
  words: `The private words of piece ${n}`,
  sent_at: "2026-11-20T06:00:00+00:00",
  review_id: REVIEW,
  by_hand: false,
  ...extra,
});

const data = () => ({
  id: REVIEW,
  review_on: "2026-11-30",
  state: "saved",
  reason: null,
  sends: 1,
  input_tokens: 12000,
  output_tokens: 3400,
  brief: { patterns: ["Homework comes up at three schools"], urgent: ["A parent cannot sign in"] },
  dropped: { joined: 3, groups: 1, pieces: 2 },
  groups: [
    {
      id: G_BUILD,
      review_id: REVIEW,
      review_on: "2026-11-30",
      title: "See homework on the phone",
      ask: "Parents want the day's homework where they read notices.",
      look: "new",
      place: "/your-class",
      need: "A homework list for each Section.",
      why: "Three schools asked.",
      unsure: null,
      answer: "build_for_this_school",
      answer_school_id: SUNRISE,
      answer_school_name: "Sunrise School",
      answered_by_name: "Asha",
      answered_at: "2026-12-01T05:00:00+00:00",
      issue_url: null,
      pieces: [piece(1, "staff", SUNRISE, "Sunrise School"), piece(2, "parent", SUNRISE, "Sunrise School"), piece(3, "staff", HILLTOP, "Hilltop School", { by_hand: true, review_id: null })],
    },
    {
      id: G_CLOSED,
      review_id: EARLIER,
      review_on: "2026-11-16",
      title: "Change the bell",
      ask: "A louder bell.",
      look: "something Rahat has never heard of",
      place: null,
      need: null,
      why: null,
      unsure: "It may be about the building.",
      answer: "about_school",
      answer_school_id: null,
      answer_school_name: null,
      answered_by_name: null,
      answered_at: "2026-11-17T05:00:00+00:00",
      issue_url: null,
      pieces: [piece(4, "parent", HILLTOP, "Hilltop School")],
    },
    { id: "not an id", title: "Left out", ask: "Left out", pieces: [] },
  ],
  ungrouped: [piece(5, "staff", HILLTOP, "Hilltop School", { review_id: null }), { id: id(199), side: "teacher" }],
});

describe("the list of fortnightly reviews on the team page", () => {
  it("shows the reviews in order, leaving out one Rahat cannot read", () => {
    const list = reviewList([
      { id: REVIEW, review_on: "2026-11-30", state: "saved", reason: null, pieces: 12, groups: 3, unanswered: 2 },
      { id: EARLIER, review_on: "2026-11-16", state: "failed", reason: "expired", pieces: 4, groups: 0, unanswered: 0 },
      { id: id(9), review_on: "2026-11-02", state: "lost" },
      { id: "nope", review_on: "2026-11-01", state: "saved" },
    ]);
    expect(list.map((r) => r.id)).toEqual([REVIEW, EARLIER]);
    expect(list[0]).toMatchObject({ href: `/team?review=${REVIEW}`, state: "saved", stateWords: w.state.saved, pieces: 12, groups: 3, unanswered: 2 });
    expect(list[0]!.day).toBe(dayInIndia("2026-11-30T12:00:00+05:30"));
    expect(list[1]!.stateWords).toBe(w.state.failed(w.reasons.expired!));
    expect(reviewList(null)).toEqual([]);
  });
});

describe("the words for where a review stands", () => {
  it("says in plain words why a review failed, and shows a reason it does not know as it came", () => {
    expect(stateWords("failed", "too_big")).toBe(`Rahat could not read it: ${w.reasons.too_big}`);
    expect(stateWords("failed", "something_new")).toBe("Rahat could not read it: something_new");
    expect(stateWords("sent", "expired")).toBe(w.state.sent);
  });

  it("says a review is waiting, not being read, while the model cannot be asked, and that it was not sent again", () => {
    expect(stateWords("sent", "waiting")).toBe("Waiting until the model can be asked");
    expect(reviewView({ ...data(), state: "sent", reason: "waiting" })!.againWords).toBeNull();
  });
});

describe("the words for a first look's place", () => {
  it("names a School set-up area, a staff page or a parent page by its title, and shows anything else as it came", () => {
    expect(placeWords(null)).toBeNull();
    expect(placeWords("session")).toBe(PLACES.session);
    expect(placeWords("/your-class")).toBe(`${SCREEN_TITLES["/your-class"]} (/your-class)`);
    expect(placeWords("homework")).toBe("homework");
    expect(placeWords("toString")).toBe("toString");
  });
});

describe("one fortnightly review on the team page", () => {
  it("shows where the review stands, what it cost, what Rahat left out and what stands out", () => {
    const v = reviewView(data())!;
    expect(v.id).toBe(REVIEW);
    expect(v.state).toBe("saved");
    expect(v.againWords).toBeNull();
    expect(v.cost).toBe(w.page.cost(1, 12000, 3400));
    expect(v.dropped).toBe(w.page.dropped(1, 2, 3));
    expect(reviewView({ ...data(), dropped: { joined: 1, groups: 0, pieces: 0 } })!.dropped).toBe(w.page.dropped(0, 0, 1));
    expect(reviewView({ ...data(), dropped: { joined: 0, groups: 0, pieces: 0 } })!.dropped).toBeNull();
    expect(v.brief).toEqual({ patterns: ["Homework comes up at three schools"], urgent: ["A parent cannot sign in"] });
  });

  it("counts a group's 3 pieces from Sunrise and Hilltop; Asha's \"Build it for this school\" keeps it open, and \"About the school, not Rahat\" closes a group", () => {
    const [build, closed, ...rest] = reviewView(data())!.groups;
    expect(rest).toEqual([]);
    expect(build!.counts).toEqual({ pieces: 3, schools: 2, staff: 2, parents: 1, roles: ["Class teacher", "Parent"] });
    expect(build!.schools).toEqual([
      { id: SUNRISE, name: "Sunrise School" },
      { id: HILLTOP, name: "Hilltop School" },
    ]);
    expect(build!.open).toBe(true);
    expect(build!.fromThisReview).toBe(true);
    expect(build!.earlierDay).toBeNull();
    expect(build!.place).toBe(`${SCREEN_TITLES["/your-class"]} (/your-class)`);
    expect(build!.answerWords).toBe(w.answer.answered(`${w.answers.build_for_this_school}: Sunrise School`, "Asha", dayInIndia("2026-12-01T05:00:00+00:00")));
    expect(build!.pieces[2]!.byHand).toBe(true);
    expect(build!.pieces[2]!.reviewId).toBeNull();

    expect(closed!.look).toBe("unclear");
    expect(closed!.lookWords).toBe(w.looks.unclear);
    expect(closed!.open).toBe(false);
    expect(closed!.newIssue).toBeNull();
    expect(closed!.fromThisReview).toBe(false);
    expect(closed!.earlierDay).toBe(dayInIndia("2026-11-16T12:00:00+05:30"));
    expect(closed!.answerWords).toBe(w.answer.answered(w.answers.about_school, null, dayInIndia("2026-11-17T05:00:00+00:00")));
  });

  it("shows the team who sent each piece and from which school, and leaves out a piece Rahat cannot read", () => {
    const v = reviewView(data())!;
    expect(v.ungrouped.map((p) => p.id)).toEqual([id(105)]);
    expect(v.ungrouped[0]!.from).toBe(w.group.from("Teacher 5", "Class teacher", "Hilltop School", dayInIndia("2026-11-20T06:00:00+00:00")));
  });

  it("fills in a new issue from Rahat's summary of a group the team chose to build, with no one's words or name", () => {
    const build = reviewView(data())!.groups[0]!;
    expect(build.newIssue!.startsWith(`${NEW_ISSUE}?`)).toBe(true);
    const sent = new URL(build.newIssue!).searchParams;
    expect(sent.get("title")).toBe("See homework on the phone");
    const body = sent.get("body")!;
    expect(body).toContain("Parents want the day's homework where they read notices.");
    expect(body).toContain("A homework list for each Section.");
    expect(body).toContain(`${w.answers.build_for_this_school}: Sunrise School`);
    expect(body).toContain(w.group.counts(3, 2, 2, 1));
    for (const n of [1, 2, 3]) {
      expect(body).not.toContain(`The private words of piece ${n}`);
      expect(body).not.toContain(`Teacher ${n}`);
      expect(body).not.toContain(`Parent ${n}`);
    }
  });

  it("shows nothing when there is no such review or Rahat cannot read it", () => {
    expect(reviewView(null)).toBeNull();
    expect(reviewView({ ...data(), state: "lost" })).toBeNull();
    expect(reviewView({ ...data(), id: "nope" })).toBeNull();
  });

  it("says why a review still with the model was sent again, and shows no cost before an answer came back", () => {
    const v = reviewView({ ...data(), state: "sent", reason: "expired", sends: 2, input_tokens: 0, output_tokens: 0, brief: null, dropped: null, groups: [], ungrouped: [] })!;
    expect(v.againWords).toBe(w.inFlightReason(w.reasons.expired!));
    expect(v.cost).toBeNull();
    expect(v.dropped).toBeNull();
    expect(v.brief).toBeNull();
  });
});

describe("what follows a review Rahat could not read", () => {
  const failed = (next: unknown, extra: Record<string, unknown> = {}) =>
    reviewView({ ...data(), state: "failed", reason: "refused", brief: null, dropped: null, groups: [], ungrouped: [piece(9, "parent", SUNRISE, "Sunrise School")], next, ...extra })!;

  it("says the next review reads the same pieces, the older half of them, or that one piece was set aside, placed or sent back", () => {
    expect(failed("all").nextWords).toBe(w.next.all);
    expect(failed("older_half").nextWords).toBe(w.next.older_half);
    expect(failed("set_aside").nextWords).toBe(w.next.set_aside);
    expect(failed("placed").nextWords).toBe(w.next.placed);
    expect(failed("sent_back").nextWords).toBe(w.next.sent_back);
    expect(failed("something new").nextWords).toBe(w.next.all);
    expect(reviewView(data())!.nextWords).toBeNull();
  });

  it("puts a full stop between why Rahat could not read a review and what happens next", () => {
    expect(failed("all").statusLine).toBe(`Rahat could not read it: ${w.reasons.refused}. ${w.next.all}`);
    expect(reviewView(data())!.statusLine).toBe(w.state.saved);
  });

  it("offers a set-aside piece every open group to be placed in, and no groups otherwise", () => {
    const groups = [{ id: G_BUILD, title: "See homework on the phone" }, { id: "nope", title: "Not a group" }, { id: G_CLOSED }];
    const aside = failed("set_aside", { open_groups: groups });
    expect(aside.setAside).toBe(true);
    expect(aside.placeGroups).toEqual([{ id: G_BUILD, title: "See homework on the phone" }]);
    expect(aside.ungrouped.map((p) => p.id)).toEqual([id(109)]);
    const back = failed("sent_back", { open_groups: groups });
    expect(back.setAside).toBe(false);
    expect(back.placeGroups).toEqual([]);
  });
});

describe("the link that opens a new GitHub issue", () => {
  it("shortens a long summary so the address stays within what GitHub opens", () => {
    const long = "the same long sentence about homework ".repeat(600);
    const link = issueLink(
      {
        title: "Long",
        ask: long,
        look: "new",
        lookWords: w.looks.new,
        place: null,
        need: long,
        why: null,
        answer: "build_for_every_school",
        counts: { pieces: 1, schools: 1, staff: 1, parents: 0, roles: ["Class teacher"] },
      },
      null,
      "30 Nov 2026",
    );
    expect(link.length).toBeLessThanOrEqual(7500);
    expect(new URL(link).searchParams.get("body")!.endsWith("…")).toBe(true);
  });

  it("never says the role of whoever sent the feedback, so Mrs Rao, Sunrise's only Accountant, is not pointed at by \"Build it for this school\"", () => {
    const link = issueLink(
      {
        title: "Payslips in Rahat",
        ask: "Accounts wants to make payslips in Rahat.",
        look: "new",
        lookWords: w.looks.new,
        place: null,
        need: "A payslip page.",
        why: null,
        answer: "build_for_this_school",
        counts: { pieces: 1, schools: 1, staff: 1, parents: 0, roles: ["Accountant"] },
      },
      "Sunrise School",
      "30 Nov 2026",
    );
    const body = new URL(link).searchParams.get("body")!;
    expect(body).toContain(`${w.answers.build_for_this_school}: Sunrise School`);
    expect(body).toContain(w.group.counts(1, 1, 1, 0));
    expect(body).not.toContain("Accountant");
    expect(body).not.toContain(w.group.roles(["Accountant"]));
  });
});

describe("the review's address on the team page", () => {
  it("opens only a review's own code, in capitals or not, and nothing else", () => {
    expect(isReviewId(REVIEW)).toBe(true);
    expect(isReviewId(REVIEW.toUpperCase())).toBe(true);
    expect(isReviewId(`${REVIEW} `)).toBe(false);
    expect(isReviewId(["a"])).toBe(false);
  });
});
