"use client";

/**
 * "After Mrs Gupta leaves", on a leaving teacher's page in School set-up
 * (L12 of docs/leaving-plan.md, Part 3; the owner's answers 2 and A (a) of
 * 29 November 2026; check 2). Shown once her last day is saved. Rahat's plan
 * (notice-plan-read.ts, lib/leaving/notice-plan.ts) side by side:
 *
 *   - Share classes: each class, who can take it in their free
 *     periods, or who could with a one- or two-lesson swap, which the admin
 *     ticks to approve; and the next Class teacher of each Section she leads.
 *     Apply hands over what the page shows (applyNoticePlan()), from the day
 *     after her last day; no colleague's lesson moves unless its swap is
 *     ticked.
 *   - Hire: what is left, as a line to copy into an advertisement.
 *   - What Apply has handed over already, and "Give her the rest", which
 *     gives a new teacher everything nobody has taken yet (giveTheRest()).
 *
 * The words are lib/leaving/notice-plan-view.ts.
 *
 * Apply and Give save outside a transition and then read the page again, and
 * that redraw can get stuck in Next.js 15.5 (#252): "Given to Neha Kapoor."
 * shows while the list of what was handed over stays as it was. So once a
 * save has answered, the page is nudged (useRedrawNudge) until the list
 * arrives, as NameATeacher.tsx does. Remove it with the move to Next.js 16.
 */

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { applyNoticePlan, giveTheRest } from "@/app/actions/notice-plan";
import type { NoticePlan } from "@/lib/leaving/notice-plan";
import { NOTICE_VIEW_WORDS as W, noticePlanView, theRest } from "@/lib/leaving/notice-plan-view";
import { NOTICE_PLAN_WORDS } from "@/lib/leaving/notice-plan-refusals";
import { addDays } from "@/lib/calendar/days";
import { dayWithWeekday } from "@/lib/school/dates";
import { PrimaryButton, SecondaryButton } from "../../ui/buttons";
import { useRedrawNudge } from "../../ui/useRedrawNudge";
import { FormMessage, SelectField, WIDTH } from "../../ui/fields";
import type { NoticeHandedOver } from "./notice-plan-read";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.3]";
const CARD = "rounded-md border border-border bg-bg";

/** Someone the admin can give the rest to: anyone on the staff but her; the database refuses the admin or a leaver in words. */
export type RestCandidate = { id: string; name: string; joinedOn: string | null };

export default function NoticePlanSection({
  school,
  staffId,
  name,
  leftOn,
  plan,
  periodNames,
  handedOver,
  candidates,
}: {
  school: string;
  staffId: string;
  /** "Mrs Gupta". */
  name: string;
  /** Her last day. */
  leftOn: string;
  plan: NoticePlan;
  periodNames: Record<string, string>;
  handedOver: NoticeHandedOver[];
  candidates: RestCandidate[];
}) {
  const router = useRouter();
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const view = useMemo(() => noticePlanView(plan, approved, { periods: periodNames }), [plan, approved, periodNames]);
  const day = dayWithWeekday(plan.handoverOn) ?? plan.handoverOn;
  const rest = theRest(plan, approved);
  const nothingPlanned = plan.groups.length === 0 && plan.nextClassTeacher.length === 0;

  const [asking, setAsking] = useState<"apply" | "rest" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [copied, setCopied] = useState(false);
  // A save has answered and the handed-over list it changed has not arrived yet (#252).
  const [awaitingList, setAwaitingList] = useState(false);
  useEffect(() => setAwaitingList(false), [handedOver]);
  useRedrawNudge(awaitingList, awaitingList);

  function toggle(groupId: string) {
    if (busy) return;
    setApproved((was) => {
      const next = new Set(was);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
    setAsking(null);
    // The hire line changes with the swaps: what was copied is no longer it.
    setCopied(false);
  }

  async function apply() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    // Drawn before the save answers, so each save starts a nudge of its own.
    setAwaitingList(false);
    const result = await applyNoticePlan(school, { staffId, swaps: [...approved], items: view.items }).catch(() => null);
    setBusy(false);
    setAsking(null);
    if (!result) return setError(NOTICE_PLAN_WORDS.tryAgain);
    if (!result.ok) return setError(result.error);
    setApproved(new Set());
    setDone(W.applied(result.applied));
    setAwaitingList(true);
    router.refresh();
  }

  async function giveRest() {
    if (busy || !to) return;
    setBusy(true);
    setError(null);
    setDone(null);
    setAwaitingList(false);
    const result = await giveTheRest(school, { staffId, to, swaps: [...approved], rest }).catch(() => null);
    setBusy(false);
    setAsking(null);
    if (!result) return setError(NOTICE_PLAN_WORDS.tryAgain);
    if (!result.ok) return setError(result.error);
    setDone(W.restDone(candidates.find((c) => c.id === to)?.name ?? ""));
    setTo("");
    setAwaitingList(true);
    router.refresh();
  }

  async function copyHire() {
    if (!view.hire) return;
    try {
      await navigator.clipboard.writeText(view.hire);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const classesToApply = view.items.groups.length;
  const postsToApply = view.items.posts.length;
  const restName = candidates.find((c) => c.id === to)?.name ?? "";

  return (
    <section aria-labelledby="person-notice-plan" className="mt-10 min-w-0 border-t border-border pt-8">
      <h2 id="person-notice-plan" className={H2}>
        {W.heading(name)}
      </h2>
      <p className="mt-2 max-w-[80ch] text-[15px] leading-[1.55] text-muted">{W.intro(name, day, plan.handoverOn === addDays(leftOn, 1))}</p>

      {nothingPlanned ? null : (
        <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            <div>
              <h3 className={H3}>{W.share}</h3>
              <p className="mt-1 text-[15px] text-muted">{W.shareHint}</p>
              {view.classes.length > 0 ? (
                <ul className={`mt-3 flex flex-col divide-y divide-border ${CARD}`}>
                  {view.classes.map((c) => (
                    <li key={c.groupId} className="flex flex-col gap-2 px-4 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <span className="text-[16px] font-medium text-text">
                          {c.label} <span className="font-normal text-muted">· {c.periods}</span>
                        </span>
                        <span className="text-[15px] text-text">{c.who}</span>
                      </div>
                      {c.moves.length > 0 ? (
                        <label className="flex items-start gap-3 text-[15px] text-text">
                          <input
                            type="checkbox"
                            checked={c.approved}
                            onChange={() => toggle(c.groupId)}
                            disabled={busy}
                            className="mt-1 h-4 w-4 accent-primary"
                          />
                          <span className="flex flex-col gap-1">
                            <span className="font-medium">{W.approve}</span>
                            {c.moves.map((m) => (
                              <span key={m} className="text-muted">
                                {m}
                              </span>
                            ))}
                          </span>
                        </label>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            {view.posts.length > 0 ? (
              <div>
                <h3 className={H3}>{W.classTeacher}</h3>
                <ul className={`mt-3 flex flex-col divide-y divide-border ${CARD}`}>
                  {view.posts.map((p) => (
                    <li key={p.sectionId} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3">
                      <span className="text-[16px] font-medium text-text">{W.postLabel(p.label)}</span>
                      <span className="text-[15px] text-text">{p.who}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-col gap-3">
              {classesToApply + postsToApply === 0 ? (
                <p className="text-[15px] text-muted">{W.applyNothing}</p>
              ) : asking === "apply" ? (
                <div className={`flex flex-col gap-3 px-4 py-3 ${CARD}`}>
                  <p className="text-[15px] text-text">{W.applyAsk(classesToApply, postsToApply, day)}</p>
                  <div className="flex flex-wrap gap-3">
                    <PrimaryButton type="button" busy={busy} onClick={() => void apply()}>
                      {W.applyYes}
                    </PrimaryButton>
                    <SecondaryButton type="button" disabled={busy} onClick={() => setAsking(null)}>
                      {W.applyNo}
                    </SecondaryButton>
                  </div>
                </div>
              ) : (
                <div>
                  <PrimaryButton type="button" busy={busy} onClick={() => setAsking("apply")}>
                    {W.apply}
                  </PrimaryButton>
                </div>
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-6">
            {view.weeks.length > 0 ? (
              <div>
                <h3 className={H3}>{W.weeks}</h3>
                <ul className="mt-2 flex flex-col gap-1">
                  {view.weeks.map((w) => (
                    <li key={w} className="text-[15px] text-text">
                      {w}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <h3 className={H3}>{W.hire}</h3>
              {view.hire ? (
                <>
                  <p className="mt-1 text-[15px] text-muted">{W.hireHint}</p>
                  <p className={`mt-3 px-4 py-3 text-[16px] leading-[1.55] text-text ${CARD}`}>{view.hire}</p>
                  <div className="mt-3">
                    <SecondaryButton type="button" onClick={() => void copyHire()}>
                      {copied ? W.copied : W.copy}
                    </SecondaryButton>
                  </div>
                </>
              ) : (
                <p className="mt-1 text-[15px] text-muted">{W.nothingLeft}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {handedOver.length > 0 ? (
        <div className="mt-8">
          <h3 className={H3}>{W.handedOver}</h3>
          <ul className={`mt-3 flex max-w-[60rem] flex-col divide-y divide-border ${CARD}`}>
            {handedOver.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 px-4 py-3">
                <span className="text-[15px] text-text">
                  {W.handed(h.kind === "class_teacher" ? W.postLabel(h.label) : h.label, h.name, dayWithWeekday(h.fromOn) ?? h.fromOn)}
                </span>
                {h.kept ? <span className="text-[15px] text-muted">{W.kept}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {rest.groups.length + rest.sections.length > 0 ? (
        <div className="mt-8 flex max-w-[60rem] flex-col gap-3">
          <h3 className={H3}>{W.rest}</h3>
          <p className="text-[15px] text-muted">{W.restHint}</p>
          {candidates.length === 0 ? (
            <p className="text-[15px] text-muted">{W.restNobody}</p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <SelectField
                id="person-notice-rest"
                label={W.restWho}
                value={to}
                onChange={(e) => {
                  if (!busy) {
                    setTo(e.target.value);
                    setAsking(null);
                  }
                }}
                aria-readonly={busy || undefined}
                width={WIDTH.name}
              >
                <option value="">{W.restChoose}</option>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
              {asking === "rest" ? null : (
                <PrimaryButton type="button" busy={busy} disabled={!to} onClick={() => setAsking("rest")}>
                  {W.rest}
                </PrimaryButton>
              )}
            </div>
          )}
          {asking === "rest" && to ? (
            <div className={`flex flex-col gap-3 px-4 py-3 ${CARD}`}>
              <p className="text-[15px] text-text">{W.restAsk(restName, rest.groups.length, rest.sections.length, day)}</p>
              <div className="flex flex-wrap gap-3">
                <PrimaryButton type="button" busy={busy} onClick={() => void giveRest()}>
                  {W.restYes}
                </PrimaryButton>
                <SecondaryButton type="button" disabled={busy} onClick={() => setAsking(null)}>
                  {W.applyNo}
                </SecondaryButton>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 max-w-[60rem]">
        <FormMessage done={done} error={error} />
      </div>
    </section>
  );
}
