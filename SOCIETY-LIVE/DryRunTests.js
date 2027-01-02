/*
 * Dry-run tests of the features that were never run in Apps Script
 * (21-12-2026). Each epfDryRun… function below can be run from the Apps
 * Script editor (choose it in the function list → Run) and writes its report
 * to the Execution log. NOTHING IS WRITTEN: the sandbox in DryRun.js copies
 * the sheets into memory, adds MADE-UP members, loans and bank lines (names
 * start with "DRYRUN", Member IDs CS90000000xx, which are not real mobile
 * numbers), runs the real portal functions on the copy and reports, step by
 * step, which rows and cells each step WOULD add or change, which emails it
 * WOULD send, and whether the result is what the feature promises (✓ / ✗).
 *
 *   epfDryRunAll()                 every scenario, made-up data only
 *   epfDryRunAllWithRealRows()     same, with the real rows copied too (slower)
 *   epfDryRun<Name>()              one scenario (list in EPF_DRY_SCENARIOS_)
 *
 * The step-by-step manual test list that goes with these is
 * SOCIETY-APP/TEST-PLAN.md.
 */

const EPF_DRY_MEMBER_A_ = 'CS9000000001';
const EPF_DRY_MEMBER_B_ = 'CS9000000002';
const EPF_DRY_MEMBER_C_ = 'CS9000000003';

const EPF_DRY_SCENARIOS_ = [
  { fn: 'epfDryRunSwitchAccount', title: 'Switch account: connected once with the other account’s own code, then opened directly; what ends a connection; decisions after a switch are marked', run: function (t) { epfDryScSwitchAccount_(t); } },
  { fn: 'epfDryRunTestMembers', title: 'Test members: made and removed in one press, the Society’s own books unchanged', run: function (t) { epfDryScTestMembers_(t); } },
  { fn: 'epfDryRunSharedNumbers', title: 'Two payments with one number: nothing decided on it, each gets its own, accepted ones checked with the bank', run: function (t) { epfDryScSharedNumbers_(t); } },
  { fn: 'epfDryRunBankProof', title: 'A payment is accepted only when it is in the bank statement; parts and duplicates; refused payments; member window', run: function (t) { epfDryScBankProof_(t); } },
  { fn: 'epfDryRunHeadMove', title: 'Any receipt or payment from one head to any other, there and back; what is not possible says why', run: function (t) { epfDryScHeadMove_(t); } },
  { fn: 'epfDryRunFirstPassword', title: 'First password (Member ID): works until an own password is set, then never again', run: function (t) { epfDryScFirstPassword_(t); } },
  { fn: 'epfDryRunCashBankQuickEntry', title: 'Cash & Bank: record bank lines with Quick entry (ledger, Tally-style loan + shares, two members, expense)', run: function (t) { epfDryScCashBankQuickEntry_(t); } },
  { fn: 'epfDryRunCashBankLinkDifference', title: 'Cash & Bank: "Already in the portal – link…" and record the difference (bank ₹14,525, portal ₹14,000)', run: function (t) { epfDryScLinkDifference_(t); } },
  { fn: 'epfDryRunCashBankRepeatUpload', title: 'Cash & Bank: the same bank line in two files is kept once by itself; recorded from both, the second recording goes in one press', run: function (t) { epfDryScRepeatUpload_(t); } },
  { fn: 'epfDryRunCashBankNotInBank', title: 'Cash & Bank: entry in the portal but not in the bank – listed, then removed', run: function (t) { epfDryScNotInBank_(t); } },
  { fn: 'epfDryRunShareFeeDue', title: 'Share fee due: shares paid without the fee, fee paid later, over-payment refused', run: function (t) { epfDryScShareFeeDue_(t); } },
  { fn: 'epfDryRunLoanPayoutIntoPlan', free: true, title: 'Loan paid from PNB joins the member’s open PLAN loan; older payouts listed and put on the loan', run: function (t) { epfDryScLoanPayoutIntoPlan_(t); } },
  { fn: 'epfDryRunMemberExpense', title: 'Society expense paid to a member by cheque: loan or expense is asked, never assumed; a payment recorded as a loan is changed to the expense, also with later EMIs', run: function (t) { epfDryScMemberExpense_(t); } },
  { fn: 'epfDryRunPartPaymentToEmi', title: 'Receipts recorded as part payment counted as EMI / advance EMI in date order (ticked ones only; a real part payment and an after-top-up one stay), two administrators, no email', run: function (t) { epfDryScPartToEmi_(t); } },
  { fn: 'epfDryRunInterestCarryForward', title: 'Receipt less than the interest: legacy interest first, then current interest; the unpaid interest is carried forward (no interest on it) and cleared by the next receipt before principal', run: function (t) { epfDryScInterestCarry_(t); } },
  { fn: 'epfDryRunLatePenaltyRule', title: 'Late penalty (owner, 22-12-2026): follows the total overdue, never taken from an EMI, waiver request first, then paid only as a separate penalty payment', run: function (t) { epfDryScLatePenalty_(t); } },
  { fn: 'epfDryRunOverdueByTotal', title: 'Overdue shown = total EMI due less total paid: EMI ₹12,000, ₹10,000 paid three times (each a part payment) → nothing overdue in Oct / Nov; the booking and penalty months are not changed', run: function (t) { epfDryScOverdueTotal_(t); } },
  { fn: 'epfDryRunPortalLoanEmi', title: 'Portal loan: EMI from a bank line, money short of an EMI as part payment in the same payment, older line refused (date order)', run: function (t) { epfDryScPortalLoanEmi_(t); } },
  { fn: 'epfDryRunTallyDownload', title: 'Tally Download: vouchers and CSV for the dates, mark as sent, second download leaves them out', run: function (t) { epfDryScTallyDownload_(t); } },
  { fn: 'epfDryRunDocumentPenalty', title: 'Late loan documents: ₹100 a day, waiver request first, then a separate payment', run: function (t) { epfDryScDocumentPenalty_(t); } },
  { fn: 'epfDryRunEmiDay', title: 'EMI date chosen by the member (1st, 5th, 10th, 15th, 20th): first EMI, schedule, overdue, late charge, reminder, recovery', run: function (t) { EPF_DRY_OUTBOX_ = true; try { epfDryScEmiDay_(t); } finally { EPF_DRY_OUTBOX_ = false; } } },
  { fn: 'epfDryRunLoanPapers', title: 'Papers after a loan is paid: made at the payout, given by the member, checked by the Loan Follow-up Officer, confirmed in one press; first EMI after the 25th', run: function (t) { EPF_DRY_OUTBOX_ = true; try { epfDryScLoanPapers_(t); } finally { EPF_DRY_OUTBOX_ = false; } } },
  { fn: 'epfDryRunLoanPayoutsOpen', title: 'Loans paid, not on the account: Suspense, sanctioned loan, counted twice, books only, stopped part-way; payout page with later entries and the bank line', run: function (t) { epfDryScLoanPayoutsOpen_(t); } },
  { fn: 'epfDryRunPaymentVouchers', title: 'Payment vouchers: prepared before the payout, bank challan and PPS form, approved by Admin-2, joined with the books by themselves', run: function (t) { epfDryScVouchers_(t); } },
  { fn: 'epfDryRunLoanOnRunningLoan', title: 'Pay out an approved loan to a member with a running loan; remove a duplicate application', run: function (t) { epfDryScLoanOnRunningLoan_(t); } },
  { fn: 'epfDryRunPlanTopUp', title: 'Loan payout joins PLAN: first loan opens the PLAN row, a later loan tops up the closed PLAN row', run: function (t) { epfDryScPlanTopUp_(t); } },
  { fn: 'epfDryRunPenaltyMove', title: 'Late penalty taken from a payment → moved to the loan EMI', run: function (t) { epfDryScPenaltyMove_(t); } },
  { fn: 'epfDryRunDuplicateReceipt', title: 'Office receipt duplicating a member payment → Remove this duplicate receipt (and a retry)', run: function (t) { epfDryScDuplicateReceipt_(t); } },
  { fn: 'epfDryRunBankOrder', title: 'PNB statement listed newest first: opening, closing and day order taken in the bank\'s own order', run: function (t) { epfDryScBankOrder_(t); } },
  { fn: 'epfDryRunMemberPayments', free: true, title: 'Member payments: wrong receipt refused, shares without the fee, part payment, other payer, accepted on the bank match', run: function (t) { epfDryScMemberPay_(t); } },
  { fn: 'epfDryRunLoanAndShares', title: 'Loan EMI and share contribution in one payment: sent, shown, corrected, accepted by the office and from the bank line, removed', run: function (t) { epfDryScLoanAndShares_(t); } },
  { fn: 'epfDryRunOnePaymentScreen', title: 'One payment screen: details typed without a receipt, dues on another day, internet banking receipt, receipt used for the late documents charge', run: function (t) { epfDryScOnePaymentScreen_(t); } },
  { fn: 'epfDryRunProvisionalPayments', title: 'Payment sent by a member: shown at once as received, subject to bank check; nothing in the books; final after the bank match, taken out when not in the bank or rejected', run: function (t) { epfDryScProvisional_(t); } },
  { fn: 'epfDryRunPaymentLink', title: 'Private link in the payment email: opens that payment only, edit and send again, report a problem, ends in time or when the email changes', run: function (t) { epfDryScPaymentLink_(t); } },
  { fn: 'epfDryRunLoanFeeLink', title: 'Processing fee page of the sanction letter: receipt read and checked, another amount or receiver refused, no cash, typed details', run: function (t) { epfDryScLoanFeeLink_(t); } },
  { fn: 'epfDryRunSplitLegacyInterest', title: 'Split a bank line by hand: loan principal + loan interest + legacy interest balance + a Society ledger', run: function (t) { epfDryScSplitLegacy_(t); } },
  { fn: 'epfDryRunSharesPartCash', title: 'Shares paid ₹100 through the bank and the rest in cash (one share record, bank and cash entries)', run: function (t) { epfDryScSharesCash_(t); } },
  { fn: 'epfDryRunShareDue', free: true, title: '₹100 received as share contribution with no due: rest taken in cash, or ₹400 + ₹25 made due and paid later; ₹25 taken as the fee of earlier shares; voids', run: function (t) { epfDryScShareDue_(t); } },
  { fn: 'epfDryRunPartPayment', free: true, title: 'Part payment kept until the rest is paid: ₹100 towards shares kept and the member told, rest ₹425 from the bank completes 5 shares; ₹25 membership fee kept, rest ₹75 in cash; remove gives the kept part back', run: function (t) { epfDryScPartPayment_(t); } },
  { fn: 'epfDryRunClosureLegacyInterest', title: 'Loan closure from a bank line with the legacy interest balance the member paid (recorded as in Payment Verification)', run: function (t) { epfDryScClosureLegacy_(t); } },
  { fn: 'epfDryRunPnbLegacyInterest', title: 'After the PNB reset: legacy interest balance from Tally put on the loans, catch-up for loans already re-recorded, loan closure in one Accept', run: function (t) { epfDryScPnbLegacyInterest_(t); } },
  { fn: 'epfDryRunPnbReset', title: 'PNB reset: clear every PNB entry from 01-10-2026 (two administrators), Tally history kept, months in order, loan payout put back', run: function (t) { epfDryScPnbReset_(t); } },
  { fn: 'epfDryRunAuditReallocation', title: 'Audit of accounted records: verify, query, reallocate shares → loan EMI and a wrong split (test run, two administrators, no email)', run: function (t) { epfDryScAuditRealloc_(t); } },
  { fn: 'epfDryRunBulkRepayment', title: 'Bulk repayment loan (no monthly EMI): set by an administrator, interest to the chosen payment date (legacy interest balance first), part payment from a bank line, closure', run: function (t) { epfDryScBulkRepayment_(t); } },
  { fn: 'epfDryRunPaymentAfterTopUp', title: 'Old payment dated before a loan top-up: refused, then recorded after the top-up as a principal reduction (bank date kept, interest meanwhile shown)', run: function (t) { epfDryScAfterTopUp_(t); } },
  { fn: 'epfDryRunPaymentReviewRounds', title: 'Payment Verification in two rounds: ask the member to edit (email, nothing posted), corrected payment only Accept or Reject; Audit Cell refused', run: function (t) { epfDryScPaymentReviewRounds_(t); } },
  { fn: 'epfDryRunRecoveryDigital', title: 'Loan recovery without paper: notice prepared, approved and signed with a code by another person, opened and answered through the link, employer before salary agreement', run: function (t) { epfDryScRecovery_(t); } },
  { fn: 'epfDryRunVoidLegacyInterest', free: true, title: 'Voiding a payment that paid legacy interest puts it back once; loans an earlier void left too high are listed (read only)', run: function (t) { epfDryScVoidLegacy_(t); } },
  { fn: 'epfDryRunInterestStatement', title: 'Interest on Loans: earned statement (any dates), working of each receipt, legacy interest balance of each loan (read only)', run: function (t) { epfDryScInterest_(t); } },
  { fn: 'epfDryRunTallyEarlierYears', title: 'Tally years 01-04-2020 to 31-03-2026: loaded only when every ledger agrees, shown to administrators only, balances unchanged', run: function (t) { epfDryScTallyEarlierYears_(t); } },
  { fn: 'epfDryRunSocietyHealth', title: 'Society Wealth Card: bank, cash, interest and share figures agree with Cash & Bank, Interest on Loans and Member Portfolio (read only)', run: function (t) { epfDryScHealth_(t); } },
  { fn: 'epfDryRunNewMember', title: 'New member joining: details, payment and nominee saved one by one, also unfinished; the office completes, reminds or opens the membership with nominee details later', run: function (t) { epfDryScNewMember_(t); } },
  { fn: 'epfDryRunProvisionalMember', title: 'New member in one form: remarks, provisional membership with password and shares, bank check, Administrator accepts, Audit Cell confirms, committee only outside Hubballi; member updates and payments sent as they are', run: function (t) { epfDryScProvisionalMember_(t); } },
  { fn: 'epfDryRunStatusFlags', title: 'Status flags on information given by members: red provisional, yellow administrator, green Audit Cell, blue corrected; Audit Cell confirms, corrects or asks', run: function (t) { epfDryScFlags_(t); } },
  { fn: 'epfDryRunRemoveFile', title: 'A wrong statement file is removed in one press with everything recorded from it; a cancelled record is no duplicate case', run: function (t) { epfDryScRemoveFile_(t); } },
  { fn: 'epfDryRunMoneyMove', title: 'Show Money Move: payments divided by category, share fee not paid pointed out only when it is really missing; a member sees only the own payments', run: function (t) { epfDryScMoneyMove_(t); } },
  { fn: 'epfDryRunShareCheck', title: 'Members’ shares: the PNB reset takes joining shares along, the bank line brings them back once; members with too many shares are listed and corrected after a second approval', run: function (t) { epfDryScShareCheck_(t); } },
  { fn: 'epfDryRunBankLinePieces', title: 'One bank payment, all its pieces: what is missing, too much, dated wrongly or without a member is found and put right; the Audit Cell moves any record at once', run: function (t) { epfDryScBankPieces_(t); } },
  { fn: 'epfDryRunMemberMove', title: 'Payment in the name of the wrong member: fee named again without any posting; loan, shares, deposit and payout moved, bank and cash, with later payments, and back', run: function (t) { epfDryScMemberMove_(t); } },
  { fn: 'epfDryRunAuditNames', title: 'Audit list: part payment named regular EMI (one, many), many confirmed in one press, corrections with later payments on open and closed loans', run: function (t) { epfDryScAuditNames_(t); } },
  { fn: 'epfDryRunAuditLevels', title: 'Audit Cell: the member the bank names, corrections that never stop, now and after side by side, levels Confirmed / Disputed / Final with the member’s code', run: function (t) { epfDryScAuditLevels_(t); } },
  { fn: 'epfDryRunAuditApproves', title: 'Audit Cell gives the second approval (prepared changes, special provision loans); a second administrator still can', run: function (t) { epfDryScAuditApproves_(t); } },
  { fn: 'epfDryRunAuditCorrectsAll', title: 'Audit Cell corrects email, mobile number, admission date, nominee shares and the Member ID (every record, Tally left as it is)', run: function (t) { epfDryScAuditAll_(t); } },
  { fn: 'epfDryRunMemberUpdates', title: 'Email, profile and nominee updates accepted provisionally: in use at once, final acceptance, not accepted = earlier values back; a new email needs the date of birth or Employee ID to match', run: function (t) { epfDryScMemberUpdates_(t); } },
  { fn: 'epfDryRunEasyLoan', title: 'Smart Loan: slip read, fee with the application, surety and nominee by email, submitted by code; second administrator pays out; fee after a smaller sanction or a rejection; loan against deposit, festival loan', run: function (t) { epfDryScEasyLoan_(t); } },
  { fn: 'epfDryRunLoanApplicationForm', title: 'Apply for New Loan: the eligibility, the amount check and the surety reach the browser (no dates inside the answers), and the application is submitted', run: function (t) { epfDryScLoanForm_(t); } },
  { fn: 'epfDryRunWaitingShares', title: 'Loan eligibility with share payments still waiting for the bank check: counted, named, sanctioned; paid out only when confirmed', run: function (t) { epfDryScWaitingShares_(t); } },
  { fn: 'epfDryRunLoanTracking', title: 'Track Loan Application: the answer reaches the browser at every stage; lost or old codes of the nominee and surety are sent again', run: function (t) { epfDryScLoanTracking_(t); } },
  { fn: 'epfDryRunLegacyRevisionDates', title: 'Historical loan revisions with a date that may be one day early: list to look at (read only)', run: function (t) { epfDryScLegacyRevisionDates_(t); } },
  { fn: 'epfDryRunMemberEnquiry', title: 'Enquiry / Grievance: a member writes and reads the reply; the office answers and decides a nominee withdrawal', run: function (t) { epfDryScMemberEnquiry_(t); } },
  { fn: 'epfDryRunStatementFirst', title: 'All open bank lines recorded in one press; the statement decides, member messages are only hints; purpose changed by Admin-2 only', run: function (t) { epfDryScStatementFirst_(t); } },
  { fn: 'epfDryRunMemberLinks', title: 'Private links to many members: one link each for everything pending, waiting by email and WhatsApp; sent one by one or through WhatsApp Business; the member’s page and payment', run: function (t) { epfDryScMemberLinks_(t); } },
  { fn: 'epfDryRunSentAgain', title: 'The same payment sent again: accepted with a star, counted once; the bank statement settles it', run: function (t) { epfDryScSentAgain_(t); } },
  { fn: 'epfDryRunEmailOutbox', title: 'Emails wait in Emails to be sent; sent, left unsent or put back only by an administrator; codes go at once', run: function (t) { epfDryScEmailOutbox_(t); } },
  { fn: 'epfDryRunAppFeedback', title: 'Feedback after Log out: not compulsory, by pressing only; the administrator sees the counts and marks it reviewed', run: function (t) { epfDryScAppFeedback_(t); } },
  { fn: 'epfDryRunTallySplit', title: 'Tally receipt divided wrongly between shares and loan: corrected on 01-10-2026 after a second administrator approves; portfolio, Wealth Card and Tally Download agree', run: function (t) { epfDryScTallySplit_(t); } },
  { fn: 'epfDryRunLoanToShares', title: 'Payment recorded on the loan although it was for shares and share fee: moved by one administrator, approved by another, also with later loan payments; put back; PNB reset', run: function (t) { epfDryScLoanToShares_(t); } },
  { fn: 'epfDryRunSharesToLoan', title: 'Payment recorded as shares although it was for the loan: moved after a second approval, also with later loan payments; put back; loan closed and opened again', run: function (t) { epfDryScSharesToLoan_(t); } },
  { fn: 'epfDryRunEmiRevision', title: 'Monthly EMI revised after a second approval, from a month or from the start; months follow it; a loan opened from Tally is counted once', run: function (t) { epfDryScEmiRevision_(t); } },
  { fn: 'epfDryRunLinkEqualLoans', title: 'Loans counted twice with exactly equal amounts linked together with one reason; any difference is left for a decision', run: function (t) { epfDryScLinkEqual_(t); } },
  { fn: 'epfDryRunAdminLevels', title: 'Level of the office sign-in and whose turn each waiting case is: Admin-1, Admin-2 / Audit Cell or the member (read only)', run: function (t) { epfDryScAdminLevels_(t); } },
  { fn: 'epfDryRunOfficeSignIn', title: 'Office sign-ins that share a mobile number: the code goes to the right person, the role gives the level, each level gets its own cases, Admin-2 and the Audit Cell confirm', run: function (t) { epfDryScOfficeSignIn_(t); } },
  { fn: 'epfDryRunPendingCases', title: 'Administrator Home, pending work: each count is the number of cases listed, with number, member and date; historical loans and mapping cases (read only)', run: function (t) { epfDryScPendingCases_(t); } },
  { fn: 'epfDryRunReadOnlyScreens', title: 'Review screens open and only read: Mismatch Review, Member Portfolio, register, Tally account preview, Cash & Bank', run: function (t) { epfDryScReadScreens_(t); } }
];

/* ---------- editor entry points ---------- */
function epfDryRunLoanPayoutsOpen() { return epfDryRunOne_('epfDryRunLoanPayoutsOpen'); }
function epfDryRunPaymentVouchers() { return epfDryRunOne_('epfDryRunPaymentVouchers'); }
function epfDryRunPnbReset() { return epfDryRunOne_('epfDryRunPnbReset'); }
function epfDryRunPnbLegacyInterest() { return epfDryRunOne_('epfDryRunPnbLegacyInterest'); }
function epfDryRunBankOrder() { return epfDryRunOne_('epfDryRunBankOrder'); }
function epfDryRunSharedNumbers() { return epfDryRunOne_('epfDryRunSharedNumbers'); }
function epfDryRunMemberPayments() { return epfDryRunOne_('epfDryRunMemberPayments'); }
function epfDryRunLoanAndShares() { return epfDryRunOne_('epfDryRunLoanAndShares'); }
function epfDryRunOnePaymentScreen() { return epfDryRunOne_('epfDryRunOnePaymentScreen'); }
function epfDryRunProvisionalPayments() { return epfDryRunOne_('epfDryRunProvisionalPayments'); }
function epfDryRunPaymentLink() { return epfDryRunOne_('epfDryRunPaymentLink'); }
function epfDryRunLoanFeeLink() { return epfDryRunOne_('epfDryRunLoanFeeLink'); }
function epfDryRunSplitLegacyInterest() { return epfDryRunOne_('epfDryRunSplitLegacyInterest'); }
function epfDryRunSharesPartCash() { return epfDryRunOne_('epfDryRunSharesPartCash'); }
function epfDryRunShareDue() { return epfDryRunOne_('epfDryRunShareDue'); }
function epfDryRunPartPayment() { return epfDryRunOne_('epfDryRunPartPayment'); }
function epfDryRunClosureLegacyInterest() { return epfDryRunOne_('epfDryRunClosureLegacyInterest'); }
function epfDryRunBulkRepayment() { return epfDryRunOne_('epfDryRunBulkRepayment'); }
function epfDryRunAuditReallocation() { return epfDryRunOne_('epfDryRunAuditReallocation'); }
function epfDryRunAll() { return epfDryRunScenarios_(EPF_DRY_SCENARIOS_, {}); }
function epfDryRunAllWithRealRows() { return epfDryRunScenarios_(EPF_DRY_SCENARIOS_, { realRows: true }); }
function epfDryRunCashBankQuickEntry() { return epfDryRunOne_('epfDryRunCashBankQuickEntry'); }
function epfDryRunCashBankLinkDifference() { return epfDryRunOne_('epfDryRunCashBankLinkDifference'); }
function epfDryRunCashBankRepeatUpload() { return epfDryRunOne_('epfDryRunCashBankRepeatUpload'); }
function epfDryRunCashBankNotInBank() { return epfDryRunOne_('epfDryRunCashBankNotInBank'); }
function epfDryRunShareFeeDue() { return epfDryRunOne_('epfDryRunShareFeeDue'); }
function epfDryRunPortalLoanEmi() { return epfDryRunOne_('epfDryRunPortalLoanEmi'); }
function epfDryRunTallyDownload() { return epfDryRunOne_('epfDryRunTallyDownload'); }
function epfDryRunPaymentAfterTopUp() { return epfDryRunOne_('epfDryRunPaymentAfterTopUp'); }
function epfDryRunDocumentPenalty() { return epfDryRunOne_('epfDryRunDocumentPenalty'); }
function epfDryRunEmiDay() { return epfDryRunOne_('epfDryRunEmiDay'); }
function epfDryRunLoanPapers() { return epfDryRunOne_('epfDryRunLoanPapers'); }
function epfDryRunLoanOnRunningLoan() { return epfDryRunOne_('epfDryRunLoanOnRunningLoan'); }
function epfDryRunPlanTopUp() { return epfDryRunOne_('epfDryRunPlanTopUp'); }
function epfDryRunPenaltyMove() { return epfDryRunOne_('epfDryRunPenaltyMove'); }
function epfDryRunDuplicateReceipt() { return epfDryRunOne_('epfDryRunDuplicateReceipt'); }
function epfDryRunTallyEarlierYears() { return epfDryRunOne_('epfDryRunTallyEarlierYears'); }
function epfDryRunProvisionalMember() { return epfDryRunOne_('epfDryRunProvisionalMember'); }
function epfDryRunNewMember() { return epfDryRunOne_('epfDryRunNewMember'); }
function epfDryRunMemberUpdates() { return epfDryRunOne_('epfDryRunMemberUpdates'); }
function epfDryRunStatusFlags() { return epfDryRunOne_('epfDryRunStatusFlags'); }
function epfDryRunLinkEqualLoans() { return epfDryRunOne_('epfDryRunLinkEqualLoans'); }
function epfDryRunReadOnlyScreens() { return epfDryRunOne_('epfDryRunReadOnlyScreens'); }
function epfDryRunPaymentReviewRounds() { return epfDryRunOne_('epfDryRunPaymentReviewRounds'); }

// Prints the made-up Tally XML of the Tally Download scenario between two
// marker lines, to save as a .xml file and import into a TEST company in Tally
// (never into the Society's real company). See TEST-PLAN.md, part C.
let EPF_DRY_SHOW_XML_ = false;
function epfDryRunTallyXml() {
  EPF_DRY_SHOW_XML_ = true;
  try { return epfDryRunOne_('epfDryRunTallyDownload'); } finally { EPF_DRY_SHOW_XML_ = false; }
}

function epfDryRunOne_(fn) {
  return epfDryRunScenarios_(EPF_DRY_SCENARIOS_.filter(function (s) { return s.fn === fn; }), {});
}

/* ---------- runner ---------- */
function epfDryRunScenarios_(list, opts) {
  const log = function (text) { Logger.log(text); };
  const started = Date.now();
  let passed = 0, failed = 0;
  const summary = [];
  log('DRY RUN – nothing is written to the real sheets, no email is sent. Data: ' + (opts.realRows ? 'real rows + made-up records' : 'made-up records only (real sheets give their columns)') + '.');
  list.forEach(function (sc, index) {
    const local = typeof EPF_DRY_LOCAL_ !== 'undefined' ? EPF_DRY_LOCAL_ : null;
    epfDryRunStart_({ realRows: !!opts.realRows, opener: local && local.opener });
    const t = new EpfDryTest_(log);
    t.detail = list.length > 1 ? 3 : 8; // shorter report when every scenario runs (the Execution log has a size limit)
    log('');
    log('════ ' + (index + 1) + '. ' + sc.title + '  [' + sc.fn + ']');
    // free: the scenario tests voiding itself, also of money that is on the statement (StatementFirst.js).
    try { if (sc.free) epfSfFree_(function () { sc.run(t); }); else sc.run(t); }
    catch (error) { t.fail('The scenario stopped: ' + epfDryErr_(error)); }
    finally {
      (EPF_DRY_RUN_ && EPF_DRY_RUN_.notes || []).filter(function (n, i, a) { return a.indexOf(n) === i; }).forEach(function (n) { log('  NOTE: ' + n); });
      epfDryRunEnd_();
    }
    passed += t.passed; failed += t.failed;
    summary.push((t.failed ? '✗ ' : '✓ ') + sc.fn + ': ' + t.passed + ' passed, ' + t.failed + ' failed');
  });
  log('');
  log('════ SUMMARY (' + Math.round((Date.now() - started) / 1000) + ' s)');
  summary.forEach(log);
  log(failed ? failed + ' check(s) FAILED – copy this log to Claude.' : 'All ' + passed + ' checks passed.');
  return { passed: passed, failed: failed };
}

function EpfDryTest_(log) { this.log = log; this.passed = 0; this.failed = 0; this.n = 0; this.token = null; }
EpfDryTest_.prototype.check = function (label, ok, detail) {
  if (ok) { this.passed++; this.log('    ✓ ' + label); }
  else { this.failed++; this.log('    ✗ ' + label + (detail ? ' – ' + detail : '')); }
  return !!ok;
};
EpfDryTest_.prototype.fail = function (label) { this.check(label, false); };
// Runs one step on the copy and reports what it would change.
EpfDryTest_.prototype.step = function (title, fn, quiet) {
  this.n++;
  this.log('  Step ' + this.n + ': ' + title);
  epfDrySnapshot_();
  epfCacheDirty_();
  let result = null, error = null;
  try { result = fn(); } catch (e) { error = e; }
  const changes = epfDryChanges_();
  if (error) this.log('    → refused / error: ' + epfDryErr_(error));
  else if (result && typeof result === 'object' && (result.message || result.success === false)) this.log('    → ' + (result.success === false ? 'NOT OK: ' : '') + String(result.message || '').slice(0, 400));
  if (quiet) {
    const counts = changes.map(function (c) { return c.sheet + ' +' + c.added.length + (c.changed.length ? ' ~' + c.changed.length : ''); });
    this.log('    (made-up records: ' + (counts.join(', ') || 'none') + ')');
  } else {
    this.log('    Would change:');
    epfDryChangesText_(changes, this.detail || 8).forEach(this.log);
  }
  return { result: result, error: error, changes: changes };
};
EpfDryTest_.prototype.ok = function (res, label) {
  return this.check(label || 'the step finished without an error', !res.error && !(res.result && res.result.success === false), res.error ? epfDryErr_(res.error) : res.result && res.result.message);
};
EpfDryTest_.prototype.refused = function (res, pattern, label) {
  const message = res.error ? epfDryErr_(res.error) : (res.result && res.result.success === false ? String(res.result.message || '') : '');
  this.check(label || 'the step was refused', !!message && (!pattern || pattern.test(message)), message ? 'message was: ' + message : 'it was NOT refused');
  this.check('a refused step changes nothing', !res.changes.some(function (c) { return c.added.length || c.changed.length || c.removed; }), epfDryChangesText_(res.changes, 3).join(' | '));
};
EpfDryTest_.prototype.added = function (res, sheet) {
  const c = res.changes.find(function (x) { return x.sheet === sheet; });
  return c ? c.added : [];
};
EpfDryTest_.prototype.changed = function (res, sheet, field) {
  const c = res.changes.find(function (x) { return x.sheet === sheet; });
  return c ? c.changed.filter(function (x) { return !field || x.field === field; }) : [];
};
// Journal lines added by a step, summed by account: { 'Bank': {dr, cr}, … }
EpfDryTest_.prototype.journal = function (res) {
  const out = {};
  this.added(res, EPF_PORTAL_SHEETS.JOURNAL).forEach(function (a) {
    const acc = String(a.fields['Account Name'] || '');
    const x = out[acc] = out[acc] || { dr: 0, cr: 0 };
    x.dr = epfCbRound_(x.dr + (Number(a.fields['Debit']) || 0)); x.cr = epfCbRound_(x.cr + (Number(a.fields['Credit']) || 0));
  });
  return out;
};
EpfDryTest_.prototype.balanced = function (res) {
  const j = this.journal(res);
  const dr = Object.keys(j).reduce(function (t, k) { return t + j[k].dr; }, 0), cr = Object.keys(j).reduce(function (t, k) { return t + j[k].cr; }, 0);
  return this.check('Journal debits equal credits (₹' + epfCbRound_(dr) + ')', Math.abs(dr - cr) < 0.01, 'Dr ' + dr + ' / Cr ' + cr);
};

function epfDryErr_(e) { return String(e && e.message || e); }
function epfDryDate_(y, m, d) { return new Date(y, m - 1, d); }
function epfDryIso_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'); }

/* ---------- made-up data ---------- */
function epfDryMember_(id, name, extra) {
  const digits = id.replace(/^CS/i, '');
  epfDrySeed_(EPF_PORTAL_SHEETS.MEMBERS, Object.assign({
    'Member ID': id, 'Full Name': name, 'Mobile Number': digits, 'Email ID': id.toLowerCase() + '@example.invalid',
    'Membership Status': 'Active', 'Member Status': 'Active', 'Date of Joining': epfDryDate_(2021, 4, 1),
    'SPAN Number': 'SPAN-' + digits, 'PLAN Number': 'PLAN-' + digits, 'FIXD Number': 'FIXD-' + digits, 'FLAN Number': 'FLAN-' + digits,
    'Opening Share Balance': 50, 'Opening Share Balance As Of Date': epfDryDate_(2026, 9, 30),
    'Bank Name': 'Made-up Bank', 'Bank Account Number': '00000' + digits, 'IFSC Code': 'MADE0000001', 'Basic Salary': 40000
  }, extra || {}));
}

function epfDryArchive_() { return epfFinanceGetOrCreateBankArchive_('DRYRUN-ADMIN').spreadsheet; }

let EPF_DRY_LINE_SEQ_ = 0;
function epfDryBankLine_(x) {
  const id = x.id || ('RCN-DRYRUN-' + (++EPF_DRY_LINE_SEQ_));
  epfDrySeed_('Reconciliation Queue', {
    'Reconciliation ID': id, 'Import Batch': x.batch || 'DRYRUN-BATCH-1', 'Source File': x.file || 'dryrun-statement-nov.xlsx', 'Worksheet': 'Sheet1',
    'Statement Row': x.line || EPF_DRY_LINE_SEQ_ + 1, 'Transaction Date': x.date, 'Bank Ledger Name': 'Punjab National Bank A/c',
    'Receipt / Payment': x.dir === 'DEBIT' ? 'Payment' : 'Receipt', 'Amount': x.amount, 'Reference': x.ref || '', 'Narration': x.narration || '',
    'Status': 'PENDING', 'Statement Balance': x.balance == null ? '' : x.balance, 'Statement Debit/Credit': x.dir === 'DEBIT' ? 'Debit' : 'Credit'
  }, epfDryArchive_());
  return id;
}

// The bank statement shows a waiting payment: its line, with the payment's own
// amount, date and reference (x changes them). A payment is accepted only then.
function epfDryBankFor_(id, x) {
  epfCacheDirty_();
  const pay = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID')) === String(id); });
  const app = pay ? null : epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === String(id); });
  const of = Object.assign(pay ? epfBpOf_(pay) : epfBpOfApplication_(app || {}), x || {});
  const line = epfDryBankLine_({ date: epfCbDate_(of.date), amount: Number(of.amount), ref: String(of.reference || ''), narration: 'UPI/CR/' + of.reference + '/DRYRUN/MADEUPBANK/madeup@ybl' });
  epfCacheDirty_(); epfDrySnapshot_();
  return line;
}

function epfDryBridge_(sheet, record) { epfDrySeed_(sheet, record, epfTallyBridgeSpreadsheet_()); }

// A Journal entry seeded as if an earlier routine had posted it.
function epfDryJournal_(id, x) {
  (x.lines || []).forEach(function (l, i) {
    epfDrySeed_(EPF_PORTAL_SHEETS.JOURNAL, { 'Journal Entry ID': id, 'Line Number': i + 1, 'Entry Date': x.date, 'Source Type': x.sourceType, 'Source ID': x.sourceId,
      'Member ID': x.memberId || '', 'Loan Account ID': x.loanAccountId || '', 'Loan Application ID': '', 'Account Name': l[0], 'Description': x.description || 'Made-up entry',
      'Debit': l[1] || 0, 'Credit': l[2] || 0, 'Payment Mode': x.mode || 'Bank transfer', 'Bank/UPI Reference': x.reference || '', 'Prepared By': 'DRYRUN-ADMIN', 'Posting Status': 'POSTED', 'Reversal Entry ID': '' });
  });
}

function epfDrySetup_(t, fn) {
  return t.step('Set up made-up records (members, loans, bank lines) in the copy', function () {
    t.token = epfDryAdminToken_();
    fn();
    epfCacheDirty_();
    return null;
  }, true);
}

function epfDryStatementLine_(book, id) { return (book.statement || []).find(function (s) { return s.id === id; }) || null; }

/* ---------- scenarios ---------- */

function epfDryScCashBankQuickEntry_(t) {
  let lInt, lAlpha, lTwo, lExp;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    // Alpha's loan is only in Tally (₹50,000 at 30-09-2026).
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': 'L DRYRUN ALPHA MADEUP', 'Group Name': 'Loans & Advances (Asset)', 'Member ID': EPF_DRY_MEMBER_A_, 'Opening Dr': 50000, 'Opening Cr': 0 });
    lInt = epfDryBankLine_({ date: epfDryDate_(2026, 11, 30), amount: 1250, ref: 'DRYINT1130', narration: 'BY INT CREDIT DRYRUN' });
    lAlpha = epfDryBankLine_({ date: epfDryDate_(2026, 11, 5), amount: 5525, ref: '690000000101', narration: 'UPI/CR/690000000101/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' });
    lTwo = epfDryBankLine_({ date: epfDryDate_(2026, 11, 6), amount: 1050, ref: '690000000102', narration: 'NEFT DRYRUN TWO MEMBERS' });
    lExp = epfDryBankLine_({ date: epfDryDate_(2026, 11, 7), amount: 2000, dir: 'DEBIT', ref: 'DRYCHQ0001', narration: 'TO CHQ 0001 DRYRUN STATIONERY' });
  });
  const book = t.step('Open Cash & Bank (Balances / PNB Statement)', function () { return epfAdminCashBankBook(t.token, '', ''); });
  t.ok(book, 'Cash & Bank opens');
  const st = book.result || {};
  t.check('the 4 made-up bank lines are listed as open', [lInt, lAlpha, lTwo, lExp].every(function (id) { const s = epfDryStatementLine_(st, id); return s && !s.decision; }));
  const alpha = epfDryStatementLine_(st, lAlpha) || {};
  t.check('the UPI line is suggested for DRYRUN ALPHA (from the mobile number)', JSON.stringify(alpha.suggest || alpha.suggestion || alpha.member || '').indexOf(EPF_DRY_MEMBER_A_) >= 0, JSON.stringify(alpha.suggest || alpha.suggestion || {}).slice(0, 300));
  t.check('opening books are not changed by opening the screen', !book.changes.some(function (c) { return c.sheet === EPF_PORTAL_SHEETS.JOURNAL && c.added.length; }));

  const items = [
    { bankRowId: lInt, lines: [{ type: 'LEDGER', ledger: 'Interest on Bank Deposits', amount: 1250 }] },
    { bankRowId: lAlpha, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'TALLY_LOAN', amount: 5000 }, { type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 525 }] },
    { bankRowId: lTwo, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 525 }, { type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'SHARES', amount: 525 }] },
    { bankRowId: lExp, lines: [{ type: 'LEDGER', ledger: 'Printing and Stationery', amount: 2000 }] }
  ];
  const rec = t.step('Quick entry: "Record ticked lines" for the 4 lines', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: items }); });
  t.ok(rec);
  const r = rec.result || {};
  t.check('all 4 lines recorded, none failed', (r.done || []).length === 4 && !(r.failed || []).length, JSON.stringify(r.failed || []));
  t.balanced(rec);
  const j = t.journal(rec);
  t.check('Bank: in ₹1,250 + ₹5,525 + ₹1,050, out ₹2,000', (j['Bank'] || {}).dr === 7825 && (j['Bank'] || {}).cr === 2000, JSON.stringify(j['Bank']));
  t.check('Loans Receivable credited ₹5,000 (Tally-style, into PLAN)', (j['Loans Receivable'] || {}).cr === 5000, JSON.stringify(j['Loans Receivable']));
  t.check('Share Capital ₹1,500 and Share Fee Income ₹75 (15 shares)', (j['Share Capital'] || {}).cr === 1500 && (j['Share Fee Income'] || {}).cr === 75, JSON.stringify([j['Share Capital'], j['Share Fee Income']]));
  t.check('3 share register rows (Alpha 5, Alpha 5, Beta 5)', t.added(rec, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length === 3);
  t.check('1 Loan Account Ledger row for PLAN-9000000001', t.added(rec, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER).some(function (a) { return a.fields['Loan Account ID'] === 'PLAN-9000000001' && Number(a.fields['Principal Repaid']) === 5000; }));
  t.check('the 4 bank lines are marked RECONCILED', t.changed(rec, 'Reconciliation Queue', 'Status').filter(function (c) { return c.to === 'RECONCILED'; }).length === 4);
  t.check('a log row per line in Cash Bank Review Log', t.added(rec, EPF_CB_LOG_SHEET_).length >= 4);

  const again = t.step('Press "Record ticked lines" again for the same lines', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: items }); });
  t.check('the second press records nothing (lines already reconciled)', (again.result && (again.result.failed || []).length === 4) && !t.added(again, EPF_PORTAL_SHEETS.JOURNAL).length, JSON.stringify(again.result && again.result.done));

  const wrong = t.step('Refused: lines that do not add up to the bank amount', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 8), amount: 999, ref: '690000000109', narration: 'UPI DRYRUN WRONG TOTAL' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: id, lines: [{ type: 'LEDGER', ledger: 'Other Incomes', amount: 900 }] }] });
  });
  t.check('the line is reported as not recorded, with the reason', wrong.result && (wrong.result.failed || []).length === 1 && /add up/i.test(wrong.result.failed[0].message), JSON.stringify(wrong.result && wrong.result.failed));
}

function epfDryScLinkDifference_(t) {
  let line;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    // A member payment of ₹14,000 already accepted in the portal (made-up).
    epfDryJournal_('JRN-DRYRUN-0001', { date: epfDryDate_(2026, 11, 3), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-DRYRUN-0001', memberId: EPF_DRY_MEMBER_A_, reference: '612345678901',
      lines: [['Bank', 14000, 0], ['Share Capital', 0, 13333.33], ['Share Fee Income', 0, 666.67]] });
    line = epfDryBankLine_({ date: epfDryDate_(2026, 11, 3), amount: 14525, ref: '612345678901', narration: 'UPI/CR/612345678901/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' });
  });
  const book = t.step('Open Cash & Bank', function () { return epfAdminCashBankBook(t.token, '', ''); });
  const s = epfDryStatementLine_(book.result || {}, line) || {};
  t.check('the ₹14,525 line offers RCP-DRYRUN-0001 to link', JSON.stringify(s.links || []).indexOf('JRN-DRYRUN-0001') >= 0, JSON.stringify(s.links || []).slice(0, 300));
  const req = { action: 'BANK_POST', kind: 'LINK_EXISTING', bankRowId: line, linkIds: ['JRN-DRYRUN-0001'], restLines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 525 }] };
  const noRest = t.step('Refused: link without saying what the ₹525 difference is', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'LINK_EXISTING', bankRowId: line, linkIds: ['JRN-DRYRUN-0001'] }); });
  t.refused(noRest, /difference of ₹525/);
  const pv = t.step('Preview link + difference (5 shares)', function () { return epfAdminCashBankAction(t.token, Object.assign({ preview: true }, req)); });
  t.ok(pv);
  t.check('preview changes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const go = t.step('Link and record the difference', function () { return epfAdminCashBankAction(t.token, req); });
  t.ok(go);
  const j = t.journal(go);
  t.check('only the difference is posted: Bank Dr ₹525', (j['Bank'] || {}).dr === 525, JSON.stringify(j));
  t.check('the ₹14,000 entry is not posted again', !t.added(go, EPF_PORTAL_SHEETS.JOURNAL).some(function (a) { return a.fields['Journal Entry ID'] === 'JRN-DRYRUN-0001'; }));
  t.check('bank line linked to both the old entry and the new one', t.changed(go, 'Reconciliation Queue', 'Matched Portal Intimation ID').some(function (c) { return /JRN-DRYRUN-0001/.test(String(c.to)) && String(c.to).split(',').length >= 2; }));
  const twice = t.step('Refused: link the same entry to another bank line', function () {
    const other = epfDryBankLine_({ date: epfDryDate_(2026, 11, 4), amount: 14000, ref: '612345678999', narration: 'UPI DRYRUN OTHER' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'LINK_EXISTING', bankRowId: other, linkIds: ['JRN-DRYRUN-0001'] });
  });
  t.refused(twice, /already linked/);
}

function epfDryScRepeatUpload_(t) {
  let first, copy, a, b;
  const state = function (id) { epfCacheDirty_(); const r = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false).records.find(function (x) { return String(epfReadCell_(x, 'Reconciliation ID')) === id; }); return String(epfReadCell_(r, 'Status')); };
  const line = function (day, amount, batch, x) { return epfDryBankLine_(Object.assign({ date: epfDryDate_(2026, 11, day), amount: amount, ref: '69000000030' + day, narration: 'BY INT DRYRUN FD INTEREST', balance: 500000 + amount, batch: batch, file: batch.toLowerCase() + '.xlsx', line: day }, x || {})); };
  epfDrySetup_(t, function () { first = line(10, 3000, 'DRYRUN-NOV'); copy = line(10, 3000, 'DRYRUN-NOVDEC'); });
  const book = t.step('Open Cash & Bank', function () { return epfAdminCashBankBook(t.token, '', ''); }); t.ok(book);
  t.check('one copy is set aside by itself, nothing to review', state(first) === 'PENDING' && state(copy) === 'DUPLICATE' && !book.result.repeats.length && book.result.statement.length === 1, state(first) + ' ' + state(copy));
  t.check('nothing posted to the Journal', !t.added(book, EPF_PORTAL_SHEETS.JOURNAL).length);
  epfDrySetup_(t, function () {
    a = line(12, 700, 'DRYRUN-NOV'); b = line(12, 700, 'DRYRUN-NOVDEC');
    [a, b].forEach(function (id) { epfDryJournal_('JRN-DRYRUN-R' + id, { date: epfDryDate_(2026, 11, 12), sourceType: 'CASHBANK_RECEIPT', sourceId: 'BANKROW-' + id, lines: [['Bank', 700, 0], ['Interest on Bank Deposits', 0, 700]] });
      const q = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false); epfFinanceSetBankReconciliationRecord_(q, q.records.find(function (x) { return String(epfReadCell_(x, 'Reconciliation ID')) === id; }), { 'Status': 'RECONCILED', 'Matched Portal Intimation ID': 'JRN-DRYRUN-R' + id }); });
  });
  t.check('recorded from both files: left for one press', epfAdminCashBankBook(t.token, '', '').repeats.length === 1);
  const go = t.step('Take out the second recording', function () { return epfAdminCashBankAction(t.token, { action: 'COPIES_OUT' }); }); t.ok(go); t.balanced(go);
  t.check('one of the two is reversed, the other stays', go.result.finished && go.result.undone === 1 && (t.journal(go)['Interest on Bank Deposits'] || {}).dr === 700 && [state(a), state(b)].sort().join() === 'DUPLICATE,RECONCILED', JSON.stringify(go.result) + state(a) + state(b));
}

// A wrong statement file is removed with everything recorded from it; what
// another file has too stays once, and the right file can be uploaded.
function epfDryScRemoveFile_(t) {
  const S = EPF_PORTAL_SHEETS, M = 'CS9000000001', G = 'DRYRUN-GOOD', W = 'DRYRUN-WRONG', id = {};
  const rowOf = function (x) { return epfFinanceBankQueueTables_('DRYRUN-ADMIN', false).records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID')) === x; }); };
  const state = function (k) { epfCacheDirty_(); return String(epfReadCell_(rowOf(id[k]), 'Status')); };
  const line = function (k, day, amount, batch, x) { id[k] = epfDryBankLine_(Object.assign({ date: epfDryDate_(2026, 11, day), amount: amount, ref: '6880000001' + (10 + day), narration: 'UPI/CR/6880000001' + (10 + day) + '/DRYRUN/MADEUPBANK/madeup@ybl', balance: 700000 + amount + day, batch: batch, file: batch.toLowerCase() + '.xlsx', line: day }, x || {})); };
  const log = function (batch, from, to, raw) { epfDrySeed_('Statement Upload Log', { 'Import Batch': batch, 'Source File': batch.toLowerCase() + '.xlsx', 'Bank Ledger Name': 'Punjab National Bank A/c', 'From Date': epfDryDate_(2026, from[0], from[1]), 'To Date': epfDryDate_(2026, to[0], to[1]), 'Uploaded At': new Date(), 'Uploaded By': 'DRYRUN-ADMIN', 'Staged Rows': 5, 'Duplicate Rows Skipped': raw ? 1 : 0, 'Raw Worksheet': raw || '' }, epfDryArchive_()); };
  let loan = '';
  epfDrySetup_(t, function () {
    epfDryMember_(M, 'DRYRUN ALPHA MADEUP', { 'Opening Share Balance': 10 });
    loan = epfDryPortalLoan_(M);
    line('interest', 5, 900, W); line('shares', 6, 525, W); line('emi', 7, 3000, W); line('emi2', 20, 3000, G);
    line('open', 8, 440, W); line('both', 9, 1250, W); line('bothCopy', 9, 1250, G); line('raw', 10, 333, W); line('member', 11, 1050, W);
    epfDrySeed_('Raw DRYRUN', { 'Date': epfDryDate_(2026, 11, 10), 'Deposit': '333.00', 'Balance': '7,00,343.00 Cr' }, epfDryArchive_());
    log(W, [10, 1], [11, 15]); log(G, [11, 9], [11, 25], 'Raw DRYRUN');
    epfDryJournal_('JRN-DRYRUN-OWN1', { date: epfDryDate_(2026, 11, 11), sourceType: 'NEW_MEMBERSHIP_PAYMENT', sourceId: 'MA-DRYRUN-9', lines: [['Bank', 1050, 0], ['Share Capital', 0, 1050]] });
  });
  const loanNow = function () { epfCacheDirty_(); return Number(epfReadCell_(epfReadTable_(S.LOANS, false).records.find(function (r) { return String(epfReadCell_(r, 'Loan Account ID')) === loan; }), 'Outstanding Principal')); };
  const shares = function () { epfCacheDirty_(); return epfShareBalance_(M).shares; }, start = [loanNow(), shares()];
  const post = function (k, lines) { const r = epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: id[k], lines: lines }] }); if ((r.done || []).length !== 1) throw new Error(k + ' ' + JSON.stringify(r)); };
  t.ok(t.step('The lines are recorded', function () {
    post('interest', [{ type: 'LEDGER', ledger: 'Interest on Bank Deposits', amount: 900 }]); post('shares', [{ type: 'MEMBER', memberId: M, purpose: 'SHARES', amount: 525 }]);
    post('emi', [{ type: 'MEMBER', memberId: M, purpose: 'LOAN', loanRef: loan, amount: 3000 }]); post('emi2', [{ type: 'MEMBER', memberId: M, purpose: 'LOAN', loanRef: loan, amount: 3000 }]);
    post('both', [{ type: 'LEDGER', ledger: 'Interest on Bank Deposits', amount: 1250 }]); return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'LINK_EXISTING', bankRowId: id.member, linkIds: ['JRN-DRYRUN-OWN1'] }); }));
  const mid = [loanNow(), shares()];
  const book = epfAdminCashBankBook(t.token, '', ''), f = (book.files || []).find(function (x) { return x.batch === W; });
  t.check('both files are listed with what they brought', book.files.length === 2 && f && f.lines === 7 && f.recorded === 5 && state('bothCopy') === 'DUPLICATE', JSON.stringify(book.files) + state('bothCopy'));
  let last = null, n = 0;
  const go = t.step('Remove this file', function () { do { last = epfAdminCashBankAction(t.token, { action: 'FILE_REMOVE', batch: W }); n++; } while (last.success && !last.finished && n < 9); return last; }); t.ok(go); t.balanced(go);
  t.check('nothing had to stay', last.finished && !last.kept.length && last.shared === 2, JSON.stringify(last));
  t.check('its lines no longer count, recorded or not', ['interest', 'shares', 'emi', 'open', 'both', 'member'].every(function (k) { return state(k) === 'RESET'; }));
  t.check('a line the other file has too stays, once, with its entry', state('bothCopy') === 'RECONCILED' && /^JRN/.test(String(epfReadCell_(rowOf(id.bothCopy), 'Matched Portal Intimation ID'))) && String(epfReadCell_(rowOf(id.raw), 'Import Batch')) === G && state('raw') === 'PENDING', state('bothCopy') + state('raw'));
  const j = t.journal(go);
  t.check('interest and shares are reversed; the shared line is not', (j['Interest on Bank Deposits'] || {}).dr === 900 && (j['Share Capital'] || {}).dr === 500, JSON.stringify(j));
  t.check('shares and loan are back; the EMI of the right file stays', shares() === start[1] && mid[1] === start[1] + 5 && loanNow() > mid[0] && loanNow() < start[0] + 0.01, JSON.stringify([start, mid, loanNow(), shares()]));
  t.check('what was not made from the file stays in the books', epfCbJournalEntries_().some(function (e) { return e.id === 'JRN-DRYRUN-OWN1'; }));
  t.check('no email, no row deleted', !(go.emails || []).length && !go.changes.some(function (c) { return c.removed; }));
  const months = epfPnbStatementMonths_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', false));
  t.check('its dates can be uploaded again', months.nextFrom === '2026-10-01' && !epfAdminCashBankBook(t.token, '', '').files.some(function (x) { return x.batch === W; }), JSON.stringify(months.nextFrom));
  t.check('pressing again changes nothing', epfAdminCashBankAction(t.token, { action: 'FILE_REMOVE', batch: W }).finished === true);

  /* the older duplicate list: a cancelled copy is no case */
  epfDrySetup_(t, function () {
    ['VOIDED', 'VERIFIED'].forEach(function (st, i) { epfDrySeed_(S.RECEIPTS, { 'Receipt Number': 'RCP-DRYRUN-D' + i, 'Transaction Date': epfDryDate_(2026, 11, 3), 'Member ID': M, 'Account Head': 'Share Fee', 'Particulars': 'Share fee (5%)', 'Amount': 25, 'Bank/UPI Reference': 'UDRYRUN1', 'Verification Status': st }); });
    epfFinanceEnsure_();
    const recs = epfReadTable_(S.RECEIPTS, false).records, at = function (n) { return recs.find(function (r) { return String(epfReadCell_(r, 'Receipt Number')) === n; })._rowNumber; };
    epfDrySeed_(EPF_FINANCE_SHEETS_.DUPLICATES, { 'Duplicate Alert ID': 'DUP-DRYRUN-1', 'Pair Key': 'x', 'Source A': S.RECEIPTS, 'Row A': at('RCP-DRYRUN-D0'), 'Record A': 'RCP-DRYRUN-D0', 'Source B': S.RECEIPTS, 'Row B': at('RCP-DRYRUN-D1'), 'Record B': 'RCP-DRYRUN-D1', 'Member ID': M, 'Amount': 25, 'Status': 'PENDING' });
  });
  const none = t.step('Duplicate review: one of the two is VOIDED', function () { return epfFinanceScanDuplicateAlerts(t.token); }); t.ok(none);
  const has = function (r, n) { return r.rows.some(function (x) { return x['Record A'] === n || x['Record B'] === n; }); };
  t.check('not listed, and not found again', !has(none.result, 'RCP-DRYRUN-D0') && none.result.settled >= 1, JSON.stringify(none.result).slice(0, 400));
  epfDrySetup_(t, function () { [2, 3].forEach(function (i) { epfDrySeed_(S.RECEIPTS, { 'Receipt Number': 'RCP-DRYRUN-D' + i, 'Transaction Date': epfDryDate_(2026, 11, 3), 'Member ID': M, 'Particulars': 'Share fee twice', 'Amount': 26, 'Bank/UPI Reference': 'UDRYRUN2', 'Verification Status': 'VERIFIED' }); }); });
  const two = epfFinanceScanDuplicateAlerts(t.token), pair = two.rows.find(function (x) { return x['Record A'] === 'RCP-DRYRUN-D2'; });
  t.check('two that both count are listed', !!pair, JSON.stringify(two).slice(0, 300));
  t.ok(t.step('Decided without a reason', function () { return epfFinanceResolveDuplicateAlert(t.token, pair['Duplicate Alert ID'], 'MARK_DUPLICATE', '', 'A'); }));
}

function epfDryScNotInBank_(t) {
  epfDrySetup_(t, function () {
    epfDryBankLine_({ date: epfDryDate_(2026, 11, 20), amount: 100, ref: 'DRYCHG', narration: 'DRYRUN SMS CHARGES', dir: 'DEBIT' });
  });
  const dep = t.step('Record cash deposited into PNB ₹3,000 on 12-11-2026 (not in the statement)', function () {
    return epfAdminCashBankAction(t.token, { action: 'CASH_DEPOSIT', date: '2026-11-12', amount: 3000, reference: 'DRYRUN-SLIP-1', direction: 'TO_BANK' });
  });
  t.ok(dep);
  t.balanced(dep);
  const jid = (t.added(dep, EPF_PORTAL_SHEETS.JOURNAL)[0] || { fields: {} }).fields['Journal Entry ID'];
  const book = t.step('Open Cash & Bank', function () { return epfAdminCashBankBook(t.token, '', ''); });
  const pnbRows = JSON.stringify(book.result && book.result.pnb || {});
  t.check('the deposit is shown as in the portal but not in the bank', new RegExp(jid + '[^}]*"inBank":false|"inBank":false[^}]*' + jid).test(pnbRows) || /notInBank/.test(pnbRows) && pnbRows.indexOf(jid) >= 0, pnbRows.slice(0, 300));
  const short = t.step('Refused: remove with a short reason', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: jid, reason: 'dup' }); });
  t.refused(short, /10 characters/);
  const rm = t.step('Remove – not received (reverse the deposit)', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: jid, reason: 'Deposit slip was cancelled, money never reached the bank (dry run).' }); });
  t.ok(rm);
  const j = t.journal(rm);
  t.check('a reversal is posted (Bank Cr ₹3,000, Cash Dr ₹3,000)', (j['Bank'] || {}).cr === 3000 && (j['Cash in Hand'] || {}).dr === 3000, JSON.stringify(j));
  t.check('the original entry is marked with the reversal ID', t.changed(rm, EPF_PORTAL_SHEETS.JOURNAL, 'Reversal Entry ID').length === 2);
  const again = t.step('Refused: remove the same entry again', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: jid, reason: 'Second click on the same button (dry run).' }); });
  t.refused(again, /not found|already/i);
}

function epfDryScShareFeeDue_(t) {
  let l1, l2, l3;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_C_, 'DRYRUN GAMMA MADEUP');
    l1 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 11), amount: 1000, ref: '690000000501', narration: 'UPI/CR/690000000501/DRYRUN GAMMA/MADEUPBANK/9000000003@ybl' });
    l2 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 25), amount: 60, ref: '690000000502', narration: 'UPI/CR/690000000502/DRYRUN GAMMA/MADEUPBANK/9000000003@ybl' });
    l3 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 26), amount: 50, ref: '690000000503', narration: 'UPI/CR/690000000503/DRYRUN GAMMA/MADEUPBANK/9000000003@ybl' });
  });
  const a = t.step('Record ₹1,000 as 10 shares WITHOUT the share fee', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l1, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_C_, purpose: 'SHARES_NOFEE', amount: 1000 }] }] }); });
  t.check('recorded', a.result && (a.result.done || []).length === 1, JSON.stringify(a.result));
  t.balanced(a);
  const ja = t.journal(a);
  t.check('Share Capital Cr ₹1,000, Share Fee Receivable Dr ₹50, Share Fee Income Cr ₹50', (ja['Share Capital'] || {}).cr === 1000 && (ja[EPF_SHARE_FEE_DUE_ACCOUNT_] || {}).dr === 50 && (ja['Share Fee Income'] || {}).cr === 50, JSON.stringify(ja));
  const dues = t.step('Balances → Share fees due from members', function () { return epfAdminShareFeeDues(t.token); });
  t.check('DRYRUN GAMMA owes ₹50', JSON.stringify(dues.result || {}).indexOf(EPF_DRY_MEMBER_C_) >= 0 && /"due":50\b/.test(JSON.stringify(dues.result || {})), JSON.stringify(dues.result || {}).slice(0, 300));
  const over = t.step('Refused: ₹60 as share fee due (more than the ₹50 due)', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l2, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_C_, purpose: 'SHARE_FEE_DUE', amount: 60 }] }] }); });
  t.check('refused with "more than that"', over.result && (over.result.failed || []).length === 1 && /more than/i.test(over.result.failed[0].message), JSON.stringify(over.result));
  const pay = t.step('Record ₹50 as share fee due received', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l3, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_C_, purpose: 'SHARE_FEE_DUE', amount: 50 }] }] }); });
  t.check('recorded', pay.result && (pay.result.done || []).length === 1, JSON.stringify(pay.result));
  const jp = t.journal(pay);
  t.check('Share Fee Receivable credited ₹50 (no new income)', (jp[EPF_SHARE_FEE_DUE_ACCOUNT_] || {}).cr === 50 && !jp['Share Fee Income'], JSON.stringify(jp));
  const after = t.step('Share fees due after payment', function () { return epfAdminShareFeeDues(t.token); });
  t.check('DRYRUN GAMMA no longer owes', !/"due":[1-9]/.test(JSON.stringify((after.result || {}))) , JSON.stringify(after.result || {}).slice(0, 300));
}

// A made-up portal loan on the member's PLAN account: ₹1,00,000 at 30-09-2026, 8 %, EMI ₹3,000.
function epfDryPortalLoan_(memberId, extra) {
  const digits = memberId.replace(/^CS/i, '');
  epfDrySeed_(EPF_PORTAL_SHEETS.LOANS, Object.assign({
    'Loan Account ID': 'PLAN-' + digits, 'Application ID': 'LA-DRYRUN-' + digits, 'Member ID': memberId, 'Loan Type': 'Regular Loan',
    'Loan Amount Sanctioned': 120000, 'Loan Amount Disbursed': 120000, 'Disbursement Spell': 1,
    'First Disbursement Date': epfDryDate_(2026, 3, 5), 'Last Disbursement Date': epfDryDate_(2026, 3, 5), 'Disbursement Date': epfDryDate_(2026, 3, 5),
    'Annual Interest Rate': 8, 'Repayment Period (Months)': 48, 'EMI Amount': 3000, 'Loan Status': 'Active',
    'Outstanding Principal': 100000, 'Outstanding Interest': 0, 'Outstanding Penalty': 0, 'Outstanding As Of Date': epfDryDate_(2026, 9, 30),
    'Opening Balance Date': epfDryDate_(2026, 10, 1), 'Opening Principal': 100000, 'First EMI Date': epfDryDate_(2026, 10, 10)
  }, extra || {}));
  return 'PLAN-' + digits;
}

function epfDryRunMemberExpense() { return epfDryRunOne_('epfDryRunMemberExpense'); }

function epfDryScMemberExpense_(t) {
  const B = EPF_DRY_MEMBER_B_, J = EPF_PORTAL_SHEETS.JOURNAL, LN = EPF_PORTAL_SHEETS.LOANS;
  let plan, l1, l2, l3, l4;
  const cheque = function (day, amount, ref, words) { return epfDryBankLine_({ date: epfDryDate_(2026, 11, day), amount: amount, dir: 'DEBIT', ref: ref, narration: 'DRYRUN BETA MADEUP' + (words || '') }); };
  const act = function (input) { return epfAdminCashBankAction(t.token, input); };
  const loan = function () { return epfGetMemberLoans_(B)[0]; };
  const num = function (f) { return Number(epfReadCell_(loan(), f)) || 0; };
  const line = function (id) { return (epfAdminCashBankBook(t.token, '', '').statement || []).find(function (x) { return x.id === id; }) || {}; };
  epfDrySetup_(t, function () {
    epfDryMember_(B, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(B);
    l1 = cheque(5, 4200, '700001'); l2 = cheque(6, 3100, '700002', ' MEETING EXP'); l3 = cheque(10, 2500, '700003'); l4 = cheque(20, 1800, '700004');
    // Recorded as an expense before the PNB reset, then reversed by it.
    const old = epfJournalPost_({ sourceType: 'CASHBANK_EXPENSE', sourceId: 'BANKROW-DRYOLDEXP', date: epfDryDate_(2026, 11, 20), description: 'Meeting Expenses', reference: '700004', preparedBy: 'DRYRUN-ADMIN',
      lines: [{ accountName: 'Meeting Expenses', debit: 1800, credit: 0 }, { accountName: 'Bank', debit: 0, credit: 1800 }] }, true);
    const jt = epfReadTable_(J, true);
    jt.records.filter(function (r) { return String(epfReadCell_(r, 'Journal Entry ID')) === old; }).forEach(function (r) { epfSetRecordFields_(jt, r, { 'Reversal Entry ID': 'JRN-DRYREV' }); });
  });
  const s1 = line(l1).suggestion || {}, s2 = line(l2).suggestion || {}, s4 = line(l4).suggestion || {};
  t.check('cheque to a member: the portal asks loan or expense', s1.kind === 'LOAN_PAID' && s1.choose === true && /loan, or a Society expense/.test(s1.text), JSON.stringify(s1).slice(0, 300));
  t.check('"MEETING" in the narration: Meeting Expenses proposed', s2.kind === 'EXPENSE' && s2.expenseHead === 'Meeting Expenses', JSON.stringify(s2).slice(0, 300));
  t.check('recorded as Meeting Expenses before the reset: proposed again', s4.kind === 'EXPENSE' && s4.expenseHead === 'Meeting Expenses' && /before/.test(s4.reason), JSON.stringify(s4).slice(0, 300));
  const bulk = t.step('Record ticked suggestions without choosing', function () { return act({ action: 'BANK_BULK', bankRowIds: [l1] }); });
  t.check('…refused, nothing posted as a loan', ((bulk.result || {}).failed || []).length === 1 && !t.added(bulk, J).length, JSON.stringify(bulk.result));
  const exp = t.step('Record it as Meeting Expenses paid to the member', function () { return act({ action: 'BANK_POST', kind: 'EXPENSE', bankRowId: l1, expenseHead: 'Meeting Expenses', paidTo: B }); });
  t.ok(exp); t.balanced(exp);
  t.check('…Dr Meeting Expenses, Cr Bank, the member named', t.added(exp, J).some(function (a) { return a.fields['Account Name'] === 'Meeting Expenses' && Number(a.fields['Debit']) === 4200 && /BETA MADEUP/.test(a.fields['Description']); }), JSON.stringify(t.added(exp, J)).slice(0, 400));
  t.check('…the loan is not touched', !t.changed(exp, LN).length && !t.added(exp, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).length);
  const quick = t.step('Quick entry: expense paid to the member', function () { return act({ action: 'BANK_BATCH', items: [{ bankRowId: l2, lines: [{ type: 'LEDGER', ledger: 'Meeting Expenses', paidTo: B, amount: 3100 }] }] }); });
  t.ok(quick); t.balanced(quick);

  // Recorded as a loan by mistake, nothing after it.
  const before = { p: num('Outstanding Principal'), i: num('Outstanding Interest'), d: String(epfReadCell_(loan(), 'Outstanding As Of Date')) };
  t.ok(t.step('A cheque recorded as a loan by mistake', function () { return act({ action: 'BANK_BULK', bankRowIds: [l3], loanConfirmed: true }); }));
  t.check('…the loan went up', num('Outstanding Principal') === before.p + 2500 && line(l3).loanLine === 'LOAN');
  const fix = { action: 'PAYOUT_TO_EXPENSE', bankRowId: l3, expenseHead: 'Meeting Expenses', paidTo: B, reason: 'Meeting expenses paid back by cheque (dry run).' };
  const pv = t.step('Preview the change', function () { return act(Object.assign({ preview: true }, fix)); });
  t.check('…preview writes nothing', pv.result && pv.result.preview && !pv.changes.some(function (c) { return c.added.length || c.changed.length; }), JSON.stringify(pv.result));
  t.refused(t.step('Refused without a reason', function () { return act(Object.assign({}, fix, { reason: 'x' })); }), /10 characters/);
  const done = t.step('Change it to Meeting Expenses', function () { return act(fix); });
  t.ok(done); t.balanced(done);
  t.check('…principal, interest and balance date as before', num('Outstanding Principal') === before.p && Math.abs(num('Outstanding Interest') - before.i) < 0.01 && String(epfReadCell_(loan(), 'Outstanding As Of Date')) === before.d, JSON.stringify([before, num('Outstanding Principal'), num('Outstanding Interest'), String(epfReadCell_(loan(), 'Outstanding As Of Date'))]));
  t.check('…the bank line is on the expense entry', line(l3).linked === done.result.journalId && !line(l3).loanLine, JSON.stringify(line(l3)).slice(0, 300));
  t.refused(t.step('Refused: change an expense line again', function () { return act(fix); }), /not a loan/);

  // By mistake a loan, with an EMI recorded after it.
  t.ok(t.step('Another cheque recorded as a loan', function () { return act({ action: 'BANK_BATCH', items: [{ bankRowId: l4, lines: [{ type: 'MEMBER', memberId: B, purpose: 'LOAN_PAID', amount: 1800 }] }] }); }));
  const emi = t.step('…and a payment after it', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 12, 10), amount: 3000, ref: '690000000811', narration: 'UPI/CR/690000000811/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    epfDrySnapshot_();
    return act({ action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: B, purpose: 'LOAN', amount: 3000, loanRef: plan }] });
  });
  t.ok(emi);
  const mid = { p: num('Outstanding Principal'), i: num('Outstanding Interest'), d: String(epfReadCell_(loan(), 'Outstanding As Of Date')) };
  const late = t.step('Change it although an EMI was recorded after it', function () { return act(Object.assign({}, fix, { bankRowId: l4 })); });
  t.ok(late); t.balanced(late);
  t.check('…only the principal goes down by ₹1,800; the interest is told, not changed', Math.abs(num('Outstanding Principal') - (mid.p - 1800)) < 0.01 && num('Outstanding Interest') === mid.i && String(epfReadCell_(loan(), 'Outstanding As Of Date')) === mid.d && /Interest of about ₹7\.89.*20 day/.test(late.result.message), late.result && late.result.message);
  t.check('…the later EMI\'s balance goes down too', t.changed(late, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'New Outstanding Principal').some(function (c) { return Math.abs(Number(c.from) - Number(c.to) - 1800) < 0.01; }));

  // The Journal rows were deleted from the sheet, the loan still carries it.
  const l5 = cheque(25, 900, '700005');
  t.ok(t.step('A third cheque recorded as a loan', function () { return act({ action: 'BANK_BULK', bankRowIds: [l5], loanConfirmed: true }); }));
  const gone = line(l5).linked, p5 = num('Outstanding Principal');
  t.step('Its two Journal lines are deleted from the sheet', function () {
    const jt = epfReadTable_(J, true);
    jt.records.filter(function (r) { return String(epfReadCell_(r, 'Journal Entry ID')) === gone; }).map(function (r) { return r._rowNumber; }).sort(function (a, b) { return b - a; }).forEach(function (n) { jt.sheet.deleteRow(n); });
    return { success: true };
  });
  t.check('…the bank line says its entry is missing', line(l5).loanLine === 'MISSING');
  const re = t.step('Record it as the expense', function () { return act(Object.assign({}, fix, { bankRowId: l5 })); });
  t.ok(re); t.balanced(re);
  t.check('…taken off the loan', Math.abs(num('Outstanding Principal') - (p5 - 900)) < 0.01);
}

function epfDryScLoanPayoutIntoPlan_(t) {
  let plan, lPay, oldJid;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    lPay = epfDryBankLine_({ date: epfDryDate_(2026, 10, 31), amount: 50000, dir: 'DEBIT', ref: 'DRYNEFT1', narration: 'NEFT/DR/DRYRUN BETA MADEUP/LOAN' });
    // A payout recorded the old way (Journal and loan ledger only), loan row untouched.
    oldJid = epfJournalPost_({ sourceType: 'CASHBANK_LOAN_PAID', sourceId: 'BANKROW-DRYOLD', date: epfDryDate_(2026, 10, 15), memberId: EPF_DRY_MEMBER_A_, loanAccountId: 'PLAN-9000000001',
      description: 'Loan paid from PNB', paymentMode: 'Bank transfer', reference: 'DRYOLD', preparedBy: 'DRYRUN-ADMIN',
      lines: [{ accountName: 'Loans Receivable', debit: 20000, credit: 0 }, { accountName: 'Bank', debit: 0, credit: 20000 }] }, true);
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryPortalLoan_(EPF_DRY_MEMBER_A_);
  });
  const go = t.step('Record a ₹50,000 loan paid on 31-10-2026 to a member with an open PLAN loan', function () {
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: lPay, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN_PAID', amount: 50000 }] }] });
  });
  t.ok(go);
  t.balanced(go);
  t.check('a Disbursement row on the PLAN loan in Loan Transactions', t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).some(function (a) { return a.fields['Loan Account ID'] === plan && /disburs/i.test(a.fields['Transaction Type']) && Number(a.fields['Principal Amount']) === 50000; }));
  t.check('PLAN principal 1,00,000 → 1,50,000, balance date moved to 31-10-2026', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.from) === 100000 && Number(c.to) === 150000; }) &&
    t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding As Of Date').some(function (c) { return new Date(c.to).getTime() === epfDryDate_(2026, 10, 31).getTime(); }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS)));
  t.check('October interest on the old principal added first (₹1,00,000 × 8 % × 31 days)', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Interest').some(function (c) { return Math.abs(Number(c.to) - 679.45) < 0.02; }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Interest')));
  const pay = t.step('A ₹3,000 payment on 30-11-2026: interest is on ₹1,50,000 from 31-10-2026', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 30), amount: 3000, ref: '690000000801', narration: 'UPI/CR/690000000801/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] });
  });
  t.ok(pay);
  const ptx = t.added(pay, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0];
  t.check('…interest ₹679.45 (October) + ₹986.30 (₹1,50,000 × 8 % × 30 days) = ₹1,665.75', ptx && Math.abs(Number(ptx.fields['Interest Amount']) - 1665.75) < 0.05, JSON.stringify(ptx && ptx.fields).slice(0, 300));
  const jid = (t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0] || { fields: {} }).fields['Receipt Number'];
  const rm = t.step('Refused: remove the payout while a later payment is on the loan', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: jid, reason: 'Dry run: wrong payout line.' }); });
  t.refused(rm, /recorded after this payout/);
  const list = t.step('List: loan payouts not on the member’s portal loan (recorded before this fix)', function () { return epfAdminLoanPayoutCheck(t.token); });
  t.ok(list);
  const item = ((list.result || {}).missing || []).find(function (x) { return x.journalId === oldJid; });
  t.check('…the old ₹20,000 payout of ALPHA is listed with what will change, the new one is not', !!item && /1,00,000 → ₹1,20,000/.test(item.text) && !((list.result || {}).missing || []).some(function (x) { return x.journalId === jid; }), JSON.stringify(list.result).slice(0, 500));
  const pv = t.step('Preview: put it on the loan', function () { return epfAdminCashBankAction(t.token, { action: 'PAYOUT_TO_LOAN', journalId: oldJid, preview: true }); });
  t.check('…preview changes nothing', pv.result && pv.result.preview && !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const put = t.step('Approve: put it on the loan', function () { return epfAdminCashBankAction(t.token, { action: 'PAYOUT_TO_LOAN', journalId: oldJid }); });
  t.ok(put);
  t.check('…ALPHA principal 1,00,000 → 1,20,000, no new Journal entry', t.changed(put, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.to) === 120000; }) && !t.added(put, EPF_PORTAL_SHEETS.JOURNAL).length);
  const again = t.step('List again', function () { return epfAdminLoanPayoutCheck(t.token); });
  t.check('…no longer listed', !((again.result || {}).missing || []).some(function (x) { return x.journalId === oldJid; }));
  const rmA = t.step('Remove the ALPHA payout (no later entries): the loan goes back', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: oldJid, reason: 'Dry run: payout entered by mistake.' }); });
  t.ok(rmA);
  t.check('…ALPHA principal back to 1,00,000 and the Disbursement row REVERSED', t.changed(rmA, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.to) === 100000; }) &&
    t.changed(rmA, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Verification Status').some(function (c) { return c.to === 'REVERSED'; }), JSON.stringify(t.changed(rmA, EPF_PORTAL_SHEETS.LOANS)));
}
function epfDryRunLoanPayoutIntoPlan() { return epfDryRunOne_('epfDryRunLoanPayoutIntoPlan'); }

function epfDryScPartToEmi_(t) {
  let plan, token2;
  const ltx = function (id, d, type, total, months, remarks) {
    epfAppendRecord_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, { 'Transaction ID': id, 'Loan Account ID': plan, 'Member ID': EPF_DRY_MEMBER_B_, 'Transaction Date': d,
      'Transaction Type': type, 'EMI Month': months ? Object.keys(months)[0] : '', 'EMI Months': months ? Object.keys(months).join(', ') : '', 'EMI Month Allocation Details': JSON.stringify(months || {}),
      'Principal Amount': total - 600, 'Interest Amount': 600, 'Penalty Amount': 0, 'Total Amount': total, 'Verification Status': 'VERIFIED', 'Remarks': remarks || 'Payment Intimation: PI-DRY-' + id });
  };
  epfDrySetup_(t, function () {
    token2 = epfDryAdminToken_('DRYRUN-ADMIN-2');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    ltx('LTX-DRYP1', epfDryDate_(2026, 10, 12), 'Part Payment', 3000);                       // meant as the October EMI
    ltx('LTX-DRYP2', epfDryDate_(2026, 11, 10), 'EMI Payment', 3000, { '2026-10': 3000 });   // counted for October
    ltx('LTX-DRYP3', epfDryDate_(2026, 11, 20), 'Part Payment', 4500);                       // ₹4,500: EMI + advance
    ltx('LTX-DRYP4', epfDryDate_(2026, 11, 25), 'Part Payment', 10000);                      // a real part payment
    ltx('LTX-DRYP5', epfDryDate_(2026, 11, 26), 'Part Payment', 2000, null, 'Paid 01-10-2026, before the loan top-up of 20-10-2026');
    ltx('LTX-DRYP6', epfDryDate_(2026, 11, 28), 'EMI Payment', 1000, { '2027-01': 1000 });            // short of a whole EMI
  });
  const view = t.step('Member-wise Transactions: the part payments with no EMI month are pointed out', function () { return epfAdminMemberTransactions(t.token, EPF_DRY_MEMBER_B_); });
  t.check('…LTX-DRYP1 and LTX-DRYP3 noted, the after-top-up one not', /LTX-DRYP1[^"]*part payment|Recorded as a part payment \(LTX-DRYP1/.test(JSON.stringify(view.result || {})) && /LTX-DRYP3/.test(JSON.stringify((view.result || {}).emi || view.result || {})) && !/Recorded as a part payment \(LTX-DRYP5/.test(JSON.stringify(view.result || {})), JSON.stringify(view.result || {}).slice(0, 300));
  const pv = t.step('Preview with every part payment ticked', function () { return epfAdminReorderEmiMonths(t.token, EPF_DRY_MEMBER_B_, plan, '', '', false, '', 'ALL'); });
  t.ok(pv);
  const row = function (r, id) { return ((r.result || {}).rows || []).find(function (x) { return x.id === id; }) || {}; };
  t.check('…12-10 part payment → EMI Payment for Oct 2026', row(pv, 'LTX-DRYP1').newType === 'EMI Payment' && /^Oct-2026/.test(row(pv, 'LTX-DRYP1').after), JSON.stringify(row(pv, 'LTX-DRYP1')));
  t.check('…10-11 EMI now counts for Nov 2026 (date order)', /^Nov-2026/.test(row(pv, 'LTX-DRYP2').after) && row(pv, 'LTX-DRYP2').changed);
  t.check('…the ₹1,000 EMI receipt (less than a whole EMI) becomes a part payment with no month', row(pv, 'LTX-DRYP6').newType === 'Part Payment' && /no EMI month/.test(row(pv, 'LTX-DRYP6').after), JSON.stringify(row(pv, 'LTX-DRYP6')));
  t.check('…the after-top-up part payment is kept with its reason', ((pv.result || {}).kept || []).some(function (k) { return k.id === 'LTX-DRYP5' && /top-up/.test(k.keep); }));
  t.check('…preview changes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const pv2 = t.step('Untick the ₹10,000 real part payment', function () { return epfAdminReorderEmiMonths(t.token, EPF_DRY_MEMBER_B_, plan, '', '', false, '', ['LTX-DRYP1', 'LTX-DRYP3']); });
  t.check('…20-11 ₹4,500 → Advance EMI Payment for Dec 2026 only; the ₹1,500 more stays a part payment (owner\'s rule)', row(pv2, 'LTX-DRYP3').newType === 'Advance EMI Payment' && row(pv2, 'LTX-DRYP3').after === 'Dec-2026 ₹3,000', JSON.stringify(row(pv2, 'LTX-DRYP3')));
  t.check('…₹10,000 stays a part payment', ((pv2.result || {}).kept || []).some(function (k) { return k.id === 'LTX-DRYP4' && !k.keep; }) && !row(pv2, 'LTX-DRYP4').id);
  const prep = t.step('Prepare it for approval', function () {
    return epfAdminPrepareCleanup(t.token, { action: 'REORDER_EMI', memberId: EPF_DRY_MEMBER_B_, loan: plan, start: (pv2.result || {}).start, convert: ['LTX-DRYP1', 'LTX-DRYP3'], reason: 'Dry run: receipts were EMIs, recorded as part payments.' });
  });
  t.ok(prep);
  t.check('…nothing changed in Loan Transactions yet', !t.changed(prep, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).length);
  t.check('…the request says what will change and what stays', /part payment → EMI Payment/.test((prep.result || {}).text) && /Kept as part payment: LTX-DRYP4/.test((prep.result || {}).text), (prep.result || {}).text);
  const reqId = (prep.result || {}).requestId;
  t.refused(t.step('Refused: the same administrator approves it', function () { return epfAdminDecideCleanup(t.token, reqId, 'APPROVE', 'Looks right'); }), /different administrator/);
  const go = t.step('A second administrator approves it', function () { return epfAdminDecideCleanup(token2, reqId, 'APPROVE', 'Checked the preview'); });
  t.ok(go);
  const types = t.changed(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Transaction Type');
  t.check('…types changed: Part Payment → EMI Payment and Advance EMI Payment, the ₹1,000 EMI → Part Payment (3 rows, not the ₹10,000)', types.length === 3 && types.some(function (c) { return c.from === 'EMI Payment' && c.to === 'Part Payment'; }) && types.some(function (c) { return c.to === 'EMI Payment'; }) && types.some(function (c) { return c.to === 'Advance EMI Payment'; }), JSON.stringify(types));
  t.check('…no money moved: no Journal, Loans row and amounts unchanged', !t.added(go, EPF_PORTAL_SHEETS.JOURNAL).length && !t.changed(go, EPF_PORTAL_SHEETS.LOANS).length &&
    !t.changed(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Total Amount').length && !t.changed(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Interest Amount').length && !t.changed(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Principal Amount').length);
  t.check('…each change written to Verified EMI Allocation Audit', t.added(go, 'Verified EMI Allocation Audit').length === 4, String(t.added(go, 'Verified EMI Allocation Audit').length));
  t.check('…no email to the member', !(EPF_DRY_RUN_.emails || []).length);
  const due = t.step('Due panel on 21-12-2026: Oct, Nov, Dec paid', function () {
    const r = epfGetMemberLoans_(EPF_DRY_MEMBER_B_)[0];
    return (epfLoanDueSnapshot_(EPF_DRY_MEMBER_B_, r, epfDryDate_(2026, 12, 21)).emiPenaltyMonths || []).map(function (m) { return m.monthKey + ':' + m.unpaidAmount; });
  });
  t.check('…nothing overdue for Oct–Dec 2026', !(due.result || []).some(function (x) { return /^2026-1[0-2]:[1-9]/.test(x); }), JSON.stringify(due.result));
}
function epfDryRunPartPaymentToEmi() { return epfDryRunOne_('epfDryRunPartPaymentToEmi'); }

function epfDryScInterestCarry_(t) {
  let plan, l1, l2;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    // ₹1,82,500 at 8 % = ₹1,200 interest in 30 days; ₹2,800 legacy interest balance at 30-09-2026.
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_, { 'Outstanding Principal': 182500, 'Opening Principal': 182500, 'Outstanding Interest': 2800, 'EMI Amount': 5000 });
    l1 = epfDryBankLine_({ date: epfDryDate_(2026, 10, 30), amount: 3000, ref: '690000000901', narration: 'UPI/CR/690000000901/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    l2 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 29), amount: 5000, ref: '690000000902', narration: 'UPI/CR/690000000902/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
  });
  const pay = function (title, line, amt) {
    return t.step(title, function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: amt, loanRef: plan }] }); });
  };
  const near = function (a, b) { return Math.abs(Number(a) - b) < 0.02; };
  // The same interest beside the payment (Pay now and Upload a Payment).
  const beside = function (date) { return epfPayOptions_(EPF_DRY_MEMBER_B_, date).loans[0]; };
  const b1 = beside('2026-10-30'), p1 = b1.interestParts || {};
  t.check('payment screen on 30-10-2026: legacy ₹2,800 and ₹1,200 for 30 days, together the interest in the balance', near(p1.legacy, 2800) && near(p1.carried, 0) && near(p1.fresh, 1200) && p1.days === 30 && p1.from === '01-10-2026' && near(p1.legacy + p1.carried + p1.fresh, b1.interest) && near(b1.payoff, 186500), JSON.stringify(b1).slice(0, 600));
  const r1 = pay('Receipt 1: ₹3,000 on 30-10-2026 (legacy ₹2,800 + October interest ₹1,200 due)', l1, 3000);
  t.ok(r1);
  const x1 = (t.added(r1, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0] || { fields: {} }).fields;
  t.check('…interest ₹3,000 (legacy ₹2,800 on its own + ₹200 current), principal nil', near(x1['Interest Amount'], 3000) && near(x1['Legacy Interest Paid'], 2800) && near(x1['Principal Amount'], 0), JSON.stringify(x1).slice(0, 500));
  t.check('…₹1,000 interest carried forward, principal still ₹1,82,500', near(x1['New Outstanding Interest'], 1000) && near(x1['New Outstanding Principal'], 182500));
  const b2 = beside('2026-11-29'), p2 = b2.interestParts || {};
  t.check('payment screen on 29-11-2026: ₹1,000 carried forward and ₹1,200 new, no legacy', near(p2.legacy, 0) && near(p2.carried, 1000) && near(p2.fresh, 1200) && p2.days === 30 && near(b2.interest, 2200), JSON.stringify(b2).slice(0, 600));
  const r2 = pay('Receipt 2: ₹5,000 on 29-11-2026', l2, 5000);
  t.ok(r2);
  const x2 = (t.added(r2, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0] || { fields: {} }).fields;
  t.check('…interest ₹2,200 (₹1,000 carried + ₹1,200 November, none on the carried interest), principal ₹2,800', near(x2['Interest Amount'], 2200) && near(x2['Principal Amount'], 2800) && !(Number(x2['Legacy Interest Paid']) > 0.01), JSON.stringify(x2).slice(0, 500));
  t.check('…no interest left over, principal ₹1,79,700', near(x2['New Outstanding Interest'], 0) && near(x2['New Outstanding Principal'], 179700));
  t.balanced(r2);
  const lt = t.step('Latest transactions beside a loan payment', function () { return epfAdminViewAsMemberCall(t.token, EPF_DRY_MEMBER_B_, 'epfGetMyPayTransactions', ['']); });
  t.ok(lt);
  const lr = (((lt.result || {}).loans || [])[0] || {}).rows || [];
  t.check('…newest first, with interest, legacy interest and principal of each', lr.length === 2 && lr[0].date === '29-11-2026' && near(lr[0].interest, 2200) && near(lr[0].principal, 2800) && lr[1].date === '30-10-2026' && near(lr[1].legacy, 2800), JSON.stringify(lr));
  const w = t.step('Interest on Loans → working of the member', function () { return epfAdminInterestWorking(t.token, EPF_DRY_MEMBER_B_); });
  t.ok(w);
  const rc = (((w.result || {}).loans || [])[0] || {}).receipts || [];
  t.check('…receipt 1: legacy ₹2,800 + ₹1,200 due, ₹3,000 taken, ₹1,000 interest left (carried forward)', rc[0] && near(rc[0].legacyDue, 2800) && near(rc[0].due, 4000) && near(rc[0].legacyPaid, 2800) && near(rc[0].interestLeft, 1000) && Math.abs(rc[0].difference) < 1, JSON.stringify(rc[0] || {}).slice(0, 400));
  t.check('…receipt 2: ₹1,000 carried + ₹1,200 new = ₹2,200 due and taken, no difference', rc[1] && near(rc[1].otherDue, 1000) && near(rc[1].due, 2200) && near(rc[1].worked, 2200) && Math.abs(rc[1].difference) < 1, JSON.stringify(rc[1] || {}).slice(0, 400));
}
function epfDryRunInterestCarryForward() { return epfDryRunOne_('epfDryRunInterestCarryForward'); }

function epfDryScOverdueTotal_(t) {
  let plan; const lines = [];
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_, { 'EMI Amount': 12000, 'Outstanding Principal': 300000, 'Opening Principal': 300000 });
    [[10, 16], [11, 3], [11, 23]].forEach(function (d, i) {
      lines.push(epfDryBankLine_({ date: epfDryDate_(2026, d[0], d[1]), amount: 10000, ref: '69000000110' + i, narration: 'UPI/CR/69000000110' + i + '/DRYRUN BETA/MADEUPBANK/9000000002@ybl' }));
    });
  });
  lines.forEach(function (id, i) {
    t.ok(t.step('Receipt ' + (i + 1) + ': ₹10,000', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 10000, loanRef: plan }] }); }));
  });
  const snapAt = function (y, m, d) {
    const row = epfGetMemberLoans_(EPF_DRY_MEMBER_B_)[0];
    return epfLoanDueSnapshot_(EPF_DRY_MEMBER_B_, row, epfDryDate_(y, m, d));
  };
  const s1 = t.step('Loan screen on 30-11-2026', function () { const x = snapAt(2026, 11, 30); return { arrears: x.scheduledEmiArrears, count: x.missedEmiCount, months: x.missedEmiMonths, booked: (x.emiPenaltyMonths || []).map(function (m) { return m.monthKey + ':' + m.unpaidAmount; }), penalty: x.penalty }; });
  t.check('…Oct and Nov: nothing overdue (₹24,000 due, ₹30,000 paid)', s1.result && s1.result.arrears === 0 && s1.result.count === 0, JSON.stringify(s1.result));
  t.check('…booking unchanged: the receipts were part payments, so Oct / Nov still have no EMI booked', s1.result && s1.result.booked.indexOf('2026-10:12000') >= 0 && s1.result.booked.indexOf('2026-11:12000') >= 0, JSON.stringify(s1.result));
  t.check('…no late penalty (penalty start date not set)', s1.result && !(s1.result.penalty > 0));
  const s2 = t.step('Loan screen on 15-12-2026', function () { const x = snapAt(2026, 12, 15); return { arrears: x.scheduledEmiArrears, months: x.missedEmiMonths }; });
  t.check('…December: only the ₹6,000 shortfall is overdue (₹36,000 due, ₹30,000 paid)', s2.result && s2.result.arrears === 6000 && s2.result.months.join() === 'Dec 2026', JSON.stringify(s2.result));
  const rc = t.step('Recovery check on 15-12-2026', function () {
    const row = epfGetMemberLoans_(EPF_DRY_MEMBER_B_)[0];
    const c = epfRecoveryCandidateForLoan_(row, epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records, epfDryDate_(2026, 12, 15));
    return { eligible: c.eligible, consecutive: c.consecutive, reason: c.reason || '', rows: (c.dueRows || []).filter(function (r) { return r.date >= epfDryDate_(2026, 10, 1); }).map(function (r) { return r.amount - r.paid; }) };
  });
  t.check('…not a recovery case; Oct and Nov not short', rc.result && !rc.result.eligible && rc.result.rows.length >= 2 && rc.result.rows[0] < 0.01 && rc.result.rows[1] < 0.01, JSON.stringify(rc.result));
  const w = t.step('Interest on Loans: the same overdue figure', function () { return epfAdminInterestWorking(t.token, EPF_DRY_MEMBER_B_); });
  const L = ((w.result || {}).loans || [])[0] || {};
  const now = snapAt(epfParseLoanDate_(new Date()).getFullYear(), epfParseLoanDate_(new Date()).getMonth() + 1, epfParseLoanDate_(new Date()).getDate());
  t.check('…agrees with the loan screen today', Math.abs((L.overdue || 0) - now.scheduledEmiArrears) < 0.02, (L.overdue || 0) + ' / ' + now.scheduledEmiArrears);
}
function epfDryRunOverdueByTotal() { return epfDryRunOne_('epfDryRunOverdueByTotal'); }

function epfDryScLatePenalty_(t) {
  let plan; const lines = [];
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    [2, 3, 4].forEach(function (d) { lines.push(epfDryBankLine_({ date: epfDryDate_(2026, 10, d), amount: 2000, ref: '69000000120' + d, narration: 'UPI/CR/69000000120' + d + '/DRYRUN BETA/MADEUPBANK/9000000002@ybl' })); });
    lines.push(epfDryBankLine_({ date: epfDryDate_(2026, 12, 20), amount: 3000, ref: '690000001299', narration: 'UPI/CR/690000001299/DRYRUN BETA/MADEUPBANK/9000000002@ybl' }));
  });
  // The Society has not set a penalty start date; switch it on only inside this test.
  EPF_LATE_PENALTY_START_CACHE_ = epfDryDate_(2026, 10, 1);
  try {
    const loanRow = function () { return epfGetMemberLoans_(EPF_DRY_MEMBER_B_)[0]; };
    const snapAt = function (y, m, d) { return epfLoanDueSnapshot_(EPF_DRY_MEMBER_B_, loanRow(), epfDryDate_(y, m, d)); };
    [0, 1, 2].forEach(function (i) {
      t.ok(t.step('₹2,000 on 0' + (i + 2) + '-10-2026, before the first EMI (less than an EMI: a part payment of the loan)', function () {
        return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lines[i], splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 2000, loanRef: plan }] });
      }));
    });
    const s1 = t.step('Loan screen on 30-11-2026', function () { const x = snapAt(2026, 11, 30); return { arrears: x.scheduledEmiArrears, penalty: x.projectedPenaltyBeforeWaiver, booked: (x.emiPenaltyMonths || []).map(function (m) { return m.monthKey + ':' + m.unpaidAmount + ':' + m.pendingPenalty; }) }; });
    t.check('…Oct and Nov are paid by the total (₹6,000 before they fell due): nothing overdue', s1.result && s1.result.arrears === 0, JSON.stringify(s1.result));
    t.check('…and no late penalty, though no EMI month was booked to them', s1.result && !(s1.result.penalty > 0) && s1.result.booked.indexOf('2026-10:3000:0') >= 0, JSON.stringify(s1.result));
    const s2 = t.step('Loan screen on 18-12-2026 (December EMI unpaid)', function () { const x = snapAt(2026, 12, 18); return { arrears: x.scheduledEmiArrears, penalty: x.projectedPenaltyBeforeWaiver, state: x.penaltyWaiver && x.penaltyWaiver.state, text: x.penaltyWaiver && x.penaltyWaiver.text, months: (x.emiPenaltyMonths || []).filter(function (m) { return m.pendingPenalty > 0; }).map(function (m) { return m.monthKey; }) }; });
    t.check('…a penalty only for December, the month really overdue', s2.result && s2.result.penalty > 0 && s2.result.months.join() === '2026-12', JSON.stringify(s2.result));
    t.check('…the member is asked to send a waiver request first', s2.result && s2.result.state === 'ASK' && /waiver request/.test(s2.result.text || ''), JSON.stringify(s2.result));
    const pay = t.step('December EMI ₹3,000 on 20-12-2026', function () {
      return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lines[3], splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] });
    });
    t.ok(pay);
    t.check('…no penalty taken from the EMI (nothing to Penalty Income)', !(t.journal(pay)['Penalty Income'] || {}).cr);
    const recorded = Number(epfReadCell_(loanRow(), 'Outstanding Penalty')) || 0;
    t.check('…the penalty is kept on its own line (Outstanding Penalty)', recorded > 0, String(recorded));
    const st1 = epfPenaltyWaiverState_(EPF_DRY_MEMBER_B_, plan, recorded, 0);
    t.check('…state: waiver request asked for', st1.state === 'ASK' && st1.payable === 0, JSON.stringify(st1));
    t.refused(t.step('Member tries to pay the penalty before any waiver request', function () {
      const o = epfPayOptions_(EPF_DRY_MEMBER_B_, epfDryDate_(2026, 12, 21));
      try { epfSmartPaymentPart_(o, { purpose: 'PENALTY', amount: recorded }, 'x'); return { success: true }; } catch (e) { return { success: false, message: e.message }; }
    }), /waiver request/);
    const asRes = function (fn) { try { fn(); return { success: true }; } catch (e) { return { success: false, message: e.message }; } };
    t.refused(t.step('Administrator split taking penalty with interest / principal', function () { return asRes(function () { epfPenaltyPaymentCheck_(EPF_DRY_MEMBER_B_, plan, recorded, 100, 50, 0, false); }); }), /separate payment/);
    t.refused(t.step('Penalty-only payment before the Society decided', function () { return asRes(function () { epfPenaltyPaymentCheck_(EPF_DRY_MEMBER_B_, plan, recorded, 100, 0, 0, false); }); }), /waiver request/);
    let reqId = '';
    t.ok(t.step('Member sends a waiver request', function () {
      epfLoanPenaltyWaiverTable_();
      reqId = 'PWR-DRY-1';
      epfAppendRecord_('Loan Penalty Waiver Requests', { 'Waiver Request ID': reqId, 'Member ID': EPF_DRY_MEMBER_B_, 'Loan Account ID': plan, 'Requested At': epfDryDate_(2026, 12, 21),
        'Penalty At Request': recorded, 'Amount Requested To Waive': recorded, 'Member Justification': 'DRYRUN made-up reason', 'Request Status': 'PENDING', 'Penalty Basis': 'RECORDED' });
      return { success: true };
    }));
    t.check('…state: waiting for the Society', epfPenaltyWaiverState_(EPF_DRY_MEMBER_B_, plan, recorded, 0).state === 'WAITING');
    t.refused(t.step('Penalty-only payment while the request is open', function () { return asRes(function () { epfPenaltyPaymentCheck_(EPF_DRY_MEMBER_B_, plan, recorded, 100, 0, 0, false); }); }), /still open/);
    const dec = t.step('Society decides: rejected (made-up decision)', function () { return epfAdminReviewLoanPenaltyWaiverRequest(t.token, reqId, 'REJECT', 0, 'DRYRUN made-up decision of the Society'); });
    t.ok(dec);
    const st2 = epfPenaltyWaiverState_(EPF_DRY_MEMBER_B_, plan, recorded, 0);
    t.check('…state: payable, the whole recorded penalty', st2.state === 'PAYABLE' && Math.abs(st2.payable - recorded) < 0.01, JSON.stringify(st2));
    const o2 = epfPayOptions_(EPF_DRY_MEMBER_B_, epfDryDate_(2026, 12, 22));
    const part = t.step('Member pays the penalty as its own payment', function () { return { success: true, part: epfSmartPaymentPart_(o2, { purpose: 'PENALTY', amount: recorded }, 'x') }; });
    t.check('…recorded as a penalty-only payment of the loan', part.result && part.result.part && part.result.part.allocationChoice === 'PENALTY_ONLY' && part.result.part.loanRef === plan, JSON.stringify(part.result));
    t.refused(t.step('…more than the penalty is refused', function () { try { epfSmartPaymentPart_(o2, { purpose: 'PENALTY', amount: recorded + 100 }, 'x'); return { success: true }; } catch (e) { return { success: false, message: e.message }; } }), /late penalty to pay/);
    const al = t.step('Allocation of the penalty-only payment (preview)', function () {
      return { success: true, a: epfLoanPaymentAllocation_(EPF_DRY_MEMBER_B_, { intimationId: 'DRY-PEN', loanAccountId: plan, paymentDate: epfDryDate_(2026, 12, 22), amount: recorded, paymentType: 'Part Payment of Loan', reviewAllocationMode: 'PENALTY_ONLY', reviewPreview: true }) };
    });
    const a = al.result && al.result.a || {};
    t.check('…all to penalty, nothing to interest or principal, no new penalty assessed', a.penaltyPaid === Math.round(recorded * 100) / 100 && a.interestPaid === 0 && a.principalPaid === 0 && !(a.penaltyAdded > 0) && a.outstandingPenalty === 0, JSON.stringify(a).slice(0, 300));
    t.check('…interest is not paid by it and stays due (no interest on interest)', a.outstandingInterest > 0, String(a.outstandingInterest));
  } finally { EPF_LATE_PENALTY_START_CACHE_ = undefined; }
}
function epfDryRunLatePenaltyRule() { return epfDryRunOne_('epfDryRunLatePenaltyRule'); }

function epfDryScPortalLoanEmi_(t) {
  let plan, lNov, lOld;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    lNov = epfDryBankLine_({ date: epfDryDate_(2026, 11, 20), amount: 6500, ref: '690000000601', narration: 'UPI/CR/690000000601/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    lOld = epfDryBankLine_({ date: epfDryDate_(2026, 11, 15), amount: 3000, ref: '690000000602', narration: 'UPI/CR/690000000602/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
  });
  const opts = t.step('Record… → member form: the member’s loan and what is payable now', function () { return epfAdminCashBankMemberOptions(t.token, EPF_DRY_MEMBER_B_, '2026-11-20'); });
  t.ok(opts);
  t.check('the PLAN loan is offered', JSON.stringify(opts.result || {}).indexOf(plan) >= 0, JSON.stringify(opts.result || {}).slice(0, 300));
  const lines = [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 6500, loanRef: plan }];
  const pv = t.step('Preview ₹6,500 to the loan (2 EMIs of ₹3,000 + ₹500 more)', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lNov, splits: lines, preview: true }); });
  t.ok(pv);
  t.check('preview: whole EMIs as EMI, the ₹500 more a part payment in the same payment (owner\'s rule)', /EMI for Oct 2026, Nov 2026\. ₹500 more does not make up a regular EMI: it is a part payment/.test(JSON.stringify(pv.result || {})), JSON.stringify(pv.result || {}).slice(0, 400));
  t.check('preview changes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const pvShort = t.step('Preview ₹2,000 (less than the ₹3,000 EMI) on 20-11-2026 (Oct and Nov EMIs due)', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 20), amount: 2000, ref: '690000000605', narration: 'UPI/CR/690000000605/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 2000, loanRef: plan }], preview: true });
  });
  t.check('…booked as a part payment of the loan, the EMI month stays to be paid', /Part payment of the loan: ₹2,000 does not make up the EMI/.test(JSON.stringify(pvShort.result || {})), JSON.stringify(pvShort.result || {}).slice(0, 300));
  const go = t.step('Record it', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lNov, splits: lines }); });
  t.ok(go);
  t.balanced(go);
  t.check('payment intimations created and verified', t.added(go, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).length >= 1 && t.changed(go, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Status').every(function (c) { return /verified/i.test(c.to); }));
  t.check('loan transactions written for PLAN', t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).some(function (a) { return a.fields['Loan Account ID'] === plan; }));
  t.check('no late penalty taken from the payment', !(t.journal(go)['Penalty Income'] || {}).cr);
  t.check('Loans row principal reduced', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.to) < Number(c.from); }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS)));
  const ltx = t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS);
  t.check('one loan payment (interest to the payment date taken once), EMI for Oct and Nov 2026 only', ltx.length === 1 && /2026-11/.test(String(ltx[0].fields['EMI Months'] || '')) && !/2026-12/.test(String(ltx[0].fields['EMI Months'] || '')) && Number(ltx[0].fields['Interest Amount']) > 0, JSON.stringify(ltx.map(function (a) { return a.fields; })).slice(0, 400));
  const after = t.step('Due panel after it: Oct and Nov paid, Dec EMI ₹3,000 still to pay (the ₹500 reduced the principal)', function () {
    const row = epfGetMemberLoans_(EPF_DRY_MEMBER_B_)[0];
    return (epfLoanDueSnapshot_(EPF_DRY_MEMBER_B_, row, epfDryDate_(2026, 11, 21)).emiPenaltyMonths || []).map(function (m) { return m.monthKey + ':' + m.unpaidAmount; });
  });
  t.check('…Dec 2026 shows ₹3,000 unpaid and Oct / Nov are not overdue', (after.result || []).indexOf('2026-12:3000') >= 0 && !(after.result || []).some(function (x) { return /^2026-1[01]:/.test(x); }), JSON.stringify(after.result));
  const old = t.step('An older bank line (15-11-2026) to the same loan after the 20-11-2026 payment is recorded', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lOld, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] }); });
  t.ok(old);
  t.check('…as a part payment that reduces the principal, the bank date kept in the Journal', t.added(old, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).length === 1 && Number(t.added(old, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0].fields['Principal Amount']) === 3000 && epfDryIso_(epfCbDate_(t.added(old, EPF_PORTAL_SHEETS.JOURNAL)[0].fields['Entry Date'])) === '2026-11-15', JSON.stringify(t.added(old, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)));
  // The owner's own ₹1 test of the QR code, dated before a later EMI (26-12-2026).
  let lTest;
  const seen = t.step('A ₹1 test payment from the same member, dated before the later EMI', function () {
    lTest = epfDryBankLine_({ date: epfDryDate_(2026, 11, 15), amount: 1, ref: '690000000606', narration: 'UPI/CR/690000000606/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    epfDrySnapshot_();
    return epfAdminCashBankBook(t.token, '', '');
  });
  t.check('…is proposed as a test payment, not as a loan EMI', ((epfDryStatementLine_(seen.result, lTest) || {}).suggestion || {}).kind === 'TEST_PAYMENT', JSON.stringify((epfDryStatementLine_(seen.result, lTest) || {}).suggestion));
  const test = t.step('Accept it', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BULK', bankRowIds: [lTest] }); });
  t.check('…recorded', test.result && (test.result.done || []).length === 1, JSON.stringify(test.result));
  t.balanced(test);
  t.check('…₹1 in the bank and in Suspense; no payment, loan or share entry for the member', (t.journal(test)['Bank'] || {}).dr === 1 && (t.journal(test)['Suspense Account'] || {}).cr === 1 &&
    [EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS].every(function (x) { return !t.added(test, x).length; }), JSON.stringify(t.journal(test)));
  t.check('…the bank line is done', t.changed(test, 'Reconciliation Queue', 'Status').some(function (c) { return c.to === 'RECONCILED'; }));
  const lBig = epfDryBankLine_({ date: epfDryDate_(2026, 11, 15), amount: 3000, ref: '690000000699', narration: 'UPI/CR/690000000699/DRYRUN BETA' }); epfCacheDirty_(); epfDrySnapshot_();
  t.refused(t.step('Refused: a larger amount set aside as a test', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'TEST_PAYMENT', bankRowId: lBig }); }), /set aside as a test payment/);
  const same = t.step('A second payment on the same day (20-11-2026, ₹3,000, another reference) is accepted', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 20), amount: 3000, ref: '690000000603', narration: 'UPI/CR/690000000603/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] });
  });
  t.ok(same, 'same-day payment recorded (not refused as "before a later entry")');
  const halves = t.step('₹1,000 entered as two ₹500 lines for the same loan is recorded as one ₹1,000 payment', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 20), amount: 1000, ref: '690000000604', narration: 'UPI/CR/690000000604/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    epfDrySnapshot_();
    const half = { type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 500, loanRef: plan };
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [half, Object.assign({}, half)] });
  });
  t.ok(halves);
  t.check('…one payment of ₹1,000 and one loan transaction', t.added(halves, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).length === 1 && Number(t.added(halves, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS)[0].fields['Total Amount']) === 1000 &&
    t.added(halves, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).length === 1, JSON.stringify(t.added(halves, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).map(function (a) { return a.fields; })).slice(0, 500));
  t.check('payment dates are saved as the date only (no 05:30 time)', t.added(go, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).every(function (a) { const d = a.fields['Payment Date']; return !(d instanceof Date) || (d.getHours() === 0 && d.getMinutes() === 0); }),
    'Payment Date is saved with a time of day: new Date("yyyy-MM-dd") is midnight UTC = 05:30 in India');
  const dup = t.step('Another bank line with the same reference is its own payment: recorded', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 21), amount: 6500, ref: '690000000601', narration: 'UPI/CR/690000000601/DRYRUN BETA/MADEUPBANK/9000000002@ybl', batch: 'DRYRUN-BATCH-2' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'MEMBER_LEDGER', bankRowId: id, memberId: EPF_DRY_MEMBER_B_, parts: [{ purpose: 'SHARES', amount: 6300 }, { purpose: 'PROCFEE', amount: 200 }] });
  });
  t.ok(dup);
  t.balanced(dup);
}
function epfDryScTallyDownload_(t) {
  let posted = null;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': 'L DRYRUN ALPHA MADEUP', 'Group Name': 'Loans & Advances (Asset)', 'Member ID': EPF_DRY_MEMBER_A_, 'Opening Dr': 50000, 'Opening Cr': 0 });
    const plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    const l1 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 5), amount: 5525, ref: '690000000701', narration: 'UPI/CR/690000000701/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' });
    const l2 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 10), amount: 3000, ref: '690000000702', narration: 'UPI/CR/690000000702/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    const l3 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 30), amount: 1250, ref: 'DRYINT', narration: 'BY INT CREDIT DRYRUN' });
    const l4 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 7), amount: 2000, dir: 'DEBIT', ref: 'DRYCHQ', narration: 'TO CHQ DRYRUN STATIONERY' });
    posted = epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [
      { bankRowId: l1, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'TALLY_LOAN', amount: 5000 }, { type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 525 }] },
      { bankRowId: l2, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] },
      { bankRowId: l3, lines: [{ type: 'LEDGER', ledger: 'Interest on Bank Deposits', amount: 1250 }] },
      { bankRowId: l4, lines: [{ type: 'LEDGER', ledger: 'Printing and Stationery', amount: 2000 }] }] });
    epfAdminCashBankAction(t.token, { action: 'CASH_DEPOSIT', date: '2026-11-12', amount: 3000, reference: 'DRYRUN-SLIP-1', direction: 'TO_BANK' });
    const cancelled = epfAdminCashBankAction(t.token, { action: 'CASH_DEPOSIT', date: '2026-11-13', amount: 999, reference: 'DRYRUN-SLIP-2', direction: 'TO_BANK' });
    const jid = (String(cancelled.message).match(/JRN-[\w-]+/) || [''])[0];
    epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: jid, reason: 'Cancelled deposit slip (dry run).' });
  });
  t.check('made-up entries were posted for the download', posted && (posted.done || []).length === 4, JSON.stringify(posted && posted.failed));
  const dl = t.step('Tally Download for 01-10-2026 to 31-12-2026', function () { return epfAdminTallyExport(t.token, '2026-10-01', '2026-12-31', {}); });
  t.ok(dl);
  const out = dl.result || {};
  t.check('the download itself changes no record (only the ledger name map may be created)', !dl.changes.some(function (c) { return c.sheet !== EPF_TALLY_EXPORT_MAP_SHEET_ && (c.added.length || c.changed.length); }), epfDryChangesText_(dl.changes, 2).join(' | '));
  const types = Object.keys(out.counts || {});
  t.log('    Vouchers: ' + JSON.stringify(out.counts) + ' · left out: ' + JSON.stringify(out.leftOut) + ' · new ledgers: ' + (out.newLedgers || []).map(function (l) { return l.name; }).join(', '));
  t.check('Receipt, Payment and Contra vouchers are made', ['Receipt', 'Payment', 'Contra'].every(function (k) { return types.indexOf(k) >= 0; }), types.join(', '));
  t.check('the EMI interest goes in an Interest_on_advance voucher', /Interest_on_advance/i.test(types.join(',') + out.xml), types.join(', '));
  t.check('every voucher balances (Dr = Cr)', (out.vouchers || []).every(function (v) { const dr = v.lines.reduce(function (a, l) { return a + (Number(l.dr) || 0); }, 0), cr = v.lines.reduce(function (a, l) { return a + (Number(l.cr) || 0); }, 0); return Math.abs(dr - cr) < 0.01; }),
    (out.vouchers || []).filter(function (v) { const dr = v.lines.reduce(function (a, l) { return a + (Number(l.dr) || 0); }, 0), cr = v.lines.reduce(function (a, l) { return a + (Number(l.cr) || 0); }, 0); return Math.abs(dr - cr) >= 0.01; }).map(function (v) { return v.id; }).join(', '));
  t.check('each voucher has REMOTEID EPFPORTAL-<journal id> (a re-import does not duplicate)', (out.journalIds || []).length > 0 && (out.journalIds || []).every(function (id) { return String(out.xml).indexOf('EPFPORTAL-' + id) >= 0; }));
  t.check('the cancelled deposit and its reversal are left out', (out.leftOut && out.leftOut.reversed) >= 1 && !/999\.00|>999</.test(String(out.xml)), JSON.stringify(out.leftOut));
  t.check('the bank side uses the Tally ledger "Punjab National Bank A/c"', String(out.xml).indexOf('Punjab National Bank A/c') >= 0);
  t.check('new ledgers are offered for members without a Tally ledger (alias PLAN/SPAN)', (out.newLedgers || []).some(function (l) { return /PLAN-9000000002|SPAN-9000000001|PLAN-9000000001/.test(JSON.stringify(l)); }), JSON.stringify(out.newLedgers || []).slice(0, 300));
  if (EPF_DRY_SHOW_XML_) {
    t.log('-----8<----- MADE-UP TALLY XML (save from the next line to the end marker as dryrun-tally.xml) -----8<-----');
    t.log(String(out.xml || '')); // one log entry, so only one time stamp to leave out
    t.log('-----8<----- END OF MADE-UP TALLY XML -----8<-----');
  }
  t.check('CSV rows in the "Tally Voucher Upload" layout', (out.header || []).join('|') === 'Voucher Type|Date|Invoice Number|Ledger Name|Ledger Amt|DrCr|Reference|Narration' && (out.rows || []).length > 0);
  const mark = t.step('"Mark as sent to Tally" after the import', function () { return epfAdminMarkTallyExported(t.token, out.journalIds, out.from, out.to, out.newLedgers); });
  t.ok(mark);
  t.check('one Tally Export Log row per entry', t.added(mark, EPF_TALLY_EXPORT_LOG_SHEET_).length === (out.journalIds || []).length, t.added(mark, EPF_TALLY_EXPORT_LOG_SHEET_).length + ' rows for ' + (out.journalIds || []).length + ' entries');
  t.check('the new Tally ledger names are registered on the Members sheet', t.changed(mark, EPF_PORTAL_SHEETS.MEMBERS).some(function (c) { return /^Tally /.test(c.field); }), JSON.stringify(t.changed(mark, EPF_PORTAL_SHEETS.MEMBERS)).slice(0, 300));
  const again = t.step('Tally Download again for the same dates', function () { return epfAdminTallyExport(t.token, '2026-10-01', '2026-12-31', {}); });
  t.check('the second download leaves the sent entries out', again.result && !(again.result.journalIds || []).length && (again.result.leftOut || {}).exported >= (out.journalIds || []).length, JSON.stringify(again.result && again.result.leftOut));
}
function epfDryLoanApplication_(id, memberId, amount) {
  epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, { 'Application ID': id, 'Member ID': memberId, 'Loan Type': 'Regular Loan', 'Application Status': 'Processing Fee Received',
    'Application Date': epfDryDate_(2026, 11, 2), 'Requested Loan Amount': amount, 'Sanctioned Amount': amount, 'Interest Rate': 8, 'Repayment Period (Months)': 24,
    'Sanctioned EMI Amount': 2300, 'Disbursement Status': '', 'Basic Salary at Application': 40000 });
}

// Owner, 23-12-2026: the payout was refused ("Verify the separate principal…")
// with nothing on the page to tick, and a duplicate application was in the way.
function epfDryScEmiDay_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, APPS = EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, LN = EPF_PORTAL_SHEETS.LOANS, day = function (v) { return epfDryIso_(epfParseLoanDate_(v)); };
  const first = function (y, m, d, on) { return epfDryIso_(epfNextEmiDate_(epfDryDate_(y, m, d), on)); };
  t.check('first EMI on the chosen day; paid after the 25th = one month later', [first(2026, 12, 20, 15), first(2026, 12, 25, 1), first(2026, 12, 28, 15), first(2026, 11, 26, 20), first(2026, 12, 28)].join() === '2027-01-15,2027-01-01,2027-02-15,2027-01-20,2027-02-05');
  t.check('no choice = the 5th; another day is refused', epfEmiDayGiven_('') === 5 && epfEmiDayGiven_('20') === 20 && (function () { try { epfEmiDayGiven_('28'); return false; } catch (e) { return /1st, 5th, 10th, 15th, 20th/.test(e.message); } })());
  epfDrySetup_(t, function () {
    [A, B].forEach(function (m, i) {
      const id = 'LA-DRYRUN-DAY-' + (i + 1);
      epfDryMember_(m, 'DRYRUN DAY MADEUP ' + (i + 1));
      epfDrySeed_(APPS, Object.assign({ 'Application ID': id, 'Member ID': m, 'Loan Type': 'Regular Loan', 'Loan Purpose': 'Education purpose', 'Application Status': 'PROCESSING_FEE_RECEIVED', 'Application Date': epfDryDate_(2026, 12, 2), 'Requested Loan Amount': 100000, 'Sanctioned Amount': 100000,
        'Approved New Money': 100000, 'Consolidated Loan Amount': 100000, 'Loan Policy Version': epfDryDate_(2026, 12, 10), 'Interest Rate': 8, 'Repayment Period (Months)': 48, 'Sanctioned EMI Amount': 2500, 'Disbursement Status': '', 'Basic Salary at Application': 40000 }, { 'EMI Due Day': i ? '' : 15 }));
      epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-DAY-' + (i + 1), 'Member ID': m, 'Loan Application ID': id, 'Payment Category': 'Loan Processing Fee', 'Total Amount': 100, 'Verification Status': 'VERIFIED' });
    });
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
  });
  const loan = function (m) { return epfReadTable_(LN, false).records.find(function (r) { return epfReadCell_(r, 'Member ID') === m; }); };
  const page = epfGetLoanDisbursementBankDetails(t.token, 'LA-DRYRUN-DAY-1', '2026-12-20'), other = epfGetLoanDisbursementBankDetails(t.token, 'LA-DRYRUN-DAY-2', '2026-12-28');
  t.check('payout page: the 15th stands as chosen by the member, the other loan at the usual 5th', page.emiDueDay === 15 && page.emiDueDayChosen === true && other.emiDueDay === 5 && other.emiDueDayChosen === false, JSON.stringify([page.message, page.emiDueDay, other.emiDueDay]));
  const pay = function (n, date, on) { return epfDisburseLoan(t.token, 'LA-DRYRUN-DAY-' + n, { fundAccount: 'Punjab National Bank', transferReference: 'DRYRUN-DAY-UTR-' + n, disbursementDate: date, emiDueDay: on }); };
  t.refused(t.step('Refused: a day that is not in the list', function () { return pay(1, '2026-12-20', '28'); }), /Choose the EMI date from the list/);
  t.ok(t.step('Pay out on 20-12-2026, day chosen in the application (15th)', function () { return pay(1, '2026-12-20'); }));
  t.check('first EMI 15-01-2027, the day is kept on the loan', day(epfReadCell_(loan(A), 'First EMI Date')) === '2027-01-15' && Number(epfReadCell_(loan(A), 'EMI Due Day')) === 15, JSON.stringify([epfReadCell_(loan(A), 'First EMI Date'), epfReadCell_(loan(A), 'EMI Due Day')]));
  t.ok(t.step('Pay out on 28-12-2026, the office sets the 1st on the member’s word', function () { return pay(2, '2026-12-28', '1'); }));
  t.check('paid after the 25th: first EMI 01-02-2027', day(epfReadCell_(loan(B), 'First EMI Date')) === '2027-02-01' && Number(epfReadCell_(loan(B), 'EMI Due Day')) === 1);
  t.check('the payout emails name the chosen day', epfReadTable_(EPF_MAIL_SHEET_, false).records.some(function (m) { return /Due by the 15th of each month/.test(JSON.stringify(m)); }) && epfReadTable_(EPF_MAIL_SHEET_, false).records.some(function (m) { return /Due by the 1st of each month/.test(JSON.stringify(m)); }));

  const row = loan(A), app = epfReadTable_(APPS, false).records.find(function (r) { return epfReadCell_(r, 'Application ID') === 'LA-DRYRUN-DAY-1'; });
  const d = epfPaperData_(epfGetMemberRecord_(A), app, epfReadCell_(row, 'Loan Account ID'), 100000, 8, 48, 2500, epfDryDate_(2026, 12, 20), epfDryDate_(2027, 1, 15), 'Regular Loan', {});
  t.check('schedule: every month on the 15th', d.rows.length > 40 && d.rows.every(function (r) { return /^15-/.test(r[1]); }), d.rows.length + ' ' + d.end);
  const pages = ['LETTER', 'SCHEDULE', 'UNDERTAKING', 'ECS', 'BOND'].map(function (c) { return [].concat(EPF_PAPER_DRAW_[c](d)).join(''); }).join('');
  t.check('letter, schedule, undertaking, mandate and bond say the 15th, nowhere the 5th', pages.split('by the 15th of each month').length >= 4 && !/the 5th/.test(pages) && /15-01-2027/.test(EPF_PAPER_DRAW_.ECS(d).toString()));

  const due = function (r, y, m, x) { return epfLoanEmiPenaltySchedule_(r, [], epfDryDate_(y, m, x), null); };
  const over = function (r, y, m, x) { return (due(r, y, m, x).overdueRows || []).filter(function (o) { return epfParseLoanDate_(o.dueDate) && epfParseLoanDate_(o.dueDate) < epfDryDate_(y, m, x); }).length; };
  t.check('overdue only after the 15th', over(loan(A), 2027, 1, 14) === 0 && over(loan(A), 2027, 1, 15) === 0 && over(loan(A), 2027, 1, 16) === 1, [over(loan(A), 2027, 1, 14), over(loan(A), 2027, 1, 16)].join());
  EPF_LATE_PENALTY_START_CACHE_ = epfDryDate_(2026, 10, 1);
  try {
    const old = Object.assign({}, loan(B), { 'EMI Due Day': '' });
    t.check('if the late charge is ever switched on: from the chosen date itself; older loans as before', [due(loan(A), 2027, 1, 18), due(loan(B), 2027, 2, 4), due(old, 2027, 2, 4), due(old, 2027, 2, 7)].map(function (x) { return x.totalUnassessed; }).join() === '300,300,0,200', [due(loan(A), 2027, 1, 18), due(loan(B), 2027, 2, 4), due(old, 2027, 2, 4), due(old, 2027, 2, 7)].map(function (x) { return x.totalUnassessed; }).join());
  } finally { EPF_LATE_PENALTY_START_CACHE_ = undefined; }
  t.check('recovery follows the same dates', epfRecoverySchedule_(loan(A)).installments === undefined || epfRecoverySchedule_(loan(A)).installments.every(function (x) { return epfParseLoanDate_(x.date).getDate() === 15; }), JSON.stringify(Object.keys(epfRecoverySchedule_(loan(A)))));

  // The daily reminder begins on the loan's own day.
  epfDrySetup_(t, function () {
    epfGetSpreadsheet_().insertSheet(EPF_LOAN_REMINDER_LOG).appendRow(['Reminder Key']); epfEnsureLoanReminderLog_();
    [[A, 15], [B, 20]].forEach(function (x) { const table = epfReadTable_(LN, true), r = table.records.find(function (y) { return epfReadCell_(y, 'Member ID') === x[0]; }); epfSetRecordFields_(table, r, { 'EMI Due Day': x[1], 'First EMI Date': epfDryDate_(2027, 1, x[1]) }); });
  });
  const realToday = epfReminderToday_, sent = [];
  try { [14, 15, 19, 20].forEach(function (x) { epfReminderToday_ = function () { return epfDryDate_(2027, 1, x); }; epfCacheDirty_(); sent.push(epfSendDueLoanReminders_()); }); } finally { epfReminderToday_ = realToday; }
  t.check('EMI reminder: nothing on the 14th, the first loan on the 15th, the other on the 20th', sent.join() === '0,1,0,1', sent.join());
}

function epfDryScLoanPapers_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, APPS = EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, LN = EPF_PORTAL_SHEETS.LOANS, id = 'LA-DRYRUN-PAPER', older = 'LA-DRYRUN-OLDER';
  const officer = 'DRYRUN-OFFICER-' + Utilities.getUuid(), member = 'DRYRUN-MEMBER-' + Utilities.getUuid(), second = 'DRYRUN-SECOND-' + Utilities.getUuid();
  const emi = function (y, m, d) { return epfDryIso_(epfNextEmiDate_(epfDryDate_(y, m, d))); };
  t.check('first EMI: 25 December → 5 January; 26 and 28 December → 5 February; 26 November → 5 January', [emi(2026, 12, 25), emi(2026, 12, 26), emi(2026, 12, 28), emi(2026, 11, 26), emi(2026, 11, 3)].join() === '2027-01-05,2027-02-05,2027-02-05,2027-01-05,2026-12-05');
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', { 'Hubballi Jurisdiction': 'No' }); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    epfDrySeed_(APPS, { 'Application ID': id, 'Member ID': A, 'Loan Type': 'Regular Loan', 'Loan Purpose': 'Education purpose', 'Application Status': 'PROCESSING_FEE_RECEIVED', 'Application Date': epfDryDate_(2026, 12, 2), 'Requested Loan Amount': 100000, 'Sanctioned Amount': 100000,
      'Approved New Money': 100000, 'Consolidated Loan Amount': 100000, 'Loan Policy Version': epfDryDate_(2026, 12, 10), 'Interest Rate': 8, 'Repayment Period (Months)': 48, 'Sanctioned EMI Amount': 2500, 'Disbursement Status': '', 'Basic Salary at Application': 40000 });
    epfDrySeed_(APPS, { 'Application ID': older, 'Member ID': B, 'Loan Type': 'Regular Loan', 'Application Status': 'DISBURSED', 'Loan Account ID': 'PLAN-9000000002', 'Sanctioned Amount': 50000, 'Total Disbursed Amount': 50000, 'Disbursement Date': epfDryDate_(2026, 11, 2) });
    epfDryPortalLoan_(B, { 'Loan Account ID': 'PLAN-9000000002', 'Application ID': older });
    epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-FEE', 'Member ID': A, 'Loan Application ID': id, 'Payment Category': 'Loan Processing Fee', 'Total Amount': 100, 'Verification Status': 'VERIFIED' });
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
    epfDrySeed_(EPF_PORTAL_SHEETS.USERS, { 'User ID': 'DRYRUN-OFFICER', 'Full Name': 'DRYRUN OFFICER MADEUP', 'User Role': 'Loan Follow-up Officer', 'Access Level': 'Recovery', 'Login Status': 'Active', 'Registered Email': 'officer@example.invalid', 'Mobile Number': '9000000091' });
    epfDrySeed_(EPF_PORTAL_SHEETS.USERS, { 'User ID': 'DRYRUN-ADMIN-2', 'Full Name': 'DRYRUN SECOND MADEUP', 'User Role': 'Admin-2', 'Access Level': 'ADMIN', 'Login Status': 'Active', 'Registered Email': 'second@example.invalid', 'Mobile Number': '9000000092' });
    const c = epfCache_();
    c.put('MEMBER_SESSION_' + member, A, 900); c.remove('MEMBER_SESSION_STOP_' + A); epfPuSessionStart_(member);
    c.put('EPF_RECOVERY_SESSION_' + officer, JSON.stringify({ userId: 'DRYRUN-OFFICER' }), 900); c.put('EPF_ADMIN_SESSION_' + second, JSON.stringify({ userId: 'DRYRUN-ADMIN-2' }), 900);
    EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + member, 'EPF_RECOVERY_SESSION_' + officer, 'EPF_ADMIN_SESSION_' + second);
  });
  const dated = function (v) { return v instanceof Date || (v && typeof v === 'object' && Object.keys(v).some(function (k) { return dated(v[k]); })); };
  const paid = t.step('Pay out on 28-12-2026, security cheque ticked', function () { return epfDisburseLoan(t.token, id, { fundAccount: 'Punjab National Bank', transferReference: 'DRYRUN-UTR-1', disbursementDate: '2026-12-28', papers: ['CHEQUE'] }); });
  t.ok(paid);
  const rows = t.added(paid, EPF_PAPER_SHEET_).map(function (a) { return a.fields; });
  t.check('six papers asked: undertaking, certificate, ECS, office, cheque, and the bond by itself (works outside)', rows.map(function (r) { return r['Paper Code']; }).join() === 'UNDERTAKING,USE,ECS,OFFICE,CHEQUE,BOND', JSON.stringify(rows.map(function (r) { return r['Paper Code']; })));
  t.check('last date is 30 days after the payment: 27-01-2027', rows.every(function (r) { return epfDryIso_(epfParseLoanDate_(r['Last Date'])) === '2027-01-27'; }));
  t.check('the loan’s first EMI is 05-02-2027', epfDryIso_(epfParseLoanDate_(epfReadCell_(epfReadTable_(LN, false).records.find(function (r) { return epfReadCell_(r, 'Member ID') === A; }), 'First EMI Date'))) === '2027-02-05');
  const mine = function () { return epfGetMyLoanPapers(member, id); }, of = function (code) { return mine().papers.find(function (p) { return p.code === code; }); };
  const page = t.step('Member: the loan papers page', mine);
  t.ok(page); t.check('no date inside the answer; nothing charged yet', !dated(page.result) && page.result.charge === 0 && page.result.papers.length === 6);
  t.check('the tracking page counts them', (function (r) { const x = (r.applications || []).find(function (a) { return a['Application ID'] === id; }); return x && x['Loan Papers'] && x['Loan Papers'].left === 6 && x['Loan Papers'].whole; })(getMyLoanApplications(member)));
  t.refused(t.step('Refused: the older combined upload for this loan', function () { return epfSubmitPostDisbursementDocuments(member, id, { name: 'a.pdf', mimeType: 'application/pdf', dataUrl: 'data:application/pdf;base64,AAAA' }, ''); }), /one by one/);
  t.refused(t.step('Refused: another member’s loan', function () { return epfGetMyLoanPapers(member, older); }), /not found for the signed-in member/);
  const act = function (code, what, data, token) { return epfAdminLoanPaper(token || officer, of(code).id, what, data); };
  const office = t.step('Loan Follow-up Officer: the page', function () { return epfAdminLoanPapers(officer); });
  t.ok(office); t.check('officer’s own sign-in, no date inside, both loans can be chosen', office.result.officer && office.result.hasOfficer && !dated(office.result) && office.result.others.length === 2);
  t.refused(t.step('Refused: accept what was not given', function () { return act('USE', 'ACCEPT'); }), /Only a paper that was given/);
  t.refused(t.step('Refused: the officer excuses a paper', function () { return act('BOND', 'NOT_NEEDED', { note: 'Not needed' }); }), /Only an administrator/);
  // Uploads go to Drive, which a dry run never touches: the received copy is entered the way epfSubmitLoanPaper does after it.
  const give = function (code) { const app = epfPaperApp_(id), table = epfPaperTableOf_(true), row = epfPaperRows_(id, table).find(function (r) { return epfPaperText_(r, ['Paper Code']) === code; }); epfPaperTake_({ table: table, row: row }, app, code, 'https://drive.google.com/made-up-' + code, new Date()); epfPaperSync_(id); return { success: true, message: code + ' given' }; };
  t.step('Member gives the certificate, the office intimation and a copy of the bond', function () { give('USE'); give('OFFICE'); return give('BOND'); });
  t.check('red flag until it is checked', of('USE').flag === 'PROVISIONAL' && of('USE').status === 'SUBMITTED');
  t.ok(t.step('Officer accepts the certificate', function () { return act('USE', 'ACCEPT'); }));
  t.check('yellow flag, by the officer', of('USE').flag === 'ADMIN1' && of('USE').by === 'DRYRUN-OFFICER');
  t.refused(t.step('Refused: accept the bond without its original', function () { return act('BOND', 'ACCEPT'); }), /signed original is needed/);
  const today = epfDryIso_(new Date());
  t.ok(t.step('Original of the bond received', function () { return act('BOND', 'RECEIVED', { date: today }); }));
  t.ok(t.step('…and accepted', function () { return act('BOND', 'ACCEPT'); }));
  t.ok(t.step('Officer asks to correct the office intimation', function () { return act('OFFICE', 'CORRECT', { note: 'The signature is missing.' }); }));
  t.check('the member sees the words', of('OFFICE').status === 'CORRECTION' && of('OFFICE').remarks === 'The signature is missing.');
  t.step('Member sends it again; accepted', function () { give('OFFICE'); return act('OFFICE', 'ACCEPT'); });
  t.ok(t.step('Administrator: the cheque is not needed', function () { return act('CHEQUE', 'NOT_NEEDED', { note: 'Salary deduction is enough' }, t.token); }));
  t.step('Member signs the undertaking and chooses UPI', function () { const app = epfPaperApp_(id); epfSetRecordFields_(app.table, app.row, { 'Member Repayment Mode': 'UPI / Netbanking (manual payment)', 'Member Undertaking Portal Acceptance': 'Accepted', 'Member Undertaking Signed URL': 'https://drive.google.com/made-up-signed', 'Member Undertaking Status': 'PENDING SOCIETY REVIEW' }); epfPaperSync_(id); return { success: true }; });
  t.check('the ECS mandate is then not asked, the undertaking waits for the officer', of('ECS').status === 'NOT_NEEDED' && of('UNDERTAKING').status === 'SUBMITTED', of('ECS').status + ' ' + of('UNDERTAKING').status);
  const last = t.step('Officer accepts the last paper', function () { return act('UNDERTAKING', 'ACCEPT'); });
  t.ok(last); t.check('the set is complete: documents of the loan VERIFIED, nothing charged, one acknowledgement', /All papers of this loan are complete/.test(last.result.message) && t.changed(last, APPS, 'Post-Disbursement Documents Status').some(function (c) { return c.to === 'VERIFIED'; }) && mine().charge === 0 && mine().complete);
  t.check('every email waits; the officer sees only those about loan papers', epfAdminLoanPapers(officer).emails.length >= 4 && epfPaperMails_().every(function (m) { return !!m.id; }), epfPaperMails_().length + ' emails');
  t.refused(t.step('Refused: the bond is given back while the loan runs', function () { return act('BOND', 'RETURNED', { date: today }); }), /still running/);
  t.refused(t.step('Refused: an Admin-1 confirms', function () { return epfAdminLoanPapersConfirm(t.token, mine().papers.map(function (p) { return p.id; })); }));
  t.check('Admin-2 Home has one case for the loan, Admin-1 none', epfPaperCases_({ userId: 'DRYRUN-ADMIN-2', role: 'ADMIN', level: 2 }, true).length === 1 && epfPaperCases_({ userId: 'DRYRUN-ADMIN', role: 'ADMIN', level: 1 }, false).length === 0);
  t.ok(t.step('Admin-2 confirms all in one press', function () { return epfAdminLoanPapersConfirm(second, mine().papers.map(function (p) { return p.id; })); }));
  t.check('green flag on the four papers given', mine().papers.filter(function (p) { return p.flag === 'ADMIN2'; }).length === 4);

  const ask = t.step('Officer asks an older loan for the bond', function () { return epfAdminAskLoanPapers(officer, older, ['BOND']); });
  t.ok(ask); t.check('one paper, 30 days from today; the older pages of that loan stay', t.added(ask, EPF_PAPER_SHEET_).length === 1 && epfPaperSummary_(older).whole === false && epfDryIso_(epfParseLoanDate_(t.added(ask, EPF_PAPER_SHEET_)[0].fields['Last Date'])) === epfDryIso_(epfPaperPlus_(epfPaperToday_(), 30)));
  t.step('Ten days before its last date', function () { const x = epfPaperTableOf_(true); epfSetRecordFields_(x, epfPaperRows_(older, x)[0], { 'Last Date': epfPaperPlus_(epfPaperToday_(), 10) }); return { success: true }; });
  const before = epfPaperMails_().length, remind = t.step('Daily reminders, twice', function () { const n = epfPaperReminders_(); return { success: true, message: n + ' then ' + epfPaperReminders_() }; });
  t.check('one reminder waits, not two', remind.result && remind.result.message === '1 then 0' && epfPaperMails_().length === before + 1, remind.result && remind.result.message);
  t.refused(t.step('Refused: a line the letterhead does not know', function () { return epfAdminLoanPaperHead(t.token, 'Office | President | MADE-UP NAME | 9000000093\nSomething else'); }), /not understood/);
  t.ok(t.step('Letterhead details saved', function () { return epfAdminLoanPaperHead(t.token, 'Office | President | MADE-UP NAME | 9000000093\nDirector | MADE-UP DIRECTOR\nEmail | office@example.invalid'); }));
  const sheets = epfAdminLoanPapersPreview(t.token).html.split('<div class="pg').slice(1), full = sheets.filter(function (p) { return p.indexOf('MADE-UP DIRECTOR') >= 0; }), headed = sheets.filter(function (p) { return p.indexOf('Regn. No. AR') >= 0 && p.indexOf('<img') >= 0; });
  t.check('office bearers and directors stand only on the first page of the Society’s two letters', full.length === 2 && full[0] === sheets[0] && full.every(function (p) { return p.indexOf('MADE-UP NAME') >= 0 && p.indexOf('Dear Sir / Madam') >= 0; }), full.length);
  t.check('the Society’s other pages have heading and foot only', headed.length === 6 && headed.every(function (p) { return p.indexOf('office@example.invalid') >= 0; }), headed.length);
  t.check('the ECS mandate names PNB as sponsor bank, the Society as collector and the member’s own bank', sheets.some(function (p) { return /Sponsor bank <b>PUNJAB NATIONAL BANK/.test(p) && /authorise <b>The Employees/.test(p) && /with my bank <b>MADE-UP BANK/.test(p) && /Period from <b>\d\d-\d\d-\d{4}<\/b> to <b>\d\d-\d\d-\d{4}/.test(p); }));
  t.check('papers the member gives are on plain paper', ['MEMBER’S UNDERTAKING AND', '<b>UTILISATION CERTIFICATE', '<b>ECS / NACH DEBIT', '<b>INTIMATION OF LOAN TAKEN', '<b>LETTER WITH THE SECURITY', '<b>UNDERTAKING BOND', '<b>SALARY DEDUCTION: OFFICE'].every(function (x) { const own = sheets.filter(function (p) { return p.indexOf(x) >= 0; }); return own.length && own.every(function (p) { return p.indexOf('<img') < 0 && p.indexOf('office@example.invalid') < 0; }); }));
}

function epfDryScLoanOnRunningLoan_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, APPS = EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, LN = EPF_PORTAL_SHEETS.LOANS;
  const app = function (id, memberId, extra) {
    epfDrySeed_(APPS, Object.assign({ 'Application ID': id, 'Member ID': memberId, 'Loan Type': 'Regular Loan', 'Loan Purpose': 'Education purpose', 'Application Status': 'PROCESSING_FEE_RECEIVED',
      'Application Date': epfDryDate_(2026, 11, 2), 'Requested Loan Amount': 41000, 'Sanctioned Amount': 40000, 'Approved New Money': 40000, 'Consolidated Loan Amount': 140000,
      // Google Sheets turns the version text 2026-12-10 into a date.
      'Loan Policy Version': epfDryDate_(2026, 12, 10), 'Interest Rate': 8, 'Repayment Period (Months)': 48, 'Sanctioned EMI Amount': 3500, 'Disbursement Status': '', 'Basic Salary at Application': 40000 }, extra || {}));
  };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    epfDryPortalLoan_(A, { 'Outstanding Principal': 98000, 'Outstanding As Of Date': epfDryDate_(2026, 11, 21) }); // ₹2,000 paid since the sanction
    epfDryPortalLoan_(B, { 'Outstanding Principal': 105000, 'Outstanding As Of Date': epfDryDate_(2026, 11, 21) }); // went up since the sanction
    app('LA-DRYRUN-PAY-A', A); app('LA-DRYRUN-PAY-B', B);
    app('LA-DRYRUN-DUP-A', A, { 'Application Status': 'PENDING_SOCIETY_SCRUTINY', 'Loan Purpose': 'Others', 'Sanctioned Amount': '', 'Approved New Money': '' });
    epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-FEE', 'Member ID': A, 'Loan Application ID': 'LA-DRYRUN-PAY-A', 'Payment Category': 'Loan Processing Fee', 'Total Amount': 100, 'Verification Status': 'VERIFIED' });
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
  });
  const list = t.step('Process Loan Applications: the list', function () { return epfRunPortalAction(t.token, 'ADMIN', 'admin-process-loans', {}); });
  t.ok(list);
  const row = function (id) { return ((list.result || {}).rows || []).find(function (r) { return r['Application ID'] === id; }) || {}; };
  t.check('the list has the member name and marks the member’s other application', row('LA-DRYRUN-PAY-A')._memberName === 'DRYRUN ALPHA MADEUP' && (row('LA-DRYRUN-PAY-A')._others || []).length === 1 && (row('LA-DRYRUN-PAY-B')._others || []).length === 0, JSON.stringify(row('LA-DRYRUN-PAY-A')._others));
  const find = function (v) { return v instanceof Date || (v && typeof v === 'object' && Object.keys(v).some(function (k) { return find(v[k]); })); };
  t.check('no date inside the list (the browser would get an empty answer)', !find(list.result));
  const dup = row('LA-DRYRUN-DUP-A'), pay = row('LA-DRYRUN-PAY-A');
  const remove = function (gone, keep) { return epfAdminResolveLoanDuplicate(t.token, { sourceType: 'LOAN_APPLICATIONS', memberId: A, keepRowNumber: keep._row, keepLoanAccountId: '', keepApplicationId: keep['Application ID'], voidRowNumber: gone._row, voidLoanAccountId: '', voidApplicationId: gone['Application ID'], reason: 'Same request sent twice (dry run)' }); };
  t.refused(t.step('Refused: remove the application whose processing fee is paid', function () { return remove(pay, dup); }), /Money is already recorded on application LA-DRYRUN-PAY-A/);
  const gone = t.step('Remove the duplicate application', function () { return remove(dup, pay); });
  t.ok(gone);
  t.check('it is marked DUPLICATE_VOID, not deleted, and the other one is unchanged', t.changed(gone, APPS, 'Application Status').length === 1 && t.changed(gone, APPS, 'Application Status')[0].to === 'DUPLICATE_VOID');
  const after = epfRunPortalAction(t.token, 'ADMIN', 'admin-process-loans', {}).rows;
  t.check('it is out of the list and the kept one has no warning', !after.some(function (r) { return r['Application ID'] === 'LA-DRYRUN-DUP-A'; }) && !after.find(function (r) { return r['Application ID'] === 'LA-DRYRUN-PAY-A'; })._others.length);

  const view = t.step('Open the disbursement page for 01-12-2026', function () { return epfGetLoanDisbursementBankDetails(t.token, 'LA-DRYRUN-PAY-A', '2026-12-01'); });
  t.ok(view);
  const c = (view.result || {}).consolidation || { sources: [] }, s = c.sources[0] || {};
  t.check('the running loan is shown apart: PLAN, ₹98,000, interest for 10 days ₹214.79', s.accountId === 'PLAN-9000000001' && s.principal === 98000 && s.interestDays === 10 && s.interest === 214.79 && !find(view.result), JSON.stringify(c.sources));
  t.check('only the new money is paid (₹40,000); ₹2,000 paid since the sanction does not stop it', view.result && view.result.disbursementAmount === 40000 && view.result.principalAtSanction === 100000 && !view.result.consolidationProblem);
  const payOut = function (id, extra) { return epfDisburseLoan(t.token, id, Object.assign({ fundAccount: 'Punjab National Bank', transferReference: 'DRYRUN-CHQ-1', disbursementDate: '2026-12-01' }, extra)); };
  t.refused(t.step('Refused: running loan not ticked', function () { return payOut('LA-DRYRUN-PAY-A', {}); }), /Tick the box/);
  t.refused(t.step('Refused: date changed after the figures were shown', function () { return payOut('LA-DRYRUN-PAY-A', { disbursementDate: '2026-12-02', confirmConsolidationBalances: true, consolidationSignature: c.signature }); }), /Review the existing balances/);
  const paid = t.step('Pay out with the running loan ticked', function () { return payOut('LA-DRYRUN-PAY-A', { confirmConsolidationBalances: true, consolidationSignature: c.signature }); });
  t.ok(paid);
  t.check('no second loan account; PLAN has ₹1,38,000 principal and the ₹214.79 interest', !t.added(paid, LN).length && t.changed(paid, LN, 'Outstanding Principal')[0].to === 138000 && t.changed(paid, LN, 'Outstanding Interest')[0].to === 214.79, JSON.stringify(t.changed(paid, LN)));
  t.check('Journal: only the new ₹40,000', (function (j) { return (j['Bank'] || j['Punjab National Bank'] || {}).cr === 40000; })(t.journal(paid)), JSON.stringify(t.journal(paid)));

  const up = t.step('The other member’s running loan went up since the sanction', function () { return epfGetLoanDisbursementBankDetails(t.token, 'LA-DRYRUN-PAY-B', '2026-12-01'); });
  t.check('the page says so with both figures before anything is pressed', /was ₹1,00,000 when .* is ₹1,05,000/.test(String(up.result && up.result.consolidationProblem)), String(up.result && up.result.consolidationProblem));
  t.refused(t.step('Refused: pay it out', function () { return payOut('LA-DRYRUN-PAY-B', { confirmConsolidationBalances: true, consolidationSignature: up.result.consolidation.signature }); }), /principal or sanction changed/);
  const blank = t.step('Sanction page: paper documents date left empty', function () { return epfRecordSanctionDocumentReceipt(t.token, 'LA-DRYRUN-PAY-B', '', ''); });
  t.check('an empty date does not stop the sanction and marks nothing as received', /You can continue/.test(String(blank.result)) && !t.changed(blank, EPF_SANCTION_CFG.REGISTER).length && !t.added(blank, EPF_SANCTION_CFG.REGISTER).length, String(blank.error || blank.result));
  const checkBlank = t.step('…and the paper check without a receipt', function () { return epfVerifySanctionDocuments(t.token, 'LA-DRYRUN-PAY-B', 'DRYRUN-ADMIN', ''); });
  t.check('it says there is nothing to check yet and that the work can continue', /nothing to check yet.*You can continue/.test(String(checkBlank.result)), String(checkBlank.error || checkBlank.result));
  const due = epfPostDisbursementDeadline_({ 'Disbursement Date': epfDryDate_(2026, 12, 1) });
  t.check('documents due 30 days after the payout; the charge starts on the 31st day', epfDryIso_(due) === '2026-12-31' && epfPostDisbursementLateDays_(due, epfDryDate_(2026, 12, 31)) === 0 && epfPostDisbursementLateDays_(due, epfDryDate_(2027, 1, 1)) === 1, epfDryIso_(due));
  t.check('a rebond pays only the new money, not the whole sanction', epfLoanCashSanction_({ 'Loan Type': 'Regular Loan', 'Sanctioned Amount': 300000, 'Approved New Money': 120000, 'Loan Policy Version': epfDryDate_(2026, 12, 10) }) === 120000);
}

function epfDryScDocumentPenalty_(t) {
  const A = EPF_DRY_MEMBER_A_, APPS = EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, token = 'DRYRUN-DOCS-' + Utilities.getUuid(), now = new Date();
  const ago = function (n) { return new Date(now.getFullYear(), now.getMonth(), now.getDate() - n); };
  const loan = function (id, reason, charge) {
    epfDrySeed_(APPS, Object.assign({ 'Application ID': id, 'Member ID': A, 'Loan Type': 'Regular Loan', 'Loan Purpose': 'Others', 'Application Status': 'DISBURSED', 'Disbursement Date': ago(40), 'Requested Loan Amount': 50000 },
      epfDocPenaltySubmitFields_('https://drive.google.com/made-up', ago(5), 5, charge, reason)));
  };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP');
    loan('LA-DRYRUN-DOC-1', '', 500); loan('LA-DRYRUN-DOC-2', 'Made-up: was in hospital', 500); loan('LA-DRYRUN-DOC-OLD', '', 0);
    epfCache_().put('MEMBER_SESSION_' + token, A, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + A); epfPuSessionStart_(token);
    EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + token);
  });
  const app = function (y, m, d) { return { 'Disbursement Date': epfDryDate_(y, m, d) }; };
  t.check('paid out on 23-12-2026: ₹100 for the 31st day, ₹500 for five days', epfDocPenaltyAmount_(app(2026, 12, 23), 1) === 100 && epfDocPenaltyAmount_(app(2026, 12, 23), 5) === 500 && epfDocPenaltyAmount_(app(2026, 12, 23), 0) === 0);
  t.check('paid out before 23-12-2026: nothing is charged until the Society decides', epfDocPenaltyAmount_(app(2026, 12, 22), 60) === 0);
  const status = function (r) { return (t.changed(r, APPS, 'Post-Disbursement Penalty Status')[0] || {}).to; };
  const pay = function (id, amount) { return epfSubmitPostDisbursementPenaltyPayment(token, id, { amount: amount, paymentDate: epfDryIso_(now), paymentMode: 'UPI', reference: '6357000' + id.slice(-1) + '9911' }); };
  t.refused(t.step('Refused: pay before asking for a waiver', function () { return pay('LA-DRYRUN-DOC-1', 500); }), /only after the Society has decided/);
  t.check('the office cannot take it from another payment either', epfCurrentPostDisbursementPenaltyDue_('LA-DRYRUN-DOC-1', A) === 0);
  t.refused(t.step('Refused: no reason given', function () { return epfSubmitDocumentPenaltyWaiver(token, 'LA-DRYRUN-DOC-1', 'late'); }), /at least 10/);
  const ask = t.step('Member asks for a waiver', function () { return epfSubmitDocumentPenaltyWaiver(token, 'LA-DRYRUN-DOC-1', 'Made-up: papers came late from the office'); });
  t.ok(ask); t.check('it waits for the Society', status(ask) === 'WAIVER_REQUESTED');
  t.refused(t.step('Refused: pay while the request waits', function () { return pay('LA-DRYRUN-DOC-1', 500); }), /only after the Society has decided/);
  const list = t.step('Payment Verification', function () { return epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {}); });
  t.check('both requests are listed; the older loan is not', list.result && list.result.documentWaivers.length === 2 && list.result.documentWaivers.every(function (r) { return r.amount === 500 && r.lateDays === 5 && typeof r.submitted === 'string'; }), JSON.stringify(list.result && list.result.documentWaivers));
  t.refused(t.step('Refused: more than the charge', function () { return epfAdminDecideDocumentPenaltyWaiver(t.token, 'LA-DRYRUN-DOC-1', 600, 'Made-up decision of the Society'); }), /₹0 \(waived in full\) to ₹500/);
  t.refused(t.step('Refused: amount left empty', function () { return epfAdminDecideDocumentPenaltyWaiver(t.token, 'LA-DRYRUN-DOC-1', '', 'Made-up decision of the Society'); }), /Enter the amount to pay/);
  const part = t.step('Society decides ₹200', function () { return epfAdminDecideDocumentPenaltyWaiver(t.token, 'LA-DRYRUN-DOC-1', 200, 'Made-up decision of the Society'); });
  t.ok(part); t.check('₹200 is payable, no Journal entry yet', status(part) === 'PAYABLE' && !t.added(part, EPF_PORTAL_SHEETS.JOURNAL).length);
  const full = t.step('Society waives the other in full', function () { return epfAdminDecideDocumentPenaltyWaiver(t.token, 'LA-DRYRUN-DOC-2', 0, 'Made-up decision of the Society'); });
  t.ok(full); t.check('nothing to pay', status(full) === 'WAIVED' && epfCurrentPostDisbursementPenaltyDue_('LA-DRYRUN-DOC-2', A) === 0);
  t.refused(t.step('Refused: decide it again', function () { return epfAdminDecideDocumentPenaltyWaiver(t.token, 'LA-DRYRUN-DOC-2', 100, 'Made-up decision of the Society'); }), /no longer waiting/);
  t.refused(t.step('Refused: pay the waived charge', function () { return pay('LA-DRYRUN-DOC-2', 500); }), /only after/);
  t.refused(t.step('Refused: pay another amount', function () { return pay('LA-DRYRUN-DOC-1', 500); }), /₹200/);
  const paid = t.step('Member pays ₹200 separately', function () { return pay('LA-DRYRUN-DOC-1', 200); });
  t.ok(paid); t.check('it goes to Payment Verification', status(paid) === 'PENDING_PAYMENT_VERIFICATION');
  const pi = (t.added(paid, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS)[0] || { fields: {} }).fields['Intimation ID'];
  epfDryBankFor_(pi);
  const ok = t.step('Office accepts the payment', function () { return epfReviewPaymentIntimation(t.token, pi, 'VERIFIED', '', 'INTIMATION'); });
  t.ok(ok);
  t.check('Journal: ₹200 to Document Delay Penalty Income only; the loan is not touched', (function (j) { return (j['Document Delay Penalty Income'] || {}).cr === 200; })(t.journal(ok)) && !t.changed(ok, EPF_PORTAL_SHEETS.LOANS).length, JSON.stringify(t.journal(ok)));
  t.check('the application shows it as paid', status(ok) === 'VERIFIED');
}

function epfDryScPlanTopUp_(t) {
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    // Beta's earlier loan on PLAN is repaid and closed.
    epfDryPortalLoan_(EPF_DRY_MEMBER_B_, { 'Loan Status': 'Closed', 'Outstanding Principal': 0, 'Outstanding Interest': 0, 'Loan Closure Date': epfDryDate_(2026, 10, 31), 'Loan Closure Reason': 'Repaid (made-up)' });
    epfDryLoanApplication_('LA-DRYRUN-NEW-A', EPF_DRY_MEMBER_A_, 50000);
    epfDryLoanApplication_('LA-DRYRUN-NEW-B', EPF_DRY_MEMBER_B_, 60000);
    // Gamma: an open PLAN loan of another type (from Tally) and a new Regular Loan application.
    epfDryMember_(EPF_DRY_MEMBER_C_, 'DRYRUN GAMMA MADEUP');
    epfDryPortalLoan_(EPF_DRY_MEMBER_C_, { 'Loan Type': 'Salaried Secured Loan', 'Outstanding As Of Date': epfDryDate_(2026, 11, 30) });
    epfDryLoanApplication_('LA-DRYRUN-NEW-C', EPF_DRY_MEMBER_C_, 40000);
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
  });
  const pay = function (app, ref) { return epfDisburseLoan(t.token, app, { fundAccount: 'Punjab National Bank', transferReference: ref, disbursementDate: '2026-12-01' }); };
  const a = t.step('Pay out DRYRUN ALPHA\'s first loan (no PLAN row yet)', function () { return pay('LA-DRYRUN-NEW-A', 'DRYRUN-NEFT-A'); });
  t.ok(a);
  const newLoan = t.added(a, EPF_PORTAL_SHEETS.LOANS)[0];
  t.check('a new Loans row opens with Loan Account ID = PLAN-9000000001 (not a new LA- number)', newLoan && newLoan.fields['Loan Account ID'] === 'PLAN-9000000001', JSON.stringify(newLoan && newLoan.fields['Loan Account ID']));
  t.check('the payout is written to PLAN Loan History', t.added(a, 'PLAN Loan History').length === 1);
  t.check('Journal: loan Dr ₹50,000, Bank Cr ₹50,000', (function (j) { return Object.keys(j).some(function (k) { return j[k].dr === 50000; }) && (j['Bank'] || j['Punjab National Bank'] || {}).cr === 50000; })(t.journal(a)), JSON.stringify(t.journal(a)));
  const b = t.step('Pay out DRYRUN BETA\'s new loan (PLAN row exists and is closed → top-up)', function () { return pay('LA-DRYRUN-NEW-B', 'DRYRUN-NEFT-B'); });
  t.ok(b);
  t.check('no second Loans row: the closed PLAN row is used again', !t.added(b, EPF_PORTAL_SHEETS.LOANS).length, JSON.stringify(t.added(b, EPF_PORTAL_SHEETS.LOANS).map(function (x) { return x.fields['Loan Account ID']; })));
  const ch = t.changed(b, EPF_PORTAL_SHEETS.LOANS);
  const to = function (f) { const c = ch.find(function (x) { return x.field === f; }); return c ? c.to : undefined; };
  t.check('the PLAN row now carries the new application ID', to('Application ID') === 'LA-DRYRUN-NEW-B', JSON.stringify(to('Application ID')));
  t.check('the old application ID is kept in Previous Application IDs', /LA-DRYRUN-9000000002/.test(String(to('Previous Application IDs') || '')), JSON.stringify(to('Previous Application IDs')));
  t.check('the PLAN row is open again with ₹60,000 principal', /active|open|disbursed/i.test(String(to('Loan Status') || '')) && Number(to('Outstanding Principal')) === 60000, 'status ' + to('Loan Status') + ', principal ' + to('Outstanding Principal'));
  t.check('Opening Balance Date = payout date, so older interest is not charged again', (function (d) { return d instanceof Date && epfDryIso_(d) === '2026-12-01'; })(to('Opening Balance Date')), String(to('Opening Balance Date')));
  const again = t.step('Refused: pay out the same application again', function () { return pay('LA-DRYRUN-NEW-B', 'DRYRUN-NEFT-B2'); });
  t.refused(again, /already|not ready|only a regular loan|second/i);
  const c = t.step('DRYRUN GAMMA: a new Regular Loan when the open PLAN loan is another type (Salaried Secured Loan)', function () { return epfLoanConsolidationPlan_(EPF_DRY_MEMBER_C_, 'LA-DRYRUN-NEW-C', '2026-12-01'); });
  t.check('…the open PLAN loan is joined (owner, 22-12-2026: every regular loan joins PLAN; only a Festival Advance stays apart)', c.result && c.result.sources.length === 1 && c.result.sources[0].accountId === 'PLAN-9000000003' && c.result.principal === 100000, JSON.stringify(c.result && c.result.sources));
  t.check('…a Festival Advance is never joined to PLAN', !epfLoanJoinsPlan_('festivaladvance', 'Regular Loan') && !epfLoanJoinsPlan_('regularloan', 'Festival Advance'));
}
function epfDryScPenaltyMove_(t) {
  let plan;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    // An office receipt that took ₹500 as late penalty (made-up).
    epfDryJournal_('JRN-DRYRUN-PEN1', { date: epfDryDate_(2026, 11, 14), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-DRYRUN-PEN1', memberId: EPF_DRY_MEMBER_B_, loanAccountId: plan, reference: '690000000801',
      lines: [['Bank', 3500, 0], ['Loans Receivable', 0, 3000], ['Penalty Income', 0, 500]] });
  });
  const list = t.step('Payment Verification → "Late penalty taken from payments" → Show…', function () { return epfAdminListPenaltyTaken(t.token); });
  t.ok(list);
  t.check('the ₹500 penalty in JRN-DRYRUN-PEN1 is listed', ((list.result || {}).rows || []).some(function (r) { return r.journalId === 'JRN-DRYRUN-PEN1' && r.penalty === 500; }), JSON.stringify((list.result || {}).rows).slice(0, 300));
  const too = t.step('Refused: move ₹600 (more than the ₹500 taken)', function () { return epfAdminMovePenaltyToLoan(t.token, 'JRN-DRYRUN-PEN1', 600, '', 'Society has not decided the penalty yet (dry run).', false); });
  t.refused(too, /at most the penalty/);
  const pv = t.step('Preview: move ₹300 to the loan', function () { return epfAdminMovePenaltyToLoan(t.token, 'JRN-DRYRUN-PEN1', 300, '', 'Society has not decided the penalty yet (dry run).', false); });
  t.ok(pv);
  t.check('the preview lists the changes and writes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }) && /Penalty Income/.test(JSON.stringify(pv.result || {})));
  const go = t.step('Move ₹300 to the loan (part payment, no EMI month given)', function () { return epfAdminMovePenaltyToLoan(t.token, 'JRN-DRYRUN-PEN1', 300, '', 'Society has not decided the penalty yet (dry run).', true); });
  t.ok(go);
  const j = t.journal(go);
  t.check('Journal PENALTY_TO_LOAN: Dr Penalty Income ₹300, Cr Loans Receivable ₹300', (j['Penalty Income'] || {}).dr === 300 && (j['Loans Receivable'] || {}).cr === 300, JSON.stringify(j));
  t.check('a repayment row of ₹300 principal is added to the loan', t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).some(function (a) { return a.fields['Loan Account ID'] === plan && Number(a.fields['Principal Amount']) === 300; }), JSON.stringify(t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).map(function (a) { return a.fields; })).slice(0, 300));
  t.check('the Loans row principal goes down by ₹300', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Math.abs(Number(c.from) - Number(c.to) - 300) < 0.01; }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS)));
  // For an office receipt the penalty was never in the loan record, so the loan's pending penalty is left as it is
  // (for a portal loan payment it goes back to Outstanding Penalty: see TEST-PLAN.md, manual test).
  t.check('an office receipt: the loan\'s pending penalty is not changed', !t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Penalty').length, JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Penalty')));
  t.check('the original receipt journal is not changed', !t.changed(go, EPF_PORTAL_SHEETS.JOURNAL).length);
  const rest = t.step('Move the remaining ₹200', function () { return epfAdminMovePenaltyToLoan(t.token, 'JRN-DRYRUN-PEN1', '', '', 'Society has not decided the penalty yet (dry run).', true); });
  t.ok(rest);
  t.check('the second move takes the ₹200 left', (t.journal(rest)['Penalty Income'] || {}).dr === 200, JSON.stringify(t.journal(rest)));
  const third = t.step('Refused: move again when nothing is left', function () { return epfAdminMovePenaltyToLoan(t.token, 'JRN-DRYRUN-PEN1', '', '', 'Society has not decided the penalty yet (dry run).', true); });
  t.refused(third, /already moved|at most/);
}
function epfDryReceipt_(id, memberId, amount, ref, remarks) {
  epfDrySeed_(EPF_PORTAL_SHEETS.RECEIPTS, { 'Receipt Number': id, 'Transaction Date': epfDryDate_(2026, 11, 18), 'Member ID': memberId, 'Account Head': 'Interest on Loan',
    'Particulars': 'Made-up office receipt', 'Amount': amount, 'Payment Mode': 'Bank transfer', 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED',
    'Verified By': 'DRYRUN-ADMIN', 'Remarks': remarks || 'Entered by the office (made-up)', 'Accounting Status': 'POSTED' });
}

function epfDryScDuplicateReceipt_(t) {
  let line;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    // 1. An office receipt duplicating money the member also sent as a payment; the bank line is linked to the receipt.
    epfDryReceipt_('RCP-DRYRUN-DUP1', EPF_DRY_MEMBER_B_, 3000, '690000000901');
    epfDryJournal_('JRN-DRYRUN-DUP1', { date: epfDryDate_(2026, 11, 18), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-DRYRUN-DUP1', memberId: EPF_DRY_MEMBER_B_, reference: '690000000901', lines: [['Bank', 3000, 0], ['Interest Income', 0, 3000]] });
    line = epfDryBankLine_({ date: epfDryDate_(2026, 11, 18), amount: 3000, ref: '690000000901', narration: 'UPI/CR/690000000901/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    // 2. An earlier "Remove" that stopped half-way: its reversal is posted but the receipt is not marked.
    epfDryReceipt_('RCP-DRYRUN-DUP2', EPF_DRY_MEMBER_B_, 1200, '690000000902');
    epfDryJournal_('JRN-DRYRUN-DUP2', { date: epfDryDate_(2026, 11, 19), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-DRYRUN-DUP2', memberId: EPF_DRY_MEMBER_B_, reference: '690000000902', lines: [['Bank', 1200, 0], ['Interest Income', 0, 1200]] });
    epfDryJournal_('JRN-DRYRUN-DUP2R', { date: epfDryDate_(2026, 12, 20), sourceType: 'RECEIPT_REVERSAL', sourceId: 'RCP-DRYRUN-DUP2', memberId: EPF_DRY_MEMBER_B_, reference: '690000000902', lines: [['Bank', 0, 1200], ['Interest Income', 1200, 0]] });
    // 3. A receipt that belongs to a member payment.
    epfDryReceipt_('RCP-DRYRUN-PI1', EPF_DRY_MEMBER_B_, 500, '690000000903', 'Intimation ID: PI-DRYRUN-0001 | made-up');
  });
  t.step('Link the bank line to the office receipt (as it was before)', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'LINK_EXISTING', bankRowId: line, linkIds: ['JRN-DRYRUN-DUP1'] }); }, true);
  const short = t.step('Refused: remove with a reason under 10 characters', function () { return epfVoidStandaloneReceipt(t.token, 'RCP-DRYRUN-DUP1', 'dup'); });
  t.refused(short, /10 characters/);
  const go = t.step('Remove this duplicate receipt RCP-DRYRUN-DUP1', function () { return epfVoidStandaloneReceipt(t.token, 'RCP-DRYRUN-DUP1', 'Same money as the member payment with the same UPI reference (dry run).'); });
  t.ok(go);
  const j = t.journal(go);
  t.check('a RECEIPT_REVERSAL is posted: Bank Cr ₹3,000, Interest Income Dr ₹3,000', (j['Bank'] || {}).cr === 3000 && (j['Interest Income'] || {}).dr === 3000, JSON.stringify(j));
  t.check('the receipt is kept and marked VOIDED', t.changed(go, EPF_PORTAL_SHEETS.RECEIPTS, 'Verification Status').some(function (c) { return c.to === 'VOIDED'; }) && !go.changes.some(function (c) { return c.removed; }));
  t.check('a "PAYMENT VOIDED" row in Payment Reverification Log', t.added(go, 'Payment Reverification Log').some(function (a) { return a.fields['Reverification Decision'] === 'PAYMENT VOIDED'; }));
  t.check('the bank line linked to it goes back to PENDING', t.changed(go, 'Reconciliation Queue', 'Status').some(function (c) { return c.to === 'PENDING'; }));
  const again = t.step('Click "Remove" again on the same receipt', function () { return epfVoidStandaloneReceipt(t.token, 'RCP-DRYRUN-DUP1', 'Second click on the same button (dry run).'); });
  t.check('it says "already removed" and changes nothing', /already removed/i.test(String(again.result && again.result.message)) && !again.changes.some(function (c) { return c.added.length || c.changed.length; }), String(again.result && again.result.message));
  const retry = t.step('Retry after a half-done earlier attempt (RCP-DRYRUN-DUP2: reversal posted, receipt not marked)', function () { return epfVoidStandaloneReceipt(t.token, 'RCP-DRYRUN-DUP2', 'Finishing an earlier attempt that stopped half-way (dry run).'); });
  t.ok(retry, 'the retry finishes (not refused as "made by another routine")');
  t.check('no second reversal is posted', !t.added(retry, EPF_PORTAL_SHEETS.JOURNAL).length, t.added(retry, EPF_PORTAL_SHEETS.JOURNAL).length + ' Journal rows added');
  t.check('the receipt is marked VOIDED with the existing reversal', t.changed(retry, EPF_PORTAL_SHEETS.RECEIPTS, 'Accounting Reference').some(function (c) { return c.to === 'JRN-DRYRUN-DUP2R'; }), JSON.stringify(t.changed(retry, EPF_PORTAL_SHEETS.RECEIPTS, 'Accounting Reference')));
  const pi = t.step('Refused: remove a receipt that belongs to a member payment', function () { return epfVoidStandaloneReceipt(t.token, 'RCP-DRYRUN-PI1', 'Trying the wrong button on a member payment (dry run).'); });
  t.refused(pi, /belongs to a member payment/);
}
// Screens that only read: each must open without an error and must not add
// or change any record (creating an empty log sheet with its headers is allowed).
function epfDryScReadScreens_(t) {
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': 'L DRYRUN ALPHA MADEUP', 'Group Name': 'Loans & Advances (Asset)', 'Member ID': EPF_DRY_MEMBER_A_, 'Opening Dr': 50000, 'Opening Cr': 0 });
  });
  const readOnly = function (res) {
    return t.check('reads only (no record added or changed)', !res.changes.some(function (c) { return c.added.length || c.changed.length || c.removed; }), epfDryChangesText_(res.changes, 2).join(' | '));
  };
  [
    ['Finance and Registers → Mismatch & Duplicate Review', function () { return epfAdminGetMismatchReview(t.token); }],
    ['Member Records → Member Portfolio → all-member register', function () { return epfAdminGetAllMemberAccounts(t.token, ''); }],
    ['Member Records → Member Portfolio of DRYRUN BETA', function () { return epfAdminGetMemberPortfolio(t.token, EPF_DRY_MEMBER_B_, '', ''); }],
    ['Member Records → Member Accounts → Preview from Tally', function () { return epfAdminPreviewTallyAccountSetup(t.token); }],
    ['Cash & Bank → Balances → Share fees due', function () { return epfAdminShareFeeDues(t.token); }],
    ['Payment Verification → Late penalty taken from payments', function () { return epfAdminListPenaltyTaken(t.token); }],
    ['Cash & Bank (whole book)', function () { return epfAdminCashBankBook(t.token, '', ''); }]
  ].forEach(function (x) {
    const res = t.step(x[0], x[1]);
    t.ok(res, 'opens without an error');
    readOnly(res);
  });
}

// PNB reset (owner, 21-12-2026): everything that moved PNB from 01-10-2026 is
// reversed after a second administrator approves; Tally history stays.
function epfDryScPnbReset_(t) {
  let plan, lEmi, lShares, lExp, token2;
  epfDrySetup_(t, function () {
    token2 = epfDryAdminToken_('DRYRUN-ADMIN-2');
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    epfDryLoanApplication_('LA-DRYRUN-NEW-A', EPF_DRY_MEMBER_A_, 50000);
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
    // Tally history and an older entry: must not be touched.
    epfDryJournal_('JRN-DRYRUN-TALLY', { date: epfDryDate_(2026, 10, 1), sourceType: 'TALLY_OPENING', sourceId: 'TALLY-OPEN-1', lines: [['Bank', 70000, 0], ['Suspense Account', 0, 70000]] });
    epfDryJournal_('JRN-DRYRUN-SEPT', { date: epfDryDate_(2026, 9, 20), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-DRYRUN-SEPT', memberId: EPF_DRY_MEMBER_A_, lines: [['Bank', 1050, 0], ['Share Capital', 0, 1000], ['Share Fee Income', 0, 50]] });
    // A member payment still waiting for verification.
    epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-WAIT', 'Member ID': EPF_DRY_MEMBER_A_, 'Payment Date': epfDryDate_(2026, 11, 3), 'Payment Mode': 'UPI',
      'Total Amount': 525, 'Payment Category': 'Share Contribution', 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': '690000000999' });
    lEmi = epfDryBankLine_({ date: epfDryDate_(2026, 11, 10), amount: 3000, ref: '690000000901', narration: 'UPI/CR/690000000901/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    lShares = epfDryBankLine_({ date: epfDryDate_(2026, 11, 12), amount: 525, ref: '690000000902', narration: 'UPI/CR/690000000902/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' });
    lExp = epfDryBankLine_({ date: epfDryDate_(2026, 11, 7), amount: 2000, dir: 'DEBIT', ref: 'DRYCHQ9', narration: 'TO CHQ DRYRUN STATIONERY' });
    epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [
      { bankRowId: lEmi, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] },
      { bankRowId: lShares, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 525 }] },
      { bankRowId: lExp, lines: [{ type: 'LEDGER', ledger: 'Printing and Stationery', amount: 2000 }] }] });
    epfDisburseLoan(t.token, 'LA-DRYRUN-NEW-A', { fundAccount: 'Punjab National Bank', transferReference: 'DRYRUN-NEFT-RA', disbursementDate: '2026-11-25' });
    epfAdminCashBankAction(t.token, { action: 'CASH_DEPOSIT', date: '2026-11-15', amount: 4000, reference: 'DRYRUN-SLIP-R', direction: 'TO_BANK' });
  });
  const before = epfAdminCashBankBook(t.token, '', '');
  t.check('set-up: the PNB book has the November entries', before && before.success && before.pnb.rows.length >= 4, JSON.stringify(before && before.pnb && before.pnb.rows.length));
  t.check('guide starts at step 1 (reset not prepared)', before.guide && before.guide.stage === 'START', JSON.stringify(before.guide));
  const csv64 = function (lines) { return Utilities.base64Encode(['Date,Narration,Debit,Credit,Balance'].concat(lines).join('\n')); };
  const early = t.step('Refused: upload by dates before the reset', function () { return epfCbUploadRange(t.token, csv64(['01-10-2026,DRYRUN MADEUP,,100,1100']), 'dryrun-oct.csv', 'CSV', '2026-10-01', '2026-10-31'); });
  t.refused(early, /only after the PNB reset/);
  const pv = t.step('Cash & Bank → PNB Statement → Start again → Preview', function () { return epfAdminPnbResetPreview(t.token); });
  t.ok(pv);
  const r = pv.result || {};
  t.check('preview counts the PNB entries from 01-10-2026 only (EMI, shares, expense, payout, cash deposit)', r.entries === 5, r.text);
  t.check('preview closes the waiting payment and sets aside the 3 statement lines', r.pending === 1 && r.lines === 3, r.text);
  t.check('preview changes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const prep = t.step('Prepare the reset (first administrator)', function () { return epfAdminPrepareCleanup(t.token, { action: 'PNB_RESET', memberId: '*ALL*', target: 'PNB', reason: 'Duplicate PNB entries; upload again month by month (dry run).' }); });
  t.ok(prep);
  const reqId = (prep.result || {}).requestId;
  t.check('only the request row is written', prep.changes.every(function (c) { return c.sheet === 'Member Cleanup Requests' || (!c.added.length && !c.changed.length); }), JSON.stringify(prep.changes.filter(function (c) { return c.added.length || c.changed.length; }).map(function (c) { return c.sheet; })));
  const stageOf = function (tok) { const b = epfAdminCashBankBook(tok, '', ''); return b && b.guide ? b.guide.stage : ''; };
  t.check('guide: the preparer sees "waiting", the other administrator is asked to accept or deny', stageOf(t.token) === 'WAITING' && stageOf(token2) === 'APPROVE', stageOf(t.token) + ' / ' + stageOf(token2));
  const self = t.step('Refused: the same administrator approves it', function () { return epfAdminDecideCleanup(t.token, reqId, 'APPROVE', 'Looks right'); });
  t.refused(self, /different administrator/);
  const go = t.step('A second administrator approves: the reset is carried out', function () { return epfAdminDecideCleanup(token2, reqId, 'APPROVE', 'Checked the preview'); });
  t.ok(go);
  t.balanced(go);
  const revs = t.added(go, EPF_PORTAL_SHEETS.JOURNAL).filter(function (a) { return a.fields['Source Type'] === 'PNB_RESET_REVERSAL'; });
  t.check('a reversal for each of the 5 entries', new Set(revs.map(function (a) { return a.fields['Source ID']; })).size === 5, JSON.stringify(revs.map(function (a) { return a.fields['Source ID']; })));
  t.check('Tally and pre-October entries are not reversed', !revs.some(function (a) { return /TALLY|SEPT/.test(a.fields['Source ID']); }) &&
    !t.changed(go, EPF_PORTAL_SHEETS.JOURNAL).some(function (c) { return /TALLY|SEPT/.test(JSON.stringify(c)); }));
  t.check('the waiting payment is closed (rejected)', t.changed(go, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Status').some(function (c) { return c.to === 'REJECTED'; }));
  t.check('the verified EMI payment is voided', t.changed(go, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Status').some(function (c) { return /VOIDED/.test(c.to); }));
  t.check('BETA\'s loan principal is back to ₹1,00,000', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.to) === 100000; }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS)));
  t.check('ALPHA\'s loan opened by the reset payout is cancelled', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Loan Status').some(function (c) { return c.to === 'CANCELLED'; }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Loan Status')));
  t.check('statement lines set aside (Status RESET)', t.changed(go, 'Reconciliation Queue', 'Status').filter(function (c) { return c.to === 'RESET'; }).length === 3, JSON.stringify(t.changed(go, 'Reconciliation Queue', 'Status')));
  t.check('every reset record is listed in PNB Reset Register', t.added(go, 'PNB Reset Register').length >= 8, String(t.added(go, 'PNB Reset Register').length));
  t.check('no email to members', !(go.emails || []).length);
  const after = epfAdminCashBankBook(t.token, '', '');
  t.check('the PNB book from 01-10-2026 now holds only the Tally opening entry', after.success && after.pnb.rows.every(function (x) { return /TALLY/i.test(x.sourceType || ''); }), JSON.stringify(after.pnb.rows.map(function (x) { return x.sourceType; })));
  t.check('guide moves on to the check and month upload', after.guide && after.guide.stage === 'DONE', JSON.stringify(after.guide && after.guide.stage));
  t.check('the statement asks for October 2026 first', after.months && after.months.next === '2026-10', JSON.stringify(after.months && after.months.next));
  const asOfOf = function () {
    const lt = epfPrTable_(EPF_PORTAL_SHEETS.LOANS, ['Outstanding As Of Date']);
    const lr = lt.records.find(function (x) { return String(epfReadCell_(x, 'Loan Account ID')) === plan; });
    return { table: lt, row: lr, day: epfPrDay_(epfCbDate_(epfReadCell_(lr, 'Outstanding As Of Date'))), interest: Number(epfReadCell_(lr, 'Outstanding Interest')) || 0 };
  };
  t.check('BETA\'s loan balance date is set back to before the reset (30-09-2026, the Tally closing)', asOfOf().day === '30-09-2026', JSON.stringify(asOfOf().day));
  t.check('guide: no loan balance date left to fix', !(after.guide.loanFix && after.guide.loanFix.count), JSON.stringify(after.guide.loanFix));
  // A reset done by the older code left the date of the last October payment.
  const stuck = asOfOf();
  epfSetRecordFields_(stuck.table, stuck.row, { 'Outstanding As Of Date': epfDryDate_(2026, 11, 10), 'Outstanding Interest': 57.34 });
  epfCacheDirty_();
  const lf = epfAdminCashBankBook(t.token, '', '').guide.loanFix || {};
  t.check('guide offers to set 1 loan balance date back', lf.count === 1 && /10-11-2026 → 30-09-2026/.test((lf.items[0] || {}).text || ''), JSON.stringify(lf));
  const fix = t.step('Guide → Accept: set the loan balance dates back', function () { return epfAdminCashBankAction(t.token, { action: 'LOAN_DATE_FIX', key: lf.key }); });
  t.ok(fix);
  t.check('only the loan row and the register change (principal untouched)', fix.changes.every(function (c) { return ['Loans', EPF_PORTAL_SHEETS.LOANS, 'PNB Reset Register', 'Cash Bank Review Log'].indexOf(c.sheet) >= 0 || (!c.added.length && !c.changed.length); }) &&
    !t.changed(fix, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').length, JSON.stringify(fix.changes.filter(function (c) { return c.added.length || c.changed.length; }).map(function (c) { return c.sheet; })));
  t.check('balance date 30-09-2026 and interest 0 again', asOfOf().day === '30-09-2026' && asOfOf().interest === 0, JSON.stringify(asOfOf().day + ' ' + asOfOf().interest));
  const earlyLine = t.step('An early-October EMI line (05-10-2026) for BETA is recorded', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 10, 5), amount: 3000, ref: '690000000905', narration: 'UPI/CR/690000000905/DRYRUN BETA/MADEUPBANK/9000000002@ybl', batch: 'DRYRUN-BATCH-OCT5' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: id, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] }] });
  });
  t.ok(earlyLine);
  t.check('not refused for the loan balance date', !/recorded balance date/.test(JSON.stringify(earlyLine.result || {})), JSON.stringify(earlyLine.result || {}).slice(0, 300));
  const nov = t.step('Refused: upload November before October', function () { return epfCbUploadMonth(t.token, 'eA==', 'dryrun-nov.csv', 'Sheet1', '2026-11'); });
  t.refused(nov, /Upload October 2026 first/);
  const gap = t.step('Refused: upload by dates leaving 01-10 to 04-10 out', function () { return epfCbUploadRange(t.token, csv64(['05-10-2026,DRYRUN MADEUP,,100,1100']), 'dryrun-oct.csv', 'CSV', '2026-10-05', '2026-10-31'); });
  t.refused(gap, /Dates missing: 01-10-2026 to 04-10-2026/);
  const oct = t.step('Upload by dates 01-10 to 31-10 (made-up lines with balances)', function () { return epfCbUploadRange(t.token, csv64(['02-10-2026,DRYRUN MADEUP A,,100,1100', '20-10-2026,DRYRUN MADEUP B,300,,800']), 'dryrun-oct.csv', 'CSV', '2026-10-01', '2026-10-31'); });
  t.ok(oct);
  const jump = t.step('Refused: November file whose opening balance does not follow October\'s closing', function () { return epfCbUploadRange(t.token, csv64(['03-11-2026,DRYRUN MADEUP C,,200,1500']), 'dryrun-nov.csv', 'CSV', '2026-11-01', '2026-11-30'); });
  t.refused(jump, /Dates missing: the saved statement ends on 20-10-2026 with balance ₹800\.00/);
  const novOk = t.step('November file that carries on from ₹800 is accepted', function () { return epfCbUploadRange(t.token, csv64(['03-11-2026,DRYRUN MADEUP C,,200,1000']), 'dryrun-nov.csv', 'CSV', '2026-11-01', '2026-11-30'); });
  t.ok(novOk);
  // Upload dates: from the day after the last uploaded date up to yesterday (owner, 23-12-2026).
  const nowD = new Date(), dayAt = function (back) { return new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - back); };
  const isoOf = function (d) { return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'); }, dmyOf = function (d) { return Utilities.formatDate(d, 'Asia/Kolkata', 'dd-MM-yyyy'); };
  const upInfo = function () { return epfPnbStatementMonths_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', true)); };
  const oldDay = t.step('Refused: November uploaded a second time', function () { return epfCbUploadMonth(t.token, 'eA==', 'dryrun-nov.csv', 'CSV', '2026-11'); });
  t.refused(oldDay, /already uploaded/);
  const early2 = t.step('Refused: By dates starting inside the uploaded days', function () { return epfCbUploadRange(t.token, csv64(['03-11-2026,DRYRUN MADEUP C,,200,1000']), 'dryrun-nov.csv', 'CSV', '2026-11-02', isoOf(dayAt(1))); });
  t.refused(early2, /already uploaded \(saved up to 30-11-2026\)/);
  const todayUp = t.step('Refused: To date is today (Cash & Bank)', function () { return epfCbUploadRange(t.token, csv64([dmyOf(dayAt(0)) + ',DRYRUN MADEUP T,,50,1050']), 'dryrun-today.csv', 'CSV', '2026-12-01', isoOf(dayAt(0))); });
  t.refused(todayUp, /only up to yesterday/);
  const todayUp2 = t.step('Refused: To date is today (Bank Statement Upload page)', function () { return epfFinanceImportBankStatementBridge(t.token, csv64([dmyOf(dayAt(0)) + ',DRYRUN MADEUP T,,50,1050']), 'dryrun-today.csv', 'CSV', 'Bank', { fromDate: '2026-12-01', toDate: isoOf(dayAt(0)) }); });
  t.refused(todayUp2, /only up to yesterday/);
  const pageGap = t.step('Refused: the Bank Statement Upload page leaves dates out', function () { return epfFinanceImportBankStatementBridge(t.token, csv64(['03-12-2026,DRYRUN MADEUP T,,50,1050']), 'dryrun-gap.csv', 'CSV', 'Bank', { fromDate: '2026-12-02', toDate: isoOf(dayAt(1)) }); });
  t.refused(pageGap, /Dates missing: 01-12-2026/);
  t.check('a statement file that ended early can be continued from its last bank line', upInfo().earliestFrom === '2026-11-04' && upInfo().nextFrom === '2026-12-01', JSON.stringify(upInfo()));
  t.check('the last day offered is yesterday', upInfo().lastDay === isoOf(dayAt(1)) && upInfo().months.every(function (m) { return m.to <= isoOf(dayAt(1)); }), JSON.stringify(upInfo().lastDay));
  // Another bank account follows the same dates.
  const kccUp = function (from, to, line) { return epfFinanceImportBankStatementBridge(t.token, csv64([line]), 'dryrun-kcc.csv', 'CSV', 'KCC Bank', { fromDate: from, toDate: to }); };
  t.ok(t.step('Another bank: first statement 01-12 to 05-12', function () { return kccUp('2026-12-01', '2026-12-05', '03-12-2026,DRYRUN MADEUP K,,10,10'); }));
  t.refused(t.step('Another bank: refused when a day is left out', function () { return kccUp('2026-12-07', '2026-12-08', '07-12-2026,DRYRUN MADEUP K2,,10,20'); }), /Dates missing: 06-12-2026/);
  t.refused(t.step('Another bank: refused for days already uploaded', function () { return kccUp('2026-12-05', '2026-12-08', '07-12-2026,DRYRUN MADEUP K2,,10,20'); }), /already uploaded \(saved up to 05-12-2026\)/);
  t.refused(t.step('Another bank: refused for today', function () { return kccUp('2026-12-06', isoOf(dayAt(0)), '07-12-2026,DRYRUN MADEUP K2,,10,20'); }), /only up to yesterday/);
  // An upload made before this rule, with the day it was made on as To date.
  const noonLine = dmyOf(dayAt(1)) + ',DRYRUN MADEUP NOON,,100,1100';
  const oldRule = t.step('Upload up to yesterday, then noted as made yesterday at noon (as the old rule allowed)', function () {
    const res = epfCbUploadRange(t.token, csv64([noonLine]), 'dryrun-dec.csv', 'CSV', '2026-12-01', isoOf(dayAt(1))); // any later month too
    // The reset is taken as done two days ago here, before that upload.
    const st = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, false);
    epfSetRecordFields_(st, st.records.filter(function (r) { return String(epfReadCell_(r, 'Setting Name')) === 'PNB_RESET_AT'; }).pop(), { 'Setting Value': isoOf(dayAt(2)) + 'T22:20:00+05:30' });
    epfCacheDirty_();
    const log = epfFinanceReadExternalTable_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', true).archive.spreadsheet.getSheetByName('Statement Upload Log'));
    epfSetRecordFields_(log, log.records[log.records.length - 1], { 'Uploaded At': new Date(dayAt(1).getTime() + 12 * 3600000) });
    return res;
  });
  t.ok(oldRule);
  t.check('that unfinished day is asked for again', upInfo().nextFrom === isoOf(dayAt(1)), JSON.stringify(upInfo()));
  const rest = t.step('The same day uploaded again: only its later line is added', function () { return epfCbUploadRange(t.token, csv64([noonLine, dmyOf(dayAt(1)) + ',DRYRUN MADEUP EVENING,,40,1140']), 'dryrun-dec2.csv', 'CSV', isoOf(dayAt(1)), isoOf(dayAt(1))); });
  t.ok(rest);
  t.check('one new bank line, the noon line skipped', (rest.result || {}).saved === 1 && /skipped: 1/.test((rest.result || {}).message || ''), JSON.stringify((rest.result || {}).message));
  t.check('nothing more to upload today', !upInfo().next && upInfo().coveredToIso === isoOf(dayAt(1)), JSON.stringify(upInfo()));
  const more = t.step('Refused: a further upload today', function () { return epfCbUploadRange(t.token, csv64([noonLine]), 'dryrun-dec3.csv', 'CSV', isoOf(dayAt(1)), isoOf(dayAt(1))); });
  t.refused(more, /Nothing more can be uploaded today/);
  const again = t.step('The same EMI bank line, uploaded again after the reset, can be recorded', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 10), amount: 3000, ref: '690000000901', narration: 'UPI/CR/690000000901/DRYRUN BETA/MADEUPBANK/9000000002@ybl', batch: 'DRYRUN-BATCH-AGAIN' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: id, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] }] });
  });
  t.ok(again);
  t.check('not refused as "uploaded twice" (the old copy was set aside by the reset)', !/uploaded twice/.test(JSON.stringify(again.result || {})), JSON.stringify(again.result || {}).slice(0, 300));
  t.check('recorded once: one new Journal entry for ₹3,000 into PNB', t.added(again, EPF_PORTAL_SHEETS.JOURNAL).some(function (a) { return a.fields['Account Name'] === 'Bank' && Number(a.fields['Debit']) === 3000; }));
  const stale = t.step('An old copy still marked recorded, but its entry reversed, does not block the new line', function () {
    const oldId = epfDryBankLine_({ date: epfDryDate_(2026, 11, 12), amount: 525, ref: '690000000902', narration: 'UPI/CR/690000000902/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis', batch: 'DRYRUN-BATCH-OLD' });
    const tables = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false);
    const oldRow = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID')) === oldId; });
    epfFinanceSetBankReconciliationRecord_(tables, oldRow, { 'Status': 'RECONCILED', 'Matched Portal Intimation ID': 'JRN-DRYRUN-GONE' });
    const newId = epfDryBankLine_({ date: epfDryDate_(2026, 11, 12), amount: 525, ref: '690000000902', narration: 'UPI/CR/690000000902/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis', batch: 'DRYRUN-BATCH-NEW' });
    const t2 = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false);
    return epfCbOtherCopyProblem_(t2, t2.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID')) === newId; }));
  });
  t.check('no "uploaded twice" refusal when the other copy\'s entries are not live', stale.result === '', JSON.stringify(stale.result || stale.error));
  // The payout's bank line comes again in the re-uploaded statement.
  const back = t.step('Re-uploaded payout line → "Put back the loan payout"', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 25), amount: 50000, dir: 'DEBIT', ref: 'DRYRUN-NEFT-RA', narration: 'NEFT DR DRYRUN ALPHA LOAN', batch: 'DRYRUN-BATCH-R' });
    epfDrySnapshot_();
    const book = epfAdminCashBankBook(t.token, '', '');
    const p = (book.resetPayouts || []).find(function (x) { return x.amount === 50000; });
    if (!p) throw new Error('The reset payout is not offered.');
    return epfAdminCashBankAction(t.token, { action: 'RESTORE_PAYOUT', bankRowId: id, resetId: p.id });
  });
  t.ok(back);
  t.balanced(back);
  t.check('ALPHA\'s loan is active again with ₹50,000', t.changed(back, EPF_PORTAL_SHEETS.LOANS, 'Loan Status').some(function (c) { return c.to === 'ACTIVE'; }) &&
    t.changed(back, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.to) === 50000; }), JSON.stringify(t.changed(back, EPF_PORTAL_SHEETS.LOANS)));
  t.check('the register line is marked RESTORED', t.changed(back, 'PNB Reset Register', 'Status').some(function (c) { return c.to === 'RESTORED'; }));
}

/* ---------- audit of accounted records (AuditReview.js) ---------- */
function epfDryScAuditRealloc_(t) {
  let plan, lB, lA, token2, aud;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    epfDryMember_(EPF_DRY_MEMBER_B_, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_B_);
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': 'L DRYRUN ALPHA MADEUP', 'Group Name': 'Loans & Advances (Asset)', 'Member ID': EPF_DRY_MEMBER_A_, 'Opening Dr': 50000, 'Opening Cr': 0 });
    lB = epfDryBankLine_({ date: epfDryDate_(2026, 11, 10), amount: 3150, ref: '690000000801', narration: 'UPI/CR/690000000801/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    lA = epfDryBankLine_({ date: epfDryDate_(2026, 11, 12), amount: 5525, ref: '690000000802', narration: 'UPI/CR/690000000802/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' });
    token2 = epfDryAdminToken_('DRYRUN-ADMIN-2');
    aud = epfDryAuditorToken_();
  });
  // Recorded (wrongly) by the office: Beta's ₹3,150 as 30 shares; Alpha's ₹5,525 as ₹5,000 loan + 5 shares.
  const rec = t.step('Office records the two bank lines (Beta as shares, Alpha as loan + shares)', function () {
    const a = epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lB, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'SHARES', amount: 3150 }] });
    if (!a.success) return a;
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: lA, lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'TALLY_LOAN', amount: 5000 }, { type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 525 }] }] });
  }, true);
  t.ok(rec, 'both lines recorded');
  const who = t.step('Audit Cell sign-in: who am I, and an ordinary administrator screen', function () {
    const w = epfAdminWhoAmI(aud);
    const tryIt = function (fn) { try { return fn(); } catch (e) { return { success: false, message: String(e && e.message || e) }; } };
    const cb = tryIt(function () { return epfAdminCashBankAction(aud, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: lB, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'SHARES', amount: 3150 }] }); });
    const pv = tryIt(function () { return epfReviewPaymentIntimation(aud, 'PI-NONE', 'VERIFIED', 'test', 'INTIMATION'); });
    return { success: true, role: w.role, cb: cb, pv: pv };
  });
  t.check('the Audit Cell sign-in is the role AUDITOR', who.result && who.result.role === 'AUDITOR', JSON.stringify(who.result));
  t.check('the Audit Cell cannot use other administrator screens (Cash & Bank, Payment Verification)', who.result && who.result.cb && who.result.cb.success === false && /Audit Cell sign-in/.test(who.result.cb.message) && who.result.pv && who.result.pv.success === false && /Audit Cell sign-in/.test(who.result.pv.message) && !t.added(who, EPF_PORTAL_SHEETS.JOURNAL).length, JSON.stringify(who.result));
  const list = t.step('Audit of Accounted Records: the list (Audit Cell)', function () { return epfAdminAuditList(aud, {}); });
  t.ok(list);
  const rows = (list.result && list.result.rows) || [];
  const rB = rows.find(function (r) { return r.memberId === EPF_DRY_MEMBER_B_; }), rA = rows.find(function (r) { return r.memberId === EPF_DRY_MEMBER_A_; });
  t.check('both receipts are listed as "Not yet audited", with their bank line', rB && rA && rB.status === 'OPEN' && rA.status === 'OPEN' && rB.bank.indexOf(lB) === 0 && rA.bank.indexOf(lA) === 0, JSON.stringify(rows));
  t.check('opening the list changes nothing', !list.changes.some(function (c) { return c.added.length || c.changed.length; }));
  if (!rB || !rA) return;
  const open = t.step('Open Beta’s record: complete record', function () { return epfAdminAuditRecord(aud, rB.key); });
  t.ok(open);
  const o = open.result || {};
  t.check('it shows the Journal lines, the member’s submission, the share rows and the bank line', (o.journal || []).length >= 2 && (o.submission || []).length === 1 && (o.shares || []).length === 1 && (o.record.bankLines || []).length === 1, JSON.stringify({ j: (o.journal || []).length, s: (o.submission || []).length, sh: (o.shares || []).length }));
  t.check('it can be reallocated, and Beta’s loan is offered', o.canReallocate && JSON.stringify(o.memberNow || {}).indexOf(plan) >= 0, o.reallocBlock);
  const adminVer = t.step('Refused: an administrator cannot decide an audit', function () { return epfAdminAuditVerify(t.token, rB.key, { checks: ['AMOUNT', 'MEMBER', 'HEADS', 'DETAIL'], remark: 'Looked at the bank statement' }); });
  t.refused(adminVer, /second step/);
  const noTick = t.step('Refused: "Verified – correct" without ticking what was checked', function () { return epfAdminAuditVerify(aud, rB.key, { checks: ['AMOUNT'], remark: 'Looked at the bank statement' }); });
  t.refused(noTick, /Tick what you checked/);
  const lines = [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3150, loanRef: plan }];
  const input = { key: rB.key, sig: o.record.sig, category: 'SHARE_TO_EMI', justification: 'Member wrote on 15-11-2026 that this was the November EMI, not a share contribution; no share application exists.', evidence: 'Member letter 15-11-2026; UPI narration', lines: lines };
  const free = t.step('Nothing written as reason and ₹3,000 of ₹3,150 named: not stopped, the rest goes to Suspense', function () { return epfAdminAuditReallocTest(aud, { key: input.key, sig: input.sig, lines: [Object.assign({}, lines[0], { amount: 3000 })] }); });
  t.check('it goes through with ₹150 in Suspense', free.result && free.result.ok && (free.result.summary.journal.find(function (j) { return j.account === 'Suspense Account'; }) || {}).net === -150, JSON.stringify(free.result));
  const bad = t.step('Refused: more than the amount received', function () { return epfAdminAuditReallocTest(aud, Object.assign({}, input, { lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 4000, loanRef: plan }] })); });
  t.refused(bad, /adds up to/);
  const test = t.step('Test run: ₹3,150 to Beta’s loan instead of shares', function () { return epfAdminAuditReallocTest(aud, input); });
  t.check('the test run went through', test.result && test.result.success && test.result.ok, test.result && test.result.message);
  const sum = (test.result && test.result.summary) || { journal: [], registers: [] };
  const acc = function (name) { return sum.journal.find(function (j) { return j.account === name; }) || { net: 0 }; };
  t.check('test run: Share Capital back (Dr ₹3,000) and Share Fee Income back (Dr ₹150)', acc('Share Capital').net === 3000 && acc('Share Fee Income').net === 150, JSON.stringify(sum.journal));
  t.check('test run: Loans Receivable / Interest credited ₹3,150 in all, Bank unchanged', Math.abs(acc('Bank').net) < 0.01 && Math.abs(acc('Loans Receivable').net + acc('Interest Income').net + 3150) < 0.01, JSON.stringify(sum.journal));
  t.check('the test run changed nothing real', !test.changes.some(function (c) { return c.added.length || c.changed.length; }), epfDryChangesText_(test.changes, 3).join(' | '));
  const adminRe = t.step('Refused: an administrator cannot reallocate', function () { return epfAdminAuditReallocate(t.token, input); });
  t.refused(adminRe, /Only the Audit Cell/);
  const mails = EPF_DRY_RUN_.emails.length;
  const go = t.step('The Audit Cell reallocates: final, no second approval', function () { return epfAdminAuditReallocate(aud, input); });
  t.ok(go);
  t.balanced(go);
  const j = t.journal(go);
  t.check('Bank in the Journal nets to zero (the money itself does not move)', Math.abs(((j['Bank'] || {}).dr || 0) - ((j['Bank'] || {}).cr || 0)) < 0.01, JSON.stringify(j['Bank']));
  t.check('the share purchase row is voided', t.changed(go, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, 'Verification Status').some(function (c) { return /void|revers/i.test(String(c.to)); }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS)));
  t.check('a loan repayment row is written for ' + plan, t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).some(function (a) { return a.fields['Loan Account ID'] === plan; }));
  t.check('the bank line is linked again, now to the new payment', t.changed(go, 'Reconciliation Queue', 'Matched Portal Intimation ID').some(function (c) { return /^PI-/.test(String(c.to)) && c.to !== c.from; }), JSON.stringify(t.changed(go, 'Reconciliation Queue')));
  t.check('the register says REALLOCATED and lists the new record', t.added(go, EPF_AUDIT_SHEET_).some(function (a) { return a.fields['Decision'] === 'REALLOCATED'; }) && t.added(go, EPF_AUDIT_SHEET_).some(function (a) { return a.fields['Decision'] === 'NEW_FROM_REALLOCATION'; }));
  t.check('no email to the member', EPF_DRY_RUN_.emails.length === mails, JSON.stringify(EPF_DRY_RUN_.emails.slice(mails)));
  t.check('logged as a REALLOCATE request, DONE, reviewed by "Audit Cell – final"', t.added(go, EPF_MT_REQ_SHEET_).some(function (a) { return a.fields['Action'] === 'REALLOCATE' && a.fields['Status'] === 'DONE' && /Audit Cell – final/.test(a.fields['Reviewed By']); }), JSON.stringify(t.added(go, EPF_MT_REQ_SHEET_).map(function (a) { return a.fields['Status'] + ' ' + a.fields['Reviewed By']; })));
  const after = t.step('The list again', function () { return epfAdminAuditList(aud, {}); });
  const rows2 = (after.result && after.result.rows) || [];
  t.check('the old record is gone; the new one says "Recorded by audit reallocation – to verify"', !rows2.some(function (r) { return r.key === rB.key; }) && rows2.some(function (r) { return r.memberId === EPF_DRY_MEMBER_B_ && r.status === 'NEW_FROM_REALLOCATION'; }), JSON.stringify(rows2.map(function (r) { return r.key + ':' + r.status; })));

  const newB = rows2.find(function (r) { return r.memberId === EPF_DRY_MEMBER_B_; });
  const ver = t.step('Verify the new record (all checks ticked, remark)', function () { return epfAdminAuditVerify(aud, newB && newB.key, { checks: ['AMOUNT', 'MEMBER', 'HEADS', 'DETAIL', 'DOCS'], remark: 'EMI for November as per member letter; bank line agrees.' }); });
  t.ok(ver);
  t.check('the register has a VERIFIED row with the ticks', t.added(ver, EPF_AUDIT_SHEET_).some(function (a) { return a.fields['Decision'] === 'VERIFIED' && /✓/.test(a.fields['Checks']); }));
  const later = t.step('A loan payment with a later loan payment goes to Suspense: the later one stays, balances follow', function () {
    const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, 25), amount: 3000, ref: '690000000803', narration: 'UPI/CR/690000000803/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
    const r = epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_B_, purpose: 'LOAN', amount: 3000, loanRef: plan }] });
    if (!r.success) return r;
    epfDrySnapshot_(); epfCacheDirty_();
    const o2 = epfAdminAuditRecord(aud, newB.key);
    return epfAdminAuditReallocate(aud, { key: newB.key, sig: o2.record && o2.record.sig, category: 'EMI_TO_SHARE', justification: 'Testing that a loan payment with later loan payments can be corrected.', evidence: 'Made-up test',
      lines: [{ type: 'LEDGER', ledger: 'Suspense Account', amount: newB.amount }] });
  });
  t.ok(later);
  t.balanced(later);
  const lt = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified'; });
  const lnB = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.find(function (r) { return epfReadCell_(r, 'Loan Account ID') === plan; });
  const j3 = t.journal(later), r3 = lt[lt.length - 1];
  t.check('only the later payment is left on the loan, with its own date and amount, and its balance equals the loan', lt.length === 1 && Number(epfReadCell_(r3, 'Total Amount')) === 3000 && Math.abs(epfReadCell_(r3, 'New Outstanding Principal') - epfReadCell_(lnB, 'Outstanding Principal')) < 0.02, JSON.stringify(r3));
  t.check('the loan owes again exactly what that payment had paid', Math.abs(Number(epfReadCell_(lnB, 'Outstanding Principal')) + Number(epfReadCell_(r3, 'Principal Amount')) - 100000) < 0.02 && (j3['Suspense Account'] || {}).cr === 3150, JSON.stringify([epfReadCell_(lnB, 'Outstanding Principal'), j3]));
  t.check('the answer names the loan balance before and after', /before, .* after/.test(later.result && later.result.message || ''), later.result && later.result.message);

  // Alpha: wrong split (Tally-style Cash & Bank entry) → ₹4,475 loan + 10 shares.
  const oa = t.step('Open Alpha’s record', function () { return epfAdminAuditRecord(aud, rA.key); });
  const query = t.step('Raise a query on it, and the office answers', function () {
    const q = epfAdminAuditQuery(aud, rA.key, 'Member says 10 shares were asked for; please show the request.');
    if (!q.success) return q;
    const reg = epfAdminAuditRegister(aud);
    const qq = (reg.rows || []).find(function (r) { return r['Decision'] === 'QUERY' && r['Record Key'] === rA.key; });
    return epfAdminAuditAnswer(token2, qq && qq['Audit ID'], 'Share request form seen: 10 shares asked, office entered 5 by mistake.');
  });
  t.ok(query);
  const st = t.step('Status of Alpha’s record (administrator view)', function () { return epfAdminAuditList(t.token, { member: EPF_DRY_MEMBER_A_ }); });
  t.check('it shows "Query answered – to close"', ((st.result && st.result.rows) || []).some(function (r) { return r.key === rA.key && r.status === 'ANSWERED'; }));
  const inA = { key: rA.key, sig: oa.result && oa.result.record.sig, category: 'WRONG_SPLIT', justification: 'Share request form asks for 10 shares (₹1,050); only 5 were entered, the rest went to the loan.', evidence: 'Share request form; office answer to the query',
    lines: [{ type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'TALLY_LOAN', amount: 4475 }, { type: 'MEMBER', memberId: EPF_DRY_MEMBER_A_, purpose: 'SHARES', amount: 1050 }] };
  const goA = t.step('The Audit Cell reallocates Alpha’s receipt (final)', function () { return epfAdminAuditReallocate(aud, inA); });
  t.ok(goA);
  t.balanced(goA);
  const jA = t.journal(goA);
  t.check('loan: ₹5,000 back, ₹4,475 credited; shares: ₹500 back, ₹1,000 credited', (jA['Loans Receivable'] || {}).dr === 5000 && (jA['Loans Receivable'] || {}).cr === 4475 && (jA['Share Capital'] || {}).dr === 500 && (jA['Share Capital'] || {}).cr === 1000, JSON.stringify(jA));
  t.check('new IDs for the new entries (the reversed ones are kept as they were)', t.added(goA, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER).length === 1 && !t.changed(goA, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, 'Principal Repaid').length);
  t.check('the old loan ledger and share rows are marked REVERSED', t.changed(goA, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, 'Verification Status').some(function (c) { return c.to === 'REVERSED'; }) && t.changed(goA, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, 'Verification Status').some(function (c) { return c.to === 'REVERSED'; }));
}


function epfDryRunRemoveFile() { return epfDryRunOne_('epfDryRunRemoveFile'); }
function epfDryRunMoneyMove() { return epfDryRunOne_('epfDryRunMoneyMove'); }
function epfDryRunShareCheck() { return epfDryRunOne_('epfDryRunShareCheck'); }
function epfDryRunBankLinePieces() { return epfDryRunOne_('epfDryRunBankLinePieces'); }
function epfDryRunMemberMove() { return epfDryRunOne_('epfDryRunMemberMove'); }
function epfDryRunAuditNames() { return epfDryRunOne_('epfDryRunAuditNames'); }
// One bank payment, all its pieces; and the Audit Cell moves anything at once (BankLineCheck.js, AuditReview.js).
function epfDryScBankPieces_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, S = EPF_PORTAL_SHEETS, r2 = epfCbRound_;
  let aud, line, plan;
  const L = {}, put = function (key, m, d, amount, ref, who) { L[key] = epfDryBankLine_({ date: epfDryDate_(2026, m, d), amount: amount, ref: ref, narration: 'UPI/CR/' + ref + '/DRYRUN/MADEUPBANK/' + who.replace('CS', '') + '@ybl' }); };
  const rec = function (key, lines) { const r = epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: L[key], splits: lines }); if (!r.success) throw new Error(key + ': ' + r.message); epfCacheDirty_(); };
  const linked = function (key) { epfCacheDirty_(); const q = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false); return String(epfReadCell_(q.records.find(function (r) { return epfReadCell_(r, 'Reconciliation ID') === L[key]; }), 'Matched Portal Intimation ID')); };
  const relink = function (key, ids) { epfCacheDirty_(); const q = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false); epfFinanceSetBankReconciliationRecord_(q, q.records.find(function (r) { return epfReadCell_(r, 'Reconciliation ID') === L[key]; }), { 'Status': 'MATCHED_BOOK', 'Reconciliation Decision': 'MATCHED', 'Matched Portal Intimation ID': ids }); epfCacheDirty_(); };
  const list = function () { epfCacheDirty_(); return epfAdminAuditList(aud, {}); };
  const of = function (key, l) { return ((l || list()).lineCheck || []).find(function (x) { return x.id === L[key]; }); };
  const bank = function () { epfCacheDirty_(); return r2(epfCbJournalEntries_().reduce(function (s, e) { return s + (e.move.PNB || 0); }, 0)); };
  const M = function (who, purpose, amount, more) { return Object.assign({ type: 'MEMBER', memberId: who, purpose: purpose, amount: amount }, more || {}); };
  epfDrySetup_(t, function () {
    aud = epfDryAuditorToken_(); epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); plan = epfDryPortalLoan_(B);
    put('SHORT', 12, 11, 625, '710000000001', A); put('FEE', 10, 12, 100, '710000000002', B); put('OVER', 11, 5, 525, '710000000003', B); put('NAME', 11, 6, 100, '710000000004', A); put('GOOD', 11, 7, 1050, '710000000005', B); put('LOAN', 11, 9, 5000, '710000000006', B);
    // As the owner saw it: ₹625 received, only ₹525 of it recorded.
    epfDryJournal_('JRN-BL-1', { date: epfDryDate_(2026, 12, 11), sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BL-1', memberId: A, lines: [['Bank', 525, 0], ['Share Capital', 0, 500], ['Share Fee Income', 0, 25]] });
    epfDryJournal_('JRN-BL-4', { date: epfDryDate_(2026, 11, 6), sourceType: 'CASHBANK_RECEIPT', sourceId: 'BL-4', lines: [['Bank', 100, 0], ['Loan Processing Fee Income', 0, 100]] });
    epfDryJournal_('JRN-BL-3', { date: epfDryDate_(2026, 11, 20), sourceType: 'CASHBANK_RECEIPT', sourceId: 'BL-3', memberId: B, lines: [['Bank', 100, 0], ['Other Incomes', 0, 100]] });
    epfDryJournal_('JRN-BL-9', { date: epfDryDate_(2026, 11, 8), sourceType: 'CASHBANK_RECEIPT', sourceId: 'BL-9', memberId: A, lines: [['Cash in Hand', 100, 0], ['Loan Processing Fee Income', 0, 100]] });
  });
  t.ok(t.step('Six bank payments recorded, three of them not right', function () {
    rec('FEE', [M(B, 'MEMBERSHIP_FEE', 100)]); rec('OVER', [M(B, 'SHARES', 525)]); rec('GOOD', [M(B, 'SHARES', 1050)]); rec('LOAN', [M(B, 'LOAN', 5000, { loanRef: plan })]);
    relink('SHORT', 'JRN-BL-1'); relink('NAME', 'JRN-BL-4'); relink('OVER', linked('OVER') + ', JRN-BL-3');
    const q = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false); epfFinanceSetBankReconciliationRecord_(q, q.records.find(function (r) { return epfReadCell_(r, 'Reconciliation ID') === L.NAME; }), { 'Member ID': A }); epfCacheDirty_();
    return { success: true };
  }));
  const first = t.step('The portal finds them by itself', list); t.ok(first);
  const l1 = first.result, s1 = of('SHORT', l1) || {}, o1 = of('OVER', l1) || {}, n1 = of('NAME', l1) || {};
  t.check('₹100 of the ₹625 is recorded nowhere, proposed as membership fee', s1.diff === 100 && s1.kinds.join() === 'SHORT' && s1.guess === 'MEMBERSHIP_FEE' && s1.memberId === A, JSON.stringify(s1));
  t.check('too much recorded, another date, and a fee without a member are listed too; the right ones are not', o1.diff === -100 && o1.kinds.indexOf('OVER') === 0 && o1.kinds.indexOf('DATE') > 0 && (n1.kinds || []).join() === 'NAME' && !of('GOOD', l1) && !of('FEE', l1), JSON.stringify([o1.kinds, n1, l1.lineCheck.length]));
  t.check('the record in the list says so', l1.rows.some(function (r) { return r.key === 'JRN-BL-1' && /recorded nowhere/.test(r.bankNote) && r.bankFix === L.SHORT; }), JSON.stringify(l1.rows.map(function (r) { return [r.key, r.bankNote]; })));
  const b0 = bank();
  const fix = t.step('Put it right: the ₹525 stays, ₹100 is the membership fee', function () { return epfAdminBankLineFix(aud, { bankRowId: L.SHORT, sig: s1.sig, keep: ['JRN-BL-1'], lines: [M(A, 'MEMBERSHIP_FEE', 100)] }); });
  t.ok(fix); t.balanced(fix);
  epfCacheDirty_();
  const fee = epfCbJournalEntries_().filter(function (e) { return e.memberId === A && e.heads.some(function (h) { return h.account === 'Membership Fee Income'; }); });
  t.check('only ₹100 more, on the bank’s date, for the member; nothing left to fix', bank() === r2(b0 + 100) && fee.length === 1 && epfRsDay_(fee[0].date) === '11-12-2026' && !of('SHORT') && !t.changed(fix, S.JOURNAL).length, JSON.stringify([bank(), b0, fee.length, of('SHORT')]));
  const again = t.step('Refused: the same press a second time', function () { return epfAdminBankLineFix(aud, { bankRowId: L.SHORT, sig: s1.sig, keep: ['JRN-BL-1'], lines: [M(A, 'MEMBERSHIP_FEE', 100)] }); }); t.refused(again, /Load the list again/);
  t.ok(t.step('The entry that does not belong is taken off the line', function () { return epfAdminBankLineFix(aud, { bankRowId: L.OVER, sig: o1.sig, keep: o1.pieces.filter(function (p) { return p.id !== 'JRN-BL-3'; }).map(function (p) { return p.id; }), lines: [] }); }));
  t.ok(t.step('The fee gets its member', function () { return epfAdminBankLineFix(aud, { bankRowId: L.NAME, sig: n1.sig, name: 'JRN-BL-4' }); }));
  t.check('the list is empty', list().lineCheck.length === 0, JSON.stringify(list().lineCheck));

  // The Audit Cell is never stopped.
  const page = t.step('A record shows what belongs with it', function () { return epfAdminAuditRecord(aud, 'JRN-BL-1'); }); t.ok(page);
  t.check('the other part of the same bank payment stands first', (page.result.related || []).length >= 3 && page.result.related[0].same && page.result.related[0].amount === 100 && !page.result.related[1].same, JSON.stringify(page.result.related));
  const rows = list().rows, loanRec = rows.find(function (r) { return r.amount === 5000; }), feeRec = rows.find(function (r) { return r.bank.indexOf(L.FEE) === 0; });
  const sigOf = function (key) { epfCacheDirty_(); return epfAdminAuditRecord(aud, key).record.sig; };
  const mv = t.step('Reallocate without any reason: a membership fee becomes the loan', function () { return epfAdminAuditReallocate(aud, { key: feeRec.key, sig: sigOf(feeRec.key), lines: [M(B, 'LOAN', 100, { loanRef: plan })] }); });
  t.ok(mv); t.balanced(mv);
  const loan5 = t.step('₹5,000 of the loan written as shares: 45 in whole groups, the rest kept as a part payment', function () { return epfAdminAuditReallocate(aud, { key: loanRec.key, sig: sigOf(loanRec.key), lines: [M(B, 'SHARES', 4900)] }); });
  t.ok(loan5); t.balanced(loan5);
  const j5 = t.journal(loan5);
  t.check('shares ₹4,500 + fee ₹225, ₹175 kept for shares, ₹100 in Suspense', (j5['Share Capital'] || {}).cr === 4500 && (j5['Member Payment Credits - Share Contribution'] || {}).cr === 175 && (j5['Suspense Account'] || {}).cr === 100, JSON.stringify(j5));
  const cash = t.step('Cash without a bank line: corrected at once, no second person', function () { return epfAdminPrepareCleanup(aud, { action: 'HEAD_MOVE', target: 'JRN-BL-9', to: 'MEMBERFEE', from: 'PROCFEE', amount: 100, member: A }); });
  t.ok(cash); t.balanced(cash);
  t.check('it is done and written in the register of requests', t.added(cash, EPF_MT_REQ_SHEET_).length === 1 && epfHmStandings_()('JRN-BL-9'), JSON.stringify(t.added(cash, EPF_MT_REQ_SHEET_)));
  const moved = t.step('A payment whose head was corrected before is reallocated all the same', function () {
    const g = epfCbJournalEntries_().find(function (e) { return linked('GOOD').indexOf(e.sourceId.replace(/-S\d+$/, '')) >= 0 || linked('GOOD').indexOf(e.id) >= 0; });
    const m = epfAdminPrepareCleanup(aud, { action: 'SHARES_TO_LOAN', target: g.id, loan: plan, memberId: B, share: 1000, fee: 50 }); if (!m.success) return m;
    const key = epfBlAuditKey_(g);
    return epfAdminAuditReallocate(aud, { key: key, sig: sigOf(key), lines: [{ type: 'LEDGER', ledger: 'Suspense Account', amount: 1050 }] });
  });
  t.ok(moved); t.balanced(moved);
  t.check('the money itself never moved', bank() === r2(b0 + 100), [bank(), b0].join());
  const no = t.step('Refused: other changes are still only approved by the Audit Cell', function () { return epfAdminPrepareCleanup(aud, { action: 'CANCEL_PENALTY', memberId: B, reason: 'Made-up reason here' }); }); t.refused(no, /prepared by an administrator/);
}

function epfDryScMemberMove_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = 'CS9000000003', S = EPF_PORTAL_SHEETS, get = epfReadCell_, r2 = epfCbRound_;
  let aud, planA, planB; const L = {};
  const line = function (key, m, d, amount, ref, debit) { L[key] = epfDryBankLine_({ date: epfDryDate_(2026, m, d), amount: amount, ref: ref, debit: !!debit, direction: debit ? 'Debit' : 'Credit', narration: 'UPI/CR/' + ref + '/DRYRUN ALPHA MADEUP/MADEUPBANK' }); };
  const queue = function (key) { epfCacheDirty_(); return epfFinanceBankQueueTables_('DRYRUN-ADMIN', false).records.find(function (r) { return get(r, 'Reconciliation ID') === L[key]; }); };
  const rec = function (key, who, purpose, amount, more) { const r = epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: L[key], splits: [Object.assign({ type: 'MEMBER', memberId: who, purpose: purpose, amount: amount }, more || {})] }); if (!r.success) throw new Error(key + ': ' + r.message); epfCacheDirty_(); };
  const total = function () { epfCacheDirty_(); return epfCbJournalEntries_().reduce(function (s, e) { return { p: r2(s.p + (e.move.PNB || 0)), c: r2(s.c + (e.move.CASH || 0)) }; }, { p: 0, c: 0 }); };
  const keyOf = function (key) { epfCacheDirty_(); const x = String(get(queue(key), 'Matched Portal Intimation ID')); return x; };
  const shares = function (who) { epfCacheDirty_(); return epfShareBalance_(who).shares; };
  const principal = function (plan) { epfCacheDirty_(); return Number(get(epfReadTable_(S.LOANS, true).records.find(function (r) { return get(r, 'Loan Account ID') === plan; }), 'Outstanding Principal')); };
  const move = function (target, member, more) { epfCacheDirty_(); return epfAdminMemberMove(aud, Object.assign({ target: target, member: member }, more || {})); };
  epfDrySetup_(t, function () {
    aud = epfDryAuditorToken_(); epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP');
    planA = epfDryPortalLoan_(A); planB = epfDryPortalLoan_(B);
    line('FEE', 10, 12, 100, '720000000001'); line('SH', 10, 14, 525, '720000000002'); line('LN', 10, 15, 5000, '720000000003'); line('LN2', 11, 15, 5000, '720000000004');
    epfDryJournal_('JRN-MM-CASH', { date: epfDryDate_(2026, 11, 8), sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'MM-CASH', memberId: A, lines: [['Cash in Hand', 1000, 0], ['Loans Receivable', 0, 1000]] });
    epfDryJournal_('JRN-MM-CFEE', { date: epfDryDate_(2026, 11, 9), sourceType: 'CASHBANK_RECEIPT', sourceId: 'MM-CFEE', memberId: A, description: 'Membership fee of ' + A + ' DRYRUN ALPHA MADEUP', lines: [['Cash in Hand', 100, 0], ['Membership Fee Income', 0, 100]] });
    epfDryJournal_('JRN-MM-FD', { date: epfDryDate_(2026, 11, 10), sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'MM-FD', memberId: A, lines: [['Bank', 9000, 0], ['Member Fixed Deposits', 0, 9000]] });
    epfDryJournal_('JRN-MM-OUT', { date: epfDryDate_(2026, 11, 11), sourceType: 'CASHBANK_LOAN_PAID', sourceId: 'MM-OUT', memberId: A, lines: [['Loans Receivable', 20000, 0], ['Bank', 0, 20000]] });
  });
  t.ok(t.step('Recorded for Alpha: a processing fee, shares, two loan payments', function () {
    rec('FEE', A, 'PROCFEE', 100); rec('SH', A, 'SHARES', 525); rec('LN', A, 'LOAN', 5000, { loanRef: planA }); rec('LN2', A, 'LOAN', 5000, { loanRef: planA }); return { success: true };
  }));
  const t0 = total(), fee0 = keyOf('FEE');
  const fee = t.step('The processing fee belongs to Beta: only the name changes', function () { return move(fee0, B); });
  t.ok(fee);
  epfCacheDirty_();
  const fe = epfCbJournalEntries_().find(function (e) { return e.id === fee0; });
  t.check('no posting; narration, member and bank line name Beta, who paid stays as the bank wrote it', !t.added(fee, S.JOURNAL).length && fe.memberId === B && /Fee of DRYRUN BETA MADEUP/.test(fe.description) && /UPI.CR.720000000001.DRYRUN ALPHA/.test(fe.description) && get(queue('FEE'), 'Member ID') === B && keyOf('FEE') === fee0, JSON.stringify([fe, get(queue('FEE'), 'Member ID')]));
  t.check('kept in the Audit Register with the old name', t.added(fee, EPF_AUDIT_SHEET_).some(function (a) { return a.fields['Decision'] === 'MEMBER_NAMED' && /ALPHA/.test(a.fields['Remark']); }));
  const cfee = t.step('A cash membership fee, by the member’s name', function () { return move('JRN-MM-CFEE', 'dryrun beta madeup'); });
  t.ok(cfee); epfCacheDirty_();
  t.check('the same for cash', epfCbJournalEntries_().find(function (e) { return e.id === 'JRN-MM-CFEE'; }).description === 'Membership fee of ' + B + ' DRYRUN BETA MADEUP · Fee of DRYRUN BETA MADEUP (' + B + ')', epfCbJournalEntries_().find(function (e) { return e.id === 'JRN-MM-CFEE'; }).description);

  const sa = shares(A), sb = shares(B);
  const look = t.step('Shares: the effect first', function () { return epfAdminMemberMovePreview(aud, { target: keyOf('SH'), member: B }); });
  t.ok(look); t.check('it says who and what', /DRYRUN ALPHA MADEUP.*DRYRUN BETA MADEUP/.test(look.result.text) && /525/.test(look.result.text), look.result.text);
  const sh = t.step('Shares moved', function () { return move(keyOf('SH'), B); }); t.ok(sh); t.balanced(sh);
  t.check('5 shares from Alpha to Beta, bank line on the new record', shares(A) === sa - 5 && shares(B) === sb + 5 && get(queue('SH'), 'Status') !== 'PENDING' && get(queue('SH'), 'Member ID') === B, JSON.stringify([shares(A), shares(B), queue('SH')]));
  t.check('who, from and to are kept', t.added(sh, EPF_MM_SHEET_).length === 1 && t.added(sh, EPF_MT_REQ_SHEET_).length === 1 && t.added(sh, EPF_AUDIT_SHEET_).some(function (a) { return a.fields['Decision'] === 'MEMBER_MOVED'; }));

  const owed = function (plan) { const l = epfReadTable_(S.LOANS, true).records.find(function (r) { return get(r, 'Loan Account ID') === plan; }); return r2(principal(plan) + (Number(get(l, 'Outstanding Interest')) || 0)); };
  const pa = principal(planA), pb = principal(planB), oa = owed(planA);
  const ln = t.step('A loan payment with a later payment after it', function () { return move(keyOf('LN'), B); }); t.ok(ln); t.balanced(ln);
  t.check('Alpha owes more, Beta less, nothing in Suspense', principal(planA) > pa + 1000 && principal(planB) < pb - 1000 && !/Suspense/.test(ln.result.message), JSON.stringify([pa, principal(planA), pb, principal(planB), ln.result.message]));
  const back = t.step('And back again', function () { return move(keyOf('LN'), A); }); t.ok(back); t.balanced(back);
  t.check('as before: principal and interest owed together', Math.abs(principal(planB) - pb) < 1 && Math.abs(owed(planA) - oa) < 1, JSON.stringify([oa, owed(planA), pb, principal(planB)]));

  const cash = t.step('Cash recorded on the loan', function () { return move('JRN-MM-CASH', B); }); t.ok(cash); t.balanced(cash);
  const j = t.journal(cash);
  t.check('still cash in hand, on Beta’s loan', (j['Cash in Hand'] || {}).dr === 1000 && !j.Bank && owed(planB) < pb - 100, JSON.stringify([j, owed(planB)]));
  const fd = t.step('A fixed deposit', function () { return move('JRN-MM-FD', B); }); t.ok(fd); t.balanced(fd);
  t.check('on Beta’s deposit', epfCbJournalEntries_().some(function (e) { return e.memberId === B && e.heads.some(function (h) { return h.account === 'Member Fixed Deposits' && h.amount === 9000; }); }));
  const none = t.step('A loan payment to a member without a loan is not stopped', function () { return move(keyOf('LN2'), C); }); t.ok(none); t.balanced(none);
  t.check('it stands in Suspense and says so', /Suspense/.test(none.result.message) && /no running loan/.test(none.result.message), none.result.message);
  const p2 = principal(planB), out = t.step('A loan paid out to the wrong member', function () { return move('JRN-MM-OUT', B); }); t.ok(out); t.balanced(out);
  t.check('on Beta’s loan now', principal(planB) > p2 + 19000, JSON.stringify([p2, principal(planB), out.result.message]));
  const t1 = total();
  t.check('bank and cash are exactly as before', t0.p === t1.p && t0.c === t1.c, JSON.stringify([t0, t1]));

  // The fee stands on a loan application of Alpha, while Beta's own fee still waits.
  let adm2;
  epfDrySetup_(t, function () {
    adm2 = epfDryAdminToken_('DRYRUN-ADMIN-2');
    [['LA-MM-A', A], ['LA-MM-B', B]].forEach(function (x) { epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': x[0], 'Member ID': x[1], 'Loan Type': 'Regular Loan', 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': 100000, 'Processing Fee Due': 100, 'Processing Fee Status': 'PENDING', 'Processing Fee Due Date': epfDryDate_(2026, 12, 31) }); });
    line('FA', 11, 20, 100, '720000000005');
    epfDryJournal_('JRN-MM-OFF', { date: epfDryDate_(2026, 11, 18), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-MM-OFF', memberId: A, reference: '720000000006', lines: [['Bank', 1200, 0], ['Interest Income', 0, 1200]] });
    epfDryReceipt_('RCP-MM-OFF', A, 1200, '720000000006');
  });
  t.ok(t.step('A fee paid on Alpha’s loan application', function () { rec('FA', A, 'FEE', 100, { applicationId: 'LA-MM-A' }); return { success: true }; }));
  const app = function (id) { const r = epfReadTable_(S.LOAN_APPLICATIONS, true).records.find(function (y) { return get(y, 'Application ID') === id; }); return get(r, 'Application Status') + ' ' + Number(get(r, 'Processing Fee Due')); };
  const fa = t.step('It was Beta’s fee', function () { return move(keyOf('FA'), B); }); t.ok(fa);
  t.check('due again for Alpha’s loan, received for Beta’s, nothing posted', app('LA-MM-A') === 'SANCTIONED_PENDING_PROCESSING_FEE 100' && app('LA-MM-B') === 'PROCESSING_FEE_RECEIVED 0' && !t.added(fa, S.JOURNAL).length, JSON.stringify([app('LA-MM-A'), app('LA-MM-B'), fa.result.message]));
  const fb = t.step('And back', function () { return move(keyOf('FA'), A); }); t.ok(fb);
  t.check('the applications too', app('LA-MM-B') === 'SANCTIONED_PENDING_PROCESSING_FEE 100' && app('LA-MM-A') === 'PROCESSING_FEE_RECEIVED 0');

  const wait = t.step('Admin-2 moves an office receipt: another person approves', function () { return epfAdminMemberMove(adm2, { target: 'JRN-MM-OFF', member: B }); }); t.ok(wait);
  t.check('nothing moved yet', !t.added(wait, S.JOURNAL).length && !!wait.result.requestId, JSON.stringify(wait.result));
  const yes = t.step('The Audit Cell approves', function () { return epfAdminDecideCleanup(aud, wait.result.requestId, 'APPROVE', 'Made-up approval'); }); t.ok(yes); t.balanced(yes);
  t.check('receipt voided for Alpha, on Beta’s account', t.changed(yes, S.RECEIPTS).some(function (c) { return JSON.stringify(c).indexOf('VOID') >= 0; }) && t.added(yes, EPF_MM_SHEET_).length === 1, JSON.stringify(yes.result));
  t.refused(t.step('Refused: the same member', function () { return move(keyOf('SH'), B); }), /already in the name/);
  t.refused(t.step('Refused: Admin-1', function () { return epfAdminMemberMove(t.token, { target: keyOf('SH'), member: A }); }), /second step/);
}
function epfDryScAuditNames_(t) {
  const B = EPF_DRY_MEMBER_B_, A = EPF_DRY_MEMBER_A_, S = EPF_PORTAL_SHEETS, get = epfReadCell_;
  let planB, planA, aud, admin1;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    planB = epfDryPortalLoan_(B, { 'EMI Amount': 10000 });
    planA = epfDryPortalLoan_(A, { 'Outstanding Principal': 20000, 'Opening Principal': 20000, 'EMI Amount': 5000 });
    aud = epfDryAuditorToken_(); admin1 = t.token;
  });
  let ref = 690000000900;
  const pay = function (who, plan, m, d, amount, purpose) {
    const digits = who.replace('CS', ''), id = epfDryBankLine_({ date: epfDryDate_(2026, m, d), amount: amount, ref: String(++ref), narration: 'UPI/CR/' + ref + '/DRYRUN/MADEUPBANK/' + digits + '@ybl' });
    const r = epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: id, splits: [{ type: 'MEMBER', memberId: who, purpose: purpose || 'LOAN', amount: amount, loanRef: purpose ? '' : plan }] });
    if (!r.success) throw new Error(r.message);
  };
  const rows = function (who) { epfCacheDirty_(); return (epfAdminAuditList(aud, { member: who }).rows || []); };
  const tx = function (plan) { return epfReadTable_(S.LOAN_TRANSACTIONS, true).records.filter(function (r) { return get(r, 'Loan Account ID') === plan && epfNormalize_(get(r, 'Verification Status')) === 'verified'; }); };
  const loan = function (plan) { return epfReadTable_(S.LOANS, true).records.find(function (r) { return get(r, 'Loan Account ID') === plan; }); };
  const money = function (plan) { return JSON.stringify(tx(plan).map(function (r) { return ['Transaction Date', 'Total Amount', 'Principal Amount', 'Interest Amount', 'New Outstanding Principal', 'New Outstanding Interest'].map(function (f) { return String(get(r, f)); }); }).concat([[get(loan(plan), 'Outstanding Principal'), get(loan(plan), 'Outstanding Interest'), get(loan(plan), 'Loan Status')]])); };
  t.ok(t.step('Beta: three loan payments (recorded as part payments) and shares; Alpha: ₹5,000, then the loan is closed', function () {
    pay(B, planB, 10, 3, 10000); pay(B, planB, 11, 3, 10000); pay(B, planB, 12, 1, 1050, 'SHARES'); pay(B, planB, 12, 1, 10000);
    const lt = epfReadTable_(S.LOAN_TRANSACTIONS, true);
    lt.records.forEach(function (r) { epfSetRecordFields_(lt, r, { 'Transaction Type': 'Part Payment', 'EMI Month': '', 'EMI Months': '', 'EMI Month Allocation Details': '{}' }); });
    ['PAYMENT_ALLOCATIONS', 'PAYMENT_INTIMATIONS'].forEach(function (s) { const p = epfReadTable_(S[s], true); p.records.forEach(function (r) { if (epfIsLoanRepaymentPaymentType_(get(r, 'Payment Category'))) epfSetRecordFields_(p, r, { 'Payment Category': 'Part Payment of Loan' }); }); });
    pay(A, planA, 10, 6, 5000);
    const o = epfSmartPaymentOptions_(A, '2026-12-21').loans[0];
    pay(A, planA, 12, 21, epfCbRound_(o.payoff));
    return { success: true };
  }, true), 'recorded');
  t.check('Alpha’s loan is closed', /closed/i.test(get(loan(planA), 'Loan Status')), String(get(loan(planA), 'Loan Status')));
  const list = rows(B), first = list[0], keep = money(planB);
  t.check('the list names each loan payment', first.loanName === 'Part payment' && list.filter(function (r) { return r.loanName === 'Part payment'; }).length === 3, JSON.stringify(list.map(function (r) { return r.loanName; })));
  const refused = t.step('Admin-1 cannot rename', function () { return epfAdminAuditRename(admin1, [first.key], 'EMI', ''); });
  t.refused(refused, /second step/);
  const open = epfAdminAuditRecord(aud, first.key);
  t.check('the record offers October 2026 for it', open.naming.can && open.naming.month === '2026-10' && open.naming.now === 'Part payment', JSON.stringify(open.naming));
  const same = t.step('Reallocate with the money staying on the loan: the portal points to the name', function () { return epfAdminAuditReallocTest(aud, { key: first.key, category: 'OTHER', justification: 'This was the regular EMI for October, not a part payment.', evidence: 'Bank line', lines: [{ type: 'MEMBER', memberId: B, purpose: 'TALLY_LOAN', amount: 10000 }] }); });
  t.check('not an error, nothing changed', same.result && same.result.sameLoan && same.result.ask && !same.changes.length, JSON.stringify(same.result));
  const go = t.step('One press: the first payment becomes Regular EMI – October, with two later payments after it', function () { return epfAdminAuditRename(aud, [first.key], 'EMI', '2026-10'); });
  t.ok(go);
  t.check('no Journal row and no figure changed', !t.added(go, S.JOURNAL).length && money(planB) === keep, money(planB));
  t.check('who did it is kept in both registers', t.added(go, EPF_AUDIT_SHEET_).some(function (a) { return a.fields['Decision'] === 'RENAMED'; }) && t.added(go, 'Verified EMI Allocation Audit').length === 1);
  t.check('the purpose of the payment and its receipts follow', t.changed(go, S.PAYMENT_ALLOCATIONS, 'Payment Category').some(function (c) { return c.to === 'Loan EMI'; }) && t.changed(go, S.RECEIPTS, 'Particulars').length === 2 && t.changed(go, S.RECEIPTS, 'Particulars').every(function (c) { return /^Loan EMI –/.test(c.to); }), JSON.stringify(go.changes.map(function (c) { return c.sheet; })));
  const now = rows(B);
  t.check('the list says Regular EMI and it is still to be audited', /^Regular EMI – .*2026/.test(now[0].loanName) && now[0].status === 'OPEN', JSON.stringify(now[0]));
  const again = t.step('Pressed again', function () { return epfAdminAuditRename(aud, [first.key], 'EMI', '2026-10'); });
  t.check('nothing is written twice', again.result.success && !again.changes.length, JSON.stringify(again.result));
  const many = t.step('Many: everything of Beta ticked, wrong order', function () { return epfAdminAuditRename(aud, now.map(function (r) { return r.key; }).reverse(), 'EMI', 'NEXT'); });
  t.ok(many);
  t.check('months follow the payment dates: October, November, December', JSON.stringify(tx(planB).map(function (r) { return Object.keys(JSON.parse(get(r, 'EMI Month Allocation Details'))).join(); })) === '["2026-10","2026-11","2026-12"]', JSON.stringify(tx(planB).map(function (r) { return get(r, 'EMI Month Allocation Details'); })));
  t.check('the share payment is left and named with the reason', many.result.done.length === 3 && many.result.left.length === 1 && /not a loan payment/.test(many.result.left[0].message) && money(planB) === keep, JSON.stringify(many.result));
  const back = t.step('Back to part payment', function () { return epfAdminAuditRename(aud, [first.key], 'PART', ''); });
  t.check('it is a part payment again, money unchanged', back.result.success && rows(B)[0].loanName === 'Part payment' && money(planB) === keep, JSON.stringify(back.result));
  const ver = t.step('Confirm all of Beta in one press (and one number that is gone)', function () { return epfAdminAuditVerifyMany(aud, now.map(function (r) { return r.key; }).concat(['PI-NONE']), ''); });
  t.check('4 confirmed, 1 named as not done', ver.result.success && ver.result.done.length === 4 && ver.result.left.length === 1 && t.added(ver, EPF_AUDIT_SHEET_).length === 4 && rows(B).every(function (r) { return r.status === 'VERIFIED'; }), JSON.stringify(ver.result));
  // A closed loan: the earlier payment was for shares in part.
  const a1 = rows(A)[0], closing = tx(planA)[1];
  const oldPaid = { p: Number(get(tx(planA)[0], 'Principal Amount')), i: Number(get(tx(planA)[0], 'Interest Amount')) };
  const move = t.step('Alpha: ₹2,100 of the ₹5,000 was for shares, the loan is closed since', function () { return epfAdminAuditReallocate(aud, { key: a1.key, category: 'WRONG_SPLIT', justification: 'Member asked for 20 shares with this payment, the rest was for the loan.', evidence: 'Made-up letter',
    lines: [{ type: 'MEMBER', memberId: A, purpose: 'SHARES', amount: 2100 }, { type: 'MEMBER', memberId: A, purpose: 'LOAN', amount: 2900 }] }); });
  t.ok(move); t.balanced(move);
  t.check('the loan is open again and owes exactly the ₹2,100', !/closed/i.test(get(loan(planA), 'Loan Status')) && Math.abs(Number(get(loan(planA), 'Outstanding Principal')) + Number(get(loan(planA), 'Outstanding Interest')) - 2100) < 0.03, JSON.stringify([get(loan(planA), 'Loan Status'), get(loan(planA), 'Outstanding Principal'), get(loan(planA), 'Outstanding Interest'), oldPaid]));
  t.check('the closing payment keeps its date and amounts', tx(planA).some(function (r) { return get(r, 'Transaction ID') === get(closing, 'Transaction ID') && Number(get(r, 'Total Amount')) === Number(get(closing, 'Total Amount')) && String(get(r, 'Transaction Date')) === String(get(closing, 'Transaction Date')); }));
}

function epfDryScPaymentReviewRounds_(t) {
  const pi = 'PI-DRYRUN-ROUND1', pi2 = 'PI-DRYRUN-ROUND1B';
  let aud;
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_A_, 'DRYRUN ALPHA MADEUP');
    [[pi, '690000000901'], [pi2, '690000000902']].forEach(function (x) {
      epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, { 'Intimation ID': x[0], 'Member ID': EPF_DRY_MEMBER_A_, 'Payment Date': epfDryDate_(2026, 12, 5), 'Payment Mode': 'UPI',
        'Total Amount': 525, 'Payment Category': 'Share Contribution', 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': x[1] });
      epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, { 'Intimation ID': x[0], 'Member ID': EPF_DRY_MEMBER_A_, 'Payment Category': 'Share Contribution', 'Number of Shares': 5 });
    });
    aud = epfDryAuditorToken_();
  });
  const piRow = function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true).records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID')) === pi; }); };
  const short = t.step('Refused: ask to edit with a note under 10 letters', function () { return epfAdminAskPaymentCorrection(t.token, pi, 'wrong'); });
  t.refused(short, /at least 10 characters/);
  const byAud = t.step('Refused: the Audit Cell sign-in cannot review member payments', function () { return epfAdminAskPaymentCorrection(aud, pi, 'Upload the receipt with the UTR number'); });
  t.refused(byAud, /Audit Cell sign-in/);
  const mails = EPF_DRY_RUN_.emails.length;
  const ask = t.step('First review: ask the member to edit', function () { return epfAdminAskPaymentCorrection(t.token, pi, 'Upload the receipt that shows the UTR number; this one is cut off.'); });
  t.ok(ask);
  const st = t.changed(ask, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Status');
  t.check('status CORRECTION_REQUESTED, Review Round 1, the note in Verification Remarks', st.some(function (c) { return c.to === 'CORRECTION_REQUESTED'; }) &&
    t.changed(ask, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Review Round').some(function (c) { return Number(c.to) === 1; }) &&
    t.changed(ask, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Remarks').some(function (c) { return /UTR number/.test(c.to); }), JSON.stringify(t.changed(ask, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS)));
  t.check('nothing posted (no Journal, no receipt)', !t.added(ask, EPF_PORTAL_SHEETS.JOURNAL).length && !t.added(ask, EPF_PORTAL_SHEETS.RECEIPTS).length);
  t.check('one email to the member with the note', EPF_DRY_RUN_.emails.length === mails + 1 && /Please correct your payment/.test(EPF_DRY_RUN_.emails[mails] && EPF_DRY_RUN_.emails[mails].subject), JSON.stringify(EPF_DRY_RUN_.emails.slice(mails)));
  const again = t.step('Refused: ask to edit a second time while waiting', function () { return epfAdminAskPaymentCorrection(t.token, pi, 'Another correction is needed here'); });
  t.refused(again, /already been asked to edit/);
  const acceptWaiting = t.step('Refused: accept it while the member is still correcting it', function () { return epfReviewPaymentIntimation(t.token, pi, 'VERIFIED', '', 'INTIMATION'); });
  t.refused(acceptWaiting, /no longer pending/);
  t.step('The member sends it back (stand-in for the member screen: PENDING, Review Round 2)', function () {
    const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true);
    epfSetRecordFields_(table, piRow(), { 'Verification Status': 'PENDING', 'Review Round': 2, 'Resubmitted At': new Date() });
    return { success: true };
  });
  const third = t.step('Refused: ask to edit the corrected payment (second review)', function () { return epfAdminAskPaymentCorrection(t.token, pi, 'Still not right, please upload again'); });
  t.refused(third, /Only Accept or Reject/);
  const rej = t.step('Second review: Reject', function () { return epfReviewPaymentIntimation(t.token, pi, 'REJECTED', 'The corrected receipt is for another account.', 'INTIMATION'); });
  t.ok(rej);
  t.check('status REJECTED', t.changed(rej, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Status').some(function (c) { return c.to === 'REJECTED'; }));
  const ask2 = t.step('Another payment: ask to edit, then the member does not correct it', function () { return epfAdminAskPaymentCorrection(t.token, pi2, 'Choose Loan EMI, not shares, and send it again.'); });
  t.ok(ask2);
  const rej2 = t.step('Reject while waiting for the correction', function () { return epfReviewPaymentIntimation(t.token, pi2, 'REJECTED', 'Member did not correct it in time.', 'INTIMATION'); });
  t.ok(rej2);
  t.check('status REJECTED, nothing posted', t.changed(rej2, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Verification Status').some(function (c) { return c.from === 'CORRECTION_REQUESTED' && c.to === 'REJECTED'; }) && !t.added(rej2, EPF_PORTAL_SHEETS.JOURNAL).length);
}

// Made-up Tally voucher rows in the (copied) Tally bridge.
function epfDryBridgeRow_(sheetName, values) {
  const sheet = epfTallyBridgeSpreadsheet_().getSheetByName(sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) { return String(h || '').trim(); });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([headers.map(function (h) {
    const k = Object.keys(values).find(function (c) { return epfNormalize_(c) === epfNormalize_(h); });
    return k ? values[k] : (/group/i.test(h) && values._group ? values._group : '');
  })]);
}

function epfDryScPnbLegacyInterest_(t) {
  const D = 'CS9000000004';
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_C_, 'DRYRUN GAMMA MADEUP');
    epfDryMember_(D, 'DRYRUN DELTA MADEUP');
    epfDrySeed_(EPF_PORTAL_SHEETS.SETTINGS, { 'Setting ID': 'SET-DRYRUN-R', 'Setting Name': 'PNB_RESET_AT', 'Setting Value': '2026-12-21T22:20:00+05:30', 'Status': 'ACTIVE' });
    epfDrySeed_(EPF_MT_REQ_SHEET_, { 'Request ID': 'MCR-DRYRUN-R', 'Action': 'PNB_RESET', 'Status': 'DONE', 'Prepared By': 'DRYRUN-ADMIN', 'Reviewed By': 'DRYRUN-ADMIN-2', 'Prepared At': epfDryDate_(2026, 12, 21), 'Reviewed At': epfDryDate_(2026, 12, 21) });
    const tallyLoan = function (id, extra) {
      return epfDryPortalLoan_(id, Object.assign({ 'Application ID': 'TALLY-9-' + id, 'Source': 'Tally account setup', 'Loan Type': 'Salaried Secured Loan', 'Loan Status': 'ACTIVE',
        'Outstanding Principal': 300000, 'Opening Principal': 300000, 'Opening Interest': 0, 'Opening Penalty': 0, 'Opening Balance Date': epfDryDate_(2026, 10, 1),
        'Outstanding As Of Date': epfDryDate_(2026, 9, 30), 'Legacy Interest Through Date': epfDryDate_(2026, 7, 31), 'EMI Amount': 5000, 'Annual Interest Rate': 8 }, extra || {}));
    };
    // GAMMA: fixed by the earlier code (balance date 01-10-2026, no legacy interest), then an October EMI recorded again.
    const g = tallyLoan(EPF_DRY_MEMBER_C_, { 'Outstanding Principal': 295000, 'Outstanding As Of Date': epfDryDate_(2026, 10, 15) });
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, { 'Transaction ID': 'LTX-DRYRUN-G1', 'Loan Account ID': g, 'Member ID': EPF_DRY_MEMBER_C_, 'Transaction Date': epfDryDate_(2026, 10, 15),
      'Transaction Type': 'EMI Payment', 'Principal Amount': 5000, 'Interest Amount': 0, 'Total Amount': 5000, 'Verification Status': 'VERIFIED', 'New Outstanding Principal': 295000, 'New Outstanding Interest': 0, 'New Outstanding Penalty': 0 });
    epfDrySeed_('PNB Reset Register', { 'Reset Line ID': 'PRS-DRYRUN-G', 'Kind': 'LOAN_DATE_FIX', 'Record ID': g, 'Member ID': EPF_DRY_MEMBER_C_, 'Loan Account ID': g,
      'After': JSON.stringify({ asOf: '01-10-2026', principal: 300000, interest: 0, penalty: 0 }), 'Status': 'DONE' });
    // DELTA: Tally loan, nothing recorded since 30-09-2026.
    tallyLoan(D);
    [EPF_DRY_MEMBER_C_, D].forEach(function (id) {
      const ledger = 'L DRYRUN ' + id;
      epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 7, 31), 'Voucher Type': 'Interest_on_advance', 'Invoice Number': 'I-' + id, 'Ledger Name': ledger, 'Member ID': id, 'Ledger Amt': 2000, 'DrCr': 'DR', 'Narration': 'Interest on advance', _group: 'Loans & Advances (Asset)' });
      epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 8, 10), 'Voucher Type': 'Receipt', 'Invoice Number': 'R1-' + id, 'Ledger Name': ledger, 'Member ID': id, 'Ledger Amt': 5000, 'DrCr': 'CR', 'Narration': 'EMI', _group: 'Loans & Advances (Asset)' });
      epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 9, 10), 'Voucher Type': 'Receipt', 'Invoice Number': 'R2-' + id, 'Ledger Name': ledger, 'Member ID': id, 'Ledger Amt': 5000, 'DrCr': 'CR', 'Narration': 'EMI', _group: 'Loans & Advances (Asset)' });
    });
  });
  // Daily interest only in months with an EMI receipt: 01-08 to 10-08 on ₹3,10,000, 11-08 to 10-09 on ₹3,05,000, 11-09 to 30-09 on ₹3,00,000.
  const legacy = Math.round((10 * 310000 + 31 * 305000 + 20 * 300000) * 0.08 / 365 * 100) / 100;
  const book = epfAdminCashBankBook(t.token, '', '');
  const lf = book.guide && book.guide.loanFix || {};
  if (lf.skipped && lf.skipped.length) Logger.log('  (to check by hand: ' + lf.skipped.join(' | ') + ')');
  t.check('guide stage DONE and 2 loans to put right', book.guide && book.guide.stage === 'DONE' && lf.count === 2, JSON.stringify(book.guide && book.guide.stage) + ' ' + JSON.stringify(lf).slice(0, 600));
  const gi = (lf.items || []).find(function (x) { return x.member === EPF_DRY_MEMBER_C_; }) || {}, di = (lf.items || []).find(function (x) { return x.member === D; }) || {};
  const dayLost = Math.round(300000 * 0.08 / 365 * 100) / 100;
  t.check('DELTA: balance date 30-09-2026 with the legacy interest balance ₹' + legacy, di.kind === 'SET' && di.text.indexOf('₹' + legacy) >= 0 && /legacy interest balance/.test(di.text), di.text);
  t.check('GAMMA (already re-recorded): left-out ₹' + Math.round((legacy + dayLost) * 100) / 100 + ' (legacy + interest for 01-10-2026) added once', gi.kind === 'CATCHUP' && gi.text.indexOf('₹' + (Math.round((legacy + dayLost) * 100) / 100).toLocaleString('en-IN')) >= 0, gi.text);
  t.check('the guide never calls it extra interest', !/extra interest/i.test(JSON.stringify(lf)));
  const fix = t.step('Guide → Accept: put the loan balances right', function () { return epfAdminCashBankAction(t.token, { action: 'LOAN_DATE_FIX', key: lf.key }); });
  t.ok(fix);
  t.check('no Journal entry and no Tally bridge change', !fix.changes.some(function (c) { return (c.sheet === EPF_PORTAL_SHEETS.JOURNAL || /Voucher|Opening Import/.test(c.sheet)) && (c.added.length || c.changed.length); }));
  t.check('legacy interest stored on the loans', t.changed(fix, EPF_PORTAL_SHEETS.LOANS, 'Legacy Interest Balance at Opening').length === 2 && t.changed(fix, EPF_PORTAL_SHEETS.LOANS, 'Legacy Interest Calculated Addition').length === 2,
    JSON.stringify(t.changed(fix, EPF_PORTAL_SHEETS.LOANS)).slice(0, 600));
  const again = epfAdminCashBankBook(t.token, '', '').guide.loanFix || {};
  t.check('nothing left to put right (catch-up is done once)', !again.count, JSON.stringify(again).slice(0, 300));
  const opts = epfSmartPaymentOptions_(D, '2026-10-28');
  const payoff = opts.loans[0].payoff;
  const octInterest = Math.round(300000 * 0.08 / 365 * 28 * 100) / 100;
  t.check('DELTA closes on 28-10-2026 with principal + legacy interest + October interest', Math.abs(payoff - (300000 + legacy + octInterest)) < 1, payoff + ' vs ' + (300000 + legacy + octInterest));
  const over = epfDryBankLine_({ date: epfDryDate_(2026, 10, 27), amount: Math.round(payoff) + 1000, ref: '690000000991', narration: 'IMPS-IN/690000000991/919000000004/DRYRUN DELTA' });
  const line = epfDryBankLine_({ date: epfDryDate_(2026, 10, 28), amount: payoff, ref: '690000000992', narration: 'IMPS-IN/690000000992/919000000004/DRYRUN DELTA', balance: 1000000 });
  const b2 = epfAdminCashBankBook(t.token, '', '');
  const sOf = function (id) { return (b2.statement || []).find(function (x) { return x.id === id; }) || {}; };
  const sug = sOf(line).suggestion || {}, sugOver = sOf(over).suggestion || {};
  t.check('proposal: loan closure with the legacy interest balance named', sug.kind === 'MEMBER_RECEIPT' && /Loan closure/.test(sug.text) && /legacy interest balance/.test(sug.text), JSON.stringify(sug).slice(0, 400));
  t.check('a payment more than the closure amount is not recorded blindly (says how much more)', !sugOver.kind && /more was paid/.test(sugOver.text || ''), JSON.stringify(sugOver).slice(0, 400));
  const rec = t.step('Guide → Accept on the closure line', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BULK', bankRowIds: [line] }); });
  t.ok(rec);
  t.check('recorded (no failure)', rec.result && !(rec.result.failed || []).length, JSON.stringify(rec.result).slice(0, 400));
  t.check('the loan is closed', t.changed(rec, EPF_PORTAL_SHEETS.LOANS, 'Loan Status').some(function (c) { return /clos/i.test(c.to); }), JSON.stringify(t.changed(rec, EPF_PORTAL_SHEETS.LOANS)).slice(0, 500));
  const lt = t.added(rec, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0];
  t.check('split: interest ₹' + Math.round((legacy + octInterest) * 100) / 100 + ' then principal ₹3,00,000', lt && Math.abs(Number(lt.fields['Interest Amount']) - (legacy + octInterest)) < 1 && Math.abs(Number(lt.fields['Principal Amount']) - 300000) < 0.01, JSON.stringify(lt && lt.fields).slice(0, 500));
  t.balanced(rec);
  // Bank reconciliation: a receipt recorded by the guided Accept is linked to
  // its line by payment ID (journal Source ID PI-…-S01), so it is in the statement.
  const b3 = epfAdminCashBankBook(t.token, '', '');
  const brs = b3.brs || {};
  const notIn = (brs.items && brs.items.receipts) || [];
  t.check('reconciliation: the closure recorded by Accept counts as in the statement', b3.brs && !notIn.some(function (x) { return Math.abs(x.amount - payoff) < 1; }) && brs.bookReceiptsNotInBank === 0,
    JSON.stringify(b3.brs && { rec: brs.bookReceiptsNotInBank, items: notIn }).slice(0, 500));
  t.check('reconciliation: the open line is listed under bank credits not yet recorded', (brs.items && brs.items.credits || []).some(function (x) { return Math.abs(x.amount - (Math.round(payoff) + 1000)) < 0.01; }), String(JSON.stringify(brs.items && brs.items.credits)).slice(0, 300));
  t.check('reconciliation: no statement line differs from its portal entries', b3.brs && !(brs.mismatches || []).length && !(brs.twice || []).length, String(JSON.stringify(brs.mismatches)).slice(0, 400));
  const where = epfAdminLocateRecord(t.token, line);
  t.check('a bank line number opens its row (bank statement archive and the Journal posting)', where.success && where.rows.some(function (r) { return /Reconciliation Queue/.test(r.sheet); }), JSON.stringify(where).slice(0, 400));
  // A bank line removed and recorded again must post a new entry, not reuse the reversed one.
  const lines2 = [{ accountName: 'Bank', debit: 100, credit: 0 }, { accountName: 'Suspense Account', debit: 0, credit: 100 }];
  const j1 = epfJournalPost_({ sourceType: 'CASHBANK_RECEIPT', sourceId: 'BANKROW-DRYRUN-RE', date: epfDryDate_(2026, 10, 2), lines: lines2 });
  const jt = epfEnsureJournalSheet_();
  jt.records.filter(function (r) { return epfReadCell_(r, 'Journal Entry ID') === j1; }).forEach(function (r) { epfSetRecordFields_(jt, r, { 'Reversal Entry ID': 'JRN-DRYRUN-REV' }); });
  epfCacheDirty_();
  const j2 = epfJournalPost_({ sourceType: 'CASHBANK_RECEIPT', sourceId: 'BANKROW-DRYRUN-RE', date: epfDryDate_(2026, 10, 2), lines: lines2 });
  const j3 = epfJournalPost_({ sourceType: 'CASHBANK_RECEIPT', sourceId: 'BANKROW-DRYRUN-RE', date: epfDryDate_(2026, 10, 2), lines: lines2 });
  t.check('recording a removed bank line again posts a new entry (not the reversed one); a retry returns it', j2 && j2 !== j1 && j3 === j2, j1 + ' / ' + j2 + ' / ' + j3);
}

// Bulk repayment (BulkRepayment.js): a member who repays in lump sums.
function epfDryScBulkRepayment_(t) {
  const E = 'CS9000000005';
  let plan, l1, l2;
  epfDrySetup_(t, function () {
    epfDryMember_(E, 'DRYRUN EPSILON MADEUP');
    plan = epfDryPortalLoan_(E, { 'Outstanding Interest': 1200, 'Legacy Interest Balance at Opening': 1200, 'Opening Interest': 1200 });
    l1 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 30), amount: 30000, ref: '690000000951', narration: 'UPI/CR/690000000951/DRYRUN EPSILON/MADEUPBANK/9000000005@ybl' });
  });
  const day = 100000 * 0.08 / 365;
  const list = t.step('Bulk Repayment Loans: list of open loans', function () { return epfAdminBulkRepaymentList(t.token); });
  t.ok(list);
  t.check('the loan is listed as monthly EMI', (list.result.rows || []).some(function (r) { return r.loanRef === plan && !r.bulk; }), JSON.stringify(list.result.rows).slice(0, 300));
  const short = t.step('Refused: change without a reason', function () { return epfAdminSetRepaymentPattern(t.token, { memberId: E, loanRef: plan, pattern: 'BULK', reason: 'x' }); });
  t.refused(short, /reason/);
  const set = t.step('Mark the loan as bulk repayment', function () { return epfAdminSetRepaymentPattern(t.token, { memberId: E, loanRef: plan, pattern: 'BULK', reason: 'Member repays in lump sums (made-up)' }); });
  t.ok(set);
  t.check('Loans row: Repayment Pattern = BULK, with who and why', t.changed(set, EPF_PORTAL_SHEETS.LOANS, 'Repayment Pattern').some(function (c) { return c.to === 'BULK'; }) &&
    t.changed(set, EPF_PORTAL_SHEETS.LOANS, 'Repayment Pattern Reason').length === 1, JSON.stringify(t.changed(set, EPF_PORTAL_SHEETS.LOANS)).slice(0, 400));
  t.check('Audit Log row written', t.added(set, 'Audit Log').length === 1);
  t.check('nothing posted to the Journal', !t.added(set, EPF_PORTAL_SHEETS.JOURNAL).length);
  const qt = t.step('Interest to 30-11-2026 for ₹30,000', function () { return epfAdminBulkRepaymentQuote(t.token, E, plan, '2026-11-30', 30000); });
  t.ok(qt);
  const q = qt.result.quote || {}, interest = Math.round(61 * day * 100) / 100;
  t.check('legacy interest balance ₹1,200 on its own line', q.legacyInterest === 1200 && /Legacy interest balance/.test(JSON.stringify(q.lines)), JSON.stringify(q).slice(0, 500));
  t.check('interest 01-10-2026 to 30-11-2026 (61 days at 8%) = ₹' + interest, Math.abs(q.interest - interest) < 0.02 && q.interestFrom === '01-10-2026' && q.interestDays === 61, JSON.stringify(q).slice(0, 500));
  t.check('split: legacy ₹1,200 + interest + rest to principal', q.split && q.split.legacyInterest === 1200 && Math.abs(q.split.principal - (30000 - 1200 - interest)) < 0.02, JSON.stringify(q.split));
  t.check('the text never says extra interest', !/extra interest/i.test(q.text));
  const opts = epfSmartPaymentOptions_(E, '2026-11-30');
  const lo = (opts.loans || [])[0] || {};
  t.check('member payment options: bulk, no EMI months', lo.bulk && !lo.months.length && Math.abs(lo.payoff - (100000 + 1200 + interest)) < 0.05, JSON.stringify(lo).slice(0, 300));
  const plan1 = epfSmartPaymentPlan_(opts, { amount: 30000, primary: { purpose: 'LOAN', amount: 30000, loanRef: plan } });
  t.check('member plan: part payment with the interest to the date', plan1.parts[0].paymentType === 'Part Payment of Loan' && /Bulk repayment on 30-11-2026/.test(plan1.parts[0].text), JSON.stringify(plan1.parts[0]).slice(0, 300));
  const due = epfLoanDueSnapshot_(E, epfFindOpenMemberLoanByAccount_(epfGetMemberLoans_(E), E, plan), epfDryDate_(2026, 12, 20));
  t.check('no EMI overdue and no late penalty for a bulk loan', due.missedEmiCount === 0 && !due.emiPenaltyMonths.length && !due.projectedPenalty, JSON.stringify({ m: due.missedEmiCount, p: due.projectedPenalty }));
  const rem = epfReminderEmiDue_(epfFindOpenMemberLoanByAccount_(epfGetMemberLoans_(E), E, plan), epfDryDate_(2026, 12, 20), { transactions: [], allocations: [], intimations: [] }, null, []);
  t.check('no monthly EMI reminder for a bulk loan', !rem.months.length);
  const go = t.step('Cash & Bank: record the ₹30,000 bank line to the loan', function () {
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: l1, splits: [{ type: 'MEMBER', memberId: E, purpose: 'LOAN', amount: 30000, loanRef: plan }] });
  });
  t.ok(go);
  t.balanced(go);
  const lt = t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0];
  t.check('posted as the quote said: interest ₹' + Math.round((1200 + interest) * 100) / 100 + ', principal ₹' + Math.round((30000 - 1200 - interest) * 100) / 100 + ', no penalty, no EMI month',
    lt && Math.abs(Number(lt.fields['Interest Amount']) - (1200 + interest)) < 0.02 && Math.abs(Number(lt.fields['Principal Amount']) - (30000 - 1200 - interest)) < 0.02 &&
    !Number(lt.fields['Penalty Amount']) && !Number(lt.fields['Penalty Due']) && !lt.fields['EMI Month'], JSON.stringify(lt && lt.fields).slice(0, 600));
  t.check('legacy interest paid ₹1,200 recorded', lt && Number(lt.fields['Legacy Interest Paid']) === 1200, String(lt && lt.fields['Legacy Interest Paid']));
  const refused = t.step('Refused: a quote dated before the recorded payment', function () { return epfAdminBulkRepaymentQuote(t.token, E, plan, '2026-11-20', 0); });
  t.refused(refused, /already recorded on 30-11-2026/);
  const left = 100000 - (30000 - 1200 - interest), dec = Math.round(left * 0.08 / 365 * 15 * 100) / 100;
  const q2 = epfAdminBulkRepaymentQuote(t.token, E, plan, '2026-12-15', 0).quote || {};
  t.check('to close on 15-12-2026: principal left + interest 01-12 to 15-12 (15 days)', Math.abs(q2.payoff - (left + dec)) < 0.05 && q2.interestFrom === '01-12-2026' && !q2.legacyInterest, JSON.stringify(q2).slice(0, 400));
  const closeLine = t.step('Record the closing bank line (15-12-2026)', function () {
    l2 = epfDryBankLine_({ date: epfDryDate_(2026, 12, 15), amount: q2.payoff, ref: '690000000952', narration: 'UPI/CR/690000000952/DRYRUN EPSILON/MADEUPBANK/9000000005@ybl' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: l2, splits: [{ type: 'MEMBER', memberId: E, purpose: 'LOAN', amount: q2.payoff, loanRef: plan }] });
  });
  t.ok(closeLine);
  t.check('the loan is closed', t.changed(closeLine, EPF_PORTAL_SHEETS.LOANS, 'Loan Status').some(function (c) { return /clos/i.test(c.to); }), JSON.stringify(t.changed(closeLine, EPF_PORTAL_SHEETS.LOANS)).slice(0, 400));
  const back = t.step('Set the loan back to monthly EMI is refused once it is closed (not open)', function () { return epfAdminSetRepaymentPattern(t.token, { memberId: E, loanRef: plan, pattern: 'MONTHLY', reason: 'Back to monthly EMI (made-up)' }); });
  t.refused(back, /not found/);
}

function epfDryScClosureLegacy_(t) {
  const D = 'CS9000000005';
  let plan = '';
  epfDrySetup_(t, function () {
    epfDryMember_(D, 'DRYRUN EPSILON MADEUP');
    plan = epfDryPortalLoan_(D, { 'Application ID': 'TALLY-9-' + D, 'Source': 'Tally account setup', 'Loan Type': 'Salaried Secured Loan', 'Loan Status': 'ACTIVE',
      'Outstanding Principal': 300000, 'Opening Principal': 300000, 'Opening Interest': 0, 'Opening Penalty': 0, 'Opening Balance Date': epfDryDate_(2026, 10, 1),
      'Outstanding As Of Date': epfDryDate_(2026, 10, 1), 'Legacy Interest Through Date': epfDryDate_(2026, 3, 31), 'EMI Amount': 5000, 'Annual Interest Rate': 8 });
  });
  const opts = epfSmartPaymentOptions_(D, '2026-10-28');
  const payoff = Math.round(opts.loans[0].payoff * 100) / 100;
  const legacy = 12345.67;
  const line = epfDryBankLine_({ date: epfDryDate_(2026, 10, 28), amount: Math.round((payoff + legacy) * 100) / 100, ref: '690000000995', narration: 'IMPS-IN/690000000995/919000000005/DRYRUN EPSILON', balance: 900000 });
  const b = epfAdminCashBankBook(t.token, '', '');
  const sug = ((b.statement || []).find(function (x) { return x.id === line; }) || {}).suggestion || {};
  t.check('proposal: loan closure with the legacy interest balance ₹' + legacy + ' (never called extra interest)', sug.kind === 'LOAN_CLOSURE_LEGACY' && /legacy interest balance ₹12,345\.67/.test(sug.text) && !/extra interest/i.test(sug.text) && /01-04-2026 to 01-10-2026/.test(sug.text), JSON.stringify(sug).slice(0, 500));
  const rec = t.step('Accept on the closure line', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BULK', bankRowIds: [line] }); });
  t.ok(rec);
  t.check('recorded (no failure)', rec.result && !(rec.result.failed || []).length, JSON.stringify(rec.result).slice(0, 500));
  t.check('the loan is closed', t.changed(rec, EPF_PORTAL_SHEETS.LOANS, 'Loan Status').some(function (c) { return /clos/i.test(c.to); }), JSON.stringify(t.changed(rec, EPF_PORTAL_SHEETS.LOANS)).slice(0, 400));
  const lt = t.added(rec, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0];
  t.check('interest paid = October interest + legacy interest balance; principal ₹3,00,000', lt && Math.abs(Number(lt.fields['Interest Amount']) - (payoff - 300000 + legacy)) < 0.02 && Math.abs(Number(lt.fields['Principal Amount']) - 300000) < 0.01, JSON.stringify(lt && lt.fields).slice(0, 500));
  t.check('the loan transaction says "Legacy interest balance ₹12345.67 for 01-04-2026 to 01-10-2026"', lt && /Legacy interest balance ₹12345\.67 for 01-04-2026 to 01-10-2026/.test(lt.fields['Remarks']) && !/Extra interest/.test(lt.fields['Remarks']), lt && lt.fields['Remarks']);
  t.balanced(rec);
  t.check('the bank line is linked to the payment', t.changed(rec, 'Reconciliation Queue', 'Matched Portal Intimation ID').some(function (c) { return /^PI-/.test(c.to); }), JSON.stringify(t.changed(rec, 'Reconciliation Queue')).slice(0, 300));
  const b2 = epfAdminCashBankBook(t.token, '', '');
  t.check('reconciliation: the closure counts as in the statement', b2.brs && !((b2.brs.items && b2.brs.items.receipts) || []).length, JSON.stringify(b2.brs && b2.brs.items).slice(0, 300));
}

// Owner, 22-12-2026: a member sent ₹100 by UPI towards shares and paid the
// rest in cash. Made-up: 5 shares = ₹525; ₹100 bank on 24-11, ₹425 cash on 25-11.
// Owner, 22-12-2026: a member's part payment that matches nothing is recorded
// against the member, kept until the rest is paid, and the member is told.
function epfDryScPartPayment_(t) {
  const D = 'CS9000000008';
  epfDrySetup_(t, function () { epfDryMember_(D, 'DRYRUN THETA MADEUP'); });
  const jsum = function (res, acc, side) { return t.added(res, EPF_PORTAL_SHEETS.JOURNAL).filter(function (r) { return r.fields['Account Name'] === acc; }).reduce(function (a, r) { return a + (Number(r.fields[side]) || 0); }, 0); };
  const mails = function () { return EPF_DRY_RUN_.emails.map(function (e) { return e.subject; }).join(' | '); };
  const l1 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 7), amount: 100, ref: '631100000991', narration: 'UPI/CR/631100000991/DRYRUN THETA', balance: 900100 });
  const hold = t.step('Keep ₹100 towards shares (part payment)', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l1, lines: [{ type: 'MEMBER', memberId: D, purpose: 'PART_HOLD', holdFor: 'SHARES', amount: 100 }] }] }); });
  t.ok(hold);
  t.check('₹100 kept in Member Payment Credits - Share Contribution (not share capital)', Math.abs(jsum(hold, 'Bank', 'Debit') - 100) < 0.01 && Math.abs(jsum(hold, 'Member Payment Credits - Share Contribution', 'Credit') - 100) < 0.01 && !jsum(hold, 'Share Capital', 'Credit'),
    JSON.stringify(t.added(hold, EPF_PORTAL_SHEETS.JOURNAL).map(function (r) { return [r.fields['Account Name'], r.fields['Debit'], r.fields['Credit']]; })));
  const cr = t.added(hold, EPF_PORTAL_SHEETS.PAYMENT_CREDITS);
  t.check('one kept credit: ₹100 of ₹525', cr.length === 1 && Number(cr[0].fields['Remaining Credit Amount']) === 100 && Number(cr[0].fields['Full Amount Due']) === 525, JSON.stringify(cr.map(function (x) { return x.fields; })).slice(0, 400));
  t.check('no share record yet', !t.added(hold, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length);
  t.check('the member is emailed: ₹425 still to be paid', /₹425 still to be paid/.test(mails()), mails());
  t.balanced(hold);
  const view = epfPpList_(D);
  t.check('member view: shares, ₹100 kept, ₹425 still to pay', view.length === 1 && view[0].key === 'SHARES' && view[0].held === 100 && view[0].still === 425, JSON.stringify(view));
  const l2 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 20), amount: 200, ref: '632400000992', narration: 'UPI/CR/632400000992/DRYRUN THETA', balance: 900300 });
  const bad = t.step('Refused: ₹200 more does not make whole shares', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l2, lines: [{ type: 'MEMBER', memberId: D, purpose: 'HELD_DONE', holdFor: 'SHARES', amount: 200 }] }] }); });
  const badText = JSON.stringify(bad && bad.result || bad);
  t.check('refused with the reason, nothing written', /not a whole number of shares/.test(badText) && !t.added(bad, EPF_PORTAL_SHEETS.JOURNAL).length, badText.slice(0, 300));
  const l3 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 25), amount: 425, ref: '632900000993', narration: 'UPI/CR/632900000993/DRYRUN THETA', balance: 900725 });
  const done = t.step('Rest ₹425 from the bank completes 5 shares', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l3, lines: [{ type: 'MEMBER', memberId: D, purpose: 'HELD_DONE', holdFor: 'SHARES', amount: 425 }] }] }); });
  t.ok(done);
  t.check('Bank ₹425 + kept ₹100 → Share Capital ₹500 + Share Fee Income ₹25', Math.abs(jsum(done, 'Bank', 'Debit') - 425) < 0.01 && Math.abs(jsum(done, 'Member Payment Credits - Share Contribution', 'Debit') - 100) < 0.01 &&
    Math.abs(jsum(done, 'Share Capital', 'Credit') - 500) < 0.01 && Math.abs(jsum(done, 'Share Fee Income', 'Credit') - 25) < 0.01, JSON.stringify(t.added(done, EPF_PORTAL_SHEETS.JOURNAL).map(function (r) { return [r.fields['Account Name'], r.fields['Debit'], r.fields['Credit']]; })));
  const sh = t.added(done, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS);
  t.check('one share record: 5 shares', sh.length === 1 && Number(sh[0].fields['Number of Shares']) === 5, JSON.stringify(sh.map(function (x) { return x.fields; })).slice(0, 300));
  t.check('the kept credit is used up', t.changed(done, EPF_PORTAL_SHEETS.PAYMENT_CREDITS, 'Credit Status').some(function (c) { return c.to === 'APPLIED'; }) && !epfPpList_(D).length, JSON.stringify(t.changed(done, EPF_PORTAL_SHEETS.PAYMENT_CREDITS)).slice(0, 300));
  t.check('the member is emailed that it is complete', /share contribution is now complete/.test(mails()), mails());
  t.balanced(done);
  const holdJ = t.added(hold, EPF_PORTAL_SHEETS.JOURNAL)[0].fields['Journal Entry ID'];
  const doneJ = t.added(done, EPF_PORTAL_SHEETS.JOURNAL)[0].fields['Journal Entry ID'];
  const rm1 = t.step('Refused: remove the kept ₹100 while it is used', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: holdJ, reason: 'Testing the removal of a used part payment (dry run).' }); });
  const rm1Text = String(rm1 && rm1.error && rm1.error.message || JSON.stringify(rm1 && rm1.result || ''));
  t.check('refused: remove the completing entry first', /already used to complete/.test(rm1Text) && !t.added(rm1, EPF_PORTAL_SHEETS.JOURNAL).length, rm1Text.slice(0, 300));
  const rm2 = t.step('Remove the completing entry', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: doneJ, reason: 'Completing entry recorded on the wrong line (dry run).' }); });
  t.ok(rm2);
  const back = epfPpList_(D);
  t.check('the ₹100 is kept again for the member, shares reversed', back.length === 1 && back[0].held === 100 && t.changed(rm2, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, 'Verification Status').some(function (c) { return c.to === 'REVERSED'; }), JSON.stringify(back));
  t.balanced(rm2);
  // Membership fee: ₹25 kept, ₹75 in cash at the office.
  const l4 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 5), amount: 25, ref: '630900000994', narration: 'UPI/CR/630900000994/DRYRUN THETA', balance: 900750 });
  const mh = t.step('Keep ₹25 towards the membership fee', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l4, lines: [{ type: 'MEMBER', memberId: D, purpose: 'PART_HOLD', holdFor: 'MEMBERSHIP', amount: 25 }] }] }); });
  t.ok(mh);
  const pv = t.step('Check ₹75 cash for the rest', function () { return epfAdminCashBankAction(t.token, { action: 'HELD_CASH', memberId: D, holdFor: 'MEMBERSHIP', amount: 75, cashDate: '2026-11-28', cashReceipt: 'CR-DRYRUN-8', preview: true }); });
  t.check('check only: nothing written', !t.added(pv, EPF_PORTAL_SHEETS.JOURNAL).length && /₹100 for the membership/.test(JSON.stringify(pv.result || pv)), JSON.stringify(pv.result || pv).slice(0, 300));
  const mc = t.step('Record ₹75 cash for the rest', function () { return epfAdminCashBankAction(t.token, { action: 'HELD_CASH', memberId: D, holdFor: 'MEMBERSHIP', amount: 75, cashDate: '2026-11-28', cashReceipt: 'CR-DRYRUN-8' }); });
  t.ok(mc);
  t.check('Cash ₹75 + kept ₹25 → Membership Fee Income ₹100', Math.abs(jsum(mc, 'Cash in Hand', 'Debit') - 75) < 0.01 && Math.abs(jsum(mc, 'Member Payment Credits - Membership Fee', 'Debit') - 25) < 0.01 && Math.abs(jsum(mc, 'Membership Fee Income', 'Credit') - 100) < 0.01,
    JSON.stringify(t.added(mc, EPF_PORTAL_SHEETS.JOURNAL).map(function (r) { return [r.fields['Account Name'], r.fields['Debit'], r.fields['Credit']]; })));
  t.balanced(mc);
}

// Owner, 23-12-2026: ₹100 came as share contribution and no due is recorded.
// The office chooses: rest in cash, or a due of ₹400 + ₹25. A ₹25 share
// contribution that is the fee of earlier shares is taken as share fee.
function epfDryScShareDue_(t) {
  const A = 'CS9000000041', B = 'CS9000000042', C = 'CS9000000043';
  epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN IOTA MADEUP'); epfDryMember_(B, 'DRYRUN KAPPA MADEUP'); epfDryMember_(C, 'DRYRUN LAMBDA MADEUP'); });
  const jsum = function (res, acc, side) { return t.added(res, EPF_PORTAL_SHEETS.JOURNAL).filter(function (r) { return r.fields['Account Name'] === acc; }).reduce(function (a, r) { return a + (Number(r.fields[side]) || 0); }, 0); };
  const text = function (res) { return JSON.stringify(res && (res.result || String(res.error && res.error.message || res.error)) || '').slice(0, 500); };
  const books = function (res) { return JSON.stringify(t.added(res, EPF_PORTAL_SHEETS.JOURNAL).map(function (r) { return [r.fields['Account Name'], r.fields['Debit'], r.fields['Credit']]; })) + text(res); };
  const mail = function () { return EPF_DRY_RUN_.emails.map(function (e) { return e.subject + ' ' + (e.body || ''); }); };
  const pay = function (id, amount, day, ref) {
    const r = epfDryUpload_(id, 'Payment successful\n₹' + amount + '\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: ' + (id === A ? 'DRYRUN IOTA' : id === B ? 'DRYRUN KAPPA' : 'DRYRUN LAMBDA') + '\n' + day + ' Nov 2026, 10:15 am\nUPI transaction ID\n' + ref + '\nGoogle Pay');
    const s = t.step('₹' + amount + ' sent as share contribution (' + id.slice(-2) + ')', function () { return epfPaySubmit_({ memberId: id }, { pi: r.pi, amount: r.read.amount, paymentDate: r.read.date, reference: r.read.reference, paymentMode: 'UPI', consent: 'true', primary: { purpose: 'SHARES', amount: amount } }, ''); });
    t.ok(s); return r.pi;
  };
  const review = function (pi, amount, day, ref, line, what) {
    if (!epfBpLinesOf_(epfBpBook_('DRYRUN-ADMIN'), ref).length) epfDryBankFor_(pi, { amount: amount, date: '2026-11-' + day, reference: ref });
    const input = { paymentDate: '2026-11-' + day, amount: amount, paymentMode: 'UPI', reference: ref, reason: 'Dry run: share payment reviewed.', lines: [Object.assign({ amount: amount }, line)] };
    const seen = epfAdminPreviewPaymentAllocation(t.token, pi, 'INTIMATION', input);
    if (!seen.success) return { refused: seen.message };
    input.previewFingerprint = seen.fingerprint;
    const s = t.step(what, function () { return epfAdminAcceptPaymentAllocation(t.token, pi, 'INTIMATION', input); });
    epfCacheDirty_();
    return Object.assign(s, { preview: seen });
  };

  // A: the rest was paid in cash.
  const a1 = pay(A, 100, '03', '631100000411');
  const ctx = epfAdminGetAllocationContext(t.token, a1, 'INTIMATION', '', '');
  t.check('review dialog knows the shares, the kept part and the fee due', ctx.success && ctx.shares && ctx.shares.kept === 0 && ctx.shares.feeDue === 0, JSON.stringify(ctx).slice(0, 300));
  const none = review(a1, 100, '03', '631100000411', { kind: 'SHARE', numberOfShares: 5 }, '');
  t.check('without a choice it is refused and says ₹400 + ₹25', /share contribution ₹400 and share fee ₹25/.test(none.refused || ''), JSON.stringify(none));
  const noReceipt = review(a1, 100, '03', '631100000411', { kind: 'SHARE', numberOfShares: 5, shareRest: 'CASH', cashDate: '2026-11-04' }, '');
  t.check('cash without a receipt number is refused', /cash receipt number/.test(noReceipt.refused || ''), JSON.stringify(noReceipt));
  const a2 = review(a1, 100, '03', '631100000411', { kind: 'SHARE', numberOfShares: 5, shareRest: 'CASH', cashDate: '2026-11-04', cashReceipt: 'CR-DRYRUN-41' }, 'Rest ₹425 paid in cash');
  t.ok(a2);
  t.check('Bank ₹100, Cash ₹425 → Share Capital ₹500, Share Fee Income ₹25', jsum(a2, 'Bank', 'Debit') === 100 && jsum(a2, 'Cash in Hand', 'Debit') === 425 && jsum(a2, 'Share Capital', 'Credit') === 500 && jsum(a2, 'Share Fee Income', 'Credit') === 25, books(a2));
  t.check('5 shares once, nothing left as due', t.added(a2, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length === 1 && !epfPpList_(A).length, JSON.stringify(epfPpList_(A)));
  const am = mail().filter(function (m) { return /CR-DRYRUN-41/.test(m); });
  t.check('one email with the bank and the cash part', am.length === 1 && /Through the bank ₹100/.test(am[0]) && /in cash ₹425 on 04-11-2026/.test(am[0]), am.join(' || ').slice(0, 900));
  t.balanced(a2);
  const av = t.step('Void refused while the cash part stands', function () { return epfVoidVerifiedPaymentRecord(t.token, a1, 'INTIMATION', 'Dry run: void before the cash entry is removed.'); });
  t.check('refused, says to remove the cash entry first', /remove that cash entry/.test(text(av)) && !t.added(av, EPF_PORTAL_SHEETS.JOURNAL).length, text(av));

  // B: the rest is not paid; the due is created and paid later.
  const b1 = pay(B, 100, '05', '631100000421');
  const b2 = review(b1, 100, '05', '631100000421', { kind: 'SHARE', numberOfShares: 5, shareRest: 'DUE' }, 'Rest not paid: create the due');
  t.ok(b2);
  t.check('Bank ₹100 → kept for the member; no shares yet', jsum(b2, 'Bank', 'Debit') === 100 && jsum(b2, 'Member Payment Credits - Share Contribution', 'Credit') === 100 && !t.added(b2, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length, books(b2));
  const due = epfPpList_(B)[0] || {};
  t.check('due: ₹400 share contribution and ₹25 share fee', due.still === 425 && due.shareStill === 400 && due.feeStill === 25, JSON.stringify(due));
  t.check('email names both dues', mail().some(function (m) { return /Still to be paid: share contribution ₹400 and share fee ₹25, ₹425 in all/.test(m); }), mail().slice(-1).join('').slice(0, 900));
  const bo = epfPayOptions_(B, '2026-11-10').shares;
  t.check('member can pay it: ₹425 due, on two lines', bo.rest && bo.rest.still === 425 && bo.rest.share === 400 && bo.rest.fee === 25, JSON.stringify(bo));
  t.balanced(b2);
  const b3 = pay(B, 425, '10', '631100000422');
  const b4 = review(b3, 425, '10', '631100000422', { kind: 'SHARE', numberOfShares: 5 }, 'The member pays ₹425');
  t.ok(b4);
  t.check('Bank ₹425 + kept ₹100 → Share Capital ₹500, Share Fee Income ₹25, 5 shares', jsum(b4, 'Bank', 'Debit') === 425 && jsum(b4, 'Member Payment Credits - Share Contribution', 'Debit') === 100 && jsum(b4, 'Share Capital', 'Credit') === 500 && jsum(b4, 'Share Fee Income', 'Credit') === 25 && t.added(b4, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length === 1, books(b4));
  t.check('nothing is due any more', !epfPpList_(B).length, JSON.stringify(epfPpList_(B)));
  t.balanced(b4);
  const bv = t.step('That payment is voided', function () { return epfVoidVerifiedPaymentRecord(t.token, b3, 'INTIMATION', 'Dry run: void of the completing payment.'); });
  t.ok(bv); epfCacheDirty_();
  t.check('the ₹100 is kept for the member again and ₹425 is due', (epfPpList_(B)[0] || {}).still === 425, JSON.stringify(epfPpList_(B)));
  const bv2 = t.step('The first ₹100 is voided too', function () { return epfVoidVerifiedPaymentRecord(t.token, b1, 'INTIMATION', 'Dry run: void of the part payment.'); });
  t.ok(bv2); epfCacheDirty_();
  t.check('no due is left', !epfPpList_(B).length, JSON.stringify(epfPpList_(B)));

  // 10 shares, ₹600 received on a bank line: ₹400 + ₹50 due, then paid by the member.
  const l1 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 12), amount: 600, ref: '631100000423', narration: 'UPI/CR/631100000423/DRYRUN KAPPA' });
  const h = t.step('Bank line ₹600 towards 10 shares, due created', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l1, lines: [{ type: 'MEMBER', memberId: B, purpose: 'PART_HOLD', holdFor: 'SHARES', amount: 600, fullAmount: 1050 }] }] }); });
  t.ok(h); epfCacheDirty_();
  const h10 = epfPayOptions_(B, '2026-11-13').shares.rest || {};
  t.check('₹400 + ₹50 due for 10 shares', h10.shares === 10 && h10.share === 400 && h10.fee === 50, JSON.stringify(h10));
  const h2 = pay(B, 450, '14', '631100000424');
  const h3 = review(h2, 450, '14', '631100000424', { kind: 'SHARE', numberOfShares: 10 }, 'The member pays ₹450');
  t.check('10 shares recorded', jsum(h3, 'Share Capital', 'Credit') === 1000 && jsum(h3, 'Share Fee Income', 'Credit') === 50, books(h3));

  // C: ₹500 for shares without the fee noted, then ₹25 sent as share contribution.
  epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-DRYRUN-43', 'Member ID': C, 'Transaction Date': epfDryDate_(2026, 10, 20), 'Transaction Type': 'Purchase', 'Number of Shares': 5, 'Share Value': 100, 'Total Amount': 500, 'Verification Status': 'VERIFIED', 'Verified By': 'DRYRUN' });
  epfDrySnapshot_(); epfCacheDirty_();
  epfDryBankLine_({ date: epfDryDate_(2026, 11, 15), amount: 25, ref: '631100000431', narration: 'UPI/CR/631100000431/DRYRUN LAMBDA' }); epfDrySnapshot_();
  const c1 = pay(C, 25, '15', '631100000431');
  t.check('₹25 is not accepted by itself as a part of shares', !epfPpList_(C).length, JSON.stringify(epfPpList_(C)));
  const ask = review(c1, 25, '15', '631100000431', { kind: 'SHARE_FEE' }, '');
  t.check('the office must confirm that the shares were recorded without the fee', /recorded earlier without their share fee/.test(ask.refused || ''), JSON.stringify(ask));
  const c2 = review(c1, 25, '15', '631100000431', { kind: 'SHARE_FEE', feeUnpaidBefore: true }, '₹25 taken as share fee');
  t.ok(c2);
  t.check('Bank ₹25, share fee noted and paid; no shares, no share capital, nothing due', jsum(c2, 'Bank', 'Debit') === 25 && jsum(c2, 'Share Fee Income', 'Credit') === 25 && !jsum(c2, 'Share Capital', 'Credit') && !t.added(c2, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length && epfShareFeeDueOf_(C) === 0, books(c2));
  t.balanced(c2);
  const cv = t.step('…and voided', function () { return epfVoidVerifiedPaymentRecord(t.token, c1, 'INTIMATION', 'Dry run: void of the share fee payment.'); });
  t.ok(cv); epfCacheDirty_();
  t.check('the fee noted with it is taken back too', epfShareFeeDueOf_(C) === 0 && jsum(cv, 'Share Fee Income', 'Debit') === 25, books(cv));
  t.balanced(cv);

  // Shares booked without a fee and without a due are listed, so that the due can be added.
  epfJournalPost_({ sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-DRYRUN-43', date: epfDryDate_(2026, 11, 18), memberId: C, description: 'Shares without the fee', paymentMode: 'Bank transfer', reference: 'DRY43', preparedBy: 'DRYRUN',
    lines: [{ accountName: 'Bank', debit: 500, credit: 0, description: 'x' }, { accountName: 'Share Capital', debit: 0, credit: 500, description: '5 shares' }] });
  epfDrySnapshot_(); epfCacheDirty_();
  const ls = epfAdminShareFeeDues(t.token), mine = ls.notNoted.filter(function (x) { return x.memberId === C; })[0] || {};
  t.check('member listed: 5 shares, ₹25 not noted as due; members who paid the fee are not', mine.shares === 5 && mine.amount === 25 && mine.date === '2026-11-18' && !ls.notNoted.some(function (x) { return x.memberId === A || x.memberId === B; }), JSON.stringify(ls.notNoted));
  epfAdminShareFeeDueAdd(t.token, { memberId: C, shares: 5, date: '2026-11-18', reason: 'Dry run: share fee not noted.' }); epfCacheDirty_();
  t.check('after adding, the member sees ₹25 and is off the list', epfPayOptions_(C, '2026-11-20').shares.feeDue === 25 && !epfAdminShareFeeDues(t.token).notNoted.some(function (x) { return x.memberId === C; }));
}

function epfDryScSharesCash_(t) {
  const D = 'CS9000000007';
  epfDrySetup_(t, function () { epfDryMember_(D, 'DRYRUN ETA MADEUP'); });
  const line = epfDryBankLine_({ date: epfDryDate_(2026, 11, 24), amount: 100, ref: '669400000997', narration: 'UPI/CR/669400000997/DRYRUN ETA', balance: 700000 });
  const lines = [{ type: 'MEMBER', memberId: D, purpose: 'SHARES_CASH', amount: 100, shares: 5, cashDate: '2026-11-25', cashReceipt: 'CR-DRYRUN-7' }];
  const bad = t.step('Without the cash receipt number', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: line, lines: [{ type: 'MEMBER', memberId: D, purpose: 'SHARES_CASH', amount: 100, shares: 5, cashDate: '2026-11-25' }] }] }); });
  const badText = JSON.stringify(bad && bad.result || bad);
  t.check('refused without the cash receipt number, nothing written', /cash receipt number/.test(badText) && !t.added(bad, EPF_PORTAL_SHEETS.JOURNAL).length, badText.slice(0, 300));
  const rec = t.step('Record ₹100 bank + ₹425 cash for 5 shares', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: line, lines: lines }] }); });
  t.ok(rec);
  const sh = t.added(rec, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS);
  t.check('one share record for all 5 shares (₹500), dated 25-11-2026', sh.length === 1 && Number(sh[0].fields['Number of Shares']) === 5 && Number(sh[0].fields['Total Amount']) === 500, JSON.stringify(sh.map(function (x) { return x.fields; })).slice(0, 400));
  const jr = t.added(rec, EPF_PORTAL_SHEETS.JOURNAL);
  const amt = function (acc, side) { return jr.filter(function (r) { return r.fields['Account Name'] === acc; }).reduce(function (a, r) { return a + (Number(r.fields[side]) || 0); }, 0); };
  t.check('Bank ₹100 and Cash in Hand ₹425 debited; Share Capital ₹500 and Share Fee Income ₹25 credited', Math.abs(amt('Bank', 'Debit') - 100) < 0.01 && Math.abs(amt('Cash in Hand', 'Debit') - 425) < 0.01 && Math.abs(amt('Share Capital', 'Credit') - 500) < 0.01 && Math.abs(amt('Share Fee Income', 'Credit') - 25) < 0.01,
    JSON.stringify(jr.map(function (r) { return [r.fields['Account Name'], r.fields['Debit'], r.fields['Credit']]; })));
  t.balanced(rec);
  t.check('the bank line is linked to both entries', t.changed(rec, 'Reconciliation Queue', 'Matched Portal Intimation ID').some(function (c) { return (c.to.match(/JRN-/g) || []).length === 2; }), JSON.stringify(t.changed(rec, 'Reconciliation Queue')).slice(0, 300));
  const b = epfAdminCashBankBook(t.token, '', '');
  const cash = (b.accounts || []).find(function (a) { return a.key === 'CASH'; }) || {};
  t.check('Cash book receipts include the ₹425', Math.abs(Number(cash.receipts) - 425) < 0.01, JSON.stringify(cash));
  // Membership fee at the old ₹25 rate, kept on the member's ID.
  const line2 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 4), amount: 25, ref: '621500000998', narration: 'UPI/CR/621500000998/DRYRUN ETA', balance: 700025 });
  const mf = t.step('Record ₹25 membership fee (old rate)', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: line2, lines: [{ type: 'MEMBER', memberId: D, purpose: 'MEMBERSHIP_FEE', amount: 25 }] }] }); });
  t.ok(mf);
  const mj = t.added(mf, EPF_PORTAL_SHEETS.JOURNAL);
  t.check('Membership Fee Income ₹25 credited on the member\'s ID', mj.some(function (r) { return r.fields['Account Name'] === 'Membership Fee Income' && Math.abs(Number(r.fields['Credit']) - 25) < 0.01; }) && mj.every(function (r) { return String(r.fields['Member ID'] || D) === D; }),
    JSON.stringify(mj.map(function (r) { return [r.fields['Account Name'], r.fields['Credit'], r.fields['Member ID']]; })));
  t.balanced(mf);
}

// Owner, 22-12-2026: the split form had no loan interest or legacy interest
// balance (and no ledger). Made-up loan from Tally closed by hand: principal,
// interest due, legacy interest balance, plus ₹10 to a Society ledger.
function epfDryScSplitLegacy_(t) {
  const D = 'CS9000000006';
  epfDrySetup_(t, function () {
    epfDryMember_(D, 'DRYRUN ZETA MADEUP');
    epfDryPortalLoan_(D, { 'Application ID': 'TALLY-10-' + D, 'Source': 'Tally account setup', 'Loan Type': 'Salaried Secured Loan', 'Loan Status': 'ACTIVE',
      'Outstanding Principal': 200000, 'Opening Principal': 200000, 'Opening Interest': 0, 'Opening Penalty': 0, 'Opening Balance Date': epfDryDate_(2026, 10, 1),
      'Outstanding As Of Date': epfDryDate_(2026, 10, 1), 'Legacy Interest Through Date': epfDryDate_(2026, 6, 30), 'EMI Amount': 4000, 'Annual Interest Rate': 8 });
  });
  const opts = epfSmartPaymentOptions_(D, '2026-10-20');
  const loan = opts.loans[0];
  const interest = Math.round((loan.payoff - loan.principal) * 100) / 100, legacy = 4033.33;
  const amount = Math.round((loan.payoff + legacy + 10) * 100) / 100;
  const line = epfDryBankLine_({ date: epfDryDate_(2026, 10, 20), amount: amount, ref: '690000000996', narration: 'NEFT-IN/690000000996/DRYRUN ZETA', balance: 800000 });
  const splits = [
    { memberId: D, purpose: 'LOAN', loanRef: loan.ref, amount: loan.principal },
    { memberId: D, purpose: 'LOANINT', loanRef: loan.ref, amount: interest },
    { memberId: D, purpose: 'LEGACY', loanRef: loan.ref, amount: legacy },
    { type: 'LEDGER', ledger: 'Other Incomes', amount: 10 }
  ];
  const pv = t.step('Preview the split', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: splits, preview: true, note: 'DRYRUN' }); });
  const texts = JSON.stringify(pv && pv.result || pv);
  t.check('preview: loan closure with interest + principal and the legacy interest balance for 01-07-2026 to 01-10-2026, and the ledger', /loan closure of/.test(texts) && /legacy interest balance ₹4,033.33 for 01-07-2026 to 01-10-2026/.test(texts) && /Other Incomes/.test(texts), texts.slice(0, 600));
  const rec = t.step('Record the split', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: splits, preview: false, note: 'DRYRUN' }); });
  t.ok(rec);
  t.check('the loan is closed', t.changed(rec, EPF_PORTAL_SHEETS.LOANS, 'Loan Status').some(function (c) { return /clos/i.test(c.to); }), JSON.stringify(t.changed(rec, EPF_PORTAL_SHEETS.LOANS)).slice(0, 400));
  const lt = t.added(rec, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)[0];
  t.check('interest paid = interest due + legacy interest balance; principal in full', lt && Math.abs(Number(lt.fields['Interest Amount']) - (interest + legacy)) < 0.02 && Math.abs(Number(lt.fields['Principal Amount']) - loan.principal) < 0.01, JSON.stringify(lt && lt.fields).slice(0, 500));
  t.check('remark names the legacy interest balance and its period', lt && /Legacy interest balance ₹4033\.33 for 01-07-2026 to 01-10-2026/.test(lt.fields['Remarks']), lt && lt.fields['Remarks']);
  t.balanced(rec);
  const q = t.changed(rec, 'Reconciliation Queue', 'Matched Portal Intimation ID');
  t.check('the bank line is linked to the payment and the ledger entry', q.some(function (c) { return /PI-/.test(c.to) && /,/.test(c.to); }), JSON.stringify(q).slice(0, 300));
}

// Owner, 22-12-2026: PNB statements list the newest transaction first. Made-up
// file: 01-10 opens at ₹10,00,000; in bank order +5,000, -2,000, +700 (01-10),
// -300, +1,000 (02-10); the file lists them backwards (line 2 = newest).
function epfDryScBankOrder_(t) {
  epfDrySetup_(t, function () {});
  const bank = [
    { date: epfDryDate_(2026, 10, 1), dir: 'CREDIT', amount: 5000, balance: 1005000 },
    { date: epfDryDate_(2026, 10, 1), dir: 'DEBIT', amount: 2000, balance: 1003000 },
    { date: epfDryDate_(2026, 10, 1), dir: 'CREDIT', amount: 700, balance: 1003700 },
    { date: epfDryDate_(2026, 10, 2), dir: 'DEBIT', amount: 300, balance: 1003400 },
    { date: epfDryDate_(2026, 10, 2), dir: 'CREDIT', amount: 1000, balance: 1004400 }
  ];
  const ids = bank.map(function (x, i) { return epfDryBankLine_(Object.assign({ line: 2 + (bank.length - 1 - i), file: 'dryrun-newest-first.xlsx', narration: 'DRYRUN MADEUP LINE ' + (i + 1) }, x)); });
  const b = epfAdminCashBankBook(t.token, '', '');
  const brs = b.brs || {};
  t.check('statement balance = balance after the newest line (₹10,04,400), not the first line of the file\'s last day', brs.statementBalance === 1004400, JSON.stringify({ bal: brs.statementBalance, date: brs.statementDate }));
  t.check('statement balance at 30-09-2026 = before the oldest 01-10-2026 line (₹10,00,000)', brs.opening && brs.opening.statement === 1000000, JSON.stringify(brs.opening));
  const shown = (b.statement || []).map(function (x) { return x.id; });
  t.check('PNB Statement tab lists the lines oldest first in the bank\'s order', JSON.stringify(shown.filter(function (id) { return ids.indexOf(id) >= 0; })) === JSON.stringify(ids), JSON.stringify(shown));
  const close = epfPnbClosingBefore_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', true), '2026-10-02');
  t.check('closing used by the next upload\'s check = ₹10,04,400 on 02-10-2026', close && close.balance === 1004400 && close.date === '02-10-2026', JSON.stringify(close));
  const close1 = epfPnbClosingBefore_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', true), '2026-10-01');
  t.check('closing of 01-10-2026 = ₹10,03,700 (after its last transaction)', close1 && close1.balance === 1003700, JSON.stringify(close1));
  const order = epfCbBankOrder_(bank.slice().reverse().map(function (x, i) { return Object.assign({ statementRow: i + 2, file: 'f' }, x); }));
  t.check('bank order helper puts the made-up lines back in time order', order.map(function (x) { return x.balance; }).join(',') === bank.map(function (x) { return x.balance; }).join(','), order.map(function (x) { return x.balance; }).join(','));
}

// Owner's decision 21-12-2026: an old payment dated before a later loan
// payout / top-up is recorded after the latest entry as a principal reduction.
function epfDryScAfterTopUp_(t) {
  let plan;
  const pi = 'PI-DRYRUN-OLDEMI';
  epfDrySetup_(t, function () {
    epfDryMember_(EPF_DRY_MEMBER_C_, 'DRYRUN GAMMA MADEUP');
    plan = epfDryPortalLoan_(EPF_DRY_MEMBER_C_, { 'Outstanding Principal': 150000, 'Outstanding As Of Date': epfDryDate_(2026, 11, 25) });
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, { 'Transaction ID': 'LTX-DRYRUN-TOPUP', 'Loan Account ID': plan, 'Member ID': EPF_DRY_MEMBER_C_,
      'Transaction Date': epfDryDate_(2026, 11, 25), 'Transaction Type': 'Top-up Disbursement', 'Principal Amount': 50000, 'Interest Amount': 0,
      'Total Amount': 50000, 'Verification Status': 'VERIFIED', 'Accounting Status': 'POSTED', 'New Outstanding Principal': 150000, 'Remarks': 'Made-up top-up' });
    epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, { 'Intimation ID': pi, 'Member ID': EPF_DRY_MEMBER_C_, 'Payment Date': epfDryDate_(2026, 11, 15), 'Payment Mode': 'UPI',
      'Total Amount': 3000, 'Payment Category': 'Loan EMI', 'Loan Account ID': plan, 'EMI Month': '2026-11', 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': '690000000701' });
    epfDrySeed_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, { 'Intimation ID': pi, 'Member ID': EPF_DRY_MEMBER_C_ });
    epfDryBankFor_(pi);
  });
  const input = function (afterTopUp) {
    return { paymentDate: '2026-11-15', amount: 3000, paymentMode: 'UPI', reference: '690000000701', reason: 'Made-up review of an old payment',
      lines: [{ kind: 'LOAN_BALANCE', amount: 3000, loanAccountId: plan, afterTopUp: afterTopUp }] };
  };
  const refused = t.step('Without the choice: the 15-11-2026 payment is refused (a top-up on 25-11-2026 is later)', function () {
    const r = epfAdminPreviewPaymentAllocation(t.token, pi, 'INTIMATION', input(false));
    if (r.success) return r; throw new Error(r.message);
  });
  t.refused(refused, /payout \/ top-up is among them/);
  const pv = t.step('"Record it after the top-up": preview', function () {
    const r = epfAdminPreviewPaymentAllocation(t.token, pi, 'INTIMATION', input(true));
    if (!r.success) throw new Error(r.message); return r;
  });
  t.ok(pv);
  const d = (((pv.result || {}).plan || {}).lines || [])[0] ? pv.result.plan.lines[0].details : {};
  const b = d.previewBreakdown || {};
  t.check('whole ₹3,000 reduces principal, no interest', Number(b.principal) === 3000 && Number(b.interest) === 0, JSON.stringify(b));
  t.check('loan rows dated after the top-up (25-11-2026)', d.loanPostingDate === '2026-11-25', String(d.loanPostingDate));
  t.check('bank date kept as the payment date', d.paymentDate === '2026-11-15', String(d.paymentDate));
  t.check('interest charged meanwhile shown (₹3,000 × 8 % × 10 days ≈ ₹6.58)', d.previewAfterTopUp && Math.abs(Number(d.previewAfterTopUp.interestMeanwhile) - 6.58) < 0.01, JSON.stringify(d.previewAfterTopUp || {}));
  t.check('preview changes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const go = t.step('Accept', function () {
    const i = input(true); i.previewFingerprint = pv.result.fingerprint;
    const r = epfAdminAcceptPaymentAllocation(t.token, pi, 'INTIMATION', i);
    if (!r.success) throw new Error(r.message); return r;
  });
  t.ok(go);
  const tx = t.added(go, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS).filter(function (a) { return a.fields['Loan Account ID'] === plan; });
  t.check('loan transaction dated 25-11-2026 with the note', tx.length === 1 && epfDryIso_(new Date(tx[0].fields['Transaction Date'])) === '2026-11-25' && /recorded on 25-11-2026 as a principal reduction/.test(tx[0].fields['Remarks']),
    JSON.stringify(tx.map(function (a) { return [a.fields['Transaction Date'], a.fields['Remarks']]; })));
  t.check('Loans row principal 150,000 → 147,000', t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Principal').some(function (c) { return Number(c.to) === 147000; }), JSON.stringify(t.changed(go, EPF_PORTAL_SHEETS.LOANS)));
  t.check('no late penalty assessed', !t.changed(go, EPF_PORTAL_SHEETS.LOANS, 'Outstanding Penalty').some(function (c) { return Number(c.to) > 0; }));
}

/* ---------------- Member payments: receipts, share fee, bank match ---------------- */
function epfDryScPaymentLink_(t) {
  const B = 'CS9000000002', S = EPF_PORTAL_SHEETS;
  let plan;
  epfDrySetup_(t, function () { epfDryMember_(B, 'DRYRUN BETA MADEUP'); plan = epfDryPortalLoan_(B, { 'First EMI Date': epfDryDate_(2026, 11, 5) }); });
  const receipt = function (amount, day, ref) { return 'Payment successful\n₹' + amount + '\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: DRYRUN BETA\n' + day + ' Nov 2026, 10:15 am\nUPI transaction ID\n' + ref + '\nGoogle Pay'; };
  const send = function (r) { return epfPaySubmit_({ memberId: B }, { pi: r.pi, amount: r.read.amount, paymentDate: r.read.date, reference: r.read.reference, paymentMode: 'UPI', consent: 'true', primary: { purpose: 'LOAN', amount: r.read.amount, loanRef: plan } }, ''); };
  const mail = function () { return EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1] || {}; }, keyOf = function (m) { return String(m.link || '').split('?payment=')[1] || ''; };
  const books = [S.JOURNAL, S.LOAN_TRANSACTIONS, S.SHARE_TRANSACTIONS, S.LOAN_ACCOUNT_LEDGER, S.RECEIPTS];
  const clean = function (v) { return !/DRYRUN|CS9000|PLAN-|9000000002|balance after|payoff|outstanding/i.test(JSON.stringify(v)); };

  const r1 = epfDryUpload_(B, receipt('3,000', '10', '644000000901'));
  t.ok(t.step('BETA sends ₹3,000 for the EMI', function () { return send(r1); }));
  const m1 = mail(), k1 = keyOf(m1);
  t.check('the email carries a private link and says what it opens', /^[a-f0-9]{64}$/.test(k1) && /opens this payment only/.test(m1.body), JSON.stringify(m1));
  const links = epfReadTable_(EPF_PAYMENT_LINKS_SHEET_, false).records;
  t.check('only the hash of the key is kept', links.length === 1 && JSON.stringify(links).indexOf(k1) < 0 && String(links[0]['Link Hash']) === epfHash_(k1));
  const r2 = epfDryUpload_(B, receipt('1,000', '12', '644000000902'));
  t.ok(t.step('BETA sends another payment of ₹1,000', function () { return send(r2); }));
  const k2 = keyOf(mail()), v1 = epfPaymentLinkInfo(k1);
  t.check('it opens this payment only: no name, account, balance or other payment', v1.success && v1.pi === r1.pi && v1.amount === 3000 && v1.chip === EPF_PV_LABEL_ && !v1.edit && !v1.receipts.length && clean(v1) && JSON.stringify(v1).indexOf(r2.pi) < 0, JSON.stringify(v1));
  t.check('a wrong or empty key opens nothing', [k1.slice(0, 63) + (k1.slice(-1) === 'a' ? 'b' : 'a'), '', 'x', null].every(function (k) { return epfPaymentLinkInfo(k).success === false; }));
  const hub = epfGetMemberLoanHub(k1), act = epfRunPortalAction(k1, 'MEMBER', 'shares', {});
  t.check('the key is not a login', hub.success === false && act.success === false, JSON.stringify([hub, act]).slice(0, 300));
  const early = epfPaymentLinkResend(k1, { purpose: 'LOAN', amount: 1, paymentDate: '2026-11-10', reference: '1', consent: 'true' });
  t.check('it cannot be changed unless the office asked for it', early.success === false && /not waiting for your correction/.test(early.message), early.message);

  // The office asks for a correction.
  t.ok(t.step('Office asks to edit it', function () { return epfAdminAskPaymentCorrection(t.token, r1.pi, 'Dry run: the date is 11-11-2026.'); }));
  const m3 = mail(), k3 = keyOf(m3), v3 = epfPaymentLinkInfo(k3);
  t.check('the correction email opens the same payment with Edit and send again', k3 && k3 !== k1 && v3.pi === r1.pi && v3.edit && v3.edit.purpose === 'LOAN' && v3.edit.date === '2026-11-10' && /11-11-2026/.test(v3.text) && clean(v3) && !!epfPaymentLinkInfo(k1).edit, JSON.stringify(v3));
  const fixed = t.step('Corrected through the link', function () { return epfPaymentLinkResend(k3, { purpose: 'LOAN', amount: 3000, paymentDate: '2026-11-11', reference: '644000000901', consent: 'true' }); });
  t.ok(fixed);
  const row = epfReadTable_(S.PAYMENT_INTIMATIONS, false).records.filter(function (r) { return r['Intimation ID'] === r1.pi; });
  t.check('same payment number, second round, nothing posted, no balance in the answer', row.length === 1 && Number(row[0]['Review Round']) === 2 && row[0]['Verification Status'] === 'PENDING' && !fixed.result.edit && clean(fixed.result) && books.every(function (n) { return !t.added(fixed, n).length; }), JSON.stringify(fixed.result));
  t.check('only once', epfPaymentLinkResend(k3, { purpose: 'LOAN', amount: 3000, paymentDate: '2026-11-11', reference: '644000000901', consent: 'true' }).success === false);

  // Accepted: the receipt email and the receipt on the page.
  epfDryBankFor_(r1.pi);
  const acc = t.step('Office accepts it', function () { return epfReviewPaymentIntimation(t.token, r1.pi, 'VERIFIED', 'Dry run: checked.', 'INTIMATION'); });
  t.ok(acc); t.balanced(acc); epfCacheDirty_();
  const v4 = epfPaymentLinkInfo(keyOf(mail()));
  t.check('the receipt email opens the receipt of this payment', v4.success && v4.pi === r1.pi && v4.chip === 'Accepted' && v4.receipts.length > 0 && Math.abs(v4.receipts.reduce(function (s, x) { return s + x.amount; }, 0) - 3000) < 0.01 && clean(v4), JSON.stringify(v4));

  // Something is wrong.
  t.check('a report needs words', epfPaymentLinkReport(k2, 'no').success === false);
  const rep = t.step('BETA reports the other payment', function () { return epfPaymentLinkReport(k2, 'I did not make this payment. paid for the member'); });
  t.ok(rep);
  t.check('kept, sent to Requests & Grievances, no longer counted, books untouched', rep.result.reported && rep.result.chip === 'Being checked by the office' && t.added(rep, S.MEMBER_REQUESTS).length === 1 && !epfPvView_(B).items.length && books.every(function (n) { return !t.added(rep, n).length; }), JSON.stringify(rep.result));
  const list = epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {});
  t.check('the administrator sees it on the payment', /The member reported that something is wrong: I did not make this payment/.test(JSON.stringify(list)));
  t.check('reported once', epfPaymentLinkReport(k2, 'I did not make this payment at all').success === false);

  // The link ends.
  const table = epfReadTable_(EPF_PAYMENT_LINKS_SHEET_, true), old = table.records.find(function (r) { return String(r['Link Hash']) === epfHash_(k1); });
  t.check('opening is recorded', !!old['First Opened At'] && !!old['Last Opened At']);
  epfSetRecordFields_(table, old, { 'Expires At': new Date(Date.now() - 1000) });
  t.check('after its last day it does not open', /has ended/.test(epfPaymentLinkInfo(k1).message) && epfPaymentLinkReport(k1, 'long enough text').success === false);
  const members = epfReadTable_(S.MEMBERS, true), me = members.records.find(function (r) { return r['Member ID'] === B; });
  epfSetRecordFields_(members, me, { 'Email ID': 'dryrun.changed@example.invalid' });
  t.check('nor when the registered email was changed', /registered email was changed/.test(epfPaymentLinkInfo(k2).message), epfPaymentLinkInfo(k2).message);
}

function epfDryScProvisional_(t) {
  const A = 'CS9000000001', B = 'CS9000000002', S = EPF_PORTAL_SHEETS;
  let plan;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(B, { 'Outstanding Interest': 500, 'First EMI Date': epfDryDate_(2026, 11, 5) });
    epfDrySeed_(S.SHARE_TRANSACTIONS, { 'Share Transaction ID': 'SHR-DRYRUN-1', 'Member ID': A, 'Transaction Date': epfDryDate_(2026, 10, 12), 'Transaction Type': 'Share Contribution', 'Number of Shares': 10, 'Total Amount': 1050, 'Verification Status': 'VERIFIED' });
  });
  const near = function (a, b) { return Math.abs(Number(a) - b) < 0.02; };
  const receipt = function (amount, day, ref, from) { return 'Payment successful\n₹' + amount + '\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: ' + from + '\n' + day + ' Nov 2026, 10:15 am\nUPI transaction ID\n' + ref + '\nGoogle Pay'; };
  const submit = function (id, r, primary, more) { return epfPaySubmit_({ memberId: id }, Object.assign({ pi: r.pi, amount: r.read.amount, paymentDate: r.read.date, reference: r.read.reference, paymentMode: 'UPI', consent: 'true', primary: primary }, more || {}), ''); };
  const books = [S.JOURNAL, S.LOAN_TRANSACTIONS, S.SHARE_TRANSACTIONS, S.LOAN_ACCOUNT_LEDGER, S.RECEIPTS];
  const untouched = function (res) { return books.every(function (n) { return !t.added(res, n).length; }) && !t.changed(res, S.LOANS, 'Outstanding Principal').length; };
  const row = function () { return epfGetMemberLoans_(B)[0]; };
  const loanAt = function (id, date) { return epfPayOptions_(id, date).loans[0]; };
  const upload = function (from, to) { epfDrySeed_('Statement Upload Log', { 'Bank Ledger Name': 'Punjab National Bank A/c', 'From Date': from, 'To Date': to, 'Uploaded At': new Date(), 'Staged Rows': 1 }, epfDryArchive_()); epfCacheDirty_(); epfDrySnapshot_(); };

  // An EMI sent on 10-11-2026.
  const before = loanAt(B, '2026-11-10'), day = epfDryDate_(2026, 11, 10), dueBefore = epfLoanDueSnapshot_(B, row(), day);
  const r1 = epfDryUpload_(B, receipt('3,000', '10', '633000000901', 'DRYRUN BETA'));
  const s1 = t.step('BETA sends ₹3,000 for the EMI', function () { return submit(B, r1, { purpose: 'LOAN', amount: 3000, loanRef: plan }); });
  t.ok(s1);
  t.check('received, subject to bank check; no Journal, loan, share, ledger or receipt row', s1.result.provisional === true && !s1.result.accepted && untouched(s1) && /subject to bank check/.test(s1.result.message), JSON.stringify(s1.result).slice(0, 500));
  const v1 = epfPvView_(B), x1 = v1.items[0] || {};
  t.check('in the member’s account with the balance after it', v1.items.length === 1 && x1.after && near(x1.after.loan, before.payoff - 3000), JSON.stringify(v1).slice(0, 600));
  const dueAfter = epfLoanDueSnapshot_(B, row(), day);
  t.check('the recorded loan balance and interest are unchanged', near(dueAfter.totalDue, dueBefore.totalDue) && near(dueAfter.interest, dueBefore.interest), dueAfter.totalDue + ' / ' + dueBefore.totalDue);
  const now = loanAt(B, '2026-11-10');
  t.check('payment screen: EMI no longer due, next month offered, recorded balance kept apart', before.dueNow === 3000 && now.dueNow === 0 && near(now.recordedPayoff, before.payoff) && near(now.payoff, before.payoff - 3000) && !now.months.some(function (m) { return m.monthKey === '2026-11'; }) && now.months.length > 0, JSON.stringify(now).slice(0, 700));
  const src = function () { return { transactions: epfReadTable_(S.LOAN_TRANSACTIONS, false).records, allocations: epfReadTable_(S.PAYMENT_ALLOCATIONS, false).records, intimations: epfReadTable_(S.PAYMENT_INTIMATIONS, false).records }; };
  const rem = epfReminderEmiDue_(row(), epfDryDate_(2026, 11, 20), src(), null, []);
  t.check('reminder does not ask for it again; it is listed as waiting', rem.months.length === 1 && rem.unpaid.length === 0 && rem.pending.length === 1, JSON.stringify(rem));
  t.check('loan follow-up waits for the bank check', /not yet confirmed by the bank/.test(epfRecoverySentNotConfirmed_({ 'Member ID': B, 'Loan Account ID': plan })));
  const hub = epfAdminViewAsMemberCall(t.token, B, 'epfGetMemberLoanHub', ['']);
  t.check('My Permanent Accounts: the note asks for the same overdue amount as the loan', hub.success && hub.record.overdueAmount === hub.loans[0].overdueAmount && hub.loans[0].provisional.amount === 3000, JSON.stringify(hub.record) + JSON.stringify(hub.loans));
  const pub = t.step('Dues without login', function () { return epfPublicPaymentDues({ mobile: '9000000002' }); }), pubText = JSON.stringify(pub.result);
  t.check('…no balance, name, provisional entry or account number', pub.result.success && !/DRYRUN|PLAN-|payoff|principal|provisional|recorded|PI-/i.test(pubText), pubText);
  const list = t.step('Payment Verification list', function () { return epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {}); });
  t.check('administrator sees it as not confirmed', /not confirmed, nothing is in the books/.test(JSON.stringify(list.result)), JSON.stringify(list.result).slice(0, 300));

  // The bank has it: the real entry takes its place, once.
  epfDryBankLine_({ date: day, amount: 3000, ref: '633000000901', narration: 'UPI/CR/633000000901/DRYRUN BE/MADEUPBANK/madeup@ybl' }); epfDrySnapshot_();
  const acc = t.step('Bank statement has it: accepted', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.ok(acc); t.balanced(acc);
  const after = epfLoanDueSnapshot_(B, row(), day), v2 = epfPvView_(B);
  t.check('counted once: real balance = the balance shown before, provisional entry gone', near(after.totalDue, before.payoff - 3000) && !v2.items.length && !v2.removed.length && !loanAt(B, '2026-11-10').provisional, after.totalDue + ' ' + JSON.stringify(v2));

  // Two waiting payments: a part payment, then shares.
  const r2 = epfDryUpload_(B, receipt('1,000', '12', '633000000902', 'DRYRUN BETA'));
  t.ok(t.step('BETA sends ₹1,000 for the loan', function () { return submit(B, r2, { purpose: 'LOAN', amount: 1000, loanRef: plan }); }));
  const held = epfShareBalance_(A).shares;
  const r3 = epfDryUpload_(A, receipt('525', '12', '633000000903', 'DRYRUN ALPHA'));
  const s3 = t.step('ALPHA sends ₹525 for 5 shares', function () { return submit(A, r3, { purpose: 'SHARES', amount: 525 }); });
  t.ok(s3);
  const v3 = epfPvView_(A), o3 = epfPayOptions_(A, '2026-11-12');
  t.check('5 shares shown as subject to bank check; shares held unchanged', v3.shares && v3.shares.shares === 5 && v3.shares.after === held + 5 && epfShareBalance_(A).shares === held && o3.shares.current === held && o3.shares.provisional.after === held + 5 && untouched(s3), JSON.stringify(v3));
  const details = epfAdminViewAsMemberCall(t.token, A, 'epfRunPortalAction', ['', 'MEMBER', 'shares', {}]);
  t.check('Shares Details shows it apart from the balance', details.success && details.provisional.shares.shares === 5, JSON.stringify(details).slice(0, 300));
  const latest = epfPayLatest_(A).shares.rows[0] || {};
  t.check('first in the latest share transactions, marked', latest.waiting === EPF_PV_LABEL_ && latest.receipt === r3.pi, JSON.stringify(latest));

  // The statement up to 30-11-2026 does not have them.
  upload(epfDryDate_(2026, 10, 1), epfDryDate_(2026, 11, 13));
  const early = t.step('Statement only up to the day after: nothing is taken out', function () { return epfPvBankCheck_('DRYRUN-ADMIN', ''); });
  t.check('…too early to say', !early.result.missing.length, JSON.stringify(early.result));
  upload(epfDryDate_(2026, 11, 14), epfDryDate_(2026, 11, 30));
  const gone = t.step('Statement up to 30-11-2026 without them', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.ok(gone);
  t.check('both named to the administrator, books untouched', gone.result.message.indexOf(r2.pi) > 0 && gone.result.message.indexOf(r3.pi) > 0 && untouched(gone), gone.result.message);
  const v4 = epfPvView_(A), v5 = epfPvView_(B);
  t.check('taken out of the accounts, with the reason', !v4.items.length && !v4.shares && /not in the Society’s bank statement/.test((v4.removed[0] || {}).text) && !v5.loans[plan] && !loanAt(B, '2026-11-12').provisional, JSON.stringify(v4));
  epfDryBankLine_({ date: epfDryDate_(2026, 11, 12), amount: 525, ref: '633000000903', narration: 'UPI/CR/633000000903/DRYRUN AL/MADEUPBANK/madeup@ybl' }); epfDrySnapshot_();
  const back = t.step('The line for ALPHA is found later', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.check('accepted; 5 shares, once', epfShareBalance_(A).shares === held + 5 && !epfPvView_(A).removed.length, back.result.message);
  t.ok(t.step('The other one is rejected', function () { return epfReviewPaymentIntimation(t.token, r2.pi, 'REJECTED', 'Dry run: not received in the bank.', 'INTIMATION'); }));
  epfCacheDirty_();
  const v6 = epfPvView_(B);
  t.check('the member sees why', !v6.items.length && v6.removed.length === 1 && /Dry run: not received in the bank/.test(v6.removed[0].text), JSON.stringify(v6));

  // A receipt for the office is not counted.
  const r4 = epfDryUpload_(B, 'Bill payment successful\n₹700\nPaid to: MADEUP ELECTRICITY COMPANY\n15 Nov 2026\nTransaction ID T12345678955');
  const s4 = t.step('A receipt sent to the office to check', function () { return submit(B, r4, { purpose: 'OFFICE', amount: 700 }, { askOffice: 'true' }); });
  t.check('listed as being checked, not in the balance', s4.result.success && !s4.result.provisional && epfPvView_(B).waiting.length === 1 && !loanAt(B, '2026-11-15').provisional, JSON.stringify(epfPvView_(B)).slice(0, 400));
}

// Loan EMI and share contribution paid together (owner, 31-12-2026).
function epfDryScLoanAndShares_(t) {
  const A = 'CS9000000001', B = 'CS9000000002', S = EPF_PORTAL_SHEETS;
  let planA, planB;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    planA = epfDryPortalLoan_(A, { 'First EMI Date': epfDryDate_(2026, 11, 5) }); planB = epfDryPortalLoan_(B, { 'First EMI Date': epfDryDate_(2026, 11, 5) });
  });
  const near = function (a, b) { return Math.abs(Number(a) - b) < 0.02; };
  const receipt = function (amount, day, ref, from) { return 'Payment successful\n₹' + amount + '\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: ' + from + '\n' + day + ' Nov 2026, 10:15 am\nUPI transaction ID\n' + ref + '\nGoogle Pay'; };
  const submit = function (id, r, more) { return epfPaySubmit_({ memberId: id }, Object.assign({ pi: r.pi, amount: r.read.amount, paymentDate: r.read.date, reference: r.read.reference, paymentMode: 'UPI', consent: 'true' }, more), ''); };
  const parts = function (pi) { return epfReadTable_(S.PAYMENT_ALLOCATIONS, false).records.filter(function (r) { return String(epfReadCell_(r, 'Intimation ID')) === pi; }); };
  const principal = function (id) { return Number(epfReadCell_(epfGetMemberLoans_(id)[0], 'Outstanding Principal')); };
  const cell = function (r, c) { return epfReadCell_(r || {}, c); };

  // Sent after login: ₹3,000 EMI + 5 shares.
  const r1 = epfDryUpload_(A, receipt('3,525', '10', '655000000901', 'DRYRUN ALPHA'));
  const s1 = t.step('ALPHA sends ₹3,525: EMI ₹3,000 and 5 shares', function () { return submit(A, r1, { primary: { purpose: 'LOAN', amount: 3000, loanRef: planA }, secondary: { purpose: 'SHARES' } }); });
  t.ok(s1);
  const p1 = parts(r1.pi), v1 = epfPvView_(A), x1 = v1.items[0] || {};
  t.check('one payment with two parts: EMI of November and 5 shares with the fee', p1.length === 2 && cell(p1[0], 'Payment Category') === 'Loan EMI' && Number(cell(p1[0], 'Component Amount')) === 3000 && cell(p1[1], 'Payment Category') === 'Share Contribution' && Number(cell(p1[1], 'Component Amount')) === 525 && Number(cell(p1[1], 'Number of Shares')) === 5 && Number(cell(p1[1], 'Share Fee')) === 25, JSON.stringify(p1));
  t.check('both show at once as received, subject to bank check; nothing in the books', s1.result.provisional === true && x1.after && x1.after.loan > 0 && v1.shares && !t.added(s1, S.JOURNAL).length && !t.added(s1, S.SHARE_TRANSACTIONS).length, JSON.stringify(v1).slice(0, 500));
  const note = String(cell(epfReadTable_(S.PAYMENT_INTIMATIONS, false).records[0], 'Member Note'));
  t.check('the office reads the two purposes, and is not asked to split it', /TWO PURPOSES/.test(note) && !/SPLIT REQUESTED|OFFICE CHECK/.test(note), note);
  const review = epfPaymentReviewRows_().find(function (r) { return r['Intimation ID'] === r1.pi; }), ctx = epfAdminGetAllocationContext(t.token, r1.pi, 'INTIMATION', '', '');
  t.check('Payment Verification names both, and the review opens with both filled in', /Loan EMI ₹3,000 \+ Share Contribution ₹525/.test(review['Payment Parts']) && ctx.success && ctx.parts.length === 2 && ctx.parts[0].kind === 'LOAN_PAID' && ctx.parts[1].kind === 'SHARE' && ctx.parts[1].numberOfShares === 5, JSON.stringify([review['Payment Parts'], ctx.parts, ctx.message]));
  t.refused(t.step('Not accepted before the bank shows it', function () { return epfReviewPaymentIntimation(t.token, r1.pi, 'VERIFIED', '', 'INTIMATION'); }), /Not accepted/);
  t.check('and nothing is left half-done', !String(cell(parts(r1.pi)[0], 'Payment Allocation State')), JSON.stringify(parts(r1.pi)[0]));

  // The statement has the line: accepted in one press.
  const beforeA = principal(A), heldA = epfShareBalance_(A).shares;
  const line = epfDryBankFor_(r1.pi);
  const got = t.step('Accept matched member payments', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.ok(got); t.balanced(got); epfCacheDirty_();
  t.check('accepted by itself', got.result.result.accepted.length === 1, got.result.message);
  const tx = (t.added(got, S.LOAN_TRANSACTIONS)[0] || {}).fields || {}, sh = (t.added(got, S.SHARE_TRANSACTIONS)[0] || {}).fields || {};
  t.check('loan: ₹3,000 as EMI of 2026-11, interest first', t.added(got, S.LOAN_TRANSACTIONS).length === 1 && Number(tx['Total Amount']) === 3000 && /EMI/.test(tx['Transaction Type']) && near(beforeA - principal(A), Number(tx['Principal Amount'])) && near(Number(tx['Principal Amount']) + Number(tx['Interest Amount']), 3000), JSON.stringify(tx));
  t.check('5 shares added', epfShareBalance_(A).shares === heldA + 5 && Number(sh['Number of Shares']) === 5, JSON.stringify(sh));
  t.check('both parts posted, payment verified, bank line used', parts(r1.pi).every(function (r) { return cell(r, 'Accounting Status') === 'POSTED'; }) && !!line && cell(epfReadTable_(S.PAYMENT_INTIMATIONS, false).records[0], 'Verification Status') === 'VERIFIED', JSON.stringify(parts(r1.pi)));
  const mail = EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1] || {};
  t.check('the receipt email names both, without “corrected by the administrator”', /3,?000/.test(mail.body) && /525/.test(mail.body) && !/Reason for correction/.test(mail.body), mail.body);
  t.refused(t.step('Once only', function () { return epfReviewPaymentIntimation(t.token, r1.pi, 'VERIFIED', '', 'INTIMATION'); }), /already/);

  // Without login, ₹3,000 + 10 shares without a fee is not possible; ₹4,050 with 10 shares is.
  const g = epfPayGuessParts_(B, 'LOANSHARES', 4050, '2026-11-12', 10), none = epfPayGuessParts_(B, 'LOANSHARES', 400, '2026-11-12', 5);
  t.check('without login: the member says how many shares, the rest is for the loan', g.primary.amount === 3000 && g.primary.purpose === 'LOAN' && g.secondary.purpose === 'SHARES' && none.primary.purpose === 'OFFICE', JSON.stringify([g, none]));
  const r2 = epfDryUpload_(B, receipt('4,050', '12', '655000000902', 'DRYRUN BETA'));
  t.ok(t.step('BETA sends ₹4,050', function () { return submit(B, r2, g); }));
  t.ok(t.step('Office asks to edit it', function () { return epfAdminAskPaymentCorrection(t.token, r2.pi, 'Dry run: only 5 shares were agreed.'); })); epfCacheDirty_();
  const x = epfReadTable_(S.PAYMENT_INTIMATIONS, false).records.find(function (r) { return cell(r, 'Intimation ID') === r2.pi; });
  t.check('the link of the email opens with both', epfPaymentLinkPurpose_(B, epfPnAllocations_(x, epfReadTable_(S.PAYMENT_ALLOCATIONS, false).records)) === 'LOANSHARES');
  t.ok(t.step('Sent again as loan only', function () { return submit(B, r2, { pi: r2.pi, resendOf: r2.pi, primary: { purpose: 'LOAN', amount: 4050, loanRef: planB } }); })); epfCacheDirty_();
  t.check('the share part is set apart, not deleted, and not counted', parts(r2.pi).length === 1 && parts('BEFORE CORRECTION ' + r2.pi).length === 1 && !epfPvView_(B).shares, JSON.stringify(epfPvView_(B)).slice(0, 300));
  t.ok(t.step('Office rejects it', function () { return epfReviewPaymentIntimation(t.token, r2.pi, 'REJECTED', 'Dry run: rejected.', 'INTIMATION'); })); epfCacheDirty_();

  // Shares named first, loan second; accepted by the administrator with changed lines in the review page.
  const r3 = epfDryUpload_(B, receipt('6,525', '14', '655000000903', 'DRYRUN BETA'));
  t.ok(t.step('BETA sends ₹6,525: shares ₹525, the rest for the loan', function () { return submit(B, r3, { primary: { purpose: 'SHARES', amount: 525 }, secondary: { purpose: 'LOAN', loanRef: planB } }); }));
  t.check('the loan stands first; the second EMI is in advance', cell(parts(r3.pi)[0], 'Payment Category') === 'Advance EMI' && Number(cell(parts(r3.pi)[0], 'Component Amount')) === 6000, JSON.stringify(parts(r3.pi)));
  epfDryBankFor_(r3.pi);
  const heldB = epfShareBalance_(B).shares, owedB = principal(B), c3 = epfAdminGetAllocationContext(t.token, r3.pi, 'INTIMATION', '', '');
  const input = { paymentDate: '2026-11-14', amount: 6525, paymentMode: 'UPI', reference: '655000000903', reason: 'Dry run: as sent.', lines: c3.parts };
  const see = epfAdminPreviewPaymentAllocation(t.token, r3.pi, 'INTIMATION', input);
  t.check('preview in the review page: two months of EMI', see.success && see.plan.lines[0].details.emiMonths.length === 2 && see.plan.lines[1].details.numberOfShares === 5, JSON.stringify(see).slice(0, 500));
  const acc = t.step('Administrator accepts it there', function () { return epfAdminAcceptPaymentAllocation(t.token, r3.pi, 'INTIMATION', Object.assign({}, input, { previewFingerprint: see.fingerprint })); });
  t.ok(acc); t.balanced(acc); epfCacheDirty_();
  t.check('loan and shares follow', epfShareBalance_(B).shares === heldB + 5 && principal(B) < owedB - 5000, principal(B) + ' / ' + owedB);
  const gone = t.step('It is taken out of the books again', function () { return epfSfFree_(function () { return epfVoidVerifiedPaymentRecord(t.token, r3.pi, 'INTIMATION', 'Dry run: taken back to test it.'); }); });
  t.ok(gone); epfCacheDirty_();
  t.check('loan and shares are as before', epfShareBalance_(B).shares === heldB && near(principal(B), owedB), principal(B) + ' / ' + owedB + ' · ' + JSON.stringify(gone.result));

  // The bank statement alone: the message is only a hint for the purpose.
  const r4 = epfDryUpload_(A, receipt('3,525', '20', '655000000904', 'DRYRUN ALPHA'));
  t.ok(t.step('ALPHA sends the same for December', function () { return submit(A, r4, { primary: { purpose: 'LOAN', amount: 3000, loanRef: planA }, secondary: { purpose: 'SHARES' } }); }));
  epfDryBankFor_(r4.pi);
  const held4 = epfShareBalance_(A).shares, owed4 = principal(A);
  const auto = t.step('Record all lines now', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_AUTO' }); });
  t.ok(auto); t.balanced(auto); epfCacheDirty_();
  t.check('recorded as EMI and shares', epfShareBalance_(A).shares === held4 + 5 && principal(A) < owed4 - 2000, JSON.stringify(auto.result).slice(0, 600));
}

// The sanction letter's processing fee page (24-12-2026): receipts read and checked, no cash.
function epfDryScLoanFeeLink_(t) {
  const A = 'CS9000000001', S = EPF_PORTAL_SHEETS, key = Utilities.getUuid() + Utilities.getUuid(), LA = 'LA-DRYRUN-FEE-1', now = new Date();
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP');
    epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': LA, 'Member ID': A, 'Loan Type': 'Regular Loan', 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': 300000, 'Sanction Date': now,
      'Processing Fee Due': 300, 'Processing Fee Status': 'PENDING', 'Processing Fee Due Date': new Date(now.getTime() + 5 * 86400000), 'Processing Fee Link Token Hash': epfHash_(key), 'Processing Fee Link Expires At': new Date(now.getTime() + 5 * 86400000) });
  });
  const receipt = function (amount, to) { return 'PAID IN ₹1.55s TO\n' + (to || 'Employees Provident Fund Staff Co\nOp Credit Society Ltd') + '\n₹' + amount + '\n24 NOV 2026, 12:11 AM\nTXN ID: 642400000914\nPAY VIA CRED UPI\nearn ₹30 cashback in\nyour wallet'; };
  let text = '', seen = null, files = 0;
  const store = epfSavePaymentProof_, ocr = epfReadProofText_;
  epfSavePaymentProof_ = function () { return 'https://drive.google.com/file/d/DRYRUNFILE00' + (++files) + '/view'; };
  epfReadProofText_ = function (id, clean, expected) { seen = { clean: clean, expected: expected }; return text; };
  const read = function (label, words) { text = words; return t.step(label, function () { return epfReadLoanFeeReceiptByLink(key, { name: 'r.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,' + Utilities.base64Encode(words), clean: 'data:image/png;base64,AAAA' }); }); };
  const submit = function (more) { return epfSubmitLoanFeeIntimationByLink(key, Object.assign({ paymentDate: '2026-11-24', paymentMode: 'UPI', reference: '642400000914', consent: 'true' }, more)); };
  try {
    const info = epfGetLoanFeeIntimationInfo(key);
    t.check('the link opens with the fee', info.success && info.amount === 300 && !info.alreadySubmitted, JSON.stringify(info));
    t.check('a wrong link reads nothing', epfReadLoanFeeReceiptByLink('x', {}).success === false);
    const wrong = read('Receipt for another amount', receipt('200'));
    t.check('refused at the upload, with both amounts', wrong.result.success === false && /₹200/.test(wrong.result.message) && /₹300/.test(wrong.result.message) && !t.added(wrong, S.PAYMENT_INTIMATIONS).length, JSON.stringify(wrong.result));
    const other = read('Receipt of a payment to a shop', receipt('300', 'DRYRUN SHOP MADEUP'));
    t.check('refused: not to the Society', other.result.success === false && /not a payment to the Society/.test(other.result.message), JSON.stringify(other.result));
    const good = read('Receipt for the fee', receipt('300'));
    t.check('read: ₹300, date and reference; the clean copy and the fee go to the reader', good.result.success && good.result.read.amount === 300 && good.result.read.date === '2026-11-24' && good.result.read.reference === '642400000914' && seen.expected === 300 && !!seen.clean, JSON.stringify([good.result, seen]));
    t.check('no name, balance or address of the file goes to the page', !/DRYRUN|CS9000|drive\.google|PLAN-/i.test(JSON.stringify(good.result)), JSON.stringify(good.result));
    const cash = t.step('Cash from the link', function () { return submit({ pi: good.result.pi, paymentMode: 'Cash' }); });
    t.check('cash is refused', cash.result.success === false && /Society office/.test(cash.result.message) && !t.added(cash, S.PAYMENT_INTIMATIONS).length, JSON.stringify(cash.result));
    const typedNoRef = t.step('Typed without reference or proof', function () { return submit({ reference: '' }); });
    t.check('refused', typedNoRef.result.success === false && !t.added(typedNoRef, S.PAYMENT_INTIMATIONS).length, JSON.stringify(typedNoRef.result));
    const sent = t.step('Submitted with the receipt', function () { return submit({ pi: good.result.pi }); });
    t.ok(sent);
    const row = (t.added(sent, S.PAYMENT_INTIMATIONS)[0] || {}).fields || {}, part = (t.added(sent, S.PAYMENT_ALLOCATIONS)[0] || {}).fields || {};
    t.check('one payment of ₹300 for the fee of this application, waiting for the office', Number(row['Total Amount']) === 300 && row['Verification Status'] === 'PENDING' && part['Loan Application ID'] === LA && part['Payment Category'] === 'Loan Processing Fee', JSON.stringify([row, part]));
    t.check('nothing in the books yet', !t.added(sent, S.JOURNAL).length);
    epfCacheDirty_();
    t.check('the link then says it is waiting, and a second one is not recorded', epfGetLoanFeeIntimationInfo(key).alreadySubmitted === true && /already awaiting/.test(submit({ pi: good.result.pi }).message));
    t.ok(t.step('Office asks to edit it', function () { return epfAdminAskPaymentCorrection(t.token, sent.result.recordId, 'Dry run: the date is not right.'); })); epfCacheDirty_();
    t.check('while the office waits for a correction, no second payment from here', /asked you to correct/.test(epfGetLoanFeeIntimationInfo(key).message));
    t.ok(t.step('Office rejects it', function () { return epfReviewPaymentIntimation(t.token, sent.result.recordId, 'REJECTED', 'Dry run: rejected.', 'INTIMATION'); })); epfCacheDirty_();
    const typed = t.step('Typed details with a proof link', function () { return submit({ reference: '642400000915', paymentMode: 'NEFT / IMPS', proofUrl: 'https://example.invalid/receipt' }); });
    t.ok(typed);
    t.check('recorded, and the office sees that nothing was read', /typed by the member/.test(JSON.stringify(t.added(typed, S.PAYMENT_INTIMATIONS))), JSON.stringify(t.added(typed, S.PAYMENT_INTIMATIONS)));
  } finally { epfSavePaymentProof_ = store; epfReadProofText_ = ocr; }
}
function epfDryUpload_(memberId, text, through) {
  const read = epfParsePaymentReceipt_(text), payer = epfReceiptName_(text, 'PAYER');
  const member = epfGetMemberRecord_(memberId), pi = epfNextPiNumber_();
  epfPaymentUploadsTable_();
  epfAppendRecord_(EPF_PAYMENT_UPLOADS_SHEET_, { 'PI Number': pi, 'Member ID': memberId, 'Uploaded At': new Date(), 'Proof URL': 'https://example.invalid/' + pi, 'File Name': 'dryrun.jpg', 'File Hash': pi,
    'Read Amount': read.amount || '', 'Read Date': read.date, 'Read Reference': read.reference, 'Read Mode': read.mode, 'Payee Check': epfPayeeCheck_(text), 'Receipt Warning': read.warning,
    'Read Text': text, 'Status': 'DRAFT', 'Payer Name': payer, 'Payer Check': epfPayerCheck_(payer, epfReadCell_(member, 'Full Name')), 'Payee Name': epfReceiptName_(text, 'PAYEE'), 'Uploaded Through': through || 'LOGIN' });
  return { pi: pi, read: read };
}
// One payment screen behind every menu, reminder and email link (23-12-2026).
function epfDryScOnePaymentScreen_(t) {
  const A = 'CS9000000001', APPS = EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, PI = EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, token = 'DRYRUN-PAY-' + Utilities.getUuid(), now = new Date();
  let plan;
  const setting = function (name, value) { epfDrySeed_(EPF_PORTAL_SHEETS.SETTINGS, { 'Setting Name': name, 'Setting Value': value, 'Status': 'Active' }); };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP');
    plan = epfDryPortalLoan_(A);
    epfCache_().put('MEMBER_SESSION_' + token, A, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + A); epfPuSessionStart_(token);
    EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + token);
  });

  const o1 = t.step('No receipt: open the typed details', function () { return epfSmartPaymentTyped(token); });
  t.ok(o1);
  const pi = o1.result.pi;
  t.check('a payment number, the same choices as after an upload, nothing read', /^PI-/.test(pi) && o1.result.options.loans.some(function (l) { return l.ref === plan; }) && JSON.stringify(o1.result.read) === '{}', JSON.stringify(o1.result).slice(0, 300));
  epfCacheDirty_();
  t.check('opening it again gives the same number', epfSmartPaymentTyped(token).pi === pi);
  const typed = { pi: pi, amount: 2000, paymentDate: '2026-11-12', reference: '641600000905', paymentMode: 'NEFT / IMPS', consent: 'true', primary: { purpose: 'LOAN', amount: 2000, loanRef: plan } };
  const noRef = t.step('Typed without a date', function () { return epfSmartPaymentSubmit(token, Object.assign({}, typed, { paymentDate: '' })); });
  t.check('refused, nothing recorded', noRef.result.success === false && !t.added(noRef, PI).length, JSON.stringify(noRef.result));
  const sent = t.step('Typed payment submitted', function () { return epfSmartPaymentSubmit(token, typed); });
  t.ok(sent);
  const row = (t.added(sent, PI)[0] || { fields: {} }).fields;
  t.check('waiting, NEFT / IMPS, and the note says that no receipt was uploaded', row['Verification Status'] === 'PENDING' && row['Payment Mode'] === 'NEFT / IMPS' && /typed by the member; no receipt was uploaded/.test(JSON.stringify(row)) && !/OFFICE CHECK/.test(JSON.stringify(row)), JSON.stringify(row).slice(0, 700));
  t.check('nothing in the books yet', !t.added(sent, EPF_PORTAL_SHEETS.JOURNAL).length);
  epfCacheDirty_();
  const next = epfSmartPaymentTyped(token);
  t.check('the next typed payment gets its own number', next.success && next.pi !== pi, JSON.stringify(next).slice(0, 200));

  const d0 = epfGetMemberPayScreen(token), day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10), d1 = epfGetMemberPayScreen(token, epfDryIso_(day));
  const pay = function (r) { return r.options.loans.find(function (l) { return l.ref === plan; }).payoff; };
  t.check('dues on a later day carry the interest to that day', d1.options.later === true && d1.options.day === epfDryIso_(day) && pay(d1) > pay(d0) && !d0.options.later, pay(d0) + ' ' + pay(d1));
  t.check('a past day gives today', epfGetMemberPayScreen(token, '2026-01-01').options.later === false);

  t.check('no bank account is shown until the Society has entered it', d0.bank === null);
  const imps = 'IMPS transfer successful\nAmount ₹2,000\nTo account XXXXXX4321\nBeneficiary: SOCIETY LOAN\nDate 13 Nov 2026\nReference number 641700000906';
  t.check('an IMPS receipt with only an account number is not known yet: not refused, the bank statement decides', epfPayeeCheck_(imps) === 'UNKNOWN');
  setting('PAYMENT_BANK_ACCOUNT_NUMBER', '000000004321'); setting('PAYMENT_BANK_IFSC', 'made0000001'); epfCacheDirty_();
  const bank = epfGetMemberPayScreen(token).bank;
  t.check('…entered: shown after login', bank && bank.account === '000000004321' && bank.ifsc === 'MADE0000001', JSON.stringify(bank));
  t.check('…and the IMPS receipt counts as paid to the Society; another account does not', epfPayeeCheck_(imps) === 'MATCHED' && epfPayeeCheck_(imps.replace('4321', '4329')) === 'NOT_FOUND');
  // The member's own name for the account, and YONO (owner, 31-12-2026; made-up here).
  const own = [['SBI YONO', 'YONO SBI\nFund Transfer Successful\nAmount ₹ 5,000.00\nPaid to YONO\nBeneficiary Nickname: MY LOAN\nTo A/c No. XXXXXXXX4321\nFrom A/c XXXXXXX7788\n16 Nov 2026\nReference No. IGAKDRY001'],
    ['spaces', 'Paid to\nMADEUP NICKNAME\nXXXX XXXX 4321\nDebited from\nXXXXXX7788'], ['dots', 'IMPS\nTo MADEUP NICKNAME\nA/c no ...4321'], ['ending', 'Money sent to MADEUP NICKNAME, account ending 4321'], ['only the digits', 'Transfer to MADEUP NICKNAME\nA/c No: 4321'], ['in full', 'To MADEUP NICKNAME\n0000 0000 4321'], ['credited', 'a/c XX7788 debited by Rs 5000, a/c XX4321 credited']];
  t.check('last four digits of the Society account: paid to the Society, whatever name is shown', own.every(function (x) { return epfPayeeCheck_(x[1]) === 'MATCHED'; }), JSON.stringify(own.map(function (x) { return [x[0], epfPayeeCheck_(x[1])]; })));
  t.check('…the same with another receiver account is refused, also when the payer’s own account ends in 4321', own.slice(0, 5).every(function (x) { return epfPayeeCheck_(x[1].replace('4321', '4329')) === 'NOT_FOUND'; }) && epfPayeeCheck_('To MADEUP NICKNAME\nXXXX4329\nDebited from\nXXXX4321') === 'NOT_FOUND', JSON.stringify(own.map(function (x) { return epfPayeeCheck_(x[1].replace('4321', '4329')); })));
  t.check('YONO, SBI and other app names are never the receiver or the payer', ['Paid to YONO', 'Paid to\nYONO SBI', 'To: State Bank of India', 'Paid to YONO Lite SBI', 'To Google Pay'].every(function (x) { return epfReceiptName_(x, 'PAYEE') === '' && epfPayeeCheck_(x) === 'UNKNOWN'; }) && epfReceiptName_('From: YONO SBI', 'PAYER') === '' && epfReceiptName_(own[0][1], 'PAYEE') === 'MY LOAN' && epfReceiptName_('Paid to MADEUP SOCIETY via YONO', 'PAYEE') === 'MADEUP SOCIETY', JSON.stringify(['Paid to YONO', 'Paid to\nYONO SBI', 'To: State Bank of India', 'Paid to YONO Lite SBI', 'To Google Pay', own[0][1], 'Paid to MADEUP SOCIETY via YONO'].map(function (x) { return [epfReceiptName_(x, 'PAYEE'), epfPayeeCheck_(x)]; })));
  t.check('a nickname without any account number: not refused, not called paid to the Society', epfPayeeCheck_('IMPS successful\nBeneficiary: MADEUP NICKNAME\n₹5,000') === 'UNKNOWN' && epfPayeeCheck_('Paid to EPF LOAN\n₹5,000') === 'UNKNOWN');
  t.check('…a shop or a bill is still refused', epfPayeeCheck_('Paid to MADEUP SHOP\n₹500') === 'NOT_FOUND' && epfPayeeCheck_('YONO SBI\nBill payment\nPaid to MADEUP ELECTRICITY') === 'NOT_FOUND');
  t.check('…never without login', !/000000004321/.test(JSON.stringify(epfGetPublicPaymentQr()) + JSON.stringify(epfPublicPaymentDues({ mobile: '9000000001' }))));

  setting('PAYMENT_UPI_ID', 'madeup.society@examplebank'); epfCacheDirty_();
  const links0 = epfGetPublicPaymentQr();
  setting('PAYMENT_UPI_APP_LINKS', 'YES'); epfCacheDirty_();
  t.check('the UPI app buttons are off; PAYMENT_UPI_APP_LINKS = YES brings them back', links0.success && links0.appLinks === false && epfGetPublicPaymentQr().appLinks === true);

  epfDrySeed_(APPS, Object.assign({ 'Application ID': 'LA-DRYRUN-DOC-9', 'Member ID': A, 'Loan Type': 'Regular Loan', 'Application Status': 'DISBURSED', 'Disbursement Date': new Date(now.getFullYear(), now.getMonth(), now.getDate() - 40) },
    epfDocPenaltySubmitFields_('https://drive.google.com/made-up', now, 5, 500, 'Made-up: was in hospital')));
  epfCacheDirty_();
  epfAdminDecideDocumentPenaltyWaiver(t.token, 'LA-DRYRUN-DOC-9', 200, 'Made-up: reduced by the committee'); epfCacheDirty_(); epfDrySnapshot_();
  const up = epfDryUpload_(A, 'Payment successful\n₹200\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: DRYRUN ALPHA\n14 Nov 2026, 10:15 am\nUPI transaction ID\n641800000907\nGoogle Pay');
  const doc = t.step('Late documents charge paid with an uploaded receipt', function () { return epfSubmitPostDisbursementPenaltyPayment(token, 'LA-DRYRUN-DOC-9', { amount: 200, paymentDate: epfDryIso_(now), paymentMode: 'UPI', reference: up.read.reference, proofUrl: 'https://drive.google.com/made-up-receipt', receiptPi: up.pi }); });
  t.ok(doc);
  const far = epfPayRefuseAmount_({ success: true, read: { amount: 200 }, checks: [] }, 5000);
  t.check('upload: a receipt for another amount is refused, with both amounts', far.refused && far.reason === 'AMOUNT' && /₹200/.test(far.text) && /₹5,000/.test(far.text), JSON.stringify(far));
  t.check('…an unread amount or no chosen amount is not refused', !epfPayRefuseAmount_({ success: true, read: { amount: 0 }, checks: [] }, 5000).refused && !epfPayRefuseAmount_({ success: true, read: { amount: 200 }, checks: [] }, 0).refused);
  const half = epfDryUpload_(A, 'Payment successful\n₹2,500\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: DRYRUN ALPHA\n15 Nov 2026');
  const send = function (amount) { return epfSmartPaymentSubmit(token, { pi: half.pi, amount: amount, paymentDate: '2026-11-15', reference: '641900000908', paymentMode: 'UPI', consent: 'true', primary: { purpose: 'LOAN', amount: amount, loanRef: plan } }); };
  const other = t.step('Submitted with another amount than on the receipt', function () { return send(3000); });
  t.check('refused, nothing recorded', other.result.success === false && /amount does not match/.test(other.result.message) && !t.added(other, PI).length, JSON.stringify(other.result));
  const same = t.step('Same amount; only the bank reference was not clear and is filled in', function () { return send(2500); });
  t.ok(same);
  t.check('counted as paid, provisionally', same.result.provisional === true && /filled in by the member/.test(JSON.stringify(t.added(same, PI))) && !/OFFICE CHECK/.test(JSON.stringify(t.added(same, PI))), JSON.stringify(same.result).slice(0, 300));
  const blank = epfDryUpload_(A, 'zzz');
  const filled = t.step('A picture that cannot be read: the member fills in the details', function () { return epfSmartPaymentSubmit(token, { pi: blank.pi, amount: 1700, paymentDate: '2026-11-18', reference: '642000000909', paymentMode: 'UPI', consent: 'true', primary: { purpose: 'LOAN', amount: 1700, loanRef: plan } }); });
  t.ok(filled);
  // Without login: the amount first, and the receipt must show it (owner, 23-12-2026).
  const noAmount = t.step('Without login: a receipt without the amount entered first', function () { return epfPublicPaymentUpload({ mobile: '9000000001', purpose: 'LOAN', file: {} }); });
  t.check('refused before the receipt is stored', noAmount.result.success === false && /Enter the amount you paid first/.test(noAmount.result.message) && !t.added(noAmount, EPF_PAYMENT_UPLOADS_SHEET_).length, JSON.stringify(noAmount.result));
  const open1 = epfDryUpload_(A, 'zzz'), key = 'DRYRUN-' + Utilities.getUuid();
  epfCache_().put('PAY_UPLOAD_' + key, JSON.stringify({ memberId: A, pi: open1.pi, purpose: 'LOAN', expected: 1600 }), 900); EPF_DRY_RUN_.cacheKeys.push('PAY_UPLOAD_' + key);
  const publicSend = function (amount, more) { return epfPublicPaymentSubmit(Object.assign({ key: key, consent: 'true', purpose: 'LOAN', amount: amount, paymentDate: '2026-11-19', reference: '642100000910' }, more || {})); };
  const wrong = t.step('Without login: unread receipt, another amount typed, also for the office', function () { return [publicSend(1500), publicSend(1500, { askOffice: 'true' })]; });
  t.check('both refused, nothing recorded', wrong.result.every(function (r) { return r.success === false && /amount does not match/.test(r.message); }) && !t.added(wrong, PI).length, JSON.stringify(wrong.result));
  const right = t.step('Without login: the amount chosen', function () { return publicSend(1600); });
  t.ok(right);
  // A CRED receipt (owner, 23-12-2026; made-up here): pale pattern, no readable ₹ sign, "TXN ID", receiver cut short.
  const cred = function (sign, amount) { return 'DRYRUN ALPHA MADEUP paid\nEmployees Provident Fund Sta...\n9000000099m@pnb\n' + sign + (amount || '525') + '\nSHARE CONTRIBUTION 9000000001\npaid securely by\nCRED\npowered by UPI\n20 NOV 2026, 11:45PM | TXN ID: 642300000912'; };
  const reads = ['₹', '', '%', 'F ', '₹ '].map(function (s) { return epfParsePaymentReceipt_(cred(s), 525); });
  t.check('CRED receipt: amount, date and transaction ID are read, with or without the ₹ sign', reads.every(function (r) { return r.amount === 525 && r.date === '2026-11-20' && r.reference === '642300000912' && r.mode === 'UPI' && !r.warning; }), JSON.stringify(reads));
  t.check('…₹ taken for a digit, or another amount without its sign: not read, never refused for it', epfParsePaymentReceipt_(cred('7'), 525).amount === null && epfParsePaymentReceipt_(cred('7'), 525).amountSeen === null && epfParsePaymentReceipt_(cred('', '200'), 525).amount === null && epfParsePaymentReceipt_(cred('', '200'), 525).amountSeen === 200);
  t.check('…another amount with its sign is still refused', epfPayRefuseAmount_({ success: true, read: epfParsePaymentReceipt_(cred('₹', '200'), 525), checks: [] }, 525).refused === true);
  t.check('…payer and receiver are read, and it is a payment to the Society', epfReceiptName_(cred('₹'), 'PAYER') === 'DRYRUN ALPHA MADEUP' && /^Employees Provident Fund Sta/.test(epfReceiptName_(cred('₹'), 'PAYEE')) && epfPayeeCheck_(cred('₹')) === 'MATCHED' && epfPayeeCheck_('SOMEBODY paid\nEmployees Provident Fund Organisation\n₹525') === 'NOT_FOUND', epfReceiptName_(cred('₹'), 'PAYEE'));
  // CRED's green success screen (owner, 24-12-2026; made-up here): "PAID IN 1.55s TO", coins above, a cashback offer below.
  const green = function (time, amount) { return '12:13\n1,01,804\nPAID IN ' + time + ' TO\nEmployees Provident Fund Staff Co\nOp Credit Society Ltd\n' + amount + '\n24 NOV 2026, 12:11 AM\nTXN ID: 642400000913\nPayment details >\nPAY VIA CRED UPI\nearn ₹30 cashback in\nyour BigBasket wallet'; };
  const paid = function (text, want) { return epfParsePaymentReceipt_(text, want).amount; };
  const screens = [['1.55s', '₹10,000'], ['₹ 1.55s', '₹10,000'], ['₹1.55 s', '10,000'], ['+ 1.555', '₹10,000'], ['₹1.55', '₹10,000'], ['1.55', '210,000']].map(function (x) { return epfParsePaymentReceipt_(green(x[0], x[1]), 10000); });
  t.check('CRED success screen: ₹10,000, never the 1.55 seconds, the coins or the ₹30 cashback', screens.every(function (r) { return r.amount === 10000 && r.date === '2026-11-24' && r.reference === '642400000913' && !r.warning; }), JSON.stringify(screens));
  t.check('…also when no amount was chosen first', paid(green('₹1.55s', '₹10,000')) === 10000 && paid(green('1.55s', '₹10,000')) === 10000);
  t.check('…and it is refused when another amount was chosen', epfPayRefuseAmount_({ success: true, read: epfParsePaymentReceipt_(green('₹1.55s', '₹10,000'), 525), checks: [] }, 525).refused === true && paid(green('₹1.55s', '₹10,000'), 525) === 10000);
  const other3 = [['Paid to\nSOCIETY\n₹3,000\nWallet balance ₹525\nYou won ₹25 cashback', 3000], ['Available balance\n₹52,500.00\nAmount: Rs. 3,000.00', 3000], ['Rs 3000 debited from a/c XX4321 on 24-11-26. Avl Bal Rs 52500', 3000],
    ['Amount debited from A/C XXXX4321\nINR 3,000.00\nCharges ₹5.90', 3000], ['Total amount 3,000.00', 3000], ['₹3,000 paid successfully', 3000], ['You paid ₹3,000 to the Society', 3000], ['Completed in 2 s\n₹ 3000 /-', 3000]];
  t.check('other receipts: the money paid, not balance, cashback, charges or account digits; 525 chosen is refused', other3.every(function (x) { return paid(x[0]) === x[1] && paid(x[0], 525) === x[1] && paid(x[0], 3000) === x[1]; }), JSON.stringify(other3.map(function (x) { return [paid(x[0]), paid(x[0], 525), paid(x[0], 3000)]; })));
  const two = epfParsePaymentReceipt_('Bill ₹700 and part ₹300 paid', 525);
  t.check('two amounts that cannot be told apart: asked, not refused', two.amount === null && two.amountSeen === 700, JSON.stringify(two));
  t.check('a different amount is read once more before it is refused', epfReceiptGaps_(cred('₹', '200'), 525) === true && epfReceiptGaps_(cred('₹'), 525) === false);
  const ocr = epfOcrBlobText_, ocrFile = epfOcrProofFileText_;
  let second = 0;
  try {
    epfOcrProofFileText_ = function () { return 'DRYRUN ALPHA MADEUP paid\nCRED'; };
    epfOcrBlobText_ = function () { second++; return cred(''); };
    const both = epfParsePaymentReceipt_(epfReadProofText_('x', 'data:image/png;base64,AAAA', 525), 525);
    t.check('a receipt read only in part is read again from its clean copy', second === 1 && both.amount === 525 && both.reference === '642300000912', JSON.stringify(both));
    epfOcrProofFileText_ = function () { return cred('₹'); };
    epfReadProofText_('x', 'data:image/png;base64,AAAA', 525);
    t.check('…one read in full is not', second === 1);
  } finally { epfOcrBlobText_ = ocr; epfOcrProofFileText_ = ocrFile; }
  // The same amount a few days apart: another 12-digit UPI reference = another payment; otherwise the tick is offered.
  const pay525 = function (ref, day, more) {
    const u = epfDryUpload_(A, 'zzz'), k = 'DRYRUN-' + Utilities.getUuid();
    epfCache_().put('PAY_UPLOAD_' + k, JSON.stringify({ memberId: A, pi: u.pi, purpose: 'SHARES', expected: 525 }), 900); EPF_DRY_RUN_.cacheKeys.push('PAY_UPLOAD_' + k);
    return function (again) { return epfPublicPaymentSubmit(Object.assign({ key: k, consent: 'true', purpose: 'SHARES', amount: 525, paymentDate: day, reference: ref }, again || {})); };
  };
  t.ok(t.step('₹525 for shares', function () { return pay525('642200000911', '2026-11-17')(); }));
  epfCacheDirty_();
  t.ok(t.step('₹525 again three days later, another UPI reference: taken without a question', function () { return pay525('642300000912', '2026-11-20')(); }));
  epfCacheDirty_(); epfDrySnapshot_();
  const third = pay525('T26112100001', '2026-11-21'), asked = t.step('₹525 with a reference that cannot be compared', function () { return third(); });
  t.check('taken with a star, not refused', asked.result.success && asked.result.star === true && t.added(asked, PI).length === 1 && /★ SENT AGAIN/.test(JSON.stringify(t.added(asked, PI)[0])), JSON.stringify(asked.result));
  const fourth = pay525('T26112100002', '2026-11-21'); epfCacheDirty_();
  const ticked = t.step('…another one, ticked as a separate payment', function () { return fourth({ separatePayment: 'true' }); });
  t.check('taken without a star', ticked.result.success && !ticked.result.star, JSON.stringify(ticked.result));
  t.check('that receipt is used up', t.changed(doc, EPF_PAYMENT_UPLOADS_SHEET_, 'Status').some(function (c) { return c.to === 'SUBMITTED'; }), JSON.stringify(doc.result));
}

function epfDryScMemberPay_(t) {
  const A = 'CS9000000001', B = 'CS9000000002';
  let plan;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    plan = epfDryPortalLoan_(B);
  });
  const receipt = function (amount, day, ref, from) { return 'Payment successful\n₹' + amount + '\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: ' + from + '\n' + day + ' Nov 2026, 10:15 am\nUPI transaction ID\n' + ref + '\nNote: Loan Processing Fee\nGoogle Pay'; };
  const jsum = function (res, acc, side) { return t.added(res, EPF_PORTAL_SHEETS.JOURNAL).filter(function (r) { return r.fields['Account Name'] === acc; }).reduce(function (a, r) { return a + (Number(r.fields[side]) || 0); }, 0); };
  const mails = function () { return EPF_DRY_RUN_.emails.map(function (e) { return e.subject + ' ' + (e.body || ''); }).join(' | '); };
  const line = function (amount, day, ref, name) { const id = epfDryBankLine_({ date: epfDryDate_(2026, 11, day), amount: amount, ref: ref, narration: 'UPI/CR/' + ref + '/' + name + '/MADEUPBANK/madeup@ybl' }); epfDrySnapshot_(); return id; };
  const submit = function (r, more) { return epfPaySubmit_({ memberId: more.memberId || A }, Object.assign({ pi: r.pi, amount: r.read.amount, paymentDate: r.read.date, reference: r.read.reference, paymentMode: 'UPI', consent: 'true' }, more), ''); };

  // The automatic acceptance used until 23-12-2026 is still there as a setting.
  epfDrySeed_(EPF_PORTAL_SHEETS.SETTINGS, { 'Setting Name': 'PAYMENT_CONFIRM_BY', 'Setting Value': 'BANK_STATEMENT', 'Status': 'Active' }); epfCacheDirty_(); epfDrySnapshot_();
  // Reading the receipt.
  const bill = epfDryUpload_(A, 'Bill payment successful\n₹1,146\nPaid to: MADEUP ELECTRICITY COMPANY\n05 Nov 2026\nTransaction ID T12345678901');
  const refused = t.step('An electricity bill is refused', function () { return submit(bill, { primary: { purpose: 'OFFICE', amount: 1146 } }); });
  t.check('refused: not a payment to the Society', /not a payment to the Society/.test(JSON.stringify(refused.result)) && !t.added(refused, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).length, JSON.stringify(refused.result));
  const asked = t.step('…but the member can ask the office to check it', function () { return submit(bill, { askOffice: 'true', primary: { purpose: 'OFFICE', amount: 1146 } }); });
  t.ok(asked);
  t.check('waiting for the office, with the reason', /OFFICE CHECK: This is not a payment/.test(JSON.stringify(t.added(asked, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS))), JSON.stringify(asked.result));

  // ₹500 for 5 shares, no share fee.
  const s1 = epfDryUpload_(A, receipt('500', '06', '631000000801', 'DRYRUN ALPHA'));
  t.check('receipt read: amount, date, reference; "Processing Fee" in the note is not "pending"', s1.read.amount === 500 && s1.read.date === '2026-11-06' && s1.read.reference === '631000000801' && !s1.read.warning, JSON.stringify(s1.read));
  const sub = t.step('₹500 for 5 shares without the share fee', function () { return submit(s1, { primary: { purpose: 'SHARES', amount: 500 } }); });
  t.ok(sub);
  t.check('recorded as waiting, 5 shares, share fee 0', t.added(sub, EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS).some(function (a) { return Number(a.fields['Number of Shares']) === 5 && Number(a.fields['Share Fee']) === 0; }) && !sub.result.accepted, JSON.stringify(sub.result).slice(0, 300));
  t.check('member told at once: share fee ₹25 payable', /Share fee payable ₹25/.test(mails()), mails());
  line(500, 6, '631000000801', 'DRYRUN AL');
  const acc = t.step('Bank statement has the same reference and amount: accepted', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.ok(acc);
  t.check('Bank ₹500 → Share Capital ₹500; Share Fee Receivable ₹25 → Share Fee Income ₹25', jsum(acc, 'Bank', 'Debit') === 500 && jsum(acc, 'Share Capital', 'Credit') === 500 && jsum(acc, 'Share Fee Receivable', 'Debit') === 25 && jsum(acc, 'Share Fee Income', 'Credit') === 25,
    JSON.stringify(acc.result).slice(0, 500) + JSON.stringify(t.added(acc, EPF_PORTAL_SHEETS.JOURNAL).map(function (r) { return [r.fields['Account Name'], r.fields['Debit'], r.fields['Credit']]; })));
  t.balanced(acc);
  t.check('share fee due from the member is ₹25', epfShareFeeDueOf_(A) === 25, String(epfShareFeeDueOf_(A)));
  const told = epfPayBalanceLines_(A, { paymentType: 'Share Contribution' }).join(' | ');
  t.check('confirmation email: shares held, fee still to pay, subject to audit', /Shares held: /.test(told) && /Share fee still to pay: ₹25/.test(told) && /Subject to audit/.test(told), told);
  const again = t.step('Pressing it again accepts nothing twice', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.check('nothing new posted', !t.added(again, EPF_PORTAL_SHEETS.JOURNAL).length);

  // The ₹25 later; the bank line is already there, so it is accepted at once.
  line(25, 8, '631200000802', 'DRYRUN AL');
  const f1 = epfDryUpload_(A, receipt('25', '08', '631200000802', 'DRYRUN ALPHA'));
  const fee = t.step('Share fee ₹25 paid: matches the bank, accepted while submitting', function () { return submit(f1, { primary: { purpose: 'SHAREFEE', amount: 25 } }); });
  t.ok(fee);
  t.check('accepted at once; Bank ₹25 → Share Fee Receivable ₹25; nothing due', fee.result.accepted && jsum(fee, 'Bank', 'Debit') === 25 && jsum(fee, 'Share Fee Receivable', 'Credit') === 25 && epfShareFeeDueOf_(A) === 0, JSON.stringify(fee.result).slice(0, 400));
  t.check('no administrator session is left open', EPF_PAY_SYSTEM_TOKEN_ === '');

  // Part payment towards shares, then the rest.
  line(100, 9, '631300000803', 'DRYRUN AL'); line(425, 10, '631400000804', 'DRYRUN AL');
  const p1 = t.step('₹100 towards shares is kept', function () { return submit(epfDryUpload_(A, receipt('100', '09', '631300000803', 'DRYRUN ALPHA')), { primary: { purpose: 'SHARES', amount: 100 } }); });
  t.ok(p1);
  t.check('₹100 kept for the member, no shares yet, ₹425 still to pay', p1.result.accepted && jsum(p1, 'Member Payment Credits - Share Contribution', 'Credit') === 100 && !t.added(p1, EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS).length && p1.result.plan.parts[0].still === 425, JSON.stringify(p1.result).slice(0, 500));
  const p2 = t.step('₹425 completes 5 shares', function () { return submit(epfDryUpload_(A, receipt('425', '10', '631400000804', 'DRYRUN ALPHA')), { primary: { purpose: 'SHARES', amount: 425 } }); });
  t.ok(p2);
  t.check('5 shares: Bank ₹425 + kept ₹100 → Share Capital ₹500 + Share Fee Income ₹25', p2.result.accepted && jsum(p2, 'Bank', 'Debit') === 425 && jsum(p2, 'Member Payment Credits - Share Contribution', 'Debit') === 100 && jsum(p2, 'Share Capital', 'Credit') === 500 && jsum(p2, 'Share Fee Income', 'Credit') === 25, JSON.stringify(p2.result).slice(0, 500));
  t.balanced(p2);

  // Somebody else paid; loan part payment with the balance before and after.
  const l1 = epfDryUpload_(B, receipt('2,000', '12', '631600000805', 'SAMPLE OTHERPERSON'));
  const who = t.step('Loan payment from another person: the portal asks', function () { return submit(l1, { memberId: B, primary: { purpose: 'LOAN', amount: 2000, loanRef: plan } }); });
  t.check('asks whether SAMPLE OTHERPERSON paid for the member', /SAMPLE OTHERPERSON paid/.test(JSON.stringify(who.result)) && !t.added(who, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).length, JSON.stringify(who.result));
  const yes = t.step('…confirmed', function () { return submit(l1, { memberId: B, payerConfirmed: 'true', primary: { purpose: 'LOAN', amount: 2000, loanRef: plan } }); });
  t.ok(yes);
  const yp = yes.result.plan && yes.result.plan.parts[0] || {};
  t.check('payer’s name kept; balance before and after shown; EMI still to pay', t.added(yes, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).some(function (a) { return a.fields['Payer Name'] === 'SAMPLE OTHERPERSON'; }) && yp.before > 100000 && Math.abs(yp.before - yp.after - 2000) < 0.01 && yp.still > 0, JSON.stringify(yp));
  line(2100, 12, '631600000805', 'SAMPLE OT');
  const off = t.step('Bank has another amount: left for the office', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.check('not accepted, reason given', !t.added(off, EPF_PORTAL_SHEETS.JOURNAL).length && /the bank has ₹2,100/.test(JSON.stringify(off.result)), JSON.stringify(off.result));

  const loanTold = epfPayBalanceLines_(B, { paymentType: 'Part Payment of Loan', loanAccountId: plan }).join(' | ');
  t.check('loan confirmation: balance today and EMI still to pay', /Loan balance today: ₹/.test(loanTold) && /EMI still to pay now: ₹/.test(loanTold), loanTold);

  // Voiding the share payment takes the unpaid fee with it.
  const s2 = epfDryUpload_(A, receipt('1,000', '14', '631800000806', 'DRYRUN ALPHA'));
  line(1000, 14, '631800000806', 'DRYRUN AL');
  const s2r = t.step('₹1,000 for 10 shares without the fee, accepted', function () { return submit(s2, { primary: { purpose: 'SHARES', amount: 1000 } }); });
  t.check('₹50 fee due', s2r.result.accepted && epfShareFeeDueOf_(A) === 50, JSON.stringify(s2r.result).slice(0, 300));
  const v = t.step('That payment is voided', function () { return epfVoidVerifiedPaymentRecord(t.token, s2.pi, 'INTIMATION', 'Dry run: testing the void of a share payment.'); });
  t.ok(v);
  epfCacheDirty_();
  t.check('its bank line is open again', t.changed(v, 'Reconciliation Queue', 'Status').some(function (c) { return c.to === 'PENDING'; }));
  t.check('the fee due goes with it', epfShareFeeDueOf_(A) === 0, String(epfShareFeeDueOf_(A)));
  t.balanced(v);

  // Share balance and latest share transactions beside a share contribution.
  epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 8, 12), 'Voucher Type': 'Receipt', 'Invoice Number': 'S1-' + A, 'Ledger Name': 'S DRYRUN ' + A, 'Ledger Group': 'Share Capital', 'Member ID': A, 'Ledger Amt': 1500, 'DrCr': 'CR', 'Narration': 'Shares' });
  const sl = t.step('Latest share transactions beside a share contribution', function () { return epfAdminViewAsMemberCall(t.token, A, 'epfGetMyPayTransactions', ['']); });
  t.ok(sl);
  const ss = (sl.result || {}).shares || { rows: [] }, sums = ss.rows.filter(function (x) { return !x.tally; });
  t.check('…shares held × ₹100, newest first, Tally entries after the portal ones', ss.current > 0 && ss.value === ss.current * 100 && sums.length > 0 && ss.rows.length <= 5 && ss.rows.some(function (x) { return x.tally && x.shares === 15 && x.date === '12-08-2026'; }) && ss.rows[ss.rows.length - 1].tally === true, JSON.stringify(ss));
  let shut = ''; try { shut = JSON.stringify(epfGetMyPayTransactions('')); } catch (error) { shut = 'false'; }
  t.check('…nothing without login', /false/.test(shut) && !/rows/.test(shut), shut);

  // Without login: only the purpose is known.
  const g = epfPayGuessParts_(B, 'LOAN', 3000, '2026-11-20');
  t.check('without login: a loan repayment goes to the member’s running loan', g.primary.purpose === 'LOAN' && g.primary.loanRef === plan, JSON.stringify(g));
  t.check('without login: a fee that is not due goes to the office', epfPayGuessParts_(B, 'FEE', 200, '2026-11-20').primary.purpose === 'OFFICE');
  t.check('without login: ₹600 for shares = 5 shares, ₹75 to the office', JSON.stringify(epfPayGuessParts_(B, 'SHARES', 600, '2026-11-20')) === JSON.stringify({ primary: { purpose: 'SHARES', amount: 525 }, secondary: { purpose: 'OFFICE' } }), JSON.stringify(epfPayGuessParts_(B, 'SHARES', 600, '2026-11-20')));
  // Second round, 22-12-2026: share fee always a choice, same money found, correction by the member.
  const c1 = epfDryUpload_(B, receipt('25', '15', '631900000807', 'DRYRUN BETA'));
  const c1r = t.step('₹25 share fee, no unpaid fee recorded: to the office, not kept as shares', function () { return submit(c1, { memberId: B, primary: { purpose: 'SHAREFEE', amount: 25 } }); });
  t.ok(c1r);
  t.check('waiting with "share fee payable" for the office', c1r.result.office === true && /could not be placed by itself as share fee payable/.test(JSON.stringify(t.added(c1r, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS))) && !/PART/.test(JSON.stringify(c1r.result.plan)), JSON.stringify(c1r.result).slice(0, 400));
  t.check('the member is told by email', new RegExp('Payment recorded – ₹25 – ' + c1.pi).test(mails()), mails().slice(-600));
  const c2 = epfDryUpload_(B, receipt('25', '15', '631900000808', 'DRYRUN BETA'));
  const c2r = t.step('The same amount on the same day: accepted with a star', function () { return submit(c2, { memberId: B, primary: { purpose: 'SHAREFEE', amount: 25 } }); });
  t.check('names the earlier payment, posts nothing', c2r.result.success && c2r.result.star === true && c2r.result.message.indexOf(c1.pi) > 0 && t.added(c2r, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS).length === 1 && !t.added(c2r, EPF_PORTAL_SHEETS.JOURNAL).length, JSON.stringify(c2r.result));
  const c2b = epfDryUpload_(B, receipt('25', '15', '631900000818', 'DRYRUN BETA'));
  t.ok(t.step('…another one, confirmed as separate', function () { return submit(c2b, { memberId: B, separatePayment: 'true', primary: { purpose: 'SHAREFEE', amount: 25 } }); }));
  const piTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Review Round']);
  epfSetRecordFields_(piTable, piTable.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID')) === c1.pi; }), { 'Verification Status': 'CORRECTION_REQUESTED', 'Verification Remarks': 'Dry run: the amount was for the loan.', 'Review Round': 1 });
  epfCacheDirty_(); epfDrySnapshot_();
  const fix = t.step('The office asked for a correction: the member sends it again', function () { return epfPaySubmit_({ memberId: B }, { pi: c1.pi, resendOf: c1.pi, amount: 25, paymentDate: '2026-11-15', reference: '631900000807', paymentMode: 'UPI', consent: 'true', separatePayment: 'true', primary: { purpose: 'LOAN', amount: 25, loanRef: plan } }, ''); });
  t.ok(fix);
  const fixed = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (r) { return String(epfReadCell_(r, 'Intimation ID')) === c1.pi; });
  t.check('same payment number, one row, waiting again, round 2, old values kept', fixed.length === 1 && epfReadCell_(fixed[0], 'Verification Status') === 'PENDING' && Number(epfReadCell_(fixed[0], 'Review Round')) === 2 && /the amount was for the loan/.test(String(epfReadCell_(fixed[0], 'Correction History'))), JSON.stringify(fixed));
  const fixedPart = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.filter(function (r) { return String(epfReadCell_(r, 'Intimation ID')) === c1.pi; });
  t.check('one allocation, now the loan', fixedPart.length === 1 && String(epfReadCell_(fixedPart[0], 'Loan Account ID')) === plan, JSON.stringify(fixedPart));
  line(25, 15, '631900000807', 'DRYRUN BE');
  const round2 = t.step('Round 2 is never accepted by itself', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.check('left for the administrator', !t.added(round2, EPF_PORTAL_SHEETS.JOURNAL).length && /corrected it after the office asked/.test(JSON.stringify(round2.result)), JSON.stringify(round2.result));
  let third = '';
  try { epfPayCorrectionRow_(B, c1.pi); } catch (error) { third = error.message; }
  t.check('it cannot be sent a third time', /not waiting for your correction/.test(third), third);
  const checks = JSON.stringify(epfPayReceiptChecks_({ payee: 'NOT_FOUND', payeeName: 'MADEUP ELECTRICITY COMPANY', readOk: true, payer: 'SAME', read: { amount: 1146, date: '2026-11-05', reference: 'T12345678901', warning: '' } }));
  t.check('the reason for refusing is given in words', /Paid to MADEUP ELECTRICITY COMPANY, not to the Society/.test(checks), checks);
  const dues = t.step('Dues without login', function () { return epfPublicPaymentDues({ mobile: '9000000002' }); });
  const duesText = JSON.stringify(dues.result);
  t.check('loan due shown; no name, balance or account number', dues.result.success && /"purpose":"LOAN"/.test(duesText) && !/DRYRUN|PLAN-|payoff|principal|interestParts|rows/.test(duesText), duesText);
  const unknown = t.step('Without login: an unknown number is refused', function () { return epfPublicPaymentUpload({ mobile: '9000000077', purpose: 'LOAN', file: {} }); });
  t.check('refused, nothing stored', unknown.result.success === false && /not in the members list/.test(unknown.result.message), JSON.stringify(unknown.result));
  const rule = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true);
  epfSetRecordFields_(rule, rule.records.find(function (r) { return r['Setting Name'] === 'PAYMENT_CONFIRM_BY'; }), { 'Setting Value': 'OFFICE' }); epfCacheDirty_();
  t.check('Settings PAYMENT_CONFIRM_BY = OFFICE switches it off', epfPayAcceptMatched_(t.token, 'DRYRUN-ADMIN', '').off === true);
}

// Loan recovery without paper (22-12-2026).
function epfDryRunRecoveryDigital() { return epfDryRunOne_('epfDryRunRecoveryDigital'); }

function epfDryScRecovery_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = EPF_DRY_MEMBER_C_, D = 'CS9000000004';
  let officer = '', otherOfficer = '', admin2 = '', caseId = '';
  const inDays = function (n) { const d = epfRecoveryToday_(); return Utilities.formatDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), EPF_RECOVERY_TZ, 'yyyy-MM-dd'); };
  const officerToken = function (id) {
    epfDrySeed_(EPF_PORTAL_SHEETS.USERS, { 'User ID': id, 'Email ID': id.toLowerCase() + '@example.invalid', 'User Name': 'Dry Run Officer', 'User Role': 'Recovery Officer', 'Login Status': 'Active', 'Session Status': 'Active', 'Access Level': 'Recovery' });
    const token = 'DRYRUN-' + Utilities.getUuid(), key = 'EPF_RECOVERY_SESSION_' + token;
    epfCache_().put(key, JSON.stringify({ userId: id }), 900); EPF_DRY_RUN_.cacheKeys.push(key);
    return token;
  };
  const row = function () { epfCacheDirty_(); return epfRecoveryCase_(caseId).row; };
  const get = function (f) { return epfReadCell_(row(), f); };
  const otp = function () { return EPF_DRY_RUN_.lastOtp; };
  const wrong = function () { return otp() === '000000' ? '111111' : '000000'; };
  const link = function (type) { return EPF_DRY_RUN_.rdLinks[type]; };
  const refused = function (name, step, why) { t.check(name, step.result && step.result.success === false && why.test(step.result.message), JSON.stringify(step.result)); };
  const pdfs = function () { return EPF_DRY_RUN_.rdPdfs || []; };
  const mails = function () { return EPF_DRY_RUN_.emails; };

  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP'); epfDryMember_(D, 'DRYRUN DELTA MADEUP');
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Repayment Pattern']);
    epfDryPortalLoan_(A, { 'Outstanding Interest': 2000, 'Outstanding Penalty': 150 });
    epfDryPortalLoan_(B, { 'Repayment Pattern': 'BULK' });
    const now = epfRecoveryToday_();
    epfDryPortalLoan_(D, { 'First EMI Date': new Date(now.getFullYear(), now.getMonth() - 1, 5) });
    epfDrySeed_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, { 'Application ID': 'LA-DRYRUN-9000000001', 'Member ID': A, 'Surety Member ID': C, 'Nominee Email ID': 'nominee@example.invalid' });
    officer = officerToken('DRYRUN-OFFICER'); otherOfficer = officerToken('DRYRUN-OFFICER2'); admin2 = epfDryAdminToken_('DRYRUN-ADMIN2');
  });

  const list = t.step('Recovery Review opens', function () { return epfGetAdminRecoveryReview(t.token); });
  t.ok(list);
  const cand = (list.result.candidates || []).find(function (c) { return c.memberId === A; });
  t.check('the list reaches the browser (no dates inside)', !epfDryDatesIn_(list.result, '').length, epfDryDatesIn_(list.result, '').slice(0, 4).join(', '));
  t.check('three missed EMIs listed', !!cand && cand.consecutive >= 3, JSON.stringify(list.result.candidates));
  t.check('bulk repayment loan is not in any list', JSON.stringify([list.result.candidates, list.result.holds, list.result.early]).indexOf(B) < 0);
  t.check('one or two missed EMIs listed early', (list.result.early || []).some(function (e) { return e.memberId === D && e.missed < 3; }), JSON.stringify(list.result.early));
  if (!cand) return;
  const assign = t.step('Assign the case', function () { return epfAdminAssignRecoveryCase(t.token, cand.loanAccountId, cand.outstanding, 'DRYRUN-OFFICER', 'true', 'Dry run ledger check'); });
  t.ok(assign); caseId = assign.result.caseId;
  const detail = epfGetRecoveryCaseDetail(officer, caseId);
  t.check('recipients: member and surety, never the nominee', detail.contacts.map(function (c) { return c.role; }).join() === 'Member,Surety' && JSON.stringify(detail.contacts).indexOf('nominee') < 0, JSON.stringify(detail.contacts));

  const form = { checked: 'true', legalBasisReference: 'Made-up clause 7', paymentInstructions: 'Made-up UPI ID', responseDeadline: inDays(30), surety: 'true' };
  refused('no notice before the reminder', t.step('Notice before the reminder', function () { return epfRecoveryPrepareNotice(officer, caseId, form); }), /reminder first/i);
  epfSetRecordFields_(epfRecoveryCase_(caseId).tables.cases, row(), { 'Case Status': 'REMINDER_SENT', 'Last Reminder Sent Date': epfParseLoanDate_(inDays(-20)), 'Response Deadline': epfParseLoanDate_(inDays(-5)) });
  epfCacheDirty_(); epfDrySnapshot_();
  refused('another officer cannot prepare it', t.step('Another officer', function () { return epfRecoveryPrepareNotice(otherOfficer, caseId, form); }), /not assigned/);
  const before = mails().length;
  t.ok(t.step('Officer prepares the notice', function () { return epfRecoveryPrepareNotice(officer, caseId, form); }));
  t.check('waiting for approval, nothing sent, no PDF yet', get('Legal Notice Dispatch Status') === EPF_RD_AWAITING && mails().length === before && !pdfs().length);
  refused('officer cannot approve', t.step('Officer tries to approve', function () { return epfAdminApproveRecoveryNotice(officer, caseId, { otp: '123456', legalApproval: 'x', checked: 'true' }); }), /./);
  refused('the return needs a reason', t.step('Return without a reason', function () { return epfAdminReturnRecoveryNotice(t.token, caseId, 'no'); }), /10 letters/);
  t.ok(t.step('Administrator returns it', function () { return epfAdminReturnRecoveryNotice(t.token, caseId, 'Dry run: correct the clause.'); }));
  t.ok(t.step('Officer sends it again', function () { return epfRecoveryPrepareNotice(officer, caseId, form); }));

  const shown = (epfGetAdminRecoveryReview(t.token).cases || []).find(function (c) { return c['Case ID'] === caseId; }).notice || {};
  t.check('administrator reads the full text first', /A\. Overdue instalments, payable now: ₹/.test(shown.text) && /B\. Full loan balance, for your information only: ₹1,02,000\.00/.test(shown.text) && !shown.blocked, JSON.stringify(shown));
  t.check('late charge is Nil while the Society has not started it', epfRdPenaltyOn_() || /Late charge: Nil/.test(shown.text), shown.text);
  const approve = { legalApproval: 'Made-up adviser, 01-12-2026', checked: 'true', suretyChecked: 'true' };
  refused('no approval without a code', t.step('Approve without a code', function () { return epfAdminApproveRecoveryNotice(t.token, caseId, approve); }), /code/i);
  t.ok(t.step('Signing code', function () { return epfAdminRecoverySigningCode(t.token, caseId); }));
  refused('wrong code refused', t.step('Wrong code', function () { return epfAdminApproveRecoveryNotice(t.token, caseId, Object.assign({ otp: wrong() }, approve)); }), /not correct/);
  refused('another administrator cannot use this code', t.step('Code of another administrator', function () { return epfAdminApproveRecoveryNotice(admin2, caseId, Object.assign({ otp: otp() }, approve)); }), /expired|not correct/);
  refused('legal adviser’s approval is needed', t.step('No legal approval', function () { return epfAdminApproveRecoveryNotice(t.token, caseId, { otp: otp(), checked: 'true', suretyChecked: 'true' }); }), /Legal adviser/);
  const sent = t.step('Approve, sign and send', function () { return epfAdminApproveRecoveryNotice(t.token, caseId, Object.assign({ otp: otp() }, approve)); });
  t.ok(sent);
  t.check('two separate PDFs: notice and surety letter', pdfs().length === 2 && /NOTICE OF OVERDUE/.test(pdfs()[0].content) && /LETTER TO THE SURETY/.test(pdfs()[1].content));
  t.check('the PDF never says DRAFT, is signed, and says it is not an eSign', pdfs().every(function (p) { return !/draft/i.test(p.content) && /SIGNED ELECTRONICALLY/.test(p.content) && /not an Aadhaar eSign/.test(p.content); }));
  t.check('the surety does not see the full balance', pdfs().length === 2 && pdfs()[1].content.indexOf('1,02,000') < 0);
  t.check('case: sent, not yet opened, approver kept', /EMAIL_ACCEPTED/.test(get('Legal Notice Dispatch Status')) && get('Legal Notice Service Status') === 'SENT – NOT YET OPENED' && get('Notice Approved By') === 'DRYRUN-ADMIN' && get('Notice Prepared By') === 'DRYRUN-OFFICER');
  refused('it cannot be sent twice', t.step('Approve again', function () { return epfAdminApproveRecoveryNotice(t.token, caseId, Object.assign({ otp: otp() }, approve)); }), /not waiting/);
  const recs = epfRdTable_().records;
  t.check('records hold fingerprints, not the link itself', recs.length >= 2 && recs.every(function (r) { return /^[a-f0-9]{64}$/.test(epfReadCell_(r, 'Document SHA-256')) && JSON.stringify(r).indexOf(link('NOTICE')) < 0; }));

  const info = epfRecoverySignInfo(link('NOTICE'));
  t.check('before the code the page shows no name or amount', info.success && !/ALPHA|₹|PLAN-/.test(JSON.stringify(info)), JSON.stringify(info));
  t.check('a made-up link is refused', epfRecoverySignInfo('ab').success === false && epfRecoverySignInfo(new Array(65).join('a')).success === false);
  t.ok(t.step('Member asks for a code', function () { return epfRecoverySignSendCode(link('NOTICE'), 'OPEN', ''); }));
  refused('wrong code does not open it', t.step('Wrong opening code', function () { return epfRecoverySignOpen(link('NOTICE'), wrong()); }), /not correct/);
  const open = t.step('Member opens the notice', function () { return epfRecoverySignOpen(link('NOTICE'), otp()); });
  t.ok(open);
  t.check('opening time recorded in the case', get('Legal Notice Service Status') === 'OPENED WITH ONE-TIME CODE' && !!get('Legal Notice Service Date'));
  refused('a session of one document does not fit another', t.step('Session on the surety link', function () { return epfRecoverySignSubmit(link('SURETY_LETTER'), open.result.session, { choice: 'NOTED' }); }), /too long/);
  t.ok(t.step('Member disputes the amount', function () { return epfRecoverySignSubmit(link('NOTICE'), open.result.session, { choice: 'DISPUTE', note: 'I paid one instalment in November.' }); }));
  t.check('case is disputed', get('Case Status') === 'DISPUTED');
  refused('one answer only', t.step('Second answer', function () { return epfRecoverySignSubmit(link('NOTICE'), open.result.session, { choice: 'PLAN' }); }), /already recorded/);
  t.ok(t.step('Officer follow-up keeps the dispute open', function () { return epfRecoveryRecordFollowUp(officer, caseId, { kind: 'FOLLOW-UP', details: 'Called the member.' }); }));
  t.check('still disputed', get('Case Status') === 'DISPUTED');
  refused('the dispute needs an answer', t.step('Reconfirm without an answer', function () { return epfAdminRefreshRecoveryCase(t.token, caseId, cand.outstanding, 'true', 'Checked', ''); }), /dispute/i);
  const n = mails().length;
  t.ok(t.step('Administrator answers', function () { return epfAdminRefreshRecoveryCase(t.token, caseId, cand.outstanding, 'true', 'Checked', 'The November amount was for shares.'); }));
  t.check('answer emailed to the member', get('Case Status') === 'DISPUTE_ANSWERED' && mails().length === n + 1 && mails()[n].to === A.toLowerCase() + '@example.invalid', JSON.stringify(mails().slice(n)));

  const terms = { amount: 1500, months: 6, firstDate: inDays(10), approval: 'Made-up resolution 1' };
  refused('salary agreement only after the employer', t.step('Salary agreement first', function () { return epfAdminRecoveryRequestConsent(t.token, caseId, 'SALARY_DEDUCTION', {}); }), /employer must agree first/);
  const pay = Object.assign({ officialName: 'DRYRUN PAYOFFICER', officialPost: 'Made-up pay office', officialEmail: 'payoffice@example.invalid' }, terms);
  refused('employer contacted only if the member asked', t.step('Employer without the member', function () { return epfAdminRecoveryRequestConsent(t.token, caseId, 'EMPLOYER_CONSENT', pay); }), /only after the member/);
  t.ok(t.step('Ask the employer', function () { return epfAdminRecoveryRequestConsent(t.token, caseId, 'EMPLOYER_CONSENT', Object.assign({ memberAsked: 'true' }, pay)); }));
  const answer = function (type, choice) {
    t.ok(t.step(type + ': code to open', function () { return epfRecoverySignSendCode(link(type), 'OPEN', ''); }));
    const o = t.step(type + ': open', function () { return epfRecoverySignOpen(link(type), otp()); }); t.ok(o);
    refused(type + ': no agreement without the second code', t.step(type + ': agree without a code', function () { return epfRecoverySignSubmit(link(type), o.result.session, { choice: choice }); }), /code/i);
    t.ok(t.step(type + ': signing code', function () { return epfRecoverySignSendCode(link(type), 'SIGN', o.result.session); }));
    t.ok(t.step(type + ': ' + choice, function () { return epfRecoverySignSubmit(link(type), o.result.session, { choice: choice, otp: otp() }); }));
    return o.result.text;
  };
  const employerText = answer('EMPLOYER_CONSENT', 'AGREE');
  t.check('the employer sees no overdue amount or loan balance', !/overdue|balance|PLAN-/i.test(employerText), employerText);
  t.ok(t.step('Now the member’s salary agreement', function () { return epfAdminRecoveryRequestConsent(t.token, caseId, 'SALARY_DEDUCTION', {}); }));
  t.check('it carries the employer’s amount', /₹1,500\.00 a month from my salary for 6 months/.test(answer('SALARY_DEDUCTION', 'AGREE')) && get('Case Status') === 'SALARY_DEDUCTION_AGREED');
  t.check('signed copies kept', epfRdForClient_(caseId).filter(function (r) { return r.status === 'AGREED' && r.pdf && /^[a-f0-9]{64}$/.test(r.sha); }).length === 2, JSON.stringify(epfRdForClient_(caseId)));
  t.ok(t.step('Repayment plan', function () { return epfAdminRecoveryRequestConsent(t.token, caseId, 'REPAYMENT_PLAN', terms); }));
  answer('REPAYMENT_PLAN', 'DECLINE');
  t.check('a refusal changes nothing in the case', get('Case Status') === 'SALARY_DEDUCTION_AGREED');
  t.check('no entry in the books at any time', !epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true).records.some(function (r) { return String(epfReadCell_(r, 'Member ID')) === A; }));
  t.ok(t.step('Close the case', function () { return epfAdminCloseRecoveryCase(t.token, caseId, 'Dry run finished'); }));
}

// Interest on Loans: earned statement, receipt working, legacy interest (InterestStatement.js).
function epfDryRunInterestStatement() { return epfDryRunOne_('epfDryRunInterestStatement'); }
function epfDryScInterest_(t) {
  const E = 'CS9000000005', F = 'CS9000000006', G = 'CS9000000007', H = 'CS9000000008';
  let plan, planF, planG, planH, n = 0;
  const r2 = function (v) { return Math.round(v * 100) / 100; }, near = function (a, b) { return Math.abs(Number(a) - b) < 0.05; };
  const loanLine = function (id, ref, date, amount, extra) {
    const line = epfDryBankLine_({ date: date, amount: amount, ref: '69000000096' + (++n), narration: 'UPI/CR/69000000096' + n + '/DRYRUN/MADEUPBANK/' + id.slice(2) + '@ybl' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: [Object.assign({ type: 'MEMBER', memberId: id, purpose: 'LOAN', amount: amount, loanRef: ref }, extra || {})] });
  };
  const paidOut = function (id, date, amount) {
    const line = epfDryBankLine_({ date: date, amount: amount, dir: 'DEBIT', ref: 'DRYINT' + (++n), narration: 'NEFT/DR/DRYRUN/LOAN' });
    epfDrySnapshot_();
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: line, lines: [{ type: 'MEMBER', memberId: id, purpose: 'LOAN_PAID', amount: amount }] }] });
  };
  // Legacy interest: Tally interest to 31-07, EMI receipts in August only, so September counts nothing.
  const legacyE = r2((10 * 105000 + 21 * 100000) * 0.08 / 365);
  epfDrySetup_(t, function () {
    epfDryMember_(E, 'DRYRUN EPSILON MADEUP'); epfDryMember_(F, 'DRYRUN PHI MADEUP'); epfDryMember_(G, 'DRYRUN GAMMA TWO MADEUP'); epfDryMember_(H, 'DRYRUN ETA MADEUP');
    plan = epfDryPortalLoan_(E, { 'Source': 'Tally account setup', 'EMI Amount': 12000, 'Outstanding Interest': legacyE, 'Legacy Interest Balance at Opening': legacyE, 'Legacy Interest Base Amount': 0, 'Legacy Interest Calculated Addition': legacyE, 'Legacy Interest Through Date': epfDryDate_(2026, 7, 31), 'Opening Interest': 0 });
    planF = epfDryPortalLoan_(F, { 'Outstanding Principal': 20000, 'Opening Principal': 20000 });
    planG = epfDryPortalLoan_(G);
    planH = epfDryPortalLoan_(H, { 'Source': 'Tally account setup', 'Legacy Interest Through Date': epfDryDate_(2026, 7, 31) });
    [E, H].forEach(function (id) {
      const row = function (d, type, no, amt, side) { epfDryBridgeRow_('Portal Voucher Import', { 'Date': d, 'Voucher Type': type, 'Invoice Number': no + id, 'Ledger Name': 'L DRYRUN ' + id, 'Member ID': id, 'Ledger Amt': amt, 'DrCr': side, 'Narration': type, _group: 'Loans & Advances (Asset)' }); };
      row(epfDryDate_(2026, 6, 30), 'Interest_on_advance', 'I1-', 700, 'DR');
      row(epfDryDate_(2026, 7, 31), 'Interest_on_advance', 'I2-', 710, 'DR');
      row(epfDryDate_(2026, 8, 10), 'Receipt', 'R1-', 5000, 'CR');
    });
  });
  const p1 = t.step('EPSILON pays ₹10,000 on 16-10-2026', function () { return loanLine(E, plan, epfDryDate_(2026, 10, 16), 10000); });
  t.ok(p1);
  const i1 = r2(100000 * 0.08 * 16 / 365), pr1 = r2(100000 - (10000 - legacyE - i1));
  t.ok(t.step('EPSILON pays ₹3,059.76 on 03-11-2026', function () { return loanLine(E, plan, epfDryDate_(2026, 11, 3), 3059.76); }));
  t.ok(t.step('…and ₹6,940.24 the same day (one bank amount recorded as two payments)', function () { return loanLine(E, plan, epfDryDate_(2026, 11, 3), 6940.24); }));
  t.ok(t.step('₹50,000 loan paid to EPSILON on 15-11-2026', function () { return paidOut(E, epfDryDate_(2026, 11, 15), 50000); }));
  t.ok(t.step('EPSILON pays ₹3,000 on 30-11-2026', function () { return loanLine(E, plan, epfDryDate_(2026, 11, 30), 3000); }));
  const payF = r2(20000 + 20000 * 0.08 * 31 / 365);
  t.ok(t.step('PHI closes the loan on 31-10-2026', function () { return loanLine(F, planF, epfDryDate_(2026, 10, 31), payF); }));
  t.ok(t.step('GAMMA TWO pays ₹5,000 on 31-10-2026', function () { return loanLine(G, planG, epfDryDate_(2026, 10, 31), 5000); }));
  t.ok(t.step('…then a ₹30,000 loan of 10-10-2026 is recorded late', function () { return paidOut(G, epfDryDate_(2026, 10, 10), 30000); }));

  const i2 = r2(pr1 * 0.08 * 18 / 365), pr2 = r2(pr1 - (10000 - i2)), i3 = r2(pr2 * 0.08 * 12 / 365 + (pr2 + 50000) * 0.08 * 15 / 365), pr3 = r2(pr2 + 50000 - (3000 - i3));
  const w = t.step('Interest working of EPSILON', function () { return epfAdminInterestWorking(t.token, E); });
  t.ok(w);
  t.check('…reads only: nothing changed', !w.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const L = ((w.result || {}).loans || [])[0] || { receipts: [] }, R = L.receipts;
  t.check('…4 receipts, starting from ₹1,00,000 and the legacy interest balance ₹' + legacyE, R.length === 4 && L.startPrincipal === 100000 && near(L.startLegacy, legacyE), JSON.stringify(L).slice(0, 400));
  t.check('…16-10: 16 days from 01-10-2026 on ₹1,00,000 = ₹' + i1 + ', legacy on its own', R[0] && R[0].days === 16 && R[0].segments[0].from === '01-10-2026' && near(R[0].fresh, i1) && near(R[0].legacyDue, legacyE) && near(R[0].interest, legacyE + i1) && near(R[0].legacyPaid, legacyE) && near(R[0].principalAfter, pr1), JSON.stringify(R[0]));
  t.check('…03-11 first part: 18 days from 17-10-2026, takes all the interest ₹' + i2, R[1] && R[1].amount === 3059.76 && R[1].days === 18 && R[1].segments[0].from === '17-10-2026' && near(R[1].interest, i2), JSON.stringify(R[1]));
  t.check('…03-11 second part: no interest, and it says why', R[2] && R[2].amount === 6940.24 && R[2].interest === 0 && R[2].days === 0 && near(R[2].principalAfter, pr2) && /already took all the interest up to 03-11-2026/.test(R[2].why.join(' ')), JSON.stringify(R[2]));
  t.check('…30-11: 12 days on the old principal, 15 days after the ₹50,000 payout = ₹' + i3, R[3] && R[3].segments.length === 2 && R[3].segments[0].days === 12 && R[3].segments[1].days === 15 && near(R[3].interest, i3) && near(R[3].principalAfter, pr3), JSON.stringify(R[3]));
  t.check('…every recorded interest agrees with the working', R.every(function (x) { return Math.abs(x.difference) < 0.05; }));
  t.check('…today agrees with the member’s loan screen', L.now && Math.abs(L.now.difference) < 0.05 && near(L.now.shownPrincipal, L.now.principal), JSON.stringify(L.now));
  t.check('…never says extra interest', !/extra interest/i.test(JSON.stringify(w.result)));

  // Dues and receipts table: the EMI month beside each receipt, unpaid months on their own line.
  const emisOf = function (l) { return (l.lines || []).reduce(function (o, y) { return o.concat(y.emis || []); }, []); };
  const sum = function (list, f) { return r2(list.reduce(function (s, x) { return s + (Number(x[f]) || 0); }, 0)); };
  const snap = function (id, ref) { return epfLoanDueSnapshot_(id, epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (x) { return epfReadCell_(x, 'Loan Account ID') === ref; }), null); };
  const kinds = (L.lines || []).map(function (y) { return y.kind; }), eE = emisOf(L);
  t.check('Dues table: 4 receipts and the ₹50,000 payout, in date order', kinds.filter(function (k) { return k === 'RECEIPT'; }).length === 4 && kinds.indexOf('PAYOUT') === kinds.lastIndexOf('RECEIPT') - 1, JSON.stringify(L.lines));
  t.check('…each EMI month is asked for once', eE.filter(function (e) { return e.first; }).length * 12000 === L.emiTotal, JSON.stringify(eE));
  t.check('…October: ₹12,000 due on 10-10-2026 stands beside the first receipt', (EPF_EMI_SHORT_TO_MONTH_ ? L.lines[0].kind === 'RECEIPT' && L.lines[0].emis[0].month === 'Oct-2026' && L.lines[0].emis[0].dueDate === '10-10-2026' && L.lines[0].emis[0].due === 12000 : eE.some(function (e) { return e.month === 'Oct-2026' && e.dueDate === '10-10-2026' && e.due === 12000 && e.first; })), JSON.stringify(L.lines[0]));
  t.check('…principal left on the last line = principal today', near((L.lines.filter(function (y) { return y.principalAfter != null; }).pop() || {}).principalAfter, L.now.principal));
  t.check('…EMI overdue agrees with the member’s loan screen', near(L.overdue, snap(E, plan).scheduledEmiArrears), L.overdue + ' / ' + snap(E, plan).scheduledEmiArrears);

  const all = t.step('Interest working of all members', function () { return epfAdminInterestWorking(t.token, ''); }).result || { loans: [] };
  const g = (all.loans.find(function (x) { return x.loan === planG; }) || { receipts: [] }), lost = r2(30000 * 0.08 * 21 / 365);
  t.check('GAMMA TWO: receipt recorded before the payout was put on the loan shows ₹' + lost + ' less', g.receipts[0] && near(g.receipts[0].difference, -lost) && /Nothing is changed here/.test(g.receipts[0].why.join(' ')), JSON.stringify(g).slice(0, 700));
  t.check('…and the loan now carries it (balance today agrees)', g.now && Math.abs(g.now.difference) < 0.05, JSON.stringify(g.now));

  const eG = emisOf(g), hh = all.loans.find(function (x) { return x.loan === planH; }) || {}, ph = all.loans.find(function (x) { return x.loan === planF; }) || {};
  t.check('GAMMA TWO: ₹5,000 is shown on the months it was booked to (whole EMIs only; the ₹2,000 more is a part payment), the rest as not received', near(sum(eG.filter(function (e) { return e.paid; }), 'paid'), EPF_EMI_SHORT_TO_MONTH_ ? sum(g.receipts, 'amount') : 3000) && near(g.overdue, snap(G, planG).scheduledEmiArrears), JSON.stringify([eG, g.overdue]));
  t.check('ETA paid nothing: every EMI month to today is a "not received" line', (hh.lines || []).length >= 3 && hh.lines.every(function (y) { return y.kind === 'DUE' && y.emis[0].left === 3000; }) && hh.overdue === hh.lines.length * 3000 && near(hh.overdue, snap(H, planH).scheduledEmiArrears), JSON.stringify(hh).slice(0, 600));
  t.check('PHI closed the loan: no EMI is shown as still due', ph.closed && ph.emiLeft === 0 && ph.overdue === 0 && !ph.lines.some(function (y) { return y.kind === 'DUE'; }) && emisOf(ph).every(function (e) { return e.left === 0; }), JSON.stringify(ph).slice(0, 600));

  const st = t.step('Interest earned 01-10-2026 to 30-11-2026', function () { return epfAdminInterestStatement(t.token, '2026-10-01', '2026-11-30'); });
  t.ok(st);
  t.check('…reads only: nothing changed', !st.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const row = function (s, id) { return ((s && s.rows) || []).find(function (x) { return x.id === id; }) || {}; };
  const e = row(st.result, E), recE = r2(legacyE + i1 + i2 + i3);
  t.check('…EPSILON: due at start = legacy ₹' + legacyE + ', received ₹' + recE + ' (legacy ₹' + legacyE + '), nothing due at the end', near(e.dueStart, legacyE) && near(e.received, recE) && near(e.receivedLegacy, legacyE) && near(e.dueEnd, 0) && near(e.earned, i1 + i2 + i3), JSON.stringify(e).slice(0, 500));
  const f = row(st.result, F);
  t.check('…PHI (closed): earned = received = ₹' + r2(payF - 20000), near(f.received, payF - 20000) && near(f.earned, payF - 20000) && f.dueStart === 0 && f.dueEnd === 0, JSON.stringify(f).slice(0, 400));
  t.check('…no note on EPSILON or PHI', !(e.notes || ['x']).length && !(f.notes || ['x']).length, JSON.stringify([e.notes, f.notes]));
  const income = r2(epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.reduce(function (s, x) { return s + (epfReadCell_(x, 'Account Name') === 'Interest Income' ? Number(epfReadCell_(x, 'Credit')) || 0 : 0); }, 0));
  t.check('…total received = Interest Income in the Journal ₹' + income, near((st.result.totals || {}).received, income));
  const back = t.step('The same for 01-10-2026 to 31-10-2026 (a date before the loan’s balance date)', function () { return epfAdminInterestStatement(t.token, '2026-10-01', '2026-10-31'); });
  const eb = row(back.result, E), oct = r2(pr1 * 0.08 * 15 / 365);
  t.check('…EPSILON: due at 31-10 = 15 days on the principal after 16-10 = ₹' + oct, near(eb.dueEnd, oct) && near(eb.earned, i1 + oct), JSON.stringify(eb).slice(0, 400));
  const nov = row(epfAdminInterestStatement(t.token, '2026-11-01', '2026-11-30'), E);
  t.check('…November starts where October ended, and the two months add up', near(nov.dueStart, eb.dueEnd) && near(nov.earned + eb.earned, e.earned), JSON.stringify(nov).slice(0, 300));
  const fy = row(epfAdminInterestStatement(t.token, '2026-04-01', '2026-11-30'), E);
  t.check('…from 01-04-2026: ₹1,410 charged in Tally in its own column', near(fy.tally, 1410) && near(fy.received, recE), JSON.stringify(fy).slice(0, 300));
  t.check('…a To date after today is refused', epfAdminInterestStatement(t.token, '2026-10-01', '2099-01-01').success === false);
  t.check('…refused without an administrator sign-in', epfAdminInterestStatement('no-such-token', '', '').success === false && epfAdminInterestWorking('no-such-token', '').success === false && epfAdminLegacyInterestList('no-such-token').success === false);

  // One member's own statement from 01-04-2026: Tally, then legacy, then portal.
  const my = t.step('EPSILON opens the interest statement in the member portal', function () { return epfAdminViewAsMemberCall(t.token, E, 'epfGetMyInterestStatement', ['', false]); });
  t.ok(my);
  t.check('…reads only: nothing changed', !my.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const M = my.result || { totals: {}, tally: [], loans: [], notes: [] }, mt = M.totals, ml = M.loans[0] || { legacy: [], portal: [] };
  t.check('…from 01-04-2026: two Tally vouchers, ₹1,410', M.from === '01-04-2026' && M.tally.length === 2 && M.tally[0].date === '30-06-2026' && near(mt.tally, 1410), JSON.stringify(M.tally));
  t.check('…legacy interest starts the day after the last Tally voucher and is ₹' + legacyE, ml.legacy.length === 2 && /^01-08-2026 to /.test(ml.legacy[0].date) && near(mt.legacy, legacyE), JSON.stringify(ml.legacy));
  const periods = ml.portal.filter(function (x) { return x.kind === 'PORTAL'; }).map(function (x) { return x.date.split(' to '); });
  const nextDay = function (v) { const p = v.split('-'); return Utilities.formatDate(new Date(+p[2], +p[1] - 1, +p[0] + 1), 'Asia/Kolkata', 'dd-MM-yyyy'); };
  t.check('…portal interest from 01-10-2026 to today with no day left out or counted twice', periods[0][0] === '01-10-2026' && periods[periods.length - 1][1] === M.to && periods.every(function (p, i) { return !i || p[0] === nextDay(periods[i - 1][1]); }), JSON.stringify(periods));
  t.check('…legacy + portal − paid = due = the interest on the member’s loan screen', near(mt.legacy + mt.portal - mt.received, mt.due) && near(mt.due, L.now.shownInterest) && near(mt.received, recE), JSON.stringify(mt));
  t.check('…Tally interest is in the total but not in what is due', near(mt.charged, 1410 + mt.legacy + mt.portal) && M.notes.length === 1 && /only for months in which an EMI was received/.test(M.notes[0]), JSON.stringify([mt, M.notes]));
  t.check('…only this member’s own record is in it', M.memberId === E && !/PHI|GAMMA|CS9000000006|CS9000000007/.test(JSON.stringify(M)) && !('members' in M));
  t.check('…refused without a sign-in', !(epfGetMyInterestStatement('no-such-token') || {}).success && !epfAdminMemberInterestStatement('no-such-token', E).success);
  const adm = epfAdminMemberInterestStatement(t.token, E, true);
  t.check('…the administrator gets the same figures, with the PDF', adm.success && JSON.stringify(adm.totals) === JSON.stringify(mt) && !!adm.pdf);
  const hOffice = epfAdminMemberInterestStatement(t.token, H), hOwn = epfAdminViewAsMemberCall(t.token, H, 'epfGetMyInterestStatement', ['']);
  t.check('ETA: legacy interest not on the loan is named to the member without an amount, to the office with it', hOwn.notes.length === 1 && /office will check/.test(hOwn.notes[0]) && !/₹/.test(hOwn.notes[0]) && /₹/.test(hOffice.notes[0]) && hOwn.totals.legacy === 0, JSON.stringify([hOwn.notes, hOffice.notes]));
  const gOwn = epfAdminViewAsMemberCall(t.token, G, 'epfGetMyInterestStatement', ['']), gr = (gOwn.loans[0] || {}).portal || [];
  t.check('GAMMA TWO: interest not paid is carried forward after the receipt', gr.some(function (x) { return x.kind === 'RECEIPT' && near(x.due, lost); }) && near(gOwn.totals.portal - gOwn.totals.received, gOwn.totals.due), JSON.stringify(gr));
  const fOwn = epfAdminViewAsMemberCall(t.token, F, 'epfGetMyInterestStatement', ['']);
  t.check('PHI (closed loan): paid = charged, nothing due', near(fOwn.totals.received, fOwn.totals.portal) && fOwn.totals.due === 0, JSON.stringify(fOwn.totals));

  const lg = t.step('Legacy interest of every open loan', function () { return epfAdminLegacyInterestList(t.token); });
  t.ok(lg);
  t.check('…reads only: nothing changed', !lg.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const lr = function (id) { return ((lg.result || {}).rows || []).find(function (x) { return x.memberId === id; }) || { parts: [], notes: [] }; };
  const le = lr(E), lh = lr(H);
  t.check('…EPSILON: 01-08 to 30-09-2026 worked out ₹' + legacyE + ', all paid on 16-10', le.from === '01-08-2026' && le.to === '30-09-2026' && near(le.worked, legacyE) && near(le.onLoan, legacyE) && near(le.paid, legacyE) && near(le.left, 0) && !le.missing, JSON.stringify(le));
  t.check('…with its parts: 10 days on ₹1,05,000, 21 on ₹1,00,000, September not counted', le.parts.length === 3 && le.parts[0].days === 10 && le.parts[0].principal === 105000 && le.parts[1].days === 21 && le.parts[2].counted === false && near(le.parts[0].interest + le.parts[1].interest, legacyE), JSON.stringify(le.parts));
  t.check('…ETA: worked out but not on the loan is pointed out', near(lh.worked, legacyE) && lh.onLoan === 0 && near(lh.missing, legacyE) && /not yet on the loan/.test(lh.notes.join(' ')), JSON.stringify(lh).slice(0, 500));
}

// Tally years before 01-04-2026 (owner, 22-12-2026: administrators see from 01-04-2020).
function epfDryScTallyEarlierYears_(t) {
  const A = EPF_DRY_MEMBER_A_, loan = 'L DRYRUN ALPHA MADEUP', share = 'S DRYRUN ALPHA MADEUP';
  let openings;
  epfDrySetup_(t, function () {
    // Start without any earlier years, whatever the real settings hold.
    const table = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true);
    table.records.forEach(function (r) { if (epfReadCell_(r, 'Setting Name') === EPF_TEY_SETTING_) epfSetRecordFields_(table, r, { 'Setting Value': '' }); });
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP');
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': loan, 'Group Name': 'Loans & Advances (Asset)', 'Member ID': A, 'Opening Dr': 80000, 'Opening Cr': 0 });
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': share, 'Group Name': 'Shares Account', 'Member ID': A, 'Opening Dr': 0, 'Opening Cr': 5000 });
    const seen = {};
    openings = epfTallyBridgeRows_('Portal Opening Import').records.filter(function (r) { const k = epfNormalize_(r['Ledger Name']); if (!k || seen[k]) return false; seen[k] = true; return true; }).map(function (r) {
      const name = String(r['Ledger Name']);
      return [name, r['Group Name'], name === loan ? 20000 : epfPortfolioNumber_(r['Opening Dr']), name === share ? 3000 : epfPortfolioNumber_(r['Opening Cr'])];
    });
  });
  const vouchers = [
    ['2020-05-02', 'Payment', '1', loan, 'Dr', '', 'Made-up loan', 90000],
    ['2021-03-31', 'Journal', '9', loan, 'Dr', '', 'Made-up month', 1000],
    ['2021-03-31', 'Journal', '9', 'DRYRUN INTEREST ON ADVANCES', 'Cr', '', 'Made-up month', 1000],
    ['2022-06-10', 'Receipt', '4', loan, 'Cr', '', '=1+1', 31000],
    ['2022-06-10', 'Receipt', '4', share, 'Cr', '', '', 2000],
    ['2022-06-10', 'Receipt', '4', 'DRYRUN BANK MADEUP', 'Dr', '', '', 33000]
  ];
  openings.push(['DRYRUN INTEREST ON ADVANCES', 'Indirect Incomes', 1000, 0], ['DRYRUN BANK MADEUP', 'Bank Accounts', 0, 33000]);
  vouchers.push(['2023-03-31', 'Journal', '2', 'DRYRUN PROFIT AND LOSS', 'Dr', '', '', 700]);   // no opening in either list
  const load = function (list) {
    const id = epfAdminTallyEarlierBegin(t.token).uploadId;
    epfAdminTallyEarlierChunk(t.token, id, 0, list.slice(0, 3));
    epfAdminTallyEarlierChunk(t.token, id, 0, list.slice(0, 3));   // sent twice: no effect
    epfAdminTallyEarlierChunk(t.token, id, 3, list.slice(3));
    return epfAdminTallyEarlierFinish(t.token, id, list.length, openings, 'made-up.xlsx');
  };
  const closing = function (p) { return [p.share.closing, p.loan.closing, p.fd.closing].join('|'); };
  const before = epfAdminGetMemberPortfolio(t.token, A, '', '');
  t.check('before: starts on 01-04-2026 and says how to add the earlier years', before.loan.openingDate === '01-04-2026' && before.notes.some(function (n) { return /01-04-2020/.test(n); }));

  const wrong = t.step('A file that does not agree with 01-04-2026', function () { return load(vouchers.map(function (v, i) { return i === 3 ? v.slice(0, 7).concat([30000]) : v; })); });
  t.check('is refused with the ledger named', !!wrong.result && wrong.result.success === false && wrong.result.message.indexOf(loan) >= 0, wrong.result && wrong.result.message);
  t.check('and is not in use', !epfAdminTallyEarlierStatus(t.token).loaded);
  const late = t.step('A voucher dated 01-04-2026 (already in the portal)', function () { return load([['2026-04-01'].concat(vouchers[0].slice(1))].concat(vouchers.slice(1))); });
  t.check('is refused', !!late.error || (late.result && late.result.success === false));

  const loaded = t.step('Load the made-up years', function () { return load(vouchers); });
  t.ok(loaded);
  t.check('a ledger without any opening is named, not hidden', /Not compared.*DRYRUN PROFIT AND LOSS/.test(loaded.result && loaded.result.message), loaded.result && loaded.result.message);
  const p = epfAdminGetMemberPortfolio(t.token, A, '', '');
  t.check('portfolio starts on 01-04-2020 with that opening', p.loan.openingDate === '01-04-2020' && p.loan.openingForPeriod === 20000 && p.share.openingForPeriod === 3000, p.loan.openingDate + ' ' + p.loan.openingForPeriod);
  t.check('present balances are the same as before', closing(p) === closing(before), closing(before) + ' / ' + closing(p));
  t.check('loan, interest and repayment named', p.loan.rows.map(function (r) { return r.particulars; }).join() === 'Loan availed,Interest on loan,Repayment received', p.loan.rows.map(function (r) { return r.particulars; }).join());
  t.check('running balance reaches 80,000 at 01-04-2026', p.loan.rows[2].balance === 80000);
  const part = epfAdminGetMemberPortfolio(t.token, A, '2021-04-01', '2022-03-31');
  t.check('a past year has its own opening and closing', part.loan.openingForPeriod === 111000 && part.loan.closing === 111000 && !part.loan.rows.length, part.loan.openingForPeriod + ' ' + part.loan.closing);
  const year = epfAdminGetTallyHistory(t.token, { from: '2022-04-01', to: '2023-03-31' });
  t.check('voucher history of 2022-23: only that year, no 01-04-2026 opening', year.rows.length === 4 && year.rows.every(function (r) { return r.readOnly && /202[23]$/.test(r['Date']); }), year.rows.length + ' rows');
  t.check('narration kept as text', year.rows[0]['Narration'] === '=1+1');
  const all = epfAdminGetTallyHistory(t.token, { memberId: A, includeAllForMember: true, includeRelatedLoanVouchers: true });
  t.check('voucher history of the member: opening 2020 first, then the years', all.rows[0]['Voucher Type'] === 'Opening balance' && all.rows.filter(function (r) { return r.readOnly; }).length === 6, all.rows.length + ' rows');
  const view = function (fn, args) { return epfAdminViewAsMemberCall(t.token, A, fn, args); };
  t.check('View Member Portal: every year in Portfolio, Tally history and Shares', view('epfGetMyPortfolio', ['', '', '']).loan.openingDate === '01-04-2020' &&
    view('epfGetMemberTallyHistory', ['', {}]).rows.some(function (r) { return /2020$/.test(r['Date']); }) && view('getMyShares', ['']).tallyHistory.some(function (r) { return /2022$/.test(r['Date']); }));
  // The member's own sign-in: same rules as epfGetMyPortfolio without the administrator's view.
  const own = epfMemberPortfolio_(A, '2020-04-01', '', false);
  t.check('the member still sees only from 01-04-2026', own.loan.openingDate === '01-04-2026' && !own.loan.rows.length && !own.notes.some(function (n) { return /2020/.test(n); }) && closing(own) === closing(before));
  // Owner, 26-12-2026: member from 01-04-2026 only, whatever dates are asked for; administrator any financial year.
  const signIn = 'DRYRUN-' + Utilities.getUuid();
  epfCache_().put('MEMBER_SESSION_' + signIn, A, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + A); epfPuSessionStart_(signIn);
  EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + signIn);
  const early = function (rows) { return rows.some(function (r) { const d = epfMemberHistoryDate_(r['Date'] || r.date); return d && d < EPF_MEMBER_HISTORY_FROM_; }); };
  const asked = { from: '2020-04-01', to: '2023-03-31' };
  t.check('signed in as the member: a year before 01-04-2026 gives no rows', !early(epfGetMemberTallyHistory(signIn, {}).rows) && !early(epfGetMemberTallyHistory(signIn, asked).rows) &&
    !early(epfGetMyPortfolio(signIn, '2020-04-01', '').loan.rows) && !early(getMyShares(signIn).tallyHistory || []));
  t.check('View Member Portal with the year 2022-23: that year only', (function (r) { return r.length > 0 && r.every(function (x) { return /202[23]$/.test(x['Date']); }); })(view('epfGetMemberTallyHistory', ['', { from: '2022-04-01', to: '2023-03-31' }]).rows));
  const table = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true).records;
  t.check('nothing posted in the books', !table.some(function (r) { return String(epfReadCell_(r, 'Member ID')) === A; }));
}

// Voiding a loan payment that paid legacy interest gives the loan back exactly
// the interest it had (once), and the office sees loans an earlier void left too high.
function epfDryRunVoidLegacyInterest() { return epfDryRunOne_('epfDryRunVoidLegacyInterest'); }
function epfDryScVoidLegacy_(t) {
  const A = 'CS9000000005', B = 'CS9000000006', C = 'CS9000000007', D = 'CS9000000008', S = EPF_PORTAL_SHEETS;
  const r2 = function (v) { return Math.round(v * 100) / 100; }, near = function (a, b) { return Math.abs(Number(a) - b) < 0.05; };
  let n = 0;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN VOID ONE MADEUP'); epfDryMember_(B, 'DRYRUN VOID TWO MADEUP'); epfDryMember_(C, 'DRYRUN VOID THREE MADEUP'); epfDryMember_(D, 'DRYRUN VOID FOUR MADEUP');
    const legacy = { 'Outstanding Interest': 1200, 'Legacy Interest Balance at Opening': 1200, 'Legacy Interest Base Amount': 1200, 'Opening Interest': 1200 };
    [A, B, D].forEach(function (id) { epfDryPortalLoan_(id, legacy); });
    epfDryPortalLoan_(C, { 'Opening Interest': 0 });
  });
  const pay = function (id, date, amount, extra) {
    const line = epfDryBankLine_({ date: date, amount: amount, ref: '69000000097' + (++n), narration: 'UPI/CR/69000000097' + n + '/DRYRUN/MADEUPBANK/' + id.slice(2) + '@ybl' });
    epfDrySnapshot_();
    const ref = 'PLAN-' + id.slice(2), lines = [{ type: 'MEMBER', memberId: id, purpose: 'LOAN', amount: r2(amount - (extra || 0)), loanRef: ref }];
    if (extra) lines.push({ memberId: id, purpose: 'LEGACY', amount: extra, loanRef: ref });
    return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: lines });
  };
  const loan = function (id) { const r = epfReadTable_(S.LOANS, false).records.find(function (x) { return epfReadCell_(x, 'Member ID') === id; }); return { principal: Number(epfReadCell_(r, 'Outstanding Principal')), interest: Number(epfReadCell_(r, 'Outstanding Interest')) }; };
  const txOf = function (step) { return t.added(step, S.LOAN_TRANSACTIONS)[0].fields; };
  const piOf = function (step) { return (String(txOf(step)['Remarks']).match(/PI-\d+-[A-Z0-9]+/) || [])[0]; };
  const voidIt = function (pi, shift) {
    EPF_VOID_DUPLICATE_SHIFT_ = shift ? pi : null;
    try { return epfVoidVerifiedPaymentRecord(t.token, pi, 'INTIMATION', 'Dry run: this payment was accepted twice by mistake.'); } finally { EPF_VOID_DUPLICATE_SHIFT_ = null; }
  };
  const list = function () { return epfAdminLegacyInterestList(t.token); };
  const find = function (r, id) { return (r.voidRows || []).find(function (x) { return x.memberId === id; }); };
  const oct = r2(100000 * 0.08 * 31 / 365), right = r2(1200 + oct);

  const a = t.step('₹5,000 paid on 31-10-2026 with ₹1,200 legacy interest due', function () { return pay(A, epfDryDate_(2026, 10, 31), 5000); });
  t.ok(a);
  t.check('…₹1,200 of the interest is legacy interest', near(txOf(a)['Legacy Interest Paid'], 1200) && near(txOf(a)['Interest Amount'], right), JSON.stringify(txOf(a)).slice(0, 400));
  t.ok(t.step('That payment is voided', function () { return voidIt(piOf(a)); }));
  t.check('…the loan is back to ₹1,00,000 and interest ₹' + right + ' (legacy once, not twice)', near(loan(A).principal, 100000) && near(loan(A).interest, right), JSON.stringify(loan(A)));
  t.check('…and it is not listed as too high', !find(list(), A) && list().voidChecked === 0, JSON.stringify(list().voidRows));
  const a2 = t.step('The same payment recorded again', function () { return pay(A, epfDryDate_(2026, 10, 31), 5000); });
  t.ok(a2);
  t.check('…splits the same as the first time', near(txOf(a2)['Interest Amount'], right) && near(txOf(a2)['Legacy Interest Paid'], 1200) && near(txOf(a2)['Principal Amount'], 5000 - right), JSON.stringify(txOf(a2)).slice(0, 400));

  const b1 = t.step('Copy of a payment on 10-10-2026, then the real one on 31-10-2026', function () { return pay(B, epfDryDate_(2026, 10, 10), 5000); });
  t.ok(b1);
  t.ok(t.step('…the real one', function () { return pay(B, epfDryDate_(2026, 10, 31), 5000); }));
  const mid = loan(B), took = Number(txOf(b1)['Interest Amount']);
  t.ok(t.step('The copy in the middle is removed (later entry kept)', function () { return voidIt(piOf(b1), true); }));
  t.check('…interest goes up by the ₹' + took + ' it had taken, once', near(loan(B).interest, mid.interest + took) && near(loan(B).principal, mid.principal + Number(txOf(b1)['Principal Amount'])), JSON.stringify([mid, loan(B)]));

  const c = t.step('Payment with ₹300 legacy interest entered by hand (it was not on the loan)', function () { return pay(C, epfDryDate_(2026, 10, 31), 5300, 300); });
  t.ok(c);
  t.check('…interest ₹' + r2(oct + 300) + ' recorded', near(txOf(c)['Interest Amount'], oct + 300), JSON.stringify(txOf(c)).slice(0, 500));
  t.ok(t.step('…and voided', function () { return voidIt(piOf(c)); }));
  t.check('…the loan is back to its own interest ₹' + oct + '; the ₹300 is not left on it', near(loan(C).interest, oct) && near(loan(C).principal, 100000), JSON.stringify(loan(C)));

  // As the earlier code left it: legacy interest twice, no note of what was put back.
  const d = t.step('A payment voided by the earlier code', function () { return pay(D, epfDryDate_(2026, 10, 31), 5000); });
  t.ok(d);
  t.step('…with the old mistake put in by hand', function () {
    voidIt(piOf(d));
    const lt = epfReadTable_(S.LOANS, false), l = lt.records.find(function (x) { return epfReadCell_(x, 'Member ID') === D; });
    epfSetRecordFields_(lt, l, { 'Outstanding Interest': r2(right + 1200) });
    const tt = epfReadTable_(S.LOAN_TRANSACTIONS, false), x = tt.records.find(function (y) { return epfReadCell_(y, 'Member ID') === D; });
    epfSetRecordFields_(tt, x, { 'Remarks': String(epfReadCell_(x, 'Remarks')).replace(/ \| Interest put back.*$/, '') });
    epfCacheDirty_();
    return null;
  }, true);
  const seen = t.step('Legacy interest view: the office sees it', list);
  t.ok(seen);
  const x1 = find(seen.result, D) || { payments: [] };
  t.check('…only this loan is listed, ₹1,200 too much now due', seen.result.voidRows.length === 1 && near(x1.onLoan, 1200) && x1.taken === 0 && x1.payments.length === 1 && x1.payments[0].payment === piOf(d), JSON.stringify(seen.result.voidRows));
  t.check('…nothing is changed by looking', !seen.changes.some(function (c2) { return c2.added.length || c2.changed.length; }) && near(loan(D).interest, right + 1200));
  t.ok(t.step('A later receipt of ₹5,000 on 30-11-2026', function () { return pay(D, epfDryDate_(2026, 11, 30), 5000); }));
  const x2 = find(list(), D) || {};
  t.check('…now ₹1,200 of that receipt is shown as taken for interest instead of principal', near(x2.taken, 1200) && near(x2.onLoan, 0), JSON.stringify(x2));
}

function epfDryRunSocietyHealth() { return epfDryRunOne_('epfDryRunSocietyHealth'); }
function epfDryScHealth_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, S = EPF_PORTAL_SHEETS, near = function (a, b) { return Math.abs(Number(a) - Number(b)) < 0.02; };
  let l1, l2, plan, share0, bank0, int0;
  const read = function (part) { return function () { return epfAdminSocietyHealth(t.token, part); }; };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    share0 = epfShShares_(); int0 = epfShInterest_(); bank0 = epfShBalances_();
    plan = epfDryPortalLoan_(B);
    epfDryBridgeRow_('Portal Opening Import', { 'Ledger Name': 'S DRYRUN ALPHA', _group: 'Members Share Capital', 'Member ID': A, 'Opening Dr': 0, 'Opening Cr': 2000 });
    epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 6, 12), 'Voucher Type': 'Receipt', 'Invoice Number': 'DRYH1', 'Ledger Name': 'S DRYRUN ALPHA', _group: 'Members Share Capital', 'Member ID': A, 'Ledger Amt': 500, 'DrCr': 'CR' });
    // August: 5 shares with their fee in one amount, a fee alone, and a voucher whose fee Tally kept apart.
    [['DRYH2', 525], ['DRYH3', 25], ['DRYH4', 10500], ['DRYH5', 10500]].forEach(function (x) {
      epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 8, 20), 'Voucher Type': 'Receipt', 'Invoice Number': x[0], 'Ledger Name': 'S DRYRUN ALPHA', _group: 'Members Share Capital', 'Member ID': A, 'Ledger Amt': x[1], 'DrCr': 'CR' });
    });
    epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, 8, 20), 'Voucher Type': 'Receipt', 'Invoice Number': 'DRYH5', 'Ledger Name': 'Share Fees', _group: 'Indirect Incomes', 'Ledger Amt': 525, 'DrCr': 'CR' });
    // Tally loan of ALPHA: ₹600 and ₹500 interest charged, receipts of ₹1,000 and ₹300, and a journal.
    [['Interest_on_advance', 6, 30, 600, 'DR'], ['Receipt', 7, 10, 1000, 'CR'], ['Interest_on_advance', 8, 31, 500, 'DR'], ['Receipt', 9, 10, 300, 'CR'], ['Journal', 9, 12, 100, 'CR']].forEach(function (x, i) {
      epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, x[1], x[2]), 'Voucher Type': x[0], 'Invoice Number': 'DRYI' + i, 'Ledger Name': 'L DRYRUN ALPHA', _group: 'Loans & Advances (Asset)', 'Member ID': A, 'Ledger Amt': x[3], 'DrCr': x[4] });
    });
    l1 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 4), amount: 1000, balance: 501000, ref: '690000001301', narration: 'UPI/CR/690000001301/DRYRUN ALPHA/MADEUPBANK/9000000001@ybl' });
    l2 = epfDryBankLine_({ date: epfDryDate_(2026, 11, 5), amount: 5000, balance: 506000, ref: '690000001302', narration: 'UPI/CR/690000001302/DRYRUN BETA/MADEUPBANK/9000000002@ybl' });
  });
  const rec = t.step('Record 10 shares from ALPHA and a ₹5,000 loan receipt from BETA', function () {
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [
      { bankRowId: l1, lines: [{ type: 'MEMBER', memberId: A, purpose: 'SHARES_NOFEE', amount: 1000 }] },
      { bankRowId: l2, lines: [{ type: 'MEMBER', memberId: B, purpose: 'LOAN', amount: 5000, loanRef: plan }] }] });
  });
  t.check('recorded', rec.result && (rec.result.done || []).length === 2, JSON.stringify(rec.result).slice(0, 400));

  const b = t.step('Wealth Card: bank and cash', read('BALANCES')); t.ok(b);
  const book = t.step('Cash & Bank → Balances', function () { return epfAdminCashBankBook(t.token, '', ''); }).result || { accounts: [] };
  ['PNB', 'KCC', 'CASH'].forEach(function (k) {
    const h = ((b.result || {}).accounts || {})[k] || {}, c = book.accounts.find(function (x) { return x.key === k; }) || {};
    t.check('…' + k + ' agrees with Cash & Bank (opening, received, paid, balance)', near(h.opening, c.tallyClosing) && near(h.received, c.receipts) && near(h.paid, c.payments) && near(h.closing, c.closing), JSON.stringify([h, c]));
  });
  const st0 = (b.result || {}).statement || {}, brs = book.brs || {};
  t.check('…PNB as per bank, as per Society on that day and the difference agree with Cash & Bank', st0.date && st0.date === brs.statementDate && near(st0.balance, brs.statementBalance) && near(st0.books, brs.bookBalance) && near(st0.difference, st0.balance - st0.books), JSON.stringify([st0, brs.statementDate, brs.statementBalance, brs.bookBalance]));
  t.check('…PNB: an entry after the last statement day is not in the comparison', (function () {
    epfJournalPost_({ sourceType: 'CASHBANK_EXPENSE', sourceId: 'DRYRUN-SH1', date: epfDryDate_(2026, 11, 20), description: 'DRYRUN made-up expense', preparedBy: 'DRYRUN-ADMIN', lines: [{ accountName: 'Printing and Stationery', debit: 77, credit: 0 }, { accountName: 'Punjab National Bank', debit: 0, credit: 77 }] });
    const n = epfAdminSocietyHealth(t.token, 'BALANCES');
    return near(n.statement.books, st0.books) && near(n.accounts.PNB.closing, b.result.accounts.PNB.closing - 77);
  })());
  t.check('…the ₹6,000 received is in PNB', near(b.result.accounts.PNB.closing - bank0.accounts.PNB.closing, 6000));

  const i = t.step('Wealth Card: interest', read('INTEREST')); t.ok(i);
  const st = t.step('Interest on Loans → Interest earned', function () { return epfAdminInterestStatement(t.token, '2026-04-01', ''); }).result || { totals: {} };
  t.check('…from 01-04-2026, agrees with the interest earned statement', i.result.from === '01-04-2026' && [['dueStart', 'dueStart'], ['portalEarned', 'earned'], ['portalReceived', 'received'], ['dueEnd', 'dueEnd'], ['tallyEarned', 'tally'], ['tallyReceived', 'tallyReceived']].every(function (f) { return near(i.result[f[0]], st.totals[f[1]]); }) && i.result.portalReceived > 0, JSON.stringify([i.result, st.totals]));
  t.check('…earned − received − left in loan balances = still to receive', near(i.result.earned - i.result.received - i.result.inLoans, i.result.dueEnd));
  t.check('…Tally: ₹1,100 charged; ₹600 + ₹300 of the receipts is interest, the journal is not; ₹200 stays in the loan', near(i.result.tallyEarned - int0.tallyEarned, 1100) && near(i.result.tallyReceived - int0.tallyReceived, 900) && near(i.result.inLoans - int0.inLoans, 200), JSON.stringify([i.result, int0]));

  const s = t.step('Wealth Card: shares', read('SHARES')); t.ok(s);
  const reg = t.step('Member Portfolio → all-member register', function () { return epfAdminGetAllMemberAccounts(t.token, ''); }).result || { totals: {} };
  const r = s.result || { months: [] }, month = function (m) { const f = function (x) { return (x.months.find(function (y) { return y.month === m; }) || {}).added || 0; }; return f(r) - f(share0); };
  t.check('…total agrees with Member Portfolio', near(r.total, reg.totals.share), r.total + ' / ' + reg.totals.share);
  t.check('…opening ₹2,000 at 01-04-2026, ₹500 in June (Tally), ₹1,000 in November (portal)', near(r.opening - share0.opening, 2000) && near(month('Jun 2026'), 500) && near(month('Nov 2026'), 1000), JSON.stringify(r).slice(0, 600));
  t.check('…the last month ends at the share capital, and share capital + not share value = the share accounts', near(r.months[r.months.length - 1].total, r.value) && near(r.opening + r.growth, r.value) && near(r.value + r.other, r.total));
  const list = t.step('Wealth Card: check the months', read('SHARE_ENTRIES')), mine = ((list.result || {}).entries || []).filter(function (e) { return e.id === A && e.month === '2026-08'; }), of = function (v) { return mine.find(function (e) { return e.voucher.indexOf(v) >= 0; }) || {}; };
  t.ok(list);
  t.check('…August: ₹21,500 is share value, ₹50 is not (the fee inside ₹525, and ₹25 alone)', near(month('Aug 2026'), 21500) && near(r.other - share0.other, 50) && near(of('DRYH2').other, 25) && near(of('DRYH3').other, 25), JSON.stringify(mine));
  t.check('…₹10,500 without a share fee in its voucher is only marked to check; with the fee apart it is not marked', !!of('DRYH4').why && of('DRYH4').other === 0 && !of('DRYH5').why, JSON.stringify(mine));
  /* the lines: every month end, the last one the figure of the tile */
  const end = function (list) { return (list || [])[(list || []).length - 1] || {}; }, at = function (list, key) { return (list || []).find(function (m) { return m.key === key; }) || {}; };
  t.check('…lines, bank and cash: 31-03-2026 to today; 30-09-2026 is the Tally closing, today is the balance', ['PNB', 'KCC', 'CASH'].every(function (k) { return near(at(b.result.months, '2026-09')[k], b.result.accounts[k].opening) && near(end(b.result.months)[k], b.result.accounts[k].closing); }) && b.result.months[0].key === '2026-03' && near(at(b.result.months, '2026-10').PNB + 6000, at(b.result.months, '2026-11').PNB), JSON.stringify(b.result.months));
  t.check('…lines, interest: nothing at 31-03-2026; today is what was earned and received', near(i.result.months[0].earned, 0) && near(i.result.months[0].received, 0) && near(end(i.result.months).earned, i.result.earned) && near(end(i.result.months).received, i.result.received), JSON.stringify(i.result.months));
  t.check('…lines, interest: ₹600 charged in June, ₹600 of it received in July, ₹300 in September', near(at(i.result.months, '2026-06').earned - at(int0.months, '2026-06').earned, 600) && near(at(i.result.months, '2026-06').received, at(int0.months, '2026-06').received) && near(at(i.result.months, '2026-07').received - at(int0.months, '2026-07').received, 600) && near(at(i.result.months, '2026-09').received - at(int0.months, '2026-09').received, 900), JSON.stringify(i.result.months));
  const oct = epfIsBuild_('2026-04-01', '2026-10-31', { name: '' }).totals;
  t.check('…lines, interest: 31-10-2026 agrees with the statement made up to that day', near(at(i.result.months, '2026-10').earned, oct.tally + oct.dueStart + oct.earned) && near(at(i.result.months, '2026-10').received, oct.tallyReceived + oct.received), JSON.stringify([at(i.result.months, '2026-10'), oct]));
  t.check('…lines, shares and loans: today agrees with Member Portfolio; 30-06-2026 agrees with the register of that day', (function () {
    const june = epfAllMemberAccounts_('2026-06-30').totals, x = at(r.lines, '2026-06');
    return near(end(r.lines).shares, r.value) && near(end(r.lines).loans, reg.totals.loan + reg.totals.festival) && near(x.loans, june.loan + june.festival) && near(x.shares, at(r.months, '2026-06').total);
  })(), JSON.stringify(r.lines));
  t.check('reading the card changes nothing', [b, i, s].every(function (x) { return !x.changes.some(function (c) { return c.added.length || c.changed.length; }); }));

  const bad = t.step('Refused without an administrator sign-in', function () { return epfAdminSocietyHealth('not-a-session', 'BALANCES'); });
  t.check('…no figure is given', bad.result && bad.result.success === false && !bad.result.accounts, JSON.stringify(bad.result));
}

function epfDryScMemberUpdates_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = EPF_DRY_MEMBER_C_, D = 'CS9000000004', E = 'CS9000000005';
  const ID = 'ZZ150888000000001'; // made-up Employee ID: characters 3 to 8 = 15-08-88
  const row = function (id) { return epfGetMemberRecord_(id); };
  const cell = function (id, f) { return String(epfReadCell_(row(id), f) || ''); };
  const iso = function (id, f) { return epfDateInputValue_(epfReadCell_(row(id), f)); };
  const active = function (id) { return epfMemberNomineeRows_(id, true); };
  const nominee = function (id) { const n = active(id); return n.length === 1 ? String(epfReadCell_(n[0], 'Nominee Name')) : n.length + ' active'; };
  const intake = function (id, stage) { return intakeRows_(intakeRegister_()).filter(function (r) { return intakeDigits_(r[1]) === intakeDigits_(id) && (!stage || r[4] === stage); }).pop(); };
  const requests = function (id) { return epfReadTable_(S.MEMBER_REQUESTS, false).records.filter(function (r) { return epfReadCell_(r, 'Member ID') === id; }); };
  const mails = function () { return (EPF_DRY_RUN_.emails || []).length; };
  const token = 'dryrun-member-' + Date.now(), other = token + '-c';
  const signIn = function (tk, id) { epfCache_().put('MEMBER_SESSION_' + tk, id, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + id); epfPuSessionStart_(tk); };
  const update = function (tk, data) { return epfSubmitPortalAction(tk, 'MEMBER', 'member-details-update', Object.assign({ detailsUpdateConfirmation: 'true' }, data)); };
  const father = { nomineeName: 'DRYRUN FATHER MADEUP', nomineeGender: 'Male', nomineeDob: '1955-02-03', nomineeRelationship: 'Father', nomineeMobile: '9000000091', nomineeEmail: 'father@example.invalid', nomineeAddress: 'Made-up street 1', nomineeShare: '100', nomineeTermsAccepted: 'true' };
  const mother = Object.assign({}, father, { nomineeName: 'DRYRUN MOTHER MADEUP', nomineeGender: 'Female', nomineeRelationship: 'Mother', nomineeEmail: 'mother@example.invalid', nomineeUpdateReason: 'Correction to Society record' });

  epfDrySetup_(t, function () {
    intakeRegister_();
    epfDryMember_(A, 'DRYRUN MEMBER A MADEUP', { 'Email ID': '', 'Date of Birth': epfDryDate_(1988, 8, 15), 'Marital Status': 'Single' });
    epfDryMember_(B, 'DRYRUN MEMBER B MADEUP', { 'Email ID': '', 'Employee ID': ID, 'Date of Birth': '' });
    epfDryMember_(C, 'DRYRUN MEMBER C MADEUP', { 'Marital Status': 'Single', 'Residential Address': 'Old made-up address' });
    epfDryMember_(D, 'DRYRUN MEMBER D MADEUP', { 'Email ID': '', 'Date of Birth': epfDryDate_(1990, 1, 2) });
    epfDryMember_(E, 'DRYRUN MEMBER E MADEUP', { 'Email ID': '', 'Date of Birth': '', 'Employee ID': '' });
    epfDrySeed_(S.NOMINEES, { 'Member ID': C, 'Nominee ID': 'NOM-DRY-1', 'Nominee Name': father.nomineeName, 'Gender': 'Male', 'Date of Birth': epfDryDate_(1955, 2, 3), 'Relationship': 'Father', 'Mobile Number': '9000000091', 'Email ID': father.nomineeEmail, 'Nominee Share Percentage': 100, 'Nominee Status': 'ACTIVE', 'Remarks': 'Made-up earlier nominee' });
    signIn(token, C);
  });

  /* email registration */
  t.check('The login page asks for the date of birth when it is recorded (with the Employee ID when that is missing), else the Employee ID', epfGatewayCheckMobile('9000000001').ask === 'birth-id' && epfGatewayCheckMobile('9000000004').ask === 'birth-id' && epfGatewayCheckMobile('9000000002').ask === 'employee', '');
  let r = t.step('Member A registers an email with the right date of birth', function () { return intakeSubmitEmailRequest('9000000001', 'a.new@example.invalid', { birth: '1988-08-15' }); });
  t.ok(r);
  t.check('accepted provisionally: the email is on the member record and login is open', /accepted provisionally/i.test(r.result) && cell(A, 'Email ID') === 'a.new@example.invalid' && epfGatewayCheckMobile('9000000001').status === 'ready', String(r.result));
  t.check('the administrator’s list shows it with the earlier value', intakeQueue(t.token, false).rows.some(function (x) { return x.stage === EPF_PU_EMAIL_STAGE_ && x.provisional && /Email ID: blank → a\.new@example\.invalid/.test(x.provisional.lines.join('|')); }), '');
  r = t.step('Member B: no date of birth on record, the right Employee ID is entered', function () { return intakeSubmitEmailRequest('9000000002', 'b.new@example.invalid', { employee: ' zz150888000000001 ' }); });
  t.check('accepted, and the date of birth is taken from characters 3 to 8 of the Society’s Employee ID', cell(B, 'Email ID') === 'b.new@example.invalid' && iso(B, 'Date of Birth') === '1988-08-15', cell(B, 'Email ID') + ' ' + iso(B, 'Date of Birth'));
  r = t.step('Member D enters a wrong date of birth', function () { return intakeSubmitEmailRequest('9000000004', 'd.new@example.invalid', { birth: '1990-01-03' }); });
  t.check('it waits for the Society, nothing on the member record, the entered date is not kept', !/provisionally/i.test(r.result) && !cell(D, 'Email ID') && !!intake(D, 'Email verification requested') && intake(D)[9].indexOf('1990') < 0, String(r.result));
  r = t.step('Member D tries again with the right date', function () { return intakeSubmitEmailRequest('9000000004', 'd.new@example.invalid', { birth: '1990-01-02' }); });
  t.check('only one try: still waiting', /already awaiting/i.test(r.result) && !cell(D, 'Email ID'), String(r.result));
  r = t.step('Member E types an Employee ID that is one digit short, then one without a real date', function () {
    return ['ZZ02019000000000', 'ZZ320190000000002', 'Z1020190000000002'].map(function (id) { try { return intakeSubmitEmailRequest('9000000005', 'e.new@example.invalid', { employee: id }); } catch (error) { return error.message; } });
  });
  t.check('each is refused with the reason, nothing is saved and the member can try again', r.result.every(function (x) { return /17 characters/.test(x); }) && !intake(E) && !cell(E, 'Email ID'), r.result.join(' | '));
  const F = 'CS9000000006', G = 'CS9000000007', H = 'CS9000000008';
  r = t.step('A member who is not an EPFO employee (another kind of ID on record, no date of birth) enters the date of birth', function () {
    epfDryMember_('CS9000000006', 'DRYRUN MEMBER F MADEUP', { 'Email ID': '', 'Date of Birth': '', 'Employee ID': 'NON-EMP-MADEUP-6' });
    return intakeSubmitEmailRequest('9000000006', 'f.new@example.invalid', { notEmployee: true, birth: '1970-03-04' });
  });
  t.check('accepted at once, the date of birth is saved, the ID on record is not touched, marked NOT COMPARED', cell(F, 'Email ID') === 'f.new@example.invalid' && iso(F, 'Date of Birth') === '1970-03-04' && cell(F, 'Employee ID') === 'NON-EMP-MADEUP-6' && /NOT COMPARED.*not an EPFO employee/.test(intake(F)[5]), String(r.result));
  r = t.step('Member G has only a date of birth on record and also enters the missing Employee ID', function () {
    epfDryMember_(G, 'DRYRUN MEMBER G MADEUP', { 'Email ID': '', 'Date of Birth': epfDryDate_(1991, 6, 7), 'Employee ID': '' });
    const slips = [{ birth: '1991-06-07', employee: 'ZZ080691000000007' }, { birth: '' }].map(function (p) { try { return intakeSubmitEmailRequest('9000000007', 'g.new@example.invalid', p); } catch (error) { return error.message; } });
    return [epfGatewayCheckMobile('9000000007').ask, slips.join(' | '), !!intake(G), intakeSubmitEmailRequest('9000000007', 'g.new@example.invalid', { birth: '1991-06-07', employee: 'zz070691000000007' })];
  });
  t.check('asked for both, slips can be corrected, then accepted and the ID is saved', r.result[0] === 'birth-id' && /do not agree/.test(r.result[1]) && /Enter your date of birth/.test(r.result[1]) && !r.result[2] && cell(G, 'Employee ID') === 'ZZ070691000000007' && cell(G, 'Email ID') === 'g.new@example.invalid' && /Please check it/.test(intake(G)[5]), JSON.stringify(r.result));
  r = t.step('Member H says “not an employee”, but an EPF Employee ID is on record', function () {
    epfDryMember_(H, 'DRYRUN MEMBER H MADEUP', { 'Email ID': '', 'Date of Birth': '', 'Employee ID': 'ZZ090992000000008' });
    return intakeSubmitEmailRequest('9000000008', 'h.new@example.invalid', { notEmployee: true, birth: '1992-09-09' });
  });
  t.check('a detail that does not agree with the record waits for the Society', !cell(H, 'Email ID') && !cell(H, 'Date of Birth') && !!intake(H, 'Email verification requested'), String(r.result));
  const edit = function (id, edits, version) { const x = intake(id); return intakeReview(t.token, x[0], version || x[8], 'approve-edited', '', true, edits); };
  t.check('the list gives the administrator the recorded details to edit', intakeQueue(t.token, false).rows.some(function (x) { return x.member === F && x.now && x.now.birth === '1970-03-04' && x.now.employee === 'NON-EMP-MADEUP-6'; }), '');
  r = t.step('The administrator tries wrong edits on member F', function () {
    return [[{ birth: '1970-13-04' }], [{ employee: 'ZZ070691000000007' }], [{ email: 'g.new@example.invalid' }], [{}], [{ birth: '1970-03-05' }, 99]].map(function (a) { try { edit(F, a[0], a[1]); return 'accepted'; } catch (error) { return error.message; } });
  });
  t.check('each is refused and nothing changes', /date of birth/.test(r.result[0]) && /another member/.test(r.result[1]) && /another member/.test(r.result[2]) && /No change/.test(r.result[3]) && /revision/.test(r.result[4]) && iso(F, 'Date of Birth') === '1970-03-04' && intake(F)[4] === EPF_PU_EMAIL_STAGE_, r.result.join(' | '));
  r = t.step('The administrator corrects the email and the date of birth of member F and accepts', function () { signIn(other, F); return edit(F, { email: 'f.right@example.invalid', birth: '1970-03-05', employee: 'NON-EMP-MADEUP-6' }); });
  t.ok(r);
  t.check('edited and finally accepted; old and new values are kept; the sign-in made with the wrong email ended', r.result && r.result.success && cell(F, 'Email ID') === 'f.right@example.invalid' && iso(F, 'Date of Birth') === '1970-03-05' && intake(F)[4] === 'Approved' && intake(F)[2] === 'f.right@example.invalid' && /04-03-1970 → 05-03-1970/.test(intake(F)[5]) && !validateMemberSession(other).success, intake(F)[5]);
  r = t.step('The administrator corrects and accepts the waiting email of member H', function () { return edit(H, { email: 'h.new@example.invalid', birth: '1992-09-09', employee: 'ZZ090992000000008' }); });
  t.check('accepted with the date of birth', r.result && r.result.success && cell(H, 'Email ID') === 'h.new@example.invalid' && iso(H, 'Date of Birth') === '1992-09-09' && intake(H)[4] === 'Approved', JSON.stringify(r.result));
  r = t.step('Member E: neither detail on record, an Employee ID is typed', function () { return intakeSubmitEmailRequest('9000000005', 'e.new@example.invalid', { employee: 'ZZ020190000000002' }); });
  t.check('accepted at once; the ID and its date of birth are saved', /accepted provisionally/i.test(r.result) && cell(E, 'Email ID') === 'e.new@example.invalid' && cell(E, 'Employee ID') === 'ZZ020190000000002' && iso(E, 'Date of Birth') === '1990-01-02', String(r.result));
  t.check('marked NOT COMPARED and first in the administrator’s list', /NOT COMPARED/.test(intakeQueue(t.token, false).rows[0].reason) && intakeQueue(t.token, false).rows[0].member === E, '');
  r = t.step('The administrator verifies member D’s email as before', function () { const x = intake(D); return intakeReview(t.token, x[0], x[8], 'approve', '', true); });
  t.ok(r); t.check('the result is a success message (it was shown as an error)', r.result && r.result.success === true && cell(D, 'Email ID') === 'd.new@example.invalid', '');
  r = t.step('Final acceptance of member B’s email', function () { const x = intake(B); return intakeReview(t.token, x[0], x[8], 'approve', '', true); });
  t.ok(r); t.check('stage Approved, email stays', intake(B)[4] === 'Approved' && cell(B, 'Email ID') === 'b.new@example.invalid', intake(B)[4]);

  /* member and nominee details by the private link */
  const sendDetails = function (id, mobile, mail, name, n) {
    const link = 'a'.repeat(36) + n.repeat(36), key = 'c'.repeat(36) + n.repeat(36);
    epfDrySeed_(INTAKE_ACCESS_LINK_SHEET_, { 'Link ID': 'DRY-L' + n, 'Member ID': id, 'Mobile Number': mobile, 'Email': mail, 'Token Hash': epfHash_(link), 'Issued At': new Date(), 'Status': 'ACTIVE' });
    epfCacheDirty_();
    const d = { lookupToken: link, mobile: mobile, email: mail, name: name, employee: '', marital: 'Single', address: 'Made-up lane 5', nominee: father.nomineeName, relationship: 'Father', nomGender: 'Male', nomBirth: '1955-02-03', nomPhone: '9000000091', nomEmail: 'father@example.invalid', nomineeTermsAccepted: 'true' };
    intakeSubmit(d);
    const x = intake(id, 'Awaiting email confirmation');
    intakeRegister_().getRange(intakeRows_(intakeRegister_()).findIndex(function (y) { return y[0] === x[0]; }) + 2, 4).setValue(epfHash_(key));
    return intakePrivate(key, 'submit', d, x[8]);
  };
  r = t.step('Member A opens the private link and submits member and nominee details', function () { return sendDetails(A, '9000000001', 'a.new@example.invalid', 'DRYRUN MEMBER A MADEUP', 'b'); });
  t.ok(r);
  t.check('in use at once, marked provisional', r.result && r.result.provisional && nominee(A) === father.nomineeName && cell(A, 'Residential Address') === 'Made-up lane 5', r.result && r.result.reason);
  r = t.step('Correcting that email while details sent from it are waiting', function () { const x = intake(A, EPF_PU_EMAIL_STAGE_); try { return intakeReview(t.token, x[0], x[8], 'approve-edited', '', true, { email: 'a.right@example.invalid' }); } catch (error) { return error.message; } });
  t.check('is refused until those details are decided', /Decide those first/.test(r.result) && cell(A, 'Email ID') === 'a.new@example.invalid', String(r.result));
  r = t.step('Member B sends member and nominee details; the administrator rejects them', function () { sendDetails(B, '9000000002', 'b.new@example.invalid', 'DRYRUN MEMBER B MADEUP', 'e'); const was = nominee(B), x = intake(B); return [was, intakeReview(t.token, x[0], x[8], 'reject-details', 'Made-up reason: wrong nominee', false)]; });
  t.check('the earlier details are back, the email stays, the member can send again', r.result && r.result[0] === father.nomineeName && r.result[1].success && nominee(B) === '0 active' && !cell(B, 'Residential Address') && cell(B, 'Email ID') === 'b.new@example.invalid' && intake(B)[4] === EPF_PU_DETAILS_REFUSED_ && intakeStart('9000000002').registeredEmail === true, JSON.stringify(r.result || r.error));
  r = t.step('Member B sends them again; the administrator edits the address and accepts', function () { sendDetails(B, '9000000002', 'b.new@example.invalid', 'DRYRUN MEMBER B MADEUP', 'f'); const x = intake(B); return intakeReview(t.token, x[0], x[8], 'approve-edited', '', true, { address: 'Made-up lane 6' }); });
  t.check('accepted with the edited address', r.result && r.result.success && cell(B, 'Residential Address') === 'Made-up lane 6' && nominee(B) === father.nomineeName && intake(B)[4] === 'Approved', JSON.stringify(r.result || r.error));
  r = t.step('The email of member A turns out to be wrong: not accepted', function () { const x = intake(A, EPF_PU_EMAIL_STAGE_); signIn(other, A); const y = intakeReview(t.token, x[0], x[8], 'refuse-email', 'Made-up reason: not the member', false); return y; });
  t.ok(r);
  t.check('the email and the details sent from it are taken back, the sign-in ended', !cell(A, 'Email ID') && nominee(A) === '0 active' && !cell(A, 'Residential Address') && !validateMemberSession(other).success, cell(A, 'Email ID') + ' ' + nominee(A));
  t.check('the added nominee row is kept as history', epfMemberNomineeRows_(A, false).length === 1, '');
  r = t.step('The same member sends an email again with the right date', function () { return intakeSubmitEmailRequest('9000000001', 'a.two@example.invalid', { birth: '1988-08-15' }); });
  t.check('after a refusal the Society decides', !cell(A, 'Email ID') && /submitted for society verification/i.test(r.result), String(r.result));

  /* profile and nominee update when logged in */
  r = t.step('Member C changes address and nominee in Update My Details', function () { return update(token, Object.assign({ residentialAddress: 'New made-up address' }, mother)); });
  t.ok(r);
  t.check('in use at once, the member is told to continue', r.result.provisional && /can continue/i.test(r.result.message) && cell(C, 'Residential Address') === 'New made-up address' && nominee(C) === mother.nomineeName, r.result.message);
  t.check('still pending for the administrator, with old and new values', requests(C).length === 1 && String(epfReadCell_(requests(C)[0], 'Request Status')) === 'PENDING' && /Old made-up address → New made-up address/.test(epfRunPortalAction(t.token, 'ADMIN', 'admin-requests', {}).rows.map(function (x) { return x['Already In Use']; }).join('|')), '');
  t.check('the member’s home shows it as provisional', epfRunPortalAction(token, 'MEMBER', 'member-intake-status', {}).rows.some(function (x) { return x.provisional; }), '');
  t.check('a loan application of this member shows the note', /final acceptance pending/i.test(epfPuOpenText_(epfPuOpenByMember_(), C)), '');
  r = t.step('Member C sends a second update of the salary', function () { return update(token, { basicSalary: '45000' }); });
  t.ok(r); t.check('same request, salary in use', requests(C).length === 1 && Number(cell(C, 'Basic Salary')) === 45000, cell(C, 'Basic Salary'));
  const review = epfGetMemberDetailsReview(t.token, String(epfReadCell_(requests(C)[0], 'Request ID')));
  t.check('the review names the earlier record', review.success && review.provisional && review.fields.some(function (f) { return f.key === 'nomineeName' && f.beforeValue === father.nomineeName; }) && review.fields.some(function (f) { return f.key === 'basicSalary' && f.beforeValue === '40000'; }), review.message);
  r = t.step('Somebody corrects the salary by hand, then the administrator rejects the update', function () {
    epfSetRecordFields_(epfReadTable_(S.MEMBERS, true), row(C), { 'Basic Salary': 47000 });
    return epfReviewMemberDetailsUpdate(t.token, review.id, 'REJECT', 'Made-up reason: documents missing', false);
  });
  t.ok(r);
  t.check('earlier address and nominee are back, the hand-made change is left and named', cell(C, 'Residential Address') === 'Old made-up address' && nominee(C) === father.nomineeName && Number(cell(C, 'Basic Salary')) === 47000 && /Basic Salary/.test(r.result.message), r.result.message);
  t.check('the earlier nominee has its own remark and no end date again', String(epfReadCell_(active(C)[0], 'Remarks')) === 'Made-up earlier nominee' && !epfReadCell_(active(C)[0], 'Nominee End Date'), '');

  r = t.step('Member C sends the update again; the administrator accepts it', function () {
    const sent = update(token, Object.assign({ residentialAddress: 'New made-up address' }, mother));
    const preview = epfPreviewMemberDetailsAcceptance(t.token, sent.recordId, {});
    if (!preview.success) return preview;
    return epfCompleteMemberDetailsUpdate(t.token, sent.recordId, preview.previewToken, '', true);
  });
  t.ok(r);
  t.check('final: one active nominee, nothing recorded twice', nominee(C) === mother.nomineeName && epfMemberNomineeRows_(C, false).length === 3 && String(epfReadCell_(requests(C)[1], 'Provisional Status')) === 'FINAL' && /finally accepted/i.test(String(epfReadCell_(active(C)[0], 'Remarks'))), String(epfReadCell_(active(C)[0], 'Remarks')));
  t.check('the audit names the value before the update', /Old made-up address/.test(String(epfReadCell_(requests(C)[1], 'Admin Change Audit'))), '');
  r = t.step('An update that breaks a rule (guardian missing for a minor nominee)', function () { return update(token, Object.assign({}, father, { nomineeName: 'DRYRUN MINOR MADEUP', nomineeDob: '2020-01-01', nomineeUpdateReason: 'Correction to Society record' })); });
  t.check('saved for the Society, not in use', r.result && !r.result.provisional && nominee(C) === mother.nomineeName, r.result && r.result.message);
  t.check('emails went only to the made-up addresses', mails() > 0, '');
}

// Owner, 23-12-2026: red / yellow / green / blue flags on what members give.
function epfDryScFlags_(t) {
  const S = EPF_PORTAL_SHEETS, C = EPF_DRY_MEMBER_C_, B = EPF_DRY_MEMBER_B_, token = 'dryrun-flags-' + Date.now(), now = new Date();
  let aud;
  const cell = function (f) { epfCacheDirty_(); return String(epfReadCell_(epfGetMemberRecord_(C), f) || ''); };
  const fields = function () { epfCacheDirty_(); return epfFlagFields_(C); };
  const profile = function () { epfCacheDirty_(); return epfRunPortalAction(token, 'MEMBER', 'profile', {}); };
  const item = function (tk, key) { epfCacheDirty_(); return (epfAdminAuditDetails(tk).rows || []).find(function (x) { return x.key === key; }); };
  const decide = function (tk, x, more) { return epfAdminAuditDetailsDecide(tk, x.key, Object.assign({ sig: x.sig, checked: true }, more)); };
  const father = { nomineeName: 'DRYRUN FATHER MADEUP', nomineeGender: 'Male', nomineeDob: '1955-02-03', nomineeRelationship: 'Father', nomineeMobile: '9000000091', nomineeEmail: 'father@example.invalid', nomineeAddress: 'Made-up street 1', nomineeShare: '100', nomineeTermsAccepted: 'true', nomineeUpdateReason: 'Correction to Society record' };
  const send = function (data) { return epfSubmitPortalAction(token, 'MEMBER', 'member-details-update', Object.assign({ detailsUpdateConfirmation: 'true' }, data)); };
  const pay = function (id, status, sent, decided) { epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': id, 'Member ID': B, 'Payment Purpose': 'Share Contribution', 'Payment Date': sent, 'Submitted Date': sent, 'Amount Received': 525, 'Payment Mode': 'UPI', 'Bank/UPI Reference': id, 'Verification Status': status, 'Verification Date': decided || '' }); };
  const audit = function (key, d) { epfAuditWrite_({ userId: 'DRYRUN-AUDITOR' }, { key: key, date: now, memberId: B, amount: 525, recordedAs: 'Shares', journalIds: [], bankLines: [] }, { 'Decision': d }); };
  epfDrySetup_(t, function () {
    epfDryMember_(C, 'DRYRUN MEMBER C MADEUP', { 'Marital Status': 'Single', 'Residential Address': 'Old made-up address' }); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    epfCache_().put('MEMBER_SESSION_' + token, C, 900); epfPuSessionStart_(token);
    aud = epfDryAuditorToken_();
    const old = epfDryDate_(2026, 11, 10);
    epfDrySeed_(S.NOMINEES, { 'Member ID': C, 'Nominee ID': 'NOM-DRY-1', 'Nominee Name': 'DRYRUN MOTHER MADEUP', 'Gender': 'Female', 'Date of Birth': old, 'Relationship': 'Mother', 'Mobile Number': '9000000092', 'Email ID': 'mother@example.invalid', 'Nominee Share Percentage': 100, 'Nominee Status': 'ACTIVE', 'Remarks': 'Made-up earlier nominee' });
    pay('PI-DRY-OLD', 'VERIFIED', old, old); pay('PI-DRY-OLDWAIT', 'PENDING', old); pay('PI-DRY-RED', 'PENDING', now); pay('PI-DRY-YELLOW', 'VERIFIED', now, now);
    pay('PI-DRY-GREEN', 'VERIFIED', now, now); pay('PI-DRY-BLUE', 'VERIFIED', now, now); pay('PI-DRY-NO', 'REJECTED', now, now);
    audit('PI-DRY-GREEN', 'VERIFIED'); audit('PI-DRY-BLUE', 'REVISED'); audit('PI-DRY-BLUE', 'VERIFIED');
    epfDrySeed_(S.RECEIPTS, { 'Receipt Number': 'RCP-DRY-1', 'Member ID': B, 'Verification Status': 'VERIFIED', 'Remarks': 'Payment intimation: PI-DRY-GREEN' });
    [['LA-DRY-RED', 'PENDING CONSENT', now], ['LA-DRY-YELLOW', 'VERIFIED', now], ['LA-DRY-OLD', 'SANCTIONED', old]].forEach(function (x) {
      epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': x[0], 'Member ID': B, 'Application Date': x[2], 'Verification Date': x[2], 'Requested Loan Amount': 50000, 'Application Status': x[1] }); });
  });

  /* payments, receipts, loan applications */
  const index = epfFlagIndex_(), of = function (id) { return index.any(id); };
  t.check('payment: sent = red, accepted = yellow, Audit Cell = green, corrected = blue also when confirmed again', of('PI-DRY-RED') === 'PROVISIONAL' && of('PI-DRY-YELLOW') === 'ADMIN1' && of('PI-DRY-GREEN') === 'ADMIN2' && of('PI-DRY-BLUE') === 'REVISED', [of('PI-DRY-RED'), of('PI-DRY-YELLOW'), of('PI-DRY-GREEN'), of('PI-DRY-BLUE')].join());
  t.check('no flag on older records and on a payment not accepted', !of('PI-DRY-OLD') && !of('PI-DRY-OLDWAIT') && !of('PI-DRY-NO') && !of('LA-DRY-OLD'));
  t.check('a receipt has the flag of its payment', index.receipt('RCP-DRY-1') === 'ADMIN2');
  t.check('loan application: red, then yellow', of('LA-DRY-RED') === 'PROVISIONAL' && of('LA-DRY-YELLOW') === 'ADMIN1', of('LA-DRY-RED') + of('LA-DRY-YELLOW'));
  const list = epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {}), waiting = (list.rows || []).find(function (r) { return Object.keys(r).some(function (k) { return r[k] === 'PI-DRY-RED'; }); });
  t.check('the administrator’s payment list carries it', !!waiting && waiting._Flag === 'PROVISIONAL', JSON.stringify(waiting || list.message));

  /* profile and nominee */
  t.check('a profile nobody has changed has no flags', JSON.stringify(profile().flags) === '{}' && profile().success, JSON.stringify(profile().flags));
  let r = t.step('The member sends a new address and a nominee', function () { return send(Object.assign({ residentialAddress: 'New made-up address' }, father)); }); t.ok(r);
  const id = r.result.recordId;
  let p = profile(), red = Object.keys(p.flags).filter(function (k) { return p.flags[k] === 'PROVISIONAL'; });
  t.check('only the changed detail is red, and the nominee', red.length === 1 && /address/i.test(red[0]) && fields().nominees.join() === 'PROVISIONAL' && Object.keys(p.flags).length === 1, JSON.stringify(p.flags) + JSON.stringify(fields()));
  t.check('the nominee page shows it', epfRunPortalAction(token, 'MEMBER', 'nominee', {}).rows[0]._Flag === 'PROVISIONAL', JSON.stringify(epfRunPortalAction(token, 'MEMBER', 'nominee', {})).slice(0, 300));
  t.check('not yet in the Audit Cell’s list', !item(aud, id));
  r = t.step('The administrator accepts it', function () { const v = epfPreviewMemberDetailsAcceptance(t.token, id, {}); return epfCompleteMemberDetailsUpdate(t.token, id, v.previewToken, '', true); }); t.ok(r);
  t.check('now yellow', profile().flags[red[0]] === 'ADMIN1' && fields().nominees[0] === 'ADMIN1', JSON.stringify(fields()));

  /* Audit Cell */
  let x = item(aud, id);
  t.check('listed for the Audit Cell with the value before; login details cannot be changed there', !!x && x.flag === 'ADMIN1' && x.canRevise && x.lines.some(function (l) { return /address/i.test(l.field) && l.before === 'Old made-up address' && l.now === 'New made-up address' && l.edit; }), JSON.stringify(x));
  t.refused(t.step('An administrator tries to confirm it', function () { return decide(t.token, x, { decision: 'CONFIRM' }); }));
  t.refused(t.step('Confirmed without the tick', function () { return decide(aud, x, { decision: 'CONFIRM', checked: false }); }), /Tick/);
  r = t.step('The Audit Cell asks the office', function () { return decide(aud, x, { decision: 'QUERY', remark: 'Show the address proof please' }); }); t.ok(r);
  x = item(t.token, id);
  t.check('query open, still yellow', x.status === 'QUERY' && !!x.query && x.flag === 'ADMIN1', JSON.stringify([x.status, x.flag]));
  r = t.step('The office answers', function () { return epfAdminAuditAnswer(t.token, x.query, 'Made-up proof seen at the office'); }); t.ok(r);
  x = item(aud, id);
  const line = x.lines.find(function (l) { return /address/i.test(l.field) && l.id.charAt(0) === 'M'; }), change = function (v) { const o = {}; o[line.id] = v; return o; };
  t.refused(t.step('A correction without a reason', function () { return decide(aud, x, { decision: 'REVISE', values: change('Right made-up address') }); }), /reason/);
  t.refused(t.step('A correction to an empty value', function () { return decide(aud, x, { decision: 'REVISE', remark: 'Made-up reason for it', values: change('') }); }), /empty/);
  t.refused(t.step('A correction of a detail that is not in this record', function () { return decide(aud, x, { decision: 'REVISE', remark: 'Made-up reason for it', values: { 'M|2|Membership Status': 'Closed' } }); }), /cannot be corrected/);
  const wasWrite = epfAuditWrite_;
  r = t.step('The register cannot be written during a correction', function () { epfAuditWrite_ = function () { throw new Error('made-up failure'); }; try { return decide(aud, x, { decision: 'REVISE', remark: 'Made-up reason for it', values: change('Right made-up address') }); } finally { epfAuditWrite_ = wasWrite; } });
  t.check('refused and the detail is as it was', !r.result.success && cell('Residential Address') === 'New made-up address', cell('Residential Address'));
  r = t.step('The Audit Cell corrects the address', function () { return decide(aud, x, { decision: 'REVISE', remark: 'As in the made-up proof', values: change('Right made-up address') }); }); t.ok(r);
  t.check('on record; the corrected detail is blue, the nominee green; no email', cell('Residential Address') === 'Right made-up address' && fields().profile[red[0]] === 'REVISED' && fields().nominees[0] === 'ADMIN2', JSON.stringify(fields()));
  t.refused(t.step('An older copy of the page is used again', function () { return decide(aud, x, { decision: 'CONFIRM' }); }), /changed/);

  /* loan application */
  x = item(aud, 'LA-DRY-YELLOW');
  r = t.step('The Audit Cell confirms the loan application', function () { return decide(aud, x, { decision: 'CONFIRM' }); }); t.ok(r);
  t.check('green; nothing to correct on it', !x.canRevise && item(aud, 'LA-DRY-YELLOW').flag === 'ADMIN2');
  r = t.step('The member changes the address again', function () { return send({ residentialAddress: 'Third made-up address' }); }); t.ok(r);
  t.check('red again for that detail, the nominee stays green', fields().profile[red[0]] === 'PROVISIONAL' && fields().nominees[0] === 'ADMIN2', JSON.stringify(fields()));
  t.check('no date object in the answers', !epfDryDatesIn_(epfAdminAuditDetails(aud), '').length && !epfDryDatesIn_(profile(), '').length);
}

// Owner, 23-12-2026: "Yes everything can be done by audit cell": email, mobile
// number, Member ID, admission date and nominee share too.
// The Audit Cell gives the second approval as well as a second administrator (owner, 23-12-2026).
function epfDryRunAuditApproves() { return epfDryRunOne_('epfDryRunAuditApproves'); }
function epfDryScAuditApproves_(t) {
  const S = EPF_PORTAL_SHEETS, B = EPF_DRY_MEMBER_B_, APP = 'LA-DRYRUN-SPECIAL', why = 'Made-up reason for the dry run';
  let plan, aud, token2;
  epfDrySetup_(t, function () {
    token2 = epfDryAdminToken_('DRYRUN-ADMIN-2'); aud = epfDryAuditorToken_();
    epfDryMember_(B, 'DRYRUN BETA MADEUP', { 'Opening Share Balance': 1000 });
    plan = epfDryPortalLoan_(B, { 'Outstanding Penalty': 200 });
    epfDryJournal_('JRN-DRYRUN-APEN', { date: epfDryDate_(2026, 11, 14), sourceType: 'ADMIN_RECEIPT', sourceId: 'RCP-DRYRUN-APEN', memberId: B, loanAccountId: plan, reference: '690000000951', lines: [['Bank', 3500, 0], ['Loans Receivable', 0, 3000], ['Penalty Income', 0, 500]] });
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-TWICE', 'Member ID': B, 'Payment Date': epfDryDate_(2026, 11, 15), 'Total Amount': 3000, 'Payment Type': 'Loan EMI', 'Verification Status': 'PENDING' });
    epfDryLoanApplication_(APP, B, 60000);
    epfEnsureColumns_(S.LOAN_APPLICATIONS, ['Special Loan Requested', 'Special Loan Justification', 'Special Loan Status', 'Special Approvals Needed', 'Special First Approved By', 'Special First Approved At', 'Special First Approved Amount', 'Special First Approval Remarks', 'Special Loan Approved By', 'Special Loan Approved At', 'Special Loan Approved Amount']);
  });
  const special = function (values) { epfDrySetup_(t, function () { const table = epfReadTable_(S.LOAN_APPLICATIONS, true); epfSetRecordFields_(table, table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === APP; }), values); }); };
  const app = function () { return epfReadTable_(S.LOAN_APPLICATIONS, true).records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === APP; }); };
  special({ 'Special Loan Requested': 'Yes', 'Special Loan Justification': 'Made-up medical emergency reason', 'Special Loan Status': 'PENDING_ADMIN_REVIEW', 'Special Approvals Needed': 2, 'Requested Loan Amount': 60000, 'Application Status': 'PENDING_SOCIETY_SCRUTINY' });
  const prepare = function (input) { const p = epfAdminPrepareCleanup(t.token, Object.assign({ memberId: B, loan: '', target: '', reason: why }, input)); if (!p.success) t.fail('Prepare ' + input.action + ': ' + p.message); return p.requestId; };

  t.refused(t.step('Refused: the Audit Cell prepares a change', function () { return epfAdminPrepareCleanup(aud, { action: 'SET_PENALTY_START', date: '2027-04-01', reason: why }); }), /prepared by an administrator/);
  const ids = {};
  t.step('An administrator prepares four changes', function () {
    ids.move = prepare({ action: 'MOVE_PENALTY', target: 'JRN-DRYRUN-APEN', amount: 500 });
    ids.cancel = prepare({ action: 'CANCEL_PENALTY' });
    ids.start = prepare({ action: 'SET_PENALTY_START', memberId: '', date: '2027-04-01' });
    ids.reject = prepare({ action: 'REJECT_PAYMENT', target: 'PI-DRYRUN-TWICE' });
    return { success: true };
  });
  const list = t.step('The Audit Cell opens Waiting for approval', function () { return epfAdminAuditApprovals(aud); }); t.ok(list);
  const l = list.result || {};
  t.check('the four changes wait; the special request is not shown before its first approval', l.role === 'AUDITOR' && (l.waiting || []).length === 4 && l.specials && !l.specials.waiting.length, JSON.stringify(l).slice(0, 400));
  t.check('no dates inside the answer; looking changes nothing', !epfDryDatesIn_(l, '').length && !list.changes.some(function (c) { return c.added.length || c.changed.length; }), epfDryDatesIn_(l, '').join(', '));
  t.check('one request can be opened by its number', epfAdminGetCleanup(aud, ids.move).success === true);
  t.refused(t.step('Refused: the Audit Cell withdraws it', function () { return epfAdminDecideCleanup(aud, ids.move, 'WITHDRAW', ''); }), /Only the administrator who prepared/);
  [['move', 'the penalty is moved to the loan'], ['cancel', 'the pending penalty is cancelled'], ['start', 'the penalty start date is set'], ['reject', 'the payment sent twice is rejected']].forEach(function (x) {
    const go = t.step('The Audit Cell approves: ' + x[1], function () { return epfAdminDecideCleanup(aud, ids[x[0]], 'APPROVE', 'Checked it'); }); t.ok(go);
    const r = epfAdminGetCleanup(t.token, ids[x[0]]).row || {};
    t.check('…done, and the record shows the Audit Cell approved it', r.state === 'DONE' && r['Reviewed By'] === 'Audit Cell (DRYRUN-AUDITOR)', JSON.stringify([r.state, r['Reviewed By'], r['Result']]));
  });
  t.check('the penalty is moved, cancelled and the payment rejected in the books', epfCbJournalEntries_().some(function (e) { return e.sourceType === 'PENALTY_TO_LOAN'; }) && !Number(epfReadCell_(epfLpTargetLoan_(B).row, 'Outstanding Penalty')) &&
    epfReadTable_(S.PAYMENT_INTIMATIONS, true).records.some(function (r) { return epfReadCell_(r, 'Intimation ID') === 'PI-DRYRUN-TWICE' && epfReadCell_(r, 'Verification Status') === 'REJECTED'; }));
  t.refused(t.step('Refused: decided a second time', function () { return epfAdminDecideCleanup(token2, ids.start, 'REJECT', 'Too late'); }), /carried out/);
  const other = prepare({ action: 'SET_PENALTY_START', memberId: '', date: '' });
  const byAdmin = t.step('A second administrator can still approve', function () { return epfAdminDecideCleanup(token2, other, 'APPROVE', 'Checked it'); }); t.ok(byAdmin);
  t.check('…and is named', (epfAdminGetCleanup(aud, other).row || {})['Reviewed By'] === 'DRYRUN-ADMIN-2');
  const no = prepare({ action: 'SET_PENALTY_START', memberId: '', date: '2027-05-01' });
  const rej = t.step('The Audit Cell rejects one', function () { return epfAdminDecideCleanup(aud, no, 'REJECT', 'Not decided by the meeting'); }); t.ok(rej);
  t.check('…nothing of it is carried out', !t.changed(rej, S.SETTINGS || 'Society Settings').length && epfAdminGetCleanup(aud, no).row.state === 'REJECTED');

  t.refused(t.step('Refused: the Audit Cell gives the first approval of a special provision loan', function () { return epfAdminAuditDecideSpecial(aud, APP, 'APPROVE', 20000, why); }), /first approval/);
  t.check('the ordinary approval screen stays closed to the Audit Cell', /Audit Cell sign-in/.test(epfAdminApproveSpecialLoanException(aud, APP, 20000, why).message));
  t.ok(t.step('An administrator gives the first approval (₹20,000)', function () { return epfAdminApproveSpecialLoanException(t.token, APP, 20000, why); }));
  const l2 = epfAdminAuditApprovals(aud).specials.waiting;
  t.check('now it is in the Audit Cell’s list with the first approval', l2.length === 1 && l2[0].firstAmount === 20000 && l2[0].firstBy === 'DRYRUN-ADMIN' && l2[0].reason, JSON.stringify(l2));
  t.refused(t.step('Refused: more than the first approval', function () { return epfAdminAuditDecideSpecial(aud, APP, 'APPROVE', 25000, why); }), /approved up to/);
  t.refused(t.step('Refused: an administrator uses the Audit Cell’s button', function () { return epfAdminAuditDecideSpecial(token2, APP, 'APPROVE', 20000, why); }), /Audit Cell/);
  const yes = t.step('The Audit Cell approves ₹15,000', function () { return epfAdminAuditDecideSpecial(aud, APP, 'APPROVE', 15000, why); }); t.ok(yes);
  t.check('approved; both names are on record', epfReadCell_(app(), 'Special Loan Status') === 'APPROVED' && Number(epfReadCell_(app(), 'Special Loan Approved Amount')) === 15000 && epfReadCell_(app(), 'Special Loan Approved By') === 'DRYRUN-ADMIN, Audit Cell (DRYRUN-AUDITOR)', String(epfReadCell_(app(), 'Special Loan Approved By')));
  t.check('it moves to “decided recently”', epfAdminAuditApprovals(aud).specials.done.length === 1);
  special({ 'Special Loan Status': 'PENDING_ADMIN_REVIEW', 'Special Loan Approved Amount': '' });
  const dec = t.step('The Audit Cell declines', function () { return epfAdminAuditDecideSpecial(aud, APP, 'DECLINE', '', why); }); t.ok(dec);
  t.check('declined by the Audit Cell', epfReadCell_(app(), 'Special Loan Status') === 'DECLINED' && /Audit Cell/.test(epfReadCell_(app(), 'Special Loan Approved By')));

  // One person with two sign-ins is not two people.
  const own = prepare({ action: 'SET_PENALTY_START', memberId: '', date: '2027-06-01' });
  epfDrySetup_(t, function () { const table = epfReadTable_(S.USERS, true); epfSetRecordFields_(table, table.records.find(function (r) { return epfReadCell_(r, 'User ID') === 'DRYRUN-AUDITOR'; }), { 'Email ID': 'dryrun.admin@example.invalid' }); });
  t.refused(t.step('Refused: the Audit Cell sign-in has the email of the one who prepared it', function () { return epfAdminDecideCleanup(aud, own, 'APPROVE', 'Checked it'); }), /same email or mobile/);
}

function epfDryRunAuditCorrectsAll() { return epfDryRunOne_('epfDryRunAuditCorrectsAll'); }
function epfDryScAuditAll_(t) {
  const S = EPF_PORTAL_SHEETS, C = EPF_DRY_MEMBER_C_, B = EPF_DRY_MEMBER_B_, NEW = 'CS9000000077', token = 'dryrun-all-' + Date.now(), old = epfDryDate_(2026, 11, 10);
  const props = epfProps_(), pass = function (id) { return props.getProperty(epfMemberPasswordPropertyKey_(id)); };
  let aud;
  const read = function (name) { epfCacheDirty_(); return epfReadTable_(name, false).records; };
  const row = function (id) { epfCacheDirty_(); return epfGetMemberRecord_(id); };
  const item = function () { epfCacheDirty_(); return (epfAdminAuditDetails(aud).rows || []).find(function (x) { return x.key === reqId; }); };
  const lineOf = function (x, re) { return x.lines.find(function (l) { return re.test(l.field); }); };
  const fix = function (pairs, more) { const x = item(), v = {}; pairs.forEach(function (p) { v[lineOf(x, p[0]).id] = p[1]; }); return epfAdminAuditDetailsDecide(aud, x.key, Object.assign({ decision: 'REVISE', sig: x.sig, checked: true, remark: 'Made-up reason for this', values: v }, more)); };
  const nominee = function (id, name, share, owner) { epfDrySeed_(S.NOMINEES, { 'Member ID': owner || C, 'Nominee ID': id, 'Nominee Name': name, 'Gender': 'Female', 'Date of Birth': epfDryDate_(1990, 1, 1), 'Relationship': 'Sister', 'Mobile Number': '9000000092', 'Email ID': id + '@example.invalid', 'Nominee Share Percentage': share, 'Nominee Status': 'ACTIVE' }); };
  epfDrySetup_(t, function () {
    epfDryMember_(C, 'DRYRUN MEMBER C MADEUP', { 'Residential Address': 'Old made-up address', 'Date of Admission': old, 'Society Admission Date': old }); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    nominee('NOM-DRY-B', 'DRYRUN OTHER MADEUP', 100, B);
    epfDrySeed_(S.SHARE_TRANSACTIONS || 'Share Transactions', { 'Transaction ID': 'SHR-DRY-1', 'Member ID': C, 'Transaction Date': old, 'Number of Shares': 5 });
    epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': 'LA-DRY-B', 'Member ID': B, 'Surety Member ID': C, 'Application Date': old, 'Application Status': 'SANCTIONED' });
    epfCache_().put('MEMBER_SESSION_' + token, C, 900); epfPuSessionStart_(token);
    aud = epfDryAuditorToken_();
  });
  let r = t.step('The member sends a new address', function () { return epfSubmitPortalAction(token, 'MEMBER', 'member-details-update', { detailsUpdateConfirmation: 'true', residentialAddress: 'New made-up address' }); }); t.ok(r);
  const reqId = r.result.recordId;
  r = t.step('The administrator accepts it', function () { const v = epfPreviewMemberDetailsAcceptance(t.token, reqId, {}); if (!v.success) return v; return epfCompleteMemberDetailsUpdate(t.token, reqId, v.previewToken, '', true); }); t.ok(r);
  nominee('NOM-DRY-1', 'DRYRUN ONE MADEUP', 60); nominee('NOM-DRY-2', 'DRYRUN TWO MADEUP', 40);
  const keptPass = pass(C), keptNew = pass(NEW);
  try {
    let x = item();
    t.check('Member ID, email, mobile, admission date and both shares are offered', [/^Member ID$/, /^Email/, /^Mobile/, /Admission|Membership Date/, /share % – DRYRUN ONE/, /share % – DRYRUN TWO/].every(function (re) { const l = lineOf(x, re); return l && l.edit && l.base; }), JSON.stringify(x.lines));
    t.refused(t.step('Email of another member', function () { return fix([[/^Email/, epfReadCell_(row(B), 'Email ID')]]); }), /another member/);
    t.refused(t.step('Mobile number of another member', function () { return fix([[/^Mobile/, B.replace(/\D/g, '')]]); }), /another member/);
    t.refused(t.step('Mobile number with 9 digits', function () { return fix([[/^Mobile/, '900000000']]); }), /10-digit/);
    t.refused(t.step('Admission date in the future', function () { return fix([[/Admission|Membership Date/, '2099-01-01']]); }), /future/);
    t.refused(t.step('Shares that come to 90%', function () { return fix([[/share % – DRYRUN ONE/, '50']]); }), /100%/);
    props.setProperty(epfMemberPasswordPropertyKey_(C), JSON.stringify({ version: 1, algorithm: 'PBKDF2-HMAC-SHA256', iterations: EPF_MEMBER_PASSWORD_ITERATIONS_, salt: 'A'.repeat(22), verifier: 'B'.repeat(43), updatedAt: new Date().toISOString() }));
    r = t.step('Mobile, admission date and shares corrected together', function () { return fix([[/^Mobile/, '9000000088'], [/Admission|Membership Date/, '2015-04-01'], [/share % – DRYRUN ONE/, '70'], [/share % – DRYRUN TWO/, '30']]); }); t.ok(r);
    let m = row(C);
    t.check('on record, the admission date under both headings', String(epfReadCell_(m, 'Mobile Number')) === '9000000088' && ['Date of Admission', 'Society Admission Date'].every(function (f) { return epfDateInputValue_(epfReadCell_(m, f)) === '2015-04-01'; }) &&
      read(S.NOMINEES).filter(function (n) { return epfReadCell_(n, 'Member ID') === C; }).map(function (n) { return Number(epfReadCell_(n, 'Nominee Share Percentage')); }).join() === '70,30', JSON.stringify(m));
    t.check('the member is signed out, the password is kept, the member is to be told', !epfRunPortalAction(token, 'MEMBER', 'profile', {}).success && !!pass(C) && /tell the member/.test(r.result.message), r.result.message);
    r = t.step('A decided record is corrected again: the email', function () { return fix([[/^Email/, 'Right@Example.invalid']]); }); t.ok(r);
    t.check('email on record, the old password removed', epfReadCell_(row(C), 'Email ID') === 'right@example.invalid' && !pass(C));

    /* Member ID */
    t.refused(t.step('Member ID of another member', function () { return fix([[/^Member ID$/, B]]); }), /another member/);
    t.refused(t.step('Member ID written wrongly', function () { return fix([[/^Member ID$/, 'CS12']]); }), /10-digit/);
    epfDrySeed_('Journal', { 'Journal ID': 'JRN-DRY-X', 'Member ID': NEW });
    t.refused(t.step('Records of nobody already carry it', function () { return fix([[/^Member ID$/, NEW]]); }), /already carry/);
    epfSafeCall_(function () { const j = epfReadTable_('Journal', true); epfSetRecordFields_(j, j.records.find(function (y) { return epfReadCell_(y, 'Journal ID') === 'JRN-DRY-X'; }), { 'Member ID': C }); }, null);
    const span = epfMemberAccountNumbers_(C).span;
    props.setProperty(epfMemberPasswordPropertyKey_(C), 'made-up password record');
    r = t.step('A right one: asked first', function () { return fix([[/^Member ID$/, NEW]]); });
    t.check('nothing written before the second press; the records are counted', r.result.ask && /Share Transactions 1/.test(r.result.message) && !!row(C) && !row(NEW) && !epfFindSheet_(EPF_MID_SHEET_), r.result.message);
    const write = epfAuditWrite_;
    r = t.step('The register cannot be written', function () { epfAuditWrite_ = function () { throw new Error('made-up failure'); }; try { return fix([[/^Member ID$/, NEW]], { confirmed: true }); } finally { epfAuditWrite_ = write; } });
    t.check('everything is as it was', !r.result.success && !!row(C) && !row(NEW) && !!pass(C) && !epfMidCells_(NEW, NEW).length && read(EPF_MID_SHEET_)[0]['Status'] === 'TAKEN BACK', JSON.stringify(read(EPF_MID_SHEET_)));
    const tally = function (id) { return epfMidRead_([{ 'Member ID': id }])[0]['Member ID']; };
    t.check('Tally rows keep the ID while nothing is changed', tally(C) === C);
    r = t.step('Confirmed', function () { return fix([[/^Member ID$/, NEW]], { confirmed: true }); }); t.ok(r);
    m = row(NEW);
    t.check('changed in every record, also as surety on another member’s loan', !!m && !epfMidCells_(C, C).length && epfReadCell_(read('Share Transactions').find(function (y) { return y['Transaction ID'] === 'SHR-DRY-1' || epfReadCell_(y, 'Member ID') === NEW; }), 'Member ID') === NEW &&
      epfReadCell_(read(S.LOAN_APPLICATIONS).find(function (y) { return epfReadCell_(y, 'Application ID') === 'LA-DRY-B'; }), 'Surety Member ID') === NEW && !!row(B), JSON.stringify(epfMidCells_(C, C).map(function (g) { return g.name; })));
    t.check('account numbers stay, the password moves', epfMemberAccountNumbers_(NEW).span === span && !pass(C) && pass(NEW) === 'made-up password record', epfMemberAccountNumbers_(NEW).span);
    t.check('Tally rows of the old ID are read as the new one, other members are not touched', tally(C) === NEW && tally(C.replace('CS', '')) === NEW && tally(B) === B);
    const log = read(EPF_MID_SHEET_).pop(), audit = read(EPF_AUDIT_SHEET_).pop();
    t.check('recorded: who, old, new, where and why', log['Status'] === 'DONE' && log['Old ID'] === C && log['New ID'] === NEW && Number(log['Records Changed']) > 3 && !!log['Changed By'] && !!log['Reason'] && String(audit['New Allocation']).indexOf(C + ' → ' + NEW) >= 0, JSON.stringify([log, audit]));
    t.check('blue on the record, still in the list', item().flag === 'REVISED');
    epfDryMember_(C, 'DRYRUN LATER MADEUP', { 'SPAN Number': '', 'PLAN Number': '', 'FIXD Number': '', 'FLAN Number': '' }); epfCacheDirty_();
    t.check('a later member with the old ID gets other account numbers', epfMemberAccountNumbers_(C).span !== span, epfMemberAccountNumbers_(C).span);

    /* stopped part-way by Google */
    const table = epfReadTable_(EPF_MID_SHEET_, true); epfSetRecordFields_(table, table.records[table.records.length - 1], { 'Status': 'STARTED' });
    const later = epfReadTable_(S.MEMBERS, true); epfSetRecordFields_(later, later.records.find(function (y) { return epfReadCell_(y, 'Full Name') === 'DRYRUN LATER MADEUP'; }), { 'Member ID': 'CS9000000078', 'Mobile Number': '9000000078' });
    const shares = epfReadTable_('Share Transactions', true); epfSetRecordFields_(shares, shares.records.find(function (y) { return epfReadCell_(y, 'Member ID') === NEW; }), { 'Member ID': C });
    r = t.step('The list is opened after a change that was stopped', function () { epfCacheDirty_(); return epfAdminAuditDetails(aud); }); t.ok(r);
    t.check('the change is completed', !epfMidCells_(C, C).length && !epfMidWaiting_());
    r = t.step('A wrong correction is put back', function () { return fix([[/^Member ID$/, C]], { confirmed: true }); }); t.ok(r);
    t.check('the member has the first ID again, and the Tally rows with it', !!row(C) && !row(NEW) && tally(C) === C, tally(C));
  } finally {
    [[C, keptPass], [NEW, keptNew]].forEach(function (p) { const key = epfMemberPasswordPropertyKey_(p[0]); if (p[1]) props.setProperty(key, p[1]); else props.deleteProperty(key); });
    epfCache_().remove('MEMBER_SESSION_STOP_' + C); epfCache_().remove('MEMBER_SESSION_STOP_' + NEW);
  }
}

// Owner, 23-12-2026: "Eligibility details could not be loaded" and no submit.
// google.script.run gives the browser an empty answer when a Date is anywhere
// inside it, so every answer the member's screens read is checked for dates.
function epfDryRunLegacyRevisionDates() { return epfDryRunOne_('epfDryRunLegacyRevisionDates'); }
function epfDryScLegacyRevisionDates_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = EPF_DRY_MEMBER_C_, D = 'CS9000000004', S = EPF_PORTAL_SHEETS, day = epfDryDate_;
  const REVISED = 'Revised by Society administrator; awaiting member review and signature.';
  const kase = function (id, member, name, x) {
    epfDrySeed_(EPF_LEGACY_LOAN_CASES_, Object.assign({ 'Case ID': id, 'Source Type': 'LOAN_ROW', 'Source Row Number': 2, 'Member ID': member, 'Member Name': name, 'Proposed Loan Account ID': 'LA-' + id,
      'Source Balance Key': JSON.stringify([120000, 120000, 100000, 0, 0, '2026-09-30', '2026-03-05']), 'Loan Availed Date': day(2026, 3, 5), 'Outstanding As Of Date': day(2026, 9, 30),
      'Legacy Interest Through Date': day(2026, 7, 31), 'Outstanding Principal': 100000, 'Annual Interest Rate': 8, 'Case Status': 'PENDING_MEMBER_REVIEW', 'Review Remarks': '' }, x || {}));
  };
  epfDrySetup_(t, function () {
    epfLegacyLoanCaseSheet_();
    [[A, 'ALPHA'], [B, 'BETA'], [C, 'GAMMA'], [D, 'DELTA']].forEach(function (m) {
      epfDryMember_(m[0], 'DRYRUN ' + m[1] + ' MADEUP');
      epfDryBridgeRow_('Portal Voucher Import', { 'Date': day(2026, 7, 31), 'Voucher Type': 'Interest_on_advance', 'Invoice Number': 'I-' + m[0], 'Ledger Name': 'L DRYRUN ' + m[0], 'Member ID': m[0], 'Ledger Amt': 2000, 'DrCr': 'DR', _group: 'Loans & Advances (Asset)' });
    });
    // Revised once: all three dates a day early. Revised twice, then signed: two days early, no mark left.
    kase('LLR-DRYRUN-1', A, 'DRYRUN ALPHA MADEUP', { 'Loan Availed Date': day(2026, 3, 4), 'Outstanding As Of Date': day(2026, 9, 29), 'Legacy Interest Through Date': day(2026, 7, 30), 'Review Remarks': REVISED });
    kase('LLR-DRYRUN-2', B, 'DRYRUN BETA MADEUP', { 'Loan Availed Date': day(2026, 3, 3), 'Outstanding As Of Date': day(2026, 9, 30), 'Case Status': 'SIGNED_PENDING_ADMIN_REVIEW' });
    // Accepted: the loan holds the early dates; another one was corrected in the loan since.
    kase('LLR-DRYRUN-3', C, 'DRYRUN GAMMA MADEUP', { 'Outstanding As Of Date': day(2026, 9, 29), 'Case Status': 'ACCEPTED' });
    epfDryPortalLoan_(C, { 'Legacy Loan Confirmation Case ID': 'LLR-DRYRUN-3', 'Opening Balance Date': day(2026, 9, 30), 'Legacy Interest Through Date': day(2026, 7, 31) });
    kase('LLR-DRYRUN-4', D, 'DRYRUN DELTA MADEUP', { 'Outstanding As Of Date': day(2026, 9, 29), 'Case Status': 'ACCEPTED' });
    epfDryPortalLoan_(D, { 'Legacy Loan Confirmation Case ID': 'LLR-DRYRUN-4', 'Legacy Interest Through Date': day(2026, 7, 31) });
    // Revised with the right dates; revised with nothing to compare the loan date with; far from any record; could not be revised.
    kase('LLR-DRYRUN-5', A, 'DRYRUN ALPHA MADEUP', { 'Review Remarks': REVISED });
    kase('LLR-DRYRUN-6', A, 'DRYRUN ALPHA MADEUP', { 'Review Remarks': REVISED, 'Source Balance Key': '' });
    kase('LLR-DRYRUN-7', B, 'DRYRUN BETA MADEUP', { 'Loan Availed Date': day(2026, 1, 10) });
    kase('LLR-DRYRUN-8', B, 'DRYRUN BETA MADEUP', { 'Source Type': 'MEMBER_SNAPSHOT', 'Outstanding As Of Date': day(2026, 9, 29) });
  });
  const got = t.step('List of the revised dates', function () { return epfAdminLegacyRevisionDates(t.token); }); t.ok(got);
  const r = got.result, find = function (n) { return (r.rows || []).find(function (x) { return x.caseId === 'LLR-DRYRUN-' + n; }); };
  const early = function (n) { const x = find(n); return x ? x.dates.map(function (d) { return d.early || 0; }).join() : 'not listed'; };
  t.check('revised once: loan, balance and interest date one day early, with the date in the records', early(1) === '1,1,1' && find(1).revised && find(1).dates[1].saved === '29-Sep-2026' && find(1).dates[1].record === '30-Sep-2026' && find(1).dates[2].record === '31-Jul-2026', JSON.stringify(find(1)));
  t.check('it comes first, because it is marked as revised', r.rows[0].caseId === 'LLR-DRYRUN-1');
  t.check('two days early is found, without the mark', early(2) === '2,0,0' && !find(2).revised, JSON.stringify(find(2)));
  t.check('accepted: the date in the loan counts', early(3) === '0,1,0' && find(3).inLoan && find(3).loanAccountId === 'PLAN-' + C.replace(/^CS/, ''), JSON.stringify(find(3)));
  t.check('accepted and right in the loan: not listed', early(4) === 'not listed');
  t.check('right dates, a far date and a case that could not be revised are not listed', [5, 6, 7, 8].every(function (n) { return early(n) === 'not listed'; }) && r.rows.length === 3 && r.checked === 7, JSON.stringify([r.checked, r.rows.length]));
  t.check('revised and right / revised and nothing to compare with are named', r.agree.map(function (x) { return x.caseId; }).join() === 'LLR-DRYRUN-5' && r.notCompared.map(function (x) { return x.caseId; }).join() === 'LLR-DRYRUN-6', JSON.stringify([r.agree, r.notCompared]));
  t.check('one day’s interest is shown', Math.abs(find(1).dayInterest - 21.92) < 0.005, String(find(1).dayInterest));
  t.check('nothing is written, no email, and the answer reaches the browser', !got.changes.some(function (c) { return c.added.length || c.changed.length || c.removed; }) && !EPF_DRY_RUN_.emails.length && !epfDryDatesIn_(r, '').length);
  t.check('administrators only', epfAdminLegacyRevisionDates('DRYRUN-NOT-SIGNED-IN').success === false);
}
function epfDryRunAppFeedback() { return epfDryRunOne_('epfDryRunAppFeedback'); }
function epfDryScAppFeedback_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, token = 'DRYRUN-FB-A', tokenB = 'DRYRUN-FB-B';
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    [[token, A], [tokenB, B]].forEach(function (x) { epfCache_().put('MEMBER_SESSION_' + x[0], x[1], 900); epfCache_().remove('MEMBER_SESSION_STOP_' + x[1]); epfPuSessionStart_(x[0]); EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + x[0]); });
  });
  const read = function () { epfCacheDirty_(); return epfAdminAppFeedback(t.token); };
  const empty = read();
  t.check('the page opens before any feedback was given, and makes no sheet', empty.success === true && empty.total === 0 && !empty.rows.length && !epfFindSheet_(EPF_FB_SHEET_), JSON.stringify(empty));
  t.refused(t.step('Refused: nothing was pressed', function () { return epfMemberAppFeedback(token, { difficult: [], liked: [], suggestion: ' ' }); }), /leave without answering/);
  t.refused(t.step('Refused: an answer that is not on the list', function () { return epfMemberAppFeedback(token, { difficult: ['constructor'] }); }), /answers shown/);
  t.refused(t.step('Refused: nobody was signed in', function () { return epfMemberAppFeedback('DRYRUN-NOT-SIGNED-IN', { liked: ['EASY'] }); }), /log in again/);
  t.ok(t.step('A member presses one answer to each question', function () { return epfMemberAppFeedback(token, { difficult: ['FIND'], liked: ['PAY'] }); }));
  t.ok(t.step('Another presses three and writes a suggestion', function () { return epfMemberAppFeedback(tokenB, { difficult: ['FIND', 'LOGIN', 'LOGIN'], liked: ['EASY'], suggestion: '=made-up words' }); }));
  const r = read(), of = function (list, text) { return (list.find(function (x) { return x.text === text; }) || {}).all; };
  t.check('the counts are right, the most difficult first', r.success === true && r.total === 2 && r.recent === 2 && r.difficult[0].text === 'Finding an option' && r.difficult[0].all === 2 && of(r.difficult, 'Logging in') === 1 && of(r.liked, 'Easy to use') === 1, JSON.stringify(r));
  t.check('the answer reaches the browser with name, suggestion and the red flag', !epfDryDatesIn_(r, '').length && r.rows[0].memberId === B && r.rows[0].name === 'DRYRUN BETA MADEUP' && r.rows[0].suggestion === '=made-up words' && r.rows[0].flag === 'PROVISIONAL', JSON.stringify(r.rows));
  t.check('the sheet keeps the suggestion as text, not as a formula', epfReadTable_(EPF_FB_SHEET_, true).records.some(function (x) { return epfReadCell_(x, 'Suggestion') === "'=made-up words"; }));
  t.ok(t.step('The administrator marks one as reviewed', function () { return epfAdminAppFeedbackReviewed(t.token, [r.rows[0].id]); }));
  const after = read();
  t.check('only that one is yellow', after.open === 1 && after.rows[0].flag === 'ADMIN1' && after.rows[1].flag === 'PROVISIONAL', JSON.stringify(after.rows));
  t.check('administrators only', epfAdminAppFeedback(token).success === false && epfAdminAppFeedbackReviewed(token, [r.rows[1].id]).success === false);
  for (let i = 0; i < 6; i++) epfMemberAppFeedback(token, { liked: ['EASY'] });
  t.check('at most five in a day from one member', read().rows.filter(function (x) { return x.memberId === A; }).length === 5);
  t.check('no email is sent', !EPF_DRY_RUN_.emails.length);
}
function epfDryRunMemberEnquiry() { return epfDryRunOne_('epfDryRunMemberEnquiry'); }
function epfDryRunLoanTracking() { return epfDryRunOne_('epfDryRunLoanTracking'); }
function epfDryRunLoanApplicationForm() { return epfDryRunOne_('epfDryRunLoanApplicationForm'); }
function epfDryDatesIn_(value, path) {
  if (Object.prototype.toString.call(value) === '[object Date]') return [path || 'answer'];
  if (!value || typeof value !== 'object') return [];
  return Object.keys(value).reduce(function (all, k) { return all.concat(epfDryDatesIn_(value[k], (path ? path + '.' : '') + k)); }, []);
}
function epfDryScMemberEnquiry_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, REQ = EPF_PORTAL_SHEETS.MEMBER_REQUESTS, NOM = EPF_PORTAL_SHEETS.NOMINEES, token = 'DRYRUN-ENQ-A', tokenB = 'DRYRUN-ENQ-B';
  const nominee = function (name, share) { epfDrySeed_(NOM, { 'Member ID': A, 'Nominee ID': 'NOM-' + name.replace(/ /g, '-'), 'Nominee Name': name, 'Relationship': 'Child', 'Nominee Status': 'Active', 'Nominee Share Percentage': share }); epfCacheDirty_(); };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    nominee('DRYRUN FIRST MADEUP', 60);
    epfDrySeed_(REQ, { 'Request ID': 'MR-DRYRUN-0', 'Member ID': 'CS9000000009', 'Request Type': 'ENQUIRY', 'Request Date': new Date(), 'Request Details': '{}', 'Eligibility Status': 'DECIDED', 'Request Status': 'ANSWERED', 'Decision Date': new Date(), 'Decision By': 'DRYRUN', 'Remarks': 'Made-up' });
    [[token, A], [tokenB, B]].forEach(function (x) { epfCache_().put('MEMBER_SESSION_' + x[0], x[1], 900); epfCache_().remove('MEMBER_SESSION_STOP_' + x[1]); epfPuSessionStart_(x[0]); EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + x[0]); });
  });
  const list = function (tk) { epfCacheDirty_(); const r = epfMemberEnquiries(tk); t.check('the member’s list reaches the browser', r.success === true && !epfDryDatesIn_(r, '').length, JSON.stringify(r)); return r.rows || []; };
  const state = function (name) { epfCacheDirty_(); const r = epfReadTable_(NOM, true).records.find(function (x) { return epfReadCell_(x, 'Nominee Name') === name; }); return [epfReadCell_(r, 'Nominee Status'), Number(epfReadCell_(r, 'Nominee Share Percentage'))].join(' '); };
  t.refused(t.step('Refused: message too short', function () { return epfMemberSendEnquiry(token, { subject: 'Loan', message: 'short' }); }), /at least 10/);
  const sent = t.step('Member writes to the Society', function () { return epfMemberSendEnquiry(token, { subject: 'Loan', message: 'Made-up question about my loan' }); });
  t.ok(sent); const id = String(sent.result && sent.result.recordId || '');
  t.refused(t.step('Refused: the same message again', function () { return epfMemberSendEnquiry(token, { subject: 'Loan', message: 'Made-up question about my loan' }); }), /already with the Society/);
  t.check('the member sees it with the red flag', list(token).some(function (x) { return x.id === id && x.open && x.flag === 'PROVISIONAL'; }));
  t.check('another member does not see it', !list(tokenB).length);
  t.refused(t.step('Refused: a reply without words', function () { return epfAdminAnswerMemberRequest(t.token, id, 'ANSWER', '', null); }), /Write the reply/);
  t.refused(t.step('Refused: a member cannot answer', function () { return epfAdminAnswerMemberRequest(token, id, 'ANSWER', 'Made-up reply', null); }), /./);
  const from = EPF_DRY_RUN_.emails.length;
  t.ok(t.step('The office replies', function () { return epfAdminAnswerMemberRequest(t.token, id, 'ANSWER', 'Made-up reply', null); }));
  t.check('the member gets one email with the reply', EPF_DRY_RUN_.emails.length === from + 1 && /Made-up reply/.test(EPF_DRY_RUN_.emails[from].body));
  t.check('…and reads it in the portal', list(token).some(function (x) { return x.id === id && !x.open && x.reply === 'Made-up reply' && x.status === 'Answered'; }));
  t.refused(t.step('Refused: answered twice', function () { return epfAdminAnswerMemberRequest(t.token, id, 'ANSWER', 'Made-up reply', null); }), /already answered/);

  const ask = function () { return t.step('Member asks to withdraw a nominee', function () { return epfSubmitPortalAction(token, 'MEMBER', 'nominee-withdrawal', { nomineeName: 'dryrun first madeup', details: 'Made-up reason' }); }); };
  const one = ask(); t.ok(one); const wid = String(one.result && one.result.recordId || '');
  const seen = epfAdminMemberRequest(t.token, wid);
  t.check('the office sees the nominee already chosen', seen.success && seen.nominees.length === 1 && seen.chosen === seen.nominees[0].row, JSON.stringify(seen));
  t.refused(t.step('Refused: the only nominee', function () { return epfAdminAnswerMemberRequest(t.token, wid, 'ACCEPT', '', seen.nominees[0]); }), /only nominee/);
  epfDrySetup_(t, function () { nominee('DRYRUN SECOND MADEUP', 40); });
  t.refused(t.step('Refused: not accepted without a reason', function () { return epfAdminAnswerMemberRequest(t.token, wid, 'REJECT', '', null); }), /reason/);
  t.ok(t.step('Accepted once another nominee is there', function () { return epfAdminAnswerMemberRequest(t.token, wid, 'ACCEPT', '', seen.nominees[0]); }));
  t.check('the nominee is inactive, not deleted; the other has 100 %', state('DRYRUN FIRST MADEUP') === 'INACTIVE 60' && state('DRYRUN SECOND MADEUP') === 'Active 100', state('DRYRUN FIRST MADEUP') + ' / ' + state('DRYRUN SECOND MADEUP'));
  t.check('the member sees “Accepted” with the yellow flag', list(token).some(function (x) { return x.id === wid && x.status === 'Accepted' && x.flag === 'ADMIN1'; }));
}

function epfDryScLoanTracking_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = EPF_DRY_MEMBER_C_, APPS = EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, CONS = APP_CONFIG.SHEETS.LOAN_CONSENTS, ID = 'LA-DRYRUN-TRACK-1';
  const token = 'DRYRUN-TRACK-A', tokenB = 'DRYRUN-TRACK-B', cell = epfReadCell_;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP');
    epfDrySeed_(APP_CONFIG.SHEETS.NOMINEES, { 'Member ID': A, 'Nominee ID': 'NOM-DRYRUN-T', 'Nominee Name': 'DRYRUN NOMINEE MADEUP', 'Relationship': 'Spouse', 'Date of Birth': epfDryDate_(1990, 1, 1), 'Mobile Number': '9000000091', 'Email ID': 'nominee@example.invalid', 'Nominee Status': 'Active' });
    epfDrySeed_(CONS, { 'Consent ID': 'CON-DRYRUN-0', 'Application ID': 'LA-DRYRUN-0', 'Applicant Member ID': C, 'Consent Type': 'MEMBER' });
    epfDrySeed_(APPS, { 'Application ID': ID, 'Member ID': A, 'Loan Type': 'Salaried Secured Loan', 'Loan Purpose': 'Housing needs – Flat purchase', 'Application Date': epfDryDate_(2026, 12, 1), 'Requested Loan Amount': 100000, 'Application Status': 'PENDING_CONSENT', 'Surety Member ID': C, 'Salary Month at Application': epfDryDate_(2026, 11, 1), 'Review Notes': 'Made-up office note' });
    [[token, A], [tokenB, B]].forEach(function (x) { epfCache_().put('MEMBER_SESSION_' + x[0], x[1], 900); epfCache_().remove('MEMBER_SESSION_STOP_' + x[1]); epfPuSessionStart_(x[0]); EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + x[0]); });
  });
  const track = function (label) {
    epfCacheDirty_();
    const r = getMyLoanApplications(token), dates = epfDryDatesIn_(r, '');
    t.check('Track Loan Application, ' + label + ': reaches the browser', !!(r && r.success) && !dates.length, r && r.success ? 'dates in ' + dates.slice(0, 4).join(', ') : JSON.stringify(r));
    return (r.applications || []).find(function (a) { return a['Application ID'] === ID; }) || {};
  };
  const setApp = function (values) { epfDrySetup_(t, function () { epfCacheDirty_(); const table = epfEnsureColumns_(APPS, Object.keys(values)); epfSetRecordFields_(table, table.records.find(function (r) { return cell(r, 'Application ID') === ID; }), values); }); };
  const older = function (minutes) { epfDrySetup_(t, function () { epfCacheDirty_(); const table = epfReadTable_(CONS, true); table.records.forEach(function (r) { epfSetRecordFields_(table, r, { 'OTP Sent At': new Date(Date.now() - minutes * 60000), 'OTP Expiry At': new Date(Date.now() - (minutes - 10) * 60000) }); }); }); };
  const codes = function (from) { const out = {}; EPF_DRY_RUN_.emails.slice(from).forEach(function (m) { const c = /Your OTP is: (\d{6})/.exec(m.body || ''); if (c) out[m.to] = c[1]; }); return out; };
  const resend = function (label, who) { epfCacheDirty_(); const from = EPF_DRY_RUN_.emails.length, step = t.step(label, function () { return epfMemberResendLoanConsentCodes(who || token, ID); }); step.codes = codes(from); return step; };

  const one = track('waiting for the codes');
  t.check('the stage, the salary month as text, no office note', one['Application Status'] === 'PENDING_CONSENT' && one['Salary Month at Application'] === '2026-11' && !('Review Notes' in one), JSON.stringify([one['Application Status'], one['Salary Month at Application']]));
  const first = resend('Codes that were never sent are sent');
  t.ok(first); t.check('one code to the nominee, one to the surety', Object.keys(first.codes).length === 2 && !!first.codes['nominee@example.invalid'], JSON.stringify(Object.keys(first.codes)));
  t.refused(resend('Refused: again within a minute'), /less than a minute/);
  t.refused(resend('Refused: another member', tokenB), /not found for your member account/);
  older(20);
  const old = t.step('An old code is used', function () { epfCacheDirty_(); return verifyLoanConsentOtp(token, ID, 'NOMINEE', first.codes['nominee@example.invalid']); });
  t.check('it is refused as expired', !!old.result && !old.result.success && /expired/.test(old.result.message), JSON.stringify(old.result));
  const second = resend('New codes after the old ones are over');
  t.ok(second); t.check('both get a new code', Object.keys(second.codes).length === 2);
  t.ok(t.step('Nominee code accepted', function () { epfCacheDirty_(); return verifyLoanConsentOtp(token, ID, 'NOMINEE', second.codes['nominee@example.invalid']); }));
  older(20);
  const third = resend('New code only for the surety');
  const suretyMail = Object.keys(third.codes)[0];
  t.ok(third); t.check('the nominee is not asked again', Object.keys(third.codes).length === 1 && suretyMail !== 'nominee@example.invalid' && third.result.nomineeConsent === true && third.result.suretyConsent === false, JSON.stringify(third.result));
  t.ok(t.step('Surety code accepted', function () { epfCacheDirty_(); return verifyLoanConsentOtp(token, ID, 'SURETY', third.codes[suretyMail]); }));
  epfCacheDirty_(); const both = checkLoanConsentCompletion(token, ID);
  t.check('both codes are verified', both.nomineeConsent && both.suretyConsent, JSON.stringify(both));
  older(20);
  const none = resend('Nothing more to send'); t.ok(none); t.check('no email goes out', !Object.keys(none.codes).length && /already verified/.test(none.result.message));

  setApp({ 'Application Status': 'Incomplete Details', 'Incomplete Details': 'Made-up: salary slip' });
  t.check('an incomplete application is shown with what is missing', track('incomplete')['Application Status'] === 'INCOMPLETE_DETAILS');
  t.refused(resend('Refused: the application no longer waits for codes'), /no longer waits/);
  const paid = epfDryDate_(2026, 12, 23);
  setApp({ 'Application Status': 'DISBURSED', 'Disbursement Date': paid, 'EMI Schedule PDF URL': 'https://drive.google.com/made-up' });
  epfDrySetup_(t, function () { epfSanctionSaveChecklist_(ID, { agreement: true, ecs: true }); });
  const done = track('paid out');
  t.check('the paid-out loan stays with its papers and the last date', done['Application Status'] === 'DISBURSED' && /ECS/.test(done['Post-Disbursement Required Documents']) && done['Post-Disbursement Deadline'] === '22-Jan-2027' && done['Disbursement Date'] === '23-Dec-2026', JSON.stringify([done['Post-Disbursement Required Documents'], done['Post-Disbursement Deadline'], done['Disbursement Date']]));
}

function epfDryScLoanForm_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = EPF_DRY_MEMBER_C_, token = 'DRYRUN-LOAN-FORM', tokenB = 'DRYRUN-LOAN-FORM-B';
  epfDrySetup_(t, function () {
    const more = { 'Date of Joining EPFO': epfDryDate_(2010, 4, 1), 'Society Admission Date': epfDryDate_(2015, 4, 1), 'Date of Birth': epfDryDate_(1988, 5, 10), 'Date of Retirement': epfDryDate_(2048, 5, 31), 'Opening Share Balance': 1000, 'Basic Salary': '' };
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', more); epfDryMember_(B, 'DRYRUN BETA MADEUP', more); epfDryMember_(C, 'DRYRUN GAMMA MADEUP', more);
    [A, B].forEach(function (id, i) {
      epfDrySeed_(APP_CONFIG.SHEETS.NOMINEES, { 'Member ID': id, 'Nominee ID': 'NOM-DRYRUN-' + i, 'Nominee Name': 'DRYRUN NOMINEE ' + i + ' MADEUP', 'Relationship': 'Spouse', 'Date of Birth': epfDryDate_(1990, 1, 1), 'Mobile Number': '900000009' + i, 'Email ID': 'nominee' + i + '@example.invalid', 'Nominee Status': 'Active', 'Nominee Share Percentage': 100 });
    });
    epfDryPortalLoan_(B, { 'Loan Type': 'Salaried Secured Loan' });
    epfCache_().put('MEMBER_SESSION_' + token, A, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + A); epfPuSessionStart_(token);
    epfCache_().put('MEMBER_SESSION_' + tokenB, B, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + B); epfPuSessionStart_(tokenB);
  });
  const reaches = function (label, r) {
    const dates = epfDryDatesIn_(r, '');
    return t.check(label + ' reaches the browser', !!(r && r.success) && !dates.length, r && r.success ? 'dates in ' + dates.slice(0, 4).join(', ') : JSON.stringify(r));
  };
  [['a member without a loan', token], ['a member with a PLAN loan', tokenB]].forEach(function (x) {
    const r = epfGetLoanEligibilityPreview(x[1], '8', '1', 'Salaried Secured Loan');
    reaches('Eligibility of ' + x[0], r);
    t.check('…with the opening share date as text', !!(r.eligibility && r.eligibility.openingSharesAsOfDate === '2026-09-30'), JSON.stringify(r.eligibility && r.eligibility.openingSharesAsOfDate));
    reaches('Application form data of ' + x[0], getLoanApplicationForm(x[1]));
    reaches('Amount check of ' + x[0], epfGetLoanPolicyPreview(x[1], { loanType: 'Salaried Secured Loan', loanAmount: '200000', payMatrixLevel: '8', payMatrixCell: '1', repaymentChoice: 'Term (months)', loanPeriod: '48' }));
    reaches('Member and nominee data of ' + x[0], epfGetMemberApprovedDetails(x[1]));
  });
  reaches('Surety details', getLoanSuretyDisplay(token, C));
  // The other read screens of the member portal that need only the sign-in.
  ['epfGetMyPortfolio', 'epfGetMyPendingPortalActions', 'epfGetMemberLoanHub', 'getMyLoanApplications', 'getMyLoans', 'getMyNominee', 'getMyProfile', 'getMyShares', 'getMyAccountSnapshot', 'epfGetMyAccountChanges', 'epfGetMemberPayScreen', 'epfGetMyPayTransactions', 'epfSmartPaymentRecent'].forEach(function (name) {
    let r; try { r = globalThis[name](tokenB); } catch (error) { r = null; t.fail(name + ' stopped: ' + epfDryErr_(error)); return; }
    t.check(name + ': no dates inside the answer', !epfDryDatesIn_(r, '').length, epfDryDatesIn_(r, '').slice(0, 4).join(', '));
  });
  const sent = t.step('Submit the application', function () {
    return createLoanApplicationForConsent(token, { loanType: 'Salaried Secured Loan', loanPurpose: 'Repayment of Bank Loan', loanAmount: '200000', repaymentChoice: 'Term (months)', loanPeriod: '48', payMatrixLevel: '8', payMatrixCell: '1', salaryMonth: epfPreviousMonthKey_(epfDryIso_(new Date()).slice(0, 7)), caseOrMisappropriation: 'No', otherBankLoans: 'No', suretyMemberId: C, loanDeclaration: 'true' });
  });
  t.ok(sent);
  t.check('one application is recorded and an application number comes back', t.added(sent, EPF_PORTAL_SHEETS.LOAN_APPLICATIONS).length === 1 && /^LA-/.test(String(sent.result && sent.result.applicationId || '')), JSON.stringify(sent.result));
  t.check('the answer to Submit reaches the browser', !epfDryDatesIn_(sent.result, '').length, epfDryDatesIn_(sent.result, '').join(', '));
  // Special provision: ask for more than the maximum; the share limit still holds at approval (owner, 23-12-2026).
  const ask = { loanType: 'Salaried Secured Loan', payMatrixLevel: '8', payMatrixCell: '1', repaymentChoice: 'Term (months)', loanPeriod: '60' };
  const quoteFor = function (amount, special) { return epfGetLoanPolicyPreview(tokenB, Object.assign({}, ask, { loanAmount: String(amount), specialLoanRequest: special ? 'true' : '', specialLoanJustification: special ? 'Made-up medical emergency reason' : '' })); };
  const plain = quoteFor(1000, false), be = plain.eligibility || {}, rebondB = be.loanRequestType === 'Rebond / Refinance';
  const shareRoomB = Math.floor((be.shareLimit - (rebondB ? be.existingRegularOutstanding - be.existingSameTypePrincipal : be.existingRegularOutstanding)));
  const wanted = Math.floor(shareRoomB / 1000) * 1000 + 100000, over = quoteFor(wanted, true);
  t.check('a special request above the share limit is accepted for the Society to decide', !!over.quote && !over.quote.errors.length && over.quote.reviewReasons.some(function (x) { return /shares support up to/.test(x); }), JSON.stringify(over.quote || over));
  t.check('…but not above ₹15,00,000 in total', quoteFor(1600000, true).quote.errors.length > 0);
  const asked = t.step('Submit with a request for special provision', function () {
    return createLoanApplicationForConsent(tokenB, Object.assign({}, ask, { loanPurpose: 'Medical emergency', loanAmount: String(wanted), specialLoanRequest: 'true', specialLoanJustification: 'Made-up medical emergency reason', salaryMonth: epfPreviousMonthKey_(epfDryIso_(new Date()).slice(0, 7)), caseOrMisappropriation: 'No', otherBankLoans: 'No', suretyMemberId: C, loanDeclaration: 'true' }));
  });
  t.ok(asked);
  const askedId = String(asked.result && asked.result.applicationId || '');
  const askedRow = function () { return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === askedId; }) || {}; };
  t.check('the request waits for the administrator with its reason and amount', epfReadCell_(askedRow(), 'Special Loan Status') === 'PENDING_ADMIN_REVIEW' && Number(epfReadCell_(askedRow(), 'Special Loan Requested Amount')) === wanted, JSON.stringify([epfReadCell_(askedRow(), 'Special Loan Status'), epfReadCell_(askedRow(), 'Special Loan Requested Amount')]));
  epfDrySetup_(t, function () { const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true); epfSetRecordFields_(table, table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === askedId; }), { 'Application Status': 'PENDING_SOCIETY_SCRUTINY' }); });
  const tooMuch = epfAdminApproveSpecialLoanException(t.token, askedId, wanted, 'Made-up reason for the approval');
  t.check('approval above what the shares support is refused', !tooMuch.success && /shares support up to/.test(tooMuch.message), JSON.stringify(tooMuch));
  const within = epfAdminApproveSpecialLoanException(t.token, askedId, shareRoomB, 'Made-up reason for the approval');
  t.check('the first approval does not approve the request yet', within.success === true && /different administrator/.test(within.message) && epfReadCell_(askedRow(), 'Special Loan Status') === 'PENDING_ADMIN_REVIEW' && !Number(epfReadCell_(askedRow(), 'Special Loan Approved Amount')), JSON.stringify(within));
  const same = epfAdminApproveSpecialLoanException(t.token, askedId, shareRoomB, 'Made-up reason for the approval');
  t.check('the same administrator cannot give the second approval', !same.success && /different administrator/.test(same.message), JSON.stringify(same));
  let token2; epfDrySetup_(t, function () { token2 = epfDryAdminToken_('DRYRUN-ADMIN-2'); });
  const lowered = shareRoomB - 1000;
  const second = epfAdminApproveSpecialLoanException(token2, askedId, lowered, 'Made-up second reason');
  t.check('a second administrator approves the same amount or less', second.success === true && epfReadCell_(askedRow(), 'Special Loan Status') === 'APPROVED' && Number(epfReadCell_(askedRow(), 'Special Loan Approved Amount')) === lowered && /, /.test(epfReadCell_(askedRow(), 'Special Loan Approved By')), JSON.stringify(second));
  const setRequest = function (values) { epfDrySetup_(t, function () { const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true); epfSetRecordFields_(table, table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === askedId; }), values); }); };
  setRequest({ 'Special Loan Status': 'PENDING_ADMIN_REVIEW', 'Special Loan Approved Amount': '', 'Special First Approved Amount': 1000 });
  const more = epfAdminApproveSpecialLoanException(token2, askedId, 2000, 'Made-up second reason');
  t.check('the second approval cannot be above the first', !more.success && /approved up to/.test(more.message), JSON.stringify(more));
  setRequest({ 'Special Approvals Needed': '', 'Special First Approved By': '', 'Special First Approved Amount': '' });
  const older = epfAdminApproveSpecialLoanException(t.token, askedId, 1000, 'Made-up reason for the approval');
  t.check('a request made before this rule still needs one approval', older.success === true && epfReadCell_(askedRow(), 'Special Loan Status') === 'APPROVED', JSON.stringify(older));
}

/* ---------- Tally receipt divided wrongly between shares and loan ---------- */
function epfDryRunTallySplit() { return epfDryRunOne_('epfDryRunTallySplit'); }
function epfDryScTallySplit_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, S = EPF_PORTAL_SHEETS, near = function (a, b) { return Math.abs(Number(a) - Number(b)) < 0.011; };
  let token2, plan, share0;
  const receipt = function (no, m, d, id, name, share, loan) {
    [['S ' + name, 'Members Share Capital', share], ['L ' + name, 'Loans & Advances (Asset)', loan]].forEach(function (x) {
      if (x[2]) epfDryBridgeRow_('Portal Voucher Import', { 'Date': epfDryDate_(2026, m, d), 'Voucher Type': 'Receipt', 'Invoice Number': no, 'Ledger Name': x[0], _group: x[1], 'Member ID': id, 'Ledger Amt': x[2], 'DrCr': 'CR' });
    });
  };
  epfDrySetup_(t, function () {
    token2 = epfDryAdminToken_('DRYRUN-ADMIN-2');
    share0 = epfShShares_();
    // Share account ₹10,550 at 30-09-2026; Members has 106 whole shares, as the balance was rounded.
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', { 'Opening Share Balance': 106 }); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    epfDryBridgeRow_('Portal Opening Import', { 'Ledger Name': 'S DRYRUN ALPHA', _group: 'Members Share Capital', 'Member ID': A, 'Opening Dr': 0, 'Opening Cr': 10000 });
    epfDryBridgeRow_('Portal Opening Import', { 'Ledger Name': 'L DRYRUN ALPHA', _group: 'Loans & Advances (Asset)', 'Member ID': A, 'Opening Dr': 115500, 'Opening Cr': 0 });
    receipt('DRYS1', 8, 31, A, 'DRYRUN ALPHA', 275, 7750); receipt('DRYS2', 9, 25, A, 'DRYRUN ALPHA', 275, 7750);
    receipt('DRYS3', 9, 26, B, 'DRYRUN BETA', 500, 3000); receipt('DRYS4', 9, 27, B, 'DRYRUN BETA', 275, 3000);
    plan = epfDryPortalLoan_(A, { 'Outstanding Principal': 97000, 'Outstanding As Of Date': epfDryDate_(2026, 10, 31) });
    epfDrySeed_(S.LOAN_TRANSACTIONS, { 'Transaction ID': 'LTX-DRY-S1', 'Loan Account ID': plan, 'Member ID': A, 'Transaction Date': epfDryDate_(2026, 10, 31), 'Transaction Type': 'EMI Payment', 'Principal Amount': 3000, 'Interest Amount': 0, 'Penalty Amount': 0, 'Total Amount': 3000, 'New Outstanding Principal': 97000, 'Verification Status': 'VERIFIED' });
    epfDrySeed_(S.LOAN_ACCOUNT_LEDGER, { 'Ledger Entry ID': 'LTX-DRY-S1', 'Loan Account ID': plan, 'Member ID': A, 'Entry Type': 'REPAYMENT', 'Transaction Date': epfDryDate_(2026, 10, 31), 'Principal Repaid': 3000, 'Interest Paid': 0, 'Verification Status': 'VERIFIED' });
  });
  const legacy0 = epfPnbLegacyInterest_(epfLpTargetLoan_(A).row).amount;
  const list = t.step('List the receipts with a part share', function () { return epfAdminTallySplitList(t.token, ''); }); t.ok(list);
  const rows = list.result.rows || [], mine = rows.filter(function (x) { return x.memberId === A; });
  t.check('the two receipts of ALPHA and one of BETA are listed, the ₹500 one is not', mine.length === 2 && rows.filter(function (x) { return x.memberId === B; }).length === 1, JSON.stringify(rows));
  t.check('suggested: ₹500 shares, ₹25 fee, ₹7,500 loan', mine.every(function (x) { return x.suggest.share === 500 && x.suggest.fee === 25 && x.suggest.loan === 7500; }), JSON.stringify(mine));
  t.check('a member’s own list shows every receipt', epfAdminTallySplitList(t.token, B).rows.length === 2);
  const input = { action: 'TALLY_SPLIT', memberId: A, target: 'Receipt DRYS1, Receipt DRYS2', reason: 'Made-up reason for the correction', receipts: mine.map(function (x) { return Object.assign({ key: x.key }, x.suggest); }) };
  const wrong = function (v) { return Object.assign({}, input, { receipts: [Object.assign({}, input.receipts[0], v)] }); };
  t.refused(t.step('Refused: does not add up to the receipt', function () { return epfAdminTallySplitPreview(t.token, wrong({ loan: 7000 })); }), /add up/);
  t.refused(t.step('Refused: part of a share', function () { return epfAdminTallySplitPreview(t.token, wrong({ share: 525, fee: 0 })); }), /multiple of ₹100/);
  t.refused(t.step('Refused: receipt of another member', function () { return epfAdminTallySplitPreview(t.token, Object.assign({}, input, { memberId: B })); }), /not in the Tally records/);
  const interest = epfCbRound_(250 * 0.08 * 61 / 365 + 250 * 0.08 * 36 / 365);
  const pv = t.step('Show the effect', function () { return epfAdminTallySplitPreview(t.token, input); }); t.ok(pv);
  t.check('interest to 31-10-2026 is shown (₹' + interest + ') and not charged', near(pv.result.interest, interest) && !pv.result.charge, JSON.stringify(pv.result));
  t.check('looking changes nothing', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const pre = t.step('Prepare', function () { return epfAdminPrepareCleanup(t.token, input); }); t.ok(pre);
  t.check('nothing is posted yet', !t.added(pre, S.JOURNAL).length && !t.changed(pre, S.LOANS).length);
  t.check('both receipts show the waiting request', epfAdminTallySplitList(token2, '').rows.filter(function (x) { return x.waiting && x.waiting.id === pre.result.requestId; }).length === 2);
  const one = t.step('Refused: one of the two receipts prepared again', function () { return epfAdminPrepareCleanup(token2, Object.assign({}, input, { target: 'Receipt DRYS1', receipts: [input.receipts[0]] })); });
  t.refused(one, /already prepared/); t.check('the answer opens the waiting request', one.result.requestId === pre.result.requestId);
  t.refused(t.step('Refused: approved by the same administrator', function () { return epfAdminDecideCleanup(t.token, pre.result.requestId, 'APPROVE', 'Checked it'); }), /different administrator/i);
  const go = t.step('A second administrator approves', function () { return epfAdminDecideCleanup(token2, pre.result.requestId, 'APPROVE', 'Checked it'); }); t.ok(go);
  const j = t.journal(go); t.balanced(go);
  t.check('Journal: loan ₹500 Dr, shares ₹450 Cr, share fee ₹50 Cr; no bank or cash', near((j['Loans Receivable'] || {}).dr, 500) && near((j['Share Capital'] || {}).cr, 450) && near((j['Share Fee Income'] || {}).cr, 50) && Object.keys(j).length === 3, JSON.stringify(j));
  t.check('no email to the member', !(EPF_DRY_RUN_.emails || []).length);
  t.check('shares 106 → 110', epfShareBalance_(A).shares === 110, JSON.stringify(epfShareBalance_(A)));
  const loan = epfLpTargetLoan_(A).row, cell = function (r, f) { return Number(epfReadCell_(r, f)); };
  t.check('loan: principal ₹97,500, opening ₹1,00,500, interest not changed', near(cell(loan, 'Outstanding Principal'), 97500) && near(cell(loan, 'Opening Principal'), 100500) && near(cell(loan, 'Outstanding Interest'), 0));
  const tx = epfReadTable_(S.LOAN_TRANSACTIONS, false).records;
  t.check('the later payment keeps its place, its balance is ₹97,500, and no loan transaction is added', tx.length === 1 && near(cell(tx[0], 'New Outstanding Principal'), 97500));
  t.check('legacy interest stays on Tally’s own balance', near(epfPnbLegacyInterest_(loan).amount, legacy0));
  const pf = epfMemberPortfolio_(A, '', '', true), reg = epfAdminGetAllMemberAccounts(t.token, '').rows.find(function (r) { return r.id === A; });
  t.check('Member Portfolio: shares ₹11,000; loan ledger and loan record agree', near(pf.share.closing, 11000) && near(pf.loan.closing, 97500) && near(reg.share, 11000) && near(reg.loan, 97500) && !reg.loanDiff, JSON.stringify([pf.share.closing, pf.loan.closing, reg]));
  const card = t.step('Wealth Card: shares', function () { return epfAdminSocietyHealth(t.token, 'SHARE_ENTRIES'); }).result, month = function (k) { return card.months.find(function (m) { return m.key === k; }) || {}; }, month0 = function (k) { return share0.months.find(function (m) { return m.key === k; }) || {}; };
  t.check('August shows ₹500 whole shares for ALPHA and nothing to check; October nothing', near(month('2026-08').added - month0('2026-08').added, 500) && near(month('2026-08').other, month0('2026-08').other) && near(month('2026-10').added, month0('2026-10').added), JSON.stringify(card.months));
  t.check('only BETA’s ₹275 is still “not share value”', card.entries.filter(function (e) { return e.other && (e.id === A || e.id === B); }).length === 1 && near(card.other - share0.other, 275), JSON.stringify(card.entries));
  const xml = epfTallyExportBuild_('2026-10-01', '2026-10-01', {});
  t.check('Tally Download: one Journal voucher of ₹500 on 01-10-2026', xml.vouchers.length === 1 && xml.vouchers[0].type === 'Journal' && near(xml.vouchers[0].lines.reduce(function (s, l) { return s + l.dr; }, 0), 500), JSON.stringify(xml.vouchers));
  t.check('the receipts are not offered again', epfAdminTallySplitList(t.token, '').rows.filter(function (x) { return x.memberId === A && x.suggest; }).length === 0);
  t.refused(t.step('Refused: the same correction once more', function () { return epfAdminPrepareCleanup(t.token, input); }), /already stands like this/);
  // Put one receipt back as in Tally, this time with the interest box ticked.
  const back = t.step('Put one receipt back, interest ticked', function () {
    const p = epfAdminPrepareCleanup(t.token, { action: 'TALLY_SPLIT', memberId: A, target: 'Receipt DRYS1', charge: true, reason: 'Made-up reason to put it back', receipts: [{ key: mine[0].key, share: 275, fee: 0, loan: 7750 }] });
    return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p;
  });
  t.refused(back, /less than the interest/, 'interest cannot be taken off when none is due');
  const back2 = t.step('…without the interest', function () {
    const p = epfAdminPrepareCleanup(t.token, { action: 'TALLY_SPLIT', memberId: A, target: 'Receipt DRYS1', reason: 'Made-up reason to put it back', receipts: [{ key: mine[0].key, share: 275, fee: 0, loan: 7750 }] });
    return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p;
  });
  t.ok(back2); t.balanced(back2);
  t.check('only the new difference is posted: shares ₹10,775, loan ₹97,250', near(epfMemberPortfolio_(A, '', '', true).share.closing, 10775) && near(epfReadCell_(epfLpTargetLoan_(A).row, 'Outstanding Principal'), 97250) && near(epfShareBalance_(A).shares, 107.75), JSON.stringify(epfShareBalance_(A)));
  const charged = t.step('Corrected again with the interest added', function () {
    const p = epfAdminPrepareCleanup(t.token, { action: 'TALLY_SPLIT', memberId: A, target: 'Receipt DRYS1', charge: true, reason: 'Made-up reason, interest charged', receipts: [{ key: mine[0].key, share: 500, fee: 25, loan: 7500 }] });
    return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p;
  });
  t.ok(charged);
  t.check('interest on ₹250 for 61 days is on the loan', near(epfReadCell_(epfLpTargetLoan_(A).row, 'Outstanding Interest'), 250 * 0.08 * 61 / 365));
  t.check('shares are 110 again', near(epfShareBalance_(A).shares, 110));
  const signed = 'dryrun-member-' + Date.now(); epfCache_().put('MEMBER_SESSION_' + signed, A, 900); epfPuSessionStart_(signed);
  t.check('the member sees the corrections in My Permanent Accounts', epfGetMyAccountChanges(signed).changes.filter(function (c) { return /divided correctly/.test(c.title); }).length === 3);
}

/* ---------- Loan payment (from 01-10-2026) that was for shares and share fee ---------- */
function epfDryRunLoanToShares() { return epfDryRunOne_('epfDryRunLoanToShares'); }
function epfDryScLoanToShares_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = 'CS9000000003', S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, near = function (a, b) { return Math.abs(Number(a) - Number(b)) < 0.021; };
  let token2, n = 0;
  epfDrySetup_(t, function () {
    token2 = t.token; t.token = epfDryAdminToken_('DRYRUN-ADMIN-2');   // Admin-2 prepares, another person approves
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP');
    epfDryPortalLoan_(A, { 'Opening Interest': 0 }); epfDryPortalLoan_(B, { 'Opening Interest': 0 });
    epfDryBridgeRow_('Portal Opening Import', { 'Ledger Name': 'L DRYRUN GAMMA', _group: 'Loans & Advances (Asset)', 'Member ID': C, 'Opening Dr': 40000, 'Opening Cr': 0 });
  });
  const pay = function (title, id, date, amount, tally) {
    const ref = '69000000177' + (++n), line = epfDryBankLine_({ date: date, amount: amount, ref: ref, narration: 'UPI/CR/' + ref + '/DRYRUN/MADEUPBANK/' + id.slice(2) + '@ybl' });
    epfDrySnapshot_();
    const st = t.step(title, function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: [{ type: 'MEMBER', memberId: id, purpose: tally ? 'TALLY_LOAN' : 'LOAN', amount: amount, loanRef: tally ? '' : 'PLAN-' + id.slice(2) }] }); });
    t.ok(st);
    return epfCbJournalEntries_().find(function (e) { return e.reference === ref && epfLsIsPayment_(e); });
  };
  const num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; };
  const loan = function (id) { const r = epfReadTable_(S.LOANS, false).records.find(function (x) { return epfReadCell_(x, 'Member ID') === id; }); return { principal: num(r, 'Outstanding Principal'), interest: num(r, 'Outstanding Interest'), status: epfReadCell_(r, 'Loan Status') }; };
  const txs = function (id) { return epfReadTable_(S.LOAN_TRANSACTIONS, false).records.filter(function (x) { return epfReadCell_(x, 'Member ID') === id; }); };
  const head = function (id, account) { return r2(epfCbJournalEntries_().filter(function (e) { return e.memberId === id; }).reduce(function (s, e) { return s + epfLsCredit_(e, account); }, 0)); };
  const move = function (e, share, fee, charge, who) { return { action: 'LOAN_TO_SHARES', target: e.id, memberId: e.memberId, share: share, fee: fee, charge: !!charge, reason: 'Made-up reason for the correction' }; };
  const both = function (title, input) {
    const s = t.step(title, function () { const p = epfAdminPrepareCleanup(t.token, input); return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p; });
    t.ok(s); t.balanced(s); return s;
  };
  // The books, the loan record and the loan ledger must always tell the same.
  const agree = function (title, id, share) {
    const l = loan(id), rows = txs(id).filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified'; }), sum = function (list, f) { return r2(list.reduce(function (s, r) { return s + num(r, f); }, 0)); };
    const led = epfReadTable_(S.LOAN_ACCOUNT_LEDGER, false).records.filter(function (r) { return epfReadCell_(r, 'Member ID') === id && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified'; }), last = rows[rows.length - 1];
    t.check(title + ': books, loan record and loan ledger agree', near(100000 - head(id, 'Loans Receivable'), l.principal) && near(sum(rows, 'Interest Amount'), head(id, 'Interest Income')) && near(sum(led, 'Principal Repaid'), sum(rows, 'Principal Amount')) && near(sum(led, 'Interest Paid'), sum(rows, 'Interest Amount')) &&
      near(head(id, 'Share Capital'), share) && near(epfShareBalance_(id).shares, 50 + share / 100), JSON.stringify([l, head(id, 'Loans Receivable'), head(id, 'Interest Income'), sum(rows, 'Interest Amount'), sum(led, 'Principal Repaid'), sum(rows, 'Principal Amount'), head(id, 'Share Capital')]));
    if (last) t.check(title + ': the last balance after is the loan’s balance', near(num(last, 'New Outstanding Principal'), l.principal) && near(num(last, 'New Outstanding Interest'), l.interest), JSON.stringify([num(last, 'New Outstanding Principal'), num(last, 'New Outstanding Interest'), l]));
  };

  // 1. EMI ₹3,000 and shares ₹525 in one payment, with a later EMI on the loan.
  const a1 = pay('ALPHA pays ₹3,525 on 10-10-2026, all recorded on the loan', A, epfDryDate_(2026, 10, 10), 3525), a2 = pay('…and ₹3,000 on 10-11-2026', A, epfDryDate_(2026, 11, 10), 3000);
  const l0 = loan(A), t0 = txs(A);
  const list = t.step('Payments that look like shares', function () { return epfAdminLoanToSharesList(t.token, ''); }); t.ok(list);
  const found = list.result.rows.filter(function (x) { return x.memberId === A; });
  t.check('only the ₹3,525 payment is offered, with ₹500 + ₹25', found.length === 1 && found[0].id === a1.id && found[0].suggest.share === 500 && found[0].suggest.fee === 25, JSON.stringify(list.result.rows));
  t.check('one member: every loan payment is shown', epfAdminLoanToSharesList(t.token, A).rows.length === 2);
  t.refused(t.step('Refused: part of a share', function () { return epfAdminLoanToSharesPreview(t.token, move(a1, 525, 0)); }), /multiple of ₹100/);
  t.refused(t.step('Refused: more than the payment', function () { return epfAdminLoanToSharesPreview(t.token, move(a1, 5000, 250)); }), /cannot be more/);
  t.refused(t.step('Refused: nothing entered', function () { return epfAdminLoanToSharesPreview(t.token, move(a1, 0, 0)); }), /how much/);
  const pv = t.step('Show the effect', function () { return epfAdminLoanToSharesPreview(t.token, move(a1, 500, 25)); }); t.ok(pv);
  const extra = r2(525 * 0.08 * 31 / 365);
  t.check('interest on ₹525 for 31 days (₹' + extra + ') is shown, not charged; nothing is changed', near(pv.result.interest, extra) && !pv.result.charge && !pv.changes.some(function (c) { return c.added.length || c.changed.length; }), JSON.stringify(pv.result));
  const pre = t.step('One administrator prepares it', function () { return epfAdminPrepareCleanup(t.token, move(a1, 500, 25)); }); t.ok(pre);
  t.check('nothing is posted yet', !t.added(pre, S.JOURNAL).length && !t.changed(pre, S.LOANS).length);
  t.refused(t.step('Refused: approved by the same administrator', function () { return epfAdminDecideCleanup(t.token, pre.result.requestId, 'APPROVE', 'Checked it'); }), /different administrator/i);
  // Owner, 23-12-2026: the second administrator pressed Prepare again and only got "already …" with the MCR number.
  const req = pre.result.requestId, request = function (f) { const tb = epfMtReqTable_(); epfSetRecordFields_(tb, tb.records.find(function (x) { return epfReadCell_(x, 'Request ID') === req; }), f); };
  const state = function () { return epfAdminGetCleanup(token2, req).row; };
  t.check('the payment itself shows the waiting request', (epfAdminLoanToSharesList(token2, '').rows.find(function (x) { return x.id === a1.id; }).waiting || {}).id === req);
  const third = epfDryAdminToken_('DRYRUN-B-ADMIN-2'); epfDrySnapshot_();
  const twice = t.step('Refused: the second administrator prepares it again; the request to approve is named', function () { return epfAdminPrepareCleanup(third, move(a1, 500, 25)); });
  t.refused(twice, /already prepared.*approve or reject/); t.check('the answer opens that request', twice.result.requestId === req);
  t.check('the MCR number shows it waiting, to be decided', state().state === 'WAITING' && state().canDecide === true);
  request({ 'Status': 'APPROVING', 'Reviewed By': 'DRYRUN-ADMIN-2', 'Reviewed At': new Date() });
  t.refused(t.step('Refused: approved again while it is being carried out', function () { return epfAdminDecideCleanup(token2, req, 'APPROVE', 'Checked it'); }), /being carried out now/);
  request({ 'Reviewed At': new Date(Date.now() - 20 * 60000) });
  t.check('cut off before anything was posted: it can be approved again', state().state === 'RETRY' && state().canDecide === true);
  const mails = (EPF_DRY_RUN_.emails || []).length;
  const go = t.step('The other administrator approves', function () { return epfAdminDecideCleanup(token2, pre.result.requestId, 'APPROVE', 'Checked it'); }); t.ok(go); t.balanced(go);
  const nothing = function (st) { return !t.added(st, S.JOURNAL).length && !t.changed(st, S.LOANS).length && !t.added(st, S.SHARE_TRANSACTIONS).length; };
  const again = t.step('Approved a second time', function () { return epfAdminDecideCleanup(token2, req, 'APPROVE', 'Checked it'); });
  t.ok(again); t.check('only its status is told, nothing is posted again', /Nothing was posted again/.test(again.result.message) && nothing(again), again.result.message);
  request({ 'Status': 'APPROVING', 'Reviewed At': new Date(Date.now() - 20 * 60000) });
  const lost = t.step('The answer was lost after it was posted; approved again', function () { return epfAdminDecideCleanup(token2, req, 'APPROVE', 'Checked it'); });
  t.ok(lost); t.check('it is noted as done, nothing is posted again', nothing(lost) && epfReadTable_(EPF_MT_REQ_SHEET_, false).records.find(function (x) { return epfReadCell_(x, 'Request ID') === req; }).Status === 'DONE', JSON.stringify(state()));
  // Cut off between the Journal entry and the correction row.
  const mark = function (v) { const tb = epfReadTable_(EPF_LS_SHEET_, true); epfSetRecordFields_(tb, tb.records.find(function (x) { return epfReadCell_(x, 'Payment Journal ID') === a1.id; }), v); };
  request({ 'Status': 'FAILED' }); mark({ 'Request ID': '', 'Payment Journal ID': a1.id + '-X' });
  const half = t.step('Refused: approved again when it was cut off part-way', function () { return epfAdminDecideCleanup(token2, req, 'APPROVE', 'Checked it'); });
  t.refused(half, /cut off part-way/); t.check('nothing is posted', nothing(half));
  const half2 = t.step('Refused: prepared again when it was cut off part-way', function () { return epfAdminPrepareCleanup(t.token, move(a1, 500, 25)); });
  t.refused(half2, /cut off part-way|Do not prepare it again/);
  (function () { const tb = epfReadTable_(EPF_LS_SHEET_, true); epfSetRecordFields_(tb, tb.records.find(function (x) { return epfReadCell_(x, 'Payment Journal ID') === a1.id + '-X'; }), { 'Request ID': req, 'Payment Journal ID': a1.id }); })();
  request({ 'Status': 'DONE' });
  const j = t.journal(go);
  t.check('Journal: loan ₹525 Dr, shares ₹500 Cr, share fee ₹25 Cr; no bank or cash', near((j['Loans Receivable'] || {}).dr, 525) && near((j['Share Capital'] || {}).cr, 500) && near((j['Share Fee Income'] || {}).cr, 25) && Object.keys(j).length === 3, JSON.stringify(j));
  t.check('no email to the member', (EPF_DRY_RUN_.emails || []).length === mails);
  t.check('loan principal is ₹525 more, interest unchanged; the payment is ₹3,000 and still the October EMI', near(loan(A).principal, l0.principal + 525) && near(loan(A).interest, l0.interest) && near(num(txs(A)[0], 'Total Amount'), 3000) && JSON.parse(epfReadCell_(txs(A)[0], 'EMI Month Allocation Details'))['2026-10'] === 3000, JSON.stringify([l0, loan(A)]));
  agree('After the move', A, 500);
  const receipts = epfReadTable_(S.RECEIPTS, false).records.filter(function (r) { return epfReadCell_(r, 'Member ID') === A && String(epfReadCell_(r, 'Remarks')).indexOf('Intimation ID: ' + a1.sourceId) >= 0; });
  t.check('receipts of the payment still add up to ₹3,525, with ₹500 shares and ₹25 fee', near(receipts.reduce(function (s, r) { return s + num(r, 'Amount'); }, 0), 3525) && receipts.some(function (r) { return epfReadCell_(r, 'Account Head') === 'Share Contribution' && num(r, 'Amount') === 500; }) && receipts.some(function (r) { return epfReadCell_(r, 'Account Head') === 'Share Fee' && num(r, 'Amount') === 25; }), JSON.stringify(receipts.map(function (r) { return [epfReadCell_(r, 'Account Head'), num(r, 'Amount')]; })));
  const pf = epfMemberPortfolio_(A, '', '', true);
  t.check('Member Portfolio and the shares of October agree', near(pf.loan.closing, loan(A).principal) || near(pf.loan.closing, -head(A, 'Loans Receivable')), JSON.stringify([pf.loan.closing, loan(A)]));
  t.refused(t.step('Refused: moving it twice', function () { return epfAdminPrepareCleanup(t.token, move(a1, 500, 25)); }), /already moved/);
  t.refused(t.step('Refused: removing the payment while part is in shares', function () { return epfAdminPrepareCleanup(t.token, { action: 'REMOVE_ENTRY', target: a1.id, memberId: A, reason: 'Made-up reason to remove it' }); }), /Put that back first/);
  t.refused(t.step('Refused: voiding it', function () { return epfVoidVerifiedPaymentRecord(t.token, a1.sourceId.replace(/-S\d+$/, ''), 'INTIMATION', 'Made-up reason to void it'); }), /Put that back first/);
  both('Put back', move(a1, 0, 0));
  t.check('the loan and the payment are as before', near(loan(A).principal, l0.principal) && near(loan(A).interest, l0.interest) && ['Total Amount', 'Principal Amount', 'Interest Amount', 'New Outstanding Principal', 'EMI Months', 'Transaction Type'].every(function (f) { return String(epfReadCell_(txs(A)[0], f)) === String(epfReadCell_(t0[0], f)); }));
  agree('After putting back', A, 0);
  both('Moved again, interest charged', move(a1, 500, 25, true));
  t.check('the interest ₹' + extra + ' is added to the interest due', near(loan(A).interest, l0.interest + extra));
  agree('With the interest charged', A, 500);

  // 2. The whole payment was for shares: it had paid interest first.
  const b0 = loan(B), b1 = pay('BETA pays ₹525 on 20-10-2026, recorded as loan', B, epfDryDate_(2026, 10, 20), 525), took = num(txs(B)[0], 'Interest Amount');
  t.check('it had gone to interest first', took > 0 && near(took, epfLsCredit_(b1, 'Interest Income')), String(took));
  both('All of it moved to shares', move(b1, 500, 25));
  t.check('principal is as before the payment, the interest is due again, the loan payment no longer counts', near(loan(B).principal, b0.principal) && near(loan(B).interest, took) && epfReadCell_(txs(B)[0], 'Verification Status') === EPF_LS_MOVED_, JSON.stringify([b0, loan(B)]));
  agree('Whole payment', B, 500);
  const b2 = pay('BETA pays the EMI on 10-11-2026', B, epfDryDate_(2026, 11, 10), 3000);
  t.check('this EMI pays the interest that was put back', near(num(txs(B)[1], 'Interest Amount'), took + 100000 * 0.08 * 21 / 365) && near(loan(B).interest, 0), JSON.stringify(num(txs(B)[1], 'Interest Amount')));
  agree('After the EMI', B, 500);
  both('Put back after that EMI', move(b1, 0, 0));
  t.check('the interest already paid by the EMI comes off the principal; nothing below zero', near(loan(B).interest, 0) && near(loan(B).principal, 100000 - 3525 + took + 100000 * 0.08 * 21 / 365), JSON.stringify(loan(B)));
  agree('After putting it back', B, 0);
  both('Moved to shares again', move(b1, 500, 25)); agree('Moved again', B, 500);

  // 3. Receipt credited to the loan ledger as in Tally (no loan record).
  const c1 = pay('GAMMA pays ₹1,050, credited to the loan ledger as in Tally', C, epfDryDate_(2026, 10, 12), 1050, true);
  const c = both('…₹525 of it moved to shares', move(c1, 500, 25));
  t.check('ledger row ₹525, 55 shares', near(num(epfReadTable_(S.LOAN_ACCOUNT_LEDGER, false).records.find(function (r) { return epfReadCell_(r, 'Receipt Number') === c1.id; }), 'Principal Repaid'), 525) && epfShareBalance_(C).shares === 55, JSON.stringify(t.journal(c)));

  // 4. The member sees it; Tally Download has it; the PNB reset takes it along.
  const signed = 'dryrun-member-' + Date.now(); epfCache_().put('MEMBER_SESSION_' + signed, A, 900); epfPuSessionStart_(signed);
  t.check('ALPHA sees the corrections in My Permanent Accounts', epfGetMyAccountChanges(signed).changes.filter(function (x) { return /divided correctly/.test(x.title); }).length === 3);
  const xml = epfTallyExportBuild_('2026-10-10', '2026-10-10', {});
  t.check('Tally Download has balanced Journal vouchers for the moves', xml.vouchers.filter(function (v) { return v.type === 'Journal'; }).length >= 1 && xml.vouchers.every(function (v) { return near(v.lines.reduce(function (s, l) { return s + l.dr - l.cr; }, 0), 0); }), JSON.stringify(xml.vouchers).slice(0, 800));
  const rs = t.step('PNB reset after the moves', function () { const p = epfAdminPrepareCleanup(t.token, { action: 'PNB_RESET', target: '', memberId: '*ALL*', reason: 'Made-up reason for the reset' }); return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p; });
  t.ok(rs);
  t.check('no loan, share or fee amount is left from these payments', [A, B, C].every(function (id) { return near(head(id, 'Loans Receivable'), 0) && near(head(id, 'Share Capital'), 0) && near(head(id, 'Share Fee Income'), 0) && near(head(id, 'Interest Income'), 0) && epfShareBalance_(id).shares === 50; }) && near(loan(A).principal, 100000) && near(loan(B).principal, 100000), JSON.stringify([loan(A), loan(B), epfShareBalance_(A).shares, epfShareBalance_(B).shares, epfShareBalance_(C).shares]));
}

/* ---------- revised EMI; shares moved to the loan (26-12-2026) ---------- */
function epfDryRunEmiRevision() { return epfDryRunOne_('epfDryRunEmiRevision'); }
function epfDryRunBankProof() { return epfDryRunOne_('epfDryRunBankProof'); }
function epfDryRunHeadMove() { return epfDryRunOne_('epfDryRunHeadMove'); }
function epfDryRunSharesToLoan() { return epfDryRunOne_('epfDryRunSharesToLoan'); }

// Owner, 26-12-2026: a changed EMI kept its old months, an EMI of 0 could not be
// corrected anywhere, and one loan was counted twice on the member's Home.
function epfDryScEmiRevision_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = 'CS9000000003', S = EPF_PORTAL_SHEETS, near = function (a, b) { return Math.abs(Number(a) - Number(b)) < 0.021; };
  let token2;
  epfDrySetup_(t, function () {
    token2 = t.token; t.token = epfDryAdminToken_('DRYRUN-ADMIN-2');
    // A: ₹1,00,000 at 8 % with EMI ₹3,000 but only 12 months written; the same loan stands on the Members sheet too.
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', { 'Loan Outstanding Balance': 100000, 'Loan Outstanding As Of Date': epfDryDate_(2026, 9, 30) });
    epfDryMember_(B, 'DRYRUN BETA MADEUP', { 'Loan Outstanding Balance': 25000, 'Loan Outstanding As Of Date': epfDryDate_(2026, 9, 30) });
    epfDryMember_(C, 'DRYRUN GAMMA MADEUP');
    epfDryPortalLoan_(A, { 'Repayment Period (Months)': 12 });
    epfDryPortalLoan_(B, { 'EMI Amount': '', 'Repayment Period (Months)': '', 'First EMI Date': '', 'Disbursement Date': epfDryDate_(2026, 11, 5), 'Opening Balance Date': epfDryDate_(2026, 11, 5), 'Outstanding As Of Date': epfDryDate_(2026, 11, 5) });
    epfDryPortalLoan_(C, { 'First EMI Date': epfDryDate_(2026, 10, 10) });
  });
  const loan = function (id) { return epfReadTable_(S.LOANS, false).records.find(function (x) { return epfReadCell_(x, 'Member ID') === id; }); };
  t.check('a loan opened from Tally is counted once', epfMemberBalanceSummary_(A, null).loans.tallyOpeningPrincipal === 0, JSON.stringify(epfMemberBalanceSummary_(A, null)));
  t.check('an opening apart from a later loan still counts', epfMemberBalanceSummary_(B, null).loans.tallyOpeningPrincipal === 25000);
  const list = t.step('List of loans', function () { return epfAdminEmiRevisionList(t.token); }); t.ok(list);
  const row = function (id) { return epfAdminEmiRevisionList(t.token).rows.find(function (x) { return x.memberId === id; }); };
  t.check('12 months with EMI ₹3,000 is pointed out, EMI 0 too, the right one is not', row(A).problem === 'MONTHS' && row(B).problem === 'NO_EMI' && !row(C).problem, JSON.stringify([row(A), row(B), row(C)]));
  const inp = function (id, emi, month, date) { return { action: 'REVISE_EMI', target: 'PLAN-' + id.slice(2), memberId: id, amount: emi, month: month || '', date: date || '', reason: 'Made-up reason for the EMI' }; };
  t.refused(t.step('Refused: EMI less than a month’s interest', function () { return epfAdminEmiRevisionPreview(t.token, inp(A, 500)); }), /interest/i);
  t.refused(t.step('Refused: no EMI', function () { return epfAdminEmiRevisionPreview(t.token, inp(A, 0)); }), /EMI/);
  t.refused(t.step('Refused: first EMI date missing', function () { return epfAdminEmiRevisionPreview(t.token, inp(B, 2500)); }), /first EMI/i);
  const pv = t.step('Show the effect', function () { return epfAdminEmiRevisionPreview(t.token, inp(A, 5000, '2026-12')); }); t.ok(pv);
  t.check('nothing is written', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const both = function (title, input) { const s = t.step(title, function () { const p = epfAdminPrepareCleanup(t.token, input); return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p; }); t.ok(s); return s; };
  const pre = t.step('Prepared by one administrator', function () { return epfAdminPrepareCleanup(t.token, inp(A, 5000, '2026-12')); }); t.ok(pre);
  t.check('the loan is not changed yet and shows the waiting request', Number(epfReadCell_(loan(A), 'EMI Amount')) === 3000 && row(A).waiting && row(A).waiting.id === pre.result.requestId, JSON.stringify(row(A)));
  t.refused(t.step('Refused: the same administrator approves', function () { return epfAdminDecideCleanup(t.token, pre.result.requestId, 'APPROVE', 'Checked it'); }), /different administrator/i);
  t.ok(t.step('The other administrator approves', function () { return epfAdminDecideCleanup(token2, pre.result.requestId, 'APPROVE', 'Checked it'); }));
  const of = epfLoanEmiOf_(loan(A));
  t.check('₹3,000 up to November, ₹5,000 from December', of('2026-10') === 3000 && of('2026-11') === 3000 && of('2026-12') === 5000 && of('2027-03') === 5000, String(epfReadCell_(loan(A), 'EMI History')));
  t.check('the months follow the EMI', !row(A).problem && row(A).fits && Math.abs(row(A).months - row(A).elapsed - row(A).fits) <= 3, JSON.stringify(row(A)));
  const due = epfLoanDueSnapshot_(A, loan(A), epfDryDate_(2026, 12, 20));
  t.check('due by 20-12-2026: 3,000 + 3,000 + 5,000, not 15,000', near(due.scheduledEmiArrears, 11000), JSON.stringify([due.scheduledEmiArrears, due.overdueMonths]));
  both('Wrongly recorded: ₹4,000 from the start', inp(A, 4000));
  t.check('every month is now ₹4,000', epfLoanEmiOf_(loan(A))('2026-10') === 4000 && epfLoanEmiOf_(loan(A))('2026-12') === 4000, String(epfReadCell_(loan(A), 'EMI History')));
  both('EMI for the loan without one', inp(B, 2500, '', '2027-01-10'));
  t.check('EMI and first EMI date are recorded', Number(epfReadCell_(loan(B), 'EMI Amount')) === 2500 && epfRsDay_(epfParseLoanDate_(epfReadCell_(loan(B), 'First EMI Date'))) === '10-01-2027' && !row(B).problem, JSON.stringify(row(B)));
  t.check('no Journal entry and no balance changed', !epfCbJournalEntries_().some(function (e) { return e.memberId === A || e.memberId === B; }) && Number(epfReadCell_(loan(A), 'Outstanding Principal')) === 100000);
}

// Owner, 26-12-2026: a payment recorded as shares although it was for the loan.
function epfDryScSharesToLoan_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = 'CS9000000003', S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, near = function (a, b) { return Math.abs(Number(a) - Number(b)) < 0.021; };
  let token2, n = 0;
  epfDrySetup_(t, function () {
    token2 = t.token; t.token = epfDryAdminToken_('DRYRUN-ADMIN-2');
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP');
    epfDryPortalLoan_(A); epfDryPortalLoan_(B, { 'Outstanding Principal': 2000, 'Opening Principal': 2000, 'Outstanding As Of Date': epfDryDate_(2026, 10, 10) });
  });
  const pay = function (title, id, date, amount, purpose) {
    const ref = '69000000188' + (++n), line = epfDryBankLine_({ date: date, amount: amount, ref: ref, narration: 'UPI/CR/' + ref + '/DRYRUN/MADEUPBANK/' + id.slice(2) + '@ybl' });
    epfDrySnapshot_();
    const st = t.step(title, function () { return epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: line, splits: [{ type: 'MEMBER', memberId: id, purpose: purpose, amount: amount, loanRef: purpose === 'LOAN' ? 'PLAN-' + id.slice(2) : '' }] }); });
    t.ok(st); return epfCbJournalEntries_().find(function (e) { return e.reference === ref; });
  };
  const num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; }, row = function (id) { return epfReadTable_(S.LOANS, false).records.find(function (x) { return epfReadCell_(x, 'Member ID') === id; }); };
  const loan = function (id) { const r = row(id); return { principal: num(r, 'Outstanding Principal'), interest: num(r, 'Outstanding Interest'), status: String(epfReadCell_(r, 'Loan Status')), asOf: epfRsDay_(epfParseLoanDate_(epfReadCell_(r, 'Outstanding As Of Date'))) }; };
  const head = function (id, account) { return r2(epfCbJournalEntries_().filter(function (e) { return e.memberId === id; }).reduce(function (s, e) { return s + epfLsCredit_(e, account); }, 0)); };
  const bank = function () { return r2(epfCbJournalEntries_().reduce(function (s, e) { return s + (e.move.PNB || 0) + (e.move.CASH || 0); }, 0)); };
  const move = function (e, share, fee, charge) { return { action: 'SHARES_TO_LOAN', target: e.id, memberId: e.memberId, share: share, fee: fee, charge: !!charge, reason: 'Made-up reason for the correction' }; };
  const both = function (title, input) { const s = t.step(title, function () { const p = epfAdminPrepareCleanup(t.token, input); return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p; }); t.ok(s); t.balanced(s); return s; };
  const agree = function (title, id, opening) {
    const l = loan(id), ok = function (r) { return epfReadCell_(r, 'Member ID') === id && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified'; }, sum = function (list, f) { return r2(list.reduce(function (s, r) { return s + num(r, f); }, 0)); };
    const tx = epfReadTable_(S.LOAN_TRANSACTIONS, false).records.filter(ok), led = epfReadTable_(S.LOAN_ACCOUNT_LEDGER, false).records.filter(ok);
    t.check(title + ': books, loan record, loan ledger and shares agree', near(opening - head(id, 'Loans Receivable'), l.principal) && near(sum(tx, 'Interest Amount'), head(id, 'Interest Income')) && near(sum(tx, 'Principal Amount'), sum(led, 'Principal Repaid')) && near(sum(tx, 'Interest Amount'), sum(led, 'Interest Paid')) && near(epfShareBalance_(id).shares, 50 + head(id, 'Share Capital') / 100),
      JSON.stringify([l, head(id, 'Loans Receivable'), head(id, 'Interest Income'), sum(tx, 'Interest Amount'), sum(tx, 'Principal Amount'), sum(led, 'Principal Repaid'), head(id, 'Share Capital'), epfShareBalance_(id).shares]));
  };

  // 1. Whole payment, nothing later on the loan.
  const a1 = pay('ALPHA pays ₹5,250 on 10-11-2026, recorded as shares', A, epfDryDate_(2026, 11, 10), 5250, 'SHARES'), l0 = loan(A), b0 = bank();
  t.check('recorded as ₹5,000 shares and ₹250 fee', epfSlShares_(a1) === 5000 && epfSlFee_(a1) === 250);
  const list = t.step('Share payments of the member', function () { return epfAdminSharesToLoanList(t.token, A); }); t.ok(list);
  t.check('the payment and the open loan are offered; without a member the list is short', list.result.rows.length === 1 && list.result.loans.length === 1 && epfAdminSharesToLoanList(t.token, '').rows.length === 0, JSON.stringify(list.result));
  t.refused(t.step('Refused: part of a share', function () { return epfAdminSharesToLoanPreview(t.token, move(a1, 5050, 0)); }), /multiple of ₹100/);
  t.refused(t.step('Refused: more than the shares', function () { return epfAdminSharesToLoanPreview(t.token, move(a1, 6000, 0)); }), /has ₹/);
  t.refused(t.step('Refused: nothing entered', function () { return epfAdminSharesToLoanPreview(t.token, move(a1, 0, 0)); }), /how much/);
  const pv = t.step('Show the effect', function () { return epfAdminSharesToLoanPreview(t.token, move(a1, 5000, 250)); }); t.ok(pv);
  t.check('nothing is written', !pv.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const interest = r2(100000 * 0.08 * 41 / 365), pre = t.step('One administrator prepares it', function () { return epfAdminPrepareCleanup(t.token, move(a1, 5000, 250)); }); t.ok(pre);
  t.check('the payment shows the request that waits', (epfAdminSharesToLoanList(token2, '').rows[0].waiting || {}).id === pre.result.requestId);
  t.refused(t.step('Refused: the same administrator approves', function () { return epfAdminDecideCleanup(t.token, pre.result.requestId, 'APPROVE', 'Checked it'); }), /different administrator/i);
  const mails = (EPF_DRY_RUN_.emails || []).length, go = t.step('The other administrator approves', function () { return epfAdminDecideCleanup(token2, pre.result.requestId, 'APPROVE', 'Checked it'); }); t.ok(go); t.balanced(go);
  const l1 = loan(A);
  t.check('interest to 10-11-2026 first, the rest off the principal', near(l1.principal, 100000 - 5250 + interest) && near(l1.interest, 0) && l1.asOf === '10-11-2026', JSON.stringify([l1, interest]));
  t.check('bank and cash unchanged, no email', bank() === b0 && (EPF_DRY_RUN_.emails || []).length === mails);
  t.check('shares and fee of the payment are gone', head(A, 'Share Capital') === 0 && head(A, 'Share Fee Income') === 0 && epfShareBalance_(A).shares === 50);
  agree('after the move', A, 100000);
  const again = t.step('Approved a second time', function () { return epfAdminDecideCleanup(token2, pre.result.requestId, 'APPROVE', 'Checked it'); });
  t.check('nothing is posted again', !t.added(again, S.JOURNAL).length && !t.changed(again, S.LOANS).length);
  t.check('the member sees it under Corrections', !!EPF_MT_MEMBER_WORDS_.SHARES_TO_LOAN);
  t.refused(t.step('Refused: removing the payment while it is moved', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', entryId: a1.id, journalId: a1.id, id: a1.id, reason: 'Made-up reason to remove' }); }), /Put that back first/);
  both('Put back', move(a1, 0, 0));
  t.check('the loan is exactly as it was', JSON.stringify(loan(A)) === JSON.stringify(l0), JSON.stringify([loan(A), l0]));
  t.check('the shares are back', head(A, 'Share Capital') === 5000 && head(A, 'Share Fee Income') === 250 && epfShareBalance_(A).shares === 100);
  agree('after putting back', A, 100000);

  // 2. Part of it, with a later EMI on the loan; the interest charged meanwhile given back.
  pay('ALPHA pays an EMI of ₹3,000 on 10-12-2026', A, epfDryDate_(2026, 12, 10), 3000, 'LOAN');
  const l2 = loan(A), later = t.step('Show the effect with a later payment', function () { return epfAdminSharesToLoanPreview(t.token, move(a1, 2000, 100)); }), saved = r2(2100 * 0.08 * 30 / 365); t.ok(later);
  t.check('interest charged meanwhile (₹' + saved + ') is shown', near(later.result.interest, saved), JSON.stringify(later.result));
  both('₹2,000 and ₹100 moved, interest given back', move(a1, 2000, 100, true));
  t.check('principal goes down by ₹2,100 and that interest', near(loan(A).principal, l2.principal - 2100 - saved), JSON.stringify([l2, loan(A)]));
  const tx = epfReadTable_(S.LOAN_TRANSACTIONS, false).records.filter(function (r) { return epfReadCell_(r, 'Member ID') === A && num(r, 'Total Amount') === 3000; })[0];
  t.check('the balance after the later EMI is the loan’s balance', near(num(tx, 'New Outstanding Principal'), loan(A).principal));
  t.check('30 shares of the payment stay', epfShareBalance_(A).shares === 80 && head(A, 'Share Fee Income') === 150);
  both('Put back', move(a1, 0, 0));
  t.check('the loan has its balance again', near(loan(A).principal, l2.principal) && near(loan(A).interest, l2.interest), JSON.stringify([l2, loan(A)]));
  agree('after the second putting back', A, 100000);
  both('Moved again without giving interest back', move(a1, 5000, 250));
  t.check('principal goes down by ₹5,250', near(loan(A).principal, l2.principal - 5250)); agree('after the last move', A, 100000);

  // 3. The money pays the loan in full; a payment of the loan moved to shares cannot be moved twice.
  const b1 = pay('BETA pays ₹2,100 on 10-10-2026, recorded as shares', B, epfDryDate_(2026, 10, 10), 2100, 'SHARES');
  t.refused(t.step('Refused: more than the loan needs', function () { return epfAdminSharesToLoanPreview(t.token, move(b1, 2000, 100)); }), /exceed|too much|more than/i);
  both('₹2,000 closes the loan', move(b1, 2000, 0));
  t.check('the loan is closed', loan(B).principal === 0 && /closed/i.test(loan(B).status), JSON.stringify(loan(B)));
  both('Put back', move(b1, 0, 0)); t.check('the loan is open again', loan(B).principal === 2000 && /active/i.test(loan(B).status), JSON.stringify(loan(B)));
  const c1 = pay('GAMMA pays ₹525 and has no loan', C, epfDryDate_(2026, 11, 10), 525, 'SHARES');
  t.refused(t.step('Refused: no open loan', function () { return epfAdminSharesToLoanPreview(t.token, move(c1, 500, 25)); }), /no open loan/);

  // 4. A PNB reset takes the move along with the payment.
  const rs = t.step('PNB reset after the moves', function () { const p = epfAdminPrepareCleanup(t.token, { action: 'PNB_RESET', target: '', memberId: '*ALL*', reason: 'Made-up reason for the reset' }); return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p; });
  t.ok(rs); t.balanced(rs);
  t.check('loan and shares as before the first payment', near(loan(A).principal, 100000) && epfShareBalance_(A).shares === 50 && ['Share Capital', 'Share Fee Income', 'Loans Receivable', 'Interest Income'].every(function (x) { return near(head(A, x), 0); }), JSON.stringify([loan(A), epfShareBalance_(A).shares, head(A, 'Share Capital'), head(A, 'Loans Receivable'), head(A, 'Interest Income')]));
}

/* ---------- Mismatch Review: equal loans linked together (23-12-2026) ---------- */
function epfDryScLinkEqual_(t) {
  const S = EPF_PORTAL_SHEETS, id = function (n) { return 'CS900000001' + n; };
  // 0, 1 equal; 2 Members differs from Tally; 3 loan account opened with another amount; 4 two open loans;
  // 5 one paisa less on the loan account; 6 no opening on the loan account; 7 equal after a corrected Tally receipt;
  // 8 opened after 01-10-2026; 9 not in Tally
  const loans = [{}, {}, {}, { 'Opening Principal': 99000 }, {}, { 'Opening Principal': 99999.99 }, { 'Opening Principal': '' },
    { 'Opening Principal': 100500, 'Opening Correction Amount': 500 }, { 'Opening Balance Date': epfDryDate_(2026, 11, 5) }, {}];
  epfDrySetup_(t, function () {
    loans.forEach(function (extra, n) {
      epfDryMember_(id(n), 'DRYRUN LINK ' + n + ' MADEUP', { 'Loan Outstanding Balance': n === 2 ? 99000 : 100000, 'Loan Outstanding As Of Date': epfDryDate_(2026, 9, 30) });
      epfDryPortalLoan_(id(n), extra);
      if (n !== 9) epfDrySeed_('Finance Tally Opening Import', { 'Member ID': id(n), 'Account Type': 'LOAN', 'Source Balance': -100000, 'Ledger Name': 'L DRYRUN LINK ' + n });
    });
    epfDryPortalLoan_(id(4), { 'Loan Account ID': 'LA-DRYRUN-SECOND' });
  });
  const open = function () { return epfAdminGetMismatchReview(t.token).cases.filter(function (c) { return c.type === 'TWICE' && c.memberId.indexOf('CS900000001') === 0; }); };
  const list = t.step('Open the review', function () { return epfAdminGetMismatchReview(t.token); }); t.ok(list);
  const twice = open(), ready = twice.filter(function (c) { return c.linkReady; });
  t.check('ten loans counted twice, only the three equal ones offered', twice.length === 10 && ready.map(function (c) { return c.memberId; }).join() === [id(0), id(1), id(7)].join(), JSON.stringify(twice));
  t.check('every other one says why', twice.every(function (c) { return c.linkReady || c.linkNote.length > 10; }));
  const item = function (c) { return { key: c.key, fingerprint: c.fingerprint, account: c.loanAccounts[0] }; };
  t.refused(t.step('Refused: no reason', function () { return epfAdminLinkEqualLoans(t.token, { items: ready.map(item), reason: ' ' }); }), /reason/i);
  t.refused(t.step('Refused: nothing ticked', function () { return epfAdminLinkEqualLoans(t.token, { items: [], reason: 'Made-up reason' }); }), /Tick at least one/);
  t.refused(t.step('Refused: not signed in', function () { return epfAdminLinkEqualLoans('wrong', { items: ready.map(item), reason: 'Made-up reason' }); }), /./);
  const one = ready.slice(0, 2).concat(twice.filter(function (c) { return !c.linkReady; }));
  const go = t.step('Link two equal loans; the unequal ones sent along are left', function () { return epfAdminLinkEqualLoans(t.token, { items: one.map(item).concat([item(ready[0])]), reason: 'Made-up reason for all' }); }); t.ok(go);
  t.check('two linked, seven left with the reason', go.result.done.length === 2 && go.result.skipped.length === 7 && go.result.skipped.every(function (s) { return s.reason; }), JSON.stringify(go.result));
  const members = epfReadTable_(S.MEMBERS, true).records, member = function (n) { return members.find(function (r) { return epfReadCell_(r, 'Member ID') === id(n); }); };
  t.check('the two members are linked to their PLAN account, no other member', loans.every(function (x, n) { return String(epfReadCell_(member(n), 'Regular Loan Snapshot Transferred To') || '') === (n < 2 ? 'PLAN-900000001' + n : ''); }));
  t.check('only the link: no loan, Journal entry, amount or email', !t.changed(go, S.LOANS).length && !t.added(go, S.JOURNAL).length && Number(epfReadCell_(member(0), 'Loan Outstanding Balance')) === 100000 && !(EPF_DRY_RUN_.emails || []).length);
  t.check('the opening is counted once', epfLegacyLoanSnapshot_(id(0), member(0)).value === 0);
  const single = t.step('One case by itself', function () { const c = ready[2]; return epfAdminResolveMismatch(t.token, { key: c.key, fingerprint: c.fingerprint, action: 'LINK', reason: 'Made-up reason for all' }); }); t.ok(single);
  const log = epfReadTable_(EPF_MISMATCH_LOG_, true).records, shape = function (r) { return ['Action', 'Item', 'Fingerprint', 'Field Changed', 'Old Value', 'Reason', 'Resolved By'].map(function (f) { return epfReadCell_(r, f); }).join('|'); };
  t.check('three log rows, those linked together the same as the single one', log.length === 3 && log.every(function (r) { return shape(r) === shape(log[2]) && /^Linked to PLAN-/.test(epfReadCell_(r, 'New Value')); }), log.map(shape).join(' / '));
  t.check('the seven others are still open', open().length === 7);
  const again = t.step('Pressed again on the old list', function () { return epfAdminLinkEqualLoans(t.token, { items: ready.map(item), reason: 'Made-up reason for all' }); }); t.ok(again);
  t.check('nothing is linked or logged twice', !again.result.done.length && again.result.skipped.length === 3 && epfReadTable_(EPF_MISMATCH_LOG_, true).records.length === 3);
}

/* New member joining (owner, 23-12-2026): each step saved by itself, also
   unfinished; the nominee's date of birth never stops the rest. */
function epfDryScNewMember_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, mob = '9000000021', keepPdf = epfGenerateMembershipWelcomePdf_, keepReceipt = epfNmReceipt_;
  const row = function (id) { epfCacheDirty_(); return epfReadTable_(S.MEMBERSHIP_APPLICATIONS, true).records.find(function (r) { return r['Application ID'] === id; }); };
  const memberRow = function (id) { epfCacheDirty_(); return epfGetMemberRecord_(id); };
  const mails = function () { return EPF_DRY_RUN_.emails; }, last = function () { return mails()[mails().length - 1] || {}; };
  const refer = function (name, mobile, more) { return epfCreateMembershipApplication_({ memberId: A }, Object.assign({ applicantName: name, mobile: mobile, email: 'n' + intakeDigits_(mobile) + '@example.invalid', declaration: 'true', previousDepartment: 'No', previousMembership: 'No' }, more || {}), 'referral'); };
  const accept = function (id) { return epfReviewMembershipApplication(t.token, id, 'APPROVE', ''); };
  const signIn = function (mobile) { const found = epfGatewayAcceptedApplication_(mobile); epfCache_().remove('EPF_NEW_MEMBER_OTP_' + epfHash_(found.id.toLowerCase() + '|' + found.email.toLowerCase()) + '_SENT'); epfCache_().remove(epfOtpGuardKey_('SEND_NEW_MEMBER', found.email) + '_C'); epfGatewayStartNewMember(mobile); const code = (String(last().body).match(/code is: (\d{6})/) || [])[1]; return epfGatewayVerifyNewMember(mobile, code); };
  const noDates = function (v) { return JSON.stringify(v, function (k, x) { return x; }) && !(function deep(x) { return x && typeof x === 'object' && (Object.prototype.toString.call(x) === '[object Date]' || Object.keys(x).some(function (k) { return deep(x[k]); })); })(v); };
  const father = { nomineeName: 'DRYRUN FATHER MADEUP', nomineeRelationship: 'Father', nomineeGender: 'Male', nomineeMobile: '9000000091', nomineeEmail: 'father@example.invalid', nomineeAddress: 'Made-up street 1', nomineeTermsAccepted: 'true' };
  try {
    epfGenerateMembershipWelcomePdf_ = function () { return { getUrl: function () { return 'https://example.invalid/letter'; }, getBlob: function () { return {}; }, addViewer: function () {} }; };
    epfNmReceipt_ = function (file) { return { url: 'https://example.invalid/receipt', read: epfParsePaymentReceipt_(file.text), payee: epfPayeeCheck_(file.text) }; };
    epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); });

    /* referral with only what the referring member knows */
    const ref = t.step('ALPHA refers a new member with name, mobile and email only', function () { return refer('DRYRUN NEWCOMER MADEUP', mob); }); t.ok(ref);
    const id = ref.result.recordId;
    t.refused(t.step('Referred a second time', function () { return refer('DRYRUN NEWCOMER MADEUP', '+91 ' + mob); }), /already on application/);
    t.refused(t.step('A present member referred', function () { return refer('DRYRUN ALPHA MADEUP', '9000000001'); }), /already belongs to a member/);
    t.ok(t.step('Administrator accepts the application', function () { return accept(id); }));
    t.check('the email says how to continue', /three short steps/.test(last().body) && !/undefined/.test(last().body), last().body);

    /* the case the owner reported */
    let s = signIn(mob), token = s.token;
    t.check('signs in with the mobile number; nothing in the answer is a date object', s.success && s.application.todo.nominee.left.length > 0 && noDates(s), JSON.stringify(s).slice(0, 400));
    let r = t.step('Nominee sent without the date of birth', function () { return epfNewMemberSaveStep(token, 'nominee', Object.assign({}, father, { nomineeDob: '' })); }); t.ok(r);
    t.check('it is saved, and only the date of birth is asked for', row(id)['Applicant Nominee Name'] === father.nomineeName && r.result.application.todo.nominee.left.join() === 'the nominee’s date of birth', JSON.stringify(r.result.application.todo.nominee));
    r = t.step('Payment sent although the nominee is not complete', function () { return epfNewMemberSaveStep(token, 'payment', { numberOfShares: '5', paymentDate: '2026-11-10', reference: '644000000921', paymentMode: 'UPI' }); }); t.ok(r);
    t.check('the payment is with the office, ₹625', row(id)['Payment Intimation Status'] === 'PENDING' && Number(row(id)['Payment Amount']) === 625 && r.result.application.todo.payment.done);
    t.check('nothing in the books and no member yet', !t.added(r, S.JOURNAL).length && !t.added(r, S.RECEIPTS).length && !memberRow('CS' + mob));
    t.check('the office sees what is left', /date of birth/.test(epfNmAdminToDo_(row(id))) && /Details/.test(epfNmAdminToDo_(row(id))) && !/\byou/.test(epfNmAdminToDo_(row(id))), epfNmAdminToDo_(row(id)));
    t.refused(t.step('The same payment sent again', function () { return epfNewMemberSaveStep(token, 'payment', { numberOfShares: '10', paymentDate: '2026-11-10', reference: '1' }); }), /already with the Society/);
    r = t.step('A date that does not exist', function () { return epfNewMemberSaveStep(token, 'nominee', Object.assign({}, father, { nomineeDob: '1960-02-31' })); });
    t.refused(r, /choose a real day/);
    s = signIn(mob); token = s.token;
    r = t.step('Another day: the date of birth is added', function () { return epfNewMemberSaveStep(token, 'nominee', Object.assign({}, father, { nomineeDob: '1960-02-29' })); }); t.ok(r);
    t.check('the nominee is complete', r.result.application.todo.nominee.done && r.result.application.nomineeDob === '1960-02-29', JSON.stringify(r.result.application.todo.nominee));
    r = t.step('Details given and corrected by the new member', function () { return epfNewMemberSaveStep(token, 'details', { name: 'DRYRUN NEWCOMER MADEUP', birth: '1996-04-12', marital: 'Single', employee: '', designation: 'SSA', office: 'Hubballi', joined: '2025-06-02', hubli: 'Yes' }); }); t.ok(r);
    t.check('all three steps are done; the changes are noted and the email says nothing more is needed', r.result.application.todo.done && /Date of birth: blank → 12-04-1996/.test(row(id)['Applicant Corrections']) && mails().some(function (m) { return /all your joining details/.test(m.subject) && /Nothing more is needed/.test(m.body); }), row(id)['Applicant Corrections']);
    epfDryBankFor_(id);
    const pay = t.step('Office verifies the payment', function () { return epfReviewNewMemberPayment(t.token, id, 'VERIFY', '', '', ''); }); t.ok(pay); t.balanced(pay);
    t.check('three receipts', t.added(pay, S.RECEIPTS).length === 3);
    const page = epfGetMembershipAdmissionDetails(t.token, id);
    t.check('the last page opens with the details to edit', page.success && page.edit.nomineeDob === '1960-02-29' && noDates(page), JSON.stringify(page).slice(0, 300));
    const open = t.step('Office opens the membership', function () { return epfCompleteMembershipAdmission(t.token, id, { memberId: 'CS' + mob, nomineeVerified: 'true', edits: page.edit }); }); t.ok(open);
    const n1 = epfMemberNomineeRows_('CS' + mob, true);
    t.check('the member, the nominee with the date of birth and 5 shares are recorded', memberRow('CS' + mob)['Membership Status'] === 'Active' && n1.length === 1 && epfNmIso_(n1[0]['Date of Birth']) === '1960-02-29' && t.added(open, S.SHARE_TRANSACTIONS).length === 1 && row(id)['Final Approval Status'] === 'ACTIVE');
    t.check('the page is closed afterwards', epfNewMemberSaveStep(token, 'details', {}).success === false);

    /* an application stopped by the old page: sent, date of birth missing */
    const id2 = refer('DRYRUN SECOND MADEUP', '9000000022', { dateOfBirth: '1990-01-02', maritalStatus: 'Married' }).recordId; accept(id2);
    epfDrySetup_(t, function () { const f = epfNmFind_(id2); epfNmSet_(f, { 'Payment Intimation Status': 'PENDING', 'Payment Date': epfDryDate_(2026, 11, 12), 'Payment Amount': 625, 'Payment Mode': 'UPI', 'Payment Reference': '644000000922', 'Number of Shares Applied': 5, 'Nominee Review Status': 'PENDING', 'Nominee Review Remarks': 'REVIEW FLAGS: Nominee date of birth is missing or invalid.', 'Applicant Nominee Name': 'DRYRUN SPOUSE MADEUP', 'Applicant Nominee Relationship': 'Spouse', 'Applicant Nominee Terms Accepted': 'TRUE' }); });
    s = signIn('9000000022');
    t.check('the stopped new member can sign in again and still give the nominee', s.success && s.application.todo.payment.locked && !s.application.todo.nominee.done && s.application.todo.nominee.left.join() === 'the nominee’s date of birth', JSON.stringify(s.application && s.application.todo));
    t.ok(t.step('Reminder by email', function () { return epfAdminRemindNewMember(t.token, id2); }));
    t.check('it names the date of birth', /date of birth/.test(last().body) && last().to === 'n9000000022@example.invalid', last().body);
    epfDryBankFor_(id2);
    t.ok(t.step('Its payment verified', function () { return epfReviewNewMemberPayment(t.token, id2, 'VERIFY', '', '', ''); }));
    t.refused(t.step('Opened without the date of birth and without the tick', function () { return epfCompleteMembershipAdmission(t.token, id2, { memberId: 'CS9000000022', nomineeVerified: 'true' }); }), /date of birth/);
    r = t.step('Opened now, nominee details later', function () { return epfCompleteMembershipAdmission(t.token, id2, { memberId: 'CS9000000022', nomineeVerified: 'true', nomineeLater: 'true', edits: { hubli: 'Yes' } }); }); t.ok(r);
    const n2 = epfMemberNomineeRows_('CS9000000022', true);
    t.check('member active, nominee registered with the date blank, application says what is left', !!memberRow('CS9000000022') && n2.length === 1 && !n2[0]['Date of Birth'] && /date of birth/.test(n2[0].Remarks) && row(id2)['Nominee Review Status'] === 'INCOMPLETE');
    t.check('the welcome email asks the member for it', /Still to be given for your nominee: the nominee’s date of birth/.test(last().body), last().body);

    /* the office fills it; cash without any payment sent; nominee not allowed or not agreed */
    const id3 = refer('DRYRUN THIRD MADEUP', '9000000023', { dateOfBirth: '1991-01-02', maritalStatus: 'Single' }).recordId; accept(id3);
    const cash = t.step('Cash ₹1,150 at the office, nothing sent by the new member', function () { return epfReviewNewMemberPayment(t.token, id3, 'VERIFY', '', 'CR-DRYRUN-21', '10'); }); t.ok(cash); t.balanced(cash);
    t.check('₹1,150 into Cash in Hand', (t.journal(cash)['Cash in Hand'] || t.journal(cash)['Cash'] || {}).dr === 1150, JSON.stringify(t.journal(cash)));
    r = t.step('Opened with no nominee at all', function () { return epfCompleteMembershipAdmission(t.token, id3, { memberId: 'CS9000000023', nomineeVerified: 'true', nomineeLater: 'true', edits: { hubli: 'Yes' } }); }); t.ok(r);
    t.check('member active, no nominee row made up', !!memberRow('CS9000000023') && !epfMemberNomineeRows_('CS9000000023', true).length);
    const id4 = refer('DRYRUN FOURTH MADEUP', '9000000024', { dateOfBirth: '1992-01-02', maritalStatus: 'Married' }).recordId; accept(id4);
    s = signIn('9000000024'); token = s.token;
    r = t.step('A married applicant names the father', function () { return epfNewMemberSaveStep(token, 'nominee', Object.assign({}, father, { nomineeDob: '1960-02-29' })); }); t.ok(r);
    t.check('saved, and the spouse is asked for', !r.result.application.todo.nominee.done && /spouse/i.test(r.result.application.todo.nominee.left.join()), JSON.stringify(r.result.application.todo.nominee));
    r = t.step('A minor nominee without a guardian', function () { return epfNewMemberSaveStep(token, 'nominee', Object.assign({}, father, { nomineeDob: '2015-02-03' })); });
    t.check('the guardian is asked for', /guardian/.test(r.result.application.todo.nominee.left.join()));
    const text = 'Payment successful\n₹625\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: DRYRUN FOURTH\n14 Nov 2026, 10:15 am\nUPI transaction ID\n644000000924\nGoogle Pay';
    r = t.step('Only the receipt is sent', function () { return epfNewMemberSaveStep(token, 'payment', { numberOfShares: '5', proofFile: { text: text } }); }); t.ok(r);
    t.check('date and reference are taken from the receipt', r.result.application.paid === '2026-11-14' && r.result.application.reference === '644000000924' && r.result.application.todo.payment.done && !r.result.read.flags.length, JSON.stringify(r.result.read));
    epfDryBankFor_(id4);
    const p4 = epfReviewNewMemberPayment(t.token, id4, 'VERIFY', '', '', '');
    r = t.step('Office corrects the nominee from its records and opens the membership', function () { return epfCompleteMembershipAdmission(t.token, id4, { memberId: 'CS9000000024', nomineeVerified: 'true', edits: { hubli: 'Yes', nomineeName: 'DRYRUN WIFE MADEUP', nomineeRelationship: 'Spouse', nomineeDob: '1993-05-06' } }); }); t.ok(r);
    t.check('the correction is registered and noted with the administrator', p4.success && epfMemberNomineeRows_('CS9000000024', true)[0]['Nominee Name'] === 'DRYRUN WIFE MADEUP' && /DRYRUN-ADMIN.*FATHER MADEUP → DRYRUN WIFE MADEUP/.test(row(id4)['Office Corrections']), row(id4)['Office Corrections']);
    const dup = epfDryRunNewMemberDuplicate_(t, refer, accept, signIn);
    t.check('two accepted applications with one mobile number still open (the one with payment details)', dup, '');
  } finally { epfGenerateMembershipWelcomePdf_ = keepPdf; epfNmReceipt_ = keepReceipt; }
}
function epfDryRunNewMemberDuplicate_(t, refer, accept, signIn) {
  const a = refer('DRYRUN TWICE MADEUP', '9000000025').recordId; accept(a);
  epfNmSet_(epfNmFind_(a), { 'Payment Intimation Status': 'INCOMPLETE' });
  epfDrySeed_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, { 'Application ID': 'MA-DRYRUN-2', 'Application Type': 'REFERRAL', 'Applicant Name': 'DRYRUN TWICE MADEUP', 'Mobile Number': '9000000025', 'Email ID': 'n9000000025@example.invalid', 'Final Approval Status': 'ACCEPTED_PENDING_PAYMENT' });
  epfCacheDirty_();
  const s = signIn('9000000025');
  return s.success && s.application.id === a;
}

// One joining form, provisional membership (24-12-2026).
function epfDryScProvisionalMember_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, mob = '9000000031', M = 'CS' + mob, keepPdf = epfGenerateMembershipWelcomePdf_, keepReceipt = epfNmReceipt_;
  const row = function (id) { epfCacheDirty_(); return epfReadTable_(S.MEMBERSHIP_APPLICATIONS, true).records.find(function (r) { return r['Application ID'] === id; }); };
  const memberRow = function (id) { epfCacheDirty_(); return epfGetMemberRecord_(id); };
  const last = function () { return EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1] || {}; };
  const refer = function (name, mobile, more) { return epfCreateMembershipApplication_({ memberId: A }, Object.assign({ applicantName: name, mobile: mobile, email: 'n' + mobile + '@example.invalid', declaration: 'true', previousDepartment: 'No', previousMembership: 'No' }, more || {}), 'referral'); };
  const accept = function (id) { return epfReviewMembershipApplication(t.token, id, 'APPROVE', ''); };
  const signIn = function (mobile) { const f = epfGatewayAcceptedApplication_(mobile); epfCache_().remove('EPF_NEW_MEMBER_OTP_' + epfHash_(f.id.toLowerCase() + '|' + f.email.toLowerCase()) + '_SENT'); epfCache_().remove(epfOtpGuardKey_('SEND_NEW_MEMBER', f.email) + '_C'); epfGatewayStartNewMember(mobile); const code = (String(last().body).match(/code is: (\d{6})/) || [])[1]; return epfGatewayVerifyNewMember(mobile, code); };
  const file = function (amount, day, ref, to) { return { text: 'Payment successful\n₹' + amount + '\nTo: ' + (to || 'EPF EMPLOYEES CO OP CREDIT SOCIETY') + '\nFrom: DRYRUN JOINER MADEUP\n' + day + ' Nov 2026, 10:15 am\nUPI transaction ID\n' + ref + '\nGoogle Pay' }; };
  const own = { name: 'DRYRUN JOINER MADEUP', birth: '1996-04-12', marital: 'Single', employee: '', designation: 'SSA', office: 'Hubballi', joined: '2026-01-05', hubli: 'Yes' };
  const father = { nomineeName: 'DRYRUN FATHER MADEUP', nomineeRelationship: 'Father', nomineeDob: '1960-02-29', nomineeGender: 'Male', nomineeMobile: '9000000091', nomineeEmail: 'father@example.invalid', nomineeAddress: 'Made-up street 1', nomineeTermsAccepted: 'true' };
  const untouched = function (res) { return [S.JOURNAL, S.RECEIPTS, S.SHARE_TRANSACTIONS].every(function (n) { return !t.added(res, n).length; }); };
  const plainDates = function (v) { return !(function deep(x) { return x && typeof x === 'object' && (Object.prototype.toString.call(x) === '[object Date]' || Object.keys(x).some(function (k) { return deep(x[k]); })); })(v); };
  const salt = 'A'.repeat(22), verifier = 'A'.repeat(43);
  const auditor = function (fn) { const keep = epfAuditRun_; epfAuditRun_ = function (token, who, f) { return f({ userId: 'DRYRUN-AUDITOR', role: 'AUDITOR' }); }; try { return fn(); } finally { epfAuditRun_ = keep; } };
  const ticks = { checks: EPF_AUDIT_CHECKS_.map(function (c) { return c.id; }), remark: 'Dry run: agrees with the bank statement.' };
  try {
    epfGenerateMembershipWelcomePdf_ = function () { return { getUrl: function () { return 'https://example.invalid/letter'; }, getBlob: function () { return {}; }, addViewer: function () {} }; };
    epfNmReceipt_ = function (f) { return { url: 'https://example.invalid/receipt', read: epfParsePaymentReceipt_(f.text), payee: epfPayeeCheck_(f.text), payer: epfReceiptName_(f.text, 'PAYER') }; };
    epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN ALPHA MADEUP', { 'Marital Status': 'Married', 'Residential Address': 'Old made-up address' }); });

    /* referral, nominee details optional again */
    const ref = t.step('ALPHA refers, with a nominee name already known', function () { return refer('DRYRUN JOINER MADEUP', mob, { nomineeName: 'DRYRUN FATHER MADEUP', nomineeRelationship: 'Father', nomineeDob: '' }); }); t.ok(ref);
    const id = ref.result.recordId; accept(id);
    t.check('the nominee name waits for the new member', row(id)['Applicant Nominee Name'] === 'DRYRUN FATHER MADEUP' && row(id)['Applicant Nominee Terms Accepted'] === 'FALSE');
    let s = signIn(mob), token = s.token;
    t.check('…and is filled in the form', s.success && s.application.nomineeName === 'DRYRUN FATHER MADEUP', JSON.stringify(s).slice(0, 300));

    /* the receipt */
    let r = t.step('A receipt of an electricity bill', function () { return epfNewMemberReadReceipt(token, file('625', '10', '655000000930', 'MADEUP ELECTRICITY COMPANY')); }); t.ok(r);
    t.check('the new member is told that it is not a payment to the Society', r.result.receipt.problem === 'NOT_SOCIETY', JSON.stringify(r.result));
    r = t.step('Sent as it is with that receipt', function () { return epfNewMemberSubmit(token, 'SEND', Object.assign({ receiptRight: 'true' }, own)); });
    t.check('kept for the office, no membership opened, the reason given', r.result.success && !r.result.memberToken && !memberRow(M) && /not opened|opens after/i.test(r.result.message), JSON.stringify(r.result).slice(0, 400));
    s = signIn(mob); token = s.token;
    r = t.step('The right receipt', function () { return epfNewMemberReadReceipt(token, file('625', '10', '655000000931')); }); t.ok(r);
    const read = r.result.receipt || {};
    t.check('amount, date and reference are read; 5 shares; nothing typed', read.amount === 625 && read.date === '2026-11-10' && read.reference === '655000000931' && read.shares === 5 && !read.problem, JSON.stringify(read));

    /* remarks first, then as it is */
    r = t.step('Form sent without the nominee’s date of birth', function () { return epfNewMemberSubmit(token, 'CHECK', Object.assign({ receiptRight: 'true' }, own, father, { nomineeDob: '' })); }); t.ok(r);
    t.check('the remark is shown, nothing is sent, everything typed is kept', r.result.remarks.length === 1 && /date of birth/.test(r.result.remarks[0]) && !r.result.sent && !memberRow(M) && row(id)['Designation'] === 'SSA', JSON.stringify(r.result.remarks));
    r = t.step('Sent as it is', function () { return epfNewMemberSubmit(token, 'SEND', Object.assign({ receiptRight: 'true' }, own, father, { nomineeDob: '' })); }); t.ok(r);
    const mt = r.result.memberToken, st = r.result.state || {};
    t.check('membership registered at once, provisional, signed in as the member', !!mt && memberRow(M)['Membership Status'] === 'Provisional' && !memberRow(M)['Date of Admission'] && r.result.displayName === 'DRYRUN JOINER MADEUP', JSON.stringify(r.result).slice(0, 500));
    t.check('SPAN with 5 shares subject to bank check; loan one year after acceptance; what is left is named', st.provisional && st.span === 'SPAN-' + mob && st.shares === 5 && st.payment.state === 'PROVISIONAL' && /one year after/.test(st.loan) && /date of birth/.test(st.todo.join()), JSON.stringify(st));
    t.check('nothing in the books; no date object in the answer', untouched(r) && plainDates(r.result));
    t.check('flags: membership, payment, details and nominee red', st.flag === 'PROVISIONAL' && st.payFlag === 'PROVISIONAL' && epfFlagFields_(M).membership === 'PROVISIONAL' && Object.keys(epfFlagFields_(M).profile).length > 3, JSON.stringify([st.flag, st.payFlag, epfFlagFields_(M)]));
    t.check('email: provisional, Member ID, what is still to be given', /provisional/.test(last().subject) && last().body.indexOf(M) > 0 && /date of birth/.test(last().body), last().body);

    /* password and login */
    r = t.step('The new member makes a password', function () { return epfNewMemberSetPassword(mt, salt, verifier, EPF_MEMBER_PASSWORD_ITERATIONS_); }); t.ok(r);
    t.refused(t.step('A second time without a code', function () { return epfNewMemberSetPassword(mt, salt, verifier, EPF_MEMBER_PASSWORD_ITERATIONS_); }), /over|already set/);
    t.check('login with the mobile number is open; password known', !!epfMemberLoginContext_(mob).member && !!epfMemberPasswordRecord_(M) && epfGatewayCheckMobile(mob).status === 'ready', JSON.stringify(epfGatewayCheckMobile(mob)));
    const view = epfPvView_(M);
    t.check('the shares show in the account as provisional, the balance held stays 0', view.items.length === 1 && view.shares.shares === 5 && epfShareBalance_(M).shares === 0, JSON.stringify(view).slice(0, 400));
    t.check('no loan and no surety while provisional', epfGetMyMembershipState(mt).state.provisional && String(memberRow(M)['Membership Status']).toLowerCase() !== 'active');
    t.refused(t.step('Update My Details points to the joining form', function () { return epfSubmitPortalAction(mt, 'MEMBER', 'member-details-update', { detailsUpdateConfirmation: 'true', residentialAddress: 'x' }); }), /joining form/);
    r = t.step('The date of birth is added after the login', function () { return epfNewMemberSubmit(mt, 'CHECK', father); }); t.ok(r);
    t.check('nothing more to give; one member row, one application', r.result.sent && !r.result.remarks.length && row(id)['Nominee Review Status'] === 'PENDING' && epfReadTable_(S.MEMBERS, true).records.filter(function (m) { return m['Member ID'] === M; }).length === 1, JSON.stringify(r.result).slice(0, 300));

    /* bank statement: found, not accepted by itself */
    epfDryBankLine_({ date: epfDryDate_(2026, 11, 10), amount: 625, ref: '655000000931', narration: 'UPI/CR/655000000931/DRYRUN JO/MADEUPBANK/madeup@ybl' });
    epfDrySeed_('Statement Upload Log', { 'Bank Ledger Name': 'Punjab National Bank A/c', 'From Date': epfDryDate_(2026, 10, 1), 'To Date': epfDryDate_(2026, 11, 12), 'Uploaded At': new Date(), 'Staged Rows': 1 }, epfDryArchive_()); epfCacheDirty_(); epfDrySnapshot_();
    r = t.step('Bank statement has the payment', function () { return epfAdminAcceptMatchedPayments(t.token); }); t.ok(r);
    t.check('marked as found, still provisional, nothing accepted by itself', row(id)['Bank Check'] === 'FOUND' && row(id)['Payment Intimation Status'] === 'PENDING' && untouched(r) && /Membership Applications/.test(r.result.message) && /administrator accepts it next/.test(epfPmState_(M).payment.text), r.result.message);
    const pay = t.step('Administrator accepts the payment', function () { return epfReviewNewMemberPayment(t.token, id, 'VERIFY', '', '', ''); }); t.ok(pay); t.balanced(pay);
    t.check('the member sees: accepted, the Audit Cell confirms next', epfPmState_(M).payment.state === 'ACCEPTED' && /You can apply for a loan from/.test(epfPmState_(M).loan), JSON.stringify(epfPmState_(M)));
    const key = String(t.added(pay, S.JOURNAL)[0].fields['Journal Entry ID']);
    r = t.step('Audit Cell confirms it', function () { return auditor(function () { return epfAdminAuditVerify('', key, ticks); }); }); t.ok(r);
    t.check('the member sees: confirmed by the Audit Cell', epfPmState_(M).payment.state === 'CONFIRMED' && epfPmState_(M).payFlag === 'ADMIN2' && epfPmState_(M).flag === 'PROVISIONAL', JSON.stringify(epfPmState_(M).payment));

    /* the administrator confirms the membership */
    epfDrySetup_(t, function () { epfNmSet_(epfNmFind_(id), { 'Payment Review Date': epfDryDate_(2026, 11, 20) }); });
    const page = epfGetMembershipAdmissionDetails(t.token, id);
    const open = t.step('Administrator confirms the membership', function () { return epfCompleteMembershipAdmission(t.token, id, { memberId: M, nomineeVerified: 'true', edits: page.edit }); }); t.ok(open);
    const m = memberRow(M);
    t.check('the same row is Active, admitted on the day the payment was accepted; 5 shares; nominee registered', m['Membership Status'] === 'Active' && epfNmIso_(m['Date of Admission']) === '2026-11-20' && epfShareBalance_(M).shares === 5 && epfMemberNomineeRows_(M, true).length === 1 && epfReadTable_(S.MEMBERS, true).records.filter(function (x) { return x['Member ID'] === M; }).length === 1, JSON.stringify(m));
    const end = epfPmState_(M);
    t.check('badge: confirmed; loan date one year later or two years of EPFO service; shares counted once', end && !end.provisional && end.flag === 'ADMIN1' && epfFlagFields_(M).nominees[0] === 'ADMIN1' && /05-01-2028/.test(end.loan) && !epfPvView_(M).items.length, JSON.stringify(end));
    t.check('the member’s password still works', !!epfMemberPasswordRecord_(M));
    epfProps_().deleteProperty(epfMemberPasswordPropertyKey_(M));

    /* outside Hubballi jurisdiction: the committee */
    const id2 = refer('DRYRUN OUTSIDE MADEUP', '9000000032').recordId; accept(id2);
    s = signIn('9000000032'); epfNewMemberReadReceipt(s.token, file('1,150', '11', '655000000932'));
    r = t.step('An employee outside Hubballi joins with ₹1,150', function () { return epfNewMemberSubmit(s.token, 'CHECK', Object.assign({ receiptRight: 'true' }, own, father, { name: 'DRYRUN OUTSIDE MADEUP', hubli: 'No', office: 'Made-up town' })); }); t.ok(r);
    t.check('only the payer’s name is remarked, or opened at once', r.result.sent || /paid/.test(r.result.remarks.join()), JSON.stringify(r.result).slice(0, 300));
    if (!r.result.sent) r = t.step('…sent as it is', function () { return epfNewMemberSubmit(s.token, 'SEND', Object.assign({ receiptRight: 'true' }, own, father, { name: 'DRYRUN OUTSIDE MADEUP', hubli: 'No', office: 'Made-up town' })); });
    t.check('provisional with 10 shares; told that the committee approves', r.result.state && r.result.state.shares === 10 && r.result.state.committee === true, JSON.stringify(r.result).slice(0, 400));
    epfDryBankFor_(id2);
    epfReviewNewMemberPayment(t.token, id2, 'VERIFY', '', '', '');
    t.refused(t.step('Confirmed without the committee', function () { return epfCompleteMembershipAdmission(t.token, id2, { memberId: 'CS9000000032', nomineeVerified: 'true' }); }), /committee/);
    r = t.step('Confirmed with the committee’s date and resolution', function () { return epfCompleteMembershipAdmission(t.token, id2, { memberId: 'CS9000000032', nomineeVerified: 'true', committeeDate: '2026-11-25', committeeResolution: 'DRY/1' }); }); t.ok(r);
    t.check('the resolution is kept', row(id2)['Committee Resolution'] === 'DRY/1' && memberRow('CS9000000032')['Membership Status'] === 'Active');

    /* an application that was already waiting when the portal is updated */
    const id3 = refer('DRYRUN WAITING MADEUP', '9000000033', { dateOfBirth: '1990-01-02', maritalStatus: 'Single' }).recordId; accept(id3);
    epfDrySetup_(t, function () { epfNmSet_(epfNmFind_(id3), { 'Payment Intimation Status': 'PENDING', 'Payment Date': epfDryDate_(2026, 11, 12), 'Payment Amount': 625, 'Payment Mode': 'UPI', 'Payment Reference': '655000000933', 'Number of Shares Applied': 5 }); });
    s = signIn('9000000033');
    r = t.step('It opens the new form and sends the rest; the payment is not asked again', function () { return epfNewMemberSubmit(s.token, 'CHECK', Object.assign({}, own, father, { name: 'DRYRUN WAITING MADEUP' })); }); t.ok(r);
    t.check('membership opened provisionally with the payment already sent', !!r.result.memberToken && r.result.state.shares === 5 && row(id3)['Payment Reference'] === '655000000933', JSON.stringify(r.result).slice(0, 400));
    const id4 = refer('DRYRUN SHORT MADEUP', '9000000034').recordId; accept(id4);
    s = signIn('9000000034'); r = t.step('A receipt of ₹500', function () { return epfNewMemberReadReceipt(s.token, file('500', '13', '655000000934')); });
    t.check('refused at the upload, not kept', !r.result.success && /shows ₹500, and the amount to join is ₹625/.test(r.result.message) && !row(id4)['Payment Proof URL'], r.result.message);
    r = t.step('…the same in the short steps', function () { return epfNewMemberSaveStep(s.token, 'payment', { numberOfShares: '5', proofFile: file('700', '13', '655000000935') }); });
    t.check('refused there too', !r.result.success && /shows ₹700/.test(r.result.message) && !row(id4)['Payment Proof URL'], r.result.message);
    r = t.step('₹500 typed by hand', function () { return epfNewMemberSubmit(s.token, 'SEND', Object.assign({ amount: '500', date: '2026-11-13', reference: '655000000934' }, own, father, { name: 'DRYRUN SHORT MADEUP' })); }); t.ok(r);
    t.check('saved for the office, not opened', !r.result.memberToken && /less than ₹625/.test(r.result.message) && !memberRow('CS9000000034'), r.result.message);
    s = signIn('9000000034'); r = t.step('An empty form changes nothing', function () { return epfNewMemberSubmit(s.token, 'SAVE', {}); });
    t.check('kept as it was', row(id4)['Applicant Nominee Terms Accepted'] === 'TRUE' && row(id4)['Applicant Name'] === 'DRYRUN SHORT MADEUP');

    /* an existing member: remark first, then as it is */
    const mk = 'dryrun-alpha-' + Date.now(); epfCache_().put('MEMBER_SESSION_' + mk, A, 900); epfPuSessionStart_(mk);
    const upd = { detailsUpdateConfirmation: 'true', residentialAddress: 'New made-up address', nomineeName: 'DRYRUN WIFE MADEUP', nomineeRelationship: 'Spouse', nomineeTermsAccepted: 'true' };
    r = t.step('ALPHA updates address and nominee, nominee not complete', function () { return epfSubmitPortalAction(mk, 'MEMBER', 'member-details-update', Object.assign({ askRemarks: 'true' }, upd)); });
    t.check('the remark comes first, nothing is recorded', r.result.success === false && r.result.canSubmitAsIs === true && !t.added(r, S.MEMBER_REQUESTS).length, JSON.stringify(r.result));
    r = t.step('…sent as it is', function () { return epfSubmitPortalAction(mk, 'MEMBER', 'member-details-update', upd); }); t.ok(r);
    t.check('the address is in use provisionally; the nominee waits, with the reason', r.result.provisional === true && memberRow(A)['Residential Address'] === 'New made-up address' && /Nominee \(/.test(r.result.message), r.result.message);
    const req = epfReadTable_(S.MEMBER_REQUESTS, true).records.pop();
    t.check('the administrator can still take it back', epfPuRequestRecord_(req).changes.some(function (c) { return c.f === 'Residential Address' && c.b === 'Old made-up address'; }), String(req['Provisional Changes']).slice(0, 300));
    r = t.step('A referral without the declaration', function () { return epfSubmitPortalAction(mk, 'MEMBER', 'referral', { askRemarks: 'true', applicantName: 'DRYRUN X', mobile: '9000000039', email: 'x@example.invalid' }); });
    t.check('asked first, nothing recorded', r.result.success === false && !t.added(r, S.MEMBER_REQUESTS).length, JSON.stringify(r.result));

    /* every member payment is provisional, found is not accepted, then audit */
    const up = epfDryUpload_(A, file('525', '14', '655000000935').text);
    const send = t.step('ALPHA sends ₹525 for shares, bank reference typed by hand', function () { return epfPaySubmit_({ memberId: A }, { pi: up.pi, amount: 525, paymentDate: '2026-11-14', reference: '655000000936', paymentMode: 'UPI', consent: 'true', payerConfirmed: 'true', primary: { purpose: 'SHARES', amount: 525 } }, ''); }); t.ok(send);
    t.check('needs an office look, yet shows in the account as provisional', send.result.provisional === true && epfPvView_(A).shares.shares === 5 && untouched(send), JSON.stringify(send.result).slice(0, 300));
    epfDryBankLine_({ date: epfDryDate_(2026, 11, 14), amount: 525, ref: '655000000936', narration: 'UPI/CR/655000000936/DRYRUN AL/MADEUPBANK/madeup@ybl' }); epfDrySnapshot_();
    const look = t.step('Statement uploaded', function () { return epfPayAfterUpload_(t.token, { success: true, message: 'Saved.' }); });
    t.check('found, but nothing accepted by itself', untouched(look) && epfPvView_(A).items.length === 1 && /Found in the Society/.test(epfPvView_(A).items[0].text), look.result.message);
    const yes = t.step('Administrator accepts it', function () { return epfReviewPaymentIntimation(t.token, up.pi, 'VERIFIED', 'Dry run: found in the bank.', 'INTIMATION'); }); t.ok(yes);
    epfCacheDirty_();
    const shown = function () { epfCacheDirty_(); return epfSmartPaymentRecent(mk).rows.find(function (x) { return x.pi === up.pi; }); };
    t.check('the member sees: accepted, Audit Cell next', shown().final === 'AUDIT' && !epfPvView_(A).items.length, JSON.stringify(shown()));
    r = t.step('Audit Cell confirms', function () { return auditor(function () { return epfAdminAuditVerify('', up.pi, ticks); }); }); t.ok(r);
    t.check('the member sees: confirmed', shown().final === 'CONFIRMED', JSON.stringify(shown()));
  } finally { epfGenerateMembershipWelcomePdf_ = keepPdf; epfNmReceipt_ = keepReceipt; }
}

// Owner, 23-12-2026: the pending boxes on Administrator Home fold, and each case opens by its radio button.
// The count shown must always be the number of cases listed; nothing is changed by looking.
function epfDryRunPendingCases() { return epfDryRunOne_('epfDryRunPendingCases'); }
function epfDryScPendingCases_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_;
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    epfDryPortalLoan_(A, { 'Application ID': '', 'Source': 'Tally account setup', 'Sanction Date': epfDryDate_(2026, 3, 5) });
    epfDryLoanApplication_('LA-DRYRUN-PENDING', B, 60000);
    epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': 'LA-DRYRUN-DONE', 'Member ID': B, 'Loan Type': 'Regular Loan', 'Application Status': 'REJECTED', 'Application Date': epfDryDate_(2026, 11, 3) });
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-PEND1', 'Member ID': B, 'Payment Date': epfDryDate_(2026, 11, 20), 'Total Amount': 525, 'Verification Status': 'PENDING' });
    epfDrySeed_(S.MEMBER_REQUESTS, { 'Request ID': 'REQ-DRYRUN-1', 'Member ID': A, 'Request Type': 'GRIEVANCE', 'Request Date': epfDryDate_(2026, 11, 21), 'Request Status': 'PENDING' });
    epfDrySeed_(S.MEMBER_REQUESTS, { 'Request ID': 'REQ-DRYRUN-2', 'Member ID': A, 'Request Type': 'GRIEVANCE', 'Request Date': epfDryDate_(2026, 11, 21), 'Request Status': 'APPROVED' });
    epfDrySeed_('Member Detail Intake', { 'Request': 'MD-DRYRUN-1', 'Member ID': A, 'Email': 'alpha@example.invalid', 'Stage': 'Correction requested', 'Updated': epfDryDate_(2026, 11, 22), 'Revision': 1, 'Details': JSON.stringify({ name: 'DRYRUN ALPHA MADEUP' }) });
    epfDrySeed_(EPF_LEGACY_LOAN_CASES_, { 'Case ID': 'LLC-DRYRUN-1', 'Member ID': B, 'Member Name': 'DRYRUN BETA MADEUP', 'Proposed Loan Account ID': 'PLAN-9000000002', 'Case Status': 'SIGNED_PENDING_ADMIN_REVIEW' });
    epfDrySeed_(EPF_LEGACY_LOAN_CASES_, { 'Case ID': 'LLC-DRYRUN-2', 'Member ID': A, 'Member Name': 'DRYRUN ALPHA MADEUP', 'Proposed Loan Account ID': 'PLAN-9000000099', 'Case Status': 'PENDING_MEMBER_REVIEW' });
    epfDrySeed_(EPF_FINANCE_SHEETS_.REVIEW, { 'Review ID': 'REV-DRYRUN-1', 'Import Type': 'vouchers', 'Source File': 'madeup.xlsx', 'Ledger Name': 'MADEUP LEDGER', 'Transaction Date': epfDryDate_(2026, 5, 4), 'Voucher Type': 'Receipt', 'Voucher Number': '77', 'Amount': 1250, 'DrCr': 'Cr', 'Status': 'PENDING', 'Created At': epfDryDate_(2026, 12, 1) });
  });
  const still = function (step) { return !step.changes.some(function (c) { return c.added.length || c.changed.length || c.removed; }); };
  const noDates = function (v) { return v == null || typeof v !== 'object' ? true : !(v instanceof Date) && Object.keys(v).every(function (k) { return noDates(v[k]); }); };
  const sum = t.step('Society actions awaiting attention, with the cases of each queue', function () { return epfGetAdminPendingActionSummary(t.token); }); t.ok(sum);
  const queue = function (label) { return (sum.result.items || []).find(function (x) { return x.label.indexOf(label) === 0; }) || { cases: [] }; };
  t.check('every count is the number of cases listed, and they add up to the total', sum.result.items.length > 0 && sum.result.items.every(function (x) { return x.count === x.cases.length && x.count > 0; }) && sum.result.total === sum.result.items.reduce(function (n, x) { return n + x.count; }, 0), JSON.stringify(sum.result).slice(0, 500));
  const pay = queue('Payment intimations').cases.find(function (c) { return c.id === 'PI-DRYRUN-PEND1'; });
  t.check('the payment has its number, member, amount, date and flag', pay && pay.name === 'DRYRUN BETA MADEUP' && /₹525/.test(pay.what) && pay.date === '20-11-2026' && 'flag' in pay, JSON.stringify(pay));
  t.check('only the open request is listed', queue('Member requests').cases.filter(function (c) { return /DRYRUN/.test(c.id); }).map(function (c) { return c.id; }).join() === 'REQ-DRYRUN-1', JSON.stringify(queue('Member requests')));
  t.check('member details: the name comes from the form', queue('New member').cases.some(function (c) { return c.id === 'MD-DRYRUN-1' && c.name === 'DRYRUN ALPHA MADEUP' && c.what === 'Correction requested'; }), JSON.stringify(queue('New member')));
  t.check('the loan ready to pay out is listed, the rejected one is not', queue('Loan sanction').cases.some(function (c) { return c.id === 'LA-DRYRUN-PENDING'; }) && JSON.stringify(sum.result).indexOf('LA-DRYRUN-DONE') < 0);
  t.check('the signed historical loan is listed; the one waiting for the member is not a Society action', queue('Historical').cases.map(function (c) { return c.id; }).join() === 'LLC-DRYRUN-1', JSON.stringify(queue('Historical')));
  const old = t.step('Historical loan box', function () { return epfGetLegacyLoanAdminStatus(t.token); }); t.ok(old);
  const g = old.result.groups || {}, a = old.result.actionSummary || {};
  t.check('its three lists agree with its counts', (g.prepare || []).length === a.toPrepare && g.society.length === a.signed + a.corrections + a.deliveryFailed && g.member.length === a.awaitingMember, JSON.stringify([a, g]).slice(0, 500));
  t.check('the loan opened from Tally is to be prepared, with its balance', (g.prepare || []).some(function (c) { return c.member === A && /PLAN-9000000001/.test(c.what) && /1,00,000/.test(c.what); }), JSON.stringify(g.prepare));
  t.check('the one waiting for the member is listed', g.member.length === 1 && g.member[0].id === 'LLC-DRYRUN-2');
  const map = t.step('Mapping and reconciliation cases', function () { return epfAdminGetMappingActionList(t.token, 'ALL', 0); }); t.ok(map);
  const row = (map.result.rows || []).find(function (x) { return x.id === 'REV-DRYRUN-1'; });
  t.check('a preview never accepted is "Tally pending review", with its details', row && row.category === 'Tally pending review' && row.facts.some(function (f) { return f[0] === 'Amount' && f[1] === '1250'; }) && row.facts.some(function (f) { return f[0] === 'Preview made on' && f[1] === '2026-12-01'; }), JSON.stringify(row));
  t.check('the historical loans are counted there too', map.result.counts['Legacy loan completion'] === a.toPrepare + a.signed + a.corrections + a.deliveryFailed, JSON.stringify(map.result.counts));
  t.check('no date objects reach the browser', noDates(sum.result) && noDates(old.result) && noDates(map.result));
  t.check('nothing is changed by looking', still(sum) && still(old) && still(map));
  // Confirm active membership: whose case it is (owner, 26-12-2026).
  const C = 'CS9000000031', noId = 'CS9000000032';
  epfDrySetup_(t, function () {
    epfDrySeed_(S.MEMBERS, { 'Member ID': C, 'Full Name': 'DRYRUN GAMMA MADEUP', 'Mobile Number': '9000000031', 'Membership Status': '', 'Date of Admission': epfDryDate_(2021, 4, 1) });
    epfDrySeed_(S.MEMBERS, { 'Member ID': noId, 'Full Name': 'DRYRUN TWIN ONE', 'Mobile Number': '9000000032', 'Membership Status': '' });
    epfDrySeed_(S.MEMBERS, { 'Member ID': noId, 'Full Name': 'DRYRUN TWIN TWO', 'Mobile Number': '9000000032', 'Membership Status': '' });
    epfDrySeed_(S.MEMBERS, { 'Member ID': 'CLM-0099', 'Full Name': 'DRYRUN CLOSED MADEUP', 'Membership Status': '' });
  });
  const wait = t.step('Members without a membership status', function () { return epfAdminMembersWithoutStatus(t.token, ''); }); t.ok(wait);
  const gamma = (wait.result.members || []).find(function (m) { return m.memberId === C; });
  t.check('the member is named, with number and admission date; a closed member and an active one are not listed', gamma && gamma.name === 'DRYRUN GAMMA MADEUP' && gamma.mobile === '9000000031' && gamma.admitted === '01-04-2021' && !wait.result.members.some(function (m) { return m.memberId === 'CLM-0099' || m.memberId === A; }), JSON.stringify(wait.result));
  const home = epfGetAdminPendingActionSummary(t.token).items.find(function (x) { return x.label === 'Active membership to confirm'; });
  t.check('the same members are in the pending work, by name', home && home.cases.length === wait.result.members.length && home.cases.some(function (c) { return c.member === C && c.name === 'DRYRUN GAMMA MADEUP'; }), JSON.stringify(home));
  t.check('a mobile number shows whom it belongs to, with the status', (function () { const f = epfAdminMembersWithoutStatus(t.token, '9000000001').found; return f.length === 1 && f[0].memberId === A && f[0].status === 'Active'; })());
  const refuses = function (id, name) { try { confirmMissingMemberStatus(t.token, id, name); return ''; } catch (e) { return String(e.message); } };
  t.check('nothing is recorded without a member, for another name, or when two rows have the ID', /Choose the member/.test(refuses('', '')) && /has changed/.test(refuses(C, 'SOMEBODY ELSE')) && /2 rows/.test(refuses(noId, 'DRYRUN TWIN ONE')) && epfAdminMembersWithoutStatus(t.token, '').members.length === wait.result.members.length);
  const did = t.step('Record as active', function () { return { success: true, message: confirmMissingMemberStatus(t.token, C, 'DRYRUN GAMMA MADEUP') }; });
  t.check('recorded for that member, who leaves the list; the answer and the Audit Log name the member', /DRYRUN GAMMA MADEUP \(CS9000000031\)/.test(did.result.message) && !epfAdminMembersWithoutStatus(t.token, '').members.some(function (m) { return m.memberId === C; }) && epfReadTable_('Audit Log', false).records.some(function (r) { return String(epfReadCell_(r, 'Member ID')) === C && /GAMMA/.test(String(epfReadCell_(r, 'Action Performed'))); }), did.result.message);
}

/* ---------------- Smart Loan (24-12-2026) ---------------- */

function epfDryRunEasyLoan() { return epfDryRunOne_('epfDryRunEasyLoan'); }

function epfDryScEasyLoan_(t) {
  const A = 'CS9000000001', B = 'CS9000000002', C = 'CS9000000003', S = EPF_PORTAL_SHEETS, APPS = S.LOAN_APPLICATIONS, CONS = APP_CONFIG.SHEETS.LOAN_CONSENTS, J = S.JOURNAL, now = new Date();
  const days = function (n) { return new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); };
  const tok = {}, ID = 'ZZ120489000000001';
  let token2, plan;
  const nominee = function (id, i) { epfDrySeed_(S.NOMINEES, { 'Member ID': id, 'Nominee ID': 'NOM-EZ-' + i, 'Nominee Name': 'DRYRUN NOMINEE ' + i + ' MADEUP', 'Gender': 'Female', 'Date of Birth': epfDryDate_(1990, 1, 1), 'Relationship': 'Spouse', 'Mobile Number': '900000009' + i, 'Email ID': 'nominee' + i + '@example.invalid', 'Nominee Share Percentage': 100, 'Nominee Status': 'ACTIVE' }); };
  epfDrySetup_(t, function () {
    token2 = epfDryAdminToken_('DRYRUN-ADMIN-2');
    const base = { 'Loan Outstanding Balance': 0, 'Loan Outstanding As Of Date': epfDryDate_(2026, 9, 30), 'Date of Retirement': epfDryDate_(2049, 4, 30), 'Date of Birth': epfDryDate_(1989, 4, 12), 'Date of Admission': epfDryDate_(2022, 5, 1), 'Opening Share Balance': 1000, 'Basic Salary': 36500 };
    // Alpha joined EPFO 14 months ago, with earlier service elsewhere; no loan yet.
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', Object.assign({}, base, { 'Date of Joining': days(-430), 'Employee ID': ID }));
    epfDryMember_(B, 'DRYRUN BETA MADEUP', base);
    epfDryMember_(C, 'DRYRUN GAMMA MADEUP', base);
    [A, B, C].forEach(function (id, i) {
      nominee(id, i + 1);
      tok[id] = 'DRYRUN-EZ-' + Utilities.getUuid();
      epfCache_().put('MEMBER_SESSION_' + tok[id], id, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + id); epfPuSessionStart_(tok[id]);
      EPF_DRY_RUN_.cacheKeys.push('MEMBER_SESSION_' + tok[id]);
    });
    epfDrySeed_(CONS, { 'Consent ID': 'CON-DRYRUN-0', 'Application ID': 'LA-DRYRUN-0', 'Applicant Member ID': C, 'Consent Type': 'MEMBER' });
    plan = epfDryPortalLoan_(B, { 'Last Disbursement Date': days(-300), 'Disbursement Date': days(-300), 'First Disbursement Date': days(-300), 'Outstanding As Of Date': days(-10) });
    epfDryBridge_('Portal Opening Import', { 'Ledger Name': 'FD DRYRUN GAMMA MADEUP', 'Group Name': 'Fixed Deposits', 'Member ID': C, 'Opening Dr': 0, 'Opening Cr': 100000 });
    epfDryJournal_('JRN-EZ-MONEY', { date: epfDryDate_(2026, 10, 1), sourceType: 'DRYRUN_MONEY', sourceId: 'EZ-MONEY', lines: [['Bank', 1500000, 0], ['Suspense Account', 0, 1500000]] });
    epfDrySeed_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 900000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
  });
  const noDates = function (v) { return !(v instanceof Date) && (!v || typeof v !== 'object' || Object.keys(v).every(function (k) { return noDates(v[k]); })); };
  const save = function (id, given) { epfCacheDirty_(); return epfEasyLoanSave(tok[id], given); };
  const steps = function (v) { return (v.missing || []).map(function (m) { return m.step; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(); };
  const app = function (id) { epfCacheDirty_(); return epfEzApplication_(id); };
  const cell = function (row, f) { const v = row && epfReadCell_(row, f); return v == null ? '' : v; };
  const accounts = function (step) { const out = {}; t.added(step, J).forEach(function (r) { const f = r.fields; out[f['Account Name']] = Math.round(((out[f['Account Name']] || 0) + (Number(f.Debit) || 0) - (Number(f.Credit) || 0)) * 100) / 100; }); return out; };
  const mails = function (from) { return EPF_DRY_RUN_.emails.slice(from); };
  const monthKey = epfPreviousMonthKey_(Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM')), monthName = epfMonthKeyLabel_(monthKey);

  // 1. The salary slip (made-up words in the order a PDF gives them).
  const slipText = function (month, id) { return 'EMPLOYEES PROVIDENT FUND ORGANISATION\nSALARY SLIP FOR ' + month.toUpperCase() + '\nNAME : DRYRUN ALPHA MADEUP [' + (id || ID) + ']\nDESIGNATION : SSSA   PRAN 000000000000\nLevel : 6 ~ 2\nBASIC PAY 36500.00\nDA 21900.00\nTOTAL PAYMENT 71,729.00\nTOTAL DEDUCTIONS 6,330.00\nNET SALARY 65,399.00'; };
  const p = epfEzParseSlip_(slipText('November 2026'));
  t.check('salary slip read: month, ID, name, designation, level and cell, basic, gross, deductions, net', p.month === '2026-11' && p.employeeId === ID && p.name === 'DRYRUN ALPHA MADEUP' && p.designation === 'SSSA' && p.level === '6' && p.cell === 2 && p.basic === 36500 && p.gross === 71729 && p.deduction === 6330 && p.net === 65399, JSON.stringify(p));

  const ocr = epfOcrProofFileText_, store = epfSaveLoanSalarySlip_, proof = epfSavePaymentProof_, read = epfReadProofText_, url = ScriptApp.getService;
  let ocrText = '', receipt = '', files = 0;
  epfOcrProofFileText_ = function () { return ocrText; };
  epfSaveLoanSalarySlip_ = function () { return 'https://drive.google.com/file/d/DRYRUNSLIP0001/view'; };
  epfSavePaymentProof_ = function () { return 'https://drive.google.com/file/d/DRYRUNFILEZ0' + (++files) + '/view'; };
  epfReadProofText_ = function () { return receipt; };
  try {
    // 2. Alpha, first look.
    const open = t.step('Alpha opens Smart Loan', function () { return epfEasyLoanOpen(tok[A]); });
    t.ok(open);
    const v0 = open.result, type = function (v, k) { return v.types.find(function (x) { return x.kind === k; }); };
    t.check('looking creates nothing and carries no date object', !t.added(open, EPF_EZ_DRAFTS_).length && noDates(v0));
    t.check('no deposit: the loan against deposit is not open, and the reason is given', !type(v0, 'DEPOSIT').open && /No fixed deposit/.test(type(v0, 'DEPOSIT').why.join()), JSON.stringify(v0.types));
    t.check('festival loan is open without service conditions', type(v0, 'FESTIVAL').open, JSON.stringify(type(v0, 'FESTIVAL')));
    let v = save(A, { kind: 'REGULAR' });
    t.check('regular loan chosen: 14 months of service are not enough by themselves', v.success && /two years/.test((v.missing[0] || {}).text), JSON.stringify(v.missing || v.message));
    v = save(A, { prior: 'Yes', priorDept: 'State Government', priorFrom: '2020-01', priorTo: '2021-06' });
    t.check('with the earlier service declared, the two years are met', v.success && !/two years/.test(JSON.stringify(v.missing)), JSON.stringify(v.missing || v.message));

    ocrText = slipText(monthName, 'ZZ010190000000009');
    const other = epfEasyLoanSalarySlip(tok[A], { name: 'slip.pdf' });
    t.check('another person’s slip is refused', other.success === false && /another person/.test(other.message), JSON.stringify(other.message));
    ocrText = slipText('March 2026');
    const old = epfEasyLoanSalarySlip(tok[A], { name: 'slip.pdf' });
    t.check('a slip of another month is refused', old.success === false && /is for March 2026/.test(old.message), old.message);
    ocrText = slipText(monthName); epfCacheDirty_();
    v = epfEasyLoanSalarySlip(tok[A], { name: 'slip.pdf' });
    t.check('the right slip is read and shown', v.success && v.d.slip.basic === 36500 && v.d.slip.net === 65399, JSON.stringify(v.d && v.d.slip || v.message));
    t.check('gross less deductions must be the net salary', save(A, { slip: { net: 60000 } }).success === false);
    v = save(A, { caseHas: 'No', banksHas: 'Yes', banks: [{ bank: 'State Bank of India', purpose: 'Housing loan', emi: EPF_EZ_BANK_EMI_[1] }], purpose: 'Education purpose', amount: 1200000 });
    t.check('more than the member can take is stopped, with the limit', v.success && v.f.over && /more than the/.test(JSON.stringify(v.missing)), JSON.stringify(v.f || v.message));
    v = save(A, { amount: 250000, mode: 'TERM', months: 48 });
    t.check('₹2,50,000 for 48 months: fresh loan, fee ₹300, EMI worked out', v.success && v.f.type === 'Fresh loan' && v.f.fee === 300 && v.f.emi === 6200 && v.fee.due === 300, JSON.stringify(v.f || v.message));
    t.check('the preview is there; the fee and the consents are still open', v.preview && steps(v) === 'consent,fee', steps(v));

    // 3. The fee, before any sanction.
    const pay = function (amount, ref) { return 'Payment successful\n₹' + amount + '\nTo: EPF EMPLOYEES CO OP CREDIT SOCIETY\nFrom: DRYRUN ALPHA MADEUP\n' + Utilities.formatDate(now, 'Asia/Kolkata', 'dd MMM yyyy') + ', 00:05 am\nUPI transaction ID\n' + ref + '\nGoogle Pay'; };
    const file = function () { return { name: 'r' + files + '.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,' + Utilities.base64Encode(receipt) }; };
    receipt = pay('200', '650000000001');
    const low = epfEasyLoanReceipt(tok[A], file());
    t.check('a receipt for another amount is refused at once', low.success === false && /₹200/.test(low.message) && /₹300/.test(low.message), low.message);
    const feePay = function (id, amount, ref) {
      receipt = pay(amount, ref); epfCacheDirty_();
      const r = epfEasyLoanReceipt(tok[id], file());
      if (!r.success) return r;
      return epfEasyLoanPaid(tok[id], { pi: r.pi, paymentDate: r.read.date, paymentMode: 'UPI', reference: r.read.reference, consent: 'true', payerConfirmed: 'true', separatePayment: 'true' });
    };
    const paid = t.step('Alpha pays the fee of ₹300 and uploads the receipt', function () { return feePay(A, '300', '650000000002'); });
    t.ok(paid);
    v = paid.result;
    t.check('the fee counts as paid, waiting for the bank; nothing in the books', v.fee && v.fee.due === 0 && v.fee.items.length === 1 && v.fee.items[0].state === 'WAITING' && !t.added(paid, J).length, JSON.stringify(v.fee || v.message));
    t.check('no loan application for the office yet', !app(v.id));
    const APA = v.id, pi = v.fee.items[0].pi;
    t.check('Loan Processing Fee of the ordinary payment screen does not offer it', !epfGetMemberPayScreen(tok[A]).options.fees.some(function (f) { return f.applicationId === APA; }));

    // 4. Surety and nominee.
    t.check('the member cannot be their own surety', save(A, { surety: A }).success === false);
    t.check('EMI date: the 5th unless another is chosen; a day outside the list is refused', /"EMI due on","The 5th/.test(JSON.stringify(v.preview || save(A, {}).preview)) && save(A, { emiDay: 28 }).success === false && /"EMI due on","The 15th/.test(JSON.stringify(save(A, { emiDay: '15' }).preview)));
    v = save(A, { surety: B });
    let mark = EPF_DRY_RUN_.emails.length;
    const ask = t.step('Emails to the surety and the nominee', function () { return epfEasyLoanSendConsents(tok[A], false); });
    t.ok(ask);
    const sent = mails(mark), keyOf = function (m) { return ((JSON.stringify(m).match(/easyLoan=([a-f0-9]{64})/) || [])[1]) || ''; };
    t.check('one email each, with the loan and the sections of the Acts', sent.length === 2 && sent.every(function (m) { return /₹2,50,000/.test(m.body) && /KCS Act, 1959, section 35/.test(m.body) && /Bye-laws of the Society apply/.test(m.body) && keyOf(m); }) && /confirmation as surety/i.test(sent[0].subject) && /sections 126 and 128/.test(sent[0].body) && /Information for the nominee/.test(sent[1].subject) && /only information/.test(sent[1].body) && /section 24/.test(sent[1].body) && !/I agree|sections 126/.test(sent[1].body), JSON.stringify(sent).slice(0, 700));
    const sKey = keyOf(sent[0]), nKey = keyOf(sent[1]);
    const info = epfEasyLoanConsentInfo(sKey);
    t.check('the link shows the loan and what is confirmed, no Member ID list or balance', info.success && info.role === 'surety' && info.duties.length === 6 && !!info.note && !/SPAN|PLAN-|deposit balance/.test(JSON.stringify(info)), JSON.stringify(info).slice(0, 400));
    t.check('a wrong key opens nothing', epfEasyLoanConsentInfo(Array(65).join('a')).success === false);
    t.check('the nominee is only informed: there is nothing to refuse', epfEasyLoanConsentAnswer(nKey, false, 'x').success === false);
    t.ok(t.step('The nominee has read the information', function () { return epfEasyLoanConsentAnswer(nKey, true, ''); })); epfCacheDirty_();
    v = epfEasyLoanOpen(tok[A]);
    t.check('the member sees the nominee’s tick, surety waiting', v.consents.map(function (c) { return c.role + c.state; }).join() === 'suretyWAITING,nomineeAGREED', JSON.stringify(v.consents));
    v = save(A, { amount: 240000 });
    t.check('amount changed: both consents are asked again', v.consents.every(function (c) { return c.state === 'NONE'; }), JSON.stringify(v.consents));
    t.check('…and the older link says so', /changed the loan details/.test(epfEasyLoanConsentInfo(sKey).message || ''));
    t.check('no code before everyone agreed', epfEasyLoanCode(tok[A]).success === false);
    const agree = function (id, no) { epfCacheDirty_(); const at = EPF_DRY_RUN_.emails.length, r = epfEasyLoanSendConsents(tok[id], true); epfCacheDirty_(); mails(at).forEach(function (m) { const k = keyOf(m); if (k) epfEasyLoanConsentAnswer(k, !(no && /surety/i.test(m.subject)), no ? 'Made-up: not now' : ''); epfCacheDirty_(); }); return r; };
    agree(A, true); epfCacheDirty_();
    t.check('a refusal is shown to the member', epfEasyLoanOpen(tok[A]).consents.some(function (c) { return c.state === 'DECLINED'; }));
    agree(A); epfCacheDirty_();
    v = epfEasyLoanOpen(tok[A]);
    t.check('everyone agreed: nothing is missing', v.missing.length === 0, JSON.stringify(v.missing));

    // 5. Code and submission.
    const codeFor = function (id) { epfCache_().remove(epfOtpGuardKey_('SEND_EASY_LOAN', id) + '_C'); const at = EPF_DRY_RUN_.emails.length, r = epfEasyLoanCode(tok[id]); return r.success ? (mails(at)[0].body.match(/ is (\d{4,8})\./) || [])[1] : r.message; };
    const code = codeFor(A);
    t.check('a wrong code submits nothing', epfEasyLoanSubmit(tok[A], '000').success === false && !app(APA));
    const sub = t.step('Alpha submits with the email code', function () { return epfEasyLoanSubmit(tok[A], code); });
    t.ok(sub);
    const a1 = app(APA);
    t.check('now it is with the office, marked Smart Loan, with slip reading and fee', cell(a1, 'Application Status') === 'PENDING_SOCIETY_SCRUTINY' && cell(a1, 'Applied Through') === 'EASY_LOAN' && Number(cell(a1, 'Requested Loan Amount')) === 240000 && /SSSA/.test(cell(a1, 'Slip Reading')) && Number(cell(a1, 'Processing Fee Paid With Application')) === 300 && epfLoanPolicyRecord_(a1), JSON.stringify(a1).slice(0, 900));
    t.check('the member’s screen is ready for the next application', !sub.result.id && sub.result.applications.some(function (x) { return x.id === APA; }), JSON.stringify(sub.result.applications));
    t.check('consent of all three is complete for the office', epfLoanEmailConsentState_(APA, A).complete, JSON.stringify(epfLoanEmailConsentState_(APA, A)));

    // 6. First administrator.
    const verify = function (tk, id, amount) { epfCacheDirty_(); return epfUpdateLoanApplicationReview(tk, id, 'VERIFY_AND_PROCESS', 'Made-up check of the papers', amount ? String(amount) : '', 'Made-up'); };
    const early = t.step('Verify before the proof of earlier service is checked', function () { return verify(t.token, APA, 200000); });
    t.check('refused, and it says what to press', early.result.success === false && /Earlier service checked/.test(early.result.message), early.result.message);
    const list = epfRunPortalAction(t.token, 'ADMIN', 'admin-verify-loans', {}), lrow = (list.rows || []).find(function (r) { return r['Application ID'] === APA; }) || {};
    t.check('the office list shows the extra lines and asks for the check', lrow._easy && lrow._easy.checkService && /waiting in Payment Verification/.test(JSON.stringify(lrow._easy.rows)) && noDates(list), JSON.stringify(lrow._easy));
    t.ok(t.step('Earlier service checked', function () { return epfAdminEasyLoanService(t.token, APA, 'Made-up relieving order seen'); }));
    const ver = t.step('First administrator verifies and sanctions ₹2,00,000', function () { return verify(t.token, APA, 200000); });
    t.ok(ver);
    t.check('sanction letter waits until the fee payment is accepted', /not accepted yet/.test(epfEzFeeWaitingText_(APA)));
    epfDryBankFor_(pi);
    const acc = t.step('Payment Verification: fee accepted', function () { epfCacheDirty_(); return epfReviewPaymentIntimation(t.token, pi, 'VERIFIED', '', 'INTIMATION'); });
    t.ok(acc);
    t.check('money kept for the member, not yet income', accounts(acc)['Member Payment Credits - Loan Processing Fee'] === -300 && !accounts(acc)['Loan Processing Fee Income'], JSON.stringify(accounts(acc)));
    epfCacheDirty_();
    t.check('the sanction letter may go now', epfEzFeeWaitingText_(APA) === '' && epfPaymentCreditBalance_(A, 'Loan Processing Fee', APA) === 300 && epfPaymentCreditBalance_(A, 'Loan Processing Fee', 'LA-OTHER') === 0);
    const terms = t.step('Sanction terms saved', function () { return epfSaveSanctionDetails(t.token, { applicationId: APA, sanctionDate: epfDryIso_(now), amount: 200000, rate: 8, months: 48, repaymentMode: 'Term (months)', moratorium: 'No', moratoriumMonths: 0, rebond: 'No' }); });
    t.ok(terms);
    // The letter itself needs Google Docs; what its sending does to the application:
    const letter = t.step('Sanction letter sent: the fee is taken', function () {
      const table = epfEnsureColumns_(APPS, ['Processing Fee Status']), row = table.records.find(function (r) { return cell(r, 'Application ID') === APA; });
      epfSetRecordFields_(table, row, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': 200000, 'Processing Fee Status': 'PENDING' });
      return epfApplyLoanProcessingFeeCredits_(A, APA, 'DRYRUN-ADMIN');
    });
    t.check('₹200 becomes fee income, ₹100 stays kept', accounts(letter)['Loan Processing Fee Income'] === -200 && cell(app(APA), 'Application Status') === 'PROCESSING_FEE_RECEIVED' && epfPaymentCreditBalance_(A, 'Loan Processing Fee', APA) === 100, JSON.stringify(accounts(letter)));

    // 7. Second administrator.
    const out = function (tk, id, ref, fund) { epfCacheDirty_(); return epfDisburseLoan(tk, id, { fundAccount: fund || 'Punjab National Bank', transferReference: ref, disbursementDate: epfDryIso_(now), balancesConfirmed: 'true' }); };
    const same = t.step('The same administrator tries to pay it out', function () { return out(t.token, APA, 'DRYRUN-EZ-1'); });
    t.check('refused: a second administrator is needed', same.result.success === false && /second administrator/.test(same.result.message) && !t.added(same, S.LOANS).length, same.result.message);
    const go = t.step('The second administrator pays it out', function () { return out(token2, APA, 'DRYRUN-EZ-2'); });
    t.ok(go);
    const loanA = epfGetMemberLoans_(A)[0];
    t.check('loan on PLAN, and the ₹100 of fee beyond the sanction is paid into it', cell(loanA, 'Loan Account ID') === 'PLAN-9000000001' && Number(cell(loanA, 'Outstanding Principal')) === 199900 && /₹100/.test(go.result.message) && epfPaymentCreditBalance_(A, 'Loan Processing Fee', APA) === 0, cell(loanA, 'Outstanding Principal') + ' ' + go.result.message);
    t.balanced(go);

    // 8. Beta has a running loan of ₹1,00,000, paid out more than six months ago: rebond.
    epfCacheDirty_();
    v = save(B, { kind: 'REGULAR' });
    ocrText = slipText(monthName, 'ZZ000000000000000').replace(/\[.*\]/, ''); epfCacheDirty_();
    v = epfEasyLoanSalarySlip(tok[B], { name: 'slip.pdf' });
    v = save(B, { caseHas: 'Yes', caseBrief: 'Made-up case about leave record', caseState: 'Inquiry in progress', banksHas: 'No', purpose: 'Medical emergency', amount: 120000, mode: 'EMI', emi: 6000, surety: C });
    t.check('rebond: the fee is on the old balance and the new money (₹2,20,000 → ₹300)', v.success && v.f.rebond && v.f.owed === 100000 && v.f.requested === 220000 && v.f.newMoney === 120000 && v.f.fee === 300 && v.f.emi === 6000 && v.f.months > 40, JSON.stringify(v.f || v.message));
    const payB = feePay(B, '300', '650000000003'); agree(B);
    const subB = t.step('Beta submits', function () { return epfEasyLoanSubmit(tok[B], codeFor(B)); });
    t.ok(subB);
    const APB = payB.id;
    epfDryBankFor_(payB.fee.items[0].pi); epfCacheDirty_(); epfReviewPaymentIntimation(t.token, payB.fee.items[0].pi, 'VERIFIED', '', 'INTIMATION'); epfCacheDirty_();
    mark = EPF_DRY_RUN_.emails.length;
    const rej = t.step('First administrator rejects it', function () { return epfUpdateLoanApplicationReview(t.token, APB, 'REJECTED', 'Made-up reason of the committee', '', ''); });
    t.ok(rej);
    t.check('the email tells the member to choose what happens with the fee', /choose what happens with it/.test(mails(mark).map(function (m) { return m.body; }).join()), JSON.stringify(mails(mark)).slice(0, 600));
    epfCacheDirty_();
    v = epfEasyLoanOpen(tok[B]);
    const past = v.applications.find(function (x) { return x.id === APB; });
    t.check('three choices: shares with what is still to pay, the running loan, the bank', past && past.refund.open && past.refund.amount === 300 && past.refund.shares.still === 225 && past.refund.loan === plan, JSON.stringify(past));
    const before = Number(cell(epfGetMemberLoans_(B)[0], 'Outstanding Principal')) + Number(cell(epfGetMemberLoans_(B)[0], 'Outstanding Interest'));
    const toLoan = t.step('Beta puts the ₹300 on the running loan', function () { return epfEasyLoanRefund(tok[B], APB, 'LOAN'); });
    t.ok(toLoan); t.balanced(toLoan); epfCacheDirty_();
    t.check('interest first, the rest principal; no bank or cash in the entry', accounts(toLoan)['Member Payment Credits - Loan Processing Fee'] === 300 && !accounts(toLoan)['Bank'] && !accounts(toLoan)['Punjab National Bank'], JSON.stringify(accounts(toLoan)));
    t.check('a second choice is refused', epfEasyLoanRefund(tok[B], APB, 'BANK').success === false);

    // 9. Shares and bank as the other two choices, on applications the member cancels.
    const cancelWithFee = function (ref) {
      epfCacheDirty_(); let x = save(B, { kind: 'REGULAR' }); ocrText = slipText(monthName).replace(/\[.*\]/, ''); x = epfEasyLoanSalarySlip(tok[B], { name: 'slip.pdf' });
      x = save(B, { caseHas: 'No', banksHas: 'No', purpose: 'Medical emergency', amount: 120000, mode: 'TERM', months: 36 });
      x = feePay(B, '300', ref); const id = x.id; epfCacheDirty_();
      epfDryBankFor_(x.fee.items[0].pi); epfReviewPaymentIntimation(t.token, x.fee.items[0].pi, 'VERIFIED', '', 'INTIMATION'); epfCacheDirty_();
      epfEasyLoanCancel(tok[B]); epfCacheDirty_(); return id;
    };
    const c1 = cancelWithFee('650000000004');
    const shares = t.step('Fee of a cancelled application kept for shares', function () { return epfEasyLoanRefund(tok[B], c1, 'SHARES'); });
    t.ok(shares); t.balanced(shares); epfCacheDirty_();
    t.check('₹300 kept towards 5 shares, ₹225 still to pay, payable later', /₹225/.test(shares.result.message) && Math.round(epfPpHeld_(B, 'SHARES').held) === 300 && !t.added(shares, S.SHARE_TRANSACTIONS || 'Share Transactions').length, shares.result.message);
    const c2 = cancelWithFee('650000000005');
    t.ok(t.step('Fee of another one asked back to the bank', function () { return epfEasyLoanRefund(tok[B], c2, 'BANK'); })); epfCacheDirty_();
    const wait = epfAdminEasyLoanRefunds(token2);
    t.check('it waits for the second administrator, also on Administrator Home', wait.rows.some(function (r) { return r.id === c2 && r.status === 'TO_PAY'; }) && epfAdminPendingQueues_({ userId: 'DRYRUN-ADMIN', role: 'ADMIN' }).some(function (q) { return q.action === 'admin-easy-refunds' && q.cases.length === 1; }), JSON.stringify(wait).slice(0, 400));
    const back = t.step('Refund paid from PNB', function () { return epfAdminEasyLoanRefundPaid(token2, c2, { date: epfDryIso_(now), reference: 'DRYRUN-REF-1' }); });
    t.ok(back); t.balanced(back);
    t.check('PNB pays ₹300, once', accounts(back)['Punjab National Bank'] === -300 && epfAdminEasyLoanRefundPaid(token2, c2, { date: epfDryIso_(now), reference: 'DRYRUN-REF-1' }).success === false, JSON.stringify(accounts(back)));

    // 10. Gamma: against the deposit, and the festival loan.
    epfCacheDirty_();
    v = save(C, { kind: 'DEPOSIT', caseHas: 'No', banksHas: 'No', purpose: 'Others', purposeText: 'Made-up need', amount: 95000 });
    t.check('against the deposit of ₹1,00,000: at most ₹90,000, no surety, no salary slip', v.success && v.f.max === 90000 && v.f.over && steps(v).indexOf('slip') < 0 && !v.consents.some(function (c) { return c.role === 'surety'; }), JSON.stringify(v.f || v.message));
    v = save(C, { amount: 80000, months: 24 });
    t.check('no longer than three months', v.success && !v.f.months && v.f.terms.map(function (x) { return x.months; }).join() === '1,2,3', JSON.stringify(v.f && v.f.terms || v.message));
    v = save(C, { months: 3 });
    t.check('one payment of ₹81,600 after 3 months; from where is still asked', v.f.months === 3 && v.f.emi === 81600 && /from where/.test(JSON.stringify(v.missing)), JSON.stringify([v.f, v.missing]));
    v = save(C, { repayFrom: 'OWN' });
    t.check('the preview says one payment, else adjusted with the deposit', /In one payment within 3 months/.test(JSON.stringify(v.preview)) && /adjusted with the member’s fixed deposit/.test(JSON.stringify(v.preview)) && !/a month for/.test(JSON.stringify(v.preview)), JSON.stringify(v.preview));
    const payC = feePay(C, '100', '650000000006'); agree(C);
    const subC = t.step('Gamma submits the loan against deposit', function () { return epfEasyLoanSubmit(tok[C], codeFor(C)); });
    t.ok(subC);
    const APC = payC.id; epfCacheDirty_();
    epfDryBankFor_(payC.fee.items[0].pi);
    epfReviewPaymentIntimation(t.token, payC.fee.items[0].pi, 'VERIFIED', '', 'INTIMATION');
    const verC = t.step('Verified, sanctioned, fee taken', function () {
      const r = verify(t.token, APC, 80000); if (!r.success) return r;
      epfCacheDirty_(); epfSaveSanctionDetails(t.token, { applicationId: APC, sanctionDate: epfDryIso_(now), amount: 80000, rate: 8, months: 3, repaymentMode: 'Term (months)', moratorium: 'No', moratoriumMonths: 0, rebond: 'No' }); epfCacheDirty_();
      const table = epfEnsureColumns_(APPS, ['Processing Fee Status']);
      epfSetRecordFields_(table, table.records.find(function (x) { return cell(x, 'Application ID') === APC; }), { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Processing Fee Status': 'PENDING' });
      epfApplyLoanProcessingFeeCredits_(C, APC, 'DRYRUN-ADMIN'); return r;
    });
    t.ok(verC);
    epfDryPortalLoan_(C); epfCacheDirty_(); epfDrySnapshot_();
    const goC = t.step('Paid out by the second administrator', function () { return out(token2, APC, 'DRYRUN-EZ-3'); });
    t.ok(goC); epfCacheDirty_();
    const loansC = epfGetMemberLoans_(C), dep = loansC.find(epfIsDepositLoan_), reg = loansC.find(function (r) { return !epfIsDepositLoan_(r); });
    t.check('its own account, not joined to PLAN; the PLAN loan is untouched', loansC.length === 2 && dep && !/^PLAN/.test(cell(dep, 'Loan Account ID')) && !cell(dep, 'PLAN Number') && Number(cell(dep, 'Outstanding Principal')) === 80000 && Number(cell(reg, 'Outstanding Principal')) === 100000, JSON.stringify(loansC).slice(0, 900));
    const lastDay = epfEzLastDay_(epfParseLoanDate_(now), 3), termsC = epfEzDepositTerms_(dep), dueC = epfLoanDueSnapshot_(C, dep, epfParseLoanDate_(now));
    t.check('repay by the same day three months later, in one payment, no EMI overdue', termsC && termsC.by === epfEzStamp_(lastDay) && termsC.from === 'OWN' && Number(cell(dep, 'EMI Amount')) === 81600 && epfLoanIsBulk_(dep) && !dueC.missedEmiCount, JSON.stringify([termsC, cell(dep, 'EMI Amount'), dueC.missedEmiCount]));
    t.check('the disbursement email says so', /one payment of about ₹81,600 by/.test(JSON.stringify(goC.result) + EPF_DRY_RUN_.emails.map(function (m) { return m.body; }).join()));
    const plain = epfEmiScheduleRows_(80000, 8, 3, 81600, lastDay, 'Loan Against Deposit');
    t.check('the schedule has one line', plain.length === 2 && plain[1][3] === '1600.00' && plain[1][6] === '0.00', JSON.stringify(plain));
    t.check('its regular schedule for other loans is unchanged', epfEmiScheduleRows_(80000, 8, 3, 27100, lastDay, 'Salaried Secured Loan').length === 4);
    t.check('the regular loan limit does not count it', epfCalculateLoanEligibility_(C, null).existingRegularPrincipalOutstanding === 100000);
    v = save(C, { kind: 'DEPOSIT' });
    t.check('a second one may use only what is left of the 90 %', v.success && v.f.max === 10000, JSON.stringify(v.f || v.message));
    v = save(C, { kind: 'FESTIVAL', employment: 'Retired' });
    t.check('festival loan, retired: the pension is asked; no fee, no surety, no nominee; the due date is shown', v.success && steps(v) === 'about' && v.fee.due === 0 && v.consents.length === 0 && v.festival.due === epfEzStamp_(days(45)) && v.festival.repay === 24000, JSON.stringify([v.missing, v.festival, v.message]));
    v = save(C, { pension: 31000 });
    const subF = t.step('Festival loan submitted', function () { return epfEasyLoanSubmit(tok[C], codeFor(C)); });
    t.ok(subF);
    const APF = v.id;
    t.check('second administrator only after the first verified it', /first administrator verifies/.test(out(token2, APF, 'DRYRUN-EZ-4').message));
    t.ok(t.step('First administrator verifies the festival loan', function () { epfCacheDirty_(); return epfUpdateLoanApplicationReview(t.token, APF, 'VERIFIED', 'Made-up pension paper seen'); }));
    // Only from the KCC Bank account fund (owner, 25-12-2026).
    ['Punjab National Bank', 'Cash in Hand', 'Transfer of Loan Account'].forEach(function (fund) {
      const no = t.step('Festival loan from ' + fund, function () { return out(token2, APF, 'DRYRUN-EZ-5X', fund); });
      t.refused(no, /only from the KCC Bank Account fund/);
      t.check('nothing is recorded', !t.added(no, S.LOANS).length && !t.added(no, J).length && !t.added(no, S.LOAN_FUND_REGISTER).length);
    });
    t.refused(t.step('KCC Bank Account without enough money', function () { return out(token2, APF, 'DRYRUN-EZ-5Y', 'KCC Bank Account'); }), /KCC Bank Account balance is ₹0 in the Society’s books/);
    epfDryJournal_('JRN-EZ-KCC', { date: epfDryDate_(2026, 10, 1), sourceType: 'DRYRUN_MONEY', sourceId: 'EZ-KCC', lines: [['KCC Bank Account', 50000, 0], ['Suspense Account', 0, 50000]] }); epfCacheDirty_();
    epfDrySeed_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-2', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'KCC Bank Account', 'Entry Type': 'Opening', 'Amount In': 50000, 'Amount Out': 0, 'Particulars': 'Made-up festival fund', 'Accounting Status': 'MEMO' });
    epfDrySnapshot_();
    const goF = t.step('Second administrator pays it out', function () { return out(token2, APF, 'DRYRUN-EZ-5', 'KCC Bank Account'); });
    t.ok(goF); t.balanced(goF);
    t.check('the money leaves KCC Bank only', accounts(goF)['KCC Bank Account'] === -23456 && !accounts(goF)['Punjab National Bank'], JSON.stringify(accounts(goF)));

    // 11. The loan against deposit is not repaid: adjusted with the deposit after a second approval.
    epfCacheDirty_();
    const depId = cell(dep, 'Loan Account ID'), prep = { action: 'DEPOSIT_ADJUST', target: depId, reason: 'Made-up: not repaid by the last day' };
    t.check('not before the last day', /has time to repay/.test(epfAdminPrepareCleanup(t.token, Object.assign({}, prep)).message));
    const back60 = function (sheet, fields) { epfCacheDirty_(); const table = epfReadTable_(sheet, true); table.records.filter(function (r) { return cell(r, 'Loan Account ID') === depId; }).forEach(function (r) { epfSetRecordFields_(table, r, fields); }); epfCacheDirty_(); };
    back60(S.LOAN_TRANSACTIONS, { 'Transaction Date': days(-60) }); back60(S.LOAN_ACCOUNT_LEDGER, { 'Transaction Date': days(-60) });
    back60(S.LOANS, { 'Disbursement Date': days(-60), 'First Disbursement Date': days(-60), 'Last Disbursement Date': days(-60), 'Outstanding As Of Date': days(-60), 'Repay By Date': days(5) });
    mark = EPF_DRY_RUN_.emails.length;
    const remind = t.step('Reminder five days before the last day', function () { return { success: true, sent: epfEzDepositReminders_() }; }); epfCacheDirty_();
    t.check('one email with the amount, only once', remind.result.sent === 1 && /in one payment by/.test(mails(mark)[0].body) && epfEzDepositReminders_() === 0, JSON.stringify([remind.result, mails(mark)]).slice(0, 500));
    back60(S.LOANS, { 'Repay By Date': days(-1) }); epfDrySnapshot_();
    const listD = epfAdminDepositLoans(t.token), rowD = (listD.rows || []).find(function (r) { return r.id === depId; }) || {};
    t.check('the last day is over: listed to be adjusted, also on Administrator Home', rowD.due && rowD.deposit === 100000 && Math.abs(rowD.payoff - 81052.05) < 0.02 && noDates(listD) && epfAdminPendingQueues_({ userId: 'DRYRUN-ADMIN', role: 'ADMIN' }).some(function (q) { return q.action === 'admin-deposit-loans' && q.cases.length === 1; }), JSON.stringify(listD).slice(0, 500));
    const prepD = t.step('First administrator prepares the adjustment', function () { return epfAdminPrepareCleanup(t.token, Object.assign({}, prep)); });
    t.ok(prepD); epfCacheDirty_();
    t.check('nothing is posted yet; a second preparation is refused', !t.added(prepD, J).length && epfAdminPrepareCleanup(t.token, Object.assign({}, prep)).success === false && epfAdminDecideCleanup(t.token, prepD.result.requestId, 'APPROVE', 'Made-up note').success === false);
    mark = EPF_DRY_RUN_.emails.length; epfCacheDirty_();
    const adj = t.step('Second administrator approves it', function () { return epfAdminDecideCleanup(token2, prepD.result.requestId, 'APPROVE', 'Made-up note'); });
    t.ok(adj); t.balanced(adj); epfCacheDirty_();
    const accD = accounts(adj);
    t.check('deposit down, interest and principal paid, no bank or cash', accD['Member Fixed Deposits'] === rowD.payoff && accD['Loans Receivable'] === -80000 && Math.abs(accD['Interest Income'] + 1052.05) < 0.02 && Object.keys(accD).length === 3, JSON.stringify(accD));
    const closed = epfReadTable_(S.LOANS, true).records.find(function (r) { return cell(r, 'Loan Account ID') === depId; });
    t.check('the loan is closed and the member told', cell(closed, 'Loan Status') === 'CLOSED' && Number(cell(closed, 'Outstanding Principal')) === 0 && mails(mark).length === 1 && /adjusted with your fixed deposit/.test(mails(mark)[0].body), JSON.stringify(mails(mark)).slice(0, 400));
    const allC = epfAllMemberAccounts_(), listC = (allC.rows || allC.members || allC.list || []).find(function (r) { return r.id === C; }) || {};
    t.check('the deposit is lower everywhere', Math.abs(epfEzDeposit_(C).balance - (100000 - rowD.payoff)) < 0.01 && Math.abs(Number(listC.fd) - (100000 - rowD.payoff)) < 0.01, JSON.stringify([epfEzDeposit_(C), listC.fd, Object.keys(allC)]));
    t.check('it cannot be approved or prepared twice', epfAdminDecideCleanup(token2, prepD.result.requestId, 'APPROVE', 'Made-up note').message.indexOf('Nothing was posted again') > 0 && /not found/.test(epfAdminPrepareCleanup(t.token, Object.assign({}, prep)).message));

    // 12. The ordinary application stays as it was.
    epfCacheDirty_();
    epfDryLoanApplication_('LA-DRYRUN-OLD-1', A, 40000); epfCacheDirty_();
    t.check('an application of the existing form is not touched by any of this', epfEzEligibility_({ x: 1 }, 'LA-DRYRUN-OLD-1').x === 1 && Object.keys(epfEzEligibility_({ x: 1 }, 'LA-DRYRUN-OLD-1')).length === 1 && epfEzAdminInfo_(epfEzApplication_('LA-DRYRUN-OLD-1')) === null && epfEzRejectText_('LA-DRYRUN-OLD-1', A) === '' && epfEzFeeTarget_('LA-DRYRUN-OLD-1', A) === null && epfEzExcessFee_('LA-DRYRUN-OLD-1', A, 'X', now, 'X') === '');
  } finally { epfOcrProofFileText_ = ocr; epfSaveLoanSalarySlip_ = store; epfSavePaymentProof_ = proof; epfReadProofText_ = read; }
}

/* Test members: made and removed in one press, on books of their own. */
function epfDryRunTestMembers() { return epfDryRunOne_('epfDryRunTestMembers'); }
function epfDryScTestMembers_(t) {
  const A = EPF_DRY_MEMBER_A_, S = EPF_PORTAL_SHEETS, props = PropertiesService.getScriptProperties();
  if (epfTestState_()) { t.check('left out: test members are there just now, and this check must not touch them', true); return; }
  epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); });   // a member of the Society with the same number as a test member
  const real = function () {
    return JSON.stringify([epfGetSpreadsheet_(), epfTallyBridgeSpreadsheet_()].map(function (b) {
      return b.getSheets().map(function (s) { return [s.getName(), s.getLastRow() ? s.getDataRange().getValues() : []]; });
    }));
  };
  const before = real(), names = Object.keys(props.getProperties()).length;
  const made = t.step('Create the test members', function () { return epfAdminTestMembersCreate(t.token); }).result;
  t.check('three members, two administrators, one Audit Cell, each with a link of its own', made.success && made.exists && made.members.map(function (m) { return m.code; }).join() === 'TEST001,TEST002,TEST003' && made.office.length === 3 && made.members.every(function (m) { return /[?]epfTest=[0-9a-f]{64}&as=TEST00/.test(m.url); }), JSON.stringify(made));
  if (!made.success) return;
  t.check('a second press makes nothing new', epfAdminTestMembersCreate(t.token).createdAt === made.createdAt);
  const key = made.members[0].url.match(/epfTest=([0-9a-f]{64})/)[1];
  t.check('the Society’s own books are unchanged', real() === before);
  const call = function (name) { return epfTestCall(key, name, Array.prototype.slice.call(arguments, 1)); };
  const suresh = epfTestSignIn(key, 'TEST001'), girija = epfTestSignIn(key, 'TEST002'), office = epfTestSignIn(key, 'ADMIN1'), audit = epfTestSignIn(key, 'AUDIT');
  t.check('sign-in without typing, as member, administrator and Audit Cell', suresh.portal === 'MEMBER' && suresh.displayName === 'Suresh Kamble' && office.role === 'ADMIN' && audit.role === 'AUDITOR', JSON.stringify([suresh, office, audit]));
  t.check('a test sign-in opens nothing in the Society’s portal', (function () { try { epfRequireMember_(suresh.token); return false; } catch (refused) {} try { epfRequireAdmin_(office.token); return false; } catch (refused) { return true; } })());
  t.check('nor does a Society sign-in open the test records', (function () { try { const r = call('epfAdminGetAllMemberAccounts', t.token); return !r || r.success === false; } catch (refused) { return true; } })());
  t.check('another key opens nothing', (function () { try { epfTestCall(new Array(65).join('a'), 'epfGatewayCheckMobile', ['9000000001']); return false; } catch (refused) { return true; } })());
  t.check('private and test routines cannot be called from the test page', ['epfTestFill_', 'epfAdminTestMembersRemove', 'epfDryRunAll', 'doGet', 'eval', 'Function'].every(function (n) { try { call(n, t.token); return false; } catch (refused) { return true; } }));
  const all = call('epfAdminGetAllMemberAccounts', office.token), text = JSON.stringify(all);
  t.check('the test administrator sees the three test members and nobody of the Society', text.indexOf('Girija Hegde') >= 0 && text.indexOf('Manjunath Patil') >= 0 && text.indexOf('DRYRUN ALPHA') < 0, text.slice(0, 600));
  const pay = call('epfGetMemberPayScreen', suresh.token);
  t.check('Suresh has a running loan to pay', JSON.stringify(pay).indexOf('PLAN-9000000001') >= 0, JSON.stringify(pay).slice(0, 500));
  const eligible = call('epfGetLoanEligibilityPreview', girija.token, '7', 2, 'Regular Loan');
  t.check('the loan form answers for Girija', !!eligible && eligible.success !== false, JSON.stringify(eligible).slice(0, 400));
  call('generateMemberEmailOTP', '9000000001');
  const mails = epfTestEmails(key).emails;
  t.check('the code is under Emails and was not sent', mails.length > 0 && /^\d{6}$/.test(mails[0].code) && mails[0].to === 'suresh.test@example.com' && !EPF_DRY_RUN_.emails.length, JSON.stringify([mails[0], EPF_DRY_RUN_.emails.length]));
  t.check('Manjunath can be made junior', /now joined on/.test(epfTestMakeJunior(key).message));
  t.check('after all that the Society’s books are still unchanged', real() === before);
  t.check('administrators only', epfAdminTestMembersCreate('DRYRUN-NOT-SIGNED-IN').success === false && epfAdminTestMembersRemove('DRYRUN-NOT-SIGNED-IN').success === false);
  const gone = t.step('Remove the test members', function () { return epfAdminTestMembersRemove(t.token); }).result;
  t.check('removed; the page is closed, nothing is left in the settings', gone.success && !gone.exists && epfTestSignIn(key, 'TEST001').success === false && Object.keys(props.getProperties()).length === names, JSON.stringify([gone.message, Object.keys(props.getProperties()).length, names]));
  t.check('the Society’s books are unchanged at the end', real() === before);
  t.check('they can be made again, with another key', (function () { const again = epfAdminTestMembersCreate(t.token); const ok = again.success && again.members[0].url.indexOf(key) < 0; epfAdminTestMembersRemove(t.token); return ok; })());
}

/* First password = Member ID, until the member has an own password. */
function epfDryRunFirstPassword() { return epfDryRunOne_('epfDryRunFirstPassword'); }
function epfDryScFirstPassword_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, S = EPF_PORTAL_SHEETS, props = epfProps_(), keyA = epfMemberPasswordPropertyKey_(A), keyB = epfMemberPasswordPropertyKey_(B);
  if (props.getProperty(keyA) || props.getProperty(keyB)) { t.check('the made-up numbers have no password in this portal', false); return; }
  epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDrySeed_(S.MEMBERS, { 'Member ID': 'CLM-0001', 'Full Name': 'DRYRUN CLOSED MADEUP', 'Membership Status': 'Closed' }); });
  // What the browser does with the typed password when one round is asked.
  const tryIt = function (id, typed) {
    const c = getMemberPasswordChallenge(id);
    if (!c.success) return c;
    const proof = epfMemberPasswordHmac_(epfFirstPasswordVerifier_(typed, c.salt), c.nonce + ':' + c.challengeId + ':' + c.memberId);
    return createMemberPasswordLoginSession(id, c.challengeId, proof);
  };
  const own = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature('made-up', 'verifier')).replace(/=+$/, '');
  try {
    t.check('a wrong password is refused', tryIt(A, 'CS9000000009').success === false);
    const got = t.step('Sign in with the Member ID', function () { return tryIt('9000000001', A); }), ok = got.result;
    t.check('the Member ID opens the portal of that member', ok.success && epfRequireMember_(ok.token).memberId === A, JSON.stringify(ok));
    t.check('the Audit Log keeps a line', JSON.stringify(got.changes).indexOf('first password (Member ID)') >= 0);
    t.check('it works again next time, nothing is forced', tryIt(A, A).success === true && !props.getProperty(keyA));
    t.check('own password saved', epfStoreMemberPassword_(A, 'AAAAAAAAAAAAAAAAAAAAAA', own, 600000).success);
    t.check('from now on the Member ID is refused', getMemberPasswordChallenge(A).iterations === 600000 && tryIt(A, A).success === false);
    t.check('a closed member has none', epfFirstPassword_('CLM-0001') === '');
    t.check('an administrator has none', (function () { try { return getAdminPasswordChallenge('9000000002').success === false; } catch (refused) { return true; } })());
    for (let i = 0; i < 8; i++) tryIt(B, 'CS9000000009');
    t.check('after eight wrong tries it pauses, also for the right one', /paused/.test(tryIt(B, B).message || ''));
    epfCache_().remove(epfMemberPasswordFailureKey_(B));
    epfDrySeed_(S.SETTINGS, { 'Setting Name': 'FIRST_PASSWORD', 'Setting Value': 'NO', 'Status': 'Active' }); epfCacheDirty_();
    t.check('FIRST_PASSWORD = NO switches it off', getMemberPasswordChallenge(B).code === 'PASSWORD_NOT_SET');
  } finally { props.deleteProperty(keyA); props.deleteProperty(keyB); }
}

// ---------------------------------------------------------------------------
// Which level an office sign-in has, and whose turn each waiting case is (AdminLevel.js; look only).
function epfDryRunAdminLevels() { return epfDryRunOne_('epfDryRunAdminLevels'); }
function epfDryScAdminLevels_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_;
  let two, aud;
  epfDrySetup_(t, function () {
    two = epfDryAdminToken_('DRYRUN-ADMIN-2'); aud = epfDryAuditorToken_();
    // Three different people: the made-up administrators otherwise share one email address.
    const users = epfAdminRows_();
    users.records.forEach(function (r) { const id = String(epfReadCell_(r, 'User ID')); if (/^DRYRUN-/.test(id)) epfSetRecordFields_(users, r, { 'Email ID': id.toLowerCase() + '@example.invalid', 'Full Name': 'MADEUP ' + id }); });
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    const loan = function (id, status, more) { epfDrySeed_(S.LOAN_APPLICATIONS, Object.assign({ 'Application ID': id, 'Member ID': B, 'Loan Type': 'Regular Loan', 'Application Status': status, 'Requested Loan Amount': 50000, 'Application Date': epfDryDate_(2026, 11, 3) }, more || {})); };
    loan('LA-DRYLV-NEW', 'PENDING_SOCIETY_SCRUTINY'); loan('LA-DRYLV-MORE', 'INCOMPLETE_DETAILS'); loan('LA-DRYLV-LETTER', 'PROCESSING');
    loan('LA-DRYLV-FEE', 'SANCTIONED_PENDING_PROCESSING_FEE', { 'Processing Fee Status': 'PENDING' });
    loan('LA-DRYLV-PAY', 'PROCESSING_FEE_RECEIVED');
    loan('LA-DRYLV-SMART', 'PROCESSING_FEE_RECEIVED', { 'Applied Through': EPF_EZ_VIA_, 'Verified By': 'DRYRUN-ADMIN-2', 'Processed By': 'DRYRUN-ADMIN-2' });
    loan('LA-DRYLV-SPEC', 'PENDING_SOCIETY_SCRUTINY', { 'Special Approvals Needed': 2, 'Special First Approved By': 'DRYRUN-ADMIN', 'Special Loan Status': 'PENDING_ADMIN_REVIEW' });
    loan('LA-DRYLV-FEST', 'VERIFIED', { 'Loan Type': 'Festival Advance', 'Applied Through': EPF_EZ_VIA_, 'Verified By': 'DRYRUN-ADMIN' });
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYLV-1', 'Member ID': B, 'Payment Date': epfDryDate_(2026, 11, 20), 'Total Amount': 525, 'Verification Status': 'PENDING' });
    epfDrySeed_('Member Detail Intake', { 'Request': 'MD-DRYLV-1', 'Member ID': A, 'Email': 'alpha@example.invalid', 'Stage': 'Correction requested', 'Updated': epfDryDate_(2026, 11, 22), 'Revision': 1, 'Details': '{}' });
    epfMtReqTable_();
    epfDrySeed_(EPF_MT_REQ_SHEET_, { 'Request ID': 'MCR-DRYLV-1', 'Prepared At': epfDryDate_(2026, 11, 23), 'Prepared By': 'DRYRUN-ADMIN', 'Member ID': A, 'Action': 'REORDER_EMI', 'Status': 'PENDING_APPROVAL', 'Details': '{}' });
    epfDrySeed_(EPF_MT_REQ_SHEET_, { 'Request ID': 'MCR-DRYLV-2', 'Prepared At': epfDryDate_(2026, 11, 23), 'Prepared By': 'DRYRUN-ADMIN-2', 'Member ID': B, 'Action': 'REORDER_EMI', 'Status': 'PENDING_APPROVAL', 'Details': '{}' });
    epfDrySeed_(EPF_MT_REQ_SHEET_, { 'Request ID': 'MCR-DRYLV-3', 'Prepared At': epfDryDate_(2026, 11, 23), 'Prepared By': 'DRYRUN-ADMIN', 'Member ID': B, 'Action': 'REORDER_EMI', 'Status': 'DONE', 'Details': '{}' });
  });
  const who = t.step('Level of three sign-ins, and of a wrong one', function () { return { success: true, all: [epfMyLevel(t.token, 'ADMIN'), epfMyLevel(two, 'ADMIN'), epfMyLevel(aud, 'ADMIN'), epfMyLevel('not-a-session', 'ADMIN')] }; }); t.ok(who);
  t.check('Admin-1, Admin-2 and Audit Cell are told apart; a wrong sign-in gets nothing', who.result.all.map(function (r) { return r.success ? r.label : 'none'; }).join('|') === 'Admin-1|Admin-2|Admin-2 (Audit Cell)|none', JSON.stringify(who.result));
  t.check('the name and User ID are shown', who.result.all[0].name === 'MADEUP DRYRUN-ADMIN' && who.result.all[0].userId === 'DRYRUN-ADMIN', JSON.stringify(who.result.all[0]));
  const look = function (token, name) { const s = t.step('Pending work seen by ' + name, function () { return epfGetAdminPendingActionSummary(token); }); t.ok(s); return s; };
  const one = look(t.token, 'Admin-1'), sec = look(two, 'Admin-2');
  const turn = function (s, id) { let c; (s.result.items || []).forEach(function (x) { c = c || x.cases.find(function (y) { return y.id === id; }); }); return c && c.level ? c.level.to + (c.level.mine ? '*' : '') + (c.level.can ? '' : '-') : 'missing'; };
  const table = { 'LA-DRYLV-NEW': ['1*', '1'], 'LA-DRYLV-MORE': ['M-', 'M-'], 'LA-DRYLV-LETTER': ['1*', '1'], 'LA-DRYLV-FEE': ['M-', 'M-'], 'LA-DRYLV-PAY': ['2', '2*'],
    'LA-DRYLV-SMART': ['2*', '2-'], 'LA-DRYLV-SPEC': ['2-', '2*'], 'LA-DRYLV-FEST': ['2-', '2*'], 'PI-DRYLV-1': ['1*', '1'], 'MD-DRYLV-1': ['M-', 'M-'], 'MCR-DRYLV-1': ['2-', '2*'], 'MCR-DRYLV-2': ['2*', '2-'], 'MCR-DRYLV-3': ['missing', 'missing'] };
  Object.keys(table).forEach(function (id) { const got = [turn(one, id), turn(sec, id)]; t.check(id + ': turn for Admin-1 / Admin-2 (* own step, - may not)', got.join() === table[id].join(), got.join() + ' expected ' + table[id].join()); });
  t.check('every case has its level and a reason', [one, sec].every(function (s) { return s.result.items.every(function (x) { return x.count === x.cases.length && x.cases.every(function (c) { return c.level && c.level.why; }); }); }));
  const list = t.step('The same mark on the loan list and the payment list', function () { return { success: true, loans: epfRunPortalAction(two, 'ADMIN', 'admin-process-loans', {}), pays: epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {}) }; }); t.ok(list);
  const row = function (r, field, id) { return ((r.rows || []).find(function (x) { return x[field] === id; }) || {})._Level; };
  t.check('loan list agrees with Administrator Home', (row(list.result.loans, 'Application ID', 'LA-DRYLV-PAY') || {}).mine === true && (row(list.result.loans, 'Application ID', 'LA-DRYLV-SMART') || {}).can === false, JSON.stringify(list.result.loans).slice(0, 500));
  t.check('payment list too', (row(list.result.pays, 'Intimation ID', 'PI-DRYLV-1') || {}).mine === true, JSON.stringify(list.result.pays).slice(0, 500));
  const really = t.step('What it says is what the portal does: the preparer is refused', function () { return epfAdminDecideCleanup(two, 'MCR-DRYLV-2', 'APPROVE', 'Made-up check'); });
  t.check('Admin-2 cannot approve what Admin-2 prepared', really.result.success === false, JSON.stringify(really.result));
  t.check('nothing is changed by looking', [who, one, sec, list].every(function (s) { return !s.changes.some(function (c) { return c.added.length || c.changed.length || c.removed; }); }));
}

// Office sign-ins (26-12-2026): the Audit Cell shares the mobile number of an administrator. All made up.
function epfDryRunOfficeSignIn() { return epfDryRunOne_('epfDryRunOfficeSignIn'); }
function epfDryScOfficeSignIn_(t) {
  const S = EPF_PORTAL_SHEETS, B = EPF_DRY_MEMBER_B_, SHARED = '9000000088';
  let two, aud, sent = 0;
  const user = function (id, values) { const users = epfAdminRows_(); epfSetRecordFields_(users, users.records.find(function (r) { return epfReadCell_(r, 'User ID') === id; }), values); epfCacheDirty_(); };
  const row = function (id, mail, role, access, mobile) { epfDrySeed_(S.USERS, { 'User ID': id, 'Email ID': mail, 'Mobile Number': mobile || '', 'User Role': role, 'Login Status': 'Active', 'Session Status': 'Active', 'Access Level': access }); };
  epfDrySetup_(t, function () {
    two = epfDryAdminToken_('DRYRUN-ADMIN-2'); aud = epfDryAuditorToken_();
    user('DRYRUN-ADMIN', { 'Mobile Number': SHARED, 'Email ID': 'first@example.invalid' });
    user('DRYRUN-ADMIN-2', { 'Mobile Number': '9000000089', 'Email ID': 'second@example.invalid' });
    user('DRYRUN-AUDITOR', { 'Mobile Number': SHARED, 'Email ID': 'cell@example.invalid' });
    row('DRYRUN-X', 'x@example.invalid', 'Administrator Level 2', 'Admin'); row('DRYRUN-Y', 'y@example.invalid', 'Admin / Audit Cell', 'Admin'); row('DRYRUN-Z', 'z@example.invalid', 'Admin', 'Admin 2');
    epfDryMember_(B, 'DRYRUN BETA MADEUP');
    ['1', '2'].forEach(function (n) {
      epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYSI-' + n, 'Member ID': B, 'Payment Date': epfDryDate_(2026, 12, 24), 'Submitted Date': epfDryDate_(2026, 12, 24), 'Total Amount': 525, 'Payment Type': 'Share Contribution', 'Verification Status': 'VERIFIED', 'Verified By': n === '1' ? 'DRYRUN-ADMIN' : 'DRYRUN-ADMIN-2', 'Verification Date': epfDryDate_(2026, 12, 25) });
      epfDryJournal_('JRN-DRYSI-' + n, { date: epfDryDate_(2026, 12, 24), sourceType: 'PAYMENT_INTIMATION', sourceId: 'PI-DRYSI-' + n, memberId: B, reference: '69000000097' + n, lines: [['Bank', 525, 0], ['Share Capital', 0, 500], ['Share Fee Income', 0, 25]] });
    });
    epfMtReqTable_();
    epfDrySeed_(EPF_MT_REQ_SHEET_, { 'Request ID': 'MCR-DRYSI-1', 'Prepared At': epfDryDate_(2026, 12, 24), 'Prepared By': 'DRYRUN-ADMIN', 'Member ID': B, 'Action': 'SET_PENALTY_START', 'Status': 'PENDING_APPROVAL', 'Details': '{}' });
  });
  const who = function (id, door) { return epfOfficeWho(id, door); }, ids = function (r) { return (r.choices || []).map(function (c) { return c.id + '/' + c.label; }).join() || r.message; };
  const mail = function () { return EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1] || {}; };
  t.check('Audit Cell door with the shared mobile finds the Audit Cell', ids(who(SHARED, 'AUDIT')) === 'DRYRUN-AUDITOR/Audit Cell', ids(who(SHARED, 'AUDIT')));
  t.check('Administrator door with the same mobile finds the administrator', ids(who('+91 ' + SHARED, 'ADMIN')) === 'DRYRUN-ADMIN/Admin-1', ids(who(SHARED, 'ADMIN')));
  t.check('the email is shown covered, never in full', who(SHARED, 'AUDIT').choices[0].mail === 'c•••@example.invalid');
  t.check('an administrator at the Audit Cell door is told what is missing', /not the Audit Cell/.test(who('second@example.invalid', 'AUDIT').message) && /not in Users/.test(who('nobody@example.invalid', 'ADMIN').message));
  t.check('the mobile number alone never picks one of the two silently', /more than one/i.test(generateAdminEmailOTP(SHARED).message), generateAdminEmailOTP(SHARED).message);
  const otp = t.step('Code for the Audit Cell', function () { return generateAdminEmailOTP('DRYRUN-AUDITOR'); }); t.ok(otp);
  t.check('the code goes to the email of the Audit Cell', mail().to === 'cell@example.invalid', mail().to);
  const session = createAdminLoginSession('DRYRUN-AUDITOR', (mail().body.match(/\b\d{6}\b/) || [])[0]);
  t.check('…and opens the Audit Cell', session.success && session.role === 'AUDITOR' && epfMyLevel(session.token, 'ADMIN').label === 'Admin-2 (Audit Cell)', JSON.stringify(session));
  if (session.token) EPF_DRY_RUN_.cacheKeys.push('EPF_ADMIN_SESSION_' + session.token);
  t.check('the same mobile number with another email needs no warning', epfMyLevel(aud, 'ADMIN').note === '', epfMyLevel(aud, 'ADMIN').note);
  t.check('the role gives the level, not the spelling of the User ID', epfLvMe_('DRYRUN-X', 'ADMIN').level === 2 && epfLvMe_('DRYRUN-Z', 'ADMIN').level === 2 && epfLvMe_('DRYRUN-ADMIN', 'ADMIN').level === 1);
  t.check('a role that names Audit and Admin is the Audit Cell', epfOfficeRole_(epfLvRow_('DRYRUN-Y')) === 'AUDITOR' && ids(who('DRYRUN-Y', 'AUDIT')) === 'DRYRUN-Y/Audit Cell');

  const seen = function (token) { return epfGetAdminPendingActionSummary(token); };
  const mine = function (r) { return (r.items || []).reduce(function (a, x) { return a.concat(x.cases.filter(function (c) { return c.level.mine; }).map(function (c) { return c.id; })); }, []).filter(function (id) { return /DRYSI/.test(id); }).sort().join(); };
  const homes = t.step('Pending work of the three sign-ins', function () { return { success: true, all: [seen(t.token), seen(two), seen(aud)] }; }); t.ok(homes);
  const h = homes.result.all;
  t.check('Admin-1: nothing of the second step', h[0].success && mine(h[0]) === '', mine(h[0]) || h[0].message);
  t.check('Admin-2: the change and the payment another person accepted, not its own', h[1].success && mine(h[1]) === 'MCR-DRYSI-1,PI-DRYSI-1', mine(h[1]) || h[1].message);
  t.check('Audit Cell: both accepted payments and the change prepared with the same mobile number', h[2].success && mine(h[2]) === 'MCR-DRYSI-1,PI-DRYSI-1,PI-DRYSI-2', mine(h[2]) || h[2].message);
  t.check('the Audit Cell gets no list of the first step', h[2].items.every(function (x) { return /^admin-audit-/.test(x.action); }), h[2].items.map(function (x) { return x.action; }).join());
  t.check('no dates inside the answers', !h.some(function (r) { return epfDryDatesIn_(r, '').length; }));
  const wait = epfAdminAuditApprovals(aud).waiting.find(function (x) { return x['Request ID'] === 'MCR-DRYSI-1'; }) || {};
  t.check('Waiting for approval lets the Audit Cell decide it', wait.canDecide && !wait.blocked, JSON.stringify(wait).slice(0, 200));
  epfDrySetup_(t, function () { user('DRYRUN-AUDITOR', { 'Email ID': '' }); });
  t.refused(t.step('Refused: same mobile number and no email of its own', function () { return epfAdminDecideCleanup(aud, 'MCR-DRYSI-1', 'REJECT', 'Checked it'); }), /same email or mobile/);
  epfDrySetup_(t, function () { user('DRYRUN-AUDITOR', { 'Email ID': 'First@example.invalid' }); });
  t.refused(t.step('Refused: the same email, in other letters', function () { return epfAdminDecideCleanup(aud, 'MCR-DRYSI-1', 'REJECT', 'Checked it'); }), /same email or mobile/);
  t.check('…and the sign-in is told so', /email of its own/.test(epfMyLevel(aud, 'ADMIN').note));
  // The same name at two mail services (first@gmail…, first@icloud…) is two addresses.
  epfDrySetup_(t, function () { user('DRYRUN-AUDITOR', { 'Email ID': 'first@other.invalid' }); });
  t.check('same name before the @, other mail service: another person, no warning', !epfAuditSamePerson_('DRYRUN-AUDITOR', 'DRYRUN-ADMIN') && epfMyLevel(aud, 'ADMIN').note === '' && !(epfAdminAuditApprovals(aud).waiting.find(function (x) { return x['Request ID'] === 'MCR-DRYSI-1'; }) || {}).blocked);
  t.check('…each address finds only its own sign-in', ids(who('first@other.invalid', 'AUDIT')) === 'DRYRUN-AUDITOR/Audit Cell' && ids(who('first@example.invalid', 'ADMIN')) === 'DRYRUN-ADMIN/Admin-1' && epfFindAdmin_('first@other.invalid').record['User ID'] === 'DRYRUN-AUDITOR');
  t.check('…the mail service is shown, so the two can be told apart', who(SHARED, 'AUDIT').choices[0].mail === 'f•••@other.invalid');
  epfDrySetup_(t, function () { user('DRYRUN-AUDITOR', { 'Email ID': 'cell@example.invalid' }); });

  const input = function (token, key) { const r = epfAdminAuditRecord(token, key); return { rec: r, checks: r.checks.map(function (c) { return c.id; }), remark: 'Compared with the bank (made up)', sig: r.record.sig }; };
  t.refused(t.step('Refused: Admin-1 confirms', function () { return epfAdminAuditVerify(t.token, 'PI-DRYSI-1', input(t.token, 'PI-DRYSI-1')); }), /second step/);
  t.refused(t.step('Refused: Admin-2 confirms its own acceptance', function () { return epfAdminAuditVerify(two, 'PI-DRYSI-2', input(two, 'PI-DRYSI-2')); }), /accepted this yourself/);
  t.ok(t.step('Admin-2 confirms what Admin-1 accepted', function () { return epfAdminAuditVerify(two, 'PI-DRYSI-1', input(two, 'PI-DRYSI-1')); }));
  t.check('…it is green and leaves the list', epfFlagIndex_().payment('PI-DRYSI-1') === 'ADMIN2' && mine(seen(two)) === 'MCR-DRYSI-1', epfFlagIndex_().payment('PI-DRYSI-1') + ' ' + mine(seen(two)));
  t.refused(t.step('Refused: Admin-2 reallocates', function () { return epfAdminAuditReallocate(two, { key: 'PI-DRYSI-1' }); }), /Only the Audit Cell/);
  t.ok(t.step('The Audit Cell asks about the other one', function () { return epfAdminAuditQuery(aud, 'PI-DRYSI-2', 'Which receipt is this? (made up)'); }));
  t.check('the question waits for Admin-1', mine(seen(t.token)) === 'PI-DRYSI-2' && mine(seen(aud)) === 'MCR-DRYSI-1', mine(seen(t.token)) + ' | ' + mine(seen(aud)));
  t.ok(t.step('The Audit Cell decides what the same mobile number prepared', function () { return epfAdminDecideCleanup(aud, 'MCR-DRYSI-1', 'REJECT', 'Checked it (made up)'); }));
  t.check('…with its own name on record', epfAdminGetCleanup(aud, 'MCR-DRYSI-1').row.state === 'REJECTED' && mine(seen(aud)) === '', mine(seen(aud)));
  user('DRYRUN-AUDITOR', { 'User ID': 'DRYRUN-ADMIN' });
  t.check('the same User ID on two sign-ins is refused in words', /own User ID/.test(who('cell@example.invalid', 'AUDIT').message), JSON.stringify(who('cell@example.invalid', 'AUDIT')));
}

// Two payments with one number (26-12-2026). All made up.
// Every head to every other head, there and back (HeadMove.js).
function epfDryScHeadMove_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = 'CS9000000003', S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, day = epfDryDate_(2026, 11, 10);
  let token2;
  epfDrySetup_(t, function () {
    token2 = t.token; t.token = epfDryAdminToken_('DRYRUN-ADMIN-2');
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP');
    epfDryPortalLoan_(A); epfDryPortalLoan_(C);
    const bank = function (id, member, account, amount, type, more) { epfDryJournal_(id, Object.assign({ date: day, sourceType: type || 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + id, memberId: member, reference: '7700' + id.replace(/\D/g, '').padStart(8, '0'), lines: [['Bank', amount, 0], [account, 0, amount]] }, more || {})); };
    const paid = function (id, member, account, amount, type) { bank(id, member, account, amount, type, { lines: [[account, amount, 0], ['Bank', 0, amount]] }); };
    bank('JRN-HM-1', A, 'Share Capital', 500); epfDrySeed_(S.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-HM-1', 'Member ID': A, 'Transaction Date': day, 'Transaction Type': 'Purchase', 'Number of Shares': 5, 'Share Value': 100, 'Total Amount': 500, 'Receipt Number': 'JRN-HM-1', 'Verification Status': 'VERIFIED' });
    bank('JRN-HM-2', A, 'Share Fee Income', 500); bank('JRN-HM-3', A, 'Loan Processing Fee Income', 500); bank('JRN-HM-4', A, 'Membership Fee Income', 500); bank('JRN-HM-5', A, 'Member Fixed Deposits', 500);
    bank('JRN-HM-6', '', 'Suspense Account', 500, 'CASHBANK_RECEIPT'); bank('JRN-HM-7', A, 'Loan Principal', 500, 'ADMIN_RECEIPT', { sourceId: 'RCP-HM-7' });
    bank('JRN-HM-8', A, 'Member Payment Credits - Share Contribution', 500);
    epfDrySeed_(S.PAYMENT_CREDITS, { 'Credit ID': 'PCR-HM-8', 'Member ID': A, 'Payment Category': 'Share Contribution', 'Initial Credit Amount': 500, 'Remaining Credit Amount': 500, 'Applied Credit Amount': 0, 'Credit Status': 'AVAILABLE', 'Journal Entry ID': 'JRN-HM-8' });
    paid('JRN-HM-11', '', 'Meeting Expenses', 700, 'CASHBANK_EXPENSE'); paid('JRN-HM-12', A, 'Loans Receivable', 700, 'CASHBANK_LOAN_PAID'); paid('JRN-HM-13', A, 'Suspense Account', 700, 'CASHBANK_PAYMENT');
    paid('JRN-HM-14', A, 'Loans Receivable', 900, 'LOAN_DISBURSEMENT'); bank('JRN-HM-15', A, 'Penalty Income', 50); epfDryJournal_('JRN-HM-16', { date: day, sourceType: 'CASHBANK_CASH_DEPOSIT', sourceId: 'HM-16', lines: [['Bank', 100, 0], ['Cash in Hand', 0, 100]] });
    // The owner's case: the fee that was due, sent as share contribution because nothing else could be chosen.
    epfDryJournal_('JRN-HM-20', { date: epfDryDate_(2026, 11, 1), sourceType: 'SHARE_FEE_DUE', sourceId: 'SFD-DRY', memberId: B, lines: [['Share Fee Receivable', 25, 0], ['Share Fee Income', 0, 25]] });
    epfDryJournal_('JRN-HM-21', { date: day, sourceType: 'PAYMENT_INTIMATION', sourceId: 'PI-2611-P0021', memberId: B, reference: '770000000021', lines: [['Bank', 25, 0], ['Member Payment Credits - Share Contribution', 0, 25]] });
    epfDrySeed_(S.PAYMENT_CREDITS, { 'Credit ID': 'PCR-HM-21', 'Member ID': B, 'Payment Category': 'Share Contribution', 'Source Intimation ID': 'PI-2611-P0021', 'Initial Credit Amount': 25, 'Remaining Credit Amount': 25, 'Applied Credit Amount': 0, 'Credit Status': 'AVAILABLE' });
    epfDrySeed_(S.RECEIPTS, { 'Receipt Number': 'RCP-HM-21', 'Transaction Date': day, 'Member ID': B, 'Account Head': 'Member Payment Credit: Share Contribution', 'Amount': 25, 'Payment Mode': 'UPI', 'Bank/UPI Reference': '770000000021', 'Verification Status': 'VERIFIED', 'Remarks': 'Payment Intimation ID: PI-2611-P0021' });
    epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': 'LA-DRYRUN-FEE', 'Member ID': C, 'Loan Type': 'Regular Loan', 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Processing Fee Due': 300, 'Processing Fee Status': 'PENDING' });
    bank('JRN-HM-31', C, 'Other Incomes', 300);
    // A payout that is on the member's loan.
    paid('JRN-HM-17', C, 'Loans Receivable', 2000, 'CASHBANK_LOAN_PAID'); epfCacheDirty_(); epfLpApply_({ userId: 'DRYRUN-ADMIN' }, C, epfLpPlan_(C, 2000, day), 'JRN-HM-17', '770000000017', 'Made-up payout');
  });
  const num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; };
  // Everything that must be the same again after "Put back".
  const state = function () {
    epfCacheDirty_();
    const heads = {}; let bank = 0;
    epfCbJournalEntries_().forEach(function (e) { bank += (e.move.PNB || 0) + (e.move.CASH || 0); e.heads.forEach(function (h) { const k = e.memberId && !/^Suspense/.test(h.account) ? h.account + '|' + e.memberId : h.account; heads[k] = r2((heads[k] || 0) + (h.side === 'Cr' ? h.amount : -h.amount)); }); });
    Object.keys(heads).forEach(function (k) { if (Math.abs(heads[k]) < 0.005) delete heads[k]; });
    return JSON.stringify([r2(bank), Object.keys(heads).sort().map(function (k) { return k + '=' + heads[k]; }), [A, B, C].map(function (id) { return epfShareBalance_(id).shares; }), epfReadTable_(S.LOANS, false).records.map(function (r) { return [num(r, 'Outstanding Principal'), num(r, 'Outstanding Interest'), epfRsDay_(epfParseLoanDate_(epfReadCell_(r, 'Outstanding As Of Date')))]; }),
      epfReadTable_(S.PAYMENT_CREDITS, false).records.map(function (r) { return num(r, 'Remaining Credit Amount'); }), epfReadTable_(S.LOAN_APPLICATIONS, false).records.map(function (r) { return [epfReadCell_(r, 'Application Status'), num(r, 'Processing Fee Due')]; })]);
  };
  const both = function (input) {
    const p = epfAdminPrepareCleanup(t.token, Object.assign({ action: 'HEAD_MOVE', reason: 'Made-up reason for the correction' }, input));
    return p.success ? epfAdminDecideCleanup(token2, p.requestId, 'APPROVE', 'Checked it') : p;
  };
  const credit = function (account, id) { epfCacheDirty_(); return r2(epfCbJournalEntries_().filter(function (e) { return !id || e.memberId === id; }).reduce(function (s, e) { return s + epfLsCredit_(e, account); }, 0)); };

  // 1. The list says what each entry is and why some cannot be corrected.
  const list = t.step('All receipts and payments of a member', function () { return epfAdminHeadMoveList(t.token, A); }); t.ok(list);
  const of = function (id) { return list.result.rows.find(function (x) { return x.id === id; }) || { parts: [] }; };
  t.check('every one is listed, also those that cannot be corrected here, with the reason', list.result.rows.length === 11 && /sanctioned in the portal/.test(of('JRN-HM-14').why) && !of('JRN-HM-1').why && /Move to loan EMI/.test(of('JRN-HM-15').parts[0].why), JSON.stringify(list.result.rows.map(function (x) { return [x.id, x.why]; })));
  t.check('every head is offered; a head that is not possible has its reason', ['PENALTY', 'BANKCASH', 'KEPT'].every(function (k) { return list.result.heads.in.some(function (h) { return h.key === k && h.why.length > 40; }); }) && list.result.heads.in.filter(function (h) { return !h.why; }).length === 11, JSON.stringify(list.result.heads.in));
  t.check('entries without a member have their own list', epfAdminHeadMoveList(t.token, 'SOCIETY').rows.filter(function (x) { return !x.why; }).length === 2 && /own cash and bank/.test((epfAdminHeadMoveList(t.token, 'SOCIETY').rows.find(function (x) { return x.id === 'JRN-HM-16'; }) || { why: '' }).why || 'own cash and bank'));
  const refuse = function (what, input, re) { t.refused(t.step('Refused: ' + what, function () { return epfAdminHeadMovePreview(t.token, input); }), re); };
  refuse('to late penalty', { target: 'JRN-HM-1', from: 'SHARES', to: 'PENALTY', amount: 100 }, /separate payment/);
  refuse('to another member', { target: 'JRN-HM-1', from: 'SHARES', to: 'WRONGMEMBER', amount: 100 }, /whole payment moves/);
  refuse('more than the entry has', { target: 'JRN-HM-1', from: 'SHARES', to: 'SHAREFEE', amount: 600 }, /Only ₹500/);
  refuse('part of a share', { target: 'JRN-HM-2', from: 'SHAREFEE', to: 'SHARES', amount: 150 }, /multiple of ₹100/);
  refuse('suspense to shares without a member', { target: 'JRN-HM-6', from: 'A:Suspense Account', to: 'SHARES', amount: 500 }, /Choose the member/);
  refuse('the payout of a sanctioned loan', { target: 'JRN-HM-14', from: 'LOANOUT', to: 'A:Suspense Account', amount: 900 }, /sanctioned in the portal/);

  // 2. Every head to every other head and back: all balances are the same again.
  const start = state(), wrong = [], tried = [];
  const go = t.step('Every head to every other head, approved, and put back', function () {
    ['JRN-HM-1', 'JRN-HM-2', 'JRN-HM-3', 'JRN-HM-4', 'JRN-HM-5', 'JRN-HM-6', 'JRN-HM-7', 'JRN-HM-8', 'JRN-HM-11', 'JRN-HM-12', 'JRN-HM-13', 'JRN-HM-17'].forEach(function (id, i) {
      const e = epfCbJournalEntries_().find(function (x) { return x.id === id; }), from = epfHmParts_(e)[0], dir = i < 8 ? 1 : -1;
      // Money paid out has many expense heads; one of them stands for all.
      epfHmHeadList_(dir).filter(function (h) { return !h.why && h.key !== 'WRONGMEMBER' && h.key !== from.key && (EPF_CB_EXPENSE_HEADS_.indexOf(h.key.slice(2)) < 1); }).forEach(function (h) {
        const what = id + ' ' + from.key + ' → ' + h.key, a = both({ target: id, from: from.key, to: h.key, amount: from.amount, member: e.memberId || A });
        tried.push(what);
        if (!a.success) { wrong.push(what + ': ' + a.message); return; }
        const mid = state(); if (mid === start || JSON.parse(mid)[0] !== JSON.parse(start)[0]) wrong.push(what + ': bank changed or nothing changed');
        const b = both({ target: id, back: true });
        if (!b.success) { wrong.push(what + ' back: ' + b.message); return; }
        if (state() !== start) wrong.push(what + ' back differs: ' + state() + ' instead of ' + start);
      });
    });
    return { success: true, message: tried.length + ' moves' };
  });
  t.ok(go); t.balanced(go);
  t.check('all of them go there and back, bank and cash never change', !wrong.length && tried.length > 80, tried.length + ' tried. ' + wrong.slice(0, 6).join(' || '));

  // 3. The share fee that was paid as share contribution.
  t.check('₹25 is due from the member', epfShareFeeDueOf_(B) === 25);
  const fee = t.step('₹25 kept for shares → share fee', function () { return both({ target: 'JRN-HM-21', from: 'A:Member Payment Credits - Share Contribution', to: 'SHAREFEE', amount: 25 }); }); t.ok(fee); t.balanced(fee); epfCacheDirty_();
  const receipts = epfReadTable_(S.RECEIPTS, false).records.filter(function (r) { return epfReadCell_(r, 'Member ID') === B; }).map(function (r) { return epfReadCell_(r, 'Account Head') + ' ' + num(r, 'Amount'); });
  t.check('the due is settled, nothing is kept any more, the fee is not counted twice, the receipt says share fee', epfShareFeeDueOf_(B) === 0 && credit('Share Fee Income', B) === 25 && credit('Member Payment Credits - Share Contribution', B) === 0 && receipts.join() === 'Member Payment Credit: Share Contribution 0,Share Fee 25', JSON.stringify(receipts));
  t.refused(t.step('Refused: void it while it is corrected', function () { epfLsRequireNotMoved_(['PI-2611-P0021']); return { success: true }; }), /Put that back first/);
  const seen = epfAdminHeadMoveList(token2, '');
  t.check('without a member only corrected entries are listed', seen.rows.length === 1 && /to Share fee/.test(seen.rows[0].moved.text), JSON.stringify(seen.rows));

  // 4. The processing fee of an application follows.
  refuse('processing fee without choosing the application', { target: 'JRN-HM-31', from: 'A:Other Incomes', to: 'PROCFEE', amount: 300 }, /Choose the loan application/);
  t.ok(t.step('Other income → processing fee of the application', function () { return both({ target: 'JRN-HM-31', from: 'A:Other Incomes', to: 'PROCFEE', amount: 300, application: 'LA-DRYRUN-FEE' }); })); epfCacheDirty_();
  const app = function () { return epfReadTable_(S.LOAN_APPLICATIONS, false).records.find(function (r) { return epfReadCell_(r, 'Application ID') === 'LA-DRYRUN-FEE'; }); };
  t.check('the application has its fee', epfReadCell_(app(), 'Processing Fee Status') === 'RECEIVED' && num(app(), 'Processing Fee Due') === 0);
  const table = epfReadTable_(S.LOAN_APPLICATIONS, true); epfSetRecordFields_(table, table.records.find(function (r) { return epfReadCell_(r, 'Application ID') === 'LA-DRYRUN-FEE'; }), { 'Application Status': 'DISBURSED' }); epfCacheDirty_();
  t.refused(t.step('Refused: taken back after the loan is paid out', function () { return epfAdminHeadMovePreview(t.token, { target: 'JRN-HM-31', back: true }); }), /cannot be taken away/);
}

function epfDryScSharedNumbers_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, N = 'PI-2612-9001', V = 'PI-2612-9002', W = 'PI-2612-9003', D = 'PI-2612-9004';
  const pay = function (id, member, day, amount, ref, category, status, extra) {
    epfDrySeed_(S.PAYMENT_INTIMATIONS, Object.assign({ 'Intimation ID': id, 'Member ID': member, 'Payment Date': epfDryDate_(2026, 12, day), 'Payment Mode': 'UPI', 'Total Amount': amount, 'Verification Status': status || 'PENDING',
      'UPI Transaction ID / UTR': ref, 'Upload Reference': id, 'Payment Proof URL': 'https://example.invalid/' + id + ref, 'Submitted Date': epfDryDate_(2026, 12, day), 'Verification Remarks': '' }, extra || {}));
    epfDrySeed_(S.PAYMENT_ALLOCATIONS, { 'Allocation ID': 'PA-' + ref, 'Intimation ID': id, 'Member ID': member, 'Payment Category': category, 'Number of Shares': category === 'Share Contribution' ? amount / 105 : '', 'Component Amount': amount });
  };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    epfPaymentUploadsTable_();
    pay(N, A, 21, 100, '', 'Loan Processing Fee');                              // first with the number, no reference
    pay(N, B, 23, 525, '690000009001', 'Share Contribution');                   // the payment that was selected
    epfDrySeed_('Payment Uploads', { 'PI Number': N, 'Member ID': B, 'Status': 'SUBMITTED', 'Intimation ID': N, 'Proof URL': 'https://example.invalid/b' });
    epfDrySeed_('Payment Uploads', { 'PI Number': N, 'Member ID': A, 'Status': 'SUBMITTED', 'Intimation ID': N, 'Proof URL': 'https://example.invalid/a' });
    // Accepted, its own reference in the bank; the other one is waiting.
    pay(V, A, 5, 1050, '690000009002', 'Share Contribution', 'VERIFIED'); pay(V, B, 6, 525, '690000009003', 'Share Contribution');
    epfDryJournal_('JRN-DRY-V', { date: epfDryDate_(2026, 12, 5), sourceType: 'PAYMENT', sourceId: V, memberId: A, lines: [['Bank', 1050, 0], ['Share Capital', 0, 1000], ['Share Fee Income', 0, 50]] });
    epfDryBankLine_({ id: 'RCN-DRY-V', date: epfDryDate_(2026, 12, 5), amount: 1050, ref: '690000009002', narration: 'UPI/690000009002/MADEUP' });
    epfDryBankLine_({ id: 'RCN-DRY-V2', date: epfDryDate_(2026, 12, 6), amount: 525, ref: '690000009003', narration: 'UPI/690000009003/MADEUP' });
    // Accepted on the strength of the other member's bank line.
    pay(W, A, 7, 525, '690000009004', 'Share Contribution', 'VERIFIED'); pay(W, B, 7, 525, '690000009005', 'Share Contribution');
    epfDryBankLine_({ id: 'RCN-DRY-W', date: epfDryDate_(2026, 12, 7), amount: 525, ref: '690000009005', narration: 'UPI/690000009005/MADEUP' });
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-ALONE', 'Member ID': A, 'Payment Date': epfDryDate_(2026, 12, 8), 'Total Amount': 525, 'Verification Status': 'PENDING' });
    // One member, both apps, the same number twice.
    pay(D, A, 9, 525, '690000009006', 'Share Contribution'); pay(D, A, 10, 1050, '690000009007', 'Share Contribution');
  });
  t.step('The bank line of the other member stands linked to the accepted payment', function () {
    const tables = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false), row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID')) === 'RCN-DRY-W'; });
    epfFinanceSetBankReconciliationRecord_(tables, row, { 'Status': 'RECONCILED', 'Matched Portal Intimation ID': W });
    return { success: true };
  });
  const rows = function () { return epfReadTable_(S.PAYMENT_INTIMATIONS, true).records.map(function (r) { return { id: epfPnId_(r), member: epfPnId_(r, 'Member ID'), amount: Number(epfReadCell_(r, 'Total Amount')), status: String(epfReadCell_(r, 'Verification Status')) }; }); };
  const listed = t.step('Payment Verification list', function () { return epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {}); }), list = listed.result || {};
  t.ok(listed);
  const row = (list.rows || list.data || []).filter(function (r) { return r['Intimation ID'] === N; });
  t.check('each row of a shared number shows its own purpose', row.length === 2 && row.some(function (r) { return r['Member ID'] === B && r['Payment Category'] === 'Share Contribution'; }) && row.some(function (r) { return r['Member ID'] === A && r['Payment Category'] === 'Loan Processing Fee'; }), JSON.stringify(row.map(function (r) { return [r['Member ID'], r['Payment Category']]; })));
  t.check('the row has the member’s name', row.every(function (r) { return /MADEUP/.test(r._memberName); }));
  t.check('the page says that four numbers are shared', list.sharedNumbers && list.sharedNumbers.live === 4, JSON.stringify(list.sharedNumbers));
  const before = JSON.stringify(rows());
  [['open', function () { return epfAdminGetAllocationContext(t.token, N, 'INTIMATION', '', ''); }], ['accept', function () { return epfReviewPaymentIntimation(t.token, N, 'VERIFIED', '', 'INTIMATION'); }],
    ['accept in parts', function () { return epfAdminAcceptPaymentAllocation(t.token, N, 'INTIMATION', { lines: [] }); }], ['reject', function () { return epfReviewPaymentIntimation(t.token, N, 'REJECTED', 'Made-up reason', 'INTIMATION'); }],
    ['ask the member to edit', function () { return epfAdminAskPaymentCorrection(t.token, N, 'Upload the full receipt please'); }], ['void', function () { return epfVoidVerifiedPaymentRecord(t.token, V, 'INTIMATION', 'Made-up reason for the void'); }]].forEach(function (x) {
    t.refused(t.step('Refused on a shared number: ' + x[0], x[1]), /is on 2 different payments/);
  });
  t.check('nothing changed by the refused tries', JSON.stringify(rows()) === before);
  const auto = t.step('Payments found in the bank: a shared number is left to the office', function () { return epfAdminAcceptMatchedPayments(t.token); });
  t.check('none of the shared numbers is accepted by the bank match', auto.result && auto.result.success && !(auto.result.result.accepted || []).length && JSON.stringify(rows()) === before, JSON.stringify(auto));
  const shown = t.step('Show the payments', function () { return epfAdminSharedPaymentNumbers(t.token); });
  t.ok(shown);
  const verdict = function (r, n, m) { const g = r.result.groups.find(function (x) { return x.number === n; }); return (g.payments.find(function (p) { return p.memberId === m; }) || {}); };
  t.check('accepted with its own bank reference: correct', verdict(shown, V, A).verdict === 'OK', JSON.stringify(verdict(shown, V, A)));
  t.check('accepted with the bank line of the other member: wrong', verdict(shown, W, A).verdict === 'WRONG' && shown.result.wrong === 1, JSON.stringify(verdict(shown, W, A)));
  t.check('waiting payments: not in the books', verdict(shown, N, A).verdict === 'OPEN' && verdict(shown, N, B).verdict === 'OPEN');
  const mails = EPF_DRY_RUN_.emails.length;
  const fix = t.step('Give each payment its own number', function () { return epfAdminSeparatePaymentNumbers(t.token); });
  t.ok(fix);
  const did = fix.result || { done: [], left: [] }, now = rows(), ids = now.map(function (r) { return r.id; });
  t.check('every payment has its own number; the accepted or first one keeps the old one', did.done.length === 4 && !did.left.length && ids.every(function (x, i) { return ids.indexOf(x) === i; }) &&
    [N, V, W].every(function (n) { return now.some(function (r) { return r.id === n && r.member === A; }); }), JSON.stringify(now));
  t.check('no amount, member or status changed, no Journal, no email', JSON.stringify(now.map(function (r) { return [r.member, r.amount, r.status]; })) === JSON.stringify(JSON.parse(before).map(function (r) { return [r.member, r.amount, r.status]; })) &&
    !t.added(fix, S.JOURNAL).length && EPF_DRY_RUN_.emails.length === mails);
  const mine = did.done.find(function (d) { return d.from === N; }).to;
  t.check('the new number has the letter of the app', new RegExp('^PI-\\d{4}-' + epfPnLetter_() + '\\d{4}$').test(mine), mine);
  const alloc = epfReadTable_(S.PAYMENT_ALLOCATIONS, true).records, ups = epfReadTable_('Payment Uploads', true).records;
  t.check('allocation and receipt of the member follow, those of the other member stay', alloc.filter(function (a) { return epfPnId_(a) === mine; }).every(function (a) { return epfPnId_(a, 'Member ID') === B; }) && alloc.filter(function (a) { return epfPnId_(a) === N; }).length === 1 &&
    ups.some(function (u) { return epfPnId_(u, 'PI Number') === mine && epfPnId_(u) === mine && epfPnId_(u, 'Member ID') === B; }) && ups.some(function (u) { return epfPnId_(u, 'PI Number') === N && epfPnId_(u, 'Member ID') === A; }));
  const twin = did.done.find(function (d) { return d.from === D; }).to, amountOf = function (id) { const a = alloc.filter(function (x) { return epfPnId_(x) === id; }); return a.length === 1 ? Number(epfReadCell_(a[0], 'Component Amount')) : a.length; };
  t.check('one member with the number twice: each payment has its own purpose row', amountOf(D) === 525 && amountOf(twin) === 1050, amountOf(D) + ' / ' + amountOf(twin));
  const open = t.step('Open the payment that was selected', function () { return epfAdminGetAllocationContext(t.token, mine, 'INTIMATION', '', ''); });
  t.check('it is that member’s payment, with the name', open.result.success && open.result.who.memberId === B && /BETA/.test(open.result.who.name) && open.result.original.amount === 525 && open.result.original.category === 'Share Contribution', JSON.stringify(open));
  epfDryBankFor_(mine);
  const accept = t.step('Accept it', function () { return epfReviewPaymentIntimation(t.token, mine, 'VERIFIED', '', 'INTIMATION'); });
  t.ok(accept);
  t.check('the shares go to that member', t.added(accept, S.SHARE_TRANSACTIONS).length > 0 && JSON.stringify(t.added(accept, S.SHARE_TRANSACTIONS)).indexOf(B) >= 0 && JSON.stringify(t.added(accept, S.SHARE_TRANSACTIONS)).indexOf(A) < 0);
  const later = t.step('The list afterwards still tells which accepted payment is wrong', function () { return epfAdminSharedPaymentNumbers(t.token); });
  t.check('wrong one still listed, nothing shared any more', later.result.live === 0 && later.result.wrong === 1 && verdict(later, W, A).verdict === 'WRONG', JSON.stringify([later.result.live, later.result.wrong]));
  const second = t.step('Press it again: nothing to do', function () { return epfAdminSeparatePaymentNumbers(t.token); });
  t.check('nothing changed the second time', second.result.success && !second.result.done.length);
  // A receipt uploaded before the update, under a number another member has meanwhile.
  const sent = t.step('A new payment is never saved under a number already taken', function () {
    return epfSubmitPaymentIntimation_({ memberId: B }, { paymentDate: '2026-12-20', amount: 525, numberOfShares: 5, paymentMode: 'UPI', reference: '690000009010', proofConsent: 'true', duplicateMatchAcknowledged: 'true', paymentIntent: 'Already paid' }, 'Share Contribution', { intimationId: N, uploadReference: N });
  });
  t.check('it gets another number', sent.result && sent.result.success && sent.result.recordId && sent.result.recordId !== N && rows().filter(function (r) { return r.id === N; }).length === 1, JSON.stringify(sent));
}

// A payment is accepted only when the bank statement shows it; one payment in parts and
// the same money twice; refused payments; member window (BankProof.js).
function epfDryScBankProof_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, P = function (n) { return 'PI-DRYRUN-BP' + n; };
  const pay = function (n, member, day, amount, ref, category, status, extra) {
    epfDrySeed_(S.PAYMENT_INTIMATIONS, Object.assign({ 'Intimation ID': P(n), 'Member ID': member, 'Payment Date': epfDryDate_(2026, 11, day), 'Payment Mode': 'UPI', 'Total Amount': amount, 'Verification Status': status || 'PENDING',
      'UPI Transaction ID / UTR': ref, 'Upload Reference': P(n), 'Submitted Date': epfDryDate_(2026, 11, day), 'Verification Remarks': '' }, extra || {}));
    epfDrySeed_(S.PAYMENT_ALLOCATIONS, { 'Allocation ID': 'PA-BP' + n, 'Intimation ID': P(n), 'Member ID': member, 'Payment Category': category || 'Share Contribution', 'Number of Shares': (category || 'Share Contribution') === 'Share Contribution' ? amount / 105 : '', 'Component Amount': amount });
  };
  const line = function (id, day, amount, ref) { epfDryBankLine_({ id: id, date: epfDryDate_(2026, 11, day), amount: amount, ref: ref, narration: 'UPI/CR/' + (ref || 'MADEUP') + '/DRYRUN' }); };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', { 'Tally Loan Ledger': 'L-DRYRUN ALPHA MADEUP' }); epfDryMember_(B, 'DRYRUN BETA MADEUP');
    pay(1, A, 5, 525, '680000000001'); pay(2, A, 6, 525, ''); pay(3, B, 7, 1050, '680000000003'); pay(4, B, 25, 525, '680000000004'); pay(5, B, 8, 1575, '680000000005');
    pay(6, B, 9, 525, '', 'Share Contribution', 'PENDING', { 'Payment Mode': 'Cash' });
    pay(7, A, 10, 525, '680000000007', 'Share Contribution', 'REJECTED', { 'Verified By': 'ADMIN-1', 'Verification Date': epfDryDate_(2026, 11, 11), 'Verification Remarks': 'Not known' });
    pay(8, A, 10, 525, '680000000008', 'Share Contribution', 'REJECTED', { 'Verification Remarks': 'Not received' });
    line('RCN-BP1', 5, 525, '680000000001'); line('RCN-BP2', 7, 525, ''); line('RCN-BP3', 7, 1000, '680000000003'); line('RCN-BP7', 10, 525, '680000000007');
    epfDrySeed_('Statement Upload Log', { 'Bank Ledger Name': 'Punjab National Bank A/c', 'From Date': epfDryDate_(2026, 10, 1), 'To Date': epfDryDate_(2026, 11, 20), 'Uploaded At': new Date(), 'Staged Rows': 4 }, epfDryArchive_());
  });
  const page = function (what) { epfCacheDirty_(); const s = t.step('Payment Verification: ' + what, function () { return epfRunPortalAction(t.token, 'ADMIN', 'admin-payment-verification', {}); }); t.ok(s); return s.result.bankProof; };
  const accept = function (n, extra) { return epfReviewPaymentIntimation(t.token, P(n), 'VERIFIED', '', 'INTIMATION', '', '', '', null, extra || ''); };
  const state = function (id) { epfCacheDirty_(); const b = epfBpBook_('DRYRUN-ADMIN').lines.find(function (l) { return l.id === id; }); return b ? b.status : ''; };
  const bp = page('what the bank says'), at = function (n) { return (bp.checks['INTIMATION|' + P(n)] || {}); };
  t.check('each waiting payment has its state', JSON.stringify([1, 2, 3, 4, 5, 6].map(function (n) { return at(n).state; })) === JSON.stringify(['FOUND', 'CHOOSE', 'DIFFERS', 'NEED_STATEMENT', 'NOT_IN_BANK', 'CASH']), JSON.stringify([1, 2, 3, 4, 5, 6].map(function (n) { return at(n); })));
  t.check('the page says how far the statement goes', bp.upto === '20-11-2026' && bp.counts.NEED_STATEMENT === 1, JSON.stringify([bp.upto, bp.counts]));
  t.refused(t.step('Not accepted: the statement for its date is missing', function () { return accept(4); }), /Not accepted: .*Upload the statement up to/);
  t.refused(t.step('Not accepted: another amount in the bank', function () { return accept(3); }), /Not accepted: The bank received ₹1,000/);
  t.refused(t.step('Not accepted: not in the bank', function () { return accept(5); }), /Not accepted: .*no bank line of the same amount/);
  t.refused(t.step('Not accepted: the line has to be chosen', function () { return accept(2); }), /choose the line/);
  t.refused(t.step('A bank payment cannot be called cash to pass', function () { return epfAdminPreviewPaymentAllocation(t.token, P(5), 'INTIMATION', { paymentDate: '2026-11-08', amount: 1575, paymentMode: 'Cash', reference: '680000000005', reason: 'Made-up reason', lines: [{ kind: 'SHARE', amount: 1575, numberOfShares: 15 }] }); }), /Not accepted/);
  const one = t.step('In the bank: accepted, and the bank line is reconciled', function () { return accept(1); });
  t.ok(one); t.check('the line is reconciled at once', state('RCN-BP1') && state('RCN-BP1') !== 'PENDING', state('RCN-BP1'));
  const two = t.step('Line chosen: accepted', function () { return accept(2, 'RCN-BP2'); });
  t.ok(two); t.check('the chosen line is reconciled', state('RCN-BP2') !== 'PENDING', state('RCN-BP2'));
  t.ok(t.step('Cash is accepted by hand', function () { return accept(6); }));
  t.refused(t.step('A rejection needs a reason', function () { return epfReviewPaymentIntimation(t.token, P(5), 'REJECTED', '', 'INTIMATION'); }), /reason/i);

  // Refused although the money came.
  const refused = t.step('Refused payments are compared with the bank', function () { epfCacheDirty_(); return epfAdminRefusedPayments(t.token); });
  t.ok(refused);
  const r7 = refused.result.rows[0] || {};
  t.check('only the one whose money came is listed, with the name, reason and who', refused.result.looked === 2 && refused.result.rows.length === 1 && r7.id === P(7) && r7.code === 'MONEY' && r7.act === 'REOPEN' && /ALPHA/.test(r7.name) && /ADMIN-1.*Not known/.test(r7.text), JSON.stringify(refused.result));
  t.ok(t.step('Reopen it', function () { return epfReconsiderRejectedPaymentIntimation(t.token, P(7), 'INTIMATION', 'The money is in the bank'); }));
  t.ok(t.step('and accept it', function () { epfCacheDirty_(); return accept(7); }));

  // One bank amount for two purposes; the same money twice.
  const receipt = function (no, member, day, amount, ref, head, jrn) {
    epfDrySeed_(S.RECEIPTS, { 'Receipt Number': no, 'Transaction Date': epfDryDate_(2026, 11, day), 'Member ID': member, 'Amount': amount, 'Account Head': head, 'Payment Mode': 'UPI', 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Accounting Status': 'POSTED', 'Remarks': '' });
    epfDryJournal_(jrn, { date: epfDryDate_(2026, 11, day), sourceType: 'ADMIN_RECEIPT', sourceId: no, memberId: member, reference: ref, lines: [['Bank', amount, 0], [head, 0, amount]] });
  };
  receipt('RCP-BP-P1', B, 12, 500, '680000000012', 'Share Contribution', 'JRN-BP-P1'); receipt('RCP-BP-P2', B, 12, 25, '680000000012', 'Share Fees', 'JRN-BP-P2'); line('RCN-BP12', 12, 525, '680000000012');
  receipt('RCP-BP-D1', B, 13, 525, '680000000013', 'Share Contribution', 'JRN-BP-D1'); receipt('RCP-BP-D2', B, 13, 525, '680000000013', 'Loan Principal', 'JRN-BP-D2'); line('RCN-BP13', 13, 525, '680000000013');
  epfCacheDirty_(); epfDrySnapshot_();
  const g = function (b, ref) { return b.groups.find(function (x) { return x.reference === ref; }) || {}; }, b2 = page('several entries of one reference'), parts = g(b2, '680000000012'), twice = g(b2, '680000000013');
  t.check('one payment for two purposes is not a duplicate', parts.state === 'PARTS' && /not a duplicate/.test(parts.text), JSON.stringify(parts));
  t.check('the same money twice is', twice.state === 'DOUBLE' && twice.bank === 525 && twice.total === 1050 && twice.stay.length === 1, JSON.stringify(twice));
  t.refused(t.step('Parts of one payment cannot be settled away', function () { return epfAdminSettleSameReference(t.token, '680000000012', [parts.keys[0]], 'Made-up reason, long enough'); }), /not a duplicate/);
  t.refused(t.step('Nothing may stay above the bank amount', function () { return epfAdminSettleSameReference(t.token, '680000000013', twice.keys, 'Made-up reason, long enough'); }), /has to be removed/);
  const done = t.step('Settle: one stays, the other is reversed', function () { return epfAdminSettleSameReference(t.token, '680000000013', ['RECEIPT|RCP-BP-D1'], 'The bank received it once'); });
  t.ok(done);
  t.check('one reversal in the Journal, the bank line reconciled', t.added(done, S.JOURNAL).length === 2 && t.added(done, S.JOURNAL).every(function (r) { return (r.fields || r)['Source ID'] === 'RCP-BP-D2'; }) && state('RCN-BP13') !== 'PENDING', state('RCN-BP13'));
  t.check('the case is gone from the page', !g(page('afterwards'), '680000000013').state);

  // The member window.
  epfDrySeed_(S.PAYMENT_CREDITS, { 'Credit ID': 'PCR-BP-1', 'Member ID': A, 'Payment Category': 'Share Contribution', 'Remaining Credit Amount': 100, 'Credit Status': 'AVAILABLE' }); epfCacheDirty_(); epfDrySnapshot_();
  const card = t.step('Member window by Member ID', function () { return epfAdminMemberCard(t.token, A); }), c = card.result;
  t.ok(card);
  t.check('name, shares, part payment kept and latest receipts', c.success && /ALPHA/.test(c.member.name) && c.shares === 65 && c.held === 100 && c.recent.length === 3, JSON.stringify(c));
  t.check('the same member by ledger name and by SPAN number', epfAdminMemberCard(t.token, 'l-dryrun alpha madeup').member.id === A && epfAdminMemberCard(t.token, 'SPAN-' + A.replace(/^CS/, '')).member.id === A);
  t.check('ledger names for the screens', epfAdminMemberLedgers(t.token).names['L-DRYRUN ALPHA MADEUP'] === A);
  t.refused(t.step('An unknown name says so', function () { return epfAdminMemberCard(t.token, 'NOBODY MADEUP'); }), /No member was found/);
  t.check('no dates inside the answers', !epfDryDatesIn_([c, refused.result, b2], '').length, epfDryDatesIn_([c, refused.result, b2], '').join(', '));
}

// Loan eligibility with share payments still waiting for the bank check (owner, 26-12-2026).
function epfDryRunWaitingShares() { return epfDryRunOne_('epfDryRunWaitingShares'); }
function epfDryScWaitingShares_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, S = EPF_PORTAL_SHEETS, LA = 'LA-DRYRUN-WAITSH', session = 'DRYRUN-WAITSH', now = new Date();
  const pay = function (pi, memberId, shares, ref, extra) {
    epfDrySeed_(S.PAYMENT_INTIMATIONS, Object.assign({ 'Intimation ID': pi, 'Member ID': memberId, 'Payment Date': epfDryDate_(2026, 12, 24), 'Submitted Date': epfDryDate_(2026, 12, 24), 'Payment Mode': 'UPI', 'Total Amount': shares * 105 || 100,
      'Payment Category': 'Share Contribution', 'Payment Purpose': 'Share Contribution', 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': ref, 'Member Note': 'Uploaded receipt read as: made-up' }, extra || {}));
    epfDrySeed_(S.PAYMENT_ALLOCATIONS, { 'Allocation ID': pi + '-A', 'Intimation ID': pi, 'Member ID': memberId, 'Payment Category': 'Share Contribution', 'Number of Shares': shares, 'Component Amount': shares * 105 || 100 });
  };
  epfDrySetup_(t, function () {
    const more = { 'Date of Joining EPFO': epfDryDate_(2010, 4, 1), 'Society Admission Date': epfDryDate_(2015, 4, 1), 'Date of Birth': epfDryDate_(1988, 5, 10), 'Date of Retirement': epfDryDate_(2048, 5, 31), 'Opening Share Balance': 100, 'Loan Outstanding Balance': 0, 'Loan Outstanding As Of Date': epfDryDate_(2026, 9, 30) };
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', more); epfDryMember_(B, 'DRYRUN BETA MADEUP', Object.assign({}, more, { 'Opening Share Balance': 40 }));
    [A, B].forEach(function (id, i) { epfDrySeed_(APP_CONFIG.SHEETS.NOMINEES, { 'Member ID': id, 'Nominee ID': 'NOM-DRYWS-' + i, 'Nominee Name': 'DRYRUN NOMINEE MADEUP', 'Relationship': 'Spouse', 'Date of Birth': epfDryDate_(1990, 1, 1), 'Mobile Number': '900000009' + i, 'Email ID': 'nominee@example.invalid', 'Nominee Status': 'Active', 'Nominee Share Percentage': 100 }); });
    pay('PI-DRYWS-1', A, 50, '690000004401');
    pay('PI-DRYWS-2', A, 50, '690000004401');                                                    // the same money sent twice
    pay('PI-DRYWS-3', A, 0, '690000004403');                                                     // a part payment: no shares yet
    pay('PI-DRYWS-4', A, 20, '690000004404', { 'Bank Check': 'NOT_FOUND' });                     // not in the bank
    pay('PI-DRYWS-5', B, 10, '690000004405');
    epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': LA, 'Member ID': A, 'Loan Type': 'Regular Loan', 'Loan Purpose': 'Education purpose', 'Application Status': 'PENDING_SOCIETY_SCRUTINY', 'Application Date': epfDryDate_(2026, 12, 24),
      'Requested Loan Amount': 70000, 'Repayment Calculation Mode': 'Term (months)', 'Repayment Period (Months)': 48, 'Loan Policy Version': epfDryDate_(2026, 12, 10), 'Basic Salary at Application': 40000 });
    ['member', 'nominee', 'surety'].forEach(function (x) { epfDrySeed_(APP_CONFIG.SHEETS.LOAN_CONSENTS, { 'Application ID': LA, 'Applicant Member ID': A, 'Consent Type': x, 'Consent Status': 'CONSENT_VERIFIED', 'Consent Link Status': 'CONSENT_VERIFIED' }); });
    epfDrySeed_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYWS-1', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
    epfCache_().put('MEMBER_SESSION_' + session, A, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + A); epfPuSessionStart_(session);
  });
  const cell = function (name) { epfCacheDirty_(); return epfReadCell_(epfReadTable_(S.LOAN_APPLICATIONS, false).records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === LA; }), name); };
  const status = function (value) { epfDrySetup_(t, function () { const table = epfReadTable_(S.LOAN_APPLICATIONS, true); epfSetRecordFields_(table, table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')) === LA; }), value); }); };

  const view = t.step('The member looks at the eligibility', function () { return epfGetLoanEligibilityPreview(session, '', '', 'Regular Loan'); }), e = (view.result || {}).eligibility || {};
  t.check('100 shares held + 50 sent = 150 shares, ₹75,000 (the same money twice, the part payment and the one not in the bank are not counted)', e.shareCount === 150 && e.eligibleAmount === 75000 && e.eligible === true, JSON.stringify([e.shareCount, e.eligibleAmount, e.ineligibilityReasons]));
  t.check('…what rests on the waiting payment is named, with the amount on confirmed shares alone', /₹5,000 not yet confirmed.*PI-DRYWS-1/.test(e.provisionalShareNote) && /is ₹50,000/.test(e.provisionalShareNote) && e.confirmedEligibleAmount === 50000 && !epfDryDatesIn_(view.result, '').length, e.provisionalShareNote);
  t.check('…the share register itself is unchanged', epfShareBalance_(A).shares === 100);
  const smart = epfEzView_(A);
  t.check('Smart Loan shows the same figure and the same note', smart.accounts.shares === 150 && smart.types[0].max === 75000 && smart.shareNote === e.provisionalShareNote, JSON.stringify([smart.accounts, smart.types[0], smart.shareNote]));
  const list = epfRunPortalAction(t.token, 'ADMIN', 'admin-process-loans', {}).rows.find(function (r) { return r['Application ID'] === LA; }) || {};
  t.check('the administrator sees it on the application', /₹5,000 of share value is counted before the bank check.*PI-DRYWS-1/.test(list['Shares Not Yet Confirmed']), JSON.stringify(list['Shares Not Yet Confirmed']));

  const sanction = t.step('Verify and sanction ₹70,000', function () { return epfUpdateLoanApplicationReview(t.token, LA, 'VERIFY_AND_PROCESS', 'Made-up check of the papers', '70000', 'Made-up'); });
  t.ok(sanction);
  t.check('it is sanctioned; the message says shares of ₹14,000 are needed and ₹10,000 are confirmed', /needs shares of ₹14,000, of which ₹10,000 are confirmed/.test(String(sanction.result && sanction.result.message)) && Number(cell(EPF_WS_NEED_)) === 14000, JSON.stringify([sanction.result, cell(EPF_WS_NEED_)]));
  const terms = function (amount) { epfCacheDirty_(); return epfSaveSanctionDetails(t.token, { applicationId: LA, sanctionDate: epfDryIso_(now), amount: amount, rate: 8, months: 48, repaymentMode: 'Term (months)', moratorium: 'No', moratoriumMonths: 0, rebond: 'No' }); };
  const saved = t.step('Sanction terms saved', function () { return terms(70000); });
  t.ok(saved);
  t.check('…the same is kept with the terms', Number(cell(EPF_WS_NEED_)) === 14000 && /only after the share payment is found/.test(saved.result.message), JSON.stringify(saved.result));
  status({ 'Application Status': 'PROCESSING_FEE_RECEIVED' });
  const page = t.step('The payout page', function () { return epfGetLoanDisbursementBankDetails(t.token, LA, epfDryIso_(now)); });
  t.check('…says why it cannot be paid yet', /needs shares of ₹14,000; ₹10,000 are confirmed\. Waiting for the bank statement.*PI-DRYWS-1/.test(String(page.result && page.result.consolidationProblem)), JSON.stringify(page.result && page.result.consolidationProblem || page.result));
  const payOut = function () { return epfDisburseLoan(t.token, LA, { fundAccount: 'Punjab National Bank', transferReference: 'DRYRUN-CHQ-9', disbursementDate: epfDryIso_(now) }); };
  t.refused(t.step('Refused: pay it out before the bank check', payOut), /needs shares of ₹14,000/);

  // The payment is rejected: it stops counting, nothing was paid out on it.
  t.ok(t.step('The copy and then the payment are rejected', function () { const one = epfReviewPaymentIntimation(t.token, 'PI-DRYWS-2', 'REJECTED', 'The same payment was sent twice.', 'INTIMATION'); return one.success ? epfReviewPaymentIntimation(t.token, 'PI-DRYWS-1', 'REJECTED', 'The money did not reach the Society.', 'INTIMATION') : one; }));
  epfCacheDirty_();
  const after = epfCalculateLoanEligibility_(A, 40000);
  t.check('eligibility is back to ₹50,000 with no note', after.eligibleAmount === 50000 && after.provisionalShareNote === '', JSON.stringify([after.eligibleAmount, after.provisionalShareNote]));
  t.refused(t.step('Refused: the payout stays stopped, with what to do', payOut), /not confirmed from the bank.*revised to a lower amount/);
  status({ 'Application Status': 'PROCESSING' });
  const lower = t.step('The sanction is revised to ₹50,000', function () { return terms(50000); });
  t.ok(lower);
  status({ 'Application Status': 'PROCESSING_FEE_RECEIVED' });
  t.check('…and then nothing holds it back', !cell(EPF_WS_NEED_) && !epfGetLoanDisbursementBankDetails(t.token, LA, epfDryIso_(now)).consolidationProblem, JSON.stringify(cell(EPF_WS_NEED_)));

  // Accepted from the bank: the shares are confirmed and hold the payout no more.
  const festival = { 'Loan Type': 'Festival Advance', 'Member ID': B };
  t.check('a festival advance also waits: 40 shares confirmed, 47 needed (₹4,700), 10 sent', epfCalculateLoanEligibility_(B, 40000).festivalEligible === true && /needs shares of ₹4,700; ₹4,000 are confirmed/.test(epfWsPayoutProblem_(festival, B)), epfWsPayoutProblem_(festival, B));
  epfDrySetup_(t, function () { epfDryBankFor_('PI-DRYWS-5'); });
  t.ok(t.step('The statement is uploaded and the payment accepted', function () { return epfReviewPaymentIntimation(t.token, 'PI-DRYWS-5', 'VERIFIED', '', 'INTIMATION'); }));
  epfCacheDirty_();
  const sure = epfCalculateLoanEligibility_(B, 40000);
  t.check('the shares count once, now confirmed, and the payout is free', sure.shareCount === 50 && sure.confirmedShareCredit === 5000 && !sure.provisionalShareNote && epfWsPayoutProblem_(festival, B) === '', JSON.stringify([sure.shareCount, sure.confirmedShareCredit]));
}

function epfDryRunStatementFirst() { return epfDryRunOne_('epfDryRunStatementFirst'); }
function epfDryRunMemberLinks() { return epfDryRunOne_('epfDryRunMemberLinks'); }
function epfDryRunEmailOutbox() { return epfDryRunOne_('epfDryRunEmailOutbox'); }

// The owner's sixteen lines in one press (StatementFirst.js); names, numbers and amounts are made up.
function epfDryScStatementFirst_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, P = function (n) { return 'PI-DRYRUN-SF' + n; };
  let one, plan;
  const ref = function (n) { return '6600000000' + (n < 10 ? '0' + n : n); };
  const pay = function (n, member, day, amount, r, category, loan, id) {
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': id || P(n), 'Member ID': member, 'Payment Date': epfDryDate_(2026, 11, day), 'Payment Mode': 'UPI', 'Total Amount': amount, 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': r, 'Upload Reference': P(n), 'Submitted Date': epfDryDate_(2026, 11, day) });
    epfDrySeed_(S.PAYMENT_ALLOCATIONS, { 'Allocation ID': 'PA-SF' + n, 'Intimation ID': id || P(n), 'Member ID': member, 'Payment Category': category || 'Share Contribution', 'Loan Account ID': loan || '', 'Number of Shares': loan ? '' : amount / 105, 'Component Amount': amount });
  };
  const line = function (n, day, amount, who, x) {
    epfDryBankLine_(Object.assign({ id: 'RCN-SF' + n, date: epfDryDate_(2026, 11, day), amount: amount, ref: ref(n), narration: 'UPI/CR/' + ref(n) + '/' + (who === A ? 'DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' : who === B ? 'DRYRUN BETA/MADEUPBANK/9000000002@ybl' : 'SOMEBODY UNKNOWN/MADEUPBANK/nobody@madeup') }, x || {}));
  };
  epfDrySetup_(t, function () {
    one = t.token;
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); plan = epfDryPortalLoan_(B);
    pay(1, A, 3, 525, ref(1)); line(1, 3, 525, A);                                   // sent and in the bank
    line(2, 4, 525, A); line(3, 4, 525, A);                                          // the same amount twice on one day
    pay(4, A, 5, 525, ref(4)); pay(5, B, 5, 1050, ref(5), '', '', P(4)); line(4, 5, 525, A); line(5, 5, 1050, B);   // one number on two payments
    pay(6, A, 6, 525, ref(6)); line(6, 6, 525, B);                                   // the message came from another member
    pay(7, B, 20, 3000, ref(7), 'Loan EMI', plan); line(7, 20, 3000, B);             // a loan EMI
    line(8, 7, 1, B);                                                                // a ₹1 test
    line(9, 8, 777, '');                                                             // nobody knows who paid
    line(10, 4, 525, A, { ref: ref(2), batch: 'DRYRUN-BATCH-2', narration: 'UPI/CR/' + ref(2) + '/DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis' });   // the file uploaded twice
    line(11, 9, 59, '', { dir: 'DEBIT', narration: 'SMS CHARGES MADEUP' }); line(12, 10, 1250, '', { narration: 'BY INT CREDIT MADEUP' });
    line(13, 11, 2000, '', { dir: 'DEBIT', narration: 'TO CHQ 0001 MADEUP STATIONERY' });
    pay(14, A, 12, 1050, ref(14)); line(14, 12, 1000, A);                            // the bank received less than was told
    line(15, 13, 100, A); line(16, 14, 3000, B);
    pay(17, A, 10, 1575, ref(17));                                                   // never reached the bank
    epfDrySeed_('Statement Upload Log', { 'Bank Ledger Name': 'Punjab National Bank A/c', 'From Date': epfDryDate_(2026, 10, 1), 'To Date': epfDryDate_(2026, 11, 25), 'Uploaded At': new Date(), 'Staged Rows': 16 }, epfDryArchive_());
  });
  const press = function (title) {
    return t.step(title, function () {
      const sum = { calls: 0, done: [], left: [], missing: 0 };
      for (;;) {
        epfCacheDirty_();
        const r = epfAdminCashBankAction(t.token, { action: 'BANK_AUTO', skip: sum.left.map(function (x) { return x.id; }) });
        if (!r || r.success === false) throw new Error(r && r.message);
        sum.calls++; sum.done = sum.done.concat(r.done || []); sum.left = sum.left.concat(r.left || []); sum.missing += Number(r.missing) || 0;
        if (!(r.remaining || r.moreMissing) || sum.calls > 12) return sum;
      }
    });
  };
  const go = press('Record all 16 lines'), sum = go.result || {};
  t.ok(go);
  t.check('all 16 lines are done, none is left', (sum.done || []).length === 16 && !(sum.left || []).length, JSON.stringify(sum));
  t.balanced(go);
  const credits = 525 * 5 + 1050 + 3000 + 1 + 777 + 1250 + 1000 + 100 + 3000, j = t.journal(go);
  t.check('the bank account moved by exactly the statement: in ₹' + credits + ', out ₹2,059', (j.Bank || {}).dr === credits && (j.Bank || {}).cr === 2059, JSON.stringify(j.Bank));
  const lines = function () { epfCacheDirty_(); return epfCbStatementRows_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', false)); }, at = function (n) { return lines().find(function (l) { return l.id === 'RCN-SF' + n; }) || {}; };
  t.check('the copy of the second upload is set aside (no bank line any more), the other fifteen are reconciled', !at(10).id && [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16].every(function (n) { return at(n).status === 'RECONCILED' || at(n).status === 'MATCHED_BOOK'; }), JSON.stringify(lines().map(function (l) { return [l.id, l.status]; })));
  const pi = function (r) { epfCacheDirty_(); return epfReadTable_(S.PAYMENT_INTIMATIONS, false).records.find(function (x) { return String(epfReadCell_(x, 'UPI Transaction ID / UTR')) === r && /SF/.test(String(epfReadCell_(x, 'Upload Reference'))); }); }, is = function (r) { return String(epfReadCell_(pi(r), 'Verification Status')); };
  t.check('no message of a member waits any more', [1, 4, 5, 6, 7, 14, 17].every(function (n) { return is(ref(n)) !== 'PENDING'; }), JSON.stringify([1, 4, 5, 6, 7, 14, 17].map(function (n) { return is(ref(n)); })));
  t.check('the payment that never reached the bank is not counted, and the member is told', is(ref(17)) === 'NOT_RECEIVED_IN_BANK' && EPF_DRY_RUN_.emails.some(function (m) { return m.to.indexOf('cs9000000001') === 0 && /1,575/.test(m.body); }), is(ref(17)));
  const books = function () { epfCacheDirty_(); const b = epfAdminCashBankBook(t.token, '', ''); return b.statement || []; }, later = function () { return books().filter(function (s) { return s.later; }).map(function (s) { return s.id; }); };
  const unsure = later();
  t.check('the unknown payer is in Suspense and on the list to look at later', unsure.indexOf('RCN-SF9') >= 0 && (j['Suspense Account'] || {}).cr >= 777, JSON.stringify(unsure));
  t.check('the message of another member put on this line is on that list too', unsure.indexOf('RCN-SF6') >= 0, JSON.stringify(unsure));
  t.check('the clear lines are not on it', [1, 2, 3, 4, 5, 7, 12].every(function (n) { return unsure.indexOf('RCN-SF' + n) < 0; }), JSON.stringify(unsure));
  const again = press('Press once more');
  t.check('nothing is recorded twice', !(again.result.done || []).length && !t.added(again, S.JOURNAL).length, JSON.stringify(again.result));
  const seen = t.step('“It is right”', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_SEEN', bankRowId: 'RCN-SF9' }); }); t.ok(seen);
  t.check('the line leaves the list, no amount changes', later().indexOf('RCN-SF9') < 0 && !t.added(seen, S.JOURNAL).length);
  line(18, 15, 3000, B); epfCacheDirty_(); epfDrySnapshot_();
  const old = press('A loan payment of 15-11-2026 found after the EMI of 20-11-2026');
  t.check('recorded, not refused', old.result && old.result.done.length === 1 && !old.result.left.length && t.added(old, S.LOAN_TRANSACTIONS).length === 1, JSON.stringify(old.result));
  const jid = function (n) { return String(at(n).linked || '').split(/[,\s]+/); };
  const entry = epfCbJournalEntries_().find(function (e) { return jid(2).indexOf(e.id) >= 0 || jid(2).indexOf(e.sourceId) >= 0 || jid(2).indexOf(String(e.sourceId).replace(/-S\d+$/, '')) >= 0; });
  t.check('the entry of the second line is found', !!entry, JSON.stringify(jid(2)));
  if (!entry) return;
  t.refused(t.step('Refused: taking money of the statement out of the books', function () { return epfAdminCashBankAction(t.token, { action: 'BOOK_REMOVE', journalId: entry.id, reason: 'Made-up reason to remove it' }); }), /on the bank statement/);
  const two = epfDryAdminToken_('DRYRUN-ADMIN-2'); epfDrySnapshot_();
  t.refused(t.step('Refused: Admin-1 changes what it was for', function () { return epfAdminPrepareCleanup(one, { action: 'HEAD_MOVE', target: entry.id, memberId: A, reason: 'Made-up reason for the change' }); }), /changed by Admin-2/);
  const own = epfAdminPrepareCleanup(two, { action: 'HEAD_MOVE', target: entry.id, memberId: A, reason: 'Made-up reason for the change' });
  t.check('Admin-2 is not refused for that reason', !/changed by Admin-2/.test(String(own && own.message || '')), JSON.stringify(own));
}

function epfDryRunSentAgain() { return epfDryRunOne_('epfDryRunSentAgain'); }

// The same payment sent again is accepted with a star; the bank statement settles it (MemberPay.js, StatementFirst.js).
function epfDryScSentAgain_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, PI = S.PAYMENT_INTIMATIONS;
  let plan;
  epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); plan = epfDryPortalLoan_(B); });
  const text = function (amount, day, ref) { return ['Transaction Successful', day + ' Nov 2026, 10:14 AM', 'Paid to', 'THE EMPLOYEES PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY', '₹' + amount, 'UTR: ' + ref].join('\n'); };
  const send = function (u, member, x) { return epfPaySubmit_({ memberId: member }, Object.assign({ pi: u.pi, consent: 'true', paymentMode: 'UPI' }, x), ''); };
  const file = function (body) { return { name: 'receipt.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,' + Utilities.base64Encode(body) }; };
  const row = function (pi) { epfCacheDirty_(); return epfReadTable_(PI, false).records.find(function (r) { return r['Intimation ID'] === pi; }); };
  const set = function (pi, v) { const x = epfReadTable_(PI, true); epfSetRecordFields_(x, x.records.find(function (r) { return r['Intimation ID'] === pi; }), v); epfCacheDirty_(); };
  const shares = function (ref, day) { return { amount: 525, paymentDate: '2026-11-' + day, reference: ref, primary: { purpose: 'SHARES', amount: 525 } }; };
  const ocr = epfOcrProofFileText_, save = epfSavePaymentProof_; let u1, u2, r1, r2;
  try {
    epfSavePaymentProof_ = function () { return 'https://drive.google.com/file/d/DRYRUN' + Utilities.getUuid().replace(/-/g, '') + '/view'; };
    // The same file twice.
    epfOcrProofFileText_ = function () { return text('525', '10', '671100000001'); };
    u1 = t.step('Receipt uploaded', function () { return epfPayStoreReceipt_(A, file('made-up receipt one'), 'PORTAL', 525); }).result;
    r1 = t.step('…and sent', function () { return send(u1, A, shares('671100000001', '10')); }); t.ok(r1);
    epfCacheDirty_();
    u2 = t.step('The same file uploaded again', function () { return epfPayStoreReceipt_(A, file('made-up receipt one'), 'PORTAL', 525); }).result;
    t.check('taken, with the earlier payment named and a new number', u2.success && !u2.refused && u2.pi !== u1.pi && u2.similar[0].id === r1.result.pi && u2.checks.every(function (c) { return c.ok !== false; }), JSON.stringify(u2));
    r2 = t.step('…and sent again', function () { return send(u2, A, shares('671100000001', '10')); }); t.ok(r2);
    // The first one was taken out: the same receipt again is an ordinary payment.
    epfOcrProofFileText_ = function () { return text('1,050', '12', '671100000003'); };
    const x1 = epfPayStoreReceipt_(A, file('made-up receipt two'), 'PORTAL', 1050), s1 = send(x1, A, Object.assign(shares('671100000003', '09'), { amount: 1050, primary: { purpose: 'SHARES', amount: 1050 } }));
    set(s1.pi, { 'Verification Status': 'NOT_RECEIVED_IN_BANK' });
    const x2 = epfPayStoreReceipt_(A, file('made-up receipt two'), 'PORTAL', 1050);
    const s2 = t.step('Sent first with a wrong date and dropped; now with the right date', function () { return send(x2, A, Object.assign(shares('671100000003', '12'), { amount: 1050, primary: { purpose: 'SHARES', amount: 1050 } })); });
    t.check('accepted as an ordinary payment, no star', s2.result.success && !s2.result.star && s2.result.provisional === true, JSON.stringify(s2.result));
  } finally { epfOcrProofFileText_ = ocr; epfSavePaymentProof_ = save; }
  t.check('the star, the first number and nothing posted', r2.result.star === true && r2.result.sameAs === r1.result.pi && /★ SENT AGAIN/.test(row(r2.result.pi)['Member Note']) && !t.added(r2, S.JOURNAL).length, JSON.stringify(r2.result));
  const pv = epfPvList_(A), chip = epfPvState_(row(r2.result.pi));
  t.check('the member sees both, counted once', chip.state === 'STAR' && pv.waiting.some(function (x) { return x.pi === r2.result.pi && x.state === 'STAR'; }) && pv.items.some(function (x) { return x.pi === r1.result.pi; }) && !pv.items.some(function (x) { return x.pi === r2.result.pi; }), JSON.stringify(pv).slice(0, 600));

  // Looks the same, but is a real second payment.
  const b1 = epfDryUpload_(B, 'zzz'), b2 = epfDryUpload_(B, 'zzz');
  const p1 = send(b1, B, { amount: 1000, paymentDate: '2026-11-14', reference: '671100000005', primary: { purpose: 'LOAN', amount: 1000, loanRef: plan } }); epfCacheDirty_();
  const p2 = t.step('Same amount on the same day, another reference, not ticked', function () { return send(b2, B, { amount: 1000, paymentDate: '2026-11-14', reference: '671100000006', primary: { purpose: 'LOAN', amount: 1000, loanRef: plan } }); });
  t.check('a star too', p1.success && p2.result.success && p2.result.star === true, JSON.stringify([p1.message, p2.result]));

  // While a payment still waits, one of another date is taken too (it was refused: "Select the oldest unpaid EMI months").
  const C = 'CS9000000044'; let planC;
  epfDrySetup_(t, function () {
    epfDryMember_(C, 'DRYRUN CHANDRA MADEUP'); planC = epfDryPortalLoan_(C);
    epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': 'LA-DRYRUN-SA', 'Member ID': C, 'Loan Type': 'Regular Loan', 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': 100000, 'Processing Fee Due': 100 });
  });
  const emi = function (day, ref) { const u = epfDryUpload_(C, text('3,000', day, ref)); return t.step('EMI paid on ' + day + '-11-2026', function () { epfCacheDirty_(); return send(u, C, { amount: 3000, paymentDate: '2026-11-' + day, reference: ref, primary: { purpose: 'LOAN', amount: 3000, loanRef: planC } }); }); };
  const e1 = emi('03', '671100000011'), e2 = emi('12', '671100000012'); t.ok(e1); t.ok(e2);
  const monthOf = function (pi) { epfCacheDirty_(); return String(epfReadTable_(S.PAYMENT_ALLOCATIONS, false).records.find(function (a) { return a['Intimation ID'] === pi; })['EMI Months']); };
  t.check('both taken, no star, each with its own EMI month', !e1.result.star && !e2.result.star && e2.result.provisional === true && /2026-10/.test(monthOf(e1.result.pi)) && /2026-11/.test(monthOf(e2.result.pi)), monthOf(e1.result.pi) + ' / ' + monthOf(e2.result.pi));
  const back = epfPayFitMonths_(C, { paymentType: 'Loan EMI', loanAccountId: planC, emiMonths: ['2026-11'], emiMonth: '2026-11', amount: 3000, paymentDate: '2026-11-12' });
  t.check('accepted before the earlier one: it takes the oldest open month', back.emiMonth === '2026-10' && back.paymentType === 'Loan EMI', JSON.stringify(back));
  const fee = epfDryUpload_(C, text('100', '15', '671100000013')), f1 = t.step('Processing fee whose period cannot be worked out', function () { return send(fee, C, { amount: 100, paymentDate: '2026-11-15', reference: '671100000013', primary: { purpose: 'FEE', amount: 100, applicationId: 'LA-DRYRUN-SA' } }); });
  t.check('taken for the office with the reason, not refused', f1.result.success && f1.result.office === true && /OFFICE CHECK: sent for loan processing fee/.test(row(f1.result.pi)['Member Note']), JSON.stringify(f1.result));
  const y = new Date().getFullYear(), noYear = epfParsePaymentReceipt_('Paid to\nSOCIETY\n31 Dec, 10:14 AM\n₹525').date;
  t.check('a receipt without a year: the last such day', noYear === (new Date() >= new Date(y, 11, 31) ? y : y - 1) + '-12-31', noYear);

  const bank = function (id, day, amount, ref, who) { epfDryBankLine_({ id: id, date: epfDryDate_(2026, 11, day), amount: amount, ref: ref, narration: 'UPI/CR/' + ref + '/' + who }); };
  bank('RCN-SA4', 12, 3000, '671100000012', 'DRYRUN CHANDRA/MADEUPBANK/9000000044@okaxis');
  epfCacheDirty_();
  const ok2 = t.step('The office accepts the later EMI first', function () { return epfReviewPaymentIntimation(t.token, e2.result.pi, 'VERIFIED', 'Checked (dry run)', 'INTIMATION'); }); t.ok(ok2); t.balanced(ok2);
  t.check('in the books for ₹3,000', (t.journal(ok2).Bank || {}).dr === 3000, JSON.stringify(t.journal(ok2)));
  bank('RCN-SA1', 10, 525, '671100000001', 'DRYRUN ALPHA/MADEUPBANK/9000000001@okaxis');
  bank('RCN-SA2', 14, 1000, '671100000005', 'DRYRUN BETA/MADEUPBANK/9000000002@ybl');
  bank('RCN-SA3', 14, 1000, '671100000006', 'DRYRUN BETA/MADEUPBANK/9000000002@ybl');
  epfDrySeed_('Statement Upload Log', { 'Bank Ledger Name': 'Punjab National Bank A/c', 'From Date': epfDryDate_(2026, 10, 1), 'To Date': epfDryDate_(2026, 11, 25), 'Uploaded At': new Date(), 'Staged Rows': 3 }, epfDryArchive_());
  epfCacheDirty_(); epfDrySnapshot_();
  const emails = EPF_DRY_RUN_.emails.length;
  const go = t.step('Record all lines', function () { let r, n = 0; do { epfCacheDirty_(); r = epfAdminCashBankAction(t.token, { action: 'BANK_AUTO', skip: [] }); } while (r.success && (r.remaining || r.moreMissing) && ++n < 8); return r; });
  t.ok(go); t.balanced(go);
  t.check('the bank has ₹525 once and ₹1,000 twice: ₹2,525 in the books', (t.journal(go).Bank || {}).dr === 2525, JSON.stringify(t.journal(go).Bank));
  const st = function (pi) { return String(row(pi)['Verification Status']); };
  t.check('the copy is closed as the same payment, not as "not received"', st(r2.result.pi) === EPF_SF_RECORDED_ && !/PENDING|NOT_RECEIVED/.test(st(r1.result.pi)), st(r1.result.pi) + ' / ' + st(r2.result.pi) + ' / ' + row(r2.result.pi)['Verification Remarks']);
  t.check('no "not received" message about it', !EPF_DRY_RUN_.emails.slice(emails).some(function (m) { return m.body.indexOf(r2.result.pi) >= 0; }));
  t.check('the real second payment is recorded', [p1.pi, p2.result.pi].every(function (x) { return !/PENDING|NOT_RECEIVED/.test(st(x)); }), st(p1.pi) + ' / ' + st(p2.result.pi));
}

// Private links in bulk, by email and WhatsApp (MemberLinks.js). Everything made up; Meta is a stand-in.
function epfDryScMemberLinks_(t) {
  const A = EPF_DRY_MEMBER_A_, B = 'CS9000000042', C = 'CS9000000043', S = EPF_PORTAL_SHEETS, out = function () { return EPF_DRY_RUN_.emails.length; };
  const full = { 'Date of Birth': epfDryDate_(1980, 1, 1), 'Gender': 'Female', 'Marital Status': 'Married', 'Designation': 'SSA', 'Office / Regional Office': 'Hubballi', 'Date of Joining EPFO': epfDryDate_(2005, 1, 1), 'Residential Address': 'Made-up lane 5' };
  const change = function (id, v) { const m = epfReadTable_(S.MEMBERS, true); epfSetRecordFields_(m, m.records.find(function (r) { return epfReadCell_(r, 'Member ID') === id; }), v); epfCacheDirty_(); };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryPortalLoan_(A);
    epfDryMember_(B, 'DRYRUN BHIMA MADEUP', { 'Email ID': '' });
    epfDryMember_(C, 'DRYRUN CHAYA MADEUP', full);
    epfDrySeed_(S.SETTINGS, { 'Setting Name': 'PAYMENT_UPI_ID', 'Setting Value': 'madeup.society@madeupbank', 'Status': 'Active' });
    epfDrySeed_(S.NOMINEES, { 'Nominee ID': 'NOM-DRYRUN-C', 'Member ID': C, 'Nominee Name': 'DRYRUN NOMINEE MADEUP', 'Relationship': 'Son', 'Date of Birth': epfDryDate_(2010, 1, 1), 'Mobile Number': '9000000044', 'Email ID': 'n@example.invalid', 'Nominee Status': 'Active' });
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-ML1', 'Member ID': C, 'Total Amount': 525, 'Payment Date': epfDryDate_(2026, 12, 20), 'Verification Status': 'REJECTED', 'Verification Remarks': 'Made-up reason' });
    epfDryJournal_('JRN-DRYRUN-ML1', { date: epfDryDate_(2026, 12, 1), sourceType: 'SHARE_FEE_DUE', sourceId: 'SFD-DRYRUN-ML1', memberId: C, lines: [['Share Fee Receivable', 25, 0], ['Share Fee Income', 0, 25]] });
  });
  const links = []; let answer = null, calls = [];
  EPF_DRY_OUTBOX_ = true;
  EPF_DRY_WHATSAPP_ = function (method, path, payload) { calls.push({ method: method, path: path, payload: payload }); return answer(method, path, payload); };
  try {
    const list = t.step('Who has something pending', function () { return epfAdminMemberLinks(t.token); }); t.ok(list);
    const of = function (id) { return list.result.members.find(function (m) { return m.id === id; }) || { items: [] }; }, groups = function (id) { return of(id).items.map(function (i) { return i.group; }).join(' '); };
    t.check('details, nominee and EMI of the first member', /PROFILE/.test(groups(A)) && /NOMINEE/.test(groups(A)) && /EMI/.test(groups(A)), groups(A));
    t.check('the member without email is asked for it; share fee and refused payment are listed', /PROFILE/.test(groups(B)) && !of(B).email && /FEE/.test(groups(C)) && /CORRECT/.test(groups(C)) && !/PROFILE|NOMINEE/.test(groups(C)), groups(B) + ' / ' + groups(C));
    t.check('the message for everybody: link without login, UPI ID of the settings, no name or amount', /\?pay=1/.test(list.result.payMessage) && list.result.payMessage.indexOf('UPI ID: ' + epfSocietyPaymentDetails_().upiId) > 0 && /upload the receipt on the same link/.test(list.result.payMessage) && !/MADEUP|₹/.test(list.result.payMessage), list.result.payMessage);
    const before = out();
    const made = t.step('Make the messages by email and WhatsApp for all three', function () { return epfAdminMemberLinksMake(t.token, [A, B, C], 'BOTH'); }); t.ok(made);
    t.check('two emails and three WhatsApp messages wait, nothing is sent, the missing email is named', out() === before && made.result.emails === 2 && made.result.whatsapp === 3 && made.result.left.length === 1 && /no email/.test(made.result.left[0].why), JSON.stringify(made.result));
    t.check('one link for each member; the sheet of links holds no key', t.added(made, EPF_ML_SHEET_).length === 3 && !/todo=/.test(JSON.stringify(t.added(made, EPF_ML_SHEET_))));
    const again = t.step('Press it again', function () { return epfAdminMemberLinksMake(t.token, [A, B, C], 'BOTH'); });
    t.check('no second message while the first one waits', again.result.emails === 0 && again.result.whatsapp === 0 && again.result.left.length === 3, JSON.stringify(again.result));
    const mail = epfAdminMailList(t.token).waiting.find(function (x) { return x.memberId === A; }), text = epfAdminMailRead(t.token, mail.id).body;
    t.check('the email says what is pending, Kannada first, without amounts', /ಸಾಲದ ಕಂತು/.test(text) && text.indexOf('ಸಾಲದ ಕಂತು') < text.indexOf('pay the loan EMI') && !/₹/.test(text), text);

    const wa = epfAdminWhatsappList(t.token), msg = function (id) { return wa.waiting.find(function (x) { return x.memberId === id; }); };
    t.check('WhatsApp to be sent: three wait, no account connected', wa.success && wa.total === 3 && !wa.account.connected && !/todo=/.test(JSON.stringify(wa)), JSON.stringify(wa).slice(0, 300));
    [A, B, C].forEach(function (id) { links[id] = (epfAdminWhatsappRead(t.token, msg(id).id).text.match(/todo=([a-f0-9]{64})$/) || [])[1]; });
    const read = epfAdminWhatsappRead(t.token, msg(A).id);
    t.check('the message opens in WhatsApp for the member’s number with its own link', read.url.indexOf('https://wa.me/919000000001?text=') === 0 && !!links[A] && links[A] !== links[B] && !/\{\{/.test(read.text), read.text);
    t.check('without the account nothing goes at once', epfAdminWhatsappSend(t.token, [msg(A).id]).success === false && !calls.length);

    /* the member's page */
    const page = t.step('The member opens the link', function () { return epfMemberLinkInfo(links[A]); }); t.ok(page);
    const kinds = function (r) { return (r.items || []).map(function (i) { return i.kind; }).join(' '); }, emi = page.result.items.find(function (i) { return i.kind === 'EMI'; }) || {};
    const dues = epfPublicPaymentDues({ link: links[A] });
    t.check('details, nominee and EMI, with the amount of the payment window', /MEMBER_DETAILS/.test(kinds(page.result)) && /NOMINEE_DETAILS/.test(kinds(page.result)) && emi.amount > 0 && dues.success && (dues.dues.find(function (d) { return d.purpose === 'LOAN'; }) || {}).due === emi.amount, JSON.stringify(page.result));
    t.check('no name, account number, Member ID or balance on it', !/ALPHA|PLAN-|SPAN-|CS9|100000|1,00,000/.test(JSON.stringify(page.result) + JSON.stringify(dues)), JSON.stringify(page.result));
    const go = t.step('Fill in the details', function () { return epfMemberLinkGo(links[A], 'MEMBER_DETAILS'); }); t.ok(go);
    t.check('it opens the existing private details page', /\?intake=1#lookup-/.test(go.result.url) && !!intakeLoadPrefill(go.result.url.split('#lookup-')[1]).mobile, go.result.url);
    t.check('without an email on record it opens the email step', /\?intake=1&mobile=9000000042$/.test(epfMemberLinkGo(links[B], 'EMAIL_REGISTRATION').url));
    t.check('a refused payment opens only that payment, and only the own one', /\?payment=[a-f0-9]{64}$/.test(epfMemberLinkGo(links[C], 'PAYMENT_CORRECTION', 'PI-DRYRUN-ML1').url) && !epfMemberLinkGo(links[A], 'PAYMENT_CORRECTION', 'PI-DRYRUN-ML1').success);
    t.check('what is not pending cannot be opened', epfMemberLinkGo(links[C], 'MEMBER_DETAILS').done === true);
    t.check('a wrong or shortened key opens nothing', !epfMemberLinkInfo('a'.repeat(64)).success && !epfMemberLinkInfo(links[A].slice(1)).success && !epfPublicPaymentDues({ link: 'a'.repeat(64) }).success);
    epfDrySetup_(t, function () { change(A, full); });
    t.check('what is done goes from the page by itself', !/MEMBER_DETAILS/.test(kinds(epfMemberLinkInfo(links[A]))) && /EMI/.test(kinds(epfMemberLinkInfo(links[A]))));
    epfDrySetup_(t, function () { change(A, { 'Email ID': 'other@example.invalid' }); });
    t.check('the link ends when the email on record changes', /has ended/.test(epfMemberLinkInfo(links[A]).message) && !epfPublicPaymentDues({ link: links[A] }).success);
    epfDrySetup_(t, function () { change(A, { 'Email ID': 'cs9000000001@example.invalid' }); });

    /* one by one */
    t.ok(t.step('Sent by hand in WhatsApp', function () { return epfAdminWhatsappMark(t.token, [msg(B).id], 'SENT'); }));
    t.check('it is recorded and its link is no longer kept', epfAdminWhatsappList(t.token).total === 2 && !/todo=/.test(epfAdminWhatsappRead(t.token, msg(B).id).text) && epfMemberLinkInfo(links[B]).success);
    epfAdminWhatsappMark(t.token, [msg(C).id], 'LEAVE');
    t.check('left unsent, and put back', epfAdminWhatsappList(t.token).total === 1 && epfAdminWhatsappMark(t.token, [msg(C).id], 'BACK').count === 1 && epfAdminWhatsappList(t.token).total === 2);

    /* through the WhatsApp Business account */
    const secret = 'MADEUP' + new Array(60).join('x'), entry = { phone: '100000000000001', account: '100000000000002', token: secret };
    answer = function () { return { code: 401, body: { error: { code: 190, message: 'Invalid token' } } }; };
    const refused = epfAdminWhatsappConnect(t.token, entry);
    t.check('a wrong token is refused in words and not kept', !refused.success && /no longer valid/.test(refused.message) && !epfWaAccount_().connected, refused.message);
    let status = '';
    answer = function (method, path, payload) {
      if (/phone_numbers/.test(path)) return { code: 200, body: { data: [{ id: entry.phone, display_phone_number: '+91 90000 00099', verified_name: 'Made-up Society' }] } };
      if (/message_templates$/.test(path)) { status = 'PENDING'; return { code: 200, body: { id: '1', status: status } }; }
      if (/message_templates\?/.test(path)) return { code: 200, body: { data: status ? [{ name: epfWaTemplateName_('kn'), status: status, category: 'UTILITY', language: 'kn', rejected_reason: 'NONE' }] : [] } };
      if (/\/messages$/.test(path)) return payload.to === '919000000043' ? { code: 400, body: { error: { code: 131026, message: 'Message undeliverable' } } } : { code: 200, body: { messages: [{ id: 'wamid.MADEUP' }] } };
      return { code: 404, body: {} };
    };
    const connected = t.step('Connect the account', function () { return epfAdminWhatsappConnect(t.token, entry); }); t.ok(connected);
    t.check('the token never comes back to the page', connected.result.account.connected && JSON.stringify(connected.result).indexOf('MADEUPxxx') < 0);
    const asked = epfAdminWhatsappWording(t.token, 'ASK', 'kn'), sentBody = (calls.find(function (c) { return /message_templates$/.test(c.path); }) || {}).payload || { components: [{ text: '' }, { buttons: [{}] }] };
    t.check('the wording is given to Meta: utility, at most 1,024 letters, the link last in the address', asked.account.wording === 'PENDING' && sentBody.category === 'UTILITY' && sentBody.components[0].text.length <= 1024 && /\?todo=\{\{1\}\}$/.test(sentBody.components[1].buttons[0].url) && sentBody.components[0].example.body_text[0].length === 4 && sentBody.components[1].buttons[0].text.length <= 25, JSON.stringify(asked));
    t.check('nothing goes while Meta is checking', !epfAdminWhatsappSend(t.token, [msg(A).id]).success);
    status = 'APPROVED'; epfAdminWhatsappWording(t.token, 'LOOK', '');
    const sent = t.step('Send both at once', function () { return epfAdminWhatsappSend(t.token, [msg(A).id, msg(C).id]); }); t.ok(sent);
    const go1 = (calls.find(function (c) { return /\/messages$/.test(c.path); }) || {}).payload;
    t.check('one goes, with name, what is pending and the member’s own link; the other says why not', sent.result.sent.length === 1 && sent.result.failed.length === 1 && /may not use WhatsApp/.test(sent.result.failed[0].message) && go1.to === '919000000001' && go1.template.components[1].parameters[0].text === links[A] && go1.template.components[0].parameters.length === 4, JSON.stringify(sent.result));
    const n = calls.length; epfAdminWhatsappSend(t.token, [msg(A).id]);
    t.check('it is not sent twice; the other one waits again', calls.length === n && epfAdminWhatsappList(t.token).total === 1);
    answer = function () { throw new Error('Address unavailable'); };
    epfAdminWhatsappSend(t.token, [msg(C).id]);
    t.check('no answer from Meta: it is said that it may have gone', /may have reached/.test(epfAdminWhatsappList(t.token).waiting[0].error) && !epfAdminWhatsappSend(t.token, [msg(C).id]).sent.length);
    t.check('disconnected again', epfAdminWhatsappConnect(t.token, { remove: true }).success && !epfWaAccount_().connected && !epfProps_().getProperty('WHATSAPP_ACCESS_TOKEN'));
    t.check('administrators only', !epfAdminMemberLinks(epfDryAuditorToken_()).success && !epfAdminMemberLinksMake('nobody', [A], 'BOTH').success && !epfAdminWhatsappSend('nobody', []).success);
  } finally { EPF_DRY_OUTBOX_ = false; EPF_DRY_WHATSAPP_ = null; }
}

// Every email waits until an administrator presses Send (EmailOutbox.js).
function epfDryScEmailOutbox_(t) {
  const A = EPF_DRY_MEMBER_A_, mail = 'cs9000000001@example.invalid', out = function () { return EPF_DRY_RUN_.emails.length; };
  epfDrySetup_(t, function () { epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); });
  EPF_DRY_OUTBOX_ = true;
  try {
    // The registered name (letterhead) signs every letter once; the UPI payment name stays as it was.
    const full = 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited';
    ['The EPF Employees’ Co-operative Credit Society Limited', full].forEach(function (name) {
      const letter = epfApplySocietyAdminSignature_('Dear Alpha,\n\nMade-up letter.\n\nYours faithfully,\nFor ' + name + '\nAuthorised Signatory');
      t.check('a letter closing with "' + name.slice(0, 22) + '…" gets one signature, with the registered name', letter.split('Society Limited').length === 2 && letter.indexOf(full + ' (R)') > 0 && letter.indexOf('Yours faithfully') < 0, letter);
    });
    t.check('the name in UPI requests is not changed by it', APP_CONFIG.SOCIETY_PAYEE_NAME === 'The EPF Employees’ Co-operative Credit Society Limited', APP_CONFIG.SOCIETY_PAYEE_NAME);
    const before = out();
    const put = t.step('Three emails are made by saving records', function () {
      epfSendSocietyEmail_({ to: mail, subject: 'EPF Society payment receipt – RCP-MADEUP-1', body: 'Dear Alpha,\n\nMade-up receipt.', actionLink: { url: 'https://example.invalid/?payment=1', label: 'Open' } });
      epfEmail_(mail, 'Made-up letter', '=Payment Intimation ID: PI-MADEUP-2');
      epfSendSocietyEmail_(mail, 'Made-up third email', 'Third');
      return { success: true };
    });
    t.ok(put);
    t.check('none is sent, three wait', out() === before && t.added(put, EPF_MAIL_SHEET_).length === 3, String(out() - before));
    const list = t.step('Emails to be sent', function () { return epfAdminMailList(t.token); }); t.ok(list);
    const w = list.result.waiting, by = function (text) { return w.find(function (x) { return x.subject.indexOf(text) >= 0; }) || {}; };
    t.check('each shows who, about what and the record', w.length === 3 && by('receipt').name === 'DRYRUN ALPHA MADEUP' && by('receipt').about === 'RCP-MADEUP-1' && by('letter').about === 'PI-MADEUP-2', JSON.stringify(w));
    t.check('the text is read as it was written, never as a formula', epfAdminMailRead(t.token, by('letter').id).body === '=Payment Intimation ID: PI-MADEUP-2');
    const sent = t.step('Send one', function () { return epfAdminMailSend(t.token, [by('receipt').id]); });
    t.check('only that one goes out, with its private link', out() === before + 1 && sent.result.sent.length === 1 && EPF_DRY_RUN_.emails[before].link === 'https://example.invalid/?payment=1', JSON.stringify(sent.result));
    const twice = t.step('Send it again', function () { return epfAdminMailSend(t.token, [by('receipt').id]); });
    t.check('it is not sent twice', out() === before + 1 && !twice.result.sent.length);
    t.ok(t.step('Leave one unsent', function () { return epfAdminMailSetAside(t.token, [by('letter').id], 'LEAVE'); }));
    epfAdminMailSend(t.token, [by('letter').id]);
    t.check('it stays unsent', out() === before + 1 && epfAdminMailList(t.token).total === 1);
    epfAdminMailSetAside(t.token, [by('letter').id], 'BACK');
    t.check('put back it waits again', epfAdminMailList(t.token).total === 2);
    t.ok(t.step('A login code', function () { return epfSendSocietyEmail_({ now: true, to: mail, subject: 'Made-up code', body: 'Code 123456' }) || { success: true }; }));
    t.check('a code somebody asked for goes at once', out() === before + 2 && epfAdminMailList(t.token).total === 2);
    // The short code email (CodeEmail.js, owner 27-12-2026): code first in the subject, Kannada before English, the ring picture.
    epfSendCodeEmail_(mail, 'DRYRUN ALPHA MADEUP', '482913', 'LOGIN');
    const cm = EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1] || {};
    t.check('the code email goes at once, with the code first in its subject', out() === before + 3 && /^482913 ಲಾಗಿನ್ ಕೋಡ್ · Login code/.test(cm.subject), cm.subject);
    t.check('its lines are short, Kannada first', cm.body.split('\n').length <= 8 && cm.body.indexOf('ನಿಮ್ಮ') < 0 && cm.body.indexOf('ಲಾಗಿನ್ ಕೋಡ್: 482913') < cm.body.indexOf('Login code: 482913') && !/OTP/.test(cm.body + cm.subject), cm.body);
    t.check('the office code says ten minutes', (epfSendCodeEmail_(mail, '', '111222', 'OFFICE'), /10 minutes/.test(EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1].body)));
    t.check('the turning ring is a picture inside the mail', /^R0lGOD/.test(EPF_CODE_RING_GIF_) && EPF_CODE_RING_GIF_.length < 40000);
    t.check('administrators only', epfAdminMailList(epfDryAuditorToken_()).success === false && epfAdminMailSend('nobody', [by('third').id]).success === false);
  } finally { EPF_DRY_OUTBOX_ = false; }
}

// Members' shares counted once (ShareCheck.js). Everything made up.
function epfDryScShareCheck_(t) {
  const S = EPF_PORTAL_SHEETS, id = function (n) { return 'CS900000003' + n; }, app = function (n) { return 'MA-DRYRUN-SC' + n; }, ref = function (n) { return '65500000093' + n; };
  let token2 = '';
  const shares = function (n) { epfCacheDirty_(); return epfShareBalance_(id(n)).shares; };
  const share = function (n, receipt, count, day, remarks, status) { epfDrySeed_(S.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-DRYRUN-' + n + '-' + receipt, 'Member ID': id(n), 'Transaction Date': day, 'Transaction Type': 'Purchase', 'Number of Shares': count, 'Share Value': 100, 'Total Amount': count * 100, 'Receipt Number': receipt, 'Verification Status': status || 'VERIFIED', 'Remarks': remarks || '' }); };
  const joinRow = function (n) { share(n, 'RCP-DRYRUN-J' + n, 5, epfDryDate_(2026, 12, 12), 'New membership application ' + app(n) + '; share fee receipt RCP-DRYRUN-F' + n); };
  const application = function (n, status) { epfDrySeed_(S.MEMBERSHIP_APPLICATIONS, { 'Application ID': app(n), 'Application Type': 'New Membership', 'Applicant Name': 'DRYRUN JOINER ' + n + ' MADEUP', 'Email ID': 'j' + n + '@example.invalid', 'Final Approval Status': status || 'ACTIVE', 'Approved Member ID': status ? '' : id(n), 'Member ID': status ? '' : id(n),
    'Payment Intimation Status': status ? 'PENDING' : 'VERIFIED', 'Payment Amount': 625, 'Payment Date': epfDryDate_(2026, 12, 11), 'Payment Mode': 'UPI', 'Payment Reference': ref(n), 'Number of Shares Applied': 5 }); };
  const receipts = function (n) { [['Membership Fee', 100], ['Share Contribution', 500], ['Share Fee', 25]].forEach(function (h, i) { epfDrySeed_(S.RECEIPTS, { 'Receipt Number': 'RCP-DRYRUN-' + n + i, 'Transaction Date': epfDryDate_(2026, 12, 11), 'Member ID': app(n), 'Account Head': h[0], 'Amount': h[1], 'Payment Mode': 'UPI', 'Bank/UPI Reference': ref(n), 'Verification Status': 'VERIFIED', 'Remarks': 'Application ID: ' + app(n) + ' | New membership payment; proof: ' }); }); };
  const member = function (n, opening, joined) { epfDryMember_(id(n), 'DRYRUN JOINER ' + n + ' MADEUP', { 'Opening Share Balance': opening, 'Date of Admission': joined || epfDryDate_(2026, 12, 12) }); };
  const again = function (n) { // the bank line recorded as new shares before the correction
    epfDryJournal_('JRN-DRYRUN-A' + n, { date: epfDryDate_(2026, 12, 11), sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-DRYRUN-A' + n, memberId: id(n), reference: ref(n), lines: [['Bank', 525, 0], ['Share Capital', 0, 500], ['Share Fee Income', 0, 25]] });
    share(n, 'JRN-DRYRUN-A' + n, 5, epfDryDate_(2026, 12, 11));
  };
  const line = function (n) { return epfDryBankLine_({ date: epfDryDate_(2026, 12, 11), amount: 625, ref: ref(n), narration: 'UPI/CR/' + ref(n) + '/DRYRUN JOINER/MADEUPBANK/900000003' + n + '@ybl' }); };
  const lineOf = function (l) { epfCacheDirty_(); return epfCbStatementRows_(epfFinanceBankQueueTables_('DRYRUN-ADMIN', false)).find(function (s) { return s.id === l; }) || {}; };
  const live = function (n) { epfCacheDirty_(); return epfReadTable_(S.RECEIPTS, true).records.filter(function (r) { return epfScReceiptApp_(r.Remarks) === app(n) && epfScLive_(r); }).length; };
  const item = function (r, n) { return (r.rows || []).find(function (x) { return x.memberId === id(n); }); };

  /* 1. the reset takes the joining shares along; the bank line brings them back once */
  epfDrySetup_(t, function () { token2 = epfDryAdminToken_('DRYRUN-ADMIN-2'); application(1, 'ACCEPTED_PENDING_PAYMENT'); line(1); epfCacheDirty_(); });
  t.ok(t.step('Joining payment of ₹625 accepted against the bank line', function () { return epfReviewNewMemberPayment(t.token, app(1), 'VERIFY', '', '', ''); }));
  epfDrySetup_(t, function () {
    member(1, 0); joinRow(1);
    const apps = epfReadTable_(S.MEMBERSHIP_APPLICATIONS, true); epfSetRecordFields_(apps, apps.records.find(function (a) { return a['Application ID'] === app(1); }), { 'Final Approval Status': 'ACTIVE', 'Approved Member ID': id(1), 'Member ID': id(1) });
  });
  t.check('5 shares after joining, nothing to correct', shares(1) === 5 && !item(epfAdminShareCheck(t.token), 1), JSON.stringify(item(epfAdminShareCheck(t.token), 1)));
  const prep = epfAdminPrepareCleanup(t.token, { action: 'PNB_RESET', memberId: '*ALL*', target: 'PNB', reason: 'Upload again month by month (dry run).' });
  const reset = t.step('PNB reset', function () { return epfAdminDecideCleanup(token2, prep.requestId, 'APPROVE', 'Checked the preview'); }); t.ok(reset); t.balanced(reset);
  t.check('the joining shares and the three receipts go with the payment', shares(1) === 0 && live(1) === 0, shares(1) + ' / ' + live(1));
  let l1 = '';
  epfDrySetup_(t, function () { l1 = line(1); });
  const all = t.step('The bank line comes again: Record all lines', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_AUTO' }); }); t.ok(all); t.balanced(all);
  t.check('put back once: 5 shares, three receipts, no new share row, line reconciled', shares(1) === 5 && live(1) === 3 && !t.added(all, S.SHARE_TRANSACTIONS).length && lineOf(l1).status === 'RECONCILED', shares(1) + ' ' + live(1) + ' ' + JSON.stringify(lineOf(l1).status) + JSON.stringify(all.result));
  t.check('membership fee, shares and share fee are in the books again', (t.journal(all)['Share Capital'] || {}).cr === 500 && (t.journal(all)['Membership Fee Income'] || {}).cr === 100, JSON.stringify(t.journal(all)));
  t.check('nothing to correct', !item(epfAdminShareCheck(t.token), 1), JSON.stringify(item(epfAdminShareCheck(t.token), 1)));

  /* 2. an earlier reset left the joining shares; the line is recorded by hand as shares */
  let l2 = '';
  epfDrySetup_(t, function () { application(2); receipts(2); member(2, 0); joinRow(2); l2 = line(2); });
  t.check('listed to look at while the joining payment is missing', (item(epfAdminShareCheck(t.token), 2) || { causes: [{ key: 'x' }] }).causes.every(function (c) { return !c.key && /not in the books/.test(c.text); }), JSON.stringify(item(epfAdminShareCheck(t.token), 2)));
  const hand = t.step('Recorded by hand: shares ₹525 and membership fee ₹100', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [{ bankRowId: l2, lines: [{ type: 'MEMBER', memberId: id(2), purpose: 'SHARES', amount: 525 }, { type: 'MEMBER', memberId: id(2), purpose: 'MEMBERSHIP_FEE', amount: 100 }] }] }); }); t.ok(hand); t.balanced(hand);
  t.check('the joining shares stop counting by themselves: 5, not 10', shares(2) === 5 && live(2) === 0 && !item(epfAdminShareCheck(t.token), 2), shares(2) + ' ' + JSON.stringify(item(epfAdminShareCheck(t.token), 2)));

  /* 3. counted twice before this correction, and an opening for a member who joined in December */
  epfDrySetup_(t, function () {
    application(3); receipts(3); member(3, 1095); joinRow(3); again(3);
    epfDryJournal_('JRN-DRYRUN-CASH3', { date: epfDryDate_(2026, 12, 16), sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'CASH-DRYRUN-3', memberId: id(3), mode: 'Cash', lines: [['Cash in Hand', 21000, 0], ['Share Capital', 0, 20000], ['Share Fee Income', 0, 1000]] });
    share(3, 'JRN-DRYRUN-CASH3', 200, epfDryDate_(2026, 12, 16));
    member(4, 60, epfDryDate_(2021, 4, 1));
    application(5); receipts(5); member(5, 0); joinRow(5); again(5);
    epfDryJournal_('JRN-DRYRUN-J5', { date: epfDryDate_(2026, 12, 11), sourceType: 'NEW_MEMBERSHIP_PAYMENT', sourceId: app(5), reference: ref(5), lines: [['Bank', 625, 0], ['Share Capital', 0, 500], ['Share Fee Income', 0, 25], ['Membership Fee Income', 0, 100]] });
    application(7); receipts(7); member(7, 0); joinRow(7); epfDryJournal_('JRN-DRYRUN-A7', { date: epfDryDate_(2026, 12, 11), sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-DRYRUN-A7', memberId: id(7), reference: 'BANKREC-1', lines: [['Bank', 525, 0], ['Share Capital', 0, 500], ['Share Fee Income', 0, 25]] }); share(7, 'JRN-DRYRUN-A7', 5, epfDryDate_(2026, 12, 11));
    member(6, 0); share(6, 'RCP-DRYRUN-NOBOOKS', 10, epfDryDate_(2026, 12, 1));
  });
  const list = t.step('Members’ Shares to Check', function () { return epfAdminShareCheck(t.token); }); t.ok(list);
  const x = item(list.result, 3) || { causes: [] };
  t.check('shows 1,305 now and 205 as correct, both reasons certain', x.now === 1305 && x.correct === 205 && x.causes.length === 2 && x.causes.every(function (c) { return c.sure && c.key; }), JSON.stringify(x));
  t.check('an opening Tally does not have, on an older member: no tick by itself', (item(list.result, 4) || { causes: [{ sure: true }] }).causes.every(function (c) { return c.key === 'OPENING' && !c.sure; }), JSON.stringify(item(list.result, 4)));
  t.check('shares without money in the books are only shown', (item(list.result, 6) || { causes: [{ key: 'x' }] }).causes.every(function (c) { return !c.key; }), JSON.stringify(item(list.result, 6)));
  const y = item(list.result, 7) || { causes: [{}] };
  t.check('without the same bank reference it is offered, but not ticked', y.now === 10 && y.correct === 5 && y.causes.length === 1 && /^JOIN:/.test(y.causes[0].key) && !y.causes[0].sure && /probably/.test(y.causes[0].text), JSON.stringify(y));
  t.check('certain ones first; the list changes nothing', list.result.rows[0].causes.some(function (c) { return c.sure; }) && !list.changes.some(function (c) { return c.added.length || c.changed.length; }));
  const all3 = x.causes.map(function (c) { return c.key; }).join(',');
  const pv = epfAdminShareCheckPreview(t.token, { target: id(3), to: all3 });
  t.check('the effect is shown before anything is prepared', pv.success && /1,305/.test(pv.rows[0][1]) && /205/.test(pv.rows[0][2]), JSON.stringify(pv));
  t.refused(t.step('Nothing ticked', function () { return epfAdminShareCheckPreview(t.token, { target: id(3), to: '' }); }), /Tick what/);
  const p3 = t.step('Prepared by the first administrator', function () { return epfAdminPrepareCleanup(t.token, { action: 'SHARE_COUNT', target: id(3), to: all3, reason: 'Joined in December, no opening shares (dry run).' }); }); t.ok(p3);
  t.check('nothing changed yet; the list shows that it waits', shares(3) === 1305 && !!item(epfAdminShareCheck(t.token), 3).waiting);
  t.refused(t.step('Approved by the same person', function () { return epfAdminDecideCleanup(t.token, p3.result.requestId, 'APPROVE', 'Looks right'); }), /different administrator/);
  const a3 = t.step('Approved by the second person', function () { return epfAdminDecideCleanup(token2, p3.result.requestId, 'APPROVE', 'Checked the list'); }); t.ok(a3);
  t.check('205 shares; no Journal entry, no email; what was there before is kept', shares(3) === 205 && !t.added(a3, S.JOURNAL).length && !(a3.emails || []).length && /1095/.test(JSON.stringify(t.added(a3, EPF_SC_SHEET_))), shares(3) + ' ' + JSON.stringify(t.added(a3, EPF_SC_SHEET_)));
  t.check('it is off the list, and approving again does nothing', !item(epfAdminShareCheck(t.token), 3) && /Nothing was posted again/.test(epfAdminDecideCleanup(token2, p3.result.requestId, 'APPROVE', 'Once more').message));

  /* 4. the same joining money twice in the books; the Audit Cell corrects at once */
  const both = item(epfAdminShareCheck(t.token), 5) || { causes: [{}] };
  t.check('listed: 10 now, 5 correct', both.now === 10 && both.correct === 5 && /^BOTH:/.test(both.causes[0].key), JSON.stringify(both));
  const audit = epfDryAuditorToken_();
  const a5 = t.step('Audit Cell: corrected in one press', function () { return epfAdminPrepareCleanup(audit, { action: 'SHARE_COUNT', target: id(5), to: both.causes[0].key, reason: '' }); }); t.ok(a5); t.balanced(a5);
  t.check('5 shares, and the second entry is reversed', shares(5) === 5 && (t.journal(a5)['Share Capital'] || {}).dr === 500 && !item(epfAdminShareCheck(t.token), 5), shares(5) + ' ' + JSON.stringify(t.journal(a5)));
  t.check('only for the office', epfAdminShareCheck('nobody').success === false && epfAdminShareCheckPreview('nobody', { target: id(4), to: 'OPENING' }).success === false);
}

/* ---------- Audit Cell: anything corrected, now / after, three levels (AuditLevels.js) ---------- */
function epfDryScAuditLevels_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, S = EPF_PORTAL_SHEETS;
  let aud, plan;
  const L = {}, put = function (key, d, amount, ref, text) { L[key] = epfDryBankLine_({ date: epfDryDate_(2026, 11, d), amount: amount, ref: ref, narration: text }); };
  const upi = function (ref, name, mobile) { return 'UPI/CR/' + ref + '/' + name + '/MADEUPBANK/' + mobile + '@ybl'; };
  const keyOf = function (line) { epfCacheDirty_(); const q = epfFinanceBankQueueTables_('DRYRUN-ADMIN', false); return String(epfReadCell_(q.records.find(function (r) { return epfReadCell_(r, 'Reconciliation ID') === L[line]; }), 'Matched Portal Intimation ID')).split(/[,\s]+/)[0]; };
  const list = function () { epfCacheDirty_(); return epfAdminAuditList(aud, {}); }, row = function (key) { return list().rows.find(function (r) { return r.key === key; }) || {}; };
  const M = function (who, purpose, amount, more) { return Object.assign({ type: 'MEMBER', memberId: who, purpose: purpose, amount: amount }, more || {}); };
  const move = function (key, lines, more) { epfCacheDirty_(); return epfAdminAuditReallocate(aud, Object.assign({ key: key, lines: lines }, more || {})); };
  const cell = function (c, what) { return (c || []).find(function (x) { return x.what.indexOf(what) >= 0; }) || {}; };
  const bank = function () { epfCacheDirty_(); return epfCbRound_(epfCbJournalEntries_().reduce(function (s, e) { return s + (e.move.PNB || 0); }, 0)); };
  epfDrySetup_(t, function () {
    aud = epfDryAuditorToken_(); epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); plan = epfDryPortalLoan_(B);
    epfDrySeed_(S.MEMBERSHIP_APPLICATIONS, { 'Application ID': 'MA-DRY-1', 'Applicant Name': 'DRYRUN APPLICANT MADEUP', 'Mobile Number': '9000000077', 'Email ID': 'applicant@example.invalid' });
    put('WHO', 3, 3000, '720000000001', upi('720000000001', 'DRYRUN BETA', '9000000002'));
    put('NOBODY', 4, 25, '720000000002', upi('720000000002', 'DRYRUN APP', '9000000077'));
    put('FEE', 5, 500, '720000000003', upi('720000000003', 'DRYRUN ALPHA', '9000000001'));
    put('LOAN', 6, 2000, '720000000004', upi('720000000004', 'DRYRUN ALPHA', '9000000001'));
    put('STRANGER', 7, 1050, '720000000005', upi('720000000005', 'STRANGE PERSON', '9000000088'));
    put('BIG', 9, 120000, '720000000006', upi('720000000006', 'DRYRUN BETA', '9000000002'));
  });
  t.ok(t.step('Six bank lines stand in Suspense or on a fee head, no member named', function () {
    Object.keys(L).forEach(function (k) {
      const r = epfAdminCashBankAction(t.token, { action: 'BANK_POST', kind: 'SPLIT_MEMBERS', bankRowId: L[k], note: 'Not clear yet, made-up', splits: [{ type: 'LEDGER', ledger: k === 'NOBODY' ? 'Membership Fee Income' : 'Suspense Account', amount: { WHO: 3000, NOBODY: 25, FEE: 500, LOAN: 2000, STRANGER: 1050, BIG: 120000 }[k] }] });
      if (!r.success) throw new Error(k + ': ' + r.message);
    });
    return { success: true };
  }));
  const before = bank(), first = t.step('The list names the member the bank names', list); t.ok(first);
  const w1 = row(keyOf('WHO')).who || {}, w2 = row(keyOf('STRANGER')).who || {};
  t.check('Beta is named, the stranger only as payer', w1.memberId === B && w1.sure && !w2.memberId && /STRANGE/i.test(w2.payer), JSON.stringify([w1, w2]));
  const open = t.step('Opened: the form is filled from the bank line', function () { return epfAdminAuditRecord(aud, keyOf('WHO')); }); t.ok(open);
  t.check('member, purpose and the row “now” are there', open.result.suggest.memberId === B && open.result.suggest.parts.length && cell(open.result.nowRows, 'Member').now === 'No member', JSON.stringify([open.result.suggest, open.result.nowRows]));

  // Now and after, side by side; a mobile number finds the member.
  const k1 = keyOf('WHO'), test = t.step('Effect first: ₹3,000 to the loan, member given by mobile number', function () { return epfAdminAuditReallocTest(aud, { key: k1, lines: [M('90000 00002', 'LOAN', 3000)] }); }); t.ok(test);
  const c = test.result.compare || [];
  t.check('table: no member → Beta, Suspense → loan, loan balance before and after', /No member/.test(cell(c, 'Member').now) && cell(c, 'Member').after.indexOf(B) > 0 && cell(c, 'Suspense').now === '₹3,000' && cell(c, 'Suspense').after === '–' && cell(c, 'Loan principal').now === '–' && /1,00,000/.test(cell(c, 'loan ' + plan).now) && cell(c, 'loan ' + plan).after !== cell(c, 'loan ' + plan).now, JSON.stringify(c));
  t.check('nothing changed yet', !test.changes.some(function (x) { return x.sheet === S.JOURNAL && x.added.length; }), '');
  const m1 = t.step('Moved at once, the table comes with it', function () { return move(k1, [M(B, 'LOAN', 3000)]); }); t.ok(m1);
  t.check('same table, new record named', JSON.stringify(m1.result.compare) === JSON.stringify(c) && m1.result.newKeys.length === 1, JSON.stringify([m1.result.compare, m1.result.newKeys]));

  // The three pictures of the owner: refused before, done now.
  const m2 = t.step('₹25 membership fee of a person who is no member yet', function () { return move(keyOf('NOBODY'), [M('CS9000000077', 'MEMBERSHIP_FEE', 25)]); }); t.ok(m2);
  t.check('income of the Society, the applicant named in the narration', epfCbJournalEntries_().some(function (e) { return m2.result.newKeys.indexOf(e.id) >= 0 && /DRYRUN APPLICANT MADEUP/.test(e.description) && /DRYRUN APPLICANT/.test(cell(m2.result.compare, 'Member').after) && e.heads.some(function (h) { return h.account === 'Membership Fee Income' && h.amount === 25; }); }), JSON.stringify(m2.result));
  const m3 = t.step('₹500 processing fee of a member without an application', function () { return move(keyOf('FEE'), [M(A, 'FEE', 500)]); }); t.ok(m3);
  t.check('recorded in Alpha’s name, and it says so', cell(m3.result.compare, 'Loan processing fee').after === '₹500' && cell(m3.result.compare, 'Member').after.indexOf(A) > 0 && /No loan application/.test(m3.result.message), JSON.stringify(m3.result));
  const m4 = t.step('Loan money of a member who has no loan', function () { return move(keyOf('LOAN'), [M(A, 'LOAN', 2000)]); }); t.ok(m4);
  t.check('not refused: Suspense in the member’s name, with the reason', /no running loan/.test(m4.result.message) && cell(m4.result.compare, 'Suspense').after === '₹2,000', JSON.stringify(m4.result));
  const ask = t.step('Shares for a person who is no member: asked once', function () { return move(keyOf('STRANGER'), [M('CS9000000088', 'SHARES', 1050)]); });
  t.check('a question, not an error; nothing changed', !ask.result.success && ask.result.ask && ask.result.unknown && /STRANGE/i.test(ask.result.message), JSON.stringify(ask.result));
  const m5 = t.step('Pressed again: stands in Suspense with the name', function () { return move(keyOf('STRANGER'), [M('CS9000000088', 'SHARES', 1050)], { anyway: true }); }); t.ok(m5);
  const m6 = t.step('More than the loan owes: the rest is not refused', function () { return move(keyOf('BIG'), [M(B, 'LOAN', 120000)]); }); t.ok(m6);
  t.check('loan closed, the rest in Suspense in Beta’s name', /, closed/.test(cell(m6.result.compare, 'loan ' + plan).after) && /₹/.test(cell(m6.result.compare, 'Suspense').after), JSON.stringify(m6.result));
  t.check('the bank balance is the same after all of it', bank() === before, bank() + ' / ' + before);
  t.balanced(m6);

  // Levels.
  const k3 = m3.result.newKeys[0];
  t.check('a corrected record stands at Level 2', row(k3).status === 'NEW_FROM_REALLOCATION' && /Level 2/.test(row(k3).statusLabel), JSON.stringify(row(k3)));
  t.ok(t.step('Level 1: confirmed', function () { return epfAdminAuditVerifyMany(aud, [k3], ''); }));
  t.ok(t.step('Level 2: the own confirmation opened again', function () { return epfAdminAuditDispute(aud, [k3], ''); }));
  t.check('disputed, no longer confirmed for the member', row(k3).status === 'DISPUTED' && epfFlagAudit_().state(k3) === '', row(k3).status);
  t.refused(t.step('Only the Audit Cell disputes', function () { return epfAdminAuditDispute(t.token, [k3], ''); }), /Only the Audit Cell/);
  const code = function () { const mails = EPF_DRY_RUN_.emails, m = mails[mails.length - 1]; return { text: String(m.body || m.text || JSON.stringify(m)), to: String(m.to || ''), code: (String(m.body || m.text || JSON.stringify(m)).match(/give this code to the Society: (\d{6})/) || [])[1] }; };
  const sent = t.step('Level 3: the code goes to the member’s registered email', function () { return epfAdminAuditConsentSend(aud, [k3]); }); t.ok(sent);
  const mail = code();
  t.check('to Alpha, in plain words, and the code is not shown to the office', !!mail.code && mail.to.indexOf(A.toLowerCase()) === 0 && /₹500/.test(mail.text) && sent.result.message.indexOf(mail.code) < 0, JSON.stringify(mail));
  t.refused(t.step('A wrong code', function () { return epfAdminAuditConsentConfirm(aud, [k3], mail.code === '111111' ? '222222' : '111111'); }), /not right/);
  t.ok(t.step('The member’s code', function () { return epfAdminAuditConsentConfirm(aud, [k3], mail.code); }));
  t.check('final, and confirmed for the member', row(k3).status === 'FINAL' && epfFlagAudit_().state(k3) !== '' && epfAuditConfirmed_().payment(k3), JSON.stringify(row(k3)));
  t.refused(t.step('The code works once', function () { return epfAdminAuditConsentConfirm(aud, [k3], mail.code); }), /no code/);
  t.refused(t.step('No member named: nobody can agree', function () { return epfAdminAuditConsentSend(aud, [m2.result.newKeys[0]]); }), /names no member/);
  t.ok(t.step('Narration changed by the Audit Cell', function () { return epfAdminAuditEditWords(aud, k3, 'Made-up new words'); }));
  t.check('the words are new, the level stays, the old words are kept', epfAdminAuditRecord(aud, k3).words.join() === 'Made-up new words' && row(k3).status === 'FINAL', row(k3).status);
  t.ok(t.step('A final fee named for another member', function () { return epfAdminMemberMove(aud, { target: k3, member: 'DRYRUN BETA MADEUP' }); }));
  t.check('back to Level 2: the consent was for the other name', row(k3).status === 'DISPUTED' && row(k3).memberId === B, JSON.stringify(row(k3)));
  const m7 = t.step('The Audit Cell changes its own final decision: ₹3,000 of Beta to shares', function () { return move(m1.result.newKeys[0], [M(B, 'SHARES', 2625), M(B, 'LOAN', 375)]); });
  t.check('done, or the head is corrected instead; never a dead end', m7.result.success || m7.result.useHead, JSON.stringify(m7.result));
}
function epfDryRunAuditLevels() { return epfDryRunOne_('epfDryRunAuditLevels'); }

function epfDryScMoneyMove_(t) {
  const A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = 'CS9000000003', D = 'CS9000000004', S = EPF_PORTAL_SHEETS, day = epfDryDate_, session = 'DRYRUN-MONEYMOVE';
  const voucher = function (type, no, m, d, id, ledger, group, amount, side) {
    epfDryBridgeRow_('Portal Voucher Import', { 'Date': day(2026, m, d), 'Voucher Type': type, 'Invoice Number': no, 'Ledger Name': ledger, _group: group, 'Member ID': id, 'Ledger Amt': amount, 'DrCr': side || 'CR' });
  };
  const SH = 'Members Share Capital', LN = 'Loans & Advances (Asset)';
  const books = function (id, date, member, lines, more) { epfDryJournal_(id, Object.assign({ date: date, sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + id, memberId: member, reference: '88' + id.replace(/\D/g, ''), lines: [['Bank', lines.reduce(function (s, l) { return s + l[1]; }, 0), 0]].concat(lines.map(function (l) { return [l[0], 0, l[1]]; })) }, more || {})); };
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP'); epfDryMember_(D, 'DRYRUN DELTA MADEUP');
    const plan = epfDryPortalLoan_(A, { 'EMI Amount': 9500 });
    // ALPHA: loan and shares, no fee anywhere. Interest ₹1,240 was charged on 31-08.
    voucher('Receipt', 'DRYM1', 8, 8, A, 'L DRYRUN ALPHA', LN, 9500); voucher('Interest_on_advance', 'DRYI1', 8, 31, A, 'L DRYRUN ALPHA', LN, 1240, 'DR');
    voucher('Receipt', 'DRYM2', 9, 8, A, 'L DRYRUN ALPHA', LN, 9500); voucher('Receipt', 'DRYM2', 9, 8, A, 'S DRYRUN ALPHA', SH, 500);
    voucher('Receipt', 'DRYM3', 9, 20, A, 'L DRYRUN ALPHA', LN, 20000);
    // BETA: ₹525 inside the share account; processing fee and entry fee on one receipt; festival advance paid back.
    voucher('Receipt', 'DRYM4', 9, 5, B, 'S DRYRUN BETA', SH, 525); voucher('Receipt', 'DRYM5', 9, 6, B, 'S DRYRUN BETA', SH, 500); voucher('Receipt', 'DRYM5', 9, 6, '', 'Share Fees', 'Indirect Incomes', 25);
    voucher('Receipt', 'DRYM5', 9, 6, '', 'Loan Processing Fees', 'Indirect Incomes', 1000); voucher('Receipt', 'DRYM5', 9, 6, '', 'MEMBERS ENTRY FEES', 'Indirect Incomes', 100);
    voucher('Receipt', 'DRYM6', 9, 7, B, 'BETA FESTIVAL ADVANCE', LN, 2000);
    // GAMMA: the fee of September was paid in November. DELTA: two members with one fee on one receipt.
    voucher('Receipt', 'DRYM7', 9, 11, C, 'S DRYRUN GAMMA', SH, 1000);
    books('JRN-DRYM-1', day(2026, 11, 3), C, [['Share Fee Income', 50]]);
    voucher('Receipt', 'DRYM8', 9, 12, C, 'S DRYRUN GAMMA', SH, 500); voucher('Receipt', 'DRYM8', 9, 12, D, 'S DRYRUN DELTA', SH, 500); voucher('Receipt', 'DRYM8', 9, 12, '', 'Share Fees', 'Indirect Incomes', 50);
    // The books: an EMI and a bit more, shares without the fee, a head corrected later, and a fee without a member.
    books('JRN-DRYM-2', day(2026, 12, 5), A, [['Loans Receivable', 9000], ['Interest Income', 1000]], { sourceType: 'PAYMENT_INTIMATION', sourceId: 'PI-2612-P0901' });
    epfDrySeed_(S.LOAN_TRANSACTIONS, { 'Transaction ID': 'LTX-DRYM-1', 'Loan Account ID': plan, 'Member ID': A, 'Transaction Date': day(2026, 12, 5), 'Transaction Type': 'EMI Payment', 'EMI Months': '2026-12', 'EMI Month': '2026-12', 'EMI Month Allocation Details': '{"2026-12":9500}',
      'Principal Amount': 9000, 'Interest Amount': 1000, 'Penalty Amount': 0, 'Total Amount': 10000, 'New Outstanding Principal': 90000, 'Verification Status': 'VERIFIED', 'Remarks': 'Payment Intimation: PI-2612-P0901' });
    books('JRN-DRYM-3', day(2026, 12, 6), D, [['Share Capital', 500]]);
    books('JRN-DRYM-4', day(2026, 12, 7), B, [['Loans Receivable', 525]]);
    epfDryJournal_('JRN-DRYM-5', { date: day(2026, 12, 7), sourceType: 'LOAN_TO_SHARES', sourceId: 'LTS-DRYM', memberId: B, lines: [['Loans Receivable', 525, 0], ['Share Capital', 0, 500], ['Share Fee Income', 0, 25]] });
    if (!epfFindSheet_(EPF_LS_SHEET_)) { epfGetSpreadsheet_().insertSheet(EPF_LS_SHEET_).getRange(1, 1, 1, EPF_LS_HEADERS_.length).setValues([EPF_LS_HEADERS_]); epfCacheDirty_(); }
    epfDrySeed_(EPF_LS_SHEET_, { 'Correction ID': 'LTS-DRYM', 'Payment Journal ID': 'JRN-DRYM-4', 'Journal Entry ID': 'JRN-DRYM-5', 'Member ID': B });
    books('JRN-DRYM-6', day(2026, 12, 8), '', [['Share Fee Income', 25]]);
    books('JRN-DRYM-7', day(2026, 12, 9), '', [['Suspense Account', 700]]); books('JRN-DRYM-8', day(2026, 12, 9), '', [['Interest on Bank Deposits', 300]]);
    // Sent by the member, not yet in the books.
    epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-2612-P0902', 'Member ID': D, 'Payment Date': day(2026, 12, 24), 'Submitted Date': day(2026, 12, 24), 'Payment Mode': 'UPI', 'Total Amount': 525, 'Payment Category': 'Share Contribution', 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': '690000007701', 'Member Note': 'Uploaded receipt read as: made-up' });
    epfDrySeed_(S.PAYMENT_ALLOCATIONS, { 'Allocation ID': 'PI-2612-P0902-A', 'Intimation ID': 'PI-2612-P0902', 'Member ID': D, 'Payment Category': 'Share Contribution', 'Number of Shares': 5, 'Component Amount': 525 });
    // The member's message of money that is in the books already, and the same message sent twice.
    const sent = function (pi, m, ref, d) { epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': pi, 'Member ID': m, 'Payment Date': d, 'Submitted Date': d, 'Payment Mode': 'UPI', 'Total Amount': 500, 'Payment Category': 'Share Contribution', 'Verification Status': 'PENDING', 'UPI Transaction ID / UTR': ref, 'Member Note': 'Uploaded receipt read as: made-up' });
      epfDrySeed_(S.PAYMENT_ALLOCATIONS, { 'Allocation ID': pi + '-A', 'Intimation ID': pi, 'Member ID': m, 'Payment Category': 'Share Contribution', 'Number of Shares': 5, 'Component Amount': 500 }); };
    sent('PI-2612-P0903', D, '690000007703', day(2026, 12, 5)); sent('PI-2612-P0904', C, '690000007704', day(2026, 12, 20)); sent('PI-2612-P0905', C, '690000007704', day(2026, 12, 21));
    epfCache_().put('MEMBER_SESSION_' + session, D, 900); epfCache_().remove('MEMBER_SESSION_STOP_' + D); epfPuSessionStart_(session);
  });
  const all = t.step('Every member, all months', function () { return epfAdminMoneyMove(t.token); }); t.ok(all);
  const answer = all.result, of = function (id) { return (answer.members.find(function (m) { return m.id === id; }) || { rows: [] }).rows; };
  const row = function (id, v) { return of(id).find(function (r) { return r.voucher === v || r.voucher === 'Receipt ' + v; }) || { a: {}, notes: [] }; };
  const is = function (r, a, gap) { return Object.keys(a).length === Object.keys(r.a).length && Object.keys(a).every(function (k) { return Math.abs(a[k] - r.a[k]) < 0.011; }) && r.gap === (gap || 0); };
  const say = function () { return Array.prototype.map.call(arguments, function (r) { return JSON.stringify([r.voucher, r.a, r.gap, r.notes]); }).join(' '); };
  const m2 = row(A, 'DRYM2'), m3 = row(A, 'DRYM3');
  t.check('Tally: interest first, then the regular EMI; ₹500 shares without a fee are pointed out with ₹25', is(m2, { share: 500, int: 1240, emi: 8260 }, 25) && m2.worked && m2.month === '2026-09', say(m2));
  t.check('Tally: what is above the usual EMI is a part payment', is(m3, { emi: 9500, part: 10500 }), say(m3));
  t.check('₹525 in the share account holds the fee; the fees on a receipt of one member are the member’s', is(row(B, 'DRYM4'), { share: 500, fee: 25 }) && is(row(B, 'DRYM5'), { share: 500, fee: 25, proc: 1000, mem: 100 }), say(row(B, 'DRYM4'), row(B, 'DRYM5')));
  t.check('the festival advance paid back is there, under Other', is(row(B, 'DRYM6'), { other: 2000 }), say(row(B, 'DRYM6')));
  t.check('a fee paid on another day is not called missing', is(row(C, 'DRYM7'), { share: 1000 }) && /another day/.test(row(C, 'DRYM7').notes.join(' ')), say(row(C, 'DRYM7')));
  t.check('two members with one fee on one receipt: said, not pointed out', row(D, 'DRYM8').gap === 0 && /several members/.test(row(D, 'DRYM8').notes.join(' ')), say(row(D, 'DRYM8')));
  t.check('the books: EMI of the month, interest, the rest a part payment', is(row(A, 'PI-2612-P0901'), { int: 1000, emi: 8500, part: 500 }), say(row(A, 'PI-2612-P0901')));
  const d3 = of(D).find(function (r) { return r.source === 'PORTAL'; }) || { a: {}, notes: [] }, b4 = of(B).find(function (r) { return r.source === 'PORTAL'; }) || { a: {}, notes: [] }, w = of(D).find(function (r) { return r.source === 'WAITING'; }) || { a: {}, notes: [] };
  t.check('shares in the books without the fee are pointed out', is(d3, { share: 500 }, 25), say(d3));
  t.check('a payment moved from the loan to shares shows as shares and fee', is(b4, { share: 500, fee: 25 }), say(b4));
  t.check('a payment not yet in the books is provisional and is never called missing', is(w, { share: 500, fee: 25 }) && w.flag === 'PROVISIONAL', say(w));
  t.check('each payment adds up to its total', answer.members.every(function (m) { return m.rows.every(function (r) { return Math.abs(Object.keys(r.a).reduce(function (s, k) { return s + r.a[k]; }, 0) - r.total) < 0.011 && (r.received === undefined || Math.abs(r.received - r.total) < 0.011); }); }), '');
  const none = of(EPF_MV_NONE_), aNow = answer.members.find(function (m) { return m.id === A; }).now;
  t.check('money of the books on no member stands apart, never called missing', none.length === 2 && none.every(function (r) { return r.gap === 0; }) && none.some(function (r) { return r.a.other === 700; }) && none.some(function (r) { return r.a.fee === 25; }), JSON.stringify(none));
  t.check('every payment of the books has its flag and where it was paid', answer.members.every(function (m) { return m.rows.every(function (r) { return r.source !== 'PORTAL' || r.flag && r.bank; }); }) && d3.flag === 'ADMIN1', JSON.stringify(d3));
  t.check('money in the books and sent by the member is counted once; the same message twice too', !of(D).some(function (r) { return r.voucher === 'PI-2612-P0903'; }) && /same money/.test(d3.notes.join()) && of(C).filter(function (r) { return r.source === 'WAITING'; }).length === 1, JSON.stringify([of(D), of(C)]));
  const dM = answer.members.find(function (m) { return m.id === D; });
  t.check('shares that do not agree with the books are pointed out', dM.now.check && dM.now.check.length > 0, JSON.stringify(dM.now));
  t.check('the position now stands beside the payments', aNow.loans.length === 1 && aNow.loans[0].principal > 0 && typeof aNow.shares === 'number', JSON.stringify(aNow));
  const dues = t.step('Dues of one member', function () { return epfAdminMoneyMoveDues(t.token, A); }); t.ok(dues);
  t.check('interest to today and EMI of the open loan', dues.result.dues.length === 1 && dues.result.dues[0].principal === 91000 && dues.result.dues[0].interest > 0 && dues.result.dues[0].emi === 9500, JSON.stringify(dues.result));
  t.check('nothing could not be read', !answer.failed.length, JSON.stringify(answer.failed));
  t.check('the office is told of a share fee without a member', answer.notes.some(function (n) { return /without a member/.test(n); }), JSON.stringify(answer.notes));
  t.check('nothing in the answer is lost on the way to the screen (no dates in it)', JSON.stringify(answer) === JSON.stringify(epfClientSafe_(answer)) && !answer.members.some(function (m) { return m.rows.some(function (r) { return r.date instanceof Date; }); }), '');
  t.check('the Audit Cell sees everybody too', epfAdminMoneyMove(epfDryAuditorToken_()).members.length === answer.members.length, '');
  const own = t.step('A member', function () { return epfGetMyMoneyMove(session); }); t.ok(own);
  t.check('a member sees the own payments only, and no other name', own.result.members.length === 1 && own.result.members[0].id === D && own.result.members[0].rows.length === of(D).length && !/ALPHA|BETA|GAMMA|CS900000000[123]/.test(JSON.stringify(own.result)), JSON.stringify(own.result).slice(0, 300));
  t.check('the member sees the own position, not money without a member', own.result.members[0].now && Array.isArray(own.result.members[0].dues) && !/NO-MEMBER|bankTo/.test(JSON.stringify(own.result)), JSON.stringify(own.result.members[0].now));
  t.check('refused without login, and to a member for everybody', !epfGetMyMoneyMove('nobody').success && !epfAdminMoneyMove('nobody').success && !epfAdminMoneyMove(session).success && !epfAdminMoneyMoveDues(session, A).success, '');
  t.check('View Member Portal shows it as the member sees it', epfAdminViewAsMemberCall(t.token, A, 'epfGetMyMoneyMove', ['']).members[0].id === A, '');
  t.check('look only: nothing was written', !(all.changes || []).length && !(own.changes || []).length, JSON.stringify(all.changes || ''));
}

// Switch account (SwitchAccount.js, 27-12-2026). All made up: one person as member, administrator and Audit Cell.
function epfDryRunSwitchAccount() { return epfDryRunOne_('epfDryRunSwitchAccount'); }
function epfDryScSwitchAccount_(t) {
  const MOB = '9000000001', M = EPF_DRY_MEMBER_A_;
  const user = function (id, fields) { const table = epfReadTable_(EPF_PORTAL_SHEETS.USERS, true); epfSetRecordFields_(table, table.records.find(function (r) { return r['User ID'] === id; }), fields); };
  const aud = epfDryAuditorToken_();
  epfDrySetup_(t, function () {
    epfDryMember_(M, 'DRYRUN SWITCH MADEUP', { 'Mobile Number': MOB, 'Email ID': 'me@example.invalid', 'Registered Email ID': 'me@example.invalid' });
    user('DRYRUN-ADMIN', { 'Mobile Number': MOB, 'Email ID': 'admin@example.invalid' });
    user('DRYRUN-AUDITOR', { 'Mobile Number': MOB, 'Email ID': 'swcell@example.invalid' });
    epfDrySeed_(EPF_PORTAL_SHEETS.USERS, { 'User ID': 'DRYRUN-ADMIN-9', 'User Name': 'Dry Run Second', 'User Role': 'Admin', 'Access Level': 'Admin', 'Mobile Number': MOB, 'Email ID': 'nine@example.invalid', 'Login Status': 'Active', 'Session Status': 'Active' });
  });
  const track = function (r) { if (r && r.token) EPF_DRY_RUN_.cacheKeys.push('EPF_ADMIN_SESSION_' + r.token, 'MEMBER_SESSION_' + r.token, 'MEMBER_SESSION_FROM_' + r.token, 'MEMBER_SESSION_FIRST_' + r.token); return r; };
  const code = function () { const m = EPF_DRY_RUN_.emails[EPF_DRY_RUN_.emails.length - 1] || {}; return { to: m.to, code: (String(m.body).match(/\b\d{6}\b/) || [])[0] }; };
  const list = function (token, portal, keys) { return epfSwitchAccounts(token, portal, keys); };
  const short = function (r) { return (r.accounts || []).map(function (a) { return a.id + (a.linked ? '+' : '-') + (a.blocked ? '!' : ''); }).join() || r.message || ''; };
  const live = function (r, portal) { return list(r.token, portal, []).success; };

  let r = list(t.token, 'ADMIN', []);
  t.check('the administrator sees the member and Audit Cell accounts, not the other administrator', short(r) === M + '-,DRYRUN-AUDITOR-', short(r));
  t.check('…with the emails covered', r.accounts[1].mail === 's•••@example.invalid' && !/swcell@/.test(JSON.stringify(r)), JSON.stringify(r.accounts));
  t.refused(t.step('Refused: not connected yet', function () { return epfSwitchOpen(t.token, 'ADMIN', [], 'AUDIT', 'DRYRUN-AUDITOR'); }), /not connected/);
  t.refused(t.step('Refused: two administrators in one connection', function () { return epfSwitchCode(t.token, 'ADMIN', 'ADMIN', 'DRYRUN-ADMIN-9'); }), /One of each kind/);
  t.refused(t.step('Refused: a wrong code', function () { epfSwitchCode(t.token, 'ADMIN', 'AUDIT', 'DRYRUN-AUDITOR'); return epfSwitchConnect(t.token, 'ADMIN', [], 'AUDIT', 'DRYRUN-AUDITOR', { code: code().code === '111111' ? '222222' : '111111' }); }), /./);
  t.check('the code went to the email of the other account', code().to === 'swcell@example.invalid', code().to);
  t.refused(t.step('Refused: no code and no password', function () { return epfSwitchConnect(t.token, 'ADMIN', [], 'MEMBER', M, {}); }), /no password of its own/);
  t.check('nothing is connected so far', !epfFindSheet_(EPF_SW_SHEET_));

  const cell = track(t.step('Connect the Audit Cell with its code', function () { return epfSwitchConnect(t.token, 'ADMIN', [], 'AUDIT', 'DRYRUN-AUDITOR', { code: code().code }); }).result);
  t.check('it opens as the Audit Cell with a key for this device', cell.success && cell.role === 'AUDITOR' && cell.portal === 'ADMIN' && /^[0-9a-f]{64}$/.test(cell.key), JSON.stringify(cell).slice(0, 200));
  t.check('the sign-in left behind is closed', !list(t.token, 'ADMIN', []).success);
  t.check('the sheet keeps no key', JSON.stringify(epfReadTable_(EPF_SW_SHEET_, true).records.map(function (x) { return x['Device Key Hash']; })).indexOf(cell.key) < 0);
  let K = [cell.key];
  t.check('another device has no connection', !/\+/.test(short(list(cell.token, 'ADMIN', [epfHash_('x')]))), short(list(cell.token, 'ADMIN', [epfHash_('x')])));
  const sent = EPF_DRY_RUN_.emails.length;
  const back = track(t.step('Back to the administrator, directly', function () { return epfSwitchOpen(cell.token, 'ADMIN', K, 'ADMIN', 'DRYRUN-ADMIN'); }).result);
  t.check('no code, no email', back.success && back.role === 'ADMIN' && EPF_DRY_RUN_.emails.length === sent, JSON.stringify(back).slice(0, 160));
  t.check('the member joins the same connection', epfSwitchCode(back.token, 'ADMIN', 'MEMBER', M).success && code().to === 'me@example.invalid', code().to);
  const mem = track(epfSwitchConnect(back.token, 'ADMIN', K, 'MEMBER', M, { code: code().code }));
  t.check('…and opens as the member', mem.success && mem.portal === 'MEMBER' && mem.key === cell.key && validateMemberSession(mem.token) !== null && epfRequireMember_(mem.token).memberId === M, JSON.stringify(mem).slice(0, 200));
  t.check('the member sees both office accounts connected', short(list(mem.token, 'MEMBER', K)) === 'DRYRUN-ADMIN+,DRYRUN-AUDITOR+', short(list(mem.token, 'MEMBER', K)));
  t.check('no dates in the answer', !epfDryDatesIn_(list(mem.token, 'MEMBER', K), '').length);

  // A decision after a switch is marked, also through the member page.
  epfDrySetup_(t, function () { epfMtReqTable_(); epfAppendRecord_('Member Cleanup Requests', { 'Request ID': 'MCR-DRYSW-1', 'Prepared At': new Date(), 'Prepared By': 'DRYRUN-ADMIN', 'Member ID': M, 'Member Name': 'DRYRUN SWITCH MADEUP', 'Action': 'PENALTY_START', 'Status': 'PENDING_APPROVAL', 'Reason': 'Made up', 'Details': '{}' }); });
  const cell2 = track(epfSwitchOpen(mem.token, 'MEMBER', K, 'AUDIT', 'DRYRUN-AUDITOR'));
  t.ok(t.step('The Audit Cell decides after the switches', function () { return epfAdminDecideCleanup(cell2.token, 'MCR-DRYSW-1', 'REJECT', 'Checked it (made up)'); }));
  const log = function (re) { return epfReadTable_('Audit Log', true).records.filter(function (x) { return x['Module'] === 'Switch account' && re.test(x['Action Performed']); }).length; };
  t.check('the Audit Log names the sign-in it came from', log(/Decided \(REJECT\) after switching from .*DRYRUN-ADMIN/) === 1);
  t.check('…and every switch', log(/^(Opened|Connected and opened) from/) === 4, String(log(/^(Opened|Connected and opened) from/)));

  // First password: known to others.
  const weak = 'DRYRUN-' + Utilities.getUuid(); track({ token: weak });
  epfCache_().put('MEMBER_SESSION_' + weak, M, 900); epfCache_().put('MEMBER_SESSION_FIRST_' + weak, '1', 900);
  const w = epfSwitchOpen(weak, 'MEMBER', K, 'ADMIN', 'DRYRUN-ADMIN');
  t.check('with the first password a code of the office account is asked', !w.success && w.code === 'CHECK' && w.account.mail === 'a•••@example.invalid', JSON.stringify(w));
  epfSwitchCode(weak, 'MEMBER', 'ADMIN', 'DRYRUN-ADMIN');
  const adm = track(epfSwitchConnect(weak, 'MEMBER', K, 'ADMIN', 'DRYRUN-ADMIN', { code: code().code }));
  t.check('…with it the account opens, connected once only', adm.success && epfReadTable_(EPF_SW_SHEET_, true).records.length === 3, JSON.stringify(adm).slice(0, 160));

  // Finding an account by hand.
  t.check('an account can be looked up by its ID', short(epfSwitchFind(adm.token, 'ADMIN', 'AUDIT', 'DRYRUN-AUDITOR')) === 'DRYRUN-AUDITOR-' && short(epfSwitchFind(adm.token, 'ADMIN', 'MEMBER', MOB)) === M + '-', short(epfSwitchFind(adm.token, 'ADMIN', 'MEMBER', MOB)));
  t.check('…an unknown one is told in words', !epfSwitchFind(adm.token, 'ADMIN', 'MEMBER', '9111111111').success && !epfSwitchFind(adm.token, 'ADMIN', 'AUDIT', 'nobody@example.invalid').success);

  // What ends a connection.
  epfDrySetup_(t, function () { user('DRYRUN-AUDITOR', { 'Email ID': 'Admin@example.invalid' }); });
  r = list(adm.token, 'ADMIN', K);
  t.check('a changed email ends it; the administrator’s own email is refused for the Audit Cell', short(r) === M + '+,DRYRUN-AUDITOR-!' && /email of its own/.test(r.accounts[1].blocked), short(r));
  t.refused(t.step('Refused: the Audit Cell with the administrator’s email', function () { return epfSwitchCode(adm.token, 'ADMIN', 'AUDIT', 'DRYRUN-AUDITOR'); }), /email of its own/);
  epfDrySetup_(t, function () { user('DRYRUN-AUDITOR', { 'Email ID': 'swcell@example.invalid' }); });
  t.check('…and does not come back by itself', short(list(adm.token, 'ADMIN', K)) === M + '+,DRYRUN-AUDITOR-', short(list(adm.token, 'ADMIN', K)));
  const m2 = track(epfSwitchOpen(adm.token, 'ADMIN', K, 'MEMBER', M));
  epfDrySetup_(t, function () { user('DRYRUN-ADMIN', { 'Login Status': 'Inactive' }); });
  t.check('an office sign-in that was closed opens no more', epfSwitchOpen(m2.token, 'MEMBER', K, 'ADMIN', 'DRYRUN-ADMIN').code === 'NOT_CONNECTED');
  epfDrySetup_(t, function () { user('DRYRUN-ADMIN', { 'Login Status': 'Active' }); });
  t.check('only the member is left, so nothing is connected', short(list(m2.token, 'MEMBER', K)) === 'DRYRUN-ADMIN-,DRYRUN-ADMIN-9-,DRYRUN-AUDITOR-', short(list(m2.token, 'MEMBER', K)));
  epfCache_().remove(epfOtpGuardKey_('SEND_ADMIN_EMAIL', 'swcell@example.invalid') + '_C'); // the minute between two codes
  epfSwitchCode(m2.token, 'MEMBER', 'AUDIT', 'DRYRUN-AUDITOR');
  const a3 = track(epfSwitchConnect(m2.token, 'MEMBER', K, 'AUDIT', 'DRYRUN-AUDITOR', { code: code().code }));
  t.check('the Audit Cell can be connected again', a3.success, JSON.stringify(a3).slice(0, 160));
  t.ok(t.step('Disconnect the member', function () { return epfSwitchDisconnect(a3.token, 'ADMIN', [a3.key], 'MEMBER', M); }));
  t.check('nothing is connected any more', short(list(a3.token, 'ADMIN', [a3.key])) === M + '-,DRYRUN-ADMIN-,DRYRUN-ADMIN-9-' && live(a3, 'ADMIN'), short(list(a3.token, 'ADMIN', [a3.key])));
}

/* Payment vouchers: prepared before the payout, joined with the books, approved by the second person; bank challan and PPS form. */
function epfDryScVouchers_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, id = 'LA-DRYRUN-VCH', direct = 'LA-DRYRUN-VCH2', second = 'DRYRUN-SECOND-' + Utilities.getUuid();
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP', { 'Bank Name': 'MADEUP BANK, HUBBALLI', 'Bank Account Number': '900000000011', 'IFSC Code': 'MADE0000001' }); epfDryMember_(B, 'DRYRUN BETA MADEUP', { 'Bank Name': 'MADEUP BANK', 'Bank Account Number': '900000000022', 'IFSC Code': 'MADE0000002' });
    [[id, A, 600000], [direct, B, 100000]].forEach(function (x) {
      epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': x[0], 'Member ID': x[1], 'Loan Type': 'Regular Loan', 'Loan Purpose': 'House repair', 'Application Status': 'PROCESSING_FEE_RECEIVED', 'Application Date': epfDryDate_(2026, 12, 2), 'Requested Loan Amount': x[2], 'Sanctioned Amount': x[2],
        'Approved New Money': x[2], 'Consolidated Loan Amount': x[2], 'Loan Policy Version': epfDryDate_(2026, 12, 10), 'Interest Rate': 8, 'Repayment Period (Months)': 60, 'Sanctioned EMI Amount': 12500, 'Disbursement Status': '', 'Basic Salary at Application': 90000 });
      epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-' + x[0], 'Member ID': x[1], 'Loan Application ID': x[0], 'Payment Category': 'Loan Processing Fee', 'Total Amount': 100, 'Verification Status': 'VERIFIED' });
    });
    epfDryJournal_('JRN-VCH-MONEY', { date: epfDryDate_(2026, 10, 1), sourceType: 'DRYRUN_MONEY', sourceId: 'VCH-MONEY', lines: [['Bank', 1500000, 0], ['Suspense Account', 0, 1500000]] });
    epfDrySeed_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-DRYRUN-V', 'Entry Date': epfDryDate_(2026, 10, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 1500000, 'Amount Out': 0, 'Particulars': 'Made-up loan fund', 'Accounting Status': 'MEMO' });
    epfDrySeed_(S.USERS, { 'User ID': 'DRYRUN-ADMIN-2', 'Full Name': 'DRYRUN SECOND MADEUP', 'User Role': 'Admin-2', 'Access Level': 'ADMIN', 'Login Status': 'Active', 'Registered Email': 'second@example.invalid', 'Mobile Number': '9000000092' });
    epfCache_().put('EPF_ADMIN_SESSION_' + second, JSON.stringify({ userId: 'DRYRUN-ADMIN-2' }), 900); EPF_DRY_RUN_.cacheKeys.push('EPF_ADMIN_SESSION_' + second);
    epfDryJournal_('JRN-VCH-OLD', { date: epfDryDate_(2026, 11, 5), sourceType: 'CASHBANK_EXPENSE', sourceId: 'VCH-OLD', lines: [['Printing and Stationery', 450, 0], ['Cash in Hand', 0, 450]] });
    epfDryJournal_('JRN-VCH-CONTRA', { date: epfDryDate_(2026, 11, 6), sourceType: 'CASHBANK_CASH_DEPOSIT', sourceId: 'VCH-CON', lines: [['Bank', 1000, 0], ['Cash in Hand', 0, 1000]] });
    epfDryBankLine_({ id: 'RCN-VCH1', date: epfPaperToday_(), amount: 2360, dir: 'DEBIT', ref: '', narration: 'TO CHQ 001234 MADEUP PRINTERS' });
  });
  const dated = function (v) { return v instanceof Date || (v && typeof v === 'object' && Object.keys(v).some(function (k) { return dated(v[k]); })); };
  const list = function (token) { return epfAdminVouchers(token || t.token); }, of = function (n) { return list().vouchers.find(function (v) { return v.number === n; }); }, save = function (d) { return epfAdminVoucherSave(t.token, d); }, html = function (n, what) { const r = epfAdminVoucherPapers(t.token, n, what); return r.success ? r.html : r.message; };
  const start = t.step('Admin-1 opens Payment Vouchers', list);
  t.ok(start);
  t.check('both loans wait, no voucher yet; the old cash expense is offered, cash put into the bank is not', start.result.waiting.length === 2 && start.result.vouchers.length === 0 && start.result.earlier === 1, JSON.stringify([start.result.waiting.length, start.result.vouchers.length, start.result.earlier]));
  t.check('no date inside the answer', !dated(start.result));
  const bank = t.step('The Society’s bank account for the forms', function () { return epfAdminVoucherBank(t.token, 'PNB', { account: '0123456789012345', ifsc: 'PUNB0000000', branch: 'MADEUP BRANCH', sol: '012345', holder: 'MADEUP SOCIETY' }); });
  t.ok(bank);
  t.check('kept with the leading zero; the members’ payment settings are not touched', epfVchBank_('PNB').account === '0123456789012345' && epfVchBank_('PNB').sol === '012345' && !epfSettingRecord_(['PAYMENT_BANK_ACCOUNT_NUMBER']));

  const need = epfAdminVoucherForLoan(t.token, id);
  t.check('payout page: payee, bank and amount come from the records', need.success && !need.voucher && !dated(need) && need.need.amount === Math.min(600000, epfLoanDisbursementState_(id).spellCap) && need.need.account === '900000000011', JSON.stringify(need).slice(0, 300));
  const made = t.step('Voucher for the loan of ₹' + need.need.amount + ', our cheque to the bank for RTGS', function () { return save({ key: need.need.key, fund: 'Punjab National Bank', mode: 'BRANCH', cheque: '4321', alpha: 'abc', amount: 5 }); });
  t.ok(made);
  const L = made.result.number, v = of(L);
  t.check('number of the financial year, amount from the sanction, six digits', new RegExp('^PV/\\d\\d-\\d\\d/' + epfPnLetter_() + '0001$').test(L) && v.amount === need.need.amount && v.cheque === '004321' && v.alpha === 'ABC' && v.nameOnCheque === 'Yourself for RTGS', JSON.stringify(v));
  t.check('nothing was posted to the books', t.added(made, S.JOURNAL).length === 0);
  t.check('PPS form only for a cheque of ₹5 lakh or more', v.pps === (v.amount >= 500000 ? 'MUST' : 'MAY'));
  const paper = html(L, 'ALL');
  t.check('papers: voucher, challan with two copies, PPS form in PNB’s words', /PAYMENT VOUCHER/.test(paper) && /BANK’S COPY/.test(paper) && /SOCIETY’S COPY/.test(paper) && /IN POSITIVE PAY SYSTEM/.test(paper) && /0123456789012345/.test(paper) && /Not yet approved/.test(paper) && /by <b>RTGS/.test(paper) && !/undefined|NaN|\[object/.test(paper), paper.slice(-600));
  epfAdminLoanPaperHead(t.token, 'Office | President | MADE-UP NAME | 9000000093\nDirector | MADE-UP DIRECTOR\nEmail | office@example.invalid');
  const sheets = html(L, 'ALL').split('<div class="pg').slice(1), named = sheets.map(function (p) { return /MADE-UP NAME/.test(p) && /MADE-UP DIRECTOR/.test(p); });
  t.check('names on the first page of each paper, not on the second page of the challan; footer on every page', named.join() === 'true,true,false,true' && sheets.every(function (p) { return /office@example\.invalid/.test(p); }), named.join());
  t.check('preparing it again changes the same voucher', save({ key: need.need.key, fund: 'Punjab National Bank', mode: 'BRANCH', cheque: '004322', alpha: 'ABC' }).number === L && list().vouchers.length === 1);
  t.check('Home: Admin-1 has the PPS form, Admin-2 the approval', epfVchCases_(epfLvMe_('DRYRUN-ADMIN', 'ADMIN'), 'PPS').length === 1 && epfVchCases_(epfLvMe_('DRYRUN-ADMIN-2', 'ADMIN'), 'APPROVE')[0].turn.mine === true && epfVchCases_(epfLvMe_('DRYRUN-ADMIN', 'ADMIN'), 'APPROVE')[0].turn.mine === false);
  t.ok(t.step('PPS details given to the bank', function () { return epfAdminVoucherAct(t.token, L, 'PPS', {}); }));
  t.check('…then nothing is left on Home', epfVchCases_(epfLvMe_('DRYRUN-ADMIN', 'ADMIN'), 'PPS').length === 0);
  t.refused(t.step('Refused: the person who prepared it approves', function () { return epfAdminVouchersApprove(t.token, [L]); }), /Admin-2 or the Audit Cell approves/);
  t.ok(t.step('Admin-2 approves', function () { return epfAdminVouchersApprove(second, [L]); }));
  t.check('the approval is on the voucher', of(L).approvedBy === 'DRYRUN-ADMIN-2' && of(L).flag === 'ADMIN2' && /DRYRUN-ADMIN-2/.test(html(L, 'VOUCHER')));
  t.check('a new cheque number: approval and PPS date go, both are asked again', save({ number: L, fund: 'Punjab National Bank', mode: 'BRANCH', cheque: '004323', alpha: 'ABC' }).success && !of(L).approvedBy && !of(L).ppsGiven);
  epfAdminVouchersApprove(second, [L]);

  const today = epfDateInputValue_(new Date());
  const pay = t.step('Payout recorded', function () { return epfDisburseLoan(t.token, id, { fundAccount: 'Punjab National Bank', transferReference: 'DRYRUN-UTR-9', disbursementDate: today, papers: [] }); });
  t.ok(pay);
  t.check('its voucher is paid, still approved, with reference and Journal entry', pay.result.voucherNumber === L && of(L).status === 'PAID' && of(L).reference === 'DRYRUN-UTR-9' && !!of(L).journal && of(L).approvedBy === 'DRYRUN-ADMIN-2', JSON.stringify(of(L)));
  const pay2 = t.step('Payout without a voucher prepared before', function () { return epfDisburseLoan(t.token, direct, { fundAccount: 'Punjab National Bank', transferReference: '778899', disbursementDate: today, papers: [] }); });
  t.ok(pay2);
  t.check('a voucher is made; the cheque number is taken from the reference', of(pay2.result.voucherNumber).cheque === '778899' && of(pay2.result.voucherNumber).payee === 'DRYRUN BETA MADEUP' && list().vouchers.length === 2, JSON.stringify(list().vouchers.map(function (x) { return x.number + x.status; })));

  // Other payments.
  t.refused(t.step('Refused: no payee', function () { return save({ kind: 'EXPENSE', head: 'Printing and Stationery', amount: 2360, fund: 'Punjab National Bank', mode: 'CHEQUE' }); }), /to whom/);
  const P = save({ kind: 'EXPENSE', head: 'Printing and Stationery', payee: 'MADEUP PRINTERS', amount: 2360, fund: 'Punjab National Bank', mode: 'CHEQUE', cheque: '1234' }).number;
  t.check('small cheque: no PPS form, blank lines where nothing is known', of(P).pps === '' && /no PPS form/.test(html(P, 'PPS')) && /____/.test(html(P, 'CHALLAN')));
  t.refused(t.step('Refused: a PNB payment is not recorded by hand', function () { return epfAdminVoucherAct(t.token, P, 'RECORD', {}); }), /from the bank statement/);
  const hint = epfVchSuggest_({ amount: 2360, reference: '', narration: 'TO CHQ 001234 MADEUP PRINTERS' });
  t.check('Cash & Bank proposes the head of the voucher', hint && hint.expenseHead === 'Printing and Stationery' && hint.confidence === 'high', JSON.stringify(hint));
  t.check('…not for another amount or cheque', !epfVchSuggest_({ amount: 2361, reference: '', narration: 'TO CHQ 001234' }) && !epfVchSuggest_({ amount: 2360, reference: '', narration: 'TO CHQ 009999 SOMEBODY' }));
  const auto = t.step('All bank lines recorded in one press', function () { return epfAdminCashBankAction(t.token, { action: 'BANK_AUTO', skip: [] }); });
  t.ok(auto);
  t.check('the voucher becomes paid by itself, no second one', of(P).status === 'PAID' && list().vouchers.length === 3, JSON.stringify(list().vouchers.map(function (x) { return [x.number, x.status, x.head, x.amount]; })));
  const C = save({ kind: 'EXPENSE', head: 'Refreshment Expenses', payee: 'MADEUP HOTEL', amount: 640.5, fund: 'Cash in Hand' }).number;
  t.check('cash: no challan, paise in words', /no challan/.test(html(C, 'CHALLAN')) && /and fifty paise only/.test(html(C, 'VOUCHER')), html(C, 'VOUCHER').slice(0, 0));
  const rec = t.step('Cash paid: record it', function () { return epfAdminVoucherAct(t.token, C, 'RECORD', { date: today }); });
  t.ok(rec);
  t.check('two Journal lines, voucher paid, no second voucher', t.added(rec, S.JOURNAL).length === 2 && of(C).status === 'PAID' && list().vouchers.length === 4);
  t.refused(t.step('Refused: record it twice', function () { return epfAdminVoucherAct(t.token, C, 'RECORD', { date: today }); }), /already in the books/);
  const cash = epfAdminCashBankAction(t.token, { action: 'CASH_REMOVE', journalId: of(C).journal, reason: 'Made-up test of a removal' });
  t.check('taken out of the books: the voucher waits again', cash.success && of(C).status === 'PREPARED' && /taken out of the books/.test(of(C).remarks), JSON.stringify([cash, of(C)]).slice(0, 400));
  t.ok(t.step('Cancel it', function () { return epfAdminVoucherAct(t.token, C, 'CANCEL', { note: 'made up' }); }));
  t.refused(t.step('Refused: papers of a cancelled voucher', function () { return epfAdminVoucherPapers(t.token, C, 'ALL'); }), /cancelled/);
  const old = t.step('Vouchers of earlier payments', function () { return epfAdminVouchers(t.token, true); });
  t.ok(old);
  const o = old.result.vouchers.find(function (x) { return x.journal === 'JRN-VCH-OLD'; });
  t.check('made from the books with the date of the payment', o && o.date === '05-11-2026' && o.amount === 450 && o.mode === 'CASH' && old.result.earlier === 0 && t.added(old, S.JOURNAL).length === 0, JSON.stringify(o));
  t.check('payee written in afterwards', save({ number: o.number, kind: 'EXPENSE', head: 'Printing and Stationery', payee: 'MADEUP STORES', amount: 9 }).success && of(o.number).payee === 'MADEUP STORES' && of(o.number).amount === 450);
  const all = t.step('Admin-2 approves all in one press', function () { return epfAdminVouchersApprove(second, list(second).vouchers.filter(function (x) { return x.toApprove; }).map(function (x) { return x.number; })); });
  t.ok(all);
  t.check('nothing left to approve; numbers run on without a gap', list(second).vouchers.every(function (x) { return !x.toApprove; }) && list().vouchers.map(function (x) { return Number(x.number.slice(-4)); }).sort().join() === '1,2,3,4,5', list().vouchers.map(function (x) { return x.number; }).join());
  const aud = 'DRYRUN-AUD-' + Utilities.getUuid();
  epfDrySetup_(t, function () { epfDrySeed_(S.USERS, { 'User ID': 'DRYRUN-CELL', 'Full Name': 'DRYRUN CELL MADEUP', 'User Role': 'Auditor', 'Login Status': 'Active', 'Email ID': 'cell@example.invalid', 'Mobile Number': '9000000093' }); epfCache_().put('EPF_ADMIN_SESSION_' + aud, JSON.stringify({ userId: 'DRYRUN-CELL' }), 900); EPF_DRY_RUN_.cacheKeys.push('EPF_ADMIN_SESSION_' + aud); });
  const N = save({ kind: 'EXPENSE', head: 'Office Expenses', payee: 'MADEUP SHOP', amount: 50, fund: 'Cash in Hand' }).number;
  t.check('the Audit Cell sees and approves, but prepares nothing', list(aud).success && list(aud).waiting.length === 0 && epfAdminVouchersApprove(aud, [N]).success && /Audit Cell/.test(of(N).approvedBy) && !epfAdminVoucherSave(aud, { kind: 'EXPENSE', head: 'Office Expenses', payee: 'X', amount: 5, fund: 'Cash in Hand' }).success);
}

/* Loans paid, not on the member's account; the payout page with entries of a later day, the books' balances and the bank line (28/29-12-2026). */
function epfDryScLoanPayoutsOpen_(t) {
  const S = EPF_PORTAL_SHEETS, A = EPF_DRY_MEMBER_A_, B = EPF_DRY_MEMBER_B_, C = EPF_DRY_MEMBER_C_, D = 'CS9000000004', E = 'CS9000000005', F = 'CS9000000006', cell = epfReadCell_, ids = {};
  epfDrySetup_(t, function () {
    epfDryMember_(A, 'DRYRUN ALPHA MADEUP'); epfDryMember_(B, 'DRYRUN BETA MADEUP'); epfDryMember_(C, 'DRYRUN GAMMA MADEUP'); epfDryMember_(D, 'DRYRUN DELTA MADEUP'); epfDryMember_(E, 'DRYRUN EPSILON MADEUP'); epfDryMember_(F, 'DRYRUN ZETA MADEUP');
    epfDryPortalLoan_(A, { 'Outstanding Principal': 100000, 'Outstanding As Of Date': epfDryDate_(2026, 12, 25) });
    [['A', A, 40000, 140000], ['C', C, 60000, 60000], ['D', D, 70000, 70000], ['E', E, 80000, 80000]].forEach(function (x) {
      epfDrySeed_(S.LOAN_APPLICATIONS, { 'Application ID': 'LA-DRYRUN-LO-' + x[0], 'Member ID': x[1], 'Loan Type': 'Regular Loan', 'Loan Purpose': 'House repair', 'Application Status': 'PROCESSING_FEE_RECEIVED', 'Application Date': epfDryDate_(2026, 12, 2), 'Requested Loan Amount': x[2], 'Sanctioned Amount': x[2],
        'Approved New Money': x[2], 'Consolidated Loan Amount': x[3], 'Loan Policy Version': epfDryDate_(2026, 12, 10), 'Interest Rate': 8, 'Repayment Period (Months)': 48, 'Sanctioned EMI Amount': 3500, 'Disbursement Status': '', 'Basic Salary at Application': 90000 });
      epfDrySeed_(S.PAYMENT_INTIMATIONS, { 'Intimation ID': 'PI-DRYRUN-LO-' + x[0], 'Member ID': x[1], 'Loan Application ID': 'LA-DRYRUN-LO-' + x[0], 'Payment Category': 'Loan Processing Fee', 'Total Amount': 100, 'Verification Status': 'VERIFIED' });
    });
    epfDryJournal_('JRN-LO-MONEY', { date: epfDryDate_(2026, 10, 1), sourceType: 'DRYRUN_MONEY', sourceId: 'LO-MONEY', lines: [['Bank', 900000, 0], ['Other Incomes', 0, 900000]] });
    const line = function (key, day, amount, name) { ids[key] = epfDryBankLine_({ date: epfDryDate_(2026, 12, day), amount: amount, dir: 'DEBIT', ref: 'DRYLO' + key, narration: name ? 'NEFT_OUT:DRYLO' + key + '/' + name + '/MADEUP BANK' : 'TO CHQ 00' + (4400 + day) }); };
    line('B', 10, 50000, 'DRYRUN BETA MADEUP'); line('C', 12, 60000, 'DRYRUN GAMMA MADEUP'); line('A', 23, 40000, 'DRYRUN ALPHA MADEUP'); line('X', 14, 2500, ''); line('D', 15, 70000, 'DRYRUN DELTA MADEUP');
  });
  const J = S.JOURNAL, find = function (v) { return v instanceof Date || (v && typeof v === 'object' && Object.keys(v).some(function (k) { return find(v[k]); })); };
  const loanOf = function (m) { epfCacheDirty_(); return epfReadTable_(S.LOANS, false).records.find(function (r) { return epfMemberIdMatches_(cell(r, 'Member ID'), m); }); };
  const num = function (r, f) { return r ? Number(cell(r, f)) || 0 : -1; }, state = function (id) { epfCacheDirty_(); return epfReadTable_(S.LOAN_APPLICATIONS, false).records.find(function (r) { return cell(r, 'Application ID') === id; }); };
  const pnb = function () { epfCacheDirty_(); return epfGetLoanFundStatus(t.token).accounts.find(function (a) { return /punjab/i.test(a.account); }).available; };
  const list = function () { epfCacheDirty_(); return epfAdminLoanPayoutsOpen(t.token); }, of = function (r, key) { return (r.cases || []).find(function (c) { return c.id === (ids[key] || key); }) || {}; };
  const fix = function (what, extra) { return epfAdminLoanPayoutFix(t.token, Object.assign({ what: what }, extra)); };

  // The payout page.
  const bank = t.step('Bank details changed on the payout page; the list of changes does not exist yet', function () { return epfUpdateLoanDisbursementBankDetails(t.token, 'LA-DRYRUN-LO-E', { bankName: 'MADEUP BANK', accountNumber: '012345678901', ifsc: 'MADE0000009' }); });
  t.ok(bank);
  t.check('the list is made and has the change', !!epfFindSheet_('Bank Details Change Log') && epfReadTable_('Bank Details Change Log', false).records.length === 1);
  const book = epfAdminCashBankBook(t.token), books = pnb();
  t.check('funds on the payout page = Cash & Bank', Math.abs(books - ((book.pnb || {}).balance != null ? book.pnb.balance : (book.pnb || {}).closing)) < 0.01, JSON.stringify([books, book.pnb]).slice(0, 300));
  const susp = t.step('The bank lines go to Suspense, as "Record all lines" does with what is not clear', function () {
    return epfAdminCashBankAction(t.token, { action: 'BANK_BATCH', items: [['B', 50000], ['C', 60000], ['X', 2500], ['D', 70000], ['A', 40000]].map(function (x) { return { bankRowId: ids[x[0]], note: 'Made-up: not clear what it was', lines: [{ type: 'LEDGER', ledger: 'Suspense Account', amount: x[1] }] }; }) });
  });
  t.ok(susp);
  t.check('all five are recorded', susp.result && (susp.result.done || []).length === 5, JSON.stringify((susp.result || {}).failed));
  const view = t.step('Payout page of a loan the bank has already paid', function () { return epfGetLoanDisbursementBankDetails(t.token, 'LA-DRYRUN-LO-A'); });
  t.ok(view);
  t.check('the date of the bank line is offered and entries of a later day do not stop it; no date in the answer', view.result.paidLine && view.result.paidLine.date === '2026-12-23' && !view.result.consolidationProblem && /25/.test(view.result.laterEntries) && !find(view.result), JSON.stringify(view.result).slice(0, 900));
  const cash0 = pnb();
  const payA = t.step('Payout dated 23-12-2026, entries up to 25-12-2026 on the running loan', function () { return epfDisburseLoan(t.token, 'LA-DRYRUN-LO-A', { fundAccount: 'Punjab National Bank', transferReference: '157001', disbursementDate: '2026-12-23', confirmConsolidationBalances: true, consolidationSignature: view.result.consolidation.signature, papers: [] }); });
  t.ok(payA); t.balanced(payA);
  let L = loanOf(A);
  t.check('PLAN 1,40,000; its date stays 25-12-2026; two days of interest on the new money (₹17.53) once', num(L, 'Outstanding Principal') === 140000 && epfDryIso_(epfParseLoanDate_(cell(L, 'Outstanding As Of Date'))) === '2026-12-25' && Math.abs(num(L, 'Outstanding Interest') - 17.53) < 0.011, JSON.stringify([num(L, 'Outstanding Principal'), String(cell(L, 'Outstanding As Of Date')), num(L, 'Outstanding Interest')]));
  t.check('recorded from the bank line: the money leaves the bank once', Math.abs(pnb() - cash0) < 0.01, JSON.stringify([cash0, pnb()]));

  // A payout recorded in the portal while its bank line lies in Suspense: made the old way.
  epfCacheDirty_();
  const oldWay = t.step('A payout recorded without looking at the bank line (as before this version)', function () { const b = EPF_LO_LINE_; EPF_LO_LINE_ = 'OLD'; try { return epfDisburseLoan(t.token, 'LA-DRYRUN-LO-D', { fundAccount: 'Punjab National Bank', transferReference: '157004', disbursementDate: '2026-12-15', papers: [] }); } finally { EPF_LO_LINE_ = b; } });
  t.ok(oldWay);
  // Stopped part-way: before the loan was written (E).
  epfCacheDirty_(); const apps = epfReadTable_(S.LOAN_APPLICATIONS, true); epfSetRecordFields_(apps, apps.records.find(function (r) { return cell(r, 'Application ID') === 'LA-DRYRUN-LO-E'; }), { 'Disbursement Status': 'DISBURSEMENT_IN_PROGRESS' });
  epfDryJournal_('JRN-LO-F', { date: epfDryDate_(2026, 11, 20), sourceType: 'CASHBANK_LOAN_PAID', sourceId: 'BANKROW-LO-F', memberId: F, loanAccountId: 'PLAN-9000000006', lines: [['Loans Receivable', 30000, 0], ['Bank', 0, 30000]] });
  epfCacheDirty_(); epfDrySnapshot_();

  const l1 = t.step('Loans Paid, Not Yet on the Account: the list', list);
  t.ok(l1);
  const r1 = l1.result || {};
  t.check('each payment once, under what it is', (r1.cases || []).length === 6 && of(r1, 'B').type === 'ASK' && of(r1, 'B').member === B && of(r1, 'C').type === 'PAYOUT' && of(r1, 'D').type === 'JOIN' && of(r1, 'X').type === 'ASK' && of(r1, 'LA-DRYRUN-LO-E').type === 'STOPPED' && of(r1, 'JRN-LO-F').type === 'BOOKS', JSON.stringify((r1.cases || []).map(function (c) { return [c.id, c.type, c.member, c.text]; })));
  t.check('no date inside the answer; the same work on Home', !find(r1) && epfLoCases_(epfLvMe_('DRYRUN-ADMIN', 'ADMIN')).length === 6, JSON.stringify(epfLoCases_(epfLvMe_('DRYRUN-ADMIN', 'ADMIN'))).slice(0, 700));

  const b0 = pnb();
  const loanB = t.step('Suspense → a loan of BETA, who has no loan account', function () { return fix('LOAN', { bankRowId: ids.B, memberId: B }); });
  t.ok(loanB); t.balanced(loanB); L = loanOf(B);
  t.check('PLAN is opened with ₹50,000 from 10-12-2026; bank balance unchanged', num(L, 'Outstanding Principal') === 50000 && cell(L, 'Loan Account ID') === 'PLAN-9000000002' && epfDryIso_(epfParseLoanDate_(cell(L, 'Outstanding As Of Date'))) === '2026-12-10' && pnb() === b0 && /Revise Monthly EMI/.test(loanB.result.message), JSON.stringify([num(L, 'Outstanding Principal'), b0, pnb(), loanB.result]));
  const outC = t.step('Suspense → the sanctioned loan of GAMMA is paid out from this line', function () { return fix('PAYOUT', { bankRowId: ids.C, applicationId: 'LA-DRYRUN-LO-C' }); });
  t.ok(outC); t.balanced(outC);
  t.check('application DISBURSED on 12-12-2026, loan ₹60,000, bank balance unchanged', epfNormalize_(cell(state('LA-DRYRUN-LO-C'), 'Application Status')) === 'disbursed' && epfDryIso_(epfParseLoanDate_(cell(state('LA-DRYRUN-LO-C'), 'Disbursement Date'))) === '2026-12-12' && num(loanOf(C), 'Outstanding Principal') === 60000 && pnb() === b0, JSON.stringify([pnb(), b0, String(cell(state('LA-DRYRUN-LO-C'), 'Disbursement Date'))]));
  const joinD = t.step('The payout of DELTA counted once', function () { return fix('JOIN', { bankRowId: ids.D, journalId: of(r1, 'D').journalId }); });
  t.ok(joinD);
  t.check('the bank has ₹70,000 more; the loan stays ₹70,000', Math.abs(pnb() - b0 - 70000) < 0.01 && num(loanOf(D), 'Outstanding Principal') === 70000, JSON.stringify([b0, pnb()]));
  t.ok(t.step('Suspense → a Society expense', function () { return fix('EXPENSE', { bankRowId: ids.X, head: 'Printing and Stationery' }); }));
  const putF = t.step('In the books only → on the loan; PLAN is opened', function () { return fix('BOOKS', { journalId: 'JRN-LO-F' }); });
  t.ok(putF);
  t.check('ZETA has a PLAN loan of ₹30,000, nothing new in the Journal', num(loanOf(F), 'Outstanding Principal') === 30000 && !t.added(putF, J).length);
  const again = t.step('Stopped before the loan was written: open again', function () { return fix('FINISH', { applicationId: 'LA-DRYRUN-LO-E' }); });
  t.ok(again);
  t.check('nothing posted, the payout can be recorded', again.result.reopened === true && !t.added(again, J).length && !String(cell(state('LA-DRYRUN-LO-E'), 'Disbursement Status')).trim());
  const payE = t.step('…and it is recorded', function () { epfCacheDirty_(); return epfDisburseLoan(t.token, 'LA-DRYRUN-LO-E', { fundAccount: 'Punjab National Bank', transferReference: '157005', disbursementDate: '2026-12-20', papers: [] }); });
  t.ok(payE);

  // Stopped after the loan was written: everything after it is taken away, then finished.
  epfCacheDirty_();
  const gone = function (sheet, idField, test) { const table = epfReadTable_(sheet, true); table.records.filter(test).map(function (r) { return r._rowNumber; }).sort(function (a, b) { return b - a; }).forEach(function (n) { table.sheet.deleteRow(n); }); epfCacheDirty_(); };
  const isE = function (r) { return epfMemberIdMatches_(cell(r, 'Member ID'), E); };
  gone(J, '', isE); gone(S.LOAN_TRANSACTIONS, '', isE); gone(S.LOAN_ACCOUNT_LEDGER, '', isE);
  const ap = epfReadTable_(S.LOAN_APPLICATIONS, true); epfSetRecordFields_(ap, ap.records.find(function (r) { return cell(r, 'Application ID') === 'LA-DRYRUN-LO-E'; }), { 'Application Status': 'PROCESSING_FEE_RECEIVED', 'Disbursement Status': 'DISBURSEMENT_IN_PROGRESS' });
  epfCacheDirty_(); epfDrySnapshot_(); const e0 = pnb();
  const fin = t.step('Stopped after the loan was written: finish it', function () { return fix('FINISH', { applicationId: 'LA-DRYRUN-LO-E' }); });
  t.ok(fin); t.balanced(fin);
  t.check('Journal, loan transaction and application follow; the loan itself is not counted twice', t.added(fin, S.LOAN_TRANSACTIONS).length === 1 && Math.abs(e0 - pnb() - 80000) < 0.01 && num(loanOf(E), 'Outstanding Principal') === 80000 && epfNormalize_(cell(state('LA-DRYRUN-LO-E'), 'Application Status')) === 'disbursed', JSON.stringify([fin.result, e0, pnb()]));
  t.refused(t.step('A second press', function () { return fix('FINISH', { applicationId: 'LA-DRYRUN-LO-E' }); }), /not standing half-way/);
  t.refused(t.step('A line already put right', function () { return fix('LOAN', { bankRowId: ids.X, memberId: B }); }), /not in the list any more/);
  const l2 = t.step('The list again', list);
  t.check('nothing is left', l2.result.success && !l2.result.bank && l2.result.cases.length === 0, JSON.stringify(l2.result.cases).slice(0, 600));
}
