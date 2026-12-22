"use client";

/**
 * The New message form (R4; the owner's answer 20 of 9 November 2026), in
 * the order a person decides it.
 *
 * ABOUT A CHILD comes first, and is optional: found by name or admission
 * number among the children within the person's reach (GET
 * /api/notices/children), it loads the page again for that child (?child=),
 * so the address book can offer the child's parents and put the child's
 * teachers first. "Not about a child" goes back to the plain address book.
 *
 * TO is the address book the database answered for the person (the page's
 * request_people(), with the school's other departments after the office),
 * as radio buttons: with nothing typed, the child's parents and teachers,
 * the office and the departments, then a few colleagues; typing a name finds
 * anyone in it. Nothing outside it can be chosen, and sending checks
 * the choice again.
 *
 * THEN THE WORDS: a question or something to do, a title for their list,
 * the message, and an optional needed-by day. The form's request key is
 * made once, so a second press, or a retry after a dropped answer, sends one
 * request. On success the conversation opens by a plain page load (a
 * router.push could stall, #252), saying whom it went to (?sent=1), and when
 * they are likely to see it if it went inside the school's quiet hours.
 *
 * COVER (R8; lib/requests/cover.ts): asking a colleague to take a Section's
 * attendance on a day. The page passes only colleagues; the form asks for
 * nothing about a child, its kind or a needed-by day (something to do, needed
 * by that day, closed by the register), and starts the title and the message
 * in Rahat's words, which the person may change before Send.
 *
 * ASK THE ADMIN (R9; lib/requests/ask-admin.ts): from "Your
 * responsibilities", to the school's admin only, something to do titled "My
 * responsibilities", with nothing about a child; one admin is chosen to begin
 * with.
 *
 * REPLY TO A NOTICE (R10; lib/requests/notice-reply.ts): from "Reply to
 * <sender>" on a notice, to its sender only, chosen to begin with: a question
 * titled "Re: <the notice's title>", with nothing about a child, no kind to
 * choose and no needed-by day. A fixed form with one person shows no name
 * finder above them (#721).
 *
 * ASK IN MESSAGES (R10's second part; lib/requests/notice-ask.ts): from a
 * notice to one child's parents, the ordinary form about that child, with
 * the family chosen; once it has loaded, the words typed on the notice are
 * taken from the browser's session storage, once, into the empty title,
 * message and needed-by day.
 *
 * Keyboard and screen readers (../../admin/ui/fields.tsx): a refused field is
 * marked and receives the focus.
 */

import { useEffect, useMemo, useState, useTransition } from "react";
import { sendRequest } from "@/app/actions/requests";
import { REQUEST_KINDS, REQUEST_LIMITS, REQUEST_WORDS, type RequestField, type RequestKind, type RequestToJob } from "@/lib/requests/compose";
import { ASK_ADMIN_WORDS } from "@/lib/requests/ask-admin";
import { COVER_WORDS } from "@/lib/requests/cover";
import { MESSAGES_WORDS, personValue, pickerMatches } from "@/lib/requests/messages";
import { NOTICE_ASK_KEY, NOTICE_ASK_WORDS, unpackNoticeAsk } from "@/lib/requests/notice-ask";
import { NOTICE_REPLY_WORDS } from "@/lib/requests/notice-reply";
import type { RequestPerson } from "@/lib/requests/read";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";

const words = MESSAGES_WORDS.compose;

const FIELD_ID: Record<RequestField, string> = {
  title: "message-title",
  body: "message-body",
  kind: "message-kind",
  to: "message-to-filter",
  neededBy: "message-needed-by",
  about: "message-about",
};

type Child = { id: string; name: string; admissionNo: string | null; place: string | null };

/** A cover request: the Section's register, its label, the day, and the register's address to go back to. */
export type Cover = { sectionId: string; label: string; day: string; back: string };

export default function NewMessageForm({
  school,
  schoolId,
  people,
  about,
  today,
  cover = null,
  setup = null,
  reply = null,
  fromNotice = false,
}: {
  school: string;
  schoolId: string;
  people: RequestPerson[];
  about: { id: string; name: string } | null;
  today: string;
  cover?: Cover | null;
  /** Asking the admin: about the person's responsibilities, or (with its own title) about a staff member's page. */
  setup?: { back: string; title?: string } | null;
  /**
   * A fixed form to one person, with its title to begin with: a notice's reply, or asking about late work (its own
   * words above To). `toJob`: asked of a department for Rahat's named job, as asking Finance about a late salary
   * question is, so only those who look after salaries read it (lateAskRoute()).
   */
  reply?: { back: string; title: string; legend?: string; hint?: string; toJob?: RequestToJob | null } | null;
  /** Opened from "Ask in Messages" on a notice about `about`: take the words typed there. */
  fromNotice?: boolean;
}) {
  const [requestKey] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const [typed, setTyped] = useState("");
  // About a child, the child's parents come first in the address book: chosen to begin with.
  // Asking the admin, a school's only admin is chosen to begin with; replying to a notice, its sender.
  const [to, setTo] = useState<string>(() =>
    (about && people[0]?.kind === "family") || ((setup || reply) && people.length === 1) ? personValue(people[0]!) : "",
  );
  const [kind, setKind] = useState<RequestKind>(cover || setup ? "task" : "question");
  const [title, setTitle] = useState(() =>
    cover ? COVER_WORDS.title(cover.label, cover.day, today) : setup ? (setup.title ?? ASK_ADMIN_WORDS.compose.title) : reply ? reply.title : "",
  );
  // A form opened for one purpose (cover, asking the admin, replying to a notice): no child, and its own words above To.
  const fixed = cover
    ? { legend: COVER_WORDS.compose.toLegend, hint: COVER_WORDS.compose.toHint, back: cover.back }
    : setup
      ? { legend: ASK_ADMIN_WORDS.compose.toLegend, hint: ASK_ADMIN_WORDS.compose.toHint, back: setup.back }
      : reply
        ? { legend: reply.legend ?? NOTICE_REPLY_WORDS.compose.toLegend, hint: reply.hint ?? NOTICE_REPLY_WORDS.compose.toHint, back: reply.back }
        : null;
  const [body, setBody] = useState(() => (cover ? COVER_WORDS.body(cover.label, cover.day, today) : ""));
  const [neededBy, setNeededBy] = useState("");
  const [error, setError] = useState<{ words: string; field?: RequestField } | null>(null);
  const [carried, setCarried] = useState(false);

  // The words typed on the notice, taken once after the page has loaded (session storage is the browser's alone).
  useEffect(() => {
    if (!fromNotice || !about) return;
    let raw: string | null = null;
    try {
      raw = window.sessionStorage.getItem(NOTICE_ASK_KEY);
      window.sessionStorage.removeItem(NOTICE_ASK_KEY);
    } catch {
      return;
    }
    const words = unpackNoticeAsk(raw, about.id, Date.now(), today);
    if (!words) return;
    setTitle((t) => t || words.title);
    setBody((b) => b || words.body);
    setNeededBy((d) => d || words.neededBy);
    setCarried(true);
  }, [fromNotice, about, today]);

  const { shown, more } = useMemo(() => pickerMatches(people, typed), [people, typed]);
  // A form opened for one person (a notice's sender, a school's only admin) has nobody to find (#721).
  const finder = !(fixed && people.length === 1);
  const chosen = people.find((p) => personValue(p) === to) ?? null;
  // The chosen person stays in view while a search hides them.
  const listed = chosen && !shown.includes(chosen) ? [chosen, ...shown] : shown;

  useEffect(() => {
    if (error?.field) document.getElementById(FIELD_ID[error.field])?.focus();
  }, [error]);

  function send() {
    if (!chosen) {
      setError({ words: REQUEST_WORDS.errors.to, field: "to" });
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await sendRequest(
        school,
        requestKey,
        cover
          ? {
              kind: "task",
              toKind: chosen.kind,
              toStaffId: chosen.staffId,
              title,
              body,
              aboutSectionId: cover.sectionId,
              aboutOn: cover.day,
              neededBy: cover.day,
              closesBy: "register",
            }
          : {
              kind,
              toKind: chosen.kind,
              toStaffId: chosen.staffId,
              toDepartmentId: chosen.departmentId,
              ...(reply?.toJob && chosen.kind === "department" ? { toJob: reply.toJob } : {}),
              title,
              body,
              aboutStudentId: about?.id ?? null,
              neededBy: neededBy || null,
            },
      );
      if (!result.ok) {
        setError({ words: result.error, field: result.field });
        return;
      }
      window.location.assign(`/${school}/messages/${encodeURIComponent(result.id)}?sent=1`);
    });
  }

  const fieldError = (field: RequestField) => (error?.field === field ? error.words : null);

  return (
    <form
      className="mt-8 flex max-w-[860px] flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {fixed ? null : (
        <fieldset className="min-w-0">
          <legend className="text-[15px] font-medium text-text">{words.aboutLegend}</legend>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{words.aboutHint}</p>
          <div className="mt-3">
            {about ? (
              <div className="flex flex-wrap items-center gap-4">
                <p id={FIELD_ID.about} tabIndex={-1} className="text-[18px] text-text focus:outline-none">
                  {words.chosen(about.name)}
                </p>
                <SecondaryButton type="button" busy={pending} onClick={() => window.location.assign(`/${school}/messages/new`)}>
                  {words.notAbout}
                </SecondaryButton>
              </div>
            ) : (
              <ChildFinder schoolId={schoolId} onChoose={(c) => window.location.assign(`/${school}/messages/new?child=${encodeURIComponent(c.id)}`)} />
            )}
            {fieldError("about") ? <p className="mt-2 text-[15px] text-primary-hover">{fieldError("about")}</p> : null}
          </div>
        </fieldset>
      )}

      <fieldset className="min-w-0">
        <legend className="text-[15px] font-medium text-text">{fixed ? fixed.legend : words.toLegend}</legend>
        {fixed ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{fixed.hint}</p> : null}
        {people.length === 0 ? (
          <p className="mt-2 text-[18px] text-text">{words.toEmpty}</p>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            {finder ? (
              <TextField
                id={FIELD_ID.to}
                type="search"
                label={words.toFilter}
                hint={words.toFilterHint}
                error={fieldError("to")}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                readOnly={pending}
                width={WIDTH.wide}
                autoComplete="off"
              />
            ) : fieldError("to") ? (
              <p id={FIELD_ID.to} tabIndex={-1} className="text-[15px] text-primary-hover focus:outline-none">
                {fieldError("to")}
              </p>
            ) : null}
            {listed.length === 0 ? (
              <p className="text-[15px] text-muted">{words.toNone}</p>
            ) : (
              <ul className="max-w-[36rem] divide-y divide-border rounded-md border border-border bg-surface">
                {listed.map((p) => {
                  const value = personValue(p);
                  const hint =
                    p.kind === "office"
                      ? words.officeHint
                      : p.kind === "family"
                        ? words.familyHint
                        : p.kind === "department"
                          ? words.departmentHint(p.label)
                          : p.label;
                  return (
                    <li key={value}>
                      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-text/[0.06] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:-outline-offset-2">
                        <input
                          type="radio"
                          name="message-to"
                          value={value}
                          checked={to === value}
                          onChange={() => {
                            if (!pending) setTo(value);
                          }}
                          className="mt-1 h-4 w-4 shrink-0 accent-primary"
                        />
                        <span className="min-w-0">
                          <span className="block text-[18px] text-text">{p.name}</span>
                          {hint ? <span className="block text-[15px] leading-[1.45] text-muted">{hint}</span> : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {more > 0 ? <p className="text-[15px] text-muted">{words.toMore(more)}</p> : null}
          </div>
        )}
      </fieldset>

      {carried ? <p className="text-[15px] leading-[1.5] text-muted">{NOTICE_ASK_WORDS.compose.carried}</p> : null}

      {cover || reply ? null : (
        <div id={FIELD_ID.kind} tabIndex={-1} className="focus:outline-none">
          <ChoiceGroup
            name="message-kind"
            legend={words.kindLegend}
            options={REQUEST_KINDS.map((k) => ({ value: k, label: MESSAGES_WORDS.kinds[k], description: words.kindHints[k] }))}
            value={kind}
            onChange={(v) => setKind(v as RequestKind)}
            readOnly={pending}
          />
          {fieldError("kind") ? <p className="mt-2 text-[15px] text-primary-hover">{fieldError("kind")}</p> : null}
        </div>
      )}

      <TextField
        id={FIELD_ID.title}
        label={words.titleLabel}
        hint={words.titleHint}
        error={fieldError("title")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={REQUEST_LIMITS.title}
        readOnly={pending}
        width={WIDTH.wide}
      />

      <TextAreaField
        id={FIELD_ID.body}
        label={words.bodyLabel}
        error={fieldError("body")}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={REQUEST_LIMITS.body}
        rows={6}
        readOnly={pending}
        width="w-full"
      />

      {cover || reply ? null : (
        <TextField
          id={FIELD_ID.neededBy}
          type="date"
          label={words.neededByLabel}
          optional={words.optional}
          error={fieldError("neededBy")}
          value={neededBy}
          min={today}
          onChange={(e) => setNeededBy(e.target.value)}
          readOnly={pending}
          width={WIDTH.date}
        />
      )}

      <div className="flex flex-col gap-3">
        <FormMessage error={error && !error.field ? error.words : null} />
        <div className="flex flex-wrap gap-3">
          <PrimaryButton type="submit" busy={pending}>
            {pending ? words.sending : words.send}
          </PrimaryButton>
          <a
            href={fixed ? fixed.back : `/${school}/messages`}
            className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted"
          >
            {words.cancel}
          </a>
        </div>
      </div>
    </form>
  );
}

/** One child, found by name or admission number among the children within the person's reach for notices. */
function ChildFinder({ schoolId, onChoose }: { schoolId: string; onChoose: (child: Child) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; children: Child[]; more: boolean } | { q: string; failed: string } | null>(null);
  const query = q.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/notices/children?school=${encodeURIComponent(schoolId)}&q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const json = (await res.json()) as { ok: boolean; children?: Child[]; more?: boolean; error?: string };
        if (json.ok) setFound({ q: query, children: json.children ?? [], more: Boolean(json.more) });
        else setFound({ q: query, failed: json.error ?? REQUEST_WORDS.errors.tryAgain });
      } catch {
        if (!controller.signal.aborted) setFound({ q: query, failed: REQUEST_WORDS.errors.tryAgain });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, schoolId]);

  const results = found && found.q === query && query.length >= 2 ? found : null;
  return (
    <div className="space-y-3">
      <TextField
        id="message-about"
        type="search"
        label={words.findLabel}
        hint={words.findHint}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        width={WIDTH.wide}
        autoComplete="off"
      />
      <div aria-live="polite">
        {results && "failed" in results ? <p className="text-[15px] text-muted">{results.failed}</p> : null}
        {results && "children" in results ? (
          results.children.length === 0 ? (
            <p className="text-[15px] text-muted">{words.findNone}</p>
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
              {results.more ? <p className="mt-2 text-[15px] text-muted">{words.findMore}</p> : null}
            </>
          )
        ) : null}
      </div>
    </div>
  );
}
