// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import MeetContent from "@/components/marketing/MeetContent";

export const metadata: Metadata = {
  title: "Meet Rahat — Rahat",
  description: "Explore the school outcomes Rahat is being built to support: academic progress, daily operations, admissions and finances.",
  alternates: { canonical: "https://app.userahat.com/meet-rahat" },
  openGraph: { title: "Meet Rahat — Rahat", description: "Explore the school outcomes Rahat is being built to support: academic progress, daily operations, admissions and finances.", url: "https://app.userahat.com/meet-rahat", images: ["/marketing/social.jpg"] },
};

export default function Page() {
  return <MeetContent />;
}
