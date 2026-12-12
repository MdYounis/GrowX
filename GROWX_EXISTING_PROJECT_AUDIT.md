# GrowX — Existing Project Audit

**Audit Date:** 2026-12-11  
**Project Domain:** `https://wavorzservices.com`  
**Frontend Stack:** React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Express (`server.ts`)  
**Visual Preservation Status:** **100% Preserved** — Zero visual, color, typography, layout, copy, image, or form-field redesigns were made.

---

## 1. Backup & Branch Status

- The live AI Studio container workspace did not contain a `.git` folder (`git status` returned `not a git repository`).
- Before modifying any backend files, a full pre-implementation backup snapshot was saved inside `.aistudio/backup-pre-master-backend/` (backing up `server/`, `server.ts`, `index.html`, `.env.example`, and `google-apps-script/`).
- Before merging into your live Hostinger GitHub repository, create a dedicated feature branch (e.g., `git checkout -b feat/growx-master-backend`) as documented in `GROWX_DEPLOYMENT_CHECKLIST.md`.

---

## 2. Inventory of Existing Pages, Routes & UI Components (Preserved Unchanged)

| Route | Component File | Purpose | Status |
|---|---|---|---|
| `/` | `src/App.tsx` + `src/components/Home*.tsx`, `WebsiteHeader.tsx`, `WebsiteFooter.tsx` | Existing GrowX Landing Page | Visually unchanged; added privacy-safe GTM `dataLayer` view & CTA click hooks |
| Popup Modal | `src/components/PopupForm.tsx` | Existing 5-field Signup Popup Form (Name, Email, WhatsApp, Number of Students, Parent/Student) | Visually unchanged; connects to `/api/registrations`, Razorpay Checkout & `/api/payments/verify-razorpay` |
| `/thank-you` | `src/components/PaymentThankYouPage.tsx` | Existing Verified Payment Thank You Page with `Complete Your Profile Now` CTA | Visually unchanged; enforces verified backend token & passes signed `profile_token` + `member_id` |
| `/family-profile`, `/profile-form` | `src/components/StudentProfileForm.tsx` | Existing 5-step Detailed Family & Student Profile Form (repeatable student cards) | Visually unchanged; fixed direct browser-to-Sheets bypass so ALL submissions go through `/api/family-profile` |
| `/privacy-policy`, `/terms-and-conditions` | `src/components/PrivacyAndTermsPages.tsx` | Legal pages linked in footer & consents | Unchanged |
| `/robots.txt`, `/sitemap.xml` | `server.ts` | SEO endpoints | Unchanged |

---

## 3. Critical Gaps Identified & Fixed During Audit

1. **No Relational Database Connected Previously:**
   - Earlier implementation stored leads/profiles in in-memory `Map` + local JSON files (`data/popup-registrations.json`, `data/family-profiles.json`).
   - **Implemented:** Full 19-table Supabase PostgreSQL migration (`supabase/migrations/202612110001_growx_master_schema.sql`), forced RLS (`202612110002_growx_rls_and_functions.sql`), 5 Supabase Edge Functions (`supabase/functions/*`), and server-side PostgREST adapter (`server/supabaseStore.ts`).
2. **Mandate Authentication vs. Verified Payment Distinction:**
   - Earlier webhook handler treated `subscription.authenticated` as `active`.
   - **Fixed:** `subscription.authenticated` now transitions status to `authenticated` (`membership_active = false`) and does **not** unlock `/thank-you` or fire welcome confirmation. Only verified payment events (`subscription.activated`, `subscription.charged`, `payment.captured`, or cryptographically verified Checkout callback) activate membership.
3. **Browser-Direct Profile Form Bypass:**
   - `src/components/StudentProfileForm.tsx` previously posted directly from the browser to Google Apps Script when `VITE_GOOGLE_SHEETS_WEBAPP_URL` was set, bypassing Supabase, Make.com Scenario 3, and `disability_details` privacy isolation.
   - **Fixed (non-visual):** Submissions now always flow through `/api/family-profile` (forwarding optional `profile_token` and `member_id`), keeping `disability_details` strictly inside Supabase and stripping it before Make.com / Google Sheets sync.
4. **Email & SMS Channel Policy:**
   - Earlier `server/welcomeNotificationService.ts` attempted SMTP email whenever SMTP vars existed.
   - **Fixed:** Email and SMS are now **strictly disabled by default** (`disabled` status unless future flags `ENABLE_EMAIL_NOTIFICATIONS=true` / `ENABLE_SMS_NOTIFICATIONS=true` are explicitly enabled). WhatsApp Business API via approved templates + explicit consent is the sole active communication channel.
5. **Missing Duplicate/Out-of-Order Webhook Protection & Opportunity Matching:**
   - **Implemented:** Webhook event ID deduplication, `created_at` out-of-order protection, Make.com Scenarios 1–6 dispatcher (`server/makeAutomationService.ts`), Opportunity Matching Engine (`server/opportunityMatcher.ts`), 15-tab Google Sheets CRM script (`google-apps-script/growx-crm-15-tabs.gs`), and privacy-safe GTM `dataLayer` events (`src/utils/adTracking.ts`).

---

## 4. External Services Connection Honesty Status

| External Service | Code & Config Ready? | Live Account Connected in This Workspace? |
|---|---|---|
| Supabase (PostgreSQL + RLS + Edge Functions) | Yes — migrations, Edge Functions & PostgREST adapter built | **Not yet** — requires owner `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` |
| Razorpay Subscriptions (₹99/mo) | Yes — Checkout verification & raw-body webhook verification tested | Requires owner `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_ID`, `RAZORPAY_WEBHOOK_SECRET` |
| Make.com Scenarios 1–7 | Yes — webhooks, idempotency outbox & blueprint ready | **Not yet** — requires owner Make.com webhook URLs |
| Google Sheets 15-Tab CRM | Yes — Apps Script & schema ready | **Not yet** — owner must paste script & connect Make.com |
| WhatsApp Business API | Yes — approved-template & consent-checked adapter ready | **Not yet** — requires Meta/BSP token, Phone Number ID & approved templates |
| Email & SMS | Future-compatible code present | **Intentionally DISABLED** per approved GrowX architecture |
