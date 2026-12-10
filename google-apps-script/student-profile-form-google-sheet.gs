/**
 * ============================================================================
 * GrowX by Wavorz Services (wavorzservices.com)
 * GOOGLE SHEET #1 — Family & Student Profile Form (7 Clean Tabs)
 * ============================================================================
 *
 * SETUP:
 * 1. Create a Google Sheet named: "GrowX Family & Student Profiles"
 * 2. Open Extensions -> Apps Script -> paste this entire file into Code.gs
 * 3. Run `setupGrowXFamilySheets()` ONCE to create & style all 7 tabs
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Copy the Web App URL into GOOGLE_SHEETS_WEBAPP_URL (and VITE_GOOGLE_SHEETS_WEBAPP_URL)
 */

var FAMILY_TABS = {
  FAMILIES: 'Families',
  ALTERNATE_CONTACTS: 'Family & Alternate Contacts',
  STUDENT_PROFILES: 'Student Profiles',
  INTERESTS: 'Interests',
  DISABILITY_DETAILS: 'Disability Details',
  COMMUNICATION_PREFERENCES: 'Communication Preferences',
  CONSENT_RECORDS: 'Consent Records',
};

var FAMILY_HEADERS = {
  'Families': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Filled By',
    'Registered Name',
    'Registered WhatsApp (10-digit)',
    'Registered Email',
    'Total Students Declared',
    'Students Submitted Count',
    'State / UT',
    'District',
    'City / Town / Village',
    'PIN Code',
    'Primary Contact Person',
    'Suitable Contact Time',
  ],
  'Family & Alternate Contacts': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Alternate Slot',
    'Contact Name',
    'Relation with Student',
    'Mobile Number (10-digit)',
    'WhatsApp Available',
  ],
  'Student Profiles': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Student #',
    'Full Name',
    'Relation with Account Holder',
    'Date of Birth',
    'Age Group',
    'Gender',
    'Current Education / Class / Level',
    'Class 11/12 Stream',
    'College Course / Degree / Branch',
    'Current Year / Semester',
    'School / College / Institute Name',
    'Board / University',
    'Expected Passing Year',
    'Student Mobile (10-digit)',
    'Student Email',
  ],
  'Interests': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Student #',
    'Student Name',
    'Information Types',
    'Skills To Learn',
    'Main Goal',
    'Current Skill Level',
    'Weekly Learning Time',
  ],
  'Disability Details': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Has Disability',
    'Affected Family Members',
    'Affected Member Name',
    'Disability / Difficulty Types',
    'Certificate / UDID Status',
    'Wants Disability Schemes Info',
    'Special Assistance Note',
  ],
  'Communication Preferences': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Preferred Language',
    'Communication Mediums',
    'Update Categories',
    'Update Frequency',
    'Promotional Updates Consent',
  ],
  'Consent Records': [
    'Family ID',
    'Timestamp',
    'Payment ID',
    'Single Final Consent Confirmed',
    'Privacy Policy URL',
    'Terms URL',
  ],
};

function sanitizeCellValue_(val) {
  if (val === null || val === undefined) return '';
  if (Array.isArray(val)) {
    return sanitizeCellValue_(val.join(', '));
  }
  var str = String(val).replace(/[\r\n\t]+/g, ' ').trim();
  if (/^[=+\-@]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function getOrCreateSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange
      .setBackground('#2D1B69')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('left')
      .setWrap(true);
    sheet.setFrozenRows(1);
    for (var col = 1; col <= headers.length; col++) {
      sheet.setColumnWidth(col, 175);
    }
  }
  return sheet;
}

/**
 * Run once from Apps Script editor to initialize all 7 tabs with GrowX styling.
 */
function setupGrowXFamilySheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tabNames = [
    FAMILY_TABS.FAMILIES,
    FAMILY_TABS.ALTERNATE_CONTACTS,
    FAMILY_TABS.STUDENT_PROFILES,
    FAMILY_TABS.INTERESTS,
    FAMILY_TABS.DISABILITY_DETAILS,
    FAMILY_TABS.COMMUNICATION_PREFERENCES,
    FAMILY_TABS.CONSENT_RECORDS,
  ];
  for (var i = 0; i < tabNames.length; i++) {
    getOrCreateSheet_(ss, tabNames[i], FAMILY_HEADERS[tabNames[i]]);
  }
  return 'All 7 GrowX Family Profile sheets are ready.';
}

function generateNextFamilyId_(familiesSheet) {
  var lastRow = familiesSheet.getLastRow();
  var nextNumber = Math.max(1, lastRow); // Row 1 is header, so 1st data row => 1
  return 'GRX-FAM-' + String(nextNumber).padStart(4, '0');
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function doGet() {
  return jsonOutput_({
    status: 'ok',
    service: 'GrowX Family & Student Profile Sheet Web App (7 Tabs)',
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    if (
      !payload ||
      !payload.families ||
      !payload.studentProfiles ||
      !payload.studentProfiles.length ||
      !payload.consentRecords ||
      !payload.consentRecords.confirmSingleConsent
    ) {
      return jsonOutput_({
        success: false,
        error: 'Invalid or incomplete family profile payload.',
      });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var familiesSheet = getOrCreateSheet_(ss, FAMILY_TABS.FAMILIES, FAMILY_HEADERS[FAMILY_TABS.FAMILIES]);
    var altSheet = getOrCreateSheet_(ss, FAMILY_TABS.ALTERNATE_CONTACTS, FAMILY_HEADERS[FAMILY_TABS.ALTERNATE_CONTACTS]);
    var studentSheet = getOrCreateSheet_(ss, FAMILY_TABS.STUDENT_PROFILES, FAMILY_HEADERS[FAMILY_TABS.STUDENT_PROFILES]);
    var interestSheet = getOrCreateSheet_(ss, FAMILY_TABS.INTERESTS, FAMILY_HEADERS[FAMILY_TABS.INTERESTS]);
    var disabilitySheet = getOrCreateSheet_(ss, FAMILY_TABS.DISABILITY_DETAILS, FAMILY_HEADERS[FAMILY_TABS.DISABILITY_DETAILS]);
    var commSheet = getOrCreateSheet_(ss, FAMILY_TABS.COMMUNICATION_PREFERENCES, FAMILY_HEADERS[FAMILY_TABS.COMMUNICATION_PREFERENCES]);
    var consentSheet = getOrCreateSheet_(ss, FAMILY_TABS.CONSENT_RECORDS, FAMILY_HEADERS[FAMILY_TABS.CONSENT_RECORDS]);

    var familyId = generateNextFamilyId_(familiesSheet);
    var timestamp = payload.submittedAt || new Date().toISOString();
    var paymentId = sanitizeCellValue_(payload.paymentId || '');

    // 1. Families
    var f = payload.families;
    familiesSheet.appendRow([
      familyId,
      timestamp,
      paymentId,
      sanitizeCellValue_(f.filledBy),
      sanitizeCellValue_(f.registeredName),
      sanitizeCellValue_(f.registeredWhatsapp),
      sanitizeCellValue_(f.registeredEmail),
      sanitizeCellValue_(f.totalStudentsDeclared),
      Number(f.studentsSubmittedCount || payload.studentProfiles.length),
      sanitizeCellValue_(f.stateUt),
      sanitizeCellValue_(f.district),
      sanitizeCellValue_(f.cityTownVillage),
      sanitizeCellValue_(f.pinCode),
      sanitizeCellValue_(f.primaryContactPerson),
      sanitizeCellValue_(f.suitableContactTime),
    ]);

    // 2. Family & Alternate Contacts (only rows where provided)
    var altList = Array.isArray(payload.alternateContacts) ? payload.alternateContacts : [];
    for (var a = 0; a < altList.length; a++) {
      var alt = altList[a];
      altSheet.appendRow([
        familyId,
        timestamp,
        paymentId,
        Number(alt.slot || a + 1),
        sanitizeCellValue_(alt.name),
        sanitizeCellValue_(alt.relation),
        sanitizeCellValue_(alt.mobile),
        sanitizeCellValue_(alt.whatsappAvailable),
      ]);
    }

    // 3. Student Profiles
    for (var s = 0; s < payload.studentProfiles.length; s++) {
      var st = payload.studentProfiles[s];
      studentSheet.appendRow([
        familyId,
        timestamp,
        paymentId,
        Number(st.studentIndex || s + 1),
        sanitizeCellValue_(st.fullName),
        sanitizeCellValue_(st.relation),
        sanitizeCellValue_(st.dob),
        sanitizeCellValue_(st.ageGroup),
        sanitizeCellValue_(st.gender),
        sanitizeCellValue_(st.currentEducation),
        sanitizeCellValue_(st.class11Or12Stream),
        sanitizeCellValue_(st.collegeCourseName),
        sanitizeCellValue_(st.currentYearOrSemester),
        sanitizeCellValue_(st.institutionName),
        sanitizeCellValue_(st.boardOrUniversity),
        sanitizeCellValue_(st.expectedPassingYear),
        sanitizeCellValue_(st.studentMobile),
        sanitizeCellValue_(st.studentEmail),
      ]);
    }

    // 4. Interests
    var interests = Array.isArray(payload.interests) ? payload.interests : [];
    for (var i = 0; i < interests.length; i++) {
      var item = interests[i];
      interestSheet.appendRow([
        familyId,
        timestamp,
        paymentId,
        Number(item.studentIndex || i + 1),
        sanitizeCellValue_(item.studentName),
        sanitizeCellValue_(item.infoTypes),
        sanitizeCellValue_(item.skillsToLearn),
        sanitizeCellValue_(item.mainGoal),
        sanitizeCellValue_(item.currentSkillLevel),
        sanitizeCellValue_(item.weeklyLearningTime),
      ]);
    }

    // 5. Disability Details
    var d = payload.disabilityDetails || {};
    disabilitySheet.appendRow([
      familyId,
      timestamp,
      paymentId,
      sanitizeCellValue_(d.hasDisability),
      sanitizeCellValue_(d.affectedMembers),
      sanitizeCellValue_(d.affectedMemberName),
      sanitizeCellValue_(d.disabilityTypes),
      sanitizeCellValue_(d.disabilityCertificateStatus),
      sanitizeCellValue_(d.wantsDisabilitySchemesInfo),
      sanitizeCellValue_(d.specialAssistanceNote),
    ]);

    // 6. Communication Preferences
    var c = payload.communicationPreferences || {};
    commSheet.appendRow([
      familyId,
      timestamp,
      paymentId,
      sanitizeCellValue_(c.preferredLanguage),
      sanitizeCellValue_(c.communicationMediums),
      sanitizeCellValue_(c.updateTypes),
      sanitizeCellValue_(c.updateFrequency),
      sanitizeCellValue_(c.promotionalConsent),
    ]);

    // 7. Consent Records (single streamlined consent confirmation)
    var cr = payload.consentRecords || {};
    consentSheet.appendRow([
      familyId,
      timestamp,
      paymentId,
      cr.confirmSingleConsent ? 'YES' : 'NO',
      sanitizeCellValue_(cr.privacyPolicyUrl || 'https://wavorzservices.com/privacy-policy'),
      sanitizeCellValue_(cr.termsUrl || 'https://wavorzservices.com/terms-and-conditions'),
    ]);

    return jsonOutput_({
      success: true,
      familyId: familyId,
    });
  } catch (err) {
    return jsonOutput_({
      success: false,
      error: String(err && err.message ? err.message : err),
    });
  } finally {
    lock.releaseLock();
  }
}
