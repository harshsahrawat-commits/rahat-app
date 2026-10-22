"use client";

/**
 * An application's own page, in the browser (docs/admissions.md, step 18):
 * the reference and the private code go in the body of a request, never in
 * an address, and the code stays in this page's memory only (not stored on
 * the phone), so a shared phone keeps nothing. Then: how the application
 * stands; for Nursery, KG and Class I, each claim's points and check, the
 * place on the first list once it is up, and the questions to the school,
 * with a box to ask while the school takes questions.
 */

import { useRef, useState } from "react";
import RobotCheck, { robotCheckHeaders, type RobotCheckHandle } from "@/components/auth/RobotCheck";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import { istDayOf, laterList, nextQueryWindow, standingPoints, stepOf, waitingQuestions, type StatusView } from "@/lib/admissions/status-view";
import { formatDate } from "@/lib/dates";
import type { Terms } from "@/lib/terms";
import { statusCopy, type StatusCopy } from "./copy";

export default function StatusCheck({
  slug,
  initialReference,
  terms,
  robotCheckSiteKey,
}: {
  slug: string;
  initialReference: string;
  terms: Terms;
  /** The "I'm not a robot" check's site key, from the server (#349); none, no check. */
  robotCheckSiteKey: string | null;
}) {
  const copy = statusCopy(terms);
  const [reference, setReference] = useState(initialReference);
  const [code, setCode] = useState("");
  const [view, setView] = useState<StatusView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lostDone, setLostDone] = useState<string | null>(null);
  const [lostBusy, setLostBusy] = useState(false);
  // Only a new code is emailed, so only that asks for the check, and only when pressed.
  const robotCheck = useRef<RobotCheckHandle>(null);

  const post = async (path: string, body: Record<string, string>, headers: Record<string, string> = {}) => {
    const res = await fetch(`/api/apply/${slug}/status${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as { ok: boolean; status?: StatusView; error?: string } | null };
  };

  const show = async () => {
    setBusy(true);
    setError(null);
    try {
      const { status, body } = await post("", { reference, code });
      if (body?.ok && body.status) setView(body.status);
      else setError(status === 429 ? copy.rateLimited : status === 404 || status === 400 ? copy.unknown : copy.failed);
    } catch {
      setError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  const askForCode = async () => {
    if (!reference.trim()) {
      setLostDone(copy.lost.needReference);
      return;
    }
    setLostBusy(true);
    let check: Record<string, string>;
    try {
      check = await robotCheckHeaders(robotCheckSiteKey, robotCheck.current);
    } catch {
      setLostDone(copy.robotCheck);
      setLostBusy(false);
      return;
    }
    try {
      const { status } = await post("/code", { reference }, check);
      setLostDone(status === 429 ? copy.rateLimited : status === 403 ? copy.robotCheck : status === 400 ? copy.unknown : copy.lost.done);
    } catch {
      setLostDone(copy.failed);
    } finally {
      setLostBusy(false);
    }
  };

  if (view) {
    return (
      <Application
        view={view}
        copy={copy}
        refresh={show}
        ask={(question) => post("/question", { reference, code, question })}
        close={() => {
          setView(null);
          setCode("");
        }}
      />
    );
  }

  return (
    <div className="mt-8 flex flex-col gap-10">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void show();
        }}
      >
        <TextField id="status-reference" label={copy.reference} hint={copy.referenceHint} value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
        <TextField id="status-code" label={copy.code} hint={copy.codeHint} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
        <div>
          <PrimaryButton type="submit" busy={busy} disabled={!reference.trim() || !code.trim()}>
            {busy ? copy.showing : copy.show}
          </PrimaryButton>
        </div>
        <FormMessage error={error} />
      </form>

      <section className="flex flex-col items-start gap-2" aria-labelledby="lost-heading">
        <h2 id="lost-heading" className="text-[18px] font-medium text-text">
          {copy.lost.heading}
        </h2>
        <p className="text-[15px] leading-[1.5] text-muted">{copy.lost.body}</p>
        <SecondaryButton type="button" busy={lostBusy} onClick={() => void askForCode()}>
          {lostBusy ? copy.lost.sending : copy.lost.button}
        </SecondaryButton>
        {robotCheckSiteKey ? (
          <div className="w-full max-w-[400px]">
            <RobotCheck ref={robotCheck} siteKey={robotCheckSiteKey} onDemand />
          </div>
        ) : null}
        <FormMessage done={lostDone} />
      </section>
    </div>
  );
}

function Application({
  view,
  copy,
  refresh,
  ask,
  close,
}: {
  view: StatusView;
  copy: StatusCopy;
  refresh: () => Promise<void>;
  ask: (question: string) => Promise<{ status: number; body: { ok: boolean; error?: string } | null }>;
  close: () => void;
}) {
  const a = view.application;
  const name = [a.first_name, a.last_name].filter(Boolean).join(" ");
  return (
    <div className="mt-8 flex flex-col gap-8">
      <section className="flex flex-col gap-1 rounded-md border border-border bg-surface p-5" aria-labelledby="app-heading">
        <h2 id="app-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
          {name}
        </h2>
        <p className="text-[18px] text-text">{copy.view.forWhat(a.class_name, a.session_name)}</p>
        <p className="text-[15px] tabular-nums text-muted">{copy.view.reference(a.reference)}</p>
        <p className="mt-3 text-[18px] font-medium leading-[1.5] text-text">{copy.view.status[a.status](formatDate(istDayOf(a.submitted_at)))}</p>
        {a.note ? <p className="text-[15px] leading-[1.5] text-muted">{copy.view.note(a.note)}</p> : null}
      </section>
      {view.entry ? <Entry view={view} copy={copy} refresh={refresh} ask={ask} /> : null}
      <div>
        <TextButton type="button" onClick={close}>
          {copy.view.another}
        </TextButton>
      </div>
    </div>
  );
}

function Entry({
  view,
  copy,
  refresh,
  ask,
}: {
  view: StatusView;
  copy: StatusCopy;
  refresh: () => Promise<void>;
  ask: (question: string) => Promise<{ status: number; body: { ok: boolean; error?: string } | null }>;
}) {
  const entry = view.entry!;
  const offer = entry.offer;
  const firstList = stepOf(view, "first_list");
  const label = (kind: string) => copy.claims[kind] ?? kind;
  const queryWindow = nextQueryWindow(view);
  const open = entry.query_round !== null;
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const send = async () => {
    if (!question.trim()) {
      setError(copy.questions.empty);
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { status, body } = await ask(question);
      if (body?.ok) {
        setQuestion("");
        // The page shows the question once it has read it back; then the word that it went.
        await refresh();
        setDone(copy.questions.sent);
      } else {
        setError(
          body?.error === "too_many"
            ? copy.questions.tooMany
            : body?.error === "closed"
              ? copy.questions.closed
              : status === 429
                ? copy.rateLimited
                : copy.failed,
        );
      }
    } catch {
      setError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="flex flex-col gap-3" aria-labelledby="points-heading">
        <h2 id="points-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
          {copy.points.heading}
        </h2>
        <p className="text-[15px] leading-[1.5] text-muted">{copy.points.intro}</p>
        <p className="text-[15px] text-text">{copy.points.group(entry.group)}</p>
        {entry.claims.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full border-collapse text-left text-[15px]">
              <thead className="bg-surface text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {copy.points.claim}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {copy.points.check}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {copy.points.points}
                  </th>
                </tr>
              </thead>
              <tbody>
                {entry.claims.map((c) => (
                  <tr key={c.kind} className="border-t border-border align-top">
                    <td className="px-3 py-2 text-text">{label(c.kind)}</td>
                    <td className="px-3 py-2 text-text">
                      {c.status === "accepted" ? copy.points.accepted : c.status === "refused" ? copy.points.refused(copy.reasons[c.reason ?? "other"] ?? copy.reasons.other!) : copy.points.unchecked}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-text">{c.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="text-[18px] font-medium text-text">{copy.points.total(standingPoints(entry.claims))}</p>
        <p className="text-[18px] text-text">
          {offer?.ended
            ? offer.ended === "original_mismatch"
              ? copy.list.ended.original_mismatch(label(offer.claim_kind ?? ""), laterList(view, offer.round))
              : offer.ended === "lapsed"
                ? copy.list.ended.lapsed(offer.deadline ? formatDate(offer.deadline) : "")
                : copy.list.ended.turned_down()
            : entry.list
              ? entry.list.outcome === "offered"
                ? offer?.open && offer.deadline
                  ? copy.list.offeredBy(entry.list.round, entry.list.seat_group, formatDate(offer.deadline))
                  : copy.list.offered(entry.list.round, entry.list.seat_group)
                : copy.list.waiting(entry.list.round, entry.list.seat_group, entry.list.place ?? 0)
              : firstList && firstList.starts_on > view.today
                ? copy.list.ahead(formatDate(firstList.starts_on))
                : null}{" "}
          {entry.list || (firstList && firstList.starts_on <= view.today) ? (
            <a href={`/apply/${view.school.slug}/lists`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {copy.list.see}
            </a>
          ) : null}
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="questions-heading">
        <h2 id="questions-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
          {copy.questions.heading}
        </h2>
        <p className="text-[15px] leading-[1.5] text-muted">{copy.questions.intro}</p>
        <p className="text-[18px] text-text">
          {open
            ? copy.questions.openNow(queryWindow?.ends_on ? formatDate(queryWindow.ends_on) : null)
            : queryWindow
              ? copy.questions.window(formatDate(queryWindow.starts_on), queryWindow.ends_on ? formatDate(queryWindow.ends_on) : null)
              : copy.questions.none}
        </p>
        {entry.questions.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {entry.questions.map((q) => (
              <li key={q.asked_at} className="flex flex-col gap-1 rounded-md border border-border bg-surface p-4">
                <p className="text-[15px] text-muted">{copy.questions.asked(formatDate(istDayOf(q.asked_at)))}</p>
                <p className="whitespace-pre-wrap text-[18px] leading-[1.5] text-text">{q.question}</p>
                {q.answered_at && q.answer ? (
                  <>
                    <p className="mt-2 text-[15px] text-muted">{copy.questions.answered(formatDate(istDayOf(q.answered_at)))}</p>
                    <p className="whitespace-pre-wrap text-[18px] leading-[1.5] text-text">{q.answer}</p>
                  </>
                ) : (
                  <p className="text-[15px] text-muted">{copy.questions.waiting}</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {open && waitingQuestions(entry.questions) < 3 ? (
          <div className="flex flex-col items-start gap-3">
            <TextAreaField
              id="status-question"
              label={copy.questions.label}
              hint={copy.questions.hint}
              value={question}
              onChange={(e) => setQuestion(e.target.value.slice(0, 1000))}
              rows={4}
            />
            <PrimaryButton type="button" busy={busy} onClick={() => void send()}>
              {busy ? copy.questions.sending : copy.questions.send}
            </PrimaryButton>
          </div>
        ) : open ? (
          <p className="text-[15px] text-muted">{copy.questions.tooMany}</p>
        ) : null}
        <FormMessage error={error} done={done} />
      </section>
    </>
  );
}
