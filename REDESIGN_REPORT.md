# RAGIZE UI/UX Redesign — Report

Scope: frontend only (`src/`, `tailwind.config.js`, i18n additions). No backend,
API, route, store or dependency changes. The official logo asset is unchanged.

## Design system (`tailwind.config.js`, `src/index.css`)
- Brand tokens: charcoal ink, Ragize gold scale (logo gold `#E8A317`, used for
  active states, counts, warnings, Sell CTA, selection), logo navy for charts,
  sand neutrals; panel radius, dropdown/drawer shadows, `ease-brand` timing,
  `pop` animation.
- Global guards: `overflow-x: clip`, media `max-width:100%`, 16px mobile inputs
  (prevents iOS zoom), gold text selection, `prefers-reduced-motion` respected,
  `.card-hover` desktop-only, thin scrollbars, Recharts overflow guard.

## New / rebuilt components
- `src/components/navigation/NotificationBell.tsx` (new): shared storefront +
  dashboard bell — gold unread badge, category-icon panel, mark-read on open,
  mark-all-read (existing `accountService` endpoints), empty state, view-all.
- `src/components/layouts/DashboardShell.tsx` (rebuilt): official logo in
  sidebar + mobile top bar + drawer, collapsible desktop sidebar (84px icon
  rail, persisted), gold active indicator + count badges, role identity in
  sidebar, rich bell, account menu, safe-area drawer.
- `src/components/navigation/Header.tsx`: bell for signed-in users (polling),
  gold Sell CTA, gold active-link underline, drawer identity header, phone
  row overflow-safe (language selector moves to drawer below `sm`).
- `src/components/navigation/Logo.tsx`: complete official artwork at exact
  3:2 aspect in a dark brand tile (previously the wordmark was sliced).

## Primitive refinements (cascade to every page)
Button (no hover-lift jitter, press feedback, 44px touch targets, stronger
gold variant), Card/Header/Body/Footer spacing, StatCard (compact mobile,
gold icon chip), Badge (warning contrast, no wrap), PageHeader (actions wrap
below title on phones), EmptyState (gold icon, stacked mobile actions),
Table (560px min + tighter mobile padding, scrolls in-card), Input/Textarea/
Select (gold focus ring, mobile 16px), Modal/Drawer (dvh, safe-area footer,
44px close), Dropdown (shadow + viewport-capped), Tabs (44px), Pagination
(condensed on small phones), Toaster (safe-area), Alert, Charts palette
(ink/gold/navy) + compact card padding — all charts still use real API data.

## Page-level
- Compact 2-column stat grids on phones in 16 verified stat sections
  (customer overview/rewards, seller dashboard/analytics/inventory/payouts,
  admin overview/monitoring/products/categories/reviews/banners/promotions/
  transactions/rewards/announcements). Form grids untouched.
- Customer overview: "Total spent" spans both mobile columns.
- `AccountRewardsPage`: defensive rendering — missing wallet collections now
  show empty states instead of crashing the route (found by screenshot test).
- `mappers.ts`: `mapUser` now accepts snake_case `seller_id` (as every other
  mapper does); fixes seller shell in demo mode.
- i18n: added `dashboard.markAllRead/unread/noNotifications(+hint)/
  collapseSidebar/expandSidebar` in EN + SW.

## Responsive testing (headless Chrome, production build + demo-data build)
Widths 320 / 360 / 390 / 768 / 1024 / 1280: `scrollWidth <= innerWidth`
everywhere (no horizontal overflow). Screenshot-verified: storefront home
(320/360/768/1280), shop (390), login (360), customer overview + rewards +
notifications (360/1280), seller dashboard + add-product (360/1280),
admin overview (360/1280), admin announcements (1280), collapsed sidebar
(84px rail), notification panel, mobile nav drawer. Logins performed through
the real UI for all three roles (demo data mode only; production env in
`.env.production` is unchanged).

## Verification
- `npx tsc -b` — clean. `npx vite build` (temp outDir) — clean.
  Note: `npm run build` also syncs `production/`; it was deliberately NOT run.
- No TypeScript or runtime console errors observed in tested flows.

## Remaining issues / notes
1. `public/logo.png` is 1536×1024 / ~1.2 MB and is displayed at ≤80px.
   Recommend exporting a ~384px-wide asset when convenient (same artwork).
2. Charts render empty when the API returns zero series (expected with no
   data); no fabricated data was added anywhere.
3. Screenshot testing used the built-in demo mode (`VITE_LOCAL_DEMO=true`,
   temp build only) because no local PHP/MySQL stack was running; against
   the production API all screens use the same components/endpoints as before.
4. The working tree contained extensive pre-existing uncommitted changes
   before this redesign; files listed in `git status` beyond those above
   were not touched.

## Gap-closure pass (follow-up audit)
- Automated audit of **70 routes** (all storefront, auth, customer, seller and
  admin routes) at 360px as each role: **zero horizontal overflow**, one
  runtime crash found and fixed (`/admin/rewards` — missing statistics groups
  now render as zeros instead of throwing).
- Width sweep 430 / 1024 / 1440 on home, admin and account: no overflow.
- Screenshots reviewed for: product detail (360 + 1280), checkout, cart,
  customer orders/addresses, seller inventory/orders/analytics/settings,
  admin users/products/orders/settings/announcements/rewards.
- Five further stat sections converted to compact 2-column mobile grids
  (AdminUsers, AdminSellers, AdminOrders, AdminAnalytics, AdminActivity).
- Logo optimized: `public/logo.png` + `src/logo.png` downscaled 1536→640px
  wide (1.2 MB → 105 KB, same artwork, RGBA non-interlaced), PWA icons
  regenerated with the project's own script, cache version bumped in
  `Logo.tsx` and `index.html`. Verified crisp at 2× DPR in the production build.
- Final verification: `tsc -b` clean, production `vite build` clean.
