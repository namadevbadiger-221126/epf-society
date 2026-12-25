/*
 * Historical loan revisions whose dates may be one day early (look only).
 *
 * Until 25-12-2026 "Revise historical loan record" filled its three dates one
 * day early each time it was opened, so saving a revision could store the loan
 * date, the balance date and the interest date a day before the real one. The
 * case does not keep the earlier values or how often it was revised. So each
 * saved date is compared with what the records say: the loan row as it was when
 * the case was made (Source Balance Key), the Tally vouchers, PLAN Loan History,
 * the Members sheet and the Tally closing date.
 *
 * Nothing is written here. A date is corrected only after the owner approves.
 */
const EPF_LDC_MAX_DAYS_ = 5;   // each opening and saving took one more day off

function epfAdminLegacyRevisionDates(token) {
  try {
    epfRequireAdmin_(token);
    return epfClientSafe_(Object.assign({ success: true }, epfLdcList_()));
  } catch (error) { return { success: false, message: error.message || 'The revised loan dates could not be checked.' }; }
}

function epfLdcDay_(value) { return value ? epfParseLoanDate_(value) : null; }
function epfLdcSame_(a, b) { return !!a && !!b && a.getTime() === b.getTime(); }

// Loan payments and interest entries of each member in Tally, read once.
function epfLdcTally_() {
  const out = {}, notes = [];
  const of = function (id) { const k = epfMemberIdKey_(id) || String(id || '').trim().toUpperCase(); return out[k] || (out[k] = { paid: [], interest: null }); };
  const read = function (sheet) {
    epfTallyBridgeRowsOptional_(sheet).records.forEach(function (row) {
      const id = String(row['Member ID'] || '').trim(), date = epfTallyHistoryDate_(row['Date']), type = String(row['Voucher Type'] || '');
      if (!id || !date || date > EPF_TALLY_SETUP_CLOSING_ || !epfTallySetupLoanGroup_(row) || !epfTallySetupIsDr_(row)) return;
      const m = of(id), day = epfLdcDay_(date);
      if (epfIsPayAdvanceVoucher_(type)) m.paid.push(day);
      else if (/interest/i.test(type) && (!m.interest || day > m.interest)) m.interest = day;
    });
  };
  try { read('Portal Voucher Import'); read('Portal Historical Loan Archive'); }
  catch (error) { notes.push('The Tally entries could not be read (' + error.message + '), so the dates were compared with the portal records only.'); }
  if (epfFindSheet_(EPF_PLAN_HISTORY_SHEET_)) epfReadTable_(EPF_PLAN_HISTORY_SHEET_, false).records.forEach(function (r) {
    const day = epfLdcDay_(epfReadCell_(r, 'Date') || epfReadCell_(r, 'Disbursement Date'));
    if (day) of(epfReadCell_(r, 'Member ID')).paid.push(day);
  });
  return { of: of, notes: notes };
}

// A saved date is early when the records do not know it, but know a day 1 to 5 days later.
function epfLdcCompare_(label, saved, refs) {
  const known = refs.filter(function (r) { return r.date; });
  const row = { label: label, saved: saved, compared: !!saved && known.length > 0 };
  if (!row.compared || known.some(function (r) { return epfLdcSame_(r.date, saved); })) return row;
  for (let days = 1; days <= EPF_LDC_MAX_DAYS_; days++) {
    const day = new Date(saved.getFullYear(), saved.getMonth(), saved.getDate() + days);
    const hit = known.find(function (r) { return epfLdcSame_(r.date, day); });
    if (hit) return Object.assign(row, { early: days, record: day, source: hit.source });
  }
  return row;
}

function epfLdcList_() {
  const out = { rows: [], agree: [], notCompared: [], checked: 0, notes: [] };
  if (!epfFindSheet_(EPF_LEGACY_LOAN_CASES_)) return out;
  // Only a case made from a row of the Loans sheet could be revised.
  const cases = epfReadTable_(EPF_LEGACY_LOAN_CASES_, false).records.filter(function (c) {
    return String(epfReadCell_(c, 'Case ID') || '').trim() && String(epfReadCell_(c, 'Source Type') || 'LOAN_ROW').trim().toUpperCase() === 'LOAN_ROW' &&
      ['REJECTED', 'CANCELLED'].indexOf(epfLegacyLoanCaseStatusKey_(epfReadCell_(c, 'Case Status'))) < 0;
  });
  if (!cases.length) return out;
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records, tally = epfLdcTally_();
  out.notes = tally.notes;
  cases.forEach(function (c) {
    const read = function (name) { return epfReadCell_(c, name); };
    const id = String(read('Case ID')).trim(), memberId = String(read('Member ID') || '').trim(), status = epfLegacyLoanCaseStatusKey_(read('Case Status'));
    const accepted = status === 'ACCEPTED';
    // After acceptance the loan itself holds the dates, and may have been corrected there.
    const loan = accepted ? loans.find(function (r) { return String(epfReadCell_(r, 'Legacy Loan Confirmation Case ID') || '').trim() === id; }) : null;
    let start = [];
    try { start = JSON.parse(String(read('Source Balance Key') || '[]')); } catch (ignore) {}
    const opening = loan ? epfLdcDay_(epfReadCell_(loan, 'Opening Balance Date')) : null;
    const balance = opening ? new Date(opening.getFullYear(), opening.getMonth(), opening.getDate() - 1) : epfLdcDay_(read('Outstanding As Of Date'));
    const interest = epfLdcDay_(loan && epfReadCell_(loan, 'Legacy Interest Through Date') || read('Legacy Interest Through Date'));
    const paid = epfLdcDay_(loan && epfReadCell_(loan, 'First Disbursement Date') || read('Loan Availed Date'));
    const books = tally.of(memberId), first = 'loan record when the case was made';
    const closing = { date: epfLdcDay_(EPF_TALLY_SETUP_CLOSING_), source: 'Tally closing date' };
    const dates = [
      epfLdcCompare_('Loan date', paid, [{ date: epfLdcDay_(start[6]), source: first }].concat(books.paid.map(function (d) { return { date: d, source: 'loan paid in Tally' }; }))),
      epfLdcCompare_('Balance date', balance, [{ date: epfLdcDay_(start[5]), source: first }, closing]),
      epfLdcCompare_('Interest calculated up to', interest, [{ date: books.interest, source: 'last interest entry in Tally' }, closing])
    ];
    const revised = /^Revised by Society administrator/i.test(String(read('Review Remarks') || ''));
    const row = {
      caseId: id, memberId: memberId, memberName: String(read('Member Name') || ''), revised: revised, accepted: accepted, inLoan: !!loan, status: status,
      loanAccountId: String(loan && epfReadCell_(loan, 'Loan Account ID') || read('Proposed Loan Account ID') || ''), dates: dates,
      dayInterest: Math.round((Number(read('Outstanding Principal')) || 0) * (Number(read('Annual Interest Rate')) || 0) / 365) / 100
    };
    out.checked++;
    if (dates.some(function (d) { return d.early; })) out.rows.push(row);
    else if (revised) (dates.every(function (d) { return d.compared; }) ? out.agree : out.notCompared).push(row);
  });
  // A case marked as revised first, then the ones with more early dates.
  const weight = function (r) { return (r.revised ? 10 : 0) + r.dates.filter(function (d) { return d.early; }).length; };
  out.rows.sort(function (a, b) { return weight(b) - weight(a) || a.memberName.localeCompare(b.memberName); });
  return out;
}
