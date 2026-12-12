# GrowX — Make.com Automation Blueprint (Scenarios 1–7)

**Approved Automation Platform:** Make.com (no n8n, Zapier, or custom self-hosted orchestrators)  
**Security Header:** Every webhook call from GrowX sends `X-GrowX-Webhook-Secret: <MAKE_WEBHOOK_SECRET>` and `X-GrowX-Idempotency-Key`. Validate `X-GrowX-Webhook-Secret` in a Make.com Filter immediately after Module 1 on every scenario!

---

## Scenario 1 — Lead Sync (`MAKE_LEAD_WEBHOOK_URL`)
- **Trigger:** Custom Webhook (`lead.created`)
- **Modules:**
  1. Webhooks → Custom Webhook
  2. Filter: `X-GrowX-Webhook-Secret` equals configured secret
  3. Google Sheets → Search Rows (`Leads` tab, column `Lead ID` = `data.lead_code`)
  4. Router: If row exists → Update Row; Else → Add Row
  5. Google Sheets → Add Row (`CRM Sync Logs` tab)
- **Example JSON Payload:**
```json
{
  "event_type": "lead.created",
  "scenario": "scenario_1_lead_sync",
  "idempotency_key": "lead-created:GRX-LEAD-00001",
  "timestamp": "2026-12-11T10:00:00.000Z",
  "data": {
    "lead_code": "GRX-LEAD-00001",
    "full_name": "Rohan Sharma",
    "email": "rohan@example.com",
    "country_code": "+91",
    "whatsapp_number": "9876543210",
    "whatsapp_e164": "+919876543210",
    "students_in_family": "2",
    "user_type": "parent",
    "payment_status": "pending_payment",
    "marketing_consent": true,
    "utm_source": "instagram",
    "utm_campaign": "growx_launch"
  }
}
```

---

## Scenario 2 — Verified Payment Confirmation & WhatsApp Welcome (`MAKE_PAYMENT_WEBHOOK_URL`)
- **Trigger:** Custom Webhook (`payment.verified` / `subscription.activated` / `subscription.charged`)
- **Modules:**
  1. Custom Webhook + Secret Filter + Filter `data.membership_status == "active"`
  2. Google Sheets → Upsert `Members` (by `Member ID`)
  3. Google Sheets → Upsert `Memberships` (by `Member ID`)
  4. Google Sheets → Upsert `Payments` (by `Razorpay Payment ID`)
  5. Google Sheets → Update `Leads` (`Lead Status` = `converted`)
  6. Filter: `data.whatsapp_welcome_allowed == true`
  7. WhatsApp Business Cloud API (or approved BSP) → **Send Approved Template** `growx_welcome_confirmation` with variables: `{{1}} = data.full_name`, `{{2}} = data.member_code`, `{{3}} = Profile Form URL`
  8. Google Sheets → Add Row (`Notification Logs` tab) + `CRM Sync Logs`
- **Important:** Do **NOT** attach Email or SMS modules here — Email and SMS remain disabled.

---

## Scenario 3 — Detailed Family & Student Profile Sync (`MAKE_PROFILE_WEBHOOK_URL`)
- **Trigger:** Custom Webhook (`profile.submitted`)
- **Privacy Guarantee:** Backend strictly strips `disability_details` before calling Make.com.
- **Modules:**
  1. Custom Webhook + Secret Filter
  2. Google Sheets → Upsert `Families` (by `Family ID`)
  3. Google Sheets → Update `Members` (`Profile Completed = TRUE`)
  4. Iterator on `data.alternate_contacts[]` → Upsert `Alternate Contacts` (hardcode `Messaging Allowed = FALSE`)
  5. Iterator on `data.students[]` → Upsert `Students` (by `Student ID`, merging matching `data.interests[]`)
  6. Google Sheets → Add Rows to `Communication Consents` (`terms_and_privacy`, `whatsapp_service`, `whatsapp_promotional`)
  7. Google Sheets → Add Row to `CRM Sync Logs`

---

## Scenario 4 — Subscription Lifecycle Status Sync (`MAKE_SUBSCRIPTION_WEBHOOK_URL`)
- **Trigger:** Custom Webhook (`subscription.authenticated`, `subscription.pending`, `subscription.paused`, `subscription.resumed`, `subscription.halted`, `subscription.cancelled`, `payment.failed`)
- **Modules:**
  1. Custom Webhook + Secret Filter
  2. Google Sheets → Upsert `Subscriptions` (by `Razorpay Subscription ID`)
  3. Google Sheets → Update `Members` & `Memberships` (`Status` = `data.membership_status`)
  4. Google Sheets → Add Row to `Webhook Logs` + `CRM Sync Logs`

---

## Scenario 5 — Weekly Opportunity Digest (`MAKE_WEEKLY_DIGEST_WEBHOOK_URL`)
- **Trigger:** Custom Webhook dispatched by scheduled `match-opportunities` (`mode: "weekly_digest"`, default schedule `WEEKLY_DIGEST_SCHEDULE_CRON="0 10 * * 0"` — Sundays 10:00 AM IST, configurable)
- **Modules:**
  1. Custom Webhook + Secret Filter
  2. Filter: `data.channel == "whatsapp"`
  3. WhatsApp Business API → Send approved template `growx_weekly_opportunity_digest` to `data.recipient_whatsapp_e164` (primary member number only)
  4. HTTP PATCH → Supabase `notification_queue` (`status = 'sent'`, `sent_at = now`) + POST `notification_logs`
  5. Google Sheets → Update `Notification Queue` & Add Row to `Notification Logs`

---

## Scenario 6 — Urgent Opportunity Immediate Alert (`MAKE_URGENT_ALERT_WEBHOOK_URL`)
- **Trigger:** Custom Webhook dispatched ONLY when an opportunity has `priority = 'urgent'` AND `published = true`
- **Modules:**
  1. Custom Webhook + Secret Filter + Filter `data.priority == "urgent"`
  2. WhatsApp Business API → Send approved template `growx_urgent_opportunity_alert` to `data.recipient_whatsapp_e164`
  3. HTTP PATCH → Supabase `notification_queue` + POST `notification_logs`
  4. Google Sheets → Update `Notification Queue` & Add Row to `Notification Logs`

---

## Scenario 7 — Retry & Error Management (Scheduled Every 15 Minutes)
- **Trigger:** Make.com Schedule (every 15 minutes)
- **Modules:**
  1. HTTP GET → Supabase `integration_outbox?status=eq.failed&retry_count=lt.5&next_retry_at=lte.<NOW>`
  2. Iterator over failed outbox rows
  3. Router by `scenario_name` → Re-POST payload to the target scenario webhook with original `idempotency_key`
  4. Error Handler (`Resume` / `Break`):
     - On success: HTTP PATCH `integration_outbox` (`status = 'sent'`, `sent_at = now`)
     - On failure: Increment `retry_count`, set exponential backoff `next_retry_at`; if `retry_count >= 5`, set `status = 'dead_letter'` and log in `CRM Sync Logs`
