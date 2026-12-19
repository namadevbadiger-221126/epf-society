const EPF_LOAN_REMINDER_TZ = 'Asia/Kolkata';
const EPF_LOAN_REMINDER_LOG = 'Loan Email Reminder Log';

function epfEnsureLoanReminderLog_() {
  return epfEnsureColumns_(EPF_LOAN_REMINDER_LOG, ['Reminder Key','Reminder Type','Member ID','Loan Account ID','Financial Year','Due Date','Amount','Email','Sent At','Status','Details']);
}

function epfInstallLoanReminderTrigger() {
  const handler = 'epfRunDailyLoanAndShareReminders';
  ScriptApp.getProjectTriggers().filter(function (trigger) { return trigger.getHandlerFunction() === handler; }).forEach(function (trigger) { ScriptApp.deleteTrigger(trigger); });
  ScriptApp.newTrigger(handler).timeBased().atHour(8).everyDays(1).inTimezone(EPF_LOAN_REMINDER_TZ).create();
  return 'Daily loan and share reminder trigger installed. It will run under the account that installed it.';
}

function epfRunDailyLoanAndShareReminders() {
  const result = { emiEmails:0, shareEmails:0, festivalInvitations:0, errors:[] };
  try { result.emiEmails = epfSendDueLoanReminders_(); } catch (error) { result.errors.push('EMI reminders: ' + (error.message || error)); }
  try { result.shareEmails = epfSendMonthlyShareContributionReminders_(); } catch (error) { result.errors.push('Share reminders: ' + (error.message || error)); }
  try { result.festivalInvitations = epfSendFestivalAdvanceInvitations_(); } catch (error) { result.errors.push('Festival invitations: ' + (error.message || error)); }
  return result;
}

function epfReminderToday_() {
  const text = Utilities.formatDate(new Date(), EPF_LOAN_REMINDER_TZ, 'yyyy-MM-dd').split('-').map(Number);
  return new Date(text[0], text[1] - 1, text[2]);
}

function epfReminderMonthKey_(date) {
  return Utilities.formatDate(date, EPF_LOAN_REMINDER_TZ, 'yyyy-MM');
}

function epfReminderEmail_(key, type, memberId, loanAccountId, dueDate, amount, email, subject, body, details) {
  const log = epfEnsureLoanReminderLog_();
  const old = log.records.find(function (row) { return String(epfReadCell_(row, 'Reminder Key')) === key && epfNormalize_(epfReadCell_(row, 'Status')) === 'sent'; });
  if (old) return false;
  if (!email || String(email).indexOf('@') < 1) throw new Error('Member email is missing or invalid for ' + memberId + '.');
  epfSendSocietyEmail_({ to:String(email), subject:subject, body:body, name:'EPF Staff Co-operative Credit Society Limited' });
  epfAppendRecord_(EPF_LOAN_REMINDER_LOG, {
    'Reminder Key':key, 'Reminder Type':type, 'Member ID':memberId, 'Loan Account ID':loanAccountId || '',
    'Due Date':dueDate || '', 'Amount':amount || '', 'Email':email, 'Sent At':new Date(), 'Status':'SENT', 'Details':details || ''
  });
  return true;
}

function epfMemberLoanPaymentIntimationExists_(loan, monthKey, sourceData) {
  const accountId = String(epfReadCell_(loan, 'Loan Account ID')).trim();
  const memberId = String(epfReadCell_(loan, 'Member ID')).trim();
  const allocations = sourceData && Array.isArray(sourceData.allocations) ? sourceData.allocations : epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records;
  const intimations = sourceData && Array.isArray(sourceData.intimations) ? sourceData.intimations : epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records;
  const matching = allocations.filter(function (allocation) {
    return String(epfReadCell_(allocation, 'Loan Account ID')).trim() === accountId && String(epfReadCell_(allocation, 'Member ID')).trim() === memberId && ['loanemi','advanceemi'].indexOf(epfNormalize_(epfReadCell_(allocation, 'Payment Category'))) >= 0;
  });
  if (matching.some(function (allocation) {
    const row = intimations.find(function (item) { return String(epfReadCell_(item, 'Intimation ID')).trim() === String(epfReadCell_(allocation, 'Intimation ID')).trim(); });
    if (!row || ['pending','verified'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) < 0) return false;
    const submitted = epfReadCell_(row, 'Submitted Date') || epfReadCell_(row, 'Payment Date');
    return submitted && epfReminderMonthKey_(submitted instanceof Date ? submitted : new Date(submitted)) === monthKey;
  })) return true;
  const transactions = sourceData && Array.isArray(sourceData.transactions) ? sourceData.transactions : epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records;
  return transactions.some(function (row) {
    if (String(epfReadCell_(row, 'Loan Account ID')).trim() !== accountId || epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'verified') return false;
    if (!/emi|repayment/i.test(String(epfReadCell_(row, 'Transaction Type') || ''))) return false;
    const date = epfReadCell_(row, 'Transaction Date');
    return date && epfReminderMonthKey_(date instanceof Date ? date : new Date(date)) === monthKey;
  });
}

function epfSendDueLoanReminders_() {
  const today = epfReminderToday_();
  if (today.getDate() < 5) return 0;
  const monthKey = epfReminderMonthKey_(today);
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
  let sent = 0;
  loans.forEach(function (loan) {
    const accountId = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    if (epfNormalize_(epfReadCell_(loan, 'Loan Status')) !== 'active' || epfIsFestivalLoan_(loan)) return;
    const firstDue = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
    const dueDate = new Date(today.getFullYear(), today.getMonth(), 5);
    if (!firstDue || firstDue.getTime() > dueDate.getTime()) return;
    if (epfMemberLoanPaymentIntimationExists_(loan, monthKey)) return;
    const memberId = String(epfReadCell_(loan, 'Member ID') || '').trim();
    const member = epfGetMemberRecord_(memberId);
    const email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || '').trim();
    if (!email) return;
    const emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
    const principal = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Principal')) || 0);
    const annualRate = Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0;
    const emiInterest = Math.round(principal * annualRate / 1200 * 100) / 100;
    const emiPrincipal = Math.min(principal, Math.max(0, emi - emiInterest));
    const lateDays = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / 86400000));
    // The loan's contracted annual rate is applied to outstanding principal
    // from the day after the 5th. The user has specified a ₹100/day EMI late
    // fee; this is distinct from the post-disbursement document delay charge.
    const lateFeePerDay = 100;
    const lateFee = lateDays * lateFeePerDay;
    const lateInterest = lateDays ? Math.round(principal * annualRate / 100 / 365 * lateDays * 100) / 100 : 0;
    const arrearsInterest = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Interest')) || 0);
    const arrearsPenalty = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0);
    const amount = Math.round((emi + arrearsInterest + arrearsPenalty + lateInterest + lateFee) * 100) / 100;
    const serviceUrl = ScriptApp.getService().getUrl();
    if (!serviceUrl) throw new Error('Web app URL is unavailable.');
    const paymentLink = serviceUrl + '?loanEmi=1&loanAccountId=' + encodeURIComponent(accountId) + '&amount=' + encodeURIComponent(amount);
    const firstName = String(epfReadCell_(member, 'Full Name') || 'Member');
    const currentInterest = Math.round((emiInterest + lateInterest) * 100) / 100;
    const lateLines = lateDays ? '\nLate fee (' + lateDays + ' days × ₹' + lateFeePerDay.toLocaleString('en-IN') + '): ₹' + lateFee.toLocaleString('en-IN') : '';
    const body = 'Date: ' + Utilities.formatDate(today, EPF_LOAN_REMINDER_TZ, 'dd MMMM yyyy') + '\nLoan Account: ' + accountId + '\nDue date: ' + Utilities.formatDate(dueDate, EPF_LOAN_REMINDER_TZ, 'dd MMMM yyyy') + '\n\nDear ' + firstName + ',\n\nOur records show that the EMI intimation for this month has not yet been submitted. Please pay and submit the intimation through the Member Portal link below.\n\nScheduled EMI: ₹' + emi.toLocaleString('en-IN') + '\n  Principal component: ₹' + emiPrincipal.toLocaleString('en-IN') + '\n  Scheduled interest component: ₹' + emiInterest.toLocaleString('en-IN') + (lateDays ? '\n  Additional interest after due date: ₹' + lateInterest.toLocaleString('en-IN') + '\nCurrent-cycle interest through ' + Utilities.formatDate(today, EPF_LOAN_REMINDER_TZ, 'dd MMM yyyy') + ': ₹' + currentInterest.toLocaleString('en-IN') : '\nInterest through due date: ₹' + currentInterest.toLocaleString('en-IN')) + '\nOutstanding principal: ₹' + principal.toLocaleString('en-IN') + '\nEarlier outstanding interest / penalties: ₹' + (arrearsInterest + arrearsPenalty).toLocaleString('en-IN') + lateLines + '\nTotal requested intimation: ₹' + amount.toLocaleString('en-IN') + '\n\nSubmit EMI payment intimation: ' + paymentLink + '\n\nThis is a payment intimation request. The Society will verify the payment before issuing a receipt. If you have already submitted this month’s intimation, please disregard this reminder.\n\nFor EPF Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025';
    const key = 'EMI|' + accountId + '|' + monthKey;
    if (epfReminderEmail_(key, 'EMI', memberId, accountId, dueDate, amount, email, 'Loan EMI payment reminder – ' + accountId, body, 'One scheduled EMI reminder per month; administrator may send additional manual reminders.')) sent++;
  });
  return sent;
}

function epfRecentVerifiedShareAmount_(memberId, today, sourceTransactions) {
  const transactions = Array.isArray(sourceTransactions) ? sourceTransactions : epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, true).records;
  const start = new Date(today.getFullYear(), today.getMonth() - 12, today.getDate());
  const relevant = transactions.filter(function (row) {
    if (String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim()) return false;
    const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
    if (type !== 'purchase' && type.indexOf('contribution') < 0) return false;
    const verifiedBy = String(epfReadCell_(row, 'Verified By') || '').trim();
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    if (!verifiedBy && ['verified','approved','posted'].indexOf(status) < 0) return false;
    const dateValue = epfReadCell_(row, 'Transaction Date');
    const date = epfParseLoanDate_(dateValue);
    return date && date.getTime() >= start.getTime() && date.getTime() <= today.getTime();
  });
  const totalShares = relevant.reduce(function (sum, row) { return sum + Math.max(0, Number(epfReadCell_(row, 'Number of Shares')) || 0); }, 0);
  const latest = transactions.filter(function (row) {
    if (String(epfReadCell_(row, 'Member ID')).trim() !== String(memberId).trim()) return false;
    const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
    if (type !== 'purchase' && type.indexOf('contribution') < 0) return false;
    return Number(epfReadCell_(row, 'Number of Shares')) > 0 && epfParseLoanDate_(epfReadCell_(row, 'Transaction Date'));
  }).map(function (row) { return epfParseLoanDate_(epfReadCell_(row, 'Transaction Date')); }).sort(function (a,b) { return b-a; })[0] || null;
  const member = epfGetMemberRecord_(memberId);
  const admission = epfParseLoanDate_(member && (epfReadCell_(member, 'Society Admission Date') || epfReadCell_(member, 'Membership Date') || epfReadCell_(member, 'Date of Admission')));
  const monthsSinceLast = latest ? ((today.getFullYear() - latest.getFullYear()) * 12 + today.getMonth() - latest.getMonth()) : (admission ? ((today.getFullYear() - admission.getFullYear()) * 12 + today.getMonth() - admission.getMonth()) : 0);
  if (!totalShares && monthsSinceLast < 6) return { shares:0, monthsSinceLast:monthsSinceLast, hasHistory:!!latest };
  const averageMonthlyShares = totalShares / 12;
  const shares = Math.max(5, Math.ceil(averageMonthlyShares / 5) * 5);
  return { shares:shares, monthsSinceLast:monthsSinceLast, hasHistory:!!latest, fallbackAfterSixMonths:monthsSinceLast >= 6 };
}

function epfSharePaymentIntimationSubmitted_(memberId, monthKey) {
  const allocations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records;
  const intimations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records;
  return allocations.some(function (allocation) {
    if (String(epfReadCell_(allocation, 'Member ID')).trim() !== String(memberId).trim() || epfNormalize_(epfReadCell_(allocation, 'Payment Category')) !== 'sharecontribution') return false;
    const row = intimations.find(function (item) { return String(epfReadCell_(item, 'Intimation ID')).trim() === String(epfReadCell_(allocation, 'Intimation ID')).trim(); });
    if (!row || ['pending','verified'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) < 0) return false;
    const date = epfReadCell_(row, 'Submitted Date') || epfReadCell_(row, 'Payment Date');
    return date && epfReminderMonthKey_(date instanceof Date ? date : new Date(date)) === monthKey;
  });
}

function epfSendMonthlyShareContributionReminders_() {
  const today = epfReminderToday_();
  if (today.getDate() !== 5) return 0;
  const monthKey = epfReminderMonthKey_(today), serviceUrl = ScriptApp.getService().getUrl();
  if (!serviceUrl) throw new Error('Web app URL is unavailable.');
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  let sent = 0;
  members.forEach(function (member) {
    if (epfNormalize_(epfReadCell_(member, 'Membership Status')) !== 'active') return;
    const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
    const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
    if (!memberId || !email || epfSharePaymentIntimationSubmitted_(memberId, monthKey)) return;
    const history = epfRecentVerifiedShareAmount_(memberId, today);
    if (!(history.shares > 0)) return;
    const amount = history.shares * 105;
    const link = serviceUrl + '?shareContribution=1&shares=' + encodeURIComponent(history.shares);
    const name = String(epfReadCell_(member, 'Full Name') || 'Member');
    const monthlyAverage = (history.shares * 100).toLocaleString('en-IN');
    const body = 'Date: ' + Utilities.formatDate(today, EPF_LOAN_REMINDER_TZ, 'dd MMMM yyyy') + '\nMember ID: ' + memberId + '\n\nDear ' + name + ',\n\nThis is the Society’s monthly share-contribution reminder. Based on the average of your verified share contributions in the preceding 12 months, the requested contribution is ' + history.shares + ' shares (₹' + monthlyAverage + ' share value plus ₹' + (history.shares * 5).toLocaleString('en-IN') + ' share fee; total ₹' + amount.toLocaleString('en-IN') + ').\n' + (history.fallbackAfterSixMonths ? 'No verified share contribution has been recorded for at least six months. From the seventh month, a minimum contribution of five shares is required under the Society’s instruction.\n' : '') + '\nSubmit the payment intimation through the Member Portal: ' + link + '\n\nThe Society will verify the payment and update your share register. This email is a reminder and does not itself debit your account.\n\nFor EPF Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025';
    const key = 'SHARE|' + memberId + '|' + monthKey;
    if (epfReminderEmail_(key, 'SHARE', memberId, '', today, amount, email, 'Monthly share contribution reminder – ' + memberId, body, history.fallbackAfterSixMonths ? 'Six-month gap; minimum five-share rule applies.' : 'Based on average verified share contributions over the previous 12 months.')) sent++;
  });
  return sent;
}

function epfSendFestivalAdvanceInvitations_() {
  const today = epfReminderToday_();
  const fiscalYearStartYear = today.getMonth() >= 3 ? today.getFullYear() - 1 : today.getFullYear() - 2;
  const periodStart = new Date(fiscalYearStartYear, 3, 1);
  const periodEnd = new Date(fiscalYearStartYear + 1, 3, 1);
  if (today.getTime() < periodEnd.getTime()) return 0;
  const fiscalYear = fiscalYearStartYear + '-' + String(fiscalYearStartYear + 1).slice(-2);
  const applications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records;
  const applied = {};
  applications.forEach(function (row) {
    const date = epfParseLoanDate_(epfReadCell_(row, 'Application Date'));
    if (date && date.getTime() >= periodStart.getTime() && date.getTime() < periodEnd.getTime()) applied[String(epfReadCell_(row, 'Member ID') || '').trim()] = true;
  });
  const activeFestivalAdvance = {};
  epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (loan) {
    if (epfIsFestivalLoan_(loan) && epfNormalize_(epfReadCell_(loan, 'Loan Status')) === 'active' && Number(epfReadCell_(loan, 'Outstanding Principal')) > 0) activeFestivalAdvance[String(epfReadCell_(loan, 'Member ID') || '').trim()] = true;
  });
  const serviceUrl = ScriptApp.getService().getUrl();
  if (!serviceUrl) throw new Error('Web app URL is unavailable.');
  const link = serviceUrl + '?festivalApply=1&fy=' + encodeURIComponent(fiscalYear);
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  let sent = 0;
  members.forEach(function (member) {
    if (epfNormalize_(epfReadCell_(member, 'Membership Status')) !== 'active') return;
    const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
    const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
    if (!memberId || !email || applied[memberId] || activeFestivalAdvance[memberId]) return;
    const name = String(epfReadCell_(member, 'Full Name') || 'Member');
    const terms = 'The Festival Advance principal is ₹23,456, with a one-time repayment of ₹24,000 between day 45 and day 48 after disbursement. No processing fee applies. The member must be eligible, complete the application and required nominee/surety consents, and receive Society approval. Disbursement is subject to available Society funds and the registered bank details.';
    const body = 'Date: ' + Utilities.formatDate(today, EPF_LOAN_REMINDER_TZ, 'dd MMMM yyyy') + '\n\nDear ' + name + ',\n\nThe Society records show that you did not submit a loan application during financial year ' + fiscalYear + '. The Society invites you to consider applying for Festival Advance. This is an invitation only; it does not create an application or make borrowing compulsory. You may review the terms and apply through this link: ' + link + '\n\n' + terms + '\n\nThe Society remains the final authority on eligibility, scrutiny and disbursement under its rules and bye-laws.\n\nFor EPF Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025';
    const key = 'FESTIVAL|' + memberId + '|' + fiscalYear;
    if (epfReminderEmail_(key, 'FESTIVAL_INVITATION', memberId, '', today, 23456, email, 'Festival Advance invitation – financial year ' + fiscalYear, body, 'Invitation only; no application was submitted automatically.')) sent++;
  });
  return sent;
}

// Admin-selected reminders are always deliberate, one-to-one actions. Every
// attempt is logged; unlike scheduled reminders, manual sends are not blocked
// when a similar reminder was sent earlier.
const EPF_ADMIN_REMINDER_LOG = 'Admin Reminder Log';

function epfAdminReminderLog_() {
  const headers = [
    'Reminder ID','Member ID','Category','Channel','Recipient','Related Reference',
    'Prepared At','Prepared By','Delivery Status','Confirmed At','Notes','Message Body'
  ];
  let sheet = epfFindSheet_(EPF_ADMIN_REMINDER_LOG);
  if (!sheet) {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      sheet = epfFindSheet_(EPF_ADMIN_REMINDER_LOG);
      if (!sheet) {
        sheet = epfGetSpreadsheet_().insertSheet(EPF_ADMIN_REMINDER_LOG);
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#245e52').setFontColor('#ffffff').setWrap(true);
        sheet.setFrozenRows(1);
        sheet.setColumnWidths(1, headers.length, 160);
        sheet.setColumnWidth(12, 420);
      }
    } finally { lock.releaseLock(); }
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#245e52').setFontColor('#ffffff').setWrap(true);
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, headers.length, 160);
    sheet.setColumnWidth(12, 420);
  }
  return epfEnsureColumns_(EPF_ADMIN_REMINDER_LOG, headers);
}

function epfAdminReminderCandidates_(memberFilter) {
  const today = epfReminderToday_();
  const filter = String(memberFilter || '').trim().toLowerCase();
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.filter(function(member) {
    if (!filter) return true;
    return [epfReadCell_(member, 'Member ID'), epfReadCell_(member, 'Full Name'), epfReadCell_(member, 'Member Name'), epfReadCell_(member, 'Employee ID')].join(' ').toLowerCase().indexOf(filter) >= 0;
  });
  const memberById = {};
  members.forEach(function (member) {
    const id = String(epfReadCell_(member, 'Member ID') || '').trim();
    if (id) memberById[id] = member;
  });
  const candidates = [];
  function add(member, category, reference, summary, amount) {
    const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
    const name = String(epfReadCell_(member, 'Full Name') || epfReadCell_(member, 'Member Name') || '').trim();
    const mobile = typeof intakeDigits_ === 'function' ? intakeDigits_(epfMemberFieldValue_(member, ['Mobile Number','Mobile','Phone Number','Contact Number'])) : '';
    let email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim().toLowerCase();
    try { if (typeof intakeRegisteredEmail_ === 'function') email = intakeRegisteredEmail_(member); } catch (emailConflict) { email = ''; }
    if (!memberId || (filter && [memberId, name, epfReadCell_(member, 'Employee ID')].join(' ').toLowerCase().indexOf(filter) < 0)) return;
    candidates.push({
      candidateId:category + '|' + memberId + '|' + String(reference || ''),
      memberId:memberId, memberName:name || 'Member', mobile:mobile, email:email,
      category:category, reference:String(reference || ''), summary:String(summary || ''),
      amount:Number(amount) || 0, canWhatsapp:!!mobile, canEmail:!!email
    });
  }

  const nominees = epfReadTable_(EPF_PORTAL_SHEETS.NOMINEES, false).records;
  const memberIntakeRows = epfReadTable_('Member Detail Intake', false).records;
  members.forEach(function (member) {
    const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
    if (!memberId || epfNormalize_(epfReadCell_(member, 'Membership Status')) !== 'active') return;
    const profileFields = [
      ['Date of Birth','Date of Birth'],['Gender','Gender'],['Marital Status','Marital Status'],
      ['Designation','Designation'],['Office / Regional Office','Office / Regional Office'],
      ['Date of Joining EPFO','Date of Joining EPFO'],['Residential Address','Residential Address']
    ];
    const missing = profileFields.filter(function (field) { return !String(epfReadCell_(member, field[0]) || '').trim(); }).map(function (field) { return field[1]; });
    const nomineeRows = nominees.filter(function (row) {
      return String(epfReadCell_(row, 'Member ID') || '').trim() === memberId &&
        (!epfReadCell_(row, 'Nominee Status') || epfNormalize_(epfReadCell_(row, 'Nominee Status')) === 'active');
    });
    if (missing.length) add(member, 'MEMBER_DETAILS', memberId, 'Missing member fields: ' + Array.from(new Set(missing)).join(', '));
    const nomineeMissing = [];
    if (nomineeRows.length !== 1) nomineeMissing.push(nomineeRows.length ? 'multiple active nominee records need Society review' : 'nominee record');
    else {
      const nominee = nomineeRows[0];
      [['Nominee Name','Nominee Name'],['Relationship','Relationship'],['Date of Birth','Nominee date of birth'],['Mobile Number','Nominee mobile number'],['Email ID','Nominee email']].forEach(function (field) {
        if (!String(epfReadCell_(nominee, field[0]) || '').trim()) nomineeMissing.push(field[1]);
      });
    }
    if (nomineeMissing.length) add(member, 'NOMINEE_DETAILS', memberId, 'Missing nominee fields: ' + Array.from(new Set(nomineeMissing)).join(', '));
    let memberEmail = '';
    try { memberEmail = typeof intakeRegisteredEmail_ === 'function' ? intakeRegisteredEmail_(member) : String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim().toLowerCase(); } catch (emailConflict) {}
    const pendingEmailRequest = memberIntakeRows.find(function (row) {
      return String(epfReadCell_(row, 'Member ID') || '').trim() === memberId && epfNormalize_(epfReadCell_(row, 'Stage')).indexOf('emailverification') === 0;
    });
    if (!memberEmail) add(member, 'EMAIL_REGISTRATION', memberId, pendingEmailRequest ? 'Email registration is awaiting Society verification; contact the member through the registered mobile number.' : 'No unambiguous email address is recorded in the Members register.');
  });

  memberIntakeRows.forEach(function (row) {
    const stage = epfNormalize_(epfReadCell_(row, 'Stage'));
    if (['correctionrequested','memberdraft','awaitingemailconfirmation'].indexOf(stage) < 0) return;
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const member = memberById[memberId];
    if (!member) return;
    const id = String(epfReadCell_(row, 'Request ID') || epfReadCell_(row, 'Intake ID') || epfReadCell_(row, 'Request') || memberId).trim();
    const reason = String(epfReadCell_(row, 'Reason') || 'Please review and complete the member details request.').trim();
    add(member, 'MEMBER_DETAILS', id, 'Society member-details request (' + String(epfReadCell_(row, 'Stage') || '').trim() + '): ' + reason);
  });

  const applications = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records;
  applications.forEach(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Application Status'));
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const member = memberById[memberId];
    if (!member) return;
    const id = String(epfReadCell_(row, 'Application ID') || '').trim();
    if (status === 'incompletedetails') add(member, 'LOAN_DETAILS', id, 'Loan application ' + id + ' is waiting for member details: ' + String(epfReadCell_(row, 'Incomplete Details') || 'Please review the application and complete the requested items.'));
    if (status === 'sanctionedpendingprocessingfee' || epfNormalize_(epfReadCell_(row, 'Processing Fee Status')) === 'pending') {
      const due = Number(epfReadCell_(row, 'Processing Fee Due')) || 0;
      if (due > 0) add(member, 'PROCESSING_FEE', id, 'Loan application ' + id + ' has a processing fee awaiting payment intimation.', due);
    }
  });

  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const reminderPaymentData = today.getDate() >= 5 ? {
    allocations: epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records,
    intimations: epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records,
    transactions: epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records
  } : {allocations:[],intimations:[],transactions:[]};
  if (today.getDate() >= 5) loans.forEach(function (loan) {
    if (!epfLoanIsOpen_(loan) || epfIsFestivalLoan_(loan)) return;
    const accountId = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    const memberId = String(epfReadCell_(loan, 'Member ID') || '').trim();
    const member = memberById[memberId];
    if (!member || epfMemberLoanPaymentIntimationExists_(loan, epfReminderMonthKey_(today), reminderPaymentData)) return;
    const firstDue = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
    if (!firstDue || firstDue.getTime() > new Date(today.getFullYear(), today.getMonth(), 5).getTime()) return;
    const emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
    const loanType=String(epfReadCell_(loan,'Loan Type')||'Regular loan').trim();
    if (emi > 0) add(member, 'EMI', accountId, 'Monthly EMI payment intimation is not recorded for this month. Loan type: '+loanType+'. Loan account: ' + accountId + '.', emi);
  });

  // Festival Advance remains a separate loan type/account and produces its
  // own home-page item once the one-time repayment date arrives. It is never
  // combined with a regular-loan EMI alert or same-type loan merge.
  loans.forEach(function(loan){
    if(!epfLoanIsOpen_(loan)||!epfIsFestivalLoan_(loan))return;
    const accountId=String(epfReadCell_(loan,'Loan Account ID')||'').trim();
    const memberId=String(epfReadCell_(loan,'Member ID')||'').trim();
    const member=memberById[memberId];
    const principal=Math.max(0,Number(epfReadCell_(loan,'Outstanding Principal')||epfReadCell_(loan,'Principal Outstanding'))||0);
    const interest=Math.max(0,Number(epfReadCell_(loan,'Outstanding Interest'))||0);
    const penalty=Math.max(0,Number(epfReadCell_(loan,'Outstanding Penalty'))||0);
    if(!member||!accountId||principal+interest+penalty<=0)return;
    const disbursementDate=epfParseLoanDate_(epfReadCell_(loan,'First Disbursement Date')||epfReadCell_(loan,'Disbursement Date'));
    const dueDate=epfParseLoanDate_(epfReadCell_(loan,'First EMI Date'))||(disbursementDate?new Date(disbursementDate.getFullYear(),disbursementDate.getMonth(),disbursementDate.getDate()+45):null);
    if(!dueDate||dueDate.getTime()>today.getTime()||epfMemberLoanPaymentIntimationExists_(loan,epfReminderMonthKey_(today),reminderPaymentData))return;
    const scheduled=Number(epfReadCell_(loan,'EMI Amount'))||24000;
    const dueAmount=principal+interest+penalty;
    add(member,'FESTIVAL_ADVANCE_DUE',accountId,'Festival Advance one-time repayment is due from '+Utilities.formatDate(dueDate,EPF_LOAN_REMINDER_TZ,'dd MMM yyyy')+'. Loan account: '+accountId+'. Outstanding principal, interest and penalty are shown on the payment page.',dueAmount||scheduled);
  });

  const shareTransactions = today.getDate() >= 5 ? epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, true).records : [];
  if (today.getDate() >= 5) members.forEach(function (member) {
    if (epfNormalize_(epfReadCell_(member, 'Membership Status')) !== 'active') return;
    const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
    if (!memberId || epfSharePaymentIntimationSubmitted_(memberId, epfReminderMonthKey_(today))) return;
    const history = epfRecentVerifiedShareAmount_(memberId, today, shareTransactions);
    if (history && history.shares > 0) add(member, 'SHARE_CONTRIBUTION', memberId, 'Monthly share contribution based on the member’s recent verified share history.', history.shares * 105);
  });

  const intimations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records;
  intimations.forEach(function (row) {
    if (['rejected','correctionrequested','returned'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) < 0) return;
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    const member = memberById[memberId];
    if (!member) return;
    const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
    add(member, 'PAYMENT_CORRECTION', id, 'Payment intimation ' + id + ' needs member review. Society note: ' + String(epfReadCell_(row, 'Verification Remarks') || epfReadCell_(row, 'Remarks') || 'Please contact the Society office for the next step.'));
  });
  epfReadTable_(EPF_LEGACY_LOAN_CASES_, false).records.forEach(function (row) {
    if (['PENDING_MEMBER_REVIEW','CORRECTION_REQUESTED'].indexOf(String(epfReadCell_(row, 'Case Status') || '')) < 0) return;
    const member = memberById[String(epfReadCell_(row, 'Member ID') || '').trim()];
    if (!member) return;
    const caseId = String(epfReadCell_(row, 'Case ID') || '').trim();
    add(member, 'LEGACY_LOAN_CONFIRMATION', caseId, 'Please review and sign historical loan account ' + String(epfReadCell_(row, 'Proposed Loan Account ID') || '') + ' in the Member Portal.');
  });
  return candidates.sort(function (a, b) { return a.memberName.localeCompare(b.memberName) || a.category.localeCompare(b.category); });
}

function epfGetMyPendingPortalActions(token) {
  try {
    const member = epfRequireMember_(token);
    return {success:true, items:epfAdminReminderCandidates_(member.memberId).filter(function(item){return item.memberId===member.memberId;})};
  } catch (error) { return {success:false,message:error.message||'Pending actions could not be loaded.'}; }
}

function epfAdminGetReminderCandidates(token, memberFilter) {
  epfRequireAdmin_(token);
  try {
    return { success:true, items:epfAdminReminderCandidates_(memberFilter), date:Utilities.formatDate(new Date(), EPF_LOAN_REMINDER_TZ, 'dd MMM yyyy') };
  } catch (error) {
    return { success:false, message:error.message || 'Reminder candidates could not be loaded.' };
  }
}

function epfReminderPrivateDetailsLink_(member) {
  const serviceUrl = ScriptApp.getService().getUrl();
  if (!serviceUrl) throw new Error('Society Portal URL is unavailable.');
  const mobile = intakeDigits_(epfMemberFieldValue_(member, ['Mobile Number','Mobile','Phone Number','Contact Number']));
  const email = intakeRegisteredEmail_(member);
  if (!mobile) throw new Error('No registered mobile number is available for this member.');
  if (!email) return { url:serviceUrl + '?intake=1&mobile=' + encodeURIComponent(mobile), emailRegistered:false };
  const memberId = String(epfReadCell_(member, 'Member ID') || intakeMobileId_(mobile)).trim();
  const token = Utilities.getUuid() + Utilities.getUuid();
  intakeLock_(function () {
    epfAppendRecordUnlocked_(INTAKE_ACCESS_LINK_SHEET_, {
      'Link ID':Utilities.getUuid(), 'Member ID':memberId, 'Mobile Number':mobile, 'Email':email,
      'Token Hash':epfHash_(token), 'Issued At':new Date(), 'Status':'ACTIVE', 'Submitted At':'', 'Replaced At':''
    });
  });
  return { url:serviceUrl + '?intake=1#lookup-' + token, emailRegistered:true };
}

function epfAdminPrepareReminder(token, input) {
  const admin = epfRequireAdmin_(token);
  try {
    const data = input || {};
    const memberId = epfRequired_(data.memberId, 'Member ID');
    const category = epfRequired_(data.category, 'Reminder category');
    const reference = String(data.reference || '').trim();
    const channel = String(data.channel || '').trim().toUpperCase();
    if (['EMAIL','WHATSAPP'].indexOf(channel) < 0) throw new Error('Choose email or WhatsApp.');
    const candidates = epfAdminReminderCandidates_(memberId).filter(function (item) {
      return item.memberId === memberId && item.category === category && item.reference === reference;
    });
    if (!candidates.length) throw new Error('This item is no longer pending or could not be matched. Refresh the reminder list.');
    const item = candidates[0];
    if (channel === 'EMAIL' && !item.email) throw new Error('No registered email is available. Use WhatsApp for this member.');
    if (channel === 'WHATSAPP' && !item.mobile) throw new Error('No registered mobile is available for WhatsApp.');
    const member = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.find(function (row) { return String(epfReadCell_(row, 'Member ID') || '').trim() === memberId; });
    if (!member) throw new Error('The member record could not be found.');
    const detailsLink = epfReminderPrivateDetailsLink_(member);
    let actionLink = '';
    if (item.category === 'EMI' || item.category === 'FESTIVAL_ADVANCE_DUE') actionLink = ScriptApp.getService().getUrl() + '?loanEmi=1&paymentAction=' + encodeURIComponent(item.category === 'FESTIVAL_ADVANCE_DUE' ? 'advance-loan-emi' : 'loan-emi') + '&loanAccountId=' + encodeURIComponent(item.reference) + '&amount=' + encodeURIComponent(item.amount);
    else if (item.category === 'LEGACY_LOAN_CONFIRMATION') actionLink = ScriptApp.getService().getUrl() + '?legacyLoanReview=1';
    else if (item.category === 'SHARE_CONTRIBUTION') {
      const shares = Math.max(5, Math.round(item.amount / 105));
      actionLink = ScriptApp.getService().getUrl() + '?shareContribution=1&shares=' + encodeURIComponent(shares);
    }
    const name = item.memberName || 'Member';
    const noEmailNote = detailsLink.emailRegistered ? '' : '\n\nNo email is registered yet. This link opens the Society email-registration step with your registered mobile number filled in. After Society approval, a private link to your saved details will be emailed to you.';
    const body = 'Dear ' + name + ',\n\nGreetings from the EPF Employees’ Co-operative Credit Society Limited.\n\nThe Society records indicate the following item may need your attention:\n' + item.summary +
      (item.amount > 0 ? '\nAmount recorded: ₹' + item.amount.toLocaleString('en-IN') : '') +
      '\n\n' + (detailsLink.emailRegistered ? 'Review the details currently recorded for your membership and submit any required correction through your private member link:\n' : 'Continue with your member email-registration request here:\n') + detailsLink.url +
      (actionLink ? '\n\nOpen the related payment/intimation page:\n' + actionLink : '') + noEmailNote +
      '\n\nOpen the Society Portal: ' + ScriptApp.getService().getUrl() +
      '\n\nIf you have already completed this action or believe the Society record is incorrect, please contact the Society office and quote your Member ID. This message is a request for review and does not itself update the register or confirm payment.';
    const whatsappBody = epfApplySocietyAdminSignature_(body);
    const reminderId = Utilities.getUuid();
    epfAdminReminderLog_();
    epfAppendRecord_(EPF_ADMIN_REMINDER_LOG, {
      'Reminder ID':reminderId, 'Member ID':memberId, 'Category':category, 'Channel':channel,
      'Recipient':channel === 'EMAIL' ? item.email : item.mobile, 'Related Reference':reference,
      'Prepared At':new Date(), 'Prepared By':admin.userId,
      'Delivery Status':channel === 'EMAIL' ? 'EMAIL_DRAFT_PREPARED' : 'WHATSAPP_DRAFT_PREPARED', 'Confirmed At':'',
      'Notes':'Manual reminder; administrator may intentionally send a repeat.',
      'Message Body':channel === 'EMAIL' ? epfApplySocietyAdminSignature_(body) : whatsappBody
    });
    if (channel === 'EMAIL') {
      const subject = 'Society reminder – action requested for ' + item.category;
      CacheService.getScriptCache().put('EPF_ADMIN_REMINDER_DRAFT_' + reminderId, JSON.stringify({ adminUserId:admin.userId, to:item.email, subject:subject, body:epfApplySocietyAdminSignature_(body) }), 1800);
      return { success:true, channel:channel, recipient:item.email, message:'Review the email preview below. It will be sent only after you choose Send email.', emailSubject:subject, emailPreview:epfApplySocietyAdminSignature_(body), reminderId:reminderId };
    }
    return {
      success:true, channel:channel, recipient:item.mobile, reminderId:reminderId,
      message:'Review the recipient and professional message in WhatsApp, then press Send there.',
      whatsappPreview:whatsappBody,
      whatsappUrl:'https://wa.me/91' + item.mobile + '?text=' + encodeURIComponent(whatsappBody)
    };
  } catch (error) {
    return { success:false, message:error.message || 'The reminder could not be prepared.' };
  }
}

function epfAdminSendPreparedReminder(token, reminderId, editedBody) {
  const admin = epfRequireAdmin_(token);
  const id = epfRequired_(reminderId, 'Reminder ID');
  const cache = CacheService.getScriptCache();
  const key = 'EPF_ADMIN_REMINDER_DRAFT_' + id;
  const cached = cache.get(key);
  if (!cached) throw new Error('This email preview expired. Prepare the reminder again.');
  const draft = JSON.parse(cached);
  if (String(draft.adminUserId) !== String(admin.userId)) throw new Error('This email preview belongs to a different administrator session.');
  const table = epfAdminReminderLog_();
  const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Reminder ID')) === id; });
  if (!row || String(epfReadCell_(row, 'Delivery Status')) !== 'EMAIL_DRAFT_PREPARED') throw new Error('This email reminder was already sent or changed. Prepare a new reminder if a repeat is needed.');
  const body = String(editedBody == null || editedBody === '' ? draft.body : editedBody).trim();
  if (!body || body.length > 8000) throw new Error('Reminder text must contain 1–8,000 characters.');
  try {
    epfSendSocietyEmail_({ to:draft.to, subject:draft.subject, body:body });
    epfSetRecordFields_(table, row, { 'Delivery Status':'EMAIL_ACCEPTED_BY_MAIL_SERVICE', 'Confirmed At':new Date(), 'Message Body':body, 'Notes':body===draft.body?'Manual email reminder sent.':'Manual email reminder sent with administrator-edited text.' });
    cache.remove(key);
    return { success:true, message:'The email was accepted by the mail service. Delivery to the member’s inbox is not confirmed.' };
  } catch (error) {
    epfSetRecordFields_(table, row, { 'Delivery Status':'EMAIL_FAILED', 'Notes':String(error.message || error) });
    throw error;
  }
}

function epfAdminConfirmWhatsAppReminder(token, reminderId, editedBody) {
  const admin = epfRequireAdmin_(token);
  const id = epfRequired_(reminderId, 'Reminder ID');
  const table = epfAdminReminderLog_();
  const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Reminder ID')) === id; });
  if (!row || String(epfReadCell_(row, 'Channel')).toUpperCase() !== 'WHATSAPP') throw new Error('WhatsApp reminder draft was not found.');
  if (String(epfReadCell_(row, 'Delivery Status')) !== 'WHATSAPP_DRAFT_PREPARED') throw new Error('This WhatsApp reminder was already marked or changed.');
  const message=String(editedBody||epfReadCell_(row,'Message Body')||'').trim();
  epfSetRecordFields_(table, row, { 'Delivery Status':'ADMIN_CONFIRMED_SENT', 'Confirmed At':new Date(), 'Message Body':message, 'Notes':'Administrator ' + admin.userId + ' confirmed pressing Send in WhatsApp. Delivery is not independently verified.' });
  return { success:true, message:'Recorded as sent by the administrator. WhatsApp delivery is not independently confirmed.' };
}

function epfAdminPrepareBulkReminders(token, selectedItems, channel) {
  epfRequireAdmin_(token);
  const items = Array.isArray(selectedItems) ? selectedItems : [];
  const selectedChannel = String(channel || '').trim().toUpperCase();
  if (['EMAIL','WHATSAPP'].indexOf(selectedChannel) < 0) return {success:false,message:'Choose email or WhatsApp.'};
  if (!items.length) return {success:false,message:'Select at least one pending reminder.'};
  if (items.length > 20) return {success:false,message:'Select up to 20 reminder items at a time.'};
  const seen = {};
  const prepared = [], failed = [];
  items.forEach(function (item) {
    const input = item || {};
    const key = [String(input.memberId || '').trim(),String(input.category || '').trim(),String(input.reference || '').trim()].join('|');
    if (seen[key]) { failed.push({candidateId:input.candidateId || key,message:'This pending reminder was selected more than once.'}); return; }
    seen[key] = true;
    const result = epfAdminPrepareReminder(token, {
      memberId:input.memberId, category:input.category, reference:input.reference, channel:selectedChannel
    });
    if (!result || !result.success) {
      failed.push({candidateId:input.candidateId || key,memberId:input.memberId || '',message:result && result.message || 'Reminder preview could not be prepared.'});
      return;
    }
    prepared.push({
      candidateId:input.candidateId || key, memberId:String(input.memberId || ''),
      memberName:String(input.memberName || ''), category:String(input.category || ''),
      recipient:String(result.recipient || (selectedChannel === 'EMAIL' ? input.email || '' : input.mobile || '')),
      reminderId:result.reminderId, channel:selectedChannel,emailSubject:result.emailSubject || '',
      emailPreview:result.emailPreview || '', whatsappPreview:result.whatsappPreview || '', whatsappUrl:result.whatsappUrl || '',
      message:result.message || ''
    });
  });
  return {success:prepared.length > 0,channel:selectedChannel,prepared:prepared,failed:failed,message:prepared.length ? 'Review each recipient and message before sending.' : 'No selected reminders could be prepared.'};
}

function epfAdminSendPreparedReminders(token, drafts) {
  epfRequireAdmin_(token);
  const items = Array.isArray(drafts) ? drafts : [];
  if (!items.length) return {success:false,message:'There are no prepared emails to send.'};
  if (items.length > 20) return {success:false,message:'Send up to 20 emails at a time.'};
  const results = [];
  items.forEach(function (draft) {
    try {
      const result = epfAdminSendPreparedReminder(token, draft && draft.reminderId, draft && draft.body);
      results.push({reminderId:String(draft && draft.reminderId || ''),memberId:String(draft && draft.memberId || ''),success:true,message:result.message});
    } catch (error) {
      results.push({reminderId:String(draft && draft.reminderId || ''),memberId:String(draft && draft.memberId || ''),success:false,message:error.message || 'Email could not be sent.'});
    }
  });
  const sent = results.filter(function (item) { return item.success; }).length;
  return {success:sent > 0,results:results,message:sent + ' of ' + results.length + ' selected emails were accepted by the mail service. Check each result below.'};
}
