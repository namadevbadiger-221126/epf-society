/*
 * Administrator review of a member's payment in two rounds (owner, 22-12-2026):
 *   Round 1 – the administrator either accepts the payment (Payment
 *             Verification → Review and accept) or asks the member to edit
 *             it (this file). Nothing is posted; the member gets an email
 *             with the note and corrects the same payment.
 *   Round 2 – the member's corrected payment: only Accept or Reject.
 * After that, the Audit Cell can still check and correct what was accepted
 * (AuditReview.js); its decision is final.
 *
 * Payment Intimations columns (agreed with the member payment screens,
 * MemberPay.js epfMemberPaymentResend):
 *   Verification Status  CORRECTION_REQUESTED while the member is to edit it;
 *                        PENDING again when the member sends it back.
 *   Verification Remarks the note to the member.
 *   Review Round         1 = asked to edit once; 2 = corrected and sent back.
 *   Correction Requested By / At (this file), Resubmitted At and
 *   Correction History (member side).
 * Automatic acceptance after a bank match takes only PENDING rows of round
 * 1 or blank, so a corrected payment is always decided by an administrator.
 */

const EPF_PAY_ROUND_COLUMNS_ = ['Review Round', 'Correction Requested By', 'Correction Requested At', 'Resubmitted At', 'Correction History'];

function epfPaymentReviewRound_(record) {
  return Number(epfReadCell_(record, 'Review Round')) || 0;
}

// Round 1 only: ask the member to edit their payment (no posting, member emailed).
function epfAdminAskPaymentCorrection(token, intimationId, noteValue) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = String(intimationId || '').trim();
    const note = String(noteValue || '').trim();
    epfPnOne_(id);
    if (note.length < 10) throw new Error('Write what the member should correct (at least 10 characters), for example "Upload the receipt that shows the UTR number" or "Choose Loan EMI, not shares".');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, EPF_PAY_ROUND_COLUMNS_);
    const record = table.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === id; });
    if (!record) throw new Error('Payment ' + id + ' was not found.');
    const status = epfNormalize_(epfReadCell_(record, 'Verification Status'));
    if (status === 'correctionrequested') throw new Error('The member has already been asked to edit ' + id + '. Wait for the corrected payment.');
    if (['pending', 'pendingverification', 'submitted', 'underreview'].indexOf(status) < 0) throw new Error('Payment ' + id + ' is ' + epfReadCell_(record, 'Verification Status') + ', not waiting for review. Refresh the list.');
    if (epfPaymentReviewRound_(record) >= 2) throw new Error('This is the member\'s corrected payment (second review). Only Accept or Reject is possible now.');
    const memberId = String(epfReadCell_(record, 'Member ID') || '').trim();
    epfSetRecordFields_(table, record, { 'Verification Status': 'CORRECTION_REQUESTED', 'Verification Remarks': epfLimit_(note, 1000, 'Note'), 'Review Round': 1,
      'Correction Requested By': admin.userId, 'Correction Requested At': new Date() });
    epfSafeCall_(function () {
      epfAppendRecord_('Payment Reverification Log', { 'Log ID': epfNewId_('PRL'), 'Record ID': id, 'Record Source': 'INTIMATION', 'Member ID': memberId,
        'Payment Date': epfReadCell_(record, 'Payment Date'), 'Amount': epfReadCell_(record, 'Total Amount'), 'Reference': epfReadCell_(record, 'UPI Transaction ID / UTR'),
        'Original Status': 'PENDING', 'Reverification Decision': 'CORRECTION REQUESTED', 'Administrator Remarks': note, 'Reviewed By': admin.userId, 'Reviewed At': new Date() });
    }, null);
    let mail;
    try { mail = epfPaymentCorrectionEmail_(memberId, record, note); } catch (mailError) { mail = { sent: false, message: 'The email could not be sent (' + (mailError && mailError.message || mailError) + '); tell the member another way.' }; }
    return { success: true, message: 'The member was asked to edit payment ' + id + '. Nothing was posted. ' +
      (mail && mail.sent ? 'The email with your note waits in Emails to be sent; the member also sees it in the portal.' : mail.message) +
      ' When the member sends it back it comes here again for the second and last review: Accept or Reject.' };
  } catch (error) { return { success: false, message: error.message || 'The request to edit could not be saved.' }; }
}

function epfPaymentCorrectionEmail_(memberId, record, note) {
  const member = memberId ? epfGetMemberRecord_(memberId) : null;
  const email = member ? String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim() : '';
  if (!email || !/@/.test(email)) return { sent: false, message: 'The member has no email address on record, so no email was sent; tell the member another way.' };
  const name = String(epfReadCell_(member, 'Full Name') || '').trim();
  const id = String(epfReadCell_(record, 'Intimation ID') || '');
  const amount = Number(epfReadCell_(record, 'Total Amount')) || 0;
  const paid = epfReadCell_(record, 'Payment Date');
  const paidText = paid instanceof Date ? Utilities.formatDate(paid, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : String(paid || '');
  const link = epfPaymentLinkFor_(id, memberId, email);
  const subject = 'Please correct your payment ' + id + ' – ₹' + amount.toLocaleString('en-IN');
  const body = 'Dear ' + (name || 'Member') + ',\n\n' +
    'We have looked at the payment you registered in the Society portal:\n' +
    '  Payment: ' + id + '\n  Amount: ₹' + amount.toLocaleString('en-IN') + '\n  Paid on: ' + paidText + '\n  Reference: ' + String(epfReadCell_(record, 'UPI Transaction ID / UTR') || '–') + '\n\n' +
    'Before it can be accepted, please correct the following:\n  ' + note + '\n\n' +
    (link ? 'Open the private link below, press "Edit and send again", make the change and send it back. You can also log in: Upload a Payment shows it as "To correct".\n'
      : 'Open the portal → Upload a Payment. This payment shows there as "To correct". Make the change and send it back.\n') +
    'Please do not register the same money again as a new payment.\n\n' +
    'After you send it back, the Society checks it once more and either accepts or rejects it.\n' + epfPaymentLinkLines_(link).join('\n') + '\n\n' +
    'Regards,\n' + (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SOCIETY_NAME ? APP_CONFIG.SOCIETY_NAME : 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited');
  const sent = epfSendSocietyEmail_({ to: email, subject: subject, body: body, actionLink: link });
  if (sent && sent.suppressed) return { sent: false, message: 'Email switched off for this step.' };
  return { sent: true };
}
