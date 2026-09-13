"use client";

import { useParams, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import { bulkInsertStudents, type StudentInput } from "@/app/actions/students";
import type { ParsedStudent } from "@/lib/roster-schema";

type Phase = "paste" | "parsing" | "review" | "importing";

export default function ImportRosterClient({ classId }: { classId: string }) {
  const router = useRouter();
  const { school } = useParams<{ school: string }>();
  const [phase, setPhase] = useState<Phase>("paste");
  const [rawText, setRawText] = useState("");
  const [students, setStudents] = useState<ParsedStudent[]>([]);
  const [parseNotes, setParseNotes] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleParse() {
    if (!rawText.trim()) {
      setError("Paste your roster text first.");
      return;
    }
    setError(null);
    setPhase("parsing");

    try {
      const res = await fetch("/api/parse-roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Couldn't parse the roster.");
        setPhase("paste");
        return;
      }
      setStudents(json.students);
      setParseNotes(json.notes);
      setPhase("review");
    } catch {
      setError("No internet. Check your connection and try again.");
      setPhase("paste");
    }
  }

  async function handleImport() {
    setError(null);
    setPhase("importing");

    const payload: StudentInput[] = students
      .filter((s) => s.full_name.trim())
      .map((s) => ({
        full_name: s.full_name,
        roll_no: s.roll_no,
        admission_no: s.admission_no,
        father_name: s.father_name,
        mother_name: s.mother_name,
        date_of_birth: s.date_of_birth,
      }));

    if (payload.length === 0) {
      setError("Every row needs a name before we can import.");
      setPhase("review");
      return;
    }

    startTransition(async () => {
      const result = await bulkInsertStudents(classId, payload);
      if (!result.ok) {
        setError(result.error);
        setPhase("review");
        return;
      }
      router.push(`/${school}/classes/${classId}`);
      router.refresh();
    });
  }

  if (phase === "paste" || phase === "parsing") {
    return (
      <PastePhase
        rawText={rawText}
        onChange={setRawText}
        onParse={handleParse}
        parsing={phase === "parsing"}
        error={error}
      />
    );
  }

  return (
    <ReviewPhase
      students={students}
      onChange={setStudents}
      notes={parseNotes}
      onImport={handleImport}
      onBack={() => setPhase("paste")}
      importing={phase === "importing" || isPending}
      error={error}
    />
  );
}

function PastePhase({
  rawText,
  onChange,
  onParse,
  parsing,
  error,
}: {
  rawText: string;
  onChange: (v: string) => void;
  onParse: () => void;
  parsing: boolean;
  error: string | null;
}) {
  return (
    <div>
      <label htmlFor="paste" className="block text-[15px] font-medium text-text mb-2">
        Roster text
      </label>
      <textarea
        id="paste"
        value={rawText}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`1. Aarav Sharma  S/o Rajesh Sharma  12/05/2014\n2. Bhavna Iyer  D/o Suresh Iyer  03/08/2014\n3. Chirag Khan  S/o Imran Khan  21/11/2013\n…`}
        rows={14}
        disabled={parsing}
        className="w-full bg-surface text-text placeholder:text-muted/70 border border-border rounded-md px-4 py-3 text-[15px] font-mono leading-[1.55] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 resize-y"
      />

      {error ? (
        <p role="alert" aria-live="polite" className="mt-3 text-[15px] text-primary">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex items-center gap-4">
        <Button
          type="button"
          onClick={onParse}
          disabled={parsing || !rawText.trim()}
          size="large"
        >
          <span className="transition-opacity duration-150">
            {parsing ? "Parsing your roster…" : "Parse roster"}
          </span>
        </Button>
        <p className="text-muted text-[14px]">
          Nothing is saved until you confirm.
        </p>
      </div>
    </div>
  );
}

function ReviewPhase({
  students,
  onChange,
  notes,
  onImport,
  onBack,
  importing,
  error,
}: {
  students: ParsedStudent[];
  onChange: (next: ParsedStudent[]) => void;
  notes: string | null;
  onImport: () => void;
  onBack: () => void;
  importing: boolean;
  error: string | null;
}) {
  function update(i: number, patch: Partial<ParsedStudent>) {
    onChange(students.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }
  function remove(i: number) {
    onChange(students.filter((_, idx) => idx !== i));
  }
  function addRow() {
    onChange([
      ...students,
      {
        roll_no: null,
        admission_no: null,
        full_name: "",
        father_name: null,
        mother_name: null,
        date_of_birth: null,
      },
    ]);
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 flex-wrap">
        <h2 className="font-heading font-semibold text-text text-[22px] md:text-[26px] leading-[1.2] tracking-tight">
          Review {students.length} {students.length === 1 ? "student" : "students"}
        </h2>
        <button
          type="button"
          onClick={onBack}
          disabled={importing}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] cursor-pointer disabled:cursor-not-allowed transition-colors duration-150"
        >
          ← Edit the paste
        </button>
      </div>

      {notes ? (
        <p className="mt-3 text-muted text-[14px] italic">{notes}</p>
      ) : null}

      <div className="mt-6 overflow-x-auto border border-border rounded-md">
        <table className="w-full text-[14px] border-collapse">
          <thead className="bg-surface">
            <tr>
              <Th className="w-[80px]">Roll</Th>
              <Th className="w-[110px]">Adm no</Th>
              <Th>Name</Th>
              <Th>Father</Th>
              <Th>Mother</Th>
              <Th className="w-[140px]">Date of birth</Th>
              <Th className="w-[60px] text-right">&nbsp;</Th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => (
              <tr key={i} className="border-t border-border">
                <Td>
                  <Cell
                    value={s.roll_no ?? ""}
                    onChange={(v) => update(i, { roll_no: v || null })}
                    disabled={importing}
                  />
                </Td>
                <Td>
                  <Cell
                    value={s.admission_no ?? ""}
                    onChange={(v) => update(i, { admission_no: v || null })}
                    disabled={importing}
                  />
                </Td>
                <Td>
                  <Cell
                    value={s.full_name}
                    onChange={(v) => update(i, { full_name: v })}
                    placeholder="Full name (required)"
                    invalid={!s.full_name.trim()}
                    disabled={importing}
                  />
                </Td>
                <Td>
                  <Cell
                    value={s.father_name ?? ""}
                    onChange={(v) => update(i, { father_name: v || null })}
                    disabled={importing}
                  />
                </Td>
                <Td>
                  <Cell
                    value={s.mother_name ?? ""}
                    onChange={(v) => update(i, { mother_name: v || null })}
                    disabled={importing}
                  />
                </Td>
                <Td>
                  <Cell
                    value={s.date_of_birth ?? ""}
                    onChange={(v) => update(i, { date_of_birth: v || null })}
                    placeholder="YYYY-MM-DD"
                    disabled={importing}
                  />
                </Td>
                <Td className="text-right">
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    disabled={importing}
                    aria-label="Remove this row"
                    className="text-muted hover:text-primary text-[18px] leading-none px-2 py-1 cursor-pointer disabled:cursor-not-allowed"
                  >
                    ×
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4">
        <button
          type="button"
          onClick={addRow}
          disabled={importing}
          className="text-primary text-[14px] hover:underline underline-offset-4 cursor-pointer disabled:cursor-not-allowed"
        >
          + Add a row
        </button>
      </div>

      {error ? (
        <p role="alert" aria-live="polite" className="mt-4 text-[15px] text-primary">
          {error}
        </p>
      ) : null}

      <div className="mt-8 flex items-center gap-4 flex-wrap">
        <Button
          type="button"
          onClick={onImport}
          disabled={importing || students.length === 0}
          size="large"
        >
          <span className="transition-opacity duration-150">
            {importing ? "Saving…" : `Import ${students.length} ${students.length === 1 ? "student" : "students"}`}
          </span>
        </Button>
        <p className="text-muted text-[14px]">
          You can edit, add, or remove rows after importing too.
        </p>
      </div>
    </div>
  );
}

function Th({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={`px-3 py-2 text-left text-[12px] font-medium text-muted ${className}`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={`px-2 py-2 align-middle ${className}`}>{children}</td>;
}

function Cell({
  value,
  onChange,
  placeholder,
  invalid = false,
  disabled = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className={`w-full bg-bg text-text placeholder:text-muted/60 border rounded px-2 py-1.5 text-[14px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-1 ${invalid ? "border-primary" : "border-transparent hover:border-border"}`}
    />
  );
}
