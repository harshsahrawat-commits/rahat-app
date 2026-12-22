"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchChildren, fetchConsent, fetchGuide, fetchPending } from "./parent-api";
import { GUIDE_PATH, homeModel, opensAfterConfirming, type HomeModel } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { PAGE_GUTTER } from "@/lib/page-frame";
import ConfirmationFlow from "./ConfirmationFlow";
import ConsentPage from "./ConsentPage";
import FamilyHome from "./FamilyHome";

/**
 * The parent's home — a state machine over three endpoint calls.
 *
 * WHICH SCREEN is decided by `homeModel` in parent-view.ts, not here. This
 * component fetches, holds, and renders; it does not choose. That is what makes
 * the ordering rules testable at all in a repo whose vitest cannot import a
 * component, and the rule that matters — a pending confirmation renders alone,
 * a failed read is never an empty family — is proven there.
 *
 * A REFRESH DOES NOT BLANK THE SCREEN. The previous model stays mounted while
 * the three reads run again, because unmounting the confirmation flow between
 * siblings would reset it to stage one and ask a parent who just confirmed one
 * child whether this is really their school.
 *
 * THE CONSENT PAGE COMES AFTER THE CHILD IS CONFIRMED and before anything
 * else of the family's (the owner, 22 December 2026; docs/parents-consent.md):
 * one page for the children of one school, then the next school's. A page the
 * words or a name changed under is drawn afresh, from its top, saying so.
 *
 * THE WELCOME GUIDE OPENS BY ITSELF ONCE (docs/admissions.md, step 11): when
 * the last question is answered, the children the parent has just said yes to
 * decide, through `opensAfterConfirming`, whether the school's guide comes
 * first. The yes is given once per child, so the guide opens once; afterwards
 * it is in the side menu, as "Welcome guide".
 */
export default function ParentHome() {
  const router = useRouter();
  const [model, setModel] = useState<HomeModel | null>(null);
  // The children confirmed in this visit, until the guide has been checked for them.
  const [justConfirmed, setJustConfirmed] = useState<string[]>([]);

  // How many times in a row the consent page has changed under the parent.
  const [changed, setChanged] = useState(0);

  const refresh = useCallback(async (consentChanged = false) => {
    const [pending, children, consent] = await Promise.all([fetchPending(), fetchChildren(), fetchConsent()]);
    setModel(homeModel(pending, children, consent, children.staff));
    setChanged((n) => (consentChanged ? n + 1 : 0));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // A member of staff with no family here goes to their own home: /app sends
  // them to their school's (the owner's decision, #202).
  const isStaff = model?.kind === "staff";
  useEffect(() => {
    if (isStaff) router.replace("/app");
  }, [isStaff, router]);

  // Every question answered, and some just now: the guide first, when the
  // school has something there for those children; otherwise the family as
  // before. A failed read of the guide never stands in the way.
  const checkGuide = model?.kind === "children" && justConfirmed.length > 0;
  useEffect(() => {
    if (!checkGuide) return;
    let live = true;
    void fetchGuide().then((guide) => {
      if (!live) return;
      if (opensAfterConfirming(guide, justConfirmed)) router.replace(GUIDE_PATH);
      else setJustConfirmed([]);
    });
    return () => {
      live = false;
    };
  }, [checkGuide, justConfirmed, router]);

  if (model === null || model.kind === "staff" || checkGuide) {
    return (
      <Shell>
        <p role="status" aria-live="polite" className="text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      </Shell>
    );
  }

  if (model.kind === "failed") {
    return (
      <Shell>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          {PARENT_COPY.failed.heading}
        </h1>
        {/* The endpoint's own words, unrewritten. */}
        <p className="mt-4 text-muted text-[18px] leading-[1.6]">{model.message}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover cursor-pointer min-h-[44px] px-5 text-[18px]"
        >
          {PARENT_COPY.failed.retry}
        </button>
      </Shell>
    );
  }

  if (model.kind === "confirm") {
    return (
      <Shell>
        {/* Keyed by school: moving to the next school starts its own flow from
            stage one, while confirming a sibling leaves the current one where
            the parent left it. */}
        <ConfirmationFlow
          key={model.school.schoolId}
          school={model.school}
          onConfirmed={async (studentId) => {
            setJustConfirmed((done) => [...done, studentId]);
            await refresh();
          }}
        />
      </Shell>
    );
  }

  if (model.kind === "consent") {
    // A page to read, not a one-line question, so it uses the whole screen.
    return (
      <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
        <ConsentPage
          key={`${model.group.key}#${changed}`}
          group={model.group}
          languages={model.languages}
          changed={changed > 0}
          onAnswered={async () => {
            await refresh();
            // Home is shorter than the page just answered, so without this it opens at its own foot.
            window.scrollTo(0, 0);
          }}
          onWordsChanged={() => refresh(true)}
        />
      </section>
    );
  }

  if (model.kind === "children") {
    // A page too, so it uses the whole screen like every other family page
    // (lib/page-frame.ts).
    return (
      <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
        <FamilyHome groups={model.groups} total={model.total} closed={model.closed} />
      </section>
    );
  }

  return (
    <Shell>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {PARENT_COPY.empty.heading}
      </h1>
      <p className="mt-4 text-muted text-[18px] leading-[1.6]">
        {PARENT_COPY.empty.body}
      </p>
    </Shell>
  );
}

/**
 * The screens that ask one question or say one thing: a narrow centred column,
 * on a phone and on a monitor alike. Generous touch targets.
 */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section className="px-5 sm:px-8 py-12 sm:py-16">
      <div className="max-w-[720px] mx-auto">{children}</div>
    </section>
  );
}
