# GrowX — External Setup Checklist (Owner Action Required)

All backend code, Supabase SQL migrations, Supabase Edge Functions, Make.com blueprints, 15-tab Google Sheets CRM script, and privacy-safe tracking hooks are implemented in this codebase. Because live third-party account credentials are not stored in this workspace, complete the checklist below to connect each external service.

---

## 1. Supabase Setup (Primary PostgreSQL Database & Edge Functions)
- [ ] Create a Supabase project (Mumbai `ap-south-1` recommended for Indian users).
- [ ] Run `supabase/migrations/202612110001_growx_master_schema.sql` in Supabase SQL Editor (or via `supabase db push`).
- [ ] Run `supabase/migrations/202612110002_growx_rls_and_functions.sql` to enable forced RLS on all 19 tables.
- [ ] Set Supabase Edge Function secrets (`supabase secrets set ...`):
  - `APP_URL=https://wavorzservices.com`
  - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_ID`, `RAZORPAY_WEBHOOK_SECRET`, `THANK_YOU_TOKEN_SECRET`
  - `MAKE_WEBHOOK_SECRET`, `MAKE_LEAD_WEBHOOK_URL`, `MAKE_PAYMENT_WEBHOOK_URL`, `MAKE_PROFILE_WEBHOOK_URL`, `MAKE_SUBSCRIPTION_WEBHOOK_URL`, `MAKE_WEEKLY_DIGEST_WEBHOOK_URL`, `MAKE_URGENT_ALERT_WEBHOOK_URL`
  - `GROWX_ADMIN_CRON_SECRET`
- [ ] Deploy all 5 Edge Functions:
  - `supabase functions deploy create-lead-subscription`
  - `supabase functions deploy verify-razorpay-checkout`
  - `supabase functions deploy razorpay-webhook --no-verify-jwt`
  - `supabase functions deploy submit-family-profile`
  - `supabase functions deploy match-opportunities`

## 2. Razorpay Subscriptions Setup (Test Mode First → Then Live Mode)
- [ ] Create a ₹99/month Plan (`plan_*`) in Razorpay Subscriptions Dashboard and copy into `RAZORPAY_PLAN_ID`.
- [ ] Generate API Key Pair (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) — **never** prefix with `VITE_`.
- [ ] Create a Webhook in Razorpay Dashboard pointing to:
  - `https://<PROJECT_REF>.supabase.co/functions/v1/razorpay-webhook` (or `https://wavorzservices.com/api/webhooks/razorpay`).
- [ ] Set a strong Webhook Secret (`RAZORPAY_WEBHOOK_SECRET`) and subscribe to ALL 11 events:
  - `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.paused`, `subscription.resumed`, `payment.authorized`, `payment.captured`, `payment.failed`.

## 3. Google Sheets 15-Tab CRM Setup
- [ ] Create a new Google Sheet named **GrowX Master CRM**.
- [ ] Open Extensions → Apps Script, paste `google-apps-script/growx-crm-15-tabs.gs`, and run `setupGrowXCrmWorkbook()` once to create all 15 tabs.
- [ ] Confirm there is **no** Disability tab or column in the sheet.
- [ ] Optionally deploy the Apps Script Web App and set `GOOGLE_SHEETS_WEBAPP_URL` in Hostinger env vars.

## 4. Make.com Setup (Scenarios 1–7)
- [ ] Create Scenarios 1–7 following `GROWX_MAKE_AUTOMATION_BLUEPRINT.md`.
- [ ] Add a `X-GrowX-Webhook-Secret` filter immediately after Module 1 on every webhook scenario.
- [ ] Copy each scenario's Custom Webhook URL into Hostinger & Supabase secrets (`MAKE_LEAD_WEBHOOK_URL`, `MAKE_PAYMENT_WEBHOOK_URL`, `MAKE_PROFILE_WEBHOOK_URL`, `MAKE_SUBSCRIPTION_WEBHOOK_URL`, `MAKE_WEEKLY_DIGEST_WEBHOOK_URL`, `MAKE_URGENT_ALERT_WEBHOOK_URL`).
- [ ] Schedule Scenario 5 (Weekly Digest) to match `WEEKLY_DIGEST_SCHEDULE_CRON` and Scenario 7 (Retry Outbox) every 15 minutes.

## 5. WhatsApp Business API Setup (Email & SMS Stay Disabled)
- [ ] Connect Meta WhatsApp Business Cloud API (or approved BSP) inside Make.com.
- [ ] Submit and get approval for templates: `growx_welcome_confirmation`, `growx_weekly_opportunity_digest`, `growx_urgent_opportunity_alert`.
- [ ] Leave `ENABLE_EMAIL_NOTIFICATIONS="false"` and `ENABLE_SMS_NOTIFICATIONS="false"`.

## 6. Meta Ads & Google Ads (via Existing GTM `GTM-KGDWQ9R7`)
- [ ] In Google Tag Manager (`GTM-KGDWQ9R7`), create Custom Event triggers for:
  - `growx_landing_page_view`, `growx_join_now_click`, `growx_signup_submitted`, `growx_checkout_initiated`, `growx_membership_verified`.
- [ ] Map ONLY `growx_membership_verified` to your Paid Membership Conversion event in Meta Pixel / Google Ads.
- [ ] Verify in GTM Preview Mode that zero PII, student data, or disability fields ever appear in `dataLayer`.
