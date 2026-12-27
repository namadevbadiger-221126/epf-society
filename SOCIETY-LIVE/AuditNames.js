/**
 * Audit of Accounted Records: the name of a loan payment, and many records in
 * one press (owner, 26-12-2026: "it has tobe shifted to regular emi but it is
 * not allowing to change nomenclature only", "I need to select multiple cases
 * at a time").
 *
 * - Name: a payment that stays on the loan is only called something else
 *   (part payment <-> regular EMI) with the EMI month it counts for. Amount,
 *   interest, principal, balances, Journal and bank line are not touched, so
 *   there is no test run, no reversal, no second approval and later payments do
 *   not matter. Who changed it is kept in the Audit Review Register, in
 *   "Verified EMI Allocation Audit" and in the remarks of the payment.
 * - Many: the ticked records of the list are confirmed, or named, together. A
 *   record that cannot be done is left as it is and named with the reason.
 * - Member named on a fee (owner, 26-12-2026: a processing fee is income of the
 *   Society and no member account changes, "but in the narration it should be
 *   mentioned"): only the member named with the entry is changed.
 *
 * Screen: AuditReviewUI.html. Dry run: epfDryRunAuditNames.
 */
const EPF_AN_BULK_ = 200;       // records confirmed in one call
const EPF_AN_NAMES_ = 10;       // payments named in one call; the screen sends the rest

// Verified loan rows of every payment, by payment ID and by receipt number.
function epfAnIndex_() {
  const out = Object.create(null), add = function (k, r) { if (k) (out[k] = out[k] || []).push(r); };
  epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.forEach(function (r) {
    if (epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'verified') return;
    const pi = (String(epfReadCell_(r, 'Remarks') || '').match(/Payment Intimation: ([A-Za-z0-9-]+)/) || [])[1];
    if (pi) add(epfAuditBase_(pi), r); else add(String(epfReadCell_(r, 'Receipt Number') || '').trim(), r);
  });
  return out;
}
function epfAnRow_(rec, index) {
  const found = [];
  [rec.key].concat(rec.journalIds, rec.sourceIds).forEach(function (k) {
    (index[k] || []).forEach(function (r) { if (found.indexOf(r) < 0 && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), rec.memberId)) found.push(r); });
  });
  return found.length === 1 ? found[0] : null;
}

// EMI months a loan row is counted for: { '2026-10': 10000 }.
function epfAnMonths_(tx, emi) {
  if (!epfVerifiedEmiDesignation_(tx, epfNormalize_(epfReadCell_(tx, 'Transaction Type')))) return {};
  return epfVerifiedEmiMonthAllocations_(tx, emi, Number(epfReadCell_(tx, 'Total Amount')) || 0, Number(epfReadCell_(tx, 'Penalty Amount')) || 0);
}
// What the payment is called now, in the words of the list.
function epfAnName_(tx, emi) {
  if (!tx) return '';
  const type = epfNormalize_(epfReadCell_(tx, 'Transaction Type'));
  const months = Object.keys(epfAnMonths_(tx, emi || function () { return 1; })).sort().map(epfMtMonthLabel_).join(', ');
  if (/foreclosure/.test(type)) return 'Loan closing payment';
  if (/advanceemi/.test(type)) return 'Advance EMI' + (months ? ' – ' + months : '');
  if (months || /emi/.test(type)) return 'Regular EMI' + (months ? ' – ' + months : '');
  return /partpayment/.test(type) ? 'Part payment' : '';
}

// The loan of a row, the EMI of each month and the months other payments cover.
function epfAnLoan_(tx) {
  const account = String(epfReadCell_(tx, 'Loan Account ID') || '').trim(), memberId = String(epfReadCell_(tx, 'Member ID') || '').trim();
  const mine = function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); };
  const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(mine);
  if (!loan) return null;
  const emi = epfLoanEmiOf_(loan), used = Object.create(null), id = String(epfReadCell_(tx, 'Transaction ID') || '');
  epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.filter(mine).forEach(function (r) {
    if (epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'verified' || String(epfReadCell_(r, 'Transaction ID') || '') === id) return;
    const a = epfAnMonths_(r, emi);
    Object.keys(a).forEach(function (k) { used[k] = (used[k] || 0) + a[k]; });
  });
  return { loan: loan, account: account, memberId: memberId, emi: emi, used: used };
}

// Why a payment has no name to change ('' when it has).
function epfAnBlock_(rec, tx, at) {
  if (!tx) return rec.heads.some(function (h) { return h.account === 'Loans Receivable'; }) ? 'This payment stands only in the Tally-style loan ledger, which keeps no EMI months.' : 'This is not a loan payment.';
  if (!at) return 'The loan of this payment was not found.';
  if (epfIsApartLoan_(at.loan) || epfSafeCall_(function () { return epfLoanIsBulk_(at.loan); }, false)) return 'This loan has no monthly EMI.';
  if (!/emi|partpayment/.test(epfNormalize_(epfReadCell_(tx, 'Transaction Type')))) return 'This is the payment that closed the loan, so it keeps its name.';
  return '';
}

// Months of the EMI: from the first month without an EMI, or the month chosen.
function epfAnPlan_(rec, tx, at, kind, month) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', r2 = epfCbRound_, num = function (f) { return Number(epfReadCell_(tx, f)) || 0; };
  const cash = r2(num('Total Amount') - num('Penalty Amount') - Math.max(0, num('Legacy Interest Paid')));
  const pay = Utilities.formatDate(rec.date, tz, 'yyyy-MM'), first = epfCbDate_(epfReadCell_(at.loan, 'First EMI Date')), base = epfLoanEmiScheduleBaseline_(at.loan);
  let lower = base ? epfMtNextMonth_(Utilities.formatDate(base, tz, 'yyyy-MM')) : '2026-10';
  if (first && Utilities.formatDate(first, tz, 'yyyy-MM') > lower) lower = Utilities.formatDate(first, tz, 'yyyy-MM');
  const full = function (k) { return (at.used[k] || 0) > 0.5 && (at.used[k] || 0) + 0.5 >= at.emi(k); };
  let start = month === 'NEXT' ? '' : String(month || '').trim(); // NEXT: one of several ticked
  if (start && !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) throw new Error('Choose the EMI month from the list.');
  if (!start) { start = lower; for (let i = 0; i < 240 && full(start); i++) start = epfMtNextMonth_(start); }
  const next = {};
  if (kind !== 'PART' && cash > 0.005) {
    let left = cash, k = start;
    for (let i = 0; i < 240 && left > 0.005; i++, k = epfMtNextMonth_(k)) {
      if (k !== start && full(k)) continue;
      const emi = Number(at.emi(k)) || 0, take = r2(emi > 0 ? Math.min(emi, left) : left);
      // Only whole EMIs count for a further month; the first month is the one it is named for.
      if (k !== start && left + 0.5 < emi) break;
      next[k] = take; left = r2(left - take);
    }
  }
  const months = Object.keys(next).sort();
  const type = !months.length ? 'Part Payment' : months.some(function (k) { return k > pay; }) ? 'Advance EMI Payment' : 'EMI Payment';
  return { next: next, months: months, type: type, start: start, lower: lower, pay: pay, category: { 'Part Payment': 'Part Payment of Loan', 'EMI Payment': 'Loan EMI', 'Advance EMI Payment': 'Advance EMI' }[type] };
}

// For the record's page: the present name and the months to choose from.
function epfAnChoices_(rec) {
  const tx = epfAnRow_(rec, epfAnIndex_()), at = tx ? epfAnLoan_(tx) : null, block = epfAnBlock_(rec, tx, at);
  if (block) return { can: false, why: block, now: epfAnName_(tx, at && at.emi) };
  const p = epfAnPlan_(rec, tx, at, 'EMI', ''), months = [];
  let k = p.lower < p.start ? p.lower : p.start;
  const last = p.start > p.pay ? p.start : p.pay;
  for (let i = 0, after = 0; i < 60 && after < 3; i++, k = epfMtNextMonth_(k)) { months.push({ id: k, label: epfMtMonthLabel_(k) + (at.used[k] > 0.5 ? ' (another payment also counts here)' : '') }); if (k > last) after++; }
  const now = Object.keys(epfAnMonths_(tx, at.emi)).sort();
  return { can: true, now: epfAnName_(tx, at.emi), isEmi: !!now.length, months: months, month: now[0] || p.start, emi: Number(at.emi(p.start)) || 0 };
}

function epfAnApply_(admin, rec, kind, month, many) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let r;
  try { r = epfAnWriteName_(admin, rec, kind, month, many); } finally { lock.releaseLock(); }
  if (!r.same) { epfAuditWrite_(admin, rec, r.audit); epfAlReopen_(admin, rec.key, false, 'The name of the payment was changed.'); }
  return r;
}
function epfAnWriteName_(admin, rec, kind, month, many) {
  const tx0 = epfAnRow_(rec, epfAnIndex_()), at = tx0 ? epfAnLoan_(tx0) : null, block = epfAnBlock_(rec, tx0, at);
  if (block) throw new Error(block);
  const p = epfAnPlan_(rec, tx0, at, kind, month), before = epfAnName_(tx0, at.emi), S = EPF_PORTAL_SHEETS;
  const old = epfAnMonths_(tx0, at.emi), sig = function (o) { return JSON.stringify(Object.keys(o).sort().map(function (k) { return [k, epfCbRound_(o[k])]; })); };
  if (many && kind === 'EMI' && Object.keys(old).length) return { same: true, text: before };
  if (String(epfReadCell_(tx0, 'Transaction Type') || '').trim() === p.type && sig(old) === sig(p.next)) return { same: true, text: before };
  const id = String(epfReadCell_(tx0, 'Transaction ID') || ''), oldType = String(epfReadCell_(tx0, 'Transaction Type') || ''), KEEP = ['Transaction Type', 'EMI Month', 'EMI Months', 'EMI Month Allocation Details'];
  const loans = epfEnsureColumns_(S.LOAN_TRANSACTIONS, KEEP.concat(['Remarks'])), tx = loans.records.find(function (r) { return String(epfReadCell_(r, 'Transaction ID') || '') === id; });
  const set = { 'Transaction Type': p.type, 'EMI Month': p.months[0] || '', 'EMI Months': p.months.length ? JSON.stringify(p.months) : '', 'EMI Month Allocation Details': JSON.stringify(p.next) };
  const after = epfAnName_(Object.assign({}, tx, set), at.emi), words = 'Name changed from ' + (before || oldType) + ' to ' + after + ' by ' + admin.userId + ' on ' + epfAuditFmt_(new Date()) + ' (no amount changed)';
  const was = KEEP.reduce(function (o, k) { o[k] = epfReadCell_(tx, k); return o; }, {});
  epfSetRecordFields_(loans, tx, Object.assign({ 'Remarks': String(epfReadCell_(tx, 'Remarks') || '') + ' | ' + words }, set));
  const ledger = epfReadTable_(S.LOAN_ACCOUNT_LEDGER, false);
  (ledger.records || []).filter(function (r) { return String(epfReadCell_(r, 'Ledger Entry ID') || '').trim() === id; }).forEach(function (r) {
    const text = String(epfReadCell_(r, 'Remarks') || '');
    epfSetRecordFields_(ledger, r, { 'Remarks': (oldType && text.indexOf(oldType + ' |') === 0 ? p.type + text.slice(oldType.length) : text) + ' | ' + words });
  });
  // The purpose shown with the payment and on its receipts follows the name.
  if (rec.sourceType === 'PAYMENT_INTIMATION') {
    const isIt = function (r) { return epfAuditBase_(String(epfReadCell_(r, 'Intimation ID') || '').trim()) === rec.key && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), rec.memberId); };
    [S.PAYMENT_ALLOCATIONS, S.PAYMENT_INTIMATIONS].forEach(function (sheet) {
      const t = epfReadTable_(sheet, false);
      (t.records || []).filter(isIt).forEach(function (r) {
        const c = String(epfReadCell_(r, 'Payment Category') || '').trim();
        if (!c || !epfIsLoanRepaymentPaymentType_(c)) return;
        epfSetRecordFields_(t, r, { 'Payment Category': p.category });
      });
    });
    const receipts = epfReadTable_(S.RECEIPTS, false), purpose = /^(Loan EMI|Advance EMI|Part Payment of Loan)(?= –)/;
    (receipts.records || []).filter(function (r) { return new RegExp('Intimation ID: ' + rec.key + '(?![A-Za-z0-9-])').test(String(epfReadCell_(r, 'Remarks') || '')) && purpose.test(String(epfReadCell_(r, 'Particulars') || '')); }).forEach(function (r) {
      epfSetRecordFields_(receipts, r, { 'Particulars': String(epfReadCell_(r, 'Particulars')).replace(purpose, p.category) });
    });
  }
  epfMtEmiAudit_({ 'Administrator': admin.userId, 'Member ID': at.memberId, 'Loan Account ID': at.account, 'Transaction ID': id, 'Previous Allocation': JSON.stringify(was),
    'New Allocation': JSON.stringify({ type: p.type, months: p.next }), 'Reason': 'NAME ONLY (Audit of Accounted Records) · ' + words, 'Status': 'APPLIED' });
  return { text: after, before: before, audit: { 'Decision': 'RENAMED', 'Remark': words, 'New Allocation': after, 'Related Record': id } };
}

// "2 done. 1 left as it is: …" (with the member and the reason).
function epfAnSummary_(done, left, what) {
  return done.length + ' ' + what + '.' + (left.length ? ' ' + left.length + ' left as they are: ' + left.map(function (x) { return x.name + ': ' + x.message; }).join(' · ') : '');
}

// kind: EMI (month optional) or PART. One record or many; earliest payment first,
// so that a run of payments takes the months in order.
function epfAdminAuditRename(token, keys, kind, month) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const list = [].concat(keys || []).map(String).filter(Boolean);
    if (!list.length) throw new Error('Tick at least one record.');
    if (list.length > EPF_AN_NAMES_) throw new Error('At most ' + EPF_AN_NAMES_ + ' payments in one call.');
    const k = String(kind || '').toUpperCase() === 'PART' ? 'PART' : 'EMI';
    const done = [], left = [], one = list.length === 1;
    if (!epfFindSheet_(EPF_AUDIT_SHEET_)) epfAuditTable_();
    const byKey = epfAuditRecords_(admin).reduce(function (o, r) { o[r.key] = r; return o; }, Object.create(null));
    const recs = list.map(function (x) { return byKey[x] || { key: x, missing: true, date: new Date(0) }; }).sort(function (a, b) { return a.date - b.date; });
    recs.forEach(function (rec) {
      try {
        if (rec.missing) throw new Error('no longer in the books; load the list again.');
        const r = epfAnApply_(admin, rec, k, one ? month : '', !one || month === 'NEXT');
        done.push({ key: rec.key, name: r.text, before: r.before || r.text, same: !!r.same });
      } catch (error) { left.push({ key: rec.key, name: rec.key, message: error.message || String(error) }); }
    });
    if (one && month !== 'NEXT' && left.length) throw new Error(left[0].message);
    const side = one && done.length ? { compare: [{ what: 'Name of the loan payment', now: done[0].before, after: done[0].name, same: !!done[0].same }, { what: 'Amount received', now: epfAuditMoney_(recs[0].amount), after: epfAuditMoney_(recs[0].amount), same: true }] } : {};
    return Object.assign(side, { success: true, done: done, left: left, message: one && done.length ? (done[0].same ? 'It is already called ' + done[0].name + '. Nothing was changed.' : 'Done: now ' + done[0].name + '. No amount or balance changed.') : epfAnSummary_(done, left, 'named') });
  }); } catch (error) { return { success: false, message: error.message || 'The name could not be changed.' }; }
}

// "Verified – correct" for every ticked record, written in one go.
function epfAdminAuditVerifyMany(token, keys, remarkValue) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const want = Object.create(null);
    [].concat(keys || []).map(String).filter(Boolean).slice(0, EPF_AN_BULK_).forEach(function (k) { want[k] = true; });
    const total = Object.keys(want).length;
    if (!total) throw new Error('Tick at least one record.');
    const remark = epfLimit_(String(remarkValue || '').trim() || 'Confirmed as correct from the list, together with the other ticked records.', 1000, 'Remark');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const table = epfAuditTable_(), history = epfAuditHistory_(), requests = epfAuditRequests_(), names = Object.create(null), now = new Date(), done = [], left = [], rows = [];
      epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) { names[String(epfReadCell_(m, 'Member ID') || '').trim().toUpperCase()] = String(epfReadCell_(m, 'Full Name') || '').trim(); });
      epfAuditRecords_(admin).forEach(function (rec) {
        if (!want[rec.key]) return;
        delete want[rec.key];
        const name = names[String(rec.memberId || '').toUpperCase()] || rec.key, status = epfAuditStatusOf_(rec.key, history, requests).code;
        const own = admin.role === 'AUDITOR' ? '' : epfLvOwnWork_(admin, epfAuditAcceptedBy_(rec));
        if (own) { left.push({ key: rec.key, name: name, message: own }); return; }
        if (status === 'WAITING') { left.push({ key: rec.key, name: name, message: 'a correction of it waits for approval.' }); return; }
        if (status !== 'VERIFIED' && status !== 'FINAL') {
          const v = { 'Audit ID': epfNewId_('AUD'), 'Audited At': now, 'Auditor': admin.userId, 'Record Key': rec.key, 'Record Date': rec.date, 'Member ID': rec.memberId || '', 'Member Name': names[String(rec.memberId || '').toUpperCase()] || '',
            'Amount': rec.amount, 'Recorded As': rec.recordedAs, 'Journal IDs': rec.journalIds.join(', '), 'Bank Line': (rec.bankLines || []).map(function (b) { return b.id; }).join(', '),
            'Decision': 'VERIFIED', 'Checks': 'Confirmed from the list (' + total + ' ticked together)', 'Remark': remark };
          rows.push(table.headers.map(function (h) { const k = Object.keys(v).find(function (x) { return epfNormalize_(x) === epfNormalize_(h); }); return k ? v[k] : ''; }));
        }
        done.push({ key: rec.key });
      });
      Object.keys(want).forEach(function (k) { left.push({ key: k, name: k, message: 'no longer in the books; load the list again.' }); });
      if (rows.length) table.sheet.getRange(table.sheet.getLastRow() + 1, 1, rows.length, table.headers.length).setValues(rows);
      epfCacheDirty_();
      return { success: true, done: done, left: left, message: epfAnSummary_(done, left, 'confirmed as correct') };
    } finally { lock.releaseLock(); }
  }); } catch (error) { return { success: false, message: error.message || 'The ticked records could not be confirmed.' }; }
}

/* ---------- the member named on a fee ---------- */

const EPF_AN_FEES_ = ['Loan Processing Fee Income', 'Membership Fee Income', 'Share Fee Income', 'Other Incomes'];

// Only income of the Society in the record: no member account depends on it.
function epfAnFeeOnly_(rec) {
  const heads = rec.heads.filter(function (h) { return Math.abs(h.amount) > 0.005; });
  return rec.sourceType !== 'NEW_MEMBERSHIP_PAYMENT' && !!heads.length && heads.every(function (h) { return EPF_AN_FEES_.indexOf(h.account) >= 0; }) &&
    !rec.journalIds.some(function (id) { return epfHmStandings_()(id); }); // its head was corrected: moved with the money (MemberMove.js)
}

// The members to choose from, on the record's page.
function epfAnMembers_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.map(function (m) { return { id: String(epfReadCell_(m, 'Member ID') || '').trim(), name: String(epfReadCell_(m, 'Full Name') || '').trim() }; }).filter(function (m) { return m.id; });
}

function epfAnFindMember_(typed) {
  const want = String(typed || '').trim();
  if (!want) throw new Error('Choose the member this fee is for.');
  const same = epfAlFind_(want); // Member ID, name or mobile number
  if (!same.length) throw new Error('No member was found for “' + want + '”. Choose the name from the list.');
  if (same.length > 1) throw new Error('“' + want + '” is the name of more than one member. Choose the Member ID from the list.');
  return same[0];
}

// A processing fee also stands on a loan application: it is due again there, and paid on the one of the
// right member that waits for exactly this fee. An application that went on is not changed, only named.
function epfAnFeeApplications_(admin, rec, to, oldName) {
  const S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, fee = r2(rec.heads.reduce(function (t, h) { return t + (h.account === 'Loan Processing Fee Income' ? h.amount : 0); }, 0));
  if (!(fee > 0)) return '';
  const base = rec.sourceType === 'PAYMENT_INTIMATION' ? rec.key : '', said = [];
  const alloc = base ? epfReadTable_(S.PAYMENT_ALLOCATIONS, false).records.filter(function (r) { return epfAuditBase_(String(epfReadCell_(r, 'Intimation ID') || '').trim()) === base; }) : [];
  const id = rec.entries.map(function (e) { return e.loanApplicationId; }).concat(alloc.map(function (r) { return String(epfReadCell_(r, 'Loan Application ID') || '').trim(); })).filter(Boolean)[0] || '';
  const old = epfHmApplication_(id);
  if (old && !epfMemberIdMatches_(epfReadCell_(old, 'Member ID'), to.id)) {
    if (epfHmFeeOpen_(old) || epfNormalize_(epfReadCell_(old, 'Application Status')) === 'processingfeereceived') {
      const t = epfEnsureColumns_(S.LOAN_APPLICATIONS, ['Application Status', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Receipt Number', 'Processing Fee Received Date', 'Processing Fee Verified By']), row = t.records.find(function (r) { return String(epfReadCell_(r, 'Application ID') || '').trim() === id; });
      epfSetRecordFields_(t, row, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Processing Fee Due': r2((Number(epfReadCell_(row, 'Processing Fee Due')) || 0) + fee), 'Processing Fee Status': 'PENDING', 'Processing Fee Receipt Number': '', 'Processing Fee Received Date': '', 'Processing Fee Verified By': '' });
      said.push('The processing fee of loan application ' + id + (oldName ? ' of ' + oldName : '') + ' is due again.');
    } else said.push('Loan application ' + id + (oldName ? ' of ' + oldName : '') + ' already went on with this fee and is not changed; look whether its own fee was paid.');
  }
  const mine = epfHmFeeApplications_(to.id).find(function (r) { return Math.abs((Number(epfReadCell_(r, 'Processing Fee Due')) || 0) - fee) < 0.01; });
  let now = '';
  if (mine) {
    now = String(epfReadCell_(mine, 'Application ID')).trim();
    epfMarkProcessingFeeReceived_(now, rec.key, admin.userId, fee);
    said.push('It is now the processing fee of loan application ' + now + ' of ' + to.name + '.');
  }
  if (id !== now) {
    alloc.forEach(function (r) { epfSetRecordFields_(epfReadTable_(S.PAYMENT_ALLOCATIONS, false), r, { 'Loan Application ID': now }); });
    const j = epfEnsureColumns_(S.JOURNAL, ['Loan Application ID']);
    j.records.filter(function (r) { return rec.journalIds.indexOf(String(epfReadCell_(r, 'Journal Entry ID') || '').trim()) >= 0; }).forEach(function (r) { epfSetRecordFields_(j, r, { 'Loan Application ID': now }); });
  }
  return said.length ? ' ' + said.join(' ') : '';
}

function epfAdminAuditFeeMember(token, key, typed) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const rec = epfAuditFindRecord_(admin, key), to = epfAnFindMember_(typed), S = EPF_PORTAL_SHEETS;
    if (!epfAnFeeOnly_(rec)) throw new Error('This record is not only a fee, so it stands in the member’s own account. Use “Another member…”, which moves it.');
    if (rec.memberId && epfMemberIdMatches_(rec.memberId, to.id)) return { success: true, message: 'This fee is already in the name of ' + to.name + ' (' + to.id + '). Nothing was changed.' };
    const old = rec.memberId ? epfGetMemberRecord_(rec.memberId) : null, oldName = String(old && epfReadCell_(old, 'Full Name') || '').trim();
    const from = rec.memberId ? (oldName ? oldName + ' (' + rec.memberId + ')' : rec.memberId) : 'no member', now = to.name + ' (' + to.id + ')';
    const words = 'Member named on this fee changed from ' + from + ' to ' + now + ' by ' + admin.userId + ' on ' + epfAuditFmt_(new Date()) + ' (no amount changed)';
    const swap = function (text, a, b) { return a ? text.split(a).join(b) : text; };
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    let apps = '';
    try {
      // Narration: the old name goes, the right one stands at the end. What the bank wrote (bank and cash lines) stays as it is.
      const journal = epfEnsureColumns_(S.JOURNAL, ['Member ID', 'Description']);
      journal.records.filter(function (r) { return rec.journalIds.indexOf(String(epfReadCell_(r, 'Journal Entry ID') || '').trim()) >= 0; }).forEach(function (r) {
        let text = swap(String(epfReadCell_(r, 'Description') || ''), rec.memberId, to.id);
        if (!/^(PNB|KCC)$/.test(epfCbAccountFor_(epfReadCell_(r, 'Account Name')))) text = swap(text, oldName, to.name);
        text = text.replace(/ · Fee of [^·]*\(C[A-Z]+[-0-9]+\)$/, '') + ' · Fee of ' + now;
        epfSetRecordFields_(journal, r, { 'Member ID': to.id, 'Description': text });
      });
      const base = rec.sourceType === 'PAYMENT_INTIMATION' ? rec.key : '';
      const change = function (sheet, isIt) {
        const t = epfReadTable_(sheet, false), has = function (h) { return t.headers.some(function (x) { return epfNormalize_(x) === epfNormalize_(h); }); };
        (t.records || []).filter(isIt).forEach(function (r) {
          const set = { 'Member ID': to.id };
          ['Member Name', 'Full Name'].forEach(function (h) { if (has(h)) set[h] = to.name; });
          if (has('Particulars')) set['Particulars'] = swap(swap(String(epfReadCell_(r, 'Particulars') || ''), rec.memberId, to.id), oldName, to.name);
          if (has('Remarks')) set['Remarks'] = String(epfReadCell_(r, 'Remarks') || '') + ' | ' + words;
          epfSetRecordFields_(t, r, set);
        });
      };
      const mine = function (r) { return !rec.memberId || epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), rec.memberId); };
      const receiptOf = base ? new RegExp('Intimation ID: ' + base + '(?![A-Za-z0-9-])') : null;
      change(S.RECEIPTS, function (r) { return mine(r) && (receiptOf ? receiptOf.test(String(epfReadCell_(r, 'Remarks') || '')) : String(epfReadCell_(r, 'Receipt Number') || '').trim() === rec.sourceId); });
      if (base) [S.PAYMENT_INTIMATIONS, S.PAYMENT_ALLOCATIONS].forEach(function (sheet) { change(sheet, function (r) { return mine(r) && epfAuditBase_(String(epfReadCell_(r, 'Intimation ID') || '').trim()) === base; }); });
      // The bank line names the member too, when it belongs to this record alone.
      const queue = (rec.bankLines || []).length ? epfFinanceBankQueueTables_(admin.userId, false) : null;
      (rec.bankLines || []).forEach(function (b) {
        const row = queue.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === b.id; });
        if (!row) return;
        const set = { 'Notes': (b.notes ? b.notes + ' | ' : '') + words };
        if (b.amount - rec.amount < 0.01) set['Member ID'] = to.id;
        epfFinanceSetBankReconciliationRecord_(queue, row, set);
      });
      apps = epfAnFeeApplications_(admin, rec, to, oldName);
    } finally { lock.releaseLock(); }
    epfCacheDirty_();
    epfAuditWrite_(admin, Object.assign({}, rec, { memberId: to.id }), { 'Decision': 'MEMBER_NAMED', 'Remark': words, 'New Allocation': rec.recordedAs + ' – ' + now });
    epfAlReopen_(admin, rec.key, false, 'The member named on it was changed.');
    return { success: true, compare: [{ what: 'Member', now: from, after: now }, { what: 'Recorded as', now: rec.recordedAs, after: rec.recordedAs, same: true }, { what: 'Amount received', now: epfAuditMoney_(rec.amount), after: epfAuditMoney_(rec.amount), same: true }], message: 'Done: this fee of ' + epfAuditMoney_(rec.amount) + ' is now in the name of ' + now + ', before ' + from + '. No amount and no member account changed.' + apps };
  }); } catch (error) { return { success: false, message: error.message || 'The member could not be changed.' }; }
}
