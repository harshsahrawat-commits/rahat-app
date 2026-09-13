import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "Page not found — Rahat",
};

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="px-6 md:px-10 py-24 md:py-32">
        <div className="max-w-[640px] mx-auto text-center">
          <h1 className="font-heading font-semibold text-[36px] md:text-[44px] leading-[1.15] tracking-tight text-text">
            This page doesn't exist.
          </h1>
          <p className="mt-8">
            <Link
              href="/"
              className="text-primary text-[18px] hover:underline underline-offset-4"
            >
              Go home →
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
