"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchChildren, fetchConsent, fetchPending } from "./parent-api";
import {
  gateDecision,
  homeModel,
  type ChildGroup,
  type ChildRow,
  type GateDecision,
} from "./parent-view";
import { PARENT_COPY } from "./copy";

/**
 * The gate in front of every page under the parent's home.
 *
 * WHAT IT DECIDES is `gateDecision` in parent-view.ts, not this component: a
 * family the parent has confirmed renders; a pending confirmation, a consent
 * page still to be answered or an empty sign-in goes back to the home, so a link straight to a child's page is never
 * a way round the question the home asks first; a failed read says so here.
 *
 * It also hands the pages below it the one thing the single-child endpoints
 * cannot: the family list, with each child's class and school by name. Turning
 * a school id into a name is exactly the read a parent has no policy for, and
 * the list endpoint already carries it.
 */
type Family = { groups: ChildGroup[]; children: ChildRow[]; total: number };

const FamilyContext = createContext<Family | null>(null);

/** The confirmed family. Only ever called beneath the gate, which guarantees it. */
export function useFamily(): Family {
  const family = useContext(FamilyContext);
  if (family === null) {
    throw new Error("useFamily() was called outside the family gate.");
  }
  return family;
}

export default function FamilyGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [decision, setDecision] = useState<GateDecision | null>(null);

  const refresh = useCallback(async () => {
    const [pending, list, consent] = await Promise.all([fetchPending(), fetchChildren(), fetchConsent()]);
    setDecision(gateDecision(homeModel(pending, list, consent, list.staff)));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // A question still to be answered or an empty sign-in goes to the parent home; a member
  // of staff with no family here goes to their own home, through /app (#202).
  const leaveFor = decision?.kind === "home" ? "/parent" : decision?.kind === "staff" ? "/app" : null;
  useEffect(() => {
    if (leaveFor) router.replace(leaveFor);
  }, [leaveFor, router]);

  if (decision === null || decision.kind === "home" || decision.kind === "staff") {
    return (
      <Column>
        <p role="status" aria-live="polite" className="text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      </Column>
    );
  }

  if (decision.kind === "failed") {
    return (
      <Column>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          {PARENT_COPY.failed.heading}
        </h1>
        {/* The endpoint's own words, unrewritten. */}
        <p className="mt-4 text-muted text-[18px] leading-[1.6]">{decision.message}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover cursor-pointer min-h-[44px] px-5 text-[18px]"
        >
          {PARENT_COPY.failed.retry}
        </button>
      </Column>
    );
  }

  return (
    <FamilyContext.Provider
      value={{
        groups: decision.groups,
        children: decision.groups.flatMap((group) => group.children),
        total: decision.total,
      }}
    >
      {children}
    </FamilyContext.Provider>
  );
}

function Column({ children }: { children: React.ReactNode }) {
  return (
    <section className="px-5 sm:px-8 py-12 sm:py-16">
      <div className="max-w-[720px] mx-auto">{children}</div>
    </section>
  );
}
