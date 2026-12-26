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
 *
 * Signing (the signing tail's S2): the issuer can tick "It needs signatures
 * before it is issued" instead, choose who signs in order and in what role
 * (one to ten of the school's current staff), and whether their own
 * signature, last, completes it or their tap does. Send for signing saves the
 * newest words and ends editing, since nobody edits a document whose issue
 * collects signatures; it is numbered and printed at once, and the signing
 * page opens. The database checks the signers again.
 *
 * A leaver's relieving letter (L11b) is a letter about them, and nothing
 * else: the panel names them in place of a child, and opens with "It needs
 * signatures" ticked and the principal as the one signer, the admin's tap
 * issuing it once she signs (lib/leaving/relieving-letter.ts).
 *
 * A leaver's transfer certificate (S3) opens with "It needs signatures"
 * ticked and its three signers filled in, the Class teacher, the person who
 * prepared it as "Checked by" and the principal last (suggested, from
 * lib/admissions/leaving.ts), for the issuer to check and change.
 */

import { useState } from "react";
import { issueWorkspaceDocument } from "@/app/actions/issue";
import { sendDocumentForSigning } from "@/app/actions/signing";
import { sendDocumentToBeIssued } from "@/app/actions/issue-requests";
import type { FormatChild } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import { childRule, ISSUE_KINDS, type IssueKind } from "@/lib/documents/issue";
import type { Replaceable } from "@/lib/documents/corrections";
import type { IssueStart } from "@/lib/documents/issued";
import type { Colleague } from "@/lib/documents/reads";
import type { SigningSuggestion } from "@/lib/admissions/leaving";
import { RELIEVING_WORDS } from "@/lib/leaving/relieving-letter";
import { dayInWords } from "@/lib/school/dates";
import { TITLE_MAX } from "@/lib/documents/rules";
import {
  COULDNT_REACH,
  ISSUE_WORDS as w,
  REQUEST_NOTE_MAX,
  REQUEST_WORDS as r,
  SIGNER_ROLE_MAX,
  SIGNERS_MAX,
  SIGNING_SCREEN_WORDS as sw,
} from "@/lib/documents/words";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";
import ChildSearch from "../ChildSearch";

export type Issued = {
  number: string;
  issuedOn: string;
  warning: string | null;
  /** Whether a relieving letter reached its person by email, who no longer signs in to Rahat (L13). */
  emailNote?: string;
};

/** One signer as the issuer chooses them: a person and the role they sign in. */
type SignerRow = { key: number; userId: string; role: string };
type Completes = "issuer_signs" | "issuer_taps";

export default function IssuePanel({
  school,
  documentId,
  mode = "issue",
  title: firstTitle,
  note: firstNote = "",
  start,
  sent,
  replaceable = [],
  correcting = null,
  signers = [],
  me = null,
  suggested = null,
  saveFirst,
  saveAndStop,
  onClose,
  onIssued,
  onSent,
  onSentForSigning,
}: {
  school: string;
  documentId: string;
  /** Issue it (the principal and the admin), or send it to them to be issued (everyone else who may edit it). */
  mode?: "issue" | "send";
  title: string;
  /** Send: the note it starts with, for a certificate a family asked for. */
  note?: string;
  start: IssueStart;
  /** The kind the document was sent to be issued as, when it waits to be issued. */
  sent?: { kind: IssueKind } | null;
  /** Issued copies a new issue can replace, newest first: this document's, and the one "Correct it" named. */
  replaceable?: Replaceable[];
  /** The copy "Correct it" named, offered first when it fits. */
  correcting?: string | null;
  /** Whom the issuer can ask to sign, the issuer included; none, and signing is not offered. */
  signers?: Colleague[];
  /** The issuer's own sign-in, for "I sign last". */
  me?: string | null;
  /** The signers a leaver's transfer certificate starts with (S3); none, and the panel starts unticked. */
  suggested?: SigningSuggestion | null;
  /**
   * Issue: saves the editor's last words when the issuer is editing. Send:
   * saves them and ends editing. Answers whether they are saved.
   */
  saveFirst: () => Promise<boolean>;
  /** Send for signing: saves the editor's last words and ends editing. Answers whether they are saved. */
  saveAndStop?: () => Promise<boolean>;
  onClose: () => void;
  onIssued?: (issued: Issued) => void;
  onSent?: () => void;
  /** Sent for signing: the signing page opens. */
  onSentForSigning?: (signingId: string) => void;
}) {
  const sending = mode === "send";
  // The kinds offered: each has its own issue tick (migration 20261221230000),
  // so an issuer sees only the kinds they may issue; whoever sends it to be
  // issued chooses from every kind, and whoever may issue that kind answers.
  const offered: readonly IssueKind[] = start.staff ? (["letter"] as const) : sending ? ISSUE_KINDS : start.kinds;
  const firstKind = sent?.kind ?? start.kind ?? "";
  const [kind, setKind] = useState<IssueKind | "">(firstKind !== "" && offered.includes(firstKind) ? firstKind : "");
  const [picked, setPicked] = useState<FormatChild | null>(null);
  const [title, setTitle] = useState(firstTitle);
  const [note, setNote] = useState(firstNote);
  const [showFamily, setShowFamily] = useState(true);
  const [replacing, setReplacing] = useState(true);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignatures, setNeedsSignatures] = useState(suggested !== null);
  const [rows, setRows] = useState<SignerRow[]>(() =>
    suggested && suggested.rows.length > 0
      ? suggested.rows.map((x, i) => ({ key: i + 1, userId: signers.some((o) => o.userId === x.userId) ? x.userId : "", role: x.role }))
      : [{ key: 1, userId: "", role: "" }],
  );
  const [completes, setCompletes] = useState<Completes>(suggested?.completes ?? "issuer_signs");
  const [myRole, setMyRole] = useState(suggested?.myRole ?? "");

  const rule = kind ? childRule(kind) : null;
  // The child the document was made for stays; otherwise the one chosen here, unless the kind names none.
  // A letter about a member of staff is about no child.
  const child = start.staff ? null : start.child ? { id: start.child.id, name: start.child.name } : rule === "none" ? null : picked ? { id: picked.id, name: picked.name } : null;
  const titleOk = title.trim().length > 0 && title.trim().length <= TITLE_MAX;
  const noteOk = note.trim().length <= REQUEST_NOTE_MAX;
  const ready = kind !== "" && titleOk && noteOk && !(rule === "required" && !child) && !(rule === "none" && start.child);
  // The copy this issue would replace: of the same kind and child, the one "Correct it" named first, else the newest.
  const fits = kind === "" ? [] : replaceable.filter((x) => x.kind === kind && x.studentId === (child?.id ?? null));
  const candidate = fits.find((x) => x.id === correcting) ?? fits[0] ?? null;
  const replaces = candidate && replacing ? candidate : null;
  // The family has the copy it replaces, so they get the correction too.
  const familyKeeps = replaces !== null && replaces.shownToFamily;

  // Signing is the issuer's, beside Issue; never offered when sending to be issued.
  const mayAskSignatures = !sending && me !== null && signers.length > 0;
  const signingNow = mayAskSignatures && needsSignatures;
  const iSign = completes === "issuer_signs";
  const roleOk = (role: string) => role.trim().length > 0 && role.trim().length <= SIGNER_ROLE_MAX;
  // Room for others: ten in all, the issuer's own place counted when they sign last.
  const othersMax = SIGNERS_MAX - (iSign ? 1 : 0);
  const signerList = [
    ...rows.map((x) => ({ userId: x.userId, role: x.role.trim() })),
    ...(iSign && me ? [{ userId: me, role: myRole.trim() }] : []),
  ];
  const signingReady =
    rows.every((x) => x.userId !== "" && roleOk(x.role)) &&
    (!iSign || roleOk(myRole)) &&
    signerList.length >= 1 &&
    rows.length <= othersMax;
  const nameOf = (userId: string) => {
    const name = signers.find((x) => x.userId === userId)?.name ?? "";
    return userId === me ? sw.you(name) : name;
  };
  /** Whom a signer's place can name: anyone not chosen in another place, and not the issuer while they sign last. */
  const choicesFor = (row: SignerRow) =>
    signers.filter((x) => x.userId === row.userId || (!(iSign && x.userId === me) && !rows.some((o) => o.key !== row.key && o.userId === x.userId)));
  const changeRow = (key: number, change: Partial<SignerRow>) => {
    setRows((all) => all.map((x) => (x.key === key ? { ...x, ...change } : x)));
    setError(null);
  };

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
      onIssued?.({ number: done.number, issuedOn: done.issuedOn, warning: done.warning, emailNote: done.emailNote });
      return;
    }
    setError(done ? done.error : COULDNT_REACH);
  }

  async function sendForSigning() {
    if (kind === "" || !ready || !signingReady) return;
    setBusy(true);
    setError(null);
    // Nobody edits it while it collects signatures, and it must carry the newest words.
    const saved = await (saveAndStop ?? saveFirst)().catch(() => false);
    if (!saved) {
      setBusy(false);
      setAsking(false);
      setError(w.errors.notSaved);
      return;
    }
    const done = await sendDocumentForSigning(school, {
      documentId,
      kind,
      studentId: child?.id ?? null,
      title: title.trim(),
      showFamily: child !== null && (showFamily || familyKeeps),
      replaces: replaces?.id ?? null,
      signers: signerList,
      completes,
    }).catch(() => null);
    if (done?.ok) {
      // Stays busy while the signing page opens.
      onSentForSigning?.(done.signingId);
      return;
    }
    setBusy(false);
    setAsking(false);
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
        {/* A letter about a member of staff is issued as a letter, and nothing else (start_issue()). */}
        {offered.map((k) => (
          <option key={k} value={k}>
            {w.kinds[k]}
          </option>
        ))}
      </SelectField>

      {start.staff ? (
        <div className="flex flex-col gap-1">
          <span className="text-[15px] font-medium text-text">{w.about}</span>
          <p className="text-[18px] text-text">{start.staff.name}</p>
          <p className="text-[14px] text-muted">{RELIEVING_WORDS.issue.hint(start.staff.name)}</p>
        </div>
      ) : start.child ? (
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

      {mayAskSignatures ? (
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1 text-[15px] leading-[1.45] text-text">
          <input
            type="checkbox"
            checked={needsSignatures}
            onChange={(e) => {
              if (!busy) {
                setNeedsSignatures(e.target.checked);
                setAsking(false);
                setError(null);
              }
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <span className="min-w-0">
            {sw.needsSignatures}
            <span className="mt-0.5 block text-[14px] text-muted">{suggested ? (suggested.hint ?? sw.suggestedHint) : sw.needsSignaturesHint}</span>
          </span>
        </label>
      ) : null}

      {signingNow ? (
        <fieldset className="flex flex-col gap-3 rounded-md border border-border px-4 pb-4 pt-2" disabled={busy}>
          <legend className="px-1 text-[15px] font-medium text-text">{sw.whoSigns}</legend>
          <p className="text-[14px] leading-[1.45] text-muted">{sw.placesHint}</p>
          {rows.map((row, i) => (
            <div key={row.key} className="flex flex-col gap-2 border-b border-border pb-3 last:border-b-0 last:pb-0">
              <SelectField
                id={`signer-${row.key}`}
                label={sw.person(i + 1)}
                value={row.userId}
                onChange={(e) => changeRow(row.key, { userId: e.target.value })}
                width={WIDTH.wide}
              >
                {row.userId === "" ? <option value="">{sw.choosePerson}</option> : null}
                {choicesFor(row).map((x) => (
                  <option key={x.userId} value={x.userId}>
                    {nameOf(x.userId)}
                  </option>
                ))}
              </SelectField>
              <TextField
                id={`signer-${row.key}-role`}
                label={sw.role}
                value={row.role}
                placeholder={sw.rolePlaceholder}
                maxLength={SIGNER_ROLE_MAX}
                onChange={(e) => changeRow(row.key, { role: e.target.value })}
                width={WIDTH.wide}
              />
              {rows.length > (iSign ? 0 : 1) ? (
                <div>
                  {/* delete-confirm-allow: takes an unsaved signer row off the form; nothing saved is deleted. */}
                  <TextButton type="button" onClick={() => setRows((all) => all.filter((x) => x.key !== row.key))}>
                    {sw.remove}
                  </TextButton>
                </div>
              ) : null}
            </div>
          ))}
          {rows.length < othersMax ? (
            <div>
              <TextButton
                type="button"
                onClick={() => setRows((all) => [...all, { key: Math.max(0, ...all.map((x) => x.key)) + 1, userId: "", role: "" }])}
              >
                {sw.addSigner}
              </TextButton>
            </div>
          ) : null}

          <div role="radiogroup" aria-labelledby="signing-completes" className="flex flex-col gap-1 pt-1">
            <span id="signing-completes" className="text-[15px] font-medium text-text">
              {sw.completes}
            </span>
            {(["issuer_signs", "issuer_taps"] as const).map((c) => (
              <label key={c} className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1 text-[15px] leading-[1.45] text-text">
                <input
                  type="radio"
                  name="signing-completes"
                  checked={completes === c}
                  onChange={() => {
                    setCompletes(c);
                    // While the issuer signs last, they hold no other place.
                    if (c === "issuer_signs") setRows((all) => all.map((x) => (x.userId === me ? { ...x, userId: "" } : x)));
                    setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                />
                <span className="min-w-0">
                  {c === "issuer_signs" ? sw.iSignLast : sw.iTap}
                  <span className="mt-0.5 block text-[14px] text-muted">{c === "issuer_signs" ? sw.iSignLastHint : sw.iTapHint}</span>
                </span>
              </label>
            ))}
          </div>
          {iSign ? (
            <TextField
              id="signing-my-role"
              label={sw.myRole}
              value={myRole}
              placeholder={sw.rolePlaceholder}
              maxLength={SIGNER_ROLE_MAX}
              onChange={(e) => {
                setMyRole(e.target.value);
                setError(null);
              }}
              width={WIDTH.wide}
            />
          ) : null}
        </fieldset>
      ) : null}

      <p className="rounded-md bg-surface px-4 py-3 text-[14px] leading-[1.5] text-muted">
        {sending ? r.whatHappens : signingNow ? sw.whatHappens(child?.name ?? null) : w.whatHappens(child?.name ?? null)}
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
          <p className="text-[15px] leading-[1.5] text-text">{signingNow ? sw.sure : w.sure}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" busy={busy} onClick={() => void (signingNow ? sendForSigning() : issue())}>
              {signingNow ? sw.sureYes : w.sureYes}
            </Button>
            <TextButton type="button" onClick={() => setAsking(false)} disabled={busy}>
              {w.cancel}
            </TextButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={!ready || (signingNow && !signingReady)} onClick={() => setAsking(true)}>
            {signingNow ? sw.send : w.issue}
          </Button>
          <TextButton type="button" onClick={onClose}>
            {w.notNow}
          </TextButton>
        </div>
      )}
    </aside>
  );
}
