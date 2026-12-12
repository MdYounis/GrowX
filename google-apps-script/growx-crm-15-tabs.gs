/**
 * GrowX by Wavorz Services — 15-Tab Google Sheets Operational CRM Script
 *
 * Setup:
 * 1. Open your GrowX CRM Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this file and run `setupGrowXCrmWorkbook()` once to initialize all 15 tabs.
 * 3. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone)
 *    OR connect Make.com Google Sheets modules directly to these exact 15 tab names & columns.
 *
 * PRIVACY RULE:
 * - Disability & medical details are STRICTLY EXCLUDED from this workbook and never stored here.
 * - Alternate Contacts include `Messaging Allowed = FALSE` so they are never auto-messaged.
 */

var GROWX_CRM_TABS = {
  'Leads': [
    'Lead ID', 'Created At', 'Full Name', 'Email', 'Country Code', 'WhatsApp Number',
    'WhatsApp E164', 'Students in Family', 'Who You Are', 'Lead Status',
    'Marketing Consent', 'Landing Page Source', 'UTM Source', 'UTM Medium',
    'UTM Campaign', 'UTM Term', 'UTM Content', 'Updated At'
  ],
  'Members': [
    'Member ID', 'Lead ID', 'Full Name', 'Email', 'WhatsApp E164',
    'Membership Status', 'Profile Completed', 'Profile Completed At',
    'Welcome WhatsApp Sent At', 'Created At', 'Updated At'
  ],
  'Families': [
    'Family ID', 'Member ID', 'Lead ID', 'Payment Reference', 'Filled By',
    'Registered Name', 'Registered WhatsApp', 'Registered Email',
    'Total Students Declared', 'Students Submitted Count', 'State / UT',
    'District', 'City / Town / Village', 'PIN Code', 'Primary Contact Person',
    'Suitable Contact Time', 'Preferred Language', 'Communication Mediums',
    'Update Frequency', 'Promotional Consent', 'Created At', 'Updated At'
  ],
  'Parents & Guardians': [
    'Record ID', 'Family ID', 'Member ID', 'Role', 'Full Name',
    'Relation Label', 'Mobile', 'WhatsApp Available', 'Email', 'Occupation', 'Created At'
  ],
  'Alternate Contacts': [
    'Record ID', 'Family ID', 'Slot', 'Full Name', 'Relation',
    'Mobile', 'WhatsApp Available', 'Messaging Allowed', 'Created At'
  ],
  'Students': [
    'Student ID', 'Family ID', 'Member ID', 'Student Index', 'Full Name',
    'Relation', 'DOB', 'Age Group', 'Gender', 'Current Education',
    'Class 11/12 Stream', 'College Course', 'Current Year/Semester',
    'Institution Name', 'Board / University', 'Expected Passing Year',
    'Student Mobile', 'Student Email', 'Speaks English Fluently',
    'Wants to Learn English', 'Info Types', 'Skills to Learn',
    'Main Goal', 'Skill Level', 'Weekly Learning Time', 'Created At'
  ],
  'Memberships': [
    'Membership ID', 'Member ID', 'Subscription ID', 'Plan Code',
    'Amount (INR)', 'Currency', 'Status', 'Activated At',
    'Current Period Start', 'Current Period End', 'Paused At',
    'Cancelled At', 'Last Verified Payment At', 'Updated At'
  ],
  'Payments': [
    'Payment ID', 'Lead ID', 'Member ID', 'Subscription ID',
    'Razorpay Payment ID', 'Razorpay Subscription ID', 'Razorpay Order ID',
    'Amount (INR)', 'Currency', 'Method', 'Status', 'Verified Via',
    'Failure Reason', 'Verified At', 'Created At'
  ],
  'Subscriptions': [
    'Subscription ID', 'Lead ID', 'Member ID', 'Razorpay Customer ID',
    'Razorpay Subscription ID', 'Razorpay Plan ID', 'Amount (INR)', 'Currency',
    'Status', 'Paid Count', 'Total Count', 'Current Start', 'Current End',
    'Charge At', 'Ended At', 'Last Event At', 'Updated At'
  ],
  'Webhook Logs': [
    'Log ID', 'Razorpay Event ID', 'Event Type', 'Event Created At',
    'Razorpay Subscription ID', 'Razorpay Payment ID', 'Signature Verified',
    'Processing Status', 'Error Message', 'Processed At'
  ],
  'Opportunities': [
    'Opportunity ID', 'Title', 'Description', 'Category', 'Source URL',
    'Application URL', 'Eligibility Criteria', 'Min Age', 'Max Age',
    'Education Levels', 'Classes / Courses', 'Streams', 'States',
    'Districts', 'Deadline', 'Priority', 'Published', 'Published At'
  ],
  'Notification Queue': [
    'Queue ID', 'Member ID', 'Student ID', 'Opportunity ID', 'Batch Key',
    'Notification Type', 'Channel', 'Recipient Contact', 'Template Name',
    'Status', 'Retry Count', 'Scheduled For', 'Sent At', 'Last Error'
  ],
  'Notification Logs': [
    'Log ID', 'Queue ID', 'Member ID', 'Student ID', 'Opportunity ID',
    'Batch Key', 'Channel', 'Provider', 'Template Name', 'Provider Message ID',
    'Delivery Status', 'Error Message', 'Created At'
  ],
  'Communication Consents': [
    'Consent ID', 'Lead ID', 'Member ID', 'Family ID', 'Consent Type',
    'Granted', 'Source', 'Policy Version', 'Granted At', 'Opted Out At'
  ],
  'CRM Sync Logs': [
    'Sync ID', 'Outbox ID', 'Sheet Tab', 'Record Business ID',
    'Operation', 'Sync Status', 'Error Message', 'Synced At'
  ]
};

function setupGrowXCrmWorkbook() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(GROWX_CRM_TABS).forEach(function (tabName) {
    var sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }
    var headers = GROWX_CRM_TABS[tabName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  });
}

function safeCell(val) {
  if (val === null || val === undefined) return '';
  var str = Array.isArray(val) ? val.join(', ') : String(val);
  // Prevent Google Sheets formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function upsertRowByKey(sheet, keyColIndex, businessKey, rowValues) {
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2 && businessKey) {
    var existingKeys = sheet.getRange(2, keyColIndex, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingKeys.length; i++) {
      if (String(existingKeys[i][0]).trim() === String(businessKey).trim()) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues.map(safeCell)]);
        return 'update';
      }
    }
  }
  sheet.appendRow(rowValues.map(safeCell));
  return 'insert';
}

function logCrmSync(ss, tabName, businessId, op, status, errorMsg) {
  var logSheet = ss.getSheetByName('CRM Sync Logs');
  if (!logSheet) return;
  logSheet.appendRow([
    'SYNC-' + new Date().getTime(),
    '',
    tabName,
    businessId,
    op,
    status,
    errorMsg || '',
    new Date().toISOString()
  ].map(safeCell));
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupGrowXCrmWorkbook();
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var payload = JSON.parse(e.postData.contents);
    // Explicitly strip any accidental disability fields for privacy compliance
    delete payload.disabilityDetails;
    delete payload.disability_details;

    var nowIso = new Date().toISOString();
    var familyId = payload.family_code || ('GRX-FAM-' + String(ss.getSheetByName('Families').getLastRow()).padStart(5, '0'));

    if (payload.families) {
      var f = payload.families;
      var comm = payload.communication_preferences || payload.communicationPreferences || {};
      var famOp = upsertRowByKey(ss.getSheetByName('Families'), 1, familyId, [
        familyId, payload.member_code || '', payload.lead_code || '',
        payload.payment_reference || payload.paymentId || '', f.filledBy || '',
        f.registeredName || '', f.registeredWhatsapp || '', f.registeredEmail || '',
        f.totalStudentsDeclared || '', f.studentsSubmittedCount || '',
        f.stateUt || '', f.district || '', f.cityTownVillage || '', f.pinCode || '',
        f.primaryContactPerson || '', f.suitableContactTime || '',
        comm.preferredLanguage || '', comm.communicationMediums || [],
        comm.updateFrequency || '', comm.promotionalConsent || 'Nahi',
        payload.submitted_at || nowIso, nowIso
      ]);
      logCrmSync(ss, 'Families', familyId, famOp, 'success', '');

      // Alternate Contacts (ALWAYS Messaging Allowed = FALSE)
      var altSheet = ss.getSheetByName('Alternate Contacts');
      (payload.alternate_contacts || payload.alternateContacts || []).forEach(function (c, idx) {
        var altId = familyId + '-ALT-' + (c.slot || idx + 1);
        upsertRowByKey(altSheet, 1, altId, [
          altId, familyId, c.slot || idx + 1, c.name || '', c.relation || '',
          c.mobile || '', c.whatsappAvailable || '', 'FALSE', nowIso
        ]);
      });

      // Students (one row per distinct Student ID)
      var stuSheet = ss.getSheetByName('Students');
      var interestsList = payload.interests || [];
      (payload.students || payload.studentProfiles || []).forEach(function (s, idx) {
        var stuCode = s.student_code || (familyId + '-STU-' + (idx + 1));
        var interest = interestsList[idx] || {};
        upsertRowByKey(stuSheet, 1, stuCode, [
          stuCode, familyId, payload.member_code || '', s.studentIndex || idx + 1,
          s.fullName || '', s.relation || '', s.dob || '', s.ageGroup || '', s.gender || '',
          s.currentEducation || '', s.class11Or12Stream || '', s.collegeCourseName || '',
          s.currentYearOrSemester || '', s.institutionName || '', s.boardOrUniversity || '',
          s.expectedPassingYear || '', s.studentMobile || '', s.studentEmail || '',
          s.speaksEnglishFluently || s.speaks_english_fluently || '',
          s.wantsToLearnEnglish || s.wants_to_learn_english || '',
          interest.infoTypes || [], interest.skillsToLearn || [],
          interest.mainGoal || '', interest.currentSkillLevel || '',
          interest.weeklyLearningTime || '', nowIso
        ]);
      });
    }

    return ContentService
      .createTextOutput(JSON.stringify({ success: true, familyId: familyId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
