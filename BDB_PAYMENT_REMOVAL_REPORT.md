# BDB — Payment & Donation Removal Report

**Date:** 2026-12-04  
**Scope:** Complete removal of all donation, fundraising, payment processing, and Flutterwave payment gateway functionality across frontend, backend, database runtime, configuration, and tests.

---

## 1. Removed Frontend Functionality

### Deleted Files
- `src/components/modals/DonationModal.tsx` — Deleted donation checkout modal, amount/channel selectors, Flutterwave v3.js trigger, and contribution receipt UI.
- `src/components/home/DonationSection.tsx` — Deleted homepage donation form, preset buttons, donor inputs, and fundraising gate banner.
- `src/lib/payments/flutterwave.ts` — Deleted `launchFlutterwaveCheckout`, `loadFlutterwaveScript`, and `FlutterwaveCheckout` window bindings.
- `src/lib/payments/provider.ts` — Deleted `initializeDonationOnServer`, `verifyDonationOnServer`, and `fetchAuthoritativeFundraisingConfig`.

### Modified Frontend Files
- `index.html` — Removed `<script src="https://checkout.flutterwave.com/v3.js"></script>`.
- `src/App.tsx` — Removed `DonationSection` and `DonationModal` imports and JSX rendering.
- `src/context/CampaignContext.tsx` — Removed `'donate'` from `AppView`, `isDonationModalOpen`, `donationPresetAmount`, `donationPrefillData`, `donations`, `initializeDonation`, `verifyDonation`, `updateDonationStatus`, `campaignFinanceConfig`, `fundraisingEnabled`, `updateComplianceSettings`, `recalculateTransparency`, and `DEFAULT_FINANCE_CONFIG`. Replaced `legalModalTab: 'finance'` with `'governance'`.
- `src/types/index.ts` — Removed `PaymentStatus`, `DonationRecord`, `CampaignFinanceConfig`, `FINANCE_ADMIN`, and financial fields (`totalContributionsAmount`, `supporterCount`, `excludesTestTransactions`, `resourceAllocation`) from `TransparencyData`.
- `src/config/campaignConfig.ts` — Removed `INITIAL_DONATIONS`, financial allocation/totals from `INITIAL_TRANSPARENCY_DATA`, and donation-centric wording in `news-6` (updated to civic accountability and open ward reporting).
- `src/components/layout/Navbar.tsx` — Replaced desktop `DONATE` button and mobile `SUPPORT / DONATE TO CAMPAIGN` CTA with civic participation CTAs (`Speak Up` / `VOLUNTEER`).
- `src/components/layout/Footer.tsx` — Removed `Donate to Campaign`, `Campaign Finance Disclosures`, and `Donation Terms & Conditions` links; updated legal links to `Governance & INEC Standards` and `Portal Terms of Use`.
- `src/components/home/HeroSection.tsx` — Replaced `SUPPORT THE CAMPAIGN` donation trigger with `JOIN THE MOVEMENT` volunteer modal trigger and replaced `100% Transparent Citizen Funding` bullet with `36-Ward Civic Participation & Open Town Halls`.
- `src/components/home/GetInvolvedSection.tsx` — Removed the `SUPPORT THE CAMPAIGN` (`Make a Contribution`) card.
- `src/components/home/FinalCtaSection.tsx` — Removed the `SUPPORT THE CAMPAIGN` donation button.
- `src/components/home/TransparencySection.tsx` — Converted to **Civic Participation & Accountability** showing real DB-backed `Active Volunteers`, `Completed Events`, `Upcoming Town Halls`, and `Electoral Wards Covered` with zero financial/donation totals.
- `src/components/modals/LegalModal.tsx` — Replaced `Campaign Finance & INEC Rules` and `Donation Terms` tabs with `Governance & INEC Standards` and `Portal Terms of Use`, explicitly stating the portal does not process online payments or solicit financial transactions.
- `src/components/chat/CampaignChatbot.tsx` — Replaced donation starter prompt with upcoming town halls starter prompt.
- `src/components/admin/AdminDashboard.tsx` — Removed `Donations` tab, `Compliance & Gates` fundraising tab, `Verified Production Raised` KPI card, `exportDonationsCsv`, `recalculateTransparency`, and `updateComplianceSettings`.

---

## 2. Removed Backend Functionality

### Deleted Files
- `server/flutterwave.ts` — Deleted `HttpFlutterwaveGateway`, `FlutterwaveGateway`, hosted payment initialization, `/v3/transactions/:id/verify` client, and webhook hash verifier.

### Modified Backend Files
- `server/app.ts`:
  - Removed all payment/fundraising/donation/webhook routes: `GET /api/fundraising/config`, `GET /api/compliance/config`, `GET /api/payments/config`, `POST /api/donations/initialize`, `POST /api/donations/verify`, `POST /api/webhooks/flutterwave`, `GET /api/admin/donations`, `PATCH /api/admin/donations/:id/status`, `POST /api/admin/transparency/recalculate`, `GET /api/admin/compliance`, `PATCH /api/admin/compliance`.
  - Removed Flutterwave domains (`https://checkout.flutterwave.com`, `https://api.flutterwave.com`, `https://*.flutterwave.com`) from Helmet CSP and `Idempotency-Key` from CORS `allowedHeaders`.
  - Removed `paymentEnvironment` from `GET /api/health` and `fundraisingConfig` from `GET /api/public/bootstrap`.
- `server/store.ts` — Removed all donation, fundraising compliance, and webhook store methods and mapping helpers; updated `getPublicTransparencyTotals()` to return only `{ eventsCompleted, activeVolunteers, calculatedAt }`.
- `server/rbac.ts` & `server/types.ts` — Removed `FINANCE_ADMIN` role and `donations:read`, `donations:write`, `compliance:read`, `compliance:write` permissions.
- `server/validation.ts` — Removed `donationInitSchema`, `donationVerifySchema`, `adminDonationStatusSchema`, `adminComplianceUpdateSchema`.
- `server/security.ts` — Removed `sanitizeProviderMetadata`.
- `server/env.ts` & `server.ts` — Removed all `PAYMENT_*`, `FLW_*`, `TEST_FUNDRAISING_ENABLED`, `LIVE_FUNDRAISING_ENABLED` config fields and diagnostics.

---

## 3. Removed Configuration & Dependencies

- `.env.example` — Removed `PAYMENT_ENVIRONMENT`, `TEST_FUNDRAISING_ENABLED`, `LIVE_FUNDRAISING_ENABLED`, `PAYMENT_PROVIDER`, `FLW_PUBLIC_KEY`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`.
- `package.json` — Audited all dependencies (`@google/genai`, `@supabase/supabase-js`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `cookie-parser`, `cors`, `dotenv`, `express`, `helmet`, `lucide-react`, `motion`, `react`, `react-dom`, `vite`, `zod`); none were payment-only, so all retained packages remain actively used by core features.

---

## 4. Database Changes & Retained Historical Data

Added non-destructive migration `supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql`:
- Rewrote `public.get_public_transparency_totals()` to query **only** `public.volunteers` and `public.events` (zero dependency on `public.donations`).
- Set `campaign_finance_config.enabled = FALSE` and `compliance_approved = FALSE` on row `'MAIN'` if present.
- Revoked all `PUBLIC`, `anon`, and `authenticated` privileges on `public.donations`, `public.campaign_finance_config`, and `public.payment_webhook_events`, and dropped their client/staff RLS policies.
- Updated `audit_logs` RLS policy to remove `FINANCE_ADMIN` while keeping `roles` table rows intact so existing `user_roles` foreign keys do not break.
- **Retained Historical Data & Archival Strategy:** No existing production records were deleted and no tables were dropped. `public.donations`, `public.campaign_finance_config`, and `public.payment_webhook_events` remain in PostgreSQL as `service_role`-only read-only archival tables. If decommission is approved later, export via `pg_dump --table=public.donations --table=public.campaign_finance_config --table=public.payment_webhook_events` to encrypted offline storage before any manual DBA drop.

---

## 5. Remaining Payment-Related References (Explained)

A repository-wide case-insensitive search for `flutterwave`, `FlutterwaveCheckout`, `donation`, `donations`, `fundraising`, `payment`, `payments`, `transaction`, `transactions`, `webhook`, and `FUNDRAISING_ENABLED` found **zero active payment integrations or runtime endpoints**. Remaining occurrences exist solely for valid reasons:

1. **Explicit Non-Payment Disclaimers in Runtime UI (`src/components/modals/LegalModal.tsx`, `server/app.ts` comment):**
   - `LegalModal.tsx:106`: *"This portal does not process online payments or solicit financial transactions."*
   - `LegalModal.tsx:141`: *"We do NOT collect national identity numbers (NIN), Bank Verification Numbers (BVN), payment card data, or biometric records."*
   - `server/app.ts:93`: Comment noting CSP has no third-party payment script/frame allowances.
2. **Negative/Removal Verification Tests (`tests/no-payments.test.ts`, `tests/frontend.test.tsx`, `tests/database-rls.test.ts`):**
   - Assert that all legacy payment routes return HTTP `404`, Flutterwave files/scripts are absent, UI renders zero donation/payment CTAs, and DB migration revokes access to archived payment tables.
3. **Immutable Historical SQL Migrations (`supabase/migrations/20260919000000_*`, `20260920000000_*`, `20261204000000_*`, `20261204100000_*`):**
   - Preserved so Supabase migration history remains consistent and non-destructive; `20261204100000` supersedes and locks down all payment tables.
4. **Historical Product/Audit Documents (`Buradum_Baribefe_Daniel_Campaign_PRD.md`, `lap.md`, earlier `BDB_REMEDIATION_REPORT.md` / `BDB_SECURITY_REPORT.md`):**
   - Historical records from prior phases; new post-removal reports (`BDB_PAYMENT_REMOVAL_REPORT.md`, `BDB_POST_PAYMENT_REMOVAL_SECURITY_REPORT.md`, `BDB_POST_PAYMENT_REMOVAL_VALIDATION_REPORT.md`) document the current payment-free state.
