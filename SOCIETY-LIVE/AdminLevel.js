/*
 * Which level an office sign-in has, and whose turn a waiting case is (owner, 25-12-2026).
 * Admin-1 checks and accepts first. Admin-2 is the second person: the administrator whose User ID ends in
 * "ADMIN-2", or the Audit Cell. This file only tells; it gives and takes no right. What each person may do is
 * decided where it always was (epfRequireAdmin_, epfAdminDecideCleanup, epfEzCheckDisburser_ …).
 * Screen: AdminLevelUI.html. Same file in both apps.
 */
function epfLvMe_(userId, role) {
  if (role === 'RECOVERY_OFFICER') return { userId: userId, role: role, level: 0, label: 'Loan Follow-up Officer' };
  if (role === 'AUDITOR') return { userId: userId, role: role, level: 2, label: 'Admin-2 (Audit Cell)' };
  const row = epfSafeCall_(function () { return epfAdminRows_().records.find(function (r) { return epfLvKey_(epfReadCell_(r, 'User ID') || epfReadCell_(r, 'Email ID')) === epfLvKey_(userId); }); }, null);
  const second = [userId, row && epfReadCell_(row, 'User Role'), row && epfReadCell_(row, 'Access Level')].some(function (v) { return /admin2$/.test(epfNormalize_(v)); });
  return { userId: userId, role: 'ADMIN', level: second ? 2 : 1, label: second ? 'Admin-2' : 'Admin-1' };
}
function epfLvKey_(v) { return String(v == null ? '' : v).trim().toUpperCase(); }

// Shown at the top of every office page.
function epfMyLevel(token, portal) {
  try {
    const who = String(portal || '').toUpperCase() === 'RECOVERY' ? epfRequireRecoveryOfficer_(token) : epfAuditRun_(token, 'ANY', function (admin) { return admin; });
    const me = epfLvMe_(who.userId, who.role);
    const row = epfAdminRows_().records.find(function (r) { return epfLvKey_(epfReadCell_(r, 'User ID') || epfReadCell_(r, 'Email ID')) === epfLvKey_(who.userId); });
    return epfClientSafe_({ success: true, userId: me.userId, role: me.role, level: me.level, label: me.label,
      name: String(row && (epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'User Name')) || '').trim() });
  } catch (error) { return { success: false, message: error.message || 'Your level could not be read.' }; }
}

/* Whose turn: to '1' (Admin-1), '2' (Admin-2) or 'M' (the member). doneBy = the people who did the first part
   and so may not do the second. mine = belongs to the person who looks. */
function epfLvTurn_(me, to, why, doneBy) {
  const first = (doneBy || []).filter(Boolean).map(epfLvKey_);
  const own = to === '2' && first.some(function (id) { return id === epfLvKey_(me.userId) || epfAuditSamePerson_(id, me.userId); });
  // Work begun by Admin-2 is finished by anyone else, so it is Admin-1's turn as well.
  const swapped = to === '2' && first.some(function (id) { return epfLvMe_(id, 'ADMIN').level === 2; });
  const can = to !== 'M' && !own;
  const mine = can && (to === String(me.level) || (swapped && me.level === 1));
  return { to: to, can: can, mine: mine, label: to === 'M' ? 'the member' : swapped ? 'a second person' : 'Admin-' + to,
    why: own ? 'You did the first part of this case, so another person must do this one.' : why };
}

function epfLvLoan_(me, r) {
  const text = function (f) { return String(epfReadCell_(r, f) == null ? '' : epfReadCell_(r, f)).trim(); };
  const s = epfLoanApplicationStatusCanonical_(epfReadCell_(r, 'Application Status')), smart = epfEzIs_(r), festival = epfIsFestivalLoan_(r);
  const special = Number(epfReadCell_(r, 'Special Approvals Needed')) >= 2 && text('Special First Approved By') && ['APPROVED', 'DECLINED'].indexOf(text('Special Loan Status').toUpperCase()) < 0;
  const done = smart ? [text('Verified By'), text('Processed By')] : [];
  const pay = smart ? 'Checked by the first administrator. A second administrator pays it out.' : 'Ready to pay out. This is Admin-2’s step; the portal also lets Admin-1 do it for this kind of application.';
  if (['PENDING_SOCIETY_SCRUTINY', 'VERIFIED', 'PROCESSING'].indexOf(s) >= 0 && special) return epfLvTurn_(me, '2', 'The special provision has the first approval. It needs the second one.', [text('Special First Approved By')]);
  if (['PENDING_CONSENT', 'PENDING_THREE_PARTY_CONSENT'].indexOf(s) >= 0) return epfLvTurn_(me, 'M', 'The member, nominee or surety has to agree by email first.');
  if (s === 'INCOMPLETE_DETAILS') return epfLvTurn_(me, 'M', 'The member has to complete the application.');
  if (s === 'PENDING_SOCIETY_SCRUTINY') return epfLvTurn_(me, '1', festival && !smart ? 'Check it, then pay out or reject.' : 'Check the application, then verify or reject it.');
  if (s === 'VERIFIED') return festival ? (smart ? epfLvTurn_(me, '2', pay, done) : epfLvTurn_(me, '1', 'Pay out or reject.')) : epfLvTurn_(me, '1', 'Start the sanction.');
  if (s === 'PROCESSING') return festival && !smart ? epfLvTurn_(me, '1', 'Pay out or reject.') : epfLvTurn_(me, '1', 'Prepare and send the sanction letter.');
  if (s === 'SANCTIONED_PENDING_PROCESSING_FEE') {
    const fee = epfNormalize_(epfReadCell_(r, 'Processing Fee Status'));
    return !festival && ['received', 'notapplicable'].indexOf(fee) < 0 ? epfLvTurn_(me, 'M', 'The member has to pay the processing fee.') : epfLvTurn_(me, '2', pay, done);
  }
  if (s === 'PROCESSING_FEE_RECEIVED') return epfLvTurn_(me, '2', pay, done);
  if (s === 'DISBURSEMENT_IN_PROGRESS') return epfLvTurn_(me, '2', 'The payout was started and not finished. Check it before anything is paid again.');
  if (s === 'DISBURSED' && Number(epfReadCell_(r, 'Remaining Sanctioned Amount')) > 0) return epfLvTurn_(me, '2', 'The second part is still to be paid out.', done);
  return null;
}
function epfLvIntake_(me, stage) {
  return ['awaitingemailconfirmation', 'correctionrequested'].indexOf(epfNormalize_(stage)) >= 0 ? epfLvTurn_(me, 'M', 'The member has to answer the email.')
    : epfLvTurn_(me, '1', 'Check the details against the records, then accept, ask to edit or reject.');
}

/* Changes one administrator prepared, waiting for the second approval. Not on Administrator Home before. */
function epfLvSecondApprovals_(me) {
  if (!epfFindSheet_(EPF_MT_REQ_SHEET_)) return [];
  return epfReadTable_(EPF_MT_REQ_SHEET_, false).records.map(function (r) { return epfSafeCall_(function () { return epfMtReqOut_(r); }, null); }).filter(function (o) { return o && o.canDecide; }).map(function (o) {
    const member = String(o['Member ID'] || '');
    return { id: String(o['Request ID']), member: /^ALL/i.test(member) ? '' : member, what: [o.actionLabel, 'prepared by ' + o['Prepared By']].join(' · '), date: String(o['Prepared At'] || '').slice(0, 10), request: true,
      turn: epfLvTurn_(me, '2', 'Prepared by ' + o['Prepared By'] + '. A second person reads it, then approves or rejects.', [o['Prepared By']]) };
  });
}
function epfLvNotices_(me) {
  if (!epfFindSheet_(EPF_RECOVERY_CASES_SHEET)) return [];
  return epfReadTable_(EPF_RECOVERY_CASES_SHEET, false).records.filter(function (r) { return String(epfReadCell_(r, 'Legal Notice Dispatch Status') || '') === EPF_RD_AWAITING && epfNormalize_(epfReadCell_(r, 'Case Status')) !== 'closed'; }).map(function (r) {
    return { id: String(epfReadCell_(r, 'Case ID') || ''), member: String(epfReadCell_(r, 'Member ID') || ''), what: 'Notice prepared by the Loan Follow-up Officer', date: '',
      turn: epfLvTurn_(me, '1', 'An administrator reads, signs and sends the notice, or returns it. The Audit Cell cannot.') };
  });
}

/* The same mark on the lists of the office screens: row._Level. */
function epfLvResult_(result, action, admin) {
  if (!result || !result.success || !Array.isArray(result.rows) || ['admin-verify-loans', 'admin-process-loans', 'admin-payment-verification', 'admin-requests', 'admin-member-application'].indexOf(action) < 0) return result;
  epfSafeCall_(function () {
    const me = epfLvMe_(admin.userId, admin.role), by = Object.create(null);
    const index = function (sheet, field, rows) { (rows || epfReadTable_(sheet, false).records).forEach(function (r) { by[String(epfReadCell_(r, field) || '').trim()] = r; }); };
    if (/loans$/.test(action)) index(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, 'Application ID');
    if (action === 'admin-member-application') index('', 'Application ID', epfAdminPendingMembershipRows_());
    result.rows.forEach(function (row) {
      let turn = null;
      const status = epfNormalize_(row['Verification Status'] || row['Request Status']), id = String(row['Application ID'] || '').trim();
      if (/loans$/.test(action)) turn = by[id] ? epfLvLoan_(me, by[id]) : null;
      else if (action === 'admin-member-application') turn = by[id] ? epfLvTurn_(me, '1', 'Check the application, the payment or the nominee.') : null;
      else if (status === 'pending') turn = epfLvTurn_(me, '1', action === 'admin-requests' ? 'Read it and decide.' : 'Check it with the bank, then accept, ask to edit or reject.');
      else if (status === 'correctionrequested') turn = epfLvTurn_(me, 'M', 'The member was asked to correct it.');
      if (turn) row._Level = turn;
    });
  }, null);
  return result;
}
