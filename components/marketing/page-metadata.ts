// Each website page's title, description and link preview, shared by the laptop
// and phone designs of the same address so the two can never describe it differently.
import type { Metadata } from "next";
import { WEBSITE_ORIGIN } from "@/lib/site-address";

function page(path: string, title: string, description: string): Metadata {
  const url = `${WEBSITE_ORIGIN}${path === "/" ? "" : path}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, images: ["/marketing/social.jpg"] } };
}

export const WEBSITE_METADATA = {
  home: page("/", "Why Rahat — Rahat", "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist."),
  meet: page("/meet-rahat", "Meet Rahat — Rahat", "Explore the school outcomes Rahat is being built to support: academic progress, daily operations, admissions and finances."),
  journey: page("/our-journey", "Our Journey — Rahat", "The teacher’s evenings and conversations with schools that led Harsh Sahrawat to start Rahat."),
  trust: page("/trust", "Trust & data — Rahat", "Our approach to private school information, model-training restrictions and the services behind Rahat."),
  privacy: page("/privacy", "Privacy — Rahat", "How Rahat collects and uses the information you provide through its website and waitlist."),
  terms: page("/terms", "Terms — Rahat", "Information about the Rahat website, illustrations, development status and joining the waitlist."),
} satisfies Record<string, Metadata>;
