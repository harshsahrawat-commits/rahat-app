import Link from "next/link";
import { receivedAt } from "@/lib/admissions/applications";
import { PROSE } from "@/lib/page-frame";
import { ON_RECORD_WORDS } from "@/lib/requests/on-record";
import type { Terms } from "@/lib/terms";
import AnswerForm from "../entry-level/questions/AnswerForm";
import { questionsCopy } from "../entry-level/questions/copy";

const words = ON_RECORD_WORDS.application;

export type FamilyQuestion = {
  id: string;
  round: string;
  question: string;
  asked_at: string;
  answer: string | null;
  answered_at: string | null;
  answered_by: string | null;
  answer_emailed: boolean | null;
};

/**
 * An entry-level application's conversation with its family (requests,
 * capability 3, R6; admissions step 18): the family's questions about their
 * points, oldest first, each with the office's answer, who gave it and
 * whether its email went. Whoever admits children answers an open one here,
 * as on Questions from parents (the same form, emailed as written and asked
 * once more); the admin reads them. The page reads the rows through the
 * person's own client (admission_questions_read). Server-rendered.
 */
export default function FamilyQuestions({
  school,
  questions,
  staffNames,
  decides,
  terms,
}: {
  school: string;
  questions: readonly FamilyQuestion[];
  staffNames: ReadonlyMap<string, string>;
  decides: boolean;
  terms: Terms;
}) {
  const card = questionsCopy(terms).card;
  return (
    <>
      <p className={`text-[15px] leading-[1.55] text-muted ${PROSE}`}>
        {words.intro}{" "}
        <Link href={`/${school}/admissions/entry-level/questions`} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
          {words.all}
        </Link>
      </p>
      {questions.length === 0 ? (
        <p className="text-[18px] text-text">{words.none}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {questions.map((q) => (
            <li key={q.id} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
              <p className="text-[15px] text-muted">
                {card.round[q.round as "first" | "second"] ?? q.round} · {card.asked(receivedAt(q.asked_at))}
              </p>
              <p className={`whitespace-pre-wrap text-[18px] leading-[1.5] text-text ${PROSE}`}>{q.question}</p>
              {q.answered_at && q.answer ? (
                <div className="flex flex-col gap-1 border-l-2 border-edge pl-4">
                  <p className={`whitespace-pre-wrap text-[18px] leading-[1.5] text-text ${PROSE}`}>{q.answer}</p>
                  <p className="text-[15px] text-muted">
                    {card.answeredBy(receivedAt(q.answered_at), q.answered_by ? (staffNames.get(q.answered_by) ?? null) : null)}{" "}
                    {q.answer_emailed === true ? card.emailed : q.answer_emailed === false ? card.notEmailed : null}
                  </p>
                </div>
              ) : decides ? (
                <AnswerForm school={school} questionId={q.id} terms={terms} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
