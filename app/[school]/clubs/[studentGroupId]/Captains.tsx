"use client";

/**
 * The captains and vice-captains of a house, a club or a team, on its own
 * page. Every member of staff reads them; the admin and whoever is in charge
 * add one from the group's children and, after being asked, take the post
 * away. A school may have several of each (a boy and a girl, say). A child
 * holds one post at a time, so a vice-captain made captain is captain alone.
 * The post of a child who joins on a later day begins that day, and the page
 * says so wherever it names them.
 *
 * The database decides again who may (set_student_group_post()).
 */

import { useId, useRef, useState } from "react";
import { setStudentGroupPost } from "@/app/actions/clubs";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";
import { dayInWords } from "@/lib/school/dates";
import { STUDENT_GROUP_POSTS, type StudentGroupPost } from "@/lib/school/student-groups";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../admin/copy";
import { PrimaryButton, TextButton } from "../../admin/ui/buttons";
import { FormMessage, SelectField } from "../../admin/ui/fields";
import Parts from "../../admin/ui/Parts";
import { useSetupAction } from "../../admin/ui/useSetupAction";
import { groupCopy, type GroupCopy } from "../copy";
import type { GroupChild } from "./read";

const COMMON = ADMIN_COPY.common;

/** The day a child joins, in words, while it is still to come; null once they are in the group. */
const joins = (c: GroupChild) => (c.from ? (dayInWords(c.from) ?? c.from) : null);

type Shared = { school: string; copy: GroupCopy; group: string; mayChange: boolean; onDone: (message: string) => void };

export default function Captains({
  school,
  terms,
  group,
  students,
  mayChange,
}: {
  school: string;
  terms: Terms;
  /** The group's name. */
  group: string;
  /** Its children, in the page's order. */
  students: readonly GroupChild[];
  mayChange: boolean;
}) {
  const copy = groupCopy(terms);
  const [announce, setAnnounce] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shared: Shared = {
    school,
    copy,
    group,
    mayChange,
    onDone: (message) => {
      setAnnounce(message);
      focusAfterDelete(heading.current);
    },
  };

  return (
    <section aria-labelledby="captains" className="mt-10">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <h2 ref={heading} id="captains" tabIndex={-1} className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none">
          {copy.captains.heading}
        </h2>
        <FormMessage done={announce} />
      </div>
      <div className="mt-4 grid items-start gap-5 md:grid-cols-2">
        {STUDENT_GROUP_POSTS.map((post) => (
          <PostCard key={post} {...shared} post={post} students={students} />
        ))}
      </div>
    </section>
  );
}

function PostCard({ post, students, ...shared }: Shared & { post: StudentGroupPost; students: readonly GroupChild[] }) {
  const { copy, mayChange } = shared;
  const words = copy.captains;
  const [adding, setAdding] = useState(false);
  // Held here, not in the form: the form closes once saved, while the page may still be waiting to redraw (#252).
  const add = useSetupAction();
  const title = useId();
  const held = students.filter((c) => c.post === post);
  const others = students.filter((c) => c.post !== post);

  return (
    <article aria-labelledby={title} className="rounded-md border border-border bg-surface px-5 py-3">
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4">
        <h3 id={title} className="text-[15px] text-muted">
          {words.posts[post]}
        </h3>
        {mayChange && !adding && others.length > 0 ? (
          <TextButton
            type="button"
            busy={add.pending}
            aria-label={words.addAria(words.inWords[post])}
            onClick={() => {
              add.setError(null);
              setAdding(true);
            }}
          >
            {words.add}
          </TextButton>
        ) : null}
      </div>
      {held.length === 0 ? (
        <p className="pb-2 text-[18px] text-text">{words.nobody}</p>
      ) : (
        <ul>
          {held.map((c) => (
            <li key={c.memberId}>
              <Holder {...shared} post={post} child={c} />
            </li>
          ))}
        </ul>
      )}
      {adding ? <AddForm {...shared} action={add} post={post} students={others} onClose={() => setAdding(false)} /> : null}
    </article>
  );
}

function Holder({ school, copy, group, mayChange, onDone, post, child: c }: Shared & { post: StudentGroupPost; child: GroupChild }) {
  const words = copy.captains;
  const action = useSetupAction();
  const from = joins(c);
  return (
    <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4">
      <p className="text-[18px] text-text">
        <Parts parts={[c.name, c.section, c.rollNo ? words.rollNo(c.rollNo) : null, from ? copy.children.from(from) : null].filter((p): p is string => p !== null)} />
      </p>
      {mayChange ? (
        <ConfirmDelete
          label={COMMON.remove}
          ariaLabel={words.removeAria(c.name, words.inWords[post])}
          verb="remove"
          what={words.removeWhat(c.name, words.inWords[post], group)}
          note={words.removeNote(c.name, group)}
          pending={action.pending}
          error={action.error}
          onConfirm={() => action.run(() => setStudentGroupPost(school, c.memberId, null), { onDone: () => onDone(words.removed(c.name, words.inWords[post], group)) })}
          onCancel={() => action.setError(null)}
        />
      ) : null}
    </div>
  );
}

function AddForm({
  action,
  school,
  copy,
  group,
  onDone,
  post,
  students,
  onClose,
}: Shared & { action: ReturnType<typeof useSetupAction>; post: StudentGroupPost; students: readonly GroupChild[]; onClose: () => void }) {
  const words = copy.captains;
  const [memberId, setMemberId] = useState("");
  const id = useId();
  const cancel = () => {
    if (!action.pending) onClose();
  };
  // Read from the children as they are now: one who left the list while the form was open is chosen no longer.
  const chosen = students.find((c) => c.memberId === memberId);
  // By Section, as the page lists them, so a House master finds one child among two hundred.
  const sections = [...new Set(students.map((c) => c.section))];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        if (!chosen) return action.setError(words.chooseFirst);
        action.run(() => setStudentGroupPost(school, chosen.memberId, post), {
          onDone: () => {
            onClose();
            onDone(words.added(chosen.name, words.inWords[post], group, joins(chosen)));
          },
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="mt-1 flex flex-col gap-3 border-t border-border py-3"
    >
      <SelectField
        id={id}
        label={words.child}
        value={chosen?.memberId ?? ""}
        onChange={(e) => {
          if (!action.pending) setMemberId(e.target.value);
        }}
        autoFocus
        hint={chosen?.post ? words.instead(chosen.name, words.inWords[chosen.post], words.inWords[post], joins(chosen)) : undefined}
        error={action.error}
      >
        <option value="" disabled>
          {words.choose}
        </option>
        {sections.map((section) => (
          <optgroup key={section ?? "none"} label={section ?? copy.children.noSection}>
            {students
              .filter((c) => c.section === section)
              .map((c) => {
                const from = joins(c);
                return (
                  <option key={c.memberId} value={c.memberId}>
                    {[c.name, c.rollNo ? words.rollNo(c.rollNo) : null, c.post ? words.posts[c.post] : null, from ? copy.children.from(from) : null].filter(Boolean).join(", ")}
                  </option>
                );
              })}
          </optgroup>
        ))}
      </SelectField>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? COMMON.saving : COMMON.save}
        </PrimaryButton>
        <TextButton type="button" onClick={cancel}>
          {COMMON.cancel}
        </TextButton>
      </div>
    </form>
  );
}
