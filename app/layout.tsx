import type { Metadata, Viewport } from "next";
import { lexend, newsreader } from "./fonts";
import "./globals.css";
import { WEBSITE_ORIGIN } from "@/lib/site-address";

// One constant so the positioning is attested once, not per metadata field.
const SITE_TITLE = "Rahat — one system for the whole school";

export const metadata: Metadata = {
  // The website's address (lib/site-address.ts): link previews and search
  // engines are given userahat.com, wherever the page is served from.
  metadataBase: new URL(WEBSITE_ORIGIN),
  title: SITE_TITLE,
  description:
    "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
  applicationName: "Rahat",
  authors: [{ name: "Harsh Sahrawat" }],
  openGraph: {
    title: SITE_TITLE,
    description:
      "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
    url: WEBSITE_ORIGIN,
    siteName: "Rahat",
    images: [
      {
        url: "/marketing/social.jpg",
        width: 1200,
        height: 630,
        // The picture is the wordmark alone (scripts/build-social-image.mjs).
        alt: "Rahat",
      },
    ],
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description:
      "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
    images: ["/marketing/social.jpg"],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "/manifest.webmanifest",
  // No canonical here: each website page names its own (components/marketing/
  // page-metadata.ts), and one set here would tell search engines that every
  // other page, a school's admission form included, is a copy of the home page.
};

// Rahat is light only (the owner, 7 October 2026), so the browser's bar takes
// the paper colour whatever the device's own setting.
export const viewport: Viewport = {
  themeColor: "#FBF1F1",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Rahat",
  url: WEBSITE_ORIGIN,
  parentOrganization: { "@type": "Organization", name: "TaskOrbit Technologies Private Limited" },
  founder: {
    "@type": "Person",
    name: "Harsh Sahrawat",
  },
  description:
    "Rahat is a school operating system in development, made for Indian schools.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${lexend.variable} ${newsreader.variable}`}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd),
          }}
        />
        {/* No outside visitor counter on any page (the owner, 25 October 2026,
            #329): if Rahat ever counts visits, it does so itself, into its own
            database. */}
      </head>
      <body>
        {/* button-words-allow: the usual name of the keyboard skip link, and it needs three words to be clear */}
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
