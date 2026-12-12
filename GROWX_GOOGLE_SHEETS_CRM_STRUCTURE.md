# GrowX — Google Sheets 15-Tab Operational CRM Structure

**Role in Architecture:** Operational CRM, reporting, and day-to-day visibility — synced from Supabase via Make.com Scenarios 1–6 (with Apps Script initializer in `google-apps-script/growx-crm-15-tabs.gs`).  
**Primary Source of Truth:** Supabase PostgreSQL (never edit business IDs manually in Sheets).

---

## 1. Strict Privacy & Operational Rules

1. **Disability & Medical Data Excluded:** There is **NO** Disability tab or column anywhere in this CRM workbook. Sensitive disability details remain strictly inside Supabase `public.disability_details` with restricted RLS.
2. **No Secrets Stored:** Razorpay secrets, webhook secrets, and Supabase service-role keys never appear in Sheets.
3. **Upsert by Unique Business ID:** Make.com searches Column A (the unique Business ID) before adding a row, preventing duplicates on webhook retries.
4. **Formula-Injection Protection:** Any text beginning with `=`, `+`, `-`, `@`, tab, or CR is prefixed with `'` before writing to a cell.
5. **Alternate Contacts Never Auto-Messaged:** `Alternate Contacts` always writes `Messaging Allowed = FALSE`.

---

## 2. Complete 15-Tab Specification

| # | Tab Name | Primary Key (Col A) | Key Columns |
|---|---|---|---|
| 1 | `Leads` | `Lead ID` (`GRX-LEAD-XXXXX`) | Created At, Full Name, Email, Country Code, WhatsApp Number, WhatsApp E164, Students in Family, Who You Are, Lead Status, Marketing Consent, Landing Page Source, UTM Source..Content, Updated At |
| 2 | `Members` | `Member ID` (`GRX-MEM-XXXXX`) | Lead ID, Full Name, Email, WhatsApp E164, Membership Status, Profile Completed, Profile Completed At, Welcome WhatsApp Sent At, Created At, Updated At |
| 3 | `Families` | `Family ID` (`GRX-FAM-XXXXX`) | Member ID, Lead ID, Payment Reference, Filled By, Registered Name, Registered WhatsApp, Registered Email, Total Students Declared, Students Submitted Count, State/UT, District, City/Town/Village, PIN Code, Primary Contact Person, Suitable Contact Time, Preferred Language, Communication Mediums, Update Frequency, Promotional Consent |
| 4 | `Parents & Guardians` | `Record ID` | Family ID, Member ID, Role (`father`, `mother`, `guardian`, `primary_account_holder`), Full Name, Relation Label, Mobile, WhatsApp Available, Email, Occupation, Created At |
| 5 | `Alternate Contacts` | `Record ID` | Family ID, Slot (`1`/`2`), Full Name, Relation, Mobile, WhatsApp Available, **`Messaging Allowed` (`FALSE`)**, Created At |
| 6 | `Students` | `Student ID` (`GRX-STU-XXXXX`) | Family ID, Member ID, Student Index, Full Name, Relation, DOB, Age Group, Gender, Current Education, Class 11/12 Stream, College Course, Current Year/Semester, Institution Name, Board/University, Expected Passing Year, Student Mobile, Student Email, Info Types, Skills to Learn, Main Goal, Skill Level, Weekly Learning Time |
| 7 | `Memberships` | `Membership ID` | Member ID, Subscription ID, Plan Code, Amount (INR), Currency, Status, Activated At, Current Period Start, Current Period End, Paused At, Cancelled At, Last Verified Payment At |
| 8 | `Payments` | `Payment ID` (`GRX-PAY-XXXXX`) | Lead ID, Member ID, Subscription ID, Razorpay Payment ID, Razorpay Subscription ID, Razorpay Order ID, Amount (INR), Currency, Method, Status, Verified Via, Failure Reason, Verified At |
| 9 | `Subscriptions` | `Subscription ID` (`GRX-SUB-XXXXX`) | Lead ID, Member ID, Razorpay Customer ID, Razorpay Subscription ID, Razorpay Plan ID, Amount (INR), Currency, Status, Paid Count, Total Count, Current Start, Current End, Charge At, Ended At, Last Event At |
| 10 | `Webhook Logs` | `Log ID` | Razorpay Event ID, Event Type, Event Created At, Razorpay Subscription ID, Razorpay Payment ID, Signature Verified, Processing Status, Error Message, Processed At |
| 11 | `Opportunities` | `Opportunity ID` (`GRX-OPP-XXXXX`) | Title, Description, Category, Source URL, Application URL, Eligibility Criteria, Min Age, Max Age, Education Levels, Classes/Courses, Streams, States, Districts, Deadline, Priority (`normal`/`important`/`urgent`), Published, Published At |
| 12 | `Notification Queue` | `Queue ID` | Member ID, Student ID, Opportunity ID, Batch Key, Notification Type, Channel (`whatsapp`), Recipient Contact, Template Name, Status, Retry Count, Scheduled For, Sent At, Last Error |
| 13 | `Notification Logs` | `Log ID` | Queue ID, Member ID, Student ID, Opportunity ID, Batch Key, Channel, Provider, Template Name, Provider Message ID, Delivery Status, Error Message, Created At |
| 14 | `Communication Consents` | `Consent ID` | Lead ID, Member ID, Family ID, Consent Type, Granted, Source, Policy Version, Granted At, Opted Out At |
| 15 | `CRM Sync Logs` | `Sync ID` | Outbox ID, Sheet Tab, Record Business ID, Operation, Sync Status, Error Message, Synced At |
