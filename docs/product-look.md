---
purpose: How Rahat's screens look (version A, A touch of paper), where the colours and fonts live, and how light and dark are chosen
read_when: Changing colours, fonts, headings, navigation or light and dark mode on any product screen
kind: living
verified: 2026-10-03 at 6a9150e
---
# How Rahat's screens look

**Decided by the owner on 1 October 2026:** version A, "A touch of paper". The
product keeps its screens as they are and takes two things from the public
website: the paper texture under every page, and the website's handwriting,
Kalam, for headings and navigation only. Body text stays Geist; the wordmark
stays Newsreader. The three versions compared on that day (A, B "Paper and
ink", C "Paper meets light") are on the owner's style canvas; the owner chose A.
No illustrations in the product for now; the website's drawing mode and large
pointer stay on the website.

## Where it lives

- **Colours and fonts:** `app/globals.css`, in Tailwind's `@theme` (light) and
  under `:root[data-rahat-theme="dark"]` (dark). Screens use only these names
  (`bg`, `surface`, `text`, `muted`, `primary`, `primary-hover`, `on-primary`,
  `accent`, `border`), never a colour written out, so a screen is right in both
  modes without its own dark rules. Text on a `primary` button is `on-primary`:
  white in light mode, dark ink in dark mode, where the button is light pink.
- **Fonts:** `app/fonts.ts` loads every face for every route, Kalam included
  (`--font-kalam`), so the website and the product share one copy.
  `--font-heading` is Kalam: every `h1`–`h6` and every element with the
  `font-heading` class is handwritten. `--font-wordmark` is Newsreader, used
  only for the "Rahat" wordmark in the headers. Headings carry no tightened
  letter spacing (`--tracking-tight` is 0), because handwriting crowds.
- **Navigation in handwriting:** the header's links (`components/app/AppHeader.tsx`)
  and the School set-up menu (`app/[school]/admin/AdminRail.tsx`).
- **Paper:** `public/marketing/paper.webp`, tiled at 820 by 820 pixels under
  the page (`body` in `app/globals.css`); in dark mode it lies under a wash of
  the dark paper colour, as on the website.

| Name | Light | Dark |
| --- | --- | --- |
| bg (paper) | `#FBF1F1` | `#2A1518` |
| surface (a sheet on the paper) | `#F4E4E4` | `#33191E` |
| text (ink) | `#2A1518` | `#FBF1F1` |
| muted | `#6B5054` | `#D6BFC3` |
| primary | `#C44569` | `#F2B3C4` |
| primary-hover | `#B33A5A` | `#E7A0B4` |
| on-primary | `#FFFFFF` | `#2A1518` |
| accent | `#F8B500` | `#F2C46B` |
| border | `#E3C7CB` | `#6A4248` |

## Light and dark

The owner decided that the product changes between light and dark only in the
person's own settings, never with a button on every screen, and that the
choice is remembered on the device it was made on (3 October 2026), as on the
website. Until a person chooses, Rahat follows the device's own setting.

- Before a page paints, `THEME_BOOTSTRAP` (`lib/marketing/theme.ts`, run from
  `app/layout.tsx`) sets `data-rahat-theme` on the html element from the choice
  remembered on the device (`localStorage`, key `rahat-website-theme`) or, with
  none, from the device. The website and the product share the key, so a choice
  made on either applies to both on that device.
- `components/app/ThemeFollower.tsx` sets it again when a page starts (React can
  rebuild the html element's attributes, #230) and follows later changes: the
  device switching, or a choice made in another tab.
- The choice itself is made in My details, which is not built yet; until then
  the product follows the device.
