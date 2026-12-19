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
  'epfRunPortalAction', 'epfGetMemberApprovedDetails', 'epfGetMemberPaymentDetails', 'epfSmartPaymentRecent',
  'epfSmartPaymentPreview', 'epfGetPostDisbursementDocumentInfo', 'epfGetMyPortfolio', 'epfGetMyPendingPortalActions',
  'epfGetMyLegacyLoanReviews', 'epfGetMyLegacyLoanRefreshNotice', 'epfGetMemberTallyHistory', 'epfGetMemberLoanReply',
  'epfGetMemberLoanPaymentOptions', 'epfGetMemberLoanHub', 'epfGetMemberLoanDuePreview', 'epfGetMemberDisplayName',
  'epfGetLoanPostDisbursementInfo', 'epfGetLoanPolicyPreview', 'epfGetLoanEligibilityPreview',
  'getLoanApplicationForm', 'getLoanSuretyDisplay', 'getMyLoanApplications', 'getMyLoans', 'getMyNominee',
  'getMyProfile', 'getMyShares', 'checkLoanConsentCompletion', 'getMyAccountSnapshot', 'epfGetFormDraftOwner'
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
