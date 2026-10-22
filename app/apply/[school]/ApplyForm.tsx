"use client";

/**
 * The public admission form's steps (docs/admissions.md, step 3): the Class,
 * the child, the parents, home, schooling so far, then identity numbers, a
 * check and the declaration. Each step says what is missing before moving on
 * (lib/admissions/application.ts), and what the parent types is kept on the
 * phone until it is sent, so a lost signal or a closed tab loses nothing.
 *
 * The form is the same for an application and the waiting list; the chosen
 * Class decides which, and the server decides again at the moment it is sent.
 *
 * Nursery, KG or Class I in a published entry-level scheme (step 14) shows the
 * scheme when it is chosen, and only its dates outside the window for forms.
 * Its form adds "Your points" (the locality, the claims and the group, in
 * lib/admissions/entry-claims.ts) and asks for the proof of each claim made
 * among the documents.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import RobotCheck, { robotCheckHeaders, type RobotCheckHandle } from "@/components/auth/RobotCheck";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import {
  ageAgainstRule,
  asksClassX,
  BOARDS,
  checkStep,
  chosenClass,
  emptyDraft,
  firstProblem,
  GENDERS,
  isEntry,
  namedPeople,
  RELATIONS,
  restoreDraft,
  stepsFor,
  toApplication,
  type Draft,
  type DraftPerson,
  type Field,
  type Problems,
  type PublicClass,
  type PublicPage,
  type Relation,
  type Step,
  type WaitReason,
} from "@/lib/admissions/application";
import {
  ACCEPT,
  DOCUMENT_KINDS,
  DOCUMENTS_BUCKET,
  fileProblem,
  kindsFor,
  MAX_FILES,
  type ChosenDocument,
  type DocumentKind,
  type FileType,
} from "@/lib/admissions/documents";
import {
  asksLocality,
  chosenGroup,
  claimedPoints,
  claimsAsked,
  criterionMax,
  criterionOf,
  DETAILS,
  groupChoices,
  isClaimed,
  PROOF,
  proofsFor,
  schemeMax,
  TYPED,
  type ClaimDraft,
  type EntryDraft,
  type EntryGroup,
  type PublicCriterion,
  type PublicEntryClass,
  type PublicEntryScheme,
} from "@/lib/admissions/entry-claims";
import { monthsInWords } from "@/lib/admissions/settings";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import type { Terms } from "@/lib/terms";
import { applyCopy } from "./copy";

type UploadLink = { kind: DocumentKind; n: number; path: string; token: string };
type Received = { kind: DocumentKind; n: number };
type Sent = {
  reference: string;
  kind: "application" | "waiting_list";
  reason: WaitReason | null;
  emailedTo: string | null;
  ageOutside: boolean;
  /** The day of the first list, for an entry-level application. */
  firstList: string | null;
  /** The private code for the application's own page (step 18): shown once, here and in the email. */
  accessCode: string | null;
  /** The files that arrived and were recorded; those whose upload failed; links that couldn't be made. */
  received: Received[];
  failed: UploadLink[];
  documentsLater: boolean;
};
type Files = Record<DocumentKind, File[]>;
const NO_FILES = Object.fromEntries(DOCUMENT_KINDS.map((k) => [k, []])) as unknown as Files;

const id = (field: string) => `apply-${field}`;

function hasAnything(d: Draft): boolean {
  return Boolean(d.classId || d.firstName.trim() || d.dateOfBirth || RELATIONS.some((r) => d.people[r].name.trim()));
}

export default function ApplyForm({
  page,
  terms,
  today,
  robotCheckSiteKey,
}: {
  page: PublicPage;
  terms: Terms;
  today: string;
  /** The "I'm not a robot" check's site key, from the server (#349); none, no check. */
  robotCheckSiteKey: string | null;
}) {
  const copy = applyCopy(terms);
  const storageKey = `rahat-apply:${page.school.slug}`;
  const onlySession = page.sessions.length === 1 ? page.sessions[0]!.id : "";

  const [draft, setDraft] = useState<Draft>(() => ({ ...emptyDraft(), sessionId: onlySession }));
  const [step, setStep] = useState<Step>("class");
  const [problems, setProblems] = useState<Problems>({});
  const [restored, setRestored] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [trap, setTrap] = useState("");
  // Shown on the last step only, so it runs while the family reads the form over.
  const robotCheck = useRef<RobotCheckHandle>(null);
  // Files can't be kept in the phone's storage like the draft; they live here
  // until the form is sent.
  const [files, setFiles] = useState<Files>(NO_FILES);
  const [fileProblems, setFileProblems] = useState<Partial<Record<DocumentKind, string>>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const loaded = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Bring back what was typed on this phone before, if it still fits the form.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const back = restoreDraft(JSON.parse(raw));
        if (!page.sessions.some((s) => s.id === back.sessionId)) back.sessionId = onlySession;
        if (!chosenClass(page, back)) back.classId = "";
        if (hasAnything(back)) {
          setDraft(back);
          setRestored(true);
        }
      }
    } catch {
      // Storage can be blocked or full; the form works without it.
    }
    loaded.current = true;
  }, [storageKey, page, onlySession]);

  useEffect(() => {
    if (!loaded.current || sent) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      // As above: keeping the draft is a convenience.
    }
  }, [draft, storageKey, sent]);

  // A problem goes as soon as its field is put right; new ones wait for Next.
  useEffect(() => {
    setProblems((shown) => {
      const keys = Object.keys(shown) as Field[];
      if (keys.length === 0) return shown;
      const now = checkStep(step, draft, chosenClass(page, draft)?.klass ?? null, today);
      const kept = Object.fromEntries(keys.filter((k) => now[k]).map((k) => [k, now[k]])) as Problems;
      return Object.keys(kept).length === keys.length && keys.every((k) => kept[k] === shown[k]) ? shown : kept;
    });
  }, [draft, step, page, today]);

  const picked = chosenClass(page, draft);
  const klass = picked?.klass ?? null;
  const session = page.sessions.find((s) => s.id === draft.sessionId) ?? null;
  const waiting = !isEntry(klass) && klass?.form === "waiting_list";
  const steps = stepsFor(klass);
  const stepIndex = Math.max(0, steps.indexOf(step));
  // Outside an entry-level scheme's window the page shows the dates only (the owner, 6 October 2026).
  const datesOnly = isEntry(klass) && klass.scheme.stage !== "open";

  function set(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }));
  }
  function setPerson(relation: Relation, patch: Partial<DraftPerson>) {
    setDraft((d) => ({ ...d, people: { ...d.people, [relation]: { ...d.people[relation], ...patch } } }));
  }
  function setEntry(patch: Partial<EntryDraft>) {
    setDraft((d) => ({ ...d, entry: { ...d.entry, ...patch } }));
  }
  function setClaim(kind: string, patch: Partial<ClaimDraft>) {
    setDraft((d) => {
      const was = d.entry.claims[kind] ?? { on: false, choice: "", details: {} };
      return { ...d, entry: { ...d.entry, claims: { ...d.entry.claims, [kind]: { ...was, ...patch } } } };
    });
  }

  function goTo(next: Step, withProblems: Problems = {}) {
    setProblems(withProblems);
    setStep(next);
    const first = Object.keys(withProblems)[0];
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      if (first) document.getElementById(id(first))?.focus();
      else headingRef.current?.focus();
    });
  }

  function onNext() {
    const found = checkStep(step, draft, klass, today);
    if (Object.keys(found).length > 0) {
      setProblems(found);
      requestAnimationFrame(() => document.getElementById(id(Object.keys(found)[0]!))?.focus());
      return;
    }
    goTo(steps[stepIndex + 1]!);
  }

  function addFile(kind: DocumentKind, file: File) {
    const why = fileProblem(file);
    setFileProblems((p) => ({ ...p, [kind]: why ? copy.documents.problems[why] : undefined }));
    if (why) return;
    setFiles((f) => ({ ...f, [kind]: [...f[kind], file].slice(0, MAX_FILES[kind]) }));
  }
  function removeFile(kind: DocumentKind, index: number) {
    setFiles((f) => ({ ...f, [kind]: f[kind].filter((_, i) => i !== index) }));
    setFileProblems((p) => ({ ...p, [kind]: undefined }));
  }

  /** The proofs the claims made need (an entry-level form only). */
  const proofs = isEntry(klass) ? proofsFor(klass.scheme, klass.entry, draft.entry) : [];

  /** The files to send, numbered within each kind, for the kinds this form asks for. */
  function chosenDocuments(): ChosenDocument[] {
    return kindsFor(draft.firstTime === "yes", proofs).flatMap((kind) =>
      files[kind].map((f, i) => ({ kind, n: i + 1, type: f.type as FileType, size: f.size })),
    );
  }

  /**
   * Uploads each file through its one-time link, one at a time (gentler on a
   * phone's signal), then asks Rahat to record what arrived. A file already
   * there, from an earlier try, counts as uploaded.
   */
  async function upload(reference: string, links: UploadLink[]): Promise<{ failed: UploadLink[]; received: Received[] | null }> {
    const storage = createClient().storage.from(DOCUMENTS_BUCKET);
    const failed: UploadLink[] = [];
    setProgress({ done: 0, total: links.length });
    for (const [i, link] of links.entries()) {
      const file = files[link.kind][link.n - 1];
      try {
        if (!file) throw new Error("file gone");
        const { error: problem } = await storage.uploadToSignedUrl(link.path, link.token, file, { contentType: file.type });
        if (problem && !/exists/i.test(problem.message)) failed.push(link);
      } catch {
        failed.push(link);
      }
      setProgress({ done: i + 1, total: links.length });
    }
    let received: Received[] | null = null;
    try {
      const res = await fetch(`/api/apply/${page.school.slug}/documents`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const body = (await res.json().catch(() => null)) as { ok: true; received: Received[] } | { ok: false } | null;
      if (body?.ok) received = body.received;
    } catch {
      // The files are stored; recording them can happen on a retry.
    }
    setProgress(null);
    return { failed, received };
  }

  async function retryUploads() {
    if (!sent || sending) return;
    setSending(true);
    const result = await upload(sent.reference, sent.failed);
    setSent((s) => (s ? { ...s, failed: result.failed, received: result.received ?? s.received } : s));
    setSending(false);
  }

  async function send() {
    if (sending) return;
    setError(null);
    const problem = firstProblem(draft, klass, today);
    if (problem) {
      goTo(problem.step, problem.problems);
      return;
    }
    if (!klass) return;
    setSending(true);
    let check: Record<string, string>;
    try {
      check = await robotCheckHeaders(robotCheckSiteKey, robotCheck.current);
    } catch {
      setError(copy.errors.robotCheck);
      setSending(false);
      return;
    }
    try {
      const res = await fetch(`/api/apply/${page.school.slug}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...check },
        body: JSON.stringify({ application: toApplication(draft, klass), documents: chosenDocuments(), website: trap }),
      });
      const body = (await res.json().catch(() => null)) as
        | {
            ok: true;
            reference: string;
            kind: Sent["kind"];
            reason: WaitReason | null;
            emailedTo: string | null;
            uploads: UploadLink[];
            uploadsFailed: boolean;
            firstList: string | null;
            accessCode?: string | null;
          }
        | { ok: false; error: string }
        | null;
      if (body?.ok) {
        // The application is saved: the draft can go.
        try {
          window.localStorage.removeItem(storageKey);
        } catch {
          // Nothing to tidy if storage is blocked.
        }
        const age = ageAgainstRule(draft.dateOfBirth, klass.age);
        const uploaded = body.uploads.length > 0 ? await upload(body.reference, body.uploads) : { failed: [], received: [] };
        setSent({
          reference: body.reference,
          kind: body.kind,
          reason: body.reason,
          emailedTo: body.emailedTo,
          ageOutside: Boolean(age?.outside),
          firstList: body.firstList ?? null,
          accessCode: body.accessCode ?? null,
          received: uploaded.received ?? [],
          failed: uploaded.failed,
          documentsLater: body.uploadsFailed,
        });
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0 });
          headingRef.current?.focus();
        });
        return;
      }
      const why = body && !body.ok ? body.error : "save_failed";
      if (why === "class_unavailable") {
        setError(copy.errors.classUnavailable);
        set({ classId: "" });
        goTo("class");
      } else if (why === "entry_closed") {
        setError(copy.errors.entryClosed);
        goTo("class");
      } else if (why === "invalid") setError(copy.errors.invalid);
      else if (why === "robot_check") setError(copy.errors.robotCheck);
      else if (why === "rate_limited") setError(copy.errors.rateLimited);
      else if (why === "not_found") setError(copy.errors.notFound);
      else setError(copy.errors.failed);
    } catch {
      setError(copy.errors.failed);
    } finally {
      setSending(false);
    }
  }

  function startAgain(keepFamily: boolean) {
    const fresh = { ...emptyDraft(), sessionId: onlySession };
    if (keepFamily) {
      // A brother or sister: the same parents and home.
      Object.assign(fresh, {
        people: draft.people,
        main: draft.main,
        signIn: draft.signIn,
        address: draft.address,
        locality: draft.locality,
        pincode: draft.pincode,
        // The same home: the locality chosen for points too.
        entry: { ...fresh.entry, localityId: draft.entry.localityId, localityTyped: draft.entry.localityTyped },
      });
    }
    setDraft(fresh);
    setFiles(NO_FILES);
    setFileProblems({});
    setSent(null);
    setRestored(false);
    setError(null);
    goTo("class");
  }

  const problem = (field: Field) => {
    const p = problems[field];
    return p ? copy.problems[p] : null;
  };

  // ─── after sending ──────────────────────────────────────────────────────

  if (sent) {
    const wait = sent.kind === "waiting_list";
    return (
      <section className="mt-8 flex flex-col gap-6" aria-labelledby={id("done")}>
        <h2 id={id("done")} ref={headingRef} tabIndex={-1} className="font-heading font-semibold text-text text-[26px] leading-[1.2] focus:outline-none">
          {wait ? copy.done.titleWait : copy.done.title}
        </h2>
        {wait && sent.reason ? <p className="text-[18px] leading-[1.55] text-text">{copy.done.why[sent.reason]}</p> : null}
        <div className="rounded-md border border-border bg-surface p-5 flex flex-col gap-2">
          <p className="text-[15px] text-muted">{copy.done.reference}</p>
          <p className="tabular-nums text-[26px] font-semibold tracking-wide text-text">{sent.reference}</p>
          <p className="text-[15px] leading-[1.5] text-muted">{copy.done.keep}</p>
          {sent.accessCode ? (
            <>
              <p className="mt-3 text-[15px] text-muted">{copy.done.code}</p>
              <p className="tabular-nums text-[26px] font-semibold tracking-wide text-text">{sent.accessCode}</p>
              <p className="text-[15px] leading-[1.5] text-muted">{copy.done.codeKeep}</p>
            </>
          ) : null}
          {/* The application's own page (step 18): the reference goes along; the code is typed there, never put in an address. */}
          <a
            href={`/apply/${page.school.slug}/status?reference=${encodeURIComponent(sent.reference)}`}
            className="mt-2 self-start text-[18px] text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
          >
            {copy.done.check}
          </a>
        </div>
        <p className="text-[18px] leading-[1.55] text-text">{sent.emailedTo ? copy.done.emailed(sent.emailedTo) : copy.done.notEmailed}</p>
        <p className="text-[18px] leading-[1.55] text-text">
          {sent.firstList ? copy.done.nextEntry(formatDate(sent.firstList)) : wait ? copy.done.nextWait : copy.done.next}
        </p>
        {sent.ageOutside ? <p className="text-[18px] leading-[1.55] text-text">{copy.done.ageNote}</p> : null}
        {sent.received.length > 0 ? <p className="text-[18px] leading-[1.55] text-text">{copy.done.documentsReceived(receivedInWords(sent.received, copy))}</p> : null}
        {sent.documentsLater ? <p className="text-[18px] leading-[1.55] text-text">{copy.done.documentsLater}</p> : null}
        {sent.failed.length > 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-[18px] leading-[1.55] text-primary-hover">
              {copy.done.documentsMissing(sent.failed.length)}
            </p>
            <PrimaryButton type="button" busy={sending} onClick={() => void retryUploads()}>
              {progress ? copy.finish.uploading(progress.done, progress.total) : sending ? copy.done.retrying : copy.done.retry}
            </PrimaryButton>
          </div>
        ) : null}
        <div>
          <SecondaryButton type="button" onClick={() => startAgain(true)}>
            {copy.done.another}
          </SecondaryButton>
        </div>
      </section>
    );
  }

  // ─── the steps ──────────────────────────────────────────────────────────

  return (
    <div className="mt-6 flex flex-col gap-8">
      {stepIndex === 0 ? <p className="text-[18px] leading-[1.55] text-muted">{copy.intro}</p> : null}
      {restored ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted">
          {copy.restored}
          <TextButton type="button" onClick={() => startAgain(false)}>
            {copy.startAgain}
          </TextButton>
        </p>
      ) : null}

      <nav aria-label={copy.stepOf(stepIndex + 1, steps.length)}>
        <p className="text-[15px] text-muted">{copy.stepOf(stepIndex + 1, steps.length)}</p>
        <ol className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-hidden="true">
          {steps.map((s, i) => (
            <li key={s} className={`h-1.5 rounded-full ${i <= stepIndex ? "bg-primary" : "bg-border"}`} />
          ))}
        </ol>
      </nav>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step === "finish") void send();
          else onNext();
        }}
        className="flex flex-col gap-6"
      >
        {/* Left empty by people; a bot that fills it in is told its form went. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={id("website")}>Website</label>
          <input id={id("website")} name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
        </div>

        <h2 ref={headingRef} tabIndex={-1} className="font-heading font-semibold text-text text-[26px] leading-[1.2] focus:outline-none">
          {step === "class"
            ? copy.klass.legend
            : step === "child"
              ? copy.child.heading
              : step === "family"
                ? copy.family.heading
                : step === "home"
                  ? copy.home.heading
                  : step === "schooling"
                    ? copy.schooling.heading
                    : step === "points"
                      ? copy.entry.points.heading
                      : step === "documents"
                      ? copy.documents.heading
                      : copy.finish.reviewHeading}
        </h2>

        {step === "class" ? (
          <>
            {page.sessions.length > 1 ? (
              <ChoiceGroup
                name={id("session")}
                legend={copy.klass.session}
                options={page.sessions.map((s) => ({ value: s.id, label: s.name }))}
                value={draft.sessionId}
                onChange={(v) => set({ sessionId: v, classId: "" })}
              />
            ) : null}
            {session ? (
              <>
                {session.note ? <p className="rounded-md border border-border bg-surface p-4 text-[18px] leading-[1.55] text-text">{session.note}</p> : null}
                {!session.taking && !session.entry_only ? (
                  <p className="text-[18px] leading-[1.55] text-text">{session.entry ? copy.klass.closedOthers : copy.klass.closedAll}</p>
                ) : null}
                <div id={id("class")} tabIndex={-1} className="focus:outline-none">
                  <ChoiceGroup
                    name={id("class-choice")}
                    legend={copy.klass.legend}
                    legendHidden
                    hint={copy.klass.sessionNote(session.name)}
                    layout="column"
                    options={session.classes.map((c) => ({
                      value: c.id,
                      label: c.name,
                      description: (
                        <ClassDetails
                          klass={c}
                          scheme={c.entry ? (session.entry ?? null) : null}
                          chosen={c.id === draft.classId}
                          taking={session.taking}
                          copy={copy}
                        />
                      ),
                    }))}
                    value={draft.classId}
                    onChange={(v) => set({ classId: v })}
                  />
                </div>
                {problem("class") ? <p className="text-[15px] text-primary-hover">{problem("class")}</p> : null}
                {isEntry(klass) ? <SchemePanel klass={klass} today={today} copy={copy} slug={page.school.slug} /> : null}
              </>
            ) : null}
          </>
        ) : null}

        {step === "child" ? (
          <>
            <TextField id={id("firstName")} label={copy.child.firstName} hint={copy.child.firstNameHint} value={draft.firstName} onChange={(e) => set({ firstName: e.target.value })} error={problem("firstName")} autoComplete="off" />
            <TextField id={id("lastName")} label={copy.child.lastName} optional={copy.child.optional} hint={copy.child.lastNameHint} value={draft.lastName} onChange={(e) => set({ lastName: e.target.value })} error={problem("lastName")} autoComplete="off" />
            <TextField
              id={id("dateOfBirth")}
              type="date"
              label={copy.child.dateOfBirth}
              value={draft.dateOfBirth}
              max={today}
              onChange={(e) => set({ dateOfBirth: e.target.value })}
              error={problem("dateOfBirth")}
              after={<AgeLine draft={draft} klass={klass} copy={copy} />}
            />
            <div id={id("gender")} tabIndex={-1} className="focus:outline-none">
              <ChoiceGroup
                name={id("gender-choice")}
                legend={copy.child.gender}
                options={GENDERS.map((g) => ({ value: g, label: copy.child.genders[g] }))}
                value={draft.gender}
                onChange={(v) => set({ gender: v as Draft["gender"] })}
              />
              {problem("gender") ? <p className="mt-1.5 text-[15px] text-primary-hover">{problem("gender")}</p> : null}
            </div>
          </>
        ) : null}

        {step === "family" ? (
          <>
            <p className="-mt-3 text-[18px] leading-[1.55] text-muted">{copy.family.intro}</p>
            {problem("people") ? (
              <p id={id("people")} tabIndex={-1} className="text-[15px] text-primary-hover focus:outline-none">
                {problem("people")}
              </p>
            ) : null}
            {RELATIONS.map((relation) => {
              const p = draft.people[relation];
              return (
                <fieldset key={relation} className="flex min-w-0 flex-col gap-4 rounded-md border border-border p-4">
                  <legend className="px-1 text-[18px] font-medium text-text">{copy.family.people[relation]}</legend>
                  <TextField id={id(`${relation}Name`)} label={copy.family.name} value={p.name} onChange={(e) => setPerson(relation, { name: e.target.value })} error={problem(`${relation}Name`)} autoComplete="off" />
                  {relation === "guardian" ? (
                    <TextField id={id("guardianRelation")} label={copy.family.guardianRelation} hint={copy.family.guardianRelationHint} value={p.guardianRelation} onChange={(e) => setPerson(relation, { guardianRelation: e.target.value })} error={problem("guardianRelation")} autoComplete="off" />
                  ) : null}
                  <TextField id={id(`${relation}Phone`)} type="tel" inputMode="tel" label={copy.family.phone} value={p.phone} onChange={(e) => setPerson(relation, { phone: e.target.value })} error={problem(`${relation}Phone`)} autoComplete="off" />
                  <TextField id={id(`${relation}Email`)} type="email" inputMode="email" label={copy.family.email} value={p.email} onChange={(e) => setPerson(relation, { email: e.target.value })} error={problem(`${relation}Email`)} autoComplete="off" />
                </fieldset>
              );
            })}
            <PersonChoice field="main" legend={copy.family.main} hint={copy.family.mainHint} draft={draft} copy={copy} problem={problem("main")} onChange={(r) => set({ main: r })} detail={(p) => p.phone} />
            <PersonChoice field="signIn" legend={copy.family.signIn} hint={copy.family.signInHint} draft={draft} copy={copy} problem={problem("signIn")} onChange={(r) => set({ signIn: r })} detail={(p) => p.email} />
          </>
        ) : null}

        {step === "home" ? (
          <>
            <TextAreaField id={id("address")} label={copy.home.address} hint={copy.home.addressHint} rows={3} value={draft.address} onChange={(e) => set({ address: e.target.value })} error={problem("address")} />
            {/* An entry-level form asks the locality on "Your points", from the school's list. */}
            {isEntry(klass) && asksLocality(klass.scheme) ? null : (
              <TextField id={id("locality")} label={copy.home.locality} optional={copy.child.optional} hint={copy.home.localityHint} value={draft.locality} onChange={(e) => set({ locality: e.target.value })} error={problem("locality")} />
            )}
            <TextField id={id("pincode")} label={copy.home.pincode} inputMode="numeric" autoComplete="postal-code" value={draft.pincode} onChange={(e) => set({ pincode: e.target.value })} error={problem("pincode")} width="w-full sm:max-w-[10rem]" />
          </>
        ) : null}

        {step === "schooling" ? (
          <>
            <div id={id("firstTime")} tabIndex={-1} className="focus:outline-none">
              <ChoiceGroup
                name={id("firstTime-choice")}
                legend={copy.schooling.firstTime}
                layout="column"
                options={[
                  { value: "yes", label: copy.schooling.firstTimeYes },
                  { value: "no", label: copy.schooling.firstTimeNo },
                ]}
                value={draft.firstTime}
                onChange={(v) => set({ firstTime: v as Draft["firstTime"] })}
              />
              {problem("firstTime") ? <p className="mt-1.5 text-[15px] text-primary-hover">{problem("firstTime")}</p> : null}
            </div>
            {draft.firstTime === "no" ? (
              <>
                <TextField id={id("previousSchool")} label={copy.schooling.previousSchool} value={draft.previousSchool} onChange={(e) => set({ previousSchool: e.target.value })} error={problem("previousSchool")} />
                <SelectField id={id("previousBoard")} label={copy.schooling.previousBoard} value={draft.previousBoard} onChange={(e) => set({ previousBoard: e.target.value })} error={problem("previousBoard")}>
                  <option value="">{copy.schooling.boardNone}</option>
                  {BOARDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </SelectField>
                <TextField id={id("previousClass")} label={copy.schooling.previousClass} optional={copy.child.optional} value={draft.previousClass} onChange={(e) => set({ previousClass: e.target.value })} error={problem("previousClass")} width="w-full sm:max-w-[10rem]" />
                <TextField id={id("previousResult")} label={copy.schooling.previousResult} optional={copy.child.optional} hint={copy.schooling.previousResultHint} value={draft.previousResult} onChange={(e) => set({ previousResult: e.target.value })} error={problem("previousResult")} />
                <div id={id("tcStatus")} tabIndex={-1} className="focus:outline-none">
                  <ChoiceGroup
                    name={id("tc-choice")}
                    legend={copy.schooling.tc}
                    options={[
                      { value: "issued", label: copy.schooling.tcIssued },
                      { value: "later", label: copy.schooling.tcLater },
                    ]}
                    value={draft.tcStatus}
                    onChange={(v) => set({ tcStatus: v as Draft["tcStatus"] })}
                  />
                  {problem("tcStatus") ? <p className="mt-1.5 text-[15px] text-primary-hover">{problem("tcStatus")}</p> : null}
                </div>
              </>
            ) : null}
            <TextAreaField id={id("latestRecord")} label={copy.schooling.latestRecord} hint={copy.schooling.latestRecordHint} rows={2} value={draft.latestRecord} onChange={(e) => set({ latestRecord: e.target.value })} error={problem("latestRecord")} />
            {asksClassX(klass) ? (
              <fieldset className="flex min-w-0 flex-col gap-4 rounded-md border border-border p-4">
                <legend className="px-1 text-[18px] font-medium text-text">{copy.schooling.classX.heading}</legend>
                <TextField id={id("classXBoard")} label={copy.schooling.classX.board} value={draft.classXBoard} onChange={(e) => set({ classXBoard: e.target.value })} error={problem("classXBoard")} />
                <TextField id={id("classXRollNo")} label={copy.schooling.classX.rollNo} optional={copy.child.optional} value={draft.classXRollNo} onChange={(e) => set({ classXRollNo: e.target.value })} error={problem("classXRollNo")} />
                <TextField id={id("classXMarks")} label={copy.schooling.classX.marks} optional={copy.child.optional} hint={copy.schooling.classX.marksHint} value={draft.classXMarks} onChange={(e) => set({ classXMarks: e.target.value })} error={problem("classXMarks")} />
                {klass?.streams?.length ? (
                  <SelectField id={id("stream")} label={copy.schooling.classX.stream} value={draft.stream} onChange={(e) => set({ stream: e.target.value })} error={problem("stream")}>
                    <option value="">{copy.schooling.classX.streamNone}</option>
                    {klass.streams.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </SelectField>
                ) : (
                  <TextField id={id("stream")} label={copy.schooling.classX.stream} optional={copy.child.optional} value={draft.stream} onChange={(e) => set({ stream: e.target.value })} error={problem("stream")} />
                )}
              </fieldset>
            ) : null}
            {klass?.transfer_only ? (
              <fieldset className="flex min-w-0 flex-col gap-4 rounded-md border border-border p-4">
                <legend className="px-1 text-[18px] font-medium text-text">{copy.schooling.transfer.heading}</legend>
                <TextAreaField id={id("transferReason")} label={copy.schooling.transfer.reason} hint={copy.schooling.transfer.reasonHint} rows={2} value={draft.transferReason} onChange={(e) => set({ transferReason: e.target.value })} error={problem("transferReason")} />
              </fieldset>
            ) : null}
          </>
        ) : null}

        {step === "points" && isEntry(klass) ? (
          <PointsStep draft={draft} klass={klass} copy={copy} problem={problem} setEntry={setEntry} setClaim={setClaim} />
        ) : null}

        {step === "documents" ? (
          <>
            <p className="-mt-3 text-[18px] leading-[1.55] text-muted">{copy.documents.intro}</p>
            <p className="-mt-3 text-[15px] leading-[1.5] text-muted">{copy.documents.notKept}</p>
            {kindsFor(draft.firstTime === "yes").map((kind) => (
              <DocumentPicker
                key={kind}
                kind={kind}
                files={files[kind]}
                copy={copy}
                problem={fileProblems[kind] ?? null}
                onAdd={(f) => addFile(kind, f)}
                onRemove={(i) => removeFile(kind, i)}
              />
            ))}
            {proofs.length > 0 ? (
              <section className="flex flex-col gap-4" aria-labelledby={id("proofs")}>
                <h3 id={id("proofs")} className="pt-2 text-[18px] font-medium text-text">
                  {copy.documents.proofsHeading}
                </h3>
                <p className="-mt-2 text-[15px] leading-[1.55] text-muted">{copy.documents.proofsIntro}</p>
                {proofs.map((kind) => (
                  <DocumentPicker
                    key={kind}
                    kind={kind}
                    files={files[kind]}
                    copy={copy}
                    problem={fileProblems[kind] ?? null}
                    onAdd={(f) => addFile(kind, f)}
                    onRemove={(i) => removeFile(kind, i)}
                  />
                ))}
              </section>
            ) : null}
          </>
        ) : null}

        {step === "finish" ? (
          <>
            <section className="flex flex-col gap-4" aria-labelledby={id("ids")}>
              <h3 id={id("ids")} className="text-[18px] font-medium text-text">
                {copy.finish.heading}
              </h3>
              <p className="-mt-2 text-[15px] leading-[1.55] text-muted">{copy.finish.intro}</p>
              <Identifier field="apaarId" label={copy.finish.apaar} hint={copy.finish.apaarHint} value={draft.apaarId} declined={draft.apaarDeclined} copy={copy} problem={problem("apaarId")} onValue={(v) => set({ apaarId: v })} onDeclined={(v) => set({ apaarDeclined: v })} />
              <Identifier field="pen" label={copy.finish.pen} hint={copy.finish.penHint} value={draft.pen} declined={draft.penDeclined} copy={copy} problem={problem("pen")} onValue={(v) => set({ pen: v })} onDeclined={(v) => set({ penDeclined: v })} />
              <Identifier field="aadhaar" label={copy.finish.aadhaar} hint={copy.finish.aadhaarHint} value={draft.aadhaar} declined={draft.aadhaarDeclined} copy={copy} problem={problem("aadhaar")} onValue={(v) => set({ aadhaar: v })} onDeclined={(v) => set({ aadhaarDeclined: v })} />
            </section>
            {klass && session ? (
              <div className="rounded-md border border-border bg-surface p-4 text-[18px] leading-[1.55] text-text">
                <p>{copy.finish.reviewFor([draft.firstName.trim(), draft.lastName.trim()].filter(Boolean).join(" "), klass.name, session.name)}</p>
                {waiting ? <p className="mt-1 text-muted">{copy.finish.reviewWait}</p> : null}
                {isEntry(klass) ? <p className="mt-1 text-muted">{reviewPoints(draft, klass, copy)}</p> : null}
                <p className="mt-1 text-muted">
                  {chosenDocuments().length > 0 ? copy.documents.review(chosenDocuments().length) : copy.documents.none}
                </p>
              </div>
            ) : null}
            <div id={id("declared")} tabIndex={-1} className="focus:outline-none flex flex-col gap-1.5">
              <CheckChip checked={draft.declared} onChange={() => set({ declared: !draft.declared })} readOnly={sending}>
                {copy.finish.declare}
              </CheckChip>
              {problem("declared") ? <p className="text-[15px] text-primary-hover">{problem("declared")}</p> : null}
            </div>
          </>
        ) : null}

        {step === "finish" && robotCheckSiteKey ? <RobotCheck ref={robotCheck} siteKey={robotCheckSiteKey} /> : null}
        <FormMessage error={error} />

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {datesOnly ? null : step === "finish" ? (
            <PrimaryButton type="submit" busy={sending}>
              {progress ? copy.finish.uploading(progress.done, progress.total) : sending ? copy.finish.sending : waiting ? copy.finish.sendWait : copy.finish.send}
            </PrimaryButton>
          ) : (
            <PrimaryButton type="submit">{copy.next}</PrimaryButton>
          )}
          {stepIndex > 0 ? (
            <SecondaryButton type="button" busy={sending} onClick={() => goTo(steps[stepIndex - 1]!)}>
              {copy.back}
            </SecondaryButton>
          ) : null}
        </div>
      </form>
    </div>
  );
}

type Copy = ReturnType<typeof applyCopy>;

/** "Your child's photo, Birth certificate (2 pages)". */
function receivedInWords(received: Received[], copy: Copy): string {
  const counts = new Map<DocumentKind, number>();
  for (const r of received) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  return DOCUMENT_KINDS.filter((kind) => counts.has(kind))
    .map((kind) => [kind, counts.get(kind)!] as const)
    .map(([kind, n]) => (n > 1 ? `${copy.documents.kinds[kind].label} (${copy.done.pages(n)})` : copy.documents.kinds[kind].label))
    .join(", ");
}

/** One kind of document: the files chosen, each removable, and a button to choose one (or add a page). */
function DocumentPicker({
  kind,
  files,
  copy,
  problem,
  onAdd,
  onRemove,
}: {
  kind: DocumentKind;
  files: File[];
  copy: Copy;
  problem: string | null;
  onAdd: (file: File) => void;
  onRemove: (index: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const words = copy.documents.kinds[kind];
  return (
    <fieldset id={id(`doc-${kind}`)} className="flex min-w-0 flex-col gap-3 rounded-md border border-border p-4">
      <legend className="px-1 text-[18px] font-medium text-text">{words.label}</legend>
      <p className="-mt-1 text-[15px] leading-[1.5] text-muted">{words.hint}</p>
      {files.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex min-w-0 items-center gap-3 text-[15px] text-text">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-[15px] text-muted">{copy.documents.size(f.size)}</span>
              <TextButton type="button" aria-label={copy.documents.remove(f.name)} onClick={() => onRemove(i)}>
                {copy.documents.removeShort}
              </TextButton>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length < MAX_FILES[kind] ? (
        <div>
          <input
            ref={input}
            id={id(`file-${kind}`)}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onAdd(file);
            }}
          />
          <SecondaryButton type="button" onClick={() => input.current?.click()}>
            {files.length > 0 ? copy.documents.chooseAnother : copy.documents.choose}
          </SecondaryButton>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {problem}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * Under a Class's name: the form it opens and, once chosen, why it is the
 * waiting list, "transfer only" and its age rule, in the box the parent just
 * pressed rather than below a long list.
 */
function ClassDetails({
  klass,
  scheme,
  chosen,
  taking,
  copy,
}: {
  klass: PublicClass;
  scheme: PublicEntryScheme | null;
  chosen: boolean;
  taking: boolean;
  copy: Copy;
}) {
  if (scheme) {
    // An entry Class: its window for forms; the scheme opens below once it is chosen.
    const line =
      scheme.stage === "open"
        ? copy.entry.line.open(formatDate(scheme.forms_close))
        : scheme.stage === "before"
          ? copy.entry.line.before(formatDate(scheme.forms_open))
          : copy.entry.line.after(formatDate(scheme.forms_close));
    return (
      <span className="flex flex-col gap-1">
        <span>{line}</span>
        {chosen && klass.age ? <span>{copy.klass.ageRule(klass.age.min_months, klass.age.max_months, formatDate(klass.age.reference_date))}</span> : null}
      </span>
    );
  }
  const form = taking ? (klass.form === "application" ? copy.klass.open : copy.klass.wait) : null;
  if (!chosen) return form;
  return (
    <span className="flex flex-col gap-1">
      {form ? <span>{form}</span> : null}
      {klass.form === "waiting_list" && klass.reason && taking ? <span>{copy.klass.reasons[klass.reason]}</span> : null}
      {klass.transfer_only ? <span>{copy.klass.transferOnly}</span> : null}
      {klass.age ? <span>{copy.klass.ageRule(klass.age.min_months, klass.age.max_months, formatDate(klass.age.reference_date))}</span> : null}
    </span>
  );
}

/** The child's age on the Class's reference date, and a warning when it is outside the rule. */
function AgeLine({ draft, klass, copy }: { draft: Draft; klass: PublicClass | null; copy: Copy }) {
  if (!klass?.age) return null;
  const age = ageAgainstRule(draft.dateOfBirth, klass.age);
  if (!age) return null;
  return (
    <span className="flex flex-col gap-1">
      <span>{copy.child.ageOn(monthsInWords(age.months), formatDate(klass.age.reference_date))}</span>
      {age.outside ? <span className="text-text">{copy.child.ageOutside(klass.name, klass.age.relaxation_days)}</span> : null}
    </span>
  );
}

/** Choose one of the people already named: the main contact, or the sign-in email. */
function PersonChoice({
  field,
  legend,
  hint,
  draft,
  copy,
  problem,
  onChange,
  detail,
}: {
  field: "main" | "signIn";
  legend: string;
  hint: string;
  draft: Draft;
  copy: Copy;
  problem: string | null;
  onChange: (r: Relation) => void;
  detail: (p: DraftPerson) => string;
}) {
  const named = namedPeople(draft);
  return (
    <div id={id(field)} tabIndex={-1} className="focus:outline-none">
      {named.length === 0 ? (
        <fieldset>
          <legend className="text-[15px] font-medium text-text">{legend}</legend>
          <p className="mt-1 text-[15px] text-muted">{copy.family.noneNamed}</p>
        </fieldset>
      ) : (
        <ChoiceGroup
          name={id(`${field}-choice`)}
          legend={legend}
          hint={hint}
          layout="column"
          options={named.map((r) => ({
            value: r,
            label: `${draft.people[r].name.trim()} (${copy.family.people[r].toLowerCase()})`,
            description: detail(draft.people[r]).trim() || undefined,
          }))}
          value={draft[field]}
          onChange={(v) => onChange(v as Relation)}
        />
      )}
      {problem ? <p className="mt-1.5 text-[15px] text-primary-hover">{problem}</p> : null}
    </div>
  );
}

/** An optional identity number, with "I'd rather not give this". */
function Identifier({
  field,
  label,
  hint,
  value,
  declined,
  copy,
  problem,
  onValue,
  onDeclined,
}: {
  field: Field;
  label: string;
  hint: string;
  value: string;
  declined: boolean;
  copy: Copy;
  problem: string | null;
  onValue: (v: string) => void;
  onDeclined: (v: boolean) => void;
}): ReactNode {
  return (
    <div className="flex flex-col gap-2">
      {declined ? (
        <p className="text-[15px] font-medium text-text">{label}</p>
      ) : (
        <TextField id={id(field)} label={label} optional={copy.child.optional} hint={hint} inputMode="numeric" autoComplete="off" value={value} onChange={(e) => onValue(e.target.value)} error={problem} />
      )}
      <div>
        <CheckChip checked={declined} onChange={() => onDeclined(!declined)}>
          {copy.finish.decline}
        </CheckChip>
      </div>
    </div>
  );
}

type EntryClass = PublicClass & { entry: PublicEntryClass; scheme: PublicEntryScheme };

/** A criterion in the parent's words: the school's community named, else Rahat's own label. */
function criterionLabel(c: PublicCriterion, copy: Copy): string {
  if (c.kind === "own_community" && c.community) return copy.entry.points.community(c.community);
  return copy.entry.points.labels[c.kind] ?? c.label;
}

/** The group's seats and how they are filled. */
function groupSeats(klass: EntryClass, group: EntryGroup) {
  return group === "general" ? klass.entry.general : (klass.entry.groups.find((g) => g.kind === group) ?? klass.entry.general);
}

/** "Points claimed: 95 of 100, in the general seats.", for the check before sending. */
function reviewPoints(draft: Draft, klass: EntryClass, copy: Copy): string {
  const group = copy.entry.points.groups[chosenGroup(klass.scheme, klass.entry, draft.entry)];
  if (klass.scheme.criteria.length === 0) return copy.finish.reviewLottery(group);
  return copy.finish.reviewPoints(claimedPoints(klass.scheme, draft.entry, draft.gender).total, schemeMax(klass.scheme), group);
}

/** The next list, or closing, still ahead after forms close. */
function nextDate(scheme: PublicEntryScheme, today: string) {
  return scheme.steps
    .filter((s) => (s.step === "first_list" || s.step === "second_list" || s.step === "later_list" || s.step === "closing") && s.starts_on >= today)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0] as
    | { step: "first_list" | "second_list" | "later_list" | "closing"; starts_on: string }
    | undefined;
}

/**
 * The published scheme, under the Class list once an entry Class is chosen:
 * where forms stand (open until, open on, or closed with the next date), then
 * the seats, the points and the dates, so a parent can read it before forms
 * open, as Delhi requires schools to publish it.
 */
function SchemePanel({ klass, today, copy, slug }: { klass: EntryClass; today: string; copy: Copy; slug: string }) {
  const { scheme, entry: seats } = klass;
  const words = copy.entry;
  const next = nextDate(scheme, today);
  const bands = scheme.criteria.find((c) => c.answer === "bands");
  const where =
    scheme.stage === "open"
      ? words.stage.open(formatDate(scheme.forms_close))
      : scheme.stage === "before"
        ? words.stage.before(formatDate(scheme.forms_open), formatDate(scheme.forms_close))
        : [words.stage.after(formatDate(scheme.forms_close)), next ? words.stage.next[next.step](formatDate(next.starts_on)) : ""].join(" ").trim();
  return (
    <section className="flex flex-col gap-5 rounded-md border border-border bg-surface p-5" aria-labelledby={id("scheme")}>
      <p className="text-[18px] font-medium leading-[1.5] text-text">{where}</p>
      {/* Once forms close, the lists and the draws' notices are on their own page (step 17). */}
      {scheme.stage === "after" ? (
        <a href={`/apply/${slug}/lists?class=${klass.id}`} className="self-start text-[18px] text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
          {words.stage.lists}
        </a>
      ) : null}
      <h3 id={id("scheme")} className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {words.scheme.heading(klass.name)}
      </h3>
      <div className="flex flex-col gap-2 text-[15px] leading-[1.55] text-text">
        <p>{words.scheme.seats(klass.name, seats.seats, seats.lottery)}</p>
        <ul className="flex flex-col gap-1">
          <li>{words.scheme.general(seats.general.seats, seats.general.fill)}</li>
          {seats.groups.map((g) => (
            <li key={g.kind}>{words.scheme.group(words.points.groups[g.kind], g.seats, g.fill)}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-2">
        <h4 className="text-[18px] font-medium text-text">{words.scheme.pointsHeading}</h4>
        {scheme.criteria.length === 0 ? (
          <p className="text-[15px] leading-[1.55] text-text">{words.scheme.noPoints}</p>
        ) : (
          <>
            <ul className="flex flex-col gap-2 text-[15px] leading-[1.5] text-text">
              {scheme.criteria.map((c) => (
                <li key={c.kind}>
                  <span className="font-medium">{criterionLabel(c, copy)}</span>
                  {c.answer === "yes" ? `: ${words.points.pointsBeside(c.options[0]?.points ?? 0)}` : null}
                  {c.answer !== "yes" ? (
                    <ul className="mt-1 flex flex-col gap-0.5 pl-4 text-muted">
                      {c.options.map((o) => (
                        <li key={o.id}>{words.scheme.bandLine(o.label, o.points)}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="text-[15px] text-text">{words.scheme.max(schemeMax(scheme))}</p>
            {bands ? (
              <details className="text-[15px] leading-[1.5] text-text">
                <summary className="cursor-pointer underline underline-offset-4 decoration-muted/60">{words.scheme.localitiesSummary}</summary>
                <ul className="mt-2 flex flex-col gap-2">
                  {bands.options.map((o) => {
                    const names = scheme.localities.filter((l) => l.option_id === o.id).map((l) => l.name);
                    return (
                      <li key={o.id}>
                        <span className="font-medium">{o.label}</span>: {names.length > 0 ? names.join(", ") : words.scheme.noLocalities}
                      </li>
                    );
                  })}
                </ul>
              </details>
            ) : null}
          </>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h4 className="text-[18px] font-medium text-text">{words.scheme.datesHeading}</h4>
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-[15px] leading-[1.45]">
          {scheme.steps.map((s) => (
            <div key={s.step} className="contents">
              <dt className="text-text">{words.scheme.steps[s.step]}</dt>
              <dd className="text-right text-muted">{s.ends_on ? words.scheme.window(formatDate(s.starts_on), formatDate(s.ends_on)) : formatDate(s.starts_on)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/**
 * "Your points" (step 14): the locality, chosen from the school's list or
 * typed; each claim the scheme takes, with the details the office needs to
 * check it and where its proof comes from; the girl child from the child's
 * gender; the group of seats, when the child qualifies for one; and the points
 * the answers would earn.
 */
function PointsStep({
  draft,
  klass,
  copy,
  problem,
  setEntry,
  setClaim,
}: {
  draft: Draft;
  klass: EntryClass;
  copy: Copy;
  problem: (field: Field) => string | null;
  setEntry: (patch: Partial<EntryDraft>) => void;
  setClaim: (kind: string, patch: Partial<ClaimDraft>) => void;
}) {
  const { scheme, entry: seats } = klass;
  const words = copy.entry.points;
  const e = draft.entry;
  const named = namedPeople(draft);
  const distance = scheme.criteria.find((c) => c.answer === "bands") ?? null;
  const locality = scheme.localities.find((l) => l.id === e.localityId);
  const band = locality && distance ? distance.options.find((o) => o.id === locality.option_id) : null;
  const girl = criterionOf(scheme, "girl_child");
  const asked = claimsAsked(scheme, seats);
  const choices = groupChoices(scheme, seats, e);
  const group = chosenGroup(scheme, seats, e);
  const points = claimedPoints(scheme, e, draft.gender);
  const proofNote = (kind: string) =>
    PROOF[kind] === "school_records" ? words.proof.school_records : PROOF[kind] && PROOF[kind] !== "birth_certificate" ? words.proof.upload : null;

  return (
    <>
      <p className="-mt-3 text-[18px] leading-[1.55] text-muted">{words.intro}</p>

      {distance ? (
        <div className="flex flex-col gap-3">
          <SelectField
            id={id("entryLocality")}
            label={words.locality}
            hint={words.localityHint}
            value={e.localityId}
            onChange={(ev) => setEntry({ localityId: ev.target.value })}
            error={problem("entryLocality")}
          >
            <option value="">{words.localityChoose}</option>
            {scheme.localities.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
            <option value={TYPED}>{words.localityTypedOption}</option>
          </SelectField>
          {band ? <p className="text-[15px] text-text">{words.band(band.label, band.points)}</p> : null}
          {e.localityId === TYPED ? (
            <TextField
              id={id("entryLocalityTyped")}
              label={words.localityTyped}
              hint={words.localityTypedHint}
              value={e.localityTyped}
              onChange={(ev) => setEntry({ localityTyped: ev.target.value })}
              error={problem("entryLocalityTyped")}
            />
          ) : null}
          {e.localityId ? <p className="text-[15px] text-muted">{words.addressProof}</p> : null}
        </div>
      ) : null}

      {girl && draft.gender === "girl" ? <p className="text-[18px] text-text">{words.girl(criterionMax(girl))}</p> : null}

      {asked.length > 0 ? (
        <section className="flex flex-col gap-4" aria-labelledby={id("claims")}>
          <h3 id={id("claims")} className="text-[18px] font-medium text-text">
            {words.claimsHeading}
          </h3>
          {asked.map(({ kind, criterion }) => {
            const claim = e.claims[kind] ?? { on: false, choice: "", details: {} };
            const claimed = isClaimed(e, kind, criterion);
            const label = criterion ? criterionLabel(criterion, copy) : (words.labels[kind] ?? kind);
            const note = claimed ? proofNote(kind) : null;
            if (criterion?.answer === "choice") {
              return (
                <div key={kind} className="flex flex-col gap-1.5">
                  <ChoiceGroup
                    name={id(`claim-${kind}-choice`)}
                    legend={label}
                    options={[
                      ...criterion.options.map((o) => ({ value: o.choice ?? o.id, label: o.label, description: words.pointsBeside(o.points) })),
                      { value: "none", label: words.neither },
                    ]}
                    value={claim.choice}
                    onChange={(v) => setClaim(kind, { choice: v })}
                  />
                  {note ? <p className="text-[15px] text-muted">{note}</p> : null}
                </div>
              );
            }
            return (
              <div key={kind} className="flex flex-col gap-3 rounded-md border border-border p-4">
                <div>
                  <CheckChip checked={claim.on} onChange={() => setClaim(kind, { on: !claim.on })}>
                    {label}
                  </CheckChip>
                  <p className="mt-1.5 text-[15px] text-muted">
                    {criterion ? words.pointsBeside(criterion.options[0]?.points ?? 0) : words.groupOnly(words.groups[kind as EntryGroup] ?? kind)}
                  </p>
                </div>
                {claim.on
                  ? (DETAILS[kind] ?? []).map((d) => {
                      const field: Field = `claim-${kind}-${d.key}`;
                      const value = claim.details[d.key] ?? "";
                      const setDetail = (v: string) => setClaim(kind, { details: { ...claim.details, [d.key]: v } });
                      if (d.key === "parent") {
                        return (
                          <div key={d.key} id={id(field)} tabIndex={-1} className="focus:outline-none">
                            {named.length === 0 ? (
                              <p className="text-[15px] text-muted">{words.noParents}</p>
                            ) : (
                              <ChoiceGroup
                                name={id(`${field}-choice`)}
                                legend={words.details.parent}
                                options={named.map((r) => ({ value: r, label: `${draft.people[r].name.trim()} (${copy.family.people[r].toLowerCase()})` }))}
                                value={value}
                                onChange={setDetail}
                              />
                            )}
                            {problem(field) ? <p className="mt-1.5 text-[15px] text-primary-hover">{problem(field)}</p> : null}
                          </div>
                        );
                      }
                      return (
                        <TextField
                          key={d.key}
                          id={id(field)}
                          label={words.details[d.key]}
                          optional={d.required ? undefined : copy.child.optional}
                          hint={words.detailHints[d.key]}
                          inputMode={d.key === "year" ? "numeric" : undefined}
                          width={d.key === "year" || d.key === "section" ? "w-full sm:max-w-[10rem]" : undefined}
                          value={value}
                          onChange={(ev) => setDetail(ev.target.value)}
                          error={problem(field)}
                          autoComplete="off"
                        />
                      );
                    })
                  : null}
                {note ? <p className="text-[15px] text-muted">{note}</p> : null}
              </div>
            );
          })}
        </section>
      ) : null}

      {seats.groups.length > 0 ? (
        <div id={id("entryGroup")} tabIndex={-1} className="focus:outline-none">
          {choices.length > 1 ? (
            <ChoiceGroup
              name={id("entryGroup-choice")}
              legend={words.group}
              hint={words.groupHint}
              layout="column"
              options={choices.map((g) => ({ value: g, label: words.groups[g], description: words.groupDetail(groupSeats(klass, g).seats, groupSeats(klass, g).fill) }))}
              value={e.group}
              onChange={(v) => setEntry({ group: v as EntryGroup })}
            />
          ) : (
            <p className="text-[18px] text-text">{words.onlyGeneral}</p>
          )}
          {problem("entryGroup") ? <p className="mt-1.5 text-[15px] text-primary-hover">{problem("entryGroup")}</p> : null}
        </div>
      ) : null}

      <div className="rounded-md border border-border bg-surface p-4 text-[18px] leading-[1.55] text-text" aria-live="polite">
        {scheme.criteria.length > 0 ? <p className="font-medium">{words.total(points.total, schemeMax(scheme))}</p> : null}
        {points.lines.some((l) => l.placedLater) ? <p className="mt-1 text-muted">{words.localityLater}</p> : null}
        {groupSeats(klass, group).fill === "lottery" ? <p className="mt-1 text-muted">{words.byLottery(words.groups[group])}</p> : null}
      </div>
    </>
  );
}
