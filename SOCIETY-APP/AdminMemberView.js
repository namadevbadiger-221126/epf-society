/*
 * View member portal (asked 19-12-2026): an administrator opens any member's
 * own portal screens, exactly as the member sees them, from the
 * administrator's login (no member password or code). It is a mirror of the
 * member's live record in the spreadsheet: every screen reads the latest
 * data when opened. It is VIEW ONLY: only the member-side read functions in
 * EPF_VIEW_AS_ALLOWED_ can run, so nothing can be submitted or changed.
 */
var EPF_VIEW_AS_ = null;                       // set only during one call below
const EPF_VIEW_AS_TOKEN_ = 'ADMIN-VIEW-AS-MEMBER';
const EPF_VIEW_AS_ALLOWED_ = [
  'epfMemberEnquiries', 'epfGetMyLoanPapers',
  'epfRunPortalAction', 'epfGetMemberApprovedDetails', 'epfGetMemberPaymentDetails', 'epfSmartPaymentRecent',
  'epfSmartPaymentPreview', 'epfGetPostDisbursementDocumentInfo', 'epfGetMyPortfolio', 'epfGetMyPendingPortalActions',
  'epfGetMyLegacyLoanReviews', 'epfGetMyLegacyLoanRefreshNotice', 'epfGetMemberTallyHistory', 'epfGetMemberLoanReply',
  'epfGetMemberLoanPaymentOptions', 'epfGetMemberLoanHub', 'epfGetMemberLoanDuePreview', 'epfGetMemberDisplayName',
  'epfGetLoanPostDisbursementInfo', 'epfGetLoanPolicyPreview', 'epfGetLoanEligibilityPreview',
  'getLoanApplicationForm', 'getLoanSuretyDisplay', 'getMyLoanApplications', 'getMyLoans', 'getMyNominee',
  'getMyProfile', 'getMyShares', 'checkLoanConsentCompletion', 'getMyAccountSnapshot', 'epfGetFormDraftOwner', 'epfGetMyAccountChanges',
  'epfGetMyBulkRepaymentQuote', 'epfGetMyInterestStatement', 'epfGetMemberPayScreen', 'epfGetMyPayTransactions', 'epfMemberPaymentForEdit',
  'epfGetMyMembershipState', 'epfGetMyJoiningForm', 'epfEasyLoanOpen', 'epfGetMyMoneyMove'
];

// Used by validateMemberSession: true only inside an administrator's view call.
function epfViewAsMemberId_(token) {
  return EPF_VIEW_AS_ && token === EPF_VIEW_AS_TOKEN_ ? EPF_VIEW_AS_.memberId : '';
}

function epfAdminViewAsMemberStart(adminToken, memberId) {
  try {
    const admin = epfRequireAdmin_(adminToken);
    const raw = String(memberId || '').trim();
    if (!raw) throw new Error('Choose a member.');
    const member = epfGetMemberRecord_(raw);
    if (!member) throw new Error('No member was found with Member ID ' + raw + '.');
    const id = String(epfReadCell_(member, 'Member ID') || raw).trim();
    try { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': admin.userId, 'Member ID': id, 'Action Performed': 'Viewed member portal (view only)', 'Module': 'View member portal', 'Record ID': id }); } catch (ignore) {}
    return { success: true, memberId: id, name: String(epfReadCell_(member, 'Full Name') || '').trim(), token: EPF_VIEW_AS_TOKEN_, allowed: EPF_VIEW_AS_ALLOWED_ };
  } catch (error) { return { success: false, message: error.message || 'The member portal could not be opened.' }; }
}

function epfAdminViewAsMemberCall(adminToken, memberId, functionName, args) {
  epfRequireAdmin_(adminToken);
  const name = String(functionName || '');
  if (EPF_VIEW_AS_ALLOWED_.indexOf(name) < 0) throw new Error('View only: the administrator cannot submit or change anything from the member\'s portal view.');
  const fn = globalThis[name];
  if (typeof fn !== 'function') throw new Error('This member screen is not available.');
  const member = epfGetMemberRecord_(String(memberId || '').trim());
  if (!member) throw new Error('The member was not found.');
  const list = Array.isArray(args) ? args.slice() : [];
  list[0] = EPF_VIEW_AS_TOKEN_;
  if (name === 'epfRunPortalAction') list[1] = 'MEMBER';
  EPF_VIEW_AS_ = { memberId: String(epfReadCell_(member, 'Member ID') || memberId).trim() };
  try { return fn.apply(null, list); }
  finally { EPF_VIEW_AS_ = null; }
}

/*
 * Run from the Apps Script editor (select epfCheckAdminAccess → Run) when an
 * administrator cannot sign in. It needs no portal login and changes nothing;
 * it writes to the Execution log, for each row of Users & Access, whether
 * the row counts as an active administrator and, if not, why.
 */
function epfCheckAdminAccess(emailOrMobile) {
  const table = epfAdminRows_();
  const lines = ['Users & Access columns: ' + table.headers.filter(Boolean).join(' | ')];
  table.records.forEach(function (row) {
    const reasons = [];
    const role = epfNormalize_(epfReadCell_(row, 'User Role'));
    const login = epfNormalize_(epfReadCell_(row, 'Login Status'));
    const session = epfNormalize_(epfReadCell_(row, 'Session Status'));
    const access = epfNormalize_(epfReadCell_(row, 'Access Level'));
    if (!(role.indexOf('admin') >= 0 || role === 'creator')) reasons.push('User Role is "' + epfReadCell_(row, 'User Role') + '" (needs ADMIN)');
    if (login !== 'active') reasons.push('Login Status is "' + epfReadCell_(row, 'Login Status') + '" (needs Active)');
    if (session && session !== 'active') reasons.push('Session Status is "' + epfReadCell_(row, 'Session Status') + '" (needs blank or Active)');
    if (access.indexOf('admin') < 0) reasons.push('Access Level is "' + epfReadCell_(row, 'Access Level') + '" (needs ... Admin)');
    const email = String(epfReadCell_(row, 'Email ID') || '').trim();
    const mobile = epfAdminMobileKey_(epfReadCell_(row, 'Mobile Number'));
    if (!email) reasons.push('no Email ID (Email OTP cannot be sent)');
    lines.push('Row ' + row._rowNumber + ' ' + (epfReadCell_(row, 'User ID') || '(no User ID)') + ': ' +
      (reasons.length ? 'NOT active: ' + reasons.join('; ') : 'active administrator') +
      ' · email ' + (email ? email.replace(/^(.).*(@.*)$/, '$1***$2') : 'missing') + ' · mobile ' + (mobile ? '******' + mobile.slice(-4) : 'missing'));
  });
  if (emailOrMobile) {
    let match = null, twice = '';
    try { match = epfFindAdmin_(emailOrMobile); } catch (error) { twice = error.message; }
    lines.push(twice ? 'Sign-in with "' + emailOrMobile + '": ' + twice : 'Sign-in with "' + emailOrMobile + '": ' + (match ? 'FOUND as ' + epfReadCell_(match.record, 'User ID') : 'NOT found as an active administrator'));
  }
  try { lines.push('Email quota left today: ' + MailApp.getRemainingDailyQuota()); } catch (ignore) {}
  Logger.log(lines.join('\n'));
  return lines.join('\n');
}
