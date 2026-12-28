/*
 * Smart Loan (ಸ್ಮಾರ್ಟ್ ಸಾಲ): applying for a loan by choosing, not typing (owner, 24-12-2026).
 *
 * A separate option. "Apply for New Loan" and its applications are untouched:
 * every rule here acts only on an application whose 'Applied Through' is EASY_LOAN.
 *
 * Until the member submits, everything is kept in the sheet "Loan Application
 * Drafts" and no administrator sees it. The number of the draft becomes the
 * application number. The processing fee is paid with the application and stays
 * money kept for the member ("Member Payment Credits - Loan Processing Fee")
 * until the sanction, when the existing routine takes it as fee income.
 */

const EPF_EZ_VIA_ = 'EASY_LOAN';
const EPF_EZ_DRAFTS_ = 'Loan Application Drafts';
const EPF_EZ_TYPES_ = { REGULAR: 'Salaried Secured Loan', DEPOSIT: 'Loan Against Deposit', FESTIVAL: 'Festival Advance' };
const EPF_EZ_FESTIVAL_ = { principal: 23456, repay: 24000, from: 45, to: 48 };
const EPF_EZ_DEPOSIT_PART_ = 0.9;
const EPF_EZ_DEPOSIT_MONTHS_ = 3; // owner, 24-12-2026: one payment within three months, else adjusted with the deposit
const EPF_EZ_RATE_ = 8;
const EPF_EZ_FEE_HEAD_ = 'Loan Processing Fee';
const EPF_EZ_DRAFT_COLUMNS_ = ['Application ID', 'Member ID', 'Status', 'Details JSON', 'Consent Summary', 'Created At', 'Updated At', 'Submitted At',
  'Refund Status', 'Refund Choice', 'Refund Amount', 'Refund Chosen At', 'Refund Note', 'Refund Journal', 'Refund Given By', 'Refund Given At'];
const EPF_EZ_PURPOSES_ = ['Education purpose', 'Medical emergency', 'Marriage related expenses', 'Repayment of Bank Loan', 'Housing needs – Plot purchase', 'Housing needs – Flat purchase', 'Others'];
const EPF_EZ_CASE_STATES_ = ['Preliminary inquiry', 'Charge sheet issued', 'Inquiry in progress', 'Order awaited', 'Appeal pending', 'Court case pending'];
const EPF_EZ_BANKS_ = ['State Bank of India', 'Canara Bank', 'Punjab National Bank', 'Union Bank of India', 'Karnataka Bank', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Co-operative bank / society', 'Other bank or finance company'];
const EPF_EZ_BANK_PURPOSES_ = ['Housing loan', 'Vehicle loan', 'Personal loan', 'Education loan', 'Gold loan', 'Other loan'];
const EPF_EZ_BANK_EMI_ = ['Up to ₹5,000 a month', '₹5,001 to ₹10,000 a month', '₹10,001 to ₹20,000 a month', '₹20,001 to ₹30,000 a month', 'More than ₹30,000 a month'];
const EPF_EZ_REASONS_ = {
  special: ['Medical treatment in the family', 'Marriage in the family', 'House purchase or construction', 'Higher education of children', 'Closing loans with higher interest', 'Other'],
  relax: ['Medical treatment in the family', 'Marriage in the family', 'Higher education of children', 'Urgent family need', 'Other']
};
const EPF_EZ_RELAX_ = { EPFO_TENURE: 'Two years of government service', SOCIETY_TENURE: 'One year of Society membership', REGULAR_ACCOUNT_LIMIT: 'Not more than three running loans', RETIREMENT_LIMIT: 'Limit for members near retirement' };

// The fee of a draft is offered by the payment screens only while Smart Loan itself pays it.
let EPF_EZ_PAYING_ = null;

/* ---------------- small helpers ---------------- */

function epfEzIs_(application) { return String(application && epfReadCell_(application, 'Applied Through') || '').trim().toUpperCase() === EPF_EZ_VIA_; }
function epfIsDepositLoan_(loan) { return epfNormalize_(epfReadCell_(loan, 'Loan Type')) === epfNormalize_(EPF_EZ_TYPES_.DEPOSIT); }
// Kept apart from the member's one PLAN loan: the festival loan and the loan against deposit.
function epfIsApartLoan_(loan) { return epfIsFestivalLoan_(loan) || epfIsDepositLoan_(loan); }
function epfEzRound_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function epfEzStamp_(value, format) { const d = value instanceof Date ? value : new Date(value); return isNaN(d.getTime()) ? '' : Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', format || 'dd-MM-yyyy'); }
function epfEzOne_(value, list, what) { const v = String(value == null ? '' : value).trim(); if (v && list.indexOf(v) < 0) throw new Error('Choose ' + what + ' from the list.'); return v; }
function epfEzText_(value, max, what) { return epfLimit_(String(value == null ? '' : value).replace(/\s+/g, ' ').trim(), max, what); }
function epfEzKind_(loanType) { return Object.keys(EPF_EZ_TYPES_).find(function (k) { return epfNormalize_(EPF_EZ_TYPES_[k]) === epfNormalize_(loanType); }) || 'REGULAR'; }
// From "2026-11" to today, or to another month, in whole months.
function epfEzMonths_(from, to) {
  const a = String(from || '').match(/^(\d{4})-(\d{2})$/), b = String(to || '').match(/^(\d{4})-(\d{2})$/);
  return a && b ? Math.max(0, (Number(b[1]) - Number(a[1])) * 12 + Number(b[2]) - Number(a[2])) : 0;
}

function epfEzTable_() {
  if (!epfFindSheet_(EPF_EZ_DRAFTS_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_EZ_DRAFTS_);
    sheet.getRange(1, 1, 1, EPF_EZ_DRAFT_COLUMNS_.length).setValues([EPF_EZ_DRAFT_COLUMNS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_EZ_DRAFTS_, EPF_EZ_DRAFT_COLUMNS_);
}
// Reading never creates the sheet.
function epfEzRows_() { return epfFindSheet_(EPF_EZ_DRAFTS_) ? epfReadTable_(EPF_EZ_DRAFTS_, false).records : []; }
function epfEzRow_(applicationId) { return epfEzRows_().find(function (r) { return String(epfReadCell_(r, 'Application ID')).trim() === String(applicationId || '').trim(); }) || null; }
function epfEzStatus_(row) { return String(epfReadCell_(row, 'Status') || '').trim().toUpperCase(); }
function epfEzDetails_(row) { try { return JSON.parse(String(epfReadCell_(row, 'Details JSON') || '{}')) || {}; } catch (error) { return {}; } }
function epfEzOpenDraft_(memberId) {
  return epfEzRows_().slice().reverse().find(function (r) { return epfEzStatus_(r) === 'OPEN' && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); }) || null;
}
function epfEzApplication_(applicationId) {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.find(function (r) { return String(epfReadCell_(r, 'Application ID')).trim() === String(applicationId || '').trim(); }) || null;
}
function epfEzWrite_(applicationId, changes) {
  const table = epfEzTable_();
  const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!row) throw new Error('This application could not be found. Open Smart Loan again.');
  epfSetRecordFields_(table, row, Object.assign({ 'Updated At': new Date() }, changes));
}

/* ---------------- salary slip ---------------- */

// The office's monthly salary slip (PDF from the HR portal). The words of a PDF do
// not always come in reading order, so every value is found by its own mark, and
// gross = net + deductions decides which amounts are which.
function epfEzParseSlip_(text) {
  const all = String(text || '').replace(/\u00a0/g, ' '), flat = all.replace(/\s+/g, ' ');
  const out = { month: '', employeeId: '', name: '', designation: '', level: '', cell: '', basic: 0, gross: 0, deduction: 0, net: 0 };
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const m = flat.match(/salary\s*slip\s*for\s*(?:the\s*month\s*of\s*)?([a-z]{3,9})\.?\s*[,\-\/]?\s*(20\d{2})/i);
  if (m) { const i = months.findIndex(function (x) { return x.slice(0, 3) === m[1].slice(0, 3).toLowerCase(); }); if (i >= 0) out.month = m[2] + '-' + ('0' + (i + 1)).slice(-2); }
  const id = flat.toUpperCase().match(/\b([A-Z]{2}\d{15})\b/);
  if (id) out.employeeId = id[1];
  const name = flat.match(/\bNAME\s*:\s*([A-Z][A-Z .']{2,60}?)\s*\[/i);
  if (name) out.name = name[1].trim();
  const post = all.match(/DESIGNATION\s*:\s*([^\n]{1,60})/i);
  if (post) out.designation = post[1].split(/\s{2,}|\bPRAN\b|\bPAN\b|\bSPF\b/i)[0].replace(/[^A-Za-z0-9 .()\/&-]/g, ' ').replace(/\s+/g, ' ').trim();
  const level = flat.match(/Level\s*:?\s*(\d{1,2}A?)\s*[~\-\/]\s*(\d{1,2})\b/i);
  if (level && epfSeventhCpcMatrixPay_(level[1], level[2])) { out.level = level[1].toUpperCase(); out.cell = Number(level[2]); out.basic = epfSeventhCpcMatrixPay_(out.level, out.cell); }
  const amounts = [];
  (flat.match(/\d[\d,]*\.\d{2}\b/g) || []).forEach(function (x) { const v = Number(x.replace(/,/g, '')); if (v > 0 && amounts.indexOf(v) < 0) amounts.push(v); });
  const after = function (label) { const x = flat.match(new RegExp(label + '\\s*:?\\s*(?:Rs\\.?|₹)?\\s*(\\d[\\d,]*\\.\\d{2})', 'i')); return x ? Number(x[1].replace(/,/g, '')) : 0; };
  const gross = after('(?:TOTAL\\s*PAYMENT|GROSS\\s*(?:SALARY|PAY|PAYMENT)?)'), cut = after('TOTAL\\s*DEDUCTIONS?'), net = after('NET\\s*(?:SALARY|PAY|PAYMENT)');
  const fits = function (g, d, n) { return g > 0 && n > 0 && Math.abs(g - d - n) < 0.01; };
  if (fits(gross, cut, net)) { out.gross = gross; out.deduction = cut; out.net = net; }
  else {
    // Largest amount that is the sum of two others; a labelled net salary is preferred.
    const big = amounts.slice().sort(function (a, b) { return b - a; });
    let best = null;
    big.forEach(function (g) {
      amounts.forEach(function (n) {
        const d = epfEzRound_(g - n);
        if (n < d || !(d > 0) || amounts.indexOf(d) < 0 || g < (out.basic || 0)) return;
        const score = (n === net ? 2 : 0) + (g === gross ? 1 : 0) + (d === cut ? 1 : 0);
        if (!best || score > best.score) best = { gross: g, deduction: d, net: n, score: score };
      });
    });
    if (best) { out.gross = best.gross; out.deduction = best.deduction; out.net = best.net; }
    else { out.gross = gross; out.deduction = cut; out.net = net; }
  }
  return out;
}

/* ---------------- who may take what ---------------- */

function epfEzDeposit_(memberId) {
  const fd = epfSafeCall_(function () { return epfMemberPortfolio_(memberId, '', '', true).fd; }, null);
  const balance = Math.max(0, epfEzRound_(fd && fd.closing));
  const running = epfEzRound_((epfSafeCall_(function () { return epfGetMemberLoans_(memberId); }, []) || []).filter(epfIsDepositLoan_).reduce(function (sum, r) { return sum + epfLoanOutstandingAmount_(r); }, 0));
  return { balance: balance, running: running, limit: Math.max(0, Math.floor(balance * EPF_EZ_DEPOSIT_PART_ - running)) };
}

// The rules of this option, laid over the portal's own eligibility figures.
// x = { kind, prior: { months, words }, confirmed }.
function epfEzApplyRules_(e, x) {
  const reasons = (e.ineligibilityReasons || []).slice();
  if (x.kind === 'DEPOSIT') {
    // Secured by the member's own deposit: no share, salary or service limit.
    const d = epfEzDeposit_(e.memberId), why = [];
    if (!(d.balance > 0)) why.push('No fixed deposit balance is recorded for this member.');
    else if (!(d.limit > 0)) why.push('The running loan against deposit already uses 90 % of the deposit.');
    if (!e.nomineeFound) why.push('Complete active nominee details, including nominee name, mobile and email, are required before applying.');
    return Object.assign({}, e, { depositBalance: d.balance, oneTimeRepayment: true, shareLimit: d.limit, retirementLimit: d.limit, salaryLimit: d.limit, grossEligibleAmount: d.limit, eligibleAmount: d.limit,
      regularEligibleAmount: d.limit, existingRegularOutstanding: 0, existingRegularPrincipalOutstanding: 0, openLoanCount: 0, existingLoans: 0, monthsToRetirement: EPF_EZ_DEPOSIT_MONTHS_ + 1,
      missingData: false, salaryMatrixMismatch: false, provisionalShareNote: '', ineligibilityReasons: why, eligible: !why.length });
  }
  if (x.kind === 'FESTIVAL') {
    // Active membership and shares, one at a time; no service condition, no surety, no nominee (owner, 24-12-2026).
    const why = [];
    if (!(e.shareCredit * 5 >= EPF_EZ_FESTIVAL_.principal)) why.push('Shares of at least ' + epfPayRupees_(Math.ceil(EPF_EZ_FESTIVAL_.principal / 500) * 100) + ' are needed for the festival loan.');
    if (e.hasActiveFestivalAdvance) why.push('A member may have only one active Festival Advance. Repay and close the existing Festival Advance before applying again.');
    return Object.assign({}, e, { grossEligibleAmount: Math.max(e.grossEligibleAmount || 0, why.length ? 0 : EPF_EZ_FESTIVAL_.principal), missingData: false, ineligibilityReasons: why, eligible: !why.length, festivalEligible: !why.length });
  }
  const own = Number(e.epfoServiceMonths), prior = x.prior;
  if (prior && prior.months > 0 && e.epfoServiceMonths != null && own < 24) {
    const at = reasons.findIndex(function (r) { return /at least two years/i.test(r); });
    if (own + prior.months >= 24 && x.confirmed) {
      if (at >= 0) reasons.splice(at, 1);
      e = Object.assign({}, e, { epfoServiceMonths: own + prior.months });
    } else if (at >= 0) reasons[at] = 'At least two years of EPFO service is required. The member declared ' + prior.words + (own + prior.months >= 24 ? ': check the proof and press “Earlier service checked” on this application.' : '; both together are less than two years.');
  }
  return Object.assign({}, e, { ineligibilityReasons: reasons, eligible: !reasons.length && Number(e.eligibleAmount) > 0 });
}

// The loan against deposit: principal and interest in one payment.
function epfEzOnePayment_(principal, rate, months) { return Math.ceil(Number(principal) * (1 + Number(rate) * Number(months) / 1200)); }
// The same day of the month, so many months later (31 January + 1 month = 28 February).
function epfEzLastDay_(from, months) {
  const day = new Date(from.getFullYear(), from.getMonth() + Number(months), 1), end = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  return new Date(day.getFullYear(), day.getMonth(), Math.min(from.getDate(), end));
}

function epfEzPrior_(d) {
  if (d.prior !== 'Yes' || !d.priorDept || !d.priorFrom || !d.priorTo) return null;
  const months = epfEzMonths_(d.priorFrom, d.priorTo);
  return { months: months, words: [[Math.floor(months / 12), 'year'], [months % 12, 'month']].filter(function (x) { return x[0]; }).map(function (x) { return x[0] + ' ' + x[1] + (x[0] === 1 ? '' : 's'); }).join(' ') + ' in ' + d.priorDept + ' (' + epfMonthKeyLabel_(d.priorFrom) + ' to ' + epfMonthKeyLabel_(d.priorTo) + ')' };
}

// Called by the portal's own eligibility check for a named application.
function epfEzEligibility_(e, applicationId) {
  if (!applicationId) return e;
  const app = epfEzApplication_(applicationId);
  if (!app || !epfEzIs_(app)) return e;
  const months = Number(epfReadCell_(app, 'Earlier Service Months')) || 0;
  return epfEzApplyRules_(e, { kind: epfEzKind_(epfReadCell_(app, 'Loan Type')), confirmed: String(epfReadCell_(app, 'Earlier Service Checked')).trim().toUpperCase() === 'YES',
    prior: months ? { months: months, words: String(epfReadCell_(app, 'Earlier Service Declared') || '') } : null });
}

/* ---------------- figures for what the member chose ---------------- */

function epfEzFigures_(memberId, d) {
  const kind = d.kind, basic = d.slip && Number(d.slip.basic) || 0;
  let e = epfCalculateLoanEligibility_(memberId, basic || null);
  e = epfEzApplyRules_(e, { kind: kind, prior: epfEzPrior_(d), confirmed: true });
  const relax = d.relaxOn === 'Yes' ? (d.relax || []) : [];
  const out = { kind: kind, eligibility: e, relaxNeeded: [], relaxOffered: [], blocked: [], fee: 0, max: 0 };
  if (kind === 'FESTIVAL') { out.blocked = e.ineligibilityReasons; out.max = EPF_EZ_FESTIVAL_.principal; return out; }
  const decision = epfDetermineLoanRequestType_(memberId, e, EPF_EZ_TYPES_[kind]);
  e.loanRequestType = decision.type; e.loanRequestReason = decision.reason; e.annualInterestRate = EPF_EZ_RATE_;
  const reasonFor = { EPFO_TENURE: /at least two years/i, SOCIETY_TENURE: /at least one year/i, REGULAR_ACCOUNT_LIMIT: /no more than three/i };
  Object.keys(reasonFor).forEach(function (k) { if (e.ineligibilityReasons.some(function (r) { return reasonFor[k].test(r); })) out.relaxNeeded.push(k); });
  out.relaxOffered = out.relaxNeeded.slice();
  if (kind === 'REGULAR' && e.retirementLimit < e.shareLimit) out.relaxOffered.push('RETIREMENT_LIMIT');
  if (relax.indexOf('RETIREMENT_LIMIT') >= 0) {
    // The same figures as the existing form uses for this relaxation.
    e.retirementLimit = e.shareLimit; e.grossEligibleAmount = Math.max(0, Math.floor(Math.min(e.shareLimit, e.salaryLimit, 1000000)));
    e.eligibleAmount = Math.max(0, e.grossEligibleAmount - e.existingRegularOutstanding); e.monthsToRetirement = Math.max(Number(e.monthsToRetirement) || 0, 85);
    epfWsNote_(e);
  }
  const special = d.special === 'Yes' && kind === 'REGULAR';
  e.specialLoanRequested = special; e.specialLoanJustification = special ? epfEzReason_(d.specialReason, d.specialText) : '';
  const rebond = decision.type === 'Rebond / Refinance', owed = Number(e.existingSameTypePrincipal) || 0, others = Number(e.existingRegularOutstanding) || 0;
  const down = function (n) { return Math.max(0, Math.floor(n / 1000) * 1000); };
  const roomNormal = down(rebond ? epfLoanRebondLimit_(e) : e.eligibleAmount) - (rebond ? owed : 0);
  const roomSpecial = down(rebond ? 1500000 - Math.max(0, others - owed) : 1500000 - others) - (rebond ? owed : 0);
  out.rebond = rebond; out.type = decision.type; out.typeReason = decision.reason; out.latest = decision.latestLoanDate ? epfEzStamp_(decision.latestLoanDate) : '';
  out.owed = owed; out.max = Math.max(0, Math.floor(roomNormal)); out.specialMax = kind === 'REGULAR' ? Math.max(0, Math.floor(roomSpecial)) : 0;
  out.termMax = Math.min(84, Math.max(0, Number(e.monthsToRetirement) - 1)) || 0;
  out.blocked = e.ineligibilityReasons.filter(function (r) {
    return !/only one active Festival/i.test(r) && !Object.keys(reasonFor).some(function (k) { return reasonFor[k].test(r) && relax.indexOf(k) >= 0; }) &&
      !(special && /use all current regular-loan eligibility/i.test(r));
  });
  if (relax.indexOf('EPFO_TENURE') >= 0 && relax.indexOf('SOCIETY_TENURE') >= 0) out.blocked.push('Only one of the two service conditions can be relaxed.');
  const asked = Number(d.amount) || 0;
  if (!asked) return out;
  // In a rebond the application is for the total; it is a whole ₹1,000 like every request.
  let total = rebond ? Math.ceil((owed + asked) / 1000) * 1000 : asked;
  if (rebond && !special && total > down(epfLoanRebondLimit_(e))) total = down(epfLoanRebondLimit_(e));
  out.requested = total; out.newMoney = epfEzRound_(rebond ? total - owed : asked);
  out.consolidated = epfEzRound_(rebond ? total : owed + asked);
  out.fee = Math.ceil((rebond ? total : asked) / 100000) * 100;
  if (kind === 'DEPOSIT') {
    // One payment on or before the last day the member chooses.
    const today = epfParseLoanDate_(new Date());
    out.terms = [1, 2, 3].map(function (n) { const day = epfEzLastDay_(today, n); return { months: n, by: epfEzStamp_(day), emi: epfEzOnePayment_(asked, EPF_EZ_RATE_, n) }; });
  } else if (out.consolidated > 0 && out.termMax > 0) {
    out.terms = [12, 24, 36, 48, 60, 72, 84].filter(function (n) { return n <= out.termMax; });
    if (!out.terms.length || out.terms[out.terms.length - 1] !== out.termMax) out.terms.push(out.termMax);
    out.terms = out.terms.map(function (n) { return { months: n, emi: epfRoundedLoanEmi_(out.consolidated, EPF_EZ_RATE_, n) }; });
    const low = epfRoundedLoanEmi_(out.consolidated, EPF_EZ_RATE_, out.termMax), step = low < 5000 ? 500 : 1000;
    out.emis = [];
    for (let v = Math.ceil(low / step) * step; out.emis.length < 8 && v <= out.consolidated; v += step) {
      const p = epfSafeCall_(function () { return epfLoanPlanFromEmi_(out.consolidated, EPF_EZ_RATE_, v, out.termMax); }, null);
      if (p) out.emis.push({ emi: p.emi, months: p.months });
    }
  }
  const byEmi = d.mode === 'EMI' && kind !== 'DEPOSIT', term = byEmi ? { mode: 'Monthly EMI amount', emi: Number(d.emi) || 0 } : { mode: 'Term (months)', months: Number(d.months) || 0 };
  out.over = asked > out.max && !special;
  if ((byEmi && term.emi) || (!byEmi && term.months)) {
    try {
      const plan = byEmi ? epfLoanPlanFromEmi_(out.consolidated, EPF_EZ_RATE_, term.emi, out.termMax) : null;
      if (!byEmi && term.months > out.termMax) throw new Error('Choose a repayment period of up to ' + out.termMax + ' months.');
      out.months = byEmi ? plan.months : term.months; out.emi = byEmi ? plan.emi : kind === 'DEPOSIT' ? epfEzOnePayment_(asked, EPF_EZ_RATE_, term.months) : epfRoundedLoanEmi_(out.consolidated, EPF_EZ_RATE_, term.months);
    } catch (error) { out.termError = error.message; }
  }
  out.quote = epfLoanPolicyQuote_(e, total, null, term);
  return out;
}

function epfEzReason_(choice, text) { return choice === 'Other' ? String(text || '').trim() : String(choice || '').trim() + (String(text || '').trim() ? ': ' + String(text).trim() : ''); }

/* ---------------- processing fee ---------------- */

// What was paid for one application, from the payment records themselves.
function epfEzFeePaid_(applicationId) {
  const id = String(applicationId), out = { paid: 0, waiting: 0, verified: 0, correction: 0, items: [] };
  const pis = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records;
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.forEach(function (a) {
    if (String(epfReadCell_(a, 'Loan Application ID') || '').trim() !== id || epfNormalize_(epfReadCell_(a, 'Payment Category')) !== epfNormalize_(EPF_EZ_FEE_HEAD_)) return;
    const pi = String(epfReadCell_(a, 'Intimation ID')).trim();
    if (out.items.some(function (x) { return x.pi === pi; })) return;
    const row = pis.find(function (p) { return String(epfReadCell_(p, 'Intimation ID')).trim() === pi; });
    if (!row) return;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status')), amount = epfEzRound_(epfReadCell_(row, 'Total Amount'));
    const kind = status === 'pending' ? 'WAITING' : status === 'verified' ? 'VERIFIED' : status === 'correctionrequested' ? 'CORRECTION' : 'NO';
    if (kind === 'NO') return;
    out.items.push({ pi: pi, amount: amount, date: epfPayDay_(epfReadCell_(row, 'Payment Date')), state: kind });
    out.paid = epfEzRound_(out.paid + (kind === 'CORRECTION' ? 0 : amount));
    out[kind === 'WAITING' ? 'waiting' : kind === 'VERIFIED' ? 'verified' : 'correction'] += amount;
  });
  return out;
}

// The member's kept fee money that belongs to this application, credit by credit.
function epfEzFeeCredits_(applicationId, memberId) {
  const pis = epfEzFeePaid_(applicationId).items.map(function (x) { return x.pi; });
  return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, false).records.filter(function (r) {
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && epfNormalize_(epfReadCell_(r, 'Payment Category')) === epfNormalize_(EPF_EZ_FEE_HEAD_) &&
      pis.indexOf(String(epfReadCell_(r, 'Source Intimation ID')).trim()) >= 0 && (Number(epfReadCell_(r, 'Remaining Credit Amount')) || 0) > 0.005;
  }).map(function (r) { return { creditId: String(epfReadCell_(r, 'Credit ID')), amount: epfEzRound_(epfReadCell_(r, 'Remaining Credit Amount')) }; });
}
function epfEzSum_(list) { return epfEzRound_(list.reduce(function (s, x) { return s + x.amount; }, 0)); }

// Fee money paid with one Smart Loan is not used for another application.
function epfEzCreditFree_(credit, applicationId) {
  if (epfNormalize_(epfReadCell_(credit, 'Payment Category')) !== epfNormalize_(EPF_EZ_FEE_HEAD_) || !epfEzRows_().length) return true;
  const pi = String(epfReadCell_(credit, 'Source Intimation ID') || '').trim();
  const row = pi && epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.find(function (a) { return String(epfReadCell_(a, 'Intimation ID')).trim() === pi && epfNormalize_(epfReadCell_(a, 'Payment Category')) === epfNormalize_(EPF_EZ_FEE_HEAD_); });
  const owner = row ? String(epfReadCell_(row, 'Loan Application ID') || '').trim() : '';
  return !owner || owner === String(applicationId || '').trim() || !epfEzRow_(owner);
}

// The fee as one more line for the payment screens: only while Smart Loan pays it,
// or while the office asked the member to correct that payment.
function epfEzFeeOptions_(memberId) {
  const line = function (id, kind, amount) { return { applicationId: id, loanType: EPF_EZ_TYPES_[kind] || 'Loan', sanctioned: 0, amount: amount, deadline: '', alreadySubmitted: false }; };
  if (EPF_EZ_PAYING_ && epfMemberIdMatches_(EPF_EZ_PAYING_.memberId, memberId)) return [line(EPF_EZ_PAYING_.id, EPF_EZ_PAYING_.kind, EPF_EZ_PAYING_.amount)];
  const out = [];
  epfEzRows_().forEach(function (r) {
    if (!epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId)) return;
    const id = String(epfReadCell_(r, 'Application ID')).trim(), ask = epfEzFeePaid_(id).items.find(function (x) { return x.state === 'CORRECTION'; });
    if (ask) out.push(line(id, epfEzDetails_(r).kind, ask.amount));
  });
  return out;
}
// Is this payment the fee of a Smart Loan? Then what must it be?
function epfEzFeeTarget_(applicationId, memberId) {
  if (!epfEzRow_(applicationId)) return null;
  const line = epfEzFeeOptions_(memberId).find(function (f) { return f.applicationId === String(applicationId).trim(); });
  return line ? { amount: line.amount } : null;
}
// Before the sanction letter: the fee paid with the application must be accepted or refused first.
function epfEzFeeWaitingText_(applicationId) {
  const app = epfEzApplication_(applicationId);
  if (!app || !epfEzIs_(app)) return '';
  const wait = epfEzFeePaid_(applicationId).items.filter(function (x) { return x.state !== 'VERIFIED'; });
  return wait.length ? 'The processing fee paid with this application (' + wait.map(function (x) { return x.pi + ', ' + epfPayRupees_(x.amount); }).join('; ') + ') is not accepted yet. Open Payment Verification, accept or reject it, then prepare the sanction letter. This way the member is not asked to pay again.' : '';
}

/* ---------------- confirmation of the surety, information for the nominee ---------------- */

function epfEzNeedsSurety_(kind) { return kind === 'REGULAR'; }
// The nominee is informed, not asked; for the festival loan not even that (owner, 24-12-2026).
function epfEzNeedsNominee_(kind) { return kind !== 'FESTIVAL'; }

function epfEzParties_(memberId, d) {
  const out = {}, n = !epfEzNeedsNominee_(d.kind) ? null : epfSafeCall_(function () { return epfGetActiveNominee_(memberId); }, null);
  if (n) {
    const first = epfMemberNomineeRows_(memberId, true)[0] || n;
    out.nominee = { name: String(epfReadCell_(first, 'Nominee Name') || '').trim(), relationship: String(epfReadCell_(first, 'Relationship') || epfReadCell_(first, 'Relationship to Member') || '').trim(), email: String(epfReadCell_(first, 'Email ID') || '').trim() };
  }
  if (epfEzNeedsSurety_(d.kind) && d.surety) {
    const s = epfGetMemberRecord_(d.surety);
    if (s) out.surety = { memberId: String(epfReadCell_(s, 'Member ID')).trim(), name: String(epfReadCell_(s, 'Full Name') || '').trim(), email: String(epfReadCell_(s, 'Email ID') || '').trim() };
  }
  return out;
}

// What both agreed to. When any of it changes, they are asked again.
// A loan with a monthly EMI only; the other kinds are repaid in one payment.
function epfEzEmiDay_(d) { return d.kind === 'REGULAR' && EPF_EMI_DAYS_.indexOf(Number(d.emiDay)) >= 0 ? Number(d.emiDay) : EPF_EMI_DAY_USUAL_; }
function epfEzPrint_(d, parties) {
  const p = parties || {};
  return epfHash_(JSON.stringify([d.kind, Number(d.amount) || 0, d.mode || '', Number(d.months) || 0, Number(d.emi) || 0, d.repayFrom || '', d.purpose || '', d.purposeText || '', d.special || '',
    p.surety ? p.surety.memberId : '', p.nominee ? p.nominee.name + '|' + p.nominee.email.toLowerCase() : ''].concat(epfEzEmiDay_(d) === EPF_EMI_DAY_USUAL_ ? [] : ['EMI day ' + d.emiDay])));
}

function epfEzConsents_(applicationId, print) {
  const out = {};
  epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, false).records.forEach(function (r) {
    if (String(epfReadCell_(r, 'Application ID')).trim() !== String(applicationId) || String(epfReadCell_(r, 'Easy Loan Details Key') || '') !== print) return;
    const s = epfNormalize_(epfReadCell_(r, 'Consent Link Status')), expiry = epfReadCell_(r, 'Consent Link Expires At');
    out[epfNormalize_(epfReadCell_(r, 'Consent Type'))] = { row: r, state: s === 'consentverified' ? 'AGREED' : s === 'declined' ? 'DECLINED' : s !== 'pending' || (expiry && new Date(expiry).getTime() < Date.now()) ? 'EXPIRED' : 'WAITING',
      at: epfReadCell_(r, 'Consent Link Verified At') ? epfEzStamp_(epfReadCell_(r, 'Consent Link Verified At'), 'dd-MM-yyyy HH:mm') : '', reason: String(epfReadCell_(r, 'Decline Reason') || '') };
  });
  return out;
}

// Owner, 24-12-2026: a confirmation by the surety, only information for the nominee, with the
// sections quoted and nothing against the rules. The sections were read on 24-12-2026; when the
// Act is amended, or the legal adviser corrects a line, change it here (the emails, the page and
// the record all use these lines). KCS Act = Karnataka Co-operative Societies Act, 1959.
const EPF_EZ_DUTIES_ = {
  SURETY: ['You confirm that you stand surety for this loan. If the member does not repay it, you are answerable to the Society for the unpaid loan and interest. A surety’s liability is the same as the borrower’s, unless the agreement says otherwise. (Indian Contract Act, 1872, sections 126 and 128)',
    'For a debt that a member owes to it, the Society has a charge on that member’s shares, deposits and dividend, and may set the debt off against them. (KCS Act, 1959, section 35)',
    'A dispute between the Society and a member about a loan is decided by the Registrar of Co-operative Societies, not by a civil court. (KCS Act, 1959, section 70)',
    'If you pay the Society for the member, you take over the Society’s rights against the member for what you paid, with the benefit of the securities it holds, and you may recover it from the member. (Indian Contract Act, 1872, sections 140, 141 and 145; KCS Act, 1959, section 70(2)(b))',
    'If the Society changes the terms of the loan or gives the member more time without your consent, you may be freed from this surety as the law provides. (Indian Contract Act, 1872, sections 133 and 135)',
    'This confirmation does not permit any deduction from your salary. That needs a separate agreement signed by you. (KCS Act, 1959, section 34)'],
  NOMINEE: ['This is only information. You are not asked to promise or to pay anything, and reading it does not make you a borrower or a surety for this loan.',
    'If the member dies, the Society transfers the member’s share or interest to the nominee whose nomination is valid, or pays its value if the nominee asks for that. Other money due to the member may also be paid to the nominee. To hold the share itself, the nominee has to be admitted as a member. (KCS Act, 1959, section 24)',
    'For a loan the member has not repaid, the Society has a charge on the member’s shares, deposits and dividend, and may set the loan off against them. The nominee receives what is left. (KCS Act, 1959, section 35)',
    'A nomination is valid when the member has made it in writing before two witnesses and it is registered in the Society’s books. The member may change it at any time. (Karnataka Co-operative Societies Rules, 1960, rule 11)']
};
const EPF_EZ_LAW_NOTE_ = 'KCS Act = Karnataka Co-operative Societies Act, 1959. The Acts, the Rules and the registered Bye-laws of the Society apply as they stand. If a line here differs from them, they decide.';

function epfEzSummary_(memberId, d, f) {
  const member = epfGetMemberRecord_(memberId), rows = [['Member', String(epfReadCell_(member, 'Full Name') || '') + ' (' + memberId + ')'], ['Loan', EPF_EZ_TYPES_[d.kind]]];
  if (d.kind === 'FESTIVAL') rows.push(['Amount paid to the member', epfPayRupees_(EPF_EZ_FESTIVAL_.principal)], ['Repayment', epfPayRupees_(EPF_EZ_FESTIVAL_.repay) + ' in one payment, on the 45th to 48th day after the loan is paid out']);
  else {
    rows.push(['New money asked', epfPayRupees_(f.newMoney)]);
    if (f.owed > 0) rows.push(['Running loan of the member', epfPayRupees_(f.owed)], ['Loan to be repaid in all', epfPayRupees_(f.consolidated)]);
    if (d.kind === 'DEPOSIT') rows.push(['Repayment', 'In one payment within ' + epfEzMonthWords_(f.months) + ' from the day the loan is paid out: about ' + epfPayRupees_(f.emi) + ' on the last day (interest ' + EPF_EZ_RATE_ + ' % a year, only for the days used)'],
      ['Paid from', d.repayFrom === 'DEPOSIT' ? 'The member’s fixed deposit, on the last day' : 'The member’s own money, by the last day'], ['If not repaid by the last day', 'The loan and its interest are adjusted with the member’s fixed deposit'], ['Security', 'The member’s own fixed deposit with the Society']);
    else rows.push(['Repayment', epfPayRupees_(f.emi) + ' a month for ' + f.months + ' months (interest ' + EPF_EZ_RATE_ + ' % a year)'], ['EMI due on', 'The ' + epfEmiDayWords_(epfEzEmiDay_(d)) + ' of every month']);
    rows.push(['Purpose', epfEzPurpose_(d)]);
    if (d.special === 'Yes') rows.push(['Special provision', 'The amount is above the ordinary limit; the Society decides']);
  }
  return rows;
}
function epfEzMonthWords_(n) { return n + (Number(n) === 1 ? ' month' : ' months'); }
function epfEzPurpose_(d) { return d.purpose === 'Others' && d.purposeText ? 'Others: ' + d.purposeText : String(d.purpose || ''); }

function epfEasyLoanSendConsents(token, again) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const s = epfEzContext_(token);
    if (!s.draft) throw new Error('Open Smart Loan again and choose your loan first.');
    const v = epfEzView_(s.memberId), stop = v.missing.filter(function (m) { return ['consent', 'fee'].indexOf(m.step) < 0; });
    if (stop.length) throw new Error('Complete this first: ' + stop[0].text);
    const url = ScriptApp.getService().getUrl();
    if (!url) throw new Error('The portal address is not available. Ask the Society office.');
    lock.waitLock(20000); locked = true;
    const member = epfGetMemberRecord_(s.memberId), parties = epfEzParties_(s.memberId, s.d), print = epfEzPrint_(s.d, parties), have = epfEzConsents_(s.id, print);
    const table = epfEnsureColumns_(APP_CONFIG.SHEETS.LOAN_CONSENTS, ['OTP Verified At', 'Consent Link Hash', 'Consent Link Expires At', 'Consent Link Status', 'Consent Link Verified At', 'Consent Link Recipient Email', 'Consent Link Sent At', 'Consent Link Dispatch Status', 'Consent Link Dispatch Error', 'Easy Loan Details Key', 'Decline Reason']);
    epfEzWrite_(s.id, { 'Consent Summary': JSON.stringify(epfEzSummary_(s.memberId, s.d, epfEzFigures_(s.memberId, s.d))) });
    const summary = JSON.parse(String(epfReadCell_(epfEzRow_(s.id), 'Consent Summary'))), sent = [], failed = [];
    const send = function (type, who) {
      const old = have[type.toLowerCase()];
      if (old && (old.state === 'AGREED' || (old.state === 'WAITING' && !again))) return;
      const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), salt = Utilities.getUuid(), now = new Date();
      const values = { 'Contact Name': who.name, 'Contact Email': who.email, 'Consent Status': 'PENDING', 'Consent Link Hash': epfLoanConsentTokenHash_(key, salt) + ':' + salt, 'Consent Link Expires At': new Date(now.getTime() + 7 * 86400000), 'Consent Link Status': 'PENDING',
        'Consent Link Recipient Email': who.email, 'Consent Link Sent At': now, 'Consent Link Dispatch Status': 'QUEUED', 'Consent Link Dispatch Error': '', 'Decline Reason': '' };
      let row = old && old.row;
      if (row) epfSetRecordFields_(table, row, values);
      else {
        const all = Object.assign({ 'Consent ID': Utilities.getUuid(), 'Application ID': s.id, 'Applicant Member ID': s.memberId, 'Consent Type': type, 'Relationship': who.relationship || '', 'Society Member ID': who.memberId || '', 'Member Match Status': 'MATCHED',
          'Consent Method': 'EMAIL_LINK', 'Created At': now, 'Easy Loan Details Key': print }, values);
        row = Object.assign({ _rowNumber: epfAppendRecordUnlocked_(APP_CONFIG.SHEETS.LOAN_CONSENTS, all).rowNumber }, all);
      }
      const role = type === 'SURETY' ? 'surety' : 'nominee';
      const body = 'Dear ' + who.name + ',\n\n' + String(epfReadCell_(member, 'Full Name') || 'A member') + ' (' + s.memberId + ') is applying for a loan from the Society' + (type === 'SURETY' ? ' and names you as surety.' : '. You are the nominee on the member’s record, so the Society informs you.') + '\n\nThe loan\n' +
        summary.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + (type === 'SURETY' ? '\n\nWhat you confirm as surety\n' : '\n\nInformation for the nominee\n') + EPF_EZ_DUTIES_[type].map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') +
        '\n\n' + EPF_EZ_LAW_NOTE_ + '\n\nOpen the link below' + (type === 'SURETY' ? ', read it once more and press “I confirm” or “I do not agree”.' : ' and press “I have read this”.') + ' The link is only for you and works for 7 days. Please do not forward it. The loan is decided by the Society; this is not a sanction.';
      try {
        epfSendSocietyEmail_({ now: true, to: who.email, subject: (type === 'SURETY' ? 'Your confirmation as surety' : 'Information for the nominee') + ' – loan application ' + s.id, body: body, actionLink: { url: url + '?easyLoan=' + key, label: type === 'SURETY' ? 'Read and answer' : 'Read the information' } });
        epfSetRecordFields_(table, row, { 'Consent Link Dispatch Status': 'SENT_TO_MAIL_SERVICE' }); sent.push(who.name);
      } catch (error) { epfSetRecordFields_(table, row, { 'Consent Link Dispatch Status': 'FAILED', 'Consent Link Status': 'FAILED', 'Consent Link Dispatch Error': String(error.message || 'failed').slice(0, 300) }); failed.push(who.name); }
    };
    if (epfEzNeedsSurety_(s.d.kind)) send('SURETY', parties.surety);
    if (epfEzNeedsNominee_(s.d.kind)) send('NOMINEE', parties.nominee);
    if (failed.length) throw new Error('The email to ' + failed.join(' and ') + ' could not be sent. Try again.');
    return epfEzAnswer_(s.memberId, sent.length ? 'Email sent to ' + sent.join(' and ') + '. The ticks appear here when they answer.' : 'Nothing more to send.');
  } catch (error) { return { success: false, message: error.message || 'The emails could not be sent.' }; }
  finally { if (locked) lock.releaseLock(); }
}

function epfRenderEasyLoanConsentPage_(key) {
  const page = HtmlService.createTemplateFromFile('EasyLoanConsentPage');
  page.linkJson = JSON.stringify(/^[a-f0-9]{64}$/i.test(String(key || '')) ? String(key) : '');
  return page.evaluate().setTitle('Loan consent').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function epfEzConsentByKey_(key) {
  if (!/^[a-f0-9]{64}$/i.test(String(key || ''))) throw new Error('This link is not complete. Open it again from the email.');
  const match = epfFindLoanConsentByLinkToken_(key), row = match && match.row, print = row && String(epfReadCell_(row, 'Easy Loan Details Key') || '');
  if (!row || !print) throw new Error('This link is not valid any more. If a newer email came, use its link.');
  const id = String(epfReadCell_(row, 'Application ID')).trim(), memberId = String(epfReadCell_(row, 'Applicant Member ID')).trim(), draft = epfEzRow_(id);
  const state = epfNormalize_(epfReadCell_(row, 'Consent Link Status')), type = String(epfReadCell_(row, 'Consent Type')).trim().toUpperCase();
  const out = { table: match.table, row: row, id: id, memberId: memberId, type: type, draft: draft, print: print, state: state === 'consentverified' ? 'AGREED' : state === 'declined' ? 'DECLINED' : 'OPEN' };
  if (out.state !== 'OPEN') return out;
  if (!draft || epfEzStatus_(draft) !== 'OPEN') throw new Error('This application is closed. Nothing more is needed from you.');
  const d = epfEzDetails_(draft);
  if (epfEzPrint_(d, epfEzParties_(memberId, d)) !== print) throw new Error('The member changed the loan details after this email. A new email comes to you with the new details.');
  if (state !== 'pending' || new Date(epfReadCell_(row, 'Consent Link Expires At')).getTime() < Date.now()) throw new Error('This link has ended (7 days). Ask the member to send it again.');
  return out;
}

function epfEasyLoanConsentInfo(key) {
  try {
    const c = epfEzConsentByKey_(key);
    if (c.state !== 'OPEN') return { success: true, done: true, message: c.state === 'AGREED' ? (c.type === 'SURETY' ? 'Your confirmation is recorded. Thank you.' : 'It is recorded that you have read the information. Thank you.') : 'You did not agree, and the member was told. Nothing more is needed.' };
    return { success: true, id: c.id, name: String(epfReadCell_(c.row, 'Contact Name') || ''), role: c.type === 'SURETY' ? 'surety' : 'nominee', rows: JSON.parse(String(epfReadCell_(c.draft, 'Consent Summary') || '[]')), duties: EPF_EZ_DUTIES_[c.type] || [], note: EPF_EZ_LAW_NOTE_ };
  } catch (error) { return { success: false, message: error.message || 'This link could not be opened.' }; }
}

function epfEasyLoanConsentAnswer(key, agree, reason) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    lock.waitLock(15000); locked = true;
    const c = epfEzConsentByKey_(key), yes = agree === true || String(agree) === 'true', now = new Date();
    if (c.state !== 'OPEN') return { success: true, message: 'Your answer was already recorded.' };
    if (!yes && c.type !== 'SURETY') throw new Error('The nominee is only informed; nothing has to be agreed to or refused. If you are not this member’s nominee, tell the Society office.');
    const role = c.type === 'SURETY' ? 'surety' : 'nominee', name = String(epfReadCell_(c.row, 'Contact Name') || '');
    epfSetRecordFields_(c.table, c.row, yes ? { 'Consent Link Status': 'CONSENT_VERIFIED', 'Consent Link Verified At': now, 'Consent Status': 'CONSENT_VERIFIED', 'Consent Verified At': now }
      : { 'Consent Link Status': 'DECLINED', 'Consent Status': 'DECLINED', 'Consent Link Verified At': now, 'Decline Reason': epfEzText_(reason, 300, 'Reason') });
    const member = epfGetMemberRecord_(c.memberId), email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
    if (email) epfSafeCall_(function () {
      epfSendSocietyEmail_({ to: email, subject: 'Smart Loan ' + c.id + ': your ' + role + (!yes ? ' did not agree' : c.type === 'SURETY' ? ' confirmed' : ' has read the information'), body: 'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',\n\n' + name + ', your ' + role + ', ' +
        (yes ? (c.type === 'SURETY' ? 'confirmed to stand surety for your loan.' : 'has read the information about your loan.') + ' Open Smart Loan in the portal to continue. When nothing is missing any more, check the preview and submit it with the code sent to your email.' : 'did not agree to stand surety for your loan. Open Smart Loan in the portal and choose another surety.') });
    }, null);
    return { success: true, message: yes ? (c.type === 'SURETY' ? 'Your confirmation is recorded. Thank you.' : 'It is recorded that you have read the information. Thank you.') : 'Your answer is recorded. You are not a party to this loan.' };
  } catch (error) { return { success: false, message: error.message || 'Your answer could not be recorded.' }; }
  finally { if (locked) lock.releaseLock(); }
}

/* ---------------- the member's screen ---------------- */

function epfEzContext_(token) {
  const member = epfRequireMember_(token), row = epfEzOpenDraft_(member.memberId);
  return { memberId: member.memberId, draft: row, id: row ? String(epfReadCell_(row, 'Application ID')).trim() : '', d: row ? epfEzDetails_(row) : {} };
}
function epfEzAnswer_(memberId, message) { epfCacheDirty_(); return Object.assign(epfEzView_(memberId), { message: message || '' }); }

// Other applications of the same kind still with the office.
function epfEzInProcess_(memberId, kind) {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.find(function (r) {
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && epfEzKind_(epfReadCell_(r, 'Loan Type')) === kind && epfIsActiveLoanApplicationStatus_(epfLoanApplicationStatusCanonical_(epfReadCell_(r, 'Application Status')));
  }) || null;
}

function epfEzSureties_(memberId) {
  const seen = [];
  epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.slice().reverse().forEach(function (r) {
    if (!epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId)) return;
    const id = String(epfReadCell_(r, 'Surety Member ID') || '').trim();
    if (id && seen.length < 4 && !seen.some(function (x) { return epfMemberIdMatches_(x, id); })) seen.push(id);
  });
  return seen.map(function (id) { return epfEzSuretyCheck_(memberId, id); }).filter(function (x) { return x.ok; });
}
function epfEzSuretyCheck_(memberId, id) {
  const row = epfGetMemberRecord_(id), out = { id: id, name: '', ok: false, why: '' };
  if (epfMemberIdMatches_(memberId, id)) out.why = 'You cannot be your own surety.';
  else if (!row || epfNormalize_(epfReadCell_(row, 'Membership Status')) !== 'active') out.why = 'No active Society member has this Member ID.';
  else {
    out.id = String(epfReadCell_(row, 'Member ID')).trim(); out.name = String(epfReadCell_(row, 'Full Name') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(epfReadCell_(row, 'Email ID') || '').trim())) out.why = out.name + ' has no email registered with the Society, so consent cannot be asked.';
    else if (!epfGetSuretySummary_(out.id).eligible) out.why = out.name + ' already stands surety for four loans.';
    else out.ok = true;
  }
  return out;
}

function epfEzMask_(email) { const m = String(email || '').match(/^([^@]+)@(.+)$/); return m ? m[1].slice(0, 2) + '•••@' + m[2] : ''; }

function epfEzView_(memberId) {
  const member = epfGetMemberRecord_(memberId);
  if (!member || epfNormalize_(epfReadCell_(member, 'Membership Status')) !== 'active') throw new Error('Smart Loan is open to active members. The Society still has to confirm your membership.');
  const row = epfEzOpenDraft_(memberId), d = row ? epfEzDetails_(row) : {}, id = row ? String(epfReadCell_(row, 'Application ID')).trim() : '';
  const e = epfCalculateLoanEligibility_(memberId, d.slip && Number(d.slip.basic) || null), numbers = epfMemberAccountNumbers_(memberId), deposit = epfEzDeposit_(memberId);
  const loans = epfGetMemberLoans_(memberId).map(function (l) {
    return { id: String(epfReadCell_(l, 'Loan Account ID') || ''), type: String(epfReadCell_(l, 'Loan Type') || 'Loan'), principal: epfEzRound_(epfReadCell_(l, 'Outstanding Principal')), interest: epfEzRound_(epfReadCell_(l, 'Outstanding Interest')),
      emi: Number(epfReadCell_(l, 'EMI Amount')) || 0, asOf: epfPayDay_(epfReadCell_(l, 'Outstanding As Of Date')) };
  });
  const parties = epfEzParties_(memberId, d), mail = String(epfReadCell_(member, 'Email ID') || '').trim();
  const types = ['REGULAR', 'DEPOSIT', 'FESTIVAL'].map(function (kind) {
    const f = epfSafeCall_(function () { return epfEzFigures_(memberId, d.kind === kind ? Object.assign({}, d, { amount: 0 }) : { kind: kind, prior: d.prior, priorDept: d.priorDept, priorFrom: d.priorFrom, priorTo: d.priorTo, slip: d.slip }); }, null);
    const busy = epfEzInProcess_(memberId, kind);
    return { kind: kind, max: f ? f.max : 0, why: busy ? ['Your application ' + epfReadCell_(busy, 'Application ID') + ' for this loan is already with the Society.'] : f ? f.blocked : ['Your records could not be read. Ask the Society office.'],
      busy: !!busy, open: !busy && !!f && (!f.blocked.length || (kind === 'REGULAR' && f.relaxNeeded.length > 0 && f.blocked.length <= f.relaxNeeded.length)) };
  });
  const out = { success: true, id: id, d: d, name: String(epfReadCell_(member, 'Full Name') || ''), memberId: memberId, email: epfEzMask_(mail),
    shareNote: d.kind === 'DEPOSIT' ? '' : e.provisionalShareNote || '',
    accounts: { span: numbers.span, shares: e.shareCount || 0, shareValue: e.shareCredit || 0, fixd: numbers.fixd, deposit: deposit, loans: loans },
    service: { epfo: e.epfoServiceMonths, society: e.societyServiceMonths, prior: epfEzPrior_(d) }, limits: { share: e.shareLimit, salary: e.salaryLimit, retirement: e.retirementLimit },
    basicOnRecord: e.registeredBasicSalary || 0, types: types, slipMonth: epfPreviousMonthKey_(Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM')),
    lists: { emiDays: EPF_EMI_DAYS_.map(function (n) { return [n, epfEmiDayWords_(n)]; }), purposes: EPF_EZ_PURPOSES_, cases: EPF_EZ_CASE_STATES_, banks: EPF_EZ_BANKS_, bankPurposes: EPF_EZ_BANK_PURPOSES_, bankEmi: EPF_EZ_BANK_EMI_, special: EPF_EZ_REASONS_.special, relax: EPF_EZ_REASONS_.relax, relaxNames: EPF_EZ_RELAX_ },
    nominee: parties.nominee ? { name: parties.nominee.name, relationship: parties.nominee.relationship, email: epfEzMask_(parties.nominee.email) } : null, applications: epfEzPast_(memberId), missing: [] };
  out.slipMonthLabel = epfMonthKeyLabel_(out.slipMonth);
  if (!d.kind) return epfClientSafe_(out);
  const f = epfEzFigures_(memberId, d), miss = function (step, text) { out.missing.push({ step: step, text: text }); };
  out.f = { type: f.type || '', typeReason: f.typeReason || '', latest: f.latest || '', rebond: !!f.rebond, owed: f.owed || 0, max: f.max, specialMax: f.specialMax || 0, over: !!f.over, blocked: f.blocked, relaxOffered: f.relaxOffered, relaxNeeded: f.relaxNeeded,
    requested: f.requested || 0, newMoney: f.newMoney || 0, consolidated: f.consolidated || 0, fee: f.fee, terms: f.terms || [], emis: f.emis || [], months: f.months || 0, emi: f.emi || 0, termMax: f.termMax || 0 };
  const type = types.find(function (t) { return t.kind === d.kind; });
  if (type.busy) miss('type', type.why[0]);
  else if (f.blocked.length) miss(f.relaxNeeded.length ? 'account' : 'type', f.blocked[0]);
  if (d.kind === 'REGULAR') {
    if (d.relaxOn === 'Yes') { if (!(d.relax || []).length) miss('account', 'Choose which condition you want to be relaxed.'); else if (epfEzReason_(d.relaxReason, d.relaxText).length < 5) miss('account', 'Choose the reason for the relaxation.'); }
    if (!d.slip || !d.slip.url) miss('slip', 'Upload your salary slip for ' + out.slipMonthLabel + '.');
    else if (d.slip.month !== out.slipMonth) miss('slip', 'The salary slip must be for ' + out.slipMonthLabel + '.');
    else if (!(d.slip.basic > 0)) miss('slip', 'Choose your pay level and cell.');
  }
  if (d.kind === 'FESTIVAL') {
    if (!d.employment) miss('about', 'Say whether you are in service or retired.');
    else if (d.employment === 'Retired' && !(Number(d.pension) > 0)) miss('about', 'Enter your present monthly pension.');
  } else {
    if (!d.caseHas) miss('about', 'Answer the question about a departmental case.');
    else if (d.caseHas === 'Yes' && (String(d.caseBrief || '').length < 10 || !d.caseState)) miss('about', 'Write a short note about the case and choose its present status.');
    if (!d.banksHas) miss('about', 'Say whether you have loans with other banks.');
    else if (d.banksHas === 'Yes' && !(d.banks || []).length) miss('about', 'Choose the bank, the kind of loan and the monthly EMI.');
    if (!d.purpose) miss('amount', 'Choose the purpose of the loan.');
    else if (d.purpose === 'Others' && String(d.purposeText || '').length < 3) miss('amount', 'Write the purpose in a few words.');
    if (!(Number(d.amount) > 0)) miss('amount', 'Choose the amount you need.');
    else if (f.over) miss('amount', 'The amount is more than the ' + epfPayRupees_(f.max) + ' you can take. Choose less' + (d.kind === 'REGULAR' ? ', or ask for special provision.' : '.'));
    else if (d.special === 'Yes' && Number(d.amount) > f.specialMax) miss('amount', 'With the running loan, at most ' + epfPayRupees_(f.specialMax) + ' can be asked, even by special provision.');
    else if (d.special === 'Yes' && Number(d.amount) > f.max && !epfEzReason_(d.specialReason, d.specialText)) miss('amount', 'Choose the reason for special provision.');
    else if (!f.months) miss('amount', f.termError || (d.kind === 'DEPOSIT' ? 'Choose within how many months you repay.' : 'Choose how you want to repay.'));
    else if (d.kind === 'DEPOSIT' && !d.repayFrom) miss('amount', 'Choose from where the loan is repaid.');
    else if (f.quote && f.quote.errors.length) miss('amount', f.quote.errors[0]);
  }
  if (epfEzNeedsSurety_(d.kind)) {
    if (!d.surety) miss('consent', 'Choose your surety.');
    else { const c = epfEzSuretyCheck_(memberId, d.surety); out.surety = { id: c.id, name: c.name, email: epfEzMask_(parties.surety && parties.surety.email), ok: c.ok, why: c.why }; if (!c.ok) miss('consent', c.why); }
    out.sureties = epfEzSureties_(memberId);
  }
  if (epfEzNeedsNominee_(d.kind) && (!parties.nominee || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parties.nominee.email))) miss('consent', 'Your nominee needs a name and an email. Add them under Update My Details.');
  const paid = d.kind === 'FESTIVAL' ? { paid: 0, items: [] } : epfEzFeePaid_(id);
  out.fee = { fee: f.fee, paid: paid.paid, due: Math.max(0, epfEzRound_(f.fee - paid.paid)), more: Math.max(0, epfEzRound_(paid.paid - f.fee)), items: paid.items };
  if (out.fee.due > 0 || (d.kind !== 'FESTIVAL' && !f.fee)) miss('fee', f.fee ? 'Pay the processing fee of ' + epfPayRupees_(out.fee.due) + '.' : 'The processing fee follows from the amount you choose.');
  if (out.fee.due > 0) { out.bank = epfSafeCall_(epfPaySocietyBank_, null); }
  const print = epfEzPrint_(d, parties), have = epfEzConsents_(id, print);
  out.consents = (epfEzNeedsSurety_(d.kind) ? ['surety'] : []).concat(epfEzNeedsNominee_(d.kind) ? ['nominee'] : []).map(function (role) { const c = have[role]; return { role: role, state: c ? c.state : 'NONE', at: c ? c.at : '', reason: c ? c.reason : '' }; });
  out.consents.forEach(function (c) { if (c.state !== 'AGREED') miss('consent', c.state === 'DECLINED' ? 'Your ' + c.role + ' did not agree.' + (c.role === 'surety' ? ' Choose another surety.' : '') : 'Waiting for your ' + c.role + (c.role === 'surety' ? ' to confirm by email.' : ' to open the email and press “I have read this”.')); });
  if (!mail) miss('submit', 'No email is registered for you. Register your email first: the submission code comes by email.');
  if (d.kind === 'FESTIVAL') {
    const day = function (n) { const t = new Date(); return epfEzStamp_(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n)); };
    out.festival = { principal: EPF_EZ_FESTIVAL_.principal, repay: EPF_EZ_FESTIVAL_.repay, due: day(EPF_EZ_FESTIVAL_.from), last: day(EPF_EZ_FESTIVAL_.to) };
  }
  if (!out.missing.some(function (m) { return ['account', 'type', 'slip', 'about', 'amount'].indexOf(m.step) >= 0; })) out.preview = epfEzSummary_(memberId, d, f);
  return epfClientSafe_(out);
}

function epfEasyLoanOpen(token) {
  try { return epfEzView_(epfRequireMember_(token).memberId); }
  catch (error) { return { success: false, message: error.message || 'Smart Loan could not be opened.' }; }
}

// What the member may set, one by one; anything else sent is ignored.
function epfEzClean_(d, given) {
  const g = given || {}, has = function (k) { return Object.prototype.hasOwnProperty.call(g, k); }, yes = function (k, what) { if (has(k)) d[k] = epfEzOne_(g[k], ['Yes', 'No'], what); };
  if (has('kind')) d.kind = epfEzOne_(g.kind, Object.keys(EPF_EZ_TYPES_), 'the kind of loan');
  yes('prior', 'yes or no'); yes('relaxOn', 'yes or no'); yes('special', 'yes or no'); yes('caseHas', 'yes or no'); yes('banksHas', 'yes or no');
  if (has('priorDept')) d.priorDept = epfEzText_(g.priorDept, 120, 'Earlier department');
  ['priorFrom', 'priorTo'].forEach(function (k) { if (has(k)) { const v = String(g[k] || '').trim(); if (v && !/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(v)) throw new Error('Choose the month and the year of the earlier service.'); d[k] = v; } });
  if (d.priorFrom && d.priorTo && d.priorTo < d.priorFrom) throw new Error('The earlier service ends before it begins. Choose the months again.');
  if (has('relax')) d.relax = (Array.isArray(g.relax) ? g.relax : []).filter(function (k) { return EPF_EZ_RELAX_[k]; });
  if (has('relaxReason')) d.relaxReason = epfEzOne_(g.relaxReason, EPF_EZ_REASONS_.relax, 'a reason');
  if (has('specialReason')) d.specialReason = epfEzOne_(g.specialReason, EPF_EZ_REASONS_.special, 'a reason');
  ['relaxText', 'specialText'].forEach(function (k) { if (has(k)) d[k] = epfEzText_(g[k], 500, 'Reason'); });
  if (has('caseBrief')) d.caseBrief = epfEzText_(g.caseBrief, 800, 'Note about the case');
  if (has('caseState')) d.caseState = epfEzOne_(g.caseState, EPF_EZ_CASE_STATES_, 'the present status of the case');
  if (has('banks')) d.banks = (Array.isArray(g.banks) ? g.banks : []).slice(0, 5).map(function (b) { return { bank: epfEzOne_(b.bank, EPF_EZ_BANKS_, 'the bank'), purpose: epfEzOne_(b.purpose, EPF_EZ_BANK_PURPOSES_, 'the kind of loan'), emi: epfEzOne_(b.emi, EPF_EZ_BANK_EMI_, 'the monthly EMI') }; }).filter(function (b) { return b.bank && b.purpose && b.emi; });
  if (has('employment')) d.employment = epfEzOne_(g.employment, ['In service', 'Retired'], 'in service or retired');
  if (has('pension')) { const p = Math.round(Number(g.pension) || 0); if (p < 0 || p > 500000) throw new Error('Check the monthly pension.'); d.pension = p; }
  if (has('purpose')) d.purpose = epfEzOne_(g.purpose, EPF_EZ_PURPOSES_, 'the purpose');
  if (has('purposeText')) d.purposeText = epfEzText_(g.purposeText, 200, 'Purpose');
  if (has('amount')) { const a = Number(g.amount) || 0; if (a < 0 || a > 1500000 || Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) throw new Error('Choose the amount again.'); d.amount = epfEzRound_(a); }
  if (has('repayFrom')) d.repayFrom = epfEzOne_(g.repayFrom, ['OWN', 'DEPOSIT'], 'how to repay');
  if (has('mode')) d.mode = epfEzOne_(g.mode, ['TERM', 'EMI'], 'how to repay');
  if (has('months')) d.months = Math.max(0, Math.min(84, Math.round(Number(g.months) || 0)));
  if (has('emiDay')) d.emiDay = epfEmiDayGiven_(g.emiDay);
  if (has('emi')) d.emi = Math.max(0, Math.round(Number(g.emi) || 0));
  if (has('surety')) d.surety = epfEzText_(g.surety, 30, 'Surety Member ID').toUpperCase();
  if (d.kind === 'DEPOSIT') { d.mode = 'TERM'; if (d.months > EPF_EZ_DEPOSIT_MONTHS_) d.months = 0; }
  if (has('slip') && d.slip && d.slip.url) {
    const s = g.slip || {}, before = Object.assign({}, d.slip);
    if (s.name != null) d.slip.name = epfEzText_(s.name, 120, 'Name');
    if (s.designation != null) d.slip.designation = epfEzText_(s.designation, 80, 'Designation');
    ['gross', 'deduction', 'net'].forEach(function (k) { if (s[k] != null) { const n = Number(s[k]); if (!(n >= 0) || n > 1000000) throw new Error('Check the amounts of the salary slip.'); d.slip[k] = epfEzRound_(n); } });
    if (s.level != null || s.cell != null) {
      const basic = epfSeventhCpcMatrixPay_(s.level, s.cell);
      if (!basic) throw new Error('This pay level and cell are not in the 7th CPC pay matrix.');
      d.slip.level = String(s.level).toUpperCase(); d.slip.cell = Number(s.cell); d.slip.basic = basic;
    }
    if (d.slip.gross && Math.abs(d.slip.gross - d.slip.deduction - d.slip.net) > 0.01) throw new Error('Gross less deductions is not the net salary. Check the three amounts.');
    d.slip.changes = d.slip.changes || {};
    ['name', 'designation', 'level', 'cell', 'gross', 'deduction', 'net'].forEach(function (k) { if (String(before[k]) !== String(d.slip[k])) d.slip.changes[k] = { read: Object.prototype.hasOwnProperty.call(d.slip.changes, k) ? d.slip.changes[k].read : before[k], now: d.slip[k] }; });
  }
  return d;
}

function epfEasyLoanSave(token, given) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    lock.waitLock(15000); locked = true;
    const s = epfEzContext_(token);
    const d = epfEzClean_(JSON.parse(JSON.stringify(s.d)), given);
    if (!d.kind && !s.draft && !Object.keys(d).length) throw new Error('Choose the kind of loan.');
    if (d.surety && given && Object.prototype.hasOwnProperty.call(given, 'surety')) { const c = epfEzSuretyCheck_(s.memberId, d.surety); if (!c.ok) throw new Error(c.why); d.surety = c.id; }
    if (d.special === 'Yes' && Number(d.amount) > 0 && d.kind !== 'REGULAR') d.special = 'No';
    const now = new Date();
    if (s.draft) epfEzWrite_(s.id, { 'Details JSON': JSON.stringify(d) });
    else { epfEzTable_(); epfAppendRecordUnlocked_(EPF_EZ_DRAFTS_, { 'Application ID': 'LA-' + Utilities.getUuid().substring(0, 8).toUpperCase(), 'Member ID': s.memberId, 'Status': 'OPEN', 'Details JSON': JSON.stringify(d), 'Created At': now, 'Updated At': now }); }
    return epfEzAnswer_(s.memberId, 'Saved.');
  } catch (error) { return { success: false, message: error.message || 'Your choice could not be saved.' }; }
  finally { if (locked) lock.releaseLock(); }
}

function epfEasyLoanSalarySlip(token, file) {
  try {
    const s = epfEzContext_(token);
    if (!s.draft) throw new Error('Choose the kind of loan first.');
    const url = epfSaveLoanSalarySlip_(file, s.memberId), m = String(url).match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})/);
    const slip = epfEzParseSlip_(m ? epfSafeCall_(function () { return epfOcrProofFileText_(m[1] || m[2]); }, '') : '');
    const member = epfGetMemberRecord_(s.memberId), recorded = epfPuIdText_(epfReadCell_(member, 'Employee ID')), want = epfPreviousMonthKey_(Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM'));
    // Another person's slip, or another month, is refused; an unread value is only asked for.
    if (slip.employeeId && /^[A-Z]{2}\d{15}$/.test(recorded) && slip.employeeId !== recorded) throw new Error('This salary slip belongs to another person: its EPF Employee ID is not the one on your Society record. Upload your own slip.');
    if (slip.month && slip.month !== want) throw new Error('This slip is for ' + epfMonthKeyLabel_(slip.month) + '. Upload the slip for ' + epfMonthKeyLabel_(want) + '.');
    const notes = [];
    if (!slip.month) notes.push('The month could not be read; the office checks it');
    if (!slip.employeeId) notes.push('The Employee ID could not be read; the office checks it');
    else if (!/^[A-Z]{2}\d{15}$/.test(recorded)) notes.push('No EPF Employee ID on the Society record; the slip shows ' + slip.employeeId);
    if (slip.name && epfNormalize_(slip.name) !== epfNormalize_(epfReadCell_(member, 'Full Name'))) notes.push('Name on the slip: ' + slip.name);
    const d = s.d;
    d.slip = Object.assign(slip, { month: slip.month || want, monthRead: !!slip.month, url: url, file: String(file.name || 'salary slip').slice(0, 80), notes: notes, changes: {} });
    epfEzWrite_(s.id, { 'Details JSON': JSON.stringify(d) });
    const unread = [['designation', 'designation'], ['basic', 'pay level'], ['gross', 'gross salary'], ['net', 'net salary']].filter(function (x) { return !slip[x[0]]; }).map(function (x) { return x[1]; });
    return epfEzAnswer_(s.memberId, unread.length ? 'The slip is saved. Not read: ' + unread.join(', ') + '. Please fill in.' : 'The slip is read. Check the details below.');
  } catch (error) { return { success: false, message: error.message || 'The salary slip could not be read.' }; }
}

/* ---------------- paying the fee ---------------- */

function epfEzPayingFee_(token, run) {
  const s = epfEzContext_(token);
  if (!s.draft) throw new Error('Open Smart Loan again and choose your loan first.');
  const v = epfEzView_(s.memberId);
  if (!v.fee || !(v.fee.due > 0)) throw new Error('No processing fee is due now.');
  EPF_EZ_PAYING_ = { id: s.id, memberId: s.memberId, kind: s.d.kind, amount: v.fee.due };
  try { return run(s, v.fee.due); } finally { EPF_EZ_PAYING_ = null; }
}

function epfEasyLoanReceipt(token, file) {
  try {
    return epfEzPayingFee_(token, function (s, due) {
      const r = epfPayRefuseAmount_(epfPayStoreReceipt_(s.memberId, Object.assign({}, file, { expected: due }), 'LOGIN'), due);
      if (!r.success) return { success: false, message: r.message };
      if (r.reason === 'AMOUNT') return { success: false, message: 'The receipt shows ' + epfPayRupees_(r.read.amount) + ', but the processing fee is ' + epfPayRupees_(due) + '. Upload the correct receipt.' };
      if (r.refused && r.reason !== 'UNCLEAR') return { success: false, message: r.title + '. ' + r.text };
      if (r.referenceUsed) return { success: false, message: 'This payment is already with the Society as ' + r.referenceUsed.pi + ' (same bank reference).' };
      return epfClientSafe_({ success: true, pi: r.pi, read: { amount: r.read.amount || '', date: r.read.date, reference: r.read.reference, mode: r.read.mode }, checks: r.checks, similar: epfPayPublicSimilar_(r.similar), payer: r.payer, payerName: r.payer === 'OTHER' ? r.payerName : '' });
    });
  } catch (error) { return { success: false, message: error.message || 'The receipt could not be read.' }; }
}

function epfEasyLoanPaid(token, data) {
  try {
    data = data || {};
    let answer = null;
    const memberId = epfEzPayingFee_(token, function (s, due) {
      answer = epfPaySubmit_({ memberId: s.memberId }, { pi: String(data.pi || '').trim() || epfPayTypedDraft_(s.memberId, ''), amount: due, paymentDate: data.paymentDate, paymentMode: data.paymentMode, reference: data.reference,
        consent: data.consent, payerConfirmed: data.payerConfirmed, separatePayment: data.separatePayment, primary: { purpose: 'FEE', amount: due, applicationId: s.id } }, 'FEE');
      return s.memberId;
    });
    if (!answer.success) return epfClientSafe_({ success: false, message: answer.message, similar: epfPayPublicSimilar_(answer.similar) });
    return epfEzAnswer_(memberId, 'Processing fee received as ' + answer.pi + '. The Society checks it against the bank.');
  } catch (error) { return { success: false, message: error.message || 'The payment could not be recorded.' }; }
}

/* ---------------- code and submission ---------------- */

function epfEzReady_(s) {
  if (!s.draft) throw new Error('This application is not open any more.');
  const v = epfEzView_(s.memberId);
  if (v.missing.length) throw new Error('Not yet ready: ' + v.missing[0].text);
  return v;
}
// The code is good only for exactly what was on the preview.
function epfEzSubmitKey_(s) { return 'EPF_EZ_CODE_' + epfHash_(s.memberId + '|' + s.id + '|' + JSON.stringify(s.d)).slice(0, 48); }

function epfEasyLoanCode(token) {
  try {
    const s = epfEzContext_(token); epfEzReady_(s);
    const member = epfGetMemberRecord_(s.memberId), email = String(epfReadCell_(member, 'Email ID') || '').trim();
    epfReserveOtpRequest_('EASY_LOAN', s.memberId);
    const code = epfNewOtpCode_(), salt = Utilities.getUuid();
    epfCache_().put(epfEzSubmitKey_(s), salt + ':' + epfHash_(salt + code), 600);
    epfSendSocietyEmail_({ now: true, to: email, subject: 'Code to submit your loan application ' + s.id, includePortalLink: false,
      body: 'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',\n\nYour code to submit loan application ' + s.id + ' is ' + code + '. It works for 10 minutes.\n\nBy entering it you confirm the loan details shown on the preview and agree to repay the loan as shown there. Do not give this code to anyone.' });
    return { success: true, message: 'A code was sent to ' + epfEzMask_(email) + '.' };
  } catch (error) { return { success: false, message: error.message || 'The code could not be sent.' }; }
}

function epfEasyLoanSubmit(token, code) {
  const lock = LockService.getScriptLock();
  let locked = false, id = '', memberId = '';
  try {
    lock.waitLock(20000); locked = true;
    const s = epfEzContext_(token); epfEzReady_(s); id = s.id; memberId = s.memberId;
    epfOtpCheckAttempts_('EASY_LOAN', memberId);
    const cache = epfCache_(), key = epfEzSubmitKey_(s), saved = String(cache.get(key) || '').split(':');
    if (saved.length !== 2) throw new Error('The code has ended, or something was changed after it. Ask for a new code.');
    if (epfHash_(saved[0] + String(code || '').trim()) !== saved[1]) { epfOtpFailed_('EASY_LOAN', memberId); throw new Error('This is not the code from the email. Check it and enter it again.'); }
    if (epfEzApplication_(id)) throw new Error('This application was already submitted.');
    const d = s.d, f = epfEzFigures_(memberId, d), e = f.eligibility, festival = d.kind === 'FESTIVAL', slip = d.slip || {}, special = d.special === 'Yes' && Number(d.amount) > f.max, relax = d.kind === 'REGULAR' && d.relaxOn === 'Yes';
    const parties = epfEzParties_(memberId, d), prior = epfEzPrior_(d), paid = epfEzFeePaid_(id), member = epfGetMemberRecord_(memberId), now = new Date(), none = 'Not needed for this loan';
    const changes = Object.keys(slip.changes || {}).map(function (k) { return k + ': read “' + (slip.changes[k].read || 'nothing') + '”, member gave “' + slip.changes[k].now + '”'; });
    const banks = festival ? none : d.banksHas === 'Yes' ? d.banks.map(function (b) { return b.bank + ' · ' + b.purpose + ' · ' + b.emi; }).join('; ') : 'No';
    const values = Object.assign({}, f.quote ? epfLoanPolicyFields_(f.quote) : {}, {
      'Application ID': id, 'Member ID': memberId, 'Applied Through': EPF_EZ_VIA_, 'Loan Type': EPF_EZ_TYPES_[d.kind], 'Loan Request Type': festival ? 'Fresh loan' : f.type, 'Application Date': now, 'Application Status': 'PENDING_SOCIETY_SCRUTINY',
      'Loan Purpose': festival ? 'Not applicable – Festival Advance' : epfEzPurpose_(d), 'Requested Loan Amount': festival ? EPF_EZ_FESTIVAL_.principal : f.requested, 'New Money Asked': festival ? EPF_EZ_FESTIVAL_.principal : f.newMoney,
      'Repayment Period (Months)': festival ? 1 : f.months, 'Repayment Calculation Mode': festival ? 'One-time, day 45 to 48' : d.mode === 'EMI' && d.kind !== 'DEPOSIT' ? 'Monthly EMI amount' : 'Term (months)', 'Requested EMI Amount': !festival && d.mode === 'EMI' ? f.emi : '', 'Calculated Monthly EMI': festival ? '' : f.emi,
      'Repayment Product Terms': festival ? 'Fixed ₹23,456 principal; one-time repayment of ₹24,000 between day 45 and day 48 after disbursement.' : d.kind === 'DEPOSIT' ? 'Loan against the member’s fixed deposit, up to 90 %. One payment within ' + epfEzMonthWords_(f.months) + ' from the disbursement, ' + (d.repayFrom === 'DEPOSIT' ? 'taken from the deposit on the last day' : 'paid by the member') + '; if not repaid by then, adjusted with the deposit.' : '',
      'EMI Due Day': d.kind === 'REGULAR' ? epfEzEmiDay_(d) : '',
      'Deposit Loan Repaid From': d.kind === 'DEPOSIT' ? d.repayFrom : '',
      'Salary Month at Application': slip.month ? "'" + slip.month : '', 'Salary Slip URL': slip.url || '', 'Basic Salary at Application': slip.basic || '', '7th CPC Pay Level at Application': slip.level || '', '7th CPC Pay Cell at Application': slip.cell || '',
      'Basic Salary Selection Source': slip.basic ? 'Pay level read from the uploaded salary slip' + (slip.changes && (slip.changes.level || slip.changes.cell) ? ', corrected by the member' : '') : none,
      'Slip Reading': slip.url ? [slip.name && 'Name ' + slip.name, slip.employeeId && 'Employee ID ' + slip.employeeId, slip.designation && 'Designation ' + slip.designation, slip.gross && 'Gross ' + epfPayRupees_(slip.gross) + ', deductions ' + epfPayRupees_(slip.deduction) + ', net ' + epfPayRupees_(slip.net)].filter(Boolean).join(' · ') : '',
      'Slip Remarks': (slip.notes || []).concat(changes).join('; '), 'Employment Status': d.employment || 'In service', 'Monthly Pension Declared': d.employment === 'Retired' ? d.pension : '',
      'Pending Department Cases': festival ? none : d.caseHas === 'Yes' ? d.caseBrief + ' (present status: ' + d.caseState + ')' : 'No', 'Combined Case or Misappropriation Declaration': festival ? none : d.caseHas, 'Financial Misappropriation Declaration': festival ? none : d.caseHas === 'Yes' ? d.caseBrief : 'No',
      'Other Bank Loans and Purpose': banks, 'Earlier Service Declared': d.kind === 'REGULAR' && prior ? prior.words : '', 'Earlier Service Months': d.kind === 'REGULAR' && prior ? prior.months : '', 'Earlier Service Checked': d.kind === 'REGULAR' && prior ? 'NO' : '',
      'Special Loan Requested': special ? 'Yes' : 'No', 'Special Loan Justification': special ? epfEzReason_(d.specialReason, d.specialText) : '', 'Special Loan Status': special ? 'PENDING_ADMIN_REVIEW' : 'NOT_REQUESTED', 'Special Loan Requested Amount': special ? f.requested : '', 'Special Approvals Needed': special ? 2 : '',
      'Eligibility Relaxation Requested': relax ? 'Yes' : 'No', 'Eligibility Relaxation Categories': relax ? d.relax.join('; ') : '', 'Eligibility Relaxation Reason': relax ? epfEzReason_(d.relaxReason, d.relaxText) : '', 'Eligibility Relaxation Status': relax ? 'PENDING_ADMIN_REVIEW' : 'NOT_REQUESTED',
      'Eligibility Amount': e.eligibleAmount, 'Gross Eligibility at Application': e.grossEligibleAmount, 'Net Eligibility at Application': e.eligibleAmount, 'Existing Loan Outstanding at Application': f.owed || 0, 'Share Credit at Application': e.shareCredit, 'Existing Open Loans': e.openLoanCount,
      'Surety Member ID': parties.surety ? parties.surety.memberId : '', 'Surety Name': parties.surety ? parties.surety.name : none, 'Nominee Updated During Application': 'No', 'Processing Fee Paid With Application': festival ? 0 : paid.paid, 'Easy Loan Payments': paid.items.map(function (x) { return x.pi; }).join(', '),
      'Review Notes': 'Smart Loan: submitted with the email code' + (parties.surety ? ' after the surety confirmed and the nominee was informed.' : parties.nominee ? ' after the nominee was informed.' : '.') + (special ? ' Special provision asked.' : '') + (relax ? ' Relaxation asked.' : '') + (prior && d.kind === 'REGULAR' ? ' Check the proof of earlier service.' : '') });
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, Object.keys(values).concat(['Verification Remarks', 'Application PDF URL', 'Incomplete Details']));
    const consents = epfEnsureColumns_(APP_CONFIG.SHEETS.LOAN_CONSENTS, ['Consent Link Status', 'Consent Link Verified At', 'Consent Link Dispatch Status', 'Easy Loan Details Key']);
    const party = function (type, name, email, state, more) {
      epfAppendRecordUnlocked_(APP_CONFIG.SHEETS.LOAN_CONSENTS, Object.assign({ 'Consent ID': Utilities.getUuid(), 'Application ID': id, 'Applicant Member ID': memberId, 'Consent Type': type, 'Contact Name': name, 'Contact Email': email, 'Society Member ID': type === 'MEMBER' ? memberId : '',
        'Member Match Status': 'MATCHED', 'Consent Status': state, 'Consent Link Status': state, 'Created At': now }, more));
    };
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, values);
    party('MEMBER', String(epfReadCell_(member, 'Full Name') || ''), String(epfReadCell_(member, 'Email ID') || ''), 'CONSENT_VERIFIED', { 'Consent Method': 'EMAIL_CODE', 'Consent Verified At': now, 'Consent Link Verified At': now });
    if (!parties.surety) party('SURETY', none, '', 'NOT_REQUIRED', { 'Consent Method': 'NOT_REQUIRED' });
    if (!parties.nominee) party('NOMINEE', none, '', 'NOT_REQUIRED', { 'Consent Method': 'NOT_REQUIRED' });
    epfEzWrite_(id, { 'Status': 'SUBMITTED', 'Submitted At': now });
    cache.remove(key); epfOtpSucceeded_('EASY_LOAN', memberId);
  } catch (error) { return { success: false, message: error.message || 'The application could not be submitted.' }; }
  finally { if (locked) lock.releaseLock(); }
  // The application is in. What follows may fail without undoing it.
  epfCacheDirty_();
  epfSafeCall_(function () {
    const app = epfEzApplication_(id), p = epfEzParties_(memberId, { kind: epfEzKind_(epfReadCell_(app, 'Loan Type')), surety: epfReadCell_(app, 'Surety Member ID') });
    const pdf = epfCreateLoanApplicationConsentPdf_(app, epfGetMemberRecord_(memberId), p.nominee || { name: 'Not needed for this loan' }, p.surety || { name: 'Not needed for this loan' });
    const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
    epfSetRecordFields_(table, table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')).trim() === id; }), { 'Application PDF URL': pdf.getUrl() });
  }, null);
  epfSafeCall_(function () { epfSendSecretaryLoanApplicationNotice_(id); }, null);
  epfSafeCall_(function () {
    const member = epfGetMemberRecord_(memberId);
    epfSendSocietyEmail_({ to: String(epfReadCell_(member, 'Email ID')), subject: 'Loan application ' + id + ' submitted', body: 'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',\n\nYour loan application ' + id + ' is with the Society.\n\n' +
      JSON.parse(String(epfReadCell_(epfEzRow_(id), 'Consent Summary') || '[]')).map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\nFollow it under Smart Loan or Track Loan Application. The Society writes to you when it is decided.' });
  }, null);
  return epfEzAnswer_(memberId, 'Application ' + id + ' is submitted. The Society now checks it.');
}

function epfEasyLoanCancel(token) {
  try {
    const s = epfEzContext_(token);
    if (!s.draft) throw new Error('No application is open.');
    epfEzWrite_(s.id, { 'Status': 'CANCELLED' });
    return epfEzAnswer_(s.memberId, 'The application was cancelled.' + (epfEzFeePaid_(s.id).items.length ? ' Choose below what happens with the fee you paid.' : ''));
  } catch (error) { return { success: false, message: error.message || 'The application could not be cancelled.' }; }
}

/* ---------------- fee after a rejection or a cancelled application ---------------- */

// What can be given back for one application, worked out from the money itself.
function epfEzRefund_(row) {
  const id = String(epfReadCell_(row, 'Application ID')).trim(), memberId = String(epfReadCell_(row, 'Member ID')).trim(), status = String(epfReadCell_(row, 'Refund Status') || '').trim().toUpperCase();
  const app = epfEzApplication_(id), over = epfEzStatus_(row) === 'CANCELLED' || (app && ['rejected', 'duplicatevoid'].indexOf(epfNormalize_(epfReadCell_(app, 'Application Status'))) >= 0);
  const out = { id: id, memberId: memberId, status: status, choice: String(epfReadCell_(row, 'Refund Choice') || ''), note: String(epfReadCell_(row, 'Refund Note') || ''), amount: 0, waiting: 0, open: false };
  if (!over && !status) return out;
  const credits = epfEzFeeCredits_(id, memberId);
  out.credits = credits; out.amount = status ? epfEzRound_(epfReadCell_(row, 'Refund Amount')) : epfEzSum_(credits);
  out.waiting = epfEzFeePaid_(id).items.filter(function (x) { return x.state === 'WAITING'; }).reduce(function (s, x) { return s + x.amount; }, 0);
  out.open = !!over && !status && out.amount > 0;
  return out;
}

function epfEzPast_(memberId) {
  return epfEzRows_().filter(function (r) { return epfEzStatus_(r) !== 'OPEN' && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); }).slice(-6).reverse().map(function (r) {
    const id = String(epfReadCell_(r, 'Application ID')).trim(), app = epfEzApplication_(id), flag = app ? epfSafeCall_(function () { return epfFlagIndex_().any(id); }, '') : '', refund = epfEzRefund_(r), d = epfEzDetails_(r);
    const out = { id: id, flag: flag, kind: EPF_EZ_TYPES_[d.kind] || 'Loan', status: app ? epfLoanApplicationStatusCanonical_(epfReadCell_(app, 'Application Status')) : 'CANCELLED', reason: app ? String(epfReadCell_(app, 'Rejection Reason') || '') : '',
      refund: { open: refund.open, amount: refund.amount, waiting: refund.waiting, status: refund.status, note: refund.note } };
    if (refund.open) {
      const held = epfPpHeld_(memberId, 'SHARES'), full = epfPpDefaultFull_('SHARES', held.held + refund.amount), rest = epfShareRest_(full, held.held + refund.amount), loan = epfEzRunningLoan_(memberId);
      out.refund.shares = { shares: rest.shares, full: full, still: rest.still, text: epfShareRestText_(rest) }; out.refund.loan = loan ? String(epfReadCell_(loan, 'Loan Account ID')) : '';
    }
    return out;
  }).filter(function (x) { return x.status !== 'CANCELLED' || x.refund.open || x.refund.waiting || x.refund.status; });
}

function epfEzRunningLoan_(memberId) {
  return (epfSafeCall_(function () { return epfGetMemberLoans_(memberId); }, []) || []).find(function (r) { return !epfIsApartLoan_(r) && epfEzRound_(epfReadCell_(r, 'Outstanding Principal')) > 0; }) || null;
}

function epfEasyLoanRefund(token, applicationId, choice) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const memberId = epfRequireMember_(token).memberId, what = String(choice || '').toUpperCase();
    if (['SHARES', 'LOAN', 'BANK'].indexOf(what) < 0) throw new Error('Choose what happens with the fee.');
    lock.waitLock(20000); locked = true;
    const row = epfEzRow_(applicationId);
    if (!row || !epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) throw new Error('This application is not yours.');
    const r = epfEzRefund_(row), now = new Date(), user = { userId: 'PORTAL-AUTO' };
    if (r.status) throw new Error('This was already decided: ' + r.note);
    if (!r.open) throw new Error(r.waiting ? 'The fee is not yet found in the bank. You can choose once the Society has accepted it.' : 'No fee is left to give back for this application.');
    let note = '', journal = '', message = '';
    // Noted first: an answer lost on the way can never move the money twice.
    epfEzWrite_(r.id, { 'Refund Status': 'IN_PROGRESS', 'Refund Choice': what, 'Refund Amount': r.amount, 'Refund Chosen At': now, 'Refund Note': 'Being recorded' });
    try {
      if (what === 'BANK') {
        note = 'To be paid to the member’s bank account by the second administrator';
        message = epfPayRupees_(r.amount) + ' is with the second administrator, who pays it to your bank account.';
      } else if (what === 'SHARES') {
        const held = epfPpHeld_(memberId, 'SHARES'), full = epfPpDefaultFull_('SHARES', held.held + r.amount), rest = epfShareRest_(full, held.held + r.amount);
        journal = epfJournalPost_({ sourceType: 'EASY_LOAN_FEE_TO_SHARES', sourceId: 'EZREF-' + r.id, date: now, memberId: memberId, loanApplicationId: r.id, description: 'Processing fee of a closed application kept for shares, chosen by the member', paymentMode: 'Member credit', preparedBy: user.userId,
          lines: [{ accountName: 'Member Payment Credits - ' + EPF_EZ_FEE_HEAD_, debit: r.amount, credit: 0, description: 'Fee of application ' + r.id }, { accountName: 'Member Payment Credits - ' + held.head.category, debit: 0, credit: r.amount, description: 'Kept towards shares' }] }, true);
        epfConsumePaymentCredits_(memberId, EPF_EZ_FEE_HEAD_, 'EZREF-' + r.id, r.credits, user.userId);
        epfPpAddCredit_(user, memberId, { head: held.head, amount: r.amount, full: full, still: rest.still }, journal, '', 'Processing fee of application ' + r.id + ' moved to shares, chosen by the member');
        note = 'Moved to shares: ' + epfPayRupees_(r.amount) + ' kept towards ' + rest.shares + ' shares; still to pay ' + epfShareRestText_(rest);
        message = epfPayRupees_(r.amount) + ' is kept for your shares. For ' + rest.shares + ' shares, ' + epfPayRupees_(rest.still) + ' is still to be paid (' + epfShareRestText_(rest) + '). The shares count when all of it is paid.';
      } else {
        const loan = epfEzRunningLoan_(memberId);
        if (!loan) throw new Error('You have no running loan. Choose shares or your bank account.');
        const p = epfEzCreditToLoan_(memberId, r.id, String(epfReadCell_(loan, 'Loan Account ID')), r.credits, now, 'EZREF-' + r.id, user.userId, 'Processing fee of closed application ' + r.id + ', chosen by the member');
        journal = p.journal; note = 'Paid into loan ' + p.loan + ': interest ' + epfPayRupees_(p.interest) + ', principal ' + epfPayRupees_(p.principal);
        message = epfPayRupees_(r.amount) + ' is paid into your loan ' + p.loan + '. Principal left: ' + epfPayRupees_(p.left) + '.';
      }
    } catch (error) {
      // Nothing posted: the choice is open again. Something posted: the office looks at it.
      const posted = epfEzSum_(epfEzFeeCredits_(r.id, memberId)) < r.amount - 0.005 || epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.some(function (j) { return String(epfReadCell_(j, 'Source ID')).trim() === 'EZREF-' + r.id; });
      epfEzWrite_(r.id, posted ? { 'Refund Status': 'CHECK', 'Refund Note': 'Stopped part-way, the office checks it: ' + String(error.message).slice(0, 300) } : { 'Refund Status': '', 'Refund Choice': '', 'Refund Amount': '', 'Refund Chosen At': '', 'Refund Note': '' });
      throw error;
    }
    epfEzWrite_(r.id, { 'Refund Status': what === 'BANK' ? 'TO_PAY' : 'DONE', 'Refund Note': note, 'Refund Journal': journal });
    return epfEzAnswer_(memberId, message);
  } catch (error) { return { success: false, message: error.message || 'Your choice could not be recorded.' }; }
  finally { if (locked) lock.releaseLock(); }
}

// Fee money kept for the member becomes a payment on a loan: interest first, then principal.
function epfEzCreditToLoan_(memberId, applicationId, loanId, credits, date, sourceId, userId, words) {
  const amount = epfEzSum_(credits), day = Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  const a = epfPostLoanPayment_(sourceId, memberId, { paymentType: 'Part Payment of Loan', paymentDate: day, amount: amount, loanAccountId: loanId, paymentMode: 'Member credit', reference: applicationId }, sourceId, userId);
  const interest = epfEzRound_(a.interestPaid), principal = epfEzRound_(amount - interest);
  const lines = [{ accountName: 'Member Payment Credits - ' + EPF_EZ_FEE_HEAD_, debit: amount, credit: 0, description: words }];
  if (interest > 0) lines.push({ accountName: 'Interest Income', debit: 0, credit: interest, description: 'Interest on loan' });
  if (principal > 0) lines.push({ accountName: 'Loans Receivable', debit: 0, credit: principal, description: 'Loan principal' });
  const journal = epfJournalPost_({ sourceType: 'EASY_LOAN_FEE_TO_LOAN', sourceId: sourceId, date: date, memberId: memberId, loanAccountId: loanId, loanApplicationId: applicationId, description: words, paymentMode: 'Member credit', preparedBy: userId, lines: lines });
  epfConsumePaymentCredits_(memberId, EPF_EZ_FEE_HEAD_, sourceId, credits, userId);
  if (a.transactionId) epfSafeCall_(function () { epfSetAccountingStatus_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Transaction ID', a.transactionId, 'POSTED', journal); }, null);
  return { journal: journal, loan: loanId, interest: interest, principal: principal, left: a.outstandingPrincipal, amount: amount };
}

/* ---------------- the administrators ---------------- */

// Loan application list: what the office needs to know beyond the ordinary card.
function epfEzAdminInfo_(app) {
  if (!epfEzIs_(app)) return null;
  const id = String(epfReadCell_(app, 'Application ID')).trim(), cell = function (n) { const v = epfReadCell_(app, n); return v == null ? '' : String(v); };
  const paid = epfEzFeePaid_(id), rows = [];
  const add = function (label, value) { if (value) rows.push([label, value]); };
  add('New money asked', epfPayRupees_(cell('New Money Asked')));
  add('Salary slip', cell('Slip Reading')); add('Look at', cell('Slip Remarks'));
  add('Service status', cell('Employment Status') + (Number(cell('Monthly Pension Declared')) ? ', pension ' + epfPayRupees_(cell('Monthly Pension Declared')) + ' a month' : ''));
  add('Earlier service', cell('Earlier Service Declared') + (cell('Earlier Service Checked') === 'YES' ? ' – checked: ' + cell('Earlier Service Note') : cell('Earlier Service Declared') ? ' – proof not checked yet' : ''));
  add('Processing fee paid', paid.items.map(function (x) { return epfPayRupees_(x.amount) + ' on ' + x.date + ' (' + x.pi + ', ' + (x.state === 'VERIFIED' ? 'accepted' : x.state === 'WAITING' ? 'waiting in Payment Verification' : 'sent back to the member') + ')'; }).join('; '));
  const status = epfNormalize_(cell('Application Status'));
  return { rows: rows, checkService: !!cell('Earlier Service Declared') && cell('Earlier Service Checked') !== 'YES' && ['pendingsocietyscrutiny', 'incompletedetails'].indexOf(status) >= 0, verifiedBy: cell('Verified By'), kind: epfEzKind_(cell('Loan Type')) };
}

function epfAdminEasyLoanService(token, applicationId, note) {
  try {
    const admin = epfRequireAdmin_(token), text = epfEzText_(note, 300, 'What you checked');
    if (text.length < 5) throw new Error('Write which proof you saw (relieving order, service certificate, …).');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Earlier Service Checked', 'Earlier Service Note']);
    const app = table.records.find(function (r) { return String(epfReadCell_(r, 'Application ID')).trim() === String(applicationId).trim(); });
    if (!app || !epfEzIs_(app) || !epfReadCell_(app, 'Earlier Service Declared')) throw new Error('No earlier service is declared on this application.');
    epfSetRecordFields_(table, app, { 'Earlier Service Checked': 'YES', 'Earlier Service Note': text + ' (' + admin.userId + ', ' + epfEzStamp_(new Date()) + ')' });
    return { success: true, message: 'Earlier service noted as checked. The application can be verified now.' };
  } catch (error) { return { success: false, message: error.message || 'This could not be saved.' }; }
}

// A Smart Loan is paid out by another administrator than the one who sanctioned it.
function epfEzCheckDisburser_(application, admin) {
  if (!epfEzIs_(application)) return;
  const by = String(epfReadCell_(application, 'Processed By') || epfReadCell_(application, 'Verified By') || '').trim(), first = String(epfReadCell_(application, 'Verified By') || '').trim();
  if (!first) throw new Error('Smart Loan: the first administrator verifies this application, then a second administrator pays it out.');
  const me = epfNormalize_(admin.userId);
  if (me === epfNormalize_(first) || me === epfNormalize_(by)) throw new Error('Smart Loan: you verified or sanctioned this application. A second administrator reviews it and pays it out.');
}

// Fee paid on a larger request than the one sanctioned: the rest goes into the new loan account.
function epfEzExcessFee_(applicationId, memberId, loanAccountId, date, userId) {
  const app = epfEzApplication_(applicationId);
  if (!app || !epfEzIs_(app)) return '';
  const credits = epfEzFeeCredits_(applicationId, memberId);
  if (!credits.length) return '';
  try {
    const p = epfEzCreditToLoan_(memberId, applicationId, loanAccountId, credits, date, 'EZFEE-' + applicationId, userId, 'Processing fee paid beyond the fee of the sanctioned amount, application ' + applicationId);
    return ' ' + epfPayRupees_(p.amount) + ' of the processing fee was more than needed and is paid into the loan.';
  } catch (error) { return ' The processing fee paid in excess (' + epfPayRupees_(epfEzSum_(credits)) + ') could not be put on the loan: ' + error.message; }
}

function epfEzRejectText_(applicationId, memberId) {
  const app = epfEzApplication_(applicationId);
  if (!app || !epfEzIs_(app) || !epfEzFeePaid_(applicationId).items.length) return '';
  return '\n\nProcessing fee\nYou paid ' + epfPayRupees_(epfEzFeePaid_(applicationId).paid || 0) + ' with this application. Open Smart Loan in the portal and choose what happens with it: keep it for shares, ' + (epfEzRunningLoan_(memberId) ? 'pay it into your running loan, ' : '') + 'or have it paid back to your bank account.';
}

// Opened again for a second look: a refund that was only asked for is called off.
function epfEzReopened_(applicationId) {
  const row = epfEzRow_(applicationId);
  if (!row) return '';
  const status = String(epfReadCell_(row, 'Refund Status') || '').trim().toUpperCase();
  if (status === 'TO_PAY') { epfEzWrite_(applicationId, { 'Refund Status': '', 'Refund Choice': '', 'Refund Amount': '', 'Refund Chosen At': '', 'Refund Note': '' }); return ' The refund of the fee, not yet paid, was called off.'; }
  return status ? ' The fee of this application was already given back; it is asked again with the sanction letter.' : '';
}

function epfEzRefundsToPay_() { return epfEzRows_().filter(function (r) { return ['TO_PAY', 'CHECK', 'IN_PROGRESS'].indexOf(String(epfReadCell_(r, 'Refund Status') || '').trim().toUpperCase()) >= 0; }); }

function epfAdminEasyLoanRefunds(token) {
  try {
    const admin = epfRequireAdmin_(token);
    const rows = epfEzRows_().filter(function (r) { return epfReadCell_(r, 'Refund Status'); }).reverse().slice(0, 100).map(function (r) {
      const id = String(epfReadCell_(r, 'Application ID')).trim(), memberId = String(epfReadCell_(r, 'Member ID')).trim(), member = epfGetMemberRecord_(memberId), app = epfEzApplication_(id), by = String(app && epfReadCell_(app, 'Rejected By') || '');
      const account = String(member && (epfReadCell_(member, 'Bank Account Number') || epfReadCell_(member, 'Account Number')) || '').trim();
      return { id: id, memberId: memberId, name: String(member && epfReadCell_(member, 'Full Name') || ''), amount: epfEzRound_(epfReadCell_(r, 'Refund Amount')), status: String(epfReadCell_(r, 'Refund Status')).toUpperCase(), choice: String(epfReadCell_(r, 'Refund Choice') || ''),
        note: String(epfReadCell_(r, 'Refund Note') || ''), chosen: epfPayDay_(epfReadCell_(r, 'Refund Chosen At')), reason: String(app && epfReadCell_(app, 'Rejection Reason') || (app ? '' : 'Cancelled by the member before submitting')), rejectedBy: by, mine: !!by && epfNormalize_(by) === epfNormalize_(admin.userId),
        bank: [String(member && epfReadCell_(member, 'Bank Name') || ''), account, String(member && epfReadCell_(member, 'IFSC Code') || '')].filter(Boolean).join(' · ') };
    });
    return epfClientSafe_({ success: true, rows: rows });
  } catch (error) { return { success: false, message: error.message || 'The refunds could not be loaded.' }; }
}

function epfAdminEasyLoanRefundPaid(token, applicationId, data) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const admin = epfRequireAdmin_(token), g = data || {}, reference = epfEzText_(g.reference, 80, 'Bank reference'), date = epfParseLoanDate_(g.date);
    if (reference.length < 4) throw new Error('Enter the bank or cheque reference of the refund.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(g.date || '')) || !date || date > new Date()) throw new Error('Choose the date the refund was paid (not after today).');
    lock.waitLock(20000); locked = true;
    const row = epfEzRow_(applicationId), r = row && epfEzRefund_(row);
    if (!r || r.status !== 'TO_PAY') throw new Error('This refund is not waiting to be paid.');
    const app = epfEzApplication_(r.id), by = String(app && epfReadCell_(app, 'Rejected By') || '');
    if (by && epfNormalize_(by) === epfNormalize_(admin.userId)) throw new Error('You rejected this application. A second administrator pays the refund.');
    if (Math.abs(epfEzSum_(r.credits) - r.amount) > 0.005) throw new Error('The money kept for this member changed. Check Member Payment Credits before paying.');
    const journal = epfJournalPost_({ sourceType: 'EASY_LOAN_FEE_REFUND', sourceId: 'EZREF-' + r.id, date: date, memberId: r.memberId, loanApplicationId: r.id, description: 'Processing fee of a closed loan application paid back to the member', paymentMode: 'Bank transfer', reference: reference, preparedBy: admin.userId,
      lines: [{ accountName: 'Member Payment Credits - ' + EPF_EZ_FEE_HEAD_, debit: r.amount, credit: 0, description: 'Fee of application ' + r.id }, { accountName: 'Punjab National Bank', debit: 0, credit: r.amount, description: 'Paid back to the member' }] }, true);
    epfConsumePaymentCredits_(r.memberId, EPF_EZ_FEE_HEAD_, 'EZREF-' + r.id, r.credits, admin.userId);
    epfEzWrite_(r.id, { 'Refund Status': 'DONE', 'Refund Journal': journal, 'Refund Given By': admin.userId, 'Refund Given At': new Date(), 'Refund Note': 'Paid to the member’s bank account on ' + epfEzStamp_(date) + ', reference ' + reference });
    const member = epfGetMemberRecord_(r.memberId), email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
    if (email) epfSafeCall_(function () { epfSendSocietyEmail_({ to: email, subject: 'Processing fee paid back – ' + r.id, body: 'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',\n\nThe processing fee of ' + epfPayRupees_(r.amount) + ' for application ' + r.id + ' was paid to your bank account on ' + epfEzStamp_(date) + ' (reference ' + reference + ').' }); }, null);
    return { success: true, message: 'Refund of ' + epfPayRupees_(r.amount) + ' recorded.' };
  } catch (error) { return { success: false, message: error.message || 'The refund could not be recorded.' }; }
  finally { if (locked) lock.releaseLock(); }
}
