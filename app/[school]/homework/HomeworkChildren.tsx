"use client";

/**
 * The children one piece of homework is for, beside its form: from the day
 * it is due its teacher taps "Not done" beside a child who did not do it, and
 * taps again to take that back (Harsh, 22 December 2026). His family reads it
 * on his page, and so do the staff who see his homework; no other family
 * does. Rahat marks nobody by itself, so a child without a mark is never
 * called missing.
 *
 * Each tap is kept at once, without a Save. The box turns as it is pressed;
 * when Rahat could not keep it, it turns back and the reason stands beside
 * the child. A child tapped again while the first tap is on its way ends as
 * the last tap left him.
 *
 * A tap goes to an address of its own, never as a server action, so one still
 * on its way when the teacher opens another page arrives (#1633). When no
 * answer comes, Rahat may or may not have kept it, so the tap is sent again,
 * which is safe to repeat, and is given up only after some tries. The list
 * says "Saving…" until Rahat holds them all, the browser asks before it
 * closes the page with one unsaved, and a Save waits (OneAtATime.tsx).
 */

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import type { HomeworkResult } from "@/app/actions/homework";
import { sendFromEditor } from "@/lib/documents/leaving-send";
import { useHalves } from "./OneAtATime";
import { HOMEWORK_COPY } from "./copy";
import type { HomeworkChild } from "./read";

const COPY = HOMEWORK_COPY.children;

/** How long to wait before a tap nobody answered is sent again, each time it is. */
const AGAIN_AFTER_MS = [1_000, 3_000];

/**
 * What was tapped on each drawing of a page, for as long as the tab keeps
 * Rahat loaded. The browser's Back brings a page back as it was first drawn
 * (lib/attendance/register.ts, firstSeenAt()), so without this it would show
 * the marks as they stood before the taps.
 */
const tapped = new Map<string, Map<string, boolean>>();

export default function HomeworkChildren({
  slug,
  homeworkId,
  childrenOfIt,
  drawnAt,
}: {
  slug: string;
  homeworkId: string;
  childrenOfIt: readonly HomeworkChild[];
  /** The server's moment when this page was drawn, which tells one drawing from the next. */
  drawnAt: number;
}) {
  const router = useRouter();
  const drawing = `${homeworkId}:${drawnAt}`;
  const drawn = useRef(drawing);
  const [marked, setMarked] = useState<ReadonlySet<string>>(
    () => new Set(childrenOfIt.filter((c) => tapped.get(drawing)?.get(c.id) ?? c.notDone).map((c) => c.id)),
  );
  const [saving, setSaving] = useState<"saving" | "saved" | null>(null);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  /** The marks as the last taps left them; a save under way reads them once it is answered. */
  const wanted = useRef(marked);
  /** Whether Rahat holds each child's mark; null while an answer that never came leaves it unknown. */
  const kept = useRef(new Map<string, boolean | null>(childrenOfIt.map((c) => [c.id, marked.has(c.id)])));
  const onTheirWay = useRef(new Set<string>());
  /** What came of the taps since the list was last at rest: a refusal never ends in "Saved.", and with nothing kept no page needs reading again. */
  const since = useRef({ refused: false, kept: false, atRest: null as ((allKept: boolean) => void) | null });
  const { formAtWork, setMarks } = useHalves();

  useEffect(() => {
    const hold = (e: BeforeUnloadEvent) => {
      if (onTheirWay.current.size > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, []);

  // The page read again says how the marks stand that an answer never came for.
  useEffect(() => {
    drawn.current = drawing;
    for (const { id, notDone } of childrenOfIt) {
      if (kept.current.get(id) != null || onTheirWay.current.has(id)) continue;
      kept.current.set(id, notDone);
      if (wanted.current.has(id) === notDone) continue;
      turn(id, notDone);
      say(id, null);
    }
  }, [drawing, childrenOfIt]);

  function turn(id: string, notDone: boolean) {
    const next = new Set(wanted.current);
    if (notDone) next.add(id);
    else next.delete(id);
    wanted.current = next;
    setMarked(next);
    tapped.set(drawn.current, new Map(tapped.get(drawn.current)).set(id, notDone));
  }

  /** The reason beside a child, or none. */
  function say(id: string, reason: string | null) {
    setErrors((all) => {
      const next = { ...all };
      if (reason === null) delete next[id];
      else next[id] = reason;
      return next;
    });
  }

  /** Rahat's answer to one tap, or null when none came. */
  async function send(studentId: string, notDone: boolean): Promise<HomeworkResult | null> {
    try {
      return await sendFromEditor<HomeworkResult>(`/api/homework/${homeworkId}/not-done`, { school: slug, studentId, notDone });
    } catch {
      return null;
    }
  }

  /** Sends a child's mark until Rahat holds what the last tap left, or it can't. */
  async function keep(id: string) {
    let lost = 0;
    while (kept.current.get(id) !== wanted.current.has(id)) {
      const notDone = wanted.current.has(id);
      const result = await send(id, notDone);
      if (result?.ok) {
        kept.current.set(id, notDone);
        since.current.kept = true;
        continue;
      }
      if (result === null) {
        kept.current.set(id, null);
        const pause = AGAIN_AFTER_MS[lost++];
        if (pause !== undefined) {
          await new Promise((done) => setTimeout(done, pause));
          continue;
        }
      }
      // Tapped again meanwhile: what this tap came to no longer matters.
      if (wanted.current.has(id) !== notDone) continue;
      turn(id, !notDone);
      since.current.refused = true;
      // The request itself failed: said beside the child, never as the app's error page (#1016).
      say(id, result?.error ?? HOMEWORK_COPY.refusals.tryAgain);
      return;
    }
  }

  async function tap(id: string) {
    if (formAtWork()) return;
    turn(id, !wanted.current.has(id));
    say(id, null);
    // The save under way sees this tap once it is answered.
    if (onTheirWay.current.has(id)) return;
    if (onTheirWay.current.size === 0) setMarks(new Promise((atRest) => (since.current = { refused: false, kept: false, atRest })));
    onTheirWay.current.add(id);
    setSaving("saving");
    await keep(id);
    onTheirWay.current.delete(id);
    if (onTheirWay.current.size > 0) return;
    const { refused, kept: some, atRest } = since.current;
    setSaving(refused ? null : "saved");
    atRest?.(!refused);
    setMarks(null);
    // A child's page opened before this one would come back without the mark too: every page is read again.
    // With nothing kept there is nothing to read, and a read that fails too would load the page afresh, her words and the reason gone.
    if (some) router.refresh();
  }

  return (
    <div className="@container">
      <p role="status" className="mt-1 min-h-6 text-[15px] leading-6 text-muted">
        {saving ? COPY[saving] : ""}
      </p>
      <ul className="mt-2 grid gap-x-10 border-t border-border @2xl:grid-cols-2 @5xl:grid-cols-3">
        {childrenOfIt.map((child) => (
          <li key={child.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border py-2">
            <span className="w-8 shrink-0 text-[15px] text-muted tabular-nums">{child.rollNo ?? ""}</span>
            <span className="min-w-0 flex-1 break-words text-[18px] text-text">{child.name}</span>
            <CheckChip checked={marked.has(child.id)} onChange={() => void tap(child.id)}>
              {/* Spoken whole, in one piece: a hidden half beside the words puts a space before the colon. */}
              <span aria-hidden="true">{COPY.notDone}</span>
              <span className="sr-only">{`${COPY.notDone}: ${child.name}`}</span>
            </CheckChip>
            {errors[child.id] ? (
              <p role="alert" className="basis-full pl-12 text-[15px] leading-[1.5] text-primary-hover">
                {errors[child.id]}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
