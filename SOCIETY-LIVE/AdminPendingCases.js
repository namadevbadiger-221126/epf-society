/*
 * Administrator Home, pending work (owner, 23-12-2026: folded, one line each, a radio button for each case).
 * The queues behind "Society actions awaiting attention", with the cases of each. The count on the
 * screen is the number of cases listed here, so the two can never differ. Read only.
 * Screen: AdminPendingUI.html. Same file in both apps.
 */
function epfAdminPendingQueues_(admin) {
  const me = epfLvMe_(admin.userId, admin.role); // whose turn each case is: AdminLevel.js
  const text = function (r, field) { const v = epfReadCell_(r, field); return v instanceof Date ? epfPendingDay_(v) : String(v == null ? '' : v).trim(); };
  const money = function (v) { const n = Number(v) || 0; return n ? '₹' + n.toLocaleString('en-IN') : ''; };
  const join = function (parts) { return parts.filter(Boolean).join(' · '); };
  const names = epfPendingNames_();
  const flags = epfSafeCall_(function () { return epfFlagIndex_(); }, null);
  // One case: id opens it on its own screen, name and member are shown first, then what it is and its date.
  const one = function (id, member, name, what, date, turn) {
    return { id: id, member: member, name: name || names[member] || '', what: what, date: date, level: turn || epfLvTurn_(me, '1', 'Check it, then accept or reject.'),
      flag: flags && id ? epfSafeCall_(function () { return flags.any(id); }, '') : '' };
  };
  const requests = epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, false).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Request Status')) === 'pending'; })
    .map(function (r) { return one(text(r, 'Request ID'), text(r, 'Member ID'), '', text(r, 'Request Type').replace(/_/g, ' ').toLowerCase().replace(/^./, function (c) { return c.toUpperCase(); }), text(r, 'Request Date')); });
  const stages = ['pendingreview', 'approvalinprogress', 'approvalemailpending', 'awaitingemailconfirmation', 'emailverificationrequested', 'emailverificationlinkpending', 'emailacceptedprovisionally', 'mobilequery', 'correctionrequested'];
  const intake = epfReadTable_('Member Detail Intake', false).records.filter(function (r) {
    const stage = String(epfReadCell_(r, 'Stage') || '');
    return stages.indexOf(epfNormalize_(stage)) >= 0 || intakeLegacySubmittedStage_(stage);
  }).map(function (r) {
    const details = epfSafeCall_(function () { return JSON.parse(String(epfReadCell_(r, 'Details') || '{}')); }, {});
    return one(text(r, 'Request'), text(r, 'Member ID'), String(details.name || ''), text(r, 'Stage'), text(r, 'Updated'), epfLvIntake_(me, text(r, 'Stage')));
  });
  const loanRows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records;
  const loans = function (test) {
    return loanRows.filter(function (r) { return test(epfLoanApplicationStatusCanonical_(epfReadCell_(r, 'Application Status')), r); }).map(function (r) {
      const status = epfLoanApplicationStatusCanonical_(epfReadCell_(r, 'Application Status')).replace(/_/g, ' ').toLowerCase();
      return one(text(r, 'Application ID'), text(r, 'Member ID'), '', join([text(r, 'Loan Type'), money(epfReadCell_(r, 'Requested Loan Amount')), status]), text(r, 'Application Date'), epfLvLoan_(me, r));
    });
  };
  const loanVerify = loans(function (s) { return ['PENDING_SOCIETY_SCRUTINY', 'INCOMPLETE_DETAILS'].indexOf(s) >= 0; });
  const loanProcess = loans(function (s, r) {
    return ['VERIFIED', 'PROCESSING', 'SANCTIONED_PENDING_PROCESSING_FEE', 'PROCESSING_FEE_RECEIVED', 'DISBURSEMENT_IN_PROGRESS'].indexOf(s) >= 0 ||
      (s === 'DISBURSED' && Number(epfReadCell_(r, 'Remaining Sanctioned Amount')) > 0);
  });
  const loanConsent = loans(function (s) { return ['PENDING_CONSENT', 'PENDING_THREE_PARTY_CONSENT'].indexOf(s) >= 0; });
  const loanRow = function (id) { return loanRows.find(function (r) { return text(r, 'Application ID') === id; }); };
  const easyRefunds = epfEzRefundsToPay_().map(function (r) {
    const app = loanRow(text(r, 'Application ID'));
    return one(text(r, 'Application ID'), text(r, 'Member ID'), '', join([money(epfReadCell_(r, 'Refund Amount')), text(r, 'Refund Status') === 'TO_PAY' ? 'pay to the member’s bank account' : 'stopped part-way, check it']), text(r, 'Refund Chosen At'),
      epfLvTurn_(me, '2', 'Pay it from PNB first, then record it. Not by the administrator who rejected the application.', [app ? text(app, 'Rejected By') : '']));
  });
  const second = epfLvSecondApprovals_(me), depositToday = epfEzdToday_();
  const depositLoans = epfEzdOpenLoans_().filter(function (r) { const terms = epfEzDepositTerms_(r); return terms && epfEzdDue_(terms, depositToday); }).map(function (r) {
    return one(text(r, 'Loan Account ID'), text(r, 'Member ID'), '', join([money(epfReadCell_(r, 'Outstanding Principal')), 'last day over: adjust with the deposit']), epfEzDepositTerms_(r).by,
      epfLvTurn_(me, '1', 'Prepare the adjustment with the deposit. A second person approves it.'));
  });
  const memberships = epfAdminPendingMembershipRows_().map(function (r) {
    return one(text(r, 'Application ID'), text(r, 'Member ID'), text(r, 'Applicant Name'), 'Membership application', text(r, 'Application Date'));
  });
  const payments = epfPaymentReviewRows_().filter(function (r) { return r['Verification Status'] === 'PENDING'; }).map(function (r) {
    return one(text(r, 'Intimation ID') || text(r, 'Request ID'), text(r, 'Member ID'), '', join([text(r, 'Payment Category'), money(epfReadCell_(r, 'Total Amount') || epfReadCell_(r, 'Payment Amount'))]), text(r, 'Payment Date'));
  });
  // Named and flagged like the other cases; request / notice cases bring their own turn.
  const named = function (c) { return Object.assign(one(c.id, c.member, '', c.what, c.date, c.turn), c.request ? { request: true } : {}); };
  const legacy = epfPendingLegacyCases_(names, ['SIGNED_PENDING_ADMIN_REVIEW', 'CORRECTION_REQUESTED', 'EMAIL_FAILED']).map(function (c) { return Object.assign(c, { level: epfLvTurn_(me, '1', 'Compare it with Tally, then accept or ask for a correction.') }); });
  return [
    { label: 'Changes waiting for the second approval', cases: second.map(named), action: 'admin-member-transactions', title: 'Member-wise Transactions' },
    { label: 'Loan notices to read and sign', cases: epfLvNotices_(me).map(named), action: 'admin-recovery-review', title: 'Recovery Review' },
    { label: 'Member requests and profile / nominee corrections', cases: requests, action: 'admin-requests', title: 'Requests & Grievances' },
    { label: 'New member / nominee intake reviews', cases: intake, action: 'intake-queue', title: 'Member details awaiting approval' },
    { label: 'Loan applications for verification', cases: loanVerify, action: 'admin-verify-loans', title: 'Verify Loan Applications' },
    { label: 'Loan sanction, processing and disbursement', cases: loanProcess, action: 'admin-process-loans', title: 'Process Loan Applications' },
    { label: 'Loan consent follow-up', cases: loanConsent, action: 'admin-process-loans', title: 'Process Loan Applications' },
    { label: 'Smart Loan: processing fee to give back', cases: easyRefunds, action: 'admin-easy-refunds', title: 'Smart Loan: Fee Refunds' },
    { label: 'Loan against deposit: last day over', cases: depositLoans, action: 'admin-deposit-loans', title: 'Smart Loan: Deposit Loans' },
    { label: 'Payment intimations', cases: payments, action: 'admin-payment-verification', title: 'Payment Verification' },
    { label: 'Membership / nominee review', cases: memberships, action: 'admin-member-application', title: 'Membership Applications' },
    { label: 'Historical Tally loan confirmations', cases: legacy, action: 'admin-legacy-loans', title: 'Complete Tally Loan Details' }
  ].filter(function (q) { return q.cases.length > 0; });
}

function epfPendingDay_(date) { return Utilities.formatDate(date, 'Asia/Kolkata', 'dd-MM-yyyy'); }

function epfPendingNames_() {
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Member ID') || '').trim();
    if (id && !names[id]) names[id] = String(epfReadCell_(r, 'Full Name') || epfReadCell_(r, 'Member Name') || '').trim();
  });
  return names;
}

// Historical loan confirmations already prepared, in the given case states.
function epfPendingLegacyCases_(names, states) {
  const says = { SIGNED_PENDING_ADMIN_REVIEW: 'Signed by the member, Society to accept', CORRECTION_REQUESTED: 'Member asked for a correction', EMAIL_FAILED: 'Email to the member failed', PENDING_MEMBER_REVIEW: 'Waiting for the member to confirm' };
  return epfReadTable_(EPF_LEGACY_LOAN_CASES_, false).records.map(function (r) {
    const status = String(epfReadCell_(r, 'Case Status') || '').trim().toUpperCase(), member = String(epfReadCell_(r, 'Member ID') || '').trim();
    return { id: String(epfReadCell_(r, 'Case ID') || '').trim(), member: member, name: String(epfReadCell_(r, 'Member Name') || '').trim() || names[member] || '', status: status,
      what: [String(epfReadCell_(r, 'Proposed Loan Account ID') || '').trim(), says[status] || status].filter(Boolean).join(' · '), date: '', flag: '' };
  }).filter(function (c) { return states.indexOf(c.status) >= 0; });
}

// The historical loan box: accounts still to be prepared, cases for the Society, cases waiting for the member.
function epfPendingLegacyGroups_(candidates) {
  const names = epfPendingNames_();
  return {
    prepare: (candidates || []).map(function (c) {
      const principal = Number(c.outstandingPrincipal) || 0;
      return { id: '', member: String(c.memberId || ''), name: String(c.memberName || '') || names[c.memberId] || '',
        what: [String(c.loanAccountId || ''), principal ? 'balance ₹' + principal.toLocaleString('en-IN') : '', c.mappedReference ? '' : 'Tally mapping to check'].filter(Boolean).join(' · '), date: '', flag: '' };
    }),
    society: epfPendingLegacyCases_(names, ['SIGNED_PENDING_ADMIN_REVIEW', 'CORRECTION_REQUESTED', 'EMAIL_FAILED']),
    member: epfPendingLegacyCases_(names, ['PENDING_MEMBER_REVIEW'])
  };
}
