# GrowX — Notification Flow & Messaging Architecture

## 1. Channel Policy (Strictly Enforced in Code)

| Channel | Current Status | Policy |
|---|---|---|
| **WhatsApp Business API** | **PRIMARY / ACTIVE (when configured)** | Approved templates ONLY, explicit recipient consent required, opt-out honored, primary registered member number ONLY |
| **Email** | **DISABLED** (`ENABLE_EMAIL_NOTIFICATIONS=false`) | Future-compatible adapter kept in `server/welcomeNotificationService.ts`; returns `disabled` by default |
| **SMS** | **DISABLED** (`ENABLE_SMS_NOTIFICATIONS=false`) | Future-compatible flag kept in config; returns `disabled` by default |

---

## 2. Non-Negotiable Safeguards

1. **Approved Templates Only:** Outbound WhatsApp messages outside a 24-hour customer service window must use Meta-approved templates (`growx_welcome_confirmation`, `growx_weekly_opportunity_digest`, `growx_urgent_opportunity_alert`). If no template name is configured, `sendWelcomeNotifications` returns `blocked_template_required`.
2. **Consent & Opt-Out Enforcement:** Every welcome and opportunity notification checks active membership (`membership_status === 'active'`), explicit WhatsApp service consent (`granted = true`), and absence of opt-out (`opted_out_at IS NULL`).
3. **Alternate Contacts Never Auto-Messaged:** Both `server/welcomeNotificationService.ts` (`blocked_alternate_contact`) and `server/opportunityMatcher.ts` strictly forbid messaging alternate contacts automatically.
4. **Deduplication:**
   - Welcome confirmation is claimed atomically (`claimWelcomeDispatch` + `integration_outbox.idempotency_key`).
   - Opportunity digests/alerts enforce `UNIQUE (student_id, opportunity_id, batch_key, channel)` in Supabase `notification_queue` and `buildNotificationDedupeKey(student_id, opportunity_id, batch_key)` in `server/opportunityMatcher.ts`.

---

## 3. Three Notification Workflows

### Flow A — Verified Payment Welcome Confirmation (Immediate)
1. Triggered **ONLY** after cryptographically verified Razorpay payment (`subscription.activated`, `subscription.charged`, `payment.captured`, or verified Checkout callback — **never** on `subscription.authenticated` mandate-only events).
2. Dispatches Make.com **Scenario 2** (`payment.verified`) with:
   - Welcome to GrowX & Member Name
   - Membership Confirmation (₹99/month active)
   - Assigned **Member ID** (`GRX-MEM-XXXXX`)
   - Next-step **Complete Your Profile Now** link (with pre-filled details + signed `profile_token`)
3. Logs outcome in `notification_logs`.

### Flow B — Weekly Personalised Opportunity Digest (Scheduled, Configurable)
- Default schedule: `WEEKLY_DIGEST_SCHEDULE_CRON="0 10 * * 0"` (Sundays 10:00 AM IST — configurable via env var).
- Evaluates each student independently across `education_levels`, `classes_courses`, `streams`, `min_age`/`max_age`, `states`, `districts`, and `student_interests.info_types`.
- Includes ONLY `published = true` opportunities with `priority IN ('normal', 'important')` and non-expired deadlines.
- Queues into `notification_queue` and dispatches Make.com **Scenario 5** (`growx_weekly_opportunity_digest`).

### Flow C — Urgent Opportunity Immediate Alert
- Triggered **ONLY** when an opportunity has `priority = 'urgent'` AND `published = true`.
- Matches eligible active students with WhatsApp consent, deduplicates by `(student_id, opportunity_id, batch_key)`, and dispatches Make.com **Scenario 6** (`growx_urgent_opportunity_alert`).

---

## 4. Recommended Approved WhatsApp Templates (Submit in Meta Business Manager)

1. **`growx_welcome_confirmation` (Utility):**
   - Body: `Namaste {{1}}! Welcome to GrowX by Wavorz Services. Your ₹99/month membership is confirmed. Member ID: {{2}}. Complete your Family & Student Profile here to start receiving personalised updates: {{3}}`
2. **`growx_weekly_opportunity_digest` (Utility):**
   - Body: `Namaste {{1}}! Weekly GrowX update for {{2}}: {{3}} ({{4}}). Deadline: {{5}}. Apply here: {{6}}`
3. **`growx_urgent_opportunity_alert` (Utility):**
   - Body: `Urgent GrowX Alert for {{1}}! {{2}} closes on {{3}}. Check eligibility and apply now: {{4}}`
