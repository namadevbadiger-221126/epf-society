/*
 * Spreadsheet connection layer for the EPF Society portal.
 * Target: the existing "Copy of EPF Society – Master Database" workbook.
 * Portal workflows use the existing Master Database tabs. The integrated
 * sanction module creates its two tracking tabs in that same workbook.
 */

const EPF_PORTAL_SHEETS = {
  MEMBERS: 'Members',
  MEMBERSHIP_APPLICATIONS: 'Membership Applications',
  LOAN_APPLICATIONS: 'Loan Applications',
  LOANS: 'Loans',
  NOMINEES: 'Nominees',
  SHARE_TRANSACTIONS: 'Share Transactions',
  LOAN_TRANSACTIONS: 'Loan Transactions',
  LOAN_ACCOUNT_LEDGER: 'Loan Account Ledger',
  RECEIPTS: 'Receipts',
  PAYMENTS: 'Payments',
  DOCUMENTS: 'Documents',
  MEMBER_REQUESTS: 'Member requests',
  USERS: 'Users & Access',
  SETTINGS: 'Society Settings',
  PAYMENT_INTIMATIONS: 'Payment Intimations',
  PAYMENT_ALLOCATIONS: 'Payment Allocations',
  PAYMENT_CREDITS: 'Member Payment Credits',
  JOURNAL: 'Journal',
  LOAN_FUND_REGISTER: 'Loan Fund Register'
};

// Regular loans may be paid in two spells.  These limits are enforced on the
// server as well as described on the administrator screen; Festival Advance
// remains a separate one-time product and is not subject to this cap.
const EPF_REGULAR_DISBURSEMENT_CAP_ = 500000;
const EPF_SECOND_SPELL_WAIT_DAYS_ = 30;

// Opened once per server call and reused (20-12-2026, speed): opening the file
// again for every sheet read cost noticeable time on each save. The object is
// the live spreadsheet, so writes made during the call are seen as usual.
let EPF_SPREADSHEET_CACHE_ = null;
function epfGetSpreadsheet_() {
  if (!EPF_SPREADSHEET_CACHE_) EPF_SPREADSHEET_CACHE_ = epfWatchWrites_(epfOpenById_('18ysWWxadLCcOMO9DqyK-BIwGrcZJvQiY61HVW-v3k7Q'));
  return EPF_SPREADSHEET_CACHE_;
}

// Speed (20-12-2026): within one server call a sheet is read in full only
// once until something is written. To make that safe whichever code writes,
// the Master Database object is wrapped: any change made through it or
// through a sheet or range taken from it (set…, clear…, delete…, insert…,
// append…) first empties the read cache. Values are never kept between calls.
const EPF_WATCH_TARGET_ = typeof WeakMap === 'function' ? new WeakMap() : null;
const EPF_WRITE_METHOD_ = /^(set|clear|delete|insert|append|copy|move|sort|remove|merge|auto|hide|show|activate|protect|trim|create|randomi[sz]e|shift|check|uncheck|break|add|duplicate|group|ungroup|collapse|expand|flush)/;
function epfWatchWrites_(target) {
  if (!target || typeof target !== 'object' || typeof Proxy !== 'function' || !EPF_WATCH_TARGET_) return target;
  const wrap = function (value) {
    if (Array.isArray(value)) return value.length && value[0] && typeof value[0] === 'object' && typeof value[0].getRange === 'function' ? value.map(epfWatchWrites_) : value;
    if (value && typeof value === 'object' && (typeof value.getRange === 'function' || typeof value.setValue === 'function' || typeof value.getSheetByName === 'function')) return epfWatchWrites_(value);
    return value;
  };
  const unwrap = function (value) { return value && typeof value === 'object' && EPF_WATCH_TARGET_.has(value) ? EPF_WATCH_TARGET_.get(value) : value; };
  const proxy = new Proxy(target, {
    get: function (t, prop) {
      const v = t[prop];
      if (typeof v !== 'function') return v;
      return function () {
        if (EPF_WRITE_METHOD_.test(String(prop))) epfCacheDirty_();
        const args = Array.prototype.map.call(arguments, unwrap);
        return wrap(v.apply(t, args));
      };
    }
  });
  EPF_WATCH_TARGET_.set(proxy, target);
  return proxy;
}
/* V60 parity: epfAnnouncementRecords_ */
function epfAnnouncementRecords_(includeInactive) {
  const fields = ['Announcement ID', 'Title', 'Message', 'Start Date', 'End Date', 'Status'];
  const dateOnly = function (value) {
    if (value == null || value === '') return null;
    if (value instanceof Date && !isNaN(value.getTime())) {
      return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    if (typeof value === 'number' && isFinite(value)) {
      // Sheets stores date-only cells as days since 30-Dec-1899. Treating
      // that serial as JavaScript milliseconds makes every announcement look
      // like a date in 1970 and incorrectly marks it expired.
      const serial = Math.floor(value);
      if (serial > 20000 && serial < 100000) return new Date(1899, 11, 30 + serial);
      return null;
    }
    const text = String(value).trim();
    let match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
    const parsed = new Date(text);
    return isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  };
  const mapRecord = function (row, source) {
    const title = source === 'tab'
      ? epfReadCell_(row, 'Title')
      : String(epfReadCell_(row, 'Setting Name') || '').replace(/^announcement\s*:\s*/i, '').trim();
    return {
      'Announcement ID': epfReadCell_(row, source === 'tab' ? 'Announcement ID' : 'Setting ID'),
      'Title': title,
      'Message': source === 'tab' ? epfReadCell_(row, 'Message') : epfReadCell_(row, 'Setting Value'),
      'Start Date': source === 'tab' ? epfReadCell_(row, 'Start Date') : epfReadCell_(row, 'Effective From'),
      'End Date': source === 'tab' ? epfReadCell_(row, 'End Date') : epfReadCell_(row, 'Effective To'),
      'Status': epfReadCell_(row, 'Status')
    };
  };
  const tab = epfReadTable_('Announcements', false);
  const settings = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true).records;
  const records = [];
  if (tab.sheet) tab.records.forEach(function (row) { records.push(mapRecord(row, 'tab')); });
  settings.filter(function (row) { return epfContainsAny_(epfReadCell_(row, 'Setting Name'), ['announcement']); }).forEach(function (row) {
    const mapped = mapRecord(row, 'settings');
    if (!records.some(function (item) { return String(item['Announcement ID'] || '') === String(mapped['Announcement ID'] || '') && String(item.Title || '') === String(mapped.Title || ''); })) records.push(mapped);
  });
  if (includeInactive) return records;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return records.filter(function (row) {
    const status = epfNormalize_(row.Status);
    if (status && ['active', 'published', 'current'].indexOf(status) < 0) return false;
    const start = dateOnly(row['Start Date']);
    const end = dateOnly(row['End Date']);
    return (!start || start.getTime() <= today.getTime()) && (!end || end.getTime() >= today.getTime());
  });
}

/* V60 parity: epfSubmitMemberDetailsUpdateValidated_ */
function epfSubmitMemberDetailsUpdateValidated_(member, payload) {
  const data = payload || {};
  if (String(data.detailsUpdateConfirmation) !== 'true') throw new Error('Confirm the details update request before submitting.');
  const memberDetails = {
    epfoJoiningDate: String(data.epfoJoiningDate || '').trim(),
    societyAdmissionDate: String(data.societyAdmissionDate || '').trim(),
    basicSalary: String(data.basicSalary == null ? '' : data.basicSalary).trim(),
    payMatrixLevel: String(data.payMatrixLevel || '').trim(),
    payMatrixCell: String(data.payMatrixCell || '').trim(),
    retirementDate: String(data.retirementDate || '').trim(),
    maritalStatus: String(data.maritalStatus || '').trim()
  };
  const nominee = {
    nomineeName: String(data.nomineeName || '').trim(),
    nomineeGender: String(data.nomineeGender || '').trim(),
    nomineeDob: String(data.nomineeDob || '').trim(),
    nomineeRelationship: String(data.nomineeRelationship || '').trim(),
    nomineeMobile: String(data.nomineeMobile || '').trim(),
    nomineeEmail: String(data.nomineeEmail || '').trim(),
    nomineeAddress: String(data.nomineeAddress || '').trim(),
    nomineeGuardianName: String(data.nomineeGuardianName || '').trim(),
    nomineeGuardianRelationship: String(data.nomineeGuardianRelationship || '').trim(),
    nomineeShare: String(data.nomineeShare || '').trim(),
    nomineeUpdateReason: String(data.nomineeUpdateReason || '').trim(),
    maritalStatusFrom: String(data.maritalStatusFrom || '').trim(),
    maritalStatusTo: String(data.maritalStatusTo || '').trim(),
    nomineeDeathDate: String(data.nomineeDeathDate || '').trim(),
    nomineeDeathCertificateReference: String(data.nomineeDeathCertificateReference || '').trim(),
    nomineeLegalReference: String(data.nomineeLegalReference || '').trim(),
    nomineeLegalBindingAccepted: String(data.nomineeLegalBindingAccepted || '').trim(),
    nomineeFamilyExceptionAccepted: String(data.nomineeFamilyExceptionAccepted || '').trim(),
    nomineeTermsAccepted: String(data.nomineeTermsAccepted || '').trim()
  };
  const nomineeRequestFields = ['nomineeName','nomineeGender','nomineeDob','nomineeRelationship','nomineeMobile','nomineeEmail','nomineeAddress','nomineeGuardianName','nomineeGuardianRelationship','nomineeShare','nomineeUpdateReason','maritalStatusFrom','maritalStatusTo','nomineeDeathDate','nomineeDeathCertificateReference','nomineeLegalReference','nomineeLegalBindingAccepted','nomineeFamilyExceptionAccepted'];
  const hasNominee = nomineeRequestFields.some(function (key) { return !!nominee[key]; });
  const hasMemberDetails = Object.keys(memberDetails).some(function (key) { return !!memberDetails[key]; });
  const registeredMember = epfGetMemberRecord_(member.memberId);
  if (!registeredMember) throw new Error('The member record could not be verified against the Society register.');
  const currentMaritalStatus = String(epfReadCell_(registeredMember, 'Marital Status') || '').trim();
  const maritalTransition = epfCanonicalMaritalStatus_(currentMaritalStatus) + '>' + epfCanonicalMaritalStatus_(memberDetails.maritalStatus);
  const maritalStatusChanged = !!memberDetails.maritalStatus && epfCanonicalMaritalStatus_(memberDetails.maritalStatus) !== epfCanonicalMaritalStatus_(currentMaritalStatus);
  if (!hasMemberDetails && !hasNominee) throw new Error('Enter at least one member or nominee detail to update.');
  if (maritalStatusChanged) {
    if (currentMaritalStatus && ['single>married','divorced>married','widowed>married','married>divorced','married>widowed'].indexOf(maritalTransition) < 0) throw new Error('The online status-change workflow supports Single to Married, Divorced/Widowed to Married after remarriage, or Married to Divorced/Widowed. Contact the Society office for another status change.');
    if (!hasNominee) throw new Error('A marital-status change must be submitted with the related nominee request and supporting reason for Society review.');
  }
  ['epfoJoiningDate', 'societyAdmissionDate', 'retirementDate'].forEach(function (field) {
    if (memberDetails[field] && isNaN(new Date(memberDetails[field] + 'T00:00:00').getTime())) throw new Error('Enter valid dates for the member service and retirement details.');
  });
  memberDetails.basicSalary = epfMemberDetailsBasicSalary_(memberDetails);
  if (memberDetails.maritalStatus && ['single','married','divorced','widowed'].indexOf(epfNormalize_(memberDetails.maritalStatus)) < 0) throw new Error('Select a valid marital status.');
  if (hasNominee) {
    const activeNominees = epfMemberNomineeRows_(member.memberId, true);
    if (activeNominees.length > 1) throw new Error('Several active nominees are recorded. Use “Add nominees or change shares” to submit the complete allocation for Society review.');
    const existing = activeNominees[0] || null;
    if (existing) {
      const saved = epfNomineeDisplay_(existing);
      const savedFields = {
        nomineeName:'Nominee Name', nomineeGender:'Gender', nomineeDob:'Date of Birth', nomineeRelationship:'Relationship',
        nomineeMobile:'Mobile Number', nomineeEmail:'Email ID', nomineeAddress:'Address',
        nomineeGuardianName:'Guardian Name', nomineeGuardianRelationship:'Guardian Relationship',
        nomineeShare:'Nominee Share Percentage'
      };
      Object.keys(savedFields).forEach(function (key) {
        if (!nominee[key]) {
          const savedValue = saved[savedFields[key]];
          nominee[key] = key === 'nomineeDob' ? epfDateInputValue_(savedValue) : String(savedValue == null ? '' : savedValue).trim();
        }
      });
    }
    ['nomineeName','nomineeRelationship','nomineeMobile','nomineeEmail'].forEach(function (field) {
      if (!nominee[field]) throw new Error('Complete the nominee name, relationship, mobile number, and email address.');
    });
    const effectiveMaritalStatus = memberDetails.maritalStatus || String(epfReadCell_(registeredMember, 'Marital Status') || '').trim();
    epfValidateNomineeRelationshipForMaritalStatus_(effectiveMaritalStatus, nominee.nomineeRelationship);
    if (epfNomineeFamilyExceptionRequired_(effectiveMaritalStatus, nominee.nomineeRelationship) && nominee.nomineeFamilyExceptionAccepted !== 'true') throw new Error('Confirm that the selected sibling, legal-heir, or other family nominee is supported by the relevant Society, department, or legal records.');
    const normalizedMaritalStatus = epfNormalize_(effectiveMaritalStatus);
    if ((normalizedMaritalStatus === 'divorced' || normalizedMaritalStatus === 'widowed') && nominee.nomineeLegalBindingAccepted !== 'true') throw new Error('Accept the legal and Society-record declaration for nominee requests by divorced or widowed members.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nominee.nomineeEmail)) throw new Error('Enter a valid nominee email address.');
    if (nominee.nomineeTermsAccepted !== 'true') throw new Error('Accept the nominee update terms before submitting nominee details.');
    if (activeNominees.length && !nominee.nomineeUpdateReason) throw new Error('Select the valid reason for updating the nominee already on record.');
    const firstNominationForStatusChange = maritalStatusChanged && ((['single>married','divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && nominee.nomineeUpdateReason === 'Marital status change') || (maritalTransition === 'married>divorced' && nominee.nomineeUpdateReason === 'Legal separation / divorce') || (maritalTransition === 'married>widowed' && nominee.nomineeUpdateReason === 'Nominee deceased'));
    if (!activeNominees.length && nominee.nomineeUpdateReason !== 'Initial nomination' && !firstNominationForStatusChange) throw new Error('Select Initial nomination when no nominee is currently recorded, or use the supporting reason and reference for a registered status change.');
    const validReasons = ['Initial nomination','Marital status change','Nominee attained majority','Nominee deceased','Legal separation / divorce','Correction to Society record'];
    if (validReasons.indexOf(nominee.nomineeUpdateReason) < 0) throw new Error('Select a valid reason for the nominee request.');
    if (activeNominees.length && nominee.nomineeUpdateReason === 'Initial nomination') throw new Error('Select a reason for changing the nominee already on record.');
    if (maritalStatusChanged && ['single>married','divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && nominee.nomineeUpdateReason !== 'Marital status change') throw new Error('For a Single-to-Married or remarriage status change, select Marital status change and enter the spouse as nominee.');
    if (maritalStatusChanged && maritalTransition === 'married>divorced' && nominee.nomineeUpdateReason !== 'Legal separation / divorce') throw new Error('For a Married-to-Divorced change, select Legal separation / divorce and enter the order reference.');
    if (maritalStatusChanged && maritalTransition === 'married>widowed' && nominee.nomineeUpdateReason !== 'Nominee deceased') throw new Error('For a Married-to-Widowed change, select Nominee deceased and enter the death date and certificate reference.');
    const birth = nominee.nomineeDob ? new Date(nominee.nomineeDob + (nominee.nomineeDob.length === 10 ? 'T00:00:00' : '')) : null;
    if (!birth || isNaN(birth.getTime())) throw new Error('Enter a valid nominee date of birth.');
    const savedRelationship = existing ? epfReadCell_(existing, 'Relationship') : '';
    const sameName = existing && epfNormalize_(epfReadCell_(existing, 'Nominee Name')) === epfNormalize_(nominee.nomineeName);
    const sameNominee = sameName && (epfNormalize_(savedRelationship) === epfNormalize_(nominee.nomineeRelationship) || (epfIsSpouseRelationship_(savedRelationship) && epfIsSpouseRelationship_(nominee.nomineeRelationship)));
    const isRemarriage = ['divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && nominee.nomineeUpdateReason === 'Marital status change';
    if (existing && epfIsSpouseRelationship_(epfReadCell_(existing, 'Relationship')) && !sameNominee && !isRemarriage && ['Nominee deceased','Legal separation / divorce'].indexOf(nominee.nomineeUpdateReason) < 0) throw new Error('Online spouse nominee replacement requests require a death record, legal separation/divorce evidence, or a remarriage request for Society review.');
    if (nominee.nomineeUpdateReason === 'Nominee deceased' && sameName) throw new Error('Enter the replacement nominee details. A nominee recorded as deceased cannot remain the active nominee.');
    if (nominee.nomineeUpdateReason === 'Legal separation / divorce' && sameName) throw new Error('Enter the replacement nominee details after providing the legal separation or divorce order reference.');
    if (nominee.nomineeUpdateReason === 'Nominee deceased') {
      const death = nominee.nomineeDeathDate ? new Date(nominee.nomineeDeathDate + 'T00:00:00') : null;
      if (!death || isNaN(death.getTime()) || death.getTime() > Date.now() || !nominee.nomineeDeathCertificateReference) throw new Error('Enter the nominee’s date of death and death certificate reference.');
    }
    if (nominee.nomineeUpdateReason === 'Legal separation / divorce' && !nominee.nomineeLegalReference) throw new Error('Enter the legal separation or divorce order reference.');
    if (nominee.nomineeUpdateReason === 'Marital status change') {
      if (!nominee.maritalStatusFrom || !nominee.maritalStatusTo || epfCanonicalMaritalStatus_(nominee.maritalStatusFrom) === epfCanonicalMaritalStatus_(nominee.maritalStatusTo) || epfCanonicalMaritalStatus_(nominee.maritalStatusFrom) !== epfCanonicalMaritalStatus_(currentMaritalStatus) || epfCanonicalMaritalStatus_(memberDetails.maritalStatus) !== epfCanonicalMaritalStatus_(nominee.maritalStatusTo)) throw new Error('Enter the registered and new marital status. Update the member status to the same new value.');
      const transition = epfCanonicalMaritalStatus_(nominee.maritalStatusFrom) + '>' + epfCanonicalMaritalStatus_(nominee.maritalStatusTo);
      if (['single>married','divorced>married','widowed>married','married>divorced','married>widowed'].indexOf(transition) < 0) throw new Error('The online nominee-change form supports Single to Married, Divorced/Widowed to Married after remarriage, or Married to Divorced/Widowed. Contact the Society office for another status change.');
    }
    if (nominee.nomineeUpdateReason === 'Nominee attained majority' && epfAgeOnDate_(birth, new Date()) < 18) throw new Error('Nominee attained majority can be selected only when the nominee is at least 18 years old.');
    epfValidateNomineeEmailAgainstMembers_(member.memberId, nominee.nomineeName, nominee.nomineeRelationship, nominee.nomineeEmail);
    if (activeNominees.length <= 1) nominee.nomineeShare = '100';
    if (nominee.nomineeShare && (!(Number(nominee.nomineeShare) > 0) || Number(nominee.nomineeShare) > 100 || !isFinite(Number(nominee.nomineeShare)))) throw new Error('Enter a nominee share percentage greater than zero and no more than 100.');
    if (epfAgeOnDate_(birth, new Date()) < 18) {
      if (!nominee.nomineeGuardianName || !nominee.nomineeGuardianRelationship) throw new Error('A nominee under 18 requires a guardian name and relationship.');
      const memberRecord = epfGetMemberRecord_(member.memberId);
      if (epfNormalize_(nominee.nomineeGuardianName) === epfNormalize_(epfMemberFieldValue_(memberRecord, ['Full Name','Member Name','Name']))) throw new Error('The guardian details must be different from the member’s own details.');
    }
  }
  return epfCreateMemberRequest_(member, 'MEMBER_DETAILS_UPDATE', { memberDetails: memberDetails, nominee: hasNominee ? nominee : null, declaration: 'Member confirmed information is accurate and requested Society verification.' });
}

function epfMeetingSpreadsheet_() {
  return epfGetSpreadsheet_();
}

function epfNormalize_(value) {
  return String(value == null ? '' : value).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function epfLoanApplicationStatusCanonical_(value) {
  const key = epfNormalize_(value);
  const aliases = {
    pendinginitialconsent: 'PENDING_CONSENT',
    awaitingmemberconsent: 'PENDING_CONSENT',
    pendingthreepartyconsent: 'PENDING_THREE_PARTY_CONSENT',
    awaitingemailconsent: 'PENDING_THREE_PARTY_CONSENT',
    pendingverification: 'PENDING_SOCIETY_SCRUTINY',
    pendingforverification: 'PENDING_SOCIETY_SCRUTINY',
    pendingsocietyverification: 'PENDING_SOCIETY_SCRUTINY',
    pendingsocietyreview: 'PENDING_SOCIETY_SCRUTINY',
    pendingscrutiny: 'PENDING_SOCIETY_SCRUTINY',
    incompletedetail: 'INCOMPLETE_DETAILS',
    needsdetails: 'INCOMPLETE_DETAILS',
    sanctioninpreparation: 'PROCESSING',
    sanctionprocessing: 'PROCESSING',
    awaitingprocessingfee: 'SANCTIONED_PENDING_PROCESSING_FEE',
    processingfeeverified: 'PROCESSING_FEE_RECEIVED',
    feeverified: 'PROCESSING_FEE_RECEIVED',
    disbursing: 'DISBURSEMENT_IN_PROGRESS',
    complete: 'DISBURSED'
  };
  if (aliases[key]) return aliases[key];
  const known = {
    pendingconsent: 'PENDING_CONSENT',
    pendingthreepartyconsent: 'PENDING_THREE_PARTY_CONSENT',
    pendingsocietyscrutiny: 'PENDING_SOCIETY_SCRUTINY',
    incompletedetails: 'INCOMPLETE_DETAILS',
    verified: 'VERIFIED',
    processing: 'PROCESSING',
    sanctionedpendingprocessingfee: 'SANCTIONED_PENDING_PROCESSING_FEE',
    processingfeereceived: 'PROCESSING_FEE_RECEIVED',
    disbursementinprogress: 'DISBURSEMENT_IN_PROGRESS',
    disbursed: 'DISBURSED',
    rejected: 'REJECTED'
  };
  return known[key] || String(value == null ? '' : value).trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function epfConfirmLoanApplicationStatusSaved_(applicationId, expectedStatus) {
  SpreadsheetApp.flush();
  const id = String(applicationId || '').trim();
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
  const matches = table.records.filter(function (row) {
    return String(epfReadCell_(row, 'Application ID') || '').trim() === id;
  });
  if (matches.length !== 1) throw new Error(matches.length ? 'Duplicate rows use this application ID. Ask the Society to reconcile them before continuing.' : 'The application status could not be read back after saving.');
  const actual = epfLoanApplicationStatusCanonical_(epfReadCell_(matches[0], 'Application Status'));
  const expected = epfLoanApplicationStatusCanonical_(expectedStatus);
  if (actual !== expected) throw new Error('The review was not confirmed in the spreadsheet. Expected ' + expected + ' but found ' + (actual || 'blank') + '. Do not repeat the action until the application row is checked.');
  return true;
}

function epfFindSheet_(name) {
  const ss = Object.values(EPF_MEETING_SHEETS_).includes(name) ? epfMeetingSpreadsheet_() : epfGetSpreadsheet_();
  const direct = ss.getSheetByName(name);
  if (direct) return direct;
  const wanted = epfNormalize_(name);
  return ss.getSheets().find(function (sheet) { return epfNormalize_(sheet.getName()) === wanted; }) || null;
}

// Timing of one server call (20-12-2026, owner: recording is slow): how many
// sheet reads, Journal postings and emails it made and how long they took,
// shown under the button as "Done in N s · …" so the slow step can be found.
let EPF_PROFILE_ = null;
// Journal entries worked out once per server call (Cash & Bank checks read
// them several times); cleared by every write helper below.
let EPF_CB_JOURNAL_CACHE_ = null;
let EPF_READ_CACHE_ = Object.create(null);
function epfProfileStart_() { EPF_PROFILE_ = { t0: Date.now(), items: {} }; }
function epfProfileAdd_(kind, name, ms) {
  if (!EPF_PROFILE_) return;
  const k = kind + ':' + name, it = EPF_PROFILE_.items[k] = EPF_PROFILE_.items[k] || { kind: kind, name: name, n: 0, ms: 0 };
  it.n++; it.ms += ms;
}
function epfProfileSummary_() {
  if (!EPF_PROFILE_) return null;
  const items = Object.keys(EPF_PROFILE_.items).map(function (k) { return EPF_PROFILE_.items[k]; }).sort(function (a, b) { return b.ms - a.ms; });
  const sec = function (ms) { return (Math.round(ms / 100) / 10) + ' s'; };
  const reads = items.filter(function (x) { return x.kind === 'read'; });
  const readMs = reads.reduce(function (t, x) { return t + x.ms; }, 0), readN = reads.reduce(function (t, x) { return t + x.n; }, 0);
  return { totalMs: Date.now() - EPF_PROFILE_.t0, readMs: readMs, readN: readN,
    text: 'Server ' + sec(Date.now() - EPF_PROFILE_.t0) + ' · sheet reads ' + readN + ' (' + sec(readMs) + ')' +
      (items.length ? ' · slowest: ' + items.slice(0, 5).map(function (x) { return (x.kind === 'read' ? x.name : x.kind + (x.name ? ' ' + x.name : '')) + ' ' + x.n + '× ' + sec(x.ms); }).join(', ') : '') };
}
function epfCacheDirty_() { EPF_CB_JOURNAL_CACHE_ = null; EPF_READ_CACHE_ = Object.create(null); }

function epfReadTable_(name, required) {
  const key = String(name);
  const meeting = typeof EPF_MEETING_SHEETS_ !== 'undefined' && Object.values(EPF_MEETING_SHEETS_).indexOf(name) >= 0;
  const copy = function (t) { return { sheet: t.sheet, headers: t.headers.slice(), records: t.records.map(function (r) { return Object.assign({}, r); }) }; };
  if (!meeting && EPF_READ_CACHE_[key]) { epfProfileAdd_('cached', '', 0); return copy(EPF_READ_CACHE_[key]); }
  const started = Date.now();
  try {
    const table = epfReadTableUntimed_(name, required);
    if (!meeting && table.sheet) EPF_READ_CACHE_[key] = copy(table);
    return table;
  } finally { epfProfileAdd_('read', key, Date.now() - started); }
}

function epfReadTableUntimed_(name, required) {
  const sheet = epfFindSheet_(name);
  if (!sheet) {
    if (required) throw new Error('The existing spreadsheet is missing the "' + name + '" tab. No tab was created.');
    return { sheet: null, headers: [], records: [] };
  }
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (!lastRow || !lastColumn) return { sheet: sheet, headers: [], records: [] };
  const values = sheet.getRange(1, 1, lastRow, lastColumn).getValues();
  const headers = values[0].map(function (header) { return String(header == null ? '' : header).trim(); });
  const records = values.slice(1).map(function (row, index) {
    const record = { _rowNumber: index + 2 };
    headers.forEach(function (header, column) { if (header) record[header] = row[column]; });
    return record;
  }).filter(function (record) {
    return headers.some(function (header) { return header && record[header] !== '' && record[header] != null; });
  });
  return { sheet: sheet, headers: headers, records: epfMidIsTally_(name) ? epfMidRead_(records) : records };
}

function epfColumn_(headers, name) {
  const wanted = epfNormalize_(name);
  return headers.findIndex(function (header) { return epfNormalize_(header) === wanted; });
}

function epfAppendRecordUnlocked_(name, values) {
  epfCacheDirty_();
  // Only the header row is needed to place the values (speed: reading the
  // whole sheet before every new row made saving slow on large sheets).
  const sheet = epfFindSheet_(name);
  if (!sheet) throw new Error('The existing spreadsheet is missing the "' + name + '" tab. No tab was created.');
  const lastColumn = sheet.getLastColumn();
  const table = { sheet: sheet, headers: lastColumn ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (h) { return String(h == null ? '' : h).trim(); }) : [] };
  if (!table.headers.length) throw new Error('The "' + name + '" tab has no header row.');
  const row = table.headers.map(function (header) {
    const key = Object.keys(values).find(function (candidate) { return epfNormalize_(candidate) === epfNormalize_(header); });
    return key ? values[key] : '';
  });
  table.sheet.appendRow(row);
  const rowNumber = table.sheet.getLastRow();
  if (epfNormalize_(name) === epfNormalize_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS) && values['Special Loan Requested Amount'] !== '' && values['Special Loan Requested Amount'] != null) {
    const amountColumn = epfColumn_(table.headers, 'Special Loan Requested Amount');
    if (amountColumn >= 0) table.sheet.getRange(rowNumber, amountColumn + 1).setNumberFormat('0');
  }
  return { rowNumber: rowNumber, values: values };
}

function epfAppendRecord_(name, values) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return epfAppendRecordUnlocked_(name, values); }
  finally { lock.releaseLock(); }
}

function epfAssertColumns_(name, fields) {
  const table = epfReadTable_(name, true);
  const missing = fields.filter(function (field) { return epfColumn_(table.headers, field) < 0; });
  if (missing.length) throw new Error('The "' + name + '" tab is missing these columns: ' + missing.join(', ') + '.');
  return table;
}

function epfEnsureColumns_(name, fields) {
  const sheet = epfFindSheet_(name);
  if (!sheet) throw new Error('Required worksheet "' + name + '" was not found in the Master Database.');
  const lastColumn = Math.max(1, sheet.getLastColumn());
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
  if (!headers.some(function (header) { return !!header; })) throw new Error('The "' + name + '" tab has no header row. No data was written.');
  const missing = fields.filter(function (field) { return epfColumn_(headers, field) < 0; });
  if (missing.length) {
    const first = lastColumn + 1;
    sheet.getRange(1, first, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
  return epfReadTable_(name, true);
}

function epfEnsureJournalSheet_() {
  const headers = [
    'Journal Entry ID', 'Line Number', 'Entry Date', 'Source Type', 'Source ID', 'Member ID',
    'Loan Account ID', 'Loan Application ID', 'Account Name', 'Description', 'Debit', 'Credit',
    'Payment Mode', 'Bank/UPI Reference', 'Prepared By', 'Posting Status', 'Reversal Entry ID'
  ];
  const spreadsheet = epfGetSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(EPF_PORTAL_SHEETS.JOURNAL);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(EPF_PORTAL_SHEETS.JOURNAL);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0B3B70').setFontColor('#FFFFFF').setWrap(true);
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, headers.length, 150);
    sheet.setColumnWidth(9, 220);
    sheet.setColumnWidth(10, 300);
    sheet.getRange('C:C').setNumberFormat('dd-mmm-yyyy');
    sheet.getRange('K:L').setNumberFormat('₹#,##0.00');
  } else {
    const lastColumn = Math.max(1, sheet.getLastColumn());
    const existing = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
    if (!existing.some(function (value) { return !!value; })) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    } else {
      const missing = headers.filter(function (header) { return epfColumn_(existing, header) < 0; });
      if (missing.length) sheet.getRange(1, lastColumn + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  }
  return epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true);
}

function epfEnsurePaymentCreditSheet_() {
  const headers = ['Credit ID', 'Member ID', 'Payment Category', 'Source Intimation ID', 'Original Payment Category', 'Initial Credit Amount', 'Remaining Credit Amount', 'Applied Credit Amount', 'Credit Status', 'Created At', 'Created By', 'Application History', 'Remarks'];
  const spreadsheet = epfGetSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(EPF_PORTAL_SHEETS.PAYMENT_CREDITS);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(EPF_PORTAL_SHEETS.PAYMENT_CREDITS);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#0B3B70').setFontColor('#FFFFFF').setWrap(true);
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, headers.length, 150);
    sheet.getRange('F:H').setNumberFormat('₹#,##0.00');
    sheet.getRange('J:J').setNumberFormat('dd-mmm-yyyy hh:mm');
  } else {
    const current = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
    const missing = headers.filter(function (header) { return epfColumn_(current, header) < 0; });
    if (missing.length) sheet.getRange(1, sheet.getLastColumn() + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
  return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, true);
}

function epfPaymentCreditBalance_(memberId, category, applicationId) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, false);
  if (!table.sheet) return 0;
  return table.records.reduce(function (sum, row) {
    if (String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim()) return sum;
    if (epfNormalize_(epfReadCell_(row, 'Payment Category')) !== epfNormalize_(category) || !epfEzCreditFree_(row, applicationId)) return sum;
    return sum + Math.max(0, Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0);
  }, 0);
}

function epfPlanPaymentCreditUse_(memberId, category, targetAmount, applicationId) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, false);
  if (!table.sheet || !(Number(targetAmount) > 0)) return [];
  let remainingTarget = Number(targetAmount);
  const matches = table.records.filter(function (row) {
    return String(epfReadCell_(row, 'Member ID')).trim() === String(memberId).trim() &&
      epfNormalize_(epfReadCell_(row, 'Payment Category')) === epfNormalize_(category) &&
      (Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0) > 0 && epfEzCreditFree_(row, applicationId);
  }).sort(function (a, b) { return Number(a._rowNumber) - Number(b._rowNumber); });
  const plan = [];
  matches.forEach(function (row) {
    if (remainingTarget <= 0.01) return;
    const use = Math.min(remainingTarget, Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0);
    if (use > 0) { plan.push({ creditId: String(epfReadCell_(row, 'Credit ID') || ''), amount: Math.round(use * 100) / 100 }); remainingTarget -= use; }
  });
  return plan;
}

function epfConsumePaymentCredits_(memberId, category, sourceIntimationId, plan, adminUser) {
  const applications = Array.isArray(plan) ? plan : [];
  if (!applications.length) return;
  const table = epfEnsurePaymentCreditSheet_();
  applications.forEach(function (use) {
    const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Credit ID')).trim() === String(use.creditId).trim(); });
    if (!row) throw new Error('A payment credit selected for adjustment could not be found. Reconcile the Member Payment Credits worksheet.');
    const oldHistory = String(epfReadCell_(row, 'Application History') || '').trim();
    const marker = 'Payment Intimation: ' + sourceIntimationId;
    if (oldHistory.indexOf(marker) >= 0) return;
    if (String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim() || epfNormalize_(epfReadCell_(row, 'Payment Category')) !== epfNormalize_(category)) throw new Error('The selected payment credit does not match this member and category.');
    const remaining = Math.max(0, Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0);
    const amount = Math.round((Number(use.amount) || 0) * 100) / 100;
    if (!(amount > 0) || amount > remaining + 0.01) throw new Error('The available payment credit changed before it could be applied. Reopen the payment review and reconcile the current balance.');
    const newRemaining = Math.max(0, Math.round((remaining - amount) * 100) / 100);
    const historyLine = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm') + ' | ' + marker + ' | Applied ₹' + amount.toFixed(2) + ' to ' + category + ' by ' + adminUser;
    epfSetRecordFields_(table, row, {
      'Remaining Credit Amount': newRemaining,
      'Applied Credit Amount': (Number(epfReadCell_(row, 'Applied Credit Amount')) || 0) + amount,
      'Credit Status': newRemaining <= 0.01 ? 'APPLIED' : 'AVAILABLE',
      'Application History': (oldHistory ? oldHistory + '\n' : '') + historyLine
    });
  });
}

function epfRecordPaymentCredit_(memberId, category, intimationId, amount, originalCategory, adminUser, remarks) {
  const creditAmount = Math.round((Number(amount) || 0) * 100) / 100;
  if (!(creditAmount > 0)) return '';
  const table = epfEnsurePaymentCreditSheet_();
  const existing = table.records.find(function (row) {
    return String(epfReadCell_(row, 'Source Intimation ID')).trim() === String(intimationId).trim() &&
      String(epfReadCell_(row, 'Member ID')).trim() === String(memberId).trim() &&
      epfNormalize_(epfReadCell_(row, 'Payment Category')) === epfNormalize_(category);
  });
  if (existing) {
    const prior = Number(epfReadCell_(existing, 'Initial Credit Amount')) || 0;
    if (Math.abs(prior - creditAmount) > 0.01) throw new Error('A different member-credit amount is already recorded for this payment. Reconcile the Payment Credits worksheet before retrying.');
    return String(epfReadCell_(existing, 'Credit ID') || '');
  }
  const id = epfNewId_('PCR');
  epfAppendRecord_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, {
    'Credit ID': id, 'Member ID': memberId, 'Payment Category': category,
    'Source Intimation ID': intimationId, 'Original Payment Category': originalCategory || category,
    'Initial Credit Amount': creditAmount, 'Remaining Credit Amount': creditAmount,
    'Applied Credit Amount': 0, 'Credit Status': 'AVAILABLE', 'Created At': new Date(),
    'Created By': adminUser || '', 'Application History': '', 'Remarks': remarks || ''
  });
  return id;
}

function epfApplyLoanProcessingFeeCredits_(memberId, applicationId, adminUser) {
  // Fee paid with a Smart Loan before it is submitted: kept for the member until the sanction.
  if (epfEzRow_(applicationId) && !epfEzApplication_(applicationId)) return { applied: 0, remainingDue: 0 };
  const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID', 'Member ID', 'Application Status', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Receipt Number', 'Processing Fee Received Date', 'Processing Fee Verified By', 'Processing Fee Credit Applied', 'Processing Fee Credit Reference']);
  const app = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!app || String(epfReadCell_(app, 'Member ID')).trim() !== String(memberId).trim()) throw new Error('The application/member pair for fee-credit application could not be confirmed.');
  if (epfNormalize_(epfReadCell_(app, 'Application Status')) !== 'sanctionedpendingprocessingfee' || epfNormalize_(epfReadCell_(app, 'Processing Fee Status')) !== 'pending') return { applied: 0, remainingDue: Math.max(0, Number(epfReadCell_(app, 'Processing Fee Due')) || 0) };
  const credits = epfEnsurePaymentCreditSheet_();
  let due = Math.max(0, Number(epfReadCell_(app, 'Processing Fee Due')) || 0);
  if (!(due > 0)) return { applied: 0, remainingDue: 0 };
  let appliedTotal = 0;
  const usedIds = [];
  const candidates = credits.records.filter(function (row) {
    return String(epfReadCell_(row, 'Member ID')).trim() === String(memberId).trim() &&
      epfNormalize_(epfReadCell_(row, 'Payment Category')) === 'loanprocessingfee' &&
      (Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0) > 0 && epfEzCreditFree_(row, applicationId);
  });
  for (let i = 0; i < candidates.length && due > 0.01; i++) {
    const credit = candidates[i];
    const creditId = String(epfReadCell_(credit, 'Credit ID') || '').trim();
    const remainingCredit = Math.max(0, Number(epfReadCell_(credit, 'Remaining Credit Amount')) || 0);
    const applied = Math.min(due, remainingCredit);
    if (!(applied > 0)) continue;
    const sourceId = String(applicationId) + ':' + creditId;
    const journalId = epfJournalPost_({
      sourceType: 'PAYMENT_CREDIT_APPLICATION', sourceId: sourceId,
      date: new Date(), memberId: memberId, loanApplicationId: applicationId,
      description: 'Verified member credit applied to future loan processing fee',
      paymentMode: 'Member credit', preparedBy: adminUser,
      lines: [
        { accountName: 'Member Payment Credits - Loan Processing Fee', debit: applied, credit: 0, description: 'Use prior verified fee credit ' + creditId },
        { accountName: 'Loan Processing Fee Income', debit: 0, credit: applied, description: 'Processing fee for application ' + applicationId }
      ]
    });
    const historyLine = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm') + ' | Applied ₹' + applied.toFixed(2) + ' to ' + applicationId + ' | Journal ' + journalId;
    const oldHistory = String(epfReadCell_(credit, 'Application History') || '').trim();
    const newRemaining = Math.max(0, Math.round((remainingCredit - applied) * 100) / 100);
    epfSetRecordFields_(credits, credit, {
      'Remaining Credit Amount': newRemaining,
      'Applied Credit Amount': (Number(epfReadCell_(credit, 'Applied Credit Amount')) || 0) + applied,
      'Credit Status': newRemaining <= 0.01 ? 'APPLIED' : 'AVAILABLE',
      'Application History': (oldHistory ? oldHistory + '\n' : '') + historyLine
    });
    appliedTotal += applied;
    due = Math.max(0, Math.round((due - applied) * 100) / 100);
    usedIds.push(creditId);
  }
  if (appliedTotal > 0) {
    const priorApplied = Number(epfReadCell_(app, 'Processing Fee Credit Applied')) || 0;
    const priorReference = String(epfReadCell_(app, 'Processing Fee Credit Reference') || '').trim();
    const creditReference = (priorReference ? priorReference + ', ' : '') + usedIds.join(', ');
    if (due <= 0.01) {
      epfSetRecordFields_(appTable, app, {
        'Application Status': 'PROCESSING_FEE_RECEIVED', 'Processing Fee Due': 0,
        'Processing Fee Status': 'RECEIVED', 'Processing Fee Credit Applied': priorApplied + appliedTotal,
        'Processing Fee Credit Reference': creditReference,
        'Processing Fee Receipt Number': 'MEMBER CREDIT APPLIED: ' + creditReference,
        'Processing Fee Received Date': new Date(), 'Processing Fee Verified By': adminUser || 'Member credit application'
      });
    } else {
      epfSetRecordFields_(appTable, app, {
        'Processing Fee Due': due, 'Processing Fee Status': 'PENDING',
        'Processing Fee Credit Applied': priorApplied + appliedTotal,
        'Processing Fee Credit Reference': creditReference,
        'Processing Fee Verified By': adminUser || 'Member credit application'
      });
    }
  }
  return { applied: appliedTotal, remainingDue: due, creditIds: usedIds };
}

function epfJournalCashAccount_(paymentMode) {
  return epfNormalize_(paymentMode) === 'cash' ? 'Cash in Hand' : 'Bank';
}

function epfJournalPost_(entry, scriptLockAlreadyHeld) {
  epfCacheDirty_();
  const started = Date.now();
  try { return epfJournalPostUntimed_(entry, scriptLockAlreadyHeld); }
  finally { epfCacheDirty_(); epfProfileAdd_('journal', '', Date.now() - started); }
}

function epfJournalPostUntimed_(entry, scriptLockAlreadyHeld) {
  const lines = entry && Array.isArray(entry.lines) ? entry.lines : [];
  const sourceType = String(entry && entry.sourceType || '').trim();
  const sourceId = String(entry && entry.sourceId || '').trim();
  if (!sourceType || !sourceId || lines.length < 2) throw new Error('Journal posting requires a source and at least two accounting lines.');
  const debitTotal = lines.reduce(function (sum, line) { return sum + (Number(line.debit) || 0); }, 0);
  const creditTotal = lines.reduce(function (sum, line) { return sum + (Number(line.credit) || 0); }, 0);
  if (Math.abs(debitTotal - creditTotal) > 0.01 || !(debitTotal > 0)) throw new Error('Journal entry is not balanced; debit and credit totals must match.');
  lines.forEach(function (line) {
    const debit = Number(line.debit) || 0;
    const credit = Number(line.credit) || 0;
    if (!String(line.accountName || '').trim() || debit < 0 || credit < 0 || (debit > 0 && credit > 0)) throw new Error('Journal line has an invalid account or amount.');
  });
  const lock = scriptLockAlreadyHeld ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(15000);
  try {
    const table = epfEnsureJournalSheet_();
    // The same source posted again returns the existing entry (safe retries).
    // An entry that was reversed (e.g. a bank line removed and recorded again)
    // is never reused: the new entry gets "-R1", "-R2"… on its Source ID, so
    // the money is not silently left out (21-12-2026).
    let postSourceId = sourceId;
    for (let n = 1; n < 100; n++) {
      const previous = table.records.filter(function (row) {
        return String(epfReadCell_(row, 'Source Type')).trim() === sourceType && String(epfReadCell_(row, 'Source ID')).trim() === postSourceId;
      });
      const live = previous.filter(function (row) { return !String(epfReadCell_(row, 'Reversal Entry ID') || '').trim(); });
      if (live.length) {
        const ids = Array.from(new Set(live.map(function (row) { return String(epfReadCell_(row, 'Journal Entry ID')); })));
        if (ids.length === 1 && live.length === lines.length && live.every(function (row) { return epfNormalize_(epfReadCell_(row, 'Posting Status')) === 'posted'; })) return ids[0];
        throw new Error('A partial or unbalanced journal already exists for ' + sourceType + ' ' + postSourceId + '. Reconcile the Journal worksheet before retrying.');
      }
      if (!previous.length) break;
      postSourceId = sourceId + '-R' + n;
    }
    const journalId = epfNewId_('JRN');
    const date = entry.date instanceof Date ? entry.date : (entry.date ? new Date(entry.date) : new Date());
    const rows = lines.map(function (line, index) {
      const values = {
        'Journal Entry ID': journalId, 'Line Number': index + 1, 'Entry Date': date,
        'Source Type': sourceType, 'Source ID': postSourceId, 'Member ID': entry.memberId || '',
        'Loan Account ID': entry.loanAccountId || '', 'Loan Application ID': entry.loanApplicationId || '',
        'Account Name': String(line.accountName).trim(), 'Description': line.description || entry.description || '',
        'Debit': Number(line.debit) || 0, 'Credit': Number(line.credit) || 0,
        'Payment Mode': entry.paymentMode || '', 'Bank/UPI Reference': entry.reference || '',
        'Prepared By': entry.preparedBy || '', 'Posting Status': 'POSTED', 'Reversal Entry ID': ''
      };
      return table.headers.map(function (header) {
        const key = Object.keys(values).find(function (candidate) { return epfNormalize_(candidate) === epfNormalize_(header); });
        return key ? values[key] : '';
      });
    });
    table.sheet.getRange(table.sheet.getLastRow() + 1, 1, rows.length, table.headers.length).setValues(rows);
    return journalId;
  } finally { if (lock) lock.releaseLock(); }
}

function epfJournalReceiptLines_(receiptRecords) {
  return receiptRecords.map(function (row) {
    const head = String(epfReadCell_(row, 'Account Head') || 'Member Receipt').trim();
    let account = ({
      'Share Contribution': 'Share Capital', 'Share Fee': 'Share Fee Income', 'Share Fee Due': 'Share Fee Receivable',
      'Membership Fee': 'Membership Fee Income', 'Loan Principal': 'Loans Receivable',
      'Interest on Loan': 'Interest Income', 'Late Payment Penalty': 'Penalty Income',
      'Loan Processing Fee': 'Loan Processing Fee Income',
      'Post-Disbursement Document Delay Penalty': 'Document Delay Penalty Income'
    })[head] || head;
    if (head.indexOf('Member Payment Credit: ') === 0) account = 'Member Payment Credits - ' + head.slice('Member Payment Credit: '.length);
    return { accountName: account, credit: Number(epfReadCell_(row, 'Amount')) || 0, debit: 0, description: epfReadCell_(row, 'Particulars') || head };
  }).filter(function (line) { return line.credit > 0; });
}

function epfPostReceiptJournal_(sourceType, sourceId, receiptRecords, totalAmount, paymentMode, reference, memberId, loanAccountId, applicationId, preparedBy, cashReceivedAmount, priorCreditUsed, creditCategory) {
  const credits = epfJournalReceiptLines_(receiptRecords);
  if (!credits.length) throw new Error('No receipt components were found for journal posting.');
  const total = credits.reduce(function (sum, line) { return sum + line.credit; }, 0);
  if (Math.abs(total - Number(totalAmount)) > 0.01) throw new Error('Receipt components do not equal the payment total; reconcile the Receipts tab before journal posting.');
  const cash = cashReceivedAmount == null ? total : Number(cashReceivedAmount) || 0;
  const creditUsed = Math.max(0, Number(priorCreditUsed) || 0);
  if (Math.abs(cash + creditUsed - total) > 0.01) throw new Error('Cash received plus same-head credit applied does not equal the receipt total. Reconcile the Payment Credits worksheet before posting.');
  const debits = [{ accountName: epfJournalCashAccount_(paymentMode), debit: cash, credit: 0, description: 'Cash/bank received' }];
  if (creditUsed > 0) debits.push({ accountName: 'Member Payment Credits - ' + String(creditCategory || 'Other'), debit: creditUsed, credit: 0, description: 'Previously verified same-head member credit applied' });
  const lines = debits.concat(credits);
  return epfJournalPost_({ sourceType: sourceType, sourceId: sourceId, date: receiptRecords[0] && epfReadCell_(receiptRecords[0], 'Transaction Date'), memberId: memberId, loanAccountId: loanAccountId, loanApplicationId: applicationId, description: 'Verified receipt ' + sourceId, lines: lines, paymentMode: paymentMode, reference: reference, preparedBy: preparedBy });
}

function epfSetAccountingStatus_(sheetName, keyField, keyValue, status, journalId, matchText) {
  const table = epfEnsureColumns_(sheetName, ['Accounting Status', 'Accounting Reference']);
  table.records.filter(function (row) {
    const keyMatch = (keyValue == null || String(keyValue) === '') || String(epfReadCell_(row, keyField)).trim() === String(keyValue).trim();
    const textMatch = !matchText || String(epfReadCell_(row, 'Remarks')).indexOf(matchText) >= 0;
    return keyMatch && textMatch;
  }).forEach(function (row) { epfSetRecordFields_(table, row, { 'Accounting Status': status, 'Accounting Reference': journalId || '' }); });
}

function epfLoanDisbursementAccounts_() {
  return ['Punjab National Bank', 'KCC Bank Account', 'Transfer of Loan Account', 'Cash in Hand'];
}

// The festival advance is paid out of the KCC Bank account fund only (owner, 25-12-2026).
const EPF_FESTIVAL_FUND_ACCOUNT_ = 'KCC Bank Account';
function epfFestivalFundCheck_(fundAccount) {
  if (epfNormalize_(fundAccount) === epfNormalize_(EPF_FESTIVAL_FUND_ACCOUNT_)) return;
  throw new Error('A Festival Advance is paid only from the KCC Bank Account fund, not from ' + fundAccount + '. Choose KCC Bank Account. If its balance is too low, record the money received there under Loan Disbursement Funds first.');
}

function epfLoanFundAccounts_() {
  return epfLoanDisbursementAccounts_();
}

function epfEnsureLoanFundRegister_() {
  const headers = ['Fund Entry ID', 'Entry Date', 'Fund Account', 'Entry Type', 'Amount In', 'Amount Out', 'Receipt / Transfer Reference', 'Particulars', 'Recorded By', 'Remarks', 'Loan Account ID', 'Application ID', 'Accounting Status', 'Accounting Reference'];
  const ss = epfGetSpreadsheet_();
  let sheet = ss.getSheetByName(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER);
  if (!sheet) {
    sheet = ss.insertSheet(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#0B3B70').setFontColor('#FFFFFF').setWrap(true);
    sheet.setFrozenRows(1);
  } else {
    const last = Math.max(1, sheet.getLastColumn());
    const current = sheet.getRange(1, 1, 1, last).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
    if (!current.some(function (v) { return !!v; })) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    else {
      const missing = headers.filter(function (h) { return epfColumn_(current, h) < 0; });
      if (missing.length) sheet.getRange(1, last + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  }
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, true);
}

function epfLoanFundBalances_() {
  const table = epfEnsureLoanFundRegister_();
  return epfLoanFundAccounts_().map(function (account) {
    const entries = table.records.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'Fund Account')) === epfNormalize_(account); });
    const amountIn = entries.reduce(function (sum, row) { return sum + (Number(epfReadCell_(row, 'Amount In')) || 0); }, 0);
    const amountOut = entries.reduce(function (sum, row) { return sum + (Number(epfReadCell_(row, 'Amount Out')) || 0); }, 0);
    return { account: account, amountIn: amountIn, amountOut: amountOut, available: Math.max(0, amountIn - amountOut) };
  });
}

function epfGetLoanFundStatus(token) {
  try {
    epfRequireAdmin_(token);
    return { success: true, accounts: epfLoanFundBalances_() };
  }
  catch (error) { return { success: false, message: error.message || 'Loan fund balances could not be loaded.' }; }
}

function epfRecordLoanFundCredit_(admin, payload) {
  const account = epfRequired_(payload.fundAccount, 'Fund account');
  if (!epfLoanFundAccounts_().some(function (allowed) { return epfNormalize_(allowed) === epfNormalize_(account); })) throw new Error('Choose Punjab National Bank, KCC Bank Account, Transfer of Loan Account, or Cash in Hand.');
  const normalizedEntryType = epfNormalize_(payload.entryType);
  const entryTypes = {
    openingbudget: 'Opening Budget',
    additionalreceipttransferin: 'Additional Receipt / Transfer In',
    reducefundbalance: 'Reduce Fund Balance'
  };
  const entryType = entryTypes[normalizedEntryType];
  if (!entryType) throw new Error('Choose Opening Budget, Additional Receipt / Transfer In, or Reduce Fund Balance.');
  const isReduction = entryType === 'Reduce Fund Balance';
  const amount = Number(payload.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error('Enter a fund amount greater than zero.');
  const date = payload.entryDate ? new Date(payload.entryDate) : new Date();
  if (isNaN(date.getTime())) throw new Error('Enter a valid fund date.');
  const reference = epfRequired_(payload.reference, 'Unique receipt / transfer / adjustment reference');
  const particulars = epfRequired_(payload.particulars, 'Particulars');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  const id = epfNewId_('FND');
  try {
    const table = epfEnsureLoanFundRegister_();
    if (table.records.some(function (row) { return epfNormalize_(epfReadCell_(row, 'Fund Account')) === epfNormalize_(account) && epfNormalize_(epfReadCell_(row, 'Receipt / Transfer Reference')) === epfNormalize_(reference); })) throw new Error('That reference is already recorded for this fund account.');
    if (isReduction) {
      const currentBalance = table.records.reduce(function (sum, row) {
        if (epfNormalize_(epfReadCell_(row, 'Fund Account')) !== epfNormalize_(account)) return sum;
        return sum + (Number(epfReadCell_(row, 'Amount In')) || 0) - (Number(epfReadCell_(row, 'Amount Out')) || 0);
      }, 0);
      if (amount > currentBalance) throw new Error('The reduction (₹' + amount.toLocaleString('en-IN') + ') exceeds the current ' + account + ' balance of ₹' + Math.max(0, currentBalance).toLocaleString('en-IN') + '. Enter only the difference to subtract.');
    }
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, {
      'Fund Entry ID': id, 'Entry Date': date, 'Fund Account': account, 'Entry Type': entryType,
      'Amount In': isReduction ? 0 : amount, 'Amount Out': isReduction ? amount : 0,
      'Receipt / Transfer Reference': reference, 'Particulars': particulars, 'Recorded By': admin.userId,
      'Remarks': epfLimit_(payload.remarks, 1000, 'Remarks'),
      'Accounting Status': 'PENDING', 'Accounting Reference': ''
    });
  } finally { lock.releaseLock(); }
  let note = '';
  try {
    const sourceType = isReduction ? 'LOAN_FUND_ADJUSTMENT_DECREASE' : (entryType === 'Opening Budget' ? 'LOAN_FUND_OPENING_BUDGET' : 'LOAN_FUND_RECEIPT');
    const journalLines = isReduction ? [
      { accountName: 'Loan Fund Control', debit: amount, credit: 0, description: 'Correction reducing loan disbursement funds' },
      { accountName: account, debit: 0, credit: amount, description: 'Fund balance reduction' }
    ] : [
      { accountName: account, debit: amount, credit: 0, description: entryType },
      { accountName: 'Loan Fund Control', debit: 0, credit: amount, description: 'Funding recorded for loan disbursement' }
    ];
    const journalId = epfJournalPost_({ sourceType: sourceType, sourceId: id, date: date, description: entryType + ' for ' + account + ': ' + particulars, paymentMode: account, reference: reference, preparedBy: admin.userId, lines: journalLines });
    epfSetAccountingStatus_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, 'Fund Entry ID', id, 'POSTED', journalId);
  } catch (journalError) { note = ' Fund balance was recorded; its journal posting needs reconciliation: ' + (journalError.message || 'journal posting failed'); }
  const accountBalance = epfLoanFundBalances_().filter(function (row) { return epfNormalize_(row.account) === epfNormalize_(account); })[0];
  return { success: true, message: (isReduction ? 'Fund balance for ' + account + ' reduced by ₹' : 'Fund amount recorded for ' + account + ': ₹') + amount.toLocaleString('en-IN') + '. Available balance: ₹' + (accountBalance ? accountBalance.available : 0).toLocaleString('en-IN') + '.' + note, recordId: id };
}

function epfEnsureLoanAccountLedger_() {
  const headers = [
    'Ledger Entry ID', 'Loan Account ID', 'Application ID', 'Member ID', 'Loan Type',
    'Entry Type', 'Transaction Date', 'Principal Disbursed', 'Principal Repaid',
    'Interest Paid', 'Penalty Assessed', 'Penalty Paid', 'Total Amount',
    'Outstanding Principal After', 'Outstanding Interest After', 'Outstanding Penalty After',
    'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status',
    'Verified By', 'Remarks'
  ];
  const spreadsheet = epfGetSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else {
    const lastColumn = Math.max(1, sheet.getLastColumn());
    let existingHeaders = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
    if (!existingHeaders.some(function (value) { return !!value; })) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    } else {
      const missing = headers.filter(function (header) { return epfColumn_(existingHeaders, header) < 0; });
      if (missing.length) sheet.getRange(1, existingHeaders.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  }

  let ledger = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, true);
  if (!ledger.records.length) {
    const transactions = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records;
    const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
    const loanById = {};
    loans.forEach(function (loan) { loanById[String(epfReadCell_(loan, 'Loan Account ID') || '').trim()] = loan; });
    transactions.forEach(function (transaction) {
      const transactionId = String(epfReadCell_(transaction, 'Transaction ID') || '').trim();
      const accountId = String(epfReadCell_(transaction, 'Loan Account ID') || '').trim();
      if (!transactionId || !accountId) return;
      const loan = loanById[accountId] || {};
      const type = String(epfReadCell_(transaction, 'Transaction Type') || '').trim();
      const isDisbursement = /disburse/i.test(type);
      epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, {
        'Ledger Entry ID': transactionId,
        'Loan Account ID': accountId,
        'Application ID': epfReadCell_(loan, 'Application ID') || '',
        'Member ID': epfReadCell_(transaction, 'Member ID') || epfReadCell_(loan, 'Member ID') || '',
        'Loan Type': epfReadCell_(loan, 'Loan Type') || '',
        'Entry Type': isDisbursement ? 'DISBURSEMENT' : 'REPAYMENT',
        'Transaction Date': epfReadCell_(transaction, 'Transaction Date') || '',
        'Principal Disbursed': isDisbursement ? (Number(epfReadCell_(transaction, 'Principal Amount')) || 0) : 0,
        'Principal Repaid': isDisbursement ? 0 : (Number(epfReadCell_(transaction, 'Principal Amount')) || 0),
        'Interest Paid': Number(epfReadCell_(transaction, 'Interest Amount')) || 0,
        'Penalty Assessed': Number(epfReadCell_(transaction, 'Penalty Due')) || 0,
        'Penalty Paid': Number(epfReadCell_(transaction, 'Penalty Amount')) || 0,
        'Total Amount': Number(epfReadCell_(transaction, 'Total Amount')) || 0,
        'Outstanding Principal After': epfReadCell_(transaction, 'New Outstanding Principal') || '',
        'Outstanding Interest After': epfReadCell_(transaction, 'New Outstanding Interest') || '',
        'Outstanding Penalty After': epfReadCell_(transaction, 'New Outstanding Penalty') || '',
        'Receipt Number': epfReadCell_(transaction, 'Receipt Number') || '',
        'Payment Mode': epfReadCell_(transaction, 'Payment Mode') || '',
        'Bank/UPI Reference': epfReadCell_(transaction, 'Bank/UPI Reference') || '',
        'Verification Status': epfReadCell_(transaction, 'Verification Status') || '',
        'Verified By': epfReadCell_(transaction, 'Verified By') || '',
        'Remarks': epfReadCell_(transaction, 'Remarks') || 'Existing transaction copied from Loan Transactions; historical balance snapshots may be unavailable.'
      });
    });
    ledger = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, true);
  }
  return ledger;
}

function epfWriteLoanAccountLedgerEntry_(entry, lockAlreadyHeld) {
  const table = epfEnsureLoanAccountLedger_();
  const entryId = String(entry['Ledger Entry ID'] || '').trim();
  if (!entryId) throw new Error('A source transaction ID is required for the Loan Account Ledger.');
  const existing = table.records.find(function (row) { return String(epfReadCell_(row, 'Ledger Entry ID')).trim() === entryId; });
  if (existing) {
    epfSetRecordFields_(table, existing, entry);
    return entryId;
  }
  if (lockAlreadyHeld) epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, entry);
  else epfAppendRecord_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, entry);
  return entryId;
}

function epfSetRecordFields_(table, record, updates) {
  epfCacheDirty_();
  Object.keys(updates).forEach(function (field) {
    const column = epfColumn_(table.headers, field);
    if (column >= 0) table.sheet.getRange(record._rowNumber, column + 1).setValue(updates[field]);
  });
}

function epfToClientValue_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy');
  }
  return value == null ? '' : value;
}

// google.script.run hands the browser an empty answer when a returned object
// holds a Date anywhere inside it, so a screen says only "could not be loaded".
// Use this on any answer that may carry sheet values: dates become text at
// every depth (epfToClientValue_ changes only a value that is itself a date).
function epfClientSafe_(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? '' : epfToClientValue_(value);
  if (Array.isArray(value)) return value.map(epfClientSafe_);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach(function (key) { out[key] = epfClientSafe_(value[key]); });
    return out;
  }
  return value;
}

function epfPick_(record, fields) {
  const result = {};
  fields.forEach(function (field) { result[field] = epfToClientValue_(epfLoanApplicationNumericCell_(field, record[field])); });
  return result;
}

// Owner, 21-12-2026: interest for a period never charged is the "legacy
// interest balance", never "extra interest". Rows saved earlier with the old
// words are shown with the new ones (display only; the sheet is not changed).
function epfLegacyInterestLabel_(row) {
  Object.keys(row || {}).forEach(function (k) {
    if (typeof row[k] === 'string' && /extra interest/i.test(row[k])) row[k] = row[k].replace(/Extra interest/g, 'Legacy interest balance').replace(/extra interest/g, 'legacy interest balance');
  });
  return row;
}

function epfRowsResult_(records, fields, note) {
  return {
    success: true,
    columns: fields,
    rows: records.slice(0, 500).map(function (record) { return epfLegacyInterestLabel_(epfPick_(record, fields)); }),
    message: records.length ? '' : (note || 'No matching records were found.')
  };
}

function epfLoanApplicationNumericCell_(field, value) {
  const name = epfNormalize_(field);
  const dateOrPeriodField = /date|time|month|year|period|(?:decided|approved|created|verified|accepted|expires)at$|availedat|asof$/.test(name);
  const amountField = /amount|principal|balance|outstanding|interest|penalty|emi|sharecredit|eligible|eligibility|fee|salary|credit|cap|disbursed|paid/.test(name);
  if (!amountField || dateOrPeriodField || value === '' || value == null) return value;
  if (value instanceof Date && !isNaN(value.getTime())) {
    let timezone = Session.getScriptTimeZone() || 'Asia/Kolkata';
    try { timezone = epfGetSpreadsheet_().getSpreadsheetTimeZone() || timezone; } catch (ignore) {}
    const dateParts = Utilities.formatDate(value, timezone, 'yyyy-MM-dd').split('-').map(Number);
    if (dateParts.length === 3 && dateParts.every(function (part) { return isFinite(part); })) return Math.round((Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2]) - Date.UTC(1899, 11, 30)) / 86400000);
  }
  if (typeof value === 'string') {
    const text = value.trim().replace(/[₹,\s]/g, '');
    if (text && isFinite(Number(text))) return Number(text);
    const dateText = String(value).trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
    if (dateText) {
      const months = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
      const month = months[dateText[2].toLowerCase()], day = Number(dateText[1]), year = Number(dateText[3]);
      if (month != null) {
        const date = new Date(Date.UTC(year, month, day));
        if (date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day) return Math.round((date.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
      }
    }
  }
  return value;
}

function epfFormatLoanApplicationColumnTypes_(table) {
  if (!table || !table.sheet || !table.headers || table.sheet.getLastRow() < 2) return;
  const amountFields = ['Requested Loan Amount','Loan Requested','Requested EMI Amount','Basic Salary at Application','Eligibility Amount','Gross Eligibility at Application','Net Eligibility at Application','Existing Loan Outstanding at Application','Share Credit at Application','Sanctioned Amount','Sanctioned EMI Amount','Processing Fee Due','Special Loan Requested Amount','Special Loan Approved Amount','Special Loan Per Spell Cap','Approved New Money','Consolidated Loan Amount','Existing Regular-Loan Principal at Sanction','Processing Fee Basis Amount','Proposed First Spell Amount','Proposed Second Spell Amount'];
  const dateFields = ['Application Date','Verification Date','Processing Date','Latest Loan Availed at Application','Second Spell Eligible Date','Special Loan Approved At','Eligibility Relaxation Decided At','Principal Balance As Of Date'];
  amountFields.forEach(function (field) {
    const column = epfColumn_(table.headers, field);
    if (column >= 0) table.sheet.getRange(2, column + 1, table.sheet.getLastRow() - 1, 1).setNumberFormat('₹#,##0.00;[Red](₹#,##0.00)');
  });
  const repaymentMonthsColumn = epfColumn_(table.headers, 'Repayment Period (Months)');
  if (repaymentMonthsColumn >= 0) table.sheet.getRange(2, repaymentMonthsColumn + 1, table.sheet.getLastRow() - 1, 1).setNumberFormat('0');
  dateFields.forEach(function (field) {
    const column = epfColumn_(table.headers, field);
    if (column >= 0) table.sheet.getRange(2, column + 1, table.sheet.getLastRow() - 1, 1).setNumberFormat('dd-mmm-yyyy');
  });
}

function epfReadCell_(record, name) {
  const key = Object.keys(record).find(function (candidate) { return epfNormalize_(candidate) === epfNormalize_(name); });
  return key ? epfLoanApplicationNumericCell_(key, record[key]) : '';
}

function epfMemberIdKey_(value) {
  const normalized = String(value == null ? '' : value).trim().replace(/^CS\s*-?\s*/i, '').replace(/[\s()+-]/g, '');
  const match = normalized.match(/^(?:91)?(\d{10})$/);
  return match ? match[1] : '';
}

function epfMemberIdMatches_(left, right) {
  const a = String(left == null ? '' : left).trim();
  const b = String(right == null ? '' : right).trim();
  if (a && b && a.toLowerCase() === b.toLowerCase()) return true;
  // Closed members: CLM-0001, CLM0001 and CLM-1 are the same member.
  if (typeof epfClmKey_ === 'function') {
    const aClm = epfClmKey_(a), bClm = epfClmKey_(b);
    if (aClm || bClm) return !!aClm && aClm === bClm;
  }
  const aKey = epfMemberIdKey_(a), bKey = epfMemberIdKey_(b);
  return !!aKey && !!bKey && aKey === bKey;
}

function epfMemberRowsById_(sheetName, memberId) {
  const table = epfReadTable_(sheetName, true);
  if (epfColumn_(table.headers, 'Member ID') < 0) throw new Error('Could not load your record. The "' + sheetName + '" tab is missing its Member ID column.');
  return table.records.filter(function (record) { return epfMemberIdMatches_(epfReadCell_(record, 'Member ID'), memberId); });
}

function epfGetMemberRecord_(memberId) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
  if (epfColumn_(table.headers, 'Member ID') < 0) throw new Error('Could not load your record. The Members tab is missing its Member ID column.');
  const matches = table.records.filter(function (record) {
    return epfMemberIdMatches_(epfReadCell_(record, 'Member ID'), memberId);
  });
  if (matches.length > 1) throw new Error('More than one Members row matches this account. Ask the Society to reconcile the member IDs.');
  return matches[0] || null;
}

function epfMemberProfileDisplay_(record) {
  const fields = {
    'Member ID':['Member ID'],
    'Share Account (SPAN)':['SPAN Number'],
    'Loan Account (PLAN)':['PLAN Number'],
    'Employee ID':['Employee ID'],
    'Full Name':['Full Name','Member Name','Name'],
    'Date of Birth':['Date of Birth','Birth Date'],
    'Gender':['Gender'],
    'Marital Status':['Marital Status'],
    'Designation':['Designation'],
    'Office / Regional Office':['Office / Regional Office','Office','Regional Office'],
    'Date of Joining EPFO':['Date of Joining EPFO','Date of Joining','Joining Date','EPFO Joining Date','EPFO Date of Joining'],
    'Basic Salary':['Basic Salary','Basic Pay','Basic Salary (₹)','Monthly Basic Salary','Basic Pay Amount'],
    '7th CPC Pay Level':['7th CPC Pay Level','7 CPC Pay Level','Pay Matrix Level','Pay Level'],
    '7th CPC Pay Cell':['7th CPC Pay Cell','7 CPC Pay Cell','Pay Matrix Cell','Pay Cell'],
    'Mobile Number':['Mobile Number','Mobile','Phone Number'],
    'Email ID':['Email ID','Email','Email Address','Registered Email','Registered Email ID'],
    'Residential Address':['Residential Address','Address'],
    'Date of Admission':['Society Admission Date','Membership Date','Date of Admission','Member Since','Society Joining Date','Date of Society Admission','Date of Joining the Society'],
    'Date of Retirement':['Date of Retirement','Retirement Date','Date of Superannuation'],
    'Opening Share Balance':['Opening Share Balance','Opening Shares','Share Opening Balance'],
    'Opening Share Balance As Of Date':['Opening Share Balance As Of Date','Share Opening Balance Date'],
    'Loan Outstanding Balance':['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding'],
    'Loan Outstanding As Of Date':['Loan Outstanding As Of Date','Loan Balance As On Date','Outstanding Balance Date'],
    'Date of Latest Loan Availed':['Date of Latest Loan Availed','Latest Loan Date','Date of Last Loan'],
    'Membership Status':['Membership Status']
  };
  const result = {};
  Object.keys(fields).forEach(function (label) {
    result[label] = epfToClientValue_(epfMemberFieldValue_(record || {}, fields[label]));
  });
  return result;
}

/**
 * Build the member-facing admission payment view from the linked application
 * and receipt register. Membership receipts live in Receipts, not Members, so
 * returning the Members row alone made a completed payment look absent.
 */
function epfMemberMembershipPaymentSummary_(memberId) {
  const id = String(memberId || '').trim();
  if (!id) throw new Error('Member ID is required to load membership payment details.');
  const member = epfGetMemberRecord_(id) || {};
  let applicationId = String(epfReadCell_(member, 'Membership Application ID') || '').trim();
  let application = null;
  const applicationTable = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
  if (applicationId) {
    application = applicationTable.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID') || '').trim() === applicationId &&
        (epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id) || epfMemberIdMatches_(epfReadCell_(row, 'Approved Member ID'), id));
    }) || null;
  }
  // Older accepted members may not have the application ID copied onto their
  // Members row. Recover the link from the membership register before showing
  // a misleading blank profile section.
  if (!application) {
    const candidates = applicationTable.records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id) || epfMemberIdMatches_(epfReadCell_(row, 'Approved Member ID'), id);
    });
    candidates.sort(function (left, right) {
      const leftLinked = ['Membership Fee Receipt Number','Share Receipt Number','Share Fee Receipt Number'].some(function (field) { return String(epfReadCell_(left, field) || '').trim(); });
      const rightLinked = ['Membership Fee Receipt Number','Share Receipt Number','Share Fee Receipt Number'].some(function (field) { return String(epfReadCell_(right, field) || '').trim(); });
      if (leftLinked !== rightLinked) return leftLinked ? -1 : 1;
      return epfDateNumber_(epfReadCell_(right, 'Application Date') || epfReadCell_(right, 'Referral Date')) - epfDateNumber_(epfReadCell_(left, 'Application Date') || epfReadCell_(left, 'Referral Date'));
    });
    application = candidates[0] || null;
    if (application) applicationId = String(epfReadCell_(application, 'Application ID') || '').trim();
  }
  const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true).records;
  const receiptParts = [
    { label:'Membership application fee', head:'Membership Fee', field:'Membership Fee Receipt Number' },
    { label:'Initial share contribution', head:'Share Contribution', field:'Share Receipt Number' },
    { label:'Initial share fee', head:'Share Fee', field:'Share Fee Receipt Number' }
  ];
  const items = receiptParts.map(function (part) {
    const receiptNumber = String(application ? epfReadCell_(application, part.field) : '').trim();
    let receipt = receiptNumber ? receipts.find(function (row) {
      return String(epfReadCell_(row, 'Receipt Number') || '').trim() === receiptNumber;
    }) : null;
    if (!receipt && applicationId) {
      receipt = receipts.find(function (row) {
        const remarks = String(epfReadCell_(row, 'Remarks') || '');
        const head = epfNormalize_(epfReadCell_(row, 'Account Head'));
        return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id) &&
          remarks.indexOf(applicationId) >= 0 && head === epfNormalize_(part.head);
      }) || null;
    }
    if (!receipt) return null;
    const result = {};
    ['Receipt Number','Transaction Date','Account Head','Particulars','Amount','Payment Mode','Bank/UPI Reference','Verification Status','Accounting Status','Accounting Reference'].forEach(function (field) {
      result[field] = epfToClientValue_(epfReadCell_(receipt, field));
    });
    result.Label = part.label;
    result['Application ID'] = applicationId;
    return result;
  }).filter(Boolean);
  const storedPaymentStatus = epfToClientValue_(application ? epfReadCell_(application, 'Payment Status') : '');
  const allAdmissionReceiptsPosted = items.length === receiptParts.length && items.every(function (item) {
    const verification = epfNormalize_(item['Verification Status']);
    const accounting = epfNormalize_(item['Accounting Status']);
    return ['verified','approved','posted'].indexOf(verification) >= 0 && accounting === 'posted';
  });
  return {
    applicationId:applicationId,
    applicationStatus:epfToClientValue_(application ? epfReadCell_(application, 'Final Approval Status') : epfReadCell_(member, 'Membership Status')),
    paymentStatus:storedPaymentStatus || (allAdmissionReceiptsPosted ? 'VERIFIED · all admission receipts posted' : (items.length ? 'PARTIAL · review receipt rows' : 'No linked receipts')),
    items:items
  };
}

/** Return this member's receipt rows for admission and share account review. */
function epfMemberReceiptHistory_(memberId, accountHeads) {
  const id = String(memberId || '').trim();
  if (!id) throw new Error('Member ID is required to load receipt history.');
  const allowed = (accountHeads || []).map(epfNormalize_);
  return epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true).records.filter(function (row) {
    return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id) &&
      (!allowed.length || allowed.indexOf(epfNormalize_(epfReadCell_(row, 'Account Head'))) >= 0);
  }).map(function (row) {
    const result = {};
    ['Receipt Number','Transaction Date','Account Head','Particulars','Amount','Payment Mode','Bank/UPI Reference','Verification Status','Accounting Status','Accounting Reference'].forEach(function (field) {
      result[field] = epfToClientValue_(epfReadCell_(row, field));
    });
    return result;
  }).sort(function (left, right) {
    const leftDate = left['Transaction Date'] ? new Date(left['Transaction Date']).getTime() : 0;
    const rightDate = right['Transaction Date'] ? new Date(right['Transaction Date']).getTime() : 0;
    return (isFinite(leftDate) ? leftDate : 0) - (isFinite(rightDate) ? rightDate : 0);
  });
}

function epfMemberNomineeRows_(memberId, activeOnly) {
  return epfMemberRowsById_(EPF_PORTAL_SHEETS.NOMINEES, memberId).filter(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Nominee Status'));
    return !activeOnly || !status || status === 'active';
  });
}

function epfNomineeDisplay_(record) {
  const fields = {
    'Nominee Name':['Nominee Name','Name'],
    'Gender':['Gender','Nominee Gender'],
    'Date of Birth':['Date of Birth','Nominee Date of Birth','Birth Date'],
    'Relationship':['Relationship','Relationship to Member'],
    'Mobile Number':['Mobile Number','Nominee Mobile','Phone Number'],
    'Email ID':['Email ID','Email','Nominee Email'],
    'Address':['Address','Nominee Address'],
    'Guardian Name':['Guardian Name','Nominee Guardian Name'],
    'Guardian Relationship':['Guardian Relationship','Nominee Guardian Relationship'],
    'Nominee Date of Death':['Nominee Date of Death','Date of Death'],
    'Nominee Change Reason':['Nominee Change Reason','Change Reason'],
    'Nominee Change Reference':['Nominee Change Reference','Change Reference'],
    'Nominee Share Percentage':['Nominee Share Percentage','Share Percentage','Share %'],
    'Nominee Status':['Nominee Status','Status']
  };
  const result = {};
  Object.keys(fields).forEach(function (label) {
    result[label] = epfToClientValue_(epfMemberFieldValue_(record || {}, fields[label]));
  });
  return result;
}

function epfAdminGetMemberDirectoryDetails(token, memberId) {
  epfRequireAdmin_(token);
  const id = epfRequired_(memberId, 'Member ID');
  const memberTable = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
  const memberRows = memberTable.records.filter(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id); });
  if (!memberRows.length) return { success:false, message:'This member was not found in the Members register.' };

  const warnings = [];
  if (memberRows.length > 1) warnings.push('More than one Members row matches this Member ID. Review the displayed rows and reconcile the register before changing member data or relying on the balance summary.');
  const primary = memberRows[0];
  function relatedRows(sheetName, fields) {
    try {
      return epfReadTable_(sheetName, true).records.filter(function (row) {
        return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id);
      }).map(function (row) {
        const result = {};
        fields.forEach(function (field) { result[field] = epfToClientValue_(epfReadCell_(row, field)); });
        return result;
      });
    } catch (error) {
      warnings.push(sheetName + ' could not be loaded: ' + (error.message || 'spreadsheet read error'));
      return [];
    }
  }
  let balance = null;
  if (memberRows.length === 1) {
    try { balance = epfMemberBalanceSummary_(String(epfReadCell_(primary, 'Member ID') || id).trim()); }
    catch (error) { warnings.push('Current balance summary could not be calculated: ' + (error.message || 'balance error')); }
  }
  return epfToClientValue_({
    success:true,
    memberId:id,
    profile:epfMemberProfileDisplay_(primary),
    flags:epfSafeCall_(function () { return epfFlagFields_(id).profile; }, {}),
    memberRecordRows:memberRows.map(epfMemberProfileDisplay_),
    memberRegisterRowCount:memberRows.length,
    nominees:relatedRows(EPF_PORTAL_SHEETS.NOMINEES, ['Nominee Name','Relationship','Gender','Date of Birth','Mobile Number','Email ID','Address','Nominee Share Percentage','Nominee Status','Nominee Change Reason']),
    shareTransactions:relatedRows(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction Date','Transaction Type','Number of Shares','Amount','Verification Status','Receipt Number','Voucher Number','Remarks']),
    loanAccounts:relatedRows(EPF_PORTAL_SHEETS.LOANS, ['PLAN Number','Loan Account ID','Application ID','Loan Type','Sanction Date','Disbursement Date','Loan Amount Sanctioned','Loan Amount Disbursed','Outstanding Principal','Outstanding Interest','Outstanding Penalty','Loan Status']),
    loanApplications:relatedRows(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Loan Type','Loan Purpose','Application Date','Requested Loan Amount','Application Status','Eligibility Amount','Sanctioned Amount','Loan Account ID']),
    balance:balance,
    warnings:warnings
  });
}

function epfGetMemberApprovedDetails(token) {
  try {
    const member = epfRequireMember_(token);
    try { epfMemberAccountNumbers_(member.memberId); } catch (ignoreAccountNumberError) {}
    const record = epfGetMemberRecord_(member.memberId);
    if (!record) return { success:false, message:'Could not load your record.' };
    const nominees = epfMemberNomineeRows_(member.memberId, true);
    return {
      success:true,
      profile:epfMemberProfileDisplay_(record),
      nominee:epfNomineeDisplay_(nominees[0] || {}),
      nominees:nominees.map(epfNomineeDisplay_),
      flags:epfSafeCall_(function () { return epfFlagFields_(member.memberId); }, {}),
      hasNominee:nominees.length > 0
    };
  } catch (error) {
    return { success:false, message:error && error.message ? error.message : 'Could not load your record.' };
  }
}

function epfShareBalance_(memberId) {
  const member = epfGetMemberRecord_(memberId) || {};
  // Operational eligibility uses the master Members opening snapshot only.
  // The separate Tally bridge remains available for historical review, but
  // it is not a second live source for a member's share eligibility.
  const openingSharesValue = epfMemberFieldValue_(member, ['Opening Share Balance','Opening Shares','Share Opening Balance']);
  const openingSharesDateValue = epfMemberFieldValue_(member, ['Opening Share Balance As Of Date','Share Opening Balance Date']);
  const openingSharesDate = openingSharesDateValue instanceof Date ? openingSharesDateValue : (openingSharesDateValue ? new Date(openingSharesDateValue) : null);
  const openingSharesNumber = Number(openingSharesValue);
  const openingSharesValid = openingSharesValue !== '' && openingSharesValue != null && Number.isInteger(openingSharesNumber) && openingSharesNumber >= 0 && openingSharesDate && !isNaN(openingSharesDate.getTime());
  let rows = [];
  try { rows = epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, true).records; } catch (ignore) {}
  let shares = openingSharesValid ? openingSharesNumber : 0;
  rows.forEach(function (row) {
    if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) return;
    if (openingSharesValid) {
      const transactionDateValue = epfReadCell_(row, 'Transaction Date');
      const transactionDate = transactionDateValue instanceof Date ? transactionDateValue : (transactionDateValue ? new Date(transactionDateValue) : null);
      if (transactionDate && !isNaN(transactionDate.getTime()) && transactionDate.getTime() <= openingSharesDate.getTime()) return;
    }
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    if (status && ['verified', 'approved', 'posted'].indexOf(status) < 0) return;
    const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
    const quantity = Number(epfReadCell_(row, 'Number of Shares')) || 0;
    if (!quantity) return;
    shares += (type.indexOf('withdraw') >= 0 || type.indexOf('refund') >= 0 || type.indexOf('redeem') >= 0) ? -quantity : quantity;
  });
  return { shares: Math.max(0, shares), credit: Math.max(0, shares) * 100, openingShares: openingSharesValid ? openingSharesNumber : 0, openingSharesAsOfDate: openingSharesValid ? openingSharesDate : null, openingSharesUnusable: openingSharesValue !== '' && openingSharesValue != null && !openingSharesValid };
}

/**
 * Resolve the member's legacy Tally loan opening balance from one source.
 *
 * Members is the sole operational source for the legacy opening amount.
 * Historical Tally bridge data is deliberately excluded from eligibility so
 * a second workbook cannot silently supply or change an operational balance.
 */
function epfLegacyLoanSnapshot_(memberId, member) {
  const transferredTo = String(epfReadCell_(member || {}, 'Regular Loan Snapshot Transferred To') || '').trim();
  if (transferredTo) {
    const target = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID')) === transferredTo && String(epfReadCell_(row, 'Member ID')) === String(memberId); });
    if (!target) throw new Error('The transferred opening-loan account could not be found. Society reconciliation is required.');
    return {value:0, date:epfReadCell_(member, 'Regular Loan Snapshot Transfer Date'), valid:true, source:'Opening retained in historical record; transferred to ' + transferredTo};
  }
  const memberValue = epfMemberFieldValue_(member || {}, ['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding','Loan Closing Balance','Closing Loan Balance','Closing Loan Outstanding Balance','Loan Balance']);
  const memberDateValue = epfMemberFieldValue_(member || {}, ['Loan Outstanding As Of Date','Loan Balance As On Date','Outstanding Balance Date','Loan Closing Balance As Of Date','Closing Loan Balance As Of Date','Loan Balance Date']);
  const memberDate = epfParseLoanDate_(memberDateValue);
  const memberNumber = typeof memberValue === 'number' ? memberValue : Number(String(memberValue == null ? '' : memberValue).replace(/[₹,\s]/g, ''));
  const memberValid = memberValue !== '' && memberValue != null && isFinite(memberNumber) && memberNumber >= 0 && memberDate;
  if (memberValid) return { value: memberNumber, date: memberDate, valid: true, source: 'Members' };
  return { value: memberNumber, date: memberDate, valid: false, source: memberValue !== '' && memberValue != null ? 'Members' : '' };
}

// The loan account that already holds the member's opening loan balance of
// Tally, or '' when none does (owner, 26-12-2026: one loan was shown as two).
// The opening on the Members sheet and the PLAN account opened from Tally are
// the same loan; until they are linked (Mismatch & Duplicate Review) they must
// still be counted once. Display only: nothing is written or linked here.
function epfOpeningInsideLoan_(memberId, amount, openingDate) {
  if (!(amount > 0)) return '';
  const r2 = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.filter(function (row) {
    return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && !epfIsApartLoan_(row) &&
      !/cancel|void|duplicate|reject/.test(epfNormalize_(epfReadCell_(row, 'Loan Status')));
  });
  const id = function (row) { return String(epfReadCell_(row, 'Loan Account ID') || '').trim(); };
  const start = new Date(2026, 9, 1).getTime();
  const same = loans.find(function (row) {
    if (epfNormalize_(epfReadCell_(row, 'Source')) === 'tallyaccountsetup') return true; // opened with the whole Tally balance
    const opened = epfParseLoanDate_(epfReadCell_(row, 'Opening Balance Date')), first = epfReadCell_(row, 'Opening Principal');
    return !!opened && opened.getTime() <= start && first !== '' && first != null &&
      Math.abs(r2(Number(first) - (Number(epfReadCell_(row, 'Opening Correction Amount')) || 0)) - r2(amount)) < 0.01;
  });
  if (same) return id(same);
  // The rule already used for loan eligibility (epfRegularLoanBalanceSources_):
  // the only open regular loan, started before the opening and dated after it.
  const open = loans.filter(epfLoanIsOpen_);
  if (open.length !== 1 || !openingDate) return '';
  const began = epfParseLoanDate_(epfReadCell_(open[0], 'Disbursement Date')) || epfParseLoanDate_(epfReadCell_(open[0], 'Sanction Date'));
  const dated = epfParseLoanDate_(epfReadCell_(open[0], 'Outstanding As Of Date'));
  return began && dated && began.getTime() <= openingDate.getTime() && dated.getTime() >= openingDate.getTime() ? id(open[0]) : '';
}

/**
 * One balance source for member and administrator views.
 *
 * The Tally closing snapshot in Members is the opening balance for the portal.
 * Only verified portal movements after that snapshot are added, so the same
 * Tally amount is never counted a second time. Loan balances are split into
 * the legacy Tally opening amount and open portal loan accounts; interest and
 * penalty remain visible separately from principal.
 */
function epfMemberBalanceSummary_(memberId) {
  const id = String(memberId || '').trim();
  if (!id) throw new Error('Member ID is required to calculate balances.');
  const member = epfGetMemberRecord_(id) || {};
  const shares = epfShareBalance_(id);
  const legacy = epfLegacyLoanSnapshot_(id, member);
  const legacyValue = legacy.value;
  const legacyDate = legacy.date;
  const legacyNumber = Number(legacyValue);
  const legacyValid = legacy.valid;
  const openLoans = epfGetMemberLoans_(id);
  let portalPrincipal = 0, portalInterest = 0, portalPenalty = 0;
  const portalAccounts = openLoans.map(function (loan) {
    const principal = Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0;
    const interest = Number(epfReadCell_(loan, 'Outstanding Interest')) || 0;
    const penalty = Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0;
    portalPrincipal += Math.max(0, principal);
    portalInterest += Math.max(0, interest);
    portalPenalty += Math.max(0, penalty);
    return {
      accountId: epfToClientValue_(epfReadCell_(loan, 'Loan Account ID') || epfReadCell_(loan, 'Application ID')),
      loanType: epfToClientValue_(epfReadCell_(loan, 'Loan Type')),
      principal: Math.max(0, principal),
      interest: Math.max(0, interest),
      penalty: Math.max(0, penalty),
      totalDue: Math.max(0, principal) + Math.max(0, interest) + Math.max(0, penalty),
      status: epfToClientValue_(epfReadCell_(loan, 'Loan Status'))
    };
  });
  const recordedOpening = legacyValid ? Math.max(0, legacyNumber) : 0;
  const openingInside = epfOpeningInsideLoan_(id, recordedOpening, epfParseLoanDate_(legacyDate));
  const tallyOpeningLoan = openingInside ? 0 : recordedOpening;
  return {
    memberId: id,
    shares: {
      opening: shares.openingShares,
      openingAsOfDate: epfToClientValue_(shares.openingSharesAsOfDate),
      verifiedMovement: shares.shares - shares.openingShares,
      current: shares.shares,
      value: shares.credit,
      openingUnusable: shares.openingSharesUnusable
    },
    loans: {
      tallyOpeningPrincipal: tallyOpeningLoan,
      tallyOpeningAsOfDate: epfToClientValue_(legacyValid ? legacyDate : null),
      tallyOpeningSource: openingInside ? 'Already part of ' + openingInside : (legacy.source || ''),
      portalPrincipal: portalPrincipal,
      portalInterest: portalInterest,
      portalPenalty: portalPenalty,
      currentPrincipal: tallyOpeningLoan + portalPrincipal,
      currentTotalDue: tallyOpeningLoan + portalPrincipal + portalInterest + portalPenalty,
      openingUnusable: legacyValue !== '' && legacyValue != null && !legacyValid,
      accounts: portalAccounts
    }
  };
}

function epfLoanIsOpen_(row) {
  const status = epfNormalize_(epfReadCell_(row, 'Loan Status'));
  const integrity = epfNormalize_(epfReadCell_(row, 'Record Integrity Status'));
  const resolutionId = String(epfReadCell_(row, 'Duplicate Resolution ID') || '').trim();
  if (['duplicatevoid', 'voidduplicate', 'voidedduplicate'].indexOf(status) >= 0 ||
      ['duplicatevoid', 'voidduplicate', 'voidedduplicate'].indexOf(integrity) >= 0 || resolutionId) return false;
  if (['closed', 'fullyrepaid', 'settled', 'foreclosed', 'completed', 'cancelled', 'rejected', 'consolidated'].indexOf(status) >= 0) return false;
  const outstanding = Number(epfReadCell_(row, 'Outstanding Principal')) || Number(epfReadCell_(row, 'Principal Outstanding')) || 0;
  return ['active', 'open', 'approved', 'sanctioned', 'disbursed'].indexOf(status) >= 0 || outstanding > 0;
}

function epfIsActiveLoanApplicationStatus_(status) {
  return ['pendingconsent', 'pendingthreepartyconsent', 'pendingsocietyscrutiny', 'incompletedetails', 'verified', 'processing', 'sanctionedpendingprocessingfee', 'processingfeereceived', 'disbursementinprogress'].indexOf(epfNormalize_(status)) >= 0;
}

function epfGetMemberLoans_(memberId) {
  return epfMemberRowsById_(EPF_PORTAL_SHEETS.LOANS, memberId).filter(epfLoanIsOpen_);
}

function epfLoanAccountIdMatches_(left, right) {
  return String(left == null ? '' : left).trim().toUpperCase() === String(right == null ? '' : right).trim().toUpperCase();
}

function epfFindOpenMemberLoanByAccount_(rows, memberId, accountId) {
  const matches = (rows || []).filter(function (row) {
    return epfLoanAccountIdMatches_(epfReadCell_(row, 'Loan Account ID'), accountId) &&
      epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfLoanIsOpen_(row);
  });
  if (matches.length > 1) throw new Error('More than one open loan-register row matches this account. Ask the administrator to reconcile the duplicate before submitting payment.');
  return matches[0] || null;
}

function epfCountMemberApprovedRegularLoanAccounts_(memberId, loanRows, excludeApplicationId) {
  const loans = loanRows || epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
  const applications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records;
  const excludedApplicationId = String(excludeApplicationId || '').trim();
  const applicationsByAccount = {};
  const loanRegisterKeys = {};
  applications.forEach(function (app) {
    const accountId = String(epfReadCell_(app, 'Loan Account ID') || '').trim();
    if (accountId && !epfLoanRecordIsDuplicateVoided_(app)) applicationsByAccount[accountId] = app;
  });
  const seen = {};
  let count = 0;
  const add = function (keys) {
    const values = keys.filter(function (key) { return !!key; });
    if (values.some(function (key) { return seen[key]; })) return;
    values.forEach(function (key) { seen[key] = true; });
    count += 1;
  };
  loans.forEach(function (loan) {
    if (String(epfReadCell_(loan, 'Member ID')).trim() !== String(memberId).trim() || epfIsApartLoan_(loan)) return;
    if (epfLoanRecordIsDuplicateVoided_(loan)) return;
    const accountId = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    const linkedApp = String(epfReadCell_(loan, 'Application ID') || '').trim() ? null : applicationsByAccount[accountId];
    const applicationId = String(epfReadCell_(loan, 'Application ID') || (linkedApp && epfReadCell_(linkedApp, 'Application ID')) || '').trim();
    // During review/sanction, the application being processed must not count
    // as an already-open loan account. Exclude its linked Loan row too, so a
    // second spell stays attached to the same account rather than counting twice.
    if (excludedApplicationId && applicationId === excludedApplicationId) return;
    if (accountId) loanRegisterKeys[accountId] = true;
    if (applicationId) loanRegisterKeys[applicationId] = true;
    if (!epfLoanIsOpen_(loan)) return;
    add([accountId, applicationId, 'loan-row-' + loan._rowNumber]);
  });
  const countableStatuses = ['approved', 'sanctioned', 'processing', 'sanctionedpendingprocessingfee', 'processingfeereceived', 'disbursementinprogress', 'disbursed'];
  applications.forEach(function (app) {
    if (String(epfReadCell_(app, 'Member ID')).trim() !== String(memberId).trim() || epfIsFestivalLoan_(app)) return;
    if (epfLoanRecordIsDuplicateVoided_(app)) return;
    if (countableStatuses.indexOf(epfNormalize_(epfReadCell_(app, 'Application Status'))) < 0) return;
    const accountId = String(epfReadCell_(app, 'Loan Account ID') || '').trim();
    const applicationId = String(epfReadCell_(app, 'Application ID') || '').trim();
    if (excludedApplicationId && applicationId === excludedApplicationId) return;
    if (loanRegisterKeys[accountId] || loanRegisterKeys[applicationId]) return;
    add([
      accountId,
      applicationId,
      'application-row-' + app._rowNumber
    ]);
  });
  return count;
}

function epfIsFestivalLoan_(loan) {
  return epfNormalize_(epfReadCell_(loan, 'Loan Type')) === epfNormalize_('Festival Advance');
}

function epfHasActiveFestivalAdvance_(memberId, excludeApplicationId) {
  if (epfGetMemberLoans_(memberId).some(function (loan) {
    return epfIsFestivalLoan_(loan) && epfLoanIsOpen_(loan);
  })) return true;
  const inProgress = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.some(function (app) {
    return String(epfReadCell_(app, 'Application ID')).trim() !== String(excludeApplicationId || '').trim() &&
      String(epfReadCell_(app, 'Member ID')).trim() === String(memberId).trim() && epfIsFestivalLoan_(app) &&
      epfNormalize_(epfReadCell_(app, 'Disbursement Status')) === 'disbursementinprogress';
  });
  return inProgress;
}

function epfLoanEmailConsentState_(applicationId, memberId, consentRecords) {
  const appId = String(applicationId || '').trim();
  const applicantId = String(memberId || '').trim();
  const sourceRows = Array.isArray(consentRecords) ? consentRecords : epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true).records;
  const rows = sourceRows.filter(function (row) {
    const rowApplicantId = String(epfReadCell_(row, 'Applicant Member ID') || '').trim();
    return String(epfReadCell_(row, 'Application ID') || '').trim() === appId &&
      (!applicantId || !rowApplicantId || rowApplicantId === applicantId);
  });
  const result = {};
  ['member', 'nominee', 'surety'].forEach(function (type) {
    const roleRows = rows.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'Consent Type')) === type; });
    const latest = roleRows.length ? roleRows[roleRows.length - 1] : null;
    const notNeeded = roleRows.some(function (row) { return epfNormalize_(epfReadCell_(row, 'Consent Link Status')) === 'notrequired'; }); // Smart Loan without surety
    const confirmed = notNeeded || roleRows.some(function (row) { return epfNormalize_(epfReadCell_(row, 'Consent Link Status')) === 'consentverified'; });
    const otpVerified = roleRows.some(function (row) { return ['otpverified', 'consentverified'].indexOf(epfNormalize_(epfReadCell_(row, 'Consent Status'))) >= 0; });
    result[type] = { confirmed: confirmed, otpVerified: otpVerified, status: notNeeded ? 'NOT REQUIRED' : confirmed ? 'CONFIRMED' : !latest ? 'NOT SENT' : epfNormalize_(epfReadCell_(latest, 'Consent Link Status')) === 'pending' ? 'AWAITING CLICK' : otpVerified ? 'OTP VERIFIED' : 'PENDING' };
  });
  result.complete = result.member.confirmed && result.nominee.confirmed && result.surety.confirmed;
  result.pending = ['member', 'nominee', 'surety'].filter(function (type) { return !result[type].confirmed; });
  return result;
}

function epfFestivalApplicationConsentsComplete_(application) {
  const applicationId = String(epfReadCell_(application, 'Application ID')).trim();
  const memberId = String(epfReadCell_(application, 'Member ID')).trim();
  return epfLoanEmailConsentState_(applicationId, memberId).complete;
}

function epfLoanOutstandingAmount_(loan) {
  const principal = Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0;
  const interest = Number(epfReadCell_(loan, 'Outstanding Interest')) || 0;
  const penalty = Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0;
  return Math.max(0, principal + interest + penalty);
}

function epfGetActiveNominee_(memberId) {
  const table = epfReadTable_(APP_CONFIG.SHEETS.NOMINEES, false);
  if (!table.sheet) return null;
  const matches = table.records.filter(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Nominee Status'));
    return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && (!status || status === 'active');
  });
  if (matches.length > 1) throw new Error('More than one active nominee row matches this account. Ask the Society to reconcile the nominee records.');
  if (!matches.length) return null;
  const nominee = matches[0];
  return String(epfReadCell_(nominee, 'Nominee Name') || '').trim() &&
    String(epfReadCell_(nominee, 'Mobile Number') || '').trim() &&
    String(epfReadCell_(nominee, 'Email ID') || '').trim() ? nominee : null;
}

function epfGetSuretySummary_(suretyMemberId) {
  const loansTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
  const applications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records;
  const memberLoans = loansTable.records.filter(function (row) {
    return String(epfReadCell_(row, 'Member ID')).trim() === String(suretyMemberId).trim();
  });
  const openLoans = memberLoans.filter(epfLoanIsOpen_);
  const appByAccount = {};
  applications.forEach(function (app) {
    const account = String(epfReadCell_(app, 'Loan Account ID') || '').trim();
    if (account) appByAccount[account] = app;
  });
  const guaranteedIds = {};
  const guaranteedLoans = [];
  const legacyReferences = [];
  function isLegacySuretyRecord_(loan, application) {
    const source = String(epfReadCell_(loan, 'Source') || '') + ' ' + String(epfReadCell_(loan, 'Loan Status') || '');
    return !!String(epfReadCell_(loan, 'Legacy Loan Confirmation Case ID') || '').trim() ||
      /tally|legacy|import/i.test(source) ||
      (!String(epfReadCell_(loan, 'Application ID') || '').trim() && !application);
  }
  openLoans.forEach(function (loan) {
    const accountId = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    const application = appByAccount[accountId];
    if (isLegacySuretyRecord_(loan, application)) {
      const legacySuretyId = String(epfReadCell_(loan, 'Surety Member ID') || epfReadCell_(loan, 'Guarantor Member ID') || '').trim();
      if (legacySuretyId === String(suretyMemberId).trim()) legacyReferences.push({accountId:accountId || 'Historical loan',borrowerMemberId:String(epfReadCell_(loan,'Member ID')).trim(),loanType:epfReadCell_(loan,'Loan Type'),outstanding:epfLoanOutstandingAmount_(loan),status:epfReadCell_(loan,'Loan Status')});
      return;
    }
    if (!application || String(epfReadCell_(application, 'Surety Member ID')).trim() !== String(suretyMemberId).trim()) return;
    const key = accountId || String(epfReadCell_(application, 'Application ID'));
    if (guaranteedIds[key]) return;
    guaranteedIds[key] = true;
    guaranteedLoans.push({ accountId: accountId, borrowerMemberId: String(epfReadCell_(loan, 'Member ID')).trim(), loanType: epfReadCell_(loan, 'Loan Type'), outstanding: epfLoanOutstandingAmount_(loan), status: epfReadCell_(loan, 'Loan Status') });
  });
  applications.forEach(function (app) {
    if (String(epfReadCell_(app, 'Surety Member ID')).trim() !== String(suretyMemberId).trim()) return;
    const status = epfNormalize_(epfReadCell_(app, 'Application Status'));
    if (['pendingsocietyscrutiny', 'verified', 'processing', 'sanctionedpendingprocessingfee', 'processingfeereceived', 'disbursementinprogress'].indexOf(status) < 0) return;
    const applicationId = String(epfReadCell_(app, 'Application ID') || '').trim();
    const accountId = String(epfReadCell_(app, 'Loan Account ID') || '').trim();
    const linkedLegacyLoan = accountId ? memberLoans.find(function (loan) { return String(epfReadCell_(loan,'Loan Account ID')||'').trim()===accountId; }) : null;
    if (linkedLegacyLoan && isLegacySuretyRecord_(linkedLegacyLoan,app)) {
      legacyReferences.push({accountId:accountId||applicationId,borrowerMemberId:String(epfReadCell_(app,'Member ID')).trim(),loanType:epfReadCell_(app,'Loan Type'),outstanding:Number(epfReadCell_(app,'Requested Loan Amount'))||0,status:epfReadCell_(app,'Application Status')});
      return;
    }
    const key = accountId || applicationId;
    if (guaranteedIds[key]) return;
    guaranteedIds[key] = true;
    guaranteedLoans.push({ accountId: accountId || applicationId, borrowerMemberId: String(epfReadCell_(app, 'Member ID')).trim(), loanType: epfReadCell_(app, 'Loan Type'), outstanding: Number(epfReadCell_(app, 'Requested Loan Amount')) || 0, status: epfReadCell_(app, 'Application Status') });
  });
  return { count: guaranteedLoans.length, limit: 4, eligible: guaranteedLoans.length < 4, guaranteedLoans: guaranteedLoans, legacyReferenceCount:legacyReferences.length, legacyReferences:legacyReferences, loans: memberLoans.map(function (loan) {
    return { loanAccountId: epfReadCell_(loan, 'Loan Account ID'), loanType: epfReadCell_(loan, 'Loan Type'), sanctioned: Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || 0, disbursed: Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || 0, principal: Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0, interest: Number(epfReadCell_(loan, 'Outstanding Interest')) || 0, penalty: Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0, outstanding: epfLoanOutstandingAmount_(loan), emi: Number(epfReadCell_(loan, 'EMI Amount')) || 0, months: Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 0, status: epfReadCell_(loan, 'Loan Status') };
  }) };
}

function epfRetirementDate_(member) {
  const keys = Object.keys(member || {}).filter(function (name) { return epfNormalize_(name).indexOf('retirement') >= 0; });
  for (let i = 0; i < keys.length; i += 1) {
    const value = member[keys[i]];
    if (!value) continue;
    const date = value instanceof Date ? value : new Date(value);
    if (!isNaN(date.getTime())) return date;
  }
  return null;
}

function epfMonthsUntil_(date) {
  const today = new Date();
  let months = (date.getFullYear() - today.getFullYear()) * 12 + date.getMonth() - today.getMonth();
  if (date.getDate() < today.getDate()) months -= 1;
  return months;
}

function epfMemberFieldValue_(member, aliases) {
  const names = Object.keys(member || {});
  let emptyMatch = '';
  for (let i = 0; i < aliases.length; i += 1) {
    const wanted = epfNormalize_(aliases[i]);
    const key = names.find(function (name) { return epfNormalize_(name) === wanted; });
    if (!key) continue;
    const value = member[key];
    if (value != null && String(value).trim() !== '') return value;
    if (emptyMatch === '') emptyMatch = value == null ? '' : value;
  }
  return emptyMatch;
}

function epfServiceMonths_(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || isNaN(date.getTime())) return null;
  const now = new Date();
  let months = (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth();
  if (now.getDate() < date.getDate()) months -= 1;
  return Math.max(0, months);
}

// The member selects the 7th CPC level and cell shown on the latest salary slip.
// Keep the pay-matrix calculation server-side so the submitted value cannot be
// changed by editing the browser field.
function epfSeventhCpcMatrixPay_(levelValue, cellValue) {
  const level = String(levelValue == null ? '' : levelValue).trim().toUpperCase().replace(/^LEVEL\s*/, '');
  const cell = Number(cellValue);
  const starts = {'1':18000,'2':19900,'3':21700,'4':25500,'5':29200,'6':35400,'7':44900,'8':47600,'9':53100,'10':56100,'11':67700,'12':78800,'13':123100,'13A':131100,'14':144200,'15':182200,'16':205400,'17':225000,'18':250000};
  const lastCells = {'1':40,'2':40,'3':40,'4':40,'5':40,'6':40,'7':40,'8':40,'9':40,'10':40,'11':39,'12':34,'13':20,'13A':18,'14':15,'15':8,'16':4,'17':1,'18':1};
  if (!Object.prototype.hasOwnProperty.call(starts, level) || !Number.isInteger(cell) || cell < 1 || cell > lastCells[level]) return null;
  let amount = starts[level];
  for (let index = 1; index < cell; index += 1) amount = Math.round(amount * 1.03 / 100) * 100;
  return amount;
}

// Both member-update handlers and Society approval use the same salary value.
// Currency-formatted display text is never the authority when a matrix is selected.
function epfMemberDetailsBasicSalary_(details) {
  const data = details || {};
  const level = String(data.payMatrixLevel || '').trim();
  const cell = String(data.payMatrixCell || '').trim();
  if (level || cell) {
    if (!level || !cell) throw new Error('Select both the 7th CPC pay level and current pay-matrix cell.');
    const amount = epfSeventhCpcMatrixPay_(level, cell);
    if (!(amount > 0)) throw new Error('Select a valid 7th CPC pay level and current pay-matrix cell.');
    return String(amount);
  }
  const text = String(data.basicSalary == null ? '' : data.basicSalary).trim();
  if (!text) return ''; // Salary is optional for a request updating other details.
  const numeric = text.replace(/^₹\s*/, '');
  const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(numeric);
  const amount = valid ? Number(numeric.replace(/,/g, '')) : NaN;
  if (!(amount > 0) || !isFinite(amount)) throw new Error('Enter a valid monthly basic salary greater than zero.');
  return String(amount);
}

function epfLoanBasicSalaryProfile_(member) {
  const rawBasic = epfMemberFieldValue_(member, ['Basic Salary','Basic Pay','Basic Salary (₹)','Monthly Basic Salary','Basic Pay Amount']);
  const registered = Number(String(rawBasic == null ? '' : rawBasic).replace(/[^0-9.]/g, '')) || 0;
  const designation = String(epfMemberFieldValue_(member, ['Designation','Post / Designation','Official Designation']) || '').trim();
  const level = String(epfMemberFieldValue_(member, ['7th CPC Pay Level','7 CPC Pay Level','Pay Matrix Level','Pay Level']) || '').trim();
  const cell = String(epfMemberFieldValue_(member, ['7th CPC Pay Cell','7 CPC Pay Cell','Pay Matrix Cell','Pay Cell']) || '').trim();
  const matrix = level && cell ? epfSeventhCpcMatrixPay_(level, cell) : null;
  const mismatch = !!(matrix && registered > 0 && Math.abs(matrix - registered) > 0.01);
  const matrixIssue = level && cell && !matrix ? 'The recorded 7th CPC pay level or cell is invalid; the Society must correct it against the official service/pay record.' :
    (mismatch ? 'The Members Basic Salary does not match the recorded 7th CPC pay-matrix level and cell. Ask the Society to verify the designation, level, cell and latest salary slip.' : '');
  const amount = matrix && !mismatch ? matrix : (registered || matrix || 0);
  const source = matrix && !mismatch ? (registered ? '7th CPC pay-matrix level/cell matched to Members Basic Salary' : '7th CPC pay-matrix level/cell; salary slip requires Society verification') :
    (mismatch ? 'Members Basic Salary; pay-matrix level/cell mismatch requires office review' : (registered ? 'Members register Basic Salary; latest salary slip requires Society verification' : 'No Basic Salary or usable pay-matrix level/cell is recorded'));
  return { amount:amount, registeredBasicSalary:registered, matrixBasicSalary:matrix || 0, designation:designation, payMatrixLevel:level, payMatrixCell:cell, matrixMismatch:!!matrixIssue, matrixIssue:matrixIssue, source:source };
}

function epfCalculateLoanEligibility_(memberId, declaredBasicSalary, excludeApplicationId) {
  const member = epfGetMemberRecord_(memberId);
  if (!member || epfNormalize_(epfReadCell_(member, 'Membership Status')) !== 'active') throw new Error('Active member status could not be verified.');
  const joiningDate = epfMemberFieldValue_(member, ['Date of Joining EPFO', 'Date of Joining', 'Joining Date', 'EPFO Joining Date', 'EPFO Date of Joining']);
  const admissionDate = epfMemberFieldValue_(member, ['Society Admission Date', 'Membership Date', 'Date of Admission', 'Member Since', 'Society Joining Date', 'Date of Society Admission', 'Date of Joining the Society']);
  const salaryProfile = epfLoanBasicSalaryProfile_(member);
  const registeredBasicSalary = salaryProfile.registeredBasicSalary;
  const enteredBasicSalary = Number(declaredBasicSalary) || 0;
  const salaryMatrixIssue = declaredBasicSalary == null ? salaryProfile.matrixIssue : '';
  const basicSalary = declaredBasicSalary == null ? salaryProfile.amount : enteredBasicSalary;
  const epfoServiceMonths = epfServiceMonths_(joiningDate);
  const societyServiceMonths = epfServiceMonths_(admissionDate);
  const retirement = epfRetirementDate_(member);
  const months = retirement ? epfMonthsUntil_(retirement) : null;
  // Shares paid and sent by the member count too, before the bank check; the
  // part that rests on them is named (LoanProvisionalShares.js).
  const shares = epfShareBalance_(memberId), waiting = epfWsWaiting_(memberId), confirmedShareCredit = shares.credit;
  shares.shares += waiting.shares; shares.credit += waiting.credit;
  let openLoans = [];
  try { openLoans = epfGetMemberLoans_(memberId); } catch (ignore) {}
  const regularOpenLoans = openLoans.filter(function (loan) { return !epfIsApartLoan_(loan); });
  const festivalOpenLoans = openLoans.filter(epfIsFestivalLoan_);
  const hasActiveFestivalAdvance = festivalOpenLoans.length > 0;
  let regularAccountCount = regularOpenLoans.length;
  try { regularAccountCount = epfCountMemberApprovedRegularLoanAccounts_(memberId, openLoans, excludeApplicationId); } catch (ignore) {}
  const balanceSources = epfRegularLoanBalanceSources_(memberId, excludeApplicationId);
  const legacyLoanSnapshot = epfLegacyLoanSnapshot_(memberId, member);
  const legacyLoanAsOfDate = legacyLoanSnapshot.date;
  const legacyLoanSnapshotUnusable = legacyLoanSnapshot.value !== '' && legacyLoanSnapshot.value != null && !legacyLoanSnapshot.valid;
  // The mapped snapshot is already included in its owning account.
  const legacyLoanOutstanding = balanceSources.unresolved && !balanceSources.sources.length ? balanceSources.snapshotAmount : 0;
  const regularPrincipalOutstanding = balanceSources.sources.reduce(function(sum,row){return sum+row.principal;},0)+legacyLoanOutstanding;
  const regularOutstanding = balanceSources.sources.reduce(function(sum,row){return sum+row.principal+row.interest+row.penalty;},0)+legacyLoanOutstanding;
  const countableRegularAccounts = regularAccountCount + (legacyLoanOutstanding > 0 ? 1 : 0);
  let nominee = null;
  try { nominee = epfGetActiveNominee_(memberId); } catch (ignore) {}
  let capByRetirement = 0;
  if (months !== null && months >= 0) {
    if (months < 6) capByRetirement = 100000;
    else if (months < 60) capByRetirement = shares.credit * months / 12;
    else capByRetirement = shares.credit * 5;
  }
  const shareCap = shares.credit * 5;
  const salaryCap = basicSalary * 20;
  const grossEligible = Math.max(0, Math.floor(Math.min(capByRetirement, shareCap, salaryCap, 1000000)));
  const eligible = Math.max(0, grossEligible - regularOutstanding);
  const reasons = [];
  if (!retirement) reasons.push('The date of retirement is missing or invalid in Members. Submit it through My Profile → Update Missing Details and ask the Society to approve the request.');
  if (epfoServiceMonths === null) reasons.push('Date of Joining EPFO is missing or invalid in Members.');
  else if (epfoServiceMonths < 24) reasons.push('At least two years of EPFO service is required.');
  if (societyServiceMonths === null) reasons.push('Society admission date is missing or invalid in Members.');
  else if (societyServiceMonths < 12) reasons.push('At least one year of Society membership is required.');
  if (!(basicSalary > 0)) reasons.push('Current basic salary is missing or invalid. Enter the amount shown on the latest salary slip.');
  if (salaryMatrixIssue) reasons.push(salaryMatrixIssue);
  if (shares.openingSharesUnusable) reasons.push('The opening share snapshot is missing a valid date or share count. Correct the Members row before using imported shares for eligibility.');
  if (!shares.shares) reasons.push('Verified share balance is missing in Share Transactions or a dated Members opening-share snapshot. Ask the Society to update the share register.');
  if (balanceSources.unresolved) reasons.push(balanceSources.unresolved);
  if (legacyLoanSnapshotUnusable) reasons.push('The imported Tally loan balance is missing a valid as-of date. Correct the Members row before using it for eligibility.');
  if (!nominee) reasons.push('Complete active nominee details, including nominee name, mobile and email, are required before applying.');
  if (grossEligible <= 0) reasons.push('The current share balance and remaining service do not provide a positive loan eligibility.');
  if (grossEligible > 0 && eligible <= 0) reasons.push('Existing Portal loan balances and the Tally opening balance use all current regular-loan eligibility.');
  if (countableRegularAccounts >= 3) reasons.push('A member may have no more than three approved/open regular loan accounts. A positive Tally opening ledger counts as one legacy account; rejected applications and Festival Advances are excluded.');
  if (hasActiveFestivalAdvance) reasons.push('A member may have only one active Festival Advance. Repay and close the existing Festival Advance before applying again.');
  const missingData = !retirement || epfoServiceMonths === null || societyServiceMonths === null || !(basicSalary > 0) || !!salaryMatrixIssue || !shares.shares || !nominee;
  const serviceIneligible = reasons.some(function (reason) { return /at least two years|at least one year/i.test(reason); });
  const zeroGrossEligibility = grossEligible <= 0;
  const baseMissing = !retirement || epfoServiceMonths === null || societyServiceMonths === null || !(basicSalary > 0) || !!salaryMatrixIssue || !shares.shares || !nominee;
  return epfEzEligibility_(epfWsNote_({ memberId: memberId, excludeApplicationId:excludeApplicationId || "", monthsToRetirement: months, shareCount: shares.shares, shareCredit: shares.credit, confirmedShareCredit: confirmedShareCredit, provisionalShareCredit: waiting.credit, waitingSharePayments: waiting.items, openingShares:shares.openingShares, openingSharesAsOfDate:shares.openingSharesAsOfDate ? epfDateInputValue_(shares.openingSharesAsOfDate) : null, shareLimit: shareCap, retirementLimit: capByRetirement, salaryLimit: salaryCap, societyLoanLimit: 1000000, regularDisbursementCap: EPF_REGULAR_DISBURSEMENT_CAP_, secondSpellWaitDays: EPF_SECOND_SPELL_WAIT_DAYS_, openLoanCount: countableRegularAccounts, existingLoans: countableRegularAccounts, legacyLoanOutstanding:legacyLoanOutstanding, legacyLoanAsOfDate:legacyLoanSnapshot.valid ? epfDateInputValue_(legacyLoanAsOfDate) : null, legacyLoanSource:legacyLoanSnapshot.source || '', festivalAdvanceCount: festivalOpenLoans.length, hasActiveFestivalAdvance: hasActiveFestivalAdvance, eligibleAmount: eligible, regularEligibleAmount: eligible, grossEligibleAmount: grossEligible, existingRegularPrincipalOutstanding: regularPrincipalOutstanding, regularPrincipalAsOfDate: epfDateInputValue_(new Date()), existingRegularOutstanding: regularOutstanding, existingPortalRegularOutstanding:regularOutstanding - legacyLoanOutstanding, existingFestivalOutstanding: festivalOpenLoans.reduce(function (sum, loan) { return sum + epfLoanOutstandingAmount_(loan); }, 0), basicSalary: basicSalary, registeredBasicSalary: registeredBasicSalary, matrixBasicSalary:salaryProfile.matrixBasicSalary, designation:salaryProfile.designation, payMatrixLevel:salaryProfile.payMatrixLevel, payMatrixCell:salaryProfile.payMatrixCell, salaryMatrixMismatch:!!salaryMatrixIssue, salaryMatrixIssue:salaryMatrixIssue, salaryBasis:salaryProfile.source, epfoServiceMonths: epfoServiceMonths, societyServiceMonths: societyServiceMonths, nomineeFound: !!nominee, eligible: !baseMissing && !balanceSources.unresolved && !shares.openingSharesUnusable && !legacyLoanSnapshotUnusable && !serviceIneligible && !zeroGrossEligibility && eligible > 0 && countableRegularAccounts < 3, festivalEligible: !hasActiveFestivalAdvance && !baseMissing && !shares.openingSharesUnusable && !legacyLoanSnapshotUnusable && !serviceIneligible && !zeroGrossEligibility && grossEligible >= 23456, missingData: missingData || !!balanceSources.unresolved || shares.openingSharesUnusable || legacyLoanSnapshotUnusable, ineligibilityReasons: reasons }), excludeApplicationId);
}

function epfGetLoanEligibilityPreview(token, payMatrixLevel, payMatrixCell, loanType) {
  try {
    const member = epfRequireMember_(token);
    // Backward compatibility: older clients sent a numeric salary as the
    // second argument. New clients send level and cell.
    const looksLikeLegacySalary = !payMatrixCell && Number(payMatrixLevel) > 1000;
    const level = looksLikeLegacySalary ? '' : String(payMatrixLevel || '').trim();
    const cell = looksLikeLegacySalary ? '' : String(payMatrixCell || '').trim();
    const selected = level || cell ? epfSeventhCpcMatrixPay_(level, cell) : null;
    if ((level || cell) && !(selected > 0)) return { success:false, message:'Select a valid 7th CPC pay level and current pay-matrix cell.' };
    const eligibility = epfCalculateLoanEligibility_(member.memberId, looksLikeLegacySalary ? Number(payMatrixLevel) : (selected || undefined));
    const requestType = epfDetermineLoanRequestType_(member.memberId, eligibility, loanType);
    eligibility.loanRequestType = epfLoanTypeKey_(loanType) === 'festivaladvance' ? 'Fresh loan' : requestType.type;
    eligibility.latestLoanAvailedDate = requestType.latestLoanDate ? epfDateInputValue_(requestType.latestLoanDate) : '';
    eligibility.loanRequestReason = requestType.reason;
    eligibility.existingLoanAccounts = epfGetMemberLoans_(member.memberId).map(function (row) {
      return {
        loanAccountId:epfReadCell_(row, 'Loan Account ID'), loanType:epfReadCell_(row, 'Loan Type'),
        outstanding:Number(epfReadCell_(row, 'Outstanding Principal') || epfReadCell_(row, 'Principal Outstanding')) || 0,
        outstandingInterest:Number(epfReadCell_(row, 'Outstanding Interest')) || 0,
        outstandingPenalty:Number(epfReadCell_(row, 'Outstanding Penalty')) || 0,
        emi:Number(epfReadCell_(row, 'EMI Amount')) || 0, status:epfReadCell_(row, 'Loan Status')
      };
    });
    if (selected) {
      eligibility.selectedPayMatrixLevel = level;
      eligibility.selectedPayMatrixCell = cell;
      eligibility.selectedBasicSalary = selected;
      eligibility.salaryBasis = 'Member-selected 7th CPC pay level and current cell. The Society must verify the uploaded salary slip.';
    }
    return epfClientSafe_({ success:true, eligibility:eligibility });
  } catch (error) { return { success:false, message:error.message || 'Eligibility could not be calculated.' }; }
}

function epfGetWithdrawalBlockers_(memberId) {
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
  const blockers = [];
  loans.forEach(function (row) {
    if (!epfLoanIsOpen_(row)) return;
    const account = epfReadCell_(row, 'Loan Account ID') || epfReadCell_(row, 'Application ID') || 'Loan account';
    if (String(epfReadCell_(row, 'Member ID')).trim() === String(memberId).trim()) blockers.push('Outstanding/open own loan ' + account);
    Object.keys(row).forEach(function (field) {
      const normalized = epfNormalize_(field);
      if ((normalized.indexOf('surety') >= 0 || normalized.indexOf('guarantor') >= 0) && String(row[field]).trim() === String(memberId).trim()) {
        blockers.push('Active surety obligation on ' + account);
      }
    });
  });
  return Array.from(new Set(blockers));
}

function epfRequireMember_(token) {
  if (typeof validateMemberSession !== 'function') throw new Error('Member sign-in functions are missing from Main.gs.');
  const result = validateMemberSession(token);
  if (!result || !result.success) throw new Error((result && result.message) || 'Member session expired. Please sign in again.');
  return { memberId: String(result.memberId).trim(), role: 'MEMBER' };
}

/* --------------------------------------------------------------------------
 * Tally bridge history module
 *
 * The bridge workbook is a separate Google Sheet. Historical amounts and
 * voucher dates are read-only in the portal; administrators may edit only
 * mapping/classification metadata. This keeps the imported accounting record
 * intact while allowing it to be connected to the portal.
 * -------------------------------------------------------------------------- */
function epfTallyBridgeSpreadsheet_() {
  const ids = [];
  const configured = String(APP_CONFIG.TALLY_BRIDGE_SPREADSHEET_ID || '').trim();
  if (configured) ids.push(configured);
  // Finance imports may have created a linked spreadsheet ID in Society
  // Settings. Use it as a safe fallback when the original bridge was moved.
  try {
    const setting = epfSettingRecord_(['TALLY_BRIDGE_SPREADSHEET_ID','TALLY_FINANCE_SPREADSHEET_ID']);
    const fallback = setting && String(setting.value || '').trim();
    if (fallback && ids.indexOf(fallback) < 0) ids.push(fallback);
  } catch (ignore) {}
  if (!ids.length) throw new Error('The Tally bridge spreadsheet ID is not configured.');
  let lastError = null;
  for (let index = 0; index < ids.length; index += 1) {
    try { return epfOpenById_(ids[index]); }
    catch (error) { lastError = error; }
  }
  throw new Error('The Tally bridge spreadsheet could not be opened. Verify the spreadsheet ID and share the spreadsheet with the Apps Script owner account.');
}

function epfTallyBridgeSpec_(sheetName) {
  const specs = {
    'Member Snapshot Upload': { headerRow: 1, startColumn: 1 },
    'Portal Opening Import': { headerRow: 1, startColumn: 1 },
    'Portal Voucher Import': { headerRow: 1, startColumn: 1 },
    // Separate, read-only source for vouchers preceding the operational import window.
    // Never append prior-period history to Portal Voucher Import: that tab is used by
    // the normal Tally import/reconciliation workflow.
    'Portal Historical Loan Archive': { headerRow: 1, startColumn: 1 },
    'Society Investment Register': { headerRow: 5, startColumn: 2 },
    'Member FD Register': { headerRow: 5, startColumn: 2 }
  };
  return specs[String(sheetName || '').trim()] || null;
}

function epfTallyBridgeRows_(sheetName) {
  const spec = epfTallyBridgeSpec_(sheetName);
  if (!spec) throw new Error('This Tally bridge tab is not available through the portal.');
  const sheet = epfTallyBridgeSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) throw new Error('The Tally bridge spreadsheet is missing the "' + sheetName + '" tab.');
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (lastRow < spec.headerRow || lastColumn < spec.startColumn) return { sheet: sheet, headers: [], records: [] };
  const width = lastColumn - spec.startColumn + 1;
  const values = sheet.getRange(spec.headerRow, spec.startColumn, lastRow - spec.headerRow + 1, width).getValues();
  const headers = values[0].map(function (value) { return String(value == null ? '' : value).trim(); });
  const records = values.slice(1).map(function (row, index) {
    const record = { _rowNumber: spec.headerRow + index + 1, _sheetName: sheetName };
    headers.forEach(function (header, column) { if (header) record[header] = row[column]; });
    return record;
  }).filter(function (record) {
    return headers.some(function (header) { return header && record[header] !== '' && record[header] != null; });
  });
  return { sheet: sheet, headers: headers, records: epfMidRead_(records), spec: spec };
}

function epfTallyBridgeRowsOptional_(sheetName) {
  const spec = epfTallyBridgeSpec_(sheetName);
  if (!spec) throw new Error('This Tally bridge tab is not available through the portal.');
  const sheet = epfTallyBridgeSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) return { sheet: null, headers: [], records: [], missing: true, spec: spec };
  const lastRow = sheet.getLastRow(), lastColumn = sheet.getLastColumn();
  if (lastRow < spec.headerRow || lastColumn < spec.startColumn) return { sheet: sheet, headers: [], records: [], missing: false, spec: spec };
  const width = lastColumn - spec.startColumn + 1;
  const values = sheet.getRange(spec.headerRow, spec.startColumn, lastRow - spec.headerRow + 1, width).getValues();
  const headers = values[0].map(function (value) { return String(value == null ? '' : value).trim(); });
  const records = values.slice(1).map(function (row, index) {
    const record = { _rowNumber: spec.headerRow + index + 1, _sheetName: sheetName };
    headers.forEach(function (header, column) { if (header) record[header] = row[column]; });
    return record;
  }).filter(function (record) {
    return headers.some(function (header) { return header && record[header] !== '' && record[header] != null; });
  });
  return { sheet: sheet, headers: headers, records: epfMidRead_(records), missing: false, spec: spec };
}

function epfTallyHistoryDate_(value) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const text = String(value).trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial >= 20000 && serial <= 100000) {
      const utc = Date.UTC(1899, 11, 30) + Math.round(serial * 86400000);
      const excelDate = new Date(utc);
      return new Date(excelDate.getUTCFullYear(), excelDate.getUTCMonth(), excelDate.getUTCDate());
    }
  }
  const d = new Date(text);
  return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function epfTallyHistoryDateInRange_(value, from, to) {
  const date = epfTallyHistoryDate_(value);
  if (!date) return !from && !to;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function epfTallyBridgeClientRow_(record, fields) {
  const out = { sourceRow: record._rowNumber, sourceSheet: record._sheetName };
  (fields || Object.keys(record)).forEach(function (field) {
    if (field.charAt(0) === '_') return;
    const value = record[field];
    const isDateField = /(date|as of|maturity)/i.test(String(field));
    const parsedDate = isDateField ? epfTallyHistoryDate_(value) : null;
    out[field] = parsedDate ? Utilities.formatDate(parsedDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy') : epfToClientValue_(value);
  });
  return out;
}

function epfTallyBridgeMemberMatches_(record, memberId) {
  const value = String(record['Member ID'] == null ? '' : record['Member ID']).trim();
  return !!value && (typeof epfMemberIdMatches_ === 'function' ? epfMemberIdMatches_(value, memberId) : epfNormalize_(value) === epfNormalize_(memberId));
}

function epfTallyHistoryFilters_(filters) {
  const input = filters && typeof filters === 'object' ? filters : {};
  return {
    from: epfTallyHistoryDate_(input.from),
    to: epfTallyHistoryDate_(input.to),
    memberId: String(input.memberId || '').trim(),
    group: epfNormalize_(input.group),
    ledger: epfNormalize_(input.ledger),
    voucherType: epfNormalize_(input.voucherType),
    includeAllForMember: input.includeAllForMember === true,
    includeAllBridgeRecords: input.includeAllBridgeRecords === true,
    includeRelatedLoanVouchers: input.includeRelatedLoanVouchers === true
  };
}

function epfIsLoansAndAdvancesGroup_(groupName) {
  return /loans?\s*(?:&|and)\s*advances/i.test(String(groupName || '').trim());
}

function epfIsLoanAdvanceVoucher_(voucherType) {
  return /^(pay\s*advance|payment)$/i.test(String(voucherType || '').trim());
}

function epfIsPayAdvanceVoucher_(voucherType) {
  return /^pay\s*advance$/i.test(String(voucherType || '').trim());
}

function epfTallyLoanVoucherIdentity_(row) {
  const voucherNo = String(row['Invoice Number'] || row['Voucher Number'] || '').trim();
  if (!voucherNo) return '';
  const date = epfTallyHistoryDate_(row['Date']);
  const ledger = epfNormalize_(row['Ledger Name'] || row['Tally Ledger Name']);
  const amount = Number(row['Ledger Amt'] || row['Amount'] || row['Ledger Amount'] || 0);
  const side = epfNormalize_(row['DrCr'] || row['Dr/Cr'] || row['Debit/Credit']);
  return [date ? date.getTime() : '', ledger, epfNormalize_(voucherNo), isFinite(amount) ? amount.toFixed(2) : '', side].join('|');
}

function epfTallyMemberLedgerIndex_(memberId, openingRecords, voucherRecords) {
  const id = String(memberId || '').trim();
  const candidates = Object.create(null), loanCandidates = Object.create(null), owners = Object.create(null);
  (openingRecords || []).concat(voucherRecords || []).forEach(function (row) {
    const ledgerName = String(row['Ledger Name'] || row['Tally Ledger Name'] || '').trim();
    const key = epfNormalize_(ledgerName), owner = epfNormalize_(row['Member ID']);
    if (!key) return;
    if (owner) {
      if (!owners[key]) owners[key] = Object.create(null);
      owners[key][owner] = true;
    }
    if (!id || !epfTallyBridgeMemberMatches_(row, id)) return;
    candidates[key] = ledgerName;
    if (epfIsLoansAndAdvancesGroup_(row['Ledger Group'] || row['Group Name'] || row['Tally Group'])) loanCandidates[key] = ledgerName;
  });
  const ledgerKeys = Object.create(null), loanLedgerKeys = Object.create(null);
  let mappingConflicts = 0, loanLedgerMappingConflicts = 0;
  Object.keys(candidates).forEach(function (key) {
    if (Object.keys(owners[key] || {}).length > 1) {
      mappingConflicts++;
      if (loanCandidates[key]) loanLedgerMappingConflicts++;
      return;
    }
    ledgerKeys[key] = candidates[key];
    if (loanCandidates[key]) loanLedgerKeys[key] = loanCandidates[key];
  });
  return { ledgerKeys: ledgerKeys, loanLedgerKeys: loanLedgerKeys, mappingConflicts: mappingConflicts, loanLedgerMappingConflicts: loanLedgerMappingConflicts };
}

function epfTallyMemberLoanSummary_(memberId, openingRecords, voucherRecords, historicalArchiveRecords, ledgerIndex) {
  const id = String(memberId || '').trim();
  if (!id) return null;
  const index = ledgerIndex || epfTallyMemberLedgerIndex_(id, openingRecords, voucherRecords);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (date) { return date ? Utilities.formatDate(date, tz, 'dd-MMM-yyyy') : ''; };
  const loanLedgers = [], loanLedgerNames = Object.create(null);
  const addLoanLedger = function (name, group, debit, credit) {
    const ledgerName = String(name || '').trim(), key = epfNormalize_(ledgerName);
    if (!key || loanLedgerNames[key]) return;
    loanLedgerNames[key] = true;
    loanLedgers.push({ ledgerName: ledgerName, group: String(group || '').trim(), openingDr: Number(debit || 0), openingCr: Number(credit || 0) });
  };
  (openingRecords || []).forEach(function (row) {
    if (!epfTallyBridgeMemberMatches_(row, id) || !epfIsLoansAndAdvancesGroup_(row['Group Name'] || row['Ledger Group'] || row['Tally Group'])) return;
    addLoanLedger(row['Ledger Name'] || row['Tally Ledger Name'], row['Group Name'] || row['Ledger Group'] || row['Tally Group'], row['Opening Dr'], row['Opening Cr']);
  });
  const currentVouchers = voucherRecords || [], archiveVouchers = historicalArchiveRecords || [];
  const operationalIdentities = Object.create(null);
  currentVouchers.forEach(function (row) { const key = epfTallyLoanVoucherIdentity_(row); if (key) operationalIdentities[key] = true; });
  let latestAdvance = null, latestAdvanceInWindow = null, earliestDate = null, latestDate = null, loanVoucherCount = 0, historicalArchiveVoucherCount = 0;
  const migrationStart = new Date(2026, 3, 1), migrationEnd = new Date(2026, 8, 30);
  const sourceVouchers = currentVouchers.concat(archiveVouchers.filter(function (row) {
    const key = epfTallyLoanVoucherIdentity_(row);
    return !key || !operationalIdentities[key];
  }));
  sourceVouchers.forEach(function (row) {
    const ledgerName = String(row['Ledger Name'] || row['Tally Ledger Name'] || '').trim(), key = epfNormalize_(ledgerName);
    const directMatch = epfTallyBridgeMemberMatches_(row, id);
    const mappedLoanLedgerMatch = !!(key && index.loanLedgerKeys[key]);
    if (!directMatch && !mappedLoanLedgerMatch) return;
    const date = epfTallyHistoryDate_(row['Date']);
    const rawGroup = row['Ledger Group'] || row['Group Name'] || row['Tally Group'];
    const group = epfIsLoansAndAdvancesGroup_(rawGroup) ? rawGroup : (mappedLoanLedgerMatch ? 'Loans & Advances' : rawGroup);
    if (!epfIsLoansAndAdvancesGroup_(group)) return;
    if (date) {
      if (!earliestDate || date < earliestDate) earliestDate = date;
      if (!latestDate || date > latestDate) latestDate = date;
    }
    loanVoucherCount++;
    if (row._sheetName === 'Portal Historical Loan Archive') historicalArchiveVoucherCount++;
    addLoanLedger(ledgerName, group, 0, 0);
    const voucherType = String(row['Voucher Type'] || '').trim();
    const side = String(row['DrCr'] || row['Dr/Cr'] || '').trim().toUpperCase();
    if (!epfIsPayAdvanceVoucher_(voucherType) || !date || (side && side !== 'DR' && side !== 'DEBIT')) return;
    const advance = { dateObj: date, date: fmt(date), isoDate: Utilities.formatDate(date, tz, 'yyyy-MM-dd'), voucherType: voucherType, voucherNo: String(row['Invoice Number'] || row['Voucher Number'] || '').trim(), ledgerName: ledgerName, amount: Number(row['Ledger Amt'] || row['Amount'] || row['Ledger Amount'] || 0), sourceRow: Number(row._rowNumber || 0), sourceSheet: String(row._sheetName || 'Portal Voucher Import') };
    if (!latestAdvance || date > latestAdvance.dateObj || (date.getTime() === latestAdvance.dateObj.getTime() && advance.sourceRow > latestAdvance.sourceRow)) latestAdvance = advance;
    if (date >= migrationStart && date <= migrationEnd && (!latestAdvanceInWindow || date > latestAdvanceInWindow.dateObj || (date.getTime() === latestAdvanceInWindow.dateObj.getTime() && advance.sourceRow > latestAdvanceInWindow.sourceRow))) latestAdvanceInWindow = advance;
  });
  return {
    memberId: id,
    loanLedgers: loanLedgers,
    latestPayAdvance: latestAdvance ? { date: latestAdvance.date, isoDate: latestAdvance.isoDate, voucherType: latestAdvance.voucherType, voucherNo: latestAdvance.voucherNo, ledgerName: latestAdvance.ledgerName, amount: latestAdvance.amount, sourceRow: latestAdvance.sourceRow, sourceSheet: latestAdvance.sourceSheet } : null,
    latestPayAdvanceInWindow: latestAdvanceInWindow ? { date: latestAdvanceInWindow.date, isoDate: latestAdvanceInWindow.isoDate, voucherType: latestAdvanceInWindow.voucherType, voucherNo: latestAdvanceInWindow.voucherNo, ledgerName: latestAdvanceInWindow.ledgerName, amount: latestAdvanceInWindow.amount, sourceRow: latestAdvanceInWindow.sourceRow, sourceSheet: latestAdvanceInWindow.sourceSheet } : null,
    migrationWindow: '01-Apr-2026 to 30-Sep-2026',
    loanVoucherCount: loanVoucherCount,
    historicalArchiveVoucherCount: historicalArchiveVoucherCount,
    earliestVoucherDate: fmt(earliestDate),
    latestVoucherDate: fmt(latestDate),
    mappingConflicts: index.mappingConflicts,
    loanLedgerMappingConflicts: index.loanLedgerMappingConflicts
  };
}

function epfTallyAllMemberLoanSummaries_(openingRecords, voucherRecords, historicalArchiveRecords, memberRecords, archiveAvailable, archiveRecordCount) {
  const ids = Object.create(null), names = Object.create(null);
  (openingRecords || []).concat(voucherRecords || [], historicalArchiveRecords || []).forEach(function (row) {
    const memberId = String(row['Member ID'] || '').trim(), key = epfNormalize_(memberId);
    if (memberId && key && !ids[key]) ids[key] = memberId;
  });
  (memberRecords || []).forEach(function (row) {
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim(), key = epfNormalize_(memberId);
    if (key) names[key] = String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'Member Name') || epfReadCell_(row, 'Name') || '').trim();
  });
  return Object.keys(ids).map(function (key) {
    const summary = epfTallyMemberLoanSummary_(ids[key], openingRecords, voucherRecords, historicalArchiveRecords);
    if (!summary || (!summary.loanLedgers.length && !summary.latestPayAdvance)) return null;
    summary.memberName = names[key] || '';
    summary.historicalArchiveAvailable = archiveAvailable === true;
    summary.historicalArchiveRecordCount = Number(archiveRecordCount || 0);
    return summary;
  }).filter(Boolean).sort(function (a, b) { return String(a.memberName || a.memberId).localeCompare(String(b.memberName || b.memberId)) || String(a.memberId).localeCompare(String(b.memberId)); });
}

function epfTallyHistoryRowsForAdmin_(filters, sources) {
  const result = [];
  const opening = sources && sources.opening || epfTallyBridgeRows_('Portal Opening Import');
  const vouchers = sources && sources.vouchers || epfTallyBridgeRows_('Portal Voucher Import');
  const historicalArchive = sources && sources.historicalArchive || epfTallyBridgeRowsOptional_('Portal Historical Loan Archive');
  const memberLedgerIndex = sources && sources.memberLedgerIndex || (filters.memberId && filters.includeRelatedLoanVouchers ? epfTallyMemberLedgerIndex_(filters.memberId, opening.records, vouchers.records) : null);
  const mappedLedgerKeys = memberLedgerIndex ? memberLedgerIndex.ledgerKeys : {};
  const mappedLoanLedgerKeys = memberLedgerIndex ? memberLedgerIndex.loanLedgerKeys : {};
  const seenSourceRows = {};
  // Years before 01-04-2026 (administrators only): in date order for a chosen
  // member, ledger or period; after the current rows when nothing is chosen.
  const earlierRows = sources && sources.earlier && !(filters.includeAllBridgeRecords && !filters.memberId) ? epfTeyHistoryRows_(filters, sources.earlier) : [];
  const earlierFirst = !!(filters.memberId || filters.ledger || filters.from || filters.to);
  const onlyEarlier = earlierRows.length && filters.to && filters.to < EPF_TEY_END_;
  const addRow = function (row) {
    const key = String(row.sourceSheet || '') + '#' + String(row.sourceRow || '');
    if (seenSourceRows[key]) return;
    seenSourceRows[key] = true;
    result.push(row);
  };
  if (earlierFirst) earlierRows.forEach(addRow);
  opening.records.forEach(function (row) {
    if (onlyEarlier) return;   // the opening of 01-04-2026 is after the chosen period
    if (filters.memberId && !epfTallyBridgeMemberMatches_(row, filters.memberId)) return;
    const openingGroup = row['Group Name'] || row['Ledger Group'] || row['Tally Group'];
    if (filters.group && epfNormalize_(openingGroup) !== filters.group) return;
    if (filters.ledger && epfNormalize_(row['Ledger Name'] || row['Tally Ledger Name']) !== filters.ledger) return;
    if (filters.voucherType) return;
    const openingDate = row['Date'] || row['Opening Date'] || row['Balance As Of Date'];
    if ((filters.from || filters.to) && openingDate && !epfTallyHistoryDateInRange_(openingDate, filters.from, filters.to)) return;
    addRow(epfTallyBridgeClientRow_(row, ['Ledger Name','Group Name','Opening Dr','Opening Cr','Member ID','Portal Account Head','Ledger Alias','Member Ledger Role','Mapping Status','Review Notes']));
  });
  vouchers.records.forEach(function (row) {
    const directMemberMatch = !filters.memberId || epfTallyBridgeMemberMatches_(row, filters.memberId);
    const ledgerKey = epfNormalize_(row['Ledger Name'] || row['Tally Ledger Name']);
    const rawVoucherGroup = row['Ledger Group'] || row['Group Name'] || row['Tally Group'];
    const voucherGroup = epfIsLoansAndAdvancesGroup_(rawVoucherGroup) ? rawVoucherGroup : (memberLedgerIndex && memberLedgerIndex.loanLedgerKeys[ledgerKey] ? 'Loans & Advances' : rawVoucherGroup);
    const isRelatedMappedLedger = !!(filters.memberId && filters.includeRelatedLoanVouchers && ledgerKey && mappedLedgerKeys[ledgerKey]);
    if (filters.memberId && !directMemberMatch && !isRelatedMappedLedger) return;
    if (filters.group && epfNormalize_(voucherGroup) !== filters.group) return;
    if (filters.ledger && epfNormalize_(row['Ledger Name'] || row['Tally Ledger Name']) !== filters.ledger) return;
    if (filters.voucherType && epfNormalize_(row['Voucher Type']) !== filters.voucherType) return;
    if (!epfTallyHistoryDateInRange_(row['Date'], filters.from, filters.to)) return;
    const clientRow = epfTallyBridgeClientRow_(row, ['Voucher Type','Date','Invoice Number','Ledger Name','Ledger Amt','DrCr','Reference','Narration','Ledger Group','Member ID','Portal Loan Account ID','Receipt / Payment','Receipt / Payment Category','Suggested Event Class','Legacy Loan Event Class','Legacy Loan Type','Mapping Status','Review Notes']);
    if (!clientRow['Ledger Group'] && !clientRow['Group Name'] && epfIsLoansAndAdvancesGroup_(voucherGroup)) clientRow['Ledger Group'] = voucherGroup;
    if (isRelatedMappedLedger && !directMemberMatch) clientRow.historyMatch = epfIsLoansAndAdvancesGroup_(voucherGroup) || (memberLedgerIndex && memberLedgerIndex.loanLedgerKeys[ledgerKey]) ? 'same-member-loan-ledger' : 'same-member-mapped-ledger';
    addRow(clientRow);
  });
  const operationalVoucherIdentities = Object.create(null);
  vouchers.records.forEach(function (row) {
    const key = epfTallyLoanVoucherIdentity_(row);
    if (key) operationalVoucherIdentities[key] = true;
  });
  historicalArchive.records.forEach(function (row) {
    const ledgerName = row['Ledger Name'] || row['Tally Ledger Name'] || '';
    const ledgerKey = epfNormalize_(ledgerName);
    const directMemberMatch = !filters.memberId || epfTallyBridgeMemberMatches_(row, filters.memberId);
    const isMappedLoanLedger = !!(filters.memberId && filters.includeRelatedLoanVouchers && ledgerKey && mappedLoanLedgerKeys[ledgerKey]);
    if (filters.memberId && !directMemberMatch && !isMappedLoanLedger) return;
    const identity = epfTallyLoanVoucherIdentity_(row);
    if (identity && operationalVoucherIdentities[identity]) return;
    const rawGroup = row['Ledger Group'] || row['Group Name'] || row['Tally Group'];
    const group = epfIsLoansAndAdvancesGroup_(rawGroup) ? rawGroup : (isMappedLoanLedger ? 'Loans & Advances' : rawGroup);
    if (!epfIsLoansAndAdvancesGroup_(group) || !epfIsPayAdvanceVoucher_(row['Voucher Type'])) return;
    if (filters.group && epfNormalize_(group) !== filters.group) return;
    if (filters.ledger && epfNormalize_(ledgerName) !== filters.ledger) return;
    if (filters.voucherType && epfNormalize_(row['Voucher Type']) !== filters.voucherType) return;
    if (!epfTallyHistoryDateInRange_(row['Date'], filters.from, filters.to)) return;
    const clientRow = epfTallyBridgeClientRow_(row, ['Voucher Type','Date','Invoice Number','Voucher Number','Ledger Name','Tally Ledger Name','Ledger Amt','Ledger Amount','Amount','DrCr','Dr/Cr','Reference','Narration','Ledger Group','Group Name','Member ID','Mapping Status','Review Notes','Source Workbook','Source Sheet','Archive Note']);
    if (!clientRow['Ledger Group'] && !clientRow['Group Name']) clientRow['Ledger Group'] = group;
    if (isMappedLoanLedger && !epfTallyBridgeMemberMatches_(row, filters.memberId)) {
      clientRow.historyMatch = String(row['Member ID'] || '').trim() ? 'member-id-conflict' : 'same-member-loan-ledger';
    }
    addRow(clientRow);
  });
  if (!earlierFirst) earlierRows.forEach(addRow);
  const investments = epfTallyBridgeRows_('Society Investment Register');
  investments.records.forEach(function (row) {
    if (filters.memberId) return;
    if (filters.group && epfNormalize_(row['Tally Group'] || row['Group Name'] || row['Ledger Group']) !== filters.group) return;
    if (filters.ledger && epfNormalize_(row['Tally Ledger Name']) !== filters.ledger) return;
    if (filters.voucherType) return;
    const investmentDate = row['Deposit / Purchase Date'] || row['Balance As Of Date'];
    if ((filters.from || filters.to) && investmentDate && !epfTallyHistoryDateInRange_(investmentDate, filters.from, filters.to)) return;
    addRow(epfTallyBridgeClientRow_(row, ['Investment ID','Tally Ledger Name','Tally Group','Portal Account Head','Investment Category','Owner Scope','Closing Balance as of 30-Sep-2026','Balance As Of Date','Institution / Bank','Certificate / Deposit Reference','Deposit / Purchase Date','Maturity Date','Interest / Dividend Rate','Reserve / Restriction Purpose','Member ID','Mapping Status','Review Notes']));
  });
  const memberFds = epfTallyBridgeRows_('Member FD Register');
  memberFds.records.forEach(function (row) {
    if (filters.memberId && !epfTallyBridgeMemberMatches_(row, filters.memberId)) return;
    if (filters.group && epfNormalize_(row['Tally Group'] || row['Group Name'] || row['Ledger Group']) !== filters.group) return;
    if (filters.ledger && epfNormalize_(row['Tally Ledger Name']) !== filters.ledger) return;
    if (filters.voucherType) return;
    const fdDate = row['Deposit Date'] || row['Balance As Of Date'];
    if ((filters.from || filters.to) && fdDate && !epfTallyHistoryDateInRange_(fdDate, filters.from, filters.to)) return;
    addRow(epfTallyBridgeClientRow_(row, ['Deposit ID','Tally Ledger Name','Tally Group','Member ID','Member FD / Deposit Type','Closing Balance as of 30-Sep-2026','Balance As Of Date','Deposit Date','Maturity Date','Interest Rate','Liability Section','Mapping Status','Review Notes']));
  });
  return filters.includeAllBridgeRecords || (filters.includeAllForMember && filters.memberId) ? result : result.slice(0, sources && sources.earlier && sources.earlier.loaded ? EPF_TALLY_HISTORY_MAX_ALL_YEARS_ : 2500);
}
// One full year of every ledger is about 2,500 lines.
const EPF_TALLY_HISTORY_MAX_ALL_YEARS_ = 6000;

function epfAdminGetTallyHistory(token, filters) {
  epfRequireAdmin_(token);
  const normalized = epfTallyHistoryFilters_(filters);
  const opening = epfTallyBridgeRows_('Portal Opening Import');
  const vouchers = epfTallyBridgeRows_('Portal Voucher Import');
  const historicalArchive = epfTallyBridgeRowsOptional_('Portal Historical Loan Archive');
  const earlier = epfTallyEarlierYears_();
  const loansPaid = epfTeyWithLoansPaid_(historicalArchive, earlier);
  const memberRecords = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const memberLedgerIndex = normalized.memberId
    ? epfTallyMemberLedgerIndex_(normalized.memberId, opening.records, vouchers.records)
    : null;
  const rows = epfTallyHistoryRowsForAdmin_(normalized, {
    opening: opening,
    vouchers: vouchers,
    historicalArchive: historicalArchive,
    memberLedgerIndex: normalized.includeRelatedLoanVouchers ? memberLedgerIndex : null,
    earlier: earlier
  });
  const groups = [], voucherTypes = [];
  ['Portal Opening Import','Portal Voucher Import','Portal Historical Loan Archive','Society Investment Register','Member FD Register'].forEach(function (sheetName) {
    const bridge = sheetName === 'Portal Historical Loan Archive' ? historicalArchive : epfTallyBridgeRows_(sheetName);
    if (bridge.missing) return;
    bridge.records.forEach(function (row) {
      const value = String(row['Group Name'] || row['Ledger Group'] || row['Tally Group'] || '').trim();
      if (value && groups.indexOf(value) < 0) groups.push(value);
      const voucherType = String(row['Voucher Type'] || '').trim();
      if (voucherType && voucherTypes.indexOf(voucherType) < 0) voucherTypes.push(voucherType);
    });
  });
  groups.sort(function (a, b) { return a.localeCompare(b); });
  voucherTypes.sort(function (a, b) { return a.localeCompare(b); });
  const relatedLoanLedgerRows = rows.filter(function (row) { return row.historyMatch === 'same-member-loan-ledger'; }).length;
  const memberLoanSummary = normalized.memberId
    ? epfTallyMemberLoanSummary_(normalized.memberId, opening.records, vouchers.records, loansPaid.records, memberLedgerIndex)
    : null;
  const memberLoanSummaries = normalized.memberId
    ? []
    : epfTallyAllMemberLoanSummaries_(opening.records, vouchers.records, loansPaid.records, memberRecords, !loansPaid.missing, loansPaid.records.length);
  if (memberLoanSummary) {
    memberLoanSummary.historicalArchiveAvailable = !loansPaid.missing;
    memberLoanSummary.historicalArchiveRecordCount = loansPaid.records.length;
  }
  const completeHistory = normalized.includeAllForMember && normalized.memberId || normalized.includeAllBridgeRecords;
  return {
    success: true,
    rows: rows,
    groups: groups,
    voucherTypes: voucherTypes,
    relatedLoanLedgerRows: relatedLoanLedgerRows,
    mappedLoanLedgerCount: memberLedgerIndex ? Object.keys(memberLedgerIndex.loanLedgerKeys).length : 0,
    loanLedgerMappingConflicts: memberLedgerIndex ? memberLedgerIndex.loanLedgerMappingConflicts : 0,
    memberLoanSummary: memberLoanSummary,
    memberLoanSummaries: memberLoanSummaries,
    earlierYearsLoaded: earlier.loaded,
    historicalArchiveAvailable: !loansPaid.missing,
    historicalArchiveRecordCount: loansPaid.records.length,
    migrationWindow: '01-Apr-2026 to 30-Sep-2026',
    truncated: !completeHistory && rows.length >= (earlier.loaded ? EPF_TALLY_HISTORY_MAX_ALL_YEARS_ : 2500),
    message: rows.length ? '' : 'No Tally bridge rows matched the selected filters.'
  };
}

// Members see their history only from 01-04-2026 (owner's decision,
// 19-12-2026); administrators' own screens keep the full history.
const EPF_MEMBER_HISTORY_FROM_ = new Date(2026, 3, 1);
function epfMemberHistoryDate_(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const text = String(value == null ? '' : value).trim();
  const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  let m = text.match(/^(\d{1,2})[-\/ ]([A-Za-z]{3})[a-z]*[-\/ ](\d{4})/);
  if (m && months[m[2].toLowerCase()] != null) return new Date(Number(m[3]), months[m[2].toLowerCase()], Number(m[1]));
  m = text.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return epfTallyHistoryDate_(text);
}
// False inside an administrator's View Member Portal call: admins see the full history there.
function epfMemberHistoryLimited_() {
  return !(typeof EPF_VIEW_AS_ !== 'undefined' && EPF_VIEW_AS_);
}
function epfMemberHistoryVisible_(value) {
  if (!epfMemberHistoryLimited_()) return true;
  const d = epfMemberHistoryDate_(value);
  return !d || d >= EPF_MEMBER_HISTORY_FROM_;
}

function epfGetMemberTallyHistory(token, filters) {
  const session = epfRequireMember_(token);
  const normalized = epfTallyHistoryFilters_(filters);
  const limited = epfMemberHistoryLimited_();
  if (limited && (!normalized.from || normalized.from < EPF_MEMBER_HISTORY_FROM_)) normalized.from = EPF_MEMBER_HISTORY_FROM_;
  normalized.memberId = session.memberId;
  normalized.includeAllForMember = true;
  normalized.includeRelatedLoanVouchers = true;
  const opening = epfTallyBridgeRows_('Portal Opening Import');
  const vouchers = epfTallyBridgeRows_('Portal Voucher Import');
  // Loans before 01-04-2026 are part of the opening balance; members do not see the older archive.
  const historicalArchive = limited ? { sheet: null, headers: [], records: [], missing: true } : epfTallyBridgeRowsOptional_('Portal Historical Loan Archive');
  const memberLedgerIndex = epfTallyMemberLedgerIndex_(session.memberId, opening.records, vouchers.records);
  // View Member Portal (administrator): every year from 01-04-2020.
  const earlier = limited ? null : epfTallyEarlierYears_();
  const loansPaid = epfTeyWithLoansPaid_(historicalArchive, earlier);
  const rows = epfTallyHistoryRowsForAdmin_(normalized, { opening: opening, vouchers: vouchers, historicalArchive: historicalArchive, memberLedgerIndex: memberLedgerIndex, earlier: earlier }).filter(function (row) {
    return (!row['Member ID'] || epfNormalize_(row['Member ID']) === epfNormalize_(session.memberId)) && epfMemberHistoryVisible_(row['Date']);
  });
  const memberLoanSummary = epfTallyMemberLoanSummary_(session.memberId, opening.records, vouchers.records, loansPaid.records, memberLedgerIndex);
  memberLoanSummary.historicalArchiveAvailable = !loansPaid.missing;
  memberLoanSummary.historicalArchiveRecordCount = loansPaid.records.length;
  const snapshot = epfTallyBridgeRows_('Member Snapshot Upload').records.find(function (row) { return epfTallyBridgeMemberMatches_(row, session.memberId); });
  return {
    success: true,
    memberId: session.memberId,
    snapshot: snapshot ? epfTallyBridgeClientRow_(snapshot, ['Member ID','Opening Share Balance','Opening Share Balance As Of Date','Loan Outstanding Balance','Loan Outstanding As Of Date','Date of Latest Loan Availed']) : null,
    balanceSummary: epfMemberBalanceSummary_(session.memberId),
    memberLoanSummary: memberLoanSummary,
    historicalArchiveAvailable: !loansPaid.missing,
    historicalArchiveRecordCount: loansPaid.records.length,
    rows: rows,
    message: rows.length || snapshot ? '' : 'No mapped Tally history is available for this member yet. The Society must complete the Member ID mapping first.'
  };
}

function epfAdminUpdateTallyBridgeRow(token, payload) {
  epfRequireAdmin_(token);
  const data = payload && typeof payload === 'object' ? payload : {};
  const sheetName = String(data.sheetName || '').trim();
  const spec = epfTallyBridgeSpec_(sheetName);
  if (!spec || ['Member Snapshot Upload'].indexOf(sheetName) >= 0) throw new Error('This Tally bridge tab cannot be edited from the portal.');
  const rowNumber = Number(data.sourceRow);
  if (!Number.isInteger(rowNumber) || rowNumber <= spec.headerRow) throw new Error('The Tally bridge row is not valid.');
  const sheet = epfTallyBridgeSpreadsheet_().getSheetByName(sheetName);
  if (!sheet || rowNumber > sheet.getLastRow()) throw new Error('The Tally bridge row no longer exists.');
  const allowed = {
    'Portal Opening Import':['Member ID','Portal Account Head','Portal Loan Account ID','Ledger Alias','Member Ledger Role','Mapping Status','Review Notes'],
    'Portal Voucher Import':['Member ID','Portal Loan Account ID','Bank Ledger Name','Receipt / Payment','Receipt / Payment Category','Suggested Event Class','Legacy Loan Event Class','Legacy Loan Type','Mapping Status','Review Notes'],
    'Society Investment Register':['Portal Account Head','Investment Category','Institution / Bank','Certificate / Deposit Reference','Deposit / Purchase Date','Maturity Date','Interest / Dividend Rate','Reserve / Restriction Purpose','Mapping Status','Review Notes'],
    'Member FD Register':['Member ID','Member FD / Deposit Type','Deposit Date','Maturity Date','Interest Rate','Mapping Status','Review Notes']
  }[sheetName] || [];
  const field = String(data.field || '').trim();
  if (allowed.indexOf(field) < 0) throw new Error('Only approved mapping fields can be edited. Historical amounts and voucher dates are read-only.');
  if(sheetName==='Portal Voucher Import'&&['Legacy Loan Event Class','Legacy Loan Type'].indexOf(field)>=0){
    const sourceRows=epfTallyBridgeRows_('Portal Voucher Import').records,row=sourceRows.find(function(r){return Number(r._rowNumber)===rowNumber;});
    if(!row||String(row['Member ID']||'').trim()!==String(data.memberId||row['Member ID']||'').trim()||!/loan\s*(?:&|and)\s*advances/i.test(String(row['Ledger Group']||row['Group Name']||row['Tally Group']||'')))throw new Error('Legacy loan classification is limited to the selected member’s mapped Loans & Advances voucher row.');
    if(field==='Legacy Loan Event Class'&&String(data.value||'').trim()&&['EMI_RECEIPT','PART_PAYMENT','FORECLOSURE','DISBURSEMENT','INTEREST_POSTED','EXCLUDE'].indexOf(String(data.value).trim().toUpperCase())<0)throw new Error('Choose a supported legacy loan event classification.');
    if(field==='Legacy Loan Type'&&String(data.value||'').trim()&&epfLegacyLoanDropdowns_().loanTypes.indexOf(String(data.value).trim())<0)throw new Error('Choose a loan type from the Society loan-type list.');
  }
  let headers = sheet.getRange(spec.headerRow, spec.startColumn, 1, Math.max(1,sheet.getLastColumn() - spec.startColumn + 1)).getValues()[0].map(function (v) { return String(v == null ? '' : v).trim(); });
  let column = headers.findIndex(function (header) { return epfNormalize_(header) === epfNormalize_(field); });
  if (column < 0 && sheetName==='Portal Voucher Import'&&['Legacy Loan Event Class','Legacy Loan Type'].indexOf(field)>=0) {
    column=headers.length;
    sheet.getRange(spec.headerRow,spec.startColumn+column).setValue(field).setFontWeight('bold');
  }
  if (column < 0) throw new Error('The selected field is not present in the bridge tab.');
  sheet.getRange(rowNumber, spec.startColumn + column).setValue(String(data.value == null ? '' : data.value).trim());
  SpreadsheetApp.flush();
  return { success: true, message: field + ' updated in ' + sheetName + ' row ' + rowNumber + '.' };
}

function epfAdminRows_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.USERS, true);
}

// The role decides (owner, 26-12-2026: "audit cell is showing as logged in as admin"): a row whose User Role,
// Access Level or User ID names the audit is the Audit Cell, also when it names "admin" as well. Only when nobody else could
// open the office does such a row stay an administrator, so that the Society is never locked out.
function epfAdminAllowed_(record) {
  if (!epfAdminRowOpen_(record)) return false;
  return !epfRoleIsAudit_(record) || !epfAdminRows_().records.some(function (row) { return epfAdminRowOpen_(row) && !epfRoleIsAudit_(row); });
}
function epfRoleIsAudit_(record) { return ['User Role', 'Access Level', 'User ID'].some(function (field) { return epfNormalize_(epfReadCell_(record, field)).indexOf('audit') >= 0; }); }
function epfAdminRowOpen_(record) {
  const role = epfNormalize_(epfReadCell_(record, 'User Role'));
  const login = epfNormalize_(epfReadCell_(record, 'Login Status'));
  const session = epfNormalize_(epfReadCell_(record, 'Session Status'));
  const access = epfNormalize_(epfReadCell_(record, 'Access Level'));
  return (role.indexOf('admin') >= 0 || role === 'creator') && login === 'active' && (!session || session === 'active') && access.indexOf('admin') >= 0;
}

// Audit Cell (owner, 22-12-2026): a Users & Access row whose User Role says
// "Auditor" (or "Audit Cell"), with Login Status Active, signs in through the
// office sign-in but may use only Audit of Accounted Records (AuditReview.js
// sets EPF_AUDIT_SCOPE_ while it works). Its decisions there are final.
let EPF_AUDIT_SCOPE_ = false;
function epfIsAuditorRecord_(record) {
  if (epfAdminAllowed_(record)) return false;
  const login = epfNormalize_(epfReadCell_(record, 'Login Status'));
  const session = epfNormalize_(epfReadCell_(record, 'Session Status'));
  return epfRoleIsAudit_(record) && login === 'active' && (!session || session === 'active');
}
function epfOfficeAllowed_(record) { return epfAdminAllowed_(record) || epfIsAuditorRecord_(record); }
function epfOfficeRole_(record) { return epfIsAuditorRecord_(record) ? 'AUDITOR' : 'ADMIN'; }

// A mobile number is matched on its last 10 digits, so +91, 0 or spaces in
// front of it (or a number stored as a sheet number) do not stop the sign-in.
function epfAdminMobileKey_(value) {
  let digits = String(value == null ? '' : value).replace(/\.0+$/, '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

// Rows of Users & Access an email, mobile number, Member ID (CS + mobile) or User ID (ADMIN-1) belongs to.
// A User ID names one sign-in, so it is looked for first.
function epfOfficeMatches_(rows, identifier) {
  const needle = epfNormalize_(identifier);
  const mobile = /@/.test(String(identifier || '')) ? '' : epfAdminMobileKey_(identifier);
  if (!needle) return [];
  const byId = rows.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'User ID')) === needle; });
  return byId.length ? byId : rows.filter(function (row) {
    return epfNormalize_(epfReadCell_(row, 'Email ID')) === needle || epfNormalize_(epfReadCell_(row, 'Mobile Number')) === needle ||
      (!!mobile && epfAdminMobileKey_(epfReadCell_(row, 'Mobile Number')) === mobile) || epfNormalize_(epfReadCell_(row, 'Member ID')) === needle;
  });
}

// One sign-in, or a clear refusal. Two sign-ins may share a mobile number (ADMIN-1 and the Audit Cell):
// the first row was taken silently, so the code went to the other person's email (owner, 26-12-2026).
// The login page asks which one it is (epfOfficeWho, AdminLevel.js) and then uses the User ID.
function epfFindAdmin_(identifier) {
  const table = epfAdminRows_();
  const found = epfOfficeMatches_(table.records, identifier).filter(epfOfficeAllowed_);
  if (!found.length) return null;
  const ids = found.map(epfOfficeRowId_).filter(function (id, i, all) { return all.indexOf(id) === i; });
  if (ids.length > 1) throw new Error('More than one office sign-in has this email or mobile number (' + ids.map(function (id) { return id.indexOf('@') < 0 ? id : 'one without a User ID'; }).join(', ') + '). Type the User ID instead.');
  // A session finds its row by the User ID: the same ID on an administrator and on the Audit Cell cannot be told apart.
  const first = table.records.find(function (row) { return epfOfficeRowId_(row) === ids[0]; });
  if (first !== found[0] && epfIsAuditorRecord_(first) !== epfIsAuditorRecord_(found[0])) throw new Error('Two rows in Users & Access have the User ID ' + ids[0] + '. Give each sign-in its own User ID, for example AUDIT-1 for the Audit Cell.');
  return { table: table, record: found[0] };
}
function epfOfficeRowId_(row) { return String(epfReadCell_(row, 'User ID') || epfReadCell_(row, 'Email ID') || '').trim(); }

function epfAdminIdentifierKey_(identifier) {
  return 'EPF_ADMIN_OTP_' + epfHash_(epfNormalize_(identifier));
}

function epfHash_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text))
    .map(function (byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
}

function epfGetMemberPaymentDetails(token) {
  try {
    epfRequireMember_(token);
    return epfSocietyPaymentDetails_();
  } catch (error) {
    return { success: false, message: error.message || 'Payment details could not be loaded.' };
  }
}

// The Society's own UPI QR for the login page (no sign-in). It gives only what
// the bank's printed QR already shows: payee name, UPI ID and the QR picture.
function epfGetPublicPaymentQr() {
  return epfSocietyPaymentDetails_();
}

function epfSocietyPaymentDetails_() {
  try {
    const settings = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true).records;
    const active = function (row) {
      const status = epfNormalize_(epfReadCell_(row, 'Status'));
      return !status || status === 'active';
    };
    const settingValue = function (names) {
      const row = settings.find(function (item) {
        return active(item) && names.some(function (name) { return epfNormalize_(epfReadCell_(item, 'Setting Name')) === epfNormalize_(name); });
      });
      return row ? String(epfReadCell_(row, 'Setting Value') || '').trim() : '';
    };
    const configuredPayeeName = settingValue(['PAYMENT_PAYEE_NAME', 'SOCIETY_UPI_PAYEE_NAME']);
    const configuredUpiId = settingValue(['PAYMENT_UPI_ID', 'SOCIETY_UPI_ID', 'UPI_ID', 'SOCIETY UPI ID']);
    const payeeName = configuredPayeeName || APP_CONFIG.SOCIETY_PAYEE_NAME;
    const upiId = configuredUpiId;
    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId)) throw new Error('The Society payment UPI ID is not configured. Contact the administrator.');
    const storedQr = settingValue(['PAYMENT_QR_IMAGE_BASE64']);
    const storedQrUpi = settingValue(['PAYMENT_QR_UPI_ID']);
    const imageUrl = settingValue(['PAYMENT_QR_IMAGE_URL', 'SOCIETY_UPI_QR_URL', 'UPI_QR_URL']);
    const fileId = settingValue(['SOCIETY_UPI_QR_FILE_ID', 'UPI_QR_FILE_ID']);
    let qrDataUrl = '';
    let qrUrl = /^https:\/\//i.test(imageUrl) ? imageUrl : '';
    if (fileId) {
      try {
        const blob = DriveApp.getFileById(fileId).getBlob();
        const mimeType = blob.getContentType() || 'image/png';
        if (mimeType.indexOf('image/') === 0) qrDataUrl = 'data:' + mimeType + ';base64,' + Utilities.base64Encode(blob.getBytes());
      } catch (error) { /* Keep the UPI ID visible if the QR file is not yet accessible. */ }
    }
    if (!qrDataUrl && !qrUrl && storedQrUpi === upiId && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(storedQr) && storedQr.length <= 100000) {
      qrDataUrl = 'data:image/png;base64,' + storedQr;
    }
    // Four-digit merchant code of the bank's QR; the setting 0000 means "not a merchant ID".
    const merchantSetting = settingValue(['PAYMENT_UPI_MERCHANT_CODE']) || String(APP_CONFIG.SOCIETY_UPI_MERCHANT_CODE || '');
    const merchantCode = /^\d{4}$/.test(merchantSetting) && merchantSetting !== '0000' ? merchantSetting : '';
    return { success: true, payeeName: payeeName, upiId: upiId, merchantCode: merchantCode, qrDataUrl: qrDataUrl, qrUrl: qrUrl,
      // The button that opens the member's UPI app. The page offers it on Android phones only
      // (MemberPayUI.html). PAYMENT_UPI_APP_LINKS = NO takes it off there too.
      appLinks: !/^(no|off|false)$/i.test(settingValue(['PAYMENT_UPI_APP_LINKS'])) };
  } catch (error) {
    return { success: false, message: error.message || 'Payment details could not be loaded.' };
  }
}

function generateAdminEmailOTP(identifier) {
  try {
    const match = epfFindAdmin_(identifier);
    if (!match) return { success:true, message:'If the account is active, an OTP has been sent to its registered email.' };
    const email = String(epfReadCell_(match.record, 'Email ID') || '').trim();
    if (!email || email.indexOf('@') < 1) return { success:true, message:'If the account is active, an OTP has been sent to its registered email.' };

    epfReserveOtpRequest_('ADMIN_EMAIL', email);
    const otp = epfNewOtpCode_();
    const salt = Utilities.getUuid();
    const data = { hash: epfHash_(otp + salt), salt: salt, attempts: 0 };
    epfCache_().put(epfAdminIdentifierKey_(identifier), JSON.stringify(data), 600);
    epfSendCodeEmail_(email, epfReadCell_(match.record, 'Full Name') || epfReadCell_(match.record, 'Name') || '', otp, 'OFFICE');
    return { success:true, message:'If the account is active, an OTP has been sent to its registered email.' };
  } catch (error) {
    return { success: false, message: error.message || 'Administrator OTP could not be sent.' };
  }
}

function epfAdminSmsOtpCacheKey_(userId) {
  return 'EPF_ADMIN_SMS_OTP_' + epfHash_(String(userId || '').trim().toLowerCase()).slice(0, 40);
}

function generateAdminMobileOTP(identifier) {
  try {
    const match = epfFindAdmin_(identifier);
    if (!match) return { success: true, message: 'If the account is active, an OTP has been sent to its registered mobile.' };
    const config = epfMemberSmsOtpConfig_();
    if (!config.enabled) throw new Error('Administrator SMS OTP is not configured by the Society. Use email OTP or try again after the email limit resets.');
    const record = match.record;
    const userId = String(epfReadCell_(record, 'User ID') || epfReadCell_(record, 'Email ID') || '').trim();
    let mobile = String(epfReadCell_(record, 'Mobile Number') || '').replace(/\D/g, '');
    if (mobile.length === 10) mobile = '91' + mobile;
    if (!(mobile.length === 12 && mobile.indexOf('91') === 0)) throw new Error('The administrator record has no valid Indian mobile number. Ask the Society to update the Users & Access record.');

    epfReserveOtpRequest_('ADMIN_SMS', userId);
    const otp = epfNewOtpCode_();
    const payload = { template_id: config.flowId, realTimeResponse: '1', recipients: [{ mobiles: mobile, VAR1: otp }] };
    let response;
    try {
      response = UrlFetchApp.fetch('https://control.msg91.com/api/v5/flow', {
        method: 'post', contentType: 'application/json',
        headers: { authkey: config.authKey, accept: 'application/json' },
        payload: JSON.stringify(payload), muteHttpExceptions: true
      });
    } catch (sendError) {
      throw new Error('SMS delivery could not be reached. Use email OTP or try again later.');
    }
    let result = {};
    try { result = JSON.parse(response.getContentText() || '{}'); } catch (ignore) {}
    const code = response.getResponseCode();
    const rejected = result && (String(result.type || '').toLowerCase() === 'error' || result.hasError === true || String(result.status || '').toLowerCase() === 'error');
    if (code < 200 || code >= 300 || rejected) throw new Error('The SMS provider did not accept the OTP. Use email OTP or contact the Society office.');

    const salt = Utilities.getUuid();
    epfCache_().put(epfAdminSmsOtpCacheKey_(userId), JSON.stringify({ hash: epfHash_(otp + salt), salt: salt, attempts: 0 }), 600);
    return { success: true, message: 'Administrator SMS OTP sent to the registered mobile. It expires in 10 minutes.' };
  } catch (error) {
    return { success: false, message: error.message || 'Administrator SMS OTP could not be sent.' };
  }
}

function createAdminLoginSession(identifier, enteredOtp) {
  try {
    epfOtpCheckAttempts_('ADMIN_EMAIL', identifier);
    const key = epfAdminIdentifierKey_(identifier);
    const cache = epfCache_();
    const cached = cache.get(key);
    if (!cached) return { success: false, message: 'The OTP has expired. Request a new code.' };
    const data = JSON.parse(cached);
    if (Number(data.attempts) >= 5) { cache.remove(key); return { success: false, message: 'Too many incorrect attempts. Request a new code.' }; }
    if (epfHash_(String(enteredOtp || '').trim() + data.salt) !== data.hash) {
      epfOtpFailed_('ADMIN_EMAIL', identifier);
      data.attempts = Number(data.attempts) + 1;
      cache.put(key, JSON.stringify(data), 600);
      return { success: false, message: 'The OTP is incorrect.' };
    }
    const match = epfFindAdmin_(identifier);
    if (!match) { cache.remove(key); return { success: false, message: 'This administrator account is no longer active.' }; }
    const userId = String(epfReadCell_(match.record, 'User ID') || epfReadCell_(match.record, 'Email ID')).trim();
    const token = Utilities.getUuid();
    cache.put('EPF_ADMIN_SESSION_' + token, JSON.stringify({ userId: userId }), 21600);
    cache.remove(key);
    epfOtpSucceeded_('ADMIN_EMAIL', identifier);
    // displayName greets the administrator by name on the portal home screen.
    const adminName = String(epfReadCell_(match.record, 'Full Name') || '').trim();
    return { success: true, token: token, role: epfOfficeRole_(match.record), displayName: adminName || userId, message: 'Administrator authenticated successfully.' };
  } catch (error) {
    return { success: false, message: error.message || 'Administrator sign-in failed.' };
  }
}

function createAdminMobileLoginSession(identifier, enteredOtp) {
  try {
    const match = epfFindAdmin_(identifier);
    if (!match) return { success: false, message: 'This administrator account is no longer active.' };
    const userId = String(epfReadCell_(match.record, 'User ID') || epfReadCell_(match.record, 'Email ID') || '').trim();
    epfOtpCheckAttempts_('ADMIN_SMS', userId);
    const key = epfAdminSmsOtpCacheKey_(userId), cache = epfCache_(), cached = cache.get(key);
    if (!cached) return { success: false, message: 'The administrator SMS OTP expired or was not found. Request another code or use email OTP.' };
    const data = JSON.parse(cached);
    if (Number(data.attempts || 0) >= 5) { cache.remove(key); return { success: false, message: 'Too many incorrect SMS codes. Request another code or use email OTP.' }; }
    if (epfHash_(String(enteredOtp || '').trim() + data.salt) !== data.hash) {
      epfOtpFailed_('ADMIN_SMS', userId);
      data.attempts = Number(data.attempts || 0) + 1;
      cache.put(key, JSON.stringify(data), 600);
      return { success: false, message: 'The administrator SMS OTP is incorrect.' };
    }
    const active = epfFindAdmin_(identifier);
    if (!active) { cache.remove(key); return { success: false, message: 'This administrator account is no longer active.' }; }
    const token = Utilities.getUuid();
    cache.put('EPF_ADMIN_SESSION_' + token, JSON.stringify({ userId: userId }), 21600);
    cache.remove(key);
    epfOtpSucceeded_('ADMIN_SMS', userId);
    return { success: true, token: token, role: epfOfficeRole_(active.record), message: 'Administrator authenticated successfully.' };
  } catch (error) {
    return { success: false, message: error.message || 'Administrator sign-in failed.' };
  }
}

// Administrator password fallback is kept separate from member credentials.
// Only an active administrator can enroll, and enrollment is verified with the
// existing administrator email OTP before a salted verifier is stored.
const EPF_ADMIN_PASSWORD_ITERATIONS_ = 600000;

function epfAdminPasswordUserId_(match) {
  return String(epfReadCell_(match.record, 'User ID') || epfReadCell_(match.record, 'Email ID') || '').trim();
}

function epfAdminPasswordPropertyKey_(userId) {
  return 'ADMIN_PASSWORD_V1_' + epfHash_(epfNormalize_(userId)).slice(0, 40);
}

function epfAdminPasswordFailureKey_(userId) {
  return 'ADMIN_PASSWORD_FAILS_' + epfHash_(epfNormalize_(userId)).slice(0, 40);
}

function epfAdminPasswordRecord_(userId) {
  const raw = epfProps_().getProperty(epfAdminPasswordPropertyKey_(userId));
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    if (Number(record.version) !== 1 || record.algorithm !== 'PBKDF2-HMAC-SHA256' ||
        Number(record.iterations) !== EPF_ADMIN_PASSWORD_ITERATIONS_ ||
        !/^[A-Za-z0-9_-]{22}$/.test(String(record.salt || '')) ||
        !/^[A-Za-z0-9_-]{43}$/.test(String(record.verifier || ''))) return null;
    return record;
  } catch (error) { return null; }
}

function getAdminPasswordChallenge(identifier) {
  const match = epfFindAdmin_(identifier);
  if (!match) return { success: false, message: 'This email or mobile number is not an active administrator in Users & Access. Go back, check the email or 10-digit mobile number you entered, or use administrator Email OTP.' };
  const userId = epfAdminPasswordUserId_(match);
  const cache = epfCache_();
  if (Number(cache.get(epfAdminPasswordFailureKey_(userId)) || 0) >= 8) {
    return { success: false, message: 'Administrator password sign-in is paused after repeated failures. Wait 15 minutes or use Email OTP.' };
  }
  const record = epfAdminPasswordRecord_(userId);
  if (!record) return { success: false, code: 'PASSWORD_NOT_SET', message: (epfIsAuditorRecord_(match.record) ? 'The Audit Cell sign-in' : 'The sign-in') + ' “' + userId + '” has no password of its own in this app yet. Each sign-in has its own password in each of the two apps, so the password of another sign-in, or of the other app, does not open it.' };
  const challengeId = Utilities.getUuid();
  const nonce = Utilities.getUuid() + Utilities.getUuid();
  cache.put('EPF_ADMIN_PASSWORD_CHALLENGE_' + challengeId, JSON.stringify({ userId: userId, nonce: nonce }), 180);
  return { success: true, userId: userId, challengeId: challengeId, nonce: nonce, salt: record.salt, iterations: record.iterations };
}

function createAdminPasswordLoginSession(identifier, challengeId, proof) {
  const match = epfFindAdmin_(identifier);
  if (!match) return { success: false, message: 'Administrator access is no longer active.' };
  const userId = epfAdminPasswordUserId_(match);
  const cache = epfCache_();
  const failureKey = epfAdminPasswordFailureKey_(userId);
  if (Number(cache.get(failureKey) || 0) >= 8) {
    return { success: false, message: 'Administrator password sign-in is paused after repeated failures. Wait 15 minutes or use Email OTP.' };
  }
  const challengeKey = 'EPF_ADMIN_PASSWORD_CHALLENGE_' + String(challengeId || '').trim();
  const rawChallenge = cache.get(challengeKey);
  cache.remove(challengeKey);
  let challenge = null;
  try { challenge = rawChallenge ? JSON.parse(rawChallenge) : null; } catch (ignore) {}
  if (!challenge || String(challenge.userId || '').trim() !== userId) {
    return { success: false, message: 'Administrator password check expired. Try again or use Email OTP.' };
  }
  const record = epfAdminPasswordRecord_(userId);
  const suppliedProof = epfMemberPasswordNormalizeBase64Url_(proof);
  let valid = false;
  if (record && /^[A-Za-z0-9_-]{43}$/.test(suppliedProof)) {
    const expectedProof = epfMemberPasswordHmac_(record.verifier, challenge.nonce + ':' + String(challengeId).trim() + ':' + userId);
    valid = epfMemberPasswordConstantTimeEqual_(expectedProof, suppliedProof);
  }
  if (!valid) {
    const failures = Number(cache.get(failureKey) || 0) + 1;
    cache.put(failureKey, String(failures), 900);
    return { success: false, message: failures >= 8
      ? 'Administrator password sign-in is paused after repeated failures. Wait 15 minutes or use Email OTP.'
      : 'Administrator password did not match. Check it and try again, or use Email OTP.' };
  }
  cache.remove(failureKey);
  const token = Utilities.getUuid();
  cache.put('EPF_ADMIN_SESSION_' + token, JSON.stringify({ userId: userId }), 21600);
  return { success: true, token: token, role: epfOfficeRole_(match.record), message: 'Administrator authenticated successfully.' };
}

function setAdminPasswordWithEmailOTP(identifier, enteredOTP, salt, verifier, iterations) {
  const match = epfFindAdmin_(identifier);
  if (!match) return { success: false, message: 'This administrator account is no longer active.' };
  const email = String(epfReadCell_(match.record, 'Email ID') || '').trim();
  if (!email || email.indexOf('@') < 1) return { success: false, message: 'A registered administrator email is required to set a password. Ask the Society to update Users & Access.' };
  salt = epfMemberPasswordNormalizeBase64Url_(salt);
  verifier = epfMemberPasswordNormalizeBase64Url_(verifier);
  if (!/^[A-Za-z0-9_-]{22}$/.test(salt) || !/^[A-Za-z0-9_-]{43}$/.test(verifier) || Number(iterations) !== EPF_ADMIN_PASSWORD_ITERATIONS_) {
    return { success: false, message: 'Secure administrator password setup data is invalid. Reload the portal and try again.' };
  }
  try {
    if (Utilities.base64DecodeWebSafe(salt).length !== 16 || Utilities.base64DecodeWebSafe(verifier).length !== 32) {
      return { success: false, message: 'Secure administrator password setup data is invalid. Reload the portal and try again.' };
    }
  } catch (error) {
    return { success: false, message: 'Secure administrator password setup data is invalid. Reload the portal and try again.' };
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { success: false, message: 'Administrator password setup is busy. Please try again.' };
  try {
    const identifierKey = epfAdminIdentifierKey_(identifier);
    const cache = epfCache_();
    try { epfOtpCheckAttempts_('ADMIN_EMAIL', identifier); }
    catch (attemptError) { return { success: false, message: attemptError.message || 'Too many incorrect codes. Please try again later.' }; }
    const cached = cache.get(identifierKey);
    if (!cached) return { success: false, message: 'The administrator email OTP expired or was not found. Request a new code.' };
    const otpData = JSON.parse(cached);
    if (Number(otpData.attempts || 0) >= 5) {
      cache.remove(identifierKey);
      return { success: false, message: 'Too many incorrect OTP attempts. Request a new code.' };
    }
    const suppliedOtpHash = epfHash_(String(enteredOTP || '').trim() + otpData.salt);
    if (!epfMemberPasswordConstantTimeEqual_(suppliedOtpHash, otpData.hash)) {
      epfOtpFailed_('ADMIN_EMAIL', identifier);
      otpData.attempts = Number(otpData.attempts || 0) + 1;
      cache.put(identifierKey, JSON.stringify(otpData), 600);
      return { success: false, message: 'The administrator email OTP is incorrect.' };
    }
    const userId = epfAdminPasswordUserId_(match);
    const record = {
      version: 1,
      algorithm: 'PBKDF2-HMAC-SHA256',
      iterations: EPF_ADMIN_PASSWORD_ITERATIONS_,
      salt: salt,
      verifier: verifier,
      updatedAt: new Date().toISOString()
    };
    epfProps_().setProperty(epfAdminPasswordPropertyKey_(userId), JSON.stringify(record));
    cache.remove(identifierKey);
    cache.remove(epfAdminPasswordFailureKey_(userId));
    epfOtpSucceeded_('ADMIN_EMAIL', identifier);
    return { success: true, message: 'Administrator password saved. You can now use it instead of waiting for an OTP at each sign-in.' };
  } finally { lock.releaseLock(); }
}

function epfRequireAdmin_(token) {
  // Automatic acceptance after a correct bank match (MemberPay.js): a one-time value made inside this same run.
  if (token && typeof EPF_PAY_SYSTEM_TOKEN_ !== 'undefined' && EPF_PAY_SYSTEM_TOKEN_ && token === EPF_PAY_SYSTEM_TOKEN_) return { userId: 'PORTAL-AUTO', role: 'ADMIN' };
  if (!token) throw new Error('Administrator session not found. Please sign in again.');
  const cache = epfCache_();
  const cached = cache.get('EPF_ADMIN_SESSION_' + token);
  if (!cached) throw new Error('Administrator session expired. Please sign in again.');
  const session = JSON.parse(cached);
  const table = epfAdminRows_();
  const record = table.records.find(function (row) {
    return String(epfReadCell_(row, 'User ID') || epfReadCell_(row, 'Email ID')).trim() === session.userId;
  });
  if (!record || !epfOfficeAllowed_(record)) {
    cache.remove('EPF_ADMIN_SESSION_' + token);
    throw new Error('Administrator access is no longer active.');
  }
  if (epfIsAuditorRecord_(record)) {
    if (!EPF_AUDIT_SCOPE_) throw new Error('This is an Audit Cell sign-in: only its own options (approvals, confirming payments and member details, audit register) can be used with it.');
    return { userId: session.userId, role: 'AUDITOR' };
  }
  return { userId: session.userId, role: 'ADMIN' };
}

function epfRequestRecords_(memberId) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true);
  return table.records.filter(function (record) {
    return !memberId || String(epfReadCell_(record, 'Member ID') || epfReadCell_(record, 'Member Account No')).trim() === String(memberId).trim();
  });
}

function epfDateNumber_(value) {
  if (value instanceof Date) return value.getTime();
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function epfDateInputValue_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  const text = String(value == null ? '' : value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = text.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!match) return text;
  const months = { jan:'01', feb:'02', mar:'03', apr:'04', may:'05', jun:'06', jul:'07', aug:'08', sep:'09', oct:'10', nov:'11', dec:'12' };
  const month = months[match[2].toLowerCase()];
  return month ? match[3] + '-' + month + '-' + String(match[1]).padStart(2, '0') : text;
}

function epfWithinDates_(record, fromDate, toDate, field) {
  const value = epfDateNumber_(epfReadCell_(record, field || 'Application Date'));
  const from = fromDate ? epfDateNumber_(fromDate) : 0;
  const to = toDate ? epfDateNumber_(toDate) + 86400000 : Number.MAX_SAFE_INTEGER;
  return (!from || value >= from) && value <= to;
}

function epfReportDateMatches_(record, fields, fromDate, toDate) {
  if (!fromDate && !toDate) return true;
  const from = fromDate ? epfDateNumber_(fromDate) : 0;
  const to = toDate ? epfDateNumber_(toDate) + 86400000 : Number.MAX_SAFE_INTEGER;
  return fields.some(function (field) {
    const value = epfDateNumber_(epfReadCell_(record, field));
    return !!value && value >= from && value <= to;
  });
}

function epfReportMemberMatches_(record, search, memberFields) {
  const term = epfNormalize_(search);
  if (!term) return true;
  return memberFields.some(function (field) { return epfNormalize_(epfReadCell_(record, field)).indexOf(term) >= 0; });
}

function epfContainsAny_(value, terms) {
  const text = epfNormalize_(value);
  return terms.some(function (term) { return text.indexOf(epfNormalize_(term)) >= 0; });
}

function epfMemberAction_(member, action, payload) {
  const memberId = member.memberId;
  if (action === 'member-payment-match-preview') {
    const allowed = ['Share Contribution','Loan Processing Fee','Loan EMI','Advance EMI','Part Payment of Loan','Foreclosure of Loan Account'];
    const details = payload || {};
    if (allowed.indexOf(String(details.paymentType || '')) < 0) throw new Error('Choose a valid payment purpose before checking your payment history.');
    const result = epfPaymentMatchResult_(memberId, details, '');
    return { success:true, matches:result.matches, recentTransactions:result.recentTransactions,
      message:result.matches.length ? 'Possible matching records were found. Check them before submitting. They are informational only.' : 'No similar recorded payment was found in the available recent history.' };
  }
  if (action === 'member-intake-status' || action === 'member-requests') {
    const requestFilter = String(payload && payload.requestId || '').trim();
    const intakeRows = epfReadTable_('Member Detail Intake', false).records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && (!requestFilter || String(epfReadCell_(row, 'Request ID') || epfReadCell_(row, 'Request') || '').trim() === requestFilter);
    }).map(function (row) {
      return {
        'Request ID':epfReadCell_(row, 'Request ID') || epfReadCell_(row, 'Request'),
        'Request Date':epfToClientValue_(epfReadCell_(row, 'Reported')),
        'Updated':epfToClientValue_(epfReadCell_(row, 'Updated')),
        'Status':epfReadCell_(row, 'Stage'),
        'Society remarks':epfReadCell_(row, 'Reason'),
        provisional:!!epfPuIntakeRecord_(epfReadCell_(row, 'Details'))
      };
    }).filter(function (row) {
      return ['pendingreview','approvalinprogress','approvalemailpending','awaitingemailconfirmation','correctionrequested','memberdraft','emailverificationrequested','emailverificationlinkpending','emailacceptedprovisionally','mobilenumberquery'].indexOf(epfNormalize_(row.Status)) >= 0;
    }).concat(epfPuMemberRows_(memberId).filter(function (row) { return !requestFilter || String(row['Request ID']) === requestFilter; })).sort(function (a,b) { return epfDateNumber_(b.Updated || b['Request Date']) - epfDateNumber_(a.Updated || a['Request Date']); });
    intakeRows.forEach(function (row) { row.requestId=row['Request ID']; row.stage=row.Status; row.reason=row['Society remarks']; });
    return {success:true,columns:['Request ID','Request Date','Updated','Status','Society remarks'],rows:intakeRows,message:intakeRows.length?'':'No member-detail requests are awaiting action.'};
  }
  if (action === 'member-payment-intimation-review') {
    const id = String(payload && payload.intimationId || '').trim();
    if (!id) return {success:false,message:'The payment reference is missing. Open the alert again from your Member Home.'};
    const intimation = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.find(function (row) {
      return String(epfReadCell_(row, 'Intimation ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId);
    });
    if (!intimation) return {success:false,message:'This payment intimation was not found for your member account.'};
    const allocation = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.find(function (row) {
      return String(epfReadCell_(row, 'Intimation ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId);
    }) || {};
    return {success:true,paymentCorrection:{
      intimationId:id,
      category:epfReadCell_(allocation, 'Payment Category') || epfReadCell_(allocation, 'Original Payment Category') || epfReadCell_(intimation, 'Payment Category') || epfReadCell_(intimation, 'Payment Type'),
      intent:epfReadCell_(allocation, 'Payment Intent') || epfReadCell_(intimation, 'Payment Intent'),
      paymentDate:epfToClientValue_(epfReadCell_(intimation, 'Payment Date')),
      amount:Number(epfReadCell_(intimation, 'Total Amount')) || 0,
      paymentMode:epfReadCell_(intimation, 'Payment Mode'),
      reference:epfReadCell_(intimation, 'UPI Transaction ID / UTR'),
      proofUrl:epfReadCell_(intimation, 'Payment Proof URL'),
      status:epfReadCell_(intimation, 'Verification Status'),
      remarks:epfReadCell_(intimation, 'Verification Remarks'),
      // Either closure route counts: the Society app's 'Remove this notice'
      // (Member Correction Closure Status) or the other portal's (Member Notice Status).
      correctionClosureStatus:epfReadCell_(intimation, 'Member Correction Closure Status') || (epfNormalize_(epfReadCell_(intimation, 'Member Notice Status')) === 'closedbymember' ? 'CLOSED_CORRECTED_SEPARATELY' : ''),
      correctionClosedAt:epfToClientValue_(epfReadCell_(intimation, 'Member Correction Closed At') || epfReadCell_(intimation, 'Member Notice Closed At')),
      correctionClosureNote:epfReadCell_(intimation, 'Member Correction Closure Note') || epfReadCell_(intimation, 'Member Notice Note'),
      loanAccountId:epfReadCell_(allocation, 'Loan Account ID'),
      loanApplicationId:epfReadCell_(allocation, 'Loan Application ID'),
      numberOfShares:Number(epfReadCell_(allocation, 'Number of Shares')) || 0
    }};
  }
  if (action === 'member-payment-correction-close') {
    const id = String(payload && payload.intimationId || '').trim();
    if (!id) return {success:false,message:'The rejected payment reference is missing. Reopen the notice from your Member Home.'};
    const correctionLock = LockService.getScriptLock();
    correctionLock.waitLock(10000);
    try {
      const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false);
      const row = table.records.find(function (item) {
        return String(epfReadCell_(item, 'Intimation ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(item, 'Member ID'), memberId);
      });
      if (!row) return {success:false,message:'This payment intimation was not found for your member account.'};
      const existingClosure = String(epfReadCell_(row, 'Member Correction Closure Status') || '').trim().toUpperCase();
      if (existingClosure === 'CLOSED_CORRECTED_SEPARATELY') return {success:true,message:'This rejected notice was already closed. The original payment intimation remains in audit history.'};
      if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'rejected') return {success:false,message:'Only a rejected payment correction can be removed from pending actions. The payment record itself was not changed.'};
      const updated = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Member Correction Closure Status','Member Correction Closed At','Member Correction Closure Note']);
      const updatedRow = updated.records.find(function (item) {
        return String(epfReadCell_(item, 'Intimation ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(item, 'Member ID'), memberId);
      });
      if (!updatedRow) return {success:false,message:'The payment intimation could not be refreshed. No changes were made.'};
      epfSetRecordFields_(updated, updatedRow, {
        'Member Correction Closure Status':'CLOSED_CORRECTED_SEPARATELY',
        'Member Correction Closed At':new Date(),
        'Member Correction Closure Note':'Member confirmed corrected payment details were submitted separately. Rejected intimation retained in audit history.'
      });
      return {success:true,message:'The rejected notice was removed from pending actions. The original intimation remains in audit history, and the separately submitted payment was not changed.'};
    } finally {
      correctionLock.releaseLock();
    }
  }
  // The member closes a rejected-payment notice because the corrected payment
  // was submitted separately. The rejected intimation and its remarks stay in
  // the audit history; only the member's pending notice is closed.
  if (action === 'member-payment-correction-dismiss') {
    const id = String(payload && payload.intimationId || '').trim();
    if (!id) return {success:false,message:'The payment reference is missing. Open the alert again from your Member Home.'};
    epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Member Notice Status', 'Member Notice Closed At', 'Member Notice Note']);
    const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true);
    const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); });
    if (!row) return {success:false,message:'This payment intimation was not found for your member account.'};
    if (['rejected','correctionrequested','returned'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) < 0) return {success:false,message:'Only a rejected payment notice can be closed here.'};
    epfSetRecordFields_(table, row, { 'Member Notice Status': 'CLOSED_BY_MEMBER', 'Member Notice Closed At': new Date(),
      'Member Notice Note': epfLimit_(String(payload && payload.note || 'Corrected details submitted separately.').trim(), 300, 'Note') });
    return {success:true,message:'The notice is closed. The rejected record stays in the Society audit history; your separate corrected submission keeps its own status.'};
  }
  if (action === 'member-duplicate-payment-notice') {
    if (typeof epfFinanceEnsure_ !== 'function' || typeof EPF_FINANCE_SHEETS_ === 'undefined') throw new Error('Duplicate-payment notices are unavailable in this portal copy.');
    epfFinanceEnsure_();
    const id = String(payload && payload.duplicateAlertId || '').trim();
    if (!id) return {success:false,message:'The duplicate notice reference is missing. Open the notice again from your Member Home.'};
    const duplicateTable = epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true);
    const duplicateRow = duplicateTable.records.find(function (row) {
      return String(epfReadCell_(row, 'Duplicate Alert ID') || '') === id &&
        epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) &&
        String(epfReadCell_(row, 'Status') || '').toUpperCase() === 'DUPLICATE_MARKED';
    });
    if (!duplicateRow) return {success:false,message:'This duplicate-payment notice was not found for your member account.'};
    const side = String(epfReadCell_(duplicateRow, 'Duplicate Source Side') || '').toUpperCase();
    return {success:true,duplicateNotice:{
      alertId:id,reason:String(epfReadCell_(duplicateRow, 'Review Note') || ''),
      noticeStatus:String(epfReadCell_(duplicateRow, 'Member Notice Status') || ''),
      noticeError:String(epfReadCell_(duplicateRow, 'Member Notice Error') || ''),
      sourceCancelled:String(epfReadCell_(duplicateRow, 'Source Cancelled') || '').toUpperCase() === 'YES',
      recordA:epfFinanceDuplicateMemberDetail_(duplicateRow, 'A'),recordB:epfFinanceDuplicateMemberDetail_(duplicateRow, 'B'),duplicateSide:side,
      acknowledged:!!epfReadCell_(duplicateRow, 'Member Notice Acknowledged At')
    }};
  }
  if (action === 'member-payment-void-notice') {
    const id = String(payload && payload.logId || '').trim();
    if (!id) return {success:false,message:'The payment notice reference is missing. Open it again from Member Home.'};
    const table = epfReadTable_('Payment Reverification Log',false);
    const row = (table.records || []).find(function (item) {
      return String(epfReadCell_(item,'Log ID') || '') === id && epfMemberIdMatches_(epfReadCell_(item,'Member ID'),memberId) &&
        String(epfReadCell_(item,'Reverification Decision') || '').toUpperCase() === 'PAYMENT VOIDED';
    });
    if (!row) return {success:false,message:'This payment-void notice was not found for your member account.'};
    const date = epfReadCell_(row,'Payment Date');
    return {success:true,paymentVoidNotice:{
      logId:id,recordId:String(epfReadCell_(row,'Record ID') || ''),source:String(epfReadCell_(row,'Record Source') || ''),
      date:epfToClientValue_(date),category:String(epfReadCell_(row,'Payment Purpose') || ''),amount:Number(epfReadCell_(row,'Amount')) || 0,
      mode:String(epfReadCell_(row,'Payment Mode') || ''),reference:String(epfReadCell_(row,'Reference') || ''),
      receipts:String(epfReadCell_(row,'Receipt Number(s)') || ''),reason:String(epfReadCell_(row,'Administrator Remarks') || ''),
      reversalJournalId:String(epfReadCell_(row,'Reversal Journal ID') || ''),emailStatus:String(epfReadCell_(row,'Notice Email Status') || ''),
      emailError:String(epfReadCell_(row,'Notice Email Error') || ''),acknowledged:!!epfReadCell_(row,'Notice Acknowledged At')
    }};
  }
  if (action === 'membership-tracking') {
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
    const rows = table.records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) || epfMemberIdMatches_(epfReadCell_(row, 'Referral Member ID'), memberId);
    });
    return epfRowsResult_(rows, ['Application ID', 'Application Type', 'Applicant Name', 'Referral Date', 'Final Approval Status', 'Approved Member ID', 'Rejection Reason', 'Remarks']);
  }
  if (action === 'membership-letter' || action === 'sanction') {
    const table = epfReadTable_(EPF_PORTAL_SHEETS.DOCUMENTS, false);
    if (!table.sheet) return { success: true, columns: [], rows: [], message: 'The Documents tab is not present in this copy of the Master Database.' };
    const terms = action === 'sanction' ? ['sanction', 'loan'] : ['membership', 'admission', 'confirmation'];
    const rows = table.records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfContainsAny_(epfReadCell_(row, 'Document Type'), terms);
    });
    const memberRecord = epfGetMemberRecord_(memberId);
    const memberEmail = String(memberRecord && epfReadCell_(memberRecord, 'Email ID') || '');
    rows.forEach(function (row) {
      const match = String(epfReadCell_(row, 'File URL') || '').match(/[-\w]{25,}/);
      if (!match) return;
      try { epfShareSocietyFile_(DriveApp.getFileById(match[0]), memberEmail); } catch (ignore) {}
    });
    return epfRowsResult_(rows, ['Document Type', 'Document Name', 'File URL', 'Verification Status', 'Upload Date', 'Remarks'], action === 'sanction' ? 'No loan sanction letters are registered yet.' : 'No membership confirmation letters are registered yet.');
  }
  if (action === 'membership-withdrawal-status') {
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
    const rows = table.records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfContainsAny_(epfReadCell_(row, 'Application Type'), ['withdrawal']);
    });
    return epfRowsResult_(rows, ['Application ID', 'Application Date', 'Final Approval Status', 'Society Decision Date', 'Remarks', 'Rejection Reason']);
  }
  if (action === 'loan-foreclosure-status') {
    const rows = epfRequestRecords_(memberId).filter(function (row) {
      const details = epfTransactionDetails_(row);
      return epfContainsAny_(epfReadCell_(row, 'Request Type'), ['foreclosure', 'preclosure', 'loan closure']) || epfContainsAny_(details.paymentType, ['foreclosure']);
    });
    const requestRows = rows.map(function (row) {
      return { 'Request ID': epfReadCell_(row, 'Request ID'), 'Request Type': epfReadCell_(row, 'Request Type'), 'Request Date': epfToClientValue_(epfReadCell_(row, 'Request Date')), 'Request Status': epfReadCell_(row, 'Request Status'), 'Decision Date': epfToClientValue_(epfReadCell_(row, 'Decision Date')), 'Verification Remarks': epfReadCell_(row, 'Verification Remarks'), 'Rejection Reason': epfReadCell_(row, 'Rejection Reason') };
    });
    const intimationTable = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false);
    const allocationTable = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false);
    if (intimationTable.sheet && allocationTable.sheet) {
      const allocations = allocationTable.records.filter(function (row) { return String(epfReadCell_(row, 'Member ID')).trim() === memberId && epfContainsAny_(epfReadCell_(row, 'Payment Category'), ['foreclosure']); });
      allocations.forEach(function (allocation) {
        const id = String(epfReadCell_(allocation, 'Intimation ID'));
        const intimation = intimationTable.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')) === id; }) || {};
        requestRows.push({ 'Request ID': id, 'Request Type': 'Foreclosure of Loan Account', 'Request Date': epfToClientValue_(epfReadCell_(intimation, 'Submitted Date')), 'Request Status': epfReadCell_(intimation, 'Verification Status'), 'Decision Date': epfToClientValue_(epfReadCell_(intimation, 'Verification Date')), 'Verification Remarks': epfReadCell_(intimation, 'Verification Remarks'), 'Rejection Reason': '' });
      });
    }
    return epfRowsResult_(requestRows, ['Request ID', 'Request Type', 'Request Date', 'Request Status', 'Decision Date', 'Verification Remarks', 'Rejection Reason']);
  }
  if (action === 'admin-directory') throw new Error('Administrator action is not available in a member session.');
  if (action === 'profile') {
    const record = epfGetMemberRecord_(memberId);
    if (!record) return { success: false, message: 'Could not load your record.' };
    return { success: true, profile: epfMemberProfileDisplay_(record) };
  }
  if (action === 'loans') {
    const rows = epfMemberRowsById_(EPF_PORTAL_SHEETS.LOANS, memberId).filter(epfLoanIsOpen_);
    const member = epfGetMemberRecord_(memberId) || {};
    const legacyOutstanding = Number(epfMemberFieldValue_(member, ['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding'])) || 0;
    const legacyAsOf = epfToClientValue_(epfMemberFieldValue_(member, ['Loan Outstanding As Of Date','Loan Balance As On Date','Outstanding Balance Date']));
    const latestLoanDate = epfToClientValue_(epfMemberFieldValue_(member, ['Date of Latest Loan Availed','Latest Loan Date','Date of Last Loan']));
    if (legacyOutstanding > 0) rows.push({ 'Loan Account ID':'Tally opening balance', 'Loan Type':'Opening loan balance (Tally)', 'Loan Status':'OPENING SNAPSHOT — voucher history not imported', 'Legacy Tally Outstanding Balance':legacyOutstanding, 'Snapshot As Of Date':legacyAsOf, 'Date of Latest Loan Availed':latestLoanDate });
    const result = epfRowsResult_(rows, ['Loan Account ID', 'Loan Type', 'Loan Purpose', 'Loan Amount Sanctioned', 'Loan Amount Disbursed', 'EMI Amount', 'Outstanding Principal', 'Outstanding Interest', 'Legacy Tally Outstanding Balance', 'Snapshot As Of Date', 'Date of Latest Loan Availed', 'Loan Status', 'Sanction Date'], legacyOutstanding > 0 ? 'This is the Tally closing balance carried forward for portal use and eligibility. It is not yet an individual loan account or repayment target until the Society reconciles its voucher history.' : 'No active loan accounts or positive Tally opening balance were found.');
    result.balanceSummary = epfMemberBalanceSummary_(memberId);
    if (legacyOutstanding > 0) result.message = 'Tally opening balance carried forward for portal use and eligibility. Voucher-level history and repayment allocation require Society reconciliation.';
    return result;
  }
  if (action === 'shares') {
    const rows = epfMemberRowsById_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, memberId);
    const result = epfRowsResult_(rows, ['Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Remarks']);
    result.balanceSummary = epfMemberBalanceSummary_(memberId);
    // Share payments subject to the bank check (ProvisionalPayments.js); not in the balance.
    result.provisional = epfSafeCall_(function () { return epfPvView_(memberId); }, null);
    return result;
  }
  if (action === 'nominee') {
    const rows = epfMemberNomineeRows_(memberId, true).map(epfNomineeDisplay_);
    return {
      success:true,
      columns:['Nominee Name', 'Gender', 'Date of Birth', 'Relationship', 'Mobile Number', 'Email ID', 'Address', 'Guardian Name', 'Guardian Relationship', 'Nominee Share Percentage', 'Nominee Status', 'Nominee Date of Death', 'Nominee Change Reason', 'Nominee Change Reference'],
      rows:rows,
      message:rows.length ? '' : 'No active nominee is recorded.'
    };
  }
  if (action === 'tracking') {
    const applicationId = String(payload && payload.applicationId || '').trim();
    const rows = epfMemberRowsById_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, memberId).filter(function (row) {
      return epfIsActiveLoanApplicationStatus_(epfReadCell_(row, 'Application Status')) && (!applicationId || String(epfReadCell_(row, 'Application ID') || '').trim() === applicationId);
    });
    return epfRowsResult_(rows, ['Application ID', 'Application Date', 'Loan Type', 'Requested Loan Amount', 'Application Status', 'Salary Month at Application', 'Incomplete Details', 'Verification Remarks', 'Remarks'], applicationId ? 'The linked loan application is no longer awaiting action or could not be found.' : 'No active loan applications were found.');
  }
  if (action === 'admin-overview' || String(action).indexOf('admin-') === 0) throw new Error('Administrator sign-in is required for this section.');
  return { success: true, view: 'form' };
}

function epfCountWhere_(name, field, predicate) {
  const table = epfReadTable_(name, false);
  return table.records.filter(function (row) { return predicate(epfReadCell_(row, field)); }).length;
}

function epfAdminOpenLoanCaseCount_() {
  const openStatuses = [
    'PENDING_CONSENT', 'PENDING_THREE_PARTY_CONSENT', 'PENDING_SOCIETY_SCRUTINY',
    'INCOMPLETE_DETAILS', 'VERIFIED', 'PROCESSING', 'SANCTIONED_PENDING_PROCESSING_FEE',
    'PROCESSING_FEE_RECEIVED', 'DISBURSEMENT_IN_PROGRESS'
  ];
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (row) {
    const status = epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status'));
    return openStatuses.indexOf(status) >= 0 ||
      (status === 'DISBURSED' && Number(epfReadCell_(row, 'Remaining Sanctioned Amount')) > 0);
  }).length;
}

function epfAdminPendingMembershipRows_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.filter(function (row) {
    const approval = epfNormalize_(epfReadCell_(row, 'Final Approval Status'));
    if (['pending', 'pendingreview', 'submitted', 'incomplete'].indexOf(approval) >= 0) return true;
    if (approval !== 'acceptedpendingpayment') return false;
    const payment = epfNormalize_(epfReadCell_(row, 'Payment Intimation Status'));
    const nominee = epfNormalize_(epfReadCell_(row, 'Nominee Review Status'));
    return payment === 'pending' || (payment === 'verified' && nominee !== 'verified' && nominee !== 'correctionrequested');
  });
}

function epfAdminPendingMembershipCount_() { return epfAdminPendingMembershipRows_().length; }

function epfDefaultMembershipMemberId_(application) {
  let digits = String(epfReadCell_(application || {}, 'Mobile Number') || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.slice(0, 2) === '91') digits = digits.slice(2);
  return digits.length === 10 ? 'CS' + digits : '';
}

// Both current intimations and older member-request submissions remain reviewable.
// A legacy request is excluded only when it explicitly links to an existing intimation.
function epfPaymentReviewRows_() {
  const dedicated=epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS,false).records;
  const allocations=epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS,false).records;
  const requests=epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS,false).records;
  // By number and member: a number may be on two members' payments (PaymentNumbers.js).
  const byNumber={},allocationOf=function(r){return epfPnAllocations_(r,byNumber[epfPnKey_(r)])[0]||{};};
  allocations.forEach(function(a){const id=epfPnKey_(a);if(id)(byNumber[id]=byNumber[id]||[]).push(a);});
  const ids={};
  const status=function(v){const n=epfNormalize_(v);return ['pending','pendingverification','submitted','underreview'].indexOf(n)>=0?'PENDING':String(v||'').trim().toUpperCase();};
  const rows=dedicated.map(function(r){
    const id=String(epfReadCell_(r,'Intimation ID')||'').trim(),a=allocationOf(r);
    if(id)ids[id]=true;
    return Object.assign({},r,{
      _Source:'INTIMATION','Intimation ID':id,
      'Verification Status':status(epfReadCell_(r,'Verification Status')),
      'Payment Category':epfReadCell_(a,'Payment Category')||'Other',
      'Original Payment Category':epfReadCell_(a,'Original Payment Category')||epfReadCell_(a,'Payment Category')||'Other',
      'Payment Intent':epfReadCell_(r,'Payment Intent')||epfReadCell_(a,'Payment Intent')||'',
      'Loan Account ID':epfReadCell_(a,'Loan Account ID')||'',
      'Loan Application ID':epfReadCell_(a,'Loan Application ID')||'',
      'EMI Month':epfReadCell_(a,'EMI Month')||'',
      'EMI Months':epfReadCell_(a,'EMI Months')||'',
      'Document Delay Days':epfReadCell_(a,'Document Delay Days')||''
    });
  });
  requests.forEach(function(r){
    if(epfNormalize_(epfReadCell_(r,'Request Type'))!=='paymentintimation')return;
    const d=epfTransactionDetails_(r)||{};
    const linked=String(epfReadCell_(r,'Intimation ID')||d.intimationId||'').trim();
    if(linked&&ids[linked])return;
    rows.push(Object.assign({},r,{
      _Source:'REQUEST','Verification Status':status(epfReadCell_(r,'Request Status')),
      'Payment Category':d.paymentType||'Other','Original Payment Category':d.originalPaymentType||d.paymentType||'Other',
      'Payment Intent':d.paymentIntent||'','Loan Account ID':d.loanAccountId||'',
      'Loan Application ID':d.loanApplicationId||'','EMI Month':d.emiMonth||'',
      'EMI Months':Array.isArray(d.emiMonths)?JSON.stringify(d.emiMonths):(d.emiMonths||''),
      'Payment Date':d.paymentDate||epfReadCell_(r,'Request Date'),
      'Payment Amount':d.totalReceivedAmount||d.amount||0,
      'Payment Mode':d.paymentMode||'','UPI Transaction ID / UTR':d.reference||'',
      'Payment Proof URL':d.proofUrl||''
    }));
  });
  rows.forEach(function(row){
    if(row['Verification Status']!=='VERIFIED')return;
    const audit=row._Source==='INTIMATION'?allocationOf(row):row;
    if(epfReadCell_(audit,'Administrator Review State')!=='ACCEPTED')return;
    try{
      const accepted=JSON.parse(String(epfReadCell_(audit,'Administrator Review Accepted')||'{}'));
      const original=JSON.parse(String(epfReadCell_(audit,'Administrator Review Original')||'{}'));
      if(accepted.lines){
        row['Administrator Review Summary']=epfPaymentReviewDescription_(original)+' → '+accepted.lines.map(function(l){
          return (l.details.paymentType||l.kind)+' '+(l.details.loanAccountId||l.details.loanApplicationId||'')+' ₹'+Number(l.amount).toLocaleString('en-IN');
        }).join(' + ')+' · '+String(epfReadCell_(audit,'Administrator Review Reason')||'');
        return;
      }
      if(!accepted.category)return;
      row['Original Payment Category']=original.category||row['Original Payment Category'];
      row['Payment Category']=accepted.category;
      row['Payment Date']=accepted.paymentDate||row['Payment Date'];
      row['Total Amount']=accepted.amount;
      row['Payment Mode']=accepted.paymentMode||row['Payment Mode'];
      row['UPI Transaction ID / UTR']=accepted.reference||row['UPI Transaction ID / UTR'];
      row['Loan Account ID']=accepted.loanAccountId||row['Loan Account ID'];
      row['EMI Months']=JSON.stringify(accepted.emiMonths||[]);
      row['Administrator Review Summary']=epfPaymentReviewDescription_(original)+' → '+epfPaymentReviewDescription_(accepted)+' · '+String(epfReadCell_(audit,'Administrator Review Reason')||'');
    }catch(ignore){}
  });
  return rows.filter(function(r){return !!(r['Intimation ID']||r['Request ID']);}).sort(function(a,b){
    const ap=a['Verification Status']==='PENDING',bp=b['Verification Status']==='PENDING';
    if(ap!==bp)return ap?-1:1;
    const day=function(r){const d=epfParseLoanDate_(r['Submitted Date']||r['Request Date']||r['Payment Date']);return d?d.getTime():0;};
    return day(b)-day(a);
  });
}

function epfAdminAction_(admin, action, payload) {
  const pending = function (value) { return ['pending', 'pendingconsent', 'pendingverification', 'submitted', 'underreview'].indexOf(epfNormalize_(value)) >= 0; };
  epfEnsureJournalSheet_();
  epfEnsureLoanFundRegister_();
  if (action === 'admin-overview') {
    return { success: true, summary: [
      { label: 'Members', value: epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.length },
      { label: 'Active loan accounts in Loans register', value: epfCountWhere_(EPF_PORTAL_SHEETS.LOANS, 'Loan Status', function (v) { return epfNormalize_(v) === 'active'; }) },
      { label: 'Open loan applications / processing', value: epfAdminOpenLoanCaseCount_() },
      { label: 'Pending membership / nominee actions', value: epfAdminPendingMembershipCount_() },
      { label: 'Pending requests', value: epfCountWhere_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, 'Request Status', pending) }
    ] };
  }
  if (action === 'admin-reports') {
    const filters = { fromDate:String(payload && payload.fromDate || ''), toDate:String(payload && payload.toDate || ''), memberSearch:String(payload && payload.memberSearch || '').trim() };
    if (filters.fromDate && filters.toDate && epfDateNumber_(filters.fromDate) > epfDateNumber_(filters.toDate)) throw new Error('From date must be on or before To date.');
    const memberTable = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
    const memberSearchFields = ['Member ID','Full Name','Member Name','Name','Employee ID','Designation','Office / Regional Office'];
    const memberRows = memberTable.records.filter(function (row) {
      return epfReportMemberMatches_(row, filters.memberSearch, memberSearchFields) && epfReportDateMatches_(row, ['Date of Admission','Society Admission Date','Membership Date','Member Since','Society Joining Date'], filters.fromDate, filters.toDate);
    });
    const memberById = memberTable.records;
    function reportMemberFor_(memberId) {
      return memberById.find(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId); }) || {};
    }
    function loanSearchMatches_(row) {
      const member = reportMemberFor_(epfReadCell_(row, 'Member ID'));
      return epfReportMemberMatches_(row, filters.memberSearch, ['Member ID','Application ID','Loan Account ID','Applicant Name','Member Name']) ||
        epfReportMemberMatches_(member, filters.memberSearch, memberSearchFields);
    }
    const applications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.filter(function (row) {
      return loanSearchMatches_(row) && epfReportDateMatches_(row, ['Application Date','Submitted Date'], filters.fromDate, filters.toDate);
    }).map(function (row) {
      const member = reportMemberFor_(epfReadCell_(row, 'Member ID'));
      return { 'Application ID':epfToClientValue_(epfReadCell_(row, 'Application ID')), 'Member ID':epfToClientValue_(epfReadCell_(row, 'Member ID')), 'Member Name':epfToClientValue_(epfMemberFieldValue_(member, ['Full Name','Member Name','Name']) || epfReadCell_(row, 'Applicant Name')), 'Loan Type':epfToClientValue_(epfReadCell_(row, 'Loan Type')), 'Application Date':epfToClientValue_(epfReadCell_(row, 'Application Date')), 'Requested Amount':epfToClientValue_(epfReadCell_(row, 'Requested Loan Amount')), 'Status':epfToClientValue_(epfReadCell_(row, 'Application Status')) };
    });
    const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.filter(function (row) {
      return loanSearchMatches_(row) && epfReportDateMatches_(row, ['Disbursement Date','Loan Date','Sanction Date','Application Date'], filters.fromDate, filters.toDate);
    }).map(function (row) {
      const member = reportMemberFor_(epfReadCell_(row, 'Member ID'));
      const principal = Number(epfReadCell_(row, 'Outstanding Principal')) || Number(epfReadCell_(row, 'Principal Outstanding')) || 0;
      const interest = Number(epfReadCell_(row, 'Outstanding Interest')) || 0;
      const penalty = Number(epfReadCell_(row, 'Outstanding Penalty')) || 0;
      return { 'Loan Account ID':epfToClientValue_(epfReadCell_(row, 'Loan Account ID')), 'Member ID':epfToClientValue_(epfReadCell_(row, 'Member ID')), 'Member Name':epfToClientValue_(epfMemberFieldValue_(member, ['Full Name','Member Name','Name']) || epfReadCell_(row, 'Member Name')), 'Loan Type':epfToClientValue_(epfReadCell_(row, 'Loan Type')), 'Disbursement Date':epfToClientValue_(epfReadCell_(row, 'Disbursement Date') || epfReadCell_(row, 'Loan Date') || epfReadCell_(row, 'Sanction Date')), 'Amount':epfToClientValue_(epfReadCell_(row, 'Loan Amount Disbursed') || epfReadCell_(row, 'Loan Amount Sanctioned')), 'Outstanding Principal':Math.max(0, principal), 'Outstanding Interest':Math.max(0, interest), 'Outstanding Penalty':Math.max(0, penalty), 'Total Due':Math.max(0, principal) + Math.max(0, interest) + Math.max(0, penalty), 'Status':epfToClientValue_(epfReadCell_(row, 'Loan Status')) };
    });
    const memberColumns = ['Member ID','Full Name','Employee ID','Designation','Office / Regional Office','Date of Admission','Membership Status','Opening Share Balance','Opening Share Balance As Of Date','Current Share Balance','Current Share Value','Loan Outstanding Balance','Loan Outstanding As Of Date','Date of Latest Loan Availed','Current Loan Principal Outstanding','Current Loan Total Due','Portal Loan Principal','Portal Loan Interest','Portal Loan Penalty'];
    const memberReportRows = memberRows.map(function (row) {
      const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
      const balance = memberId ? epfMemberBalanceSummary_(memberId) : { shares: { current: '', value: '' }, loans: { currentPrincipal: '', currentTotalDue: '', portalPrincipal: '', portalInterest: '', portalPenalty: '' } };
      const share = balance.shares || {}, loan = balance.loans || {};
      return {
      'Member ID':epfToClientValue_(epfReadCell_(row, 'Member ID')),
      'Full Name':epfToClientValue_(epfMemberFieldValue_(row, ['Full Name','Member Name','Name'])),
      'Employee ID':epfToClientValue_(epfReadCell_(row, 'Employee ID')),
      'Designation':epfToClientValue_(epfReadCell_(row, 'Designation')),
      'Office / Regional Office':epfToClientValue_(epfMemberFieldValue_(row, ['Office / Regional Office','Office','Regional Office'])),
      'Date of Admission':epfToClientValue_(epfMemberFieldValue_(row, ['Date of Admission','Society Admission Date','Membership Date','Member Since','Society Joining Date'])),
      'Membership Status':epfToClientValue_(epfReadCell_(row, 'Membership Status')),
      'Opening Share Balance':epfToClientValue_(epfMemberFieldValue_(row, ['Opening Share Balance','Opening Shares','Share Opening Balance'])),
      'Opening Share Balance As Of Date':epfToClientValue_(epfMemberFieldValue_(row, ['Opening Share Balance As Of Date','Share Opening Balance Date'])),
      'Current Share Balance':share.current,
      'Current Share Value':share.value,
      'Loan Outstanding Balance':epfToClientValue_(epfMemberFieldValue_(row, ['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding'])),
      'Loan Outstanding As Of Date':epfToClientValue_(epfMemberFieldValue_(row, ['Loan Outstanding As Of Date','Loan Balance As On Date','Outstanding Balance Date'])),
      'Date of Latest Loan Availed':epfToClientValue_(epfMemberFieldValue_(row, ['Date of Latest Loan Availed','Latest Loan Date','Date of Last Loan'])),
      'Current Loan Principal Outstanding':loan.currentPrincipal,
      'Current Loan Total Due':loan.currentTotalDue,
      'Portal Loan Principal':loan.portalPrincipal,
      'Portal Loan Interest':loan.portalInterest,
      'Portal Loan Penalty':loan.portalPenalty
    }; });
    return { success:true, filters:filters, reports:[
      { title:'Member Report', columns:memberColumns, rows:memberReportRows.slice(0,500) },
      { title:'Loan Applications', columns:['Application ID','Member ID','Member Name','Loan Type','Application Date','Requested Amount','Status'], rows:applications.slice(0,500) },
      { title:'Loan Accounts', columns:['Loan Account ID','Member ID','Member Name','Loan Type','Disbursement Date','Amount','Outstanding Principal','Outstanding Interest','Outstanding Penalty','Total Due','Status'], rows:loans.slice(0,500) }
    ] };
  }
  if (action === 'admin-withdrawal-report') {
    const fromDate = String(payload && payload.fromDate || ''), toDate = String(payload && payload.toDate || ''), memberSearch = String(payload && payload.memberSearch || '').trim();
    if (fromDate && toDate && epfDateNumber_(fromDate) > epfDateNumber_(toDate)) throw new Error('From date must be on or before To date.');
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
    const dateField = epfColumn_(table.headers, 'Application Date') >= 0 ? 'Application Date' : 'Referral Date';
    const rows = table.records.filter(function (row) {
      return epfContainsAny_(epfReadCell_(row, 'Application Type'), ['withdrawal']) &&
        epfReportDateMatches_(row, [dateField], fromDate, toDate) &&
        epfReportMemberMatches_(row, memberSearch, ['Member ID','Applicant Name','Employee ID','Application ID']);
    });
    const result = epfRowsResult_(rows, ['Application ID', 'Member ID', 'Applicant Name', 'Application Date', 'Final Approval Status', 'Society Decision Date', 'Approved By', 'Remarks']);
    result.filters = { fromDate:fromDate, toDate:toDate, memberSearch:memberSearch };
    return result;
  }
  if (action === 'admin-directory') {
    const sourceRows = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
    const byMember = {};
    sourceRows.forEach(function (row) {
      const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
      if (!memberId) return;
      const key = epfMemberIdKey_(memberId) || memberId.replace(/\s+/g, '').toUpperCase();
      if (!byMember[key]) byMember[key] = [];
      byMember[key].push(row);
    });
    const score = function (row) {
      const active = epfNormalize_(epfReadCell_(row, 'Membership Status')) === 'active' ? 10000 : 0;
      return active + Object.keys(row).filter(function (key) { return row[key] !== '' && row[key] != null; }).length;
    };
    const rows = Object.keys(byMember).map(function (key) {
      const records = byMember[key].slice().sort(function (a, b) { return score(b) - score(a); });
      const row = records[0], memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
      return {
        'Member ID':epfToClientValue_(memberId),
        'Full Name':epfToClientValue_(epfMemberFieldValue_(row, ['Full Name','Member Name','Name'])),
        'Employee ID':epfToClientValue_(epfReadCell_(row, 'Employee ID')),
        'Designation':epfToClientValue_(epfReadCell_(row, 'Designation')),
        'Office / Regional Office':epfToClientValue_(epfMemberFieldValue_(row, ['Office / Regional Office','Office','Regional Office'])),
        'Mobile Number':epfToClientValue_(epfMemberFieldValue_(row, ['Mobile Number','Mobile','Phone Number'])),
        'Membership Status':epfToClientValue_(epfReadCell_(row, 'Membership Status')),
        'Members Register Rows':records.length
      };
    }).sort(function (a, b) { return String(a['Full Name'] || '').localeCompare(String(b['Full Name'] || '')); });
    return { success:true, columns:['Member ID','Full Name','Employee ID','Designation','Office / Regional Office','Mobile Number','Membership Status','Members Register Rows'], rows:rows, message:rows.length ? '' : 'No member records were found.' };
  }
  if (action === 'admin-member-application' || action === 'admin-withdrawal-application') {
    const rows = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true).records.filter(function (row) {
      if (action === 'admin-member-application') row['Still To Be Done'] = epfNmAdminToDo_(row);
      const withdrawal = epfContainsAny_(epfReadCell_(row, 'Application Type'), ['withdrawal']);
      return action === 'admin-withdrawal-application' ? withdrawal : !withdrawal;
    });
    return epfRowsResult_(rows, ['Application ID', 'Still To Be Done', 'Submitted With Remarks', 'Provisional Member ID', 'Hubballi Jurisdiction', 'Payment Amount Received', 'Bank Check', 'Committee Approval Date', 'Application Type', 'Member ID', 'Referral Member ID', 'Applicant Name', 'Employee ID', 'Mobile Number', 'Email ID', 'Referral Date', 'Rendered Service Before Joining EPFO', 'Previous Similar Society Membership', 'Previous Membership Withdrawn', 'Withdrawal Confirmation File URL', 'No Dues Certificate File URL', 'Applicant Declaration', 'Final Approval Status', 'Society Decision Date', 'Payment Intimation Status', 'Payment Date', 'Payment Amount', 'Payment Mode', 'Payment Reference', 'Payment Proof URL', 'Number of Shares Applied', 'Payment Intimation Remarks', 'Nominee Review Status', 'Nominee Review Remarks', 'Applicant Nominee Name', 'Applicant Nominee Gender', 'Applicant Nominee Date of Birth', 'Applicant Nominee Relationship', 'Applicant Nominee Mobile', 'Applicant Nominee Email', 'Applicant Nominee Address', 'Applicant Nominee Guardian Name', 'Applicant Nominee Guardian Relationship', 'Applicant Nominee Terms Accepted', 'Applicant Nominee Legal Binding Accepted', 'Membership Fee Receipt Number', 'Share Receipt Number', 'Share Fee Receipt Number', 'Remarks']);
  }
  if (action === 'admin-verify-loans' || action === 'admin-process-loans') {
    const loanApplications = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Processing Remarks', 'Admin Correction History', 'Consent Links Dispatch Status', 'Consent Links Dispatch Error', 'Special Loan Requested Amount','Eligibility Relaxation Requested','Eligibility Relaxation Categories','Eligibility Relaxation Reason','Eligibility Relaxation Status','Eligibility Relaxation Decision Remarks','Eligibility Relaxation Decided By','Eligibility Relaxation Decided At','Eligibility Relaxation Decision History']);
    epfFormatLoanApplicationColumnTypes_(loanApplications);
    const allLoanConsents = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, false).records;
    const allSanctionDispatches = epfReadTable_('Sanction Dispatch Register', false).records;
    const provisionalByMember = epfPuOpenByMember_();
    const rows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.map(function (row) {
      const reply = typeof epfLoanReplyAdmin_ === 'function' ? epfLoanReplyAdmin_(String(epfReadCell_(row, 'Application ID') || '').trim()) : null;
      row['Member Reply Status'] = reply && reply.status || 'NOT SUBMITTED';
      row['Member Reply Date'] = reply && reply.submittedAt || '';
      row['Signed Undertaking URL'] = reply && reply.undertakingUrl || '';
      const sanctionDispatch = allSanctionDispatches.find(function (dispatch) { return String(epfReadCell_(dispatch, 'Application ID')).trim() === String(epfReadCell_(row, 'Application ID') || '').trim(); });
      row['Sanction Letter Dispatch Status'] = sanctionDispatch ? String(epfReadCell_(sanctionDispatch, 'Dispatch Status') || '').trim().toUpperCase() : '';
      const consentState = epfLoanEmailConsentState_(epfReadCell_(row, 'Application ID'), epfReadCell_(row, 'Member ID'), allLoanConsents);
      ['MEMBER','NOMINEE','SURETY'].forEach(function (type) {
        const label = type.charAt(0) + type.slice(1).toLowerCase();
        row[label + ' Email Consent'] = consentState[type.toLowerCase()].status;
        const consentRow = allLoanConsents.slice().reverse().find(function (item) {
          return String(epfReadCell_(item, 'Application ID')).trim() === String(epfReadCell_(row, 'Application ID') || '').trim() && epfNormalize_(epfReadCell_(item, 'Consent Type')) === epfNormalize_(type);
        });
        row[label + ' Consent Email Dispatch Status'] = consentRow ? String(epfReadCell_(consentRow, 'Consent Link Dispatch Status') || '').trim().toUpperCase() : '';
        row[label + ' Consent Email Dispatch Error'] = consentRow ? String(epfReadCell_(consentRow, 'Consent Link Dispatch Error') || '').trim() : '';
      });
      row['Application Status'] = epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status'));
      row['Member Details Check'] = epfPuOpenText_(provisionalByMember, epfReadCell_(row, 'Member ID'));
      row['Shares Not Yet Confirmed'] = epfWsText_(row, epfReadCell_(row, 'Member ID'));
      return row;
    });
    const search = epfNormalize_(payload && payload.applicationSearch || '');
    const desiredStatus = epfLoanApplicationStatusCanonical_(payload && payload.applicationStatus || '');
    const verifyQueue = ['PENDING_SOCIETY_SCRUTINY', 'INCOMPLETE_DETAILS'];
    const processQueue = ['PENDING_SOCIETY_SCRUTINY', 'INCOMPLETE_DETAILS', 'VERIFIED', 'PROCESSING', 'SANCTIONED_PENDING_PROCESSING_FEE', 'PROCESSING_FEE_RECEIVED', 'DISBURSEMENT_IN_PROGRESS'];
    const visibleRows = rows.filter(function (row) {
      const status = epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status'));
      const hasSecondSpell = status === 'DISBURSED' && Number(epfReadCell_(row, 'Remaining Sanctioned Amount')) > 0;
      const statusMatch = desiredStatus === 'ALL' || (desiredStatus ? status === desiredStatus : (search ? true : (action === 'admin-verify-loans' ? verifyQueue : (processQueue.indexOf(status) >= 0 || hasSecondSpell))));
      if (!statusMatch) return false;
      if (!search) return true;
      return epfNormalize_(epfReadCell_(row, 'Application ID')).indexOf(search) >= 0 || epfNormalize_(epfReadCell_(row, 'Member ID')).indexOf(search) >= 0;
    });
      const result = epfRowsResult_(visibleRows, ['Application ID', 'Member ID', 'Member Details Check', 'Shares Not Yet Confirmed', 'Loan Type', 'Loan Purpose', 'Application Date', 'Requested Loan Amount', 'Application Status', 'Sanction Letter Dispatch Status', 'Member Email Consent', 'Nominee Email Consent', 'Surety Email Consent', 'Member Consent Email Dispatch Status', 'Member Consent Email Dispatch Error', 'Nominee Consent Email Dispatch Status', 'Nominee Consent Email Dispatch Error', 'Surety Consent Email Dispatch Status', 'Surety Consent Email Dispatch Error', 'Incomplete Details', 'Application PDF URL', 'Verification Remarks', 'Processing Remarks', 'Admin Correction History', 'Record Integrity Status', 'Duplicate Resolution ID', 'Duplicate Of Loan Account ID', 'Duplicate Of Application ID', 'Duplicate Resolution Reason', 'Duplicate Resolved By', 'Duplicate Resolved At', 'Rejection Reason', 'Eligibility Amount', 'Basic Salary at Application', 'Share Credit at Application', 'Existing Open Loans', 'Salary Slip URL', 'Pending Department Cases', 'Combined Case or Misappropriation Declaration', 'Financial Misappropriation Declaration', 'Other Bank Loans and Purpose', 'Surety Member ID', 'Surety Name', 'Nominee Updated During Application', 'Repayment Product Terms', 'Sanctioned Amount', 'Processing Fee Due', 'Processing Fee Status', 'Member Reply Status', 'Member Reply Date', 'Signed Undertaking URL', 'Sanction Number', 'Loan Account ID', 'Disbursement Status', 'Disbursement Spell', 'Disbursement Amount This Spell', 'Total Disbursed Amount', 'Remaining Sanctioned Amount', 'Second Spell Eligible Date', 'Special Loan Requested','Special Loan Justification','Special Loan Status','Special Loan Requested Amount','Special Loan Approved Amount','Special Loan Per Spell Cap','Special Loan Approval Remarks','Special Loan Approved By','Special Loan Approved At','Special Approvals Needed','Special First Approved By','Special First Approved Amount','Special First Approval Remarks','Eligibility Relaxation Requested','Eligibility Relaxation Categories','Eligibility Relaxation Reason','Eligibility Relaxation Status','Eligibility Relaxation Decision Remarks','Eligibility Relaxation Decided By','Eligibility Relaxation Decided At','Eligibility Relaxation Decision History', 'Post-Disbursement Documents URL', 'Post-Disbursement Documents Status', 'Post-Disbursement Documents Submitted Date', 'Post-Disbursement Documents Remarks', 'Post-Disbursement Delay Days', 'Post-Disbursement Delay Penalty Due', 'Post-Disbursement Penalty Status', 'Post-Disbursement Penalty Receipt Number', 'Utilisation Certificate URL', 'Utilisation Certificate Status', 'Utilisation Certificate Submitted Date', 'Utilisation Certificate Remarks'].concat(epfLoanPostDisbursementColumns_()), search ? 'No matching loan application was found.' : 'No applications currently need this action. Use the search controls to look up an application or rejected record.');
    epfLoanQueueExtras_(result, visibleRows, rows);
    result.search = payload && payload.applicationSearch || '';
    result.selectedStatus = epfLoanApplicationStatusCanonical_(payload && payload.applicationStatus || '');
    return result;
  }
  if (action === 'admin-loan-funds') {
    const table = epfEnsureLoanFundRegister_();
    const balances = epfLoanFundBalances_();
    return { success: true, columns: table.headers, rows: table.records.slice().reverse().slice(0, 300).map(function (row) { return epfPick_(row, table.headers); }), fundBalances: balances, message: table.records.length ? '' : 'No opening budget or receipt balances are recorded yet. Add each account balance before disbursing from it.' };
  }
  if (action === 'admin-payment-verification') {
    // Send pending items and prior decisions together. The UI shows pending
    // work first and keeps completed/rejected submissions in its audit history.
    const sourceRows=epfPaymentReviewRows_();
    const memberNames=epfPendingNames_();
    const pvAllocations=epfSafeCall_(function(){return epfPvAllocations_();},{});
    const allTransactions=epfPaymentTransactionHistory_('');
    const reviewLogs=epfReadTable_('Payment Reverification Log',false).records;
    const latestReverification={},latestCheck={};
    reviewLogs.forEach(function(log){
      const key=String(epfReadCell_(log,'Record Source')||'').toUpperCase()+'|'+String(epfReadCell_(log,'Record ID')||'');
      if(!latestReverification[key]||epfDateNumber_(epfReadCell_(log,'Reviewed At'))>=epfDateNumber_(epfReadCell_(latestReverification[key],'Reviewed At')))latestReverification[key]=log;
      // The latest "checked" or "problem" decision decides how the row is shown.
      if(['MATCHED','DISCREPANCY FLAGGED'].indexOf(String(epfReadCell_(log,'Reverification Decision')||'').toUpperCase())>=0&&
        (!latestCheck[key]||epfDateNumber_(epfReadCell_(log,'Reviewed At'))>=epfDateNumber_(epfReadCell_(latestCheck[key],'Reviewed At'))))latestCheck[key]=log;
    });
    const reviewWhen=function(log){const v=epfReadCell_(log,'Reviewed At');const d=v instanceof Date?v:new Date(v);
      return isNaN(d.getTime())?String(v||''):Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy HH:mm');};
    const reviewText=function(log){return log?String(epfReadCell_(log,'Reverification Decision')||'')+' · '+reviewWhen(log)+' · '+String(epfReadCell_(log,'Reviewed By')||'')+' · '+String(epfReadCell_(log,'Administrator Remarks')||''):'';};
    const rows=sourceRows.map(function(row){
      const memberId=epfReadCell_(row,'Member ID'),category=row['Payment Category'];
      row._memberName=memberNames[String(memberId||'').trim()]||'';
      row['Available Category Credit']=row['Verification Status']==='PENDING'?epfPaymentCreditBalance_(memberId,category):0;
      const total=Number(row['Total Amount']||row['Payment Amount'])||0;
      row['Suggested Applied Amount']=row['Verification Status']!=='PENDING'?0:category==='Loan Processing Fee'
        ?Math.min(total+Number(row['Available Category Credit']),epfCurrentProcessingFeeDue_(row['Loan Application ID'],memberId)):total;
      const recordId=String(row['Intimation ID']||row['Request ID']||'');
      const duplicate=epfPaymentMatchResult_(String(memberId||''),{
        paymentType:category,paymentDate:row['Payment Date']||row['Request Date'],amount:total,
        paymentMode:row['Payment Mode'],reference:row['UPI Transaction ID / UTR']
      },recordId,allTransactions).matches;
      row['Possible Earlier Payments']=duplicate.map(function(match){return [match.date||'date n/a',match.category||'',match.amount?'₹'+Number(match.amount).toLocaleString('en-IN'):'',match.mode||'',match.status||'',match.reasons.join(', ')].filter(Boolean).join(' · ');}).join(' | ')||'No likely match found';
      row['Duplicate Match Acknowledged']=epfReadCell_(row,'Duplicate Match Acknowledged')||'Not recorded';
      const latest=latestReverification[String(row._Source||'').toUpperCase()+'|'+recordId];
      row['Latest Re-verification']=reviewText(latest);
      const seen=row['Verification Status']==='PENDING'&&row['Intimation ID']?epfSafeCall_(function(){return epfPvState_(row,pvAllocations[String(row['Intimation ID']).trim()]||[]);},{state:''}).state:'';
      row['Member Sees']={PROVISIONAL:epfNormalize_(row['Bank Check'])==='found'?'Found in the bank statement. The member’s account shows it as provisional; accept it to put it in the books.':'Received, subject to bank check: not confirmed, nothing is in the books. The member’s account shows the balance after it.',NOT_IN_BANK:'Not confirmed by the bank statement: no longer counted in the member’s account. Reject it, or ask the member to correct it.',OFFICE:'Waiting for the office: not counted in the member’s account.'}[seen]||'';
      if(row['Member Report'])row['Member Sees']+=(row['Member Sees']?' ':'')+'The member reported that something is wrong: '+row['Member Report'];
      return row;
    });
    const result=epfRowsResult_(rows,['Intimation ID','Request ID','_Source','Member ID','Payment Category','Payment Intent','Original Payment Category','Loan Account ID','Loan Application ID','EMI Month','EMI Months','Document Delay Days','Payment Date','Total Amount','Payment Amount','Suggested Applied Amount','Available Category Credit','Payment Mode','UPI Transaction ID / UTR','Payment Proof URL','Payer Proof Consent','Payer Proof Consent At','Verification Status','Verification Remarks','Possible Earlier Payments','Duplicate Match Acknowledged','Latest Re-verification','Member Note','Review Round','Resubmitted At','Correction Requested At','Member Sees']);
    const extraInterest={};
    epfSafeCall_(function(){epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,false).records.forEach(function(r){
      const rem=String(epfReadCell_(r,'Remarks')||'');if(!/Extra interest|Legacy interest balance/.test(rem))return;
      const m=rem.match(/Payment Intimation: (\S+?)(?:-S\d+)?(?:\s|\||$)/);if(!m)return;
      const p=rem.match(/(?:Extra interest|Legacy interest balance)[^|]*?(for [\d-]+ to [\d-]+)/);extraInterest[m[1]]=p?p[1]:'period not recorded';
    });},null);
    result.recentTransactions=allTransactions.slice(0,100).map(function(row){
      const rkey=String(row.source||'').toUpperCase()+'|'+String(row.id||''),latest=latestReverification[rkey],check=latestCheck[rkey];
      return {'Record ID':row.id,'Record Source':row.source,'Member ID':row.memberId,'Payment Date':row.date,'Payment Purpose':row.category,'Amount':row.amount,'Payment Mode':row.mode,'Reference':row.reference,'Status':row.status,'Receipt Number(s)':row.receiptNumber,'Extra Interest':extraInterest[String(row.id||'')]||'','From Bank Line':row.bankLine||'','Latest Re-verification':reviewText(latest),
        'Review State':check?(String(epfReadCell_(check,'Reverification Decision')).toUpperCase()==='MATCHED'?'CHECKED':'PROBLEM'):'',
        'Review Note':check?reviewWhen(check)+' · '+String(epfReadCell_(check,'Reviewed By')||'')+' · '+String(epfReadCell_(check,'Administrator Remarks')||''):''};
    });
    result.penaltyWaivers=epfPendingLoanPenaltyWaiverRows_();
    result.documentWaivers=epfDocPenaltyRequests_();
    result.rows.forEach(function(r,i){r._memberName=rows[i]._memberName||'';});
    result.recentTransactions.forEach(function(r){r._name=memberNames[String(r['Member ID']||'').trim()]||'';});
    [result.penaltyWaivers,result.documentWaivers].forEach(function(l){l.forEach(function(w){w._name=memberNames[String(w['Member ID']||w.memberId||'').trim()]||'';});});
    result.sharedNumbers=epfSafeCall_(function(){return epfPnSummary_();},null);
    // What the uploaded bank statement says about each waiting payment (BankProof.js).
    if(!(payload&&payload.countOnly))result.bankProof=epfClientSafe_(epfBpView_(admin,rows,allTransactions));
    result.penaltyWaivers.forEach(function(w){if(epfFlagSince_(w['Requested At']))w._Flag='PROVISIONAL';});
    result.documentWaivers.forEach(function(w){w._Flag='PROVISIONAL';});
    return result;
  }
  if (action === 'admin-share-management') {
    const rows = epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, true).records.map(function (row) {
      const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
      const balance = memberId ? epfMemberBalanceSummary_(memberId) : { shares: { current: '', value: '' } };
      row['Current Share Balance'] = balance.shares.current;
      row['Current Share Value'] = balance.shares.value;
      return row;
    });
    return epfRowsResult_(rows, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Current Share Balance', 'Current Share Value', 'Verified By', 'Remarks']);
  }
  if (action === 'admin-loan-transactions') {
    epfEnsureLoanAccountLedger_();
    const rows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true).records.map(function (row) {
      const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
      const balance = memberId ? epfMemberBalanceSummary_(memberId) : { loans: { currentPrincipal: '', currentTotalDue: '' } };
      row['Current Loan Principal'] = balance.loans.currentPrincipal;
      row['Current Loan Total Due'] = balance.loans.currentTotalDue;
      return row;
    });
    return epfRowsResult_(rows, ['Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Principal Amount', 'Interest Amount', 'Total Amount', 'Receipt Number', 'Current Loan Principal', 'Current Loan Total Due', 'Verification Status']);
  }
  if (action === 'admin-requests') {
    return epfRowsResult_(epfRequestRecords_('').map(function (row) {
      const record = epfPuRequestRecord_(row);
      row['Already In Use'] = record ? epfPuLines_(epfReadCell_(row, 'Member ID'), record).join('\n') || 'Yes' : '';
      return row;
    }), ['Request ID', 'Member ID', 'Request Type', 'Request Date', 'Request Details', 'Already In Use', 'Eligibility Status', 'Request Status', 'Decision Date', 'Decision By', 'Remarks']);
  }
  if (action === 'admin-settings') {
    return epfRowsResult_(epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true).records, ['Setting ID', 'Setting Name', 'Setting Value', 'Description', 'Effective From', 'Effective To', 'Status', 'Last Updated By', 'Last Updated Date']);
  }
  if (action === 'admin-announcements') {
    const settings = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true).records.filter(function (row) { return epfContainsAny_(epfReadCell_(row, 'Setting Name'), ['announcement']); });
    const tab = epfReadTable_('Announcements', false);
    return epfRowsResult_(tab.sheet ? tab.records : settings, tab.sheet ? ['Announcement ID', 'Title', 'Message', 'Start Date', 'End Date', 'Status'] : ['Setting Name', 'Setting Value', 'Description', 'Effective From', 'Effective To', 'Status'], 'No announcement records are stored in Society Settings yet.');
  }
  if (action === 'admin-access') {
    return epfRowsResult_(epfAdminRows_().records, ['User ID', 'Member ID', 'User Role', 'Login Status', 'OTP Verified', 'Last Login Date', 'Session Status', 'Access Level', 'Created Date']);
  }
  const receiptActions = {
    'admin-share-receipts': { table: 'Receipts', terms: ['share contribution', 'share receipt'] },
    'admin-share-fees': { table: 'Receipts', terms: ['share fee', 'admission fee'] },
    'admin-principal-receipts': { table: 'Receipts', terms: ['principal'] },
    'admin-interest-receipts': { table: 'Receipts', terms: ['interest'] },
    'admin-advance-payment': { table: 'Payments', terms: ['advance'] },
    'admin-withdrawal-share-payment': { table: 'Payments', terms: ['withdrawal', 'share contribution'] },
    'admin-other-payments': { table: 'Payments', terms: [] }
  };
  if (receiptActions[action]) {
    const config = receiptActions[action];
    const table = epfReadTable_(config.table, true);
    const rows = table.records.filter(function (row) {
      const text = String(epfReadCell_(row, 'Account Head')) + ' ' + String(epfReadCell_(row, 'Particulars'));
      if (action === 'admin-other-payments') return !epfContainsAny_(text, ['advance', 'withdrawal', 'share contribution']);
      return epfContainsAny_(text, config.terms);
    });
    return epfRowsResult_(rows, ['Receipt Number', 'Voucher Number', 'Transaction Date', 'Member ID', 'Account Head', 'Particulars', 'Amount', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks']);
  }
  return { success: false, message: 'This tile has no spreadsheet data mapping yet.' };
}

// A stable, non-reversible key for the signed-in user, used only to file
// unfinished form entries in that user's own browser.
function epfGetFormDraftOwner(token, role) {
  try {
    const isAdmin = String(role || '').toUpperCase() === 'ADMIN';
    const userId = isAdmin ? epfAuditRun_(token, 'ANY', function (a) { return a; }).userId : epfRequireMember_(token).memberId;
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'EPF_FORM_DRAFT|' + (isAdmin ? 'ADMIN|' : 'MEMBER|') + userId);
    return { success: true, key: Utilities.base64EncodeWebSafe(digest).slice(0, 22) };
  } catch (error) { return { success: false, message: error.message || 'Sign in again to keep unfinished entries.' }; }
}

function epfRunPortalAction(token, role, action, payload) {
  try {
    const data = payload || {};
    const portalRole = String(role || 'MEMBER').toUpperCase();
    // Announcements are a read-only portal-wide feed. They must be available
    // to every signed-in role; the admin-announcements action remains the
    // administrator's management/list view.
    if (action === 'announcements') {
      if (portalRole === 'ADMIN') epfAuditRun_(token, 'ANY', function (a) { return a; }); // the Audit Cell reads them too
      else if (portalRole === 'RECOVERY') epfRequireRecoveryOfficer_(token);
      else epfRequireMember_(token);
      return epfRowsResult_(
        epfAnnouncementRecords_(false),
        ['Announcement ID', 'Title', 'Message', 'Start Date', 'End Date', 'Status'],
        'No current Society announcements are published.'
      );
    }
    // Red / yellow / green / blue status flags on what members gave (StatusFlag.js).
    // Whose turn each case is: Admin-1, Admin-2 or the member (AdminLevel.js).
    if (portalRole === 'ADMIN') { const admin = epfRequireAdmin_(token); return epfLvResult_(epfFlagResult_(epfAdminAction_(admin, action, data), action, ''), action, admin); }
    const signedIn = epfRequireMember_(token);
    return epfFlagResult_(epfMemberAction_(signedIn, action, data), action, signedIn.memberId);
  } catch (error) {
    return { success: false, message: error.message || 'The spreadsheet data could not be loaded.' };
  }
}

function epfAdminSaveCorrespondenceSignature(token, input) {
  const admin = epfRequireAdmin_(token);
  const data = input || {};
  const name = epfRequired_(data.name, 'Administrator name');
  const designation = epfRequired_(data.designation, 'Administrator designation');
  epfLimit_(name, 120, 'Administrator name');
  epfLimit_(designation, 120, 'Administrator designation');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, [
    'Setting ID','Setting Name','Setting Value','Description','Effective From','Effective To','Status','Last Updated By','Last Updated Date'
  ]);
  const changes = [
    { key:'CORRESPONDENCE_SIGNATORY_NAME', value:name, description:'Name shown beneath Regards in Society correspondence.' },
    { key:'CORRESPONDENCE_SIGNATORY_DESIGNATION', value:designation, description:'Designation shown beneath Regards in Society correspondence.' }
  ];
  changes.forEach(function (item) {
    const row = table.records.find(function (record) { return epfNormalize_(epfReadCell_(record, 'Setting Name')) === epfNormalize_(item.key); });
    const updates = { 'Setting Value':item.value, 'Description':item.description, 'Status':'ACTIVE', 'Last Updated By':admin.userId, 'Last Updated Date':new Date() };
    if (row) epfSetRecordFields_(table, row, updates);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({ 'Setting ID':epfNewId_('SET'), 'Setting Name':item.key, 'Effective From':new Date() }, updates));
  });
  return { success:true, message:'Correspondence sign-off saved. New Society emails will use ' + name + ' — ' + designation + '.' };
}

function epfAdminSaveCorrespondenceSignatureImage(token, input) {
  const admin=epfRequireAdmin_(token),data=input||{},enabled=data.enabled===true||String(data.enabled||'').toLowerCase()==='true';
  const table=epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS,[
    'Setting ID','Setting Name','Setting Value','Description','Effective From','Effective To','Status','Last Updated By','Last Updated Date'
  ]);
  const setValue=function(key,value,description){
    const row=table.records.find(function(r){return epfNormalize_(epfReadCell_(r,'Setting Name'))===epfNormalize_(key);});
    const updates={'Setting Value':value,'Description':description,'Status':'ACTIVE','Last Updated By':admin.userId,'Last Updated Date':new Date()};
    if(row)epfSetRecordFields_(table,row,updates);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS,Object.assign({'Setting ID':epfNewId_('SET'),'Setting Name':key,'Effective From':new Date()},updates));
  };
  let fileId='';
  const dataUrl=String(data.signatureDataUrl||'').trim();
  if(dataUrl){
    if(dataUrl.length>720000)throw new Error('The signature image must be smaller than 512 KB.');
    const match=dataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/i);
    if(!match)throw new Error('Choose a PNG or JPEG signature image.');
    const bytes=Utilities.base64Decode(match[2]);
    if(!bytes.length||bytes.length>524288)throw new Error('The signature image must be smaller than 512 KB.');
    const mimeType=match[1].toLowerCase()==='png'?'image/png':'image/jpeg';
    const blob=Utilities.newBlob(bytes,mimeType,'Society-authorised-signatory-signature.'+(mimeType==='image/png'?'png':'jpg'));
    const file=epfLoanDocumentFolder_().createFile(blob);file.setName(blob.getName());fileId=file.getId();
    setValue('CORRESPONDENCE_SIGNATURE_FILE_ID',fileId,'Society-authorised signatory signature image stored for loan PDFs.');
  } else {
    const existing=table.records.find(function(r){return epfNormalize_(epfReadCell_(r,'Setting Name'))===epfNormalize_('CORRESPONDENCE_SIGNATURE_FILE_ID');});
    fileId=String(existing&&epfReadCell_(existing,'Setting Value')||'').trim();
    if(!fileId){
      const president=table.records.find(function(r){return epfNormalize_(epfReadCell_(r,'Setting Name'))===epfNormalize_('PRESIDENT_SIGNATURE_FILE_ID');});
      fileId=String(president&&epfReadCell_(president,'Setting Value')||'').trim();
    }
  }
  if(enabled&&!fileId)throw new Error('Upload a signature image before enabling the sign-off on loan PDFs.');
  if(enabled){try{DriveApp.getFileById(fileId).getBlob();}catch(ignoreUnavailable){throw new Error('The saved signature image is unavailable. Upload it again.');}}
  setValue('CORRESPONDENCE_SIGNATURE_ENABLED',enabled?'YES':'NO','Include the Society-approved signatory image in legacy and refreshed loan PDFs.');
  return {success:true,message:enabled?'Signatory image saved and enabled for loan PDFs. The image is a visual sign-off, not a certificate-based eSign.':'Signatory image use is disabled for loan PDFs.'};
}

function epfAdminSaveAdmin1AlertEmail(token, input) {
  const admin = epfRequireAdmin_(token);
  const data = input || {};
  const email = epfRequired_(data.email, 'Admin-1 email address').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid Admin-1 email address.');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, [
    'Setting ID','Setting Name','Setting Value','Description','Effective From','Effective To','Status','Last Updated By','Last Updated Date'
  ]);
  const key = 'ADMIN_1_EMAIL';
  const row = table.records.find(function (record) {
    return ['admin1email','admin_1_email'].indexOf(epfNormalize_(epfReadCell_(record, 'Setting Name'))) >= 0;
  });
  const updates = {
    'Setting Value':email,
    'Description':'Administrator email address for successful member-submission alerts.',
    'Status':'ACTIVE',
    'Last Updated By':admin.userId,
    'Last Updated Date':new Date()
  };
  if (row) epfSetRecordFields_(table, row, updates);
  else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({
    'Setting ID':epfNewId_('SET'), 'Setting Name':key, 'Effective From':new Date()
  }, updates));
  return { success:true, message:'Admin-1 submission alert email saved.' };
}

function epfAdmin1SubmissionAlert_(notice) {
  try {
    const setting = epfSettingRecord_(['ADMIN_1_EMAIL','ADMIN1_EMAIL']);
    const recipient = String(setting && setting.value || '').trim();
    const recipients = [];
    const addRecipient = function (value) {
      String(value || '').split(/[;,]/).forEach(function (address) {
        const normalized = address.trim().toLowerCase();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) && recipients.indexOf(normalized) < 0) recipients.push(normalized);
      });
    };
    addRecipient(recipient);
    (Array.isArray(notice && notice.alsoTo) ? notice.alsoTo : [notice && notice.alsoTo]).forEach(addRecipient);
    if (!recipients.length) return { sent:false, reason:'Admin-1 alert email is not configured.' };
    const category = String(notice && notice.category || 'Member submission').trim();
    const reference = String(notice && notice.reference || '').trim();
    if (!reference) return { sent:false, reason:'Submission reference is unavailable.' };
    const dedupeKey = String(notice && notice.dedupeKey || reference);
    epfPruneExpiredAuthProperties_();
    const propertyKey = 'EPF_ADMIN1_NOTICE_' + epfHash_(category + '|' + dedupeKey).slice(0, 48);
    const properties = epfProps_();
    if (properties.getProperty(propertyKey)) return { sent:true, duplicate:true };

    const summaryLines = [];
    const submitted = notice && notice.submitted && typeof notice.submitted === 'object' ? notice.submitted : {};
    Object.keys(submitted).slice(0, 40).forEach(function (field) {
      const normalized = epfNormalize_(field);
      if (/token|otp|password|file|proof|dataurl|signature|secret|session|bank|accountnumber|ifsc|aadhaar|aadhar|pan/.test(normalized)) return;
      const value = submitted[field];
      if (value == null || value === '' || typeof value === 'object' || typeof value === 'function') return;
      let display = String(value).trim();
      if (!display) return;
      if (display.length > 240) display = display.slice(0, 237) + '...';
      summaryLines.push(String(field).replace(/([a-z])([A-Z])/g, '$1 $2') + ': ' + display);
    });
    const portalUrl = ScriptApp.getService().getUrl() || '';
    const when = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a');
    let registeredMemberEmail = '';
    if (/loan/i.test(category) && notice.memberId) {
      try {
        const memberRecord = epfGetMemberRecord_(notice.memberId);
        registeredMemberEmail = String(memberRecord && (epfReadCell_(memberRecord, 'Email ID') || epfReadCell_(memberRecord, 'Email')) || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registeredMemberEmail)) registeredMemberEmail = '';
      } catch (ignoreMemberEmailLookupError) {}
    }
    const body = [
      'A member submission has been saved in the Society Portal.',
      '',
      'Submission type: ' + category,
      'Member ID: ' + String(notice.memberId || 'Not supplied'),
      /loan/i.test(category) ? 'Member registered email: ' + (registeredMemberEmail || 'Not recorded') : '',
      'Case reference: ' + reference,
      'Received: ' + when,
      notice.status ? 'Current status: ' + notice.status : '',
      notice.queue ? 'Review queue: ' + notice.queue : '',
      summaryLines.length ? '' : null,
      summaryLines.length ? 'Submitted information:' : null,
      summaryLines.length ? summaryLines.join('\n') : null,
      '',
      'Open the Administrator Portal from this email or sign in directly, then search the listed queue by case reference before taking a decision.',
      'Both routes reach the same saved record; this email does not create another record.',
      'Portal: ' + portalUrl,
      /loan/i.test(category) && registeredMemberEmail ? 'Reply-to is the member email registered in the Members sheet, for direct loan correspondence.' : '',
      '',
      'Approval, edit requests, rejection, and any accounting action remain subject to administrator sign-in and the existing Society review checks. Email replies can be used for correspondence, but they do not change the spreadsheet decision status.'
    ].filter(function (line) { return line !== null && line !== undefined; }).join('\n');
    const emailOptions = {
      to:recipients.join(','),
      subject:'New member submission – ' + category + ' – ' + reference,
      body:body
    };
    if (/loan/i.test(category) && registeredMemberEmail) emailOptions.replyTo = registeredMemberEmail;
    epfSendSocietyEmail_(emailOptions);
    properties.setProperty(propertyKey, new Date().toISOString());
    return { sent:true, duplicate:false };
  } catch (error) {
    try { Logger.log('Admin-1 submission alert failed: ' + (error && error.message || error)); } catch (ignoreLogError) {}
    return { sent:false, reason:error && error.message || 'Email notification failed.' };
  }
}

function epfAdmin1AlertAfterSuccess_(result, notice) {
  if (result && result.success === true) {
    epfAdmin1SubmissionAlert_(Object.assign({}, notice || {}, {
      status:(notice && notice.status) || (result.incomplete ? 'Incomplete details – member action required' : 'Submitted for Society review'),
      reference:(notice && notice.reference) || result.recordId || result.applicationId || result.requestId || result.intimationId || ''
    }));
  }
  return result;
}

function epfLimit_(value, maxLength, label) {
  const result = String(value == null ? '' : value).trim();
  if (result.length > maxLength) throw new Error((label || 'Field') + ' is too long.');
  return result;
}

function epfRequired_(value, label) {
  const result = String(value == null ? '' : value).trim();
  if (!result) throw new Error(label + ' is required.');
  return result;
}

function epfNewId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyyMMdd') + '-' + Utilities.getUuid().substring(0, 8).toUpperCase();
}

function epfReferralYesNo_(value, label) {
  const answer = epfNormalize_(value);
  if (answer !== 'yes' && answer !== 'no') throw new Error(label + ' must be answered Yes or No.');
  return answer === 'yes' ? 'Yes' : 'No';
}

function epfSaveReferralCertificate_(fileData, applicationId, documentLabel, recipientEmail) {
  if (!fileData || typeof fileData !== 'object') throw new Error(documentLabel + ' is required.');
  const match = String(fileData.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
  if (!match || match[1] !== String(fileData.mimeType || '').toLowerCase()) throw new Error(documentLabel + ' must be a PDF, JPG, or PNG file.');
  if (match[2].length > 7 * 1024 * 1024) throw new Error(documentLabel + ' exceeds the 5 MB limit.');
  const bytes = Utilities.base64Decode(match[2]);
  if (bytes.length > 5 * 1024 * 1024) throw new Error(documentLabel + ' exceeds the 5 MB limit.');
  const originalName = String(fileData.name || 'certificate').replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
  const folderIterator = epfDriveFoldersByName_('EPF Society Referral Documents');
  const folder = folderIterator.hasNext() ? folderIterator.next() : epfDriveCreateFolder_('EPF Society Referral Documents');
  const blob = Utilities.newBlob(bytes, match[1], originalName);
  const file = folder.createFile(blob).setName(applicationId + '_' + documentLabel.replace(/[^A-Za-z0-9]/g, '_') + '_' + originalName);
  epfShareSocietyFile_(file, recipientEmail);
  return file.getUrl();
}

function epfAcceptedMembership_(applicationId, email) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
  const application = table.records.find(function (row) {
    return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId || '').trim() &&
      ['referral', 'newmembership'].indexOf(epfNormalize_(epfReadCell_(row, 'Application Type'))) >= 0;
  });
  if (!application || epfNormalize_(epfReadCell_(application, 'Final Approval Status')) !== 'acceptedpendingpayment') throw new Error('This application is not awaiting new-member admission.');
  if (email && epfNormalize_(epfReadCell_(application, 'Email ID')) !== epfNormalize_(email)) throw new Error('The application ID and email address do not match.');
  return { table: table, application: application };
}

function epfStartNewMemberPaymentAccess(applicationId, email) {
  try {
    const id = epfRequired_(applicationId, 'Application ID');
    // Without an email the code goes to the one on the application, never elsewhere.
    const found = epfAcceptedMembership_(id, email);
    const address = epfRequired_(epfReadCell_(found.application, 'Email ID'), 'Email address');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error('Enter a valid email address.');
    const cache = epfCache_();
    const key = 'EPF_NEW_MEMBER_OTP_' + epfHash_(id.toLowerCase() + '|' + address.toLowerCase());
    epfReserveOtpRequest_('NEW_MEMBER', address);
    const throttleKey = key + '_SENT';
    if (cache.get(throttleKey)) throw new Error('An OTP was sent recently. Please wait a minute before requesting another.');
    const otp = epfNewOtpCode_();
    const expiry = Date.now() + 15 * 60 * 1000;
    cache.put(key, JSON.stringify({ otp: otp, expiry: expiry, attempts: 0, applicationId: id, email: address }), 900);
    cache.put(throttleKey, '1', 60);
    epfEmail_(address, 'EPF Society – code to continue your membership',
      'Dear ' + String(epfReadCell_(found.application, 'Applicant Name') || 'Applicant') + ',\n\n' +
      'Your one-time verification code is: ' + otp + '\nIt is valid for 15 minutes and can be used once. Do not share it.\n\n' +
      'Application ID: ' + id + '\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited', true);
    return { success: true, message: 'If this application is accepted, a 6-digit code has been sent to the email address on it. Check your inbox.' };
  } catch (error) {
    return { success: true, message: 'If this application is accepted, a 6-digit code has been sent to the email address on it. Check your inbox.' };
  }
}

function epfVerifyNewMemberPaymentAccess(applicationId, email, enteredOtp) {
  try {
    const id = epfRequired_(applicationId, 'Application ID');
    const found = epfAcceptedMembership_(id, email);
    const address = epfRequired_(epfReadCell_(found.application, 'Email ID'), 'Email address');
    const cache = epfCache_();
    const key = 'EPF_NEW_MEMBER_OTP_' + epfHash_(id.toLowerCase() + '|' + address.toLowerCase());
    epfOtpCheckAttempts_('NEW_MEMBER', address);
    const raw = cache.get(key);
    if (!raw) throw new Error('OTP expired or not found. Request a new OTP.');
    const otpData = JSON.parse(raw);
    if (Date.now() >= otpData.expiry) { cache.remove(key); throw new Error('OTP expired. Request a new OTP.'); }
    if (otpData.attempts >= 5) { cache.remove(key); throw new Error('Maximum OTP attempts exceeded. Request a new OTP.'); }
    if (String(enteredOtp || '').trim() !== otpData.otp) {
      epfOtpFailed_('NEW_MEMBER', address);
      otpData.attempts++;
      cache.put(key, JSON.stringify(otpData), Math.max(60, Math.ceil((otpData.expiry - Date.now()) / 1000)));
      throw new Error('Incorrect OTP. Please try again.');
    }
    cache.remove(key);
    epfOtpSucceeded_('NEW_MEMBER', address);
    const token = Utilities.getUuid() + Utilities.getUuid();
    cache.put('EPF_NEW_MEMBER_SESSION_' + epfHash_(token), JSON.stringify({ applicationId: id, email: address, expiry: Date.now() + 30 * 60 * 1000 }), 1800);
    return { success: true, token: token, application: epfNmView_(found.application) };
  } catch (error) {
    return { success: false, message: error.message || 'OTP verification failed.' };
  }
}

function epfRequireNewMemberSession_(token) {
  const cache = epfCache_();
  const key = 'EPF_NEW_MEMBER_SESSION_' + epfHash_(String(token || ''));
  const raw = cache.get(key);
  if (!raw) {
    // A provisional member who is logged in opens the same form (ProvisionalMember.js).
    const own = epfPmFormSession_(token);
    if (own) { const mine = epfAcceptedMembership_(own.applicationId, ''); return { key: '', session: own, table: mine.table, application: mine.application }; }
  }
  if (!raw) throw new Error('This page was open too long. What you saved is kept. Please log in again with your mobile number to continue.');
  const session = JSON.parse(raw);
  if (Date.now() >= session.expiry) { cache.remove(key); throw new Error('This page was open too long. What you saved is kept. Please log in again with your mobile number to continue.'); }
  const found = epfAcceptedMembership_(session.applicationId, session.email);
  return { key: key, session: session, table: found.table, application: found.application };
}

function epfCreateMembershipApplication_(member, payload, kind) {
  epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, ['Application ID', 'Member ID', 'Application Type', 'Applicant Name', 'Final Approval Status']);
  const memberRecord = epfGetMemberRecord_(member.memberId) || {};
  if (kind === 'withdrawal') {
    const blockers = epfGetWithdrawalBlockers_(member.memberId);
    if (blockers.length) throw new Error('Withdrawal cannot be submitted while these obligations remain: ' + blockers.join('; ') + '. Clear the loan balance or have an approved replacement surety recorded first.');
  }
  const applicantName = kind === 'withdrawal' ? String(epfReadCell_(memberRecord, 'Full Name') || '') : epfRequired_(payload.applicantName, 'Applicant name');
  const mobile = kind === 'withdrawal' ? String(epfReadCell_(memberRecord, 'Mobile Number') || '') : epfRequired_(payload.mobile, 'Mobile number');
  const email = kind === 'withdrawal' ? String(epfReadCell_(memberRecord, 'Email ID') || '') : epfRequired_(payload.email, 'Email address');
  if (kind !== 'withdrawal' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  // The new member signs in with this mobile number, so it must be usable and on one application only.
  if (kind !== 'withdrawal') {
    if (!intakeDigits_(mobile)) throw new Error('Enter the 10-digit mobile number of the new member.');
    if (intakeMatches_(epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records, 'CS' + intakeDigits_(mobile)).some(function (row) { return !epfIsClosedMember_(row); })) throw new Error('This mobile number already belongs to a member of the Society.');
    const open = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true).records.find(function (row) {
      return intakeDigits_(epfReadCell_(row, 'Mobile Number')) === intakeDigits_(mobile) && !epfContainsAny_(epfReadCell_(row, 'Application Type'), ['withdrawal']) && ['pending', 'acceptedpendingpayment'].indexOf(epfNormalize_(epfReadCell_(row, 'Final Approval Status'))) >= 0;
    });
    if (open) throw new Error('This mobile number is already on application ' + epfReadCell_(open, 'Application ID') + ', which is ' + (epfNormalize_(epfReadCell_(open, 'Final Approval Status')) === 'pending' ? 'waiting for the Society' : 'accepted: the new member can log in with the mobile number and finish joining') + '. There is no need to send it again.');
  }
  if (kind === 'withdrawal' && !applicantName) throw new Error('Your member profile is incomplete. Contact the Society before submitting a withdrawal request.');
  const declarationConfirmed = String(payload.declaration || '').trim().toLowerCase() === 'true';
  if (kind !== 'withdrawal' && !declarationConfirmed) throw new Error('Confirm that the details provided in respect of the new member are true and correct.');
  const applicantDeclaration = kind === 'withdrawal' ? '' : 'Confirmed by referring member';
  const renderedService = kind === 'withdrawal' ? '' : epfReferralYesNo_(payload.previousDepartment, 'Service before joining EPFO');
  const previousMembership = kind === 'withdrawal' ? '' : epfReferralYesNo_(payload.previousMembership, 'Employees’ Co-operative Society membership');
  const membershipWithdrawn = kind === 'withdrawal' || previousMembership !== 'Yes' ? '' : epfReferralYesNo_(payload.membershipWithdrawn, 'Withdrawal of previous Society membership');
  const applicationType = kind === 'withdrawal' ? 'WITHDRAWAL' : (kind === 'referral' ? 'REFERRAL' : 'NEW_MEMBERSHIP');
  const applicationId = epfNewId_('MA');
  // Nominee details the referring member may already know (optional). Nothing is refused
  // here: the new member confirms or corrects them in the joining form.
  const referralNominee = {};
  if (kind === 'referral') Object.keys(EPF_NM_NOMINEE_).forEach(function (key) {
    const text = String(payload[key] || '').trim();
    referralNominee[EPF_NM_NOMINEE_[key][0]] = key === 'nomineeDob' ? epfNmDay_(text) || '' : text.slice(0, key === 'nomineeAddress' ? 500 : 150);
  });
  const hasReferralNominee = Object.keys(referralNominee).some(function (field) { return !!referralNominee[field]; });
  let withdrawalConfirmationUrl = '';
  let noDuesCertificateUrl = '';
  if (membershipWithdrawn === 'Yes') {
    withdrawalConfirmationUrl = epfSaveReferralCertificate_(payload.withdrawalConfirmationFile, applicationId, 'Withdrawal_Confirmation', email);
    noDuesCertificateUrl = epfSaveReferralCertificate_(payload.noDuesCertificateFile, applicationId, 'No_Dues_Certificate', email);
  }
  const values = {
    'Application ID': applicationId,
    'Member ID': member.memberId,
    'Application Type': applicationType,
    'Referral Member ID': member.memberId,
    'Applicant Name': applicantName,
    'Date of Birth': epfNmDay_(payload.dateOfBirth) || '',
    'Marital Status': epfLimit_(payload.maritalStatus, 40, 'Marital status'),
    'Previous Department': '',
    'Rendered Service Before Joining EPFO': renderedService,
    'Mobile Number': mobile,
    'Email ID': email,
    'Referral Date': new Date(),
    'Referral OTP Verified': 'No',
    'Referral Status': 'SUBMITTED',
    'Employee ID': epfLimit_(payload.employeeId, 80, 'Employee ID'),
    'Date of Joining EPFO': epfNmDay_(payload.dateJoining) || '',
    'Designation': epfLimit_(payload.designation, 120, 'Designation'),
    'Office / Regional Office': epfLimit_(payload.office, 160, 'Office'),
    'Previous Similar Society Membership': previousMembership,
    'Previous Membership Withdrawn': membershipWithdrawn,
    'Withdrawal Confirmation File URL': withdrawalConfirmationUrl,
    'No Dues Certificate File URL': noDuesCertificateUrl,
    'Previous Membership Details': '',
    'Admission Fee': kind === 'withdrawal' ? '' : 100,
    'Withdrawal Confirmation Submitted': kind === 'withdrawal' ? 'Yes' : '',
    'Applicant Declaration': applicantDeclaration,
    'Hubballi Jurisdiction': ['Yes', 'No'].indexOf(String(payload.hubli || '')) >= 0 ? payload.hubli : '',
    'Final Approval Status': 'PENDING',
    'Remarks': kind === 'withdrawal' ? epfLimit_(payload.details, 1000, 'Withdrawal reason') : 'Submitted through member portal'
  };
  if (hasReferralNominee) Object.assign(values, referralNominee, {
    'Applicant Nominee Terms Accepted': 'FALSE', 'Nominee Review Status': 'REFERRAL_DETAILS_PENDING_APPLICANT',
    'Nominee Review Remarks': 'Nominee details were given by the referring member. The new member confirms or corrects them in the joining form.'
  });
  if (kind === 'withdrawal') {
    values['Applicant Name'] = applicantName;
    values['Mobile Number'] = mobile;
    values['Email ID'] = email;
    values['Member ID'] = member.memberId;
  }
  epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, Object.keys(values));
  epfAppendRecord_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, values);
  return { success: true, message: 'The application was recorded in Membership Applications.', recordId: values['Application ID'] };
}

function epfEmail_(recipient, subject, body, now) {
  const to = String(recipient || '').trim();
  if (!to || to.indexOf('@') < 1) return false;
  epfSendSocietyEmail_({ to: to, subject: subject, body: body, now: now === true });
  return true;
}

/* Grant private file access only to the registered member and configured Society secretary. */
function epfShareSocietyFile_(file, memberEmail) {
  if (!file) return { shared: [], failed: [] };
  const recipients = [];
  const add = function (value) {
    const email = String(value || '').trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && recipients.indexOf(email) < 0) recipients.push(email);
  };
  add(memberEmail);
  try {
    const setting = epfSettingRecord_(['SECRETARY_EMAIL', 'SOCIETY_EMAIL']);
    add(setting && setting.value);
  } catch (ignore) {}
  const result = { shared: [], failed: [] };
  recipients.forEach(function (email) {
    try { epfAddViewer_(file, email); result.shared.push(email); }
    catch (error) { result.failed.push(email); }
  });
  return result;
}

function epfScheduleWithdrawalRefund_(application, adminUser) {
  const memberId = String(epfReadCell_(application, 'Member ID')).trim();
  const shares = epfShareBalance_(memberId);
  const refund = shares.credit;
  if (refund <= 0) return { amount: 0, dueDate: '' };
  const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENTS, true);
  const marker = 'Membership withdrawal refund for ' + epfReadCell_(application, 'Application ID');
  if (!table.records.some(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; })) {
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 15);
    epfAppendRecord_(EPF_PORTAL_SHEETS.PAYMENTS, {
      'Voucher Number': epfNewId_('VCH'), 'Transaction Date': new Date(), 'Due Date': dueDate,
      'Member ID': memberId, 'Account Head': 'Share Refund on Membership Withdrawal',
      'Particulars': marker + ' – payable within 15 days', 'Amount': refund,
      'Payment Mode': '', 'Verification Status': 'PENDING', 'Verified By': adminUser,
      'Remarks': marker + ' | Current financial period dividend not payable under Society bye-laws'
    });
    return { amount: refund, dueDate: dueDate };
  }
  return { amount: refund, dueDate: '' };
}

function epfReviewMembershipApplication(token, applicationId, decision, remarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const choice = epfNormalize_(decision);
    if (choice !== 'approve' && choice !== 'reject') throw new Error('Choose Approve or Reject.');
    epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, ['Society Decision Date', 'Approved By', 'Remarks', 'Refund Amount', 'Refund Due Date', 'Dividend for Current Financial Period']);
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
    const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')) === String(applicationId); });
    if (!application) throw new Error('Membership application was not found.');
    if (epfNormalize_(epfReadCell_(application, 'Final Approval Status')) !== 'pending') throw new Error('This application has already been reviewed.');
    const isWithdrawal = epfContainsAny_(epfReadCell_(application, 'Application Type'), ['withdrawal']);
    const now = new Date();
    let updates = { 'Final Approval Status': choice === 'approve' ? (isWithdrawal ? 'APPROVED_PENDING_REFUND' : 'ACCEPTED_PENDING_PAYMENT') : 'REJECTED', 'Society Decision Date': now, 'Approved By': admin.userId, 'Remarks': epfLimit_(remarks, 1000, 'Remarks') };
    let refund = { amount: 0, dueDate: '' };
    if (choice === 'approve' && isWithdrawal) {
      const blockers = epfGetWithdrawalBlockers_(String(epfReadCell_(application, 'Member ID')).trim());
      if (blockers.length) throw new Error('Withdrawal approval blocked: ' + blockers.join('; ') + '.');
      refund = epfScheduleWithdrawalRefund_(application, admin.userId);
      updates['Refund Amount'] = refund.amount;
      updates['Refund Due Date'] = refund.dueDate;
      updates['Dividend for Current Financial Period'] = 'Not payable under Society bye-laws';
    }
    if (!isWithdrawal) updates['Admission Fee'] = 100;
    epfSetRecordFields_(table, application, updates);
    if (choice === 'approve' && !isWithdrawal) {
      const applicantEmail = String(epfReadCell_(application, 'Email ID')).trim();
      const body = 'Your new membership application has been accepted. To finish joining, pay the initial amount and give your nominee details.\n\n' +
        'Membership fee: ₹100\nMinimum share contribution: 5 shares × ₹100 = ₹500\nShare fee (5%): ₹25\nTotal initial amount: ₹625\n\n' +
        epfNmHowToOpen_(applicationId) + '\n\nApplication ID: ' + applicationId + '\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited';
      try { epfEmail_(applicantEmail, 'EPF Society membership accepted – payment and admission steps', body); } catch (emailError) {}
    }
    if (choice === 'approve' && isWithdrawal) {
      const member = epfGetMemberRecord_(epfReadCell_(application, 'Member ID'));
      const email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
      const body = 'Your membership withdrawal request has been approved. The share refund of ₹' + refund.amount + ' has been recorded for payment' + (refund.dueDate ? ' by ' + Utilities.formatDate(refund.dueDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy') : '') + '.\n\n' +
        'As provided by the Society bye-laws, dividend for the current financial period will not be payable.\nApplication ID: ' + applicationId + '\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited';
      try { epfEmail_(email, 'EPF Society membership withdrawal approved', body); } catch (emailError) {}
    }
    return { success: true, message: choice === 'reject' ? 'Application was rejected and recorded.' : (isWithdrawal ? 'Withdrawal approved; refund recorded for payment within 15 days.' : 'Membership accepted subject to ₹625 initial payment and nominee verification.') };
  } catch (error) {
    return { success: false, message: error.message || 'Membership review could not be saved.' };
  }
}

function epfGetMembershipAdmissionDetails(token, applicationId) {
  try {
    epfRequireAdmin_(token);
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true);
    const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!application || epfContainsAny_(epfReadCell_(application, 'Application Type'), ['withdrawal'])) throw new Error('New membership application was not found.');
    if (epfNormalize_(epfReadCell_(application, 'Payment Intimation Status')) !== 'verified') throw new Error('Payment must be verified before admission can be completed.');
    const existingMember = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.find(function (row) { return String(epfReadCell_(row, 'Membership Application ID')).trim() === String(applicationId).trim(); });
    const details = epfPick_(application, ['Application ID', 'Referral Member ID', 'Applicant Name', 'Employee ID', 'Date of Birth', 'Marital Status', 'Rendered Service Before Joining EPFO', 'Previous Similar Society Membership', 'Previous Membership Withdrawn', 'Withdrawal Confirmation File URL', 'No Dues Certificate File URL', 'Applicant Declaration', 'Designation', 'Office / Regional Office', 'Date of Joining EPFO', 'Mobile Number', 'Email ID', 'Final Approval Status', 'Payment Intimation Status', 'Payment Date', 'Payment Amount', 'Payment Mode', 'Payment Reference', 'Payment Proof URL', 'Number of Shares Applied', 'Membership Fee Receipt Number', 'Share Receipt Number', 'Share Fee Receipt Number', 'Nominee Review Status', 'Nominee Review Remarks', 'Applicant Nominee Name', 'Applicant Nominee Gender', 'Applicant Nominee Date of Birth', 'Applicant Nominee Relationship', 'Applicant Nominee Mobile', 'Applicant Nominee Email', 'Applicant Nominee Address', 'Applicant Nominee Guardian Name', 'Applicant Nominee Guardian Relationship', 'Applicant Nominee Terms Accepted', 'Hubballi Jurisdiction', 'Committee Approval Date', 'Committee Resolution', 'Submitted With Remarks', 'Payment Amount Received', 'Payment Review Date', 'Bank Check', 'Provisional Member ID']);
    details['Existing Member ID'] = existingMember
      ? String(epfReadCell_(existingMember, 'Member ID')).trim()
      : epfDefaultMembershipMemberId_(application);
    return { success: true, application: details, edit: epfNmView_(application), corrections: epfNmText_(application, 'Applicant Corrections') };
  } catch (error) {
    return { success: false, message: error.message || 'Membership details could not be loaded.' };
  }
}

function epfFindVerifiedAdmissionReceipt_(receiptNumber, expectedAmount, applicationId, accountTerms) {
  const receiptTable = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
  const record = receiptTable.records.find(function (row) { return String(epfReadCell_(row, 'Receipt Number')).trim() === String(receiptNumber).trim(); });
  if (!record) throw new Error('Receipt ' + receiptNumber + ' was not found in Receipts.');
  const status = epfNormalize_(epfReadCell_(record, 'Verification Status'));
  if (status && status !== 'verified' && status !== 'posted') throw new Error('Receipt ' + receiptNumber + ' is not verified.');
  if (Number(epfReadCell_(record, 'Amount')) !== Number(expectedAmount)) throw new Error('Receipt ' + receiptNumber + ' amount does not match ₹' + expectedAmount + '.');
  const head = String(epfReadCell_(record, 'Account Head')) + ' ' + String(epfReadCell_(record, 'Particulars'));
  if (!epfContainsAny_(head, accountTerms)) throw new Error('Receipt ' + receiptNumber + ' is not recorded under the expected account head.');
  const linkText = String(epfReadCell_(record, 'Member ID')) + ' ' + String(epfReadCell_(record, 'Particulars')) + ' ' + String(epfReadCell_(record, 'Remarks'));
  if (epfNormalize_(linkText).indexOf(epfNormalize_(applicationId)) < 0) throw new Error('Include application ID ' + applicationId + ' in the receipt Member ID, particulars, or remarks so the receipt can be matched to this admission.');
  return record;
}

function epfGenerateMembershipWelcomePdf_(application, memberId, nomineeName) {
  const doc = epfDocumentCreate_('EPF Society Membership Welcome – ' + memberId);
  const body = doc.getBody();
  body.clear();
  body.setMarginTop(50).setMarginBottom(50).setMarginLeft(56).setMarginRight(56);
  const heading = body.appendParagraph('THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED');
  heading.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  heading.editAsText().setBold(true).setFontSize(14).setForegroundColor('#17365D');
  body.appendParagraph('Navanagar, Hubballi – 580025').setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  body.appendParagraph('');
  const title = body.appendParagraph('WELCOME TO THE SOCIETY');
  title.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.editAsText().setBold(true).setFontSize(15).setForegroundColor('#17365D');
  body.appendParagraph('Date: ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'));
  body.appendParagraph('Member ID: ' + memberId);
  body.appendParagraph('Dear ' + String(epfReadCell_(application, 'Applicant Name') || 'Member') + ',');
  body.appendParagraph('Your membership of The Employees’ Provident Fund Staff Co-operative Credit Society Limited has been recorded following Society approval and completion of the admission requirements.');
  body.appendParagraph('We welcome you as a member and look forward to supporting your savings and welfare. ' + (nomineeName ? 'Your nominee details have been recorded as verified against Society office records: ' + nomineeName + '.' : 'Your nominee details are still to be completed. Please log in and give them under My Profile, Update My Details.'));
  body.appendParagraph('Please quote your Member ID in all correspondence with the Society.');
  body.appendParagraph('');
  body.appendParagraph('Yours faithfully,');
  body.appendParagraph('For The Employees’ Provident Fund Staff Co-operative Credit Society Limited');
  body.appendParagraph('');
  let presidentName = 'President';
  let signatureFileId = '';
  try {
    const settings = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, false).records;
    settings.forEach(function (row) {
      if (epfNormalize_(epfReadCell_(row, 'Status')) && epfNormalize_(epfReadCell_(row, 'Status')) !== 'active') return;
      const key = epfNormalize_(epfReadCell_(row, 'Setting Name'));
      if (key === 'presidentname' && epfReadCell_(row, 'Setting Value')) presidentName = String(epfReadCell_(row, 'Setting Value'));
      if (key === 'presidentsignaturefileid' && epfReadCell_(row, 'Setting Value')) signatureFileId = String(epfReadCell_(row, 'Setting Value'));
    });
  } catch (ignore) {}
  epfAppendSignatureBox_(body, 'PRESIDENT / AUTHORISED SIGNATORY', presidentName, 'President', signatureFileId);
  epfJustifyDocument_(doc);
  doc.saveAndClose();
  const folders = epfDriveFoldersByName_('EPF Society Member Letters');
  const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Member Letters');
  const docFile = DriveApp.getFileById(doc.getId());
  const pdf = folder.createFile(docFile.getAs(MimeType.PDF).setName('Membership Welcome Letter - ' + memberId + '.pdf'));
  folder.addFile(docFile);
  DriveApp.getRootFolder().removeFile(docFile);
  epfShareSocietyFile_(pdf, String(epfReadCell_(application, 'Email ID') || ''));
  return pdf;
}

// cashReceipt: number of the office's cash receipt when the administrator says the
// money was received in cash (the applicant cannot choose Cash). cashShares: shares
// paid for in cash; with it the applicant need not have sent any payment details.
// bankRowId: the bank line the administrator chose (BankProof.js); not for cash.
function epfReviewNewMemberPayment(token, applicationId, decision, remarks, cashReceipt, cashShares, bankRowId) {
  try {
    const admin = epfRequireAdmin_(token);
    const choice = epfNormalize_(decision);
    if (choice !== 'verify' && choice !== 'reject') throw new Error('Choose Verify or Reject.');
    const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, [
      'Payment Intimation Status', 'Payment Intimation Remarks', 'Membership Fee Receipt Number',
      'Share Receipt Number', 'Share Fee Receipt Number', 'Payment Reviewed By', 'Payment Review Date'
    ]);
    const application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!application || epfNormalize_(epfReadCell_(application, 'Final Approval Status')) !== 'acceptedpendingpayment') throw new Error('Accepted new membership application was not found.');
    const cashNumber = epfLimit_(String(cashReceipt || '').trim(), 60, 'Cash receipt number');
    const payState = epfNormalize_(epfReadCell_(application, 'Payment Intimation Status'));
    if (payState === 'verified') throw new Error('The payment of this application is already verified.');
    if (payState !== 'pending' && !(choice === 'verify' && cashNumber)) throw new Error('This application has no payment intimation awaiting review.');
    const note = epfLimit_(remarks, 1000, 'Remarks');
    if (choice === 'verify' && cashNumber && cashShares) {
      const n = epfNmShares_(cashShares);
      if (!n) throw new Error('The number of shares must be 5 or a multiple of 5.');
      const cashPaid = { 'Number of Shares Applied': n, 'Payment Amount': 100 + n * 105 };
      if (payState !== 'pending') cashPaid['Payment Date'] = epfNmDay_(new Date());
      const cashTable = epfNmFind_(applicationId);
      epfNmSet_(cashTable, cashPaid);
      Object.assign(application, cashPaid);
    }
    if (choice === 'reject') {
      const reason = note || 'Please review and correct your payment or nominee details.';
      epfSetRecordFields_(appTable, application, { 'Payment Intimation Status': 'REJECTED', 'Payment Intimation Remarks': reason, 'Payment Reviewed By': admin.userId, 'Payment Review Date': new Date() });
      const webAppBaseUrl = ScriptApp.getService().getUrl() || '';
      const accessUrl = webAppBaseUrl ? webAppBaseUrl + '?newMember=1&applicationId=' + encodeURIComponent(applicationId) : 'the Society portal login page';
      try { epfEmail_(String(epfReadCell_(application, 'Email ID')), 'EPF Society – please resubmit your new-member details', 'Your payment intimation / admission details for application ' + applicationId + ' need correction before the Society can proceed.\n\nSociety remarks: ' + reason + '\n\nOpen the new-member payment intimation form: ' + accessUrl + '\nPress “Send me the code”, enter the code from your email and open Payment.'); } catch (ignore) {}
      return { success: true, message: 'Payment intimation was rejected. The applicant can submit corrected details.' };
    }
    const shares = Number(epfReadCell_(application, 'Number of Shares Applied'));
    const amount = Number(epfReadCell_(application, 'Payment Amount'));
    if (!Number.isInteger(shares) || shares < 5 || shares % 5 !== 0) throw new Error('Applicant share count is invalid; ask them to submit the payment details again.');
    if (amount !== 100 + shares * 105) throw new Error('Payment amount does not match ₹100 membership fee plus shares and share fee.');
    if (cashNumber) {
      const cashFields = { 'Payment Mode': 'Cash', 'Payment Reference': cashNumber };
      epfSetRecordFields_(appTable, application, cashFields);
      Object.assign(application, cashFields);
    }
    if (!String(epfReadCell_(application, 'Payment Reference') || '').trim()) throw new Error('Payment transaction reference is missing.');
    const bankHit = cashNumber ? null : epfBpRequire_(admin, epfBpOfApplication_(application), bankRowId);
    const receiptTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number', 'Transaction Date', 'Member ID', 'Account Head', 'Particulars', 'Amount', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks']);
    const marker = 'Application ID: ' + applicationId;
    const receiptFor = function (head, particulars, partAmount) {
      let record = receiptTable.records.find(function (row) {
        return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0 && epfNormalize_(epfReadCell_(row, 'Account Head')) === epfNormalize_(head);
      });
      if (!record) {
        const receiptNumber = epfNewId_('RCP');
        epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, {
          'Receipt Number': receiptNumber, 'Transaction Date': epfReadCell_(application, 'Payment Date') || new Date(),
          'Member ID': applicationId, 'Account Head': head, 'Particulars': particulars,
          'Amount': partAmount, 'Payment Mode': epfReadCell_(application, 'Payment Mode'),
          'Bank/UPI Reference': epfReadCell_(application, 'Payment Reference'), 'Verification Status': 'VERIFIED',
          'Verified By': admin.userId, 'Remarks': marker + ' | New membership payment; proof: ' + String(epfReadCell_(application, 'Payment Proof URL') || '')
        });
        record = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true).records.find(function (row) { return String(epfReadCell_(row, 'Receipt Number')) === receiptNumber; });
      }
      if (Number(epfReadCell_(record, 'Amount')) !== partAmount) throw new Error('Existing ' + head + ' receipt amount does not match this application. Reconcile before continuing.');
      return String(epfReadCell_(record, 'Receipt Number'));
    };
    const admissionReceipt = receiptFor('Membership Fee', 'Membership fee for ' + String(epfReadCell_(application, 'Applicant Name')), 100);
    const shareReceipt = receiptFor('Share Contribution', shares + ' initial shares for ' + String(epfReadCell_(application, 'Applicant Name')), shares * 100);
    const shareFeeReceipt = receiptFor('Share Fee', 'Share fee (5%) for ' + shares + ' initial shares', shares * 5);
    epfSetRecordFields_(appTable, application, {
      'Payment Intimation Status': 'VERIFIED', 'Payment Intimation Remarks': note,
      'Membership Fee Receipt Number': admissionReceipt, 'Share Receipt Number': shareReceipt,
      'Share Fee Receipt Number': shareFeeReceipt, 'Payment Reviewed By': admin.userId,
      'Payment Review Date': new Date()
    });
    let journalNotice = '';
    try {
      const receiptRows = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true).records.filter(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
      const journalId = epfPostReceiptJournal_('NEW_MEMBERSHIP_PAYMENT', applicationId, receiptRows, amount, epfReadCell_(application, 'Payment Mode'), epfReadCell_(application, 'Payment Reference'), '', '', applicationId, admin.userId);
      epfSetAccountingStatus_(EPF_PORTAL_SHEETS.RECEIPTS, 'Receipt Number', '', 'POSTED', journalId, marker);
    } catch (journalError) {
      journalNotice = ' Receipts were created, but the journal posting needs reconciliation: ' + (journalError.message || 'journal posting failed');
    }
    try { epfEmail_(String(epfReadCell_(application, 'Email ID')), 'EPF Society – payment verified',
      'The Society has verified the payment for application ' + applicationId + '. Your receipts are:\n' +
      'Membership fee: ' + admissionReceipt + '\nShare contribution: ' + shareReceipt + '\nShare fee: ' + shareFeeReceipt + '\n\n' +
      'The nominee details you submitted will now be checked against Society office records before your membership is activated.'); } catch (ignore) {}
    return { success: true, message: 'Payment verified. Three receipts were recorded; the applicant’s nominee details are ready for office verification.' + (journalNotice || epfBpLink_(admin, bankHit, applicationId, 'NEW_MEMBERSHIP')) };
  } catch (error) {
    return { success: false, choices: error.choices || [], message: error.message || 'Payment review could not be saved.' };
  }
}

function epfRequestNewMemberNomineeCorrection(token, applicationId, remarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, [
      'Payment Intimation Status', 'Nominee Review Status', 'Nominee Review Remarks', 'Nominee Correction Requested Date', 'Nominee Correction Requested By'
    ]);
    const application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!application || epfNormalize_(epfReadCell_(application, 'Final Approval Status')) !== 'acceptedpendingpayment') throw new Error('Accepted new membership application was not found.');
    const reason = epfRequired_(remarks, 'Correction instructions');
    epfSetRecordFields_(appTable, application, {
      'Nominee Review Status': 'CORRECTION_REQUESTED', 'Nominee Review Remarks': epfLimit_(reason, 1000, 'Correction instructions'),
      'Nominee Correction Requested Date': new Date(), 'Nominee Correction Requested By': admin.userId
    });
    const webAppBaseUrl = ScriptApp.getService().getUrl() || '';
    const webAppUrl = webAppBaseUrl ? webAppBaseUrl + '?newMember=1&applicationId=' + encodeURIComponent(applicationId) : 'the Society web app login page';
    const email = String(epfReadCell_(application, 'Email ID') || '').trim();
    try { epfEmail_(email, 'EPF Society – nominee details need correction',
      'The Society needs you to correct the nominee details for application ' + applicationId + '.\n\nSociety remarks: ' + reason + '\n\nOpen the nominee correction form: ' + webAppUrl + '\nPress “Send me the code”, enter the code from your email and open Nominee. Your payment is not affected.'); } catch (ignore) {}
    return { success: true, message: 'Nominee correction request sent to the applicant. Their payment and receipts remain unchanged.' };
  } catch (error) {
    return { success: false, message: error.message || 'Nominee correction request could not be sent.' };
  }
}

function epfCompleteMembershipAdmission(token, applicationId, details) {
  try {
    const admin = epfRequireAdmin_(token);
    const input = details || {};
    const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, [
      'Approved Member ID', 'Society Decision Date', 'Approved By', 'Membership Fee Receipt Number',
      'Share Receipt Number', 'Share Fee Receipt Number', 'Payment Intimation Status',
      'Number of Shares Applied', 'Applicant Nominee Name', 'Applicant Nominee Date of Birth',
      'Applicant Nominee Gender', 'Applicant Nominee Relationship', 'Applicant Nominee Mobile', 'Applicant Nominee Email', 'Applicant Nominee Address',
      'Applicant Nominee Guardian Name', 'Applicant Nominee Guardian Relationship', 'Applicant Nominee Terms Accepted',
      'Applicant Nominee Legal Binding Accepted',
      'Nominee Review Status', 'Nominee Review Remarks'
    ]);
    let application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!application || epfNormalize_(epfReadCell_(application, 'Final Approval Status')) !== 'acceptedpendingpayment') throw new Error('Only an accepted application awaiting payment can be completed.');
    if (epfNormalize_(epfReadCell_(application, 'Payment Intimation Status')) !== 'verified') throw new Error('Society must verify the applicant’s payment and record the three receipts before admission can be completed.');
    if (String(input.nomineeVerified) !== 'true') throw new Error('Confirm that all applicant-submitted member and nominee details were compared with current Society and department office records.');
    const requestedMemberId = epfRequired_(input.memberId || epfDefaultMembershipMemberId_(application), 'New member ID');
    const membersBeforeAdmission = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
    const memberForApplication = membersBeforeAdmission.records.find(function (row) { return String(epfReadCell_(row, 'Membership Application ID')).trim() === String(applicationId).trim(); });
    const memberId = memberForApplication ? String(epfReadCell_(memberForApplication, 'Member ID')).trim() : requestedMemberId;
    if (memberForApplication && requestedMemberId !== memberId) throw new Error('This application already has Member ID ' + memberId + ' from the earlier attempt. Keep that ID to resume admission.');
    const memberIdRecord = membersBeforeAdmission.records.find(function (row) { return String(epfReadCell_(row, 'Member ID')).trim() === memberId; });
    if (memberIdRecord && String(epfReadCell_(memberIdRecord, 'Membership Application ID')).trim() !== String(applicationId).trim()) throw new Error('That member ID is already in use by another record.');
    const shares = Number(epfReadCell_(application, 'Number of Shares Applied'));
    if (!Number.isInteger(shares) || shares < 5 || shares % 5 !== 0) throw new Error('Applicant share count is invalid.');
    const admissionReceipt = epfRequired_(epfReadCell_(application, 'Membership Fee Receipt Number'), 'Verified membership fee receipt');
    const shareReceipt = epfRequired_(epfReadCell_(application, 'Share Receipt Number'), 'Verified share contribution receipt');
    const feeReceipt = epfRequired_(epfReadCell_(application, 'Share Fee Receipt Number'), 'Verified share fee receipt');
    epfFindVerifiedAdmissionReceipt_(admissionReceipt, 100, applicationId, ['admission fee', 'membership fee']);
    epfFindVerifiedAdmissionReceipt_(shareReceipt, shares * 100, applicationId, ['share contribution']);
    epfFindVerifiedAdmissionReceipt_(feeReceipt, shares * 5, applicationId, ['share fee']);
    // Corrections from the office records first, then what is still missing.
    if (epfNmOfficeEdits_(applicationId, input.edits, admin.userId).length) application = epfNmFind_(applicationId).application;
    const todo = epfNmToDo_(application), nomineeOpen = todo.nominee.left.concat(todo.nominee.check), nomineeLater = String(input.nomineeLater) === 'true';
    if (nomineeOpen.length && !nomineeLater) throw new Error('Nominee details still open: ' + nomineeOpen.join('; ') + '. Fill them here from the office records, ask the applicant, or tick “Open the membership now, nominee details later”.');
    epfPmCommittee_({ table: appTable, application: application }, input, admin.userId);   // only outside Hubballi jurisdiction
    const nomineeName = epfNmText_(application, 'Applicant Nominee Name');
    const nomineeRelationship = epfNmText_(application, 'Applicant Nominee Relationship');
    const nomineeDob = epfNmDay_(epfReadCell_(application, 'Applicant Nominee Date of Birth')) || '';
    // An unfinished nominee is put in the register only when the person is known,
    // allowed for the marital status and accepted by the applicant; blanks stay blank.
    const registerNominee = !nomineeOpen.length || (!!nomineeName && !!nomineeRelationship && epfNormalize_(epfReadCell_(application, 'Applicant Nominee Terms Accepted')) === 'true' &&
      !todo.nominee.left.some(function (x) { return /^(another nominee|your declaration)/.test(x); }) && !!epfCanonicalMaritalStatus_(epfReadCell_(application, 'Marital Status')));
    const nomineeStill = nomineeOpen.concat(todo.nominee.later);
    const now = new Date();
    // Membership counts from the day the Society accepted the payment (owner, 23-12-2026).
    const admittedOn = epfNmDay_(epfReadCell_(application, 'Payment Review Date')) || now;
    const memberValues = {
      'Member ID': memberId, 'Employee ID': epfReadCell_(application, 'Employee ID'),
      'Full Name': epfReadCell_(application, 'Applicant Name'), 'Date of Birth': epfReadCell_(application, 'Date of Birth'),
      'Marital Status': epfReadCell_(application, 'Marital Status'), 'Designation': epfReadCell_(application, 'Designation'),
      'Office / Regional Office': epfReadCell_(application, 'Office / Regional Office'),
      'Date of Joining EPFO': epfReadCell_(application, 'Date of Joining EPFO'),
      'Mobile Number': epfReadCell_(application, 'Mobile Number'), 'Email ID': epfReadCell_(application, 'Email ID'),
      'Date of Admission': admittedOn, 'Admission Fee': 100, 'Membership Status': 'Active',
      'Referral Member ID': epfReadCell_(application, 'Referral Member ID'), 'Membership Application ID': applicationId
    };
    const nomineeEmail = todo.nominee.check.length ? '' : epfNmText_(application, 'Applicant Nominee Email');
    const nomineeGuardianName = epfNmText_(application, 'Applicant Nominee Guardian Name');
    const nomineeGuardianRelationship = epfNmText_(application, 'Applicant Nominee Guardian Relationship');
    const membersTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, Object.keys(memberValues));
    const existingMember = membersTable.records.find(function (row) { return String(epfReadCell_(row, 'Member ID')).trim() === memberId; });
    if (existingMember && String(epfReadCell_(existingMember, 'Membership Application ID')).trim() !== applicationId) throw new Error('That member ID is already in use.');

    const nomineeGender = String(epfReadCell_(application, 'Applicant Nominee Gender') || '').trim();
    const nomineeTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.NOMINEES, ['Nominee ID', 'Member ID', 'Nominee Name', 'Gender', 'Date of Birth', 'Relationship', 'Mobile Number', 'Email ID', 'Address', 'Nominee Share Percentage', 'Nominee Status','Guardian Name','Guardian Relationship','Nominee Change Reason','Nominee Terms Accepted','Nomination Accepted Date','Remarks']);
    const existingNominees = nomineeTable.records.filter(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && (!epfNormalize_(epfReadCell_(row, 'Nominee Status')) || epfNormalize_(epfReadCell_(row, 'Nominee Status')) === 'active'); });
    if (existingNominees.length > 1) throw new Error('More than one active nominee row matches this member ID. Reconcile the nominee register before continuing.');
    const existingNominee = existingNominees[0] || null;
    if (existingNominee && registerNominee) {
      const existingDisplay = epfNomineeDisplay_(existingNominee);
      const expectedNominee = {
        'Nominee Name':nomineeName, 'Gender':nomineeGender, 'Date of Birth':epfToClientValue_(nomineeDob), 'Relationship':nomineeRelationship,
        'Mobile Number':epfLimit_(epfReadCell_(application, 'Applicant Nominee Mobile'), 40, 'Nominee mobile'),
        'Email ID':nomineeEmail, 'Address':epfLimit_(epfReadCell_(application, 'Applicant Nominee Address'), 500, 'Nominee address'),
        'Guardian Name':nomineeGuardianName, 'Guardian Relationship':nomineeGuardianRelationship,
        'Nominee Share Percentage':100
      };
      const differs = Object.keys(expectedNominee).some(function (field) { return epfNormalize_(existingDisplay[field]) !== epfNormalize_(expectedNominee[field]); });
      if (differs) throw new Error('An active nominee already exists and differs from this application. Reconcile the nominee register before continuing.');
    }
    if (!existingMember) epfAppendRecord_(EPF_PORTAL_SHEETS.MEMBERS, memberValues);
    else if (epfPmIsProvisional_(existingMember)) epfSetRecordFields_(membersTable, existingMember, memberValues);   // Provisional → Confirmed
    if (!existingNominee && registerNominee) epfAppendRecord_(EPF_PORTAL_SHEETS.NOMINEES, {
      'Nominee ID': epfNewId_('NOM'), 'Member ID': memberId, 'Nominee Name': nomineeName, 'Gender':nomineeGender,
      'Date of Birth': nomineeDob, 'Relationship': nomineeRelationship,
      'Mobile Number': epfLimit_(epfReadCell_(application, 'Applicant Nominee Mobile'), 40, 'Nominee mobile'), 'Email ID': nomineeEmail,
      'Address': epfLimit_(epfReadCell_(application, 'Applicant Nominee Address'), 500, 'Nominee address'), 'Nominee Share Percentage': 100,
      'Guardian Name': nomineeGuardianName, 'Guardian Relationship': nomineeGuardianRelationship,
      'Nominee Change Reason':'Initial nomination','Nominee Terms Accepted':'TRUE','Nomination Accepted Date':now,
      'Nominee Status': 'ACTIVE', 'Remarks': (nomineeOpen.length ? 'Registered with details still to be given: ' + nomineeOpen.join('; ') + '. Membership opened by ' : 'Verified against Society and department office records by ') + admin.userId
    });

    const shareTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Verified By', 'Verification Status', 'Remarks']);
    const shareMarker = epfNormalize_('New membership application ' + applicationId);
    const existingShare = shareTable.records.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Remarks')).indexOf(shareMarker) >= 0; });
    if (existingShare && Number(epfReadCell_(existingShare, 'Number of Shares')) !== shares) throw new Error('The existing share transaction for this application shows ' + String(epfReadCell_(existingShare, 'Number of Shares')) + ' shares, but the accepted application shows ' + shares + '. Check the Shares Applied field and the Share Transactions row marked with this Application ID before continuing.');
    if (existingShare && String(epfReadCell_(existingShare, 'Member ID')).trim() !== memberId) {
      if (!memberForApplication || String(epfReadCell_(memberForApplication, 'Member ID')).trim() !== memberId) throw new Error('The existing share transaction is for Member ID ' + String(epfReadCell_(existingShare, 'Member ID')) + ', while this application has no matching member record. Reconcile the Members and Share Transactions rows for this Application ID before continuing.');
      epfSetRecordFields_(shareTable, existingShare, { 'Member ID': memberId });
    }
    if (!existingShare) epfAppendRecord_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, {
      'Transaction ID': epfNewId_('SHR'), 'Member ID': memberId, 'Transaction Date': now,
      'Transaction Type': 'Purchase', 'Number of Shares': shares, 'Share Value': 100,
      'Total Amount': shares * 100, 'Receipt Number': shareReceipt, 'Verified By': admin.userId,
      'Verification Status': 'VERIFIED', 'Remarks': 'New membership application ' + applicationId + '; share fee receipt ' + feeReceipt
    });

    const documentTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.DOCUMENTS, ['Document ID', 'Member ID', 'Document Type', 'Document Name', 'File URL', 'Verification Status', 'Upload Date', 'Verified By', 'Remarks']);
    let pdf;
    const existingLetter = documentTable.records.find(function (row) {
      return String(epfReadCell_(row, 'Member ID')).trim() === memberId && epfNormalize_(epfReadCell_(row, 'Document Type')) === 'membershipwelcomeletter' && String(epfReadCell_(row, 'Remarks')).indexOf(applicationId) >= 0;
    });
    if (existingLetter) {
      const fileId = String(epfReadCell_(existingLetter, 'File URL')).match(/\/d\/([A-Za-z0-9_-]+)/);
      if (!fileId) throw new Error('The existing welcome letter record has an invalid file link. Reconcile the Documents tab before continuing.');
      pdf = DriveApp.getFileById(fileId[1]);
    } else {
      pdf = epfGenerateMembershipWelcomePdf_(application, memberId, nomineeOpen.length ? '' : nomineeName);
      epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS, {
        'Document ID': epfNewId_('DOC'), 'Member ID': memberId, 'Document Type': 'Membership Welcome Letter',
        'Document Name': 'Membership Welcome Letter - ' + memberId + '.pdf', 'File URL': pdf.getUrl(),
        'Verification Status': 'VERIFIED', 'Upload Date': now, 'Verified By': admin.userId,
        'Remarks': 'Generated from approved membership application ' + applicationId
      });
    }
    epfSetRecordFields_(appTable, application, { 'Member ID': memberId, 'Final Approval Status': 'ACTIVE', 'Approved Member ID': memberId, 'Society Decision Date': now, 'Approved By': admin.userId, 'Membership Fee Receipt Number': admissionReceipt, 'Share Receipt Number': shareReceipt, 'Share Fee Receipt Number': feeReceipt, 'Nominee Review Status': nomineeOpen.length ? 'INCOMPLETE' : 'VERIFIED', 'Nominee Review Remarks': nomineeOpen.length ? 'Membership opened by ' + admin.userId + ' with nominee details still to be given: ' + nomineeOpen.join('; ') : 'Verified against Society office records by ' + admin.userId });
    const receiptTable = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
    receiptTable.records.filter(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf('Application ID: ' + applicationId) >= 0; }).forEach(function (row) {
      epfSetRecordFields_(receiptTable, row, { 'Member ID': memberId });
    });
    const memberEmail = String(epfReadCell_(application, 'Email ID')).trim();
    const body = 'Dear ' + String(epfReadCell_(application, 'Applicant Name') || 'Member') + ',\n\nYour membership is now ' + (epfPmIsProvisional_(existingMember) ? 'confirmed' : 'registered') + '. Member ID: ' + memberId + '. Date of membership: ' + epfPayDay_(admittedOn) + '. The membership welcome letter is attached.' + (nomineeStill.length ? '\n\nStill to be given for your nominee: ' + nomineeStill.join(', ') + '. Log in and open My Profile, Update My Details.' : '') + '\n\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited';
    let emailNotice = '';
    try {
      const options = { subject: 'EPF Society membership welcome letter – ' + memberId, body: body, attachments: [pdf.getBlob()] };
      if (!memberEmail || memberEmail.indexOf('@') < 1) throw new Error('The new member application has no valid applicant email address.');
      epfShareSocietyFile_(pdf, memberEmail);
      epfSendSocietyEmail_(Object.assign({ to: memberEmail }, options));
    } catch (emailError) { emailNotice = ' Welcome letter PDF was saved, but email delivery failed: ' + (emailError.message || 'email service error'); }
    return { success: true, message: 'Membership, nominee and share records were saved; the welcome letter PDF was generated.' + emailNotice, memberId: memberId, pdfUrl: pdf.getUrl() };
  } catch (error) {
    return { success: false, message: error.message || 'Membership admission could not be completed.' };
  }
}

function epfCreateMemberRequest_(member, requestType, details) {
  const required = ['Request ID', 'Member ID', 'Request Type', 'Request Date', 'Request Details', 'Request Status'];
  const isMemberDetails = String(requestType || '').toUpperCase() === 'MEMBER_DETAILS_UPDATE';
  epfAssertColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, required);
  if (isMemberDetails) epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request Revision', 'Submission History']);
  const profile = epfGetMemberRecord_(member.memberId) || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true);
    if (isMemberDetails) {
      const pending = table.records.filter(function (row) {
        return String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim() &&
          String(epfReadCell_(row, 'Request Type')).toUpperCase() === 'MEMBER_DETAILS_UPDATE' &&
          String(epfReadCell_(row, 'Request Status')).toUpperCase() === 'PENDING';
      }).sort(function (a, b) { return Number(b._rowNumber) - Number(a._rowNumber); });
      if (pending.length) {
        const existing = pending[0];
        const oldText = String(epfReadCell_(existing, 'Request Details') || '{}');
        const newText = JSON.stringify(details);
        if (oldText === newText) {
          return {success:true, message:'This submission is already awaiting Society review; no duplicate request was created.', recordId:String(epfReadCell_(existing, 'Request ID')), memberName:epfReadCell_(profile, 'Full Name'), duplicatePending:true};
        }
        let history = [];
        try { history = JSON.parse(String(epfReadCell_(existing, 'Submission History') || '[]')); } catch (ignoreHistory) {}
        if (!Array.isArray(history)) history = [];
        let previousDetails = {};
        try { previousDetails = JSON.parse(oldText); } catch (ignoreDetails) { previousDetails = {unreadablePreviousDetails:oldText}; }
        history.push({revision:Number(epfReadCell_(existing, 'Request Revision')) || 1, submittedAt:epfReadCell_(existing, 'Request Date'), details:previousDetails, eligibilityStatus:epfReadCell_(existing, 'Eligibility Status'), remarks:epfReadCell_(existing, 'Remarks')});
        let historyText = JSON.stringify(history);
        while (history.length > 1 && historyText.length > 45000) { history.shift(); historyText = JSON.stringify(history); }
        if (historyText.length > 45000) throw new Error('The earlier submission is too large to retain safely in the request row. Do not resubmit; contact the Society administrator to preserve the revision first.');
        epfSetRecordFields_(table, existing, {
          'Request Date':new Date(), 'Request Details':newText,
          'Request Revision':(Number(epfReadCell_(existing, 'Request Revision')) || 1) + 1,
          'Submission History':historyText, 'Eligibility Status':'PENDING_REVIEW',
          'Request Status':'PENDING', 'Decision Date':'', 'Decision By':'',
          'Remarks':'Updated through member portal; previous submission retained in revision history.'
        });
        return {success:true, message:'Your updated details were saved to the existing pending request. Earlier submissions remain in its revision history.', recordId:String(epfReadCell_(existing, 'Request ID')), memberName:epfReadCell_(profile, 'Full Name'), revision:(Number(epfReadCell_(existing, 'Request Revision')) || 1) + 1, duplicatePending:false};
      }
    }
    const requestId = epfNewId_('MR');
    const values = {
      'Request ID':requestId, 'Member ID':member.memberId, 'Request Type':requestType,
      'Request Date':new Date(), 'Request Details':JSON.stringify(details),
      'Eligibility Status':'PENDING_REVIEW', 'Request Status':'PENDING',
      'Remarks':'Submitted through member portal'
    };
    if (isMemberDetails) { values['Request Revision'] = 1; values['Submission History'] = '[]'; }
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, values);
    return {success:true, message:'Your request was saved for Society review.', recordId:requestId, memberName:epfReadCell_(profile, 'Full Name'), revision:isMemberDetails ? 1 : undefined};
  } finally { lock.releaseLock(); }
}

function epfSubmitMemberDetailsUpdateStrict_(member, payload) {
  const data = payload || {};
  if (String(data.detailsUpdateConfirmation) !== 'true') throw new Error('Confirm the details update request before submitting.');
  const memberDetails = {
    epfoJoiningDate: String(data.epfoJoiningDate || '').trim(),
    societyAdmissionDate: String(data.societyAdmissionDate || '').trim(),
    residentialAddress: String(data.residentialAddress || '').trim(),
    basicSalary: String(data.basicSalary == null ? '' : data.basicSalary).trim(),
    payMatrixLevel: String(data.payMatrixLevel || '').trim(),
    payMatrixCell: String(data.payMatrixCell || '').trim(),
    retirementDate: String(data.retirementDate || '').trim(),
    maritalStatus: String(data.maritalStatus || '').trim()
  };
  if (memberDetails.residentialAddress.length > 500) throw new Error('Residential address must be 500 characters or fewer.');
  const nominee = {
    nomineeName: String(data.nomineeName || '').trim(),
    nomineeGender: String(data.nomineeGender || '').trim(),
    nomineeDob: String(data.nomineeDob || '').trim(),
    nomineeRelationship: String(data.nomineeRelationship || '').trim(),
    nomineeMobile: String(data.nomineeMobile || '').trim(),
    nomineeEmail: String(data.nomineeEmail || '').trim(),
    nomineeAddress: String(data.nomineeAddress || '').trim(),
    nomineeGuardianName: String(data.nomineeGuardianName || '').trim(),
    nomineeGuardianRelationship: String(data.nomineeGuardianRelationship || '').trim(),
    nomineeShare: String(data.nomineeShare || '').trim(),
    nomineeUpdateReason: String(data.nomineeUpdateReason || '').trim(),
    maritalStatusFrom: String(data.maritalStatusFrom || '').trim(),
    maritalStatusTo: String(data.maritalStatusTo || '').trim(),
    nomineeDeathDate: String(data.nomineeDeathDate || '').trim(),
    nomineeDeathCertificateReference: String(data.nomineeDeathCertificateReference || '').trim(),
    nomineeLegalReference: String(data.nomineeLegalReference || '').trim(),
    nomineeLegalBindingAccepted: String(data.nomineeLegalBindingAccepted || '').trim(),
    nomineeTermsAccepted: String(data.nomineeTermsAccepted || '').trim()
  };
  // A reason or declaration by itself is not a nominee update. Count nominee
  // data/supporting evidence, so a member-only correction does not accidentally
  // turn into a nominee request just because the form preselected a reason.
  const nomineeDataFields = ['nomineeName','nomineeGender','nomineeDob','nomineeRelationship','nomineeMobile','nomineeEmail','nomineeAddress','nomineeGuardianName','nomineeGuardianRelationship','nomineeShare','nomineeDeathDate','nomineeDeathCertificateReference','nomineeLegalReference'];
  const hasNominee = nomineeDataFields.some(function (key) { return !!nominee[key]; });
  const hasMemberDetails = Object.keys(memberDetails).some(function (key) { return !!memberDetails[key]; });
  const registeredMember = epfGetMemberRecord_(member.memberId);
  if (!registeredMember) throw new Error('The member record could not be verified against the Society register.');
  const currentMaritalStatus = String(epfReadCell_(registeredMember, 'Marital Status') || '').trim();
  const maritalTransition = epfCanonicalMaritalStatus_(currentMaritalStatus) + '>' + epfCanonicalMaritalStatus_(memberDetails.maritalStatus);
  const maritalStatusChanged = !!memberDetails.maritalStatus && epfCanonicalMaritalStatus_(memberDetails.maritalStatus) !== epfCanonicalMaritalStatus_(currentMaritalStatus);
  if (!hasMemberDetails && !hasNominee) throw new Error('Enter at least one member or nominee detail to update.');
  if (maritalStatusChanged) {
    if (currentMaritalStatus && ['single>married','divorced>married','widowed>married','married>divorced','married>widowed'].indexOf(maritalTransition) < 0) throw new Error('The online status-change workflow supports Single to Married, Divorced/Widowed to Married after remarriage, or Married to Divorced/Widowed. Contact the Society office for another status change.');
    if (!hasNominee) throw new Error('A marital-status change must be submitted with the related nominee request and supporting reason for Society review.');
  }
  ['epfoJoiningDate', 'societyAdmissionDate', 'retirementDate'].forEach(function (field) {
    if (memberDetails[field] && isNaN(new Date(memberDetails[field] + 'T00:00:00').getTime())) throw new Error('Enter valid dates for the member service and retirement details.');
  });
  memberDetails.basicSalary = epfMemberDetailsBasicSalary_(memberDetails);
  if (memberDetails.maritalStatus && ['single','married','divorced','widowed'].indexOf(epfNormalize_(memberDetails.maritalStatus)) < 0) throw new Error('Select a valid marital status.');
  if (hasNominee) {
    const activeNominees = epfMemberNomineeRows_(member.memberId, true);
    if (activeNominees.length > 1) throw new Error('More than one active nominee is recorded. Ask the Society to reconcile the nominee register first.');
    const existing = activeNominees[0] || null;
    if (existing) {
      const saved = epfNomineeDisplay_(existing);
      const savedFields = {
        nomineeName:'Nominee Name', nomineeGender:'Gender', nomineeDob:'Date of Birth', nomineeRelationship:'Relationship',
        nomineeMobile:'Mobile Number', nomineeEmail:'Email ID', nomineeAddress:'Address',
        nomineeGuardianName:'Guardian Name', nomineeGuardianRelationship:'Guardian Relationship',
        nomineeShare:'Nominee Share Percentage'
      };
      Object.keys(savedFields).forEach(function (key) {
        if (!nominee[key]) {
          const savedValue = saved[savedFields[key]];
          nominee[key] = key === 'nomineeDob' ? epfDateInputValue_(savedValue) : String(savedValue == null ? '' : savedValue).trim();
        }
      });
    }
    // Older member pages preselected "Initial nomination" for every request.
    // Normalize that stale default only when the same nominee is being corrected.
    nominee.nomineeUpdateReason = epfMemberNomineeReasonForSubmission_(existing, nominee, maritalStatusChanged);
    ['nomineeName','nomineeRelationship','nomineeMobile','nomineeEmail'].forEach(function (field) {
      if (!nominee[field]) throw new Error('Complete the nominee name, relationship, mobile number, and email address.');
    });
    const effectiveMaritalStatus = memberDetails.maritalStatus || String(epfReadCell_(registeredMember, 'Marital Status') || '').trim();
    epfValidateNomineeRelationshipForMaritalStatus_(effectiveMaritalStatus, nominee.nomineeRelationship);
    const normalizedMaritalStatus = epfNormalize_(effectiveMaritalStatus);
    if ((normalizedMaritalStatus === 'divorced' || normalizedMaritalStatus === 'widowed') && nominee.nomineeLegalBindingAccepted !== 'true') throw new Error('Accept the legal and Society-record declaration for nominee requests by divorced or widowed members.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nominee.nomineeEmail)) throw new Error('Enter a valid nominee email address.');
    if (nominee.nomineeTermsAccepted !== 'true') throw new Error('Accept the nominee update terms before submitting nominee details.');
    if (activeNominees.length && !nominee.nomineeUpdateReason) throw new Error('Select the valid reason for updating the nominee already on record.');
    const firstNominationForStatusChange = maritalStatusChanged && ((['single>married','divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && nominee.nomineeUpdateReason === 'Marital status change') || (maritalTransition === 'married>divorced' && nominee.nomineeUpdateReason === 'Legal separation / divorce') || (maritalTransition === 'married>widowed' && nominee.nomineeUpdateReason === 'Nominee deceased'));
    if (!activeNominees.length && nominee.nomineeUpdateReason !== 'Initial nomination' && !firstNominationForStatusChange) throw new Error('Select Initial nomination when no nominee is currently recorded, or use the supporting reason and reference for a registered status change.');
    const validReasons = ['Initial nomination','Marital status change','Nominee attained majority','Nominee deceased','Legal separation / divorce','Correction to Society record'];
    if (validReasons.indexOf(nominee.nomineeUpdateReason) < 0) throw new Error('Select a valid reason for the nominee request.');
    if (activeNominees.length && nominee.nomineeUpdateReason === 'Initial nomination') throw new Error('Select a reason for changing the nominee already on record.');
    if (maritalStatusChanged && ['single>married','divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && nominee.nomineeUpdateReason !== 'Marital status change') throw new Error('For a Single-to-Married or remarriage status change, select Marital status change and enter the spouse as nominee.');
    if (maritalStatusChanged && maritalTransition === 'married>divorced' && nominee.nomineeUpdateReason !== 'Legal separation / divorce') throw new Error('For a Married-to-Divorced change, select Legal separation / divorce and enter the order reference.');
    if (maritalStatusChanged && maritalTransition === 'married>widowed' && nominee.nomineeUpdateReason !== 'Nominee deceased') throw new Error('For a Married-to-Widowed change, select Nominee deceased and enter the death date and certificate reference.');
    const birth = nominee.nomineeDob ? new Date(nominee.nomineeDob + (nominee.nomineeDob.length === 10 ? 'T00:00:00' : '')) : null;
    if (!birth || isNaN(birth.getTime())) throw new Error('Enter a valid nominee date of birth.');
    const savedRelationship = existing ? epfReadCell_(existing, 'Relationship') : '';
    const sameName = existing && epfNormalize_(epfReadCell_(existing, 'Nominee Name')) === epfNormalize_(nominee.nomineeName);
    const sameNominee = sameName && (epfNormalize_(savedRelationship) === epfNormalize_(nominee.nomineeRelationship) || (epfIsSpouseRelationship_(savedRelationship) && epfIsSpouseRelationship_(nominee.nomineeRelationship)));
    const isRemarriage = ['divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && nominee.nomineeUpdateReason === 'Marital status change';
    if (existing && epfIsSpouseRelationship_(epfReadCell_(existing, 'Relationship')) && !sameNominee && !isRemarriage && ['Nominee deceased','Legal separation / divorce'].indexOf(nominee.nomineeUpdateReason) < 0) throw new Error('Online spouse nominee replacement requests require a death record, legal separation/divorce evidence, or a remarriage request for Society review.');
    if (nominee.nomineeUpdateReason === 'Nominee deceased' && sameName) throw new Error('Enter the replacement nominee details. A nominee recorded as deceased cannot remain the active nominee.');
    if (nominee.nomineeUpdateReason === 'Legal separation / divorce' && sameName) throw new Error('Enter the replacement nominee details after providing the legal separation or divorce order reference.');
    if (nominee.nomineeUpdateReason === 'Nominee deceased') {
      const death = nominee.nomineeDeathDate ? new Date(nominee.nomineeDeathDate + 'T00:00:00') : null;
      if (!death || isNaN(death.getTime()) || death.getTime() > Date.now() || !nominee.nomineeDeathCertificateReference) throw new Error('Enter the nominee’s date of death and death certificate reference.');
    }
    if (nominee.nomineeUpdateReason === 'Legal separation / divorce' && !nominee.nomineeLegalReference) throw new Error('Enter the legal separation or divorce order reference.');
    if (nominee.nomineeUpdateReason === 'Marital status change') {
      if (!nominee.maritalStatusFrom || !nominee.maritalStatusTo || epfCanonicalMaritalStatus_(nominee.maritalStatusFrom) === epfCanonicalMaritalStatus_(nominee.maritalStatusTo) || epfCanonicalMaritalStatus_(nominee.maritalStatusFrom) !== epfCanonicalMaritalStatus_(currentMaritalStatus) || epfCanonicalMaritalStatus_(memberDetails.maritalStatus) !== epfCanonicalMaritalStatus_(nominee.maritalStatusTo)) throw new Error('Enter the registered and new marital status. Update the member status to the same new value.');
      const transition = epfCanonicalMaritalStatus_(nominee.maritalStatusFrom) + '>' + epfCanonicalMaritalStatus_(nominee.maritalStatusTo);
      if (['single>married','divorced>married','widowed>married','married>divorced','married>widowed'].indexOf(transition) < 0) throw new Error('The online nominee-change form supports Single to Married, Divorced/Widowed to Married after remarriage, or Married to Divorced/Widowed. Contact the Society office for another status change.');
    }
    if (nominee.nomineeUpdateReason === 'Nominee attained majority' && epfAgeOnDate_(birth, new Date()) < 18) throw new Error('Nominee attained majority can be selected only when the nominee is at least 18 years old.');
    epfValidateNomineeEmailAgainstMembers_(member.memberId, nominee.nomineeName, nominee.nomineeRelationship, nominee.nomineeEmail);
    if (nominee.nomineeShare && (!(Number(nominee.nomineeShare) > 0) || Number(nominee.nomineeShare) > 100 || !isFinite(Number(nominee.nomineeShare)))) throw new Error('Enter a nominee share percentage greater than zero and no more than 100.');
    if (epfAgeOnDate_(birth, new Date()) < 18) {
      if (!nominee.nomineeGuardianName || !nominee.nomineeGuardianRelationship) throw new Error('A nominee under 18 requires a guardian name and relationship.');
      const memberRecord = epfGetMemberRecord_(member.memberId);
      if (epfNormalize_(nominee.nomineeGuardianName) === epfNormalize_(epfMemberFieldValue_(memberRecord, ['Full Name','Member Name','Name']))) throw new Error('The guardian details must be different from the member’s own details.');
    }
  }
  return epfCreateMemberRequest_(member, 'MEMBER_DETAILS_UPDATE', { memberDetails: memberDetails, nominee: hasNominee ? nominee : null, declaration: 'Member confirmed information is accurate and requested Society verification.' });
}

/** True when submitted nominee values only repeat the single approved nominee, with no reason and nothing changed. */
function epfNomineeRepeatsRecord_(memberId, nominee) {
  if (!nominee || nominee.nomineeUpdateReason) return false;
  if (['maritalStatusFrom','maritalStatusTo','nomineeDeathDate','nomineeDeathCertificateReference','nomineeLegalReference'].some(function (key) { return !!nominee[key]; })) return false;
  const rows = epfMemberNomineeRows_(memberId, true);
  if (rows.length !== 1) return false;
  const recorded = epfNomineeDisplay_(rows[0]);
  const fields = { nomineeName:'Nominee Name', nomineeGender:'Gender', nomineeDob:'Date of Birth', nomineeRelationship:'Relationship', nomineeMobile:'Mobile Number', nomineeEmail:'Email ID', nomineeAddress:'Address', nomineeGuardianName:'Guardian Name', nomineeGuardianRelationship:'Guardian Relationship', nomineeShare:'Nominee Share Percentage' };
  return !Object.keys(fields).some(function (key) {
    if (!nominee[key]) return false;
    const value = recorded[fields[key]];
    const saved = key === 'nomineeDob' ? epfDateInputValue_(value) : String(value == null ? '' : value);
    return epfNormalize_(saved) !== epfNormalize_(nominee[key]);
  });
}

function epfSubmitMemberDetailsUpdate_(member, payload) {
  try { return epfSubmitMemberDetailsUpdateStrict_(member, payload); }
  catch (error) {
    const message = String(error && error.message || 'One or more submitted fields need Society verification.');
    if (/confirm the details update request/i.test(message)) throw error;
    const data = payload || {};
    const trim = function (key) { return String(data[key] == null ? '' : data[key]).trim().slice(0, 3000); };
    const memberDetails = {
      epfoJoiningDate:trim('epfoJoiningDate'), societyAdmissionDate:trim('societyAdmissionDate'), basicSalary:trim('basicSalary'),
      residentialAddress:trim('residentialAddress').slice(0,500),
      payMatrixLevel:trim('payMatrixLevel'), payMatrixCell:trim('payMatrixCell'), retirementDate:trim('retirementDate'), maritalStatus:trim('maritalStatus')
    };
    const nominee = {
      nomineeName:trim('nomineeName'), nomineeGender:trim('nomineeGender'), nomineeDob:trim('nomineeDob'), nomineeRelationship:trim('nomineeRelationship'),
      nomineeMobile:trim('nomineeMobile'), nomineeEmail:trim('nomineeEmail'), nomineeAddress:trim('nomineeAddress'),
      nomineeGuardianName:trim('nomineeGuardianName'), nomineeGuardianRelationship:trim('nomineeGuardianRelationship'), nomineeShare:trim('nomineeShare'),
      nomineeUpdateReason:trim('nomineeUpdateReason'), maritalStatusFrom:trim('maritalStatusFrom'), maritalStatusTo:trim('maritalStatusTo'),
      nomineeDeathDate:trim('nomineeDeathDate'), nomineeDeathCertificateReference:trim('nomineeDeathCertificateReference'), nomineeLegalReference:trim('nomineeLegalReference'),
      nomineeLegalBindingAccepted:trim('nomineeLegalBindingAccepted'), nomineeFamilyExceptionAccepted:trim('nomineeFamilyExceptionAccepted'), nomineeTermsAccepted:trim('nomineeTermsAccepted')
    };
    const hasMemberDetails = Object.keys(memberDetails).some(function (key) { return !!memberDetails[key]; });
    const hasNominee = ['nomineeName','nomineeGender','nomineeDob','nomineeRelationship','nomineeMobile','nomineeEmail','nomineeAddress','nomineeGuardianName','nomineeGuardianRelationship','nomineeShare','nomineeDeathDate','nomineeDeathCertificateReference','nomineeLegalReference'].some(function (key) { return !!nominee[key]; });
    const warning = 'REVIEW FLAGS: ' + message;
    const result = epfCreateMemberRequest_(member, 'MEMBER_DETAILS_UPDATE', {
      memberDetails:hasMemberDetails ? memberDetails : null, nominee:hasNominee ? nominee : null,
      declaration:'Member requested Society verification.', validationWarnings:[message], reviewRequired:true
    });
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request ID','Eligibility Status','Remarks']);
    const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Request ID')).trim() === String(result.recordId); });
    if (row) epfSetRecordFields_(table, row, {'Eligibility Status':'PENDING_REVIEW_WITH_FLAGS','Remarks':warning});
    return Object.assign({}, result, {
      reviewRequired:true, reviewWarnings:[message],
      message:'Your submission was saved for administrator review. Please note: ' + message + ' The Society will verify it before updating official records.'
    });
  }
}

function epfReviewMemberDetailsUpdate(adminToken, requestId, decision, remarks, officeRecordsVerified) {
  try {
    const admin = epfRequireAdmin_(adminToken);
    const id = epfRequired_(requestId, 'Request ID');
    const action = String(decision || '').toUpperCase();
    if (action !== 'APPROVE' && action !== 'REJECT') throw new Error('Choose approve or reject.');
    if (action === 'APPROVE' && officeRecordsVerified !== true) throw new Error('Confirm that the submitted member and nominee details were checked against Society and department office records.');
    const note = epfLimit_(remarks, 1000, 'Review remarks');
    if (action === 'REJECT' && !note) throw new Error('Enter a reason for rejecting this request.');
    if (action === 'APPROVE') throw new Error('Use “Compare, edit, or request selected fields” to review this request and preview the acceptance email before updating Society records.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request ID', 'Member ID', 'Request Type', 'Request Date', 'Request Details', 'Eligibility Status', 'Request Status', 'Decision Date', 'Decision By', 'Remarks']);
    const request = table.records.find(function (row) { return String(epfReadCell_(row, 'Request ID')).trim() === id; });
    if (!request || String(epfReadCell_(request, 'Request Type')).toUpperCase() !== 'MEMBER_DETAILS_UPDATE') throw new Error('Member details update request was not found.');
    if (String(epfReadCell_(request, 'Request Status')).toUpperCase() !== 'PENDING') throw new Error('This request has already been reviewed.');
    let details;
    try { details = JSON.parse(String(epfReadCell_(request, 'Request Details') || '{}')); }
    catch (ignore) { throw new Error('The submitted request details could not be read.'); }
    if (action === 'APPROVE') {
      if (!details.memberDetails && !details.nominee) throw new Error('The request contains no member or nominee details to update.');
      const memberId = String(epfReadCell_(request, 'Member ID')).trim();
      const member = epfGetMemberRecord_(memberId);
      if (!member) throw new Error('The member record was not found.');
      if (details.memberDetails) details.memberDetails.basicSalary = epfMemberDetailsBasicSalary_(details.memberDetails);
      if (details.nominee) {
        const nominee = details.nominee;
        if (!nominee.nomineeName || !nominee.nomineeRelationship || !nominee.nomineeMobile || !nominee.nomineeEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(nominee.nomineeEmail))) throw new Error('The nominee information is incomplete or has an invalid email address.');
        if (String(nominee.nomineeTermsAccepted) !== 'true') throw new Error('The member did not accept the nominee update terms. Request a new submission.');
        const marital = (details.memberDetails && details.memberDetails.maritalStatus) || String(epfReadCell_(member, 'Marital Status') || '');
        epfValidateNomineeRelationshipForMaritalStatus_(marital, nominee.nomineeRelationship);
        const normalizedMaritalStatus = epfNormalize_(marital);
        if ((normalizedMaritalStatus === 'divorced' || normalizedMaritalStatus === 'widowed') && String(nominee.nomineeLegalBindingAccepted) !== 'true') throw new Error('The member did not accept the legal and Society-record declaration. Request a new submission.');
      }
      if (details.nominee) {
        const nominee = details.nominee;
        epfUpdateLoanNomineeFromApplication_(memberId, {
          nomineeUpdateConfirmation:'true', nomineeTermsAccepted:'true', officeRecordsVerified:'true',
          nomineeLegalBindingAccepted:String(nominee.nomineeLegalBindingAccepted || ''),
          nomineeName:nominee.nomineeName, nomineeDob:nominee.nomineeDob,
          nomineeGender:nominee.nomineeGender, nomineeRelationship:nominee.nomineeRelationship, nomineeMobile:nominee.nomineeMobile,
          nomineeEmail:nominee.nomineeEmail, nomineeAddress:nominee.nomineeAddress,
          nomineeSharePercentage:nominee.nomineeShare,
          nomineeGuardianName:nominee.nomineeGuardianName, nomineeGuardianRelationship:nominee.nomineeGuardianRelationship,
          nomineeUpdateReason:nominee.nomineeUpdateReason, maritalStatusFrom:nominee.maritalStatusFrom,
          maritalStatusTo:nominee.maritalStatusTo, memberMaritalStatus:details.memberDetails && details.memberDetails.maritalStatus,
          nomineeDeathDate:nominee.nomineeDeathDate, nomineeDeathCertificateReference:nominee.nomineeDeathCertificateReference,
          nomineeLegalReference:nominee.nomineeLegalReference, officeRecordsVerifiedBy:admin.userId
        });
      }
      if (details.memberDetails) {
        const submitted = details.memberDetails;
        const aliases = {
          epfoJoiningDate: { names: ['Date of Joining EPFO', 'Date of Joining', 'Joining Date', 'EPFO Joining Date', 'EPFO Date of Joining'], value: submitted.epfoJoiningDate },
          societyAdmissionDate: { names: ['Society Admission Date', 'Membership Date', 'Date of Admission', 'Member Since', 'Society Joining Date', 'Date of Society Admission', 'Date of Joining the Society'], value: submitted.societyAdmissionDate },
          residentialAddress: { names: ['Residential Address', 'Address'], value: submitted.residentialAddress },
          basicSalary: { names: ['Basic Salary', 'Basic Pay', 'Basic Salary (₹)', 'Monthly Basic Salary', 'Basic Pay Amount'], value: submitted.basicSalary },
          payMatrixLevel: { names: ['7th CPC Pay Level', '7 CPC Pay Level', 'Pay Matrix Level', 'Pay Level'], value: submitted.payMatrixLevel },
          payMatrixCell: { names: ['7th CPC Pay Cell', '7 CPC Pay Cell', 'Pay Matrix Cell', 'Pay Cell'], value: submitted.payMatrixCell },
          retirementDate: { names: ['Date of Retirement', 'Retirement Date', 'Date of Superannuation'], value: submitted.retirementDate },
          maritalStatus: { names: ['Marital Status'], value: submitted.maritalStatus }
        };
        const changes = {};
        Object.keys(aliases).forEach(function (key) {
          const item = aliases[key];
          if (!item.value) return;
          let field = Object.keys(member).find(function (name) { return item.names.map(epfNormalize_).indexOf(epfNormalize_(name)) >= 0; });
          if (!field) field = item.names[0];
          if (key === 'basicSalary') {
            const amount = Number(item.value);
            if (!(amount > 0) || !isFinite(amount)) throw new Error('The submitted basic salary is invalid.');
            changes[field] = amount;
          } else if (key === 'payMatrixLevel' || key === 'payMatrixCell') {
            changes[field] = String(item.value).trim();
          } else if (key === 'maritalStatus') {
            if (['single','married','divorced','widowed'].indexOf(epfNormalize_(item.value)) < 0) throw new Error('The submitted marital status is invalid.');
            changes[field] = String(item.value).trim();
          } else if (key === 'residentialAddress') {
            const address = String(item.value || '').trim();
            if (address.length > 500) throw new Error('The submitted residential address must be 500 characters or fewer.');
            changes[field] = address;
          } else {
            const date = new Date(String(item.value) + 'T00:00:00');
            if (isNaN(date.getTime())) throw new Error('One of the submitted member dates is invalid.');
            changes[field] = date;
          }
        });
        if (Object.keys(changes).length) {
          const currentTable = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
          const missing = Object.keys(changes).filter(function (field) { return epfColumn_(currentTable.headers, field) < 0; });
          const members = missing.length ? epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, missing) : currentTable;
          epfSetRecordFields_(members, member, changes);
        }
      }
    }
    epfSetRecordFields_(table, request, {
      'Request Status': action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      'Eligibility Status': action === 'APPROVE' ? 'VERIFIED' : 'REJECTED',
      'Decision Date': new Date(), 'Decision By': admin.userId, 'Remarks': note || 'Verified and updated in the Society register.'
    });
    const takenBack = action === 'REJECT' ? epfPuRejectDetails_(id, note) : '';
    return { success: true, message: action === 'APPROVE' ? 'Verified details have been updated in the Society registers.' : 'The update request was rejected with remarks.' + takenBack };
  } catch (error) { return { success: false, message: error.message || 'The member details request could not be reviewed.' }; }
}

function epfSavePaymentProof_(fileData, memberId, memberEmail) {
  if (!fileData || typeof fileData !== 'object') return '';
  const match = String(fileData.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
  if (!match || match[1] !== String(fileData.mimeType || '').toLowerCase()) throw new Error('Payment proof must be a PDF, JPG, or PNG file.');
  if (match[2].length > 7 * 1024 * 1024) throw new Error('Payment proof exceeds the 5 MB limit.');
  const bytes = Utilities.base64Decode(match[2]);
  if (bytes.length > 5 * 1024 * 1024) throw new Error('Payment proof exceeds the 5 MB limit.');
  const originalName = String(fileData.name || 'payment-proof').replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
  const folders = epfDriveFoldersByName_('EPF Society Payment Proofs');
  const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Payment Proofs');
  const memberKey = String(memberId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  const file = folder.createFile(Utilities.newBlob(bytes, match[1], originalName)).setName(memberKey + '_Payment_Proof_' + originalName);
  let email = String(memberEmail || '').trim();
  try {
    const member = epfGetMemberRecord_(memberId);
    email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || email);
  } catch (ignoreMemberLookupError) {}
  epfShareSocietyFile_(file, email);
  return file.getUrl();
}

function epfLoanEmiMonthKeys_(details) {
  const raw = details && (details.emiMonths != null ? details.emiMonths : details['EMI Months']);
  let values = [];
  if (Array.isArray(raw)) values = raw;
  else if (raw != null && String(raw).trim()) {
    try { const parsed = JSON.parse(String(raw)); values = Array.isArray(parsed) ? parsed : [raw]; }
    catch (ignoreJson) { values = String(raw).split(/[;,]/); }
  }
  if (!values.length && details && details.emiMonth) values = [details.emiMonth];
  const seen = {};
  return values.map(function (value) { return String(value || '').trim(); }).filter(function (value) {
    if (!/^\d{4}-\d{2}$/.test(value) || seen[value]) return false;
    seen[value] = true; return true;
  }).sort();
}

function epfSubmitPaymentIntimation_(member, payload, paymentType, options) {
  options = options || {};
  const legacyOnly=payload.loanAllocationChoice==='LEGACY_INTEREST_ONLY'&&['Loan EMI','Part Payment of Loan'].indexOf(paymentType)>=0;
  if(legacyOnly)paymentType='Part Payment of Loan';
  const penaltyOnly=payload.loanAllocationChoice==='PENALTY_ONLY'&&['Loan EMI','Part Payment of Loan'].indexOf(paymentType)>=0;
  if(penaltyOnly)paymentType='Part Payment of Loan';
  let amount = Number(payload.amount);
  const numberOfShares = paymentType === 'Share Contribution' ? Number(payload.numberOfShares) : 0;
  let shareValueAmount = 0;
  let shareFeeAmount = 0;
  // A part payment towards shares is kept for the member until the rest is paid;
  // shares may be paid without the share fee, which then stays due (MemberPay.js).
  if (paymentType === 'Share Contribution' && options.shareMode === 'PART') {
    if (!(amount > 0 && amount < 525)) throw new Error('A part payment towards shares is less than ₹525.');
  } else if (paymentType === 'Share Contribution') {
    if (!Number.isInteger(numberOfShares) || numberOfShares < 5 || numberOfShares % 5 !== 0) {
      throw new Error('Share purchases must be at least 5 shares and in multiples of 5 (5, 10, 15, 20, …).');
    }
    shareValueAmount = numberOfShares * 100;
    shareFeeAmount = options.shareMode === 'NOFEE' ? 0 : numberOfShares * 5;
    amount = shareValueAmount + shareFeeAmount;
  }
  const applicationLinkedPayment = ['Loan Processing Fee', 'Post-Disbursement Document Delay Penalty'].indexOf(paymentType) >= 0;
  const loanApplicationId = applicationLinkedPayment ? epfRequired_(payload.loanApplicationId, 'Loan application ID') : '';
  let processingFeeDue = 0;
  let processingFeeDeadline = null;
  // The fee paid together with a Smart Loan (EasyLoan.js), before any sanction.
  const easyLoanFee = paymentType === 'Loan Processing Fee' ? epfEzFeeTarget_(loanApplicationId, member.memberId) : null;
  if (easyLoanFee) {
    processingFeeDue = easyLoanFee.amount;
    if (Math.abs(amount - processingFeeDue) > 0.005) throw new Error('The processing fee for this application is ₹' + processingFeeDue + '.');
  } else if (paymentType === 'Loan Processing Fee') {
    const loanApplications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records;
    const application = loanApplications.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === loanApplicationId; });
    if (!application || String(epfReadCell_(application, 'Member ID')).trim() !== String(member.memberId).trim()) throw new Error('Loan application does not belong to the signed-in member.');
    if (epfIsFestivalLoan_(application)) throw new Error('No processing fee is payable for Festival Advance. Do not submit a processing-fee payment for this application.');
    const feeApplicationStatus = String(epfReadCell_(application, 'Application Status') || '').trim();
    if (epfNormalize_(feeApplicationStatus) !== 'sanctionedpendingprocessingfee') {
      if (epfNormalize_(feeApplicationStatus) === 'processingfeereceived') throw new Error('The processing fee is already recorded as received for this loan. Do not submit another payment intimation.');
      throw new Error('Processing-fee intimation is not open. Current application status: ' + (feeApplicationStatus || 'not recorded') + '. The administrator must verify the application, save the regular-loan sanction terms, and issue the sanction letter first. Then submit the exact fee shown in the letter.');
    }
    const sanctioned = Number(epfReadCell_(application, 'Sanctioned Amount')) || 0;
    processingFeeDue = Number(epfReadCell_(application, 'Processing Fee Due')) || Math.ceil(sanctioned / 100000) * 100;
    processingFeeDeadline = epfLoanProcessingFeeDeadline_(application);
    if (!(processingFeeDue > 0) || amount !== processingFeeDue) throw new Error('The processing fee for this application is ₹' + processingFeeDue + '.');
  }
  let documentDelayDays = 0;
  if (paymentType === 'Post-Disbursement Document Delay Penalty') {
    const applications = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Disbursement Date', 'Post-Disbursement Documents URL', 'Post-Disbursement Delay Days', 'Post-Disbursement Delay Penalty Due', 'Post-Disbursement Penalty Status']);
    const application = applications.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === loanApplicationId && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('The disbursed loan application was not found for this member.');
    const deadline = epfPostDisbursementDeadline_(application);
    if (!deadline) throw new Error('The recorded disbursement date is missing. Contact the Society office.');
    const alreadySubmitted = !!epfReadCell_(application, 'Post-Disbursement Documents URL');
    const penaltyStatus = epfNormalize_(epfReadCell_(application, 'Post-Disbursement Penalty Status'));
    if (!alreadySubmitted) throw new Error('Submit the loan documents first. The charge for late documents is paid afterwards, once the Society has decided your waiver request.');
    if (epfDocPenaltyWaiting_(application)) throw new Error('Do not pay the charge for late documents yet. The Society first decides your waiver request.');
    if (['payable', 'rejected'].indexOf(penaltyStatus) < 0) throw new Error('No charge for late documents is waiting to be paid for this loan.');
    documentDelayDays = Number(epfReadCell_(application, 'Post-Disbursement Delay Days')) || 0;
    const requiredAmount = Number(epfReadCell_(application, 'Post-Disbursement Delay Penalty Due')) || 0;
    if (documentDelayDays < 1 || !(requiredAmount > 0) || amount !== requiredAmount) throw new Error('The charge to pay for ' + documentDelayDays + ' delayed day(s) is ₹' + requiredAmount + '.');
  }
  if (!isFinite(amount) || amount <= 0) throw new Error('Enter a payment amount greater than zero.');
  // A date typed as yyyy-MM-dd is the day itself (local midnight); new Date('yyyy-MM-dd')
  // would be midnight UTC, saved as 05:30 on that day (found by the dry run, 21-12-2026).
  const paymentDate = payload.paymentDate ? (epfParseLoanDate_(payload.paymentDate) || new Date(payload.paymentDate)) : new Date();
  if (isNaN(paymentDate.getTime())) throw new Error('Enter a valid payment date.');
  if (paymentType === 'Loan Processing Fee' && !easyLoanFee) {
    if (!processingFeeDeadline) throw new Error('The processing-fee deadline is missing. Contact the Society to verify the sanction email date before submitting payment intimation.');
    const paidOn = epfParseLoanDate_(paymentDate);
    if (paidOn.getTime() > epfParseLoanDate_(processingFeeDeadline).getTime()) throw new Error('The 7-day processing-fee payment period ended on ' + Utilities.formatDate(processingFeeDeadline, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy') + '. Contact the Society office.');
  }
  const details = {
    paymentType: paymentType,
    reviewAllocationMode:legacyOnly?'LEGACY_INTEREST_ONLY':(penaltyOnly?'PENALTY_ONLY':''),
    paymentIntent: epfLimit_(epfRequired_(payload.paymentIntent, 'Choose whether you already paid or want to pay now'), 80, 'Payment intent'),
    paymentDate: Utilities.formatDate(paymentDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'),
    amount: amount,
    paymentMode: epfRequired_(payload.paymentMode, 'Payment mode'),
    reference: epfLimit_(payload.reference, 120, 'Transaction reference'),
    proofUrl: epfLimit_(payload.proofUrl, 500, 'Payment proof link'),
    loanAccountId: epfLimit_(payload.loanAccountId, 100, 'Loan account ID'),
    emiMonth: legacyOnly?'':epfLimit_(payload.emiMonth, 7, 'EMI month'),
    emiMonths: epfLoanEmiMonthKeys_({emiMonths:payload.emiMonths,emiMonth:payload.emiMonth}),
    loanApplicationId: loanApplicationId,
    documentDelayDays: documentDelayDays,
    processingFeeDue: processingFeeDue,
    numberOfShares: numberOfShares,
    shareValueAmount: shareValueAmount,
    shareFeeAmount: shareFeeAmount
  };
  const duplicateCheck = epfPaymentMatchResult_(member.memberId, {
    paymentType:paymentType, paymentDate:paymentDate, amount:amount, numberOfShares:numberOfShares,
    paymentMode:payload.paymentMode, reference:payload.reference
  }, '');
  if (options.requireDuplicateAcknowledgement && duplicateCheck.matches.length && String(payload.duplicateMatchAcknowledged || '').toLowerCase() !== 'true') {
    throw new Error('Possible earlier payment records match one or more details. Review the list and confirm “This is a separate payment” to continue, or leave this form if it is the same payment. No payment is blocked automatically.');
  }
  if (options.requireProofConsent && (payload.proofFile || String(payload.proofUrl || '').trim()) && String(payload.proofConsent || '').toLowerCase() !== 'true') {
    throw new Error('Confirm consent before uploading payment proof. The file will be stored for Society payment verification.');
  }
  if (['loanemi','advanceemi'].indexOf(epfNormalize_(paymentType)) >= 0) {
    const targetLoanId = String(details.loanAccountId || '').trim();
    const loanRows = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
    const targetLoan = loanRows.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID')).trim() === targetLoanId && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim(); });
    if (!targetLoan) throw new Error('Loan account was not found for this member. Check the account ID before submitting payment intimation.');
    if (!epfIsFestivalLoan_(targetLoan)) {
      if (!details.emiMonths.length) throw new Error('Select at least one EMI month this payment covers.');
      const duePreview = epfLoanDueSnapshot_(member.memberId, targetLoan, paymentDate);
      const openMonths = (duePreview.emiPenaltyMonths || []).filter(function(item){
        const due=epfParseLoanDate_(item.dueDate);return paymentType!=='Loan EMI'||(due&&due<=epfParseLoanDate_(details.paymentDate));
      }).map(function (item) { return String(item.monthKey); });
      if(paymentType==='Loan EMI'&&details.emiMonths.some(function(key,i){return openMonths[i]!==key;}))
        throw new Error('Select the oldest unpaid EMI months due on or before the payment date. Use legacy interest or part payment for other amounts.');
      const invalidMonth = details.emiMonths.find(function (key) { return openMonths.indexOf(key) < 0; });
      if (invalidMonth) throw new Error('EMI month ' + invalidMonth + ' is not unpaid for this loan as of the actual payment date. Refresh the due panel and select open months only.');
    }
    const linkedApplicationId = String(epfReadCell_(targetLoan, 'Application ID') || '').trim();
    const linkedApplication = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === linkedApplicationId; });
    if (linkedApplication && epfNormalize_(epfReadCell_(linkedApplication, 'Member Repayment Mode')) === 'ecsautodebit') throw new Error('ECS / auto-debit is selected for this loan. Do not submit a payment intimation for the scheduled EMI; submit an intimation only if you made a separate payment outside ECS.');
  }
  if(legacyOnly){
    const loans=epfGetMemberLoans_(member.memberId),loan=epfFindOpenMemberLoanByAccount_(loans,member.memberId,details.loanAccountId);
    if(!loan)throw new Error('Select your open loan account.');
    const snap=epfLoanDueSnapshot_(member.memberId,loan,epfParseLoanDate_(details.paymentDate));
    const available=epfReviewLegacyInterest_(member.memberId,loan,epfParseLoanDate_(details.paymentDate),snap);
    if(available==null||amount>available+0.005)throw new Error('The amount exceeds the verified legacy interest, or its opening balance needs reconciliation.');
  }
  const intimations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false);
  const allocations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false);
  if (intimations.sheet && allocations.sheet) {
    epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Intimation ID', 'Member ID', 'Payment Date', 'Total Amount', 'Payment Mode', 'Payment Intent', 'UPI Transaction ID / UTR', 'Payment Proof URL', 'Submitted Date', 'Verification Status', 'Verified By', 'Verification Date', 'Verification Remarks','Possible Match Details','Duplicate Match Acknowledged','Duplicate Match Acknowledged At','Payer Proof Consent','Payer Proof Consent At','Member Note','Upload Reference','Payer Name']);
    epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, ['Allocation ID', 'Intimation ID', 'Member ID', 'Payment Category', 'Payment Intent', 'Loan Account ID', 'Loan Application ID', 'EMI Month', 'EMI Months', 'Loan Allocation Mode', 'Number of Shares', 'Share Contribution', 'Share Fee', 'Principal Amount', 'Interest Amount', 'Component Amount', 'Document Delay Days', 'Accounting Status', 'Accounting Reference', 'Remarks', 'Account Number']);
    if (paymentType === 'Post-Disbursement Document Delay Penalty') {
      const priorAllocation = allocations.records.find(function (row) {
        return String(epfReadCell_(row, 'Loan Application ID')).trim() === loanApplicationId && epfNormalize_(epfReadCell_(row, 'Payment Category')) === epfNormalize_(paymentType);
      });
      if (priorAllocation) {
        const priorIntimation = intimations.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')).trim() === String(epfReadCell_(priorAllocation, 'Intimation ID')).trim(); });
        if (priorIntimation && ['pending', 'verified'].indexOf(epfNormalize_(epfReadCell_(priorIntimation, 'Verification Status'))) >= 0) {
          if (Number(epfReadCell_(priorIntimation, 'Total Amount')) !== amount) throw new Error('A different delay-penalty amount is already awaiting Society review. Contact the Society office.');
          return { success: true, message: 'Your delay-penalty payment is already recorded for Society verification.', recordId: String(epfReadCell_(priorIntimation, 'Intimation ID')) };
        }
      }
    }
    if (payload.proofFile) details.proofUrl = epfSavePaymentProof_(payload.proofFile, member.memberId);
    if (epfNormalize_(details.paymentMode) === 'cash' && !String(details.reference || '').trim()) throw new Error('Enter the Society cash receipt number/reference for a cash payment.');
    if (epfNormalize_(details.paymentMode) !== 'cash' && !String(details.reference || '').trim() && !String(details.proofUrl || '').trim()) throw new Error('Enter the UPI/bank reference or upload a payment receipt so the Society can verify this payment.');
    // Never a second payment under a number that is already taken.
    const id = !options.intimationId ? epfNewId_('PI') : options.correctionOf || !epfPnRows_(options.intimationId).length ? options.intimationId : epfNewId_('PI');
    if (options.uploadReference && options.uploadReference === options.intimationId) options.uploadReference = id;
    epfPayWriteRow_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, {
      'Intimation ID': id, 'Member ID': member.memberId, 'Payment Date': paymentDate,
      'Total Amount': options.totalAmount || amount, 'Payment Mode': details.paymentMode, 'UPI Transaction ID / UTR': details.reference,
      'Payment Proof URL': details.proofUrl, 'Payment Intent':details.paymentIntent, 'Submitted Date': new Date(), 'Verification Status': 'PENDING',
      'Possible Match Details':duplicateCheck.matches.length ? JSON.stringify(duplicateCheck.matches.map(function (match) { return {id:match.id,date:match.date,purpose:match.category,amount:match.amount,mode:match.mode,reference:match.reference,status:match.status,reasons:match.reasons}; })) : '',
      'Duplicate Match Acknowledged':String(payload.duplicateMatchAcknowledged || '').toLowerCase() === 'true' ? 'YES' : 'NO',
      'Duplicate Match Acknowledged At':String(payload.duplicateMatchAcknowledged || '').toLowerCase() === 'true' ? new Date() : '',
      'Payer Proof Consent':String(payload.proofConsent || '').toLowerCase() === 'true' ? 'YES' : 'NO',
      'Payer Proof Consent At':String(payload.proofConsent || '').toLowerCase() === 'true' ? new Date() : '',
      'Member Note':options.memberNote || '', 'Upload Reference':options.uploadReference || '', 'Payer Name':options.payerName || ''
    }, options.correctionOf);
    epfPayWriteRow_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, {
      'Allocation ID': epfNewId_('PA'), 'Intimation ID': id, 'Member ID': member.memberId,
      'Payment Category': paymentType, 'Payment Intent':details.paymentIntent, 'Loan Account ID': details.loanAccountId,
      'Loan Application ID': details.loanApplicationId,
      'EMI Month':details.emiMonth,
      'EMI Months':legacyOnly?'':(details.emiMonths.length?JSON.stringify(details.emiMonths):''),
      'Loan Allocation Mode':details.reviewAllocationMode||'',
      'Number of Shares': details.numberOfShares, 'Share Contribution': paymentType === 'Share Contribution' ? details.shareValueAmount : '',
      'Share Fee': paymentType === 'Share Contribution' ? details.shareFeeAmount : '',
      'Principal Amount': '', 'Interest Amount': '', 'Component Amount': amount, 'Document Delay Days': documentDelayDays, 'Accounting Status': 'PENDING',
      'Remarks': paymentType === 'Post-Disbursement Document Delay Penalty' ? 'Document delay days: ' + documentDelayDays : (options.memberNote || ''),
      'Account Number': options.accountNumber || ''
    }, options.correctionOf);
    const result = { success:true, message:'Your payment intimation was saved for verification.', recordId:id };
    return epfAdmin1AlertAfterSuccess_(result, {
      category:'Payment intimation – ' + paymentType,
      memberId:member.memberId,
      submitted:Object.assign({ paymentType:paymentType }, payload || {}),
      queue:'Payment Verification'
    });
  }
  details.amount = amount;
  if (payload.proofFile) details.proofUrl = epfSavePaymentProof_(payload.proofFile, member.memberId);
  if (epfNormalize_(details.paymentMode) === 'cash' && !String(details.reference || '').trim()) throw new Error('Enter the Society cash receipt number/reference for a cash payment.');
  if (epfNormalize_(details.paymentMode) !== 'cash' && !String(details.reference || '').trim() && !String(details.proofUrl || '').trim()) throw new Error('Enter the UPI/bank reference or upload a payment receipt so the Society can verify this payment.');
  const legacyResult = epfCreateMemberRequest_(member, 'PAYMENT_INTIMATION', details);
  return epfAdmin1AlertAfterSuccess_(legacyResult, {
    category:'Payment intimation – ' + paymentType, memberId:member.memberId,
    submitted:details, queue:'Payment Verification'
  });
}

function epfLoanFeeLinkRecord_(rawToken) {
  const token = String(rawToken || '').trim();
  if (!/^[\w-]{30,100}$/.test(token)) throw new Error('This secure payment link is invalid. Open the latest sanction email or contact the Society.');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
    'Application Status', 'Member ID', 'Loan Type', 'Sanctioned Amount', 'Processing Fee Due', 'Processing Fee Status',
    'Processing Fee Due Date', 'Processing Fee Link Token Hash', 'Processing Fee Link Expires At',
    'Processing Fee Link Intimation ID'
  ]);
  const hash = epfHash_(token);
  const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Processing Fee Link Token Hash') || '').trim() === hash; });
  if (!application) throw new Error('This secure payment link is invalid or has been replaced. Open the latest sanction email or contact the Society.');
  const appId = String(epfReadCell_(application, 'Application ID') || '').trim();
  const memberId = String(epfReadCell_(application, 'Member ID') || '').trim();
  if (epfNormalize_(epfReadCell_(application, 'Application Status')) === 'sanctionedpendingprocessingfee' && epfNormalize_(epfReadCell_(application, 'Processing Fee Status')) === 'pending') {
    epfApplyLoanProcessingFeeCredits_(memberId, appId, 'Verified member credit');
  }
  const refreshedTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
  const current = refreshedTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === appId; }) || application;
  if (epfIsFestivalLoan_(current)) throw new Error('Festival Advance has no processing fee.');
  if (epfNormalize_(epfReadCell_(current, 'Application Status')) === 'processingfeereceived' || epfNormalize_(epfReadCell_(current, 'Processing Fee Status')) === 'received') {
    return { table: refreshedTable, application: current, hash: hash, alreadyReceived: true };
  }
  if (epfNormalize_(epfReadCell_(current, 'Application Status')) !== 'sanctionedpendingprocessingfee' || epfNormalize_(epfReadCell_(current, 'Processing Fee Status')) !== 'pending') throw new Error('This loan is not awaiting a processing-fee payment. Contact the Society if the fee is not reflected correctly.');
  const expiryValue = epfReadCell_(current, 'Processing Fee Link Expires At') || epfReadCell_(current, 'Processing Fee Due Date');
  const expiry = expiryValue instanceof Date ? expiryValue : new Date(expiryValue);
  if (isNaN(expiry.getTime()) || Date.now() > expiry.getTime()) throw new Error('This payment link has expired. Contact the Society to review the payment deadline and issue a current link.');
  const amount = Number(epfReadCell_(current, 'Processing Fee Due')) || 0;
  if (!(amount > 0)) throw new Error('The processing-fee amount is missing from the Society record. Contact the Society before paying.');
  return { table: refreshedTable, application: current, hash: hash, expiry: expiry, amount: amount, alreadyReceived: false };
}

function epfGetLoanFeeIntimationInfo(rawToken) {
  try {
    const link = epfLoanFeeLinkRecord_(rawToken);
    const app = link.application;
    if (link.alreadyReceived) return { success: true, alreadyReceived: true, applicationId: String(epfReadCell_(app, 'Application ID') || ''), message: 'The Society has already recorded the processing fee as received. No further payment is due.' };
    const waiting = epfLoanFeeWaiting_(String(epfReadCell_(app, 'Application ID') || '').trim());
    if (waiting) return { success: true, alreadySubmitted: true, applicationId: String(epfReadCell_(app, 'Application ID') || ''), message: waiting };
    const settings = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true).records;
    const active = function (row) { const status = epfNormalize_(epfReadCell_(row, 'Status')); return !status || status === 'active'; };
    const setting = function (names) {
      const row = settings.find(function (item) { return active(item) && names.some(function (name) { return epfNormalize_(epfReadCell_(item, 'Setting Name')) === epfNormalize_(name); }); });
      return row ? String(epfReadCell_(row, 'Setting Value') || '').trim() : '';
    };
    const deadline = epfLoanProcessingFeeDeadline_(app);
    if (!deadline || Date.now() > deadline.getTime()) throw new Error('The 7-day processing-fee period has ended. Contact the Society office.');
    return {
      success: true, applicationId: String(epfReadCell_(app, 'Application ID') || ''),
      loanType: String(epfReadCell_(app, 'Loan Type') || ''), amount: link.amount,
      deadline: Utilities.formatDate(deadline, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy'),
      today: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'),
      payeeName: setting(['PAYMENT_PAYEE_NAME', 'SOCIETY_UPI_PAYEE_NAME']),
      upiId: setting(['PAYMENT_UPI_ID', 'SOCIETY_UPI_ID', 'UPI_ID', 'SOCIETY UPI ID'])
    };
  } catch (error) { return { success: false, message: error.message || 'Secure payment link could not be checked.' }; }
}

// The link of the sanction letter: which member, application and fee it is for.
// A receipt sent here is read and checked like every other one (MemberPay.js).
function epfLoanFeeLinkPayment_(rawToken) {
  const link = epfLoanFeeLinkRecord_(rawToken), app = link.application;
  if (link.alreadyReceived) return { done: 'The Society has already recorded this fee as received. No further intimation is needed.' };
  const applicationId = String(epfReadCell_(app, 'Application ID') || '').trim(), memberId = String(epfReadCell_(app, 'Member ID') || '').trim();
  const waiting = epfLoanFeeWaiting_(applicationId);
  if (waiting) return { done: waiting };
  if (!epfGetMemberRecord_(memberId)) throw new Error('The applicant member record could not be confirmed. Contact the Society.');
  return { memberId: memberId, applicationId: applicationId, amount: link.amount };
}

// The latest processing fee payment of this application, when it is still open.
function epfLoanFeeWaiting_(applicationId) {
  const existing = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.slice().reverse().find(function (row) {
    return String(epfReadCell_(row, 'Loan Application ID')).trim() === applicationId && epfNormalize_(epfReadCell_(row, 'Payment Category')) === 'loanprocessingfee';
  });
  if (!existing) return '';
  const pi = String(epfReadCell_(existing, 'Intimation ID')).trim();
  const intimation = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')).trim() === pi; });
  const status = epfNormalize_(intimation && epfReadCell_(intimation, 'Verification Status'));
  if (status === 'pending') return 'A processing-fee intimation is already awaiting Society verification. Do not submit or pay again.';
  if (status === 'correctionrequested') return 'The Society office asked you to correct payment ' + pi + '. Open the link in that email, or log in to the portal, and use “Edit and send again”.';
  return '';
}

function epfReadLoanFeeReceiptByLink(rawToken, file) {
  try {
    const x = epfLoanFeeLinkPayment_(rawToken);
    if (x.done) return { success: false, message: x.done };
    const r = epfPayRefuseAmount_(epfPayStoreReceipt_(x.memberId, Object.assign({}, file, { expected: x.amount }), 'FEE LINK'), x.amount);
    if (!r.success) return { success: false, message: r.message };
    if (r.reason === 'AMOUNT') return { success: false, message: 'The receipt shows ' + epfPayRupees_(r.read.amount) + ', but the processing fee is ' + epfPayRupees_(x.amount) + '. Upload the correct receipt.' };
    if (r.refused && r.reason !== 'UNCLEAR') return { success: false, message: r.title + '. ' + r.text };
    if (r.referenceUsed) return { success: false, message: 'This payment is already with the Society as ' + r.referenceUsed.pi + ' (same bank reference). You do not need to send it again.' };
    return { success: true, pi: r.pi, read: { amount: r.read.amount || '', date: r.read.date, reference: r.read.reference, mode: r.read.mode },
      checks: r.checks, similar: epfPayPublicSimilar_(r.similar), payer: r.payer, payerName: r.payer === 'OTHER' ? r.payerName : '' };
  } catch (error) { return { success: false, message: error && error.message || 'The receipt could not be read.' }; }
}

function epfSubmitLoanFeeIntimationByLink(rawToken, payload) {
  try {
    const x = epfLoanFeeLinkPayment_(rawToken), data = payload || {};
    if (x.done) return { success: true, message: x.done };
    const pi = String(data.pi || '').trim() || epfPayTypedDraft_(x.memberId, epfLimit_(data.proofUrl, 500, 'Payment proof link'));
    const result = epfPaySubmit_({ memberId: x.memberId }, {
      pi: pi, amount: x.amount, paymentDate: data.paymentDate, paymentMode: data.paymentMode, reference: data.reference,
      consent: data.consent, payerConfirmed: data.payerConfirmed, separatePayment: data.separatePayment,
      primary: { purpose: 'FEE', amount: x.amount, applicationId: x.applicationId }
    }, 'FEE');
    if (!result.success) return { success: false, message: result.message, similar: epfPayPublicSimilar_(result.similar) };
    const fresh = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Processing Fee Link Intimation ID']);
    const app = fresh.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === x.applicationId; });
    if (app) epfSetRecordFields_(fresh, app, { 'Processing Fee Link Intimation ID': result.pi });
    return { success: true, recordId: result.pi, message: 'Payment ' + result.pi + ' is sent for Society verification. ' + (result.accepted ? 'It matches the bank and is accepted.' : 'You will receive the receipt by email after the Society verifies the payment.') };
  } catch (error) { return { success: false, message: error && error.message || 'Payment intimation could not be submitted.' }; }
}

function epfTransactionDetails_(record) {
  try { return JSON.parse(String(epfReadCell_(record, 'Request Details') || '{}')); }
  catch (error) { return {}; }
}

function epfReceiptFromIntimation_(intimationId, memberId, details, verifiedBy) {
  epfEnsureColumns_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number', 'Transaction Date', 'Member ID', 'Account Head', 'Particulars', 'Amount', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks']);
  const table = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
  const marker = 'Intimation ID: ' + intimationId;
  const existing = table.records.filter(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
  const category = String(details.paymentType || 'Member Payment');
  const common = {
    'Transaction Date': details.paymentDate ? new Date(details.paymentDate) : new Date(),
    'Member ID': memberId, 'Payment Mode': details.paymentMode || '',
    'Bank/UPI Reference': details.reference || '', 'Verification Status': 'VERIFIED',
    'Verified By': verifiedBy
  };
  const receiptNumbers = [];
  if (Number(details.creditAmount) > 0 && Number(details.appliedAmount) <= 0) {
    const creditReceipt = epfAppendPaymentCreditReceipt_(table, existing, marker, common, category, memberId, intimationId, Number(details.creditAmount), details.proofUrl);
    receiptNumbers.push(creditReceipt);
  } else if (category === 'Share Contribution' && Number(details.numberOfShares) > 0) {
    const shares = Number(details.numberOfShares);
    const shareValue = Number(details.shareValueAmount) || shares * 100;
    const shareFee = epfPaidShareFee_(details);
    if (Number(details.creditAmount) > 0 && Math.abs(Number(details.appliedAmount) - shareValue - shareFee) > 0.01) throw new Error('A share purchase can be partially allocated only in complete share and share-fee units. Reconcile the payment category or apply the full share amount.');
    const oldShare = existing.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Account Head')) === 'sharecontribution'; });
    const oldFee = existing.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Account Head')) === 'sharefee'; });
    const shareReceipt = oldShare ? String(epfReadCell_(oldShare, 'Receipt Number')) : epfNewId_('RCP');
    if (!oldShare) epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, Object.assign({}, common, {
      'Receipt Number': shareReceipt, 'Account Head': 'Share Contribution',
      'Particulars': 'Share purchase – ' + shares + ' shares', 'Amount': shareValue,
      'Remarks': marker + ' | Share contribution' + (details.proofUrl ? ' | Proof: ' + details.proofUrl : '')
    }));
    const feeReceipt = oldFee ? String(epfReadCell_(oldFee, 'Receipt Number')) : epfNewId_('RCP');
    if (!oldFee && shareFee > 0) epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, Object.assign({}, common, {
      'Receipt Number': feeReceipt, 'Account Head': 'Share Fee',
      'Particulars': 'Share fee (5%) – ' + shares + ' shares', 'Amount': shareFee,
      'Remarks': marker + ' | Share fee' + (details.proofUrl ? ' | Proof: ' + details.proofUrl : '')
    }));
    receiptNumbers.push(shareReceipt);
    if (oldFee || shareFee > 0) receiptNumbers.push(feeReceipt);
  } else if (epfIsLoanRepaymentPaymentType_(category) && details.paymentBreakdown) {
    const breakdown = details.paymentBreakdown;
    const components = [
      { head: 'Interest on Loan', amount: Number(breakdown.interestPaid) || 0 },
      { head: 'Loan Principal', amount: Number(breakdown.principalPaid) || 0 },
      { head: 'Late Payment Penalty', amount: Number(breakdown.penaltyPaid) || 0 }
    ];
    components.forEach(function (component) {
      if (component.amount <= 0) return;
      const oldReceipt = existing.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Account Head')) === epfNormalize_(component.head); });
      const componentReceipt = oldReceipt ? String(epfReadCell_(oldReceipt, 'Receipt Number')) : epfNewId_('RCP');
      if (!oldReceipt) epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, Object.assign({}, common, {
        'Receipt Number': componentReceipt, 'Account Head': component.head,
        'Particulars': category + ' – ' + component.head + (details.loanAccountId ? ' – ' + details.loanAccountId : '') +
          (component.head === 'Interest on Loan' && Number(breakdown.extraInterest) > 0 ? ' (incl. ₹' + Number(breakdown.extraInterest).toLocaleString('en-IN') + ' legacy interest balance ' + epfExtraInterestPeriodText_(details.reviewExtraInterestFrom, details.reviewExtraInterestTo) + ')' : ''),
        'Amount': component.amount,
        'Remarks': marker + ' | ' + component.head + (details.proofUrl ? ' | Proof: ' + details.proofUrl : '')
      }));
      receiptNumbers.push(componentReceipt);
    });
    if (Number(details.creditAmount) > 0) receiptNumbers.push(epfAppendPaymentCreditReceipt_(table, existing, marker, common, category, memberId, intimationId, Number(details.creditAmount), details.proofUrl));
    if (!receiptNumbers.length) throw new Error('The payment could not be allocated to interest, principal, or penalty. Reconcile the loan balance first.');
  } else if (Number(details.creditAmount) > 0) {
    const applied = Math.max(0, Number(details.appliedAmount) || 0);
    if (applied > 0) {
      const oldApplied = existing.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Account Head')) === epfNormalize_(category); });
      const appliedReceipt = oldApplied ? String(epfReadCell_(oldApplied, 'Receipt Number')) : epfNewId_('RCP');
      if (!oldApplied) epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, Object.assign({}, common, {
        'Receipt Number': appliedReceipt, 'Account Head': category,
        'Particulars': category + (details.loanApplicationId ? ' – ' + details.loanApplicationId : '') + ' — applied to current due',
        'Amount': applied, 'Remarks': marker + ' | Applied to current due' + (details.proofUrl ? ' | Proof: ' + details.proofUrl : '')
      }));
      receiptNumbers.push(appliedReceipt);
    }
    receiptNumbers.push(epfAppendPaymentCreditReceipt_(table, existing, marker, common, category, memberId, intimationId, Number(details.creditAmount), details.proofUrl));
  } else {
    if (existing.length) return String(epfReadCell_(existing[0], 'Receipt Number') || '');
    const receiptNumber = epfNewId_('RCP');
    epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, Object.assign({}, common, {
      'Receipt Number': receiptNumber, 'Account Head': category,
      'Particulars': category + (details.loanAccountId ? ' – ' + details.loanAccountId : ''),
      'Amount': Number(details.amount) || 0,
      'Remarks': marker + (details.proofUrl ? ' | Proof: ' + details.proofUrl : '')
    }));
    receiptNumbers.push(receiptNumber);
  }
  if (category === 'Share Contribution' && Number(details.numberOfShares) > 0) {
    if (Number(details.appliedAmount) <= 0) return receiptNumbers.join(', ');
    epfEnsureShareTransaction_(intimationId, memberId, details, receiptNumbers[0], verifiedBy);
  }
  return receiptNumbers.join(', ');
}

function epfAppendPaymentCreditReceipt_(table, existing, marker, common, category, memberId, intimationId, amount, proofUrl) {
  const head = 'Member Payment Credit: ' + category;
  const oldCredit = existing.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Account Head')) === epfNormalize_(head); });
  if (oldCredit) return String(epfReadCell_(oldCredit, 'Receipt Number') || '');
  const receiptNumber = epfNewId_('RCP');
  epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, Object.assign({}, common, {
    'Receipt Number': receiptNumber, 'Account Head': head,
    'Particulars': 'Unapplied member payment credit — ' + category,
    'Amount': Number(amount) || 0,
    'Remarks': marker + ' | Advance credit for ' + category + (proofUrl ? ' | Proof: ' + proofUrl : '')
  }));
  return receiptNumber;
}

// Share fee received with the shares; 0 means the member paid the shares only
// (the fee is kept as due), blank means the usual ₹5 a share.
function epfPaidShareFee_(details) {
  const fee = details && details.shareFeeAmount;
  if (fee === 0) return 0;
  return Number(fee) || (Number(details && details.numberOfShares) || 0) * 5;
}

function epfEnsureShareTransaction_(intimationId, memberId, details, receiptNumber, verifiedBy) {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Verified By', 'Verification Status', 'Remarks']);
  const marker = 'Payment intimation: ' + intimationId;
  if (table.records.some(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; })) return;
  epfAppendRecord_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, {
    'Transaction ID': epfNewId_('SHR'), 'Member ID': memberId,
    'Transaction Date': details.paymentDate ? new Date(details.paymentDate) : new Date(),
    'Transaction Type': 'Purchase', 'Number of Shares': Number(details.numberOfShares),
    'Share Value': 100, 'Total Amount': Number(details.shareValueAmount) || Number(details.numberOfShares) * 100,
    'Receipt Number': receiptNumber, 'Verified By': verifiedBy, 'Verification Status':'VERIFIED',
    'Remarks': marker + ' | Share fee: ₹' + epfPaidShareFee_(details) + (epfPaidShareFee_(details) > 0 ? '' : ' (not paid, kept as due)')
  });
}

// pi: the member's payment number, for its private link (PaymentLink.js).
function epfSendPaymentConfirmationEmail_(memberId, receiptNumber, details, previewOnly, pi) {
  const started = Date.now();
  try { return epfSendPaymentConfirmationEmailUntimed_(memberId, receiptNumber, details, previewOnly, pi); }
  finally { if (!previewOnly) epfProfileAdd_('email', '', Date.now() - started); }
}

function epfSendPaymentConfirmationEmailUntimed_(memberId, receiptNumber, details, previewOnly, pi) {
  const member = epfGetMemberRecord_(memberId);
  const email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
  if (!email || email.indexOf('@') < 1) return { sent: false, message: previewOnly?'No valid member email is on file.':'The payment was recorded, but no valid member email is on file.' };
  const lines = [
    'Your payment intimation has been verified by the Society.',
    '', 'Receipt number: ' + (receiptNumber || 'Recorded in the Receipts register'),
    'Payment type: ' + (details.paymentType || 'Member Payment'),
    'Total received: ₹' + (Number(details.totalReceivedAmount) || Number(details.amount) || 0),
    'Payment date: ' + (details.paymentDate || ''),
    'Payment mode: ' + (details.paymentMode || ''),
    'Reference: ' + (details.reference || 'Not provided')
  ];
  if (Number(details.creditAmount) > 0) lines.push('Amount carried as credit under ' + (details.paymentType || 'the same payment category') + ': ₹' + Number(details.creditAmount).toLocaleString('en-IN') + '. It is recorded separately as a member credit and can be adjusted only against a later verified transaction under the same head.');
  if (Number(details.priorCreditUsed) > 0) lines.push('Previously verified credit applied under this same head: ₹' + Number(details.priorCreditUsed).toLocaleString('en-IN'));
  if (Number(details.appliedAmount) > 0 && Number(details.appliedAmount) < Number(details.totalReceivedAmount)) lines.push('Amount applied to the current category item: ₹' + Number(details.appliedAmount).toLocaleString('en-IN'));
  if (details.categoryChangeReason) lines.push('Administrator category change: ' + (details.originalPaymentType || '') + ' → ' + (details.paymentType || '') + '. Reason recorded: ' + details.categoryChangeReason);
  if (details.paymentType === 'Share Contribution' && Number(details.numberOfShares) > 0) {
    lines.push('Shares purchased: ' + Number(details.numberOfShares));
    lines.push('Share value: ₹' + (Number(details.shareValueAmount) || Number(details.numberOfShares) * 100));
    lines.push('Share fee (5%): ' + (epfPaidShareFee_(details) > 0 ? '₹' + epfPaidShareFee_(details) : 'not paid; ₹' + Number(details.numberOfShares) * 5 + ' is kept as due'));
  }
  if (details.paymentType === 'Post-Disbursement Document Delay Penalty') {
    lines.push('Loan application: ' + (details.loanApplicationId || ''));
    lines.push('Delayed document days: ' + (Number(details.documentDelayDays) || 0));
    lines.push('Delay charge: ₹100 per delayed day.');
    lines.push('The Society will separately verify the late-document payment and uploaded documents.');
  }
  if(details.splitAllocations){
    lines.push('','Accepted allocations');
    details.splitAllocations.forEach(function(l){
      const d=l.details,b=d.previewBreakdown;
      lines.push(d.paymentType+' · '+(d.loanAccountId||d.loanApplicationId||'')+' · ₹'+l.amount);
      if(b)lines.push('  Legacy interest ₹'+(b.legacyInterest||0)+' · other interest ₹'+Math.max(0,Math.round((b.interest-(b.legacyInterest||0))*100)/100)+' · penalty ₹'+b.penalty+' · principal ₹'+b.principal);
      if(d.numberOfShares)lines.push('  Share value ₹'+d.shareValueAmount+' · share fee ₹'+d.shareFeeAmount);
      if(d.shareNote)lines.push('  '+d.shareNote);
    });
  }
  if(details.adminReview){
    const r=details.adminReview;
    lines.push('','Member submitted: '+epfPaymentReviewDescription_(r.original),
      'Administrator accepted: '+epfPaymentReviewDescription_(r.accepted),'Reason for correction: '+r.reason);
  }
  if (details.paymentBreakdown) {
    const breakdown = details.paymentBreakdown;
    lines.push('Interest allocated: ₹' + breakdown.interestPaid);
    lines.push('Principal allocated: ₹' + breakdown.principalPaid);
    lines.push('Late penalty added: ₹' + breakdown.penaltyAdded);
    lines.push('Late penalty collected: ₹' + breakdown.penaltyPaid);
    lines.push('Outstanding principal: ₹' + breakdown.outstandingPrincipal);
    lines.push('Outstanding interest: ₹' + breakdown.outstandingInterest);
    lines.push('Outstanding penalty: ₹' + breakdown.outstandingPenalty);
    if (breakdown.loanClosed) lines.push('Foreclosure completed. Loan account ' + details.loanAccountId + ' was marked CLOSED on ' + (breakdown.loanClosureDate || details.paymentDate) + '.');
    if (breakdown.loanType === 'Festival Advance') {
      lines.push('Festival Advance repayment is a one-time amount of ₹24,000 due on day 45 after disbursement, with payment accepted through day 48. Any additional late charge is subject to the sanctioned terms and the Society’s registered Bye-laws.');
    } else lines.push('Monthly payment is due by the 5th.');
  }
  if (!previewOnly) epfSafeCall_(function () { return epfPayBalanceLines_(memberId, details); }, []).forEach(function (line) { lines.push(line); });
  const link = previewOnly ? null : epfPaymentLinkFor_(pi, memberId, email);
  epfPaymentLinkLines_(link).forEach(function (line) { lines.push(line); });
  lines.push('', 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited');
  const subject='EPF Society payment receipt – ' + (receiptNumber || memberId);
  if(previewOnly)return {to:email,subject:subject,body:lines.join('\n')};
  try {
    epfSendSocietyEmail_({ to: email, subject: subject, body: lines.join('\n'), actionLink: link });
    return { sent: true, message: '' };
  } catch (error) {
    return { sent: false, message: 'The payment was recorded, but receipt email could not be sent: ' + (error.message || 'email service error') };
  }
}

function epfParseLoanDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const text = String(value || '').trim();
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  const date = new Date(text);
  return isNaN(date.getTime()) ? null : new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function epfAddLoanDays_(dateValue, days) {
  const date = epfParseLoanDate_(dateValue);
  if (!date) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + Number(days || 0));
}

function epfLoanPolicySpellCap_(application) {
  const approved = String(epfReadCell_(application, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
  return approved ? 800000 : EPF_REGULAR_DISBURSEMENT_CAP_;
}

function epfAdminApproveSpecialLoanException(token, applicationId, approvedAmountInput, approvalRemarks) {
  try {
    const admin = epfRequireAdmin_(token), id = epfRequired_(applicationId, 'Application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Member ID','Loan Type','Requested Loan Amount','Application Status','Existing Loan Outstanding at Application','Special Loan Requested','Special Loan Justification','Special Loan Status','Special Loan Requested Amount','Special Loan Approved Amount','Special Loan Per Spell Cap','Special Loan Approval Remarks','Special Loan Approved By','Special Loan Approved At','Special Approvals Needed','Special First Approved By','Special First Approved At','Special First Approved Amount','Special First Approval Remarks']);
    const matches = table.records.filter(function (row) { return String(epfReadCell_(row, 'Application ID') || '').trim() === id; });
    if (matches.length !== 1) throw new Error(matches.length ? 'Duplicate application IDs require Society reconciliation.' : 'Loan application was not found.');
    const row = matches[0];
    if (String(epfReadCell_(row, 'Special Loan Requested') || '').toLowerCase() !== 'yes') throw new Error('The member did not request a Special Loan exception.');
    if (String(epfReadCell_(row, 'Special Loan Justification') || '').trim().length < 10) throw new Error('The member’s Special Loan justification is missing or too short. Ask the member to submit a reason before approval.');
    if (epfIsFestivalLoan_(row)) throw new Error('Festival Advance is excluded from Special Loan exceptions.');
    const specialStatus = String(epfReadCell_(row, 'Special Loan Status') || '').toUpperCase();
    if (['APPROVED','DECLINED'].indexOf(specialStatus) >= 0) throw new Error('A Special Loan decision is already recorded. Do not replace it here.');
    const status = epfNormalize_(epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status')));
    if (['pendingsocietyscrutiny','verified','processing'].indexOf(status) < 0) throw new Error('Special Loan exceptions can be decided during Society review or sanction processing, before sanction terms are saved.');
    const requested = Number(epfReadCell_(row, 'Requested Loan Amount')) || Number(epfReadCell_(row, 'Loan Requested')) || 0, amount = Number(approvedAmountInput);
    const reason = epfLimit_(epfRequired_(approvalRemarks, 'Special Loan approval reason'), 1200, 'Special Loan approval reason');
    if (reason.trim().length < 10) throw new Error('Record at least 10 characters explaining the exceptional approval.');
    if (!Number.isInteger(amount) || amount <= 0 || amount > requested || amount > 1500000) throw new Error('The approved exception amount must be a positive whole-rupee amount within the member request and ₹15,00,000 limit.');
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const eligibility = epfCalculateLoanEligibility_(memberId, Number(epfReadCell_(row, 'Basic Salary at Application')) || undefined, id);
    const requestType = epfDetermineLoanRequestType_(memberId, eligibility).type;
    const exposure = requestType === 'Rebond / Refinance' ? amount : (Number(eligibility.existingRegularOutstanding) || 0) + amount;
    if (exposure > 1500000) throw new Error('The approved consolidated exposure, including existing regular-loan outstanding, cannot exceed ₹15,00,000.');
    // The share limit is never relaxed: a member may ask for more, but approval waits for the shares.
    const outstanding = Number(eligibility.existingRegularOutstanding) || 0, sameLoan = eligibility.existingSameTypePrincipal == null ? outstanding : Number(eligibility.existingSameTypePrincipal) || 0;
    const shareRoom = Math.floor(Math.max(0, (Number(eligibility.shareLimit) || 0) - (requestType === 'Rebond / Refinance' ? Math.max(0, outstanding - sameLoan) : outstanding)));
    if (amount > shareRoom) throw new Error('The member’s shares support up to ₹' + shareRoom.toLocaleString('en-IN') + '. Approve up to that amount, or wait until the member has added ₹' + (Math.ceil((amount - shareRoom) / 2500) * 500).toLocaleString('en-IN') + ' more share capital. The share limit cannot be relaxed.');
    // Owner, 23-12-2026: a special provision request needs two different administrators;
    // the Audit Cell may give the second approval (epfAdminAuditDecideSpecial).
    let approvedBy = epfAuditWho_(admin), approvalReason = reason;
    if (Number(epfReadCell_(row, 'Special Approvals Needed')) >= 2) {
      const firstBy = String(epfReadCell_(row, 'Special First Approved By') || '').trim(), firstAmount = Number(epfReadCell_(row, 'Special First Approved Amount')) || 0;
      if (!firstBy) {
        epfSetRecordFields_(table, row, {'Special First Approved By':admin.userId,'Special First Approved At':new Date(),'Special First Approved Amount':amount,'Special First Approval Remarks':reason});
        return {success:true,message:'First approval recorded, up to ₹' + amount.toLocaleString('en-IN') + '. The request is not approved yet: a different administrator or the Audit Cell must also approve it.'};
      }
      if (epfNormalize_(firstBy) === epfNormalize_(admin.userId)) throw new Error('You have already given the first approval. A different administrator must give the second.');
      if (amount > firstAmount) throw new Error('The first administrator approved up to ₹' + firstAmount.toLocaleString('en-IN') + '. Approve that amount or less, or decline the request.');
      approvedBy = firstBy + ', ' + epfAuditWho_(admin);
      approvalReason = String(epfReadCell_(row, 'Special First Approval Remarks') || '') + ' / ' + reason;
    }
    epfSetRecordFields_(table, row, {'Special Loan Status':'APPROVED','Special Loan Approved Amount':amount,'Special Loan Per Spell Cap':800000,'Special Loan Approval Remarks':approvalReason,'Special Loan Approved By':approvedBy,'Special Loan Approved At':new Date()});
    return {success:true,message:'Special Loan exception recorded. Approval ceiling ₹' + amount.toLocaleString('en-IN') + '; maximum per disbursement spell ₹8,00,000. Standard identity, consent, processing-fee, fund-balance and document checks still apply.'};
  } catch (error) { return {success:false,message:error.message || 'Special Loan exception could not be recorded.'}; }
}

function epfAdminDeclineSpecialLoanException(token, applicationId, decisionRemarks) {
  try {
    const admin = epfRequireAdmin_(token), id = epfRequired_(applicationId, 'Application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Member ID','Loan Type','Application Status','Special Loan Requested','Special Loan Status','Special Loan Approved Amount','Special Loan Per Spell Cap','Special Loan Approval Remarks','Special Loan Approved By','Special Loan Approved At']);
    const matches = table.records.filter(function (row) { return String(epfReadCell_(row, 'Application ID') || '').trim() === id; });
    if (matches.length !== 1) throw new Error(matches.length ? 'Duplicate application IDs require Society reconciliation.' : 'Loan application was not found.');
    const row = matches[0];
    if (String(epfReadCell_(row, 'Special Loan Requested') || '').toLowerCase() !== 'yes') throw new Error('The member did not request a Special Loan exception.');
    if (['APPROVED','DECLINED'].indexOf(String(epfReadCell_(row, 'Special Loan Status') || '').toUpperCase()) >= 0) throw new Error('A Special Loan decision is already recorded.');
    if (epfIsFestivalLoan_(row)) throw new Error('Festival Advance is excluded from Special Loan exceptions.');
    const status = epfNormalize_(epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status')));
    if (['pendingsocietyscrutiny','verified','processing'].indexOf(status) < 0) throw new Error('Special Loan decisions can be recorded during Society review or sanction processing, before sanction terms are saved.');
    const reason = epfLimit_(epfRequired_(decisionRemarks, 'Decision reason'), 1200, 'Decision reason');
    if (reason.trim().length < 10) throw new Error('Record at least 10 characters explaining the decision.');
    epfSetRecordFields_(table, row, {'Special Loan Status':'DECLINED','Special Loan Approved Amount':0,'Special Loan Per Spell Cap':EPF_REGULAR_DISBURSEMENT_CAP_,'Special Loan Approval Remarks':reason,'Special Loan Approved By':epfAuditWho_(admin),'Special Loan Approved At':new Date()});
    return {success:true,message:'Special Loan exception declined and recorded with the administrator’s reason. The application may proceed under ordinary limits if it meets normal eligibility.'};
  } catch (error) { return {success:false,message:error.message || 'Special Loan decision could not be recorded.'}; }
}

function epfAdminDecideLoanEligibilityRelaxation(token, applicationId, decisionInput, decisionRemarks) {
  try {
    const admin = epfRequireAdmin_(token), id = epfRequired_(applicationId, 'Application ID');
    const decision = String(decisionInput || '').trim().toUpperCase();
    if (['APPROVED','DECLINED'].indexOf(decision) < 0) throw new Error('Choose Approve or Decline.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
      'Application ID','Member ID','Loan Type','Application Status','Loan Account ID',
      'Eligibility Relaxation Requested','Eligibility Relaxation Categories','Eligibility Relaxation Reason','Eligibility Relaxation Status',
      'Eligibility Relaxation Decision Remarks','Eligibility Relaxation Decided By','Eligibility Relaxation Decided At','Eligibility Relaxation Decision History'
    ]);
    const matches = table.records.filter(function (row) { return String(epfReadCell_(row, 'Application ID') || '').trim() === id; });
    if (matches.length !== 1) throw new Error(matches.length ? 'Duplicate application IDs require Society reconciliation.' : 'Loan application was not found.');
    const row = matches[0];
    if (!/^(yes|true|1)$/i.test(String(epfReadCell_(row, 'Eligibility Relaxation Requested') || '').trim())) throw new Error('This member did not submit an eligibility-relaxation request.');
    if (String(epfReadCell_(row, 'Eligibility Relaxation Status') || '').trim().toUpperCase() !== 'PENDING_ADMIN_REVIEW') throw new Error('This relaxation request already has a decision or is not awaiting review.');
    if (epfIsFestivalLoan_(row)) throw new Error('Eligibility relaxations do not apply to Festival Advance.');
    if (epfReadCell_(row, 'Loan Account ID')) throw new Error('A loan account already exists for this application. The relaxation request cannot be changed after account creation.');
    const status = epfNormalize_(epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status')));
    if (['pendingsocietyscrutiny','verified'].indexOf(status) < 0) throw new Error('Review the request after member, nominee and surety consents are complete and the application reaches Society scrutiny.');
    const categoryMap = {SOCIETY_TENURE:'Society membership tenure',EPFO_TENURE:'EPFO service tenure',RETIREMENT_LIMIT:'retirement / repayment-end rule',REGULAR_ACCOUNT_LIMIT:'maximum regular-loan account count'};
    const categories = String(epfReadCell_(row, 'Eligibility Relaxation Categories') || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).filter(Boolean);
    if (!categories.length || categories.some(function (category) { return !categoryMap[category]; })) throw new Error('The application has a missing or unsupported relaxation category. Correct the application before review.');
    if (categories.indexOf('SOCIETY_TENURE') >= 0 && categories.indexOf('EPFO_TENURE') >= 0) throw new Error('Only one of Society membership tenure and EPFO service tenure may be relaxed for one application.');
    const memberReason = String(epfReadCell_(row, 'Eligibility Relaxation Reason') || '').trim();
    if (memberReason.length < 10) throw new Error('The member’s written reason is missing or too short. Ask the member to submit a reason before deciding.');
    if (decision === 'APPROVED') {
      const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
      const eligibility = epfCalculateLoanEligibility_(memberId, Number(epfReadCell_(row, 'Basic Salary at Application')) || undefined, id);
      const failed = [];
      if (categories.indexOf('SOCIETY_TENURE') >= 0 && !(Number(eligibility.societyServiceMonths) < 12)) failed.push('Society membership tenure is no longer below the minimum rule.');
      if (categories.indexOf('EPFO_TENURE') >= 0 && !(Number(eligibility.epfoServiceMonths) < 24)) failed.push('EPFO service tenure is no longer below the minimum rule.');
      if (categories.indexOf('REGULAR_ACCOUNT_LIMIT') >= 0 && Number(eligibility.openLoanCount) < 3) failed.push('The three-account limit is no longer preventing the application.');
      if (categories.indexOf('RETIREMENT_LIMIT') >= 0 && (eligibility.monthsToRetirement == null || (Number(eligibility.monthsToRetirement) >= 84 && Number(eligibility.retirementLimit) >= Number(eligibility.shareLimit)))) failed.push('The current retirement rule is no longer reducing the allowed term or eligibility.');
      if (failed.length) throw new Error(failed.join(' ') + ' Refresh and review the current application instead.');
    }
    const reason = epfLimit_(epfRequired_(decisionRemarks, 'Administrator decision reason'), 1200, 'Administrator decision reason');
    if (reason.trim().length < 10) throw new Error('Record at least 10 characters explaining the Society decision.');
    const priorHistory = String(epfReadCell_(row, 'Eligibility Relaxation Decision History') || '').trim();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm:ss');
    const categoriesLabel = categories.map(function (category) { return categoryMap[category]; }).join(', ');
    const history = (priorHistory ? priorHistory + '\n' : '') + timestamp + ' | ' + decision + ' by ' + admin.userId + ' | ' + categoriesLabel + ' | ' + reason;
    epfSetRecordFields_(table, row, {
      'Eligibility Relaxation Status':decision,
      'Eligibility Relaxation Decision Remarks':reason,
      'Eligibility Relaxation Decided By':admin.userId,
      'Eligibility Relaxation Decided At':new Date(),
      'Eligibility Relaxation Decision History':history
    });
    return {success:true,message:decision === 'APPROVED' ? 'Eligibility-relaxation approval is recorded with the administrator’s reason. Share-based eligibility, salary ceiling, Society maximum and existing-balance checks remain in force.' : 'Eligibility-relaxation request declined with the administrator’s reason. The application remains subject to ordinary rules.'};
  } catch (error) { return {success:false,message:error.message || 'The eligibility-relaxation decision could not be recorded.'}; }
}

function epfLoanDisbursementState_(applicationId) {
  const id = String(applicationId || '').trim();
  const applications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records;
  const application = applications.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id; });
  if (!application) throw new Error('Loan application was not found.');
  const festival = epfIsFestivalLoan_(application);
  const sanctioned = festival ? 23456 : (Number(epfReadCell_(application, 'Sanctioned Amount')) || 0);
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const loan = loans.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id; }) || null;
  const disbursed = loan ? (Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || 0) : 0;
  const cashSanction = epfLoanCashSanction_(application);
  const remaining = Math.max(0, cashSanction - disbursed);
  const firstDate = loan ? epfParseLoanDate_(epfReadCell_(loan, 'First Disbursement Date') || epfReadCell_(loan, 'Disbursement Date')) : null;
  const eligibleDate = (!festival && firstDate) ? epfAddLoanDays_(firstDate, EPF_SECOND_SPELL_WAIT_DAYS_) : null;
  const spell = loan ? (Number(epfReadCell_(loan, 'Disbursement Spell')) || (disbursed > 0 ? 1 : 0)) : 0;
  const spellCap = epfLoanPolicySpellCap_(application);
  const secondSpellBlocked = !!loan && !festival && remaining > spellCap;
  return {
    application: application,
    loan: loan,
    festival: festival,
    sanctioned: sanctioned,
    cashSanction: epfLoanCashSanction_(application),
    consolidatedAmount: Number(epfReadCell_(application, 'Consolidated Loan Amount')) || sanctioned,
    disbursed: disbursed,
    remaining: remaining,
    firstDate: firstDate,
    eligibleDate: eligibleDate,
    spell: spell,
    secondSpell: !!loan && !festival && remaining > 0,
    secondSpellBlocked: secondSpellBlocked,
    spellCap:spellCap,
    secondSpellBlockReason: secondSpellBlocked ? 'The remaining sanctioned amount exceeds this application’s approved per-spell limit. A fresh application is required for any further amount.' : ''
  };
}

function epfLoanProcessingFeeDeadline_(application) {
  const applicationId = String(epfReadCell_(application, 'Application ID') || '').trim();
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Processing Fee Due Date']);
  const current = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === applicationId; });
  let deadline = epfParseLoanDate_(current && epfReadCell_(current, 'Processing Fee Due Date'));
  if (!deadline) {
    const dispatches = epfReadTable_('Sanction Dispatch Register', false).records;
    const dispatch = dispatches.slice().reverse().find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === applicationId && epfNormalize_(epfReadCell_(row, 'Dispatch Status')) === 'sent';
    });
    const sentAt = epfParseLoanDate_(dispatch && epfReadCell_(dispatch, 'Dispatch Date and Time'));
    if (sentAt) {
      deadline = new Date(sentAt.getFullYear(), sentAt.getMonth(), sentAt.getDate() + 7, 23, 59, 59, 999);
      if (current) epfSetRecordFields_(table, current, { 'Processing Fee Due Date': deadline });
    }
  } else {
    deadline.setHours(23, 59, 59, 999);
  }
  return deadline;
}

// Read-only balance view for the member application, payment form and sanction
// page. A member-level Tally closing snapshot can be assigned to a loan only
// when there is exactly one open regular-loan account. Verified movements
// after that snapshot are then applied once; ambiguous snapshots are flagged.
// The latest balance date can move after a receipt. It must not erase unpaid
// instalments from earlier months. Only the original opening cutoff excludes
// historical instalments from the schedule.
function epfLoanEmiScheduleBaseline_(loan) {
  const opening=epfParseLoanDate_(epfReadCell_(loan,'Opening Balance Date'));
  if(opening)return new Date(opening.getFullYear(),opening.getMonth(),opening.getDate()-1);
  const closing=epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date'));
  if(closing&&closing.getFullYear()===2026&&closing.getMonth()===8&&closing.getDate()===30)return closing;
  return null;
}

// Read the allocation actually recorded on a verified receipt. Older receipts
// may have only EMI Months / EMI Month; never infer months from the receipt date.
// emi: the loan's EMI, or a function giving the EMI of a month (EmiRevision.js).
function epfVerifiedEmiMonthAllocations_(row, emi, total, penalty) {
  const text=String(epfReadCell_(row,'EMI Month Allocation Details')||'').trim();
  if(text) {
    try {
      const parsed=JSON.parse(text), result={};
      if(parsed && typeof parsed==='object' && !Array.isArray(parsed)) {
        Object.keys(parsed).forEach(function(key) {
          const amount=Number(parsed[key]);
          if(/^\d{4}-\d{2}$/.test(key) && Number.isFinite(amount) && amount>0) result[key]=amount;
        });
        if(Object.keys(result).length) return result;
      }
    } catch(ignoreInvalidJson) {}
  }
  const months=epfLoanEmiMonthKeys_({ 'EMI Months':epfReadCell_(row,'EMI Months'), emiMonth:epfReadCell_(row,'EMI Month') });
  const emiOf=typeof emi==='function'?emi:function(){return emi;};
  if(!months.length || !months.some(function(m){return emiOf(m)>0;})) return {};
  // Legacy interest and penalty are separate from the scheduled EMI amount.
  const legacyPaid=Math.max(0,Number(epfReadCell_(row,'Legacy Interest Paid'))||0);
  let remaining=Math.max(0,(Number(total)||0)-(Number(penalty)||0)-legacyPaid);
  const result={};
  months.forEach(function(month) {
    const applied=Math.min(Math.max(0,Number(emiOf(month))||0),remaining);
    if(applied>0) result[month]=applied;
    remaining=Math.max(0,remaining-applied);
  });
  return result;
}

function epfVerifiedEmiDesignation_(row,type) {
  if(String(type||'').indexOf('emi')>=0) return true;
  const text=String(epfReadCell_(row,'EMI Month Allocation Details')||'').trim();
  if(text) {
    try { const value=JSON.parse(text); if(value && !Array.isArray(value) && Object.keys(value).some(function(k){return /^\d{4}-\d{2}$/.test(k)&&Number(value[k])>0;})) return true; }
    catch(ignoreInvalidJson) {}
  }
  return epfLoanEmiMonthKeys_({'EMI Months':epfReadCell_(row,'EMI Months')}).length>0;
}

function epfLoanEmiPenaltySchedule_(loan, verifiedEvents, asOfInput, baselineDateInput) {
  const firstEmi = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
  const emi = Math.max(0, Number(epfReadCell_(loan, 'EMI Amount')) || 0);
  const emiOf = epfLoanEmiOf_(loan); // the EMI of each month (EmiRevision.js)
  const asOf = epfParseLoanDate_(asOfInput);
  if (!firstEmi || !(emi > 0) || !asOf) return {rows:[], totalUnassessed:0};
  const timeZone = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const monthKey = function (date) { return Utilities.formatDate(date, timeZone, 'yyyy-MM'); };
  const monthLabel = function (date) { return Utilities.formatDate(date, timeZone, 'MMM yyyy'); };
  const dateLabel = function (date) { return Utilities.formatDate(date, timeZone, 'dd-MM-yyyy'); };
  const localDate = function (date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); };
  const asOfDate = localDate(asOf);
  const baselineDate = baselineDateInput ? localDate(epfParseLoanDate_(baselineDateInput)) : null;
  const installments = [];
  let due = localDate(firstEmi), guard = 0;
  while (due.getFullYear() < asOfDate.getFullYear() || (due.getFullYear() === asOfDate.getFullYear() && due.getMonth() <= asOfDate.getMonth())) {
    if (!baselineDate || due.getTime() > baselineDate.getTime()) {
      const penaltyStart = due.getDate() > 5 ? due : new Date(due.getFullYear(), due.getMonth(), 5);
      installments.push({monthKey:monthKey(due), month:monthLabel(due), dueDate:due, penaltyStart:penaltyStart, emi:emiOf(monthKey(due)), paid:0, paidDate:null, assessed:0});
    }
    if (guard++ >= 600) break;
    const nextMonth = due.getMonth() + 1;
    due = new Date(due.getFullYear(), nextMonth, Math.min(firstEmi.getDate(), new Date(due.getFullYear(), nextMonth + 1, 0).getDate()));
  }
  // Keep the next installment selectable for members who intend to pay an
  // upcoming EMI early; it accrues no late penalty before its due date.
  const nextMonthIndex = asOfDate.getMonth() + 1;
  const nextMonthStart = new Date(asOfDate.getFullYear(), nextMonthIndex, 1);
  if (due.getTime() >= nextMonthStart.getTime() && due.getTime() < new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth() + 1, 1).getTime() &&
      (!baselineDate || due.getTime() > baselineDate.getTime())) {
    const penaltyStart = due.getDate() > 5 ? due : new Date(due.getFullYear(), due.getMonth(), 5);
    installments.push({monthKey:monthKey(due), month:monthLabel(due), dueDate:due, penaltyStart:penaltyStart, emi:emiOf(monthKey(due)), paid:0, paidDate:null, assessed:0});
  }
  if (!installments.length) return {rows:[], totalUnassessed:0};

  const payments = (verifiedEvents || []).filter(function (event) {
    return event && event.repayment && epfVerifiedEmiDesignation_(event.row,event.type) && event.date && event.date.getTime() <= asOfDate.getTime() &&
      (!baselineDate || localDate(event.date).getTime() > baselineDate.getTime());
  }).sort(function (a, b) { return a.date.getTime() - b.date.getTime(); });
  payments.forEach(function (event) {
    const monthAllocations=epfVerifiedEmiMonthAllocations_(event.row,emiOf,event.total,event.penalty);
    Object.keys(monthAllocations).sort().forEach(function (key) {
        const item = installments.find(function (row) { return row.monthKey === key; });
        if (!item) return;
        const applied = Math.min(Math.max(0, item.emi - item.paid), Math.max(0, Number(monthAllocations[key]) || 0));
        item.paid += applied;
        if (applied > 0 && item.paid >= item.emi - 0.01 && !item.paidDate) item.paidDate = localDate(event.date);
    });
  });

  let unassignedAssessed = 0;
  (verifiedEvents || []).forEach(function (event) {
    if (!event || !event.date || event.date.getTime() > asOfDate.getTime() || (baselineDate && localDate(event.date).getTime() <= baselineDate.getTime())) return;
    const assessed = Math.max(0, Number(epfReadCell_(event.row, 'Penalty Due')) || 0);
    if (!assessed) return;
    let monthPenaltyAllocations = null;
    const penaltyAllocationText = String(epfReadCell_(event.row, 'EMI Penalty Allocation Details') || '').trim();
    if (penaltyAllocationText) {
      try { const parsed = JSON.parse(penaltyAllocationText); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) monthPenaltyAllocations = parsed; } catch (ignorePenaltyJson) {}
    }
    if (monthPenaltyAllocations) {
      Object.keys(monthPenaltyAllocations).forEach(function (key) {
        const item = installments.find(function (row) { return row.monthKey === key; });
        if (item) item.assessed += Math.max(0, Number(monthPenaltyAllocations[key]) || 0);
      });
    } else {
      const taggedMonth = String(epfReadCell_(event.row, 'EMI Month') || '').trim();
      const exact = taggedMonth && installments.find(function (item) { return item.monthKey === taggedMonth; });
      if (exact) exact.assessed += assessed;
      else unassignedAssessed += assessed;
    }
  });

  // Late penalty follows the overdue shown (LoanOverdue.js, LatePenalty.js):
  // a month counts as paid on the day the total paid towards the loan since
  // the schedule start covered it, so a member with nothing overdue is never
  // charged a penalty, whichever months the receipts were booked to.
  const penaltyByTotal = typeof EPF_OVERDUE_BY_TOTAL_ === 'undefined' || EPF_OVERDUE_BY_TOTAL_;
  const coveredOn = {};
  if (penaltyByTotal && emi > 0) {
    let creditSoFar = 0, nextIndex = 0, needed = installments[0].emi;
    (verifiedEvents || []).filter(function (event) {
      return event && event.repayment && event.date && event.date.getTime() <= asOfDate.getTime() &&
        (!baselineDate || localDate(event.date).getTime() > baselineDate.getTime());
    }).sort(function (a, b) { return a.date.getTime() - b.date.getTime(); }).forEach(function (event) {
      creditSoFar += epfLoanPaidTowardsEmi_(event.row, event.total, event.penalty);
      while (nextIndex < installments.length && creditSoFar + 0.005 >= needed) {
        coveredOn[installments[nextIndex].monthKey] = localDate(event.date);
        nextIndex++;
        if (nextIndex < installments.length) needed += installments[nextIndex].emi;
      }
    });
  }
  let totalUnassessed = 0;
  const rows = installments.map(function (item) {
    const paid = Math.min(item.emi, item.paid);
    const unpaid = Math.max(0, item.emi - paid);
    const penaltyEnd = penaltyByTotal ? (coveredOn[item.monthKey] || asOfDate) : (item.paidDate && unpaid <= 0.01 ? item.paidDate : asOfDate);
    const daysLate = penaltyEnd.getTime() > item.penaltyStart.getTime() ? Math.floor((penaltyEnd.getTime() - item.penaltyStart.getTime()) / 86400000) : 0;
    // No late penalty unless the Society has set LATE_PENALTY_START_DATE (owner, 21-12-2026).
    const gross = (typeof epfLatePenaltyApplies_ !== 'function' || epfLatePenaltyApplies_(item.dueDate)) ? daysLate * 100 : 0;
    const taggedAssessed = Math.min(gross, item.assessed);
    const availableForUnassigned = Math.max(0, gross - taggedAssessed);
    const unassignedApplied = Math.min(availableForUnassigned, unassignedAssessed);
    unassignedAssessed = Math.max(0, unassignedAssessed - unassignedApplied);
    const pending = Math.max(0, gross - taggedAssessed - unassignedApplied);
    totalUnassessed += pending;
    return {
      monthKey:item.monthKey, month:item.month, emi:item.emi, dueDate:dateLabel(item.dueDate),
      paidAmount:Math.round(paid * 100) / 100, unpaidAmount:Math.round(unpaid * 100) / 100,
      status:unpaid <= 0.01 ? 'PAID' : (paid > 0.01 ? 'PARTIALLY PAID' : 'UNPAID'),
      daysLate:daysLate, grossPenalty:Math.round(gross * 100) / 100,
      previouslyAssessed:Math.round((taggedAssessed + unassignedApplied) * 100) / 100,
      pendingPenalty:Math.round(pending * 100) / 100
    };
  }).filter(function (item) { return item.unpaidAmount > 0.01; });
  // What is shown as overdue (LoanOverdue.js): total EMI due to the date less
  // the total paid towards the loan since the schedule start. Display only;
  // the rows above (booking and penalty) are not changed by it.
  const paidTowardsEmi = (verifiedEvents || []).filter(function (event) {
    return event && event.repayment && event.date && event.date.getTime() <= asOfDate.getTime() &&
      (!baselineDate || localDate(event.date).getTime() > baselineDate.getTime());
  }).reduce(function (sum, event) { return sum + epfLoanPaidTowardsEmi_(event.row, event.total, event.penalty); }, 0);
  const byTotal = epfOverdueByTotal_(installments.filter(function (item) { return item.dueDate.getTime() <= asOfDate.getTime(); })
    .map(function (item) { return {monthKey:item.monthKey, month:item.month, emi:item.emi, dueDate:dateLabel(item.dueDate), amount:item.emi}; }), paidTowardsEmi);
  const overdueRows = (typeof EPF_OVERDUE_BY_TOTAL_ === 'undefined' || EPF_OVERDUE_BY_TOTAL_)
    ? byTotal.rows.filter(function (r) { return r.unpaid > 0.01; }).map(function (r) {
        return {monthKey:r.monthKey, month:r.month, emi:r.emi, dueDate:r.dueDate, paidAmount:r.paid, unpaidAmount:r.unpaid, status:r.paid > 0.01 ? 'PARTIALLY PAID' : 'UNPAID'};
      })
    : rows.filter(function (r) { const p = String(r.dueDate).split('-'); return new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0])).getTime() <= asOfDate.getTime(); });
  return {rows:rows, totalUnassessed:Math.round(totalUnassessed * 100) / 100, overdueRows:overdueRows, paidTowardsEmi:Math.round(paidTowardsEmi * 100) / 100};
}

// A member closing balance is an aggregate. Link it only when exactly one
// open regular account can own it, and the account predates the snapshot.
function epfMemberOpeningInterest_(member, snapshotDate) {
  const through = epfParseLoanDate_(epfReadCell_(member || {}, 'Legacy Interest Through Date'));
  const raw = epfReadCell_(member || {}, 'Outstanding Interest');
  const explicit = epfReadCell_(member || {}, 'Legacy Interest Balance at Opening');
  if (snapshotDate && explicit !== '' && explicit != null && Number.isFinite(Number(explicit)) && Number(explicit) >= 0) return Number(explicit);
  const base = epfReadCell_(member || {}, 'Legacy Interest Base Amount');
  const addition = epfReadCell_(member || {}, 'Legacy Interest Calculated Addition');
  if (snapshotDate && through && through <= snapshotDate && base !== '' && base != null && addition !== '' && addition != null &&
      Number.isFinite(Number(base)) && Number(base) >= 0 && Number.isFinite(Number(addition)) && Number(addition) >= 0) return Number(base) + Number(addition);
  if (!snapshotDate || !through || through.getTime() !== snapshotDate.getTime() || raw === '' || raw == null) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}
function epfGetMemberLoanPaymentOptions(token) {
  try {
    const memberId = epfRequireMember_(token).memberId;
    const member = epfGetMemberRecord_(memberId) || {};
    const loans = epfGetMemberLoans_(memberId);
    const regular = loans.filter(function (row) { return !epfIsFestivalLoan_(row); });
    const snapshot = epfLegacyLoanSnapshot_(memberId, member);
    const snapshotDate = snapshot.valid ? epfParseLoanDate_(snapshot.date) : null;
    const today = epfParseLoanDate_(new Date());
    const format = function (date) { return date ? Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : ''; };
    const amount = function (raw) {
      if (raw === '' || raw == null) return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    return {success:true, rows:loans.map(function (loan) {
      const id = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
      const dated = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
      const start = epfParseLoanDate_(epfReadCell_(loan, 'Disbursement Date')) || epfParseLoanDate_(epfReadCell_(loan, 'Sanction Date'));
      let principal = null, interest = null, penalty = null, balanceDate = null, source = '';
      if (dated && dated.getTime() <= today.getTime()) {
        principal = amount(epfReadCell_(loan, 'Outstanding Principal'));
        interest = amount(epfReadCell_(loan, 'Outstanding Interest'));
        penalty = amount(epfReadCell_(loan, 'Outstanding Penalty'));
        balanceDate = dated;
        source = 'Loan register';
      } else if (snapshotDate && snapshotDate.getTime() <= today.getTime() && Number(snapshot.value) > 0 &&
          regular.length === 1 && epfLoanAccountIdMatches_(epfReadCell_(regular[0], 'Loan Account ID'), id) &&
          start && start.getTime() <= snapshotDate.getTime() && String(snapshot.source || '').indexOf('transferred to') < 0) {
        principal = Number(snapshot.value);
        interest = epfMemberOpeningInterest_(member, snapshotDate);
        balanceDate = snapshotDate;
        source = 'Members closing snapshot';
      }
      return {'Loan Account ID':id,'Loan Type':String(epfReadCell_(loan, 'Loan Type') || 'Loan'),
        principal:principal,interest:interest,penalty:penalty,balanceDate:format(balanceDate),source:source};
    })};
  } catch (error) { return {success:false, message:error.message || 'Loan balances could not be loaded.'}; }
}
function epfLoanDueSnapshot_(memberId, loan, asOfInput) {
  const accountId = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  const today = epfParseLoanDate_(new Date());
  const asOf = asOfInput ? epfParseLoanDate_(asOfInput) : today;
  if (!asOf) throw new Error('Choose a valid due-calculation date.');
  const registerPrincipal = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0);
  let recordedInterest = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Interest')) || 0);
  const recordedPenalty = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0);
  const rate = Math.max(0, Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0);
  const member = epfGetMemberRecord_(memberId) || {};
  const snapshot = epfLegacyLoanSnapshot_(memberId, member);
  const snapshotDate = snapshot && snapshot.valid ? epfParseLoanDate_(snapshot.date) : null;
  const snapshotValue = snapshot && snapshot.valid ? Math.max(0, Number(snapshot.value) || 0) : 0;
  const openRegularLoans = epfGetMemberLoans_(memberId).filter(function (row) { return !epfIsFestivalLoan_(row); });
  const uniqueSnapshotAccount = openRegularLoans.length === 1 && epfLoanAccountIdMatches_(epfReadCell_(openRegularLoans[0], 'Loan Account ID'), accountId);
  const loanStartDate = epfParseLoanDate_(epfReadCell_(loan, 'Disbursement Date')) || epfParseLoanDate_(epfReadCell_(loan, 'Sanction Date'));
  const memberSnapshotCanBeUsed = !!(snapshotDate && snapshotValue > 0 && snapshotDate.getTime() <= asOf.getTime() &&
    uniqueSnapshotAccount && loanStartDate && loanStartDate.getTime() <= snapshotDate.getTime() &&
    String(snapshot.source || '').indexOf('transferred to') < 0);
  const loanSnapshotDate = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  const loanSnapshotCanBeUsed = !!(loanSnapshotDate && loanSnapshotDate.getTime() <= asOf.getTime());
  const snapshotCanBeUsed = loanSnapshotCanBeUsed || memberSnapshotCanBeUsed;
  const mappedOpeningInterest = !loanSnapshotCanBeUsed && memberSnapshotCanBeUsed ? epfMemberOpeningInterest_(member, snapshotDate) : null;
  if (mappedOpeningInterest !== null) recordedInterest = mappedOpeningInterest;
  const balanceSnapshotDate = loanSnapshotCanBeUsed ? loanSnapshotDate : (memberSnapshotCanBeUsed ? snapshotDate : null);
  const openingPrincipal = loanSnapshotCanBeUsed ? registerPrincipal : (memberSnapshotCanBeUsed ? snapshotValue : 0);
  const openingDate = balanceSnapshotDate ? new Date(balanceSnapshotDate.getFullYear(), balanceSnapshotDate.getMonth(), balanceSnapshotDate.getDate() + 1) : null;
  let matching = [], historyFound = false;
  try {
    const txTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false);
    matching = (txTable.records || []).filter(function (row) {
      return epfLoanAccountIdMatches_(epfReadCell_(row,'Loan Account ID'),accountId) && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId);
    });
    historyFound = matching.some(function (row) {
      const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
      return type.indexOf('disbursement') >= 0 || type.indexOf('disbursed') >= 0;
    });
  } catch (ignoreHistoryError) {}
  const verifiedEvents = matching.map(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
    const date = epfParseLoanDate_(epfReadCell_(row, 'Transaction Date'));
    const isDisbursement = type.indexOf('disbursement') >= 0 || type.indexOf('disbursed') >= 0;
    const isRepayment = type.indexOf('emi') >= 0 || type.indexOf('repayment') >= 0 || type.indexOf('partpayment') >= 0 || type.indexOf('advance') >= 0 || type.indexOf('foreclosure') >= 0;
    const posted=epfNormalize_(epfReadCell_(row,'Accounting Status'))==='posted';
    if ((status !== 'verified' && !( !status && posted)) || !date || date.getTime() > asOf.getTime() || (!isDisbursement && !isRepayment)) return null;
    const principalAmount = Math.max(0, Number(epfReadCell_(row, 'Principal Amount')) || 0);
    const interestAmount = Math.max(0, Number(epfReadCell_(row, 'Interest Amount')) || 0);
    const penaltyAmount = Math.abs(Number(epfReadCell_(row, 'Penalty Amount')) || 0);
    const recordedTotal = Number(epfReadCell_(row, 'Total Amount')) || 0;
    return {row:row, date:date, type:type, disbursement:isDisbursement, repayment:isRepayment,
      principal:principalAmount, interest:interestAmount, penalty:penaltyAmount,
      total:Math.max(0, recordedTotal || principalAmount + interestAmount + penaltyAmount)};
  }).filter(function (event) { return !!event; }).sort(function (a, b) { return a.date.getTime() - b.date.getTime(); });
  const originalOpeningDate=epfParseLoanDate_(epfReadCell_(loan,'Opening Balance Date'));
  const scheduleBaseline=epfLoanEmiScheduleBaseline_(loan) ||
    (memberSnapshotCanBeUsed && snapshotDate.getFullYear()===2026 && snapshotDate.getMonth()===8 && snapshotDate.getDate()===30 ? snapshotDate : null);
  const receiptCutoff=scheduleBaseline || balanceSnapshotDate;
  let verifiedPayments = 0, verifiedPaymentCount = 0, lastEmiEvent = null;
  const verifiedPaymentHistory=[];
  const paymentByMonth = {};
  verifiedEvents.forEach(function (event) {
    if (event.disbursement) return;
    if (!event.repayment) return;
    if(!receiptCutoff || event.date.getTime()>receiptCutoff.getTime()) {
      verifiedPayments += event.total;
      verifiedPaymentCount += 1;
      verifiedPaymentHistory.push({date:Utilities.formatDate(event.date,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'),
        type:String(epfReadCell_(event.row,'Transaction Type')||''),receipt:String(epfReadCell_(event.row,'Receipt Number')||''),
        amount:event.total,principal:event.principal,interest:event.interest,penalty:event.penalty,
        months:epfVerifiedEmiDesignation_(event.row,event.type)?epfVerifiedEmiMonthAllocations_(event.row,epfLoanEmiOf_(loan),event.total,event.penalty):{}});
    }
    if(!epfVerifiedEmiDesignation_(event.row,event.type))return;
    const monthAllocations=epfVerifiedEmiMonthAllocations_(event.row,epfLoanEmiOf_(loan),event.total,event.penalty);
    if(!receiptCutoff || event.date.getTime()>receiptCutoff.getTime()) Object.keys(monthAllocations).forEach(function (key) { paymentByMonth[key] = (paymentByMonth[key] || 0) + monthAllocations[key]; });
    if (!lastEmiEvent || event.date.getTime() > lastEmiEvent.date.getTime()) lastEmiEvent = event;
  });

  // The account ledger mirrors Loan Transactions. Show a verified ledger-only
  // receipt when its source transaction is missing, without posting it again.
  let ledgerOnlyCount=0;
  const seenLedgerIds={};
  try {
    const ledgerRows=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER,false).records||[];
    ledgerRows.forEach(function(r) {
      if(!epfLoanAccountIdMatches_(epfReadCell_(r,'Loan Account ID'),accountId)||!epfMemberIdMatches_(epfReadCell_(r,'Member ID'),memberId)||
          epfNormalize_(epfReadCell_(r,'Verification Status'))!=='verified'||epfNormalize_(epfReadCell_(r,'Entry Type'))!=='repayment')return;
      const date=epfParseLoanDate_(epfReadCell_(r,'Transaction Date')),amount=Number(epfReadCell_(r,'Total Amount'))||0;
      const id=String(epfReadCell_(r,'Ledger Entry ID')||'').trim(),receipt=String(epfReadCell_(r,'Receipt Number')||'').trim();
      if(!date||date>asOf||!(amount>0)||!id||seenLedgerIds[id])return;
      seenLedgerIds[id]=true;
      const mirrored=matching.some(function(tx){
        const txId=String(epfReadCell_(tx,'Transaction ID')||'').trim(),txReceipt=String(epfReadCell_(tx,'Receipt Number')||'').trim();
        const txDate=epfParseLoanDate_(epfReadCell_(tx,'Transaction Date')),txAmount=Number(epfReadCell_(tx,'Total Amount'))||0;
        return (txId&&txId===id)||(txDate&&txDate.getTime()===date.getTime()&&Math.abs(txAmount-amount)<0.005&&
          (!receipt||!txReceipt||receipt===txReceipt));
      });
      if(mirrored)return;
      const remarks=String(epfReadCell_(r,'Remarks')||'');
      const emiType=/^\s*(?:advance\s+)?emi\b/i.test(remarks);
      if(!receipt&&!emiType)return;
      const synthetic={'Transaction Type':emiType?'EMI Payment':'Repayment'};
      if(!receiptCutoff||date>receiptCutoff) {
        verifiedPayments+=amount;verifiedPaymentCount++;ledgerOnlyCount++;
        verifiedPaymentHistory.push({date:Utilities.formatDate(date,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'),
          type:(emiType?'EMI payment':'Repayment')+' · ledger only',receipt:receipt,amount:amount,
          principal:Number(epfReadCell_(r,'Principal Repaid'))||0,interest:Number(epfReadCell_(r,'Interest Paid'))||0,
          penalty:Number(epfReadCell_(r,'Penalty Paid'))||0,months:{}});
      }
      if(emiType&&(!lastEmiEvent||date>lastEmiEvent.date))lastEmiEvent={date:date,total:amount,row:synthetic,penalty:0};
    });
  } catch(ignoreLedgerReadError) {}

  // Reconstruct from the dated member closing snapshot only when its aggregate
  // balance has an unambiguous single regular-loan account. The snapshot is
  // already the 30-Sep closing / 1-Oct opening, so movements on or before the
  // snapshot date are deliberately excluded.
  let reconstructedPrincipal = openingPrincipal, accruedInterest = 0, interestDays = 0;
  let remainingRecordedInterest = recordedInterest;
  if (snapshotCanBeUsed) {
    let cursor = balanceSnapshotDate;
    verifiedEvents.forEach(function (event) {
      if (event.date.getTime() <= balanceSnapshotDate.getTime()) return;
      const days = Math.max(0, Math.floor((event.date.getTime() - cursor.getTime()) / 86400000));
      accruedInterest += reconstructedPrincipal * rate / 100 * days / 365;
      interestDays += days;
      cursor = event.date;
      if (event.disbursement) reconstructedPrincipal += event.principal;
      else if (event.repayment) {
        const interestPaidFromAccrual = Math.min(accruedInterest, event.interest);
        accruedInterest = Math.max(0, accruedInterest - interestPaidFromAccrual);
        remainingRecordedInterest = Math.max(0, remainingRecordedInterest - (event.interest - interestPaidFromAccrual));
        reconstructedPrincipal = Math.max(0, reconstructedPrincipal - event.principal);
      }
    });
    const remainingDays = Math.max(0, Math.floor((asOf.getTime() - cursor.getTime()) / 86400000));
    accruedInterest += reconstructedPrincipal * rate / 100 * remainingDays / 365;
    interestDays += remainingDays;
  }
  const principal = snapshotCanBeUsed ? reconstructedPrincipal : registerPrincipal;
  const currentInterestEstimate = snapshotCanBeUsed ? remainingRecordedInterest + accruedInterest : recordedInterest;
  const futureDays = Math.max(0, Math.floor((asOf.getTime() - today.getTime()) / 86400000));
  const futureInterest = snapshotCanBeUsed ? 0 : Math.round(principal * rate / 100 * futureDays / 365 * 100) / 100;

  const firstEmi = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
  let dueInstallmentCount = 0, scheduledArrears = 0;
  const dueInstallmentMonths = [];
  const emi = Math.max(0, Number(epfReadCell_(loan, 'EMI Amount')) || 0);
  if (firstEmi && emi > 0) {
    let due = new Date(firstEmi.getFullYear(), firstEmi.getMonth(), firstEmi.getDate());
    let guard = 0;
    while (due.getTime() <= asOf.getTime() && guard++ < 600) {
      if ((!balanceSnapshotDate || due.getTime() > balanceSnapshotDate.getTime()) && (!openingDate || due.getTime() >= openingDate.getTime())) {
        const monthKey = Utilities.formatDate(due, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM');
        const paidForMonth = Number(paymentByMonth[monthKey]) || 0;
        const unpaid = Math.max(0, epfLoanEmiOf_(loan)(monthKey) - paidForMonth);
        if (unpaid > 0.01) {
          dueInstallmentCount += 1;
          scheduledArrears += unpaid;
          dueInstallmentMonths.push(Utilities.formatDate(due, Session.getScriptTimeZone() || 'Asia/Kolkata', 'MMM yyyy'));
        }
      }
      due = new Date(due.getFullYear(), due.getMonth() + 1, Math.min(firstEmi.getDate(), new Date(due.getFullYear(), due.getMonth() + 2, 0).getDate()));
    }
  }
  const isFestivalAdvance = epfIsFestivalLoan_(loan);
  // Bulk repayment (BulkRepayment.js): no monthly EMI is expected, so nothing
  // is overdue and no late EMI penalty is worked out.
  const isBulkRepayment = typeof epfLoanIsBulk_ === 'function' && epfLoanIsBulk_(loan);
  let penaltySchedule = {rows:[], totalUnassessed:0};
  let grossProjectedPenalty = 0;
  if (isBulkRepayment) {
    dueInstallmentCount = 0; scheduledArrears = 0; dueInstallmentMonths.splice(0, dueInstallmentMonths.length);
  } else if (!isFestivalAdvance) {
    penaltySchedule = epfLoanEmiPenaltySchedule_(loan, verifiedEvents, asOf, scheduleBaseline);
    grossProjectedPenalty = penaltySchedule.totalUnassessed;
    // A later balance snapshot already includes posted payments. The schedule
    // must still use the original cutoff and the actual month allocations.
    // Overdue shown = total EMI due less total paid (LoanOverdue.js).
    const dueRows=penaltySchedule.overdueRows||[];
    dueInstallmentCount=dueRows.length;
    scheduledArrears=dueRows.reduce(function(sum,row){return sum+row.unpaidAmount;},0);
    dueInstallmentMonths.splice(0,dueInstallmentMonths.length);
    dueRows.forEach(function(row){dueInstallmentMonths.push(row.month);});
  } else {
    // Festival Advance keeps its existing penalty rule and is not part of the
    // regular-loan monthly EMI penalty schedule.
    const selectedMonthDue = new Date(asOf.getFullYear(), asOf.getMonth(), 5);
    const currentMonthKey = Utilities.formatDate(asOf, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM');
    const currentMonthPayment = Number(paymentByMonth[currentMonthKey]) || 0;
    const currentMonthPenaltyRecorded = verifiedEvents.some(function (event) {
      return event.date.getTime() >= selectedMonthDue.getTime() &&
        Utilities.formatDate(event.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM') === currentMonthKey &&
        (Number(epfReadCell_(event.row, 'Penalty Due')) || 0) > 0;
    });
    if (firstEmi && firstEmi.getTime() <= selectedMonthDue.getTime() && asOf.getTime() > selectedMonthDue.getTime() && currentMonthPayment < emi && !currentMonthPenaltyRecorded) {
      if (typeof epfLatePenaltyApplies_ !== 'function' || epfLatePenaltyApplies_(selectedMonthDue)) grossProjectedPenalty = Math.floor((asOf.getTime() - selectedMonthDue.getTime()) / 86400000) * 100;
    }
  }
  let approvedEstimatedWaiver = 0;
  try {
    const waiverRows = epfReadTable_('Loan Penalty Waiver Requests', false).records || [];
    approvedEstimatedWaiver = waiverRows.filter(function (row) {
      return String(epfReadCell_(row, 'Member ID') || '').trim() === String(memberId || '').trim() &&
        String(epfReadCell_(row, 'Loan Account ID') || '').trim() === accountId &&
        epfNormalize_(epfReadCell_(row, 'Request Status')) === 'approvedpendingassessment' &&
        epfNormalize_(epfReadCell_(row, 'Penalty Basis')) === 'estimated';
    }).reduce(function (sum, row) {
      return sum + Math.max(0, Number(epfReadCell_(row, 'Approved Waiver Remaining')) || Number(epfReadCell_(row, 'Approved Waiver Amount')) || 0);
    }, 0);
  } catch (ignoreWaiverReadError) {}
  const projectedPenalty = Math.max(0, grossProjectedPenalty - approvedEstimatedWaiver);
  const totalPenaltyPending = Math.round((recordedPenalty + projectedPenalty) * 100) / 100;
  // Owner, 22-12-2026: every member with a penalty is asked for a waiver
  // request first (no ₹500 floor); see LatePenalty.js.
  const waiverBasis = totalPenaltyPending > 0.5 ? (recordedPenalty > 0 ? 'RECORDED' : (projectedPenalty > 0 ? 'ESTIMATED' : '')) : '';
  const penaltyWaiver = typeof epfPenaltyWaiverState_ === 'function' && !isFestivalAdvance ? epfPenaltyWaiverState_(memberId, accountId, recordedPenalty, projectedPenalty) : null;
  const waiverAvailableAmount = waiverBasis === 'RECORDED' ? recordedPenalty : (waiverBasis === 'ESTIMATED' ? projectedPenalty : 0);
  const futurePenalty = projectedPenalty;
  const lastEmi = lastEmiEvent ? {date:lastEmiEvent.date, amount:lastEmiEvent.total} : null;
  const dueDate = function (date) { return date ? Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : ''; };
  const noteParts = [];
  if (snapshotCanBeUsed) {
    const openingLabel=loanSnapshotCanBeUsed?'Loan account closing principal':'Member register closing principal';
    noteParts.push(openingLabel+' of ₹' + openingPrincipal.toLocaleString('en-IN', {maximumFractionDigits:2}) + ' as of ' + dueDate(balanceSnapshotDate) + ' is the balance snapshot used for principal and interest calculations.');
    noteParts.push(verifiedPaymentCount ? verifiedPaymentCount + ' verified repayment row(s), totalling ₹' + verifiedPayments.toLocaleString('en-IN', {maximumFractionDigits:2}) + ', were found after the opening date.' : 'No verified repayment transaction rows were found after the opening date. If members paid through the bank/Tally after 30-Sep-2026, those receipts must be imported or reconciled before this is treated as a final payoff figure.');
  } else if (!loanSnapshotCanBeUsed && snapshot && snapshot.valid && snapshotValue > 0 && !uniqueSnapshotAccount && registerPrincipal <= 0) {
    noteParts.push('A member-level opening loan balance exists, but it cannot be assigned to this account because the member has more than one open regular-loan account. Society ledger mapping is required; no aggregate balance was guessed.');
  } else if (!historyFound) {
    noteParts.push('No verified portal disbursement voucher was found; this is the saved loan-register balance. Confirm later Tally receipts before treating it as a final payoff figure.');
  }
  if (futureDays || snapshotCanBeUsed) noteParts.push('Interest is an estimate using the saved annual rate and daily simple-interest calculation; the Society verifies the final allocation.');
  if (futurePenalty && !isFestivalAdvance) noteParts.push('Regular-loan penalty is estimated separately for each unpaid EMI month at the existing ₹100 per late day after the 5th (or the scheduled EMI date if later). Recorded penalty assessments are deducted from the estimate to avoid charging the same month twice.');
  else if (futurePenalty && isFestivalAdvance) noteParts.push('Festival Advance penalty follows its existing grace-period rule; regular-loan monthly EMI penalty rules do not apply.');
  if (approvedEstimatedWaiver) noteParts.push('An administrator-approved estimated penalty waiver of ₹' + Math.min(approvedEstimatedWaiver, grossProjectedPenalty).toLocaleString('en-IN', {maximumFractionDigits:2}) + ' is reserved against the selected cycle and will be applied only if that penalty is assessed.');
  if (asOf.getTime() < today.getTime()) noteParts.push('Historical-date view may not represent the actual past balance unless all later verified movements are available.');
  if(lastEmiEvent && !Object.keys(epfVerifiedEmiMonthAllocations_(lastEmiEvent.row,emi,lastEmiEvent.total,lastEmiEvent.penalty)).length)
    noteParts.push('The last verified EMI has no usable month allocation. Ask the administrator to reconcile its EMI months before paying them again.');
  if(verifiedPaymentCount && !lastEmiEvent)
    noteParts.push('Verified repayments exist, but none is identified as an EMI with a recorded month allocation. The administrator can review the receipt under Payment Verification → Review verified EMI months.');
  if(ledgerOnlyCount)noteParts.push('A verified repayment appears only in the Loan Account Ledger. It is shown for review and has not been applied again to the balance or EMI schedule. The administrator should reconcile its source transaction.');
  if (!noteParts.length) noteParts.push('As-of-date balance from the current loan register; the Society verifies final payment allocation.');
  const closingLabel = snapshotCanBeUsed ? dueDate(balanceSnapshotDate) : '';
  return {
    loanAccountId:accountId, loanType:String(epfReadCell_(loan, 'Loan Type') || ''), asOfDate:dueDate(asOf),
    snapshotClosingPrincipal:snapshotCanBeUsed ? Math.round(openingPrincipal * 100) / 100 : null,
    snapshotClosingDate:closingLabel, openingPrincipal:originalOpeningDate && epfReadCell_(loan,'Opening Principal')!=='' && epfReadCell_(loan,'Opening Principal')!=null ? Number(epfReadCell_(loan,'Opening Principal')) : null,
    legacyInterestBalanceAtOpening:Math.max(0, Number(epfReadCell_(loan, 'Legacy Interest Balance at Opening')) || 0),
    legacyInterestThroughDate:epfToClientValue_(epfReadCell_(loan, 'Legacy Interest Through Date')),
    legacyInterestBaseAmountAtDate:Math.max(0, Number(epfReadCell_(loan, 'Legacy Interest Base Amount')) || 0),
    legacyInterestCalculatedAddition:Math.max(0, Number(epfReadCell_(loan, 'Legacy Interest Calculated Addition')) || 0),
    openingDate:originalOpeningDate ? dueDate(originalOpeningDate) : (scheduleBaseline ? dueDate(new Date(scheduleBaseline.getFullYear(),scheduleBaseline.getMonth(),scheduleBaseline.getDate()+1)) : ''),
    paymentsSinceOpening:Math.round(verifiedPayments * 100) / 100, verifiedPaymentCount:verifiedPaymentCount,
    verifiedPaymentHistory:verifiedPaymentHistory,
    reconstructedPrincipal:snapshotCanBeUsed ? Math.round(reconstructedPrincipal * 100) / 100 : null,
    missedEmiCount:dueInstallmentCount, missedEmiMonths:dueInstallmentMonths,
    isFestivalAdvance:isFestivalAdvance, bulkRepayment:isBulkRepayment, emiPenaltyMonths:penaltySchedule.rows,
    overdueMonths:isBulkRepayment?[]:(penaltySchedule.overdueRows||[]),
    scheduledEmiArrears:Math.round(scheduledArrears * 100) / 100,
    interestDays:snapshotCanBeUsed ? interestDays : futureDays, annualInterestRate:rate,
    interestFromSnapshot:snapshotCanBeUsed ? Math.round(accruedInterest * 100) / 100 : 0,
    interestPeriodStart:snapshotCanBeUsed ? dueDate(openingDate) : '',
    principal:Math.round(principal * 100) / 100, recordedInterest:Math.round((snapshotCanBeUsed ? remainingRecordedInterest : recordedInterest) * 100) / 100,
    projectedInterest:futureInterest, interest:Math.round((currentInterestEstimate + futureInterest) * 100) / 100,
    recordedPenalty:Math.round(recordedPenalty * 100) / 100, projectedPenalty:projectedPenalty,
    projectedPenaltyBeforeWaiver:Math.round(grossProjectedPenalty * 100) / 100,
    approvedEstimatedWaiver:Math.round(Math.min(approvedEstimatedWaiver, grossProjectedPenalty) * 100) / 100,
    waiverAvailableAmount:Math.round(waiverAvailableAmount * 100) / 100, waiverBasis:waiverBasis,
    penalty:totalPenaltyPending, totalPenaltyPending:totalPenaltyPending, waiverEligible:totalPenaltyPending > 0.5,
    penaltyWaiver:penaltyWaiver, penaltyPayableNow:penaltyWaiver ? penaltyWaiver.payable : 0,
    totalDue:Math.round((principal + currentInterestEstimate + futureInterest + recordedPenalty + futurePenalty) * 100) / 100,
    // Owner's rule 20-12-2026: late penalty is never taken from a payment
    // automatically, so the amount that closes the loan leaves it out.
    payableWithoutPenalty:Math.round((principal + currentInterestEstimate + futureInterest) * 100) / 100,
    emi:emi,
    lastEmiPaidDate:lastEmi ? dueDate(lastEmi.date) : '', lastEmiPaidAmount:lastEmi ? Math.round(lastEmi.amount * 100) / 100 : 0,
    source:snapshotCanBeUsed ? (loanSnapshotCanBeUsed ? 'Loan account closing snapshot plus verified Loan Transactions' : 'Members closing snapshot plus verified Loan Transactions') : (historyFound ? 'Verified loan voucher history' : 'Saved loan register'),
    note:noteParts.join(' ')
  };
}

function epfGetMemberLoanDuePreview(token, loanAccountId, asOfDate) {
  try {
    const member = epfRequireMember_(token), accountId = epfRequired_(loanAccountId, 'Loan account ID');
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const loan = epfFindOpenMemberLoanByAccount_(loanTable.records, member.memberId, accountId);
    if (!loan) throw new Error('This loan account could not be matched to your member record as an open account. The Society administrator should verify the Member ID, Loan Account ID and account status in the Loans worksheet.');
    const due = epfLoanDueSnapshot_(member.memberId, loan, asOfDate || new Date());
    due.legacy=epfLoanLegacyInterestDetails_(member.memberId,loan,epfParseLoanDate_(asOfDate||new Date()),due);
    return {success:true, due:due, message:'Due view is informational. Submission, waiver decisions, and final allocation remain subject to Society verification.'};
  } catch (error) { return {success:false, message:error && error.message || 'The loan due preview could not be loaded.'}; }
}

function epfLoanPenaltyWaiverTable_() {
  const name = 'Loan Penalty Waiver Requests';
  let sheet = epfFindSheet_(name);
  if (!sheet) {
    sheet = epfGetSpreadsheet_().insertSheet(name);
    sheet.getRange(1,1,1,18).setValues([[
      'Waiver Request ID','Member ID','Loan Account ID','Requested At','Penalty At Request','As Of Date',
      'Amount Requested To Waive','Member Justification','Request Status','Approved Waiver Amount',
      'Administrator Remarks','Decided By','Decision Date','Journal Entry ID','Loan Ledger Entry ID',
      'Penalty Basis','Approved Waiver Remaining','Waiver Applied Transaction ID'
    ]]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(name, [
    'Waiver Request ID','Member ID','Loan Account ID','Requested At','Penalty At Request','As Of Date',
    'Amount Requested To Waive','Member Justification','Request Status','Approved Waiver Amount',
    'Administrator Remarks','Decided By','Decision Date','Journal Entry ID','Loan Ledger Entry ID',
    'Penalty Basis','Approved Waiver Remaining','Waiver Applied Transaction ID'
  ]);
}

function epfPendingLoanPenaltyWaiverRows_() {
  const table = epfLoanPenaltyWaiverTable_();
  return table.records.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'Request Status')) === 'pending'; })
    .sort(function (a, b) { return (new Date(epfReadCell_(b, 'Requested At') || 0)).getTime() - (new Date(epfReadCell_(a, 'Requested At') || 0)).getTime(); })
    .slice(0, 200).map(function (row) {
      const result = {};
      ['Waiver Request ID','Member ID','Loan Account ID','Requested At','Penalty At Request','As Of Date','Amount Requested To Waive','Member Justification','Request Status','Penalty Basis'].forEach(function (field) {
        result[field] = epfToClientValue_(epfReadCell_(row, field));
      });
      return result;
    });
}

function epfSubmitLoanPenaltyWaiverRequest(token, loanAccountId, amountInput, justificationInput, asOfInput) {
  try {
    const member = epfRequireMember_(token), accountId = epfRequired_(loanAccountId, 'Loan account ID');
    const amount = Number(amountInput), reason = epfLimit_(epfRequired_(justificationInput, 'Penalty-waiver justification'), 1200, 'Justification').trim();
    if (reason.length < 10) throw new Error('Explain the reason for your waiver request in at least 10 characters.');
    if (!(amount > 0) || !Number.isFinite(amount)) throw new Error('Enter a positive waiver amount.');
    const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const loan = epfFindOpenMemberLoanByAccount_(loans.records, member.memberId, accountId);
    if (!loan) throw new Error('This loan account could not be matched to your member record as an open account. The Society administrator should verify the Member ID, Loan Account ID and account status in the Loans worksheet.');
    const currentPenalty = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0);
    const dueNow = epfLoanDueSnapshot_(member.memberId, loan, asOfInput || new Date());
    const estimatedPenalty = Math.max(0, Number(dueNow.projectedPenalty) || 0);
    const totalPenaltyPending = Math.max(0, Number(dueNow.totalPenaltyPending) || (currentPenalty + estimatedPenalty));
    const penaltyBasis = totalPenaltyPending > 0.5 ? (currentPenalty > 0 ? 'RECORDED' : (estimatedPenalty > 0 ? 'ESTIMATED' : '')) : '';
    const availablePenalty = penaltyBasis === 'RECORDED' ? currentPenalty : estimatedPenalty;
    if (!penaltyBasis) throw new Error('No late penalty is pending on this loan, so there is nothing to ask the Society to waive.');
    if (amount > availablePenalty) throw new Error('The requested waiver cannot exceed the ' + penaltyBasis.toLowerCase() + ' penalty of ₹' + availablePenalty.toLocaleString('en-IN') + '.');
    const table = epfLoanPenaltyWaiverTable_();
    const open = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim() &&
        String(epfReadCell_(row, 'Loan Account ID')).trim() === accountId &&
        ['pending','approving','accountingreview','approvedpendingassessment'].indexOf(epfNormalize_(epfReadCell_(row, 'Request Status'))) >= 0;
    });
    if (open) throw new Error('A penalty-waiver request is already open for this loan (' + epfReadCell_(open, 'Waiver Request ID') + '). The recorded penalty remains unchanged until an administrator decides it.');
    const id = epfNewId_('PWR');
    epfAppendRecord_('Loan Penalty Waiver Requests', {
      'Waiver Request ID':id,'Member ID':member.memberId,'Loan Account ID':accountId,
      'Requested At':new Date(),'Penalty At Request':availablePenalty,
      'As Of Date':dueNow.asOfDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'),
      'Amount Requested To Waive':amount,'Member Justification':reason,'Request Status':'PENDING','Penalty Basis':penaltyBasis,
      'Approved Waiver Amount':0,'Administrator Remarks':'','Decided By':'','Decision Date':'',
      'Journal Entry ID':'','Loan Ledger Entry ID':'','Approved Waiver Remaining':0,'Waiver Applied Transaction ID':''
    });
    return {success:true,requestId:id,message:'Penalty-waiver request ' + id + ' was submitted for Society review. The penalty remains unchanged until an administrator decides it; an estimated waiver, if approved, applies only if that penalty is later assessed.'};
  } catch (error) { return {success:false,message:error && error.message || 'The penalty-waiver request could not be submitted.'}; }
}

function epfAdminReviewLoanPenaltyWaiverRequest(token, requestIdInput, decisionInput, approvedAmountInput, remarksInput) {
  const admin = epfRequireAdmin_(token), id = epfRequired_(requestIdInput, 'Waiver request ID');
  const decision = String(decisionInput || '').trim().toUpperCase();
  const remarks = epfLimit_(epfRequired_(remarksInput, 'Administrator decision remarks'), 1200, 'Decision remarks').trim();
  if (remarks.length < 10) throw new Error('Record at least 10 characters explaining the Society decision.');
  if (['APPROVE','REJECT'].indexOf(decision) < 0) throw new Error('Choose Approve or Reject.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  let request, memberId, accountId, approvedAmount = 0, currentPenalty = 0, newPenalty = 0, loan;
  try {
    const table = epfLoanPenaltyWaiverTable_();
    request = table.records.find(function (row) { return String(epfReadCell_(row, 'Waiver Request ID')).trim() === id; });
    if (!request) throw new Error('Penalty-waiver request was not found.');
    if (epfNormalize_(epfReadCell_(request, 'Request Status')) !== 'pending') throw new Error('This request is not Pending. Refresh the queue and check its recorded status.');
    memberId = String(epfReadCell_(request, 'Member ID') || '').trim();
    accountId = String(epfReadCell_(request, 'Loan Account ID') || '').trim();
    const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    loan = epfFindOpenMemberLoanByAccount_(loans.records, memberId, accountId);
    if (!loan) throw new Error('The loan account could not be confirmed as an open account. No waiver was applied; check the Member ID, Loan Account ID and account status in the Loans worksheet.');
    currentPenalty = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0);
    if (decision === 'APPROVE') {
      approvedAmount = Number(approvedAmountInput);
      const requestedAmount = Number(epfReadCell_(request, 'Amount Requested To Waive')) || 0;
      const penaltyBasis = epfNormalize_(epfReadCell_(request, 'Penalty Basis'));
      if (!Number.isFinite(approvedAmount) || approvedAmount <= 0 || approvedAmount > requestedAmount) throw new Error('Approved waiver must be positive and cannot exceed the member request.');
      if (penaltyBasis === 'estimated' && currentPenalty < approvedAmount) {
        if (currentPenalty > 0) throw new Error('The member requested a waiver against an estimated penalty, but a smaller recorded penalty now exists (₹' + currentPenalty.toLocaleString('en-IN') + '). Approve no more than the recorded amount or reconcile the assessment first.');
        const estimatedCeiling = Number(epfReadCell_(request, 'Penalty At Request')) || 0;
        if (approvedAmount > estimatedCeiling) throw new Error('The approved amount cannot exceed the estimated penalty recorded at request time.');
        epfSetRecordFields_(table, request, {'Request Status':'APPROVED_PENDING_ASSESSMENT','Approved Waiver Amount':approvedAmount,'Approved Waiver Remaining':approvedAmount,'Administrator Remarks':remarks,'Decided By':admin.userId,'Decision Date':new Date()});
        SpreadsheetApp.flush();
        return {success:true,message:'Estimated penalty waiver approved for ₹' + approvedAmount.toLocaleString('en-IN') + '. No journal or loan balance was changed; the approval will offset the penalty only if the Society later assesses it.'};
      }
      if (approvedAmount > currentPenalty) throw new Error('Approved waiver cannot exceed the current recorded penalty of ₹' + currentPenalty.toLocaleString('en-IN') + '.');
      newPenalty = Math.max(0, Math.round((currentPenalty - approvedAmount) * 100) / 100);
    }
    epfSetRecordFields_(table, request, {'Request Status':decision === 'APPROVE' ? 'APPROVING' : 'REJECTED','Approved Waiver Amount':decision === 'APPROVE' ? approvedAmount : 0,'Administrator Remarks':remarks,'Decided By':admin.userId,'Decision Date':new Date()});
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  if (decision === 'REJECT') return {success:true,message:'Penalty-waiver request rejected with recorded remarks. The loan account balance was not changed.'};

  try {
    const journalId = epfJournalPost_({
      sourceType:'LOAN_PENALTY_WAIVER',sourceId:id,date:new Date(),memberId:memberId,
      loanAccountId:accountId,description:'Administrator-approved loan penalty waiver for ' + accountId,
      preparedBy:admin.userId,
      lines:[
        {accountName:'Penalty Income',debit:approvedAmount,credit:0,description:'Reverse the approved waived portion of loan penalty'},
        {accountName:'Loans Receivable',debit:0,credit:approvedAmount,description:'Reduce the member loan receivable by approved waived penalty'}
      ]
    });
    const freshLoans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const freshLoan = epfFindOpenMemberLoanByAccount_(freshLoans.records, memberId, accountId);
    if (!freshLoan || Math.abs((Number(epfReadCell_(freshLoan, 'Outstanding Penalty')) || 0) - currentPenalty) > 0.01) throw new Error('The loan penalty changed after approval began. The journal was posted; this request needs accounting reconciliation before the loan balance is updated.');
    const transactionId = epfNewId_('LTX');
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID','Loan Account ID','Member ID','Transaction Date','Transaction Type','Principal Amount','Interest Amount','Penalty Amount','Penalty Due','Total Amount','Receipt Number','Payment Mode','Bank/UPI Reference','Verification Status','Verified By','Remarks','Accounting Status','Accounting Reference','New Outstanding Principal','New Outstanding Interest','New Outstanding Penalty']);
    epfAppendRecord_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, {
      'Transaction ID':transactionId,'Loan Account ID':accountId,'Member ID':memberId,'Transaction Date':new Date(),
      'Transaction Type':'Penalty Waiver','Principal Amount':0,'Interest Amount':0,'Penalty Amount':-approvedAmount,
      'Penalty Due':0,'Total Amount':0,'Receipt Number':'','Payment Mode':'Administrator adjustment',
      'Bank/UPI Reference':'','Verification Status':'VERIFIED','Verified By':admin.userId,
      'Accounting Status':'POSTED','Accounting Reference':journalId,
      'New Outstanding Principal':Number(epfReadCell_(freshLoan, 'Outstanding Principal')) || Number(epfReadCell_(freshLoan, 'Principal Outstanding')) || 0,
      'New Outstanding Interest':Number(epfReadCell_(freshLoan, 'Outstanding Interest')) || 0,
      'New Outstanding Penalty':newPenalty,'Remarks':'Approved penalty waiver ' + id + ' · Member request ₹' + Number(epfReadCell_(request, 'Amount Requested To Waive')).toLocaleString('en-IN') + ' · Waived ₹' + approvedAmount.toLocaleString('en-IN') + ' · Reason: ' + remarks
    });
    epfWriteLoanAccountLedgerEntry_({
      'Ledger Entry ID':transactionId,'Loan Account ID':accountId,
      'Application ID':epfReadCell_(freshLoan, 'Application ID') || '', 'Member ID':memberId,
      'Loan Type':epfReadCell_(freshLoan, 'Loan Type') || '', 'Entry Type':'PENALTY_WAIVER',
      'Transaction Date':new Date(),'Principal Disbursed':0,'Principal Repaid':0,'Interest Paid':0,
      'Penalty Assessed':-approvedAmount,'Penalty Paid':0,'Total Amount':0,
      'Outstanding Principal After':Number(epfReadCell_(freshLoan, 'Outstanding Principal')) || Number(epfReadCell_(freshLoan, 'Principal Outstanding')) || 0,
      'Outstanding Interest After':Number(epfReadCell_(freshLoan, 'Outstanding Interest')) || 0,
      'Outstanding Penalty After':newPenalty,'Receipt Number':'','Payment Mode':'Administrator adjustment',
      'Bank/UPI Reference':'','Verification Status':'VERIFIED','Verified By':admin.userId,
      'Remarks':'Approved waiver request ' + id + ' · Journal ' + journalId + ' · ' + remarks
    });
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const balanceRow = epfFindOpenMemberLoanByAccount_(loanTable.records, memberId, accountId);
    epfSetRecordFields_(loanTable, balanceRow, {'Outstanding Penalty':newPenalty});
    const waiverTable = epfLoanPenaltyWaiverTable_();
    const waiverRecord = waiverTable.records.find(function (row) { return String(epfReadCell_(row, 'Waiver Request ID')).trim() === id; });
    epfSetRecordFields_(waiverTable, waiverRecord, {'Request Status':'APPROVED','Approved Waiver Amount':approvedAmount,'Administrator Remarks':remarks,'Decided By':admin.userId,'Decision Date':new Date(),'Journal Entry ID':journalId,'Loan Ledger Entry ID':transactionId});
    SpreadsheetApp.flush();
    return {success:true,message:'Penalty waiver approved for ₹' + approvedAmount.toLocaleString('en-IN') + '. Recorded penalty reduced from ₹' + currentPenalty.toLocaleString('en-IN') + ' to ₹' + newPenalty.toLocaleString('en-IN') + '; the waiver was posted to the Journal and loan ledger.'};
  } catch (error) {
    try {
      const audit = epfLoanPenaltyWaiverTable_();
      const row = audit.records.find(function (item) { return String(epfReadCell_(item, 'Waiver Request ID')).trim() === id; });
      if (row && epfNormalize_(epfReadCell_(row, 'Request Status')) === 'approving') epfSetRecordFields_(audit, row, {'Request Status':'ACCOUNTING_REVIEW','Administrator Remarks':remarks + ' | ACCOUNTING REVIEW: ' + String(error.message || error).slice(0,700),'Decided By':admin.userId,'Decision Date':new Date()});
    } catch (ignoreAuditError) {}
    return {success:false,message:(error && error.message || 'Waiver approval could not be completed.') + ' The request is marked for accounting review; do not submit or approve a duplicate.'};
  }
}

function epfLoanPaymentAllocation_(memberId, details) {
  const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
  const accountId = epfRequired_(details.loanAccountId, 'Loan account ID');
  const loan = epfFindOpenMemberLoanByAccount_(loanTable.records, memberId, accountId);
  if (!loan) throw new Error('This loan account could not be matched to the member as an open account. Verify its Member ID, Loan Account ID and status in the Loans worksheet.');
  const loanProductType = String(epfReadCell_(loan, 'Loan Type') || '').trim();
  const isFestivalAdvance = loanProductType === 'Festival Advance';
  const rate = Number(epfReadCell_(loan, 'Annual Interest Rate'));
  if (!isFinite(rate) || (isFestivalAdvance ? rate !== 0 : rate <= 0) || rate > 100) throw new Error('The loan interest rate is invalid. The Society administrator must reconcile this account before posting the payment.');
  let paymentDate = epfParseLoanDate_(details.paymentDate);
  if (!paymentDate) throw new Error('Loan payment date is invalid.');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (paymentDate.getTime() > today.getTime()) throw new Error('Loan payment date cannot be in the future.');
  // Owner's decision 21-12-2026: a payment dated before a later loan payout /
  // top-up is recorded after the loan's latest entry, as a principal
  // reduction. Only an administrator's payment review can ask for it. The
  // bank date stays the payment date; only the loan rows use the later date.
  // From a bank statement line it goes there by itself (StatementFirst.js).
  let afterTopUp = null;
  epfSfPlace_(memberId, loan, details, paymentDate);
  if (details.reviewAfterTopUpBy) {
    afterTopUp = epfAfterTopUpPlacement_(memberId, accountId, loan, paymentDate, details.reviewAfterTopUpBy === 'the bank statement');
    paymentDate = afterTopUp.postingDate;
    details.loanPostingDate = Utilities.formatDate(paymentDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  }
  if(!details.reviewPreview)epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'EMI Month', 'Principal Amount', 'Interest Amount', 'Penalty Amount', 'Penalty Due', 'Total Amount', 'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks','Legacy Interest Paid','Administrator Allocation Reason']);
  const txTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
  const marker = 'Payment Intimation: ' + details.intimationId;
  const priorPosted = txTable.records.find(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
  if (priorPosted) {
    return {
      alreadyPosted: true, transactionId: epfReadCell_(priorPosted, 'Transaction ID'), loanType:loanProductType,
      interestPaid: Number(epfReadCell_(priorPosted, 'Interest Amount')) || 0,
      legacyInterestPaid: Number(epfReadCell_(priorPosted, 'Legacy Interest Paid')) || 0,
      principalPaid: Number(epfReadCell_(priorPosted, 'Principal Amount')) || 0,
      penaltyPaid: Number(epfReadCell_(priorPosted, 'Penalty Amount')) || 0,
      penaltyAdded: Number(epfReadCell_(priorPosted, 'Penalty Due')) || 0,
      outstandingPrincipal: Number(epfReadCell_(loan, 'Outstanding Principal')) || 0,
      outstandingInterest: Number(epfReadCell_(loan, 'Outstanding Interest')) || 0,
      outstandingPenalty: Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0
    };
  }
  const events = txTable.records.filter(function (row) {
    if (String(epfReadCell_(row, 'Loan Account ID')).trim() !== accountId || String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim()) return false;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    return !status || status === 'verified';
  }).map(function (row) {
    return { row: row, date: epfParseLoanDate_(epfReadCell_(row, 'Transaction Date')), type: epfNormalize_(epfReadCell_(row, 'Transaction Type')), principal: Number(epfReadCell_(row, 'Principal Amount')) || 0, interest: Number(epfReadCell_(row, 'Interest Amount')) || 0, penalty: Number(epfReadCell_(row, 'Penalty Amount')) || 0, total: Number(epfReadCell_(row, 'Total Amount')) || 0 };
  }).filter(function (event) { return event.date && event.date.getTime() <= paymentDate.getTime(); });
  const laterVerified = txTable.records.filter(function (row) {
    if (String(epfReadCell_(row, 'Loan Account ID')).trim() !== accountId || String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim()) return false;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    const date = epfParseLoanDate_(epfReadCell_(row, 'Transaction Date'));
    return (!status || status === 'verified') && date && date.getTime() > paymentDate.getTime();
  });
  if (laterVerified.length) {
    // Name the later entries so the administrator can see what blocks this one.
    const fmt = function (d) { return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'); };
    const list = laterVerified.slice(0, 4).map(function (row) {
      const amt = Number(epfReadCell_(row, 'Total Amount')) || Number(epfReadCell_(row, 'Principal Amount')) || 0;
      const rem = String(epfReadCell_(row, 'Remarks') || ''), pi = (rem.match(/Payment Intimation: (\S+?)(?:\s|\||$)/) || [])[1];
      return fmt(epfParseLoanDate_(epfReadCell_(row, 'Transaction Date'))) + ' ' + (epfReadCell_(row, 'Transaction Type') || 'entry') +
        ' ₹' + amt.toLocaleString('en-IN') + ' (' + (epfReadCell_(row, 'Transaction ID') || '') + (pi ? ', payment ' + pi : '') + ')';
    });
    const hasPayout = laterVerified.some(function (row) { return /disburs|top.?up|transfer/i.test(String(epfReadCell_(row, 'Transaction Type') || '')); });
    throw new Error('Loan ' + accountId + ' already has ' + laterVerified.length + ' verified entr' + (laterVerified.length === 1 ? 'y' : 'ies') + ' dated after this payment (' + fmt(paymentDate) + '): ' +
      list.join('; ') + (laterVerified.length > 4 ? '; …' : '') + '. A loan payment cannot be put in before a later entry, because the interest and balance after it would be wrong.' +
      (hasPayout ? ' A later loan payout / top-up is among them: the balance carried into it did not include this payment.' : ' If a later entry is this same money recorded again, remove that duplicate first.'));
  }
  const memberRecord = epfGetMemberRecord_(memberId) || {};
  const memberSnapshot = epfLegacyLoanSnapshot_(memberId, memberRecord);
  const memberSnapshotDate = memberSnapshot && memberSnapshot.valid ? epfParseLoanDate_(memberSnapshot.date) : null;
  const memberSnapshotValue = memberSnapshot && memberSnapshot.valid ? Math.max(0, Number(memberSnapshot.value) || 0) : 0;
  const openRegularLoans = epfGetMemberLoans_(memberId).filter(function (row) { return !epfIsFestivalLoan_(row); });
  const snapshotHasUniqueAccount = openRegularLoans.length === 1 && epfLoanAccountIdMatches_(epfReadCell_(openRegularLoans[0], 'Loan Account ID'), accountId);
  const accountStartDate = epfParseLoanDate_(epfReadCell_(loan, 'Disbursement Date')) || epfParseLoanDate_(epfReadCell_(loan, 'Sanction Date'));
  const loanSnapshotDate = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  const loanSnapshotPrincipal = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Principal')) || 0);
  const loanSnapshotInterest = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Interest')) || 0);
  const hasLoanSnapshot = !!(loanSnapshotDate && (loanSnapshotPrincipal > 0 || loanSnapshotInterest > 0));
  if (hasLoanSnapshot && loanSnapshotDate.getTime() > paymentDate.getTime()) throw new Error('The payment date is earlier than this loan account’s recorded balance date. Reconcile statements from the oldest date forward, or correct the loan balance date first.');
  const useMemberSnapshot = !!(!hasLoanSnapshot && memberSnapshotDate && memberSnapshotValue > 0 && snapshotHasUniqueAccount && accountStartDate &&
    accountStartDate.getTime() <= memberSnapshotDate.getTime() && String(memberSnapshot.source || '').indexOf('transferred to') < 0);
  const useLoanOpeningSnapshot = hasLoanSnapshot;
  const openingSnapshotDate = useLoanOpeningSnapshot ? loanSnapshotDate : (useMemberSnapshot ? memberSnapshotDate : null);
  const openingSnapshotPrincipal = useLoanOpeningSnapshot ? loanSnapshotPrincipal : (useMemberSnapshot ? memberSnapshotValue : 0);
  const disbursements = events.filter(function (event) {
    return (event.type.indexOf('disbursement') >= 0 || event.type.indexOf('disbursed') >= 0) &&
      (!openingSnapshotDate || event.date.getTime() > openingSnapshotDate.getTime());
  });
  if (!openingSnapshotDate && !disbursements.length) throw new Error('No verified loan disbursement transaction or dated opening balance was found. Finish the legacy loan account setup and record its outstanding balance date before posting this payment.');
  const repayments = events.filter(function (event) {
    return (event.type.indexOf('emi') >= 0 || event.type.indexOf('repayment') >= 0 || event.type.indexOf('partpayment') >= 0 || event.type.indexOf('advance') >= 0 || event.type.indexOf('foreclosure') >= 0) &&
      (!openingSnapshotDate || event.date.getTime() > openingSnapshotDate.getTime());
  });
  const localDate = function (date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); };
  let principalFromLedger = openingSnapshotDate ? openingSnapshotPrincipal : 0;
  let accruedSincePayment = 0;
  let unpaidInterestFromLedger = useLoanOpeningSnapshot ? loanSnapshotInterest : (useMemberSnapshot ? (epfMemberOpeningInterest_(memberRecord,memberSnapshotDate)||0) : 0);
  const firstCalculationDate = openingSnapshotDate
    ? new Date(openingSnapshotDate.getFullYear(), openingSnapshotDate.getMonth(), openingSnapshotDate.getDate() + 1)
    : disbursements.map(function (event) { return event.date; }).sort(function (a, b) { return a - b; })[0];
  for (let day = localDate(firstCalculationDate); day.getTime() <= paymentDate.getTime(); day.setDate(day.getDate() + 1)) {
    disbursements.forEach(function (event) { if (event.date.getTime() === day.getTime()) principalFromLedger += event.principal; });
    accruedSincePayment += principalFromLedger * rate / 100 / 365;
    repayments.filter(function (event) { return event.date.getTime() === day.getTime(); }).forEach(function (event) {
      unpaidInterestFromLedger = Math.max(0, unpaidInterestFromLedger + accruedSincePayment - event.interest);
      accruedSincePayment = 0;
      principalFromLedger = Math.max(0, principalFromLedger - event.principal);
    });
  }
  const sheetPrincipal = Number(epfReadCell_(loan, 'Outstanding Principal')) || 0;
  const currentPrincipal = Math.max(0, openingSnapshotDate ? principalFromLedger : (sheetPrincipal > 0 ? sheetPrincipal : principalFromLedger));
  const interestDueBase = Math.max(Math.round((unpaidInterestFromLedger + accruedSincePayment) * 100) / 100, Number(epfReadCell_(loan, 'Outstanding Interest')) || 0);
  // Interest the member worked out and paid that the portal never charged
  // (e.g. interest not yet booked). Only an administrator's payment review
  // can add it; it is paid as interest, never as principal.
  const extraInterest = (['FORECLOSURE','LOAN_BALANCE','CUSTOM'].indexOf(details.reviewAllocationMode) >= 0 && details.reviewExtraInterestBy &&
    Number(details.reviewExtraInterest) > 0) ? Math.round(Number(details.reviewExtraInterest) * 100) / 100 : 0;
  const interestDue = Math.round((interestDueBase + extraInterest) * 100) / 100;
  const amount = Number(details.amount) || 0;
  const oldPenalty = Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0;
  let penaltyAdded = 0;
  const loanPaymentType = epfNormalize_(details.paymentType);
  let selectedEmiMonths = [];
  let emiPenaltyAllocations = {};
  if (!afterTopUp && details.reviewAllocationMode !== 'LEGACY_INTEREST_ONLY' && details.reviewAllocationMode !== 'PENALTY_ONLY' && ['loanemi', 'advanceemi', 'partpaymentofloan', 'foreclosureofloanaccount'].indexOf(loanPaymentType) >= 0) {
    const firstEmi = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
    if (isFestivalAdvance && firstEmi) {
      const graceEnd = new Date(firstEmi.getFullYear(), firstEmi.getMonth(), firstEmi.getDate() + 3);
      if (paymentDate.getTime() > graceEnd.getTime()) {
        const totalLateDays = Math.floor((paymentDate.getTime() - graceEnd.getTime()) / 86400000);
        const alreadyAssessed = txTable.records.filter(function (row) {
          return String(epfReadCell_(row, 'Loan Account ID')).trim() === accountId && epfNormalize_(epfReadCell_(row, 'Verification Status')) === 'verified';
        }).reduce(function (sum, row) { return sum + (Number(epfReadCell_(row, 'Penalty Due')) || 0); }, 0);
        penaltyAdded = Math.max(0, totalLateDays * 100 - alreadyAssessed);
      }
    } else if (!isFestivalAdvance && ['loanemi','advanceemi'].indexOf(loanPaymentType) >= 0) {
      selectedEmiMonths = epfLoanEmiMonthKeys_(details);
      if (!selectedEmiMonths.length) throw new Error('Select at least one EMI month this payment covers.');
      const duePreview = epfLoanDueSnapshot_(memberId, loan, paymentDate);
      const dueByMonth = {};
      (duePreview.emiPenaltyMonths || []).forEach(function (item) { dueByMonth[String(item.monthKey)] = item; });
      const openMonthKeys=(duePreview.emiPenaltyMonths||[]).filter(function(item){
        const due=epfParseLoanDate_(item.dueDate);return loanPaymentType!=='loanemi'||(due&&due<=paymentDate);
      }).map(function(item){return String(item.monthKey);});
      if(selectedEmiMonths.some(function(key,index){return openMonthKeys[index]!==key;}))throw new Error('Select the oldest unpaid EMI month(s) in order. A later month cannot be paid ahead of an earlier unpaid month.');
      selectedEmiMonths.forEach(function (key) {
        const selectedMonth = dueByMonth[key];
        if (!selectedMonth) throw new Error('EMI month ' + key + ' is not unpaid for this loan on the payment date. Refresh the due panel and choose open months only.');
        const monthPenalty = Math.max(0, Number(selectedMonth.pendingPenalty) || 0);
        emiPenaltyAllocations[key] = monthPenalty;
        penaltyAdded += monthPenalty;
      });
      // Penalty follows the total overdue (LatePenalty.js): the penalty pending
      // to the payment date is assessed on whichever months really ran late,
      // not on the months this receipt happens to be booked to. Kept apart
      // from the payment (never taken from it).
      if (typeof EPF_OVERDUE_BY_TOTAL_ === 'undefined' || EPF_OVERDUE_BY_TOTAL_) {
        (duePreview.emiPenaltyMonths || []).forEach(function (item) {
          const key = String(item.monthKey), monthPenalty = Math.max(0, Number(item.pendingPenalty) || 0);
          if (!monthPenalty || emiPenaltyAllocations[key]) return;
          emiPenaltyAllocations[key] = monthPenalty;
          penaltyAdded += monthPenalty;
        });
      }
    } else if (!isFestivalAdvance && ['partpaymentofloan','foreclosureofloanaccount'].indexOf(loanPaymentType) >= 0) {
      // A general part-payment or foreclosure is not tied to one selected EMI
      // month. Assess all currently unpaid regular-loan EMI months through
      // the payment date, then apply any approved estimated waiver below.
      // A bulk-repayment loan (BulkRepayment.js) has no monthly EMI, so no
      // late EMI penalty is assessed on it.
      if (typeof epfLoanIsBulk_ !== 'function' || !epfLoanIsBulk_(loan)) {
        const duePreview = epfLoanDueSnapshot_(memberId, loan, paymentDate);
        penaltyAdded = Math.max(0, Number(duePreview.projectedPenaltyBeforeWaiver) || 0);
      }
    } else if (!isFestivalAdvance) {
      const dueDate = new Date(paymentDate.getFullYear(), paymentDate.getMonth(), 5);
      if (firstEmi && firstEmi.getTime() <= dueDate.getTime() && paymentDate.getTime() > dueDate.getTime()) {
        if (typeof epfLatePenaltyApplies_ !== 'function' || epfLatePenaltyApplies_(dueDate)) penaltyAdded = Math.round((paymentDate.getTime() - dueDate.getTime()) / 86400000) * 100;
      }
    }
  }
  const estimatedWaiverApplications = [];
  if (!isFestivalAdvance && penaltyAdded > 0) {
    const waiverRows = epfReadTable_('Loan Penalty Waiver Requests', false).records || [];
    const eligibleWaivers = waiverRows.filter(function (row) {
      return String(epfReadCell_(row, 'Member ID') || '').trim() === String(memberId || '').trim() &&
        String(epfReadCell_(row, 'Loan Account ID') || '').trim() === accountId &&
        epfNormalize_(epfReadCell_(row, 'Request Status')) === 'approvedpendingassessment' &&
        epfNormalize_(epfReadCell_(row, 'Penalty Basis')) === 'estimated';
    }).sort(function (a, b) { return new Date(epfReadCell_(a, 'Requested At') || 0).getTime() - new Date(epfReadCell_(b, 'Requested At') || 0).getTime(); });
    let penaltyToOffset = penaltyAdded;
    eligibleWaivers.forEach(function (row) {
      if (penaltyToOffset <= 0.01) return;
      const remaining = Math.max(0, Number(epfReadCell_(row, 'Approved Waiver Remaining')) || Number(epfReadCell_(row, 'Approved Waiver Amount')) || 0);
      const applied = Math.min(remaining, penaltyToOffset);
      if (applied <= 0) return;
      estimatedWaiverApplications.push({requestId:String(epfReadCell_(row, 'Waiver Request ID') || ''), amount:Math.round(applied * 100) / 100, remaining:Math.round((remaining - applied) * 100) / 100});
      penaltyToOffset -= applied;
    });
    penaltyAdded = Math.max(0, Math.round(penaltyToOffset * 100) / 100);
  }
  const penaltyDue = oldPenalty + penaltyAdded;
  if(details.reviewAllocationMode==='LEGACY_INTEREST_ONLY'){
    const available=epfReviewLegacyInterest_(memberId,loan,paymentDate,{interest:interestDueBase});
    if(available===null)throw new Error('The dated legacy interest balance could not be verified. Reconcile the opening interest before accepting.');
    if(amount>available+0.01)throw new Error('The amount exceeds the verified remaining legacy interest of ₹'+available.toLocaleString('en-IN')+'. Review the allocation.');
  }
  let interestPaid = Math.min(amount, interestDue);
  let remainder = Math.max(0, amount - interestPaid);
  // Owner's rule (20-12-2026): late penalty is assessed and stays outstanding,
  // but is NEVER taken from a payment automatically. It is collected only when
  // an administrator enters it in an "Administrator split" (CUSTOM) allocation,
  // or it is waived through the penalty-waiver requests.
  let penaltyPaid = 0;
  remainder = Math.max(0, remainder - penaltyPaid);
  let principalPaid = details.reviewAllocationMode==='LEGACY_INTEREST_ONLY'?0:Math.min(remainder, currentPrincipal);
  if(details.reviewAllocationMode==='CUSTOM'){
    const c=details.reviewCustomAllocation||{};
    if(!c.authorizedBy||String(c.reason||'').trim().length<8)throw new Error('An authorized administrator and reason are required for a custom allocation.');
    interestPaid=Number(c.interest);penaltyPaid=Number(c.penalty);principalPaid=Number(c.principal);
    if([interestPaid,penaltyPaid,principalPaid].some(function(n){return !isFinite(n)||n<0;})||
       Math.abs(interestPaid+penaltyPaid+principalPaid-amount)>0.005||
       interestPaid>interestDue+0.005||penaltyPaid>penaltyDue+0.005||principalPaid>currentPrincipal+0.005)
      throw new Error('Custom allocations must match the payment and stay within the verified balances.');
    if((principalPaid>0||penaltyPaid>0)&&interestPaid+0.005<interestDue&&c.override!==true)
      throw new Error('Clear all interest before principal, or explicitly authorize an administrator exception.');
  }
  if (details.reviewAllocationMode === 'PENALTY_ONLY') {
    // A separate payment for the late penalty alone (LatePenalty.js): nothing
    // to interest or principal, and only once the Society has decided the
    // member's waiver request.
    if (isFestivalAdvance) throw new Error('A Festival Advance has no separate late-penalty payment.');
    interestPaid = 0; principalPaid = 0; penaltyPaid = amount;
    if (penaltyPaid > penaltyDue + 0.005) throw new Error('The amount is more than the late penalty pending (₹' + penaltyDue.toLocaleString('en-IN') + ').');
  }
  if (typeof epfPenaltyPaymentCheck_ === 'function') epfPenaltyPaymentCheck_(memberId, accountId, oldPenalty, penaltyPaid, interestPaid, principalPaid, isFestivalAdvance);
  if (afterTopUp) {
    // The whole amount reduces principal. The balance carried into the top-up
    // did not count this money, so interest was charged on it meanwhile; that
    // figure is shown (and written in the remarks) for the Society to credit
    // as it decides. Nothing else is changed.
    interestPaid = 0; penaltyPaid = 0; principalPaid = Math.min(amount, currentPrincipal);
    // More than the principal left: the rest pays the interest due (and the loan closes).
    interestPaid = Math.min(Math.max(0, Math.round((amount - principalPaid) * 100) / 100), interestDue);
    const days = Math.max(0, Math.round((afterTopUp.postingDate.getTime() - afterTopUp.realDate.getTime()) / 86400000));
    afterTopUp.days = days;
    afterTopUp.interestMeanwhile = Math.round(principalPaid * rate / 100 * days / 365 * 100) / 100;
  }
  const legacyAvailable=epfReviewLegacyInterest_(memberId,loan,paymentDate,{interest:interestDueBase});
  const legacyInterestPaid=legacyAvailable===null?null:Math.round(Math.min(interestPaid,legacyAvailable)*100)/100;
  const emiMonthAllocations = {};
  if (selectedEmiMonths.length) {
    const duePreview = epfLoanDueSnapshot_(memberId, loan, paymentDate);
    const dueByMonth = {};
    (duePreview.emiPenaltyMonths || []).forEach(function (item) { dueByMonth[String(item.monthKey)] = item; });
    // A scheduled EMI already includes its interest portion. Interest is still
    // posted first to the loan ledger, but it must not be deducted again when
    // matching one receipt to the selected EMI month(s).
    let monthlyCash = Math.max(0, amount - penaltyPaid - (legacyInterestPaid||0));
    selectedEmiMonths.slice().sort().forEach(function (key) {
      const item = dueByMonth[key];
      const unpaid = Math.max(0, Number(item && item.unpaidAmount) || 0);
      const applied = Math.min(unpaid, monthlyCash);
      if (applied > 0) emiMonthAllocations[key] = Math.round(applied * 100) / 100;
      monthlyCash = Math.max(0, monthlyCash - applied);
    });
  }
  const allocation = {
    alreadyPosted: false, interestPaid: Math.round(interestPaid * 100) / 100, loanType:loanProductType,
    extraInterest: extraInterest,
    legacyInterestPaid:legacyInterestPaid,
    principalPaid: Math.round(principalPaid * 100) / 100,
    penaltyAdded: penaltyAdded, penaltyPaid: Math.round(penaltyPaid * 100) / 100,
    outstandingPrincipal: Math.round((currentPrincipal - principalPaid) * 100) / 100,
    outstandingInterest: Math.max(0, Math.round((interestDue - interestPaid) * 100) / 100),
    outstandingPenalty: Math.max(0, Math.round((penaltyDue - penaltyPaid) * 100) / 100),
    emiMonths: selectedEmiMonths,
    emiMonthAllocations: emiMonthAllocations,
    emiPenaltyAllocations: emiPenaltyAllocations,
    lateDays: penaltyAdded / 100,
    estimatedWaiverApplications:estimatedWaiverApplications,
    estimatedWaiverApplied:Math.round(estimatedWaiverApplications.reduce(function (sum, item) { return sum + item.amount; }, 0) * 100) / 100,
    afterTopUp: afterTopUp ? epfAfterTopUpSummary_(afterTopUp) : null
  };
  const unappliedAmount = amount - allocation.interestPaid - allocation.penaltyPaid - allocation.principalPaid;
  if (unappliedAmount > 0.01) throw new Error('The payment exceeds the remaining loan balance by ₹' + unappliedAmount.toLocaleString('en-IN') + (details.reviewAllocationMode ? '. If the member paid interest the portal has not charged, enter ₹' + unappliedAmount.toLocaleString('en-IN') + ' in "Legacy interest balance" on this loan component (Foreclosure, Part payment or Administrator allocation).' + (penaltyDue > 0.01 ? ' If it is the late penalty (₹' + (Math.round(penaltyDue * 100) / 100).toLocaleString('en-IN') + ' pending) and the Society has decided to collect it, choose "Administrator split" and enter it as penalty; penalty is never taken automatically.' : '') : '. Submit a foreclosure request for the exact current amount due.'));
  if (details.paymentType === 'Foreclosure of Loan Account' && (allocation.outstandingPrincipal > 0 || allocation.outstandingInterest > 0)) {
    throw new Error('Foreclosure amount is short. Principal and interest remaining after allocation: ₹' + (allocation.outstandingPrincipal + allocation.outstandingInterest).toLocaleString('en-IN') + (allocation.outstandingPenalty > 0 ? ' (late penalty ₹' + allocation.outstandingPenalty.toLocaleString('en-IN') + ' is kept separately and is not needed to close the loan).' : '.'));
  }
  // Recorded from the bank statement and nothing is left on the loan: it closes.
  if (afterTopUp && details.reviewAfterTopUpBy === 'the bank statement' && !isFestivalAdvance && allocation.outstandingPrincipal <= 0.01 && allocation.outstandingInterest <= 0.01) details.paymentType = 'Foreclosure of Loan Account';
  return allocation;
}

// Where an old payment goes when a later loan payout / top-up was recorded
// first (owner's decision 21-12-2026): after the loan's latest verified entry
// (or its recorded balance date), never in the future.
function epfAfterTopUpPlacement_(memberId, accountId, loan, realDate, anyLater) {
  const rows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true).records.filter(function (row) {
    if (String(epfReadCell_(row, 'Loan Account ID')).trim() !== accountId || String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim()) return false;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    return !status || status === 'verified';
  }).map(function (row) {
    return { date: epfParseLoanDate_(epfReadCell_(row, 'Transaction Date')), type: String(epfReadCell_(row, 'Transaction Type') || '') };
  }).filter(function (event) { return event.date; });
  const payouts = rows.filter(function (event) { return event.date.getTime() > realDate.getTime() && /disburs|top.?up|transfer/i.test(event.type); })
    .sort(function (a, b) { return a.date - b.date; });
  if (!payouts.length && !anyLater) throw new Error('"Record after the top-up" is only for a payment dated before a later loan payout / top-up on the same loan. No such payout was found on ' + accountId + ' after this payment date.');
  let posting = new Date(realDate.getTime());
  rows.forEach(function (event) { if (event.date.getTime() > posting.getTime()) posting = event.date; });
  const asOf = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  if (asOf && asOf.getTime() > posting.getTime()) posting = asOf;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (posting.getTime() > today.getTime()) throw new Error('The latest entry on ' + accountId + ' is dated after today, so this payment cannot be placed after it. Check that entry first.');
  return { realDate: new Date(realDate.getTime()), postingDate: new Date(posting.getTime()), payoutDate: payouts.length ? payouts[0].date : null, payoutType: payouts.length ? payouts[0].type : '' };
}

function epfAfterTopUpSummary_(a) {
  const fmt = function (d) { return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'); };
  return { realDate: fmt(a.realDate), postingDate: fmt(a.postingDate), payoutDate: a.payoutDate ? fmt(a.payoutDate) : '', days: a.days || 0,
    interestMeanwhile: a.interestMeanwhile || 0,
    text: 'Paid ' + fmt(a.realDate) + ', before ' + (a.payoutDate ? 'the loan ' + (/top.?up/i.test(a.payoutType) ? 'top-up' : 'payout') + ' of ' + fmt(a.payoutDate) : 'later entries of the loan') +
      '; recorded on ' + fmt(a.postingDate) + ' as a principal reduction. Interest charged meanwhile on this amount: about ₹' +
      Number(a.interestMeanwhile || 0).toLocaleString('en-IN') + ' (' + (a.days || 0) + ' days) – to be credited only if the Society decides.' };
}

function epfPostLoanPayment_(intimationId, memberId, details, receiptNumber, verifiedBy) {
  details.intimationId = intimationId;
  // An old payment placed after a later top-up (epfAfterTopUpPlacement_) uses
  // the later date on the loan rows; receipts and the Journal keep the bank date.
  const loanRowDate = function () { return details.loanPostingDate ? epfParseLoanDate_(details.loanPostingDate) : new Date(details.paymentDate); };
  epfEnsureLoanAccountLedger_();
  epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, [
    'Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'EMI Month', 'EMI Months', 'EMI Month Allocation Details', 'EMI Penalty Allocation Details',
    'Principal Amount', 'Interest Amount', 'Penalty Amount', 'Penalty Due', 'Total Amount',
    'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By',
    'Remarks', 'Accounting Status', 'New Outstanding Principal', 'New Outstanding Interest', 'New Outstanding Penalty'
  ]);
  epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Outstanding Penalty', 'Outstanding As Of Date', 'Loan Closure Date', 'Loan Closure Transaction ID', 'Loan Closure Reason', 'Loan Closed By','Opening Balance Date','Opening Principal','Legacy Interest Balance at Opening']);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    let txTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
    const marker = 'Payment Intimation: ' + intimationId;
    let transaction = txTable.records.find(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const loan = loanTable.records.find(function (row) {
      return String(epfReadCell_(row, 'Loan Account ID')).trim() === String(details.loanAccountId).trim() && String(epfReadCell_(row, 'Member ID')).trim() === String(memberId).trim();
    });
    if (!loan) throw new Error('Loan account disappeared before balances were updated.');
    let allocation;

    if (transaction && epfNormalize_(epfReadCell_(transaction, 'Accounting Status')) === 'posting') {
      allocation = {
        alreadyPosted: false,
        transactionId: epfReadCell_(transaction, 'Transaction ID'),
        loanType: String(epfReadCell_(loan, 'Loan Type') || '').trim(),
        interestPaid: Number(epfReadCell_(transaction, 'Interest Amount')) || 0,
        legacyInterestPaid: Number(epfReadCell_(transaction, 'Legacy Interest Paid')) || 0,
        principalPaid: Number(epfReadCell_(transaction, 'Principal Amount')) || 0,
        penaltyAdded: Number(epfReadCell_(transaction, 'Penalty Due')) || 0,
        penaltyPaid: Number(epfReadCell_(transaction, 'Penalty Amount')) || 0,
        outstandingPrincipal: Number(epfReadCell_(transaction, 'New Outstanding Principal')) || 0,
        outstandingInterest: Number(epfReadCell_(transaction, 'New Outstanding Interest')) || 0,
        outstandingPenalty: Number(epfReadCell_(transaction, 'New Outstanding Penalty')) || 0
      };
      epfSetRecordFields_(loanTable, loan, {
        'Outstanding Principal': allocation.outstandingPrincipal,
        'Outstanding Interest': allocation.outstandingInterest,
        'Outstanding Penalty': allocation.outstandingPenalty,
        'Outstanding As Of Date': new Date(epfReadCell_(transaction, 'Transaction Date') || details.paymentDate)
      });
      epfSetRecordFields_(txTable, transaction, { 'Accounting Status': 'POSTED', 'Verification Status': 'VERIFIED' });
    } else if (transaction) {
      allocation = {
        alreadyPosted: true,
        transactionId: epfReadCell_(transaction, 'Transaction ID'),
        interestPaid: Number(epfReadCell_(transaction, 'Interest Amount')) || 0,
        legacyInterestPaid: Number(epfReadCell_(transaction, 'Legacy Interest Paid')) || 0,
        principalPaid: Number(epfReadCell_(transaction, 'Principal Amount')) || 0,
        penaltyAdded: Number(epfReadCell_(transaction, 'Penalty Due')) || 0,
        penaltyPaid: Number(epfReadCell_(transaction, 'Penalty Amount')) || 0,
        outstandingPrincipal: Number(epfReadCell_(loan, 'Outstanding Principal')) || 0,
        outstandingInterest: Number(epfReadCell_(loan, 'Outstanding Interest')) || 0,
        outstandingPenalty: Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0
      };
    } else {
      allocation = epfLoanPaymentAllocation_(memberId, details);
      if(details.reviewExpectedBreakdown){
        const expected=details.reviewExpectedBreakdown;
        const actual={interest:allocation.interestPaid,legacyInterest:allocation.legacyInterestPaid,
          penalty:allocation.penaltyPaid,principal:allocation.principalPaid,penaltyAdded:allocation.penaltyAdded};
        if(Object.keys(actual).some(function(k){return (actual[k]==null)!==(expected[k]==null)||
          (actual[k]!=null&&Math.abs(Number(actual[k])-Number(expected[k]))>0.005);}))
          throw new Error('Loan balances changed after the allocation preview. Reconcile the saved allocation before posting.');
      }
      const closingDate=epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date'));
      const openingDate=epfParseLoanDate_(epfReadCell_(loan,'Opening Balance Date'));
      const closingInterest=epfReadCell_(loan,'Outstanding Interest');
      const legacyOpening=epfReadCell_(loan,'Legacy Interest Balance at Opening');
      if(closingDate && closingDate.getFullYear()===2026 && closingDate.getMonth()===8 && closingDate.getDate()===30 && !openingDate) {
        const closingPrincipal=epfReadCell_(loan,'Outstanding Principal');
        if(closingPrincipal!=='' && closingPrincipal!=null && Number.isFinite(Number(closingPrincipal)) && Number(closingPrincipal)>=0)
          epfSetRecordFields_(loanTable,loan,{'Opening Balance Date':new Date(2026,9,1),'Opening Principal':Number(closingPrincipal)});
      }
      if(closingDate&&closingDate.getFullYear()===2026&&closingDate.getMonth()===8&&closingDate.getDate()===30&&
          (!openingDate||(openingDate.getFullYear()===2026&&openingDate.getMonth()===9&&openingDate.getDate()===1))&&
          (legacyOpening===''||legacyOpening==null)&&closingInterest!==''&&closingInterest!=null&&
          Number.isFinite(Number(closingInterest))&&Number(closingInterest)>=0){
        epfSetRecordFields_(loanTable,loan,{'Opening Balance Date':new Date(2026,9,1),'Legacy Interest Balance at Opening':Number(closingInterest)});
      }
      const transactionId = epfNewId_('LTX');
      const transactionType = details.paymentType === 'Loan EMI' ? 'EMI Payment'
        : (details.paymentType === 'Advance EMI' ? 'Advance EMI Payment'
          : (details.paymentType === 'Part Payment of Loan' ? 'Part Payment' : 'Foreclosure Payment'));
      epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, {
        'Transaction ID': transactionId, 'Loan Account ID': details.loanAccountId, 'Member ID': memberId,
        'Transaction Date': loanRowDate(), 'Transaction Type': transactionType, 'EMI Month':(allocation.emiMonths||[])[0]||details.emiMonth,
        'EMI Months':(allocation.emiMonths||[]).join(', '), 'EMI Month Allocation Details':JSON.stringify(allocation.emiMonthAllocations||{}),
        'EMI Penalty Allocation Details':JSON.stringify(allocation.emiPenaltyAllocations||{}),
        'Principal Amount': allocation.principalPaid, 'Interest Amount': allocation.interestPaid,
        'Legacy Interest Paid':allocation.legacyInterestPaid==null?'':allocation.legacyInterestPaid,
        'Administrator Allocation Reason':details.reviewCustomAllocation?details.reviewCustomAllocation.reason:'',
        'Penalty Amount': allocation.penaltyPaid, 'Penalty Due': allocation.penaltyAdded,
        'Total Amount': Number(details.amount), 'Receipt Number': receiptNumber,
        'Payment Mode': details.paymentMode, 'Bank/UPI Reference': details.reference,
        'Verification Status': 'PENDING', 'Verified By': verifiedBy,
        'Accounting Status': 'POSTING', 'New Outstanding Principal': allocation.outstandingPrincipal,
        'New Outstanding Interest': allocation.outstandingInterest, 'New Outstanding Penalty': allocation.outstandingPenalty,
        'Remarks': marker + (allocation.afterTopUp?' | '+allocation.afterTopUp.text+' Approved by '+details.reviewAfterTopUpBy:'') + (details.reviewAllocationMode==='LEGACY_INTEREST_ONLY'?' | Legacy interest only':'') + (details.reviewAllocationMode==='PENALTY_ONLY'?' | Late penalty only (separate payment)':'') + (allocation.extraInterest?' | Legacy interest balance ₹' + allocation.extraInterest + ' ' + epfExtraInterestPeriodText_(details.reviewExtraInterestFrom, details.reviewExtraInterestTo) + ' by ' + details.reviewExtraInterestBy:'') + ' | Late days: ' + allocation.lateDays + ' | Penalty assessed: ₹' + allocation.penaltyAdded + (allocation.estimatedWaiverApplied ? ' | Approved estimated waiver applied: ₹' + allocation.estimatedWaiverApplied : '')
      });
      allocation.transactionId = transactionId;
      transaction = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true).records.find(function (row) { return String(epfReadCell_(row, 'Transaction ID')) === transactionId; });
      epfSetRecordFields_(loanTable, loan, {
        'Outstanding Principal': allocation.outstandingPrincipal,
        'Outstanding Interest': allocation.outstandingInterest,
        'Outstanding Penalty': allocation.outstandingPenalty,
        'Outstanding As Of Date': loanRowDate()
      });
      if (transaction) epfSetRecordFields_(txTable, transaction, { 'Accounting Status': 'POSTED', 'Verification Status': 'VERIFIED' });
    }

    if (epfNormalize_(details.paymentType) === 'foreclosureofloanaccount' &&
        Number(allocation.outstandingPrincipal || 0) <= 0.01 &&
        Number(allocation.outstandingInterest || 0) <= 0.01) {
      const closedOn=epfParseLoanDate_(details.loanPostingDate||details.paymentDate)||new Date();
      const transactionId=String(allocation.transactionId||epfReadCell_(transaction,'Transaction ID')||'').trim();
      epfSetRecordFields_(loanTable,loan,{'Loan Status':'CLOSED','Loan Closure Date':closedOn,'Loan Closure Transaction ID':transactionId,'Loan Closure Reason':Number(allocation.outstandingPenalty||0)>0.01?'Foreclosure payment verified; principal and interest settled. Late penalty ₹'+Number(allocation.outstandingPenalty).toLocaleString('en-IN')+' kept pending for the Society to decide (collect or waive).':'Foreclosure payment verified; principal, interest and penalty settled.','Loan Closed By':String(verifiedBy||'')});
      allocation.loanClosed=true;
      allocation.loanClosureDate=Utilities.formatDate(closedOn,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMM yyyy');
    }

    allocation.lateDays = (Number(allocation.penaltyAdded) + Number(allocation.estimatedWaiverApplied || 0)) / 100;
    const accountApplicationId = String(epfReadCell_(loan, 'Application ID') || '').trim() || (epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (app) {
      return String(epfReadCell_(app, 'Loan Account ID') || '').trim() === String(details.loanAccountId).trim();
    }).map(function (app) { return epfReadCell_(app, 'Application ID'); })[0] || '');
    epfWriteLoanAccountLedgerEntry_({
      'Ledger Entry ID': allocation.transactionId,
      'Loan Account ID': details.loanAccountId,
      'Application ID': accountApplicationId,
      'Member ID': memberId,
      'Loan Type': allocation.loanType || epfReadCell_(loan, 'Loan Type') || '',
      'Entry Type': 'REPAYMENT',
      'Transaction Date': loanRowDate(),
      'Principal Disbursed': 0,
      'Principal Repaid': Number(allocation.principalPaid) || 0,
      'Interest Paid': Number(allocation.interestPaid) || 0,
      'Penalty Assessed': Number(allocation.penaltyAdded) || 0,
      'Penalty Paid': Number(allocation.penaltyPaid) || 0,
      'Total Amount': Number(details.amount) || 0,
      'Outstanding Principal After': Number(allocation.outstandingPrincipal) || 0,
      'Outstanding Interest After': Number(allocation.outstandingInterest) || 0,
      'Outstanding Penalty After': Number(allocation.outstandingPenalty) || 0,
      'Receipt Number': receiptNumber,
      'Payment Mode': details.paymentMode || '',
      'Bank/UPI Reference': details.reference || '',
      'Verification Status': 'VERIFIED',
      'Verified By': verifiedBy,
      'Remarks': (epfReadCell_(transaction, 'Transaction Type') || 'Loan repayment') + ' | Payment Intimation: ' + intimationId
    }, true);
    const allocationTable = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false);
    if (allocationTable.sheet) {
      const record = allocationTable.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')).trim() === String(intimationId).trim(); });
      if (record) epfSetRecordFields_(allocationTable, record, {
        'Principal Amount': allocation.principalPaid, 'Interest Amount': allocation.interestPaid,
        'Penalty Amount': allocation.penaltyPaid, 'Accounting Status': 'POSTED',
        'Accounting Reference': allocation.transactionId, 'Remarks': 'Late penalty assessed: ₹' + allocation.penaltyAdded + (allocation.estimatedWaiverApplied ? '; approved estimated waiver applied: ₹' + allocation.estimatedWaiverApplied : '')
      });
    }
    if (allocation.estimatedWaiverApplications && allocation.estimatedWaiverApplications.length) {
      const waiverTable = epfLoanPenaltyWaiverTable_();
      allocation.estimatedWaiverApplications.forEach(function (item) {
        const waiverRecord = waiverTable.records.find(function (row) { return String(epfReadCell_(row, 'Waiver Request ID')).trim() === item.requestId; });
        if (!waiverRecord) throw new Error('The payment was posted, but approved estimated waiver ' + item.requestId + ' could not be reconciled. Administrator review is required.');
        epfSetRecordFields_(waiverTable, waiverRecord, {
          'Approved Waiver Remaining':item.remaining,
          'Request Status':item.remaining <= 0.01 ? 'APPLIED' : 'APPROVED_PENDING_ASSESSMENT',
          'Waiver Applied Transaction ID':allocation.transactionId,
          'Administrator Remarks':String(epfReadCell_(waiverRecord, 'Administrator Remarks') || '') + ' | Applied ₹' + item.amount.toLocaleString('en-IN') + ' to transaction ' + allocation.transactionId
        });
      });
    }
    details.paymentBreakdown = allocation;
    return allocation;
  } finally { lock.releaseLock(); }
}

function epfIsLoanRepaymentPaymentType_(paymentType) {
  return ['loanemi', 'advanceemi', 'partpaymentofloan', 'foreclosureofloanaccount'].indexOf(epfNormalize_(paymentType)) >= 0;
}

function epfUpdateLoanPaymentReceipt_(intimationId, receiptNumber) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
  const marker = 'Payment Intimation: ' + intimationId;
  const transaction = table.records.find(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
  if (!transaction) throw new Error('Loan payment was posted, but its Loan Transactions row could not be linked to the receipt. Reconcile this intimation before retrying.');
  epfSetRecordFields_(table, transaction, { 'Receipt Number': receiptNumber });
  const ledger = epfEnsureLoanAccountLedger_();
  const ledgerEntry = ledger.records.find(function (row) { return String(epfReadCell_(row, 'Ledger Entry ID')).trim() === String(epfReadCell_(transaction, 'Transaction ID')).trim(); });
  if (ledgerEntry) epfSetRecordFields_(ledger, ledgerEntry, { 'Receipt Number': receiptNumber });
}

function epfCommitVerifiedPayment_(intimationId, memberId, details, adminUser) {
  let receiptNumber;
  if (epfIsLoanRepaymentPaymentType_(details.paymentType) && Number(details.amount) > 0) {
    details.paymentBreakdown = epfPostLoanPayment_(intimationId, memberId, details, 'Pending receipt – ' + intimationId, adminUser);
    receiptNumber = epfReceiptFromIntimation_(intimationId, memberId, details, adminUser);
    epfUpdateLoanPaymentReceipt_(intimationId, receiptNumber);
  } else {
    receiptNumber = epfReceiptFromIntimation_(intimationId, memberId, details, adminUser);
  }
  if (Number(details.creditAmount) > 0) {
    epfRecordPaymentCredit_(memberId, details.paymentType, intimationId, details.creditAmount, details.originalPaymentType || details.paymentType, adminUser, details.categoryChangeReason || 'Unapplied amount retained for the same payment category.');
  }
  if (details.paymentType === 'Loan Processing Fee' && Number(details.appliedAmount) > 0) {
    epfMarkProcessingFeeReceived_(details.loanApplicationId, receiptNumber, adminUser, Number(details.appliedAmount));
  }
  if (details.paymentType === 'Post-Disbursement Document Delay Penalty' && Number(details.appliedAmount) > 0) {
    epfSetPostDisbursementPenaltyStatus_(intimationId, 'VERIFIED', receiptNumber, adminUser, details.loanApplicationId);
  }
  try {
    const receiptTable = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
    const marker = 'Intimation ID: ' + intimationId;
    const receiptRows = receiptTable.records.filter(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
    const cashReceived = Number(details.totalReceivedAmount) || Number(details.amount) || 0;
    const priorCreditUsed = Number(details.priorCreditUsed) || 0;
    const journalTotal = cashReceived + priorCreditUsed;
    const journalId = epfPostReceiptJournal_('PAYMENT_INTIMATION', intimationId, receiptRows, journalTotal, details.paymentMode, details.reference, memberId, details.loanAccountId, details.loanApplicationId, adminUser, cashReceived, priorCreditUsed, details.paymentType);
    epfConsumePaymentCredits_(memberId, details.paymentType, intimationId, details.priorCreditApplications, adminUser);
    epfSetAccountingStatus_(EPF_PORTAL_SHEETS.RECEIPTS, 'Receipt Number', '', 'POSTED', journalId, marker);
    epfSetAccountingStatus_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, 'Intimation ID', intimationId, 'POSTED', journalId);
    details.journalId = journalId;
    epfPostUnpaidShareFee_(intimationId, memberId, details, adminUser);
  } catch (journalError) {
    details.journalWarning = journalError.message || 'Journal posting needs reconciliation.';
    try { epfSetAccountingStatus_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, 'Intimation ID', intimationId, 'JOURNAL PENDING', '', ''); } catch (ignore) {}
    if (Number(details.priorCreditUsed) > 0) throw new Error('The receipt was prepared, but the existing member credit could not be fully posted and consumed. The payment remains pending for safe reconciliation: ' + details.journalWarning);
  }
  return receiptNumber;
}

function epfReconsiderRejectedPaymentIntimation(token, recordId, source, remarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const note = epfLimit_(epfRequired_(remarks, 'Reconsideration note'), 1000, 'Reconsideration note');
    if (String(source || '').toUpperCase() === 'NEW_MEMBERSHIP') {
      const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, ['Application ID', 'Payment Intimation Status', 'Payment Intimation Remarks', 'Payment Reviewed By', 'Payment Review Date', 'Reconsideration History']);
      const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(recordId).trim(); });
      if (!application || epfNormalize_(epfReadCell_(application, 'Payment Intimation Status')) !== 'rejected') throw new Error('Only a rejected new-membership payment intimation can be reopened.');
      const marker = 'Application ID: ' + recordId;
      const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.filter(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
      if (receipts.length) throw new Error('Receipts already exist for this payment. Reconcile them before reconsidering it to avoid duplicate accounting.');
      const priorReason = String(epfReadCell_(application, 'Payment Intimation Remarks') || '').trim();
      const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm');
      const oldHistory = String(epfReadCell_(application, 'Reconsideration History') || '').trim();
      const history = (oldHistory ? oldHistory + '\n' : '') + timestamp + ' | Reopened by ' + admin.userId + ' | Note: ' + note + (priorReason ? ' | Prior rejection: ' + priorReason : '');
      epfSetRecordFields_(table, application, { 'Payment Intimation Status': 'PENDING', 'Payment Intimation Remarks': 'Reopened for Society review. ' + note, 'Payment Reviewed By': '', 'Payment Review Date': '', 'Reconsideration History': history });
      const email = String(epfReadCell_(application, 'Email ID') || '').trim();
      if (email) { try { const url = ScriptApp.getService().getUrl() || ''; epfSendSocietyEmail_({ to: email, subject: 'EPF Society payment intimation reopened – ' + recordId, body: 'Your new-membership payment intimation for application ' + recordId + ' has been reopened for Society reconsideration. The Society will review the existing payment details again; do not create a duplicate application or payment intimation. If the Society needs a correction, it will contact you.\n\nSociety note: ' + note + (url ? '\n\nPortal: ' + url : '') }); } catch (ignore) {} }
      return { success: true, message: 'New-membership payment intimation reopened as Pending. The applicant can review and submit corrected details.' };
    }
    epfPnOne_(recordId, source);
    const isIntimation = String(source || '').toUpperCase() === 'INTIMATION';
    const sheetName = isIntimation ? EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS : EPF_PORTAL_SHEETS.MEMBER_REQUESTS;
    const keyField = isIntimation ? 'Intimation ID' : 'Request ID';
    const statusField = isIntimation ? 'Verification Status' : 'Request Status';
    const table = epfEnsureColumns_(sheetName, isIntimation ? ['Reconsideration History', 'Verification Remarks', 'Verified By', 'Verification Date'] : ['Reconsideration History', 'Verification Remarks', 'Decision By', 'Decision Date']);
    const record = table.records.find(function (row) { return String(epfReadCell_(row, keyField)).trim() === String(recordId).trim(); });
    if (!record || ['rejected', 'correctionrequested'].indexOf(epfNormalize_(epfReadCell_(record, statusField))) < 0) throw new Error('Only a payment that was rejected or sent back to the member can be reopened.');
    const memberId = String(epfReadCell_(record, 'Member ID') || '').trim();
    if (isIntimation || String(source || '').toUpperCase() === 'REQUEST') {
      const marker = 'Intimation ID: ' + recordId;
      const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.filter(function (row) { return String(epfReadCell_(row, 'Remarks')).indexOf(marker) >= 0; });
      if (receipts.length) throw new Error('A receipt already exists for this payment. Reconcile the existing receipt before reconsidering it to avoid duplicate accounting.');
    }
    const priorReason = String(epfReadCell_(record, isIntimation ? 'Verification Remarks' : 'Verification Remarks') || epfReadCell_(record, 'Remarks') || '').trim();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm');
    const oldHistory = String(epfReadCell_(record, 'Reconsideration History') || '').trim();
    const history = (oldHistory ? oldHistory + '\n' : '') + timestamp + ' | Reopened by ' + admin.userId + ' | Note: ' + note + (priorReason ? ' | Prior rejection: ' + priorReason : '');
    const updates = { 'Reconsideration History': history, [statusField]: 'PENDING', 'Verification Remarks': 'Reopened for Society review. ' + note };
    if (isIntimation) Object.assign(updates, { 'Verified By': '', 'Verification Date': '' });
    else Object.assign(updates, { 'Decision By': '', 'Decision Date': '' });
    epfSetRecordFields_(table, record, updates);
    if (isIntimation) epfSetPostDisbursementPenaltyStatus_(recordId, 'PENDING_PAYMENT_VERIFICATION', '', '', '');
    else {
      const requestDetails = epfTransactionDetails_(record);
      if (requestDetails.paymentType === 'Post-Disbursement Document Delay Penalty') epfSetPostDisbursementPenaltyStatus_(recordId, 'PENDING_PAYMENT_VERIFICATION', '', '', requestDetails.loanApplicationId);
    }
    const member = epfGetMemberRecord_(memberId);
    const email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || '').trim();
    if (email) {
      try { const link = isIntimation ? epfPaymentLinkFor_(recordId, memberId, email) : null; epfSendSocietyEmail_({ to: email, subject: 'EPF Society payment intimation reopened – ' + recordId, actionLink: link, body: 'Your payment intimation ' + recordId + ' has been reopened for Society reconsideration. You do not need to submit a duplicate payment intimation. The Society will review the existing submission again.\n\nSociety note: ' + note + epfPaymentLinkLines_(link).join('\n') }); } catch (ignore) {}
    }
    return { success: true, message: 'Payment intimation reopened as Pending. The existing record will be reviewed again; no duplicate receipt was created.' };
  } catch (error) { return { success: false, message: error.message || 'Payment could not be reopened.' }; }
}

function epfSetPostDisbursementPenaltyStatus_(intimationId, status, receiptNumber, adminUser, linkedApplicationId) {
  const allocationTable = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false);
  const allocation = allocationTable.sheet && allocationTable.records.find(function (row) {
    return String(epfReadCell_(row, 'Intimation ID')).trim() === String(intimationId).trim() && epfNormalize_(epfReadCell_(row, 'Payment Category')) === 'postdisbursementdocumentdelaypenalty';
  }) || {};
  const applicationId = String(epfReadCell_(allocation, 'Loan Application ID') || linkedApplicationId || '').trim();
  if (!applicationId) return;
  const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Post-Disbursement Penalty Status', 'Post-Disbursement Penalty Receipt Number', 'Post-Disbursement Penalty Verified By', 'Post-Disbursement Penalty Verification Date']);
  const application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === applicationId; });
  if (application) epfSetRecordFields_(appTable, application, {
    'Post-Disbursement Penalty Status': status,
    'Post-Disbursement Penalty Receipt Number': receiptNumber || '',
    'Post-Disbursement Penalty Verified By': adminUser || '',
    'Post-Disbursement Penalty Verification Date': status === 'VERIFIED' ? new Date() : ''
  });
}

function epfExtractPaymentProofText(token, intimationId) {
  epfRequireAdmin_(token);
  const table=epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS,true);
  const record=table.records.find(function(row){return String(epfReadCell_(row,'Intimation ID')||'').trim()===String(intimationId||'').trim();});
  if(!record)throw new Error('Payment intimation not found. Refresh the administrator queue.');
  const proofUrl=String(epfReadCell_(record,'Payment Proof URL')||'').trim();
  const idMatch=proofUrl.match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})/);
  const fileId=idMatch&&(idMatch[1]||idMatch[2]);
  if(!fileId)throw new Error('This intimation has no readable Society Drive receipt file.');
  const file=DriveApp.getFileById(fileId),mime=String(file.getMimeType()||'').toLowerCase();
  if(['application/pdf','image/jpeg','image/png'].indexOf(mime)<0)throw new Error('OCR supports only the submitted PDF, JPG, or PNG proof files.');
  if(file.getSize()>5*1024*1024)throw new Error('This proof file is larger than the 5 MB OCR limit.');
  const parentFolders=file.getParents();let inSocietyProofFolder=false;
  while(parentFolders.hasNext())if(parentFolders.next().getName()==='EPF Society Payment Proofs')inSocietyProofFolder=true;
  if(!inSocietyProofFolder)throw new Error('The stored proof is outside the Society payment-proof folder. OCR was not run.');
  let temporaryDocId='';
  try{
    const converted=epfDriveFilesCreate_({name:'TEMP_PAYMENT_OCR_'+epfNewId_('OCR'),mimeType:'application/vnd.google-apps.document'},file.getBlob(),{ocrLanguage:'en',fields:'id'});
    temporaryDocId=String(converted&&converted.id||'');
    if(!temporaryDocId)throw new Error('Google Drive did not create an OCR document.');
    let extracted='';
    for(let attempt=0;attempt<3&&!extracted;attempt++){
      try{extracted=DocumentApp.openById(temporaryDocId).getBody().getText().trim();}
      catch(readError){if(attempt===2)throw readError;Utilities.sleep(500);}
    }
    if(!extracted)throw new Error('No readable text was found. Open the proof image/PDF and review it manually.');
    return {success:true,fileName:file.getName(),text:extracted.slice(0,12000),message:'OCR text is a reading aid only. Compare amount, date, reference, payee, and bank-statement credit before verifying.'};
  }catch(error){
    if(String(error.message||'').indexOf('Drive is not defined')>=0)throw new Error('Enable the Google Drive advanced service in the Apps Script project, then authorize it.');
    throw new Error('Receipt text extraction failed: '+(error.message||'unknown OCR error'));
  }finally{
    if(temporaryDocId)try{DriveApp.getFileById(temporaryDocId).setTrashed(true);}catch(ignoreTempCleanupError){}
  }
}

function epfPaymentVerificationCategories_() {
  return ['Share Contribution', 'Loan Processing Fee', 'Loan EMI', 'Advance EMI', 'Part Payment of Loan', 'Foreclosure of Loan Account', 'Post-Disbursement Document Delay Penalty', 'Share Fee Due', 'Other'];
}

function epfPreparePaymentVerificationDetails_(details, memberId, totalAmount, requestedApplied, selectedCategory, categoryChangeReason) {
  const prepared = Object.assign({}, details || {});
  const originalCategory = String(prepared.paymentType || 'Other').trim();
  const finalCategory = String(selectedCategory || originalCategory).trim();
  if (epfPaymentVerificationCategories_().indexOf(finalCategory) < 0) throw new Error('Choose a payment category from the administrator list.');
  const changed = epfNormalize_(finalCategory) !== epfNormalize_(originalCategory);
  const changeReason = String(categoryChangeReason || '').trim();
  if (changed && changeReason.length < 8) throw new Error('Record at least 8 characters explaining why the payment category is being changed.');
  const received = Math.round((Number(totalAmount) || Number(prepared.amount) || 0) * 100) / 100;
  if (!(received > 0)) throw new Error('The payment amount is missing or invalid.');
  const availableCredit = prepared.reviewAllocationMode ? 0 : epfPaymentCreditBalance_(memberId, finalCategory, prepared.loanApplicationId);
  let requested = requestedApplied == null || String(requestedApplied).trim() === '' ? received : Number(requestedApplied);
  if (finalCategory === 'Share Contribution' && !prepared.reviewAllocationMode && Math.abs(requested - received) < 0.01) {
    // Part payment towards shares: all of it is kept. The payment that completes it uses the kept part too.
    const wholeShares = (Number(prepared.shareValueAmount) || 0) + (Number(prepared.shareFeeAmount) || 0);
    if (!(Number(prepared.numberOfShares) > 0)) requested = 0;
    else if (wholeShares > received + 0.01 && received + availableCredit + 0.01 >= wholeShares) requested = wholeShares;
  }
  if (!isFinite(requested) || requested < 0 || requested > received + availableCredit + 0.01) throw new Error('The amount applied to the selected category cannot exceed the verified cash plus the available credit in that same head.');
  if (finalCategory === 'Loan Processing Fee') {
    const currentDue = epfCurrentProcessingFeeDue_(prepared.loanApplicationId, memberId);
    requested = Math.min(requested, currentDue);
  }
  let delayPenaltyDue = 0;
  if (finalCategory === 'Post-Disbursement Document Delay Penalty') {
    delayPenaltyDue = epfCurrentPostDisbursementPenaltyDue_(prepared.loanApplicationId, memberId);
    requested = Math.min(requested, delayPenaltyDue);
  }
  const creditApplications = prepared.reviewAllocationMode ? [] : epfPlanPaymentCreditUse_(memberId, finalCategory, requested, prepared.loanApplicationId);
  const priorCreditUsed = creditApplications.reduce(function (sum, item) { return sum + Number(item.amount || 0); }, 0);
  const cashApplied = Math.min(received, Math.max(0, requested - priorCreditUsed));
  const totalApplied = Math.round((priorCreditUsed + cashApplied) * 100) / 100;
  if (finalCategory === 'Share Contribution' && requested > 0) {
    const shares = Number(prepared.numberOfShares) || 0;
    const shareTotal = Number(prepared.shareValueAmount) + Number(prepared.shareFeeAmount);
    if (!(shares > 0) || Math.abs(requested - shareTotal) > 0.01) throw new Error('To post a share purchase, the saved number of shares and full share-plus-fee amount must match. Otherwise record the payment as a Share Contribution credit by setting the applied amount to ₹0.');
    if (totalApplied + 0.01 < shareTotal) throw new Error('The cash payment plus available Share Contribution credit does not cover the complete share purchase and fee. Keep the payment as a credit until the full amount is available.');
  }
  if (finalCategory === 'Post-Disbursement Document Delay Penalty' && requested > 0 && totalApplied + 0.01 < delayPenaltyDue) throw new Error('The verified cash plus same-head credit does not cover the full delay penalty. Apply ₹0 to keep this payment as a credit, or resolve the remaining penalty balance before verifying it as paid.');
  if (['loanemi', 'advanceemi', 'partpaymentofloan', 'foreclosureofloanaccount'].indexOf(epfNormalize_(finalCategory)) >= 0 && requested > 0 && !String(prepared.loanAccountId || '').trim()) throw new Error('The selected loan payment category requires its Loan Account ID. Correct the category or reconcile the account reference first.');
  if (finalCategory === 'Post-Disbursement Document Delay Penalty' && requested > 0 && !String(prepared.loanApplicationId || '').trim()) throw new Error('The selected document-delay penalty category requires its loan application ID. Correct the category or reconcile the application reference first.');
  prepared.originalPaymentType = originalCategory;
  prepared.paymentType = finalCategory;
  prepared.totalReceivedAmount = received;
  prepared.appliedAmount = totalApplied;
  prepared.cashAppliedAmount = cashApplied;
  prepared.priorCreditUsed = priorCreditUsed;
  prepared.priorCreditApplications = creditApplications;
  prepared.amount = totalApplied;
  prepared.creditAmount = Math.round((received - cashApplied) * 100) / 100;
  prepared.categoryChangeReason = changed ? changeReason : '';
  return prepared;
}

// bankRowId: the bank line the administrator chose, when the reference alone did not find it (BankProof.js).
function epfReviewPaymentIntimation(token, recordId, status, remarks, source, selectedCategory, categoryChangeReason, amountApplied, reviewEdits, bankRowId) {
  try {
    const admin = epfRequireAdmin_(token);
    epfPnOne_(recordId,source);
    epfAssertNoStartedPaymentPlan_(recordId,source);
    const reviewOriginal=reviewEdits?epfReviewPaymentOriginal_(recordId,source).original:null;
    const normalizedStatus = epfNormalize_(status) === 'verified' ? 'VERIFIED' : (epfNormalize_(status) === 'rejected' ? 'REJECTED' : '');
    if (!normalizedStatus) throw new Error('Choose Verified or Rejected.');
    if (normalizedStatus === 'REJECTED' && String(remarks || '').trim().length < 5) throw new Error('Write the reason for the rejection. It is kept with the payment and the member can see it.');
    let bankHit = null;
    if (String(source).toUpperCase() === 'INTIMATION') {
      const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true);
      const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')) === String(recordId); });
      if (!record) throw new Error('Payment intimation was not found.');
      const existingStatus = epfNormalize_(epfReadCell_(record, 'Verification Status'));
      if (existingStatus === 'verified' && normalizedStatus === 'VERIFIED') return { success: true, message: 'This payment was already verified. No second receipt was created; refresh the queue.' };
      // A payment the member was asked to edit (PaymentReviewRound.js) can still be rejected while waiting.
      const waitingCorrection = existingStatus === 'correctionrequested' && normalizedStatus === 'REJECTED';
      if (!waitingCorrection && ['pending','pendingverification','submitted','underreview'].indexOf(existingStatus) < 0) throw new Error('This payment is no longer pending. Refresh the queue and check its recorded status before taking action.');
      const wasAlreadyVerified = existingStatus === 'verified';
      let emailResult = null;
      let receiptNumber = '';
      let details = {};
      if (normalizedStatus === 'VERIFIED') {
        const allocations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, true).records;
        const allocation = allocations.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')) === String(recordId); }) || {};
        const originalCategory = String(epfReadCell_(allocation, 'Payment Category') || 'Other').trim();
        const requestedCategory = String(selectedCategory || originalCategory).trim();
        if (requestedCategory === 'Loan Processing Fee') epfApplyLoanProcessingFeeCredits_(String(epfReadCell_(record, 'Member ID')), epfReadCell_(allocation, 'Loan Application ID'), admin.userId);
        const paymentInput = {
          paymentType: originalCategory, loanAccountId: epfReadCell_(allocation, 'Loan Account ID'),
          paymentDate: epfReadCell_(record, 'Payment Date'), amount: epfReadCell_(record, 'Total Amount'),
          paymentMode: epfReadCell_(record, 'Payment Mode'), reference: epfReadCell_(record, 'UPI Transaction ID / UTR'), proofUrl: epfReadCell_(record, 'Payment Proof URL'),
          numberOfShares: epfReadCell_(allocation, 'Number of Shares'),
          documentDelayDays: Number(epfReadCell_(allocation, 'Document Delay Days')) || 0,
          shareValueAmount: Number(epfReadCell_(allocation, 'Share Contribution')) || (Number(epfReadCell_(allocation, 'Number of Shares')) * 100),
          shareFeeAmount: String(epfReadCell_(allocation, 'Share Fee')).trim() === '' ? Number(epfReadCell_(allocation, 'Number of Shares')) * 5 : Number(epfReadCell_(allocation, 'Share Fee')) || 0,
          loanApplicationId: epfReadCell_(allocation, 'Loan Application ID'),
          emiMonth: epfReadCell_(allocation, 'EMI Month'),
          emiMonths: epfReadCell_(allocation, 'EMI Months'),
          reviewAllocationMode:epfReadCell_(allocation,'Loan Allocation Mode')||''
        };
        const reviewMember=String(epfReadCell_(record,'Member ID'));
        const input=epfApplyPaymentReviewEdits_(paymentInput,reviewMember,reviewEdits);
        bankHit=epfBpRequire_(admin,epfBpEdited_(record,reviewEdits?input:null),bankRowId);
        details=epfPreparePaymentVerificationDetails_(input,reviewMember,reviewEdits?input.amount:epfReadCell_(record,'Total Amount'),
          reviewEdits?input.amount:amountApplied,reviewEdits?input.paymentType:(selectedCategory||originalCategory),reviewEdits?reviewEdits.reason:categoryChangeReason);
        if(reviewEdits){
          details.originalPaymentType=reviewOriginal.category;
          details.categoryChangeReason=String(reviewEdits.reason).trim();
          details.adminReview={original:reviewOriginal,accepted:epfPaymentReviewAccepted_(input),reason:String(reviewEdits.reason).trim()};
          epfStorePaymentReviewAudit_(recordId,source,reviewOriginal,details.adminReview.accepted,details.adminReview.reason,admin.userId,'PREPARED');
        }
        receiptNumber = epfCommitVerifiedPayment_(recordId, reviewMember, details, admin.userId);
        if(reviewEdits)epfStorePaymentReviewAudit_(recordId,source,reviewOriginal,details.adminReview.accepted,details.adminReview.reason,admin.userId,'ACCEPTED');
        const allocationTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, ['Original Payment Category', 'Category Change Reason', 'Category Changed By', 'Category Changed Date', 'Applied Amount', 'Credit Amount']);
        const savedAllocation = allocationTable.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')) === String(recordId); });
        if (savedAllocation) epfSetRecordFields_(allocationTable, savedAllocation, {
          'Payment Category': details.paymentType,
          'Loan Account ID':details.loanAccountId||'','EMI Month':details.emiMonth||'','EMI Months':JSON.stringify(details.emiMonths||[]),
          'Original Payment Category': details.originalPaymentType,
          'Category Change Reason': details.categoryChangeReason,
          'Category Changed By': details.categoryChangeReason ? admin.userId : '',
          'Category Changed Date': details.categoryChangeReason ? new Date() : '',
          'Applied Amount': details.appliedAmount,
          'Credit Amount': details.creditAmount
        });
        epfSetRecordFields_(table, record, { 'Verification Status': normalizedStatus, 'Verified By': admin.userId, 'Verification Date': new Date(), 'Verification Remarks': epfLimit_(remarks, 1000, 'Remarks') });
        SpreadsheetApp.flush();
        const confirmed = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true).records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID')) === String(recordId); });
        if (!confirmed || epfNormalize_(epfReadCell_(confirmed, 'Verification Status')) !== 'verified') throw new Error('Receipt ' + receiptNumber + ' was created, but the payment status did not save as Verified. Check the Payment Intimations row before retrying.');
        if (!wasAlreadyVerified) emailResult = epfSendPaymentConfirmationEmail_(String(epfReadCell_(record, 'Member ID')), receiptNumber, details, false, recordId);
      } else {
        epfSetRecordFields_(table, record, { 'Verification Status': normalizedStatus, 'Verified By': admin.userId, 'Verification Date': new Date(), 'Verification Remarks': epfLimit_(remarks, 1000, 'Remarks') });
        epfSetPostDisbursementPenaltyStatus_(recordId, 'REJECTED', '', admin.userId);
      }
      if (normalizedStatus === 'REJECTED') return { success: true, receiptNumber: '', message: 'Payment ' + recordId + ' was rejected. Nothing was posted.' };
      return { success: true, receiptNumber: receiptNumber, message: 'Payment intimation was verified and receipt ' + (receiptNumber || 'record') + ' was created.' + epfBpLink_(admin, bankHit, recordId, 'INTIMATION') + (emailResult && emailResult.message ? ' ' + emailResult.message : (emailResult && emailResult.sent ? ' The receipt email waits in Emails to be sent.' : '')) + (details.journalWarning ? ' Journal posting needs reconciliation: ' + details.journalWarning : '') };
    }
    const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true);
    const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Request ID')) === String(recordId); });
    if (!record || epfNormalize_(epfReadCell_(record, 'Request Type')) !== 'paymentintimation') throw new Error('Payment request was not found.');
    let details = epfTransactionDetails_(record);
    const existingStatus = epfNormalize_(epfReadCell_(record, 'Request Status'));
    if (existingStatus === 'verified' && normalizedStatus === 'VERIFIED') return { success: true, message: 'This payment was already verified. No second receipt was created; refresh the queue.' };
    if (['pending','pendingverification','submitted','underreview'].indexOf(existingStatus) < 0) throw new Error('This payment is no longer pending. Refresh the queue and check its recorded status before taking action.');
    const wasAlreadyVerified = existingStatus === 'verified';
    let emailResult = null;
    let receiptNumber = '';
    if (normalizedStatus === 'VERIFIED') {
      const originalCategory=String(details.paymentType||'Other').trim();
      const reviewMember=String(epfReadCell_(record,'Member ID'));
      const input=epfApplyPaymentReviewEdits_(details,reviewMember,reviewEdits);
      bankHit=epfBpRequire_(admin,Object.assign(epfBpEdited_(record,input),{mode:epfTransactionDetails_(record).paymentMode}),bankRowId);
      details=epfPreparePaymentVerificationDetails_(input,reviewMember,input.amount,reviewEdits?input.amount:amountApplied,
        reviewEdits?input.paymentType:(selectedCategory||originalCategory),reviewEdits?reviewEdits.reason:categoryChangeReason);
      if(reviewEdits){
        details.originalPaymentType=reviewOriginal.category;
        details.categoryChangeReason=String(reviewEdits.reason).trim();
        details.adminReview={original:reviewOriginal,accepted:epfPaymentReviewAccepted_(input),reason:String(reviewEdits.reason).trim()};
        epfStorePaymentReviewAudit_(recordId,source,reviewOriginal,details.adminReview.accepted,details.adminReview.reason,admin.userId,'PREPARED');
      }
      receiptNumber=epfCommitVerifiedPayment_(recordId,reviewMember,details,admin.userId);
      if(reviewEdits)epfStorePaymentReviewAudit_(recordId,source,reviewOriginal,details.adminReview.accepted,details.adminReview.reason,admin.userId,'ACCEPTED');
    }
    epfSetRecordFields_(table, record, { 'Request Status': normalizedStatus, 'Decision Date': new Date(), 'Decision By': admin.userId, 'Verification Remarks': epfLimit_(remarks, 1000, 'Remarks'), 'Remarks': epfLimit_(remarks, 1000, 'Remarks') });
    if (normalizedStatus === 'REJECTED') epfSetPostDisbursementPenaltyStatus_(recordId, 'REJECTED', '', admin.userId, details.loanApplicationId);
    if (normalizedStatus === 'VERIFIED') epfSetRecordFields_(table, record, { 'Request Details': JSON.stringify(details) });
    SpreadsheetApp.flush();
    const requestConfirmed = epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true).records.find(function (row) { return String(epfReadCell_(row, 'Request ID')) === String(recordId); });
    if (!requestConfirmed || epfNormalize_(epfReadCell_(requestConfirmed, 'Request Status')) !== (normalizedStatus === 'VERIFIED' ? 'verified' : 'rejected')) throw new Error('The payment receipt was processed, but the request status did not save. Check the Member requests row before retrying.');
    if (normalizedStatus === 'VERIFIED' && !wasAlreadyVerified) emailResult = epfSendPaymentConfirmationEmail_(String(epfReadCell_(record, 'Member ID')), receiptNumber, details);
    return { success: true, receiptNumber: receiptNumber, message: 'Payment request was verified and receipt ' + (receiptNumber || 'record') + ' was created.' + epfBpLink_(admin, bankHit, recordId, 'REQUEST') + (emailResult && emailResult.message ? ' ' + emailResult.message : (emailResult && emailResult.sent ? ' The receipt email waits in Emails to be sent.' : '')) + (details.journalWarning ? ' Journal posting needs reconciliation: ' + details.journalWarning : '') };
  } catch (error) {
    return { success: false, message: error.message || 'Payment review could not be saved.' };
  }
}

function epfCurrentProcessingFeeDue_(applicationId, memberId) {
  if (!applicationId) return 0;
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!record || epfIsFestivalLoan_(record)) return 0;
  if (memberId && String(epfReadCell_(record, 'Member ID')).trim() !== String(memberId).trim()) return 0;
  if (epfNormalize_(epfReadCell_(record, 'Application Status')) !== 'sanctionedpendingprocessingfee' || epfNormalize_(epfReadCell_(record, 'Processing Fee Status')) !== 'pending') return 0;
  return Math.max(0, Number(epfReadCell_(record, 'Processing Fee Due')) || 0);
}

function epfCurrentPostDisbursementPenaltyDue_(applicationId, memberId) {
  if (!applicationId) return 0;
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!record || String(epfReadCell_(record, 'Member ID')).trim() !== String(memberId).trim()) return 0;
  if (epfNormalize_(epfReadCell_(record, 'Application Status')) !== 'disbursed') return 0;
  if (epfNormalize_(epfReadCell_(record, 'Post-Disbursement Penalty Status')) === 'verified') return 0;
  if (epfDocPenaltyWaiting_(record)) return 0; // nothing is payable before the waiver decision
  return Math.max(0, Number(epfReadCell_(record, 'Post-Disbursement Delay Penalty Due')) || 0);
}

function epfMarkProcessingFeeReceived_(applicationId, receiptNumber, adminUser, amountApplied) {
  if (!applicationId) return { applied: 0, remaining: 0 };
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application Status', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Receipt Number', 'Processing Fee Received Date', 'Processing Fee Verified By']);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!record || epfIsFestivalLoan_(record)) return { applied: 0, remaining: 0 };
  const currentStatus = epfNormalize_(epfReadCell_(record, 'Application Status'));
  const feeStatus = epfNormalize_(epfReadCell_(record, 'Processing Fee Status'));
  if (currentStatus !== 'sanctionedpendingprocessingfee' || feeStatus !== 'pending') return { applied: 0, remaining: Math.max(0, Number(epfReadCell_(record, 'Processing Fee Due')) || 0) };
  const due = Math.max(0, Number(epfReadCell_(record, 'Processing Fee Due')) || 0);
  const applied = Math.min(due, Math.max(0, Number(amountApplied) || 0));
  const remaining = Math.max(0, Math.round((due - applied) * 100) / 100);
  if (!(applied > 0)) return { applied: 0, remaining: due };
  const priorReceipt = String(epfReadCell_(record, 'Processing Fee Receipt Number') || '').trim();
  if(String(receiptNumber||'').trim()&&priorReceipt.split(',').map(function(x){return x.trim();}).indexOf(String(receiptNumber).trim())>=0)return {applied:0,remaining:due};
  const combinedReceipt = [priorReceipt, receiptNumber].filter(Boolean).join(', ');
  if (remaining <= 0.01) {
    epfSetRecordFields_(table, record, {
      'Application Status': 'PROCESSING_FEE_RECEIVED', 'Processing Fee Due': 0, 'Processing Fee Status': 'RECEIVED',
      'Processing Fee Receipt Number': combinedReceipt, 'Processing Fee Received Date': new Date(), 'Processing Fee Verified By': adminUser
    });
    return { applied: applied, remaining: 0 };
  }
  epfSetRecordFields_(table, record, { 'Processing Fee Due': remaining, 'Processing Fee Status': 'PENDING', 'Processing Fee Receipt Number': combinedReceipt, 'Processing Fee Received Date': new Date(), 'Processing Fee Verified By': adminUser });
  return { applied: applied, remaining: remaining };
}

function epfSettingRecord_(settingNames) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true);
  const wanted = settingNames.map(epfNormalize_);
  const record = table.records.find(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Status'));
    return (!status || status === 'active') && wanted.indexOf(epfNormalize_(epfReadCell_(row, 'Setting Name'))) >= 0;
  });
  return record ? { table: table, record: record, value: epfReadCell_(record, 'Setting Value') } : null;
}

function epfNextEmiDate_(disbursementDate) {
  const nextMonth = new Date(disbursementDate.getFullYear(), disbursementDate.getMonth() + 1, 5);
  return nextMonth;
}

function epfRoundedLoanEmi_(amount, annualRate, months) {
  const monthlyRate = Number(annualRate) / 1200;
  if (!(amount > 0) || !(months > 0)) throw new Error('Loan amount and repayment period must be valid to calculate EMI.');
  const raw = monthlyRate ? amount * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months)) : amount / months;
  return Math.max(100, Math.ceil((raw - 0.000001) / 100) * 100);
}

function epfLoanMinimumEmi_(amount, annualRate, maxMonths) {
  const principal = Number(amount), rate = Number(annualRate) / 1200, months = Number(maxMonths);
  if (!(principal > 0) || !(months > 0)) throw new Error('Loan amount and maximum repayment term must be valid.');
  const raw = rate > 0 ? principal * rate / (1 - Math.pow(1 + rate, -months)) : principal / months;
  return Math.max(100, Math.ceil((raw - 0.000001) / 100) * 100);
}

function epfLoanPlanFromEmi_(amount, annualRate, requestedEmi, maxMonths) {
  let balance = Number(amount);
  const rate = Number(annualRate) / 1200, emi = Number(requestedEmi), limit = Number(maxMonths);
  if (!(balance > 0) || !(emi > 0) || !(limit > 0)) throw new Error('Loan amount, EMI, and eligible maximum term must be valid.');
  const minimum = epfLoanMinimumEmi_(balance, annualRate, limit);
  if (emi + 0.0001 < minimum) throw new Error('Enter a monthly EMI of at least ₹' + minimum.toLocaleString('en-IN') + ' to repay within ' + limit + ' months.');
  let months = 0;
  while (balance > 0.005 && months < limit) {
    const interest = Math.round(balance * rate * 100) / 100;
    if (emi <= interest) throw new Error('The EMI must be greater than monthly interest of ₹' + interest.toLocaleString('en-IN') + '.');
    const principal = Math.min(balance, emi - interest);
    balance = Math.max(0, Math.round((balance - principal) * 100) / 100);
    months += 1;
  }
  if (balance > 0.005) throw new Error('This EMI does not repay the loan within the maximum eligible term of ' + limit + ' months. Minimum EMI: ₹' + minimum.toLocaleString('en-IN') + '.');
  return { months:months, emi:Math.round(emi * 100) / 100, minimumEmi:minimum };
}

function epfEmiScheduleRows_(amount, rate, months, emi, firstEmiDate, loanType) {
  const festivalAdvance = loanType === 'Festival Advance';
  const rows = [['Instalment', 'Due date', 'Opening balance (₹)', 'Interest (₹)', 'Principal (₹)', 'EMI (₹)', 'Closing balance (₹)']];
  let balance = Number(amount);
  let due = new Date(firstEmiDate.getFullYear(), firstEmiDate.getMonth(), firstEmiDate.getDate());
  if (festivalAdvance) {
    rows.push(['One-time', Utilities.formatDate(due, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'), balance.toFixed(2), '544.00 fixed charge', balance.toFixed(2), Number(emi).toFixed(2), '0.00']);
  }
  const oneTime = epfIsDepositLoan_({ 'Loan Type': loanType });
  if (oneTime) {
    rows.push(['One payment', Utilities.formatDate(due, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'), balance.toFixed(2), Math.max(0, Number(emi) - balance).toFixed(2), balance.toFixed(2), Number(emi).toFixed(2), '0.00']);
  }
  for (let i = 1; !festivalAdvance && !oneTime && i <= Number(months) && balance > 0.005; i++) {
    const interest = Math.round(balance * Number(rate) / 1200 * 100) / 100;
    const principal = Math.min(balance, Math.max(0, Number(emi) - interest));
    const instalment = i === Number(months) || principal >= balance ? interest + balance : Number(emi);
    const actualPrincipal = Math.min(balance, Math.max(0, instalment - interest));
    const closing = Math.max(0, balance - actualPrincipal);
    rows.push([String(i), Utilities.formatDate(due, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'), balance.toFixed(2), interest.toFixed(2), actualPrincipal.toFixed(2), instalment.toFixed(2), closing.toFixed(2)]);
    balance = closing;
    due = new Date(due.getFullYear(), due.getMonth() + 1, 5);
  }
  return rows;
}

function epfPaymentMatchDateKey_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  const text = String(value == null ? '' : value).trim();
  const normalized = epfDateInputValue_(text);
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? '' : Utilities.formatDate(parsed, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
}

function epfPaymentTransactionHistory_(memberId) {
  const rows = [];
  const memberFilter = String(memberId || '').trim();
  const seenIds = {};
  const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.filter(function (row) {
    return !memberFilter || epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberFilter);
  });
  const receiptNumbersByPayment = {};
  receipts.forEach(function (row) {
    const memberIdForReceipt = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!memberIdForReceipt) return;
    const marker = String(epfReadCell_(row, 'Remarks') || '').match(/Intimation ID:\s*([A-Za-z0-9_-]+)/i);
    if (!marker) return;
    // -S01, -S02 … are the parts of one payment, not payments of their own.
    const key = memberIdForReceipt + '|' + epfBpBase_(marker[1]);
    const number = String(epfReadCell_(row, 'Receipt Number') || '').trim();
    if (number) receiptNumbersByPayment[key] = receiptNumbersByPayment[key] ? receiptNumbersByPayment[key] + ', ' + number : number;
  });
  epfPaymentReviewRows_().forEach(function (row) {
    const rowMemberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!rowMemberId || (memberFilter && !epfMemberIdMatches_(rowMemberId, memberFilter))) return;
    const id = String(row['Intimation ID'] || row['Request ID'] || '').trim();
    if (id) seenIds[rowMemberId + '|' + id.toUpperCase()] = true;
    rows.push({
      id: id, source: row._Source || 'INTIMATION', memberId: rowMemberId,
      date: epfPaymentMatchDateKey_(row['Payment Date'] || row['Request Date']),
      category: String(row['Payment Category'] || row['Original Payment Category'] || 'Other'),
      amount: Number(row['Total Amount'] || row['Payment Amount']) || 0,
      mode: String(row['Payment Mode'] || ''), reference: String(row['UPI Transaction ID / UTR'] || ''),
      status: String(row['Verification Status'] || row['Request Status'] || 'NOT RECORDED').toUpperCase(),
      receiptNumber: String(row['Receipt Number'] || receiptNumbersByPayment[rowMemberId + '|' + id.toUpperCase()] || ''), proofUrl: String(row['Payment Proof URL'] || ''),
      proofConsent: String(row['Payer Proof Consent'] || ''), proofConsentAt: epfToClientValue_(row['Payer Proof Consent At']),
      loanAccountId: String(row['Loan Account ID'] || ''), loanApplicationId: String(row['Loan Application ID'] || ''),
      emiMonths:String(row['EMI Months'] || row['EMI Month'] || ''),
      // Made by the office from a PNB statement line (Cash & Bank), not sent by the member.
      bankLine:String(row['Upload Reference'] || '').trim() && /Punjab National Bank statement line/i.test(String(row['Member Note'] || '')) ? String(row['Upload Reference']).trim() : ''
    });
  });
  const receiptGroups = {};
  receipts.forEach(function (row) {
    const remarks = String(epfReadCell_(row, 'Remarks') || '');
    const marker = remarks.match(/Intimation ID:\s*([A-Za-z0-9_-]+)/i);
    const linkedId = marker ? epfBpBase_(marker[1]) : '';
    const receiptMemberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!receiptMemberId) return;
    if (linkedId && seenIds[receiptMemberId + '|' + linkedId]) return; // already represented by its payment intimation/request
    const receiptNo = String(epfReadCell_(row, 'Receipt Number') || '').trim();
    const groupKey = receiptMemberId + '|' + (linkedId ? 'LINKED:' + linkedId : (receiptNo ? 'RECEIPT:' + receiptNo : 'ROW:' + row._rowNumber));
    if (!receiptGroups[groupKey]) receiptGroups[groupKey] = {
      id: receiptNo || String(row._rowNumber), source: 'RECEIPT', memberId: receiptMemberId,
      date: epfPaymentMatchDateKey_(epfReadCell_(row, 'Transaction Date')),
      category: String(epfReadCell_(row, 'Account Head') || epfReadCell_(row, 'Particulars') || 'Receipt'),
      amount: 0, mode: String(epfReadCell_(row, 'Payment Mode') || ''),
      reference: String(epfReadCell_(row, 'Bank/UPI Reference') || ''),
      status: String(epfReadCell_(row, 'Accounting Status') || epfReadCell_(row, 'Verification Status') || 'RECORDED').toUpperCase(),
      receiptNumber: '', proofUrl: '', proofConsent: '', proofConsentAt: '', loanAccountId: '', loanApplicationId: '', emiMonths:'', components: []
    };
    const group = receiptGroups[groupKey];
    group.amount += Number(epfReadCell_(row, 'Amount')) || 0;
    group.components.push(String(epfReadCell_(row, 'Account Head') || epfReadCell_(row, 'Particulars') || 'Receipt'));
    if (receiptNo) group.receiptNumber = group.receiptNumber ? group.receiptNumber + ', ' + receiptNo : receiptNo;
  });
  Object.keys(receiptGroups).forEach(function (key) { rows.push(receiptGroups[key]); });
  return rows.sort(function (a, b) { return (epfDateNumber_(b.date) || 0) - (epfDateNumber_(a.date) || 0); });
}

function epfPaymentMatchResult_(memberId, details, excludeId, preloadedTransactions) {
  const input = details || {};
  const amount = Number(input.amount) || (epfNormalize_(input.paymentType) === 'sharecontribution' ? (Number(input.numberOfShares) || 0) * 105 : 0);
  const date = epfPaymentMatchDateKey_(input.paymentDate);
  const category = String(input.paymentType || '').trim();
  const mode = epfNormalize_(input.paymentMode);
  const reference = epfNormalize_(input.reference);
  const transactions = (preloadedTransactions || epfPaymentTransactionHistory_(memberId)).filter(function (row) {
    return !memberId || epfMemberIdMatches_(row.memberId, memberId);
  });
  const matches = [];
  transactions.forEach(function (row) {
    if (excludeId && String(row.id) === String(excludeId)) return;
    const rowDate = row.date || '';
    const rowAmount = Number(row.amount) || 0;
    const rowCategory = epfNormalize_(row.category);
    const reasons = [];
    if (reference && epfNormalize_(row.reference) === reference) reasons.push('same payment reference');
    if (date && rowDate === date) reasons.push('same payment date');
    if (amount > 0 && rowAmount > 0 && Math.abs(amount - rowAmount) < 0.005) reasons.push('same amount');
    if (category && rowCategory === epfNormalize_(category)) reasons.push('same payment purpose');
    if (mode && epfNormalize_(row.mode) === mode) reasons.push('same payment mode');
    if (!reasons.length) return;
    const score = (reasons.indexOf('same payment reference') >= 0 ? 100 : 0) +
      (reasons.indexOf('same amount') >= 0 ? 30 : 0) + (reasons.indexOf('same payment date') >= 0 ? 25 : 0) +
      (reasons.indexOf('same payment purpose') >= 0 ? 15 : 0) + (reasons.indexOf('same payment mode') >= 0 ? 5 : 0);
    matches.push({ id:row.id, source:row.source, date:row.date, category:row.category, amount:row.amount,
      mode:row.mode, reference:row.reference, status:row.status, receiptNumber:row.receiptNumber,
      reasons:reasons, _score:score });
  });
  matches.sort(function (a, b) { return b._score - a._score || epfDateNumber_(b.date) - epfDateNumber_(a.date); });
  return { matches:matches.slice(0, 8).map(function (row) { delete row._score; return row; }), recentTransactions:transactions.slice(0, 12) };
}

function epfEnsurePaymentReverificationLog_() {
  const spreadsheet = epfGetSpreadsheet_();
  const name = 'Payment Reverification Log';
  let sheet = spreadsheet.getSheetByName(name);
  const headers = ['Log ID','Record ID','Record Source','Member ID','Payment Date','Payment Purpose','Amount','Payment Mode','Reference','Receipt Number(s)','Original Status','Reverification Decision','Administrator Remarks','Reviewed By','Reviewed At','Reversal Journal ID','Notice Email Status','Notice Email Error','Notice Acknowledged At'];
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else epfEnsureColumns_(name, headers);
  return epfReadTable_(name, true);
}

/**
 * Void an administrator-verified member payment when later review confirms the
 * submitted amount/details were wrong. Original rows remain for audit; the
 * receipt is marked void, the posted journal is reversed, and supported member
 * balance registers are restored. Unsafe downstream dependencies are blocked.
 */
// Interest a verified loan payment took off the loan, which comes back when it
// is voided. "Interest Amount" already includes the "Legacy Interest Paid" part.
// Legacy interest an administrator entered for that payment only was never on
// the loan, so it does not come back (it is entered again with the payment).
function epfLoanTxInterestTaken_(row) {
  const entered = String(epfReadCell_(row,'Remarks') || '').match(/(?:Legacy interest balance|Extra interest) ₹([\d,.]+)/);
  return Math.round(((Number(epfReadCell_(row,'Interest Amount')) || 0) - (entered ? Number(entered[1].replace(/,/g,'')) || 0 : 0))*100)/100;
}

function epfVoidVerifiedPaymentRecord(token, recordId, source, remarks) {
  let lock = null, lockHeld = false;
  try {
    const admin = epfRequireAdmin_(token);
    const id = epfRequired_(recordId, 'Payment record ID');
    const sourceKey = String(source || '').trim().toUpperCase();
    epfPnOne_(id, sourceKey);
    if (['INTIMATION','REQUEST'].indexOf(sourceKey) < 0) throw new Error('Only a member-submitted payment intimation/request can be voided here. Use the original register workflow for a standalone receipt.');
    const reason = epfLimit_(epfRequired_(remarks, 'Reason for voiding the accepted payment'), 1000, 'Reason');
    if (reason.length < 10) throw new Error('Enter at least 10 characters explaining why the accepted payment details are wrong.');
    epfLsRequireNotMoved_(id);
    epfSfRequireNotFinal_(id);
    lock = LockService.getScriptLock();
    lock.waitLock(15000);
    lockHeld = true;
    const sheetName = sourceKey === 'INTIMATION' ? EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS : EPF_PORTAL_SHEETS.MEMBER_REQUESTS;
    const idField = sourceKey === 'INTIMATION' ? 'Intimation ID' : 'Request ID';
    const statusField = sourceKey === 'INTIMATION' ? 'Verification Status' : 'Request Status';
    const sourceTable = epfEnsureColumns_(sheetName, [idField,'Member ID',statusField,'Verification Remarks','Verified By','Verification Date','Voided By','Voided At','Void Reason']);
    const sourceRow = sourceTable.records.find(function (row) { return String(epfReadCell_(row,idField) || '').trim() === id; });
    if (!sourceRow) throw new Error('The accepted payment submission was not found. Refresh Payment Verification and select its exact record.');
    const sourceStatus = epfNormalize_(epfReadCell_(sourceRow,statusField));
    if (sourceStatus === 'voidedafterverification') throw new Error('This accepted payment was already voided. Check the payment re-verification history.');
    const duplicateCleanup = sourceKey === 'INTIMATION' && typeof EPF_VOID_ALLOW_MISSING_JOURNAL_ !== 'undefined' && EPF_VOID_ALLOW_MISSING_JOURNAL_ === id
      && /reject|withdraw|cancel|delet|return|correction/.test(sourceStatus + ' ' + epfNormalize_(epfReadCell_(sourceRow,'Member Notice Status')).replace('closedbymember','withdrawn'));
    if (['verified','posted','approved'].indexOf(sourceStatus) < 0 && !duplicateCleanup) throw new Error('Only an accepted/verified payment can be voided. Pending submissions should be rejected or cancelled in the pending queue.');
    const memberId = String(epfReadCell_(sourceRow,'Member ID') || '').trim();
    if (!memberId) throw new Error('The payment has no linked Member ID. Reconcile the source row before voiding it.');
    const marker = 'Intimation ID: ' + id;
    const receiptTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number','Transaction Date','Member ID','Account Head','Particulars','Amount','Payment Mode','Bank/UPI Reference','Verification Status','Verified By','Remarks','Accounting Status','Accounting Reference','Voided By','Voided At','Void Reason']);
    const receiptRows = receiptTable.records.filter(function (row) { return String(epfReadCell_(row,'Remarks') || '').indexOf(marker) >= 0 && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId)
      // Lines of a head correction that was put back are voided already and carry no money.
      && !(epfNormalize_(epfReadCell_(row,'Verification Status')) === 'voided' && /(LTS|STL|HDC)-/.test(String(epfReadCell_(row,'Particulars') || ''))); });
    if (!receiptRows.length) throw new Error('No receipt rows are linked to this submission. The accepted source cannot be safely removed from active balances without locating its receipt entries.');
    if (receiptRows.some(function (row) { return epfNormalize_(epfReadCell_(row,'Verification Status')) === 'voided'; })) throw new Error('At least one linked receipt is already voided. Reconcile the receipt components before retrying.');

    const allocationTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, ['Intimation ID','Member ID','Payment Category','Loan Account ID','Loan Application ID','Accounting Status','Accounting Reference','Remarks','Voided By','Voided At','Void Reason']);
    const allocation = allocationTable.records.find(function (row) { return String(epfReadCell_(row,'Intimation ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId); }) || {};
    const requestDetails = sourceKey === 'REQUEST' ? epfTransactionDetails_(sourceRow) : {};
    const category = String(epfReadCell_(allocation,'Payment Category') || epfReadCell_(allocation,'Original Payment Category') || requestDetails.paymentType || epfReadCell_(sourceRow,'Payment Category') || 'Other').trim();
    const paymentDate = epfReadCell_(sourceRow,'Payment Date') || epfReadCell_(sourceRow,'Request Date') || receiptRows[0] && epfReadCell_(receiptRows[0],'Transaction Date');
    const totalAmount = Number(epfReadCell_(sourceRow,'Total Amount') || requestDetails.totalReceivedAmount || requestDetails.amount) || receiptRows.reduce(function (sum,row) { return sum + (Number(epfReadCell_(row,'Amount')) || 0); },0);
    const receiptNumbers = receiptRows.map(function (row) { return String(epfReadCell_(row,'Receipt Number') || '').trim(); }).filter(Boolean);
    if (!totalAmount || !isFinite(totalAmount)) throw new Error('The accepted payment amount is not available for reconciliation.');

    // A credit created by this intimation may be voided only while unused.
    // Credits used by this payment or later payments are dependent entries.
    const creditTable = epfEnsurePaymentCreditSheet_();
    const ownCredits = creditTable.records.filter(function (row) { return epfIsPaymentPart_(epfReadCell_(row,'Source Intimation ID'),id) && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId); });
    if (creditTable.records.some(function (row) { return String(epfReadCell_(row,'Application History') || '').indexOf(marker) >= 0; })) throw new Error('This payment credit was already applied to another due. Reverse that application first, then void this source payment.');
    if (ownCredits.some(function (row) { return (Number(epfReadCell_(row,'Applied Credit Amount')) || 0) > 0.01; })) throw new Error('Part of this payment is already used as member credit. Reverse the credit application first, then void the source payment. If the rest of a share contribution was paid in cash, remove that cash entry in Cash & Bank → Cash Book first.');

    const loanTxTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID','Loan Account ID','Member ID','Transaction Date','Transaction Type','Principal Amount','Interest Amount','Legacy Interest Paid','Penalty Amount','Penalty Due','Total Amount','Verification Status','Verified By','Remarks','Accounting Status','New Outstanding Principal','New Outstanding Interest','New Outstanding Penalty','Void Reason','Voided By','Voided At']);
    const loanTx = loanTxTable.records.filter(function (row) { return String(epfReadCell_(row,'Remarks') || '').indexOf('Payment Intimation: ' + id) >= 0 && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId); });
    const loanCategory = epfIsLoanRepaymentPaymentType_(category);
    let loanTable = null, loan = null, targetLoanTx = null, restoredLoanBalances = null, laterMovements = [], laterShift = null;
    if (loanCategory) {
      if (loanTx.length !== 1) throw new Error('The linked loan transaction is missing or ambiguous. Reconcile Loan Transactions before voiding this payment.');
      targetLoanTx = loanTx[0];
      const type = epfNormalize_(epfReadCell_(targetLoanTx,'Transaction Type'));
      if (type.indexOf('disbursement') >= 0) throw new Error('This is a disbursement, not a member repayment. Use the loan-disbursement correction workflow.');
      if (['verified','posted'].indexOf(epfNormalize_(epfReadCell_(targetLoanTx,'Verification Status'))) < 0 && epfNormalize_(epfReadCell_(targetLoanTx,'Accounting Status')) !== 'posted') throw new Error('The linked loan movement is not recorded as posted. Reconcile its source status before voiding.');
      if ((Number(epfReadCell_(targetLoanTx,'Penalty Amount')) || 0) > 0.01 || (Number(epfReadCell_(targetLoanTx,'Penalty Due')) || 0) > 0.01 || /waiver applied/i.test(String(epfReadCell_(targetLoanTx,'Remarks') || ''))) throw new Error('This loan payment also assessed/paid a penalty or applied a waiver. Reverse that linked penalty/waiver first, then retry the payment void.');
      const loanId = String(epfReadCell_(targetLoanTx,'Loan Account ID') || '').trim();
      const txDate = epfParseLoanDate_(epfReadCell_(targetLoanTx,'Transaction Date'));
      if (!loanId || !txDate) throw new Error('The linked loan account/date is incomplete. Reconcile Loan Transactions before voiding.');
      const otherMovements = loanTxTable.records.filter(function (row) {
        if (String(epfReadCell_(row,'Transaction ID') || '') === String(epfReadCell_(targetLoanTx,'Transaction ID') || '')) return false;
        if (!epfLoanAccountIdMatches_(epfReadCell_(row,'Loan Account ID'),loanId) || !epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId)) return false;
        if (epfNormalize_(epfReadCell_(row,'Verification Status')) !== 'verified') return false;
        const date = epfParseLoanDate_(epfReadCell_(row,'Transaction Date'));
        return date && date.getTime() >= txDate.getTime();
      });
      // Duplicate-safe remove (owner, 20-12-2026: a member's same money was
      // accepted twice, once with a wrong date; the bank record is final). Only
      // when Cash & Bank has confirmed the same member's same amount is in the
      // bank as another payment: later entries keep their order and their
      // running balances are moved up by what this copy had taken off.
      const shiftLater = typeof EPF_VOID_DUPLICATE_SHIFT_ !== 'undefined' && EPF_VOID_DUPLICATE_SHIFT_ === id;
      if (otherMovements.length && !shiftLater) throw new Error('A later or same-day verified movement exists on this loan account. Reverse/reconcile later loan movements in date order before voiding this earlier payment. If this payment is a duplicate of money that is in the bank, remove it from Cash & Bank → PNB Statement → "In portal, not in bank" → Remove this duplicate.');
      laterMovements = shiftLater ? otherMovements : [];
      loanTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Loan Account ID','Member ID','Outstanding Principal','Outstanding Interest','Outstanding Penalty','Outstanding As Of Date','Loan Status','Loan Closure Date','Loan Closure Transaction ID','Loan Closure Reason','Loan Closed By']);
      loan = loanTable.records.find(function (row) { return epfLoanAccountIdMatches_(epfReadCell_(row,'Loan Account ID'),loanId) && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId); });
      if (!loan) throw new Error('The linked loan account is not in the Loans register.');
      const afterPrincipal = Number(epfReadCell_(targetLoanTx,'New Outstanding Principal'));
      const afterInterest = Number(epfReadCell_(targetLoanTx,'New Outstanding Interest'));
      const afterPenalty = Number(epfReadCell_(targetLoanTx,'New Outstanding Penalty'));
      const currentPrincipal = Number(epfReadCell_(loan,'Outstanding Principal')) || 0;
      const currentInterest = Number(epfReadCell_(loan,'Outstanding Interest')) || 0;
      const currentPenalty = Number(epfReadCell_(loan,'Outstanding Penalty')) || 0;
      const txPrincipal = Number(epfReadCell_(targetLoanTx,'Principal Amount')) || 0, txInterest = epfLoanTxInterestTaken_(targetLoanTx);
      if (laterMovements.length) {
        // Duplicate removed from the middle: the loan now owes what this copy took off.
        const rate = Number(epfReadCell_(loan,'Annual Interest Rate')) || 0;
        const asOf = epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date')) || new Date();
        const days = Math.max(0, Math.round((asOf.getTime() - txDate.getTime()) / 86400000));
        laterShift = { principal: Math.round(txPrincipal*100)/100, interest: Math.round(txInterest*100)/100, days: days,
          extraInterest: Math.round(txPrincipal * rate / 100 * days / 365 * 100) / 100, rate: rate };
        restoredLoanBalances = { principal: Math.round((currentPrincipal + txPrincipal)*100)/100, interest: Math.round((currentInterest + txInterest)*100)/100, penalty: currentPenalty };
      }
      if (laterMovements.length) { /* balances worked out above */ }
      else if (![afterPrincipal,afterInterest,afterPenalty].every(function (n) { return isFinite(n); }) || Math.abs(currentPrincipal-afterPrincipal)>0.02 || Math.abs(currentInterest-afterInterest)>0.02 || Math.abs(currentPenalty-afterPenalty)>0.02) throw new Error('The saved loan balance no longer equals this payment’s closing snapshot. Reconcile the loan movements before voiding so a later balance is not overwritten.');
      const restoredPrincipal = Math.round((afterPrincipal + (Number(epfReadCell_(targetLoanTx,'Principal Amount')) || 0))*100)/100;
      const restoredInterest = Math.round((afterInterest + txInterest)*100)/100;
      const restoredPenalty = Math.max(0,Math.round((afterPenalty + (Number(epfReadCell_(targetLoanTx,'Penalty Amount')) || 0) - (Number(epfReadCell_(targetLoanTx,'Penalty Due')) || 0))*100)/100);
      if (restoredPrincipal < 0 || restoredInterest < 0) throw new Error('The reversed loan balance would be invalid. Ask the Society to reconcile this account manually.');
      if (!laterShift) restoredLoanBalances = {principal:restoredPrincipal,interest:restoredInterest,penalty:restoredPenalty};
    }

    const shareTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction ID','Member ID','Transaction Date','Transaction Type','Number of Shares','Verification Status','Remarks','Void Reason','Voided By','Voided At']);
    const shareTx = shareTable.records.filter(function (row) { return String(epfReadCell_(row,'Remarks') || '').toLowerCase().indexOf(('payment intimation: ' + id).toLowerCase()) >= 0 && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId); });
    if (shareTx.length) {
      const earliestShareDate = epfParseLoanDate_(epfReadCell_(shareTx[0],'Transaction Date'));
      const laterRedemption = shareTable.records.some(function (row) {
        if (!epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId) || shareTx.some(function (sourceRow) { return Number(sourceRow._rowNumber) === Number(row._rowNumber); })) return false;
        if (epfNormalize_(epfReadCell_(row,'Verification Status')) !== 'verified') return false;
        const type = epfNormalize_(epfReadCell_(row,'Transaction Type'));
        const date = epfParseLoanDate_(epfReadCell_(row,'Transaction Date'));
        return earliestShareDate && date && date.getTime() >= earliestShareDate.getTime() && /withdraw|refund|redeem/.test(type) && !/^sharecorrection/.test(type); // a moved or put back head is no withdrawal
      });
      if (laterRedemption) throw new Error('A later verified share withdrawal/refund uses this share history. Reconcile that share movement before voiding this payment.');
    }

    // Loan-processing-fee postings may already have advanced or disbursed the
    // application. Do not silently roll a fee back after that downstream step.
    const allocationApplicationId = String(epfReadCell_(allocation,'Loan Application ID') || requestDetails.loanApplicationId || '').trim();
    let processingFeeApplication = null, processingFeeApplied = 0;
    if (epfNormalize_(category) === 'loanprocessingfee') {
      const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Member ID','Application Status','Processing Fee Due','Processing Fee Status','Processing Fee Receipt Number','Processing Fee Received Date','Processing Fee Verified By','Processing Fee Credit Applied']);
      processingFeeApplication = appTable.records.find(function (row) { return String(epfReadCell_(row,'Application ID') || '').trim() === allocationApplicationId; }); // by its number alone: the member named on the fee may have been corrected
      if (!processingFeeApplication) throw new Error('The linked loan application could not be found. Reconcile it before voiding this fee.');
      const appStatus = epfNormalize_(epfReadCell_(processingFeeApplication,'Application Status'));
      if (['sanctionedpendingprocessingfee','processingfeereceived'].indexOf(appStatus) < 0 || (Number(epfReadCell_(processingFeeApplication,'Processing Fee Credit Applied')) || 0) > 0.01) throw new Error('This processing fee has a downstream application/credit change. Reconcile that application before voiding the accepted fee.');
      const activeOtherFeeReceipts = receiptTable.records.filter(function (row) {
        return epfNormalize_(epfReadCell_(row,'Account Head')) === 'loanprocessingfee' && epfNormalize_(epfReadCell_(row,'Verification Status')) !== 'voided' &&
          String(epfReadCell_(row,'Remarks') || '').indexOf(marker) < 0 && String(epfReadCell_(row,'Particulars') || '').indexOf(allocationApplicationId) >= 0;
      });
      if (activeOtherFeeReceipts.length) throw new Error('Other accepted processing-fee receipts are linked to this application. Reconcile the total fee before voiding one receipt.');
      processingFeeApplied = receiptRows.filter(function (row) { return epfNormalize_(epfReadCell_(row,'Account Head')) === 'loanprocessingfee'; }).reduce(function (sum,row) { return sum + (Number(epfReadCell_(row,'Amount')) || 0); },0);
      if (!(processingFeeApplied > 0)) throw new Error('The linked processing-fee receipt amount is missing.');
    }

    let postDisbursementApplication = null;
    if (epfNormalize_(category) === 'postdisbursementdocumentdelaypenalty') {
      const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Member ID','Application Status','Post-Disbursement Penalty Status','Post-Disbursement Penalty Receipt Number']);
      postDisbursementApplication = appTable.records.find(function (row) { return String(epfReadCell_(row,'Application ID') || '').trim() === allocationApplicationId && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId); });
      if (!postDisbursementApplication || epfNormalize_(epfReadCell_(postDisbursementApplication,'Application Status')) !== 'disbursed' || epfNormalize_(epfReadCell_(postDisbursementApplication,'Post-Disbursement Penalty Status')) !== 'verified') throw new Error('The linked post-disbursement penalty status changed. Reconcile the application before voiding this receipt.');
    }

    const journalTable = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false);
    // A payment split across heads posts one Journal entry per part, with Source IDs id-S01, id-S02, ...
    // Each part is found and reversed on its own; an unsplit payment still has exactly one entry.
    const isOwnSource = function (src) { return src === id || (src.indexOf(id + '-S') === 0 && /^\d+$/.test(src.slice(id.length + 2))); };
    const journalRows = journalTable.sheet ? journalTable.records.filter(function (row) { return isOwnSource(String(epfReadCell_(row,'Source ID') || '').trim()) && epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId) && epfNormalize_(epfReadCell_(row,'Posting Status')) === 'posted'; }) : [];
    const originalJournalIds = Array.from(new Set(journalRows.map(function (row) { return String(epfReadCell_(row,'Journal Entry ID') || '').trim(); }).filter(Boolean)));
    const journalSourceIds = Array.from(new Set(journalRows.map(function (row) { return String(epfReadCell_(row,'Source ID') || '').trim(); })));
    if (originalJournalIds.length > 1 && (journalSourceIds.indexOf(id) >= 0 || journalSourceIds.length !== originalJournalIds.length)) throw new Error('More than one posted journal is linked to this submission. Reconcile Journal before voiding.');
    let reversalJournalId = '', noJournalNote = '';
    if (originalJournalIds.length) {
      const reversalIds = [];
      originalJournalIds.forEach(function (originalJournalId) {
        const originalRows = journalRows.filter(function (row) { return String(epfReadCell_(row,'Journal Entry ID') || '').trim() === originalJournalId; });
        const existingReversal = String(epfReadCell_(originalRows[0],'Reversal Entry ID') || '').trim();
        if (existingReversal) { reversalIds.push(existingReversal); return; }
        const reversalLines = originalRows.map(function (row) { return {
          accountName:String(epfReadCell_(row,'Account Name') || '').trim(),
          debit:Number(epfReadCell_(row,'Credit')) || 0, credit:Number(epfReadCell_(row,'Debit')) || 0,
          description:'Reversal of journal ' + originalJournalId + ' · ' + reason
        }; });
        const partSource = String(epfReadCell_(originalRows[0],'Source ID') || '').trim();
        const reversalId = epfJournalPost_({
          sourceType:'PAYMENT_REVERSAL', sourceId:sourceKey + ':' + (originalJournalIds.length > 1 ? partSource : id), date:new Date(), memberId:memberId,
          loanAccountId:String(epfReadCell_(allocation,'Loan Account ID') || ''), loanApplicationId:allocationApplicationId,
          description:'Administrator void of accepted member payment ' + id + (partSource !== id ? ' (part ' + partSource + ')' : '') + ' · ' + reason,
          paymentMode:String(epfReadCell_(sourceRow,'Payment Mode') || requestDetails.paymentMode || ''),
          reference:String(epfReadCell_(sourceRow,'UPI Transaction ID / UTR') || requestDetails.reference || ''),
          preparedBy:admin.userId, lines:reversalLines
        }, true);
        originalRows.forEach(function (row) { epfSetRecordFields_(journalTable,row,{'Reversal Entry ID':reversalId}); });
        reversalIds.push(reversalId);
      });
      reversalJournalId = reversalIds.join(', ');
    } else if (receiptRows.some(function (row) { return epfNormalize_(epfReadCell_(row,'Accounting Status')) === 'posted'; })) {
      // A duplicate that never reached the Journal has nothing to reverse. This is allowed only when the
      // Mismatch & Duplicate Review asked for it, and only if no Journal row at all refers to this payment.
      const anyJournalRef = journalTable.sheet && journalTable.records.some(function (row) {
        return String(epfReadCell_(row,'Source ID') || '').indexOf(id) >= 0 || String(epfReadCell_(row,'Description') || '').indexOf(id) >= 0;
      });
      const duplicateReview = typeof EPF_VOID_ALLOW_MISSING_JOURNAL_ !== 'undefined' && EPF_VOID_ALLOW_MISSING_JOURNAL_ === id;
      if (!duplicateReview || anyJournalRef) throw new Error('The receipt is marked posted, but its Journal entry was not found. Reconcile the Journal before voiding so the Society books remain balanced.');
      noJournalNote = ' This duplicate had no Journal entry, so no reversal was needed.';
    }

    if (restoredLoanBalances && loan && targetLoanTx) {
      epfSetRecordFields_(loanTable,loan,{
        'Outstanding Principal':restoredLoanBalances.principal,'Outstanding Interest':restoredLoanBalances.interest,
        'Outstanding Penalty':restoredLoanBalances.penalty,'Outstanding As Of Date':laterShift ? epfReadCell_(loan,'Outstanding As Of Date') : epfReadCell_(targetLoanTx,'Transaction Date')
      });
      if (laterShift) {
        // Later entries: their "balance after" figures rise by what the duplicate took off.
        const note = ' · Balance after +₹' + laterShift.principal + ' principal' + (laterShift.interest ? ' +₹' + laterShift.interest + ' interest' : '') + ': ' + EPF_VOID_SHIFT_WORD_ + ' ' + id + ' voided ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy');
        laterMovements.forEach(function (row) {
          const up = { 'Remarks': String(epfReadCell_(row,'Remarks') || '') + note };
          const np = Number(epfReadCell_(row,'New Outstanding Principal')), ni = Number(epfReadCell_(row,'New Outstanding Interest'));
          if (isFinite(np) && String(epfReadCell_(row,'New Outstanding Principal')) !== '') up['New Outstanding Principal'] = Math.round((np + laterShift.principal)*100)/100;
          if (isFinite(ni) && String(epfReadCell_(row,'New Outstanding Interest')) !== '') up['New Outstanding Interest'] = Math.round((ni + laterShift.interest)*100)/100;
          epfSetRecordFields_(loanTxTable,row,up);
        });
        // The same on the loan account ledger.
        const laterIds = laterMovements.map(function (row) { return String(epfReadCell_(row,'Transaction ID') || '').trim(); }).filter(Boolean), laterLedger = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER,false);
        (laterLedger.records || []).filter(function (row) { return laterIds.indexOf(String(epfReadCell_(row,'Ledger Entry ID') || '').trim()) >= 0; }).forEach(function (row) {
          const up = {};
          [['Outstanding Principal After',laterShift.principal],['Outstanding Interest After',laterShift.interest]].forEach(function (x) { const v = epfReadCell_(row,x[0]); if (v !== '' && v != null && isFinite(Number(v))) up[x[0]] = Math.round((Number(v) + x[1])*100)/100; });
          epfSetRecordFields_(laterLedger,row,up);
        });
        if (/closed/i.test(String(epfReadCell_(loan,'Loan Status') || '')) && restoredLoanBalances.principal > 0.01) {
          epfSetRecordFields_(loanTable,loan,{'Loan Status':'ACTIVE','Loan Closure Date':'','Loan Closure Transaction ID':'','Loan Closure Reason':'','Loan Closed By':''});
        }
      }
      if (String(epfReadCell_(loan,'Loan Closure Transaction ID') || '').trim() === String(epfReadCell_(targetLoanTx,'Transaction ID') || '').trim()) {
        epfSetRecordFields_(loanTable,loan,{'Loan Status':'ACTIVE','Loan Closure Date':'','Loan Closure Transaction ID':'','Loan Closure Reason':'','Loan Closed By':''});
      }
      epfSetRecordFields_(loanTxTable,targetLoanTx,{'Verification Status':'VOIDED_AFTER_VERIFICATION','Accounting Status':'REVERSED','Void Reason':reason,'Voided By':admin.userId,'Voided At':new Date(),'Remarks':String(epfReadCell_(targetLoanTx,'Remarks') || '') + ' | VOIDED by ' + admin.userId + ': ' + reason + ' | Interest put back ₹' + epfLoanTxInterestTaken_(targetLoanTx)});
      const ledgerTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, ['Ledger Entry ID','Verification Status','Accounting Status','Remarks','Void Reason','Voided By','Voided At']);
      const ledgerEntryId = String(epfReadCell_(targetLoanTx,'Transaction ID') || '').trim();
      ledgerTable.records.filter(function (row) { return String(epfReadCell_(row,'Ledger Entry ID') || '').trim() === ledgerEntryId; }).forEach(function (row) {
        epfSetRecordFields_(ledgerTable,row,{'Verification Status':'VOIDED_AFTER_VERIFICATION','Accounting Status':'REVERSED','Void Reason':reason,'Voided By':admin.userId,'Voided At':new Date(),'Remarks':String(epfReadCell_(row,'Remarks') || '') + ' | VOIDED by ' + admin.userId + ': ' + reason});
      });
    }
    epfReverseUnpaidShareFee_(id, memberId, admin.userId, reason);
    epfShareGiveBackKept_(id, memberId);
    shareTx.forEach(function (row) { epfSetRecordFields_(shareTable,row,{'Verification Status':'VOIDED_AFTER_VERIFICATION','Void Reason':reason,'Voided By':admin.userId,'Voided At':new Date(),'Remarks':String(epfReadCell_(row,'Remarks') || '') + ' | VOIDED by ' + admin.userId + ': ' + reason}); });
    ownCredits.forEach(function (row) { epfSetRecordFields_(creditTable,row,{'Remaining Credit Amount':0,'Credit Status':'VOIDED','Remarks':String(epfReadCell_(row,'Remarks') || '') + ' | VOIDED by ' + admin.userId + ': ' + reason}); });
    if (processingFeeApplication) {
      const due = Number(epfReadCell_(processingFeeApplication,'Processing Fee Due')) || 0;
      const newDue = Math.round((due + processingFeeApplied)*100)/100;
      epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,['Application ID','Processing Fee Due','Processing Fee Status','Application Status','Processing Fee Receipt Number','Processing Fee Received Date','Processing Fee Verified By']),processingFeeApplication,{
        'Application Status':'SANCTIONED_PENDING_PROCESSING_FEE','Processing Fee Due':newDue,'Processing Fee Status':'PENDING',
        'Processing Fee Receipt Number':'','Processing Fee Received Date':'','Processing Fee Verified By':''
      });
    }
    if (postDisbursementApplication) epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,['Application ID','Post-Disbursement Penalty Status','Post-Disbursement Penalty Receipt Number','Post-Disbursement Penalty Verified By','Post-Disbursement Penalty Verification Date']),postDisbursementApplication,{
      'Post-Disbursement Penalty Status':'PENDING_PAYMENT_VERIFICATION','Post-Disbursement Penalty Receipt Number':'','Post-Disbursement Penalty Verified By':'','Post-Disbursement Penalty Verification Date':''
    });
    receiptRows.forEach(function (row) {
      const oldRemarks = String(epfReadCell_(row,'Remarks') || '');
      epfSetRecordFields_(receiptTable,row,{'Verification Status':'VOIDED','Accounting Status':reversalJournalId?'REVERSED':'VOIDED_NO_JOURNAL','Accounting Reference':reversalJournalId || '','Voided By':admin.userId,'Voided At':new Date(),'Void Reason':reason,'Remarks':oldRemarks + ' | VOIDED by ' + admin.userId + ': ' + reason});
    });
    if (allocation && allocation._rowNumber) epfSetRecordFields_(allocationTable,allocation,{'Accounting Status':'REVERSED','Accounting Reference':reversalJournalId || '','Voided By':admin.userId,'Voided At':new Date(),'Void Reason':reason,'Remarks':String(epfReadCell_(allocation,'Remarks') || '') + ' | VOIDED by ' + admin.userId + ': ' + reason});

    const voidedSourceFields = sourceKey === 'INTIMATION'
      ? {'Verification Status':'VOIDED_AFTER_VERIFICATION','Verification Remarks':'VOIDED after verification: ' + reason,'Voided By':admin.userId,'Voided At':new Date(),'Void Reason':reason}
      : {'Request Status':'VOIDED_AFTER_VERIFICATION','Verification Remarks':'VOIDED after verification: ' + reason,'Voided By':admin.userId,'Voided At':new Date(),'Void Reason':reason};
    epfSetRecordFields_(sourceTable,sourceRow,voidedSourceFields);

    // If the bank statement was linked to this portal receipt without a second
    // voucher, reopen that source row for the administrator to classify again.
    let reopenedBankRows = 0;
    let bankWarning = '';
    if (typeof epfFinanceBankQueueTables_ === 'function' && typeof epfFinanceSetBankReconciliationRecord_ === 'function' && typeof EPF_FINANCE_SHEETS_ !== 'undefined') {
      try {
        const bankTables = epfFinanceBankQueueTables_(admin.userId,false);
        const batchIds = [];
        bankTables.records.filter(function (row) { return String(epfReadCell_(row,'Matched Portal Intimation ID') || '').trim() === id && (epfNormalize_(epfReadCell_(row,'Reconciliation Decision')) === 'portalonly' || (epfNormalize_(epfReadCell_(row,'Reconciliation Decision')) === 'matchedbook' && /Accepted by the portal/.test(String(epfReadCell_(row,'Notes') || '')))); }).forEach(function (row) {
          epfFinanceSetBankReconciliationRecord_(bankTables,row,{
            'Status':'PENDING','Reviewed By':'','Reviewed At':'','Reconciliation Decision':'','Matched Portal Intimation ID':'','Decision Reason':'',
            'Notes':String(epfReadCell_(row,'Notes') || '') + ' | Portal payment was voided under administrator re-verification. Reclassify the bank source.'
          });
          reopenedBankRows++;
          const batch = String(epfReadCell_(row,'Import Batch') || '').trim(); if (batch) batchIds.push(batch);
        });
        if (bankTables.archive && typeof epfFinanceRefreshBankUploadLog_ === 'function' && batchIds.length) epfFinanceRefreshBankUploadLog_(bankTables.archive,Array.from(new Set(batchIds)));
      } catch (bankError) { bankWarning = ' The payment was voided, but its linked bank row could not be reopened automatically; reconcile that bank row manually.'; }
    }

    const logTable = epfEnsurePaymentReverificationLog_();
    const existingVoidLog = logTable.records.find(function (row) { return String(epfReadCell_(row,'Record ID') || '') === id && String(epfReadCell_(row,'Record Source') || '').toUpperCase() === sourceKey && String(epfReadCell_(row,'Reverification Decision') || '').toUpperCase() === 'PAYMENT VOIDED'; });
    let logId = existingVoidLog ? String(epfReadCell_(existingVoidLog,'Log ID') || '') : epfNewId_('PRV');
    if (!existingVoidLog) epfAppendRecordUnlocked_('Payment Reverification Log',{
      'Log ID':logId,'Record ID':id,'Record Source':sourceKey,'Member ID':memberId,'Payment Date':paymentDate,'Payment Purpose':category,
      'Amount':totalAmount,'Payment Mode':epfReadCell_(sourceRow,'Payment Mode') || requestDetails.paymentMode || '',
      'Reference':epfReadCell_(sourceRow,'UPI Transaction ID / UTR') || requestDetails.reference || '',
      'Receipt Number(s)':receiptNumbers.join(', '),'Original Status':String(sourceStatus).toUpperCase(),
      'Reverification Decision':'PAYMENT VOIDED','Administrator Remarks':reason,'Reviewed By':admin.userId,'Reviewed At':new Date(),
      'Reversal Journal ID':reversalJournalId,'Notice Email Status':'PENDING','Notice Email Error':'','Notice Acknowledged At':''
    });
    SpreadsheetApp.flush();
    lock.releaseLock();
    lockHeld = false;
    const member = epfGetMemberRecord_(memberId);
    let email = String(member && (epfReadCell_(member,'Email ID') || epfReadCell_(member,'Email')) || '').trim();
    try { if (member && typeof intakeRegisteredEmail_ === 'function') email = intakeRegisteredEmail_(member) || email; } catch (emailConflict) { email = ''; }
    let emailStatus = 'NO_MEMBER_EMAIL', emailError = '';
    if (email && email.indexOf('@') > 0) {
      const name = String(member && (epfReadCell_(member,'Full Name') || epfReadCell_(member,'Member Name')) || 'Member');
      const body = 'Date: ' + Utilities.formatDate(new Date(),'Asia/Kolkata','dd MMMM yyyy') + '\n\nDear ' + name + ',\n\nThe Society has reviewed your accepted payment submission and voided it because the recorded details were found to be incorrect. It no longer counts toward your active account balance.\n\nPayment reference: ' + id + '\nPurpose: ' + category + '\nPayment date: ' + (paymentDate instanceof Date ? Utilities.formatDate(paymentDate,'Asia/Kolkata','dd-MMM-yyyy') : String(paymentDate || 'not recorded')) + '\nAmount recorded: ₹' + totalAmount.toLocaleString('en-IN') + '\nReceipt(s): ' + (receiptNumbers.join(', ') || 'not listed') + '\n\nAdministrator reason: ' + reason + '\n\n' + (reversalJournalId ? 'The accounting journal was reversed under reference ' + reversalJournalId + '. ' : 'No posted accounting journal was linked to this receipt. ') + (reopenedBankRows ? 'A linked bank statement row was reopened for Society review. ' : '') + 'The original record is retained in the Society audit history. If you made the payment and still need it recorded, contact the Society to submit or verify the corrected details.\n\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited';
      const link = sourceKey === 'INTIMATION' ? epfPaymentLinkFor_(id, memberId, email) : null;
      try { epfSendSocietyEmail_({to:email,subject:'Society payment record voided – ' + id,body:body + epfPaymentLinkLines_(link).join('\n'),actionLink:link}); emailStatus = 'SENT'; }
      catch (mailError) { emailStatus = 'FAILED'; emailError = String(mailError && mailError.message || mailError || 'Email delivery failed.').slice(0,500); }
    }
    const savedLog = epfReadTable_('Payment Reverification Log',true).records.find(function (row) { return String(epfReadCell_(row,'Log ID') || '') === logId; });
    if (savedLog) epfSetRecordFields_(epfEnsurePaymentReverificationLog_(),savedLog,{'Notice Email Status':emailStatus,'Notice Email Error':emailError});
    const shiftText = laterShift ? ' ' + laterMovements.length + ' later loan entr' + (laterMovements.length === 1 ? 'y keeps its place; its balance was' : 'ies keep their place; their balances were') + ' raised by ₹' + laterShift.principal.toLocaleString('en-IN') + ' principal' + (laterShift.interest ? ' + ₹' + laterShift.interest.toLocaleString('en-IN') + ' interest' : '') + '.' +
      (laterShift.extraInterest > 0.5 ? ' Interest on that ₹' + laterShift.principal.toLocaleString('en-IN') + ' for ' + laterShift.days + ' day(s) at ' + laterShift.rate + '% (about ₹' + laterShift.extraInterest.toLocaleString('en-IN') + ') was not charged because the ' + EPF_VOID_SHIFT_WORD_ + ' had reduced the principal: take it as "Legacy interest balance" on the member\'s next payment if the Society wants it.' : '') : '';
    const restoredText = shiftText + (restoredLoanBalances ? ' Loan balance restored to principal ₹' + restoredLoanBalances.principal.toLocaleString('en-IN') + ', interest ₹' + restoredLoanBalances.interest.toLocaleString('en-IN') + ', penalty ₹' + restoredLoanBalances.penalty.toLocaleString('en-IN') + '.' : '');
    return {success:true,logId:logId,reversalJournalId:reversalJournalId,laterText:shiftText.trim(),message:'The accepted payment was voided from active member balances. Its original receipt and source rows remain visible for audit; the reversal and administrator reason were recorded.' + noJournalNote + restoredText + (reopenedBankRows ? ' ' + reopenedBankRows + ' linked bank row(s) were reopened for reconciliation.' : '') + bankWarning + (emailStatus === 'SENT' ? ' The email for the member waits in Emails to be sent.' : emailStatus === 'FAILED' ? ' Email failed; the in-app member notice remains available.' : ' No registered member email was available; the in-app member notice remains available.')};
  } catch (error) {
    if (lockHeld && lock) { try { lock.releaseLock(); } catch (ignoreLockError) {} }
    return {success:false,message:error.message || 'The accepted payment could not be safely voided.'};
  }
}

function epfAcknowledgePaymentVoidNotice(token, logId) {
  const member = epfRequireMember_(token), id = epfRequired_(logId,'Payment notice');
  const table = epfEnsurePaymentReverificationLog_();
  const row = table.records.find(function (item) {
    return String(epfReadCell_(item,'Log ID') || '') === id && epfMemberIdMatches_(epfReadCell_(item,'Member ID'),member.memberId) &&
      String(epfReadCell_(item,'Reverification Decision') || '').toUpperCase() === 'PAYMENT VOIDED';
  });
  if (!row) throw new Error('This payment notice is not linked to your member account.');
  if (!epfReadCell_(row,'Notice Acknowledged At')) epfSetRecordFields_(table,row,{'Notice Acknowledged At':new Date()});
  return {success:true,message:'Your acknowledgement was recorded. The original payment and its void reason remain in the Society audit history.'};
}

function epfReverifyPaymentRecord(token, recordId, source, decision, remarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = epfRequired_(recordId, 'Payment record ID');
    const note = epfLimit_(epfRequired_(remarks, 'Re-verification remarks'), 1000, 'Remarks');
    const choice = epfNormalize_(decision);
    if (['confirmmatch','flagdiscrepancy'].indexOf(choice) < 0) throw new Error('Choose whether the recorded payment matches or has a discrepancy.');
    let memberId = '', date = '', category = '', amount = 0, mode = '', reference = '', status = '', receipts = [];
    if (String(source || '').toUpperCase() === 'RECEIPT') {
      const receiptTable = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
      const matches = receiptTable.records.filter(function (row) { return String(epfReadCell_(row, 'Receipt Number') || '') === id; });
      if (!matches.length) throw new Error('The receipt was not found. Refresh the payment history.');
      const first = matches[0]; memberId = epfReadCell_(first, 'Member ID'); date = epfReadCell_(first, 'Transaction Date');
      category = epfReadCell_(first, 'Account Head') || epfReadCell_(first, 'Particulars'); mode = epfReadCell_(first, 'Payment Mode');
      reference = epfReadCell_(first, 'Bank/UPI Reference'); status = epfReadCell_(first, 'Verification Status') || epfReadCell_(first, 'Accounting Status');
      amount = matches.reduce(function (sum, row) { return sum + (Number(epfReadCell_(row, 'Amount')) || 0); }, 0); receipts = matches.map(function (row) { return epfReadCell_(row, 'Receipt Number'); });
    } else {
      const table = String(source || '').toUpperCase() === 'REQUEST' ? epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true) : epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true);
      const idField = String(source || '').toUpperCase() === 'REQUEST' ? 'Request ID' : 'Intimation ID';
      const record = table.records.find(function (row) { return String(epfReadCell_(row, idField) || '') === id; });
      if (!record) throw new Error('The payment record was not found. Refresh the payment history.');
      const details = String(source || '').toUpperCase() === 'REQUEST' ? epfTransactionDetails_(record) : {};
      const allocation = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID') || '') === id; }) || {};
      memberId = epfReadCell_(record, 'Member ID'); date = epfReadCell_(record, 'Payment Date') || epfReadCell_(record, 'Request Date');
      category = epfReadCell_(allocation, 'Payment Category') || details.paymentType || 'Other'; amount = Number(epfReadCell_(record, 'Total Amount') || details.totalReceivedAmount || details.amount) || 0;
      mode = epfReadCell_(record, 'Payment Mode') || details.paymentMode || ''; reference = epfReadCell_(record, 'UPI Transaction ID / UTR') || details.reference || '';
      status = epfReadCell_(record, 'Verification Status') || epfReadCell_(record, 'Request Status');
      const marker = 'Intimation ID: ' + id;
      receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.filter(function (row) { return String(epfReadCell_(row, 'Remarks') || '').indexOf(marker) >= 0; }).map(function (row) { return epfReadCell_(row, 'Receipt Number'); });
    }
    const sourceKey = String(source || 'INTIMATION').toUpperCase();
    if (['RECEIPT','REQUEST','INTIMATION'].indexOf(sourceKey) < 0) throw new Error('Choose a supported payment record to re-verify.');
    if (['verified','posted','approved'].indexOf(epfNormalize_(status)) < 0) throw new Error('Only an already verified/posted payment can be re-verified.');
    epfEnsurePaymentReverificationLog_();
    epfAppendRecord_('Payment Reverification Log', {
      'Log ID':epfNewId_('PRV'),'Record ID':id,'Record Source':sourceKey,'Member ID':memberId,
      'Payment Date':date,'Payment Purpose':category,'Amount':amount,'Payment Mode':mode,'Reference':reference,
      'Receipt Number(s)':receipts.filter(Boolean).join(', '),'Original Status':String(status).toUpperCase(),
      'Reverification Decision':choice === 'confirmmatch' ? 'MATCHED' : 'DISCREPANCY FLAGGED',
      'Administrator Remarks':note,'Reviewed By':admin.userId,'Reviewed At':new Date()
    });
    return { success:true, message:choice === 'confirmmatch' ? 'Re-verification was logged as matched. No second receipt or ledger entry was created.' : 'The discrepancy was logged for Society follow-up. The existing receipt and ledger were not changed.' };
  } catch (error) { return { success:false, message:error.message || 'Payment re-verification could not be recorded.' }; }
}

// Voids a receipt the office entered by hand (Accounting entries → receipts)
// when the same money is already recorded another way, e.g. the member's own
// payment intimation. The receipt row stays with VOIDED status, its Journal
// entry gets a reversal, and a bank statement line linked to it goes back to
// "to do" so it can be linked to the entry that stays.
function epfVoidStandaloneReceipt(token, receiptNumber, reason) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = String(epfRequired_(receiptNumber, 'Receipt number')).trim();
    const why = epfLimit_(String(reason || '').trim(), 1000, 'Reason');
    if (why.length < 10) throw new Error('Enter at least 10 characters explaining why this receipt is removed.');
    epfLsRequireNotMoved_(id);
    epfSfRequireNotFinal_(id);
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const receiptTable = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
      const rows = receiptTable.records.filter(function (row) { return String(epfReadCell_(row, 'Receipt Number') || '').trim() === id; });
      if (!rows.length) throw new Error('Receipt ' + id + ' was not found. Refresh the page.');
      if (rows.some(function (row) { return /Intimation ID:\s*\S/i.test(String(epfReadCell_(row, 'Remarks') || '')); }))
        throw new Error('Receipt ' + id + ' belongs to a member payment and is not a receipt of its own. If the payment is right, leave it. If the payment itself is wrong, use “Void accepted payment” on the row of that payment.');
      if (rows.every(function (row) { return epfNormalize_(epfReadCell_(row, 'Verification Status')) === 'voided'; }))
        return { success: true, message: 'Receipt ' + id + ' was already removed.' };
      const journalTable = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true);
      // A RECEIPT_REVERSAL left by an earlier attempt that stopped half-way is
      // this routine's own entry: it is not reversed again, and posting the
      // reversal again returns that same entry (epfJournalPost_ is idempotent).
      const jrows = journalTable.records.filter(function (row) { return String(epfReadCell_(row, 'Source ID') || '').trim() === id &&
        String(epfReadCell_(row, 'Source Type') || '').trim() !== 'RECEIPT_REVERSAL'; });
      const types = jrows.map(function (row) { return String(epfReadCell_(row, 'Source Type') || '').trim(); }).filter(function (t, i, a) { return a.indexOf(t) === i; });
      if (types.some(function (t) { return t !== 'ADMIN_RECEIPT'; }))
        throw new Error('Receipt ' + id + ' was made by another routine (' + types.join(', ') + '). Correct it where it was entered.');
      const posted = rows.some(function (row) { return epfNormalize_(epfReadCell_(row, 'Accounting Status')) === 'posted'; });
      if (posted && !jrows.length) throw new Error('Receipt ' + id + ' is marked posted but its Journal entry was not found. Reconcile the Journal first.');
      const first = rows[0], memberId = String(epfReadCell_(first, 'Member ID') || '');
      let reversalId = '';
      const journalIds = jrows.map(function (row) { return String(epfReadCell_(row, 'Journal Entry ID') || '').trim(); }).filter(function (j, i, a) { return j && a.indexOf(j) === i; });
      journalIds.forEach(function (jid) {
        const lines = jrows.filter(function (row) { return String(epfReadCell_(row, 'Journal Entry ID') || '').trim() === jid; });
        const existing = String(epfReadCell_(lines[0], 'Reversal Entry ID') || '').trim();
        if (existing) { reversalId = existing; return; }
        reversalId = epfJournalPost_({
          sourceType: 'RECEIPT_REVERSAL', sourceId: id, date: new Date(), memberId: memberId,
          description: 'Duplicate receipt ' + id + ' removed · ' + why,
          paymentMode: String(epfReadCell_(first, 'Payment Mode') || ''), reference: String(epfReadCell_(first, 'Bank/UPI Reference') || ''),
          preparedBy: admin.userId,
          lines: lines.map(function (row) { return { accountName: String(epfReadCell_(row, 'Account Name') || '').trim(),
            debit: Number(epfReadCell_(row, 'Credit')) || 0, credit: Number(epfReadCell_(row, 'Debit')) || 0, description: 'Reversal of ' + jid + ' · ' + why }; })
        }, true);
        lines.forEach(function (row) { epfSetRecordFields_(journalTable, row, { 'Reversal Entry ID': reversalId }); });
      });
      epfEnsureColumns_(EPF_PORTAL_SHEETS.RECEIPTS, ['Voided By', 'Voided At', 'Void Reason']);
      rows.forEach(function (row) {
        epfSetRecordFields_(receiptTable, row, { 'Verification Status': 'VOIDED', 'Accounting Status': reversalId ? 'REVERSED' : 'VOIDED_NO_JOURNAL',
          'Accounting Reference': reversalId, 'Voided By': admin.userId, 'Voided At': new Date(), 'Void Reason': why,
          'Remarks': String(epfReadCell_(row, 'Remarks') || '') + ' | VOIDED by ' + admin.userId + ': ' + why });
      });
      epfEnsurePaymentReverificationLog_();
      epfAppendRecord_('Payment Reverification Log', {
        'Log ID': epfNewId_('PRV'), 'Record ID': id, 'Record Source': 'RECEIPT', 'Member ID': memberId,
        'Payment Date': epfReadCell_(first, 'Transaction Date'), 'Payment Purpose': epfReadCell_(first, 'Account Head') || '',
        'Amount': rows.reduce(function (t, row) { return t + (Number(epfReadCell_(row, 'Amount')) || 0); }, 0),
        'Payment Mode': epfReadCell_(first, 'Payment Mode') || '', 'Reference': epfReadCell_(first, 'Bank/UPI Reference') || '',
        'Receipt Number(s)': id, 'Original Status': 'POSTED', 'Reverification Decision': 'PAYMENT VOIDED',
        'Administrator Remarks': why, 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Reversal Journal ID': reversalId
      });
      // A bank statement line that was linked to this receipt goes back to "to do".
      let reopened = 0;
      try {
        const tables = epfFinanceBankQueueTables_(admin.userId, false);
        tables.records.forEach(function (row) {
          if (epfNormalize_(epfReadCell_(row, 'Status')) === 'pending') return;
          const linked = String(epfReadCell_(row, 'Matched Portal Intimation ID') || '').split(/[,\s]+/);
          if (!linked.some(function (x) { return x && (x === id || journalIds.indexOf(x) >= 0); })) return;
          epfFinanceSetBankReconciliationRecord_(tables, row, { 'Status': 'PENDING', 'Reconciliation Decision': '', 'Matched Portal Intimation ID': '',
            'Notes': 'Reopened ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + ': the linked receipt ' + id + ' was removed as a duplicate. Link this line to the entry that stays.' });
          reopened++;
        });
      } catch (ignore) {}
      return { success: true, message: 'Receipt ' + id + ' removed' + (reversalId ? ' and its Journal entry reversed (' + reversalId + ')' : '') + '.' +
        (reopened ? ' ' + reopened + ' bank statement line(s) linked to it are back in Cash & Bank → PNB Statement to link to the entry that stays.' : '') };
    } finally { lock.releaseLock(); }
  } catch (error) { return { success: false, message: error.message || 'The receipt could not be removed.' }; }
}

// "for 01-04-2026 to 31-07-2026, not charged earlier" (dates as yyyy-MM-dd or dd-MM-yyyy).
function epfExtraInterestPeriodText_(from, to) {
  const d = function (v) { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v || ''); };
  return from && to ? 'for ' + d(from) + ' to ' + d(to) + ', not charged earlier' : '(worked out outside the portal, not charged earlier)';
}

// Adds the period to the extra interest of a payment already accepted (it was
// recorded before the period could be entered). Amounts are not changed; only
// the descriptions in Loan Transactions, Loan Account Ledger, Receipts and
// the Journal. apply=false returns the changes for the administrator to see.
function epfAdminSetExtraInterestPeriod(token, paymentId, fromValue, toValue, apply) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = String(epfRequired_(paymentId, 'Payment ID')).trim();
    epfPnOne_(id);
    const iso = function (v) { const s = String(v || '').trim(); let m = s.match(/^(\d{2})-(\d{2})-(\d{4})$/); if (m) return m[3] + '-' + m[2] + '-' + m[1]; m = s.match(/^\d{4}-\d{2}-\d{2}$/); return m ? s : ''; };
    const from = iso(fromValue), to = iso(toValue);
    if (!from || !to || from > to) throw new Error('Enter the period as From and To dates (dd-mm-yyyy), From not after To.');
    const period = epfExtraInterestPeriodText_(from, to);
    const isMine = function (text, prefix) { const t = String(text || ''); const i = t.indexOf(prefix + id); if (i < 0) return false; const next = t.charAt(i + prefix.length + id.length); return !next || next === '-' || /[\s|,.]/.test(next); };
    const changes = [];
    const txTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
    const oldPattern = /(?:Extra interest|Legacy interest balance)(?: \(worked out outside the portal\))? ₹([\d.]+)(?: for [\d-]+ to [\d-]+, not charged earlier)?/;
    const txs = txTable.records.filter(function (r) { const rem = String(epfReadCell_(r, 'Remarks') || ''); return isMine(rem, 'Payment Intimation: ') && oldPattern.test(rem); });
    if (!txs.length) throw new Error('No legacy interest balance was found on payment ' + id + '.');
    const children = [], txIds = [];
    txs.forEach(function (r) {
      const rem = String(epfReadCell_(r, 'Remarks') || ''), amt = rem.match(oldPattern)[1];
      const m = rem.match(/Payment Intimation: (\S+?)(?:\s|\||$)/); if (m) children.push(m[1]);
      txIds.push(String(epfReadCell_(r, 'Transaction ID') || '').trim());
      changes.push({ sheet: 'Loan Transactions', row: r, table: txTable, field: 'Remarks', from: rem, to: rem.replace(oldPattern, 'Legacy interest balance ₹' + amt + ' ' + period) });
    });
    const ledger = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, false);
    (ledger.records || []).forEach(function (r) {
      if (txIds.indexOf(String(epfReadCell_(r, 'Ledger Entry ID') || '').trim()) < 0) return;
      const rem = String(epfReadCell_(r, 'Remarks') || '');
      const add = ' | Includes legacy interest balance ' + period;
      changes.push({ sheet: 'Loan Account Ledger', row: r, table: ledger, field: 'Remarks', from: rem, to: rem.replace(/ \| Includes (?:extra interest|legacy interest balance) for .*$/, '') + add });
    });
    const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
    receipts.records.forEach(function (r) {
      if (String(epfReadCell_(r, 'Account Head') || '').trim() !== 'Interest on Loan') return;
      const rem = String(epfReadCell_(r, 'Remarks') || '');
      if (!children.some(function (c) { return rem.indexOf('Intimation ID: ' + c) >= 0 && !/[A-Za-z0-9]/.test(rem.charAt(rem.indexOf('Intimation ID: ' + c) + 15 + c.length) || ''); })) return;
      const part = String(epfReadCell_(r, 'Particulars') || '').replace(/ \(incl\. ₹[\d,.]+ interest .*\)$/, '');
      const amt = (String(txs[0] && epfReadCell_(txs[0], 'Remarks')).match(oldPattern) || [])[1] || '';
      changes.push({ sheet: 'Receipts', row: r, table: receipts, field: 'Particulars', from: String(epfReadCell_(r, 'Particulars') || ''), to: part + ' (incl. ₹' + Number(amt).toLocaleString('en-IN') + ' legacy interest balance ' + period + ')' });
    });
    const journal = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true);
    journal.records.forEach(function (r) {
      if (children.indexOf(String(epfReadCell_(r, 'Source ID') || '').trim()) < 0) return;
      if (String(epfReadCell_(r, 'Account Name') || '').trim() !== 'Interest Income') return;
      const desc = String(epfReadCell_(r, 'Description') || '');
      const base = desc.replace(/ \(incl\. ₹[\d,.]+ interest .*\)$/, '').replace(/ · (?:extra interest|legacy interest balance) for .*$/, '');
      changes.push({ sheet: 'Journal', row: r, table: journal, field: 'Description', from: desc, to: base + ' · legacy interest balance ' + period });
    });
    const list = changes.filter(function (c) { return c.from !== c.to; }).map(function (c) { return { sheet: c.sheet, field: c.field, from: c.from, to: c.to }; });
    if (!apply) return { success: true, preview: true, changes: list, message: list.length ? list.length + ' description(s) will change. Amounts stay the same.' : 'Nothing to change: the period is already recorded.' };
    changes.forEach(function (c) { if (c.from !== c.to) { const u = {}; u[c.field] = c.to; epfSetRecordFields_(c.table, c.row, u); } });
    epfEnsurePaymentReverificationLog_();
    epfAppendRecord_('Payment Reverification Log', { 'Log ID': epfNewId_('PRV'), 'Record ID': id, 'Record Source': 'INTIMATION',
      'Member ID': epfReadCell_(txs[0], 'Member ID') || '', 'Payment Purpose': 'Legacy interest balance period',
      'Reverification Decision': 'INTEREST PERIOD SET', 'Administrator Remarks': 'Legacy interest balance ' + period + ' (' + list.length + ' description(s) updated; amounts unchanged)',
      'Reviewed By': admin.userId, 'Reviewed At': new Date() });
    return { success: true, message: 'Interest period recorded on payment ' + id + ': ' + period + '. ' + list.length + ' description(s) updated; amounts unchanged.' };
  } catch (error) { return { success: false, message: error.message || 'The interest period could not be recorded.' }; }
}

function epfLoanDocumentFolder_() {
  const folderIter = epfDriveFoldersByName_('EPF Society Loan Disbursement Documents');
  return folderIter.hasNext() ? folderIter.next() : epfDriveCreateFolder_('EPF Society Loan Disbursement Documents');
}

function epfCreateLoanPdf_(title, fileName, buildBody, memberEmail, returnPrivatePreview) {
  const doc = epfDocumentCreate_(title);
  const body = doc.getBody();
  body.clear();
  body.setMarginTop(42).setMarginBottom(42).setMarginLeft(48).setMarginRight(48);
  buildBody(body);
  epfJustifyDocument_(doc);
  doc.saveAndClose();
  const folder = epfLoanDocumentFolder_();
  const source = DriveApp.getFileById(doc.getId());
  const pdf = folder.createFile(source.getAs(MimeType.PDF).setName(fileName));
  folder.addFile(source);
  DriveApp.getRootFolder().removeFile(source);
  if (returnPrivatePreview === true) {
    let previewPdfBase64 = '';
    try {
      previewPdfBase64 = Utilities.base64Encode(pdf.getBlob().getBytes());
    } finally {
      try { pdf.setTrashed(true); } catch (ignorePreviewPdfCleanup) {}
      try { source.setTrashed(true); } catch (ignorePreviewDocCleanup) {}
    }
    return { previewPdfBase64: previewPdfBase64, fileName: fileName };
  }
  epfShareSocietyFile_(pdf, memberEmail);
  return pdf;
}

function epfLoanDocumentHeading_(body, title) {
  const society = body.appendParagraph('THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED');
  society.setHeading(DocumentApp.ParagraphHeading.HEADING2);
  society.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  society.editAsText().setBold(true).setFontFamily('Edu VIC WA NT Hand').setFontSize(10).setForegroundColor('#17365D');
  const heading = body.appendParagraph(title);
  heading.setHeading(DocumentApp.ParagraphHeading.HEADING1);
  heading.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  heading.editAsText().setBold(true).setFontFamily('Edu VIC WA NT Hand').setFontSize(14).setForegroundColor('#17365D');
  const address=body.appendParagraph('Navanagar, Hubballi – 580025');
  address.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  address.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#526174');
  body.appendHorizontalRule();
}

function epfLoanSignatureBox_(body, title, lines, signatureOptions) {
  const options = signatureOptions || {};
  const rows = [[title]];
  (lines || []).forEach(function (line) { rows.push([line]); });
  const signatureImageRow = options.signatureBlob ? rows.length + 1 : -1;
  rows.push([options.signatureBlob ? 'Drawn signature captured in the member portal:' : 'Signature / digital-signature reference:']);
  if (options.signatureBlob) rows.push(['']);
  rows.push([options.capturedAt ? 'Captured during email-OTP session: ' + options.capturedAt : 'Date and place:']);
  const table = body.appendTable(rows);
  table.setBorderWidth(1);
  for (let r = 0; r < table.getNumRows(); r++) {
    const cell = table.getCell(r, 0);
    cell.setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(7).setPaddingRight(7);
    cell.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#293746');
    if (r === 0) cell.editAsText().setBold(true).setForegroundColor('#17365D');
  }
  if (options.signatureBlob) {
    const image = table.getCell(signatureImageRow, 0).appendImage(options.signatureBlob);
    if (image.getWidth() > 220) image.setWidth(220);
  }
  body.appendParagraph(' ');
}

function epfCreateMemberLoanUndertakingPdf_(member, application, loanAccountId, amount, rate, months, emi, firstEmiDate, loanType, signatureOptions) {
  const memberId = String(epfReadCell_(member, 'Member ID') || '');
  const memberName = String(epfReadCell_(member, 'Full Name') || 'Member');
  const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
  const festival = loanType === 'Festival Advance';
  const dateText = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy');
  const pdf = epfCreateLoanPdf_('Member Loan Undertaking and Repayment Consent – ' + loanAccountId, 'Member Loan Undertaking and EMI Schedule - ' + loanAccountId + '.pdf', function (body) {
    epfLoanDocumentHeading_(body, 'MEMBER UNDERTAKING AND REPAYMENT CONSENT');
    body.appendParagraph('Document date: ' + dateText + ' | Loan account: ' + loanAccountId);
    body.appendParagraph('Member: ' + memberName + ' | Member ID: ' + memberId);
    body.appendParagraph('Loan type: ' + loanType + ' | Amount disbursed: ₹' + Number(amount).toLocaleString('en-IN'));
    body.appendParagraph('Loan purpose recorded in application: ' + String(epfReadCell_(application, 'Loan Purpose') || 'Not recorded'));
    body.appendParagraph(festival ? 'Repayment: one payment of ₹24,000 due on ' + Utilities.formatDate(firstEmiDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy') + ', subject to the Society’s recorded terms.' : epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'Annual interest rate: ' + rate + '% | Repayment: one payment of about ₹' + Number(emi).toLocaleString('en-IN') + ' by ' + Utilities.formatDate(firstEmiDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy') + '. If it is not repaid by then, the loan and its interest are adjusted with the member’s fixed deposit.' : 'Annual interest rate: ' + rate + '% | Monthly EMI: ₹' + Number(emi).toLocaleString('en-IN') + ' | Repayment term: up to ' + months + ' months | First due date: ' + Utilities.formatDate(firstEmiDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy'));
    body.appendParagraph('Member declaration');
    body.appendListItem('I confirm that I have reviewed the sanction particulars and repayment schedule attached to this undertaking.');
    body.appendListItem('I acknowledge the Society’s record that the sanctioned amount was disbursed to my registered bank account. I will promptly notify the Society if the credit is not reflected or the bank details are incorrect.');
    body.appendListItem('I agree to repay the loan according to the Society’s approved bye-laws, sanction terms and applicable repayment schedule, subject to applicable law and any correction made by the Society in writing.');
    body.appendListItem('I will report the borrowing to my Department where the applicable service rules require it, and I will submit the generated intimation form with the Department.');
    body.appendParagraph('Repayment method to be selected in the Member Portal: ECS / auto-debit (bank mandate and bank acknowledgement required) or manual UPI / netbanking (payment intimation required for each payment). An ECS selection remains pending Society/bank verification until confirmed.');
    body.appendParagraph(signatureOptions && signatureOptions.signatureBlob
      ? 'This copy includes the member’s drawn signature image, captured in the portal during an email-OTP-authenticated session. The portal’s separate acceptance record is retained. A drawn image is not represented as a certificate-based or statutory eSign. If the Society or Department requires a recognised eSign, upload that separately signed copy.'
      : 'The member may draw a signature in the Member Portal after email-OTP sign-in. The portal records that drawn image and the separate acceptance timestamp; it is not represented as a certificate-based or statutory eSign. If the Society or Department requires a recognised eSign, upload that separately signed copy.');
    epfLoanSignatureBox_(body, 'MEMBER', ['Name: ' + memberName, 'Member ID: ' + memberId], signatureOptions);
    body.appendParagraph('NOMINEE ACKNOWLEDGEMENT');
    body.appendParagraph('I acknowledge that the member has informed me of this borrowing and the Society’s repayment rules. This acknowledgement records awareness only; it does not by itself make the nominee a borrower, co-applicant or guarantor. Any separate obligation must be supported by an independently valid instrument and applicable law.');
    epfLoanSignatureBox_(body, 'NOMINEE (AWARENESS ACKNOWLEDGEMENT)', ['Name: __________________________________________', 'Relationship to member: __________________________']);
    body.appendParagraph('EMI SCHEDULE ANNEXURE').editAsText().setBold(true).setForegroundColor('#17365D');
    body.appendParagraph(festival ? 'One-time repayment notice. The schedule is based on the recorded disbursement date.' : epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'One payment on or before the date shown. If it is repaid earlier, interest is charged only up to that day.' : 'Indicative schedule calculated using monthly reducing principal and the recorded annual rate. Actual allocation or final instalment may change if payments arrive on different dates or the Society records a corrected balance.');
    const schedule = body.appendTable(epfEmiScheduleRows_(amount, rate, months, emi, firstEmiDate, loanType));
    schedule.setBorderWidth(0.5);
    for (let r = 0; r < schedule.getNumRows(); r++) for (let c = 0; c < schedule.getRow(r).getNumCells(); c++) {
      const cell = schedule.getCell(r, c);
      cell.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(3).setPaddingRight(3);
      cell.editAsText().setFontSize(7);
      if (r === 0) { cell.setBackgroundColor('#17365D'); cell.editAsText().setBold(true).setForegroundColor('#FFFFFF'); }
    }
  }, email);
  return pdf;
}

function epfCreateDepartmentLoanIntimationPdf_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType) {
  const memberId = String(epfReadCell_(member, 'Member ID') || '');
  const name = String(epfReadCell_(member, 'Full Name') || 'Member');
  const employeeId = String(epfReadCell_(member, 'Employee ID') || '');
  const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
  const dateFmt = function (date) { return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'); };
  return epfCreateLoanPdf_('Department Loan Intimation – ' + loanAccountId, 'Department Loan Intimation - ' + loanAccountId + '.pdf', function (body) {
    epfLoanDocumentHeading_(body, 'INTIMATION OF BORROWING / LOAN AVAILMENT');
    body.appendParagraph('To: The Head of Office / Competent Authority');
    body.appendParagraph('Subject: Intimation of loan borrowing from the Employees’ Provident Fund Staff Co-operative Credit Society Limited');
    body.appendParagraph('I, ' + name + (employeeId ? ' (Employee ID: ' + employeeId + ')' : '') + ', Member ID ' + memberId + ', hereby submit this intimation for the borrowing recorded below. Please acknowledge receipt for Department records.');
    const rows = [
      ['Particular', 'Recorded details'],
      ['Society loan account', loanAccountId], ['Loan type', loanType],
      ['Loan purpose', String(epfReadCell_(application, 'Loan Purpose') || 'Not recorded')],
      ['Amount disbursed', '₹' + Number(amount).toLocaleString('en-IN')],
      ['Date of disbursement', dateFmt(disbursementDate)],
      ['Annual interest rate', Number(rate) + '%'],
      ['Monthly EMI / repayment', loanType === 'Festival Advance' ? 'One-time ₹24,000' : (epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'One payment of about ' : '') + '₹' + Number(emi).toLocaleString('en-IN')],
      ['First due date', dateFmt(firstEmiDate)],
      ['Repayment term', loanType === 'Festival Advance' ? 'One-time repayment' : epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'One payment within ' + epfEzMonthWords_(months) : Number(months) + ' months']
    ];
    const table = body.appendTable(rows);
    table.setBorderWidth(0.5);
    for (let r = 0; r < table.getNumRows(); r++) for (let c = 0; c < table.getRow(r).getNumCells(); c++) {
      const cell = table.getCell(r, c); cell.setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(6).setPaddingRight(6);
      if (r === 0) { cell.setBackgroundColor('#17365D'); cell.editAsText().setBold(true).setForegroundColor('#FFFFFF'); }
    }
    body.appendParagraph('I confirm that the information above is provided for Department intimation. The Department’s applicable service rules and reporting requirements continue to apply.');
    epfLoanSignatureBox_(body, 'EMPLOYEE / MEMBER', ['Name: ' + name, 'Member ID: ' + memberId, 'Employee ID: ' + (employeeId || '________________________')]);
    epfLoanSignatureBox_(body, 'DEPARTMENT RECEIPT', ['Received by / designation: __________________________', 'Diary / inward number: _____________________________']);
    body.appendParagraph('Member: retain this form and submit it to your Department. The Society portal does not send this form to the Department automatically.');
  }, email);
}

function epfCreateLoanDisbursementAdvicePdf_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType, transferDetails) {
  const details = transferDetails || {};
  const cashDisbursement = epfNormalize_(details.fundAccount) === 'cashinhand';
  const memberId = String(epfReadCell_(member, 'Member ID') || '');
  const name = String(epfReadCell_(member, 'Full Name') || 'Member');
  const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
  const bankAccount = String(details.bankAccount || '').replace(/[\s-]/g, '');
  const accountDisplay = bankAccount ? 'Account ending ' + bankAccount.slice(-4) : 'Not recorded';
  const dateFmt = function (date) { return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy'); };
  return epfCreateLoanPdf_('Loan Disbursement Advice – ' + loanAccountId, 'Loan Disbursement Advice - ' + loanAccountId + '.pdf', function (body) {
    epfLoanDocumentHeading_(body, 'LOAN DISBURSEMENT ADVICE');
    body.appendParagraph('Advice date: ' + dateFmt(disbursementDate));
    body.appendParagraph('To: ' + name + ' (Member ID: ' + memberId + ')');
    body.appendParagraph('Subject: Confirmation of Society loan disbursement');
    body.appendParagraph('Dear ' + name + ',');
    body.appendParagraph(cashDisbursement
      ? 'The Society records that the loan amount below was paid to you in cash against the signed cash voucher / acknowledgment reference listed here. Please retain your signed acknowledgment and notify the Society promptly if any particular needs correction.'
      : 'The Society records that the loan described below was disbursed to your registered bank account. Please check your bank statement and notify the Society promptly if the credit is not reflected or if any recorded particular needs correction.');
    const rows = [
      ['Particular', 'Disbursement details'],
      ['Application ID', String(epfReadCell_(application, 'Application ID') || 'Not recorded')],
      ['Loan account ID', loanAccountId],
      ['Loan type and purpose', loanType + ' — ' + String(epfReadCell_(application, 'Loan Purpose') || 'Not recorded')],
      ['Amount disbursed', '₹' + Number(amount).toLocaleString('en-IN')],
      ['Disbursement date', dateFmt(disbursementDate)],
      cashDisbursement ? ['Payment method', 'Cash paid to member'] : ['Receiving bank', String(details.bankName || 'As recorded in the Society member register')],
      cashDisbursement ? ['Cash paid to', name] : ['Receiving account', accountDisplay],
      ['Society fund account', String(details.fundAccount || 'Not recorded')],
      [cashDisbursement ? 'Cash voucher / acknowledgment reference' : 'Transfer / cheque reference', String(details.transferReference || 'Not recorded')],
      ['Annual interest rate', Number(rate) + '%'],
      [loanType === 'Festival Advance' ? 'One-time repayment' : epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'One payment, about' : 'Monthly EMI', '₹' + Number(emi).toLocaleString('en-IN')],
      ['First repayment due', dateFmt(firstEmiDate)],
      ['Repayment term', loanType === 'Festival Advance' ? 'One-time repayment under the recorded Festival Advance terms' : epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'One payment within ' + epfEzMonthWords_(months) + ', else adjusted with the fixed deposit' : Number(months) + ' months, subject to the attached schedule and sanction terms']
    ];
    const table = body.appendTable(rows);
    table.setBorderWidth(0.5);
    for (let r = 0; r < table.getNumRows(); r++) for (let c = 0; c < table.getRow(r).getNumCells(); c++) {
      const cell = table.getCell(r, c);
      cell.setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(6).setPaddingRight(6);
      if (r === 0) { cell.setBackgroundColor('#17365D'); cell.editAsText().setBold(true).setForegroundColor('#FFFFFF'); }
    }
    body.appendParagraph('The complete repayment schedule and member undertaking are provided separately. If you select ECS / auto-debit, the mandate becomes active only after required bank acknowledgement and Society verification. For manual UPI / netbanking payments, submit a payment intimation for each payment.');
    body.appendParagraph('Submit the prefilled Department borrowing intimation to your office where the applicable service rules require it. The Society portal does not submit that form to the Department.');
    epfLoanSignatureBox_(body, 'FOR THE SOCIETY', ['Authorised Signatory', 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited']);
    body.appendParagraph(cashDisbursement
      ? 'This advice records the Society cash disbursement and signed member acknowledgment reference.'
      : 'This advice records the Society ledger entry. It is not a bank credit confirmation; the member should verify receipt in the registered bank account.');
  }, email);
}

function epfGenerateLoanDisbursementDocuments_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType, transferDetails) {
  const currentLoan = epfLoanPolicyRecord_(application) ? epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function(r) {return String(epfReadCell_(r, 'Loan Account ID')) === String(loanAccountId);}) : null;
  const repaymentPrincipal = currentLoan ? Number(epfReadCell_(currentLoan, 'Outstanding Principal')) || 0 : amount;
  const schedulePdf = epfGenerateEmiSchedulePdf_(member, loanAccountId, repaymentPrincipal, rate, months, emi, firstEmiDate, loanType);
  const undertakingPdf = epfCreateMemberLoanUndertakingPdf_(member, application, loanAccountId, repaymentPrincipal, rate, months, emi, firstEmiDate, loanType);
  const departmentPdf = epfCreateDepartmentLoanIntimationPdf_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType);
  const advicePdf = epfCreateLoanDisbursementAdvicePdf_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType, transferDetails);
  return { advicePdf:advicePdf, schedulePdf:schedulePdf, undertakingPdf:undertakingPdf, departmentPdf:departmentPdf };
}

function epfLoanPostDisbursementColumns_() {
  return [
    'Loan Disbursement Advice PDF URL', 'EMI Schedule PDF URL', 'Member Loan Undertaking PDF URL', 'Department Loan Intimation PDF URL',
    'Member Undertaking Signed URL', 'Member Undertaking Status', 'Member Undertaking Portal Acceptance', 'Member Undertaking Accepted Date',
    'Member Undertaking Signature File ID', 'Member Undertaking Signature Image URL', 'Member Undertaking Signature Captured Date',
    'Member Repayment Mode', 'Repayment Bank Name', 'Repayment Bank Account Number', 'Repayment IFSC Code',
    'ECS Mandate URL', 'ECS Mandate Status', 'Member Statement Video URL', 'Member Statement Video Status',
    'Nominee Statement Video URL', 'Nominee Statement Video Status', 'Nominee Acknowledgement URL', 'Nominee Acknowledgement Status',
    'Department Intimation Signed URL', 'Department Intimation Status', 'Department Intimation Submitted Date',
    'Loan Disbursement Documents Generated Date'
  ];
}

function epfGetLoanPostDisbursementInfo(token, applicationId) {
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, epfLoanPostDisbursementColumns_());
    const application = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('This loan is not recorded as disbursed for the signed-in member.');
    const fields = epfLoanPostDisbursementColumns_();
    const info = {};
    fields.forEach(function (field) { info[field] = epfToClientValue_(epfReadCell_(application, field)); });
    info.success = true;
    info.applicationId = id;
    info.memberId = String(member.memberId);
    const memberRecord = epfGetMemberRecord_(member.memberId);
    info.memberName = String(memberRecord && epfReadCell_(memberRecord, 'Full Name') || '');
    info.loanType = String(epfReadCell_(application, 'Loan Type') || '');
    info.loanAccountId = String(epfReadCell_(application, 'Loan Account ID') || '');
    info.disbursementDate = epfToClientValue_(epfReadCell_(application, 'Disbursement Date'));
    info.canSubmit = !!String(epfReadCell_(application, 'Member Loan Undertaking PDF URL') || '').trim();
    return info;
  } catch (error) { return { success:false, message:error.message || 'Loan disbursement documents could not be loaded.' }; }
}

function epfSaveLoanPostDisbursementConsent(token, applicationId, consentData) {
  let createdSignatureFile = null;
  let createdUndertakingPdf = null;
  let recordUpdated = false;
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const data = consentData || {};
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, epfLoanPostDisbursementColumns_());
    const application = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('This loan is not recorded as disbursed for the signed-in member.');
    if (String(data.acceptTerms || '').toLowerCase() !== 'true') throw new Error('Tick the member undertaking acceptance box before saving.');
    const mode = String(data.repaymentMode || '').trim();
    if (mode !== 'ECS / Auto-debit' && mode !== 'UPI / Netbanking (manual payment)') throw new Error('Choose ECS / auto-debit or UPI / netbanking.');
    const loanAccountId = String(epfReadCell_(application, 'Loan Account ID') || '').trim();
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const loan = loanTable.records.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID')).trim() === loanAccountId; });
    if (!loan) throw new Error('The loan account row is missing. Ask the Society to reconcile the loan before saving your signature.');
    const amount = Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || 0;
    const rate = Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0;
    const months = Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 1;
    const emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
    const disbursementDate = epfParseLoanDate_(epfReadCell_(application, 'Disbursement Date'));
    if (!disbursementDate) throw new Error('The saved disbursement date is missing. Ask the Society to correct the loan record.');
    const firstEmiDate = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date')) || (epfIsFestivalLoan_(application)
      ? new Date(disbursementDate.getFullYear(), disbursementDate.getMonth(), disbursementDate.getDate() + 45)
      : epfNextEmiDate_(disbursementDate));
    if (!(amount > 0) || !(emi > 0) || !firstEmiDate) throw new Error('The saved loan schedule is incomplete. Ask the Society to regenerate the loan documents.');
    const memberRecord = epfGetMemberRecord_(member.memberId);
    if (!memberRecord) throw new Error('The member record could not be verified.');

    const updates = {
      'Member Undertaking Portal Acceptance':'ACCEPTED IN MEMBER SESSION (EMAIL OTP LOGIN)',
      'Member Undertaking Accepted Date':epfReadCell_(application, 'Member Undertaking Accepted Date') || new Date(),
      'Member Repayment Mode':mode
    };
    if (mode === 'ECS / Auto-debit') {
      updates['Repayment Bank Name'] = epfRequired_(data.bankName, 'ECS bank name').trim().slice(0, 120);
      updates['Repayment Bank Account Number'] = String(data.accountNumber || '').replace(/[\s-]/g, '');
      if (!/^\d{6,24}$/.test(updates['Repayment Bank Account Number'])) throw new Error('Enter an ECS bank account number containing 6 to 24 digits.');
      updates['Repayment IFSC Code'] = String(data.ifsc || '').trim().toUpperCase();
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(updates['Repayment IFSC Code'])) throw new Error('Enter a valid 11-character ECS IFSC code.');
      if (!String(epfReadCell_(application, 'ECS Mandate URL') || '').trim()) updates['ECS Mandate Status'] = 'WAITING FOR MEMBER MANDATE AND BANK ACKNOWLEDGEMENT';
    } else if (String(epfReadCell_(application, 'ECS Mandate URL') || '').trim()) {
      updates['ECS Mandate Status'] = 'REVIEW REQUIRED - MEMBER CHANGED REPAYMENT MODE';
    }

    const signatureDataUrl = String(data.signatureDataUrl || '').trim();
    const signatureMatch = signatureDataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    const existingSignatureId = String(epfReadCell_(application, 'Member Undertaking Signature File ID') || '').trim();
    let signatureFile = null;
    let signatureBlob = null;
    let signatureCapturedAt = null;
    if (signatureDataUrl && !signatureMatch) throw new Error('The signature image could not be read. Clear the box and sign again.');
    if (signatureMatch) {
      if (signatureMatch[1].length > 420000) throw new Error('The drawn signature image is too large. Clear it and draw a simpler signature.');
      const signatureBytes = Utilities.base64Decode(signatureMatch[1]);
      if (signatureBytes.length > 300 * 1024) throw new Error('The drawn signature image is too large. Clear it and draw a simpler signature.');
      signatureCapturedAt = new Date();
      const memberEmail = String(epfReadCell_(memberRecord, 'Email ID') || epfReadCell_(memberRecord, 'Email') || '').trim();
      const signatureName = id.replace(/[^A-Za-z0-9_-]/g, '_') + '_member_signature_' + signatureCapturedAt.getTime() + '.png';
      signatureFile = epfLoanDocumentFolder_().createFile(Utilities.newBlob(signatureBytes, 'image/png', signatureName));
      createdSignatureFile = signatureFile;
      epfShareSocietyFile_(signatureFile, memberEmail);
      signatureBlob = signatureFile.getBlob();
    } else if (existingSignatureId) {
      try { signatureFile = DriveApp.getFileById(existingSignatureId); }
      catch (signatureLookupError) { throw new Error('The saved signature file could not be opened. Please draw your signature again.'); }
      signatureBlob = signatureFile.getBlob();
      const priorCapturedAt = epfReadCell_(application, 'Member Undertaking Signature Captured Date');
      signatureCapturedAt = priorCapturedAt instanceof Date && !isNaN(priorCapturedAt.getTime()) ? priorCapturedAt : new Date(priorCapturedAt || Date.now());
      if (isNaN(signatureCapturedAt.getTime())) signatureCapturedAt = new Date();
    } else {
      throw new Error('Draw your signature in the box before saving. Use your finger, stylus, or mouse.');
    }
    const signatureTimeText = Utilities.formatDate(signatureCapturedAt, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy, hh:mm a');
    const loanType = String(epfReadCell_(application, 'Loan Type') || 'Loan');
    createdUndertakingPdf = epfCreateMemberLoanUndertakingPdf_(memberRecord, application, loanAccountId, amount, rate, months, emi, firstEmiDate, loanType, {
      signatureBlob:signatureBlob, capturedAt:signatureTimeText
    });
    Object.assign(updates, {
      'Member Undertaking Signature File ID':signatureFile.getId(),
      'Member Undertaking Signature Image URL':signatureFile.getUrl(),
      'Member Undertaking Signature Captured Date':signatureCapturedAt,
      'Member Loan Undertaking PDF URL':createdUndertakingPdf.getUrl(),
      'Member Undertaking Signed URL':createdUndertakingPdf.getUrl(),
      'Member Undertaking Status':'PENDING SOCIETY REVIEW'
    });
    epfSetRecordFields_(table, application, updates);
    recordUpdated = true;
    try {
      const docsTable = epfReadTable_(EPF_PORTAL_SHEETS.DOCUMENTS, false);
      if (docsTable.sheet) {
        epfEnsureColumns_(EPF_PORTAL_SHEETS.DOCUMENTS, ['Document ID','Member ID','Document Type','Document Name','File URL','Verification Status','Upload Date','Verified By','Remarks']);
        epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS, {
          'Document ID':epfNewId_('DOC'), 'Member ID':member.memberId, 'Document Type':'Member Undertaking with Drawn Signature',
          'Document Name':createdUndertakingPdf.getName(), 'File URL':createdUndertakingPdf.getUrl(), 'Verification Status':'PENDING SOCIETY REVIEW',
          'Upload Date':new Date(), 'Verified By':'', 'Remarks':'Generated after email-OTP member acceptance and drawn signature for application ' + id
        });
      }
    } catch (documentLogError) { console.warn('Could not add the undertaking to the Documents sheet: ' + documentLogError.message); }
    const result = {
      success:true,
      message:(mode === 'ECS / Auto-debit'
        ? 'Your drawn signature and acceptance were saved in the undertaking PDF. ECS remains pending until its signed mandate and bank acknowledgement are submitted and verified.'
        : 'Your drawn signature and acceptance were saved in the undertaking PDF. For each manual payment, submit payment intimation through the Member Portal.'),
      signedUndertakingUrl:createdUndertakingPdf.getUrl()
    };
    return epfAdmin1AlertAfterSuccess_(result, {
      category:'Member loan undertaking and repayment preference', memberId:member.memberId,
      reference:id + ':undertaking:' + mode + ':' + signatureCapturedAt.getTime(),
      submitted:{ applicationId:id, loanAccountId:loanAccountId, repaymentMode:mode, termsAccepted:'Yes', signatureRecorded:'Yes' },
      queue:'Loan Applications – post-disbursement documents'
    });
  } catch (error) {
    if (!recordUpdated) {
      if (createdUndertakingPdf) try { createdUndertakingPdf.setTrashed(true); } catch (ignorePdfTrashError) {}
      if (createdSignatureFile) try { createdSignatureFile.setTrashed(true); } catch (ignoreSignatureTrashError) {}
    }
    return { success:false, message:error.message || 'Repayment preference could not be saved.' };
  }
}

function epfSubmitLoanPostDisbursementFile(token, applicationId, documentType, fileData) {
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const type = String(documentType || '').trim();
    const specs = {
      undertaking:{ field:'Member Undertaking Signed URL', status:'Member Undertaking Status', label:'External signed member undertaking copy', allowed:['application/pdf'], maxBytes:5 * 1024 * 1024, pending:'PENDING SOCIETY REVIEW' },
      'member-video':{ field:'Member Statement Video URL', status:'Member Statement Video Status', label:'Member statement video', allowed:['video/mp4','video/webm'], maxBytes:5 * 1024 * 1024, pending:'PENDING SOCIETY REVIEW' },
      'nominee-video':{ field:'Nominee Statement Video URL', status:'Nominee Statement Video Status', label:'Nominee statement video', allowed:['video/mp4','video/webm'], maxBytes:5 * 1024 * 1024, pending:'PENDING SOCIETY REVIEW' },
      'nominee-acknowledgement':{ field:'Nominee Acknowledgement URL', status:'Nominee Acknowledgement Status', label:'Nominee awareness acknowledgement', allowed:['application/pdf','image/jpeg','image/png'], maxBytes:5 * 1024 * 1024, pending:'PENDING SOCIETY REVIEW' },
      ecs:{ field:'ECS Mandate URL', status:'ECS Mandate Status', label:'ECS mandate and bank acknowledgement', allowed:['application/pdf','image/jpeg','image/png'], maxBytes:5 * 1024 * 1024, pending:'PENDING BANK / SOCIETY VERIFICATION' },
      department:{ field:'Department Intimation Signed URL', status:'Department Intimation Status', label:'Signed department loan intimation / receipt', allowed:['application/pdf','image/jpeg','image/png'], maxBytes:5 * 1024 * 1024, pending:'SUBMITTED BY MEMBER - PENDING SOCIETY REVIEW' }
    };
    const spec = specs[type];
    if (!spec) throw new Error('Choose one of the listed loan-document types.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, epfLoanPostDisbursementColumns_());
    const application = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('Documents can be uploaded only for a loan recorded as disbursed for the signed-in member.');
    if (!String(epfReadCell_(application, 'Member Undertaking Portal Acceptance') || '').trim()) throw new Error('First save the member undertaking acceptance and repayment preference.');
    if (type === 'ecs' && String(epfReadCell_(application, 'Member Repayment Mode') || '') !== 'ECS / Auto-debit') throw new Error('An ECS mandate can be uploaded only after choosing ECS / auto-debit.');
    if (!fileData || typeof fileData !== 'object') throw new Error('Select the ' + spec.label.toLowerCase() + ' file.');
    const match = String(fileData.dataUrl || '').match(/^data:([A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
    const mimeType = String(fileData.mimeType || '').toLowerCase();
    if (!match || match[1].toLowerCase() !== mimeType || spec.allowed.indexOf(mimeType) < 0) throw new Error(spec.label + ' must be ' + (type.indexOf('video') >= 0 ? 'an MP4 or WebM video' : (spec.allowed.length === 1 ? 'a PDF' : 'a PDF, JPG, or PNG')) + '.');
    const bytes = Utilities.base64Decode(match[2]);
    if (bytes.length > spec.maxBytes) throw new Error('The selected file exceeds the 5 MB limit.');
    if (type === 'undertaking' && epfNormalize_(epfReadCell_(application, 'Member Undertaking Portal Acceptance')) === 'acceptedinmembersessionemailotplogin') {
      // Acceptance is recorded independently from a legally recognised eSign; the uploaded PDF is retained for review.
    }
    const originalName = String(fileData.name || type).replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
    const folder = epfLoanDocumentFolder_();
    const file = folder.createFile(Utilities.newBlob(bytes, mimeType, originalName)).setName(id + '_' + type.replace(/[^A-Za-z0-9_-]/g, '_') + '_' + originalName);
    const memberRecord = epfGetMemberRecord_(member.memberId);
    epfShareSocietyFile_(file, String(memberRecord && (epfReadCell_(memberRecord, 'Email ID') || epfReadCell_(memberRecord, 'Email')) || ''));
    const updates = {};
    updates[spec.field] = file.getUrl();
    updates[spec.status] = spec.pending;
    if (type === 'department') updates['Department Intimation Submitted Date'] = new Date();
    epfSetRecordFields_(table, application, updates);
    const docsRead = epfReadTable_(EPF_PORTAL_SHEETS.DOCUMENTS, false);
    if (docsRead.sheet) {
      epfEnsureColumns_(EPF_PORTAL_SHEETS.DOCUMENTS, ['Document ID','Member ID','Document Type','Document Name','File URL','Verification Status','Upload Date','Verified By','Remarks']);
      epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS, { 'Document ID':epfNewId_('DOC'), 'Member ID':member.memberId, 'Document Type':spec.label, 'Document Name':file.getName(), 'File URL':file.getUrl(), 'Verification Status':'PENDING_VERIFICATION', 'Upload Date':new Date(), 'Verified By':'', 'Remarks':'Loan Account ' + String(epfReadCell_(application, 'Loan Account ID') || '') + ' / Application ' + id });
    }
    const adminSetting = epfSettingRecord_(['SOCIETY_EMAIL','SECRETARY_EMAIL']);
    const adminEmail = String(adminSetting && adminSetting.value || '').trim();
    return epfAdmin1AlertAfterSuccess_({ success:true, message:spec.label + ' uploaded to the Society for review. Its status is ' + spec.pending + '.' }, {
      category:'Post-disbursement loan document upload', memberId:member.memberId,
      reference:id + ':' + type + ':' + file.getId(), submitted:{ documentType:spec.label, status:spec.pending, fileName:file.getName() },
      queue:'Loan Applications – post-disbursement documents', alsoTo:adminEmail
    });
  } catch (error) { return { success:false, message:error.message || 'Loan document could not be uploaded.' }; }
}

function epfReissueLoanDisbursementDocuments(token, applicationId) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, epfLoanPostDisbursementColumns_().concat(['Application Status','Loan Account ID','Member ID','Loan Type','Disbursement Date']));
    const application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id; });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('Only an already-disbursed loan can have its member documents regenerated.');
    const loanAccountId = String(epfReadCell_(application, 'Loan Account ID') || '').trim();
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const loan = loanTable.records.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID')).trim() === loanAccountId; });
    if (!loan) throw new Error('The loan account row was not found. Documents were not regenerated. Reconcile the loan register first.');
    const memberId = String(epfReadCell_(application, 'Member ID') || '').trim();
    const member = epfGetMemberRecord_(memberId);
    if (!member) throw new Error('Member record was not found.');
    const amount = Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || 0;
    const rate = Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0;
    const months = Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 1;
    const emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
    const disbursementDate = epfParseLoanDate_(epfReadCell_(application, 'Disbursement Date'));
    if (!disbursementDate) throw new Error('The saved disbursement date is missing. No new accounting entry was made.');
    const firstEmiDate = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date')) || (epfIsFestivalLoan_(application) ? new Date(disbursementDate.getFullYear(), disbursementDate.getMonth(), disbursementDate.getDate() + 45) : epfNextEmiDate_(disbursementDate));
    if (!(amount > 0) || !(emi > 0) || !firstEmiDate) throw new Error('Saved loan amount or EMI is incomplete. No new accounting entry was made.');
    const loanType = String(epfReadCell_(application, 'Loan Type') || 'Loan');
    const documents = epfGenerateLoanDisbursementDocuments_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType, {
      bankName:epfReadCell_(loan, 'Bank Name'), bankAccount:epfReadCell_(loan, 'Bank Account Number'),
      fundAccount:epfReadCell_(loan, 'Disbursement Fund Account'), transferReference:epfReadCell_(loan, 'Cheque / Transfer Reference')
    });
    epfSetRecordFields_(appTable, application, {
      'Loan Disbursement Advice PDF URL':documents.advicePdf.getUrl(),
      'EMI Schedule PDF URL':documents.schedulePdf.getUrl(),
      'Member Loan Undertaking PDF URL':documents.undertakingPdf.getUrl(),
      'Department Loan Intimation PDF URL':documents.departmentPdf.getUrl(),
      'Loan Disbursement Documents Generated Date':new Date()
    });
    const docsTable = epfReadTable_(EPF_PORTAL_SHEETS.DOCUMENTS, false);
    if (docsTable.sheet) {
      epfEnsureColumns_(EPF_PORTAL_SHEETS.DOCUMENTS, ['Document ID','Member ID','Document Type','Document Name','File URL','Verification Status','Upload Date','Verified By','Remarks']);
      [
        { type:'Loan Disbursement Advice', file:documents.advicePdf },
        { type:'EMI Schedule', file:documents.schedulePdf },
        { type:'Member Undertaking and EMI Schedule', file:documents.undertakingPdf },
        { type:'Department Loan Intimation', file:documents.departmentPdf }
      ].forEach(function (item) { epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS, { 'Document ID':epfNewId_('DOC'), 'Member ID':memberId, 'Document Type':item.type, 'Document Name':item.file.getName(), 'File URL':item.file.getUrl(), 'Verification Status':'GENERATED', 'Upload Date':new Date(), 'Verified By':admin.userId, 'Remarks':'Regenerated for already-disbursed application ' + id + '; no accounting entries changed.' }); });
    }
    const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
    let emailNote = '';
    if (email) {
      try { epfSendSocietyEmail_({ to:email, subject:'Loan disbursement documents reissued – ' + loanAccountId, body:'The Society reissued the post-disbursement documents for your existing loan account. No new loan or accounting transaction was created.\n\nAttached: loan disbursement advice, EMI schedule, member undertaking with schedule annexure, and Department loan intimation.\n\nChoose your repayment method and upload the requested acknowledgement files under My Loans → Track Loan Application. An ECS mandate is not active until it has been reviewed.', attachments:[documents.advicePdf.getBlob(),documents.schedulePdf.getBlob(),documents.undertakingPdf.getBlob(),documents.departmentPdf.getBlob()] }); }
      catch (mailError) { emailNote = ' PDFs were generated, but email could not be sent: ' + (mailError.message || 'email service error'); }
    } else emailNote = ' No member email is recorded; use the member portal links to access the PDFs.';
    return { success:true, message:'Member documents regenerated for the existing disbursed loan. No ledger, fund, or disbursement record was changed.' + emailNote, loanAccountId:loanAccountId, adviceUrl:documents.advicePdf.getUrl(), pdfUrl:documents.schedulePdf.getUrl(), undertakingUrl:documents.undertakingPdf.getUrl(), departmentUrl:documents.departmentPdf.getUrl() };
  } catch (error) { return { success:false, message:error.message || 'Loan disbursement documents could not be regenerated.' }; }
}

function epfReviewLoanPostDisbursementItem(token, applicationId, documentType, decision, remarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const type = String(documentType || '').trim();
    const action = String(decision || '').trim().toUpperCase();
    const specs = {
      undertaking:{ field:'Member Undertaking Signed URL', status:'Member Undertaking Status', label:'Member undertaking' },
      'member-video':{ field:'Member Statement Video URL', status:'Member Statement Video Status', label:'Member statement video' },
      'nominee-video':{ field:'Nominee Statement Video URL', status:'Nominee Statement Video Status', label:'Nominee statement video' },
      'nominee-acknowledgement':{ field:'Nominee Acknowledgement URL', status:'Nominee Acknowledgement Status', label:'Nominee acknowledgement' },
      ecs:{ field:'ECS Mandate URL', status:'ECS Mandate Status', label:'ECS mandate and bank acknowledgement' },
      department:{ field:'Department Intimation Signed URL', status:'Department Intimation Status', label:'Department intimation / receipt' }
    };
    const spec = specs[type];
    if (!spec || ['VERIFY','RETURN'].indexOf(action) < 0) throw new Error('Select a valid document and Society review action.');
    const note = String(remarks || '').trim();
    if (action === 'RETURN' && note.length < 5) throw new Error('Record at least five characters explaining the correction requested.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, epfLoanPostDisbursementColumns_().concat(['Application Status','Member ID']));
    const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id; });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('This application is not recorded as disbursed.');
    const url = String(epfReadCell_(application, spec.field) || '').trim();
    if (!url) throw new Error('There is no uploaded file for this document yet.');
    const status = action === 'VERIFY' ? 'VERIFIED BY ' + admin.userId : 'CORRECTION REQUESTED: ' + note;
    const statusUpdate = {}; statusUpdate[spec.status] = status;
    epfSetRecordFields_(table, application, statusUpdate);
    const docs = epfReadTable_(EPF_PORTAL_SHEETS.DOCUMENTS, false);
    if (docs.sheet) {
      const matching = docs.records.slice().reverse().find(function (row) { return String(epfReadCell_(row, 'File URL') || '').trim() === url; });
      if (matching) epfSetRecordFields_(docs, matching, { 'Verification Status':action === 'VERIFY' ? 'VERIFIED' : 'CORRECTION REQUESTED', 'Verified By':admin.userId, 'Remarks':note || 'Reviewed by ' + admin.userId });
    }
    const memberId = String(epfReadCell_(application, 'Member ID') || '').trim();
    const member = epfGetMemberRecord_(memberId);
    const email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || '').trim();
    if (email) try { epfSendSocietyEmail_({ to:email, subject:spec.label + ' review – ' + id, body:'The Society reviewed your ' + spec.label.toLowerCase() + ' for loan application ' + id + '.\nStatus: ' + status + (note ? '\nNote: ' + note : '') + '\n\nSign in to My Loans → Track Loan Application to view your record.' }); } catch (ignore) {}
    return { success:true, message:spec.label + ' marked ' + status + '.' };
  } catch (error) { return { success:false, message:error.message || 'The document review could not be recorded.' }; }
}

function epfGenerateEmiSchedulePdf_(member, loanAccountId, amount, rate, months, emi, firstEmiDate, loanType) {
  const oneTime = epfIsDepositLoan_({ 'Loan Type': loanType });
  const festivalAdvance = loanType === 'Festival Advance';
  const doc = epfDocumentCreate_('EPF Society EMI Schedule – ' + loanAccountId);
  const body = doc.getBody();
  body.clear();
  body.setMarginTop(44).setMarginBottom(44).setMarginLeft(50).setMarginRight(50);
  const title = body.appendParagraph('THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED');
  title.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.editAsText().setBold(true).setFontSize(13).setForegroundColor('#17365D');
  body.appendParagraph((festivalAdvance ? 'Festival Advance Repayment Notice – ' : oneTime ? 'Loan against Deposit: Repayment – ' : 'Indicative EMI Schedule – ') + loanAccountId).setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  body.appendParagraph('Member: ' + String(epfReadCell_(member, 'Full Name') || '') + ' | ID: ' + String(epfReadCell_(member, 'Member ID') || ''));
  body.appendParagraph(festivalAdvance ? 'Advance principal: ₹23,456 | Fixed charge: ₹544 | One-time repayment: ₹24,000 | Due on day 45 after disbursement | Payment accepted through day 48.' : 'Loan: ₹' + amount.toLocaleString('en-IN') + ' | Annual interest: ' + rate + '% | Term: ' + months + (oneTime ? ' months | One payment: ₹' : ' months | EMI: ₹') + emi.toLocaleString('en-IN'));
  body.appendParagraph(festivalAdvance ? 'Late charge after day 48: ₹100 per day, subject to the Society’s registered Bye-laws and executed loan terms.' : oneTime ? 'One payment on or before the date below. If it is not repaid by then, the loan and its interest are adjusted with the member’s fixed deposit.' : 'EMI is due by the 5th of each month. Interest allocation and final instalment may vary with actual daily balances and payment dates.');
  const rows = epfEmiScheduleRows_(amount, rate, months, emi, firstEmiDate, loanType);
  const table = body.appendTable(rows);
  table.setBorderWidth(0.5);
  for (let r = 0; r < table.getNumRows(); r++) {
    for (let c = 0; c < table.getRow(r).getNumCells(); c++) {
      const cell = table.getCell(r, c);
      cell.setPaddingTop(4).setPaddingBottom(4).setPaddingLeft(4).setPaddingRight(4);
      cell.editAsText().setFontSize(7);
      if (r === 0) { cell.setBackgroundColor('#17365D'); cell.editAsText().setBold(true).setForegroundColor('#FFFFFF'); }
    }
  }
  epfJustifyDocument_(doc);
  doc.saveAndClose();
  const folderIter = epfDriveFoldersByName_('EPF Society EMI Statements');
  const folder = folderIter.hasNext() ? folderIter.next() : epfDriveCreateFolder_('EPF Society EMI Statements');
  const source = DriveApp.getFileById(doc.getId());
  const pdf = folder.createFile(source.getAs(MimeType.PDF).setName('EMI Schedule - ' + loanAccountId + '.pdf'));
  folder.addFile(source);
  DriveApp.getRootFolder().removeFile(source);
  epfShareSocietyFile_(pdf, String(epfReadCell_(member, 'Email ID') || ''));
  return pdf;
}

function epfSaveLoanSalarySlip_(fileData, memberId) {
  if (!fileData || typeof fileData !== 'object') throw new Error('Upload your latest salary slip.');
  const match = String(fileData.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
  if (!match || match[1] !== String(fileData.mimeType || '').toLowerCase()) throw new Error('Salary slip must be a PDF, JPG, or PNG file.');
  if (match[2].length > 7 * 1024 * 1024) throw new Error('Salary slip exceeds the 5 MB limit.');
  const bytes = Utilities.base64Decode(match[2]);
  if (bytes.length > 5 * 1024 * 1024) throw new Error('Salary slip exceeds the 5 MB limit.');
  const originalName = String(fileData.name || 'salary-slip').replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
  const folders = epfDriveFoldersByName_('EPF Society Loan Applications');
  const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Loan Applications');
  const blob = Utilities.newBlob(bytes, match[1], originalName);
  const file = folder.createFile(blob).setName('Loan_' + String(memberId).replace(/[^A-Za-z0-9_-]/g, '') + '_SalarySlip_' + originalName);
  const member = epfGetMemberRecord_(memberId);
  epfShareSocietyFile_(file, String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || ''));
  return file.getUrl();
}

function epfSubmitHousingUtilisationCertificate(token, applicationId, fileData) {
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Utilisation Certificate URL', 'Utilisation Certificate Status', 'Utilisation Certificate Submitted Date', 'Utilisation Certificate Remarks']);
    const application = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application) throw new Error('This loan application was not found for your member account.');
    if (epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('The utilisation certificate can be submitted after the loan is disbursed.');
    if (String(epfReadCell_(application, 'Loan Purpose') || '').indexOf('Housing needs') !== 0) throw new Error('A utilisation certificate is required here only for housing-purpose loans.');
    if (epfReadCell_(application, 'Utilisation Certificate URL')) throw new Error('A utilisation certificate has already been submitted. Contact the Society office if you need to replace it.');
    if (!fileData || typeof fileData !== 'object') throw new Error('Select the signed utilisation certificate file.');
    const match = String(fileData.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1] !== String(fileData.mimeType || '').toLowerCase()) throw new Error('The certificate must be a PDF, JPG, or PNG file.');
    if (match[2].length > 7 * 1024 * 1024) throw new Error('The certificate exceeds the 5 MB limit.');
    const bytes = Utilities.base64Decode(match[2]);
    if (bytes.length > 5 * 1024 * 1024) throw new Error('The certificate exceeds the 5 MB limit.');
    const originalName = String(fileData.name || 'utilisation-certificate').replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
    const folders = epfDriveFoldersByName_('EPF Society Loan Applications');
    const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Loan Applications');
    const file = folder.createFile(Utilities.newBlob(bytes, match[1], originalName)).setName(id + '_Utilisation_Certificate_' + originalName);
    const memberRecord = epfGetMemberRecord_(member.memberId);
    epfShareSocietyFile_(file, String(memberRecord && (epfReadCell_(memberRecord, 'Email ID') || epfReadCell_(memberRecord, 'Email')) || ''));
    const disbursed = new Date(epfReadCell_(application, 'Disbursement Date'));
    const submitted = new Date();
    const days = disbursed.getTime() ? Math.floor((new Date(submitted.getFullYear(), submitted.getMonth(), submitted.getDate()) - new Date(disbursed.getFullYear(), disbursed.getMonth(), disbursed.getDate())) / 86400000) : null;
    const status = days !== null && days <= 45 ? 'PENDING_VERIFICATION' : 'SUBMITTED_LATE_PENDING_VERIFICATION';
    epfSetRecordFields_(table, application, {
      'Utilisation Certificate URL': file.getUrl(),
      'Utilisation Certificate Status': status,
      'Utilisation Certificate Submitted Date': submitted,
      'Utilisation Certificate Remarks': days === null ? 'Submitted; disbursement date requires office review.' : (days <= 45 ? 'Submitted within 45 days of disbursement.' : 'Submitted ' + days + ' days after disbursement; office review required.')
    });
    const adminSetting = epfSettingRecord_(['SOCIETY_EMAIL', 'SECRETARY_EMAIL']);
    const adminEmail = String(adminSetting && adminSetting.value || '').trim();
    return epfAdmin1AlertAfterSuccess_({ success:true, message:days !== null && days > 45 ? 'Certificate submitted. It is marked late and requires Society review.' : 'Certificate submitted to the Society for verification.' }, {
      category:'Housing loan utilisation certificate', memberId:member.memberId,
      reference:id + ':utilisation-certificate:' + file.getId(), submitted:{ applicationId:id, status:status, submittedDaysAfterDisbursement:days },
      queue:'Loan Applications – post-disbursement documents', alsoTo:adminEmail
    });
  } catch (error) { return { success: false, message: error.message || 'The certificate could not be submitted.' }; }
}

function epfPostDisbursementDeadline_(application) {
  const disbursed = epfParseLoanDate_(epfReadCell_(application, 'Disbursement Date'));
  return disbursed ? new Date(disbursed.getFullYear(), disbursed.getMonth(), disbursed.getDate() + 30) : null;
}

function epfPostDisbursementLateDays_(deadline, submittedAt) {
  if (!deadline || !submittedAt) return 0;
  const dueDay = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
  const submittedDay = new Date(submittedAt.getFullYear(), submittedAt.getMonth(), submittedAt.getDate());
  return Math.max(0, Math.floor((submittedDay.getTime() - dueDay.getTime()) / 86400000));
}

function epfGetLoanDisbursementBankDetails(token, applicationId, disbursementDate) {
  try {
    epfRequireAdmin_(token);
    const state = epfLoanDisbursementState_(applicationId);
    const application = state.application;
    const memberId = String(epfReadCell_(application, 'Member ID') || '').trim();
    const member = epfGetMemberRecord_(memberId);
    if (!member) throw new Error('Member record was not found.');
    const status = epfNormalize_(epfReadCell_(application, 'Application Status'));
    const allowedInitial = ['pendingsocietyscrutiny','verified','processing','sanctionedpendingprocessingfee','processingfeereceived'];
    const initialReady = state.festival ? allowedInitial.indexOf(status) >= 0 : status === 'processingfeereceived';
    const secondReady = state.secondSpell && !state.secondSpellBlocked && status === 'disbursed';
    if (state.secondSpellBlocked) throw new Error(state.secondSpellBlockReason);
    if (!initialReady && !secondReady) throw new Error('This application is not in a disbursable stage.');
    const amount = state.festival ? 23456 : Math.min(state.spellCap, state.remaining || state.sanctioned);
    const today = epfParseLoanDate_(new Date());
    const secondSpellEligible = !state.secondSpell || (state.eligibleDate && today && today.getTime() >= state.eligibleDate.getTime());
    // disbursementDate: the balance carried in is shown as on the payout date.
    const consolidation = !state.loan && !state.festival ? epfLoanConsolidationPlan_(memberId, String(applicationId), disbursementDate || new Date()) : null;
    const consolidationProblem = [epfWsPayoutProblem_(application, memberId), epfLoanConsolidationProblem_(consolidation, application, state.cashSanction)].filter(Boolean).join(' ');
    const currentAccountBalance = state.loan ? {
      principal:Number(epfReadCell_(state.loan, 'Outstanding Principal')) || Number(epfReadCell_(state.loan, 'Principal Outstanding')) || 0,
      interest:Number(epfReadCell_(state.loan, 'Outstanding Interest')) || 0,
      penalty:Number(epfReadCell_(state.loan, 'Outstanding Penalty')) || 0
    } : null;
    if (currentAccountBalance) currentAccountBalance.total = currentAccountBalance.principal + currentAccountBalance.interest + currentAccountBalance.penalty;
    return { success:true, documentPenaltyFrom:epfDateInputValue_(epfDocPenaltyFrom_()), applicationId:String(applicationId), memberId:memberId, memberName:String(epfReadCell_(member, 'Full Name') || ''), loanType:String(epfReadCell_(application, 'Loan Type') || '').trim(), sanctionedAmount:state.sanctioned, consolidatedAmount:state.consolidatedAmount, newMoneySanctioned:state.cashSanction, previouslyDisbursed:state.disbursed, remainingAmount:state.remaining, disbursementAmount:amount, perSpellCap:state.spellCap, specialLoanApproved:String(epfReadCell_(application, 'Special Loan Status') || '').toUpperCase() === 'APPROVED', disbursementSpell:state.secondSpell ? 2 : 1, secondSpell:state.secondSpell, secondSpellBlocked:!!state.secondSpellBlocked, secondSpellBlockReason:state.secondSpellBlockReason || '', secondSpellEligible:!!secondSpellEligible, consolidation:consolidation, consolidationProblem:consolidationProblem, principalAtSanction:consolidation && epfLoanPolicyRecord_(application) ? Math.max(0, (Number(epfReadCell_(application, 'Consolidated Loan Amount')) || 0) - state.cashSanction) : null, currentAccountBalance:currentAccountBalance, secondSpellEligibleDate:state.eligibleDate ? epfDateInputValue_(state.eligibleDate) : '', bankName:String(epfReadCell_(member, 'Bank Name') || epfReadCell_(member, 'Bank') || '').trim(), accountNumber:String(epfReadCell_(member, 'Bank Account Number') || epfReadCell_(member, 'Account Number') || '').trim(), ifsc:String(epfReadCell_(member, 'IFSC Code') || '').trim() };
  } catch (error) { return { success:false, message:error.message || 'Registered bank details could not be loaded.' }; }
}

function epfUpdateLoanDisbursementBankDetails(token, applicationId, details) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = String(applicationId || '').trim();
    const data = details || {};
    const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
    const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id; });
    if (!application) throw new Error('Loan application was not found.');
    const memberId = String(epfReadCell_(application, 'Member ID') || '').trim();
    const status = epfNormalize_(epfReadCell_(application, 'Application Status'));
    const state = epfLoanDisbursementState_(id);
    const allowedInitial = ['pendingsocietyscrutiny','verified','processing','sanctionedpendingprocessingfee','processingfeereceived'];
    const initialReady = state.festival ? allowedInitial.indexOf(status) >= 0 : status === 'processingfeereceived';
    const secondReady = state.secondSpell && !state.secondSpellBlocked && status === 'disbursed';
    if (state.secondSpellBlocked) throw new Error(state.secondSpellBlockReason);
    if (!initialReady && !secondReady) throw new Error('Bank details can be changed from this screen only for a loan awaiting disbursement.');
    const memberTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Bank Name', 'Bank Account Number', 'IFSC Code']);
    const member = memberTable.records.find(function (row) { return String(epfReadCell_(row, 'Member ID')).trim() === memberId; });
    if (!member) throw new Error('Member record was not found.');
    const bankName = epfRequired_(data.bankName, 'Bank name').trim().slice(0, 120);
    const accountNumber = String(data.accountNumber || '').replace(/[\s-]/g, '');
    if (!/^\d{6,24}$/.test(accountNumber)) throw new Error('Enter a bank account number containing 6 to 24 digits.');
    const ifsc = String(data.ifsc || '').trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new Error('Enter a valid 11-character IFSC code.');
    const old = { bankName:String(epfReadCell_(member, 'Bank Name') || epfReadCell_(member, 'Bank') || '').trim(), accountNumber:String(epfReadCell_(member, 'Bank Account Number') || epfReadCell_(member, 'Account Number') || '').trim(), ifsc:String(epfReadCell_(member, 'IFSC Code') || '').trim() };
    const changed = old.bankName !== bankName || old.accountNumber.replace(/[\s-]/g, '') !== accountNumber || old.ifsc.toUpperCase() !== ifsc;
    if (changed) {
      epfSetRecordFields_(memberTable, member, { 'Bank Name':bankName, 'Bank Account Number':accountNumber, 'IFSC Code':ifsc });
      epfEnsureColumns_('Bank Details Change Log', ['Change ID','Change Date','Application ID','Member ID','Updated By','Old Bank Name','Old Account Number','Old IFSC','New Bank Name','New Account Number','New IFSC','Remarks']);
      epfAppendRecord_('Bank Details Change Log', { 'Change ID':epfNewId_('BANK'), 'Change Date':new Date(), 'Application ID':id, 'Member ID':memberId, 'Updated By':admin.userId, 'Old Bank Name':old.bankName, 'Old Account Number':old.accountNumber, 'Old IFSC':old.ifsc, 'New Bank Name':bankName, 'New Account Number':accountNumber, 'New IFSC':ifsc, 'Remarks':'Bank details confirmed or corrected before loan disbursement.' });
    }
    return { success:true, changed:changed, message:changed ? 'Updated bank details in Members and recorded the change in Bank Details Change Log.' : 'Bank details were confirmed; no update was needed.' };
  } catch (error) { return { success:false, message:error.message || 'Bank details could not be updated.' }; }
}

function epfGetPostDisbursementDocumentInfo(token, applicationId) {
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Post-Disbursement Documents URL', 'Post-Disbursement Documents Status', 'Post-Disbursement Delay Days', 'Post-Disbursement Delay Penalty Due', 'Post-Disbursement Penalty Status']);
    const application = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('This loan is not recorded as disbursed for the signed-in member.');
    const checklist = typeof epfSanctionGetChecklist_ === 'function' ? epfSanctionGetChecklist_(id) : null;
    const requiredDocs = checklist ? [
      checklist.agreement ? 'Loan agreement-cum-undertaking' : '',
      checklist.ecs ? 'ECS / NACH mandate' : '',
      checklist.nominee ? 'Additional nominee acknowledgement' : '',
      checklist.utilisation ? 'Utilisation certificate' : '',
      checklist.other ? String(checklist.otherText || 'Other document') : ''
    ].filter(Boolean) : [];
    if (!requiredDocs.length) throw new Error('The Society has not recorded a document checklist for this loan. Contact the Society office.');
    const deadline = epfPostDisbursementDeadline_(application);
    if (!deadline) throw new Error('The recorded disbursement date is missing. Contact the Society office.');
    const existingUrl = String(epfReadCell_(application, 'Post-Disbursement Documents URL') || '').trim();
    const submittedAt = epfReadCell_(application, 'Post-Disbursement Documents Submitted Date');
    const lateDays = existingUrl ? Number(epfReadCell_(application, 'Post-Disbursement Delay Days')) || 0 : epfPostDisbursementLateDays_(deadline, new Date());
    const penaltyDue = existingUrl ? Number(epfReadCell_(application, 'Post-Disbursement Delay Penalty Due')) || 0 : epfDocPenaltyAmount_(application, lateDays);
    return { success: true, applicationId: id, requiredDocuments: requiredDocs.join(', '), deadline: Utilities.formatDate(deadline, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy'), submitted: !!existingUrl, documentsUrl: existingUrl, documentStatus: String(epfReadCell_(application, 'Post-Disbursement Documents Status') || ''), lateDays: lateDays, penaltyDue: penaltyDue, penaltyStatus: String(epfReadCell_(application, 'Post-Disbursement Penalty Status') || ''), decisionRemarks: String(epfReadCell_(application, 'Post-Disbursement Waiver Decision Remarks') || '') };
  } catch (error) { return { success: false, message: error.message || 'Document submission details could not be loaded.' }; }
}

// waiverReason: for late documents, the member's request to waive the charge
// (may also be sent later). No payment is taken with the documents.
function epfSubmitPostDisbursementDocuments(token, applicationId, fileData, waiverReason) {
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
      'Post-Disbursement Documents URL','Post-Disbursement Documents Status',
      'Post-Disbursement Documents Submitted Date','Post-Disbursement Documents Remarks',
      'Post-Disbursement Delay Days','Post-Disbursement Delay Penalty Due',
      'Post-Disbursement Penalty Payment Intimation ID','Post-Disbursement Penalty Status'
    ].concat(EPF_DOC_PENALTY_COLUMNS_));
    const application = table.records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim();
    });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed') throw new Error('These documents can be submitted only after this loan is disbursed.');
    const checklist = typeof epfSanctionGetChecklist_ === 'function' ? epfSanctionGetChecklist_(id) : null;
    if (!checklist || ![checklist.agreement,checklist.ecs,checklist.nominee,checklist.utilisation,checklist.other].some(Boolean)) throw new Error('The Society has not recorded a post-disbursement document checklist for this application. Contact the Society office.');
    if (epfReadCell_(application, 'Post-Disbursement Documents URL')) throw new Error('Post-disbursement documents have already been submitted. Contact the Society if a correction is needed.');
    const disbursed = epfParseLoanDate_(epfReadCell_(application, 'Disbursement Date'));
    if (!disbursed) throw new Error('The disbursement date is missing. Ask the Society to update the loan register.');
    const deadline = epfPostDisbursementDeadline_(application);
    const submitted = new Date();
    if (submitted.getTime() < disbursed.getTime()) throw new Error('The recorded disbursement date is in the future. Contact the Society office.');
    const lateDays = epfPostDisbursementLateDays_(deadline, submitted);
    const penaltyDue = epfDocPenaltyAmount_(application, lateDays);
    const waiver = penaltyDue > 0 && String(waiverReason || '').trim() ? epfDocPenaltyReason_(waiverReason) : '';
    if (!fileData || typeof fileData !== 'object') throw new Error('Select one combined file containing all documents marked in the checklist.');
    const match = String(fileData.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1] !== String(fileData.mimeType || '').toLowerCase()) throw new Error('Documents must be a PDF, JPG, or PNG file.');
    if (match[2].length > 7 * 1024 * 1024) throw new Error('The combined document file exceeds the 5 MB limit.');
    const bytes = Utilities.base64Decode(match[2]);
    if (bytes.length > 5 * 1024 * 1024) throw new Error('The combined document file exceeds the 5 MB limit.');
    const originalName = String(fileData.name || 'loan-documents').replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
    const folders = epfDriveFoldersByName_('EPF Society Loan Applications');
    const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Loan Applications');
    const file = folder.createFile(Utilities.newBlob(bytes, match[1], originalName)).setName(id + '_Post_Disbursement_Documents_' + originalName);
    const memberRecord = epfGetMemberRecord_(member.memberId);
    epfShareSocietyFile_(file, String(memberRecord && (epfReadCell_(memberRecord, 'Email ID') || epfReadCell_(memberRecord, 'Email')) || ''));
    const late = lateDays > 0;
    epfSetRecordFields_(table, application, epfDocPenaltySubmitFields_(file.getUrl(), submitted, lateDays, penaltyDue, waiver));
    const adminSetting = epfSettingRecord_(['SOCIETY_EMAIL','SECRETARY_EMAIL']);
    const adminEmail = String(adminSetting && adminSetting.value || '').trim();
    return epfAdmin1AlertAfterSuccess_({ success:true, message:!late ? 'Documents submitted to the Society for verification within the 30-day period.' : !(penaltyDue > 0) ? 'Documents submitted to the Society for verification.' : 'Documents submitted ' + lateDays + ' day(s) late. The charge is ₹' + penaltyDue.toLocaleString('en-IN') + '. ' + (waiver ? 'Your waiver request was sent with them. Do not pay until the Society decides.' : 'Do not pay now: first send a waiver request from Track Loan Application.') }, {
      category:'Post-disbursement loan documents', memberId:member.memberId,
      reference:id + ':post-disbursement-documents:' + file.getId(),
      submitted:{ applicationId:id, status:waiver ? 'Submitted late; waiver request to decide' : late ? 'Submitted late' : 'Pending verification', delayedDays:lateDays, delayPenaltyDue:penaltyDue },
      queue:'Loan Applications – post-disbursement documents', alsoTo:adminEmail
    });
  } catch (error) { return { success:false, message:error.message || 'The post-disbursement documents could not be submitted.' }; }
}

function epfSubmitPostDisbursementPenaltyPayment(token, applicationId, paymentDetails) {
  try {
    const member = epfRequireMember_(token);
    const id = epfRequired_(applicationId, 'Loan application ID');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application Status', 'Member ID', 'Post-Disbursement Documents URL', 'Post-Disbursement Delay Days', 'Post-Disbursement Delay Penalty Due', 'Post-Disbursement Penalty Status', 'Post-Disbursement Penalty Payment Intimation ID']);
    const application = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id && String(epfReadCell_(row, 'Member ID')).trim() === String(member.memberId).trim(); });
    if (!application || epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'disbursed' || !epfReadCell_(application, 'Post-Disbursement Documents URL')) throw new Error('The late document submission was not found for this member.');
    if (['payable', 'rejected'].indexOf(epfNormalize_(epfReadCell_(application, 'Post-Disbursement Penalty Status'))) < 0) throw new Error('The charge for late documents can be paid only after the Society has decided your waiver request, or again when it could not accept the earlier payment.');
    const amount = Number(epfReadCell_(application, 'Post-Disbursement Delay Penalty Due')) || 0;
    const delayDays = Number(epfReadCell_(application, 'Post-Disbursement Delay Days')) || 0;
    if (!(amount > 0) || !(delayDays > 0)) throw new Error('No late-document penalty is recorded for this submission.');
    if (!paymentDetails || Number(paymentDetails.amount) !== amount) throw new Error('The recorded delay penalty is ₹' + amount.toLocaleString('en-IN') + '.');
    const paymentDate = epfParseLoanDate_(paymentDetails.paymentDate);
    if (!paymentDate || paymentDate.getTime() > epfParseLoanDate_(new Date()).getTime()) throw new Error('Enter a valid penalty payment date that is not in the future.');
    const deadline = epfPostDisbursementDeadline_(application);
    if (!deadline || paymentDate.getTime() <= deadline.getTime()) throw new Error('The penalty payment date must be after the 30-day document deadline.');
    const result = epfSubmitPaymentIntimation_(member, {
      paymentIntent: 'Already paid — submit payment details', amount: amount, loanApplicationId: id, paymentDate: paymentDetails.paymentDate,
      paymentMode: paymentDetails.paymentMode, reference: paymentDetails.reference,
      proofUrl: paymentDetails.proofUrl || ''
    }, 'Post-Disbursement Document Delay Penalty');
    if (!result || !result.success) throw new Error(result && result.message || 'Penalty payment intimation could not be resubmitted.');
    epfSetRecordFields_(table, application, { 'Post-Disbursement Penalty Payment Intimation ID': result.recordId || '', 'Post-Disbursement Penalty Status': 'PENDING_PAYMENT_VERIFICATION' });
    // The receipt read for this form is used now, so it cannot be sent again.
    if (paymentDetails.receiptPi) epfSafeCall_(function () { const d = epfSmartPaymentLoadDraft_(member.memberId, paymentDetails.receiptPi); epfSetRecordFields_(d.table, d.row, { 'Status': 'SUBMITTED', 'Submitted At': new Date(), 'Intimation ID': result.recordId || '', 'Purposes': 'Late documents charge ₹' + amount }); }, null);
    return { success: true, message: 'Payment details for the late documents charge were sent to the Society for verification.' };
  } catch (error) { return { success: false, message: error.message || 'Penalty payment could not be resubmitted.' }; }
}

function epfDisburseLoan(token, applicationId, disbursement) {
  try {
    const admin = epfRequireAdmin_(token);
    const details = disbursement || {};
    const fundAccount = epfRequired_(details.fundAccount, 'Disbursement fund account');
    if (!epfLoanDisbursementAccounts_().some(function (account) { return epfNormalize_(account) === epfNormalize_(fundAccount); })) throw new Error('Choose a listed bank, transfer, or Cash in Hand fund account as the disbursement source.');
    const cashDisbursement = epfNormalize_(fundAccount) === 'cashinhand';
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Disbursement Status', 'Loan Account ID', 'Disbursement Date', 'First Disbursement Date', 'Last Disbursement Date', 'Cheque / Transfer Reference', 'Disbursed By', 'EMI Amount', 'Disbursement Spell', 'Disbursement Amount This Spell', 'Total Disbursed Amount', 'Remaining Sanctioned Amount', 'Second Spell Eligible Date', 'Consolidated Sanction Exposure', 'Existing Balance Consolidated at First Disbursement', 'Consolidated Principal at Latest Disbursement', 'Consolidated Interest at Latest Disbursement', 'Consolidated Penalty at Latest Disbursement', 'Consolidated Total Outstanding at Latest Disbursement', 'Consolidated Balance As Of Date'].concat(epfLoanPostDisbursementColumns_()));
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    let appTable, application, festivalAdvance = false, existingLoan = null, currentLoanTable = null, secondSpell = false, disbursementSpell = 1;
    let memberId = '';
    let consolidationPlan = null;
    let journalNotice = '';
    try {
      appTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
      application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
      if (!application) throw new Error('Loan application not found.');
      epfEzCheckDisburser_(application, admin);
      festivalAdvance = epfIsFestivalLoan_(application);
      if (festivalAdvance) epfFestivalFundCheck_(fundAccount);
      const appStatus = epfNormalize_(epfReadCell_(application, 'Application Status'));
      memberId = String(epfReadCell_(application, 'Member ID')).trim();
      existingLoan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); }) || null;
      const existingDisbursed = existingLoan ? (Number(epfReadCell_(existingLoan, 'Loan Amount Disbursed')) || 0) : 0;
      const sanctionedForState = epfLoanCashSanction_(application);
      const existingRemaining = Math.max(0, sanctionedForState - existingDisbursed);
      secondSpell = !!existingLoan && !festivalAdvance && existingRemaining > 0;
      disbursementSpell = secondSpell ? 2 : 1;
      if (festivalAdvance) {
        if (['pendingsocietyscrutiny','verified','processing','sanctionedpendingprocessingfee','processingfeereceived'].indexOf(appStatus) < 0) throw new Error('The Festival Advance is not ready for an administrator decision. Confirm the member, nominee and surety submission is complete.');
        if (Number(epfReadCell_(application, 'Requested Loan Amount')) !== 23456) throw new Error('Festival Advance principal must be ₹23,456.');
        if (!epfFestivalApplicationConsentsComplete_(application)) throw new Error('The member, nominee and surety must complete the existing email consent process before the administrator can disburse this Festival Advance.');
        const eligibility = epfCalculateLoanEligibility_(memberId, Number(epfReadCell_(application, 'Basic Salary at Application')) || null, applicationId);
        if (!eligibility.festivalEligible) throw new Error((eligibility.ineligibilityReasons || []).join(' ') || 'Current records do not establish Festival Advance eligibility.');
        if (epfHasActiveFestivalAdvance_(memberId, applicationId)) throw new Error('This member already has an active Festival Advance. Close it before disbursing another.');
      } else {
        if (!secondSpell && appStatus !== 'processingfeereceived') throw new Error('Only a regular loan with verified processing fee can be disbursed.');
        if (secondSpell && appStatus !== 'disbursed') throw new Error('The second regular-loan spell is available only after the first spell is recorded as disbursed.');
        if (secondSpell && Number(epfReadCell_(existingLoan, 'Disbursement Spell')) >= 2) throw new Error('This application has already used its second disbursement spell.');
      }
      if (!secondSpell && ['disbursed', 'disbursementinprogress'].indexOf(epfNormalize_(epfReadCell_(application, 'Disbursement Status'))) >= 0) throw new Error('This loan is already disbursed or has a disbursement in progress. Reconcile it with the administrator before retrying.');
    } finally { lock.releaseLock(); }
      memberId = String(epfReadCell_(application, 'Member ID')).trim();
      const member = epfGetMemberRecord_(memberId);
      if (!member) throw new Error('Member record was not found.');
      const bankName = String(epfReadCell_(member, 'Bank Name') || epfReadCell_(member, 'Bank')).trim();
      const bankAccount = String(epfReadCell_(member, 'Bank Account Number') || epfReadCell_(member, 'Account Number')).trim();
      const ifsc = String(epfReadCell_(member, 'IFSC Code') || '').trim();
      if (!cashDisbursement && (!bankName || !bankAccount || !ifsc)) throw new Error('Member bank name, account number, and IFSC must be recorded in Members before bank disbursement.');
      const sanctionedAmount = festivalAdvance ? 23456 : (Number(epfReadCell_(application, 'Sanctioned Amount')) || 0);
      const cashSanction = epfLoanCashSanction_(application);
      const sharesProblem = epfWsPayoutProblem_(application, memberId);
      if (sharesProblem) throw new Error(sharesProblem);
      if (!existingLoan && !festivalAdvance) {
        consolidationPlan = epfLoanConsolidationPlan_(memberId, String(applicationId), details.disbursementDate || new Date());
        if (consolidationPlan.sources.length && details.confirmConsolidationBalances !== true) throw new Error('Verify the separate principal, interest and penalty balances before consolidating. Tick the box under "The member already has a running loan" on the disbursement page.');
        if (consolidationPlan.sources.length && String(details.consolidationSignature || '') !== consolidationPlan.signature) throw new Error('Review the existing balances in the disbursement preview before confirming consolidation.');
        const planProblem = epfLoanConsolidationProblem_(consolidationPlan, application, cashSanction);
        if (planProblem) throw new Error(planProblem);
      }
      const alreadyDisbursed = existingLoan ? (Number(epfReadCell_(existingLoan, 'Loan Amount Disbursed')) || 0) : 0;
      const remainingBeforeSpell = Math.max(0, cashSanction - alreadyDisbursed);
      const spellCap = festivalAdvance ? 23456 : epfLoanPolicySpellCap_(application);
      const amount = festivalAdvance ? 23456 : Math.min(spellCap, remainingBeforeSpell || sanctionedAmount);
      if (!festivalAdvance && !(amount > 0)) throw new Error('No sanctioned amount remains for disbursement.');
      if (!festivalAdvance && secondSpell && remainingBeforeSpell > spellCap) throw new Error('The remaining sanctioned amount exceeds the approved per-spell limit. A fresh application is required for any further amount.');
      const fundBalance = epfLoanFundBalances_().find(function (row) { return epfNormalize_(row.account) === epfNormalize_(fundAccount); });
      if (!(amount > 0) || !fundBalance || amount > fundBalance.available) throw new Error('The ' + fundAccount + ' fund balance is insufficient. Record or update that account under Admin → Loan Disbursement Funds before proceeding.');
      const transferReference = epfRequired_(details.transferReference, cashDisbursement ? 'Signed cash voucher / member acknowledgment reference' : 'Cheque / bank transfer reference');
      const disbursementDate = details.disbursementDate ? (epfParseLoanDate_(details.disbursementDate) || new Date(details.disbursementDate)) : new Date(); // yyyy-MM-dd = that day, not 05:30
      if (isNaN(disbursementDate.getTime())) throw new Error('Enter a valid disbursement date.');
      const actualToday = epfParseLoanDate_(new Date());
      const enteredDisbursementDate = epfParseLoanDate_(disbursementDate);
      if (!enteredDisbursementDate || !actualToday || enteredDisbursementDate.getTime() > actualToday.getTime()) throw new Error('The disbursement date cannot be in the future.');
      const firstDisbursementDate = existingLoan ? epfParseLoanDate_(epfReadCell_(existingLoan, 'First Disbursement Date') || epfReadCell_(existingLoan, 'Disbursement Date')) : null;
      if (!festivalAdvance && secondSpell) {
        const eligibleDate = epfAddLoanDays_(firstDisbursementDate, EPF_SECOND_SPELL_WAIT_DAYS_);
        if (!eligibleDate || !actualToday || actualToday.getTime() < eligibleDate.getTime() || enteredDisbursementDate.getTime() < eligibleDate.getTime()) throw new Error('The second spell can be disbursed only on or after ' + Utilities.formatDate(eligibleDate || new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy') + ' (30 complete days after the first disbursement).');
      }
      const loanType = String(epfReadCell_(application, 'Loan Type') || '').trim();
       festivalAdvance = loanType.replace(/\s+/g, ' ').trim().toLowerCase() === 'festival advance';
      const rate = festivalAdvance ? 0 : (Number(epfReadCell_(application, 'Interest Rate')) || 8);
      const months = festivalAdvance ? 1 : (Number(epfReadCell_(application, 'Repayment Period (Months)')) || 60);
      const sanctionedEmi = Number(epfReadCell_(application, 'Sanctioned EMI Amount')) || 0;
      const emi = festivalAdvance ? 24000 : (sanctionedEmi > 0 ? sanctionedEmi : epfRoundedLoanEmi_((existingLoan ? Number(epfReadCell_(existingLoan, 'Outstanding Principal'))||0 : (consolidationPlan ? consolidationPlan.principal : 0)) + (secondSpell ? remainingBeforeSpell : cashSanction), rate, months));
      let loanAccountId = epfNewId_('LA');
      // PLAN is the member's one loan account (decided 19-12-2026): a new regular
      // loan is added to the member's PLAN row instead of opening a new account.
      // The LA-/application number stays only as the application ID.
      let planTopUp = false;
      if (!festivalAdvance && !existingLoan && !epfIsDepositLoan_(application)) {
        let planNumber = '';
        try { planNumber = epfMemberAccountNumbers_(memberId).plan || ''; } catch (ignorePlan) {}
        const planRow = planNumber ? epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (row) { return epfLoanAccountIdMatches_(epfReadCell_(row, 'Loan Account ID'), planNumber); }) : null;
        if (planNumber && !planRow) loanAccountId = planNumber;
        else if (planRow && epfMemberIdMatches_(epfReadCell_(planRow, 'Member ID'), memberId) && !epfIsFestivalLoan_(planRow)) {
          // An open PLAN row must be one of the balances consolidated into this loan; a closed one is reopened.
          const inPlan = consolidationPlan && consolidationPlan.sources.some(function (src) { return epfLoanAccountIdMatches_(src.accountId, planNumber); });
          if (inPlan || !epfLoanIsOpen_(planRow)) { loanAccountId = planNumber; planTopUp = true; }
        }
      }
      const firstEmiDate = festivalAdvance ? new Date(disbursementDate.getFullYear(), disbursementDate.getMonth(), disbursementDate.getDate() + 45) : epfIsDepositLoan_(application) ? epfEzLastDay_(disbursementDate, epfEzdMonths_(months)) : epfNextEmiDate_(disbursementDate);
      const depositTerms = epfIsDepositLoan_(application) ? { 'Repay By Date': firstEmiDate, 'Repay From': String(epfReadCell_(application, 'Deposit Loan Repaid From') || 'OWN') } : {};
      epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Repay By Date', 'Repay From', 'Loan Account ID', 'Application ID', 'Member ID', 'Loan Type', 'Loan Amount Sanctioned', 'Loan Amount Disbursed', 'Disbursement Spell', 'First Disbursement Date', 'Last Disbursement Date', 'Second Spell Eligible Date', 'Annual Interest Rate', 'Repayment Period (Months)', 'EMI Amount', 'Loan Status', 'Outstanding Principal', 'Outstanding Interest', 'Outstanding Penalty', 'Outstanding As Of Date', 'Refreshed Terms Notice Required', 'Sanction Date', 'Disbursement Date', 'First EMI Date', 'Bank Name', 'Bank Account Number', 'IFSC Code', 'Cheque / Transfer Reference', 'Disbursement Fund Account', 'Consolidated Sanction Exposure', 'Existing Balance Consolidated at First Disbursement', 'Consolidated Principal at Latest Disbursement', 'Consolidated Interest at Latest Disbursement', 'Consolidated Penalty at Latest Disbursement', 'Consolidated Total Outstanding at Latest Disbursement', 'Consolidated Balance As Of Date']);
      epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Principal Amount', 'Interest Amount', 'Penalty Amount', 'Penalty Due', 'Total Amount', 'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks', 'Accounting Status', 'Accounting Reference', 'Disbursement Fund Account']);
      epfEnsureLoanAccountLedger_();
      const generatedLoanRecord = planTopUp ? null : epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID')).trim() === loanAccountId; });
      if (generatedLoanRecord) throw new Error('Generated loan account ID collision. Retry once.');
      lock.waitLock(15000);
      try {
        appTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
        application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
        if (!application) throw new Error('Loan status changed before disbursement. Reload the application.');
        currentLoanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false);
        existingLoan = currentLoanTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); }) || null;
        const currentFestivalAdvance = epfIsFestivalLoan_(application);
        const currentAlreadyDisbursed = existingLoan ? (Number(epfReadCell_(existingLoan, 'Loan Amount Disbursed')) || 0) : 0;
        const currentSanctioned = epfLoanCashSanction_(application);
        if (currentSanctioned !== cashSanction || currentAlreadyDisbursed !== alreadyDisbursed) throw new Error('The disbursement balance changed. Reload and review before retrying.');
        const currentRemaining = Math.max(0, currentSanctioned - currentAlreadyDisbursed);
        secondSpell = !!existingLoan && !currentFestivalAdvance && currentRemaining > 0;
        disbursementSpell = secondSpell ? 2 : 1;
        if (!secondSpell && ['disbursed', 'disbursementinprogress'].indexOf(epfNormalize_(epfReadCell_(application, 'Disbursement Status'))) >= 0) throw new Error('Loan status changed before disbursement. Reload the application.');
        if (secondSpell && epfNormalize_(epfReadCell_(application, 'Disbursement Status')) !== 'disbursed') throw new Error('The first disbursement is not yet recorded. Reload the application.');
        if (secondSpell && Number(epfReadCell_(existingLoan, 'Disbursement Spell')) >= 2) throw new Error('This application has already used its second disbursement spell.');
        if (secondSpell && currentRemaining > epfLoanPolicySpellCap_(application)) throw new Error('The remaining sanctioned amount exceeds the approved per-spell limit. A fresh application is required for any further amount.');
        const currentAppStatus = epfNormalize_(epfReadCell_(application, 'Application Status'));
        if (currentFestivalAdvance
          ? (['pendingsocietyscrutiny','verified','processing','sanctionedpendingprocessingfee','processingfeereceived'].indexOf(currentAppStatus) < 0 || epfHasActiveFestivalAdvance_(memberId, applicationId) || !epfFestivalApplicationConsentsComplete_(application))
          : ((!secondSpell && currentAppStatus !== 'processingfeereceived') || (secondSpell && currentAppStatus !== 'disbursed'))) throw new Error(currentFestivalAdvance ? 'Festival Advance terms changed or another active Festival Advance exists. Reload the application.' : 'Loan status changed before disbursement. Reload the application.');
        if (consolidationPlan) {
          const currentPlan = epfLoanConsolidationPlan_(memberId, String(applicationId), details.disbursementDate || new Date());
          if (currentPlan.signature !== consolidationPlan.signature) throw new Error('The existing loan balances changed. Reload and review the disbursement.');
        }
        const currentFundTable = epfEnsureLoanFundRegister_();
        const currentEntries = currentFundTable.records.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'Fund Account')) === epfNormalize_(fundAccount); });
        const currentFunds = currentEntries.reduce(function (sum, row) { return sum + (Number(epfReadCell_(row, 'Amount In')) || 0) - (Number(epfReadCell_(row, 'Amount Out')) || 0); }, 0);
        if (amount > Math.max(0, currentFunds)) throw new Error('The ' + fundAccount + ' balance changed before disbursement. Reload the application and fund register.');
        epfSetRecordFields_(appTable, application, { 'Disbursement Status': 'DISBURSEMENT_IN_PROGRESS' });
        epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, {
          'Fund Entry ID': epfNewId_('FND'), 'Entry Date': disbursementDate, 'Fund Account': fundAccount,
          'Entry Type': 'Loan Disbursement', 'Amount In': 0, 'Amount Out': amount,
          'Receipt / Transfer Reference': transferReference, 'Particulars': 'Loan disbursement to ' + memberId,
          'Recorded By': admin.userId, 'Loan Account ID': '', 'Application ID': applicationId,
          'Accounting Status': 'PENDING', 'Accounting Reference': ''
        });
        const legacyFundSetting = epfSettingRecord_(['AVAILABLE_LOAN_FUNDS', 'AVAILABLE FUNDS FOR LOANS']);
        if (legacyFundSetting) {
          const totalAfter = epfLoanFundBalances_().reduce(function (sum, row) { return sum + row.available; }, 0);
          epfSetRecordFields_(legacyFundSetting.table, legacyFundSetting.record, { 'Setting Value': totalAfter, 'Last Updated By': admin.userId, 'Last Updated Date': new Date() });
        }
      } finally { lock.releaseLock(); }
      const firstSpellDate = existingLoan ? (epfParseLoanDate_(epfReadCell_(existingLoan, 'First Disbursement Date')) || epfParseLoanDate_(epfReadCell_(existingLoan, 'Disbursement Date'))) : disbursementDate;
      const cumulativeDisbursed = (existingLoan ? (Number(epfReadCell_(existingLoan, 'Loan Amount Disbursed')) || 0) : 0) + amount;
      const cumulativePrincipal = (existingLoan ? (Number(epfReadCell_(existingLoan, 'Outstanding Principal')) || 0) : (consolidationPlan ? consolidationPlan.principal : 0)) + amount;
      const cumulativeInterest = festivalAdvance ? 544 : (existingLoan ? (Number(epfReadCell_(existingLoan, 'Outstanding Interest')) || 0) : (consolidationPlan ? consolidationPlan.interest : 0));
      const cumulativePenalty = existingLoan ? (Number(epfReadCell_(existingLoan, 'Outstanding Penalty')) || 0) : (consolidationPlan ? consolidationPlan.penalty : 0);
      const consolidatedOutstandingAfterDisbursement = cumulativePrincipal + cumulativeInterest + cumulativePenalty;
      const consolidatedSanctionExposure = Number(epfReadCell_(application, 'Consolidated Loan Amount')) || (consolidationPlan ? consolidationPlan.principal + cashSanction : cashSanction);
      const previouslyRecordedTransfer = existingLoan ? Number(epfReadCell_(existingLoan, 'Existing Balance Consolidated at First Disbursement')) : null;
      const balanceTransferredAtFirstDisbursement = existingLoan
        ? (Number.isFinite(previouslyRecordedTransfer) && previouslyRecordedTransfer >= 0 ? previouslyRecordedTransfer : Math.max(0, consolidatedSanctionExposure - cashSanction))
        : (consolidationPlan ? consolidationPlan.total : 0);
      if (existingLoan) {
        epfSetRecordFields_(currentLoanTable, existingLoan, {
          'Loan Amount Sanctioned': sanctionedAmount,
          'Loan Amount Disbursed': cumulativeDisbursed,
          'Disbursement Spell': disbursementSpell,
          'First Disbursement Date': firstSpellDate,
          'Last Disbursement Date': disbursementDate,
          'Second Spell Eligible Date': '',
          'Outstanding Principal': cumulativePrincipal,
          'Outstanding Interest': cumulativeInterest,
          'Outstanding Penalty': cumulativePenalty,
          'Outstanding As Of Date': disbursementDate,
          'Refreshed Terms Notice Required': consolidationPlan && consolidationPlan.total > 0 ? 'YES' : (epfReadCell_(existingLoan, 'Refreshed Terms Notice Required') || ''),
          'Consolidated Sanction Exposure': consolidatedSanctionExposure,
          'Existing Balance Consolidated at First Disbursement': balanceTransferredAtFirstDisbursement,
          'Consolidated Principal at Latest Disbursement': cumulativePrincipal,
          'Consolidated Interest at Latest Disbursement': cumulativeInterest,
          'Consolidated Penalty at Latest Disbursement': cumulativePenalty,
          'Consolidated Total Outstanding at Latest Disbursement': consolidatedOutstandingAfterDisbursement,
          'Consolidated Balance As Of Date': disbursementDate,
          'Disbursement Date': disbursementDate,
          'Bank Name': bankName, 'Bank Account Number': bankAccount, 'IFSC Code': ifsc,
          'Cheque / Transfer Reference': transferReference, 'Disbursement Fund Account': fundAccount
        });
        loanAccountId = String(epfReadCell_(existingLoan, 'Loan Account ID') || loanAccountId).trim();
      } else if (planTopUp) {
        const planTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Previous Application IDs', 'PLAN Number', 'Opening Balance Date', 'Opening Principal', 'Opening Interest', 'Opening Penalty', 'Opening Balance Source', 'Legacy Interest Through Date', 'Legacy Interest Balance at Opening', 'Sanction Number', 'Closure Date', 'Loan Closure Date']);
        const planRow = planTable.records.find(function (row) { return epfLoanAccountIdMatches_(epfReadCell_(row, 'Loan Account ID'), loanAccountId); });
        if (!planRow) throw new Error('The PLAN loan account ' + loanAccountId + ' was not found. Reload and retry.');
        // Move any other open balances into PLAN first, while the PLAN row still matches the reviewed balances.
        if (consolidationPlan && consolidationPlan.sources.length) {
          const transferPlan = Object.assign({}, consolidationPlan, { sources: consolidationPlan.sources.filter(function (src) { return !epfLoanAccountIdMatches_(src.accountId, loanAccountId); }) });
          lock.waitLock(15000);
          try { if (transferPlan.sources.length || transferPlan.memberSnapshotUsed) epfTransferLoanBalances_(transferPlan, loanAccountId, admin.userId, disbursementDate); }
          finally { lock.releaseLock(); }
        }
        const previousApps = [String(epfReadCell_(planRow, 'Previous Application IDs') || '').trim(), String(epfReadCell_(planRow, 'Application ID') || '').trim()].filter(Boolean).join(', ');
        const dayBefore = new Date(disbursementDate.getFullYear(), disbursementDate.getMonth(), disbursementDate.getDate() - 1);
        epfSetRecordFields_(planTable, planRow, {
          'Application ID': applicationId, 'Previous Application IDs': previousApps, 'PLAN Number': loanAccountId,
          'Loan Type': epfReadCell_(application, 'Loan Type'),
          'Loan Amount Sanctioned': sanctionedAmount, 'Loan Amount Disbursed': amount, 'Disbursement Spell': disbursementSpell,
          'First Disbursement Date': firstSpellDate, 'Last Disbursement Date': disbursementDate,
          'Second Spell Eligible Date': (cashSanction > amount) ? epfAddLoanDays_(disbursementDate, EPF_SECOND_SPELL_WAIT_DAYS_) : '',
          'Annual Interest Rate': rate, 'Repayment Period (Months)': months, 'EMI Amount': emi, 'Loan Status': 'ACTIVE',
          'Closure Date': '', 'Loan Closure Date': '',
          'Outstanding Principal': cumulativePrincipal, 'Outstanding Interest': cumulativeInterest, 'Outstanding Penalty': cumulativePenalty,
          'Outstanding As Of Date': disbursementDate,
          // The balance carried in is fixed at this date, so earlier (Tally) interest is not charged again.
          'Opening Balance Date': disbursementDate, 'Opening Principal': cumulativePrincipal, 'Opening Interest': cumulativeInterest,
          'Opening Penalty': cumulativePenalty, 'Opening Balance Source': 'PLAN balance at disbursement of ' + applicationId,
          'Legacy Interest Through Date': dayBefore, 'Legacy Interest Balance at Opening': '',
          'Refreshed Terms Notice Required': consolidationPlan && consolidationPlan.total > 0 ? 'YES' : '',
          'Consolidated Sanction Exposure': consolidatedSanctionExposure,
          'Existing Balance Consolidated at First Disbursement': balanceTransferredAtFirstDisbursement,
          'Consolidated Principal at Latest Disbursement': cumulativePrincipal,
          'Consolidated Interest at Latest Disbursement': cumulativeInterest,
          'Consolidated Penalty at Latest Disbursement': cumulativePenalty,
          'Consolidated Total Outstanding at Latest Disbursement': consolidatedOutstandingAfterDisbursement,
          'Consolidated Balance As Of Date': disbursementDate,
          'Sanction Date': epfReadCell_(application, 'Sanction Date'), 'Disbursement Date': disbursementDate,
          'First EMI Date': firstEmiDate, 'Bank Name': bankName, 'Bank Account Number': bankAccount,
          'IFSC Code': ifsc, 'Cheque / Transfer Reference': transferReference, 'Sanction Number': epfReadCell_(application, 'Sanction Number'), 'Disbursement Fund Account': fundAccount
        });
      } else {
        epfAppendRecord_(EPF_PORTAL_SHEETS.LOANS, {
          'Repay By Date': depositTerms['Repay By Date'] || '', 'Repay From': depositTerms['Repay From'] || '',
          'Loan Account ID': loanAccountId, 'Application ID': applicationId, 'Member ID': memberId, 'Loan Type': epfReadCell_(application, 'Loan Type'),
          'Loan Amount Sanctioned': sanctionedAmount, 'Loan Amount Disbursed': amount, 'Disbursement Spell': disbursementSpell,
          'First Disbursement Date': firstSpellDate, 'Last Disbursement Date': disbursementDate,
          'Second Spell Eligible Date': (!festivalAdvance && cashSanction > amount) ? epfAddLoanDays_(disbursementDate, EPF_SECOND_SPELL_WAIT_DAYS_) : '',
          'Annual Interest Rate': rate, 'Repayment Period (Months)': months, 'EMI Amount': emi, 'Loan Status': 'ACTIVE',
          'Outstanding Principal': cumulativePrincipal, 'Outstanding Interest': cumulativeInterest, 'Outstanding Penalty': cumulativePenalty,
          'Outstanding As Of Date': disbursementDate,
          'Refreshed Terms Notice Required': consolidationPlan && consolidationPlan.total > 0 ? 'YES' : '',
          'Consolidated Sanction Exposure': consolidatedSanctionExposure,
          'Existing Balance Consolidated at First Disbursement': balanceTransferredAtFirstDisbursement,
          'Consolidated Principal at Latest Disbursement': cumulativePrincipal,
          'Consolidated Interest at Latest Disbursement': cumulativeInterest,
          'Consolidated Penalty at Latest Disbursement': cumulativePenalty,
          'Consolidated Total Outstanding at Latest Disbursement': consolidatedOutstandingAfterDisbursement,
          'Consolidated Balance As Of Date': disbursementDate,
          'Sanction Date': epfReadCell_(application, 'Sanction Date'), 'Disbursement Date': disbursementDate,
          'First EMI Date': firstEmiDate, 'Bank Name': bankName, 'Bank Account Number': bankAccount,
          'IFSC Code': ifsc, 'Cheque / Transfer Reference': transferReference, 'Sanction Number': epfReadCell_(application, 'Sanction Number'), 'Disbursement Fund Account': fundAccount
        });
        // Every loan joins the member's one permanent PLAN account.
        try {
          const planNumbers = epfMemberAccountNumbers_(memberId), planMap = {};
          planMap[memberId] = planNumbers.plan;
          if (planNumbers.plan && !epfIsDepositLoan_(application)) epfLinkLoanRowsToPlan_(planMap);
        } catch (ignorePlanLinkError) {}
      }
      if (!planTopUp && consolidationPlan && consolidationPlan.sources.length) {
        lock.waitLock(15000);
        try { epfTransferLoanBalances_(consolidationPlan, loanAccountId, admin.userId, disbursementDate); }
        finally { lock.releaseLock(); }
      }
      const transactionId = epfNewId_('LTX');
      epfAppendRecord_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, {
        'Transaction ID': transactionId, 'Loan Account ID': loanAccountId, 'Member ID': memberId,
        'Transaction Date': disbursementDate, 'Transaction Type': 'Loan Disbursement',
        'Principal Amount': amount, 'Interest Amount': 0, 'Penalty Amount': 0, 'Penalty Due': 0,
        'Total Amount': amount, 'Payment Mode': cashDisbursement ? 'Cash' : 'Bank transfer / cheque', 'Bank/UPI Reference': transferReference,
        'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': cashDisbursement
          ? 'Disbursed in cash to member against signed cash voucher ' + transferReference
          : 'Disbursed to member bank account ending ' + bankAccount.slice(-4), 'Disbursement Fund Account': fundAccount,
        'Accounting Status': 'PENDING', 'Accounting Reference': ''
      });
      let disbursementJournalId = '';
      try {
        disbursementJournalId = epfJournalPost_({
          sourceType: 'LOAN_DISBURSEMENT', sourceId: transactionId, date: disbursementDate,
          memberId: memberId, loanAccountId: loanAccountId, loanApplicationId: applicationId,
          description: cashDisbursement ? 'Loan disbursement paid in cash to member' : 'Loan disbursement to registered member bank account', paymentMode: cashDisbursement ? 'Cash' : fundAccount,
          reference: transferReference, preparedBy: admin.userId,
          lines: [
            { accountName: 'Loans Receivable', debit: amount, credit: 0, description: 'Principal disbursed' },
            { accountName: fundAccount, debit: 0, credit: amount, description: cashDisbursement ? 'Loan proceeds paid in cash to member' : 'Loan proceeds transferred to member' }
          ]
        });
      } catch (journalError) { journalNotice = ' The loan was disbursed, but its journal needs reconciliation: ' + (journalError.message || 'journal posting failed'); }
      epfSetAccountingStatus_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Transaction ID', transactionId, disbursementJournalId ? 'POSTED' : 'JOURNAL PENDING', disbursementJournalId);
      epfWriteLoanAccountLedgerEntry_({
        'Ledger Entry ID': transactionId, 'Loan Account ID': loanAccountId, 'Application ID': applicationId,
        'Member ID': memberId, 'Loan Type': loanType, 'Entry Type': 'DISBURSEMENT',
        'Transaction Date': disbursementDate, 'Principal Disbursed': amount, 'Principal Repaid': 0,
        'Interest Paid': 0, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': amount,
        'Outstanding Principal After': cumulativePrincipal, 'Outstanding Interest After': cumulativeInterest,
        'Outstanding Penalty After': cumulativePenalty, 'Receipt Number': '', 'Payment Mode': fundAccount,
        'Bank/UPI Reference': transferReference, 'Verification Status': 'VERIFIED',
        'Verified By': admin.userId, 'Remarks': cashDisbursement
          ? 'Loan proceeds paid in cash to member against signed cash voucher ' + transferReference
          : 'Loan proceeds disbursed to the member’s registered bank account.'
      }, false);
      if (!festivalAdvance && !epfIsDepositLoan_(application)) { try { epfRecordPlanHistory_(memberId, loanAccountId, applicationId, disbursementDate, amount, admin.userId, transferReference); } catch (ignoreHistory) {} }
      let loanDocs = null;
      let documentNotice = '';
      try { loanDocs = epfGenerateLoanDisbursementDocuments_(member, application, loanAccountId, amount, rate, months, emi, disbursementDate, firstEmiDate, loanType, {
        bankName:bankName, bankAccount:bankAccount, fundAccount:fundAccount, transferReference:transferReference
      }); }
      catch (documentError) { documentNotice = ' Disbursement was recorded, but member PDFs could not be generated: ' + (documentError.message || 'document service error') + '. Use Regenerate member documents in the admin application search.'; }
      const pdf = loanDocs && loanDocs.schedulePdf;
      const completedApplication = {
        'Application Status': 'DISBURSED', 'Disbursement Status': 'DISBURSED', 'Loan Account ID': loanAccountId,
        'Disbursement Date': secondSpell ? (epfReadCell_(application, 'Disbursement Date') || firstSpellDate) : disbursementDate,
        'First Disbursement Date': firstSpellDate, 'Last Disbursement Date': disbursementDate,
        'Cheque / Transfer Reference': transferReference,
        'Disbursed By': admin.userId, 'EMI Amount': emi,
        'Disbursement Spell': disbursementSpell,
        'Disbursement Amount This Spell': amount,
        'Total Disbursed Amount': cumulativeDisbursed,
        'Remaining Sanctioned Amount': Math.max(0, cashSanction - cumulativeDisbursed),
        'Consolidated Sanction Exposure': consolidatedSanctionExposure,
        'Existing Balance Consolidated at First Disbursement': balanceTransferredAtFirstDisbursement,
        'Consolidated Principal at Latest Disbursement': cumulativePrincipal,
        'Consolidated Interest at Latest Disbursement': cumulativeInterest,
        'Consolidated Penalty at Latest Disbursement': cumulativePenalty,
        'Consolidated Total Outstanding at Latest Disbursement': consolidatedOutstandingAfterDisbursement,
        'Consolidated Balance As Of Date': disbursementDate,
        'Second Spell Eligible Date': (!festivalAdvance && cumulativeDisbursed < cashSanction) ? epfAddLoanDays_(firstSpellDate, EPF_SECOND_SPELL_WAIT_DAYS_) : ''
      };
      if (loanDocs) {
        completedApplication['Loan Disbursement Advice PDF URL'] = loanDocs.advicePdf.getUrl();
        completedApplication['EMI Schedule PDF URL'] = pdf.getUrl();
        completedApplication['Member Loan Undertaking PDF URL'] = loanDocs.undertakingPdf.getUrl();
        completedApplication['Department Loan Intimation PDF URL'] = loanDocs.departmentPdf.getUrl();
        completedApplication['Loan Disbursement Documents Generated Date'] = new Date();
      }
      if (festivalAdvance) {
        completedApplication['Sanctioned Amount'] = amount;
        if (epfNormalize_(epfReadCell_(application, 'Processing Fee Status')) !== 'received') {
          completedApplication['Processing Fee Due'] = 0;
          completedApplication['Processing Fee Status'] = 'NOT APPLICABLE';
        }
      }
      epfSetRecordFields_(appTable, application, completedApplication);
      journalNotice += festivalAdvance ? '' : epfEzExcessFee_(applicationId, memberId, loanAccountId, disbursementDate, admin.userId);
      const docTable = epfReadTable_(EPF_PORTAL_SHEETS.DOCUMENTS, false);
      if (docTable.sheet && loanDocs) {
        epfEnsureColumns_(EPF_PORTAL_SHEETS.DOCUMENTS, ['Document ID','Member ID','Document Type','Document Name','File URL','Verification Status','Upload Date','Verified By','Remarks']);
        [
          { type:'Loan Disbursement Advice', file:loanDocs.advicePdf },
          { type:'EMI Schedule', file:pdf },
          { type:'Member Undertaking and EMI Schedule', file:loanDocs.undertakingPdf },
          { type:'Department Loan Intimation', file:loanDocs.departmentPdf }
        ].forEach(function (item) {
          epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS, { 'Document ID':epfNewId_('DOC'), 'Member ID':memberId, 'Document Type':item.type, 'Document Name':item.file.getName(), 'File URL':item.file.getUrl(), 'Verification Status':'GENERATED', 'Upload Date':new Date(), 'Verified By':admin.userId, 'Remarks':'Generated at loan disbursement for application ' + applicationId });
        });
      }
      const email = String(epfReadCell_(member, 'Email ID') || '').trim();
      const postDocsDeadline = new Date(disbursementDate.getFullYear(), disbursementDate.getMonth(), disbursementDate.getDate() + 30);
      const postDocsDeadlineText = Utilities.formatDate(postDocsDeadline, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy');
      let emailNotice = '';
      try {
      const emailDate = Utilities.formatDate(disbursementDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy');
      const emailDeliveryLines = cashDisbursement
        ? ['Payment method: Cash paid to member', 'Society cash fund: ' + fundAccount, 'Signed cash voucher / member acknowledgment: ' + transferReference]
        : ['Receiving bank: ' + bankName, 'Bank account ending: ' + bankAccount.slice(-4), 'Cheque / transfer reference: ' + transferReference];
      const emailRepaymentLines = festivalAdvance
        ? ['One-time repayment amount: ₹24,000', 'Repayment due date: ' + Utilities.formatDate(firstEmiDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy'), 'Payment grace period ends: ' + Utilities.formatDate(new Date(firstEmiDate.getFullYear(), firstEmiDate.getMonth(), firstEmiDate.getDate() + 3), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy'), 'Late charge after the grace period: ₹100 per day, subject to the registered Bye-laws and executed loan terms.']
        : depositTerms['Repay By Date'] ? ['Repayment: one payment of about ₹' + emi.toLocaleString('en-IN') + ' by ' + Utilities.formatDate(firstEmiDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy'),
          depositTerms['Repay From'] === 'DEPOSIT' ? 'As you chose, it is taken from your fixed deposit on that day.' : 'If it is not repaid by then, the loan and its interest are adjusted with your fixed deposit.']
        : ['Monthly instalment (EMI): ₹' + emi.toLocaleString('en-IN'), 'First EMI due date: ' + Utilities.formatDate(firstEmiDate, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy'), 'Subsequent instalments: Due by the 5th of each month, as shown in the attached schedule.'];
      const emailConsolidationLines = festivalAdvance ? [] : [
        '',
        'Existing balance consolidated at first disbursement: ₹' + balanceTransferredAtFirstDisbursement.toLocaleString('en-IN'),
        'Consolidated sanction exposure: ₹' + consolidatedSanctionExposure.toLocaleString('en-IN'),
        'Recorded consolidated balance after this spell (principal, interest and penalty): ₹' + consolidatedOutstandingAfterDisbursement.toLocaleString('en-IN'),
        'Balance date: ' + emailDate
      ].concat(Math.max(0, cashSanction - cumulativeDisbursed) > 0 ? ['The remaining sanctioned cash amount may be disbursed only after 30 complete days, subject to the same application and account.'] : []);
      const emailBody = [
        'Date: ' + emailDate,
        'Loan Account ID: ' + loanAccountId,
        '',
        'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',',
        '',
        cashDisbursement
          ? 'The Society has recorded your loan disbursement in cash. Please retain the signed cash voucher / acknowledgment.'
          : 'The Society has recorded disbursement of your loan to the registered bank account.',
        '',
        'Loan type: ' + loanType,
        'Amount disbursed: ₹' + amount.toLocaleString('en-IN'),
        ...emailDeliveryLines,
        ...emailRepaymentLines,
        ...emailConsolidationLines,
        '',
        loanDocs
          ? 'Attached are the formal disbursement advice, repayment schedule, member undertaking with schedule annexure, and prefilled Department intimation.'
          : 'The member PDFs could not be generated automatically. Please use the member portal after the administrator regenerates them.',
        '',
        'In My Loans → Track Loan Application, choose a repayment method and upload the signed undertaking and requested post-disbursement acknowledgements. ECS remains pending until the mandate and bank acknowledgement are reviewed. For UPI/netbanking, submit payment intimation for each payment. Submit the Department intimation to your office yourself; the Society portal does not send it automatically.',
        '',
        'Please retain these documents for your records.',
        '',
        'Yours faithfully,',
        'For The Employees’ Provident Fund Staff Co-operative Credit Society Limited',
        'Authorised Signatory',
        'Navanagar, Hubballi – 580025'
      ].join('\n');
      epfSendSocietyEmail_({ to: email, subject: 'Loan disbursement and repayment documents – ' + loanAccountId, body: emailBody, attachments: loanDocs ? [loanDocs.advicePdf.getBlob(), pdf.getBlob(), loanDocs.undertakingPdf.getBlob(), loanDocs.departmentPdf.getBlob()] : [] });
      } catch (mailError) { emailNotice = ' The loan was recorded, but the member email could not be sent: ' + (mailError.message || 'email service error'); }
      return { success: true, message: (secondSpell ? 'Second disbursement spell and loan transaction were recorded.' : 'Loan disbursement and loan account were recorded.') + (Math.max(0, cashSanction - cumulativeDisbursed) > 0 ? ' Remaining sanctioned amount: ₹' + Math.max(0, cashSanction - cumulativeDisbursed).toLocaleString('en-IN') + '; it can be considered only after 30 days.' : '') + (loanDocs ? ' Formal disbursement advice, EMI schedule, member undertaking, and Department intimation PDFs were generated.' : '') + documentNotice + emailNotice + journalNotice, loanAccountId: loanAccountId, emiAmount: emi, disbursementSpell: disbursementSpell, disbursementAmount: amount, totalDisbursedAmount: cumulativeDisbursed, remainingAmount: Math.max(0, cashSanction - cumulativeDisbursed), secondSpellEligibleDate: (!festivalAdvance && cumulativeDisbursed < cashSanction) ? epfDateInputValue_(epfAddLoanDays_(firstSpellDate, EPF_SECOND_SPELL_WAIT_DAYS_)) : null, adviceUrl:loanDocs && loanDocs.advicePdf.getUrl() || '', pdfUrl: pdf && pdf.getUrl() || '', undertakingUrl:loanDocs && loanDocs.undertakingPdf.getUrl() || '', departmentUrl:loanDocs && loanDocs.departmentPdf.getUrl() || '' };
  } catch (error) {
    return { success: false, message: error.message || 'Loan disbursement could not be recorded.' };
  }
}

function epfUpdateLoanApplicationReview(token, applicationId, status, remarks, sanctionedAmountInput, verificationRemarksInput) {
  try {
    const admin = epfRequireAdmin_(token);
    const normalizedAction = epfNormalize_(status);
    const combinedReview = normalizedAction === 'verifyandprocess';
    const next = combinedReview ? 'VERIFY_AND_PROCESS' : (normalizedAction === 'verified' ? 'VERIFIED' : (normalizedAction === 'processing' ? 'PROCESSING' : (normalizedAction === 'rejected' ? 'REJECTED' : '')));
    if (!next) throw new Error('Select Verified, Processing, or Rejected.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application Status', 'Loan Request Type', 'Verification Remarks', 'Verified By', 'Verification Date', 'Eligibility Amount', 'Gross Eligibility at Application', 'Net Eligibility at Application', 'Existing Loan Outstanding at Application', 'Latest Loan Availed at Application', 'Additional Loan Window Status', 'Share Credit', 'Months to Retirement', 'Open Loan Accounts', 'Sanctioned Amount', 'Processing Fee Due', 'Processing Fee Status', 'Processed By', 'Processing Date', 'Processing Remarks', 'Rejection Reason', 'Rejected By', 'Rejection Date', 'Reconsideration Count','Special Loan Requested','Special Loan Status','Special Loan Approved Amount','Special Loan Per Spell Cap','Special Loan Approval Remarks','Special Loan Approved By','Special Loan Approved At','Eligibility Relaxation Requested','Eligibility Relaxation Categories','Eligibility Relaxation Reason','Eligibility Relaxation Status','Eligibility Relaxation Decision Remarks','Eligibility Relaxation Decided By','Eligibility Relaxation Decided At','Eligibility Relaxation Decision History']);
    const requestedApplicationId = String(applicationId || '').trim();
    const matchingRecords = table.records.filter(function (row) { return String(epfReadCell_(row, 'Application ID') || '').trim() === requestedApplicationId; });
    if (matchingRecords.length > 1) throw new Error('Duplicate rows use this application ID. Ask the Society to reconcile them before reviewing.');
    const record = matchingRecords[0];
    if (!record) throw new Error('Loan application was not found.');
    if (typeof epfLoanRecordIsDuplicateVoided_ === 'function' && epfLoanRecordIsDuplicateVoided_(record)) throw new Error('This application was marked as a duplicate and is closed. Open the retained application or contact the Society administrator.');
    const memberId = String(epfReadCell_(record, 'Member ID')).trim();
    const currentStatus = epfNormalize_(epfLoanApplicationStatusCanonical_(epfReadCell_(record, 'Application Status')));
    if (['rejected', 'disbursed', 'disbursementinprogress'].indexOf(currentStatus) >= 0) throw new Error('This loan application is already in a final or disbursement state and cannot be reviewed again.');
    if (next === 'REJECTED') {
      if (['pendingsocietyscrutiny', 'incompletedetails'].indexOf(currentStatus) < 0) throw new Error('Reject this application only while it is awaiting Society scrutiny or incomplete-detail review. A verified or sanctioned application cannot be rejected from this action.');
      const reason = epfRequired_(remarks, 'Rejection reason');
      const memberRecord = epfGetMemberRecord_(memberId);
      const email = String(memberRecord && (epfReadCell_(memberRecord, 'Email ID') || epfReadCell_(memberRecord, 'Email')) || '').trim();
      epfSetRecordFields_(table, record, { 'Application Status': 'REJECTED', 'Rejection Reason': epfLimit_(reason, 1000, 'Rejection reason'), 'Rejected By': admin.userId, 'Rejection Date': new Date(), 'Verification Remarks': epfLimit_(reason, 1000, 'Rejection reason') });
      let emailNotice = '';
      if (email) {
        try { epfSendSocietyEmail_({ to: email, subject: 'Decision on your loan application – ' + applicationId, body: 'Date: ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd MMMM yyyy') + '\nApplication ID: ' + applicationId + '\n\nDear ' + String(epfReadCell_(memberRecord, 'Full Name') || 'Member') + ',\n\nSubject: Decision on loan application\n\nWith reference to your loan application noted above, we regret to inform you that the application has not been approved.\n\nReason recorded by the Society:\n' + reason + epfEzRejectText_(applicationId, memberId) + '\n\nFor any clarification, please contact the Society office and quote the Application ID.\n\nYours faithfully,\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nAuthorised Signatory\nNavanagar, Hubballi – 580025' }); }
        catch (mailError) { emailNotice = ' The rejection was recorded, but email delivery failed.'; }
      } else emailNotice = ' No member email address is recorded, so email could not be sent.';
      return { success: true, message: 'Loan application rejected and the reason was recorded.' + emailNotice };
    }
    const relaxationRequested = epfLoanRelaxationRequested_(record);
    const relaxationStatus = String(epfReadCell_(record, 'Eligibility Relaxation Status') || '').trim().toUpperCase();
    if (next !== 'REJECTED' && relaxationRequested && ['APPROVED','DECLINED'].indexOf(relaxationStatus) < 0) throw new Error('This application includes a member-requested eligibility relaxation. Review and approve or decline that request with an administrator reason before verifying or starting sanction.');
    const submittedBasicSalary = Number(epfReadCell_(record, 'Basic Salary at Application')) || 0;
    let eligibility = epfCalculateLoanEligibility_(memberId, submittedBasicSalary, applicationId);
    const isFestivalAdvance = String(epfReadCell_(record, 'Loan Type')).trim() === 'Festival Advance';
    const requestTypeDecision = epfDetermineLoanRequestType_(memberId, eligibility, epfReadCell_(record, 'Loan Type'));
    if (relaxationRequested && relaxationStatus === 'APPROVED') eligibility = epfApplyApprovedLoanEligibilityRelaxations_(record, eligibility);
    const loanRequestType = isFestivalAdvance ? 'Fresh loan' : requestTypeDecision.type;
    const requested = Number(epfReadCell_(record, 'Requested Loan Amount')) || Number(epfReadCell_(record, 'Loan Requested')) || 0;
    const specialCaseRequested = !isFestivalAdvance && String(epfReadCell_(record, 'Special Loan Requested') || '').toLowerCase() === 'yes';
    const specialExceptionApproved = specialCaseRequested && String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
    if (next !== 'REJECTED' && !isFestivalAdvance && epfLoanPolicyRecord_(record)) {
      const unresolvedPolicyReasons = (eligibility.ineligibilityReasons || []).filter(function (reason) {
        return /at least two years|at least one year|no more than three (?:approved\/open )?regular loan accounts|missing or invalid|share balance is missing|opening share snapshot is missing|could not be verified|balance .*unresolved/i.test(String(reason || ''));
      });
      const amountEligibilityMissing = loanRequestType === 'Rebond / Refinance' ? !(Number(eligibility.grossEligibleAmount) > 0) : !(Number(eligibility.eligibleAmount) > 0);
      if (eligibility.missingData || unresolvedPolicyReasons.length || (!specialExceptionApproved && amountEligibilityMissing)) {
        throw new Error((unresolvedPolicyReasons.join(' ') || (eligibility.missingData ? 'Required member, share, loan-balance, or service records are missing or unverified.' : 'Current share, salary, and existing-loan records do not provide a positive amount for this application.')));
      }
    }
    const reviewEligibility = isFestivalAdvance || loanRequestType === 'Rebond / Refinance' ? eligibility.grossEligibleAmount : eligibility.eligibleAmount;
    const accountLimitRelaxationApproved = relaxationRequested && epfLoanRelaxationApproved_(record, 'REGULAR_ACCOUNT_LIMIT');
    if (!isFestivalAdvance && eligibility.openLoanCount >= 3 && !specialExceptionApproved && !accountLimitRelaxationApproved) throw new Error('This member already has three approved/open regular loan accounts. An explicit administrator-approved eligibility relaxation or Special Loan exception is required before this limit can be considered.');
    if (specialCaseRequested && !specialExceptionApproved && !eligibility.eligible) throw new Error('The member requested a Special Loan exception. Record an explicit administrator approval before relaxing any eligibility rule.');
    if (!(requested > 0) || (!epfLoanPolicyRecord_(record) && requested > reviewEligibility)) throw new Error('Requested amount exceeds current eligible amount of ₹' + Number(reviewEligibility || 0).toLocaleString('en-IN') + '.');
    if (!isFestivalAdvance && requested % 1000 !== 0) throw new Error('The recorded requested amount must be in multiples of ₹1,000. Correct the application record before review.');
    if (combinedReview) {
      if (currentStatus !== 'pendingsocietyscrutiny') throw new Error('Only an application awaiting Society scrutiny can be verified and moved to sanction processing. Current status: ' + (epfReadCell_(record, 'Application Status') || 'not recorded') + '.');
      const consentState = epfLoanEmailConsentState_(applicationId, memberId);
      if (!consentState.complete) {
        const names = { member: 'member', nominee: 'nominee', surety: 'surety' };
        throw new Error('Email-link consent is still unconfirmed for the ' + consentState.pending.map(function (type) { return names[type]; }).join(', ') + ' for this application. Retry the link from the application queue after confirming the email address.');
      }
      const processingNote = epfLimit_(remarks || '', 1000, 'Sanction setup remarks');
      if (String(epfReadCell_(record, 'Loan Type')).trim() === 'Short term Deposit Linked Loan' && processingNote.trim().length < 10) throw new Error('Record the verified deposit account, deposit balance, and security coverage before processing this deposit-linked loan.');
      const sanctioned = isFestivalAdvance ? 23456 : Number(sanctionedAmountInput);
      const sanctionEligibility = isFestivalAdvance || loanRequestType === 'Rebond / Refinance' ? eligibility.grossEligibleAmount : eligibility.eligibleAmount;
      const specialApproved = !isFestivalAdvance && String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
      const specialCeiling = Math.min(1500000, Number(epfReadCell_(record, 'Special Loan Approved Amount')) || 0);
      if (!(Number.isInteger(sanctioned)) || sanctioned <= 0 || sanctioned > requested || (specialApproved ? sanctioned > specialCeiling : sanctioned > sanctionEligibility || sanctioned > 1000000) || (isFestivalAdvance && Number(requested) !== 23456)) throw new Error(isFestivalAdvance ? 'Festival Advance principal must be ₹23,456, subject to member eligibility; ₹24,000 is the one-time repayment amount.' : specialApproved ? 'Enter a whole-rupee amount within the member request and administrator-approved Special Loan ceiling.' : 'Enter a positive whole-rupee sanctioned amount within the requested amount, verified eligibility, and ₹10 lakh limit. The ₹1,000 increment applies only to the member request.');
      const policyQuote = !isFestivalAdvance && epfLoanPolicyRecord_(record) ? epfAssertLoanPolicySanction_(record, sanctioned) : null;
      if (policyQuote) { const policyTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, Object.keys(epfLoanPolicyFields_(policyQuote)).concat(['Sanctioned EMI Amount'])); epfSetRecordFields_(policyTable, record, Object.assign(epfLoanPolicyFields_(policyQuote), {'Sanctioned EMI Amount':policyQuote.monthlyEmi})); }
      const processingFee = policyQuote ? policyQuote.processingFee : (isFestivalAdvance ? 0 : Math.ceil(sanctioned / 100000) * 100);
      const sharesNote = isFestivalAdvance ? '' : epfWsSaveNeed_(record, eligibility, sanctioned, policyQuote ? policyQuote.rebondApprovedAtSanction === 'Yes' : loanRequestType === 'Rebond / Refinance');
      epfSetRecordFields_(table, record, {
        'Application Status': 'PROCESSING',
        'Verification Remarks': epfLimit_(verificationRemarksInput, 1000, 'Verification remarks'),
        'Verified By': admin.userId,
        'Verification Date': new Date(),
        'Eligibility Amount': eligibility.eligibleAmount,
        'Share Credit': eligibility.shareCredit,
        'Months to Retirement': eligibility.monthsToRetirement,
        'Open Loan Accounts': eligibility.openLoanCount,
        'Sanctioned Amount': sanctioned,
        'Processing Fee Due': processingFee,
        'Processing Fee Status': isFestivalAdvance ? 'NOT APPLICABLE' : 'PENDING',
        'Processing Remarks': processingNote,
        'Processed By': admin.userId,
        'Processing Date': new Date()
      });
      epfConfirmLoanApplicationStatusSaved_(requestedApplicationId, 'PROCESSING');
      return { success: true, message: 'Verification and sanction processing were recorded together.' + sharesNote + ' ' + (isFestivalAdvance ? 'No processing fee applies to Festival Advance.' : 'Processing fee ₹' + processingFee.toLocaleString('en-IN') + ' recorded.') + ' Complete the sanction letter and checklist before dispatch.' };
    }
    if (next === 'VERIFIED') {
      if (currentStatus !== 'pendingsocietyscrutiny') throw new Error(currentStatus === 'verified' || currentStatus === 'processing' ? 'This application has already been verified. Continue from its current sanction stage; do not verify it again.' : 'Only an application awaiting Society scrutiny can be verified. Current status: ' + (epfReadCell_(record, 'Application Status') || 'not recorded') + '.');
      const consentState = epfLoanEmailConsentState_(applicationId, memberId);
      if (!consentState.complete) {
        const names = { member: 'member', nominee: 'nominee', surety: 'surety' };
        throw new Error('Email-link consent is still unconfirmed for the ' + consentState.pending.map(function (type) { return names[type]; }).join(', ') + ' for this application. A completed link is retained; no new consent request is needed for any party already marked CONFIRMED.');
      }
      epfSetRecordFields_(table, record, { 'Application Status': 'VERIFIED', 'Verification Remarks': epfLimit_(remarks, 1000, 'Remarks'), 'Verified By': admin.userId, 'Verification Date': new Date(), 'Eligibility Amount': eligibility.eligibleAmount, 'Share Credit': eligibility.shareCredit, 'Months to Retirement': eligibility.monthsToRetirement, 'Open Loan Accounts': eligibility.openLoanCount });
      epfConfirmLoanApplicationStatusSaved_(requestedApplicationId, 'VERIFIED');
      return { success: true, message: 'Loan application verified and eligibility recorded.' };
    }
    if (currentStatus !== 'verified') {
      if (currentStatus === 'processing') throw new Error('Sanction processing has already been started for this application. Open Sanction letter & checklist to enter or complete the sanction terms.');
      if (currentStatus === 'sanctionedpendingprocessingfee') throw new Error('Sanction terms are already saved. Open Sanction letter & checklist to continue with the letter and processing-fee steps.');
      if (currentStatus === 'processingfeereceived') throw new Error('The sanction and processing fee are already recorded. Disburse this loan from the Process Loan Applications page.');
      throw new Error('This application is not yet verified. First verify the application and confirm that the member, nominee and surety email consent links are complete.');
    }
    if (String(epfReadCell_(record, 'Loan Type')).trim() === 'Short term Deposit Linked Loan' && String(remarks || '').trim().length < 10) throw new Error('Record the verified deposit account, deposit balance, and security coverage before processing this deposit-linked loan.');
    const sanctioned = isFestivalAdvance ? 23456 : Number(sanctionedAmountInput);
    const sanctionEligibility = isFestivalAdvance || loanRequestType === 'Rebond / Refinance' ? eligibility.grossEligibleAmount : eligibility.eligibleAmount;
    const specialApproved = !isFestivalAdvance && String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
    const specialCeiling = Math.min(1500000, Number(epfReadCell_(record, 'Special Loan Approved Amount')) || 0);
    if (!Number.isInteger(sanctioned) || sanctioned <= 0 || sanctioned > requested || (specialApproved ? sanctioned > specialCeiling : sanctioned > sanctionEligibility || sanctioned > 1000000) || (isFestivalAdvance && Number(requested) !== 23456)) throw new Error(isFestivalAdvance ? 'Festival Advance principal must be ₹23,456, subject to member eligibility; ₹24,000 is the one-time repayment amount.' : specialApproved ? 'Enter a whole-rupee amount within the member request and administrator-approved Special Loan ceiling.' : 'Enter a positive whole-rupee sanctioned amount within the requested amount, eligibility, and ₹10 lakh limit. The ₹1,000 increment applies only to the member request.');
    const roundedSanction = isFestivalAdvance ? 23456 : sanctioned;
    const policyQuote = !isFestivalAdvance && epfLoanPolicyRecord_(record) ? epfAssertLoanPolicySanction_(record, roundedSanction) : null;
    if (policyQuote) { const policyTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, Object.keys(epfLoanPolicyFields_(policyQuote)).concat(['Sanctioned EMI Amount'])); epfSetRecordFields_(policyTable, record, Object.assign(epfLoanPolicyFields_(policyQuote), {'Sanctioned EMI Amount':policyQuote.monthlyEmi})); }
    const processingFee = policyQuote ? policyQuote.processingFee : (isFestivalAdvance ? 0 : Math.ceil(roundedSanction / 100000) * 100);
    const sharesNote = isFestivalAdvance ? '' : epfWsSaveNeed_(record, eligibility, roundedSanction, policyQuote ? policyQuote.rebondApprovedAtSanction === 'Yes' : loanRequestType === 'Rebond / Refinance');
    epfSetRecordFields_(table, record, { 'Application Status': 'PROCESSING', 'Sanctioned Amount': roundedSanction, 'Processing Fee Due': processingFee, 'Processing Fee Status': isFestivalAdvance ? 'NOT APPLICABLE' : 'PENDING', 'Processing Remarks': epfLimit_(remarks, 1000, 'Sanction setup remarks'), 'Processed By': admin.userId, 'Processing Date': new Date() });
    epfConfirmLoanApplicationStatusSaved_(requestedApplicationId, 'PROCESSING');
    return { success: true, message: 'Sanction amount rounded down to ₹' + roundedSanction.toLocaleString('en-IN') + '.' + sharesNote + (isFestivalAdvance ? ' No processing fee applies to Festival Advance.' : ' Processing fee ₹' + processingFee.toLocaleString('en-IN') + ' recorded.') + ' Complete the sanction letter and checklist before dispatch.' };
  } catch (error) {
    return { success: false, message: error.message || 'Loan review could not be saved.' };
  }
}

function epfReconsiderRejectedLoan(token, applicationId, remarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const note = epfLimit_(epfRequired_(remarks, 'Reconsideration note'), 1000, 'Reconsideration note');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
      'Application Status', 'Rejection Reason', 'Rejected By', 'Rejection Date', 'Verification Remarks', 'Reconsideration History', 'Reconsideration Count', 'Disbursement Status', 'Loan Account ID'
    ]);
    const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!record || epfNormalize_(epfReadCell_(record, 'Application Status')) !== 'rejected') throw new Error('Only a rejected loan application can be reopened.');
    const oldHistory = String(epfReadCell_(record, 'Reconsideration History') || '').trim();
    const historyCount = (oldHistory.match(/\| Reopened by /g) || []).length;
    const reconsiderationCount = Math.max(Number(epfReadCell_(record, 'Reconsideration Count')) || 0, historyCount);
    if (reconsiderationCount >= 1) throw new Error('This application has already used its one reconsideration. Submit a fresh application if further review is needed.');
    if (epfReadCell_(record, 'Loan Account ID') || ['disbursed', 'disbursementinprogress'].indexOf(epfNormalize_(epfReadCell_(record, 'Disbursement Status'))) >= 0) throw new Error('This application already has a loan account or disbursement record; Society reconciliation is required.');
    const previousReason = String(epfReadCell_(record, 'Rejection Reason') || epfReadCell_(record, 'Verification Remarks') || '').trim();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm');
    const history = (oldHistory ? oldHistory + '\n' : '') + timestamp + ' | Reopened by ' + admin.userId + ' | Note: ' + note + (previousReason ? ' | Prior rejection: ' + previousReason : '');
    epfSetRecordFields_(table, record, {
      'Application Status': 'PENDING_SOCIETY_SCRUTINY', 'Rejection Reason': '', 'Rejected By': '', 'Rejection Date': '',
      'Verification Remarks': 'Reopened for Society review. ' + note, 'Reconsideration History': history,
      'Reconsideration Count': reconsiderationCount + 1
    });
    const easyLoanNotice = epfEzReopened_(applicationId);
    const member = epfGetMemberRecord_(String(epfReadCell_(record, 'Member ID')).trim());
    const email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || '').trim();
    if (email) {
      try { epfSendSocietyEmail_({ to: email, subject: 'EPF Society loan application reopened – ' + applicationId, body: 'Your loan application ' + applicationId + ' has been reopened by the Society for reconsideration. The existing application will return to the Society review queue; please do not submit a duplicate application.\n\nSociety note: ' + note }); } catch (ignore) {}
    }
    return { success: true, message: 'Loan application reopened for Society scrutiny. Its prior rejection is retained in Reconsideration History.' + easyLoanNotice };
  } catch (error) { return { success: false, message: error.message || 'Loan application could not be reopened.' }; }
}

function epfAdminUpdateLoanApplicationDetails(token, applicationId, updates) {
  try {
    const admin = epfRequireAdmin_(token);
    const data = updates || {};
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
      'Application Status', 'Basic Salary at Application', 'Requested Loan Amount', 'Loan Purpose',
      'Repayment Period (Months)', 'Other Bank Loans and Purpose', 'Admin Correction History',
      'Eligibility Amount', 'Share Credit at Application', 'Existing Open Loans'
    ]);
    const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!record) throw new Error('Loan application was not found.');
    const status = epfNormalize_(epfReadCell_(record, 'Application Status'));
    if (['pendingsocietyscrutiny', 'incompletedetails', 'verified', 'processing', 'sanctionedpendingprocessingfee'].indexOf(status) < 0) throw new Error('This application is past the editable review stage. Reconcile the current decision before changing it.');
    const dispatches = epfReadTable_('Sanction Dispatch Register', false).records;
    const dispatch = dispatches.slice().reverse().find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
    if (dispatch && epfNormalize_(epfReadCell_(dispatch, 'Dispatch Status')) === 'sent') throw new Error('The sanction letter has already been issued. Do not edit the application under the sent letter; contact the Society office to record an authorised revision.');
    if (status === 'sanctionedpendingprocessingfee' && epfNormalize_(epfReadCell_(record, 'Processing Fee Status')) === 'received') throw new Error('The processing fee has already been received. The application can no longer be edited here.');
    const festival = epfIsFestivalLoan_(record);
    const memberId = String(epfReadCell_(record, 'Member ID')).trim();
    const oldSalary = Number(epfReadCell_(record, 'Basic Salary at Application')) || 0;
    const salary = data.basicSalary === '' || data.basicSalary == null ? oldSalary : Number(data.basicSalary);
    if (data.basicSalary !== '' && data.basicSalary != null && (!isFinite(salary) || salary <= 0)) throw new Error('Enter the current basic salary shown on the latest salary slip.');
    const eligibility = epfCalculateLoanEligibility_(memberId, salary || null, String(epfReadCell_(record, 'Application ID') || ''));
    if (epfLoanRelaxationRequested_(record) && String(epfReadCell_(record, 'Eligibility Relaxation Status') || '').toUpperCase() === 'APPROVED') epfApplyApprovedLoanEligibilityRelaxations_(record, eligibility);
    const requestTypeDecision = festival ? { type: 'Fresh loan' } : epfDetermineLoanRequestType_(memberId, eligibility, epfReadCell_(record, 'Loan Type'));
    const requestType = requestTypeDecision.type || 'Fresh loan';
    const specialRequested = !festival && String(epfReadCell_(record, 'Special Loan Requested') || '').toLowerCase() === 'yes';
    const specialApproved = specialRequested && String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
    const specialApprovedAmount = Math.min(1500000, Number(epfReadCell_(record, 'Special Loan Approved Amount')) || 0);
    const ordinaryLimit = requestType === 'Rebond / Refinance' ? Number(eligibility.grossEligibleAmount) || 0 : Number(eligibility.eligibleAmount) || 0;
    const oldAmount = Number(epfReadCell_(record, 'Requested Loan Amount')) || 0;
    const amount = data.loanAmount === '' || data.loanAmount == null ? oldAmount : Number(data.loanAmount);
    const requestMaximum = specialRequested ? 1500000 : 1000000;
    if (data.loanAmount !== '' && data.loanAmount != null && (!Number.isInteger(amount) || amount <= 0 || amount > requestMaximum || (!festival && amount % 1000 !== 0))) throw new Error('Enter a requested loan amount in multiples of ₹1,000, up to ' + (specialRequested ? '₹15 lakh for the Special Loan exception request.' : '₹10 lakh.') );
    if (!festival && specialApproved && amount > specialApprovedAmount) return {
      success: false, code: 'SPECIAL_APPROVED_LIMIT_EXCEEDED', message: 'The requested amount is above the administrator-approved Special Loan ceiling. The correction was not saved.',
      requestType: requestType, eligibleAmount: eligibility.eligibleAmount, grossEligibleAmount: eligibility.grossEligibleAmount,
      existingRegularOutstanding: eligibility.existingRegularOutstanding, specialLoanStatus: 'APPROVED',
      specialApprovedAmount: specialApprovedAmount, suggestedAmount: specialApprovedAmount
    };
    if (!festival && !specialRequested && amount > ordinaryLimit) return {
      success: false, code: 'REQUEST_EXCEEDS_ELIGIBILITY',
      message: requestType === 'Rebond / Refinance'
        ? 'The requested rebond total exceeds the gross eligibility. Existing regular-loan outstanding is included in that total; this correction was not saved.'
        : (requestType === 'Additional loan'
          ? 'The requested additional amount plus existing regular-loan outstanding exceeds gross eligibility. This correction was not saved.'
          : 'The requested amount exceeds current loan eligibility. This correction was not saved.'),
      requestType: requestType, eligibleAmount: eligibility.eligibleAmount, grossEligibleAmount: eligibility.grossEligibleAmount,
      existingRegularOutstanding: eligibility.existingRegularOutstanding, ordinaryLimit: ordinaryLimit,
      specialLoanRequested: false, suggestedAmount: Math.floor(Math.max(0, ordinaryLimit) / 1000) * 1000
    };
    const purpose = String(data.loanPurpose == null ? '' : data.loanPurpose).trim();
    const allowedPurposes = ['Education purpose', 'Medical emergency', 'Marriage related expenses', 'Repayment of Bank Loan', 'Housing needs – Plot purchase', 'Housing needs – Flat purchase', 'Others'];
    if (purpose && !festival && allowedPurposes.indexOf(purpose) < 0) throw new Error('Choose a valid loan purpose.');
    const monthsText = String(data.repaymentMonths == null ? '' : data.repaymentMonths).trim();
    const months = monthsText ? Number(monthsText) : (Number(epfReadCell_(record, 'Repayment Period (Months)')) || 0);
    const maxMonths = epfLoanRelaxationApproved_(record, 'RETIREMENT_LIMIT') ? 84 : Math.min(84, Math.max(0, Number(eligibility.monthsToRetirement) - 1));
    if (!festival && monthsText && (!Number.isInteger(months) || months < 1 || months > maxMonths)) throw new Error('Choose a whole-month term from 1 to ' + maxMonths + ', ending at least one month before retirement.');
    const history = String(epfReadCell_(record, 'Admin Correction History') || '').trim();
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm');
    const changed = [];
    const setIfSupplied = function (key, field, value) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        const oldValue = epfReadCell_(record, field);
        if (String(oldValue) !== String(value)) changed.push(field + ': ' + oldValue + ' → ' + value);
        return value;
      }
      return undefined;
    };
    const edits = {};
    const salaryValue = setIfSupplied('basicSalary', 'Basic Salary at Application', salary);
    const amountValue = setIfSupplied('loanAmount', 'Requested Loan Amount', amount);
    const purposeValue = festival ? undefined : setIfSupplied('loanPurpose', 'Loan Purpose', purpose);
    const monthsValue = festival ? undefined : setIfSupplied('repaymentMonths', 'Repayment Period (Months)', monthsText ? months : undefined);
    const otherLoansValue = setIfSupplied('otherBankLoans', 'Other Bank Loans and Purpose', String(data.otherBankLoans || '').trim());
    if (salaryValue !== undefined) edits['Basic Salary at Application'] = salaryValue;
    if (amountValue !== undefined) edits['Requested Loan Amount'] = amountValue;
    if (purposeValue !== undefined) edits['Loan Purpose'] = purposeValue;
    if (monthsValue !== undefined) edits['Repayment Period (Months)'] = monthsValue;
    if (otherLoansValue !== undefined) edits['Other Bank Loans and Purpose'] = otherLoansValue;
    if (!changed.length) throw new Error('No application values were changed.');
    const correction = stamp + ' | Updated by ' + admin.userId + ' | ' + changed.join('; ') + (data.adminRemarks ? '; Note: ' + epfLimit_(data.adminRemarks, 500, 'Admin note') : '');
    edits['Admin Correction History'] = (history ? history + '\n' : '') + correction;
    edits['Eligibility Amount'] = festival || requestType === 'Rebond / Refinance' ? eligibility.grossEligibleAmount : eligibility.eligibleAmount;
    edits['Gross Eligibility at Application'] = eligibility.grossEligibleAmount;
    edits['Net Eligibility at Application'] = eligibility.eligibleAmount;
    edits['Loan Request Type'] = requestType;
    edits['Existing Loan Outstanding at Application'] = eligibility.existingRegularOutstanding;
    edits['Latest Loan Availed at Application'] = requestTypeDecision.latestLoanDate || '';
    edits['Share Credit at Application'] = eligibility.shareCredit;
    edits['Existing Open Loans'] = eligibility.openLoanCount;
    epfSetRecordFields_(table, record, edits);
    return { success: true, message: 'Application details updated. Existing nominee/surety consent records were retained; no new consent request was sent. ' + (specialRequested && !specialApproved ? 'The Special Loan exception remains pending administrator decision; no exception was approved by this edit. ' : '') + 'Eligibility was recalculated using the automatic ' + requestType + ' request type and the existing loan balance.' };
  } catch (error) { return { success: false, message: error.message || 'Application details could not be updated.' }; }
}

function epfAddAccountingEntry_(admin, action, payload) {
  const receiptTypes = {
    'admin-share-receipts': 'Share Contribution',
    'admin-share-fees': 'Share Fee',
    'admin-principal-receipts': 'Loan Principal',
    'admin-interest-receipts': 'Interest on Loan'
  };
  const paymentTypes = {
    'admin-advance-payment': 'Advance Payment',
    'admin-withdrawal-share-payment': 'Share Contribution Against Membership Withdrawal'
  };
  const isReceipt = Object.prototype.hasOwnProperty.call(receiptTypes, action);
  const accountHead = isReceipt ? receiptTypes[action] : (action === 'admin-other-payments' ? epfRequired_(payload.accountHead, 'Account head') : paymentTypes[action]);
  if (!accountHead) throw new Error('Select a valid accounting action.');
  const amount = Number(payload.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error('Enter an amount greater than zero.');
  const transactionDate = payload.transactionDate ? new Date(payload.transactionDate) : new Date();
  if (isNaN(transactionDate.getTime())) throw new Error('Enter a valid transaction date.');
  const memberId = epfLimit_(payload.memberId, 100, 'Member ID');
  const values = {
    'Transaction Date': transactionDate, 'Member ID': memberId, 'Account Head': accountHead,
    'Particulars': epfRequired_(payload.particulars, 'Particulars'), 'Amount': amount,
    'Payment Mode': epfRequired_(payload.paymentMode, 'Payment mode'),
    'Bank/UPI Reference': epfLimit_(payload.reference, 120, 'Reference'),
    'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': epfLimit_(payload.remarks, 1000, 'Remarks'),
    'Accounting Status': 'PENDING', 'Accounting Reference': ''
  };
  const id = epfNewId_(isReceipt ? 'RCP' : 'VCH');
  if (isReceipt) {
    epfEnsureColumns_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number', 'Transaction Date', 'Account Head', 'Particulars', 'Amount', 'Verification Status', 'Accounting Status', 'Accounting Reference']);
    values['Receipt Number'] = id;
    epfAppendRecord_(EPF_PORTAL_SHEETS.RECEIPTS, values);
  } else {
    epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENTS, ['Voucher Number', 'Transaction Date', 'Account Head', 'Particulars', 'Amount', 'Verification Status', 'Accounting Status', 'Accounting Reference']);
    values['Voucher Number'] = id;
    epfAppendRecord_(EPF_PORTAL_SHEETS.PAYMENTS, values);
  }
  let journalNotice = '';
  try {
    const cashAccount = epfJournalCashAccount_(values['Payment Mode']);
    const journalId = epfJournalPost_({
      sourceType: isReceipt ? 'ADMIN_RECEIPT' : 'ADMIN_PAYMENT', sourceId: id,
      date: transactionDate, memberId: memberId, description: values.Particulars,
      paymentMode: values['Payment Mode'], reference: values['Bank/UPI Reference'], preparedBy: admin.userId,
      lines: isReceipt
        ? [{ accountName: cashAccount, debit: amount, credit: 0, description: values.Particulars }, { accountName: accountHead, debit: 0, credit: amount, description: values.Particulars }]
        : [{ accountName: accountHead, debit: amount, credit: 0, description: values.Particulars }, { accountName: cashAccount, debit: 0, credit: amount, description: values.Particulars }]
    });
    epfSetAccountingStatus_(isReceipt ? EPF_PORTAL_SHEETS.RECEIPTS : EPF_PORTAL_SHEETS.PAYMENTS, isReceipt ? 'Receipt Number' : 'Voucher Number', id, 'POSTED', journalId);
  } catch (journalError) {
    journalNotice = ' The receipt/payment was saved, but its journal posting needs reconciliation: ' + (journalError.message || 'unknown journal error');
  }
  return { success: true, message: (isReceipt ? 'Receipt' : 'Payment voucher') + ' saved in the existing spreadsheet.' + journalNotice, recordId: id };
}

function epfMemberSubmissionValidationMessage_(error) {
  const message = String(error && error.message || '').trim();
  if (!message || /already (?:submitted|recorded|exists)|duplicate|session|otp|authorization|permission|spreadsheet|sheet .*not found|script function not found/i.test(message)) return '';
  return /required|valid|must|select|choose|enter|confirm|incomplete|exceeds|maximum|minimum|eligible|eligibility|does not match|cannot be submitted|not allowed|not found|blocked|missing/i.test(message) ? message : '';
}

function epfReviewPayloadValue_(value, depth) {
  if (depth > 4) return '[nested data omitted]';
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map(function (item) { return epfReviewPayloadValue_(item, depth + 1); });
  if (typeof value === 'object') {
    if (value.dataUrl) return { name:String(value.name || 'uploaded file').slice(0, 150), mimeType:String(value.mimeType || '').slice(0, 80), note:'File content is not copied into the review row. Upload it again after correcting the form if the administrator requests it.' };
    const result = {};
    Object.keys(value).slice(0, 80).forEach(function (key) { result[String(key).slice(0, 100)] = epfReviewPayloadValue_(value[key], depth + 1); });
    return result;
  }
  return String(value).slice(0, 1500);
}

function epfSaveMemberSubmissionForReview_(member, action, payload, validationMessage) {
  const safePayload = epfReviewPayloadValue_(payload || {}, 0);
  const details = {
    action:String(action || ''),
    submitted:safePayload,
    validationWarnings:[String(validationMessage).slice(0, 1500)],
    reviewRequired:true,
    officialRecordsChanged:false
  };
  let serialized = JSON.stringify(details);
  if (serialized.length > 30000) {
    details.submitted = { note:'Submission details were too large to store in full. Review the validation note and ask the member to resubmit through the portal.', fieldNames:Object.keys(safePayload || {}) };
    serialized = JSON.stringify(details);
  }
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request ID','Member ID','Request Type','Request Date','Request Details','Eligibility Status','Request Status','Decision Date','Decision By','Remarks']);
  const id = epfNewId_('MR');
  const remarks = 'REVIEW FLAGS: ' + String(validationMessage).slice(0, 1500) + ' | Submission was not posted to member, loan, payment, or accounting registers.';
  epfAppendRecord_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, {
    'Request ID':id, 'Member ID':member.memberId, 'Request Type':'PORTAL_SUBMISSION_REVIEW', 'Request Date':new Date(),
    'Request Details':serialized, 'Eligibility Status':'PENDING_REVIEW_WITH_FLAGS', 'Request Status':'PENDING', 'Remarks':remarks
  });
  return {
    success:true, reviewRequired:true, recordId:id, reviewWarnings:[String(validationMessage)],
    message:'Your submission was saved for Society review with a validation flag. It was not posted to official member, loan, payment, or accounting records. Please note: ' + validationMessage
  };
}

function epfReviewFlaggedMemberSubmission(adminToken, requestId, decision, remarks) {
  try {
    const admin = epfRequireAdmin_(adminToken);
    const id = epfRequired_(requestId, 'Request ID');
    const choice = String(decision || '').toUpperCase();
    if (['REQUEST_EDIT','CLOSE'].indexOf(choice) < 0) throw new Error('Choose request correction or close review note.');
    const note = epfLimit_(remarks, 1000, 'Review remarks');
    if (!note) throw new Error('Enter review remarks for the member.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request ID','Member ID','Request Type','Request Status','Eligibility Status','Decision Date','Decision By','Remarks']);
    const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Request ID')).trim() === id; });
    if (!row || String(epfReadCell_(row, 'Request Type')).toUpperCase() !== 'PORTAL_SUBMISSION_REVIEW') throw new Error('Flagged member submission was not found.');
    if (String(epfReadCell_(row, 'Request Status')).toUpperCase() !== 'PENDING') throw new Error('This flagged submission has already been reviewed.');
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const member = epfGetMemberRecord_(memberId);
    const email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || '').trim();
    epfSetRecordFields_(table, row, {
      'Request Status':choice === 'REQUEST_EDIT' ? 'CORRECTION_REQUESTED' : 'REVIEWED_NOT_POSTED',
      'Eligibility Status':choice === 'REQUEST_EDIT' ? 'CORRECTION_REQUIRED' : 'REVIEWED_NOT_POSTED',
      'Decision Date':new Date(), 'Decision By':admin.userId,
      'Remarks':(choice === 'REQUEST_EDIT' ? 'CORRECTION REQUESTED: ' : 'REVIEWED — NOT POSTED: ') + note
    });
    if (choice === 'REQUEST_EDIT' && email) {
      try { epfEmail_(email, 'EPF Society portal – correction requested', 'Dear Member,\n\nThe Society reviewed a portal submission and needs you to correct or complete it before it can be processed.\n\nSociety remarks: ' + note + '\n\nPlease sign in to the Society Member Portal and submit the corrected request. The earlier submission was not posted to the official registers.\n\nRegards,\nSociety Administrator'); } catch (ignore) {}
    }
    return { success:true, message:choice === 'REQUEST_EDIT' ? 'Correction request recorded and member notified where an email address is available. The submission remains unposted.' : 'Review note closed. The submission remains unposted in the official registers.' };
  } catch (error) { return { success:false, message:error.message || 'The flagged submission could not be reviewed.' }; }
}

function epfSubmitPortalAction(token, role, action, payload) {
  let memberForReview = null;
  // The form asks first: what is wrong or missing comes back as a remark and
  // nothing is recorded. Sent again "as it is", it goes for review as before.
  const askRemarks = !!payload && String(payload.askRemarks) === 'true';
  if (askRemarks) { payload = Object.assign({}, payload); delete payload.askRemarks; }
  try {
    const data = payload || {};
    if (String(role).toUpperCase() === 'ADMIN') {
      const admin = epfRequireAdmin_(token);
      if (action === 'admin-loan-fund-receipt') return epfRecordLoanFundCredit_(admin, data);
      if (['admin-share-receipts', 'admin-share-fees', 'admin-principal-receipts', 'admin-interest-receipts', 'admin-advance-payment', 'admin-withdrawal-share-payment', 'admin-other-payments'].indexOf(action) >= 0) return epfAddAccountingEntry_(admin, action, data);
      if (action === 'admin-announcements') {
        const title = epfRequired_(data.title, 'Announcement title');
        const message = epfRequired_(data.message, 'Announcement message');
        epfAssertColumns_(EPF_PORTAL_SHEETS.SETTINGS, ['Setting ID', 'Setting Name', 'Setting Value', 'Status']);
        epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, {
          'Setting ID': epfNewId_('ANN'), 'Setting Name': 'Announcement: ' + epfLimit_(title, 120, 'Title'),
          'Setting Value': epfLimit_(message, 3000, 'Message'), 'Description': 'Portal announcement',
          'Effective From': data.startDate ? new Date(data.startDate) : new Date(),
          'Effective To': data.endDate ? new Date(data.endDate) : '', 'Status': 'Active',
          'Last Updated By': admin.userId, 'Last Updated Date': new Date()
        });
        return { success: true, message: 'Announcement saved in Society Settings.' };
      }
      throw new Error('This tile does not accept new records.');
    }

    const member = epfRequireMember_(token);
    memberForReview = member;
    if (action === 'membership' || action === 'referral' || action === 'withdrawal') {
      const result = epfCreateMembershipApplication_(member, data, action);
      return epfAdmin1AlertAfterSuccess_(result, {
        category:({membership:'Membership application',referral:'Membership referral',withdrawal:'Withdrawal application'})[action],
        memberId:member.memberId, submitted:data, queue:'Membership Applications'
      });
    }
    if (action === 'share-contribution' || action === 'loan-processing-fee' || action === 'loan-emi' || action === 'advance-loan-emi' || action === 'part-loan-payment' || action === 'loan-foreclosure') {
      const paymentType = ({ 'share-contribution': 'Share Contribution', 'loan-processing-fee': 'Loan Processing Fee', 'loan-emi': 'Loan EMI', 'advance-loan-emi': 'Advance EMI', 'part-loan-payment': 'Part Payment of Loan', 'loan-foreclosure': 'Foreclosure of Loan Account' })[action];
      if (epfNormalize_(data.paymentMode) === 'cash') throw new Error('Cash is paid at the Society office, which records it and gives you a receipt. Choose how you paid from your bank or UPI app.');
      return epfPayOlderForm_(member, data, paymentType);
    }
    if (action === 'nominee-withdrawal') {
      const request = { nomineeName:epfRequired_(data.nomineeName, 'Nominee name'), reason:epfRequired_(data.details, 'Reason') };
      const result = epfCreateMemberRequest_(member, 'NOMINEE_WITHDRAWAL', request);
      return epfAdmin1AlertAfterSuccess_(result, { category:'Nominee withdrawal request', memberId:member.memberId, submitted:request, queue:'Member Requests' });
    }
    if (action === 'member-details-update') {
      if (epfPmIsProvisional_(epfGetMemberRecord_(member.memberId))) throw new Error('Your membership is still provisional. Correct your details in the joining form: Home, “Complete my joining details”.');
      const result = epfPuAcceptDetails_(member, (askRemarks ? epfSubmitMemberDetailsUpdateStrict_ : epfSubmitMemberDetailsUpdate_)(member, data));
      return epfAdmin1AlertAfterSuccess_(result, { status:result && result.provisional ? 'Accepted provisionally – final acceptance pending' : '', category:'Member details / nominee update', memberId:member.memberId, submitted:data, queue:'Member details awaiting approval' });
    }
    if (action === 'apply') {
      if (typeof createLoanApplicationForConsent !== 'function') throw new Error('The loan application function is missing from Main.gs.');
      const application = {
        loanType: data.loanType, loanRequestType: data.loanRequestType, loanPurpose: data.loanPurpose, loanAmount: data.loanAmount,
        loanPeriod: data.loanPeriod, repaymentChoice:data.repaymentChoice, requestedEmiAmount:data.requestedEmiAmount, basicSalary: data.basicSalary, payMatrixLevel:data.payMatrixLevel, payMatrixCell:data.payMatrixCell, suretyMemberId: data.suretyMemberId,
        salarySlip: data.salarySlip, salaryMonth:data.salaryMonth, caseOrMisappropriation: data.caseOrMisappropriation, caseOrMisappropriationDetails: data.caseOrMisappropriationDetails,
        otherBankLoans: data.otherBankLoans, otherBankLoanDetails: data.otherBankLoanDetails,
        loanDeclaration: data.loanDeclaration, nomineeChoice: data.nomineeChoice, nomineeConfirmation: data.nomineeConfirmation,
        nomineeUpdateConfirmation: data.nomineeUpdateConfirmation, nomineeName: data.nomineeName, nomineeDob: data.nomineeDob,
        nomineeRelationship: data.nomineeRelationship, nomineeMobile: data.nomineeMobile, nomineeEmail: data.nomineeEmail, nomineeAddress: data.nomineeAddress,
        specialLoanRequest:data.specialLoanRequest, specialLoanJustification:data.specialLoanJustification,
        eligibilityRelaxationRequested:data.eligibilityRelaxationRequested, relaxSocietyTenure:data.relaxSocietyTenure,
        relaxEpfoTenure:data.relaxEpfoTenure, relaxRetirement:data.relaxRetirement, relaxOther:data.relaxOther,
        eligibilityRelaxationReason:data.eligibilityRelaxationReason, existingApplicationId:data.existingApplicationId
      };
      const result = createLoanApplicationForConsent(token, application);
      return epfAdmin1AlertAfterSuccess_(result, { category:'Loan application', memberId:member.memberId, submitted:application, queue:'Loan Verification' });
    }
    throw new Error('This tile is read-only.');
  } catch (error) {
    if (String(role).toUpperCase() === 'MEMBER' && ['share-contribution','loan-processing-fee','loan-emi','advance-loan-emi','part-loan-payment','loan-foreclosure'].indexOf(action) >= 0 && /Possible earlier payment records match|Confirm consent before uploading payment proof/i.test(String(error && error.message || ''))) {
      return { success:false, message:error.message || 'Review the payment history and consent notices before continuing.' };
    }
    const validationMessage = String(role).toUpperCase() === 'MEMBER' && memberForReview && ['membership','referral','withdrawal','share-contribution','loan-processing-fee','loan-emi','advance-loan-emi','part-loan-payment','loan-foreclosure','nominee-withdrawal','apply'].indexOf(action) >= 0 ? epfMemberSubmissionValidationMessage_(error) : '';
    if (askRemarks && memberForReview && (validationMessage || (action === 'member-details-update' && !/confirm the details update request|still provisional/i.test(String(error && error.message || ''))))) {
      return { success: false, canSubmitAsIs: true, message: validationMessage || error && error.message || 'Something in the form needs a look.' };
    }
    if (validationMessage) {
      try { return epfSaveMemberSubmissionForReview_(memberForReview, action, payload, validationMessage); }
      catch (reviewError) { return { success:false, message:'The request could not be processed and its review record could not be saved: ' + (reviewError.message || 'spreadsheet write failed') + '. Original validation note: ' + validationMessage }; }
    }
    return { success: false, message: error.message || 'The entry could not be saved.' };
  }
}

function epfGetDatabaseConnectionStatus(token) {
  try {
    epfRequireAdmin_(token);
    const ss = epfGetSpreadsheet_();
    epfEnsureLoanAccountLedger_();
    epfEnsureJournalSheet_();
    const required = [EPF_PORTAL_SHEETS.MEMBERS, EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, EPF_PORTAL_SHEETS.LOANS, EPF_PORTAL_SHEETS.NOMINEES, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, EPF_PORTAL_SHEETS.RECEIPTS, EPF_PORTAL_SHEETS.PAYMENTS, EPF_PORTAL_SHEETS.DOCUMENTS, EPF_PORTAL_SHEETS.MEMBER_REQUESTS, EPF_PORTAL_SHEETS.USERS, EPF_PORTAL_SHEETS.SETTINGS, EPF_PORTAL_SHEETS.JOURNAL, EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER];
    return { success: true, connected: true, spreadsheetName: ss.getName(), missingTabs: required.filter(function (name) { return !epfFindSheet_(name); }), paymentIntimationTabs: Boolean(epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS) && epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS)) };
  } catch (error) {
    return { success: false, connected: false, message: error.message };
  }
}

function epfAdminAddMember(token, input) {
  epfRequireAdmin_(token);
  const values = {};
  const keys = ['Member ID', 'Full Name', 'Email ID', 'Employee ID', 'Mobile Number'];
  keys.forEach(function (key, index) {
    const value = String(input[key] || '').trim();
    if (index < 3 && !value) throw new Error(key + ' is required.');
    if (value.startsWith('=') || value.length > 200) throw new Error('Invalid ' + key);
    values[key] = value;
  });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values['Email ID'])) throw new Error('Enter a valid email address.');
  values['Membership Status'] = 'Active';
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, Object.keys(values));
    for (const key of ['Member ID', 'Email ID', 'Employee ID']) {
      if (values[key] && table.records.some(row => String(epfReadCell_(row, key)).trim().toLowerCase() === values[key].toLowerCase())) {
        throw new Error(key + ' already belongs to a member.');
      }
    }
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.MEMBERS, values);
    SpreadsheetApp.flush();
    return 'Member ' + values['Member ID'] + ' added.';
  } finally { lock.releaseLock(); }
}

function epfAdminMemberChanges(token, rows, mode, apply) {
  epfRequireAdmin_(token);
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new Error('Use 1 to 100 rows per batch.');
  if (!['update','import'].includes(mode)) throw new Error('Invalid operation.');
  const fields = ['Member ID','Full Name','Email ID','Employee ID','Mobile Number','Opening Share Balance','Opening Share Balance As Of Date','Loan Outstanding Balance','Loan Outstanding As Of Date','Date of Latest Loan Availed'];
  const numericFields = ['Opening Share Balance','Loan Outstanding Balance'];
  const dateFields = ['Opening Share Balance As Of Date','Loan Outstanding As Of Date','Date of Latest Loan Availed'];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, fields.concat('Membership Status'));
    const norm = value => String(value == null ? '' : value).trim().toLowerCase();
    const index = {};
    for (const key of ['Member ID','Email ID','Employee ID']) {
      index[key] = new Map();
      for (const record of table.records) {
        const value = norm(epfReadCell_(record,key));
        if (value) index[key].set(value,index[key].has(value) ? null : record);
      }
    }
    const seen = new Set();
    const changes = [];
    for (const [i, input] of rows.entries()) {
      const fail = message => { throw new Error('Data row ' + (i+1) + ': ' + message); };
      const values = {};
      for (const field of fields) {
        const val = String(input[field] || '').trim();
        if (/^[=]/.test(val) || val.length > 200) fail('Invalid ' + field);
        if (!val) continue;
        if (numericFields.indexOf(field) >= 0) {
          const amount = Number(val);
          if (!isFinite(amount) || amount < 0 || (field === 'Opening Share Balance' && !Number.isInteger(amount))) fail('Enter a valid non-negative ' + field + '.');
          values[field] = amount;
        } else if (dateFields.indexOf(field) >= 0) {
          values[field] = epfMemberImportDate_(val, field);
        } else values[field] = val;
      }
      const id = norm(values['Member ID']);
      if (!id || seen.has(id)) fail('Missing or repeated Member ID.');
      seen.add(id);
      if (index['Member ID'].get(id) === null) fail('Member ID is duplicated in the register.');
      const record = index['Member ID'].get(id);
      if (!record && mode === 'update') fail('Member ID was not found.');
      if (!record && !values['Full Name']) fail('New members need a full name.');
      if (Object.prototype.hasOwnProperty.call(values, 'Loan Outstanding Balance') && !(values['Loan Outstanding As Of Date'] || epfReadCell_(record || {}, 'Loan Outstanding As Of Date'))) fail('Enter Loan Outstanding As Of Date when an opening loan balance is supplied.');
      if (Object.prototype.hasOwnProperty.call(values, 'Opening Share Balance') && !(values['Opening Share Balance As Of Date'] || epfReadCell_(record || {}, 'Opening Share Balance As Of Date'))) fail('Enter Opening Share Balance As Of Date when an opening share balance is supplied.');
      const latestLoanDate = values['Date of Latest Loan Availed'] || epfReadCell_(record || {}, 'Date of Latest Loan Availed');
      const loanBalanceDate = values['Loan Outstanding As Of Date'] || epfReadCell_(record || {}, 'Loan Outstanding As Of Date');
      if (Number(values['Loan Outstanding Balance'] == null ? epfReadCell_(record || {}, 'Loan Outstanding Balance') : values['Loan Outstanding Balance']) > 0 && !latestLoanDate) fail('Enter Date of Latest Loan Availed when a positive opening loan balance is supplied.');
      if (latestLoanDate && loanBalanceDate && epfDateNumber_(epfMemberImportDate_(latestLoanDate, 'Date of Latest Loan Availed')) > epfDateNumber_(epfMemberImportDate_(loanBalanceDate, 'Loan Outstanding As Of Date'))) fail('Date of Latest Loan Availed cannot be after Loan Outstanding As Of Date.');
      const todayEnd = new Date(); todayEnd.setHours(23,59,59,999);
      for (const dateField of ['Opening Share Balance As Of Date','Loan Outstanding As Of Date','Date of Latest Loan Availed']) {
        if (values[dateField] && epfDateNumber_(values[dateField]) > epfDateNumber_(todayEnd)) fail(dateField + ' cannot be in the future.');
      }
      if (values['Email ID'] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values['Email ID'])) fail('Invalid email.');
      for (const field of ['Email ID','Employee ID']) {
        const v = norm(values[field]);
        if (!v) continue;
        if (index[field].has(v) && (!record || index[field].get(v) !== record)) fail(field + ' is already assigned.');
        index[field].set(v, record || values);
      }
      if (record) delete values['Member ID'];
      else values['Membership Status'] = 'Active';
      if (record) for (const key of Object.keys(values)) {
        const current = epfReadCell_(record,key);
        const same = dateFields.indexOf(key) >= 0
          ? epfDateInputValue_(current) === epfDateInputValue_(values[key])
          : (numericFields.indexOf(key) >= 0 ? Number(current || 0) === Number(values[key]) : String(current || '').trim() === String(values[key]).trim());
        if (same) delete values[key];
      }
      changes.push({record, values});
    }
    const summary = changes.map((c,i) => rows[i]['Member ID'] + ' — ' + (!c.record ? 'Add member' : Object.keys(c.values).length ? 'Update ' + Object.keys(c.values).join(', ') : 'No change')).join('\n');
    if (apply === true) {
      for (const c of changes) {
        if (!c.record) epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.MEMBERS,c.values);
        else if (Object.keys(c.values).length) epfSetRecordFields_(table,c.record,c.values);
      }
      SpreadsheetApp.flush();
    }
    return summary;
  } finally { lock.releaseLock(); }
}

function epfMemberImportDate_(value, fieldName) {
  // Keep date-only imports at local noon.  Writing a local-midnight Date to a
  // spreadsheet whose timezone is GMT can render the previous calendar day.
  // Noon is deliberately used here because these fields represent a date, not
  // an instant in time.
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12, 0, 0, 0);
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parts = text.split('-').map(Number), date = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    if (date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2]) return date;
  }
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(text)) {
    const parts = text.split(/[/-]/).map(Number), date = new Date(parts[2], parts[1] - 1, parts[0], 12, 0, 0, 0);
    if (date.getFullYear() === parts[2] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[0]) return date;
  }
  if (/^\d{1,2}-[A-Za-z]{3}-\d{4}$/.test(text)) {
    const parsedText = epfDateInputValue_(text);
    if (parsedText !== text) return epfMemberImportDate_(parsedText, fieldName);
  }
  if (/^\d{5}(?:\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial > 20000 && serial < 100000) return new Date(1899, 11, 30 + Math.floor(serial), 12, 0, 0, 0);
  }
  const parsed = new Date(text);
  if (!isNaN(parsed.getTime())) return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0, 0);
  throw new Error('Enter a valid ' + fieldName + ' date. Excel date cells are supported.');
}

// Read a small Excel export without storing the workbook in Drive.
function epfReadTallyWorkbook(token, encoded, sheetName) {
  epfRequireAdmin_(token);
  if (typeof encoded !== 'string' || encoded.length > 3000000) throw Error('Choose an .xlsx export under 2 MB.');
  const files = new Map(Utilities.unzip(Utilities.newBlob(Utilities.base64Decode(encoded),'application/zip')).map(blob=>[blob.getName(),blob]));
  function root(path) {
    if (!files.has(path)) throw Error('Invalid Excel workbook. Export to .xlsx again.');
    return XmlService.parse(files.get(path).getDataAsString()).getRootElement();
  }
  const attr=(el,key)=>{const a=el.getAttributes().find(item=>item.getName()===key);return a?a.getValue():'';};
  const workbook=root('xl/workbook.xml'),ns=workbook.getNamespace();
  const sheets=workbook.getChild('sheets',ns).getChildren('sheet',ns);
  const names=sheets.map(s=>attr(s,'name'));
  if (!sheetName) return {names};
  const selected=sheets.find(s=>attr(s,'name')===sheetName);
  if(!selected) throw Error('Choose an available sheet.');
  const rel=root('xl/_rels/workbook.xml.rels').getChildren().find(r=>attr(r,'Id')===attr(selected,'id'));
  const target=rel && attr(rel,'Target');
  if(!target)throw Error('Worksheet missing.');
  const sheet=root(target.startsWith('/')?target.slice(1):'xl/'+target);
  function stringValue(el){return el?el.getChildren().map(c=>c.getName()==='t'?c.getText():c.getName()==='r'?c.getChildText('t',ns)||'':'').join(''):'';}
  const strings=files.has('xl/sharedStrings.xml')?root('xl/sharedStrings.xml').getChildren().map(stringValue):[];
  const sheetData=sheet.getChild('sheetData',ns);
  if(!sheetData)throw Error('Choose a data worksheet.');
  const result=[];
  for(const row of sheetData.getChildren('row',ns)){
    const values=[];
    for(const cell of row.getChildren('c',ns)){
      const letters=attr(cell,'r').match(/^[A-Z]+/);
      if(!letters)continue;
      const col=Array.from(letters[0]).reduce((n,c)=>26*n+c.charCodeAt(0)-64,0)-1;
      const type=attr(cell,'t'),v=cell.getChildText('v',ns)||'';
      const data=type==='s'?strings[Number(v)]:type==='inlineStr'?stringValue(cell.getChild('is',ns)):v;
      if(!data)continue;
      if(col>=100)throw Error('Export a member list with at most 100 columns.');
      while(values.length<=col)values.push('');
      values[col]=String(data);
    }
    if(values.length)result.push(values);
    if(result.length>2500)throw Error('Split this export into smaller worksheets.');
  }
  if(result.length<2)throw Error('The worksheet needs a heading row and at least one member.');
  return {rows:result};
}


function epfMemberNomineeReasonForSubmission_(existing, nominee, maritalStatusChanged) {
  nominee = nominee || {};
  const reason = String(nominee.nomineeUpdateReason || '').trim();
  if (maritalStatusChanged) return reason;
  if (!existing) return reason || 'Initial nomination';
  if (reason && reason !== 'Initial nomination') return reason;
  const oldName = String(epfReadCell_(existing, 'Nominee Name') || '').trim();
  const oldRelationship = String(epfReadCell_(existing, 'Relationship') || '').trim();
  const sameName = epfNormalize_(oldName) === epfNormalize_(nominee.nomineeName);
  const sameRelationship = epfNormalize_(oldRelationship) === epfNormalize_(nominee.nomineeRelationship) || (epfIsSpouseRelationship_(oldRelationship) && epfIsSpouseRelationship_(nominee.nomineeRelationship));
  return sameName && sameRelationship ? 'Correction to Society record' : reason;
}