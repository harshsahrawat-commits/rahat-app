import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "Terms — Rahat",
  description:
    "Our full terms of service are coming soon. Rahat is in private development.",
};

export default function TermsPage() {
  return (
    <>
      <Header />
      <main id="main" className="px-6 md:px-10 py-20 md:py-28">
        <article className="max-w-[640px] mx-auto">
          <h1 className="font-heading font-semibold text-[36px] md:text-[44px] leading-[1.15] tracking-tight text-text">
            Terms
          </h1>
          <p className="mt-8 text-text text-[17px] md:text-[18px] leading-[1.7]">
            Our full terms of service are coming soon. Rahat is in private
            development. By joining the waitlist, you're letting us reach out
            when the product is ready for you — nothing more. Your details are
            stored securely under the Digital Personal Data Protection Act
            2023, and will never be shared. Questions? Reach out to{" "}
            <a
              href="mailto:harsh@userahat.com"
              className="text-primary-hover underline underline-offset-4 hover:no-underline"
            >
              harsh@userahat.com
            </a>
            .
          </p>
          <p className="mt-10">
            <Link
              href="/"
              className="text-primary-hover text-[16px] hover:underline underline-offset-4"
            >
              Back to home →
            </Link>
          </p>
        </article>
      </main>
      <Footer />
    </>
  );
}
