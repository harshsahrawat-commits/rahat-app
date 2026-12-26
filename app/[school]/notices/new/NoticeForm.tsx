"use client";

/**
 * The "Write a notice" form (docs/build-plan.md, decision 6; the owner's
 * answers of 29 October 2026).
 *
 * WHO IT IS FOR comes first: a kind of audience the person may write to
 * (parents of the whole school, of some Classes, of a Section, of a teaching
 * group, one child's parents; all staff, the teachers of some Classes or of a
 * subject), then which ones. As the choice changes, Rahat counts who it
 * reaches today (GET /api/notices/reach) and says so beside the form, with
 * how many of those children have no parent on Rahat yet. One child is found
 * by name or admission number (GET /api/notices/children), among the children
 * within the person's reach only.
 *
 * ONE CHILD'S PARENTS, ONCE CHOSEN, are offered "Ask in Messages" (requests,
 * R10's second part; lib/requests/notice-ask.ts): a notice is one-way, so
 * when the family should answer, the person writes to them in Messages
 * instead, with the words typed here carried over. It replaces "Ask for a
 * reply"; notices that asked for one keep their reply box until replies close.
 *
 * THEN THE WORDS: a title, the text (spoken into, where the server can hear:
 * voice V5, components/speech/SpeakIntoBox.tsx), an optional deadline with "About how many
 * days does this take?" once there is one (Q3), and Urgent. Beside the form,
 * where it will land, by the sender's own choices (lib/notices/level.ts,
 * levelFromSender), and, while JEV decides the level once the notice is sent
 * (`rahatReads`), that Rahat reads the words then and can change it.
 *
 * A FORM TO SIGN (the signing tail's S4c): a notice to parents can attach one
 * of the school's issued documents (lib/documents/signing/notice-forms.ts),
 * which families read and download on the notice, and choose whether each
 * family signs it, once or twice (both parents); signing needs a deadline,
 * and the notice then waits for each family's signature instead of Done.
 *
 * A FILE TO UPLOAD (S6): a notice to parents can name a file each family
 * uploads, with or without a form; it needs a deadline, and the notice waits
 * for each family's upload instead of Done.
 *
 * FILES (Harsh, 22 December 2026): a notice to parents takes up to five PDFs
 * or photos of the sender's own, such as a form also given out on paper
 * (components/documents/AddFiles.tsx). Each is uploaded as it is chosen;
 * families get them only when the notice is sent, and Send waits while one is
 * still on its way.
 *
 * A TEMPLATE TO FILL IN (S5): a notice to staff can attach one of the
 * sender's Workspace templates (lib/documents/notice-templates.ts); each
 * person it reaches gets their own copy and submits it as a PDF, which is
 * their Done, so it needs a deadline.
 *
 * SENDING ASKS ONCE: Send shows whom it goes to and how many, and "Send now"
 * sends it. A notice is never edited, only withdrawn (Q4), so the question is
 * worth its one extra press. The form's request key is made once, so a
 * second press, or a retry after a dropped answer, sends nothing more. On
 * success the notice's own page opens by a full page load (a router.push
 * could stall, #252), saying how many it was sent to (?sent=).
 *
 * Keyboard and screen readers (see ../../admin/ui/fields.tsx): a refused
 * field is marked and receives the focus; the count beside the form is a
 * polite live region.
 */

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { keepNoticeFile, noticeFileLink } from "@/app/actions/notice-files";
import { sendNotice, type SendNoticeField } from "@/app/actions/notices";
import AddFiles, { type AddedFile, type AddFilesWords } from "@/components/documents/AddFiles";
import type { AttachableTemplate } from "@/lib/documents/notice-templates";
import type { AttachableForm } from "@/lib/documents/signing/notice-forms";
import { ASKS_FILE_MAX } from "@/lib/documents/signing/notice-forms";
import { NOTICE_ADDED_FILES_WORDS, NOTICE_FILE_WORDS, NOTICE_FORM_WORDS, NOTICE_TEMPLATE_WORDS } from "@/lib/documents/words";
import { formatDate } from "@/lib/dates";
import {
  audienceLabel,
  checkNotice,
  noticesCopy,
  peopleCount,
  reachesParents,
  targetsFor,
  NOTICE_LIMITS,
  type AudienceKind,
  type NoticeAudience,
} from "@/lib/notices/compose";
import { levelFromSender } from "@/lib/notices/level";
import { NOTICE_ASK_KEY, NOTICE_ASK_WORDS, noticeAskHref, packNoticeAsk } from "@/lib/requests/notice-ask";
import { dueClosedNote, type ClosedDay } from "@/lib/notices/due-closed";
import { dayWithWeekday } from "@/lib/school/dates";
import type { Terms } from "@/lib/terms";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";
import SpeakIntoBox, { useSpeakIntoBox } from "@/components/speech/SpeakIntoBox";

/** A notice to fill the form in with: the one being corrected. */
export type NoticeDraft = {
  audience: NoticeAudience;
  targets: string[];
  child: { id: string; name: string } | null;
  title: string;
  body: string;
  dueOn: string;
  leadDays: string;
  urgent: boolean;
  /** The withdrawn notice asked the family for a reply, which a notice no longer does: the form points to Messages. */
  asksReply: boolean;
  /** The form the withdrawn notice carried, chosen again if it is still offered, and the file it asked families for. */
  carry?: { issueId: string | null; familiesSign: 1 | 2 | null; asksFile?: string | null } | null;
  /** The template the withdrawn notice carried, chosen again if it is still offered. */
  templateId?: string | null;
  /** The files the withdrawn notice went with, which go with the corrected one too. */
  files?: AddedFile[];
};

type Child = { id: string; name: string; admissionNo?: string | null; place?: string | null };
type Reach =
  | { state: "none" }
  | { state: "counting" }
  | { state: "counted"; count: number; noSignIn: number }
  | { state: "failed"; error: string };

const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.25]";
/** A notice's words name no one the speech service needs to spell. */
const NO_NAMES: readonly string[] = [];
/** The words of the sender's own files on a notice to parents; "Optional" is the form's own word. */
const addFilesWords = (optional: string): AddFilesWords => {
  const w = NOTICE_ADDED_FILES_WORDS;
  return {
    label: w.label,
    optional,
    hint: w.hint(NOTICE_LIMITS.files),
    add: w.add,
    addAria: w.add,
    adding: w.adding,
    remove: w.remove,
    removeAria: w.removeAria,
    tooMany: w.errors.tooMany(NOTICE_LIMITS.files),
    type: w.errors.type,
    size: w.errors.size,
    empty: w.errors.empty,
    failed: w.errors.failed,
  };
};
const PANEL = "rounded-md border border-border bg-surface p-5 sm:p-6";

export default function NoticeForm({
  school,
  schoolId,
  kinds,
  terms,
  today,
  draft,
  rahatReads,
  forms = [],
  templates = [],
  voiceOn = false,
  closed = [],
  closedUntil = "",
  classOfSection = {},
}: {
  school: string;
  schoolId: string;
  kinds: AudienceKind[];
  terms: Terms;
  today: string;
  draft: NoticeDraft | null;
  /** JEV decides the level when the notice is sent (a JEV key is set), so the level shown here can change. */
  rahatReads: boolean;
  /** The school's issued documents a notice to parents may carry, newest first. */
  forms?: AttachableForm[];
  /** The sender's Workspace templates a notice to staff may carry. */
  templates?: AttachableTemplate[];
  /** The server can hear (Sarvam's key is set): "Speak" above the notice's words (voice V5). */
  voiceOn?: boolean;
  /** The days the school, or a Class, is closed from today on, for the line under a deadline that falls on one (#985). */
  closed?: readonly ClosedDay[];
  /** The last day `closed` was read for. */
  closedUntil?: string;
  /** Each Section's Class, so a notice to one Section asks its own Class's calendar. */
  classOfSection?: Readonly<Record<string, string>>;
}) {
  const copy = noticesCopy(terms);
  const [pending, startTransition] = useTransition();
  const [requestKey] = useState(() => crypto.randomUUID());

  // A corrected notice keeps its audience only while the person may still write to it.
  const startKind = draft ? kinds.find((k) => k.audience === draft.audience) : kinds.length === 1 ? kinds[0] : undefined;
  const [audience, setAudience] = useState<NoticeAudience | "">(startKind?.audience ?? "");
  const [targets, setTargets] = useState<string[]>(() =>
    startKind && draft ? draft.targets.filter((t) => startKind.options.some((o) => o.id === t)) : [],
  );
  const [child, setChild] = useState<Child | null>(startKind?.audience === "child" ? (draft?.child ?? null) : null);
  const [title, setTitle] = useState(draft?.title ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const spoken = useSpeakIntoBox({
    voice: voiceOn ? { schoolId } : null,
    names: NO_NAMES,
    max: NOTICE_LIMITS.body,
    value: body,
    onChange: setBody,
    busy: pending,
  });
  const [dueOn, setDueOn] = useState(draft?.dueOn ?? "");
  const [leadDays, setLeadDays] = useState(draft?.leadDays ?? "");
  const [urgent, setUrgent] = useState(draft?.urgent ?? false);
  const [formId, setFormId] = useState(draft?.carry?.issueId ?? "");
  const [signs, setSigns] = useState<"0" | "1" | "2">(draft?.carry?.familiesSign ? (String(draft.carry.familiesSign) as "1" | "2") : "0");
  const [templateId, setTemplateId] = useState(draft?.templateId ?? "");
  const [asksFile, setAsksFile] = useState(draft?.carry?.asksFile ?? "");
  const [files, setFiles] = useState<AddedFile[]>(draft?.files ?? []);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<SendNoticeField | null>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLParagraphElement | null>(null);

  const kind = kinds.find((k) => k.audience === audience) ?? null;
  const parents = audience ? reachesParents(audience) : true;
  const chosen: string[] = audience === "child" ? (child ? [child.id] : []) : targets;
  const ready =
    audience !== "" &&
    (targetsFor(audience) === "none" || (targetsFor(audience) === "one" ? chosen.length === 1 : chosen.length > 0));
  const label = useMemo(() => {
    if (!audience || !ready) return null;
    if (audience === "child") return audienceLabel(audience, [child?.name ?? ""]);
    const names = (kind?.options ?? []).filter((o) => targets.includes(o.id)).map((o) => o.label);
    return audienceLabel(audience, names);
  }, [audience, ready, child, kind, targets]);

  // How many the choice reaches today, asked a moment after it settles.
  const [reach, setReach] = useState<Reach>({ state: "none" });
  const reachKey = ready ? `${audience}:${chosen.join(",")}` : "";
  useEffect(() => {
    if (!reachKey) {
      setReach({ state: "none" });
      return;
    }
    const [aud, list] = [reachKey.slice(0, reachKey.indexOf(":")), reachKey.slice(reachKey.indexOf(":") + 1)];
    const controller = new AbortController();
    setReach({ state: "counting" });
    const timer = setTimeout(async () => {
      try {
        const url = `/api/notices/reach?school=${encodeURIComponent(schoolId)}&audience=${encodeURIComponent(aud)}&targets=${encodeURIComponent(list)}`;
        const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const json = (await res.json()) as { ok: boolean; count?: number; noSignIn?: number; error?: string };
        if (json.ok) setReach({ state: "counted", count: json.count ?? 0, noSignIn: json.noSignIn ?? 0 });
        else setReach({ state: "failed", error: json.error ?? copy.reach.failed });
      } catch {
        if (!controller.signal.aborted) setReach({ state: "failed", error: copy.reach.failed });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [reachKey, schoolId, copy.reach.failed]);

  function chooseKind(next: string) {
    setAudience(next as NoticeAudience);
    setTargets([]);
    setChild(null);
    setConfirming(false);
    if (field === "audience" || field === "targets") {
      setField(null);
      setError(null);
    }
  }

  function toggleTarget(id: string, on: boolean) {
    setTargets((all) => (on ? [...all, id] : all.filter((t) => t !== id)));
    setConfirming(false);
  }

  function focusField(f: SendNoticeField) {
    const id = f === "audience" ? "notice-audience" : f === "targets" ? "notice-targets" : `notice-${f}`;
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }

  function input() {
    return { audience, targets: chosen, title, body, dueOn, leadDays: dueOn ? leadDays : "", urgent };
  }

  /** The form the notice carries: only on a notice to parents, with how many times each family signs it. */
  const attached = parents && audience !== "" ? (forms.find((f) => f.id === formId) ?? null) : null;
  /** The template the notice carries: only on a notice to staff. */
  const template = !parents && audience !== "" ? (templates.find((t) => t.id === templateId) ?? null) : null;
  const familiesSign: 1 | 2 | null = !attached || signs === "0" ? null : signs === "2" ? 2 : 1;
  /** The file each family uploads: only on a notice to parents. */
  const asking = parents && audience !== "" ? asksFile.replace(/\s+/g, " ").trim() : "";
  /** The sender's own files: only on a notice to parents. Nothing is sent while one is still on its way. */
  const takesFiles = parents && audience !== "";
  const going = takesFiles ? files : [];
  const waitsForFile = takesFiles && adding;
  /** The same, as it is when a file arrives: she may have turned to a notice to staff since she chose it. */
  const takesFilesNow = useRef(takesFiles);
  useEffect(() => {
    takesFilesNow.current = takesFiles;
  }, [takesFiles]);
  const carry =
    attached || asking
      ? { issueId: attached?.id ?? null, familiesSign, asksFile: asking || null }
      : template
        ? { templateId: template.id }
        : null;

  function askToSend() {
    const checked = checkNotice(input(), today, copy.errors);
    if (!checked.ok) {
      setError(checked.error);
      setField(checked.field);
      focusField(checked.field);
      return;
    }
    if ((familiesSign || template || asking) && !dueOn) {
      setError(
        template
          ? NOTICE_TEMPLATE_WORDS.errors.needsDeadline
          : familiesSign
            ? NOTICE_FORM_WORDS.errors.needsDeadline
            : NOTICE_FILE_WORDS.errors.needsDeadline,
      );
      setField("dueOn");
      focusField("dueOn");
      return;
    }
    if (reach.state === "counted" && reach.count === 0) {
      setError(copy.errors.nobody);
      setField("targets");
      focusField("targets");
      return;
    }
    setError(null);
    setField(null);
    setConfirming(true);
    requestAnimationFrame(() => confirmRef.current?.focus());
  }

  function send() {
    startTransition(async () => {
      const result = await sendNotice(school, requestKey, input(), carry, going.map((f) => f.fileId));
      if (result.ok) {
        window.location.assign(`/${school}/notices/${result.id}?sent=${result.recipients}`);
        return;
      }
      setConfirming(false);
      setError(result.error);
      setField(result.field ?? null);
      if (result.field) focusField(result.field);
    });
  }

  const level = levelFromSender({ senderUrgent: urgent, dueOn: dueOn || null, asksReply: false });
  // The Classes the notice reaches, as the re-check of a sent notice reads them: chosen Classes, or the Section's Class;
  // anything else (the whole school, staff, a group, a child) asks the school's own calendar.
  const reachedClasses = audience === "classes" ? chosen : audience === "section" && classOfSection[chosen[0] ?? ""] ? [classOfSection[chosen[0]!]!] : null;
  const closedNote = dueClosedNote(dueOn, closed, reachedClasses, closedUntil, copy.form.dueClosed);
  const errorFor = (f: SendNoticeField) => (field === f ? error : null);
  // A refusal is said beside its field when the field is on the page, and
  // under the buttons otherwise (the whole school has no "which" to mark).
  const besideField = field !== null && (field !== "targets" || (audience !== "" && targetsFor(audience) !== "none"));
  const groups = [
    { key: "parents", legend: copy.groups.parents, kinds: kinds.filter((k) => reachesParents(k.audience)) },
    { key: "staff", legend: copy.groups.staff, kinds: kinds.filter((k) => !reachesParents(k.audience)) },
  ].filter((g) => g.kinds.length > 0);

  return (
    <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
      <form
        noValidate
        className="min-w-0 space-y-10"
        onSubmit={(e) => {
          e.preventDefault();
          // Words still being written down go in first; the notice goes once they are there.
          if (spoken.stillHearing()) return;
          // So does a file still being uploaded.
          if (waitsForFile) return;
          if (confirming) send();
          else askToSend();
        }}
      >
        <fieldset id="notice-audience" tabIndex={-1} aria-describedby={field === "audience" ? "notice-audience-error" : undefined} className="min-w-0 space-y-6 focus:outline-none">
          <legend className={H2}>{copy.form.who}</legend>
          {groups.map((g) => (
            <ChoiceGroup
              key={g.key}
              name="notice-kind"
              legend={g.legend}
              legendHidden={groups.length === 1}
              options={g.kinds.map((k) => ({ value: k.audience, label: copy.kinds[k.audience] }))}
              value={audience}
              onChange={chooseKind}
              readOnly={pending}
              layout="column"
            />
          ))}
          {field === "audience" && error ? (
            <p id="notice-audience-error" className="text-[15px] text-primary-hover">
              {error}
            </p>
          ) : null}

          {kind && targetsFor(kind.audience) === "many" ? (
            <ManyTargets
              kind={kind}
              legend={copy.which[kind.audience as "classes" | "staff_classes"]}
              hint={copy.whichHint[kind.audience as "classes" | "staff_classes"]}
              chosen={targets}
              onToggle={toggleTarget}
              error={errorFor("targets")}
              readOnly={pending}
            />
          ) : null}
          {kind && targetsFor(kind.audience) === "one" && kind.audience !== "child" ? (
            <SelectField
              id="notice-targets"
              label={copy.which[kind.audience as "section" | "group" | "staff_subject" | "staff_department"]}
              hint={
                kind.audience === "group" || kind.audience === "staff_subject" || kind.audience === "staff_department"
                  ? copy.whichHint[kind.audience]
                  : undefined
              }
              error={errorFor("targets")}
              value={targets[0] ?? ""}
              onChange={(e) => {
                setTargets(e.target.value ? [e.target.value] : []);
                setConfirming(false);
              }}
              width={WIDTH.wide}
            >
              <option value="">{copy.choose}</option>
              {kind.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </SelectField>
          ) : null}
          {kind?.audience === "child" ? (
            <ChildFinder
              schoolId={schoolId}
              copy={copy}
              child={child}
              onChoose={(c) => {
                setChild(c);
                setConfirming(false);
              }}
              error={errorFor("targets")}
              readOnly={pending}
            />
          ) : null}
          {kind?.audience === "child" && child ? (
            <AskInMessages
              school={school}
              child={child}
              corrected={draft?.asksReply === true}
              noParent={reach.state === "counted" && reach.count > 0 && reach.noSignIn >= reach.count}
              words={{ title, body, dueOn }}
              busy={pending}
            />
          ) : null}
        </fieldset>

        <div className="space-y-6">
          <TextField
            id="notice-title"
            label={copy.form.titleLabel}
            hint={copy.form.titleHint}
            error={errorFor("title")}
            value={title}
            maxLength={NOTICE_LIMITS.title}
            onChange={(e) => setTitle(e.target.value)}
            readOnly={pending}
            width={WIDTH.wide}
            autoComplete="off"
          />
          <SpeakIntoBox box={spoken} />
          <TextAreaField
            id="notice-body"
            label={
              <>
                {copy.form.bodyLabel}
                <span className="ml-2 text-[15px] font-normal text-muted">{copy.form.optional}</span>
              </>
            }
            hint={copy.form.bodyHint}
            error={errorFor("body")}
            value={body}
            maxLength={NOTICE_LIMITS.body}
            onChange={(e) => setBody(e.target.value)}
            readOnly={pending}
            rows={8}
          />
          {/* As wide as the form's own fields, so a name and its Remove stay together on a wide screen. On a notice to
              staff it is hidden, never taken away: a file may still be on its way, and what went wrong with it is
              said when she turns back to the parents. */}
          <div hidden={!takesFiles} className="max-w-[36rem]">
            <AddFiles
              id="notice-files"
              words={addFilesWords(copy.form.optional)}
              max={NOTICE_LIMITS.files}
              link={(f) => noticeFileLink(school, f)}
              keep={(f) => keepNoticeFile(school, f)}
              files={files}
              onChange={(next) => {
                setFiles(next);
                // A question about a notice to staff stays: the file doesn't go with it.
                if (!takesFilesNow.current) return;
                setConfirming(false);
                if (field === "files") {
                  setField(null);
                  setError(null);
                }
              }}
              adding={adding}
              onAdding={setAdding}
              readOnly={pending}
              error={errorFor("files")}
            />
          </div>
          <div className="flex flex-wrap gap-x-10 gap-y-6">
            <TextField
              id="notice-dueOn"
              type="date"
              label={copy.form.dueLabel}
              optional={copy.form.optional}
              hint={copy.form.dueHint}
              error={errorFor("dueOn")}
              value={dueOn}
              min={today}
              onChange={(e) => {
                setDueOn(e.target.value);
                if (!e.target.value) setLeadDays("");
              }}
              readOnly={pending}
              width={WIDTH.date}
              after={dueOn ? dayWithWeekday(dueOn) : null}
            />
            {dueOn ? (
              <TextField
                id="notice-leadDays"
                type="number"
                inputMode="numeric"
                label={copy.form.leadLabel}
                optional={copy.form.optional}
                hint={copy.form.leadHint}
                error={errorFor("leadDays")}
                value={leadDays}
                min={1}
                max={NOTICE_LIMITS.leadDays}
                onChange={(e) => setLeadDays(e.target.value)}
                readOnly={pending}
                width={WIDTH.number}
                suffix={copy.form.leadUnit}
                frameClassName="max-w-[26rem]"
              />
            ) : null}
          </div>
          {/* Always on the page, so a screen reader announces the words when they appear. */}
          <p role="status" className={closedNote ? "max-w-[44rem] text-[15px] leading-[1.5] text-muted" : "sr-only"}>
            {closedNote}
          </p>
          <label className="flex max-w-[44rem] cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={urgent}
              onChange={(e) => {
                if (!pending) setUrgent(e.target.checked);
              }}
              aria-describedby="notice-urgent-hint"
              className="mt-1 h-5 w-5 shrink-0 accent-primary"
            />
            <span>
              <span className="block text-[18px] font-medium text-text">{copy.form.urgentLabel}</span>
              <span id="notice-urgent-hint" className="mt-0.5 block text-[15px] leading-[1.5] text-muted">
                {copy.form.urgentHint}
              </span>
            </span>
          </label>
        </div>

        {parents && audience !== "" && forms.length > 0 ? (
          <div className="space-y-6">
            <h2 className={H2}>{NOTICE_FORM_WORDS.heading}</h2>
            <SelectField
              id="notice-form"
              label={
                <>
                  {NOTICE_FORM_WORDS.label}
                  <span className="ml-2 text-[15px] font-normal text-muted">{copy.form.optional}</span>
                </>
              }
              hint={NOTICE_FORM_WORDS.hint}
              error={errorFor("form")}
              value={formId}
              onChange={(e) => {
                setFormId(e.target.value);
                setConfirming(false);
              }}
              disabled={pending}
              width={WIDTH.wide}
            >
              <option value="">{NOTICE_FORM_WORDS.none}</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title} · {f.number} · {NOTICE_FORM_WORDS.issuedOn(formatDate(f.issuedOn))}
                </option>
              ))}
            </SelectField>
            {attached ? (
              <ChoiceGroup
                name="notice-families-sign"
                legend={NOTICE_FORM_WORDS.signLegend}
                hint={NOTICE_FORM_WORDS.signHint}
                options={NOTICE_FORM_WORDS.signOptions}
                value={signs}
                onChange={(v) => {
                  setSigns(v === "1" || v === "2" ? v : "0");
                  setConfirming(false);
                }}
                readOnly={pending}
                layout="column"
              />
            ) : null}
          </div>
        ) : null}

        {parents && audience !== "" ? (
          <TextField
            id="notice-asksFile"
            label={
              <>
                {NOTICE_FILE_WORDS.label}
                <span className="ml-2 text-[15px] font-normal text-muted">{copy.form.optional}</span>
              </>
            }
            hint={NOTICE_FILE_WORDS.hint}
            error={errorFor("asksFile")}
            value={asksFile}
            onChange={(e) => {
              setAsksFile(e.target.value);
              setConfirming(false);
            }}
            maxLength={ASKS_FILE_MAX}
            readOnly={pending}
            width={WIDTH.wide}
          />
        ) : null}

        {!parents && audience !== "" && templates.length > 0 ? (
          <div className="space-y-6">
            <h2 className={H2}>{NOTICE_TEMPLATE_WORDS.heading}</h2>
            <SelectField
              id="notice-template"
              label={
                <>
                  {NOTICE_TEMPLATE_WORDS.label}
                  <span className="ml-2 text-[15px] font-normal text-muted">{copy.form.optional}</span>
                </>
              }
              hint={NOTICE_TEMPLATE_WORDS.hint}
              error={errorFor("template")}
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                setConfirming(false);
              }}
              disabled={pending}
              width={WIDTH.wide}
            >
              <option value="">{NOTICE_TEMPLATE_WORDS.none}</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.owner ? `${t.title} · ${NOTICE_TEMPLATE_WORDS.sharedBy(t.owner)}` : t.title}
                </option>
              ))}
            </SelectField>
          </div>
        ) : null}

        <div className="space-y-4">
          {confirming && label ? (
            <div className={`${PANEL} max-w-[44rem] space-y-4`}>
              <p ref={confirmRef} tabIndex={-1} className="text-[18px] leading-[1.5] text-text focus:outline-none">
                {reach.state === "counted" ? copy.form.confirm(label, peopleCount(reach.count, parents)) : copy.form.confirmUncounted(label)}
              </p>
              {attached ? <p className="text-[18px] leading-[1.5] text-text">{NOTICE_FORM_WORDS.confirmCarries(attached.number, familiesSign)}</p> : null}
              {going.length > 0 ? (
                <p className="text-[18px] leading-[1.5] text-text [overflow-wrap:anywhere]">{NOTICE_ADDED_FILES_WORDS.confirmCarries(going.map((f) => f.name))}</p>
              ) : null}
              {asking ? <p className="text-[18px] leading-[1.5] text-text">{NOTICE_FILE_WORDS.confirmAsks(asking)}</p> : null}
              {template ? <p className="text-[18px] leading-[1.5] text-text">{NOTICE_TEMPLATE_WORDS.confirmCarries(template.title)}</p> : null}
              <p className="text-[15px] leading-[1.5] text-muted">{copy.form.confirmNote}</p>
              <div className="flex flex-wrap items-center gap-3">
                <PrimaryButton type="submit" busy={pending || waitsForFile}>
                  {pending ? copy.form.sending : copy.form.sendNow}
                </PrimaryButton>
                <SecondaryButton type="button" busy={pending} onClick={() => setConfirming(false)}>
                  {copy.form.notYet}
                </SecondaryButton>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <PrimaryButton type="submit" busy={pending || waitsForFile}>
                {copy.form.send}
              </PrimaryButton>
              <Link
                href={`/${school}/notices`}
                className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
              >
                {copy.form.cancel}
              </Link>
            </div>
          )}
          <FormMessage error={besideField ? null : error} />
        </div>
      </form>

      <aside aria-labelledby="notice-summary" className="min-w-0">
        <div className={`${PANEL} xl:sticky xl:top-8 space-y-4`}>
          <h2 id="notice-summary" className={H2}>
            {label ?? copy.form.who}
          </h2>
          <div aria-live="polite" className="space-y-2 text-[18px] leading-[1.5]">
            {reach.state === "counting" ? <p className="text-muted">{copy.reach.checking}</p> : null}
            {reach.state === "counted" ? (
              reach.count === 0 ? (
                <p className="text-text">{copy.reach.nobody}</p>
              ) : (
                <>
                  <p className="font-medium text-text">{copy.reach.reaches(reach.count, parents)}</p>
                  {parents && reach.noSignIn > 0 ? <p className="text-[15px] text-muted">{copy.reach.offRahat(reach.noSignIn)}</p> : null}
                </>
              )
            ) : null}
            {reach.state === "failed" ? <p className="text-[15px] text-muted">{reach.error}</p> : null}
          </div>
          <div className="border-t border-border pt-4">
            <p className="text-[15px] font-medium text-text">
              {level === "urgent" ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-error">
                  <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                  {copy.levels.urgent}
                </span>
              ) : (
                copy.levels[level]
              )}
            </p>
            <p className="mt-1 text-[15px] leading-[1.5] text-muted">{copy.lands[level]}</p>
            {rahatReads ? <p className="mt-2 text-[15px] leading-[1.5] text-muted">{copy.rahatReads[level]}</p> : null}
          </div>
        </div>
      </aside>
    </div>
  );
}

/**
 * "Ask in Messages" for one child's parents: a notice can't be answered, so
 * when the family should answer, New message opens about the child with the
 * family chosen, and the words typed so far go with the person (session
 * storage, never the address). Not offered when no parent of the child is on
 * Rahat, since nobody could answer.
 */
function AskInMessages({
  school,
  child,
  corrected,
  noParent,
  words,
  busy,
}: {
  school: string;
  child: Child;
  corrected: boolean;
  noParent: boolean;
  words: { title: string; body: string; dueOn: string };
  busy: boolean;
}) {
  const ask = NOTICE_ASK_WORDS.form;
  const typed = words.title.trim() !== "" || words.body.trim() !== "";

  function open() {
    try {
      window.sessionStorage.setItem(NOTICE_ASK_KEY, packNoticeAsk({ childId: child.id, ...words }, Date.now()));
    } catch {
      // A browser that refuses storage still opens New message, with empty words.
    }
    window.location.assign(noticeAskHref(school, child.id));
  }

  return (
    <div className="max-w-[44rem] rounded-md border border-border bg-surface p-5">
      <p className="text-[18px] font-medium text-text">{ask.heading}</p>
      {noParent ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-muted">{ask.noParent(child.name)}</p>
      ) : (
        <>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{corrected ? ask.corrected : ask.hint(child.name)}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <SecondaryButton type="button" busy={busy} onClick={open}>
              {ask.button}
            </SecondaryButton>
            {typed ? <span className="text-[15px] text-muted">{ask.carried}</span> : null}
          </div>
        </>
      )}
    </div>
  );
}

/** Several Classes, each a tick box, in the school's order. */
function ManyTargets({
  kind,
  legend,
  hint,
  chosen,
  onToggle,
  error,
  readOnly,
}: {
  kind: AudienceKind;
  legend: string;
  hint: string;
  chosen: string[];
  onToggle: (id: string, on: boolean) => void;
  error: string | null;
  readOnly: boolean;
}) {
  return (
    <fieldset
      id="notice-targets"
      tabIndex={-1}
      aria-describedby={["notice-targets-hint", error ? "notice-targets-error" : ""].filter(Boolean).join(" ")}
      aria-invalid={error ? true : undefined}
      className="min-w-0 focus:outline-none"
    >
      <legend className="text-[15px] font-medium text-text">{legend}</legend>
      <p id="notice-targets-hint" className="mt-1 text-[15px] leading-[1.5] text-muted">
        {hint}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {kind.options.map((o) => {
          const on = chosen.includes(o.id);
          return (
            <label
              key={o.id}
              className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[15px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
                on ? "border-text bg-text text-bg" : `${error ? "border-primary" : "border-edge"} bg-bg text-text hover:border-muted`
              }`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={(e) => {
                  if (!readOnly) onToggle(o.id, e.target.checked);
                }}
                className="h-4 w-4 shrink-0 accent-primary"
              />
              <span className="min-w-0">{o.label}</span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p id="notice-targets-error" className="mt-2 text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** One child, found by name or admission number among the children within the person's reach. */
function ChildFinder({
  schoolId,
  copy,
  child,
  onChoose,
  error,
  readOnly,
}: {
  schoolId: string;
  copy: ReturnType<typeof noticesCopy>;
  child: Child | null;
  onChoose: (child: Child | null) => void;
  error: string | null;
  readOnly: boolean;
}) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; children: Child[]; more: boolean } | { q: string; failed: string } | null>(null);
  const query = q.trim();

  useEffect(() => {
    if (child || query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/notices/children?school=${encodeURIComponent(schoolId)}&q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const json = (await res.json()) as { ok: boolean; children?: Child[]; more?: boolean; error?: string };
        if (json.ok) setFound({ q: query, children: json.children ?? [], more: Boolean(json.more) });
        else setFound({ q: query, failed: json.error ?? copy.errors.tryAgain });
      } catch {
        if (!controller.signal.aborted) setFound({ q: query, failed: copy.errors.tryAgain });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [child, query, schoolId, copy.errors.tryAgain]);

  if (child) {
    return (
      <div className="flex flex-wrap items-center gap-4">
        <p id="notice-targets" tabIndex={-1} className="text-[18px] text-text focus:outline-none">
          {copy.form.chosen(child.name)}
          {child.place ? <span className="text-muted">, {child.place}</span> : null}
        </p>
        <SecondaryButton type="button" busy={readOnly} onClick={() => onChoose(null)}>
          {copy.form.change}
        </SecondaryButton>
      </div>
    );
  }

  const results = found && found.q === query && query.length >= 2 ? found : null;
  return (
    <div className="space-y-3">
      <TextField
        id="notice-targets"
        type="search"
        label={copy.form.findLabel}
        hint={copy.form.findHint}
        error={error}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        readOnly={readOnly}
        width={WIDTH.wide}
        autoComplete="off"
      />
      <div aria-live="polite">
        {results && "failed" in results ? <p className="text-[15px] text-muted">{results.failed}</p> : null}
        {results && "children" in results ? (
          results.children.length === 0 ? (
            <p className="text-[15px] text-muted">{copy.form.findNone}</p>
          ) : (
            <>
              <ul className="max-w-[36rem] divide-y divide-border rounded-md border border-border bg-surface">
                {results.children.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onChoose(c)}
                      className="flex min-h-[44px] w-full flex-wrap items-baseline justify-between gap-x-4 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
                    >
                      <span className="text-[18px] text-text">{c.name}</span>
                      <span className="text-[15px] text-muted">{[c.place, c.admissionNo].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {results.more ? <p className="mt-2 text-[15px] text-muted">{copy.form.findMore}</p> : null}
            </>
          )
        ) : null}
      </div>
    </div>
  );
}
