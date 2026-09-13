"use client";

import { useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { createClass } from "@/app/actions/classes";

export default function NewClassForm({
  defaultAcademicYear,
}: {
  defaultAcademicYear: string;
}) {
  // Controlled fields preserve what the teacher typed across validation errors.
  // React 19's <form action={fn}> resets uncontrolled inputs on submit by
  // design — controlling state here keeps the values visible after a
  // re-render so she doesn't have to retype.
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [section, setSection] = useState("");
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData();
    formData.set("name", name);
    formData.set("subject", subject);
    formData.set("grade", grade);
    formData.set("section", section);
    formData.set("academic_year", academicYear);

    startTransition(async () => {
      setError(null);
      const result = await createClass(formData);
      if (result && result.ok === false) {
        setError(result.error);
      }
    });
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <div className="flex flex-col gap-5">
        <Field label="Class name" htmlFor="name" required>
          <Input
            id="name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Class 4-A"
            autoComplete="off"
            required
            disabled={isPending}
          />
        </Field>

        <Field label="Subject" htmlFor="subject" required>
          <Input
            id="subject"
            name="subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Hindi"
            autoComplete="off"
            required
            disabled={isPending}
          />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Grade" htmlFor="grade" hint="Optional">
            <Input
              id="grade"
              name="grade"
              type="number"
              inputMode="numeric"
              min={1}
              max={12}
              step={1}
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              placeholder="4"
              disabled={isPending}
            />
          </Field>

          <Field label="Section" htmlFor="section" hint="Optional">
            <Input
              id="section"
              name="section"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="A"
              disabled={isPending}
            />
          </Field>
        </div>

        <Field label="Academic year" htmlFor="academic_year">
          <Input
            id="academic_year"
            name="academic_year"
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            placeholder="2026-27"
            disabled={isPending}
            required
          />
        </Field>

        {error ? (
          <p role="alert" aria-live="polite" className="text-[15px] text-primary">
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          fullWidth
          size="large"
          disabled={isPending}
          className="mt-2"
        >
          <span className="transition-opacity duration-150">
            {isPending ? "Creating…" : "Create class"}
          </span>
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  required,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={htmlFor}
        className="text-[15px] font-medium text-text flex items-center justify-between gap-2"
      >
        <span>{label}</span>
        {required ? null : hint ? (
          <span className="text-[13px] text-muted font-normal">{hint}</span>
        ) : null}
      </label>
      {children}
    </div>
  );
}
