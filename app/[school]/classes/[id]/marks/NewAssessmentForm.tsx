"use client";

import { useState, useTransition } from "react";
import { useParams, useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { createAssessment } from "@/app/actions/assessments";

export default function NewAssessmentForm({ classId }: { classId: string }) {
  const router = useRouter();
  const { school } = useParams<{ school: string }>();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [maxMarks, setMaxMarks] = useState("");
  const [conductedOn, setConductedOn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-3 text-[15px] cursor-pointer"
      >
        Add an assessment
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const max = Number(maxMarks);
        if (!Number.isFinite(max) || max <= 0) {
          setError("Max marks should be a positive number.");
          return;
        }
        startTransition(async () => {
          const result = await createAssessment({
            classId,
            name,
            maxMarks: max,
            conductedOn: conductedOn || null,
          });
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.push(`/${school}/classes/${classId}/marks/${result.id}`);
          router.refresh();
        });
      }}
      className="bg-surface border border-border rounded-md p-5"
    >
      <div className="grid grid-cols-1 md:grid-cols-[1fr_120px_160px_auto] gap-3 md:gap-3 items-end">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="assessment-name" className="text-[13px] text-muted">
            Assessment name
          </label>
          <Input
            id="assessment-name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="PT1"
            disabled={isPending}
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="assessment-max" className="text-[13px] text-muted">
            Max marks
          </label>
          <Input
            id="assessment-max"
            name="max"
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            step="0.5"
            value={maxMarks}
            onChange={(e) => setMaxMarks(e.target.value)}
            placeholder="40"
            disabled={isPending}
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="assessment-date" className="text-[13px] text-muted">
            Date <span className="text-muted/70">(optional)</span>
          </label>
          <Input
            id="assessment-date"
            name="date"
            type="date"
            value={conductedOn}
            onChange={(e) => setConductedOn(e.target.value)}
            disabled={isPending}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={isPending || !name.trim() || !maxMarks}>
            <span className="transition-opacity duration-150">
              {isPending ? "Saving…" : "Add"}
            </span>
          </Button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setName("");
              setMaxMarks("");
              setConductedOn("");
              setError(null);
            }}
            disabled={isPending}
            className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] px-3 cursor-pointer disabled:cursor-not-allowed transition-colors duration-150"
          >
            Cancel
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" aria-live="polite" className="mt-3 text-[14px] text-primary">
          {error}
        </p>
      ) : null}
    </form>
  );
}
