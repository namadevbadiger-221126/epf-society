/**
 * Late penalty on a regular loan: the owner's rule (22-12-2026).
 *
 *  1. No interest on interest (unchanged: interest accrues on principal only).
 *  2. The late penalty is levied separately and kept on its own line
 *     (Outstanding Penalty), never added to principal or interest.
 *  3. It is never taken from a loan payment. It is paid only as a separate
 *     payment for the penalty alone (allocation mode PENALTY_ONLY, or an
 *     administrator split with nothing but penalty in it).
 *  4. Before the member is asked to pay it, the member is asked to submit a
 *     penalty-waiver request. Payment is asked for, and accepted, only after
 *     the Society has decided a request made after the penalty was assessed.
 *
 * The penalty itself stays OFF until the Society sets LATE_PENALTY_START_DATE
 * (MemberTransactions.js). What happens when a member never sends a waiver
 * request is not decided yet: such a penalty is simply never asked for.
 */

const EPF_PENALTY_OPEN_WAIVER_ = ['pending', 'approving', 'accountingreview'];
const EPF_PENALTY_DECIDED_WAIVER_ = ['approved', 'rejected', 'approvedpendingassessment'];

function epfPenaltyDay_(value) {
  if (!value) return null;
  const d = value instanceof Date ? new Date(value.getTime()) : epfParseLoanDate_(value);
  if (!d || isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Latest date a late penalty was assessed (Penalty Due) on the loan.
function epfPenaltyLastAssessed_(accountId) {
  let last = null;
  (epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true).records; }, []) || []).forEach(function (row) {
    if (String(epfReadCell_(row, 'Loan Account ID') || '').trim() !== accountId) return;
    if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'verified') return;
    if (!((Number(epfReadCell_(row, 'Penalty Due')) || 0) > 0.005)) return;
    const d = epfPenaltyDay_(epfReadCell_(row, 'Transaction Date'));
    if (d && (!last || d.getTime() > last.getTime())) last = d;
  });
  return last;
}

// Where the member stands with the late penalty of one loan.
//   NONE      no penalty
//   ASK       penalty pending; the member is asked to send a waiver request first
//   WAITING   a waiver request is with the Society
//   PAYABLE   the Society decided a request made after the last assessment:
//             the recorded penalty may now be paid, as a separate payment
//   DECIDED   decided, but nothing recorded yet to pay
function epfPenaltyWaiverState_(memberId, accountId, recordedPenalty, estimatedPenalty) {
  const recorded = Math.max(0, Math.round((Number(recordedPenalty) || 0) * 100) / 100);
  const estimated = Math.max(0, Math.round((Number(estimatedPenalty) || 0) * 100) / 100);
  const out = { state: 'NONE', recorded: recorded, estimated: estimated, payable: 0, requestId: '', decision: '', decidedOn: '', text: '' };
  if (recorded + estimated <= 0.5) return out;
  const rows = (epfSafeCall_(function () { return epfReadTable_('Loan Penalty Waiver Requests', false).records; }, []) || []).filter(function (row) {
    return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && String(epfReadCell_(row, 'Loan Account ID') || '').trim() === String(accountId || '').trim();
  });
  const open = rows.find(function (row) { return EPF_PENALTY_OPEN_WAIVER_.indexOf(epfNormalize_(epfReadCell_(row, 'Request Status'))) >= 0; });
  const rs = function (n) { return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
  if (open) {
    out.state = 'WAITING';
    out.requestId = String(epfReadCell_(open, 'Waiver Request ID') || '');
    out.text = 'Late penalty ' + rs(recorded + estimated) + ': your waiver request ' + out.requestId + ' is with the Society. Do not pay the penalty until the Society decides.';
    return out;
  }
  const lastAssessed = epfPenaltyLastAssessed_(String(accountId || '').trim());
  const decided = rows.filter(function (row) {
    if (EPF_PENALTY_DECIDED_WAIVER_.indexOf(epfNormalize_(epfReadCell_(row, 'Request Status'))) < 0) return false;
    const asked = epfPenaltyDay_(epfReadCell_(row, 'Requested At'));
    return asked && (!lastAssessed || asked.getTime() >= lastAssessed.getTime());
  }).sort(function (a, b) {
    return (epfPenaltyDay_(epfReadCell_(b, 'Decision Date')) || 0) - (epfPenaltyDay_(epfReadCell_(a, 'Decision Date')) || 0);
  });
  if (!decided.length) {
    out.state = 'ASK';
    out.text = 'Late penalty ' + rs(recorded + estimated) + ' is pending. Please first send a penalty-waiver request (My Permanent Accounts → loan due). You will be asked to pay only what the Society decides, as a separate payment; it is never taken from your EMI.';
    return out;
  }
  const d = decided[0];
  out.requestId = String(epfReadCell_(d, 'Waiver Request ID') || '');
  out.decision = String(epfReadCell_(d, 'Request Status') || '').toUpperCase();
  const on = epfPenaltyDay_(epfReadCell_(d, 'Decision Date'));
  out.decidedOn = on ? Utilities.formatDate(on, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : '';
  if (recorded <= 0.5) {
    out.state = 'DECIDED';
    out.text = 'The Society decided your waiver request ' + out.requestId + (out.decidedOn ? ' on ' + out.decidedOn : '') + '. No late penalty is to be paid now.';
    return out;
  }
  out.state = 'PAYABLE';
  out.payable = recorded;
  out.text = 'The Society decided your waiver request ' + out.requestId + (out.decidedOn ? ' on ' + out.decidedOn : '') + '. Late penalty to pay: ' + rs(recorded) + ', as a separate payment for the penalty only (not with your EMI).';
  return out;
}

// For a loan payment allocation: penalty may be paid only on its own and only
// once it is payable. Throws with the reason, else returns the state.
function epfPenaltyPaymentCheck_(memberId, accountId, recordedPenalty, penaltyPaid, interestPaid, principalPaid, isFestivalAdvance) {
  if (!(penaltyPaid > 0.005)) return null;
  if (isFestivalAdvance) return null; // Festival Advance keeps its own penalty rule
  if ((Number(interestPaid) || 0) > 0.005 || (Number(principalPaid) || 0) > 0.005)
    throw new Error('Late penalty is paid only as a separate payment for the penalty alone (owner\'s rule). Take interest and principal in this payment, and record the penalty as its own payment.');
  const st = epfPenaltyWaiverState_(memberId, accountId, recordedPenalty, 0);
  if (st.state === 'WAITING') throw new Error('The member\'s penalty-waiver request ' + st.requestId + ' is still open. Decide it first (Loan Penalty Waiver Requests); the penalty can be paid only after the Society\'s decision.');
  if (st.state !== 'PAYABLE') throw new Error('The member has not yet been asked through a penalty-waiver request, or the penalty was assessed after the last decided request. The member must send a waiver request and the Society must decide it before the penalty can be paid.');
  if (penaltyPaid > st.payable + 0.005) throw new Error('The penalty that may be paid now is ₹' + st.payable.toLocaleString('en-IN') + '.');
  return st;
}

// Penalty lines for a member-facing message, by state. Never part of an EMI amount.
function epfPenaltyStateLine_(st) {
  return st && st.state !== 'NONE' && st.text ? st.text : '';
}
