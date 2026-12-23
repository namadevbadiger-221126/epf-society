/*
 * Provisional membership (owner, 23-12-2026: "automatically be registered …
 * the provisional badge should be changed as confirmed"). Same file in both apps.
 *
 * When the new member sends the joining form with a payment of ₹625 or more,
 * the Members row is written at once with Membership Status "Provisional" and
 * no Date of Admission. The new member makes a password and sees the member
 * pages, with a "Provisional" badge. Until the Society confirms:
 *   - the application row stays the record of the details; the member corrects
 *     them in the same form (epfNewMemberSubmit, also with the member login);
 *   - nothing is in the books; the shares show as "subject to bank check";
 *   - loans, surety, voting and reminders leave the member out, because all of
 *     them ask for the status "Active".
 * epfCompleteMembershipAdmission turns the same row into Active ("Confirmed").
 * Date of Admission = the day the administrator accepted the payment, so the
 * year before a loan counts from there (owner). An employee outside Hubballi
 * jurisdiction also needs the committee's approval (owner).
 * There is no automatic cancellation when a payment is never found.
 */

const EPF_PM_STATUS_ = 'Provisional';
const EPF_PM_CARD_DAYS_ = 366;      // a confirmed new member sees the card for the first year

function epfPmMayLogin_(status) { return ['active', 'provisional'].indexOf(String(status || '').trim().toLowerCase()) >= 0; }
function epfPmIsProvisional_(row) { return !!row && epfNormalize_(epfReadCell_(row, 'Membership Status')) === 'provisional'; }

function epfPmApplicationOf_(row) {
  const id = row ? String(epfReadCell_(row, 'Membership Application ID') || '').trim() : '';
  return id ? epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.find(function (a) { return String(epfReadCell_(a, 'Application ID') || '').trim() === id; }) || null : null;
}

// The joining form opened by a provisional member after the normal login.
function epfPmFormSession_(token) {
  const session = validateMemberSession(token);
  if (!session || !session.success) return null;
  const row = epfGetMemberRecord_(session.memberId);
  if (!epfPmIsProvisional_(row)) throw new Error('Your membership is already confirmed. Use Update My Details.');
  const app = epfPmApplicationOf_(row);
  if (!app) throw new Error('Your joining form was not found. Please tell the Society office.');
  return { applicationId: epfNmText_(app, 'Application ID'), email: epfNmText_(app, 'Email ID') };
}

// Why the membership cannot be opened yet ('' = it can).
function epfPmNotYet_(found) {
  const app = found.application, read = epfNmReceiptRead_(app), memberId = epfDefaultMembershipMemberId_(app);
  const received = Number(epfReadCell_(app, 'Payment Amount Received')) || Number(epfReadCell_(app, 'Payment Amount')) || 0;
  if (!epfNmText_(app, 'Applicant Name')) return 'your full name is needed.';
  if (!received && !read.url && !epfNmText_(app, 'Payment Reference')) return 'pay ₹625 or more and upload the receipt.';
  if (read.problem === 'NOT_SOCIETY') return 'the receipt does not show a payment to the Society. Upload the correct receipt, or wait for the office to check this one.';
  if (read.problem === 'FAILED' || read.problem === 'PENDING') return 'the receipt does not show a successful payment. Upload it again when the payment is successful.';
  if (!received) return 'the amount could not be read. Enter it, or upload a clearer receipt.';
  if (!epfNmSharesOf_(received)) return 'the payment is less than ₹625. Please ask the Society office how to pay the rest.';
  if (!read.url && String(epfNmText_(app, 'Payment Reference')).replace(/\W/g, '').length < 8) return 'the receipt or the full bank reference number is needed.';
  if (epfNmReferenceUsed_(found, epfNmText_(app, 'Payment Reference'))) return 'this bank reference is already on another payment. The Society office will check it.';
  if (!memberId) return 'the mobile number needs a correction by the Society office.';
  const row = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.find(function (m) { return intakeDigits_(epfReadCell_(m, 'Mobile Number')) === memberId.slice(2) || epfMemberIdMatches_(epfReadCell_(m, 'Member ID'), memberId); });
  if (row && String(epfReadCell_(row, 'Membership Application ID') || '').trim() !== epfNmText_(app, 'Application ID')) return 'this mobile number is already on a member record. The Society office will check it.';
  return '';
}

function epfPmMemberValues_(application) {
  const values = {};
  [['Employee ID', 'Employee ID'], ['Full Name', 'Applicant Name'], ['Date of Birth', 'Date of Birth'], ['Marital Status', 'Marital Status'], ['Designation', 'Designation'], ['Office / Regional Office', 'Office / Regional Office'],
    ['Date of Joining EPFO', 'Date of Joining EPFO'], ['Mobile Number', 'Mobile Number'], ['Email ID', 'Email ID'], ['Referral Member ID', 'Referral Member ID'], ['Membership Application ID', 'Application ID']].forEach(function (x) { values[x[0]] = epfReadCell_(application, x[1]); });
  return values;
}

// Inside the lock of epfNewMemberSubmit. Writes the member row once; later
// calls only bring its details up to the form. { memberId, span, isNew }
function epfPmOpen_(found) {
  const app = found.application, id = epfNmText_(app, 'Application ID'), values = epfPmMemberValues_(app);
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Member ID', 'Membership Status'].concat(Object.keys(values)));
  const row = table.records.find(function (m) { return String(epfReadCell_(m, 'Membership Application ID') || '').trim() === id; });
  const memberId = row ? String(epfReadCell_(row, 'Member ID')).trim() : epfDefaultMembershipMemberId_(app);
  if (row) epfSetRecordFields_(table, row, values);
  else {
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.MEMBERS, Object.assign({ 'Member ID': memberId, 'Membership Status': EPF_PM_STATUS_ }, values));
    epfNmSet_(found, { 'Provisional Member ID': memberId, 'Provisional Opened At': new Date() });
  }
  epfCacheDirty_();
  return { memberId: memberId, span: epfSafeCall_(function () { return epfMemberAccountNumbers_(memberId).span; }, ''), isNew: !row };
}

// The new member proved the email with the one-time code: signed in as the member.
function epfPmSignIn_(memberId) {
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('MEMBER_SESSION_' + token, memberId, 21600);
  epfPuSessionStart_(token);
  epfRememberMemberSessionRow_(token, epfGetMemberRecord_(memberId));
  CacheService.getScriptCache().put('EPF_PM_FIRST_PASSWORD_' + token, memberId, 1800);
  return token;
}

// The first password of a new member, right after joining. Only while no
// password exists; later changes need the emailed code, as for everybody.
function epfNewMemberSetPassword(token, salt, verifier, iterations) {
  try {
    const memberId = epfRequireMember_(token).memberId, key = 'EPF_PM_FIRST_PASSWORD_' + token;
    if (CacheService.getScriptCache().get(key) !== memberId) throw new Error('The time to set the password here is over. Log out, enter your mobile number and choose Password to set it with a code from your email.');
    if (epfMemberPasswordRecord_(memberId)) throw new Error('A password is already set. Log out and choose Password to change it.');
    const saved = epfStoreMemberPassword_(memberId, salt, verifier, iterations);
    if (saved.success) CacheService.getScriptCache().remove(key);
    return saved;
  } catch (error) { return { success: false, message: error && error.message || 'The password could not be saved.' }; }
}

/* ---------------- what the member sees ---------------- */

// The joining payment in words: { state, text }.
function epfPmPayment_(application) {
  const state = epfNormalize_(epfReadCell_(application, 'Payment Intimation Status')), bank = String(epfReadCell_(application, 'Bank Check') || '').toUpperCase();
  if (state === 'verified') return epfAuditConfirmed_().application(epfNmText_(application, 'Application ID')) ? { state: 'CONFIRMED', text: 'Accepted by the Society and confirmed by the Audit Cell' } : { state: 'ACCEPTED', text: 'Accepted by the Society. The Audit Cell confirms it next' };
  if (state === 'rejected') return { state: 'CORRECT', text: 'Please correct it: ' + (epfNmText_(application, 'Payment Intimation Remarks') || 'ask the Society office') };
  if (state !== 'pending') return { state: 'OPEN', text: 'Not sent yet' };
  if (bank === 'FOUND') return { state: 'PROVISIONAL', text: 'Found in the Society’s bank statement. The administrator accepts it next' };
  if (bank) return { state: 'NOT_IN_BANK', text: 'Not found in the Society’s bank statement. The office is checking it' };
  return { state: 'PROVISIONAL', text: EPF_PV_LABEL_ };
}

// First day a loan can be applied for: one year of membership and two years of
// EPFO service (the same two rules as in the loan application).
function epfPmLoanFrom_(from, joinedEpfo) {
  const day = epfNmDay_(from);
  if (!day) return null;
  const year = new Date(day.getFullYear() + 1, day.getMonth(), day.getDate()), joined = epfNmDay_(joinedEpfo);
  const service = joined ? new Date(joined.getFullYear() + 2, joined.getMonth(), joined.getDate()) : null;
  return { date: service && service > year ? service : year, service: !!service && service > year };
}

function epfPmState_(memberId) {
  const row = epfGetMemberRecord_(memberId), app = epfPmApplicationOf_(row), provisional = epfPmIsProvisional_(row);
  if (!row || !app) return null;
  const admitted = epfNmDay_(epfReadCell_(row, 'Date of Admission'));
  if (!provisional && (!admitted || Date.now() - admitted.getTime() > EPF_PM_CARD_DAYS_ * 86400000)) return null;
  const pay = epfPmPayment_(app), todo = epfNmToDo_(app), numbers = epfMemberAccountNumbers_(memberId), shares = epfNmShares_(epfReadCell_(app, 'Number of Shares Applied'));
  const from = provisional ? (pay.state === 'ACCEPTED' || pay.state === 'CONFIRMED' ? epfReadCell_(app, 'Payment Review Date') : '') : admitted;
  const loan = epfPmLoanFrom_(from, epfReadCell_(row, 'Date of Joining EPFO')), day = function (d) { return epfNmIso_(d).split('-').reverse().join('-') || Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy'); };
  return {
    flag: epfFlagMembership_(app, epfFlagAudit_()), payFlag: epfFlagJoining_(app), provisional: provisional, memberId: memberId, name: epfNmText_(app, 'Applicant Name'), span: numbers.span,
    shares: shares, shareValue: shares * 100, received: Number(epfReadCell_(app, 'Payment Amount Received')) || Number(epfReadCell_(app, 'Payment Amount')) || 0,
    payment: pay, since: admitted ? day(admitted) : '',
    loan: loan ? 'You can apply for a loan from ' + day(loan.date) + (loan.service ? ' (two years of EPFO service are also needed).' : ', one year after the Society accepted your payment.') : 'You can apply for a loan one year after the day the Society accepts your payment.',
    todo: provisional ? epfNmToDoLines_(todo) : [],
    committee: provisional && epfNormalize_(epfReadCell_(app, 'Hubballi Jurisdiction')) === 'no' && !epfReadCell_(app, 'Committee Approval Date')
  };
}

function epfGetMyMembershipState(token) {
  try { return epfClientSafe_({ success: true, state: epfPmState_(epfRequireMember_(token).memberId) }); }
  catch (error) { return { success: false, message: error && error.message || 'Your membership could not be loaded.' }; }
}

function epfGetMyJoiningForm(token) {
  try { return { success: true, application: epfNmView_(epfRequireNewMemberSession_(token).application) }; }
  catch (error) { return { success: false, message: error && error.message || 'Your joining form could not be loaded.' }; }
}

// The joining payment among the payments "subject to bank check" (ProvisionalPayments.js).
function epfPmWaitingPayments_(memberId) {
  const rows = memberId ? [epfGetMemberRecord_(memberId)] : epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records;
  return rows.filter(epfPmIsProvisional_).map(function (row) {
    const app = epfPmApplicationOf_(row), pay = app && epfPmPayment_(app), date = app && epfNmDay_(epfReadCell_(app, 'Payment Date')), shares = app ? epfNmShares_(epfReadCell_(app, 'Number of Shares Applied')) : 0;
    if (!pay || pay.state === 'OPEN' || !date) return null;
    return { pi: epfNmText_(app, 'Application ID'), memberId: String(epfReadCell_(row, 'Member ID')).trim(), at: date, date: epfPayDay_(date), amount: Number(epfReadCell_(app, 'Payment Amount Received')) || Number(epfReadCell_(app, 'Payment Amount')) || 0,
      state: pay.state === 'CONFIRMED' || pay.state === 'ACCEPTED' ? 'PROVISIONAL' : pay.state, text: pay.text, purpose: 'Membership fee + share contribution',
      parts: [{ kind: 'SHARES', loan: '', amount: shares * 105, shares: shares, months: [] }] };
  }).filter(Boolean);
}

/* ---------------- the administrator's confirmation ---------------- */

// Employees under Hubballi jurisdiction need no committee approval; others do.
function epfPmCommittee_(found, input, userId) {
  const app = found.application, hubli = epfNormalize_(epfReadCell_(app, 'Hubballi Jurisdiction'));
  if (['yes', 'no'].indexOf(hubli) < 0) throw new Error('Choose whether the employee is under Hubballi jurisdiction (Yes or No).');
  if (hubli === 'yes') return;
  const day = epfNmDay_(input.committeeDate) || epfNmDay_(epfReadCell_(app, 'Committee Approval Date')), resolution = epfLimit_(input.committeeResolution, 150, 'Resolution') || epfNmText_(app, 'Committee Resolution');
  if (!day || !resolution) throw new Error('This employee is outside Hubballi jurisdiction, so the committee has to approve. Enter the date of the committee’s approval and the resolution number.');
  epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, ['Committee Approval Date', 'Committee Resolution', 'Committee Approval Entered By']);
  const again = epfNmFind_(epfNmText_(app, 'Application ID'));
  epfNmSet_(again, { 'Committee Approval Date': day, 'Committee Resolution': resolution, 'Committee Approval Entered By': userId });
}
