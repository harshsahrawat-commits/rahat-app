import type { Metadata, Viewport } from "next";
import { newsreader, newsreaderItalic, geist, sourceCodePro, mukta } from "./fonts";
import "./globals.css";

// One constant so the positioning is attested once, not per metadata field.
const SITE_TITLE =
  "Rahat — the AI-native operating system Indian schools run on"; // brand-ai-allow: the same founder-approved positioning as the Hero headline (components/sections/Hero.tsx)

export const metadata: Metadata = {
  metadataBase: new URL("https://app.userahat.com"),
  title: SITE_TITLE,
  description:
    "Rahat is the one system a school runs on — every student, teacher and staff member a single connected record. Enter it once. Never enter it again. Join the waitlist for early access.",
  applicationName: "Rahat",
  authors: [{ name: "Harsh Sahrawat" }],
  openGraph: {
    title: SITE_TITLE,
    description:
      "Rahat is the one system a school runs on — every student, teacher and staff member a single connected record. Enter it once. Never enter it again. Join the waitlist for early access.",
    url: "https://app.userahat.com",
    siteName: "Rahat",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description:
      "Rahat is the one system a school runs on — every student, teacher and staff member a single connected record. Enter it once. Never enter it again. Join the waitlist for early access.",
    images: ["/og-image.jpg"],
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
  alternates: {
    canonical: "https://app.userahat.com",
  },
};

export const viewport: Viewport = {
  themeColor: "#FBF1F1",
  width: "device-width",
  initialScale: 1,
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Rahat",
  url: "https://userahat.com",
  founder: {
    "@type": "Person",
    name: "Harsh Sahrawat",
  },
  description:
    "Rahat is the teacher's workspace for everything that isn't teaching — marks, attendance, reports, portal data, and paperwork in one place, built for Indian teachers.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${newsreaderItalic.variable} ${geist.variable} ${sourceCodePro.variable} ${mukta.variable}`}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd),
          }}
        />
        {/*
          Plausible is cookieless and DPDP/GDPR-compliant by design, so no
          cookie banner is required. If you're reading this in three months
          wondering where the banner is — that's why.
        */}
        <script
          defer
          data-domain="userahat.com"
          src="https://plausible.io/js/script.js"
        />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
