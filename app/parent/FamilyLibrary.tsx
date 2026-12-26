"use client";

import { useEffect, useState } from "react";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { formatDate } from "@/lib/dates";
import { PARENT_COPY } from "./copy";
import { fetchBooks, fetchChildren, type FamilyBooks } from "./parent-api";
import { failedHeading, libraryChildren, type ChildRow, type Loaded } from "./parent-view";

/**
 * The family's Library page (docs/library.md, part 10; the owner, 22 December
 * 2026: parents see what is out): each child whose school keeps its library
 * in Rahat, with the books they have now, the day each is due and how late it
 * is, the school's own late fee, and what is still to be paid: late fees for
 * books already back, and the MRP of a book the child lost. Nothing to press:
 * the library gives, renews and takes back, and what is owed is paid with the
 * school fees or at the library.
 */
export default function FamilyLibrary() {
  const [children, setChildren] = useState<Loaded<ChildRow[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((read) => {
      if (!live) return;
      setChildren(read.ok ? { ok: true, value: libraryChildren(read.value) } : read);
    });
    return () => {
      live = false;
    };
  }, []);

  const copy = PARENT_COPY.library;

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{copy.heading}</h1>
      <p className="mt-3 max-w-[70ch] text-[18px] leading-[1.6] text-muted">{copy.intro}</p>
      {children === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-[18px] text-muted">
          {PARENT_COPY.loading}
        </p>
      ) : !children.ok ? (
        <div className="mt-10 max-w-[720px]">
          <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{failedHeading(children)}</h2>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-3 text-[18px] leading-[1.6] text-muted">{children.error}</p>
        </div>
      ) : children.value.length === 0 ? (
        <p className="mt-10 text-[18px] text-text">{copy.off}</p>
      ) : (
        <div className={`mt-10 grid items-start gap-10 ${children.value.length > 1 ? "xl:grid-cols-2" : ""}`}>
          {children.value.map((child) => (
            <ChildBooksSection key={child.id} child={child} />
          ))}
        </div>
      )}
    </section>
  );
}

function ChildBooksSection({ child }: { child: ChildRow }) {
  const [read, setRead] = useState<Loaded<FamilyBooks | null> | null>(null);
  useEffect(() => {
    let live = true;
    void fetchBooks(child.id).then((result) => {
      if (live) setRead(result);
    });
    return () => {
      live = false;
    };
  }, [child.id]);

  const copy = PARENT_COPY.library;
  return (
    <section aria-label={child.fullName}>
      <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{child.fullName}</h2>
      {read === null ? (
        <p role="status" aria-live="polite" className="mt-3 text-[18px] text-muted">
          {PARENT_COPY.loading}
        </p>
      ) : !read.ok ? (
        <p className="mt-3 text-[18px] leading-[1.6] text-muted">{read.error}</p>
      ) : read.value === null ? (
        <p className="mt-3 text-[18px] text-text">{copy.off}</p>
      ) : (
        <>
          {read.value.books.length === 0 ? <p className="mt-3 text-[18px] text-text">{copy.none}</p> : <Books books={read.value.books} />}
          {read.value.lateFees.length > 0 ? <ToPay fees={read.value.lateFees} /> : null}
        </>
      )}
    </section>
  );
}

const LIST = "mt-5 divide-y divide-border rounded-md border border-border bg-surface";
const ROW = "flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-5 py-4";

function Books({ books }: { books: FamilyBooks["books"] }) {
  const copy = PARENT_COPY.library;
  return (
    <ul className={LIST}>
      {books.map((b) => {
        const fee = b.feeSoFar > 0 ? copy.soFar(b.feeSoFar) : b.lateFee ? copy.ifLate(b.lateFee) : null;
        return (
          <li key={b.id} className={ROW}>
            <span>
              <span className="text-[18px] font-medium text-text">{b.title}</span>
              <span className="block text-[15px] text-muted">{[b.author, b.number ? copy.copy(b.number) : null].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="text-[16px] tabular-nums text-text sm:text-right">
              {copy.due(formatDate(b.due))}
              {b.daysLate > 0 ? <span className="ml-3 font-medium text-error">{copy.late(b.daysLate)}</span> : null}
              {fee ? <span className="block text-[15px] text-muted">{fee}</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ToPay({ fees }: { fees: FamilyBooks["lateFees"] }) {
  const copy = PARENT_COPY.library;
  return (
    <>
      <h3 className="mt-8 text-[20px] font-semibold text-text">{copy.toPay}</h3>
      <ul className={LIST}>
        {fees.map((f) => (
          <li key={f.id} className={ROW}>
            <span>
              <span className="text-[18px] font-medium text-text">{f.title}</span>
              <span className="block text-[15px] text-muted">{f.days === null ? copy.lostOn(f.until) : copy.feeDays(f.days, f.until)}</span>
            </span>
            <span className="text-[16px] tabular-nums text-text sm:text-right">
              <span className="font-medium">{copy.feeOwed(f.owed, f.amount)}</span>
              <span className="block text-[15px] text-muted">{f.waiting ? copy.waiting : f.inFees ? copy.payInFees : copy.payAtLibrary}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
