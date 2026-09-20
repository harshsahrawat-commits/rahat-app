import type { Metadata } from "next";
import NotFoundView, { NotFoundHeader } from "@/components/app/NotFoundView";

export const metadata: Metadata = {
  title: "Page not found — Rahat",
};

// Shown for an address that matches no route at all, e.g. /my-school/typo.
// Almost everyone who sees it is signed in (every unknown address is private,
// so a signed-out visitor is sent to sign in first), which is why it wears the
// product's look and not the marketing header, whose links (#problem,
// #waitlist) only mean something on the home page. The label is neutral
// because a parent can land here too, and a parent has no classes.
export default function NotFound() {
  return (
    <>
      <NotFoundHeader />
      <main id="main">
        <NotFoundView actionLabel="Go to your Rahat home" />
      </main>
    </>
  );
}
