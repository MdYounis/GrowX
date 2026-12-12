# GrowX — Safe Deployment Checklist (Hostinger + GitHub + Supabase + Make.com)

## Phase 1 — Version Control & Safe Branching
- [ ] Pull latest `main` locally and create a dedicated branch: `git checkout -b feat/growx-master-backend`.
- [ ] Verify `.env` and `data/` are gitignored and **zero** real secrets appear in `git diff`.
- [ ] Verify existing landing page, popup form, thank you page, detailed profile form, and `/public/favicon.png` remain visually identical.

## Phase 2 — Staging / Test Mode Verification (Mandatory Before Live!)
- [ ] Deploy Supabase migrations (`0001` and `0002`) to a staging Supabase project (or verify in SQL Editor).
- [ ] Deploy all 5 Supabase Edge Functions and verify `razorpay-webhook` rejects unsigned/tampered signatures with `401`.
- [ ] Configure **Razorpay Test Mode** keys (`rzp_test_*`) and a Test Mode ₹99/month Plan ID (`plan_*`).
- [ ] Run end-to-end Test Mode customer journey:
  1. Submit Popup Signup Form → verify Lead created in Supabase `leads` + synced to Google Sheets `Leads`.
  2. Complete Razorpay Test Mode subscription checkout → verify `subscription.authenticated` alone does **not** activate membership, and `subscription.activated` / `payment.captured` activates membership, generates Member ID, and triggers Make.com Scenario 2.
  3. Replay the exact same webhook event ID → verify duplicate protection ignores it cleanly (`200 OK`, no duplicate Member/Payment/WhatsApp).
  4. Open verified `/thank-you?token=...` → click `Complete Your Profile Now` → submit multi-student Family Profile Form with optional disability info → verify:
     - `families`, `students` (distinct `GRX-STU-XXXXX` per student), `student_interests`, `alternate_contacts` (`messaging_allowed = false`), `consents`, and `disability_details` saved in Supabase.
     - Google Sheets `Families` & `Students` updated via Make.com Scenario 3 with **ZERO** disability details.
  5. Verify Email & SMS remain **disabled**.
  6. Test `match-opportunities` with 1 normal opportunity (`weekly_digest`) and 1 urgent published opportunity (`urgent_alert`); verify duplicate send prevention on re-run.

## Phase 3 — Production Cutover on Hostinger (`wavorzservices.com`)
- [ ] Update Hostinger Node.js Environment Variables with production secrets from `.env.example` (never expose private secrets with `VITE_` prefix).
- [ ] Switch Razorpay keys & Plan ID from Test Mode (`rzp_test_*`) to Live Mode (`rzp_live_*`) and update Webhook URL + `RAZORPAY_WEBHOOK_SECRET`.
- [ ] Merge `feat/growx-master-backend` into `main` and trigger Hostinger GitHub deployment (`npm run build` + `npm start`).
- [ ] Perform 1 live ₹99 verification test, confirm `/api/health` returns `200 ok`, confirm Supabase + Make.com + Google Sheets + WhatsApp Welcome work end-to-end, and monitor `razorpay_webhook_events` and `integration_outbox` for 24 hours.

## Phase 4 — Rollback Plan
- [ ] If any issue occurs on Hostinger, revert to the previous Git commit / deployment snapshot in Hostinger hPanel.
- [ ] All database migrations are additive (`CREATE TABLE IF NOT EXISTS`) so rolling back application code never destroys collected customer records.
