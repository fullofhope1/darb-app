# Antigravity — Master Prompt (انسخ ما بين السطرين)

<!-- COPY START -->

You are working on **Darb (درب)** — a Yemeni services marketplace. Before writing any code, read these files completely:

- `docs/ux/UX-HANDOFF.md` (product truth, tokens, components, flows, screen map)
- `docs/ux/DESIGN.md` (design system)
- `docs/ux/SCREENS.md` (115-screen inventory in 17 tracks)
- `mobile/src/constants/theme.ts` (the ONLY source of truth for colors/typography/spacing)
- `mobile/app/**` and `client/src/pages/**` (what is actually built today)

## Non-negotiable product rules
1. Any service category: medical, digital, technical, professional, physical, educational.
2. Launch scope: all Yemeni governorates first, then worldwide. Use a structured location model (`country / governorate / district / city`) — never a free-text city for new work.
3. One shared account: a provider can request services and a requester can provide them. No separate buyer/seller accounts.
4. Revenue = provider subscriptions + ads/boost. **Do not** implement or show a 15% commission.
5. **No escrow** for now. Do not present the wallet as a financial guarantee.
6. GPS is required (location permission, map picker, "near me", service radius).
7. Chat is required (text for now; keep the model open for attachments/location/voice later).
8. OTP target = SMS + Email + WhatsApp. Current implementation is email-only; do not fake SMS/WhatsApp.
9. Arabic is the default language, English is secondary. Full RTL for Arabic, full LTR mirror for English.
10. KYC is required for providers, and mandatory before publishing in sensitive categories (medical/legal/engineering).

## Design contract
- Colors: primary `#1B6B3E`, primary-dark `#00522A`, gold `#C6963D`, surface `#FBF9F9`, text `#1B1C1C`, secondary text `#404941`, outline `#707A70`, border `#BFC9BE`, error `#BA1A1A`, success `#2E7D32`.
- Font: **Tajawal** (fallback Cairo) for Arabic; Inter for English.
- Spacing scale 8px (`4/8/12/16/24/32`), mobile horizontal margin 20px, card gutter 16px.
- Radius: buttons/inputs/cards 8px, bottom sheets 16px, category icons fully circular.
- Shadow (only): `0 4px 12px rgba(0,0,0,0.05)`.
- Primary button height 56px; exactly one primary button per screen; touch targets ≥ 44×44; contrast ≥ 4.5:1.
- Bottom nav: 5 fixed tabs — الرئيسية / بحث / طلباتي / المحادثات / حسابي — 64px tall, active `#1B6B3E`.
- Every list screen must implement Loading (skeleton), Empty, Error, and Offline states.

## What to produce
Start with **Track 1: Request lifecycle** only. Do not touch other tracks until this one is reviewed.

Deliver, in this order:
1. A screen-by-screen spec for these screens, each mapped to its number in `SCREENS.md`:
   - #7 Home, #11 All Categories, #13 Service Detail, #14 Search, #19 Filter & Sort
   - #22 Add Request, #23 Request Detail, #24 Make Offer
   - #26 Confirm Order, #37 Order Tracking Timeline, #38 My Requests, #43 Provider Submission, #44 Customer Approval
   - #45 Chat, #49 Provider Reviews, #50 Submit Review
2. Reusable components with exact props and states: `Button`, `TextField`, `OtpInput`, `ServiceCard`, `RequestCard`, `OfferCard`, `StatusChip`, `EmptyState`, `SkeletonCard`, `BottomSheet`, `LocationPicker`, `LanguageToggle`.
3. The navigation wiring (Expo Router file paths) and route guards (auth, provider mode, KYC-required).
4. A delta list of API endpoints/fields needed, matched against `server/routes/**`. Mark each as `exists` / `partial` / `missing` — do not invent endpoints.
5. RTL + dark-mode notes per screen.

## Output rules
- Never invent dates, metrics, testimonials, provider names, or prices. Use labeled placeholder data (`بيانات تجريبية`).
- Never expose secrets, `.env`, tokens, or `server/firebase-key.json`.
- If a product decision is unresolved (extra roles, provider approval flow, chat attachments, payment rails, database), write it as `OPEN DECISION` and stop — do not guess.
- Match existing file structure and naming; reuse `mobile/src/constants/theme.ts` instead of hardcoding hex values.
- Reply in Arabic for explanations, English for code and identifiers.

<!-- COPY END -->
