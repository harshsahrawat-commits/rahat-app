import { TEACHER_CORRECTED_WORDS, TEACHER_TOLD_WORDS, type TeacherTold } from "@/lib/admissions/teacher-told";

/**
 * Just after admitting a child or accepting an application into a Section,
 * whether the Class teacher was emailed about the new child (#324; requests,
 * R9): on the child's record and the application's page, from ?teacher=. A
 * failed email asks the office to tell them another way. With `correction`,
 * the same after an admission is taken back as entered in error (#575), from
 * ?corrected=: whether the Class teacher was emailed that the child is not
 * joining. Server-rendered.
 */
export default function TeacherToldNote({ told, correction = false }: { told: TeacherTold; correction?: boolean }) {
  return (
    <p
      role="status"
      className={`mt-4 max-w-[860px] rounded-md border px-5 py-3 text-[18px] leading-[1.5] text-text ${
        told === "not_sent" ? "border-edge bg-surface font-medium" : "border-border bg-primary-tint"
      }`}
    >
      {(correction ? TEACHER_CORRECTED_WORDS : TEACHER_TOLD_WORDS)[told]}
    </p>
  );
}
