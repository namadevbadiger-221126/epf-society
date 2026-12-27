/*
 * Enquiry / Grievance: a member writes to the Society and reads the reply here,
 * and the office answers. The same answer box decides a request to withdraw a
 * nominee, which could be sent before but had no button for the office.
 * Same file in both apps. Requests stay in the sheet "Member requests".
 */
const EPF_ENQUIRY_SUBJECTS_ = ['Payment or receipt', 'Loan', 'Shares', 'Nominee or my details', 'Fixed deposit', 'Complaint', 'Other'];
const EPF_ENQUIRY_TYPES_ = { ENQUIRY: 'Message to the Society', NOMINEE_WITHDRAWAL: 'Withdrawal of nominee' };

function epfEnquiryDetails_(row) {
  try { return JSON.parse(epfReadCell_(row, 'Request Details') || '{}') || {}; } catch (ignore) { return {}; }
}

function epfEnquiryView_(row) {
  const type = String(epfReadCell_(row, 'Request Type') || '').trim().toUpperCase(), d = epfEnquiryDetails_(row);
  const status = String(epfReadCell_(row, 'Request Status') || '').trim().toUpperCase(), open = status === 'PENDING';
  return {
    id: String(epfReadCell_(row, 'Request ID') || ''), type: type, title: EPF_ENQUIRY_TYPES_[type] || type,
    subject: type === 'ENQUIRY' ? String(d.subject || '') : String(d.nomineeName || ''),
    message: String((type === 'ENQUIRY' ? d.message : d.reason) || ''),
    date: epfToClientValue_(epfReadCell_(row, 'Request Date')), open: open,
    status: open ? 'With the Society' : type === 'ENQUIRY' ? 'Answered' : status === 'APPROVED' ? 'Accepted' : 'Not accepted',
    reply: open ? '' : String(epfReadCell_(row, 'Remarks') || ''), answered: open ? '' : epfToClientValue_(epfReadCell_(row, 'Decision Date'))
  };
}

// Member: own messages and nominee withdrawals, newest first, with the reply.
function epfMemberEnquiries(token) {
  try {
    const member = epfRequireMember_(token);
    const rows = epfMemberRowsById_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, member.memberId).filter(function (r) {
      return EPF_ENQUIRY_TYPES_[String(epfReadCell_(r, 'Request Type') || '').trim().toUpperCase()];
    }).reverse().slice(0, 50);
    const flags = epfFlagIndex_();
    return epfClientSafe_({ success: true, subjects: EPF_ENQUIRY_SUBJECTS_, rows: rows.map(function (r) { const v = epfEnquiryView_(r); v.flag = flags.any(v.id); return v; }) });
  } catch (error) { return { success: false, message: error && error.message || 'Your messages could not be loaded.' }; }
}

function epfMemberSendEnquiry(token, input) {
  try {
    const member = epfRequireMember_(token), x = input || {};
    const subject = String(x.subject || '').trim(), message = epfLimit_(x.message, 1500, 'Your message');
    if (EPF_ENQUIRY_SUBJECTS_.indexOf(subject) < 0) throw new Error('Choose what your message is about.');
    if (message.length < 10) throw new Error('Write your message in at least 10 letters.');
    const waiting = epfMemberRowsById_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, member.memberId).filter(function (r) {
      return epfNormalize_(epfReadCell_(r, 'Request Type')) === 'enquiry' && epfNormalize_(epfReadCell_(r, 'Request Status')) === 'pending';
    });
    if (waiting.some(function (r) { const d = epfEnquiryDetails_(r); return d.subject === subject && d.message === message; })) throw new Error('This message is already with the Society. The reply will be shown here.');
    if (waiting.length >= 5) throw new Error('Five of your messages are waiting for a reply. Please wait for the Society’s answer before you send another.');
    const details = { subject: subject, message: message }, result = epfCreateMemberRequest_(member, 'ENQUIRY', details);
    if (result && result.success) result.message = 'Your message ' + result.recordId + ' has been sent to the Society. The reply comes to your registered email and is shown on this page.';
    return epfAdmin1AlertAfterSuccess_(result, { category: 'Message from a member', memberId: member.memberId, submitted: details, queue: 'Requests & Grievances' });
  } catch (error) { return { success: false, message: error && error.message || 'Your message could not be sent.' }; }
}

function epfEnquiryRow_(table, requestId) {
  const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Request ID') || '').trim() === String(requestId || '').trim(); });
  if (!row || !EPF_ENQUIRY_TYPES_[String(epfReadCell_(row, 'Request Type') || '').trim().toUpperCase()]) throw new Error('This request was not found. Open Requests & Grievances again.');
  if (epfNormalize_(epfReadCell_(row, 'Request Status')) !== 'pending') throw new Error('This request was already answered. Open Requests & Grievances again.');
  return row;
}

function epfEnquiryNominees_(memberId) {
  return epfMemberNomineeRows_(memberId, true).map(function (r) {
    const share = epfReadCell_(r, 'Nominee Share Percentage');
    return { row: Number(r._rowNumber), name: String(epfReadCell_(r, 'Nominee Name') || ''), relationship: String(epfReadCell_(r, 'Relationship') || ''), share: share === '' || share == null ? '' : Number(share) };
  });
}

// Office: what is asked, with the member's present nominees for a withdrawal.
function epfAdminMemberRequest(token, requestId) {
  try {
    epfRequireAdmin_(token);
    const row = epfEnquiryRow_(epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true), requestId), view = epfEnquiryView_(row), memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const member = epfGetMemberRecord_(memberId), nominees = view.type === 'NOMINEE_WITHDRAWAL' ? epfEnquiryNominees_(memberId) : [];
    const same = nominees.filter(function (n) { return epfNormalize_(n.name) === epfNormalize_(view.subject); });
    return epfClientSafe_({ success: true, request: view, memberId: memberId, memberName: String(member && epfReadCell_(member, 'Full Name') || ''), email: String(member && epfReadCell_(member, 'Email ID') || ''),
      nominees: nominees, chosen: same.length === 1 ? same[0].row : '' });
  } catch (error) { return { success: false, message: error && error.message || 'The request could not be opened.' }; }
}

// decision: ANSWER (a message), ACCEPT or REJECT (nominee withdrawal). nominee = { row, name } from epfAdminMemberRequest.
function epfAdminAnswerMemberRequest(token, requestId, decision, reply, nominee) {
  const lock = LockService.getScriptLock();
  try {
    const admin = epfRequireAdmin_(token), text = epfLimit_(reply, 1500, 'Reply');
    lock.waitLock(20000);
    epfCacheDirty_();
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request Status', 'Eligibility Status', 'Decision Date', 'Decision By', 'Remarks']);
    const row = epfEnquiryRow_(table, requestId), view = epfEnquiryView_(row), memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const enquiry = view.type === 'ENQUIRY';
    if ((enquiry ? ['ANSWER'] : ['ACCEPT', 'REJECT']).indexOf(decision) < 0) throw new Error('Choose how this request is decided.');
    if (decision !== 'ACCEPT' && text.length < 5) throw new Error(enquiry ? 'Write the reply to the member.' : 'Write the reason. The member reads it.');
    let result = '', outcome = '';
    if (decision === 'ACCEPT') {
      const rows = epfMemberNomineeRows_(memberId, true), pick = nominee || {};
      const target = rows.find(function (r) { return Number(r._rowNumber) === Number(pick.row) && String(epfReadCell_(r, 'Nominee Name') || '') === String(pick.name || ''); });
      if (!target) throw new Error('Choose the nominee to withdraw from the list.');
      if (rows.length < 2) throw new Error('This is the member’s only nominee. The member first adds the new nominee in Update My Details; then this request can be accepted. Or do not accept it and write this to the member.');
      const left = rows.filter(function (r) { return r !== target; }), shareOf = function (r) { return Number(epfReadCell_(r, 'Nominee Share Percentage')) || 0; };
      // The nominee is kept in the sheet as INACTIVE, never deleted.
      epfSetRecordFields_(epfEnsureColumns_(EPF_PORTAL_SHEETS.NOMINEES, ['Nominee Status', 'Nominee End Date', 'Remarks']), target,
        { 'Nominee Status': 'INACTIVE', 'Nominee End Date': new Date(), 'Remarks': [String(epfReadCell_(target, 'Remarks') || ''), 'Withdrawn at the member’s request ' + view.id].filter(Boolean).join(' | ') });
      const total = left.reduce(function (n, r) { return n + shareOf(r); }, 0);
      if (left.length === 1 && total && Math.abs(total - 100) > 0.01) epfSetRecordFields_(epfReadTable_(EPF_PORTAL_SHEETS.NOMINEES, true), left[0], { 'Nominee Share Percentage': 100 });
      outcome = epfReadCell_(target, 'Nominee Name') + ' is no longer your nominee. ' + (left.length === 1 ? epfReadCell_(left[0], 'Nominee Name') + ' is now your only nominee.' :
        total && Math.abs(total - 100) > 0.01 ? 'The shares of your other nominees now add up to ' + total + ' %. Please set them to 100 % in Nominee Details.' : 'Your other nominees stay as they are.');
    } else if (!enquiry) outcome = 'Your request to withdraw the nominee ' + view.subject + ' was not accepted. Your nominees stay as they are.';
    const answer = [outcome, text].filter(Boolean).join(' ');
    epfSetRecordFields_(table, row, { 'Request Status': enquiry ? 'ANSWERED' : decision === 'ACCEPT' ? 'APPROVED' : 'REJECTED', 'Eligibility Status': 'DECIDED', 'Decision Date': new Date(), 'Decision By': admin.userId, 'Remarks': answer });
    epfCacheDirty_();
    result = enquiry ? 'Reply recorded.' : decision === 'ACCEPT' ? 'Nominee withdrawn.' : 'Request not accepted.';
    const member = epfGetMemberRecord_(memberId), email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
    if (email.indexOf('@') < 1) return { success: true, message: result + ' The member has no registered email: the reply is shown in the portal only.' };
    try {
      epfSendSocietyEmail_({ to: email, subject: enquiry ? 'Reply to your message ' + view.id : 'Your request to withdraw a nominee ' + view.id,
        body: 'Dear ' + (epfReadCell_(member, 'Full Name') || 'Member') + ',\n\n' + (enquiry ? 'You wrote to the Society (' + view.subject + '):\n' + view.message + '\n\nReply of the Society:\n' : '') + answer + '\n\nYou can read this again in the portal under Enquiry / Grievance.' });
    } catch (mailError) { return { success: true, message: result + ' The email to the member could not be sent (' + (mailError && mailError.message || 'mail error') + '); the reply is shown in the portal.' }; }
    return { success: true, message: result + ' The member sees it in the portal; the email waits in Emails to be sent.' };
  } catch (error) { return { success: false, message: error && error.message || 'The answer could not be recorded.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}
