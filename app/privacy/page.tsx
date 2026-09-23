import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "Privacy policy — Rahat",
  description:
    "Rahat is built to comply with the Digital Personal Data Protection Act 2023. Our full policy is coming soon.",
};

export default function PrivacyPage() {
  return (
    <>
      <Header />
      <main id="main" className="px-6 md:px-10 py-20 md:py-28">
        <article className="max-w-[640px] mx-auto">
          <h1 className="font-heading font-semibold text-[36px] md:text-[44px] leading-[1.15] tracking-tight text-text">
            Privacy policy
          </h1>
          <p className="mt-8 text-text text-[17px] md:text-[18px] leading-[1.7]">
            Our full privacy policy is coming soon. Rahat is built to comply
            with the Digital Personal Data Protection Act 2023 from day one. If
            you've joined our waitlist, your details are stored securely and
            will never be shared. Questions? Reach out to{" "}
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
