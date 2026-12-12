# GrowX — Razorpay Subscriptions & Webhook Specification

**Plan:** GrowX Membership — ₹99/month recurring (`RAZORPAY_PLAN_ID`, `amount_paise = 9900`, `currency = INR`)  
**Endpoints:**
- **Supabase Edge Function (Production Primary):** `https://<PROJECT_REF>.supabase.co/functions/v1/razorpay-webhook`
- **Express Backend (Hostinger App Server):** `POST /api/webhooks/razorpay`
- **Checkout Verification Endpoints:** `POST /api/payments/verify-razorpay` and Supabase Edge Function `verify-razorpay-checkout`

---

## 1. Cryptographic Verification Rules

### A. Razorpay Checkout Callback Verification (Subscriptions)
- **Secret:** `RAZORPAY_KEY_SECRET` (trimmed; **never** `RAZORPAY_WEBHOOK_SECRET`).
- **Exact Signed Payload:** `razorpay_payment_id + "|" + razorpay_subscription_id` (payment ID first, subscription ID second).
- **Authoritative ID Check:** Backend prefers its server-stored `razorpay_subscription_id` mapped to the registration/lead and rejects mismatched client IDs (`403`).
- **Comparison:** Constant-time `crypto.timingSafeEqual` on lowercase 64-char hex HMAC-SHA256 digest.

### B. Razorpay Webhook Verification
- **Secret:** `RAZORPAY_WEBHOOK_SECRET` (trimmed).
- **Header:** `x-razorpay-signature` and event ID header `x-razorpay-event-id`.
- **Raw Body Requirement:** Verified strictly against the **exact original raw request bytes** (`req.text()` in Deno Edge Function; `express.json({ verify })` raw `Buffer` in Express) before JSON parsing.
- **Invalid/Missing Signature:** Immediately returns `401 Unauthorized` without altering any database state.

---

## 2. Subscription Lifecycle & Mandate vs. Payment Rule

> **Critical Policy:** Do **NOT** confuse mandate authentication (`subscription.authenticated`) with a successful membership payment.

| Razorpay Webhook Event | `subscriptions.status` | `memberships.status` | `membership_active` | Activates Member & Sends WhatsApp Welcome? | Make.com Scenario |
|---|---|---|---|---|---|
| `subscription.authenticated` | `authenticated` | `authenticated` | `false` | **NO** — mandate authorized only; payment not yet confirmed | Scenario 4 |
| `payment.authorized` | *(unchanged)* | `pending` (if not active) | `false` | **NO** — authorized only, not captured | — |
| `subscription.activated` | `active` | `active` | **`true`** | **YES** (if not already sent) | Scenario 2 |
| `subscription.charged` | `active` | `active` | **`true`** | **YES** (initial activation or renewal update) | Scenario 2 / 4 |
| `payment.captured` | `active` | `active` | **`true`** | **YES** (if not already sent) | Scenario 2 |
| `subscription.pending` | `pending` | `pending` | `false` | NO | Scenario 4 |
| `subscription.paused` | `paused` | `paused` | `false` | NO | Scenario 4 |
| `subscription.resumed` | `active` | `active` | **`true`** | Status restored to active | Scenario 4 |
| `subscription.halted` | `halted` | `halted` | `false` | NO | Scenario 4 |
| `subscription.cancelled` | `cancelled` | `cancelled` | `false` | NO | Scenario 4 |
| `payment.failed` | *(unchanged)* | `payment_failed` | `false` | NO (unless ignored as out-of-order) | Scenario 4 |

---

## 3. Duplicate & Out-of-Order Protection

1. **Duplicate Delivery Protection:**
   - Every incoming webhook is keyed by `x-razorpay-event-id` (or deterministic `event:sub_id:pay_id:created_at` fallback).
   - Stored in `razorpay_webhook_events.razorpay_event_id` (`UNIQUE`).
   - Duplicate replays return `200 OK` with `{ duplicate: true }` and **do not** double-activate, duplicate payments, or re-send WhatsApp welcome messages.
2. **Out-of-Order Protection:**
   - Compares Razorpay's `payload.created_at` timestamp against `subscriptions.last_event_at` / `record.last_event_timestamp_ms`.
   - If an older `payment.failed`, `subscription.pending`, or `subscription.authenticated` arrives **after** a newer verified `active` event, it is logged as `ignored_out_of_order` and **cannot** downgrade the active membership.
   - Conversely, a newer `payment.captured` or `subscription.charged` safely recovers a previously failed record back to `active`.
3. **One-Time Welcome Dispatch Guard:**
   - Simultaneous Checkout Callback + Webhook delivery is deduplicated via `claimWelcomeDispatch()` (Express) and `integration_outbox.idempotency_key = payment-confirmed:<razorpay_payment_id>` (Supabase).
