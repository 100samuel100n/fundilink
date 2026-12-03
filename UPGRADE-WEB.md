# FundiLink web v2: matched to mobile

The web app already had a solid design system, a vector map and good plumbing. What it lacked was the *product depth* the mobile
app gained: smart feeds, charts, a real inbox, global search, a theme choice, and several staff tools. This upgrade closes that gap.

**No new dependencies.** `package.json` is unchanged.

## What was added

| Area | Added on web |
|---|---|
| Everywhere | **Light / dark / match-device toggle** (no flash on load); **⌘K / Ctrl+K command palette** (pages, professionals, services, your bookings); notification **bell with live count**; **account menu with mode switcher** (Customer / Professional / Business / Staff); sidebar **icons and live badges**; floating **live-journey pill**; stale-while-revalidate cache so pages open instantly; reduced-motion support |
| Customer | **Smart home** ("For you" feed, live-journey banner, offers, stat tiles, services, saved pros); bookings with **Active/Past, search and Book again**; **payments hub with refund requests**; invoices with **print / share**; notifications **grouped by day** with mark-all-read and deep links; **real inbox** (threads with last-message previews + split chat); settings with **appearance**; "Rate your jobs" hub; **promo / reward codes at checkout** (redeemed loyalty codes appear as one-click chips); searchable help centre + CMS pages (`/help/[slug]`) |
| Professional | Rebuilt dashboard (**insights, weekly income chart, quick controls**); **month calendar** with job dots and day agenda on Availability; analytics rebuilt (it was a raw key/value dump) with acceptance rate, charts and tips; **notifications page**; the **Messages page was a literal placeholder** ("Your Messages UI Code Here") and is now the real inbox |
| Business | Overview rebuilt (it was a raw key/value dump): approval banner, spend tiles, monthly spend chart |
| Staff | **Queues hub with live counts**; **Platform settings editor** (audited, reason required); "needs attention" banner on overview |
| Map | Pins are now **rating chips** (readable at a glance) with **profile-card popups**; the map follows your theme choice, not only the OS setting |

## Fixes found along the way
1. `parseRange` (new code) failed on Postgres's default `+03` timezone suffix; caught by running it against real formats, fixed.
2. The web SDK referenced an undefined `PlaceSuggestion` type and had no public-promotions call; both fixed (the SDK is now identical to the mobile copy, including a 20 s request timeout so a dead API fails fast instead of spinning).
3. `.gitignore` ignored `.env.example`; it now ignores `.env` and `.env.*` but keeps `.env.example`.

## Honest limits: please read before shipping
- **I could not run `next build` or a browser** (no network here). I verified with a TypeScript harness that type-checks all web code against the real SDK types (stubs for Next/React/MapLibre/Recharts), checked that every new CSS class and design token exists, and executed the pure logic (dates, insights, chart bucketing). **Run `npm run build` and click through the new pages in light and dark.**
- The **map was already modern** (vector tiles, 3D buildings, light/dark styles). I upgraded pins/popups and theme sync, but if it still looks dated for you in practice, check that the tile style URL loads (network/CORS) before assuming it is a styling issue.
- Some older pages use hard-coded chart colours (e.g. Recharts on the staff overview); they work in dark mode but are not re-themed.
- Not ported on purpose: haptics, biometric step-up (browsers have no equivalent; staff actions use the written-reason dialog instead), and offline writes.
- Inbox previews load lazily for the 12 most recent threads (the API has no conversation-list endpoint).
- No automated tests were added.
