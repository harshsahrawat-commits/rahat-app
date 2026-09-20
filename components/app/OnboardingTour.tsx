"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeOnboarding } from "@/app/actions/onboarding";

type StepContent = {
  index: number;
  heading: string;
  body: string;
};

const STEPS: StepContent[] = [
  {
    index: 1,
    heading: "Start with a class.",
    body: "Give it a name, subject, and section. You'll only do this once for the year — Rahat keeps your roster, marks, and attendance together after that.",
  },
  {
    index: 2,
    heading: "Add your students.",
    body: "Type each name, or paste a list from anywhere. Rahat's AI pulls roll numbers and names out automatically — no formatting fuss. Edit or remove anyone later.", // brand-ai-allow: the import screen sends the pasted list to Claude through /api/parse-roster, which returns the roll numbers and names
  },
  {
    index: 3,
    heading: "Mark attendance daily.",
    body: 'Today\'s date is preset to IST. Tap P (present), AB (absent), L (approved leave), or ML (medical leave) beside each student. Mark the absentees first, then "Mark the rest present" fills in everyone else in a single tap. It never changes a mark you have already made.',
  },
  {
    index: 4,
    heading: "Record test marks.",
    body: "Create an assessment (PT1, midterm, anything), type each mark, and Rahat saves as you go. Mark a student absent inline. No submit button to forget.",
  },
  {
    index: 5,
    heading: "See where they stand.",
    body: "Class average, score distribution, and the list of students under 40%. Updated automatically as you enter marks — no spreadsheet formulas to maintain.",
  },
  {
    index: 6,
    heading: "Export when needed.",
    body: "Download any assessment as CSV — for HOD meetings, parent reports, or uploading to the school's marks portal.",
  },
];

const TOTAL_STEPS = STEPS.length;
const FADE_DURATION_MS = 240;

function ProgressDots({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden>
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
            i < current ? "bg-primary" : "bg-muted/25"
          }`}
        />
      ))}
    </div>
  );
}

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-surface border border-border rounded-md px-8 py-10 md:px-12 md:py-14">
      {children}
    </div>
  );
}

function PrimaryButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
    >
      {children}
    </button>
  );
}

function WelcomeCard({
  onBegin,
  pending,
}: {
  onBegin: () => void;
  pending: boolean;
}) {
  return (
    <CardShell>
      <p className="font-mono text-[12px] text-muted uppercase tracking-[0.08em]">
        Tour
      </p>
      <h2 className="mt-4 font-heading font-semibold text-text text-[34px] md:text-[44px] leading-[1.12] tracking-tight">
        Welcome to Rahat.
      </h2>
      <p className="mt-5 text-muted text-[17px] md:text-[19px] leading-[1.55]">
        A calm workspace for marks, attendance, and reports — built so you can
        stop fighting Excel and clipboards. Here&rsquo;s a 60-second tour.
      </p>
      <div className="mt-10">
        <PrimaryButton onClick={onBegin} disabled={pending}>
          Begin tour
        </PrimaryButton>
      </div>
    </CardShell>
  );
}

function StepCardContent({
  step,
  onContinue,
  pending,
}: {
  step: StepContent;
  onContinue: () => void;
  pending: boolean;
}) {
  const isLast = step.index === TOTAL_STEPS;
  return (
    <CardShell>
      <p className="font-mono text-[12px] text-muted uppercase tracking-[0.08em]">
        Step {step.index} of {TOTAL_STEPS}
      </p>
      <h2 className="mt-4 font-heading font-semibold text-text text-[28px] md:text-[34px] leading-[1.2] tracking-tight">
        {step.heading}
      </h2>
      <p className="mt-4 text-muted text-[16px] md:text-[18px] leading-[1.55]">
        {step.body}
      </p>
      <div className="mt-8">
        <PrimaryButton onClick={onContinue} disabled={pending}>
          {isLast ? "Almost done" : "Got it"}
        </PrimaryButton>
      </div>
    </CardShell>
  );
}

function DoneCard({
  onFinish,
  pending,
}: {
  onFinish: () => void;
  pending: boolean;
}) {
  return (
    <CardShell>
      <p className="font-mono text-[12px] text-muted uppercase tracking-[0.08em]">
        All set
      </p>
      <h2 className="mt-4 font-heading font-semibold text-text text-[34px] md:text-[44px] leading-[1.12] tracking-tight">
        You&rsquo;re ready.
      </h2>
      <p className="mt-5 text-muted text-[17px] md:text-[19px] leading-[1.55]">
        Your dashboard is empty until you add your first class. Take your time —
        Rahat will be here whenever you need it.
      </p>
      <div className="mt-10">
        <PrimaryButton onClick={onFinish} disabled={pending}>
          {pending ? "One moment…" : "Go to dashboard"}
        </PrimaryButton>
      </div>
    </CardShell>
  );
}

function ControlsBar({
  current,
  showDots,
  showBack,
  onBack,
  onSkip,
  pending,
}: {
  current: number;
  showDots: boolean;
  showBack: boolean;
  onBack: () => void;
  onSkip: () => void;
  pending: boolean;
}) {
  return (
    <div className="mt-6 flex items-center justify-between gap-4 min-h-[24px]">
      <div>
        {showDots && <ProgressDots current={current} total={TOTAL_STEPS} />}
      </div>
      <div className="flex items-center gap-5 text-[13px]">
        {showBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={pending}
            className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors disabled:cursor-not-allowed cursor-pointer"
          >
            ← Back
          </button>
        )}
        <button
          type="button"
          onClick={onSkip}
          disabled={pending}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors disabled:cursor-not-allowed cursor-pointer"
        >
          Skip tour
        </button>
      </div>
    </div>
  );
}

export default function OnboardingTour() {
  // 0 = welcome, 1..TOTAL_STEPS = steps, TOTAL_STEPS+1 = done.
  const [pos, setPos] = useState(0);
  const [visible, setVisible] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const goTo = (next: number) => {
    if (!visible || pending || next === pos) return;
    setVisible(false);
    setTimeout(() => {
      setPos(next);
      setVisible(true);
    }, FADE_DURATION_MS);
  };

  const advance = () => goTo(Math.min(pos + 1, TOTAL_STEPS + 1));
  const back = () => goTo(Math.max(pos - 1, 0));

  // Persist completion to staff.onboarded_at, then re-fetch the dashboard.
  // Refresh re-runs the server component; tour disappears once onboarded_at
  // is set. On error, surface a calm message and let the teacher retry.
  const finish = () => {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await completeOnboarding();
      if (result.ok) {
        router.refresh();
        return;
      }
      setError(result.error);
    });
  };

  const isWelcome = pos === 0;
  const isDone = pos === TOTAL_STEPS + 1;
  const isStep = !isWelcome && !isDone;

  return (
    <div className="min-h-[calc(100vh-64px)] flex items-center justify-center px-6 py-12 md:py-16">
      <div
        className={`max-w-[640px] w-full ease-out ${
          visible ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        style={{
          transitionProperty: "opacity",
          transitionDuration: `${FADE_DURATION_MS}ms`,
        }}
      >
        {isWelcome && <WelcomeCard onBegin={advance} pending={pending} />}
        {isStep && (
          <StepCardContent
            step={STEPS[pos - 1]}
            onContinue={advance}
            pending={pending}
          />
        )}
        {isDone && <DoneCard onFinish={finish} pending={pending} />}

        {!isDone && (
          <ControlsBar
            current={isStep ? pos : 0}
            showDots={isStep}
            showBack={isStep && pos > 1}
            onBack={back}
            onSkip={finish}
            pending={pending}
          />
        )}

        {error && (
          <p
            role="alert"
            aria-live="polite"
            className="mt-4 text-[14px] text-primary"
          >
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
