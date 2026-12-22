/*
 * Made-up workbooks for the local runner. All names, numbers and amounts are
 * invented. Only the settings the portal needs to find the bank archive and a
 * few Tally bridge rows (bank opening, one made-up member's Tally loan).
 */
'use strict';
exports.master = function (archiveId, Date) {
  return {
    'Society Settings': [
      ['Setting ID', 'Setting Name', 'Setting Value', 'Description', 'Effective From', 'Effective To', 'Status', 'Last Updated By', 'Last Updated Date'],
      ['SET-LOCAL-1', 'BANK_STATEMENT_ARCHIVE_SPREADSHEET_ID', archiveId, 'Made-up archive', new Date(2026, 9, 1), '', 'ACTIVE', 'LOCAL', new Date(2026, 9, 1)]
    ],
    'Users & Access': [['User ID', 'Email ID', 'User Name', 'User Role', 'Login Status', 'Session Status', 'Access Level']],
    // One key column each; the local runner adds the other columns as the code writes them.
    'Members': [['Member ID', 'Full Name', 'Mobile Number', 'Email ID', 'Membership Status', 'Member Status', 'Date of Joining', 'SPAN Number', 'PLAN Number', 'FIXD Number', 'FLAN Number', 'Opening Share Balance', 'Opening Share Balance As Of Date', 'Bank Name', 'Bank Account Number', 'IFSC Code', 'Basic Salary']],
    'Loans': [['Loan Account ID', 'Application ID', 'Member ID', 'Loan Type', 'Loan Amount Sanctioned', 'Loan Amount Disbursed', 'Disbursement Spell', 'First Disbursement Date', 'Last Disbursement Date', 'Annual Interest Rate', 'Repayment Period (Months)', 'EMI Amount', 'Loan Status', 'Outstanding Principal', 'Outstanding Interest', 'Outstanding Penalty', 'Outstanding As Of Date', 'Opening Balance Date', 'Opening Principal', 'Sanction Date', 'Disbursement Date', 'First EMI Date', 'Loan Closure Date', 'Loan Closure Reason']],
    'Loan Applications': [['Application ID', 'Member ID', 'Loan Type', 'Application Status']],
    'Loan Transactions': [['Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Principal Amount', 'Interest Amount', 'Penalty Amount', 'Penalty Due', 'Total Amount', 'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks', 'Accounting Status', 'Accounting Reference', 'New Outstanding Principal', 'New Outstanding Interest', 'New Outstanding Penalty']], 'Loan Account Ledger': [['Ledger Entry ID']], 'Share Transactions': [['Transaction ID']],
    'Receipts': [['Receipt Number']], 'Payments': [['Payment ID']], 'Payment Intimations': [['Intimation ID']],
    'Payment Allocations': [['Allocation ID']], 'Member Payment Credits': [['Credit ID']], 'Journal': [['Journal Entry ID']],
    'Loan Fund Register': [['Fund Entry ID']], 'Nominees': [['Nominee ID']], 'Documents': [['Document ID']],
    'Member requests': [['Request ID']], 'Membership Applications': [['Application ID']]
  };
};
exports.bridge = function () {
  return {
    'Portal Opening Import': [
      ['Ledger Name', 'Group Name', 'Member ID', 'Opening Dr', 'Opening Cr'],
      ['Punjab National Bank A/c', 'Bank Accounts', '', 250000, 0],
      ['Cash', 'Cash-in-Hand', '', 5000, 0]
    ],
    'Portal Voucher Import': [
      ['Date', 'Voucher Type', 'Invoice Number', 'Ledger Name', 'Ledger Group', 'Member ID', 'Ledger Amt', 'DrCr', 'Narration']
    ],
    // These two registers have their heading on row 5, from column B.
    'Society Investment Register': [[''], [''], [''], [''], ['', 'Investment ID', 'Tally Ledger Name', 'Tally Group', 'Member ID']],
    'Member FD Register': [[''], [''], [''], [''], ['', 'Deposit ID', 'Tally Ledger Name', 'Tally Group', 'Member ID', 'Deposit Date', 'Maturity Date', 'Interest Rate', 'Closing Balance as of 30-Sep-2026']],
    'Member Snapshot Upload': [['Member ID', 'Opening Share Balance']]
  };
};
exports.archive = function (reconHeaders, logHeaders) {
  return { 'Reconciliation Queue': [reconHeaders.slice()], 'Statement Upload Log': [logHeaders.slice()] };
};
