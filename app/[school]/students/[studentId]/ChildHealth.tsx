"use client";

/**
 * The Health part of a child's page (the families-own-details plan, P3;
 * audit F-002 b, F-003), for whoever reads his full health (D-0029): his
 * standing facts, which his family and the medical room keep, and the dated
 * notes beside them, newest first.
 *
 * The medical room (`records`) has "Change" on each fact; the family records
 * the same facts from their own page, and every change shows there with who
 * made it. Whoever reads his health but the admin (`notes`) adds a dated
 * note, such as Ms Joseph's "Inhaler used at 10:40 on 3 December", which can
 * never be changed. The admin sees both and records neither (F-003). The
 * database decides all of it (app/actions/child-health.ts).
 */

import { useState } from "react";
import { addHealthNote, recordHealthFact, type HealthFact } from "@/app/actions/child-health";
import { BLOOD_GROUPS } from "@/lib/parent/details";
import { PrimaryButton, TextButton } from "../../admin/ui/buttons";
import { SelectField, TextAreaField, WIDTH } from "../../admin/ui/fields";
import { HEALTH_COPY as w } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";
const FACTS: HealthFact[] = ["blood_group", "conditions", "allergies", "medicines", "notes"];

export type HealthFacts = Record<HealthFact, string | null>;
export type DatedNote = { id: string; body: string; byName: string; when: string };

export default function ChildHealth({
  school,
  studentId,
  facts,
  notes,
  records,
  mayNote,
}: {
  school: string;
  studentId: string;
  /** Null when nothing is recorded yet. */
  facts: HealthFacts | null;
  /** Newest first, each "when" already in words ("3 Dec 2026, 10:40"). */
  notes: DatedNote[];
  /** Whether the person works in the medical room and so changes the facts. */
  records: boolean;
  /** Whether the person adds dated notes: reads his health, is not the admin, and he is at the school. */
  mayNote: boolean;
}) {
  const [editing, setEditing] = useState<HealthFact | null>(null);
  return (
    <section aria-labelledby="health-heading" className="mt-10">
      <h2 id="health-heading" className={H2}>
        {w.heading}
      </h2>
      {facts === null && !records ? (
        <p className="mt-3 text-[15px] text-muted">{w.nothing}</p>
      ) : (
        <>
          <p className="mt-2 text-[15px] text-muted">{w.keptBy}</p>
          {/* The whole width (owner's rule; issue #94), as the page's other parts. */}
          <dl className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {FACTS.map((fact) => (
              <div key={fact} role="group" aria-labelledby={`health-${fact}`}>
                <dt id={`health-${fact}`} className="text-muted text-[15px]">
                  {w.facts[fact]}
                </dt>
                {editing === fact ? (
                  <dd className="mt-2">
                    <FactForm school={school} studentId={studentId} fact={fact} initial={facts?.[fact] ?? ""} onCancel={() => setEditing(null)} />
                  </dd>
                ) : (
                  <dd className="mt-0.5 flex items-start justify-between gap-3">
                    <span className="text-text text-[18px] whitespace-pre-line break-words min-w-0">{facts?.[fact] || "—"}</span>
                    {records ? (
                      <TextButton type="button" onClick={() => setEditing(fact)} className="!min-h-0 !px-1 !py-0.5 shrink-0 underline underline-offset-4">
                        {w.change}
                      </TextButton>
                    ) : null}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </>
      )}

      <h3 className="mt-8 font-heading font-semibold text-text text-[20px] leading-[1.25]">{w.datedNotes}</h3>
      {notes.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">{w.noNotes}</p>
      ) : (
        <ul aria-label={w.datedNotes} className="mt-3 flex flex-col gap-4 max-w-[70ch]">
          {notes.map((note) => (
            <li key={note.id} className="text-[15px] leading-[1.5]">
              <span className="block text-text text-[18px] whitespace-pre-line break-words">{note.body}</span>
              <span className="block text-muted">{w.byLine(note.byName, note.when)}</span>
            </li>
          ))}
        </ul>
      )}
      {mayNote ? <NoteForm school={school} studentId={studentId} /> : null}
    </section>
  );
}

function FactForm({ school, studentId, fact, initial, onCancel }: { school: string; studentId: string; fact: HealthFact; initial: string; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `health-${fact}-value`;

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await recordHealthFact(school, { studentId, field: fact, value }).catch(() => null);
    if (done?.ok) {
      // A plain reload, not a refresh: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : w.errors.tryAgain);
  }

  // The fact's name is already over the form, so the field's own label is for screen readers only.
  const label = <span className="sr-only">{w.facts[fact]}</span>;
  return (
    <form noValidate onSubmit={(e) => void save(e)} className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-4">
      {fact === "blood_group" ? (
        <SelectField id={id} label={label} width={WIDTH.short} value={value} disabled={busy} onChange={(e) => setValue(e.target.value)}>
          <option value="">—</option>
          {BLOOD_GROUPS.map((group) => (
            <option key={group} value={group}>
              {group}
            </option>
          ))}
        </SelectField>
      ) : (
        <TextAreaField id={id} label={label} rows={3} maxLength={500} width={WIDTH.wide} value={value} readOnly={busy} onChange={(e) => setValue(e.target.value)} />
      )}
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <PrimaryButton type="submit" disabled={busy}>
          {w.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel} disabled={busy}>
          {w.cancel}
        </TextButton>
      </div>
    </form>
  );
}

function NoteForm({ school, studentId }: { school: string; studentId: string }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await addHealthNote(school, { studentId, body }).catch(() => null);
    if (done?.ok) {
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : w.errors.tryAgain);
  }

  return (
    <form noValidate onSubmit={(e) => void add(e)} className="mt-5 flex flex-col gap-3 max-w-[70ch]">
      <TextAreaField
        id="health-note"
        label={w.noteLabel}
        hint={w.noteHint}
        rows={2}
        maxLength={500}
        width={WIDTH.wide}
        value={body}
        readOnly={busy}
        onChange={(e) => setBody(e.target.value)}
      />
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      <div>
        <PrimaryButton type="submit" disabled={busy || body.trim() === ""}>
          {w.addNote}
        </PrimaryButton>
      </div>
    </form>
  );
}
