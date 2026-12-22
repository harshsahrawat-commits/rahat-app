"use client";

import { useEffect, useMemo, useState } from "react";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { REQUEST_LIMITS, REQUEST_WORDS } from "@/lib/requests/compose";
import {
  chosenPerson,
  conversationHref,
  FAMILY_MESSAGES_PATH,
  FAMILY_MESSAGES_WORDS,
  titleFrom,
} from "@/lib/requests/family-messages";
import { personValue, pickerMatches } from "@/lib/requests/messages";
import type { RequestPerson } from "@/lib/requests/read";
import { PARENT_COPY } from "./copy";
import { useFamily } from "./FamilyGate";
import { fetchRequestPeople, sendFamilyRequest } from "./parent-api";
import type { Loaded } from "./parent-view";

const words = FAMILY_MESSAGES_WORDS.compose;

/**
 * A parent's new message to the school (requests, capability 3, R5; the
 * owner's answer 20 of 9 November 2026), in the order a parent decides it.
 *
 * WHICH CHILD comes first: a parent writes about one of their children, at
 * that child's school. With one child it is chosen already; "Ask Ritu
 * Sharma" and "Ask office" on a child's page name the child (?child=).
 *
 * TO is the address book for that child (GET /api/parent/requests/people,
 * request_people()): the child's Class teacher and subject teachers, the
 * office and the principal first, then other staff while the school allows
 * it; typing a name finds anyone in it. The person a child's page asked for
 * (?to=) is chosen to begin with when the address book offers them. Nothing
 * outside it can be chosen, and sending checks the choice again.
 *
 * FROM A KEPT ANSWER. "Not what you asked? Ask Ritu Sharma" under a
 * teacher's answer that Rahat gave the parent (R13,
 * lib/agent/tools/parent-kept.ts) opens this page with the child, Ritu and
 * the parent's question filled in (?words=), and names the kept answer
 * (?kept=), which Send passes on so Ritu's page counts it. The parent can
 * change anything before sending.
 *
 * THEN ONE BOX, as on WhatsApp: its first line becomes the title in the
 * other person's list (titleFrom). The form's key is made once, so a second
 * press, or a retry after a dropped answer, sends one message. On success
 * the conversation opens (?sent=1), saying whom it went to and, inside the
 * school's quiet hours, when they are likely to see it.
 */
export default function ParentNewMessage({
  childId,
  to,
  words: given = null,
  kept = null,
}: {
  childId: string | null;
  to: string | null;
  words?: string | null;
  kept?: string | null;
}) {
  const family = useFamily();
  const children = family.children;
  const [child, setChild] = useState<string>(() => {
    const named = childId ? children.find((c) => c.id === childId) : undefined;
    return named?.id ?? (children.length === 1 ? children[0]!.id : "");
  });
  const [people, setPeople] = useState<{ child: string; read: Loaded<RequestPerson[]> } | null>(null);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<string>("");
  const [body, setBody] = useState(() => (given ?? "").slice(0, REQUEST_LIMITS.body));
  const [requestKey] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ words: string; where: "child" | "to" | "body" | "form" } | null>(null);

  useEffect(() => {
    if (!child) return;
    let live = true;
    void fetchRequestPeople(child).then((read) => {
      if (!live) return;
      setPeople({ child, read });
      // The person the child's page asked for, when this child's address book offers them.
      if (read.ok && child === childId) {
        const asked = chosenPerson(read.value, to);
        if (asked) setChosen(personValue(asked));
      }
    });
    return () => {
      live = false;
    };
  }, [child, childId, to]);

  const read = people && people.child === child ? people.read : null;
  const list = useMemo(() => (read?.ok ? read.value.filter((p) => p.kind !== "family") : []), [read]);
  const { shown, more } = useMemo(() => pickerMatches(list, typed), [list, typed]);
  const person = list.find((p) => personValue(p) === chosen) ?? null;
  // The chosen person stays in view while a search hides them.
  const listed = person && !shown.includes(person) ? [person, ...shown] : shown;

  async function send() {
    if (!child) return setError({ words: words.chooseChild, where: "child" });
    // A parent writes to a teacher or the office; the address book never offers them a family or a department.
    if (!person || person.kind === "family" || person.kind === "department") return setError({ words: REQUEST_WORDS.errors.to, where: "to" });
    const text = body.trim();
    if (!text) return setError({ words: REQUEST_WORDS.errors.body, where: "body" });
    setPending(true);
    setError(null);
    const sent = await sendFamilyRequest({
      requestKey,
      childId: child,
      toKind: person.kind,
      toStaffId: person.staffId,
      title: titleFrom(text),
      body: text,
      ...(kept ? { kept } : {}),
    });
    if (!sent.ok) {
      setError({ words: sent.error, where: "form" });
      setPending(false);
      return;
    }
    window.location.assign(conversationHref(sent.value.id, true));
  }

  return (
    <section data-page-school={children.find((c) => c.id === child)?.schoolId} className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <a href={FAMILY_MESSAGES_PATH} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {words.back}
      </a>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>{words.intro}</p>

      <form
        className="mt-8 flex max-w-[860px] flex-col gap-8"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {children.length > 1 ? (
          <fieldset className="min-w-0">
            <legend className="text-[15px] font-medium text-text">{words.childLegend}</legend>
            <ul className="mt-2 max-w-[36rem] divide-y divide-border rounded-md border border-border bg-surface">
              {children.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-text/[0.06] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:-outline-offset-2">
                    <input
                      type="radio"
                      name="message-child"
                      value={c.id}
                      checked={child === c.id}
                      onChange={() => {
                        if (pending) return;
                        setChild(c.id);
                        setChosen("");
                        setTyped("");
                      }}
                      className="mt-1 h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0">
                      <span className="block text-[18px] text-text">{c.fullName}</span>
                      {c.classLabel || c.schoolName ? (
                        <span className="block text-[15px] leading-[1.45] text-muted">{[c.classLabel, c.schoolName].filter(Boolean).join(" · ")}</span>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {error?.where === "child" ? <p className="mt-2 text-[15px] text-primary-hover">{error.words}</p> : null}
          </fieldset>
        ) : null}

        {child ? (
          <fieldset className="min-w-0">
            <legend className="text-[15px] font-medium text-text">{words.toLegend}</legend>
            {read === null ? (
              <p role="status" aria-live="polite" className="mt-2 text-[18px] text-muted">
                {PARENT_COPY.loading}
              </p>
            ) : !read.ok ? (
              // The endpoint's own words, unrewritten.
              <p className="mt-2 text-[18px] text-text">{read.error}</p>
            ) : list.length === 0 ? (
              <p className="mt-2 text-[18px] text-text">{words.toEmpty}</p>
            ) : (
              <div className="mt-2 flex flex-col gap-3">
                <TextField
                  id="message-to-filter"
                  type="search"
                  label={words.toFilter}
                  hint={words.toFilterHint}
                  error={error?.where === "to" ? error.words : null}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  readOnly={pending}
                  width={WIDTH.wide}
                  autoComplete="off"
                />
                {listed.length === 0 ? (
                  <p className="text-[15px] text-muted">{words.toNone}</p>
                ) : (
                  <ul className="max-w-[36rem] divide-y divide-border rounded-md border border-border bg-surface">
                    {listed.map((p) => {
                      const value = personValue(p);
                      const hint = p.kind === "office" ? words.officeHint : p.label;
                      return (
                        <li key={value}>
                          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-text/[0.06] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:-outline-offset-2">
                            <input
                              type="radio"
                              name="message-to"
                              value={value}
                              checked={chosen === value}
                              onChange={() => {
                                if (!pending) setChosen(value);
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
        ) : null}

        <TextAreaField
          id="message-body"
          label={words.bodyLabel}
          hint={words.bodyHint}
          error={error?.where === "body" ? error.words : null}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={REQUEST_LIMITS.body}
          rows={6}
          readOnly={pending}
          width="w-full"
        />

        <div className="flex flex-col gap-3">
          <FormMessage error={error?.where === "form" ? error.words : null} />
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? words.sending : words.send}
            </PrimaryButton>
            <a
              href={FAMILY_MESSAGES_PATH}
              className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted"
            >
              {words.cancel}
            </a>
          </div>
        </div>
      </form>
    </section>
  );
}
