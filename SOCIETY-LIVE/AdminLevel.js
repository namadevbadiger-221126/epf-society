/*
 * Which level an office sign-in has, and whose turn a waiting case is (owner, 25-12-2026).
 * Admin-1 checks and accepts first. Admin-2 is the second person: the administrator whose role in Users & Access
 * says Admin-2, or the Audit Cell. What each person may do is decided where it always was (epfRequireAdmin_,
 * epfAdminDecideCleanup, epfEzCheckDisburser_ …); epfLvSecond_ adds who may confirm what Admin-1 accepted.
 * Screen: AdminLevelUI.html. Same file in both apps.
 */
function epfLvMe_(userId, role) {
  if (role === 'RECOVERY_OFFICER') return { userId: userId, role: role, level: 0, label: 'Loan Follow-up Officer' };
  if (role === 'AUDITOR') return { userId: userId, role: role, level: 2, label: 'Admin-2 (Audit Cell)' };
  const row = epfSafeCall_(function () { return epfLvRow_(userId); }, null);
  // The role comes first, then the access level; the spelling of the User ID only when neither names a level.
  const named = [row && epfReadCell_(row, 'User Role'), row && epfReadCell_(row, 'Access Level'), userId].map(function (v) { return (epfNormalize_(v).match(/admin(?:istrator)?(?:level)?0*([12])$/) || [])[1]; }).filter(Boolean)[0];
  return { userId: userId, role: 'ADMIN', level: named === '2' ? 2 : 1, label: named === '2' ? 'Admin-2' : 'Admin-1' };
}
function epfLvRow_(userId) { return epfAdminRows_().records.find(function (r) { return epfLvKey_(epfOfficeRowId_(r)) === epfLvKey_(userId); }) || null; }

/* The second person: the Audit Cell or an Admin-2 administrator. */
function epfLvSecond_(admin) { return epfLvMe_(admin.userId, admin.role).level === 2; }
/* '' or why this Admin-2 administrator may not confirm what the people named accepted. The Audit Cell checks all records. */
function epfLvOwnWork_(admin, acceptedBy) {
  if (admin.role === 'AUDITOR') return '';
  const same = (acceptedBy || []).filter(Boolean).find(function (id) { return epfLvKey_(id) === epfLvKey_(admin.userId) || epfAuditSamePerson_(id, admin.userId); });
  return !same ? '' : epfLvKey_(same) === epfLvKey_(admin.userId) ? 'You accepted this yourself, so another person has to confirm it: the Audit Cell or another Admin-2.' : epfLvSameText_(same);
}
function epfLvSameText_(other) { return 'Your sign-in and ' + other + ' have the same mobile number or email in Users & Access, so the portal takes both as one person. The second step needs another person, or a mobile number of its own for this sign-in.'; }

/*
 * Login page, before the code or password: which office sign-in is meant. Two sign-ins may have the same mobile
 * number; the door pressed (Administrator or Audit Cell) decides, and if that is not enough the person chooses.
 * The page then goes on with the User ID, so the code goes to the email of exactly that row.
 * Gives User IDs, levels and a covered email only.
 */
function epfOfficeWho(identifier, door) {
  try {
    const typed = String(identifier || '').trim(), audit = String(door || '').toUpperCase() === 'AUDIT';
    if (!typed) throw new Error('Enter your registered email, mobile number or User ID.');
    const all = epfOfficeMatches_(epfAdminRows_().records, typed), open = all.filter(epfOfficeAllowed_);
    const cell = open.filter(epfIsAuditorRecord_), office = open.filter(function (r) { return !epfIsAuditorRecord_(r); });
    const need = 'The Audit Cell needs a row of its own in Users & Access: its own User ID (for example AUDIT-1), its own Email ID, User Role “Auditor” and Login Status “Active”.';
    if (!open.length) throw new Error(all.length ? 'This sign-in is in Users & Access but not open: check its User Role, Login Status “Active”' + (audit ? '' : ' and Access Level “Admin”') + '.' : 'This email, mobile number or User ID is not in Users & Access.' + (audit ? ' ' + need : ''));
    if (audit && !cell.length) throw new Error('This is the administrator sign-in ' + office.map(epfOfficeRowId_).filter(function (id) { return id.indexOf('@') < 0; }).join(', ') + ', not the Audit Cell. ' + need);
    const pick = (audit || !office.length ? cell : office).filter(function (r, i, rows) { return rows.findIndex(function (x) { return epfOfficeRowId_(x) === epfOfficeRowId_(r); }) === i; });
    const out = pick.map(function (r) {
      const id = String(epfReadCell_(r, 'User ID') || '').trim(), mail = String(epfReadCell_(r, 'Email ID') || '').trim();
      if (!id && open.length > 1) throw new Error('One of the sign-ins with this number has no User ID in Users & Access. Type its email address instead, or give it a User ID.');
      const main = id && epfFindAdmin_(id); // what the code, the password and the session go by
      if (main && epfIsAuditorRecord_(main.record) !== epfIsAuditorRecord_(r)) throw new Error('Two rows in Users & Access have the User ID ' + id + '. Give each sign-in its own User ID, for example AUDIT-1 for the Audit Cell.');
      return { id: id, label: epfIsAuditorRecord_(r) ? 'Audit Cell' : epfLvMe_(id || mail, 'ADMIN').label, mail: mail.replace(/^(.)[^@]*(@.*)$/, '$1•••$2') };
    });
    return { success: true, choices: out };
  } catch (error) { return { success: false, message: error.message || 'The sign-in could not be checked.' }; }
}
function epfLvKey_(v) { return String(v == null ? '' : v).trim().toUpperCase(); }

// Shown at the top of every office page.
function epfMyLevel(token, portal) {
  try {
    const who = String(portal || '').toUpperCase() === 'RECOVERY' ? epfRequireRecoveryOfficer_(token) : epfAuditRun_(token, 'ANY', function (admin) { return admin; });
    const me = epfLvMe_(who.userId, who.role);
    const row = epfLvRow_(who.userId);
    const twin = me.role !== 'AUDITOR' ? null : epfAdminRows_().records.find(function (r) { return epfAdminAllowed_(r) && epfAuditSamePerson_(epfOfficeRowId_(r), me.userId); });
    return epfClientSafe_({ success: true, userId: me.userId, role: me.role, level: me.level, label: me.label, note: twin ? epfLvSameText_(epfOfficeRowId_(twin)) : '',
      name: String(row && (epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'User Name')) || '').trim() });
  } catch (error) { return { success: false, message: error.message || 'Your level could not be read.' }; }
}

/* Whose turn: to '1' (Admin-1), '2' (Admin-2) or 'M' (the member). doneBy = the people who did the first part
   and so may not do the second. mine = belongs to the person who looks. */
function epfLvTurn_(me, to, why, doneBy) {
  const first = (doneBy || []).filter(Boolean).map(epfLvKey_);
  const twin = to === '2' && first.find(function (id) { return id !== epfLvKey_(me.userId) && epfAuditSamePerson_(id, me.userId); });
  const own = to === '2' && (!!twin || first.indexOf(epfLvKey_(me.userId)) >= 0);
  // Work begun by Admin-2 is finished by anyone else, so it is Admin-1's turn as well.
  const swapped = to === '2' && first.some(function (id) { return epfLvMe_(id, 'ADMIN').level === 2; });
  const can = to !== 'M' && !own;
  const mine = can && (to === String(me.level) || (swapped && me.level === 1));
  return { to: to, can: can, mine: mine, label: to === 'M' ? 'the member' : swapped ? 'a second person' : 'Admin-' + to,
    why: twin && first.indexOf(epfLvKey_(me.userId)) < 0 ? epfLvSameText_(twin) : own ? 'You did the first part of this case, so another person must do this one.' : why };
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
/* What Admin-1 accepted and nobody confirmed yet (yellow flag): payments and member details. A record the Audit
   Cell asked about waits for the answer of the office. */
function epfLvToConfirm_(me) {
  const history = epfAuditHistory_(), index = epfFlagIndex_(), out = { payments: [], details: [], queries: [] };
  const put = function (list, c, by) {
    if (epfAuditStatusOf_(c.id, history, []).code === 'QUERY') out.queries.push(Object.assign(c, { turn: epfLvTurn_(me, '1', 'Admin-2 asked about this record. Open it and write the answer.') }));
    else list.push(Object.assign(c, { turn: epfLvTurn_(me, '2', 'Accepted by ' + (by[0] || 'the office') + '. Compare it and confirm.', me.role === 'ADMIN' && me.level === 2 ? by : []) }));
  };
  epfAuditRecords_({ userId: me.userId }, true).forEach(function (g) {
    if (epfAuditFlagOf_(index, g) !== 'ADMIN1') return;
    put(out.payments, { id: g.key, member: g.memberId, what: [epfAuditMoney_(g.amount), g.recordedAs].filter(Boolean).join(' · '), date: epfAuditFmt_(g.date), audit: 'list' }, epfAuditAcceptedBy_(g));
  });
  epfFlagAuditItems_().forEach(function (x) {
    if (x.state === 'ADMIN1') put(out.details, { id: x.key, member: x.memberId, name: x.name, what: EPF_FLAG_KINDS_[x.kind], date: epfAuditFmt_(x.at instanceof Date ? x.at : epfParseLoanDate_(x.at)), audit: 'det' }, [x.by]);
  });
  return out;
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
