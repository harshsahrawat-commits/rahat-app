import Link from "next/link";
import FeedbackPictureLink from "@/components/app/FeedbackPictureLink";
import type { SentPicture } from "@/lib/feedback/picture";
import { readFeedbackPictures } from "@/lib/feedback/pictures-read";
import { PROSE } from "@/lib/page-frame";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { REVIEW_COPY } from "./review-copy";
import { reviewList, reviewView, type GroupView, type PieceView } from "./review-view";
import { ClearIssueButton, GroupAnswerForm, IssueForm, PlacePieceForm, TakeOutButton } from "./ReviewForms";

/**
 * The Rahat team's fortnightly review of Feedback and ideas
 * (docs/adapting-plan.md, section 5.8, F2): the list of reviews on the team's
 * home, and one review's page, opened from it at /team?review=<id>. One
 * review's page sits on the team's home rather than at an address of its own
 * because every other address under /team is a school's (/team/<school>).
 *
 * FOR THE TEAM ONLY: the team's home checks first, and team_feedback_reviews()
 * and team_feedback_review() refuse anyone else before anything is read
 * (migration 20261202150000). Nobody at any school reads any of it.
 */

const w = REVIEW_COPY;
const link = "underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted";

/** The reviews, newest first, under the team's list of schools. */
export async function FeedbackReviews() {
  const supabase = await createClient();
  const reviews = reviewList(readData(await supabase.rpc("team_feedback_reviews")));
  const cell = "border-b border-border px-4 py-3 text-left align-top";
  return (
    <section aria-labelledby="feedback-reviews" className="mt-16">
      <h2 id="feedback-reviews" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
        {w.list.heading}
      </h2>
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{w.list.lead}</p>
      {reviews.length === 0 ? (
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{w.list.none}</p>
      ) : (
        <table aria-label={w.list.label} className="mt-8 w-full border-collapse text-[18px] leading-[1.45]">
          <thead>
            <tr>
              {[w.list.columns.day, w.list.columns.state, w.list.columns.read, w.list.columns.groups, w.list.columns.waiting].map((c) => (
                <th key={c} scope="col" className={`${cell} font-medium text-muted`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reviews.map((r) => (
              <tr key={r.id}>
                <th scope="row" className={`${cell} font-medium text-text`}>
                  <Link href={r.href} className={link}>
                    {w.list.open(r.day)}
                  </Link>
                </th>
                <td className={`${cell} ${r.state === "failed" ? "text-text" : "text-muted"}`}>{r.stateWords}</td>
                <td className={`${cell} text-muted`}>{r.pieces}</td>
                <td className={`${cell} text-muted`}>{r.groups}</td>
                <td className={`${cell} ${r.unanswered > 0 ? "font-medium text-text" : "text-muted"}`}>{r.unanswered}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** One review: what stands out, its groups with the team's answers, and the pieces no group holds. */
export async function FeedbackReview({ id }: { id: string }) {
  const supabase = await createClient();
  const review = reviewView(readData(await supabase.rpc("team_feedback_review", { p_review: id })));
  const back = (
    <p className="text-[15px]">
      <Link href="/team" className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
        <span aria-hidden="true">← </span>
        {w.page.back}
      </Link>
    </p>
  );
  if (review === null) {
    return (
      <>
        {back}
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{w.page.notFound}</p>
      </>
    );
  }
  const pictures = await readFeedbackPictures(supabase, [...review.groups.flatMap((g) => g.pieces), ...review.ungrouped].map((p) => p.id));
  const openGroups = review.groups.filter((g) => g.open).map((g) => ({ id: g.id, title: g.title }));
  return (
    <>
      {back}
      <h1 className="mt-4 font-heading text-[32px] font-semibold leading-[1.2] tracking-tight text-text">{w.page.heading(review.day)}</h1>
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{w.page.lead}</p>
      <p className="mt-4 text-[18px] leading-[1.55] text-text">
        {review.statusLine}
      </p>
      {review.againWords ? <p className="mt-1 text-[15px] text-muted">{review.againWords}</p> : null}
      {review.cost ? <p className="mt-1 text-[15px] text-muted">{review.cost}</p> : null}
      {review.dropped ? <p className="mt-1 text-[15px] text-muted">{review.dropped}</p> : null}

      {review.brief && (review.brief.patterns.length > 0 || review.brief.urgent.length > 0) ? (
        <section aria-labelledby="review-brief" className="mt-10">
          <h2 id="review-brief" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
            {w.page.brief}
          </h2>
          <div className="mt-4 grid gap-8 lg:grid-cols-2">
            {review.brief.urgent.length > 0 ? <BriefList heading={w.page.urgent} lines={review.brief.urgent} /> : null}
            {review.brief.patterns.length > 0 ? <BriefList heading={w.page.patterns} lines={review.brief.patterns} /> : null}
          </div>
        </section>
      ) : null}

      {review.setAside && review.ungrouped.length > 0 ? (
        // A piece that made a review fail on its own waits here for the team: placed in an open group from any review, or sent back.
        <section aria-labelledby="review-set-aside" className="mt-12">
          <h2 id="review-set-aside" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
            {w.setAside.heading}
          </h2>
          <ul className="mt-6 grid gap-5 xl:grid-cols-2">
            {review.ungrouped.map((p) => (
              <li key={p.id} className="rounded-md border border-border p-5 sm:p-6">
                <Piece piece={p} picture={pictures.get(p.id)} />
                <div className="mt-4">
                  <PlacePieceForm pieceId={p.id} groups={review.placeGroups} />
                </div>
                <div className="mt-3">
                  <TakeOutButton pieceId={p.id} sendBack />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {review.state === "saved" ? (
        <>
          <section aria-labelledby="review-groups" className="mt-12">
            <h2 id="review-groups" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
              {w.page.groups}
            </h2>
            {review.groups.length === 0 ? (
              <p className="mt-4 text-[18px] leading-[1.55] text-text">{w.page.noGroups}</p>
            ) : (
              <ul className="mt-6 grid gap-6 2xl:grid-cols-2">
                {review.groups.map((g) => (
                  <li key={g.id}>
                    <Group group={g} pictures={pictures} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="review-ungrouped" className="mt-12">
            <h2 id="review-ungrouped" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
              {w.page.ungrouped}
            </h2>
            {review.ungrouped.length === 0 ? (
              <p className="mt-4 text-[18px] leading-[1.55] text-muted">{w.page.noUngrouped}</p>
            ) : (
              <>
                <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{w.page.ungroupedLead}</p>
                <ul className="mt-6 grid gap-5 xl:grid-cols-2">
                  {review.ungrouped.map((p) => (
                    <li key={p.id} className="rounded-md border border-border p-5 sm:p-6">
                      <Piece piece={p} picture={pictures.get(p.id)} />
                      <div className="mt-4">
                        <PlacePieceForm pieceId={p.id} groups={openGroups} />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}

function BriefList({ heading, lines }: { heading: string; lines: readonly string[] }) {
  return (
    <div>
      <h3 className="text-[18px] font-semibold text-text">{heading}</h3>
      <ul className="mt-2 list-disc space-y-2 pl-6 text-[18px] leading-[1.55] text-text">
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

function Group({ group: g, pictures }: { group: GroupView; pictures: ReadonlyMap<string, SentPicture> }) {
  const c = g.counts;
  return (
    <article className="rounded-md border border-border p-5 sm:p-6">
      <h3 className="font-heading text-[20px] font-semibold leading-[1.3] text-text">{g.title}</h3>
      {g.earlierDay ? <p className="mt-1 text-[15px] text-muted">{w.page.earlier(g.earlierDay)}</p> : null}
      <p className="mt-3 text-[18px] leading-[1.55] text-text">{g.ask}</p>
      <p className="mt-2 text-[15px] text-muted">
        {w.group.counts(c.pieces, c.schools, c.staff, c.parents)}. {w.group.roles(c.roles)}.
      </p>
      <dl className="mt-4 grid gap-y-2 text-[18px] leading-[1.5] sm:grid-cols-[max-content_1fr] sm:gap-x-6">
        <dt className="text-muted">{w.group.look}</dt>
        <dd className="text-text">{g.lookWords}</dd>
        {g.place ? (
          <>
            <dt className="text-muted">{w.group.place}</dt>
            <dd className="text-text">{g.place}</dd>
          </>
        ) : null}
        {g.need ? (
          <>
            <dt className="text-muted">{g.look === "not_working" ? w.group.broken : w.group.need}</dt>
            <dd className="text-text">{g.need}</dd>
          </>
        ) : null}
        {g.why ? (
          <>
            <dt className="text-muted">{w.group.why}</dt>
            <dd className="text-text">{g.why}</dd>
          </>
        ) : null}
      </dl>
      {g.unsure ? (
        <p className="mt-4 rounded-md border border-text/30 px-4 py-3 text-[15px] leading-[1.5] text-text">
          <span className="font-semibold">{w.group.unsure}: </span>
          {g.unsure}
        </p>
      ) : null}

      <details className="mt-4">
        <summary className="cursor-pointer text-[18px] text-text">
          {w.group.pieces} ({c.pieces})
        </summary>
        <ul className="mt-3 space-y-4">
          {g.pieces.map((p) => (
            <li key={p.id} className="border-l-2 border-border pl-4">
              <Piece piece={p} picture={pictures.get(p.id)} />
              <div className="mt-1">
                <TakeOutButton pieceId={p.id} />
              </div>
            </li>
          ))}
        </ul>
      </details>

      <div className="mt-6 border-t border-border pt-5">
        {g.answerWords ? <p className="mb-3 text-[15px] text-muted">{g.answerWords}</p> : null}
        <GroupAnswerForm groupId={g.id} answer={g.answer} schoolId={g.answerSchoolId} schools={g.schools} />
      </div>
      {g.newIssue ? (
        <div className="mt-6 border-t border-border pt-5">
          <h4 className="text-[18px] font-semibold text-text">{w.issue.heading}</h4>
          {g.issueUrl ? (
            <p className="mt-2 text-[18px]">
              {w.issue.kept}:{" "}
              <a href={g.issueUrl} target="_blank" rel="noopener noreferrer" className={link}>
                {g.issueUrl}
              </a>
            </p>
          ) : null}
          <div className="mt-3">
            <IssueForm groupId={g.id} issueUrl={g.issueUrl} newIssue={g.newIssue} unsure={g.unsure !== null} />
          </div>
        </div>
      ) : g.issueUrl ? (
        // Kept from when the answer was a build: shown, with a way to clear it.
        <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[15px] text-muted">
          <p>
            {w.issue.kept}:{" "}
            <a href={g.issueUrl} target="_blank" rel="noopener noreferrer" className={link}>
              {g.issueUrl}
            </a>
          </p>
          <ClearIssueButton groupId={g.id} />
        </div>
      ) : null}
    </article>
  );
}

function Piece({ piece: p, picture }: { piece: PieceView; picture?: SentPicture }) {
  return (
    <>
      <p className="text-[15px] text-muted">
        <span className="font-semibold text-text">{p.from}</span>
        {p.byHand ? ` · ${w.group.byHand}` : ""}
      </p>
      <p className="mt-2 whitespace-pre-line text-[18px] leading-[1.55] text-text">{p.words}</p>
      {picture ? <FeedbackPictureLink picture={picture} /> : null}
    </>
  );
}
