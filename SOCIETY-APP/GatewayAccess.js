/* Society gateway: what the login page asks the server before sign-in.
   Nothing here signs anyone in. It only says which step comes next; names and
   application details are returned only after the emailed code is verified. */

const EPF_GATEWAY_CONTACT_ = 'Please contact the Society office. Your membership record needs attention before you can login.';

function epfGatewayCheckMobile(mobile) {
  const digits = intakeDigits_(mobile);
  if (!digits) return { status: 'invalid' };
  const matches = intakeMatches_(epfReadTable_('Members', true).records, 'CS' + digits);
  if (!matches.length) return { status: 'unknown' };
  if (matches.length > 1) return { status: 'contact', message: 'This mobile number is on more than one Society record. Please contact the Society office.' };
  let email = '';
  try {
    if (!epfMemberLoginContext_(digits).member) return { status: 'contact', message: EPF_GATEWAY_CONTACT_ };
    email = intakeRegisteredEmail_(matches[0]);
  } catch (error) {
    return { status: 'contact', message: EPF_GATEWAY_CONTACT_ };
  }
  if (email) return { status: 'ready' };
  // No email yet: a request may already be waiting with the Society.
  const started = intakeStart(digits);
  if (started && started.first) return { status: 'noemail', ask: epfPuEmailAsk_(matches[0]), password: true };
  return { status: 'waiting', password: true, message: started && started.message || EPF_GATEWAY_CONTACT_ };
}

// The accepted application awaiting admission that carries this mobile number. When the
// same person was referred twice: the one with payment details, else the latest.
function epfGatewayAcceptedApplication_(mobile) {
  const digits = intakeDigits_(mobile);
  if (!digits) return null;
  const found = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, true).records.filter(function (row) {
    return intakeDigits_(epfReadCell_(row, 'Mobile Number')) === digits &&
      ['referral', 'newmembership'].indexOf(epfNormalize_(epfReadCell_(row, 'Application Type'))) >= 0 &&
      epfNormalize_(epfReadCell_(row, 'Final Approval Status')) === 'acceptedpendingpayment';
  });
  if (!found.length) return null;
  const rank = function (row) { return epfReadCell_(row, 'Payment Intimation Status') ? 1 : 0; };
  found.sort(function (a, b) { return rank(b) - rank(a) || b._rowNumber - a._rowNumber; });
  const id = String(epfReadCell_(found[0], 'Application ID') || '').trim();
  const email = String(epfReadCell_(found[0], 'Email ID') || '').trim();
  return id && email ? { id: id, email: email, row: found[0] } : null;
}

// Always the same reply, so the page cannot be used to find out who has applied.
function epfGatewayStartNewMember(mobile) {
  try {
    const application = epfGatewayAcceptedApplication_(mobile);
    if (application) epfStartNewMemberPaymentAccess(application.id, application.email);
  } catch (ignore) {}
  return { success: true };
}

function epfGatewayVerifyNewMember(mobile, otp) {
  const application = epfGatewayAcceptedApplication_(mobile);
  if (!application) return { success: false, message: 'The code is incorrect or has expired. Please check it or ask for a new code.' };
  const response = epfVerifyNewMemberPaymentAccess(application.id, application.email, otp);
  if (response && response.success) response.referredBy = epfGatewayReferrerName_(application.row);
  return response;
}

function epfGatewayReferrerName_(application) {
  try {
    const id = String(epfReadCell_(application, 'Referral Member ID') || '').trim();
    if (!id) return '';
    const matches = epfReadTable_('Members', true).records.filter(function (row) {
      return String(epfReadCell_(row, 'Member ID') || '').trim().toLowerCase() === id.toLowerCase();
    });
    return matches.length === 1 ? String(epfReadCell_(matches[0], 'Full Name') || '').trim() : '';
  } catch (error) {
    return '';
  }
}
