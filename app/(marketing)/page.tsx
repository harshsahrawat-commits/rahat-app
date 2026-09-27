// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import HomeContent from "@/components/marketing/HomeContent";

export const metadata: Metadata = {
  title: "Why Rahat — Rahat",
  description: "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
  alternates: { canonical: "https://app.userahat.com" },
  openGraph: { title: "Why Rahat — Rahat", description: "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.", url: "https://app.userahat.com", images: ["/marketing/social.jpg"] },
};

export default function Page() {
  return <HomeContent />;
}
