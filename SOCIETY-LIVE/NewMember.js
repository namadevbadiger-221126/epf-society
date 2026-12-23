/* New member joining after the Society accepts the application (owner,
   23-12-2026: "nominee DOB is invalid or missing" stopped a new member, nothing
   could be corrected or sent incomplete; "easy going"). Same file in both apps.

   Three steps, each saved by itself, in any order: details, payment, nominee.
   Whatever is entered is saved; what is still to be done is told in plain words
   and can be given later with the same mobile number, until the membership is
   opened. Nothing here is an entry in the books: the payment is accounted only
   by epfReviewNewMemberPayment, the member is created only by
   epfCompleteMembershipAdmission (both PortalIntegration.js). */

const EPF_NM_DETAILS_ = {
  name: ['Applicant Name', 'Full name'], birth: ['Date of Birth', 'Date of birth'], marital: ['Marital Status', 'Marital status'],
  employee: ['Employee ID', 'Employee ID'], designation: ['Designation', 'Designation'], office: ['Office / Regional Office', 'Office'],
  joined: ['Date of Joining EPFO', 'Date of joining EPFO']
};
const EPF_NM_NOMINEE_ = {
  nomineeName: ['Applicant Nominee Name', 'Nominee name'], nomineeRelationship: ['Applicant Nominee Relationship', 'Nominee relationship'],
  nomineeDob: ['Applicant Nominee Date of Birth', 'Nominee date of birth'], nomineeGender: ['Applicant Nominee Gender', 'Nominee gender'],
  nomineeMobile: ['Applicant Nominee Mobile', 'Nominee mobile number'], nomineeEmail: ['Applicant Nominee Email', 'Nominee email'],
  nomineeAddress: ['Applicant Nominee Address', 'Nominee address'], nomineeGuardianName: ['Applicant Nominee Guardian Name', 'Guardian name'],
  nomineeGuardianRelationship: ['Applicant Nominee Guardian Relationship', 'Guardian relationship']
};
const EPF_NM_COLUMNS_ = ['Applicant Details Checked On', 'Applicant Corrections', 'Office Corrections',
  'Payment Intimation Status', 'Payment Intimation Date', 'Payment Date', 'Payment Amount', 'Payment Mode', 'Payment Reference', 'Payment Proof URL',
  'Number of Shares Applied', 'Payment Intimation Remarks', 'Nominee Review Status', 'Nominee Review Remarks', 'Nominee Resubmitted Date',
  'Applicant Nominee Terms Accepted', 'Applicant Nominee Legal Binding Accepted'];

// A real day, not after today, from a sheet date or from text written as
// yyyy-mm-dd, dd-mm-yyyy, dd/mm/yyyy or dd-Mon-yyyy; anything else = null.
function epfNmDay_(value) {
  let y, m, d, match;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return null;
    y = value.getFullYear(); m = value.getMonth() + 1; d = value.getDate();
  } else {
    const text = String(value == null ? '' : value).trim();
    if ((match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T|$)/))) { y = +match[1]; m = +match[2]; d = +match[3]; }
    else if ((match = text.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) { d = +match[1]; m = +match[2]; y = +match[3]; }
    else if ((match = text.match(/^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[- ](\d{4})$/))) { d = +match[1]; m = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(match[2].toLowerCase()) / 3 + 1; y = +match[3]; }
    else return null;
  }
  const day = new Date(y, m - 1, d);
  if (y < 1900 || day.getFullYear() !== y || day.getMonth() !== m - 1 || day.getDate() !== d || day.getTime() > Date.now()) return null;
  return day;
}

function epfNmIso_(value) {
  const day = epfNmDay_(value);
  return day ? Utilities.formatDate(day, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '';
}

function epfNmText_(application, field) { return String(epfReadCell_(application, field) == null ? '' : epfReadCell_(application, field)).trim(); }
function epfNmShares_(value) { const n = Number(value); return Number.isInteger(n) && n >= 5 && n % 5 === 0 ? n : 0; }
function epfNmTrue_(value) { return epfNormalize_(value) === 'true'; }

/* What is still to be done, worked out from the application row each time.
   nominee.left = needed before the nominee can be registered; nominee.later =
   can be given after joining; nominee.check = the office has to look at it. */
function epfNmToDo_(application) {
  const get = function (field) { return epfNmText_(application, field); };
  const details = [], payment = [], left = [], later = [], check = [];
  if (!get('Applicant Name')) details.push('your full name');
  if (!epfNmDay_(epfReadCell_(application, 'Date of Birth'))) details.push('your date of birth');
  if (!get('Marital Status')) details.push('your marital status');

  let state = epfNormalize_(get('Payment Intimation Status'));
  if (['pending', 'verified', 'rejected'].indexOf(state) < 0) state = 'open';
  if (state !== 'verified') {
    if (!epfNmShares_(epfReadCell_(application, 'Number of Shares Applied'))) payment.push('the number of shares');
    if (!epfNmDay_(epfReadCell_(application, 'Payment Date'))) payment.push('the date of payment');
    if (!get('Payment Reference') && !get('Payment Proof URL')) payment.push('the receipt or the UPI / bank reference number');
    if (state === 'rejected' && !payment.length) payment.push('the correction the Society asked for');
  }

  const name = get('Applicant Nominee Name'), relation = get('Applicant Nominee Relationship'), email = get('Applicant Nominee Email').toLowerCase();
  const birth = epfNmDay_(epfReadCell_(application, 'Applicant Nominee Date of Birth')), marital = epfCanonicalMaritalStatus_(get('Marital Status'));
  if (!name) left.push('the nominee’s name');
  if (!relation) left.push('the nominee’s relationship to you');
  else if (marital) { try { epfValidateNomineeRelationshipForMaritalStatus_(marital, relation); } catch (error) { left.push('another nominee (' + String(error.message || error).replace(/\.$/, '') + ')'); } }
  if (!birth) left.push('the nominee’s date of birth');
  if (birth && epfAgeOnDate_(birth, new Date()) < 18) {
    const guardian = get('Applicant Nominee Guardian Name');
    if (!guardian || !get('Applicant Nominee Guardian Relationship')) left.push('the guardian’s name and relationship (the nominee is under 18)');
    else if (epfNormalize_(guardian) === epfNormalize_(get('Applicant Name'))) left.push('a guardian other than yourself');
  }
  if (!epfNmTrue_(get('Applicant Nominee Terms Accepted'))) left.push('your consent to the nominee terms');
  if (['divorced', 'widowed'].indexOf(marital) >= 0 && !epfNmTrue_(get('Applicant Nominee Legal Binding Accepted'))) left.push('your declaration on the legal and office records');
  if (!get('Applicant Nominee Gender')) later.push('the nominee’s gender');
  if (!get('Applicant Nominee Mobile')) later.push('the nominee’s mobile number');
  if (!email) later.push('the nominee’s email');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) check.push('The nominee’s email is not a full email address.');
  else {
    try {
      epfValidateNomineeEmailAgainstMembers_(epfDefaultMembershipMemberId_(application), name, relation, email, { 'Member ID': epfDefaultMembershipMemberId_(application), 'Full Name': get('Applicant Name'), 'Email ID': get('Email ID'), 'Membership Status': 'Active' });
    } catch (error) { check.push(String(error.message || error)); }
  }
  const asked = epfNormalize_(get('Nominee Review Status')) === 'correctionrequested';
  const out = {
    details: { left: details, checked: !!get('Applicant Details Checked On'), done: !details.length && !!get('Applicant Details Checked On') },
    payment: { left: payment, state: state, done: state === 'verified' || (state === 'pending' && !payment.length), locked: state === 'verified' || (state === 'pending' && !payment.length), note: state === 'rejected' ? get('Payment Intimation Remarks') : '' },
    nominee: { left: left, later: later, check: check, done: !left.length && !asked, note: asked ? get('Nominee Review Remarks') : '' }
  };
  out.done = out.details.done && out.payment.done && out.nominee.done;
  return out;
}

// The same list in one line for the administrator, reminders and emails.
function epfNmToDoLines_(todo) {
  const lines = [];
  if (!todo.details.done) lines.push('Your details: ' + (todo.details.left.length ? 'give ' + todo.details.left.join(', ') : 'look at them and press “These are correct”'));
  if (!todo.payment.done) lines.push('Payment: give ' + todo.payment.left.join(', ') + (todo.payment.note ? ' (Society: ' + todo.payment.note + ')' : ''));
  if (!todo.nominee.done) lines.push('Nominee: ' + (todo.nominee.left.length ? 'give ' + todo.nominee.left.join(', ') : 'make the correction the Society asked for') + (todo.nominee.note ? ' (Society: ' + todo.nominee.note + ')' : ''));
  return lines;
}

function epfNmAdminToDo_(application) {
  if (epfNormalize_(epfReadCell_(application, 'Final Approval Status')) !== 'acceptedpendingpayment') return '';
  const lines = epfNmToDoLines_(epfNmToDo_(application)).map(function (line) { return line.replace(/^Your details/, 'Details').replace(/\byour(self)?\b/g, function (w, self) { return self ? 'the applicant' : 'the applicant’s'; }).replace(/relationship to you/g, 'relationship to the applicant'); });
  return lines.length ? 'New member still has to: ' + lines.join('. ') : 'Nothing. The new member has sent everything.';
}

// What the new member's page needs; dates as yyyy-mm-dd text, nothing else of the row.
function epfNmView_(application) {
  const out = { id: epfNmText_(application, 'Application ID'), mobile: epfNmText_(application, 'Mobile Number'), email: epfNmText_(application, 'Email ID') };
  [EPF_NM_DETAILS_, EPF_NM_NOMINEE_].forEach(function (map) {
    Object.keys(map).forEach(function (key) { out[key] = /birth|joined|Dob/.test(key) ? epfNmIso_(epfReadCell_(application, map[key][0])) : epfNmText_(application, map[key][0]); });
  });
  out.nomineeTerms = epfNmTrue_(epfReadCell_(application, 'Applicant Nominee Terms Accepted'));
  out.nomineeLegal = epfNmTrue_(epfReadCell_(application, 'Applicant Nominee Legal Binding Accepted'));
  out.shares = epfNmShares_(epfReadCell_(application, 'Number of Shares Applied'));
  out.amount = out.shares ? 100 + out.shares * 105 : 0;
  out.paid = epfNmIso_(epfReadCell_(application, 'Payment Date'));
  out.mode = epfNmText_(application, 'Payment Mode');
  out.reference = epfNmText_(application, 'Payment Reference');
  out.hasReceipt = !!epfNmText_(application, 'Payment Proof URL');
  out.todo = epfNmToDo_(application);
  return out;
}

function epfNmFind_(applicationId) {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, EPF_NM_COLUMNS_.concat(
    Object.keys(EPF_NM_DETAILS_).map(function (k) { return EPF_NM_DETAILS_[k][0]; }), Object.keys(EPF_NM_NOMINEE_).map(function (k) { return EPF_NM_NOMINEE_[k][0]; })));
  const application = table.records.find(function (row) { return epfNmText_(row, 'Application ID') === String(applicationId || '').trim(); });
  if (!application) throw new Error('Membership application was not found.');
  return { table: table, application: application };
}

// Writes only what is different; gives back "Date of birth: blank → 12-04-1996" lines.
function epfNmWrite_(found, map, input) {
  const updates = {}, lines = [];
  Object.keys(map).forEach(function (key) {
    if (input[key] === undefined) return;
    const field = map[key][0], isDay = /birth|joined|Dob/.test(key), old = epfReadCell_(found.application, field);
    let value = epfLimit_(input[key], key === 'nomineeAddress' ? 500 : 150, map[key][1]);
    if (isDay) {
      if (value && !epfNmDay_(value)) throw new Error(map[key][1] + ': choose a real day that is not after today, or leave it empty for now.');
      value = value ? epfNmDay_(value) : '';
    }
    const shown = function (v) { return isDay ? (epfNmIso_(v) || (v ? String(v) : 'blank')).split('-').reverse().join('-') : String(v == null ? '' : v).trim() || 'blank'; };
    if (shown(old) === shown(value)) return;
    updates[field] = value; lines.push(map[key][1] + ': ' + shown(old) + ' → ' + shown(value));
  });
  epfSetRecordFields_(found.table, found.application, updates);
  Object.assign(found.application, updates);
  return lines;
}

function epfNmSet_(found, updates) { epfSetRecordFields_(found.table, found.application, updates); Object.assign(found.application, updates); }

function epfNmLog_(found, field, lines, who) {
  if (!lines.length) return;
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy HH:mm');
  const text = (epfNmText_(found.application, field) + '\n' + stamp + (who ? ' ' + who : '') + ' | ' + lines.join('; ')).trim();
  const updates = {}; updates[field] = text.slice(-5000);
  epfNmSet_(found, updates);
}

/* One step of the new member. step = details | payment | nominee.
   Saves whatever is given and answers with what is still to be done. */
function epfNewMemberSaveStep(token, step, payload) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const access = epfRequireNewMemberSession_(token), input = payload || {}, id = access.session.applicationId;
    // The receipt is stored and read before the lock: it takes the longest.
    const receipt = step === 'payment' && input.proofFile ? epfNmReceipt_(input.proofFile, id, access.session.email) : null;
    lock.waitLock(20000); locked = true;
    epfCacheDirty_();
    const found = epfNmFind_(id), app = found.application;
    if (epfNormalize_(epfReadCell_(app, 'Final Approval Status')) !== 'acceptedpendingpayment') throw new Error('Your membership is already opened. Please log in with your mobile number.');
    const before = epfNmToDo_(app);
    let message = '', read = null;
    if (step === 'details') {
      const lines = epfNmWrite_(found, EPF_NM_DETAILS_, input);
      epfNmLog_(found, 'Applicant Corrections', lines, '');
      epfNmSet_(found, { 'Applicant Details Checked On': new Date() });
      message = 'Your details are saved.';
    } else if (step === 'nominee') {
      epfNmWrite_(found, EPF_NM_NOMINEE_, input);
      const birth = epfNmDay_(epfReadCell_(app, 'Applicant Nominee Date of Birth'));
      const updates = { 'Applicant Nominee Terms Accepted': String(input.nomineeTermsAccepted) === 'true' ? 'TRUE' : 'FALSE', 'Applicant Nominee Legal Binding Accepted': String(input.nomineeLegalBindingAccepted) === 'true' ? 'TRUE' : '', 'Nominee Resubmitted Date': new Date() };
      if (birth && epfAgeOnDate_(birth, new Date()) >= 18) { updates['Applicant Nominee Guardian Name'] = ''; updates['Applicant Nominee Guardian Relationship'] = ''; }
      epfNmSet_(found, Object.assign(updates, { 'Nominee Review Status': 'PENDING' }));
      const now = epfNmToDo_(app).nominee;
      epfNmSet_(found, { 'Nominee Review Status': now.left.length ? 'INCOMPLETE' : 'PENDING', 'Nominee Review Remarks': now.check.length ? 'REVIEW FLAGS: ' + now.check.join(' | ') : '' });
      message = 'Your nominee details are saved.';
    } else if (step === 'payment') {
      if (before.payment.locked) throw new Error(before.payment.state === 'verified' ? 'The Society has already verified your payment.' : 'Your payment is already with the Society for checking.');
      read = epfNmSavePayment_(found, input, receipt);
      message = epfNmToDo_(app).payment.done ? 'Your payment details are sent to the Society.' : 'Your payment details are saved.';
    } else throw new Error('This step is not known. Open the page again.');
    epfCacheDirty_();
    lock.releaseLock(); locked = false;

    const view = epfNmView_(epfNmFind_(id).application), todo = view.todo;
    access.session.expiry = Date.now() + 30 * 60 * 1000;
    CacheService.getScriptCache().put(access.key, JSON.stringify(access.session), 1800);
    const result = { success: true, message: message, application: view, read: read, recordId: id };
    const sent = !before.payment.done && todo.payment.done, all = !before.done && todo.done;
    if (sent || all) {
      const lines = epfNmToDoLines_(todo);
      try {
        epfEmail_(access.session.email, all ? 'EPF Society – all your joining details are received' : 'EPF Society – payment details received',
          'Dear ' + (view.name || 'Applicant') + ',\n\n' + (sent ? 'Your payment details (₹' + view.amount + ') for application ' + id + ' are received. The Society will check them with the bank.\n\n' : '') +
          (lines.length ? 'Still to be done:\n• ' + lines.join('\n• ') + '\n\nOpen the portal, press Log in and enter your mobile number to continue. Everything you have entered is kept.' : 'Nothing more is needed from you now. The Society will check the details and open your member login.'));
      } catch (ignore) {}
    }
    // The office hears of it when there is something to do, not at every save.
    if (sent || all || (before.payment.state === 'verified' && step === 'nominee')) {
      return epfAdmin1AlertAfterSuccess_(result, { category: 'New member: ' + (sent ? 'payment details' : step === 'nominee' ? 'nominee details' : 'details'), memberId: '', submitted: { applicant: view.name, stillToBeDone: epfNmToDoLines_(todo).join('; ') || 'nothing' }, queue: 'Membership Applications', reference: id });
    }
    return result;
  } catch (error) {
    return { success: false, message: error && error.message || 'Your details could not be saved. Please try again.' };
  } finally { if (locked) try { lock.releaseLock(); } catch (ignore) {} }
}

// Stores the receipt and reads it. A receipt that cannot be read is still kept.
function epfNmReceipt_(file, applicationId, email) {
  const url = epfSavePaymentProof_(file, applicationId, email), match = url.match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})/);
  const text = match ? epfSafeCall_(function () { return epfOcrProofFileText_(match[1] || match[2]); }, '') : '';
  return { url: url, read: epfParsePaymentReceipt_(text), payee: epfPayeeCheck_(text) };
}

function epfNmSavePayment_(found, input, receipt) {
  const app = found.application, read = receipt ? receipt.read : {};
  const mode = epfLimit_(input.paymentMode, 50, 'Payment mode') || read.mode || epfNmText_(app, 'Payment Mode') || 'UPI';
  if (/^cash/i.test(mode)) throw new Error('Cash is recorded only by the Society office. Please pay at the office and take the cash receipt; the office will enter it.');
  const typed = String(input.paymentDate || '').trim();
  if (typed && !epfNmDay_(typed)) throw new Error('Date of payment: choose a real day that is not after today, or leave it empty for now.');
  const day = epfNmDay_(typed) || epfNmDay_(read.date) || epfNmDay_(epfReadCell_(app, 'Payment Date'));
  const shares = epfNmShares_(input.numberOfShares) || epfNmShares_(epfReadCell_(app, 'Number of Shares Applied')), amount = shares ? 100 + shares * 105 : 0;
  const proof = receipt ? receipt.url : epfNmText_(app, 'Payment Proof URL');
  const old = epfNmText_(app, 'Payment Reference');
  const reference = epfLimit_(input.reference, 120, 'Reference number') || read.reference || (old === 'Receipt attached' ? '' : old) || (proof ? 'Receipt attached' : '');
  const flags = [], digits = reference.replace(/\W/g, '').toLowerCase();
  if (receipt) {
    if (read.amount && amount && Math.abs(read.amount - amount) > 0.009) flags.push('The receipt shows ₹' + read.amount + ', but ' + shares + ' shares and the membership fee come to ₹' + amount + '.');
    if (receipt.payee === 'NOT_FOUND') flags.push('The receiver on the receipt does not look like the Society.');
    if (read.warning) flags.push(read.warning);
  }
  if (digits.length >= 6 && reference !== 'Receipt attached') {
    const used = epfSafeCall_(function () { return epfPaymentReferenceUsed_(reference, ''); }, null);
    const other = found.table.records.find(function (row) { return row._rowNumber !== app._rowNumber && epfNmText_(row, 'Payment Reference').replace(/\W/g, '').toLowerCase() === digits; });
    if (used || other) flags.push('This bank reference is already on ' + (used ? used.pi : 'application ' + epfNmText_(other, 'Application ID')) + '.');
  }
  epfNmSet_(found, {
    'Payment Intimation Status': 'PENDING', 'Payment Intimation Date': new Date(), 'Payment Date': day || '', 'Payment Amount': amount, 'Payment Mode': mode,
    'Payment Reference': reference, 'Payment Proof URL': proof, 'Number of Shares Applied': shares || '', 'Payment Intimation Remarks': flags.length ? 'REVIEW FLAGS: ' + flags.join(' | ') : ''
  });
  if (epfNmToDo_(app).payment.left.length) epfNmSet_(found, { 'Payment Intimation Status': 'INCOMPLETE' });
  return receipt ? { amount: read.amount || '', date: epfNmIso_(read.date), reference: read.reference || '', flags: flags } : { flags: flags };
}

/* ---------------- the office ---------------- */

// Email to the applicant: what is still to be done.
function epfAdminRemindNewMember(token, applicationId) {
  try {
    epfRequireAdmin_(token);
    const app = epfAcceptedMembership_(applicationId, '').application, lines = epfNmToDoLines_(epfNmToDo_(app)), email = epfNmText_(app, 'Email ID');
    if (!lines.length) throw new Error('The new member has sent everything. Nothing is left to ask for.');
    if (!epfEmail_(email, 'EPF Society – steps left to finish joining', 'Dear ' + (epfNmText_(app, 'Applicant Name') || 'Applicant') + ',\n\nYour membership application ' + applicationId + ' is accepted. Still to be done:\n• ' + lines.join('\n• ') +
      '\n\n' + epfNmHowToOpen_(applicationId))) throw new Error('There is no email address on this application.');
    return { success: true, message: 'The new member is told by email what is left: ' + lines.join('; ') + '.' };
  } catch (error) { return { success: false, message: error && error.message || 'The reminder could not be sent.' }; }
}

function epfNmHowToOpen_(applicationId) {
  const url = ScriptApp.getService().getUrl() || '';
  return (url ? 'Open this page: ' + url + '?newMember=1&applicationId=' + encodeURIComponent(applicationId) + '\nPress “Send me the code” and enter the code that comes to this email.' : 'Open the Society portal, press Log in and enter your mobile number.') +
    '\n\nThere are three short steps: your details, payment and nominee. Do them in any order. Each step is saved by itself, and you can stop and continue later.';
}

/* Corrections the administrator makes from the office records on the last page. */
function epfNmOfficeEdits_(applicationId, edits, userId) {
  if (!edits || typeof edits !== 'object') return [];
  const found = epfNmFind_(applicationId);
  const lines = epfNmWrite_(found, EPF_NM_DETAILS_, edits).concat(epfNmWrite_(found, EPF_NM_NOMINEE_, edits));
  epfNmLog_(found, 'Office Corrections', lines, userId);
  if (lines.length) epfCacheDirty_();
  return lines;
}
