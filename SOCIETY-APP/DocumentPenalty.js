/**
 * Charge for loan documents submitted late (owner, 23-12-2026).
 *
 *  - The member has 30 days from the date of disbursement; from the 31st day
 *    the charge is ₹100 for each day until the documents are submitted.
 *  - The documents are always taken, without any payment.
 *  - The charge is separate, never taken from an EMI. The member first sends a
 *    waiver request; the Society decides the amount; only then is it paid.
 *  - It applies to loans disbursed on or after EPF_DOC_PENALTY_FROM_ (Settings
 *    row DOCUMENT_PENALTY_FROM_DATE changes it). Whether older loans are
 *    covered is not decided yet: their delay is noted, nothing is charged.
 *
 * 'Post-Disbursement Penalty Status' on the application:
 *   WAIVER_REQUEST_FIRST -> WAIVER_REQUESTED -> WAIVED, or
 *   PAYABLE -> PENDING_PAYMENT_VERIFICATION -> VERIFIED / REJECTED (pay again)
 */
const EPF_DOC_PENALTY_FROM_ = '2026-12-23';
const EPF_DOC_PENALTY_PER_DAY_ = 100;
const EPF_DOC_PENALTY_COLUMNS_ = ['Post-Disbursement Penalty Status', 'Post-Disbursement Delay Days', 'Post-Disbursement Delay Penalty Due', 'Post-Disbursement Penalty Assessed',
  'Post-Disbursement Waiver Reason', 'Post-Disbursement Waiver Requested At', 'Post-Disbursement Waiver Decision Remarks', 'Post-Disbursement Waiver Decided By', 'Post-Disbursement Waiver Decided At'];

function epfDocPenaltyFrom_() {
  let set = null;
  try { set = epfSettingRecord_(['DOCUMENT_PENALTY_FROM_DATE']); } catch (ignore) {}
  return epfParseLoanDate_(set && set.value) || epfParseLoanDate_(EPF_DOC_PENALTY_FROM_);
}

// The charge for lateDays on this application; 0 for a loan disbursed before the rule.
function epfDocPenaltyAmount_(application, lateDays) {
  const disbursed = epfParseLoanDate_(epfReadCell_(application, 'Disbursement Date'));
  return disbursed && disbursed.getTime() >= epfDocPenaltyFrom_().getTime() ? Math.max(0, Number(lateDays) || 0) * EPF_DOC_PENALTY_PER_DAY_ : 0;
}

// True while the charge may not be paid yet (the waiver request comes first).
function epfDocPenaltyWaiting_(application) {
  return ['waiverrequestfirst', 'waiverrequested'].indexOf(epfNormalize_(epfReadCell_(application, 'Post-Disbursement Penalty Status'))) >= 0;
}

function epfDocPenaltyRow_(applicationId) {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, EPF_DOC_PENALTY_COLUMNS_);
  return { table: table, row: table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID') || '').trim() === String(applicationId || '').trim(); }) };
}

function epfDocPenaltyReason_(value) {
  const reason = epfLimit_(String(value || '').trim(), 1200, 'Reason');
  if (reason.length < 10) throw new Error('Write the reason for the delay in at least 10 letters.');
  return reason;
}

// What is saved on the application when the documents are submitted.
function epfDocPenaltySubmitFields_(url, submitted, lateDays, charge, waiverReason) {
  return {
    'Post-Disbursement Documents URL': url,
    'Post-Disbursement Documents Status': lateDays > 0 ? 'SUBMITTED_LATE_PENDING_VERIFICATION' : 'PENDING_VERIFICATION',
    'Post-Disbursement Documents Submitted Date': submitted,
    'Post-Disbursement Documents Remarks': !(lateDays > 0) ? 'Submitted within 30 days after disbursement.' : 'Submitted ' + lateDays + ' day(s) late. ' + (charge > 0 ? 'Charge ₹' + charge + '; the member’s waiver request is decided first.' : 'No charge: the loan was paid out before the ₹100 a day rule.'),
    'Post-Disbursement Delay Days': lateDays,
    'Post-Disbursement Delay Penalty Due': charge,
    'Post-Disbursement Penalty Payment Intimation ID': '',
    'Post-Disbursement Waiver Reason': waiverReason, 'Post-Disbursement Waiver Requested At': waiverReason ? submitted : '',
    'Post-Disbursement Penalty Status': !(charge > 0) ? 'NOT APPLICABLE' : waiverReason ? 'WAIVER_REQUESTED' : 'WAIVER_REQUEST_FIRST'
  };
}

// Member: ask the Society to waive the charge (after the documents are in).
function epfSubmitDocumentPenaltyWaiver(token, applicationId, reasonInput) {
  try {
    const member = epfRequireMember_(token), reason = epfDocPenaltyReason_(reasonInput);
    const id = epfRequired_(applicationId, 'Loan application ID'), found = epfDocPenaltyRow_(id);
    if (!found.row || String(epfReadCell_(found.row, 'Member ID') || '').trim() !== String(member.memberId).trim()) throw new Error('This loan was not found for the signed-in member.');
    if (epfNormalize_(epfReadCell_(found.row, 'Post-Disbursement Penalty Status')) !== 'waiverrequestfirst') throw new Error('No waiver request is needed for this loan now. Refresh the page to see its status.');
    epfSetRecordFields_(found.table, found.row, { 'Post-Disbursement Penalty Status': 'WAIVER_REQUESTED', 'Post-Disbursement Waiver Reason': reason, 'Post-Disbursement Waiver Requested At': new Date() });
    return epfAdmin1AlertAfterSuccess_({ success: true, message: 'Your waiver request was sent. Do not pay anything until the Society decides.' }, {
      category: 'Late documents – waiver request', memberId: member.memberId, reference: id + ':document-penalty-waiver',
      submitted: { applicationId: id, delayedDays: Number(epfReadCell_(found.row, 'Post-Disbursement Delay Days')) || 0, charge: Number(epfReadCell_(found.row, 'Post-Disbursement Delay Penalty Due')) || 0 },
      queue: 'Payment Verification – late documents'
    });
  } catch (error) { return { success: false, message: error.message || 'The waiver request could not be sent.' }; }
}

// Payment Verification: waiver requests waiting for the Society.
function epfDocPenaltyRequests_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (row) {
    return epfNormalize_(epfReadCell_(row, 'Post-Disbursement Penalty Status')) === 'waiverrequested';
  }).map(function (row) {
    return { applicationId: String(epfReadCell_(row, 'Application ID') || ''), memberId: String(epfReadCell_(row, 'Member ID') || ''),
      disbursed: String(epfToClientValue_(epfReadCell_(row, 'Disbursement Date')) || ''), submitted: String(epfToClientValue_(epfReadCell_(row, 'Post-Disbursement Documents Submitted Date')) || ''),
      lateDays: Number(epfReadCell_(row, 'Post-Disbursement Delay Days')) || 0, amount: Number(epfReadCell_(row, 'Post-Disbursement Delay Penalty Due')) || 0,
      reason: String(epfReadCell_(row, 'Post-Disbursement Waiver Reason') || '') };
  });
}

// Administrator: amountToPay 0 = waived in full; up to the whole charge.
function epfAdminDecideDocumentPenaltyWaiver(token, applicationId, amountToPay, remarksInput) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const admin = epfRequireAdmin_(token), remarks = epfLimit_(String(remarksInput || '').trim(), 1200, 'Reason');
    if (remarks.length < 10) throw new Error('Write the Society’s reason in at least 10 letters.');
    lock.waitLock(10000); locked = true;
    const found = epfDocPenaltyRow_(epfRequired_(applicationId, 'Loan application ID'));
    if (!found.row || epfNormalize_(epfReadCell_(found.row, 'Post-Disbursement Penalty Status')) !== 'waiverrequested') throw new Error('This waiver request is no longer waiting. Reload Payment Verification.');
    const charge = Number(epfReadCell_(found.row, 'Post-Disbursement Delay Penalty Due')) || 0;
    const pay = amountToPay === '' || amountToPay == null ? NaN : Number(amountToPay);
    if (!Number.isInteger(pay) || pay < 0 || pay > charge) throw new Error('Enter the amount to pay in whole rupees, from ₹0 (waived in full) to ₹' + charge.toLocaleString('en-IN') + '.');
    epfSetRecordFields_(found.table, found.row, {
      'Post-Disbursement Penalty Status': pay > 0 ? 'PAYABLE' : 'WAIVED', 'Post-Disbursement Penalty Assessed': charge, 'Post-Disbursement Delay Penalty Due': pay,
      'Post-Disbursement Waiver Decision Remarks': remarks, 'Post-Disbursement Waiver Decided By': admin.userId, 'Post-Disbursement Waiver Decided At': new Date()
    });
    lock.releaseLock(); locked = false;
    const text = pay > 0 ? 'Please pay ₹' + pay.toLocaleString('en-IN') + ' as a separate payment (not with your EMI): My Loans → Track Loan Application → Late documents charge.' : 'The charge is waived in full. Nothing is to be paid.';
    let note = '';
    try {
      const record = epfGetMemberRecord_(String(epfReadCell_(found.row, 'Member ID') || '').trim());
      const email = String(record && (epfReadCell_(record, 'Email ID') || epfReadCell_(record, 'Email')) || '').trim();
      if (email) epfSendSocietyEmail_({ to: email, subject: 'Late loan documents: decision on your waiver request', body: 'Dear ' + (epfReadCell_(record, 'Full Name') || 'Member') + ',\n\nLoan application: ' + applicationId + '\nCharge for late documents: ₹' + charge.toLocaleString('en-IN') + '\n\n' + text + '\n\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited' });
    } catch (mailError) { note = ' The email to the member could not be sent.'; }
    return { success: true, message: (pay > 0 ? 'Decision recorded: the member is to pay ₹' + pay.toLocaleString('en-IN') + ' separately.' : 'Decision recorded: the charge is waived in full.') + note };
  } catch (error) { return { success: false, message: error.message || 'The decision could not be recorded.' }; }
  finally { if (locked) lock.releaseLock(); }
}
