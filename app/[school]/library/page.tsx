import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { studentsCopy } from "@/app/[school]/students/copy";
import { giveBook, markBookFound, markBookLost, payLateFee, renewBook, returnBook, waiveLateFee } from "@/app/actions/library";
import { SaveForm } from "@/components/app/SaveForm";
import Button from "@/components/ui/Button";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import {
  COPIES_SHOWN,
  copiesToGive,
  findBorrowers,
  findCopies,
  libraryForPage,
  readCopy,
  readFoundCharge,
  readLateFee,
  readLoans,
  readLostFee,
  readMrps,
  readPerson,
  readSavedLoan,
  readSettledFee,
  sameTitleAsked,
  whoAt,
  whoOf,
  type Borrower,
  type Copy,
  type Loan,
} from "@/lib/library/reads";
import type { OwedFee } from "@/lib/library/child-books";
import { atLimit, needsAllow } from "@/lib/library/may-give";
import { LIBRARY_WORDS as W, libraryDone, libraryError } from "@/lib/library/words";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { BookSteps } from "./BookSteps";
import { GiveDays } from "./GiveDays";

// Library (docs/library.md, part 2): Mrs Joshi (Librarian) looks a child up
// first and sees the books they have, how many were ever late and the late fees
// they owe (part 3), each waived with a reason or marked paid here, then gives
// them a book by its number or its title, with the day it is wanted back (the
// owner, 22 December 2026). A child with a book out and a late fee to pay gets
// another only after Give was refused and Allow is pressed (part 6). The family
// of a child who loses a book pays its MRP, asked for as Lost is pressed (part
// 7). The same Find box finds a book and who has it, and beside it are the
// books that are out, the late ones first. What is open lives
// in the address (?find=, ?person=, ?copy=, ?list=), so Back shows the same
// thing. Only for whoever keeps the library, and the admin (libraryForPage());
// the rest find it not there.
export const metadata: Metadata = { title: `${W.title} — Rahat` };

const LINK = "text-primary underline-offset-4 hover:text-primary-hover hover:underline";
const CHIP = "inline-flex min-h-[44px] items-center rounded-md border px-4 py-2 text-[16px] tabular-nums";
const CARD = "mt-6 rounded-xl border border-border bg-surface px-6 py-5";
const OPENER = "inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** What a save hands back to the page, so the person and the list stay open. */
type Keep = { person?: string; list: string };
function Kept({ person, list }: Keep) {
  return (
    <>
      {person ? <input type="hidden" name="person" value={person} /> : null}
      <input type="hidden" name="list" value={list} />
    </>
  );
}

function ReturnButton({ school, loan, keep }: { school: string; loan: Loan; keep: Keep }) {
  return (
    <SaveForm action={returnBook.bind(null, school)}>
      <input type="hidden" name="loan" value={loan.id} />
      <Kept {...keep} />
      <Button type="submit" variant="secondary" aria-label={W.returnFrom(loan.title, loan.name)}>
        {W.return}
      </Button>
    </SaveForm>
  );
}

/** Mark lost, with the MRP the family of a child then pays; a member of staff pays none, so none is asked. */
function LostForm({ school, loan, keep, mrp }: { school: string; loan: Loan; keep: Keep; mrp: number | undefined }) {
  return (
    <SaveForm action={markBookLost.bind(null, school)} className="flex max-w-[24rem] flex-col items-start gap-3">
      <input type="hidden" name="copy" value={loan.copyId} />
      <input type="hidden" name="loan" value={loan.id} />
      <Kept {...keep} />
      <p className="text-[15px] leading-[1.5] text-muted">{W.lostNote}</p>
      {loan.isStaff ? null : <TextField id={`mrp-${loan.id}`} name="mrp" label={W.mrp} hint={W.mrpHint} defaultValue={mrp ?? ""} inputMode="decimal" autoComplete="off" maxLength={12} required width={WIDTH.date} />}
      <Button type="submit" variant="secondary" aria-label={W.lostOf(loan.title)}>
        {W.markLost}
      </Button>
    </SaveForm>
  );
}

/** The day a book is due, with how late it is. */
function DueDay({ loan }: { loan: Loan }) {
  return (
    <>
      <span className="tabular-nums">{formatDate(loan.dueOn)}</span>
      {loan.daysLate > 0 ? <span className="block text-[15px] font-medium text-error">{W.late(loan.daysLate)}</span> : null}
      {loan.leavesOn ? <span className="block text-[15px] text-muted">{W.leaves(loan.leavesOn)}</span> : null}
    </>
  );
}

/** One book on the person's card: Return in one press; a new day, an earlier return or a lost book one step further. */
function PersonBook({ school, loan, keep, today, days, feeSoFar, allowedBy, mrp, href }: { school: string; loan: Loan; keep: Keep; today: string; days: number | null; feeSoFar: number | undefined; allowedBy: string | undefined; mrp: number | undefined; href: string }) {
  const next = days === null ? "" : addDays(today, days);
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <a href={href} className={`text-[17px] ${LINK}`}>
            {loan.title}
          </a>
          <span className="block text-[15px] tabular-nums text-muted">
            {[loan.number ?? W.noNumber, `${W.given} ${formatDate(loan.givenOn)}`, loan.renewals > 0 ? W.renewed(loan.renewals) : null, allowedBy ? W.allowedBy(allowedBy) : null].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="text-[16px] text-text">
          <span className="text-muted">{W.due}</span> <DueDay loan={loan} />
          {feeSoFar ? <span className="block text-[15px] text-error">{W.soFar(feeSoFar)}</span> : null}
        </div>
      </div>
      <BookSteps
        steps={[
          {
            word: W.renew,
            label: W.renewFor(loan.title, loan.name),
            step: (
              <SaveForm action={renewBook.bind(null, school)} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="loan" value={loan.id} />
                <Kept {...keep} />
                <TextField id={`renew-${loan.id}`} name="due" type="date" label={W.dueOn} defaultValue={next > loan.dueOn ? next : ""} min={today} required width={WIDTH.date} />
                <Button type="submit">{W.renew}</Button>
              </SaveForm>
            ),
          },
          {
            word: W.other,
            label: W.otherFor(loan.title),
            step: (
              <div className="grid items-start gap-x-6 gap-y-5 sm:grid-cols-2">
                <SaveForm action={returnBook.bind(null, school)} className="flex flex-col items-start gap-3">
                  <input type="hidden" name="loan" value={loan.id} />
                  <Kept {...keep} />
                  <TextField id={`back-${loan.id}`} name="on" type="date" label={W.returnedOn} hint={W.returnedOnHint} min={loan.givenOn} max={today} required width={WIDTH.date} />
                  <Button type="submit" variant="secondary" aria-label={W.returnFrom(loan.title, loan.name)}>
                    {W.return}
                  </Button>
                </SaveForm>
                <LostForm school={school} loan={loan} keep={keep} mrp={mrp} />
              </div>
            ),
          },
        ]}
      >
        <ReturnButton school={school} loan={loan} keep={keep} />
      </BookSteps>
    </li>
  );
}

/** One late fee, or lost book, a child still owes: waived with a reason, or taken by the library where it is not on the child's fees: the school's fees are not in Rahat, or it is left from a past session or one with no fee plan. */
function OwedLateFee({ school, fee, keep }: { school: string; fee: OwedFee; keep: Keep }) {
  const hidden = (
    <>
      <input type="hidden" name="fee" value={fee.id} />
      <Kept {...keep} />
    </>
  );
  const waive = {
    word: W.waive,
    label: W.waiveFor(fee.title, fee.kind),
    step: (
      <SaveForm action={waiveLateFee.bind(null, school)} className="flex flex-wrap items-end gap-3">
        {hidden}
        <TextField id={`reason-${fee.id}`} name="reason" label={W.reason} hint={W.reasonHint} autoComplete="off" maxLength={200} required width={WIDTH.wide} frameClassName="min-w-0 flex-1" />
        <Button type="submit">{W.waive}</Button>
      </SaveForm>
    ),
  };
  const paid = {
    word: W.paid,
    label: W.paidFor(fee.title, fee.kind),
    step: (
      <SaveForm action={payLateFee.bind(null, school)} className="flex flex-wrap items-center gap-4">
        {hidden}
        <p className="text-[16px] text-text">{W.paidNote(fee.owed)}</p>
        <Button type="submit">{W.markPaid}</Button>
      </SaveForm>
    ),
  };
  const steps = [...(fee.inFees || fee.waiting ? [] : [paid]), ...(!fee.waiting && fee.owed === fee.amount ? [waive] : [])];
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <span className="text-[17px] text-text">{fee.title}</span>
          <span className="block text-[15px] text-muted">{fee.days === null ? W.lostOn(fee.until) : W.feeDays(fee.days, fee.until)}</span>
        </div>
        <div className="text-[16px] tabular-nums text-text">
          <span className="font-medium">{W.feeOwed(fee.owed, fee.amount)}</span>
          {fee.waiting || fee.inFees ? <span className="block text-[15px] text-muted">{fee.waiting ? W.feeWaiting : W.feeInFees}</span> : null}
        </div>
      </div>
      {steps.length > 0 ? <BookSteps steps={steps} /> : null}
    </li>
  );
}

const standingWords = (c: Copy) => (c.standing === "shelf" && c.referenceOnly ? W.standing.reference : W.standing[c.standing]);

export default async function LibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { school } = await params;
  const actor = await libraryForPage(school);
  if (!actor) notFound();
  const query = await searchParams;
  const ask = (name: string, most = 200) => first(query[name]).slice(0, most);
  const today = todayInIndia();
  const list = ask("list") === "all" ? "all" : "late";
  const find = ask("find").trim();
  let who = whoOf(ask("person"));
  let copyId = !who && isUuid(ask("copy")) ? ask("copy").toLowerCase() : null;
  const doneWord = libraryDone(ask("done"));
  const doneLoan = isUuid(ask("loan")) ? ask("loan").toLowerCase() : null;

  const [settings, loans, people, books, lateFee] = await Promise.all([
    readSchoolSettings(actor.supabase, actor.schoolId),
    readLoans(actor),
    find && !who && !copyId ? findBorrowers(actor, find, today) : null,
    find && !who && !copyId ? findCopies(actor, find) : null,
    readLateFee(actor),
  ]);
  const place = studentsCopy(termsFor(settings)).place;
  // One person or one book found opens by itself, so a scanned number needs no second press.
  if (people && books && people.people.length + books.copies.length === 1 && !people.more && !books.more) {
    if (people.people[0]) who = { kind: people.people[0].kind, id: people.people[0].id };
    else copyId = books.copies[0]!.id;
  }
  const looking = people !== null && !who && !copyId;

  // The book and the day a save names are read again here, never taken from the address.
  const [person, copy, savedLoan, savedCopy, lostFee, foundFee, settledFee] = await Promise.all([
    who ? readPerson(actor, who, today) : null,
    copyId ? readCopy(actor, copyId) : null,
    doneWord && doneLoan ? readSavedLoan(actor, doneLoan) : null,
    (doneWord === "lost" || doneWord === "found") && copyId === null && isUuid(ask("copy")) ? readCopy(actor, ask("copy").toLowerCase()) : null,
    doneWord === "lost" && isUuid(ask("copy")) ? readLostFee(actor, ask("copy").toLowerCase(), today) : null,
    doneWord === "found" && isUuid(ask("copy")) ? readFoundCharge(actor, ask("copy").toLowerCase(), today) : null,
    (doneWord === "waived" || doneWord === "paid") && isUuid(ask("fee")) ? readSettledFee(actor, ask("fee").toLowerCase()) : null,
  ]);
  // The MRP that Mark lost proposes, for the children's books among those whose Lost can be opened here.
  const mrps = await readMrps(actor, loans.filter((l) => !l.isStaff && (person ? whoAt(l.who) === whoAt(person.who) : l.copyId === copy?.id)).map((l) => l.copyId));
  const error = libraryError(ask("error"));
  const openLoan = doneLoan ? loans.find((l) => l.id === doneLoan) : undefined;
  const markedCopy = savedCopy ?? copy;
  let done: string | null = null;
  if (!error && doneWord === "given" && openLoan) done = W.done.given(openLoan.title, openLoan.name, openLoan.dueOn);
  else if (!error && doneWord === "renewed" && openLoan) done = W.done.renewed(openLoan.title, openLoan.dueOn);
  else if (!error && doneWord === "returned" && savedLoan && !openLoan) done = W.done.returned(savedLoan.title, savedLoan.daysLate, savedLoan.lateFee);
  else if (!error && doneWord === "lost" && markedCopy?.standing === "lost") done = W.done.lost(markedCopy.title, lostFee?.lateFee ?? null, lostFee?.mrp ?? null);
  else if (!error && doneWord === "found" && markedCopy?.standing === "shelf") done = W.done.found(markedCopy.title, foundFee);
  else if (!error && settledFee?.settled && settledFee.settled === doneWord) done = W.done[settledFee.settled](settledFee.title, settledFee.kind);

  const typed = { number: ask("number", 60), title: ask("title"), author: ask("author") };
  const givenDays = { due: isDay(ask("due")) ? ask("due") : "", on: isDay(ask("on")) && ask("on") <= today ? ask("on") : "" };
  // The copy picked from the list, read again: the book Allow names is the one it gives.
  const refusedCopy = person && ask("error") === "late_fee" && isUuid(ask("copy")) ? await readCopy(actor, ask("copy").toLowerCase()) : null;
  const sameTitle = person && ask("error") === "which" ? await copiesToGive(actor, typed.title) : { copies: [], more: false };
  const which = sameTitleAsked(sameTitle.copies, typed.author);

  const late = loans.filter((l) => l.daysLate > 0);
  const shown = list === "all" ? loans : late;

  // What is open, kept when only the list beside it changes.
  const open: Record<string, string> = person ? { person: whoAt(person.who) } : copy ? { copy: copy.id } : find ? { find } : {};
  const at = (next: Record<string, string>) => `/${school}/library?${new URLSearchParams(next)}`;
  const to = (next: Record<string, string>) => at({ ...next, ...(list === "all" ? { list } : {}) });
  const under = (b: Borrower) => (b.kind === "child" ? [place(b.place), b.admissionNo].filter(Boolean).join(" · ") : (b.post ?? W.staff));

  function personCard(): ReactNode {
    if (!person) return null;
    const theirs = loans.filter((l) => whoAt(l.who) === whoAt(person.who));
    const keep: Keep = { person: whoAt(person.who), list };
    const name = person.borrower?.name ?? theirs[0]?.name ?? W.unlisted;
    const lateNow = theirs.filter((l) => l.daysLate > 0).length;
    const owes = person.lateFees.reduce((paise, f) => paise + Math.round(f.owed * 100), 0) / 100;
    const onlyLate = person.lateFees.every((f) => f.kind === "late");
    const full = atLimit(theirs.length, person.limit);
    const word = needsAllow(theirs.length, person.feeSoFar.size, person.lateFees);
    const refused = word && ask("error") === "late_fee";
    const book = refusedCopy?.title || typed.title || typed.number;
    return (
      <section aria-label={name} className={CARD}>
        <h2 className="text-[22px] font-semibold leading-snug text-text">{name}</h2>
        {person.borrower ? <p className="mt-0.5 text-[16px] text-muted">{under(person.borrower)}</p> : null}
        <p className="mt-3 text-[17px] text-text">
          {W.has(theirs.length, person.limit)}
          <span className="text-muted"> · </span>
          <span className={lateNow + person.timesLate > 0 ? "font-medium text-error" : "text-muted"}>{W.lateBooks(lateNow, person.timesLate)}</span>
          {owes > 0 ? (
            <>
              <span className="text-muted"> · </span>
              <span className="font-medium text-error">{W.owes(owes, onlyLate)}</span>
            </>
          ) : null}
        </p>
        {theirs.length > 0 ? (
          <ul aria-label={W.booksOf(name)} className="mt-3 divide-y divide-border border-t border-border">
            {theirs.map((l) => (
              <PersonBook key={l.id} school={school} loan={l} keep={keep} today={today} days={person.days} feeSoFar={person.feeSoFar.get(l.id)} allowedBy={person.allowedBy.get(l.id)} mrp={mrps.get(l.copyId)} href={to({ copy: l.copyId })} />
            ))}
          </ul>
        ) : null}
        {person.lateFees.length > 0 ? (
          <div className="mt-2 border-t border-border pt-4">
            <h3 id="late-fees" className="text-[18px] font-semibold text-text">
              {onlyLate ? W.lateFees : W.toPay}
            </h3>
            <ul aria-labelledby="late-fees" className="mt-1 divide-y divide-border">
              {person.lateFees.map((f) => (
                <OwedLateFee key={f.id} school={school} fee={f} keep={keep} />
              ))}
            </ul>
          </div>
        ) : null}
        {refused && book && person.atSchool && !full ? (
          // A form of its own with nothing to type, so Enter after a scanned number never allows anything.
          <SaveForm action={giveBook.bind(null, school)} className="mt-4 flex flex-wrap items-center gap-4 border-t border-border pt-5">
            <Kept {...keep} />
            {Object.entries({ ...typed, due: givenDays.due, on: givenDays.on, copy: refusedCopy?.id ?? "", fresh: ask("fresh") === "1" ? "1" : "" }).map(([name, value]) =>
              value ? <input key={name} type="hidden" name={name} value={value} /> : null,
            )}
            <input type="hidden" name="allow" value="1" />
            <p className="text-[16px] text-text">{W.allowNote(book)}</p>
            <Button type="submit" aria-label={W.allowFor(book, name)}>
              {W.allow}
            </Button>
          </SaveForm>
        ) : null}
        {!person.atSchool || full ? (
          <p className="mt-4 border-t border-border pt-4 text-[16px] text-text">{!person.atSchool ? W.notHere : person.limit === 0 ? W.noneAllowed : W.full}</p>
        ) : (
          <SaveForm action={giveBook.bind(null, school)} className="mt-4 border-t border-border pt-5">
            <Kept {...keep} />
            <h3 className="text-[18px] font-semibold text-text">{W.giveTitle}</h3>
            {word && !refused ? <p className="mt-1 text-[16px] text-text">{W.needsWord}</p> : null}
            <div className="mt-4 grid items-end gap-x-6 gap-y-5 sm:grid-cols-2">
              <TextField id="number" name="number" label={W.number} hint={W.numberHint} defaultValue={typed.number} autoFocus={done === null} autoComplete="off" maxLength={30} frameClassName="sm:col-span-2" />
              <TextField id="title" name="title" label={W.bookTitle} hint={W.bookTitleHint} defaultValue={typed.title} autoComplete="off" maxLength={200} />
              <TextField id="author" name="author" label={W.author} defaultValue={typed.author} autoComplete="off" maxLength={200} />
              <GiveDays today={today} days={person.days} due={givenDays.due} on={givenDays.on} />
            </div>
            {lateFee && person.who.kind === "child" ? <p className="mt-4 text-[15px] text-muted">{W.feeIfLate(lateFee)}</p> : null}
            <Button type="submit" className="mt-5">
              {W.give}
            </Button>
            {which.length > 0 ? (
              <div className="mt-6 border-t border-border pt-4">
                <p id="which" className="text-[17px] font-medium text-text">
                  {W.which}
                </p>
                <ul aria-labelledby="which" className="mt-2 divide-y divide-border">
                  {which.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-4 py-2.5">
                      <span className="min-w-0">
                        <span className="block text-[17px] tabular-nums text-text">{c.number ?? W.noNumber}</span>
                        <span className="block text-[15px] text-muted">{[c.title, c.author, c.shelf ? W.shelf(c.shelf) : null].filter(Boolean).join(" · ")}</span>
                      </span>
                      <Button type="submit" variant="secondary" name="copy" value={c.id} aria-label={W.giveCopy(c.number, c.title)}>
                        {W.give}
                      </Button>
                    </li>
                  ))}
                  {sameTitle.more ? <li className="py-2.5 text-[15px] text-muted">{W.whichMore(which.length)}</li> : null}
                  <li className="flex items-center justify-between gap-4 py-2.5">
                    <span className="text-[17px] text-text">{W.newCopyNote}</span>
                    <Button type="submit" variant="secondary" name="fresh" value="1">
                      {W.newCopy}
                    </Button>
                  </li>
                </ul>
              </div>
            ) : null}
          </SaveForm>
        )}
      </section>
    );
  }

  function copyCard(): ReactNode {
    if (!copy) return null;
    const loan = loans.find((l) => l.copyId === copy.id);
    return (
      <section aria-label={copy.title} className={CARD}>
        <h2 className="text-[22px] font-semibold leading-snug text-text">{copy.title}</h2>
        <p className="mt-0.5 text-[16px] text-muted">
          {[copy.author, copy.number ? `${W.number} ${copy.number}` : W.noNumber, copy.shelf ? W.shelf(copy.shelf) : null].filter(Boolean).join(" · ")}
        </p>
        {loan ? (
          <>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[17px]">
              <dt className="text-muted">{W.with}</dt>
              <dd className="text-text">
                <a href={to({ person: whoAt(loan.who) })} className={`font-medium ${LINK}`}>
                  {loan.name}
                </a>{" "}
                <span className="text-muted">{loan.isStaff ? W.staff : loan.section}</span>
              </dd>
              <dt className="text-muted">{W.given}</dt>
              <dd className="tabular-nums text-text">{formatDate(loan.givenOn)}</dd>
              <dt className="text-muted">{W.due}</dt>
              <dd className="text-text">
                <DueDay loan={loan} />
              </dd>
            </dl>
            <div className="mt-5 flex flex-wrap items-start gap-2">
              <ReturnButton school={school} loan={loan} keep={{ list }} />
              <details>
                <summary aria-label={W.lostOf(copy.title)} className={OPENER}>
                  {W.lost}
                </summary>
                <div className="mt-3">
                  <LostForm school={school} loan={loan} keep={{ list }} mrp={mrps.get(loan.copyId)} />
                </div>
              </details>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 text-[17px] text-text">{standingWords(copy)}</p>
            {copy.standing === "shelf" && !copy.referenceOnly ? <p className="mt-1 text-[16px] text-muted">{W.onShelfHint}</p> : null}
            {copy.standing === "lost" ? (
              <SaveForm action={markBookFound.bind(null, school)} className="mt-4">
                <input type="hidden" name="copy" value={copy.id} />
                <Kept list={list} />
                <Button type="submit" variant="secondary">
                  {W.found}
                </Button>
              </SaveForm>
            ) : null}
          </>
        )}
      </section>
    );
  }

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {W.back}
        </a>
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{W.title}</h1>
        <nav aria-label={W.title} className="flex gap-6 text-[17px]">
          <a href={`/${school}/library/books`} className={LINK}>
            {W.books}
          </a>
          <a href={`/${school}/library/rules`} className={LINK}>
            {W.rules}
          </a>
        </nav>
      </div>
      {error ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {error}
        </p>
      ) : done ? (
        <p role="status" className="mt-4 text-[16px] text-text">
          {done}
        </p>
      ) : null}

      <div className="mt-8 grid items-start gap-10 xl:grid-cols-2">
        <div>
          <form method="get" className="flex items-end gap-3">
            {list === "all" ? <input type="hidden" name="list" value="all" /> : null}
            <TextField id="find" name="find" type="search" label={W.find} hint={W.findHint} defaultValue={looking ? find : ""} autoFocus={!person || done !== null} autoComplete="off" maxLength={200} required frameClassName="min-w-0 flex-1" width="w-full" />
            <Button type="submit">{W.findButton}</Button>
          </form>

          {personCard()}
          {copyCard()}
          {looking && people && books ? (
            <>
              {people.people.length + books.copies.length === 0 ? <p className="mt-6 text-[17px] text-text">{W.notFound(find)}</p> : null}
              {people.people.length > 0 ? (
                <ul aria-label={W.people} className="mt-6 divide-y divide-border rounded-xl border border-border">
                  {people.people.map((b) => (
                    <li key={b.id} className="px-5 py-3">
                      <a href={to({ person: whoAt(b) })} className={`text-[17px] ${LINK}`}>
                        {b.name}
                      </a>
                      <span className="block text-[15px] text-muted">{under(b)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {people.more ? <p className="mt-3 text-[15px] text-muted">{W.morePeople}</p> : null}
              {books.copies.length > 0 ? (
                <ul aria-label={W.copies} className="mt-6 divide-y divide-border rounded-xl border border-border">
                  {books.copies.map((c) => {
                    const loan = loans.find((l) => l.copyId === c.id);
                    return (
                      <li key={c.id} className="px-5 py-3">
                        <a href={to({ copy: c.id })} className={`text-[17px] ${LINK}`}>
                          {c.title}
                        </a>
                        <span className="block text-[15px] text-muted">
                          {[c.number ? `${W.number} ${c.number}` : W.noNumber, c.author, loan ? `${W.with} ${loan.name}` : standingWords(c)].filter(Boolean).join(" · ")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {books.more ? <p className="mt-3 text-[15px] text-muted">{W.more(COPIES_SHOWN)}</p> : null}
            </>
          ) : null}
        </div>

        <section aria-labelledby="out">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 id="out" className="font-heading text-[22px] font-semibold leading-tight text-text">
              {W.out}
            </h2>
            <nav aria-label={W.out} className="flex gap-2">
              {(["late", "all"] as const).map((v) => (
                <a
                  key={v}
                  href={at({ ...open, ...(v === "all" ? { list: "all" } : {}) })}
                  aria-current={list === v ? "page" : undefined}
                  className={`${CHIP} ${list === v ? "border-text font-medium text-text" : "border-edge text-muted hover:border-muted hover:text-text"}`}
                >
                  {v === "late" ? W.showLate(late.length) : W.showAll(loans.length)}
                </a>
              ))}
            </nav>
          </div>
          {shown.length === 0 ? (
            <p className="mt-5 text-[17px] text-text">{list === "all" ? W.noneOut : W.noneLate}</p>
          ) : (
            <div className="mt-5 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[500px] border-collapse text-left text-[16px]">
                <thead className="bg-surface text-[15px] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {W.book}
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {W.with}
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {W.due}
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      <span className="sr-only">{W.actions}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.id} className="border-t border-border align-top">
                      <th scope="row" className="px-4 py-3 font-normal">
                        <a href={to({ copy: l.copyId })} className={LINK}>
                          {l.title}
                        </a>
                        <span className="block text-[15px] tabular-nums text-muted">{l.number ?? W.noNumber}</span>
                      </th>
                      <td className="px-4 py-3 text-text">
                        <a href={to({ person: whoAt(l.who) })} className={LINK}>
                          {l.name}
                        </a>
                        <span className="block text-[15px] text-muted">{l.isStaff ? W.staff : l.section}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-text">
                        <DueDay loan={l} />
                      </td>
                      <td className="w-px px-4 py-2">
                        <ReturnButton school={school} loan={l} keep={{ list }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
