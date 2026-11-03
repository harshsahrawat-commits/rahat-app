"use client";

/**
 * Issue this document (the documents' core, pull request 10, part a; mock-up
 * https://claude.ai/artifact/WTtkEQLemC2prGiL4zw9bZ, picture 1): beside the
 * page, in place of Comments and Versions, for the principal and the
 * school's admin only. Everyone else who may edit the document sees the same
 * panel as "Send to be issued" (part b, picture 5): they choose the same
 * things, add a note if they like, and it goes to the principal and the
 * school's admin under Waiting for you, without a question, since nothing is
 * issued yet.
 *
 * When the document was started from one of the school's documents, Issue
 * already knows its kind and the child it was made for, so the issuer only
 * checks them; otherwise they choose the kind, and the child when the kind
 * is about one. "Show it to <child>'s family on Rahat" starts ticked (the
 * owner's answer 2b of 3 November 2026). Issue asks once, because an issued
 * document never changes; the newest words are saved first when the issuer
 * is editing, and nothing is issued when they can't be saved. A document
 * sent to be issued opens the panel with the sender's kind and title, and
 * the child it is about stays.
 *
 * Sending saves the newest words and ends editing first, since a document
 * waiting to be issued stays exactly as sent (the owner's answer of
 * 3 November 2026): nothing is sent when they can't be saved.
 *
 * A correction (part c): when an issued copy of the same kind and child can
 * be replaced (one of this document's, or the one "Correct it" named),
 * Issue offers "This replaces <number>", already ticked (the owner's answer
 * of 3 November 2026, "Yes, it replaces it"); unticked, it issues a separate
 * document. When the family has the copy it replaces, they get the
 * correction too, so the family box stays ticked.
 */

import { useState } from "react";
import { issueWorkspaceDocument } from "@/app/actions/issue";
import { sendDocumentToBeIssued } from "@/app/actions/issue-requests";
import type { FormatChild } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import { childRule, ISSUE_KINDS, type IssueKind } from "@/lib/documents/issue";
import type { Replaceable } from "@/lib/documents/corrections";
import type { IssueStart } from "@/lib/documents/issued";
import { dayInWords } from "@/lib/school/dates";
import { TITLE_MAX } from "@/lib/documents/rules";
import { COULDNT_REACH, ISSUE_WORDS as w, REQUEST_NOTE_MAX, REQUEST_WORDS as r } from "@/lib/documents/words";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";
import ChildSearch from "../ChildSearch";

export type Issued = { number: string; issuedOn: string; warning: string | null };

export default function IssuePanel({
  school,
  documentId,
  mode = "issue",
  title: firstTitle,
  start,
  sent,
  replaceable = [],
  correcting = null,
  saveFirst,
  onClose,
  onIssued,
  onSent,
}: {
  school: string;
  documentId: string;
  /** Issue it (the principal and the admin), or send it to them to be issued (everyone else who may edit it). */
  mode?: "issue" | "send";
  title: string;
  start: IssueStart;
  /** The kind the document was sent to be issued as, when it waits to be issued. */
  sent?: { kind: IssueKind } | null;
  /** Issued copies a new issue can replace, newest first: this document's, and the one "Correct it" named. */
  replaceable?: Replaceable[];
  /** The copy "Correct it" named, offered first when it fits. */
  correcting?: string | null;
  /**
   * Issue: saves the editor's last words when the issuer is editing. Send:
   * saves them and ends editing. Answers whether they are saved.
   */
  saveFirst: () => Promise<boolean>;
  onClose: () => void;
  onIssued?: (issued: Issued) => void;
  onSent?: () => void;
}) {
  const sending = mode === "send";
  const [kind, setKind] = useState<IssueKind | "">(sent?.kind ?? start.kind ?? "");
  const [picked, setPicked] = useState<FormatChild | null>(null);
  const [title, setTitle] = useState(firstTitle);
  const [note, setNote] = useState("");
  const [showFamily, setShowFamily] = useState(true);
  const [replacing, setReplacing] = useState(true);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rule = kind ? childRule(kind) : null;
  // The child the document was made for stays; otherwise the one chosen here, unless the kind names none.
  const child = start.child ? { id: start.child.id, name: start.child.name } : rule === "none" ? null : picked ? { id: picked.id, name: picked.name } : null;
  const titleOk = title.trim().length > 0 && title.trim().length <= TITLE_MAX;
  const noteOk = note.trim().length <= REQUEST_NOTE_MAX;
  const ready = kind !== "" && titleOk && noteOk && !(rule === "required" && !child) && !(rule === "none" && start.child);
  // The copy this issue would replace: of the same kind and child, the one "Correct it" named first, else the newest.
  const fits = kind === "" ? [] : replaceable.filter((x) => x.kind === kind && x.studentId === (child?.id ?? null));
  const candidate = fits.find((x) => x.id === correcting) ?? fits[0] ?? null;
  const replaces = candidate && replacing ? candidate : null;
  // The family has the copy it replaces, so they get the correction too.
  const familyKeeps = replaces !== null && replaces.shownToFamily;

  async function issue() {
    if (kind === "" || !ready) return;
    setBusy(true);
    setError(null);
    // An issued document never changes, so it must carry the newest words: when they can't be saved, nothing is issued.
    const saved = await saveFirst().catch(() => false);
    if (!saved) {
      setBusy(false);
      setAsking(false);
      setError(w.errors.notSaved);
      return;
    }
    const done = await issueWorkspaceDocument(school, {
      documentId,
      kind,
      studentId: child?.id ?? null,
      title: title.trim(),
      showFamily: child !== null && (showFamily || familyKeeps),
      replaces: replaces?.id ?? null,
    }).catch(() => null);
    setBusy(false);
    setAsking(false);
    if (done?.ok) {
      onIssued?.({ number: done.number, issuedOn: done.issuedOn, warning: done.warning });
      return;
    }
    setError(done ? done.error : COULDNT_REACH);
  }

  async function send() {
    if (kind === "" || !ready) return;
    setBusy(true);
    setError(null);
    // It waits exactly as sent, so the newest words go with it: when they can't be saved, nothing is sent.
    const saved = await saveFirst().catch(() => false);
    if (!saved) {
      setBusy(false);
      setError(r.errors.notSaved);
      return;
    }
    const done = await sendDocumentToBeIssued(school, {
      documentId,
      kind,
      studentId: child?.id ?? null,
      title: title.trim(),
      note: note.trim() || null,
    }).catch(() => null);
    setBusy(false);
    if (done?.ok) {
      onSent?.();
      return;
    }
    setError(done ? done.error : COULDNT_REACH);
  }

  return (
    <aside aria-labelledby="issue-heading" className="flex flex-col gap-4 self-start rounded-md border border-border bg-sheet p-5">
      <h2 id="issue-heading" className="text-[18px] font-semibold text-text">
        {sending ? r.heading : w.heading}
      </h2>

      <SelectField
        id="issue-kind"
        label={w.kind}
        value={kind}
        onChange={(e) => {
          setKind(e.target.value as IssueKind | "");
          setError(null);
        }}
        width={WIDTH.wide}
        disabled={busy}
      >
        {kind === "" ? <option value="">{w.chooseKind}</option> : null}
        {ISSUE_KINDS.map((k) => (
          <option key={k} value={k}>
            {w.kinds[k]}
          </option>
        ))}
      </SelectField>

      {start.child ? (
        <div className="flex flex-col gap-1">
          <span className="text-[15px] font-medium text-text">{w.about}</span>
          <p className="text-[18px] text-text">{start.child.name}</p>
          {start.layoutName ? <p className="text-[14px] text-muted">{w.aboutHint(start.layoutName)}</p> : null}
        </div>
      ) : rule === "none" ? (
        <div className="flex flex-col gap-1">
          <span className="text-[15px] font-medium text-text">{w.about}</span>
          <p className="text-[16px] text-muted">{w.aboutNone}</p>
        </div>
      ) : rule ? (
        <ChildSearch
          id="issue-child"
          school={school}
          label={w.child}
          hint={rule === "optional" ? w.aboutOptional : undefined}
          child={picked}
          onChange={(c) => {
            setPicked(c);
            setError(null);
          }}
        />
      ) : null}

      <TextField
        id="issue-title"
        label={w.title}
        value={title}
        maxLength={TITLE_MAX}
        onChange={(e) => setTitle(e.target.value)}
        width={WIDTH.wide}
        disabled={busy}
        error={titleOk ? null : w.errors.title}
      />

      {sending ? (
        <TextAreaField
          id="issue-note"
          label={r.note}
          hint={r.noteHint}
          value={note}
          rows={3}
          maxLength={REQUEST_NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          disabled={busy}
          error={noteOk ? null : r.errors.note}
        />
      ) : null}

      {candidate && !sending ? (
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1 text-[15px] leading-[1.45] text-text">
          <input
            type="checkbox"
            checked={replacing}
            onChange={(e) => {
              if (!busy) {
                setReplacing(e.target.checked);
                setError(null);
              }
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <span className="min-w-0">
            {w.replaces(candidate.number, dayInWords(candidate.issuedOn) ?? candidate.issuedOn)}
            <span className="mt-0.5 block text-[14px] text-muted">{w.replacesHint(candidate.number)}</span>
          </span>
        </label>
      ) : null}

      {child && !sending ? (
        <label
          className={`flex min-h-[44px] items-start gap-3 py-1 text-[15px] leading-[1.45] text-text ${familyKeeps ? "cursor-default" : "cursor-pointer"}`}
        >
          <input
            type="checkbox"
            checked={showFamily || familyKeeps}
            disabled={familyKeeps}
            onChange={(e) => {
              if (!busy) setShowFamily(e.target.checked);
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <span className="min-w-0">
            {w.family(child.name)}
            <span className="mt-0.5 block text-[14px] text-muted">
              {familyKeeps && replaces ? w.familyHas(child.name, replaces.number) : w.familyHint}
            </span>
          </span>
        </label>
      ) : null}

      <p className="rounded-md bg-surface px-4 py-3 text-[14px] leading-[1.5] text-muted">
        {sending ? r.whatHappens : w.whatHappens(child?.name ?? null)}
      </p>

      {error ? (
        <p role="alert" className="rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}

      {sending ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={!ready} busy={busy} onClick={() => void send()}>
            {r.sendIt}
          </Button>
          <TextButton type="button" onClick={onClose} disabled={busy}>
            {r.notNow}
          </TextButton>
        </div>
      ) : asking ? (
        <div className="flex flex-col gap-3 rounded-md bg-primary-tint px-4 py-3">
          <p className="text-[15px] leading-[1.5] text-text">{w.sure}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" busy={busy} onClick={() => void issue()}>
              {w.sureYes}
            </Button>
            <TextButton type="button" onClick={() => setAsking(false)} disabled={busy}>
              {w.cancel}
            </TextButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={!ready} onClick={() => setAsking(true)}>
            {w.issue}
          </Button>
          <TextButton type="button" onClick={onClose}>
            {w.notNow}
          </TextButton>
        </div>
      )}
    </aside>
  );
}
