# GrowX Google Sheets Setup Guide (2 Separate Google Sheets)

Both GrowX forms save to **two completely separate Google Sheets** so your Signup Popup leads and Detailed Family Profiles never mix:

1. **Google Sheet #1 — GrowX Student Profile Form (`/family-profile`)**
   - Script file: `google-apps-script/student-profile-form-google-sheet.gs`
   - Env variable: `GOOGLE_SHEETS_WEBAPP_URL` (and `VITE_GOOGLE_SHEETS_WEBAPP_URL` for static hosting)
   - Creates **7 clean tabs** linked by `Family ID` (`GRX-FAM-0001`), `Payment ID`, and `Timestamp`:
     1. `Families`
     2. `Family & Alternate Contacts`
     3. `Student Profiles`
     4. `Interests`
     5. `Disability Details`
     6. `Communication Preferences`
     7. `Consent Records`

2. **Google Sheet #2 — GrowX Popup Form Leads (`Join GrowX` Popup)**
   - Script file: `google-apps-script/popup-form-google-sheet.gs`
   - Env variable: `POPUP_GOOGLE_SHEETS_WEBAPP_URL`
   - Creates the **`Popup Leads`** tab with `Lead #` (`GRX-LEAD-0001`), `Registration ID`, `Full Name`, `Email`, `WhatsApp Number (10-digit max)`, `Students in Family`, `User Type`, `Payment Status`, `Marketing Consent`, and UTM tracking columns.

---

## Step-by-Step Setup (Repeat for Each Sheet)

### Sheet #1: Student Profile Form
1. Go to [sheets.new](https://sheets.new) and rename it **GrowX Student Profiles**.
2. Click **Extensions → Apps Script**.
3. Delete any default code and paste the full contents of `google-apps-script/student-profile-form-google-sheet.gs`.
4. Click **Save**, select `setupGrowXFamilySheets` from the function dropdown, and click **Run** once (authorize permissions when prompted).
5. Click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. Copy the generated `https://script.google.com/macros/s/.../exec` URL and set:
   ```env
   GOOGLE_SHEETS_WEBAPP_URL="https://script.google.com/macros/s/.../exec"
   VITE_GOOGLE_SHEETS_WEBAPP_URL="https://script.google.com/macros/s/.../exec"
   ```

### Sheet #2: Popup Form Leads
1. Go to [sheets.new](https://sheets.new) and create a **second** Google Sheet named **GrowX Popup Form Leads**.
2. Click **Extensions → Apps Script**.
3. Delete any default code and paste the full contents of `google-apps-script/popup-form-google-sheet.gs`.
4. Click **Save**, select `setupGrowXPopupSheet` from the function dropdown, and click **Run** once.
5. Click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. Copy the generated Web App URL and set:
   ```env
   POPUP_GOOGLE_SHEETS_WEBAPP_URL="https://script.google.com/macros/s/.../exec"
   ```
7. Restart your server (or redeploy on Hostinger) so the new environment variables take effect.
