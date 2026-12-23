/*
 * Member updates accepted provisionally (owner, 23-12-2026): an existing
 * member's email registration, profile update and nominee update take effect as
 * soon as they are submitted, so the member can go on to the next step. The
 * administrator still sees each one and gives the final acceptance.
 *
 * What is put in the Members / Nominees sheets is remembered with the request
 * ("before" and "after" of every field), so an update that is not accepted can
 * be taken back exactly. A field changed again later by somebody else is left
 * alone and named to the administrator.
 *
 * A new email opens the member's login, so it is accepted provisionally only
 * when one more detail matches the Members sheet (owner: "yes make that
 * provision"): the date of birth, or, when no date of birth is recorded, the
 * EPF Employee ID (owner: its characters 3 to 8 are the date of birth, DDMMYY).
 * A detail that is on record and does not match: it waits for the administrator,
 * as before, after one try only. A detail missing on record is saved as the
 * member enters it and the email is accepted at once (owner, 23-12-2026): the
 * Employee ID, or the date of birth of a member who is not an EPFO employee.
 * Where nothing could be compared, the administrator's list marks it NOT
 * COMPARED, first. The administrator accepts, edits and accepts, or rejects.
 */

const EPF_PU_EMAIL_STAGE_ = 'Email accepted provisionally';
const EPF_PU_EMAIL_REFUSED_ = 'Email not accepted';
const EPF_PU_DETAILS_REFUSED_ = 'Details not accepted';
const EPF_PU_NOT_COMPARED_ = 'NOT COMPARED';
const EPF_PU_COLUMNS_ = ['Provisional Status', 'Provisional Accepted At', 'Provisional Changes'];
const EPF_PU_NOTE_ = 'Accepted provisionally from the member’s own submission. Final acceptance by the Society is pending.';
const EPF_PU_SHOW_DAYS_ = 60;   // how long an update that was not accepted stays in the member's list

/* ---------- remember and take back ---------- */
function epfPuEnc_(value) {
  if (Object.prototype.toString.call(value) === '[object Date]') return isNaN(value.getTime()) ? '' : { d: value.getTime() };
  return value == null ? '' : value;
}
function epfPuDec_(value) { return value && typeof value === 'object' && 'd' in value ? new Date(value.d) : value; }
function epfPuSame_(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function epfPuShow_(value) {
  const v = epfPuDec_(value);
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Kolkata', 'dd-MM-yyyy') : String(v == null ? '' : v).trim();
}

function epfPuSnapshot_(memberId) {
  SpreadsheetApp.flush();
  epfCacheDirty_();
  const plain = function (row, key) {
    const values = {};
    Object.keys(row).forEach(function (f) { if (f !== '_rowNumber') values[f] = epfPuEnc_(row[f]); });
    return { r: Number(row._rowNumber), k: String(epfReadCell_(row, key) || '').trim(), v: values };
  };
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('The member record was not found.');
  return { M: [plain(member, 'Member ID')], N: epfMemberRowsById_(EPF_PORTAL_SHEETS.NOMINEES, memberId).map(function (row) { return plain(row, 'Nominee ID'); }) };
}

// Runs one write to the member's rows and returns what it changed, joined to
// what an earlier provisional update of the same request changed. When the
// write stops part-way, what it did is taken back before the error is passed on.
function epfPuRecord_(memberId, earlier, write) {
  const before = epfPuSnapshot_(memberId);
  const differences = function () {
    const after = epfPuSnapshot_(memberId), out = { changes: [], added: [] };
    ['M', 'N'].forEach(function (s) {
      after[s].forEach(function (row) {
        const old = before[s].find(function (x) { return x.r === row.r; });
        if (!old) { out.added.push({ r: row.r, k: row.k }); return; }
        Object.keys(row.v).forEach(function (f) {
          const was = f in old.v ? old.v[f] : '';
          if (!epfPuSame_(was, row.v[f])) out.changes.push({ s: s, r: row.r, k: row.k, f: f, b: was, a: row.v[f] });
        });
      });
    });
    return out;
  };
  try { write(); }
  catch (error) {
    epfPuUndo_(memberId, differences(), '');
    throw error;
  }
  const now = differences();
  if (!earlier) return now;
  const joined = { changes: earlier.changes.slice(), added: earlier.added.concat(now.added) };
  now.changes.forEach(function (c) {
    if (c.s === 'N' && earlier.added.some(function (x) { return x.r === c.r; })) return;
    const old = joined.changes.find(function (x) { return x.s === c.s && x.r === c.r && x.f === c.f; });
    if (old) old.a = c.a; else joined.changes.push(c);
  });
  joined.changes = joined.changes.filter(function (c) { return !epfPuSame_(c.b, c.a); });
  return joined;
}

// Puts the earlier values back. Returns the fields left alone because they were
// changed again after the provisional update.
function epfPuUndo_(memberId, record, why) {
  const kept = [];
  if (!record) return kept;
  SpreadsheetApp.flush();
  epfCacheDirty_();
  const tables = { M: epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true), N: epfReadTable_(EPF_PORTAL_SHEETS.NOMINEES, true) };
  const find = function (s, r, k) {
    const own = tables[s].records.filter(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId); });
    if (s === 'M') return own[0] || null;
    const id = function (row) { return String(epfReadCell_(row, 'Nominee ID') || '').trim(); };
    return own.find(function (row) { return Number(row._rowNumber) === Number(r) && id(row) === k; }) || (k ? own.find(function (row) { return id(row) === k; }) : null) || null;
  };
  // Nominee added by the update: kept as history, no longer active.
  (record.added || []).forEach(function (x) {
    const row = find('N', x.r, x.k);
    if (!row) return;
    epfSetRecordFields_(tables.N, row, { 'Nominee Status': 'INACTIVE', 'Nominee End Date': new Date(), 'Remarks': 'Provisional nominee not accepted by the Society' + (why ? ': ' + why : '.') });
  });
  const groups = {};
  (record.changes || []).forEach(function (c) {
    const row = find(c.s, c.r, c.k);
    if (!row) { kept.push(c.f); return; }
    const now = epfPuEnc_(row[c.f]);
    if (epfPuSame_(now, c.b)) return;
    if (!epfPuSame_(now, c.a)) { if (c.f !== 'Remarks') kept.push(c.f); return; }
    const key = c.s + row._rowNumber;
    if (!groups[key]) groups[key] = { table: tables[c.s], row: row, values: {} };
    groups[key].values[c.f] = epfPuDec_(c.b);
  });
  Object.keys(groups).forEach(function (key) { epfSetRecordFields_(groups[key].table, groups[key].row, groups[key].values); });
  SpreadsheetApp.flush();
  return kept.filter(function (f, i, all) { return all.indexOf(f) === i; });
}

const EPF_PU_HIDE_ = ['nomineestartdate', 'nomineeenddate', 'nominationaccepteddate', 'nomineetermsaccepted', 'nomineelegaldeclarationaccepted', 'nomineeverificationsource', 'nomineechangereference', 'nomineechangereason', 'remarks', 'nomineestatus'];
// "Field: old → new", for the administrator.
function epfPuLines_(memberId, record) {
  if (!record) return [];
  const lines = (record.changes || []).filter(function (c) { return EPF_PU_HIDE_.indexOf(epfNormalize_(c.f)) < 0; }).map(function (c) {
    return (c.s === 'N' ? 'Nominee – ' : '') + c.f + ': ' + (epfPuShow_(c.b) || 'blank') + ' → ' + (epfPuShow_(c.a) || 'blank');
  });
  if ((record.added || []).length) {
    const rows = epfMemberRowsById_(EPF_PORTAL_SHEETS.NOMINEES, memberId);
    const name = function (row) { return row ? String(epfReadCell_(row, 'Nominee Name') || '').trim() + ' (' + String(epfReadCell_(row, 'Relationship') || '').trim() + ')' : ''; };
    const old = epfPuOriginal_(memberId, record).nominee;
    const added = rows.filter(function (row) { return record.added.some(function (x) { return Number(x.r) === Number(row._rowNumber); }) && epfNormalize_(epfReadCell_(row, 'Nominee Status')) !== 'inactive'; });
    added.forEach(function (row) { lines.push('Nominee: ' + (old ? name(old) : 'none recorded') + ' → ' + name(row)); });
  }
  return lines;
}

// The member and active nominee as they were before the provisional update.
function epfPuOriginal_(memberId, record) {
  const back = function (row, s) {
    const copy = Object.assign({}, row);
    (record.changes || []).forEach(function (c) { if (c.s === s && (s === 'M' || c.r === Number(row._rowNumber))) copy[c.f] = epfPuDec_(c.b); });
    return copy;
  };
  const nominees = epfMemberRowsById_(EPF_PORTAL_SHEETS.NOMINEES, memberId).filter(function (row) {
    return !(record.added || []).some(function (x) { return Number(x.r) === Number(row._rowNumber); });
  }).map(function (row) { return back(row, 'N'); }).filter(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Nominee Status'));
    return !status || status === 'active';
  });
  return { member: back(epfGetMemberRecord_(memberId) || {}, 'M'), nominee: nominees.length === 1 ? nominees[0] : null };
}

// Notes on the nominee rows an update touched say what really happened, not
// "verified against office records".
function epfPuNomineeNote_(memberId, record, note, source) {
  if (!record) return;
  const rows = (record.added || []).map(function (x) { return Number(x.r); });
  (record.changes || []).forEach(function (c) { if (c.s === 'N' && rows.indexOf(c.r) < 0) rows.push(c.r); });
  if (!rows.length) return;
  epfCacheDirty_();
  const table = epfReadTable_(EPF_PORTAL_SHEETS.NOMINEES, true);
  table.records.forEach(function (row) {
    if (rows.indexOf(Number(row._rowNumber)) < 0 || !epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) return;
    const active = epfNormalize_(epfReadCell_(row, 'Nominee Status')) !== 'inactive';
    const values = { 'Remarks': active ? note : 'Earlier nominee, replaced by the member’s update. ' + note };
    if (active && source) values['Nominee Verification Source'] = source;
    epfSetRecordFields_(table, row, values);
  });
}

function epfPuParse_(text) {
  try { const x = JSON.parse(String(text || '')); return x && Array.isArray(x.changes) && Array.isArray(x.added) ? x : null; } catch (ignore) { return null; }
}

/* ---------- profile and nominee update (Update My Details) ---------- */
function epfPuRequest_(requestId) {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, EPF_PU_COLUMNS_.concat(['Eligibility Status', 'Remarks']));
  const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Request ID') || '').trim() === String(requestId || '').trim(); });
  return row ? { table: table, row: row } : null;
}

function epfPuRequestRecord_(row) {
  return String(epfReadCell_(row, 'Provisional Status') || '').toUpperCase() === 'ACCEPTED' ? epfPuParse_(epfReadCell_(row, 'Provisional Changes')) : null;
}

function epfPuMemberValues_(submitted) {
  const values = {};
  const member = submitted.record;
  EPF_MEMBER_REVIEW_FIELDS_.forEach(function (field) {
    const text = String(submitted.details[field.key] == null ? '' : submitted.details[field.key]).trim();
    if (field.group !== 'Member' || !text) return;
    const column = Object.keys(member).find(function (name) { return field.names.map(epfNormalize_).indexOf(epfNormalize_(name)) >= 0; }) || field.names[0];
    if (field.type === 'date') {
      const date = new Date(text + 'T00:00:00');
      if (isNaN(date.getTime())) throw new Error('Enter a valid date for ' + field.label + '.');
      values[column] = date;
    } else if (field.key === 'basicSalary') {
      const amount = Number(text.replace(/[₹,\s]/g, ''));
      if (!(amount > 0) || !isFinite(amount)) throw new Error('Enter a valid monthly Basic Salary greater than zero.');
      values[column] = amount;
    } else values[column] = text;
  });
  return values;
}

function epfPuAcceptDetails_(member, result) {
  if (!result || result.success !== true || !result.recordId) return result;
  const found = epfPuRequest_(result.recordId);
  if (!found) return result;
  const earlier = epfPuRequestRecord_(found.row);
  const inUse = 'Your update is accepted provisionally and is already in use, so you can continue with the next step. The Society will check it and give the final acceptance. Reference: ' + result.recordId + '.';
  if (result.reviewRequired) {
    const taken = epfSafeCall_(function () { return epfPuAcceptParts_(member.memberId, found, earlier); }, null);
    if (taken) return Object.assign({}, result, { provisional: true, message: 'Your update is accepted provisionally as you sent it' + (taken.waiting.length ? ', except: ' + taken.waiting.join('; ') + '. The Society looks at that part first; everything else is' : ' and is') + ' already in use. The Society will check it and give the final acceptance. Reference: ' + result.recordId + '.' });
    return earlier ? Object.assign({}, result, { message: result.message + ' Your earlier update stays accepted provisionally.' }) : result;
  }
  if (result.duplicatePending && earlier) return Object.assign({}, result, { provisional: true, message: inUse });
  const memberId = member.memberId;
  let record;
  try {
    const details = JSON.parse(String(epfReadCell_(found.row, 'Request Details') || '{}'));
    record = epfPuRecord_(memberId, earlier, function () {
      const nominee = details.nominee, own = details.memberDetails || {};
      const current = epfGetMemberRecord_(memberId);
      const values = epfPuMemberValues_({ details: own, record: current });
      // The nominee first: its checks compare the new marital status with the recorded one.
      if (nominee) {
        epfUpdateLoanNomineeFromApplication_(memberId, {
          nomineeUpdateConfirmation: 'true', nomineeTermsAccepted: String(nominee.nomineeTermsAccepted || ''), officeRecordsVerified: 'true',
          officeRecordsVerifiedBy: 'PORTAL (provisional)', nomineeLegalBindingAccepted: String(nominee.nomineeLegalBindingAccepted || ''),
          nomineeName: nominee.nomineeName, nomineeDob: nominee.nomineeDob, nomineeGender: nominee.nomineeGender,
          nomineeRelationship: nominee.nomineeRelationship, nomineeMobile: nominee.nomineeMobile, nomineeEmail: nominee.nomineeEmail,
          nomineeAddress: nominee.nomineeAddress, nomineeSharePercentage: nominee.nomineeShare,
          nomineeGuardianName: nominee.nomineeGuardianName, nomineeGuardianRelationship: nominee.nomineeGuardianRelationship,
          nomineeUpdateReason: nominee.nomineeUpdateReason, maritalStatusFrom: nominee.maritalStatusFrom, maritalStatusTo: nominee.maritalStatusTo,
          memberMaritalStatus: own.maritalStatus, nomineeDeathDate: nominee.nomineeDeathDate,
          nomineeDeathCertificateReference: nominee.nomineeDeathCertificateReference, nomineeLegalReference: nominee.nomineeLegalReference
        });
      }
      if (Object.keys(values).length) epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, Object.keys(values)), current, values);
    });
    const text = JSON.stringify(record);
    if (text.length > 45000) throw new Error('The update is too long to be kept with its earlier values.');
    epfSetRecordFields_(found.table, found.row, {
      'Provisional Status': 'ACCEPTED', 'Provisional Accepted At': new Date(), 'Provisional Changes': text,
      'Eligibility Status': 'ACCEPTED_PROVISIONALLY', 'Remarks': EPF_PU_NOTE_
    });
  } catch (error) {
    // Saved after all, but it could not take effect by itself: the office decides, as before.
    if (record) epfPuUndo_(memberId, record, 'could not be saved');
    return Object.assign({}, result, { message: 'Your update is saved and waits for the Society, because it could not be accepted at once: ' + (error && error.message || error) });
  }
  epfPuNomineeNote_(memberId, record, EPF_PU_NOTE_, 'MEMBER_SUBMISSION_PROVISIONAL');
  epfSetRecordFields_(found.table, found.row, { 'Provisional Changes': JSON.stringify(epfPuWithNotes_(memberId, record)) });
  return Object.assign({}, result, { provisional: true, message: inUse });
}

// Sent "as it is" with a remark (owner, 23-12-2026: "otherwise the provisional
// submission be accepted"). Every detail that can be used is taken over; one that
// breaks a rule waits for the Society. null = nothing could be taken over.
function epfPuAcceptParts_(memberId, found, earlier) {
  const details = JSON.parse(String(epfReadCell_(found.row, 'Request Details') || '{}')), own = details.memberDetails || {}, nominee = details.nominee, waiting = [];
  let record = earlier || null, used = 0;
  const label = function (key) { const f = EPF_MEMBER_REVIEW_FIELDS_.find(function (x) { return x.group === 'Member' && x.key === key; }); return f ? f.label : key; };
  const take = function (name, write) {
    try { record = epfPuRecord_(memberId, record, write); used++; }
    catch (error) { waiting.push(name + ' (' + String(error && error.message || error).replace(/\.$/, '') + ')'); }
    epfCacheDirty_();
  };
  if (nominee) take('Nominee', function () {
    epfUpdateLoanNomineeFromApplication_(memberId, Object.assign({}, nominee, { nomineeUpdateConfirmation: 'true', officeRecordsVerified: 'true', officeRecordsVerifiedBy: 'PORTAL (provisional)', nomineeSharePercentage: nominee.nomineeShare, memberMaritalStatus: own.maritalStatus }));
  });
  const nomineeWaits = waiting.length > 0;
  Object.keys(own).filter(function (key) { return String(own[key] == null ? '' : own[key]).trim(); }).forEach(function (key) {
    take(label(key), function () {
      const current = epfGetMemberRecord_(memberId), text = String(own[key]).trim(), one = {};
      if (key === 'maritalStatus') {
        if (['single', 'married', 'divorced', 'widowed'].indexOf(epfNormalize_(text)) < 0) throw new Error('not one of the listed choices');
        if (epfCanonicalMaritalStatus_(text) === epfCanonicalMaritalStatus_(epfReadCell_(current, 'Marital Status'))) return;
        if (!nominee || nomineeWaits) throw new Error('a change of marital status goes together with the nominee');
      }
      one[key] = own[key];
      const values = epfPuMemberValues_({ details: one, record: current });
      if (Object.keys(values).length) epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, Object.keys(values)), current, values);
    });
  });
  if (!used || !record || (!record.changes.length && !record.added.length)) return null;
  const text = JSON.stringify(record);
  if (text.length > 45000) { epfPuUndo_(memberId, record, 'could not be saved'); epfSetRecordFields_(found.table, found.row, { 'Provisional Status': '' }); return null; }
  const note = EPF_PU_NOTE_ + (waiting.length ? ' Waiting for the Society: ' + waiting.join('; ') : ' The member sent it with a remark: ' + (details.validationWarnings || []).join('; '));
  const again = epfPuRequest_(epfReadCell_(found.row, 'Request ID'));
  epfSetRecordFields_(again.table, again.row, { 'Provisional Status': 'ACCEPTED', 'Provisional Accepted At': new Date(), 'Provisional Changes': text, 'Eligibility Status': waiting.length ? 'ACCEPTED_PROVISIONALLY_WITH_REMARKS' : 'ACCEPTED_PROVISIONALLY', 'Remarks': note.slice(0, 2000) });
  epfPuNomineeNote_(memberId, record, EPF_PU_NOTE_, 'MEMBER_SUBMISSION_PROVISIONAL');
  epfSetRecordFields_(again.table, again.row, { 'Provisional Changes': JSON.stringify(epfPuWithNotes_(memberId, record)) });
  return { waiting: waiting };
}

// The notes are part of the update too: remembered as its last values, so that
// taking it back still recognises its own cells.
function epfPuWithNotes_(memberId, record) {
  const now = epfPuSnapshot_(memberId);
  record.changes.forEach(function (c) {
    const r = now[c.s].find(function (x) { return x.r === c.r; });
    if (r && ['remarks', 'nomineeverificationsource'].indexOf(epfNormalize_(c.f)) >= 0) c.a = r.v[c.f];
  });
  return record;
}

// Review screen: "Current Society value" is already the member's value, so
// each field also says what the record held before.
function epfPuReviewOverlay_(row, snapshot) {
  const record = epfPuRequestRecord_(row);
  if (!record) return snapshot;
  const old = epfPuOriginal_(snapshot.memberId, record);
  snapshot.fields.forEach(function (field) {
    const source = field.group === 'Member' ? old.member : old.nominee;
    field.beforeValue = source ? epfMemberReviewString_(epfMemberFieldValue_(source, EPF_MEMBER_REVIEW_FIELDS_.find(function (x) { return x.key === field.key; }).names), field.type) : '';
    if (epfMemberReviewNormalize_(field.beforeValue, field.type) === epfMemberReviewNormalize_(field.currentValue, field.type)) return;
    field.comparison = 'Accepted provisionally. Earlier record: ' + (field.beforeValue || 'blank');
    field.requestSuggested = false;
  });
  snapshot.provisional = { at: epfToClientValue_(epfReadCell_(row, 'Provisional Accepted At')), lines: epfPuLines_(snapshot.memberId, record) };
  // The change of nominee or marital status is already made; an edit now is a correction of it.
  if (snapshot.activeNomineeCount && snapshot.nomineeSubmission) {
    snapshot.nomineeSubmission = Object.assign({}, snapshot.nomineeSubmission, { nomineeUpdateReason: 'Correction to Society record' });
    snapshot.nomineeReason = 'Correction to Society record';
  }
  return snapshot;
}

function epfPuFinalDetails_(requestId, memberId, adminId) {
  const found = epfPuRequest_(requestId);
  const record = found && epfPuRequestRecord_(found.row);
  if (!record) return false;
  epfPuNomineeNote_(memberId, record, 'Submitted by the member; finally accepted against Society records by ' + adminId + '.', 'MEMBER_SUBMISSION_AND_ADMIN_REVIEW');
  epfSetRecordFields_(found.table, found.row, { 'Provisional Status': 'FINAL' });
  return true;
}

// Rejected by the administrator: the earlier values go back and the member is told.
function epfPuRejectDetails_(requestId, reason) {
  const found = epfPuRequest_(requestId);
  const record = found && epfPuRequestRecord_(found.row);
  if (!record) return '';
  const memberId = String(epfReadCell_(found.row, 'Member ID') || '').trim();
  const kept = epfPuUndo_(memberId, record, reason);
  epfSetRecordFields_(found.table, found.row, { 'Provisional Status': 'TAKEN_BACK' });
  let mail = ' The member was told by email.';
  try {
    epfSendSocietyEmail_(epfPuEmailOf_(memberId), 'Your details update was not accepted',
      'Dear Member,\n\nYour update of member or nominee details (' + requestId + ') had been accepted provisionally. The Society has now checked it and could not accept it.\n\nReason: ' + reason + '\n\nThe details recorded before your update are in use again. Please check them in My Profile and send a corrected update if needed.');
  } catch (error) { mail = ' The email to the member could not be sent: ' + (error && error.message || error) + '.'; }
  return ' The provisional update was taken back and the earlier details are in use again.' + epfPuKeptText_(kept) + mail;
}
function epfPuKeptText_(kept) { return kept.length ? ' These fields were changed again later and are left as they are, please check them: ' + kept.join(', ') + '.' : ''; }
function epfPuEmailOf_(memberId) {
  const email = intakeRegisteredEmail_(epfGetMemberRecord_(memberId) || {});
  if (!email) throw new Error('no email is registered');
  return email;
}

/* ---------- email registration of a member who has none ---------- */
function epfPuBirthOf_(row) {
  const birth = epfDateInputValue_(epfMemberFieldValue_(row, intakeProfileAliases_('birth', 'Date of Birth')));
  return /^\d{4}-\d{2}-\d{2}$/.test(birth) ? birth : '';
}
function epfPuIdText_(value) { return String(value == null ? '' : value).toUpperCase().replace(/[^A-Z0-9]/g, ''); }

// Date of birth inside an EPF Employee ID (owner, 23-12-2026: 17 characters, two
// letters and 15 digits, the first six of them DDMMYY). Nobody under 18 is an
// employee, which decides the century. '' when it is not such an ID.
function epfPuBirthFromId_(value) {
  const m = epfPuIdText_(value).match(/^[A-Z]{2}(\d{2})(\d{2})(\d{2})\d{9}$/);
  if (!m) return '';
  const now = new Date(), day = Number(m[1]), month = Number(m[2]);
  let year = 2000 + Number(m[3]);
  if (year > now.getFullYear() - 18) year -= 100;
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? year + '-' + m[2] + '-' + m[1] : '';
}

// What the page asks for before a new email is accepted: 'birth', 'birth-id'
// (the Employee ID is missing on record and may be added) or 'employee'.
function epfPuEmailAsk_(row) { return epfPuBirthOf_(row) ? (epfPuIdText_(epfReadCell_(row, 'Employee ID')) ? 'birth' : 'birth-id') : 'employee'; }

// A date of birth typed by a member: a real date, 18 years or older. '' otherwise.
function epfPuTypedBirth_(value) {
  const text = String(value == null ? '' : value).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(text + 'T00:00:00') : null;
  if (!date || isNaN(date.getTime()) || epfDateInputValue_(date) !== text) return '';
  const age = epfAgeOnDate_(date, new Date());
  return age >= 18 && age <= 110 ? text : '';
}
function epfPuDayText_(iso) { return iso ? iso.split('-').reverse().join('-') : ''; }

// A detail that is on record must match; one that is missing is saved as the
// member enters it (owner, 23-12-2026). Returns what the administrator reads.
// A slip in typing is an error, so it does not use up the one try.
function epfPuEmailCheck_(row, proof) {
  const given = proof && typeof proof === 'object' ? proof : {};
  const birth = epfPuBirthOf_(row);
  const recorded = epfPuIdText_(epfReadCell_(row, 'Employee ID')), typed = given.notEmployee ? '' : epfPuIdText_(given.employee).slice(0, 40);
  const read = epfPuBirthFromId_(typed);
  if (typed && typed !== recorded && !read) throw new Error('Check your EPF Employee ID: it has 17 characters, two letters followed by 15 digits, and the 3rd to 8th characters are your date of birth (day, month, year). If you are not an EPFO employee, choose that instead.');
  if (birth) {
    if (!given.birth) throw new Error('Enter your date of birth.');
    if (typed && !recorded && read !== epfDateInputValue_(given.birth)) throw new Error('The date of birth and the EPF Employee ID you entered do not agree: the 3rd to 8th characters of the ID are the day, month and year of birth. Please check both.');
    const ok = epfDateInputValue_(given.birth) === birth;
    if (ok && typed && !recorded) return { ok: true, employee: typed, text: 'Date of birth matches the Society record. No EPF Employee ID was on record: ' + typed + ' is saved as the member entered it. Please check it.' };
    return { ok: ok, text: ok ? 'Date of birth matches the Society record.' : 'The date of birth entered does not match the Society record.' };
  }
  // Some members are not EPFO employees and have no such ID: their date of birth is saved instead.
  if (given.notEmployee) {
    const own = epfPuTypedBirth_(given.birth);
    if (!own) throw new Error('Enter your correct date of birth.');
    if (epfPuBirthFromId_(recorded)) return { ok: false, text: 'The member says that they are not an EPFO employee, but an EPF Employee ID is recorded (no date of birth is recorded).' };
    return { ok: true, birth: own, notCompared: true,
      text: EPF_PU_NOT_COMPARED_ + ': no date of birth was on record and the member says that they are not an EPFO employee. Accepted on the date of birth the member entered, ' + epfPuDayText_(own) + '. Please check it.' };
  }
  if (!typed) throw new Error('Enter your EPF Employee ID. If you are not an EPFO employee, choose that and enter your date of birth.');
  if (recorded) {
    const same = typed === recorded;
    return { ok: same, birth: same ? read : '',
      text: same ? 'EPF Employee ID matches the Society record.' : 'The EPF Employee ID entered does not match the Society record (no date of birth is recorded).' };
  }
  // Nothing to compare with: accepted on the Employee ID entered, marked for the administrator.
  return { ok: true, birth: read, employee: typed, notCompared: true,
    text: EPF_PU_NOT_COMPARED_ + ': the Society record had neither date of birth nor EPF Employee ID. Accepted on the Employee ID the member entered, ' + typed + ' (date of birth ' + epfPuDayText_(read) + '). Please check it with the EPFO record.' };
}

function epfPuBirthColumn_(row) {
  return Object.keys(row).find(function (name) { return ['dateofbirth', 'birthdate'].indexOf(epfNormalize_(name)) >= 0; }) || 'Date of Birth';
}

// The email request's details as they are on the member record now, for the
// administrator's edit boxes.
function epfPuEmailNow_(r) {
  if ([EPF_PU_EMAIL_STAGE_, 'Email verification requested'].indexOf(String(r[4])) < 0) return null;
  const match = intakeMatches_(epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records, String(r[1]));
  if (match.length !== 1) return null;
  return { email: String(r[2]), birth: epfPuBirthOf_(match[0]), employee: String(epfReadCell_(match[0], 'Employee ID') || '').trim() };
}

// The administrator corrects the email, date of birth or Employee ID of an email
// request before accepting it. Everything is checked before anything is written.
// Changes r[2] when the email is corrected; returns "Field: old → new" lines.
function epfPuEditEmail_(sheet, r, d, edits) {
  const given = edits && typeof edits === 'object' ? edits : {};
  const text = function (key, old) { return Object.prototype.hasOwnProperty.call(given, key) ? String(given[key] == null ? '' : given[key]).trim() : old; };
  const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
  const match = intakeMatches_(table.records, String(r[1]));
  intakeRequireMatch_(match);
  const row = match[0], old = epfPuEmailNow_(r), inUse = r[4] === EPF_PU_EMAIL_STAGE_, registered = intakeRegisteredEmail_(row);
  if (inUse ? registered !== String(r[2]) : registered) throw new Error('The registered email changed. Verify the record.');
  const email = intakeEmail_(text('email', old.email)), birth = text('birth', old.birth), employee = text('employee', old.employee);
  const values = {}, lines = [];
  if (birth !== old.birth) {
    if (birth && !epfPuTypedBirth_(birth)) throw new Error('Check the date of birth.');
    values[epfPuBirthColumn_(row)] = birth ? new Date(birth + 'T00:00:00') : '';
    lines.push('Date of Birth: ' + (epfPuDayText_(old.birth) || 'blank') + ' → ' + (epfPuDayText_(birth) || 'blank'));
  }
  if (employee !== old.employee) {
    if (employee) intakeText_(employee, 80);
    if (employee && table.records.some(function (m) { return m._rowNumber !== row._rowNumber && epfPuIdText_(epfReadCell_(m, 'Employee ID')) === epfPuIdText_(employee); })) throw new Error('This Employee ID is recorded for another member.');
    values['Employee ID'] = employee;
    lines.push('Employee ID: ' + (old.employee || 'blank') + ' → ' + (employee || 'blank'));
  }
  if (email !== old.email) {
    if (epfPuEmailInUse_(email, row)) throw new Error('This email is already registered to another member.');
    // Whoever has the first address may also have sent details from it.
    if (inUse && intakeRows_(sheet).some(function (x) { return x[0] !== r[0] && intakeDigits_(x[1]) === intakeDigits_(r[1]) && String(x[2]).toLowerCase() === old.email && intakeStillOpen_(x[4]); })) throw new Error('Member details were sent from this email and are still waiting in this list. Decide those first, then correct the email.');
    if (inUse) values['Email ID'] = email;
    lines.push('Email ID: ' + old.email + ' → ' + email);
  }
  if (!lines.length) throw new Error('No change was made. Use the accept button if the details are already correct.');
  if (Object.keys(values).length) epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, Object.keys(values)), row, values);
  if (email !== old.email && inUse) epfPuSignOut_(epfPuIntakeMember_(r), new Date(d.provisional.at).getTime());
  r[2] = email;
  return lines;
}

function epfPuEmailInUse_(email, exceptRow) {
  return epfReadTable_('Members', true).records.some(function (m) {
    return m._rowNumber !== exceptRow._rowNumber && ['Email ID', 'Email', 'Email Address', 'Registered Email', 'Registered Email ID'].some(function (h) { return String(epfReadCell_(m, h) || '').trim().toLowerCase() === email; });
  });
}

// Inside the intake lock. Returns { ok, text, record }.
function epfPuTryEmail_(row, mobile, email, proof, refusedBefore) {
  const check = epfPuEmailCheck_(row, proof);
  if (!check.ok) return check;
  if (refusedBefore) return { ok: false, text: check.text + ' An email for this member was not accepted earlier, so the Society decides.' };
  if (epfPuEmailInUse_(email, row)) return { ok: false, text: check.text + ' But this email is already registered to another member.' };
  if (check.employee && epfReadTable_('Members', true).records.some(function (m) { return m._rowNumber !== row._rowNumber && epfPuIdText_(epfReadCell_(m, 'Employee ID')) === check.employee; })) {
    return { ok: false, text: 'The EPF Employee ID entered (' + check.employee + ') is recorded for another member.' };
  }
  const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
  let member = null;
  try { member = epfMemberLoginContext_(mobile).member; } catch (ignore) {}
  if (!memberId || !member) return { ok: false, text: check.text + ' But the membership is not open for login.' };
  try {
    const record = epfPuRecord_(memberId, null, function () {
      const values = { 'Email ID': email };
      // Missing on record: saved as entered (date of birth from the Employee ID).
      if (check.employee) values['Employee ID'] = check.employee;
      if (check.birth) {
        values[epfPuBirthColumn_(row)] = new Date(check.birth + 'T00:00:00');
      }
      epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, Object.keys(values)), row, values);
    });
    return { ok: true, text: check.text, record: record };
  } catch (error) { return { ok: false, text: check.text + ' But it could not be recorded: ' + (error && error.message || error) }; }
}

function epfPuSessionStopped_(token, memberId) {
  const cache = CacheService.getScriptCache(), stop = Number(cache.get('MEMBER_SESSION_STOP_' + String(memberId).trim())) || 0;
  return !!stop && (Number(cache.get('MEMBER_SESSION_AT_' + token)) || 0) <= stop;
}
function epfPuSessionStart_(token) { CacheService.getScriptCache().put('MEMBER_SESSION_AT_' + token, String(Date.now()), 21600); }
function epfPuSignOut_(memberId, since) {
  CacheService.getScriptCache().put('MEMBER_SESSION_STOP_' + String(memberId).trim(), String(Date.now()), 21600);
  // A password made while the refused email was in use must not open the account.
  const saved = epfMemberPasswordRecord_(memberId);
  const at = saved ? new Date(saved.updatedAt || saved.createdAt || 0).getTime() : 0;
  if (saved && since && (!at || at >= since)) PropertiesService.getScriptProperties().deleteProperty(epfMemberPasswordPropertyKey_(memberId));
}

// An email that is not accepted: taken back, its sign-ins ended, and the details
// sent from that same address taken back too.
function intakeRefuseEmail_(sheet, r, d, record, note, stage) {
  const memberId = epfPuIntakeMember_(r), since = record ? new Date(d.provisional.at).getTime() : 0;
  let kept = [], others = 0;
  if (record) {
    intakeRows_(sheet).forEach(function (row, i) {
      if (row[0] === r[0] || String(row[2]).toLowerCase() !== String(r[2]).toLowerCase() || intakeDigits_(row[1]) !== intakeDigits_(r[1]) || !intakeStillOpen_(row[4])) return;
      const details = JSON.parse(row[9] || '{}'), own = epfPuIntakeRecord_(details);
      if (own) { kept = kept.concat(epfPuUndo_(memberId, own, note)); details.provisional.state = 'TAKEN_BACK'; }
      sheet.getRange(i + 2, 5, 1, 7).setValues([[EPF_PU_EMAIL_REFUSED_, 'Sent from an email that was not accepted: ' + note, row[6], new Date(), Number(row[8]) + 1, JSON.stringify(details), row[10]]]);
      others++;
    });
    kept = kept.concat(epfPuUndo_(memberId, record, note));
    epfPuSignOut_(memberId, since);
    d.provisional.state = 'TAKEN_BACK';
  }
  r[9] = JSON.stringify(d);
  stage(EPF_PU_EMAIL_REFUSED_, note);
  const waiting = record ? epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, false).records.filter(function (x) {
    return epfMemberIdMatches_(epfReadCell_(x, 'Member ID'), memberId) && String(epfReadCell_(x, 'Request Status') || '').toUpperCase() === 'PENDING';
  }).map(function (x) { return String(epfReadCell_(x, 'Request ID')); }) : [];
  let mail = ' That address was told by email.';
  try {
    epfSendSocietyEmail_(r[2], 'Your email registration was not accepted', 'Dear Member,\n\nThe Society checked the request to register this email address and could not accept it.\n\nReason: ' + note + '\n\nThis address cannot be used to log in. Please contact the Society office if you are the member.');
  } catch (error) { mail = ' The email could not be sent: ' + (error && error.message || error) + '.'; }
  return { success: true, message: 'The email was not accepted' + (record ? ', removed from the member record, and its sign-ins were ended' : '') + '.' +
    (others ? ' Member details sent from that address were taken back too.' : '') + epfPuKeptText_(kept) +
    (waiting.length ? ' Requests of this member still waiting in Requests & Grievances: ' + waiting.join(', ') + '. Check whether the same person sent them.' : '') + mail };
}

/* ---------- member and nominee details sent by the private link ---------- */
function epfPuIntakeMember_(r) {
  const match = intakeMatches_(epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records, String(r[1]));
  return match.length === 1 ? String(epfReadCell_(match[0], 'Member ID') || '').trim() || String(r[1]) : String(r[1]);
}

// Inside the intake lock, on submit. Returns the reason text of the request.
function epfPuAcceptIntake_(r, details, earlier, member) {
  const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
  try {
    if (!memberId) throw new Error('The member record has no Member ID.');
    const record = epfPuRecord_(memberId, earlier, function () { intakeRecordDetails_(r, details, r[0], { provisional: true, overwrite: true }); });
    details.provisional = { state: 'ACCEPTED', at: new Date().toISOString(), record: record };
    if (JSON.stringify(details).length > 45000) {
      epfPuUndo_(memberId, record, 'could not be saved');
      delete details.provisional;
      throw new Error('The update is too long to be kept with its earlier values.');
    }
    return 'Accepted provisionally: your details are in use now and you can continue. Final acceptance by the Society is pending.';
  } catch (error) {
    return 'Submitted and waiting for the Society, because it could not be accepted at once: ' + (error && error.message || error) + (epfPuIntakeRecord_(details) ? ' Your earlier update stays accepted provisionally.' : '');
  }
}

function epfPuTakeBackIntake_(r, record, note) {
  const memberId = epfPuIntakeMember_(r);
  const kept = epfPuUndo_(memberId, record, note);
  // The registered email itself was changed by this update: end its sign-ins.
  if (record.changes.some(function (c) { return c.s === 'M' && c.f === 'Email ID'; })) epfPuSignOut_(memberId, 0);
  return epfPuKeptText_(kept);
}

/* ---------- shown to the member and beside loan applications ---------- */
function epfPuMemberRows_(memberId) {
  const recent = Date.now() - EPF_PU_SHOW_DAYS_ * 86400000;
  return epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, false).records.filter(function (r) {
    if (!epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) || String(epfReadCell_(r, 'Request Type') || '').toUpperCase() !== 'MEMBER_DETAILS_UPDATE') return false;
    const state = String(epfReadCell_(r, 'Provisional Status') || '').toUpperCase();
    return state === 'ACCEPTED' || (state === 'TAKEN_BACK' && epfDateNumber_(epfReadCell_(r, 'Decision Date')) >= recent);
  }).map(function (r) {
    const taken = String(epfReadCell_(r, 'Provisional Status')).toUpperCase() === 'TAKEN_BACK';
    return {
      'Request ID': epfReadCell_(r, 'Request ID'), 'Request Date': epfToClientValue_(epfReadCell_(r, 'Request Date')),
      'Updated': epfToClientValue_(epfReadCell_(r, taken ? 'Decision Date' : 'Provisional Accepted At')),
      'Status': taken ? 'Not accepted' : 'Accepted provisionally',
      provisional: !taken,
      'Society remarks': taken ? String(epfReadCell_(r, 'Remarks') || '') : 'In use now. The Society’s final acceptance is awaited.'
    };
  });
}

function epfPuOpenByMember_() {
  const by = {};
  const add = function (id, text) {
    const key = epfMemberIdKey_(id) || String(id || '').trim().toLowerCase();
    if (key) (by[key] = by[key] || []).push(text);
  };
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, false).records.forEach(function (r) {
    if (String(epfReadCell_(r, 'Provisional Status') || '').toUpperCase() === 'ACCEPTED') add(epfReadCell_(r, 'Member ID'), 'profile / nominee update ' + epfReadCell_(r, 'Request ID') + ' (Requests & Grievances)');
  });
  epfReadTable_('Member Detail Intake', false).records.forEach(function (r) {
    if (epfPuIntakeRecord_(epfReadCell_(r, 'Details'))) add(epfReadCell_(r, 'Member ID'), (String(epfReadCell_(r, 'Stage')) === EPF_PU_EMAIL_STAGE_ ? 'email' : 'member and nominee details') + ' (Member details awaiting action)');
  });
  return by;
}
function epfPuOpenText_(by, memberId) {
  const list = by[epfMemberIdKey_(memberId) || String(memberId || '').trim().toLowerCase()];
  return list ? 'Accepted provisionally, final acceptance pending: ' + list.join('; ') : '';
}

// Provisional record kept in the Details of a Member Detail Intake row.
function epfPuIntakeRecord_(details) {
  let d = details;
  if (typeof d === 'string') { try { d = JSON.parse(d || '{}'); } catch (ignore) { return null; } }
  const p = d && d.provisional;
  return p && p.state === 'ACCEPTED' ? epfPuParse_(JSON.stringify(p.record)) : null;
}
