/*
 * Member accounts from Tally (decided 19-12-2026).
 *
 * Old loans are no longer typed in by hand. For every member, the Tally
 * bridge gives the loan ledger's closing balance at 30-09-2026, every loan
 * paid out ("Pay Advance" vouchers, including the archive before April 2026)
 * and the last month Tally charged interest ("Interest_on_advance").
 *
 *  - PLAN-<id> is the member's one loan account. A member with a Tally loan
 *    balance and no open regular loan row gets ONE Loans row whose Loan
 *    Account ID is the PLAN number, opening = Tally closing at 30-09-2026.
 *  - A member who already has an open loan row is linked, never duplicated;
 *    any difference from Tally is only reported.
 *  - Each Tally loan payment is written once to "PLAN Loan History" as an
 *    application/sanction record (TALLY-<voucher>-<date>), not as a new loan.
 *  - Interest is not recalculated before April 2026: the row's Legacy
 *    Interest Through Date is the member's latest Tally interest entry, so
 *    the portal charges interest only after it.
 *  - Credit (overpaid) balances are not turned into loans; they belong to
 *    the Mismatch & Duplicate Review.
 * Preview first; nothing is written until an administrator applies it.
 */

const EPF_PLAN_HISTORY_SHEET_ = 'PLAN Loan History';
const EPF_PLAN_HISTORY_HEADERS_ = ['History Key', 'Member ID', 'Member Name', 'PLAN Number', 'Application ID', 'Event', 'Date', 'Amount', 'Tally Voucher Type', 'Tally Voucher Number', 'Tally Ledger Name', 'Source', 'Recorded At', 'Recorded By'];
const EPF_TALLY_SETUP_CLOSING_ = new Date(2026, 8, 30);   // 30-09-2026
const EPF_TALLY_SETUP_OPENING_ = new Date(2026, 9, 1);    // 01-10-2026
const EPF_TALLY_SETUP_DEFAULT_RATE_ = 8;

function epfTallySetupNumber_(value) {
  const n = Number(String(value == null ? '' : value).replace(/[₹,\s]/g, ''));
  return isFinite(n) ? n : 0;
}

function epfTallySetupIsDr_(row) {
  return /^d/i.test(String(row['DrCr'] || row['Dr/Cr'] || '').trim());
}

function epfTallySetupLoanGroup_(row) {
  return epfIsLoansAndAdvancesGroup_(row['Ledger Group'] || row['Group Name'] || row['Tally Group']);
}

function epfTallySetupMonths_(principal, annualRate, emi) {
  if (!(principal > 0) || !(emi > 0)) return '';
  const r = annualRate / 1200;
  if (!(r > 0)) return Math.ceil(principal / emi);
  if (emi <= principal * r) return '';
  return Math.ceil(-Math.log(1 - r * principal / emi) / Math.log(1 + r));
}

function epfTallyAccountSetupPlan_() {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MMM-yyyy') : ''; };
  const opening = epfTallyBridgeRows_('Portal Opening Import').records;
  const vouchers = epfTallyBridgeRows_('Portal Voucher Import').records;
  const archive = epfTallyBridgeRowsOptional_('Portal Historical Loan Archive').records;

  // Loan ledgers and their owner (a ledger with two owners is not used).
  const ledgerOwner = Object.create(null), ledgerName = Object.create(null), unlinked = Object.create(null);
  opening.concat(vouchers).forEach(function (row) {
    if (!epfTallySetupLoanGroup_(row)) return;
    const name = String(row['Ledger Name'] || '').trim(), key = epfNormalize_(name);
    if (!key) return;
    ledgerName[key] = name;
    const owner = String(row['Member ID'] || '').trim();
    if (!owner) { if (!ledgerOwner[key]) unlinked[key] = name; return; }
    delete unlinked[key];
    if (!ledgerOwner[key]) ledgerOwner[key] = owner;
    else if (!epfMemberIdMatches_(ledgerOwner[key], owner)) ledgerOwner[key] = '#CONFLICT';
  });

  const byMember = Object.create(null);
  const acc = function (key) {
    const owner = ledgerOwner[key];
    if (!owner || owner === '#CONFLICT') return null;
    const k = epfMemberIdKey_(owner) || owner.toUpperCase();
    if (!byMember[k]) byMember[k] = { memberId: owner, ledgers: Object.create(null), balance: 0, advances: [], seen: Object.create(null), interestThrough: null, receipts: [] };
    byMember[k].ledgers[key] = ledgerName[key];
    return byMember[k];
  };

  const seenOpening = Object.create(null);
  opening.forEach(function (row) {
    if (!epfTallySetupLoanGroup_(row)) return;
    const key = epfNormalize_(row['Ledger Name']);
    if (!key || seenOpening[key]) return;
    seenOpening[key] = true;
    const m = acc(key); if (!m) return;
    m.balance += epfTallySetupNumber_(row['Opening Dr']) - epfTallySetupNumber_(row['Opening Cr']);
  });

  const addAdvance = function (m, row, source) {
    const date = epfTallyHistoryDate_(row['Date']);
    if (!date) return;
    const identity = epfTallyLoanVoucherIdentity_(row) || [date.getTime(), epfNormalize_(row['Ledger Name']), epfTallySetupNumber_(row['Ledger Amt'] || row['Amount'])].join('|');
    if (m.seen[identity]) return;
    m.seen[identity] = true;
    m.advances.push({ date: date, amount: Math.abs(epfTallySetupNumber_(row['Ledger Amt'] || row['Amount'] || row['Ledger Amount'])),
      voucherType: String(row['Voucher Type'] || '').trim(), voucherNo: String(row['Invoice Number'] || row['Voucher Number'] || '').trim(),
      ledger: String(row['Ledger Name'] || '').trim(), source: source });
  };

  vouchers.forEach(function (row) {
    const key = epfNormalize_(row['Ledger Name']);
    if (!key || !ledgerOwner[key]) return;
    if (!epfTallySetupLoanGroup_(row)) return;
    const m = acc(key); if (!m) return;
    const date = epfTallyHistoryDate_(row['Date']);
    if (date && date > EPF_TALLY_SETUP_CLOSING_) return;
    const amount = Math.abs(epfTallySetupNumber_(row['Ledger Amt'] || row['Amount']));
    const dr = epfTallySetupIsDr_(row), type = String(row['Voucher Type'] || '').trim();
    m.balance += dr ? amount : -amount;
    if (dr && epfIsPayAdvanceVoucher_(type)) addAdvance(m, row, 'Tally voucher');
    else if (dr && /interest/i.test(type)) { if (date && (!m.interestThrough || date > m.interestThrough)) m.interestThrough = date; }
    else if (!dr && date) m.receipts.push({ date: date, amount: amount });
  });
  archive.forEach(function (row) {
    const key = epfNormalize_(row['Ledger Name'] || row['Tally Ledger Name']);
    if (!key || !ledgerOwner[key] || !epfTallySetupIsDr_(row) || !epfIsPayAdvanceVoucher_(row['Voucher Type'])) return;
    const m = acc(key); if (m) addAdvance(m, row, 'Tally archive');
  });

  // Portal members and open regular loan rows.
  const memberIndex = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Member ID') || '').trim();
    if (id) memberIndex[epfMemberIdKey_(id) || id.toUpperCase()] = r;
  });
  const loanRows = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const historyKeys = Object.create(null);
  const historySheet = epfFindSheet_(EPF_PLAN_HISTORY_SHEET_);
  if (historySheet) epfReadTable_(EPF_PLAN_HISTORY_SHEET_, false).records.forEach(function (r) { historyKeys[String(epfReadCell_(r, 'History Key') || '')] = true; });

  const rows = [];
  Object.keys(byMember).forEach(function (k) {
    const m = byMember[k];
    const member = memberIndex[k];
    const memberId = member ? String(epfReadCell_(member, 'Member ID')).trim() : m.memberId;
    const digits = member ? epfAccountDigits_(member) : epfMemberIdKey_(m.memberId);
    const plan = String(member && epfReadCell_(member, 'PLAN Number') || '').trim() || (digits ? 'PLAN-' + digits : '');
    m.advances.sort(function (a, b) { return a.date - b.date; });
    const last = m.advances[m.advances.length - 1] || null, first = m.advances[0] || null;
    const after = last ? m.receipts.filter(function (r) { return r.date > last.date; }).sort(function (a, b) { return a.date - b.date; }) : [];
    // EMI = the amount the member paid most often in the latest six receipts.
    const recent = m.receipts.slice().sort(function (a, b) { return b.date - a.date; }).slice(0, 6);
    const tally = {};
    recent.forEach(function (r) { tally[r.amount] = (tally[r.amount] || 0) + 1; });
    const usual = Object.keys(tally).map(Number).sort(function (a, b) { return tally[b] - tally[a] || b - a; })[0] || 0;
    const emi = usual && (tally[usual] >= 2 || recent.length === 1) && usual < Math.max(m.balance, 1) * 0.25 ? usual : 0;  // else left for the admin
    const balance = Math.round(m.balance * 100) / 100;
    const open = loanRows.filter(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && epfLoanIsOpen_(r) && !epfIsApartLoan_(r); });
    const history = m.advances.map(function (a) {
      const appId = 'TALLY-' + (a.voucherNo || 'NA') + '-' + Utilities.formatDate(a.date, tz, 'yyyyMMdd');
      return { key: memberId + '|' + appId + '|' + a.amount.toFixed(2), applicationId: appId, date: fmt(a.date), dateObj: a.date, amount: a.amount, voucherType: a.voucherType, voucherNo: a.voucherNo, ledger: a.ledger, source: a.source };
    });
    let action, note;
    if (!member) { action = 'NOT_IN_MEMBERS'; note = 'This Tally member ID is not in the Members tab.'; }
    else if (!plan) { action = 'NO_ACCOUNT_NUMBER'; note = 'No 10-digit mobile, so no PLAN number can be made.'; }
    else if (open.length) {
      const portal = open.reduce(function (s, r) { return s + epfTallySetupNumber_(epfReadCell_(r, 'Opening Principal') || epfReadCell_(r, 'Outstanding Principal')) - epfTallySetupNumber_(epfReadCell_(r, 'Opening Correction Amount')); }, 0);
      action = 'LINK';
      note = 'Already has ' + open.length + ' open loan row(s): ' + open.map(function (r) { return epfReadCell_(r, 'Loan Account ID'); }).join(', ') + '. Kept as is (no duplicate).' +
        (Math.abs(portal - balance) > 1 ? ' Portal opening ₹' + portal.toFixed(2) + ' differs from Tally ₹' + balance.toFixed(2) + ': check in Mismatch & Duplicate Review.' : '');
    } else if (balance > 0.5) { action = 'CREATE'; note = 'One loan account ' + plan + ' will be opened with the Tally balance at 30-09-2026.'; }
    else if (balance < -0.5) { action = 'OVERPAID'; note = 'Tally shows a credit (member paid more). Not opened as a loan: settle it in Mismatch & Duplicate Review.'; }
    else { action = 'NO_BALANCE'; note = 'Loan fully repaid in Tally. Only the loan history is recorded.'; }
    if (!first && action === 'CREATE') note += ' No loan payment is in Tally (loan older than the Tally records); the opening balance is used.';
    rows.push({
      memberId: memberId, memberName: member ? String(epfReadCell_(member, 'Full Name') || '').trim() : '', plan: plan,
      ledgers: Object.keys(m.ledgers).map(function (x) { return m.ledgers[x]; }).join(', '),
      balance: balance, action: action, note: note,
      lastAdvanceDate: last ? fmt(last.date) : '', lastAdvanceAmount: last ? last.amount : 0, firstAdvanceDate: first ? fmt(first.date) : '',
      advances: history.length, newHistory: history.filter(function (h) { return !historyKeys[h.key]; }).length,
      firstEmiDate: after.length ? fmt(after[0].date) : '', emi: emi,
      interestThrough: m.interestThrough ? fmt(m.interestThrough) : '',
      openLoanIds: open.map(function (r) { return String(epfReadCell_(r, 'Loan Account ID') || ''); }),
      _history: history, _last: last, _first: first, _after: after[0] || null, _interestThrough: m.interestThrough, _member: member
    });
  });
  rows.sort(function (a, b) { return a.action.localeCompare(b.action) || a.memberName.localeCompare(b.memberName); });
  const counts = {};
  rows.forEach(function (r) { counts[r.action] = (counts[r.action] || 0) + 1; });
  return { rows: rows, counts: counts, unlinkedLedgers: Object.keys(unlinked).map(function (k) { return unlinked[k]; }).sort() };
}

function epfTallySetupClientRow_(r) {
  const out = {};
  Object.keys(r).forEach(function (k) { if (k.charAt(0) !== '_') out[k] = r[k]; });
  return out;
}

function epfAdminPreviewTallyAccountSetup(token) {
  try {
    epfRequireAdmin_(token);
    const plan = epfTallyAccountSetupPlan_();
    return { success: true, rows: plan.rows.map(epfTallySetupClientRow_), counts: plan.counts, unlinkedLedgers: plan.unlinkedLedgers };
  } catch (error) { return { success: false, message: error.message || 'The Tally data could not be read.' }; }
}

// memberIds: optional list; when empty every CREATE row and all new history is applied.
function epfAdminApplyTallyAccountSetup(token, memberIds) {
  try {
    const admin = epfRequireAdmin_(token);
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const numbers = epfAssignAccountNumbersBulk_();
      const plan = epfTallyAccountSetupPlan_();
      const wanted = (memberIds || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
      const chosen = plan.rows.filter(function (r) { return !wanted.length || wanted.some(function (id) { return epfMemberIdMatches_(id, r.memberId); }); });
      const loanFields = ['Loan Account ID', 'PLAN Number', 'Member ID', 'Application ID', 'Loan Request Type', 'Loan Type', 'Loan Purpose', 'Loan Amount Sanctioned', 'Loan Amount Disbursed', 'Sanction Date', 'Disbursement Date', 'First Disbursement Date', 'Last Disbursement Date', 'First EMI Date', 'Annual Interest Rate', 'Repayment Period (Months)', 'EMI Amount', 'Loan Status', 'Outstanding Principal', 'Outstanding Interest', 'Outstanding Penalty', 'Outstanding As Of Date', 'Opening Balance Date', 'Opening Principal', 'Opening Interest', 'Opening Penalty', 'Opening Balance Source', 'Legacy Interest Through Date', 'Legacy Tally Loan Account ID', 'Source', 'Remarks', 'Refreshed Terms Notice Required'];
      const loans = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, loanFields);
      const existingIds = Object.create(null);
      loans.records.forEach(function (r) { existingIds[String(epfReadCell_(r, 'Loan Account ID') || '').trim().toUpperCase()] = true; });
      // Register every member's Tally ledger names on the Members sheet (once).
      const ledgersFilled = epfRegisterMemberTallyLedgers_(epfTallyBridgeMemberLedgers_());
      let created = 0, history = 0;
      const createdIds = [];
      chosen.forEach(function (r) {
        if (r.action !== 'CREATE' || existingIds[r.plan.toUpperCase()]) return;
        const member = r._member || {};
        const rate = epfTallySetupNumber_(epfReadCell_(member, 'Annual Interest Rate')) || EPF_TALLY_SETUP_DEFAULT_RATE_;
        const last = r._last, first = r._first;
        const firstEmi = r._after ? r._after.date : (last ? new Date(last.date.getFullYear(), last.date.getMonth() + 1, 5) : '');
        const appId = last ? 'TALLY-' + (last.voucherNo || 'NA') + '-' + Utilities.formatDate(last.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyyMMdd') : 'TALLY-OPENING';
        epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOANS, {
          'Loan Account ID': r.plan, 'PLAN Number': r.plan, 'Member ID': r.memberId, 'Application ID': appId,
          'Loan Request Type': r.advances > 1 ? 'From Tally (several payments)' : 'From Tally',
          'Loan Type': 'Salaried Secured Loan', 'Loan Purpose': 'As recorded in Tally',
          'Loan Amount Sanctioned': last ? last.amount : r.balance, 'Loan Amount Disbursed': last ? last.amount : r.balance,
          'Sanction Date': last ? last.date : '', 'Disbursement Date': last ? last.date : '',
          'First Disbursement Date': first ? first.date : '', 'Last Disbursement Date': last ? last.date : '',
          'First EMI Date': firstEmi, 'Annual Interest Rate': rate,
          'Repayment Period (Months)': epfTallySetupMonths_(r.balance, rate, r.emi), 'EMI Amount': r.emi || '',
          'Loan Status': 'ACTIVE', 'Outstanding Principal': r.balance, 'Outstanding Interest': 0, 'Outstanding Penalty': 0,
          'Outstanding As Of Date': EPF_TALLY_SETUP_CLOSING_, 'Opening Balance Date': EPF_TALLY_SETUP_OPENING_,
          'Opening Principal': r.balance, 'Opening Interest': 0, 'Opening Penalty': 0,
          'Opening Balance Source': 'TALLY LEDGER CLOSING 30-09-2026',
          'Legacy Interest Through Date': r._interestThrough || '', 'Legacy Tally Loan Account ID': r.ledgers,
          'Source': 'Tally account setup',
          'Remarks': 'Opened from Tally by ' + admin.userId + '. Tally ledger balance includes interest posted up to ' + (r.interestThrough || 'the last Tally entry') + '; portal interest starts after that date.',
          'Refreshed Terms Notice Required': 'YES'
        });
        existingIds[r.plan.toUpperCase()] = true;
        created++; createdIds.push(r.plan);
      });
      // Loan history (application records), written once per Tally payment.
      const sheet = epfFindSheet_(EPF_PLAN_HISTORY_SHEET_) || epfGetSpreadsheet_().insertSheet(EPF_PLAN_HISTORY_SHEET_);
      if (sheet.getLastRow() < 1) { sheet.getRange(1, 1, 1, EPF_PLAN_HISTORY_HEADERS_.length).setValues([EPF_PLAN_HISTORY_HEADERS_]).setFontWeight('bold'); sheet.setFrozenRows(1); }
      const out = [];
      const now = new Date();
      chosen.forEach(function (r) {
        if (r.action === 'NOT_IN_MEMBERS' || r.action === 'NO_ACCOUNT_NUMBER') return;
        r._history.forEach(function (h) {
          if (!r.newHistory) return;
          out.push([h.key, r.memberId, r.memberName, r.plan, h.applicationId, 'Loan paid out', h.dateObj, h.amount, h.voucherType, h.voucherNo, h.ledger, h.source, now, admin.userId]);
        });
      });
      const existing = Object.create(null);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().forEach(function (v) { existing[String(v[0])] = true; });
      const fresh = out.filter(function (row) { if (existing[row[0]]) return false; existing[row[0]] = true; return true; });
      if (fresh.length) sheet.getRange(sheet.getLastRow() + 1, 1, fresh.length, EPF_PLAN_HISTORY_HEADERS_.length).setValues(fresh);
      history = fresh.length;
      try { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': admin.userId, 'Action Performed': 'Tally account setup applied: ' + created + ' loan account(s), ' + history + ' history row(s)', 'Module': 'Member Accounts', 'Record ID': createdIds.join(', ').slice(0, 500) }); } catch (ignore) {}
      return { success: true, created: created, history: history, numbers: numbers,
        message: created + ' PLAN loan account(s) opened from Tally, ' + history + ' Tally loan payment(s) recorded in "' + EPF_PLAN_HISTORY_SHEET_ + '". ' +
          numbers.assigned + ' member(s) received missing account numbers. ' + ledgersFilled + ' Tally ledger name(s) registered on the Members sheet. Members who already had a loan row were not changed.' };
    } finally { lock.releaseLock(); }
  } catch (error) { return { success: false, message: error.message || 'The Tally setup could not be applied.' }; }
}

// One row in "PLAN Loan History" for a loan paid out from the portal.
function epfRecordPlanHistory_(memberId, planNumber, applicationId, date, amount, adminId, reference) {
  const sheet = epfFindSheet_(EPF_PLAN_HISTORY_SHEET_) || epfGetSpreadsheet_().insertSheet(EPF_PLAN_HISTORY_SHEET_);
  if (sheet.getLastRow() < 1) { sheet.getRange(1, 1, 1, EPF_PLAN_HISTORY_HEADERS_.length).setValues([EPF_PLAN_HISTORY_HEADERS_]).setFontWeight('bold'); sheet.setFrozenRows(1); }
  const member = epfGetMemberRecord_(memberId) || {};
  const key = memberId + '|' + applicationId + '|' + Number(amount || 0).toFixed(2) + '|' + (date instanceof Date ? date.getTime() : String(date));
  if (sheet.getLastRow() > 1 && sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().some(function (v) { return String(v[0]) === key; })) return;
  sheet.appendRow([key, memberId, String(epfReadCell_(member, 'Full Name') || ''), planNumber, applicationId, 'Loan paid out', date, amount, 'Portal disbursement', reference || '', '', 'Portal', new Date(), adminId || '']);
}
