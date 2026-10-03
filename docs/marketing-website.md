---
purpose: The design and operation of Rahat's public website
read_when: Changing a public page under app/(marketing), the waitlist or the Trust page
kind: living
verified: 2026-10-03 at 6a9150e
---
# The public Rahat website

The founder approved the paper-and-chalk design for publication on 27 September 2026. Public pages live under `app/(marketing)/`; `MarketingSite` owns the shared header, footer, waitlist dialog and display preferences. The four main pages are `/`, `/meet-rahat`, `/our-journey` and `/trust`; each ends by leading to the next, and Our Journey ends with "Trust & data →" (the owner, 3 October 2026). Privacy and Terms remain footer pages. The old example URL redirects to Meet Rahat.

`components/marketing/marketing.css` is scoped to `.marketing-site`. The school application retains its own styles, sign-in and data workflows. Marketing routes are exact public exceptions in `lib/supabase/middleware.ts`; paths that only resemble them remain protected. New school slugs must not collide with public routes (the broader reservation workflow remains issue #32).

## Display and interaction

- The website uses the approved wine/cream colours, Kalam headings, Geist text and Newsreader wordmark. Desktop widths of 1440 and 2000 come first; 360 pixels must remain usable without overflow.
- On first visit the canvas follows `prefers-color-scheme`. The header toggle remembers an explicit light/dark choice in `localStorage` under `rahat-website-theme`. Display options can restore device mode; device changes then apply automatically. The pre-paint script and client use the same resolution rules, tested together. The html theme attribute only affects scoped marketing styles.
- Motion and the larger pointer remain optional in Display options. Scenery pauses offscreen, in background tabs and with reduced motion. Every route change cleans up observers, drawing handlers and animation frames. The text remains readable without JavaScript.
- Capability tabs reserve the tallest panel's natural height. Selection does not change the font weight or move the section below. Keyboard arrows, Home and End move between tabs; inactive panels are hidden and inert.
- Join Waitlist opens a native dialog over the current page, centred on the screen: the site's dialogs set `margin:auto` themselves, because Tailwind's base styles reset every element's margin to 0 and pinned them to the top left (#227). Role options and contact validation use `lib/waitlist.ts` and `lib/contact.ts`. The existing `/api/waitlist` handler remains the persistence boundary. Success is shown only after its successful reply, including duplicate signups. Confirmation copy states development status and does not promise free migration or lossless switching.

## Copy decisions

The public site describes school outcomes, not the internal execution architecture. The intended operating-system experience and unbuilt capabilities are explicitly labelled as development/planned work. The standalone model-related wording is attested beside its copy; current remark drafting and document processing already use models. No certification, audit, region or blanket zero-retention claim is made.

The Trust page states the founder's no-sale/no-model-training commitments and private records, with a short explanation of necessary service-provider processing. Its provider list (`components/marketing/TrustContent.tsx`) names Supabase, Anthropic, OpenAI, Vercel, Supermemory and Resend, without describing each one's role or implying that every one is already integrated. The owner decided on 1 October 2026 that Google Cloud comes off the list when Google leaves form reading, and Resend, which sends every sign-in and welcome email, goes on; that happened on 2 October 2026, when the paperwork pipeline, Rahat's only use of Google Cloud, was parked (#210). The pre-pilot follow-up remains #135.

TaskOrbit Technologies Private Limited is identified in the footer. The main page copy remains about Rahat. There is no Hindi wordmark on these pages. The homepage has no lesson popup or visible pause controls; Display options contains the shared motion control.

Homepage statistics intentionally use one historical reference year, UDISE+ 2024–25: 24.69 crore enrolments, 1.01 crore teachers and 7.19 lakh non-teaching staff, approximately 1:14. The source dialog names the year and links the official report. Do not silently replace these with figures from another year. The founder's small survey is confined to Our Journey and identified as 26 responses.

## Artwork provenance

Images were generated in Higgsfield using the approved school illustration (`ad9a2af5-3fda-476f-9b0b-e70c85e2979c`) as the style reference. The page canvas is transparent artwork, not a framed image attachment. SVG coordinates intentionally align movement to the drawn objects; resizing must keep the same aspect ratio.

| Production asset | Source |
| --- | --- |
| `public/marketing/home.webp` | Founder-approved corrected homepage drawing, with separate left/right foliage layers |
| `public/marketing/meet.webp` | Courtyard, job `e6c59695-65d2-4e1e-823e-890b700dc257` |
| `public/marketing/journey.webp` | Evening home, job `edb79e4a-6bb8-4779-895b-73f0378c9cec` |
| `public/marketing/trust.webp` | Records and ribbon, job `67213c0a-7456-463a-8732-948a83c49def` |

The original artwork, prompts and design iterations are in the ZIP handed to the owner. Only current, optimized assets belong in the repository. The previous production source and public render were archived from commit `61ae4cf13b8d5e0b901bbf19306ac63af8e7a856`. The ZIP was created outside this repository; it is not a tracked artifact. Historical Git commits are retained as normal GitHub Flow history, not rewritten.

## Website asset sources

The original logo is `brand/Rahat_final_logo.png`. `scripts/build-favicons.js` builds the favicon set in `public/` from the source in `scripts/og-source/`, which also holds its previews; `scripts/compare-favicons.js` draws the candidate favicon lettering side by side, into the same folder. Both are run by hand only: no install, development, test or build command runs them. The link preview's picture is `public/marketing/social.jpg`; no script builds it (the old `scripts/build-og-image.js`, whose source was never in the repository, was removed, #189).

## Release checks

Run the repository's typecheck, lint, unit tests, migration checksum check and production build. Verify the local production server at port 3000: all six routes, menu, source dialog, waitlist validation/save/duplicate, stable tabs, drawing, theme override/device fallback, reduced motion and a school sign-in page. Preview is build/public-page evidence only; production supplies its backend settings. Merge only on both required CI checks, then verify `app.userahat.com`.
