// Additive policy for new applications only. Existing loan schedules are not rewritten.
const EPF_LOAN_POLICY_VERSION_ = '2026-12-10';

function epfPolicyDay_(value) {
  if (!value) return null;
  const text = String(value);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value);
  if (isNaN(d.getTime())) return null;
  if (match && (d.getMonth() !== Number(match[2]) - 1 || d.getDate() !== Number(match[3]))) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function epfPolicyRequestType_(outstanding, latest, today) {
  if (!(Number(outstanding) > 0)) return {type:'Fresh loan', withinSixMonths:false, reason:'No regular-loan outstanding.', latestLoanDate:epfPolicyDay_(latest)};
  const now = epfPolicyDay_(today || new Date()), date = epfPolicyDay_(latest);
  if (!date || date > now) return {type:'Society verification required', withinSixMonths:false, latestLoanDate:null, reason:'The latest regular-loan availed date is missing, invalid or in the future. The Society must verify it before deciding Additional or Rebond.'};
  const cutoff = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  cutoff.setDate(Math.min(now.getDate(), new Date(cutoff.getFullYear(), cutoff.getMonth() + 1, 0).getDate()));
  const within = date >= cutoff;
  return {type:within ? 'Additional loan' : 'Rebond / Refinance', withinSixMonths:within, latestLoanDate:date, reason:within ? 'Latest regular loan was availed within six calendar months.' : 'Latest regular loan was availed more than six calendar months ago.'};
}

function epfLoanRebondLimit_(eligibility) {
  const e=eligibility||{};
  const total=Math.max(0,Number(e.existingRegularOutstanding)||0);
  const same=e.existingSameTypePrincipal==null?total:Math.max(0,Number(e.existingSameTypePrincipal)||0);
  return Math.max(0,Math.min(1000000,Number(e.grossEligibleAmount)||0)-Math.max(0,total-same));
}
function epfLoanPolicyQuote_(eligibility, requestedAmount, sanctionedAmount, repayment, rebondApprovedAtSanction) {
  const e = eligibility || {}, requested = Number(requestedAmount) || 0;
  const type = String(e.loanRequestType || 'Society verification required');
  const totalOutstanding = Math.max(0, Number(e.existingRegularOutstanding) || 0);
  const outstanding = e.existingSameTypePrincipal == null ? totalOutstanding : Math.max(0, Number(e.existingSameTypePrincipal) || 0);
  const gross = Math.max(0, Math.min(1000000, Number(e.grossEligibleAmount) || 0));
  const room = Math.max(0, gross - totalOutstanding);
  const automaticRebond = type === 'Rebond / Refinance';
  const hasRebondDecision = rebondApprovedAtSanction !== undefined && rebondApprovedAtSanction !== null && String(rebondApprovedAtSanction) !== '';
  const rebond = automaticRebond && (hasRebondDecision ? String(rebondApprovedAtSanction).toLowerCase() === 'yes' || rebondApprovedAtSanction === true : true);
  const additional = type === 'Additional loan' || (automaticRebond && !rebond);
  const effectiveRequestType = automaticRebond && !rebond ? 'Additional loan (Rebond not approved)' : type;
  const knownType = ['Fresh loan','Rebond / Refinance','Additional loan'].indexOf(type) >= 0;
  const specialRequested = e.specialLoanRequested === true || String(e.specialLoanRequested || '').toLowerCase() === 'true';
  const specialApproved = String(e.specialLoanStatus || '').toUpperCase() === 'APPROVED';
  const approvedSpecialLimit = specialApproved ? Math.min(1500000, Math.max(0, Number(e.specialLoanApprovedAmount) || 0)) : 0;
  const normalLimit = rebond ? epfLoanRebondLimit_(e) : room;
  // A member may request a higher amount only through the explicitly marked
  // special route. It remains subject to an administrator's recorded approval.
  // Special Loan approval may exceed ordinary salary/retirement limits, but it
  // cannot relax the Society share-based ceiling or the existing balance.
  const shareCeiling = Math.max(0, Number(e.shareLimit) || 0);
  const deduction = rebond ? Math.max(0, totalOutstanding - outstanding) : totalOutstanding;
  const specialRequestLimit = Math.max(0, Math.min(1500000, shareCeiling) - deduction);
  const specialPending = specialRequested && !specialApproved;
  const limit = specialApproved ? Math.min(approvedSpecialLimit, specialRequestLimit) : (specialRequested ? specialRequestLimit : normalLimit);
  // The administrator's sanction can match the exact rupee eligibility balance;
  // the member's request itself still follows its existing ₹1,000 increment rule.
  const suggested = Math.floor(Math.min(Math.max(0, requested), limit));
  const approved = sanctionedAmount == null ? suggested : Number(sanctionedAmount);
  const errors = [];
  let review = (e.ineligibilityReasons || []).filter(function (reason) { return !/only one active Festival Advance/i.test(reason); });
  if (!knownType) review.push(e.loanRequestReason || 'Verify the latest regular-loan availed date.');
  // The member may ASK for more than the shares support (owner, 23-12-2026);
  // approval and sanction above the share ceiling still wait for more shares.
  const requestCeiling = specialRequested ? Math.max(0, 1500000 - deduction) : 1000000;
  if (requested && (!Number.isInteger(requested) || requested < 1000 || requested > requestCeiling || requested % 1000)) errors.push(specialRequested ? 'A request for special provision must be in multiples of ₹1,000 and within ₹15,00,000 in total with the existing loan.' : 'Enter a requested amount in multiples of ₹1,000, up to ₹10,00,000.');
  if (specialRequested && !String(e.specialLoanJustification || '').trim()) errors.push('Enter a justification for the special-loan request.');
  if (sanctionedAmount != null && (!Number.isInteger(approved) || approved <= 0 || approved > requested || approved > limit || (!specialApproved && approved > normalLimit))) errors.push(specialApproved ? 'The sanctioned amount must be within the special amount approved by the administrator, the member request, and the ₹15,00,000 ceiling.' : 'The administrator’s sanctioned amount must be within the request and verified eligibility. A special request must be explicitly approved before sanction.');
  if (specialRequested && !specialApproved && requested > normalLimit) review.push('Special-loan request exceeds ordinary eligibility and requires explicit administrator approval before sanction.');
  if (specialPending && requested > specialRequestLimit) review.push('The member’s shares support up to ₹' + Math.floor(specialRequestLimit).toLocaleString('en-IN') + '. More shares are needed before a higher amount can be approved or sanctioned; the share limit cannot be relaxed.');
  if (rebond && requested > 0 && requested <= outstanding) errors.push('The requested Rebond total must exceed the existing regular-loan outstanding.');
  if (rebond && approved > 0 && approved <= outstanding && !(specialPending && sanctionedAmount == null)) errors.push('The sanctioned Rebond total must exceed the existing regular-loan outstanding.');
  const cash = Math.max(0, rebond ? approved - outstanding : approved);
  const consolidated = requested > 0 && approved > 0 ? (rebond ? Math.max(approved, outstanding) : outstanding + approved) : outstanding;
  let monthly = 0, repaymentMonths = null, repaymentConflict = false;
  const feeBasis = rebond ? approved : cash;
  const fee = feeBasis > 0 ? Math.ceil(feeBasis / 100000) * 100 : 0;
  // A member's request does not grant the higher spell cap. Only an
  // administrator's recorded approval changes the ₹5 lakh default.
  const perSpellCap = specialApproved ? 800000 : 500000;
  const first = Math.min(perSpellCap, cash), remaining = Math.max(0, cash - first);
  const maxMonths = e.monthsToRetirement == null ? null : Math.min(84, Math.max(0, Number(e.monthsToRetirement) - 1));
  // Preserve the existing EMI formulas, interest and retirement/term limits.
  // Only the principal basis changes: never add a second EMI for the old balance.
  const terms = repayment || {}, mode = terms.mode || 'Term (months)';
  const annualRate = e.annualInterestRate == null ? 8 : Number(e.annualInterestRate);
  if (requested > 0 && cash > 0 && knownType) {
    try {
      if (!(maxMonths > 0)) throw new Error('A valid retirement date is required to calculate repayment.');
      if (mode === 'Monthly EMI amount' && e.oneTimeRepayment) throw new Error('A loan against deposit is repaid in one payment. Choose the period of 1, 2 or 3 months.');
      if (mode === 'Monthly EMI amount') {
        const plan = epfLoanPlanFromEmi_(consolidated, annualRate, Number(terms.emi), maxMonths);
        monthly = plan.emi; repaymentMonths = plan.months;
      } else if (mode === 'Term (months)') {
        const months = Number(terms.months);
        if (!Number.isInteger(months) || months < 1 || months > maxMonths) throw new Error('Choose a repayment period of 1 to ' + maxMonths + ' months' + (e.oneTimeRepayment ? ' (loan against deposit).' : ' under the existing retirement rule.'));
        monthly = e.oneTimeRepayment ? epfEzOnePayment_(approved, annualRate, months) : epfRoundedLoanEmi_(consolidated, annualRate, months); repaymentMonths = months;
      } else throw new Error('Choose the existing repayment preference: term or monthly EMI.');
    } catch (error) { repaymentConflict = true; review.push(error.message); }
  }
  const overSpecialCap = consolidated + Math.max(0,totalOutstanding-outstanding) > 1500000;
  if (specialApproved && overSpecialCap) errors.push('The consolidated loan exposure cannot exceed ₹15,00,000, including existing regular-loan outstanding.');
  return {version:EPF_LOAN_POLICY_VERSION_, requestType:type, effectiveRequestType:effectiveRequestType, rebondApprovedAtSanction:rebond ? 'Yes' : 'No', rebondAmountApplied:rebond ? Math.min(outstanding, approved) : 0, requestTreatment:rebond ? 'Rebond / refinance: sanctioned total includes the existing balance.' : (additional ? 'Additional sanction: new money is limited to available eligibility. The existing regular-loan principal (PLAN loan, any loan type) is carried into the PLAN account for the revised EMI schedule.' : 'Fresh loan: no existing balance is deducted from the sanctioned amount.'), requestedAmount:requested, existingPrincipalOutstanding:outstanding, principalAsOfDate:e.regularPrincipalAsOfDate || '', grossEligibility:gross, existingOutstanding:outstanding, availableAdditional:room, requestLimit:limit, suggestedSanction:suggested, adjustmentRequired:sanctionedAmount != null && Number(sanctionedAmount) > limit && !specialApproved, adjustedSanctionAmount:suggested, sanctionedAmount:approved, consolidatedAmount:consolidated, approvedNewMoney:cash, monthlyEmi:monthly, processingFeeBasis:feeBasis, processingFee:fee, perSpellCap:perSpellCap, firstSpell:first, remainingAmount:remaining, secondSpellBlocked:remaining > perSpellCap, waitDays:30, specialLoanRequested:specialRequested, specialLoanApproved:specialApproved, reducedToEligibility:requested > normalLimit && !specialRequested, maximumRepaymentMonths:maxMonths, repaymentMonths:repaymentMonths, repaymentConflict:repaymentConflict, errors:errors, reviewReasons:Array.from(new Set(review))};
}

function epfLoanRelaxationFlag_(record, field) {
  return /^(yes|true|1)$/i.test(String(epfReadCell_(record, field) || '').trim());
}

function epfLoanRelaxationRequested_(record) {
  return epfLoanRelaxationFlag_(record, 'Eligibility Relaxation Requested');
}

function epfLoanRelaxationApproved_(record, category) {
  if (String(epfReadCell_(record, 'Eligibility Relaxation Status') || '').trim().toUpperCase() !== 'APPROVED') return false;
  return String(epfReadCell_(record, 'Eligibility Relaxation Categories') || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).indexOf(String(category || '').trim().toUpperCase()) >= 0;
}

// Apply only administrator-approved, explicitly selected relaxations. The
// verified share ceiling, salary ceiling, Society cap and existing principal
// deduction remain in force for every application.
function epfApplyApprovedLoanEligibilityRelaxations_(record, eligibility) {
  const e = eligibility || {};
  if (!record || String(epfReadCell_(record, 'Eligibility Relaxation Status') || '').trim().toUpperCase() !== 'APPROVED') return e;
  const categories = String(epfReadCell_(record, 'Eligibility Relaxation Categories') || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).filter(Boolean);
  if (categories.indexOf('SOCIETY_TENURE') >= 0 && categories.indexOf('EPFO_TENURE') >= 0) throw new Error('Society tenure and EPFO service tenure cannot both be relaxed for one application.');
  const reasons = (e.ineligibilityReasons || []).slice();
  if (categories.indexOf('SOCIETY_TENURE') >= 0 && Number(e.societyServiceMonths) < 12) {
    for (let i = reasons.length - 1; i >= 0; i -= 1) if (/at least one year of society membership/i.test(reasons[i])) reasons.splice(i, 1);
  }
  if (categories.indexOf('EPFO_TENURE') >= 0 && Number(e.epfoServiceMonths) < 24) {
    for (let i = reasons.length - 1; i >= 0; i -= 1) if (/at least two years of epfo service/i.test(reasons[i])) reasons.splice(i, 1);
  }
  if (categories.indexOf('REGULAR_ACCOUNT_LIMIT') >= 0 && Number(e.openLoanCount) >= 3) {
    for (let i = reasons.length - 1; i >= 0; i -= 1) if (/no more than three (?:approved\/open )?regular loan accounts/i.test(reasons[i])) reasons.splice(i, 1);
  }
  if (categories.indexOf('RETIREMENT_LIMIT') >= 0 && e.monthsToRetirement != null) {
    // The administrator may permit repayment beyond the current retirement
    // cut-off, but the ordinary 84-month maximum still applies.
    e.retirementLimit = Math.max(0, Number(e.shareLimit) || 0);
    e.grossEligibleAmount = Math.max(0, Math.floor(Math.min(e.retirementLimit, Number(e.salaryLimit) || 0, Number(e.societyLoanLimit) || 1000000, 1000000)));
    e.eligibleAmount = Math.max(0, e.grossEligibleAmount - (Number(e.existingRegularOutstanding) || 0));
    e.monthsToRetirement = Math.max(Number(e.monthsToRetirement) || 0, 85);
    if (e.grossEligibleAmount > 0) {
      for (let i = reasons.length - 1; i >= 0; i -= 1) if (/current share balance and remaining service do not provide a positive loan eligibility/i.test(reasons[i])) reasons.splice(i, 1);
    }
  }
  e.ineligibilityReasons = reasons;
  epfWsNote_(e);
  const baseMissing = !e.monthsToRetirement || e.epfoServiceMonths == null || e.societyServiceMonths == null || !(Number(e.basicSalary) > 0) || !!e.salaryMatrixMismatch || !(Number(e.shareCount) > 0) || !e.nomineeFound || !!e.missingData;
  const serviceIneligible = reasons.some(function (reason) { return /at least two years|at least one year/i.test(reason); });
  const zeroGrossEligibility = !(Number(e.grossEligibleAmount) > 0);
  const accountLimitBlocks = Number(e.openLoanCount) >= 3 && categories.indexOf('REGULAR_ACCOUNT_LIMIT') < 0;
  e.eligible = !baseMissing && !serviceIneligible && !zeroGrossEligibility && Number(e.eligibleAmount) > 0 && !accountLimitBlocks;
  return e;
}

function epfLoanPolicyFields_(quote) {
  return {'Loan Policy Version':quote.version, 'Loan Request Type':quote.requestType, 'Sanction Treatment':quote.effectiveRequestType, 'Rebond Approved at Sanction':quote.rebondApprovedAtSanction, 'Existing Balance Applied to Rebond':quote.rebondAmountApplied, 'Existing Regular-Loan Principal at Sanction':quote.existingPrincipalOutstanding, 'Principal Balance As Of Date':quote.principalAsOfDate, 'Consolidated Loan Amount':quote.consolidatedAmount, 'Approved New Money':quote.approvedNewMoney, 'Calculated Monthly EMI':quote.monthlyEmi, 'Processing Fee Basis Amount':quote.processingFeeBasis, 'Proposed First Spell Amount':quote.firstSpell, 'Proposed Second Spell Amount':quote.remainingAmount, 'Special Loan Requested':quote.specialLoanRequested ? 'Yes' : 'No', 'Special Loan Per Spell Cap':quote.perSpellCap, 'Repayment Policy Review':quote.repaymentConflict ? 'REQUIRED' : 'CLEAR', 'Repayment Policy Remarks':quote.reviewReasons.join('\n')};
}

// The version looks like a date, so Google Sheets stores it as a real date and
// it comes back as a Date (or dd-MMM-yyyy text), not as the text written.
function epfLoanPolicyRecord_(record) {
  const value = epfReadCell_(record, 'Loan Policy Version');
  if (!value) return false;
  if (String(value).trim() === EPF_LOAN_POLICY_VERSION_) return true;
  const date = value instanceof Date ? value : epfParseLoanDate_(value);
  return !!date && !isNaN(date.getTime()) && Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') === EPF_LOAN_POLICY_VERSION_;
}

function epfLoanCashSanction_(application) {
  if (epfIsFestivalLoan_(application)) return 23456;
  const sanctioned = Number(epfReadCell_(application, 'Sanctioned Amount')) || 0;
  if (!epfLoanPolicyRecord_(application)) return sanctioned;
  const cash = Number(epfReadCell_(application, 'Approved New Money'));
  if (!Number.isFinite(cash) || cash <= 0 || cash > sanctioned) throw new Error('The approved new-money amount must be verified in the sanction terms before disbursement.');
  return cash;
}

function epfLoanPolicyForRecord_(record, sanction, annualRate, repayment, rebondApprovedAtSanction) {
  const memberId = String(epfReadCell_(record, 'Member ID') || '');
  const e = epfCalculateLoanEligibility_(memberId, Number(epfReadCell_(record, 'Basic Salary at Application')) || undefined, String(epfReadCell_(record, 'Application ID') || ''));
  const decision = epfDetermineLoanRequestType_(memberId, e, epfReadCell_(record, 'Loan Type'));
  e.loanRequestType = decision.type; e.loanRequestReason = decision.reason;
  e.specialLoanRequested = String(epfReadCell_(record, 'Special Loan Requested') || '').toLowerCase() === 'yes';
  e.specialLoanJustification = String(epfReadCell_(record, 'Special Loan Justification') || '');
  e.specialLoanStatus = String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase();
  e.specialLoanApprovedAmount = Number(epfReadCell_(record, 'Special Loan Approved Amount')) || 0;
  epfApplyApprovedLoanEligibilityRelaxations_(record, e);
  if (annualRate != null) e.annualInterestRate = annualRate;
  return epfLoanPolicyQuote_(e, Number(epfReadCell_(record, 'Requested Loan Amount')), sanction, repayment || {mode:epfReadCell_(record, 'Repayment Calculation Mode'), months:epfReadCell_(record, 'Repayment Period (Months)'), emi:epfReadCell_(record, 'Requested EMI Amount')}, rebondApprovedAtSanction);
}

function epfAssertLoanPolicySanction_(record, sanction, annualRate, repayment, rebondApprovedAtSanction) {
  const q = epfLoanPolicyForRecord_(record, sanction, annualRate, repayment, rebondApprovedAtSanction);
  if (q.errors.length || q.reviewReasons.length) throw new Error(q.errors.concat(q.reviewReasons).join(' '));
  return q;
}

function epfGetLoanPolicyPreview(token, form) {
  try {
    const member = epfRequireMember_(token), data = form || {};
    let salary;
    if (data.payMatrixLevel || data.payMatrixCell) {
      salary = epfSeventhCpcMatrixPay_(String(data.payMatrixLevel || ''), String(data.payMatrixCell || ''));
      if (!(salary > 0)) throw new Error('Choose both a valid pay level and pay cell.');
    }
    const e = epfCalculateLoanEligibility_(member.memberId, salary);
    const d = epfDetermineLoanRequestType_(member.memberId, e, data.loanType);
    e.loanRequestType = d.type; e.loanRequestReason = d.reason;
    e.latestLoanAvailedDate = d.latestLoanDate ? epfDateInputValue_(d.latestLoanDate) : '';
    e.specialLoanRequested = String(data.specialLoanRequest || '').toLowerCase() === 'true';
    e.specialLoanJustification = String(data.specialLoanJustification || '').trim();
    const q = epfLoanPolicyQuote_(e, data.loanAmount, null, {mode:data.repaymentChoice, months:data.loanPeriod, emi:data.requestedEmiAmount});
    return JSON.parse(JSON.stringify({success:true, eligibility:e, quote:q}));
  } catch (error) { return {success:false, message:error.message || 'Eligibility could not be verified.'}; }
}

// Read-only, live preview for an administrator editing sanction terms.
// Saving the sanction continues through epfSaveSanctionDetails, which is authoritative.
function epfPreviewLoanSanctionCalculation(token, applicationId, form) {
  try {
    epfRequireAdmin_(token);
    const id = String(applicationId || '').trim();
    if (!id) throw new Error('Application ID is required.');
    const record = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (row) {
      return String(epfReadCell_(row, 'Application ID') || '').trim() === id;
    });
    if (!record) throw new Error('The loan application was not found in the Master Database.');
    if (epfIsFestivalLoan_(record)) return {success:true, festivalAdvance:true, message:'Festival Advance follows its existing separate amount and repayment rules.'};
    const data = form || {}, memberId = String(epfReadCell_(record, 'Member ID') || '').trim();
    const eligibility = epfCalculateLoanEligibility_(memberId, Number(epfReadCell_(record, 'Basic Salary at Application')) || undefined, id);
    const decision = epfDetermineLoanRequestType_(memberId, eligibility, epfReadCell_(record, 'Loan Type'));
    eligibility.loanRequestType = decision.type;
    eligibility.loanRequestReason = decision.reason;
    eligibility.latestLoanAvailedDate = decision.latestLoanDate ? epfDateInputValue_(decision.latestLoanDate) : '';
    eligibility.specialLoanRequested = String(epfReadCell_(record, 'Special Loan Requested') || '').toLowerCase() === 'yes';
    eligibility.specialLoanJustification = String(epfReadCell_(record, 'Special Loan Justification') || '');
    eligibility.specialLoanStatus = String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase();
    eligibility.specialLoanApprovedAmount = Number(epfReadCell_(record, 'Special Loan Approved Amount')) || 0;
    epfApplyApprovedLoanEligibilityRelaxations_(record, eligibility);
    if (Number(data.rate) > 0) eligibility.annualInterestRate = Number(data.rate);
    const requested = Number(epfReadCell_(record, 'Requested Loan Amount')) || Number(epfReadCell_(record, 'Loan Requested')) || 0;
    const repayment = {mode:String(data.repaymentMode || 'Term (months)'), months:data.months, emi:data.emiAmount};
    const rebond = String(data.rebondApprovedAtSanction || '').toLowerCase() === 'yes';
    const specialApproved = String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
    const specialLimit = Math.min(1500000, Number(epfReadCell_(record, 'Special Loan Approved Amount')) || 0);
    const ordinaryLimit = (decision.type === 'Rebond / Refinance' && rebond) ? epfLoanRebondLimit_(eligibility) : Number(eligibility.eligibleAmount) || 0;
    const sanctionLimit = specialApproved ? Math.min(specialLimit, 1500000) : Math.min(ordinaryLimit, 1000000);
    const enteredAmount = Number(data.amount) || 0;
    const adjustedAmount = enteredAmount > 0 && !specialApproved ? Math.min(enteredAmount, requested, sanctionLimit) : enteredAmount;
    const quote = epfLoanPolicyQuote_(eligibility, requested, adjustedAmount, repayment, rebond ? 'Yes' : 'No');
    quote.enteredSanctionAmount = enteredAmount;
    quote.adjustmentRequired = adjustedAmount > 0 && enteredAmount > adjustedAmount;
    quote.adjustedSanctionAmount = adjustedAmount;
    quote.adjustmentReason = quote.adjustmentRequired ? 'Rebond was not approved, so this is treated as an additional loan and capped at the exact remaining eligibility.' : '';
    return JSON.parse(JSON.stringify({success:true, festivalAdvance:false, eligibility:eligibility, quote:quote}));
  } catch (error) {
    return {success:false, message:error && error.message || 'The sanction calculation could not be prepared.'};
  }
}
