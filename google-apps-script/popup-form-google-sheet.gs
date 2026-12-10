/**
 * ============================================================================
 * GrowX by Wavorz Services (wavorzservices.com)
 * GOOGLE SHEET #2 — Signup Popup Form Leads (Separate Dedicated Sheet)
 * ============================================================================
 *
 * SETUP:
 * 1. Create a SEPARATE Google Sheet named: "GrowX Signup Popup Leads"
 * 2. Open Extensions -> Apps Script -> paste this entire file into Code.gs
 * 3. Run `setupGrowXPopupSheet()` ONCE to create & style the "Popup Leads" tab
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Copy the Web App URL into POPUP_GOOGLE_SHEETS_WEBAPP_URL in your server .env
 */

var POPUP_SHEET_NAME = 'Popup Leads';

var POPUP_HEADERS = [
  'Lead #',
  'Timestamp',
  'Registration ID',
  'Full Name',
  'Email',
  'Country Code',
  'WhatsApp Number (10-digit max)',
  'WhatsApp (E.164)',
  'Students in Family',
  'User Type',
  'Payment Status',
  'Membership Active',
  'Marketing Consent',
  'Marketing Consent Timestamp',
  'Landing Page Source',
  'UTM Source',
  'UTM Medium',
  'UTM Campaign',
  'UTM Term',
  'UTM Content',
];

function sanitizePopupCell_(val) {
  if (val === null || val === undefined) return '';
  var str = String(val).replace(/[\r\n\t]+/g, ' ').trim();
  if (/^[=+\-@]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function getOrCreatePopupSheet_(ss) {
  var sheet = ss.getSheetByName(POPUP_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(POPUP_SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(POPUP_HEADERS);
    var headerRange = sheet.getRange(1, 1, 1, POPUP_HEADERS.length);
    headerRange
      .setBackground('#2D1B69')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('left')
      .setWrap(true);
    sheet.setFrozenRows(1);
    for (var col = 1; col <= POPUP_HEADERS.length; col++) {
      sheet.setColumnWidth(col, 170);
    }
  }
  return sheet;
}

/**
 * Run once from Apps Script editor to initialize the "Popup Leads" tab.
 */
function setupGrowXPopupSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  getOrCreatePopupSheet_(ss);
  return 'GrowX Popup Leads sheet is ready.';
}

function popupJsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function doGet() {
  return popupJsonOutput_({
    status: 'ok',
    service: 'GrowX Signup Popup Leads Sheet Web App',
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    if (!payload || !payload.full_name || !payload.whatsapp_number) {
      return popupJsonOutput_({
        success: false,
        error: 'Incomplete popup registration payload.',
      });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreatePopupSheet_(ss);
    var leadNumber = 'GRX-LEAD-' + String(Math.max(1, sheet.getLastRow())).padStart(4, '0');
    var timestamp = payload.submission_timestamp || new Date().toISOString();

    sheet.appendRow([
      leadNumber,
      timestamp,
      sanitizePopupCell_(payload.registration_id),
      sanitizePopupCell_(payload.full_name),
      sanitizePopupCell_(payload.email),
      sanitizePopupCell_(payload.country_code),
      sanitizePopupCell_(payload.whatsapp_number),
      sanitizePopupCell_(payload.whatsapp_e164),
      sanitizePopupCell_(payload.students_in_family),
      sanitizePopupCell_(payload.user_type),
      sanitizePopupCell_(payload.payment_status || 'pending_payment'),
      payload.membership_active ? 'YES' : 'NO',
      payload.marketing_consent ? 'YES' : 'NO',
      sanitizePopupCell_(payload.marketing_consent_timestamp || ''),
      sanitizePopupCell_(payload.landing_page_source || '/'),
      sanitizePopupCell_(payload.utm_source || ''),
      sanitizePopupCell_(payload.utm_medium || ''),
      sanitizePopupCell_(payload.utm_campaign || ''),
      sanitizePopupCell_(payload.utm_term || ''),
      sanitizePopupCell_(payload.utm_content || ''),
    ]);

    return popupJsonOutput_({
      success: true,
      leadId: leadNumber,
      registration_id: payload.registration_id || '',
    });
  } catch (err) {
    return popupJsonOutput_({
      success: false,
      error: String(err && err.message ? err.message : err),
    });
  } finally {
    lock.releaseLock();
  }
}
