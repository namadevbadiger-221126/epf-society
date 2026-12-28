/**
 * Loan papers after disbursement (owner, 27-12-2026; both apps, same file).
 *
 * On payout the portal makes the papers as PDFs on the Society's letterhead: disbursement letter with the list of papers,
 * repayment schedule, member's undertaking, and every paper the member returns within 30 days of the payout.
 * One email with all of them waits in "Emails to be sent". The payout never waits for a paper.
 *
 * Who does it (owner, 27-12-2026): the Society has no staff, so the LOAN FOLLOW-UP OFFICER looks after the papers alone:
 * receives, checks, acknowledges, asks for corrections, asks for more papers, sends the emails about them. An administrator can
 * do the same but need not. Admin-2 or the Audit Cell confirms all accepted papers in one press; nothing waits for that.
 * Only an administrator excuses a paper, decides a waiver of the late charge, and pays the loan.
 *
 *   Sheet Loan Papers: one row for each paper asked. Status ASKED -> SUBMITTED -> ACCEPTED (officer), Confirmed At
 *   (Admin-2 / Audit Cell); CORRECTION = the member sends it again; NOT_NEEDED = the Society does not ask it.
 *   The older upload page writes its own columns on the application; epfPaperSync_ keeps both the same.
 *   Sheet Society Letterhead: office bearers, directors, emails and mobiles, bank codes. NEVER in the code: GitHub is public.
 *
 * The PDF is made from a plain HTML page: tables only, no flex or grid, because Google's converter knows little CSS.
 */
const EPF_PAPER_SHEET_ = 'Loan Papers';
const EPF_PAPER_HEADERS_ = ['Paper ID', 'Application ID', 'Member ID', 'Loan Account ID', 'Paper Code', 'Paper Name', 'Loan Part', 'Asked When', 'Asked At', 'Asked By', 'Last Date', 'Form URL', 'Member File URL', 'Submitted At',
  'Paper Status', 'Original Received On', 'Original Received By', 'Reviewed By', 'Reviewed At', 'Remarks', 'Confirmed By', 'Confirmed At', 'Returned On', 'Last Reminder'];
const EPF_PAPER_HEAD_SHEET_ = 'Society Letterhead';
const EPF_PAPER_DAYS_ = 30;
const EPF_PAPER_FROM_ = new Date(2026, 11, 28); // older loans get papers only when the office asks for them
const EPF_PAPER_SOCIETY_ = 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited';
const EPF_PAPER_ECS_ = 'ECS / Auto-debit';
const EPF_PAPER_BY_UPI_ = 'The member pays by UPI or bank transfer';

// no: number on the paper; original: the signed paper itself must reach the office; old: columns of the older upload page.
const EPF_PAPER_KINDS_ = {
  UNDERTAKING: { name: 'Member’s undertaking and repayment consent', kn: 'ಸಾಲಗಾರರ ಮುಚ್ಚಳಿಕೆ ಮತ್ತು ಮರುಪಾವತಿ ಒಪ್ಪಿಗೆ', todo: 'Choose how you pay the EMI and sign on the screen', how: 'Signed in the portal', old: { url: 'Member Undertaking Signed URL', status: 'Member Undertaking Status' } },
  USE: { no: 1, name: 'Utilisation certificate', kn: 'ಸಾಲದ ವಿನಿಯೋಗ ಪ್ರಮಾಣಪತ್ರ', todo: 'Write how the money was used, sign', how: 'Upload', old: { url: 'Utilisation Certificate URL', status: 'Utilisation Certificate Status', date: 'Utilisation Certificate Submitted Date' } },
  ECS: { no: 2, name: 'ECS / NACH mandate', kn: 'ಇಸಿಎಸ್ / ನ್ಯಾಚ್ ಆದೇಶ ಪತ್ರ', todo: 'Write only the account number and IFSC, sign as in your bank, and give it to the Society office (not to a bank)', how: 'Paper', original: true, old: { url: 'ECS Mandate URL', status: 'ECS Mandate Status' } },
  OFFICE: { no: 3, name: 'Intimation to your office', kn: 'ಸಾಲ ಪಡೆದ ಬಗ್ಗೆ ಕಚೇರಿಗೆ ತಿಳುವಳಿಕೆ', todo: 'Sign, give it to your office, keep the inward number', how: 'Upload the stamped copy', old: { url: 'Department Intimation Signed URL', status: 'Department Intimation Status', date: 'Department Intimation Submitted Date' } },
  CHEQUE: { no: 4, name: 'Security cheque with letter', kn: 'ಭದ್ರತಾ ಚೆಕ್ ಪತ್ರ', todo: 'Cheque and signed letter', how: 'Paper', original: true, back: true },
  BOND: { no: 5, name: 'Undertaking bond (MOU)', kn: 'ಒಡಂಬಡಿಕೆ ಮುಚ್ಚಳಿಕೆ', todo: 'Sign with your surety and two witnesses', how: 'Paper', original: true, back: true },
  SALARY: { no: 6, name: 'Salary deduction: office concurrence and agreement', kn: 'ವೇತನದಿಂದ ಕಡಿತ: ಕಚೇರಿಯ ಸಮ್ಮತಿ ಮತ್ತು ಒಪ್ಪಂದ', todo: 'Written concurrence of your office first, then sign', how: 'Paper', original: true },
  NOMINEE: { name: 'Nominee’s acknowledgement', kn: 'ನಾಮನಿರ್ದೇಶಿತರ ತಿಳುವಳಿಕೆ', todo: 'The nominee signs the last part of the undertaking', how: 'Upload', old: { url: 'Nominee Acknowledgement URL', status: 'Nominee Acknowledgement Status' } },
  OTHER: { name: 'Other document', kn: 'ಇತರ ದಾಖಲೆ', todo: 'As written in your sanction letter', how: 'Upload' }
};
const EPF_PAPER_ORDER_ = ['UNDERTAKING', 'USE', 'ECS', 'OFFICE', 'CHEQUE', 'BOND', 'SALARY', 'NOMINEE', 'OTHER'];

/* ---------------- letterhead ---------------- */

const EPF_PAPER_EMBLEM_ = 'data:image/jpeg;base64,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';

function epfPaperHeadText_() {
  const sheet = epfFindSheet_(EPF_PAPER_HEAD_SHEET_);
  return sheet && sheet.getLastRow() > 1 ? String(sheet.getRange(2, 1).getValue() || '') : '';
}
// One detail on a line: "Office | President | Name | Mobile", "Director | Name", "Email | …", "Mobile | …", "Sponsor bank code | …", "Utility code | …".
function epfPaperHeadParse_(text) {
  const out = { office: [], directors: [], emails: [], mobiles: [], sponsor: '', utility: '', wrong: [] };
  String(text || '').split(/\r?\n/).forEach(function (line) {
    const p = line.split('|').map(function (x) { return x.trim(); }), key = epfNormalize_(p[0]);
    if (!line.trim()) return;
    if (key === 'office' && p[1] && p[2]) out.office.push({ post: p[1], name: p[2], mobile: p[3] || '' });
    else if (key === 'director' && p[1]) out.directors.push(p[1]);
    else if (key === 'email' && p[1]) out.emails.push(p[1]);
    else if (key === 'mobile' && p[1]) out.mobiles.push(p[1]);
    else if (key === 'sponsorbankcode') out.sponsor = p[1] || '';
    else if (key === 'utilitycode') out.utility = p[1] || '';
    else out.wrong.push(line.trim());
  });
  return out;
}

/* ---------------- the facts on the papers ---------------- */

function epfPaperEsc_(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function epfPaperRs_(n, paise) { return '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: paise ? 2 : 0, maximumFractionDigits: 2 }); }
function epfPaperDay_(v) { const d = v instanceof Date ? v : epfParseLoanDate_(v); return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : ''; }
function epfPaperPlus_(d, days) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days); }
function epfPaperToday_() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
function epfPaperWords_(n) { return 'Rupees ' + epfSanctionAmountInWords_(Math.round(Number(n) || 0)).replace(/^rupees\s+/i, '').replace(/\s+only\.?$/i, '').toLowerCase() + ' only'; }
function epfPaperText_(row, names) { for (let i = 0; row && i < names.length; i++) { const v = epfReadCell_(row, names[i]); if (v !== '' && v != null) return v instanceof Date ? epfPaperDay_(v) : String(v).trim(); } return ''; }

// Regular, festival (one payment) or deposit (one payment): decides the wording and the papers asked.
function epfPaperLoanKind_(loanType) { return loanType === 'Festival Advance' || epfIsFestivalLoan_({ 'Loan Type': loanType }) ? 'FESTIVAL' : epfIsDepositLoan_({ 'Loan Type': loanType }) ? 'DEPOSIT' : 'REGULAR'; }

// Works outside Hubballi? 'Yes', 'No' or '' when nothing is recorded. It is on the joining form, not always on Members.
function epfPaperJurisdiction_(member) {
  const own = epfPaperText_(member, ['Hubballi Jurisdiction']);
  return own || epfSafeCall_(function () { return epfPaperText_(epfPmApplicationOf_(member), ['Hubballi Jurisdiction']); }, '') || '';
}

function epfPaperData_(member, application, loanAccountId, amount, rate, months, emi, paidOn, firstEmi, loanType, transfer) {
  const t = transfer || {}, kind = epfPaperLoanKind_(loanType), memberId = epfPaperText_(member, ['Member ID']);
  const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), loanAccountId); }) || null;
  const num = function (row, field) { return Number(row && epfReadCell_(row, field)) || 0; };
  // The balance as on the payout day; an older loan row without it has only the present balance.
  const at = [application, loan].find(function (r) { return r && num(r, 'Consolidated Principal at Latest Disbursement') && epfPaperText_(r, ['Last Disbursement Date']) === epfPaperDay_(paidOn); });
  const after = kind === 'REGULAR' ? Math.max(Number(amount) || 0, at ? num(at, 'Consolidated Principal at Latest Disbursement') : num(loan, 'Outstanding Principal')) : Number(amount) || 0;
  const oldPrincipal = kind === 'REGULAR' ? Math.max(0, epfCbRound_(after - amount)) : 0, oldInterest = kind === 'REGULAR' ? num(at, 'Consolidated Interest at Latest Disbursement') : 0;
  const part = num(application, 'Disbursement Spell') || num(loan, 'Disbursement Spell'), first = epfPaperText_(application, ['First Disbursement Date']) || epfPaperText_(loan, ['First Disbursement Date']);
  const second = part >= 2 && first && first !== epfPaperDay_(paidOn);
  const nominee = kind === 'FESTIVAL' ? null : epfSafeCall_(function () { return epfMemberNomineeRows_(memberId, true)[0]; }, null), nom = nominee ? epfNomineeDisplay_(nominee) : {};
  const suretyId = epfPaperText_(application, ['Surety Member ID']), surety = kind === 'REGULAR' ? epfPaperText_(application, ['Surety Name', 'Surety']) || epfPaperText_(suretyId ? epfGetMemberRecord_(suretyId) : null, ['Full Name']) : '';
  const cash = epfNormalize_(t.fundAccount) === 'cashinhand', account = String(t.bankAccount || '').replace(/[\s-]/g, ''), fee = num(application, 'Processing Fee Due') || num(application, 'Processing Fee Paid With Application');
  // The header row is left out; the figures come as text with two decimals.
  const rows = kind === 'REGULAR' ? epfEmiScheduleRows_(after, rate, months, emi, firstEmi, loanType).slice(1) : [];
  const figure = function (v) { return Number(String(v).replace(/[^0-9.-]/g, '')) || 0; };
  const sum = function (i) { return epfCbRound_(rows.reduce(function (s, r) { return s + figure(r[i]); }, 0)); };
  const office = epfPaperText_(member, ['Office / Regional Office', 'Office', 'Regional Office']);
  return { kind: kind, name: epfPaperText_(member, ['Full Name', 'Member Name']) || 'Member', id: memberId, emp: epfPaperText_(member, ['Employee ID']), des: epfPaperText_(member, ['Designation']), office: office, address: epfPaperText_(member, ['Residential Address', 'Address']),
    mobile: epfPaperText_(member, ['Mobile Number', 'Mobile']), email: epfPaperText_(member, ['Email ID', 'Email']), outside: epfNormalize_(epfPaperJurisdiction_(member)) === 'no',
    loan: String(loanAccountId || ''), app: epfPaperText_(application, ['Application ID']), appDate: epfPaperText_(application, ['Application Date']), sanction: epfPaperText_(application, ['Sanction Number']), sanctionDate: epfPaperText_(application, ['Sanction Date']),
    type: String(loanType || 'Loan'), purpose: epfPaperText_(application, ['Loan Purpose']) || (kind === 'FESTIVAL' ? 'Festival' : 'Not recorded'), asked: num(application, 'Requested Loan Amount'), sanctioned: num(application, 'Sanctioned Amount') || num(application, 'Requested Loan Amount'),
    fee: kind === 'FESTIVAL' ? 0 : fee, feeDate: epfPaperText_(application, ['Processing Fee Received Date']), surety: surety, suretyId: suretyId, nominee: String(nom['Nominee Name'] || ''), relation: String(nom.Relationship || ''),
    amount: Number(amount) || 0, rate: Number(rate) || 0, months: rows.length || Number(months) || 0, emi: Number(emi) || 0, paid: epfPaperDay_(paidOn), last: epfPaperDay_(epfPaperPlus_(paidOn, EPF_PAPER_DAYS_)),
    first: epfPaperDay_(firstEmi), end: rows.length ? String(rows[rows.length - 1][1]) : epfPaperDay_(firstEmi), grace: epfPaperDay_(epfPaperPlus_(firstEmi, 3)), rows: rows, interest: sum(3), total: sum(5), after: after,
    day: epfEmiDayWords_(EPF_EMI_DAYS_.indexOf(firstEmi.getDate()) >= 0 ? firstEmi.getDate() : EPF_EMI_DAY_USUAL_),
    longFirst: rows.length > 0 && epfNextEmiDate_(paidOn, firstEmi.getDate()).getTime() === firstEmi.getTime() && paidOn.getDate() > EPF_FIRST_EMI_AFTER_DAY_,
    oldPrincipal: oldPrincipal, oldInterest: oldInterest, second: second ? { date: first, amount: Math.max(0, epfCbRound_((num(application, 'Total Disbursed Amount') || num(loan, 'Loan Amount Disbursed')) - amount)) } : null,
    cash: cash, bank: String(t.bankName || epfPaperText_(member, ['Bank Name']) || ''), account: account ? account.slice(-4) : '', from: String(t.fundAccount || 'Not recorded'), reference: String(t.transferReference || 'Not recorded'),
    today: epfPaperDay_(new Date()), head: epfPaperHeadParse_(epfPaperHeadText_()) };
}

/* ---------------- how a page is drawn ---------------- */

const EPF_PAPER_CSS_ = '@page{size:A4;margin:11mm 13mm}body{font-family:Cambria,Georgia,"Times New Roman",serif;font-size:10.2pt;line-height:1.38;color:#202a38;margin:0}p{margin:0 0 6px}ol{margin:0 0 6px;padding-left:20px}li{margin-bottom:3px}' +
  'h4{margin:9px 0 4px;color:#173557;font-size:10.8pt}table{border-collapse:collapse;width:100%}td,th{vertical-align:top;text-align:left}.t{margin:0 0 8px;font-size:9.7pt}.t td,.t th{border:1px solid #c9d1da;padding:3px 6px}.t th{background-color:#f4f2ea;color:#173557}.t .k{width:35%}' +
  '.em{font-size:8.4pt}.em td,.em th{text-align:right;padding:1px 6px}.em .c{text-align:center}.sp td{height:20px}.pg{page-break-after:always}.end{page-break-after:auto}.kn{color:#1e5c55}.sm{font-size:8.6pt;color:#536172}.ttl{text-align:center;color:#173557;margin:8px 0}.ttl .kn{font-size:13pt}.ttl b{font-size:13pt}' +
  '.of{border:1px dashed #8a94a0;padding:7px;margin:12px 0 4px;font-size:9.4pt}.box{border:1px solid #333;font-size:8pt}.sg td{text-align:center;font-size:9.4pt;padding:0 10px}.sg .l{border-bottom:1px solid #333;height:38px}.y{background-color:#fff3a8;padding:6px;margin-bottom:6px;font-weight:bold}.cells{width:auto;margin-top:3px}.cells td{border:1px solid #777;width:17px;height:20px;background-color:#ffffff}' +
  '.nach{border:2px solid #173557;padding:6px 9px;font-size:8.8pt}.nach p{margin:0 0 4px}.nr{margin-bottom:4px}.nr td{vertical-align:middle}.nr .y{margin:0;padding:3px 5px}.big{border:2px solid #333;padding:2px 10px;font-weight:bold;font-size:12pt}.r{text-align:right}tr{page-break-inside:avoid}';

function epfPaperTable_(rows) { return '<table class="t">' + rows.filter(Boolean).map(function (r) { return '<tr><th class="k">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</table>'; }
function epfPaperGrid_(head, rows, cls) { return '<table class="t ' + (cls || '') + '"><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'; }
function epfPaperBox_(on) { return '<span class="box">&nbsp;' + (on ? 'X' : '&nbsp;') + '&nbsp;</span>'; }
function epfPaperLine_(n) { return '_'.repeat(n); }
function epfPaperCells_(n) { return '<table class="cells"><tr>' + '<td>&nbsp;</td>'.repeat(n) + '</tr></table>'; }
// Places for signatures side by side; image: the signature drawn in the portal.
function epfPaperSign_(names, image) {
  const pad = names.length === 1 ? '<td style="width:58%"></td>' : '';
  return '<table class="sg"><tr>' + pad + names.map(function (n, i) { return '<td class="l" style="vertical-align:bottom">' + (image && i === 0 ? '<img src="' + image + '" style="height:36px">' : '&nbsp;') + '</td>' + (i < names.length - 1 ? '<td></td>' : ''); }).join('') + '</tr><tr>' + pad + names.map(function (n, i) { return '<td>' + n + '</td>' + (i < names.length - 1 ? '<td></td>' : ''); }).join('') + '</tr></table>';
}
function epfPaperMast_(small) {
  const px = small ? 58 : 84;
  return '<table style="border-bottom:2px solid #c5a35a;margin-bottom:6px"><tr><td style="width:' + (px + 12) + 'px"><img src="' + EPF_PAPER_EMBLEM_ + '" width="' + px + '" height="' + px + '"></td><td style="text-align:center;color:#173557">' +
    '<div class="kn" style="font-size:' + (small ? 14 : 17) + 'pt;font-weight:bold">ಭವಿಷ್ಯ ನಿಧಿ ನೌಕರರ ಸಹಕಾರಿ ಪತ್ತಿನ ಸಂಘ ನಿಯಮಿತ (ರಿ)</div><div style="font-size:' + (small ? 9.5 : 11) + 'pt;font-weight:bold">THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED (R)</div>' +
    '<div class="sm">Regn. No. AR\\5\\DI\\ARD\\10804\\83-84 · Dated 11-04-1984</div><div class="sm">Bhavishya Nidhi Bhavan, Block No. 89, New Block No. 10, Amargol Extension, Navanagar, Hubballi – 580025</div></td></tr></table>';
}
function epfPaperFoot_(d) {
  const parts = [d.head.emails.map(epfPaperEsc_).join(' · '), d.head.mobiles.map(epfPaperEsc_).join(' · ')].filter(Boolean);
  return parts.length ? '<div class="sm" style="border-top:1px solid #c5a35a;text-align:center;margin-top:12px;padding-top:4px">' + parts.join('<br>') + '</div>' : '';
}
function epfPaperTitle_(note, kn, en) { return '<div class="ttl">' + (kn ? '<div class="kn">' + kn + '</div>' : '') + (en ? '<b>' + en + '</b>' : '') + (note ? '<div class="sm"><i>' + note + '</i></div>' : '') + '</div>'; }
function epfPaperForm_(d, note, kn, en, body, plain) { return (plain ? '' : epfPaperMast_(true)) + epfPaperTitle_(note, kn, en) + body + (plain ? '' : epfPaperFoot_(d)); }
// A paper the member gives: plain paper, without the Society's heading and foot (owner, 28-12-2026); to: addressed to the Society.
function epfPaperPlain_(d, note, kn, en, body, to) { return epfPaperForm_(d, note, kn, en, (to ? '<p>To<br><b>' + EPF_PAPER_SOCIETY_ + '</b>, Navanagar, Hubballi – 580025</p>' : '') + body, true); }
function epfPaperYours_() { return '<table><tr><td style="width:62%"></td><td style="text-align:center"><span class="kn">ತಮ್ಮ ವಿಶ್ವಾಸಿ</span><br>Yours faithfully,<br><br><br><span class="kn">ಅಧಿಕೃತ ಸಹಿ</span><br><b>Authorised Signatory</b></td></tr></table>'; }
// A letter on the full letterhead: office bearers above, directors at the left. Without the names (Society Letterhead) both are left out.
function epfPaperLetter_(d, to, subject, body, last) {
  const head = d.head, office = head.office.length ? '<table class="t" style="margin-bottom:8px"><tr>' + head.office.map(function (o) { return '<td style="text-align:center;font-size:8.6pt"><b>' + epfPaperEsc_(o.name) + '</b><br>' + epfPaperEsc_(o.post) + (o.mobile ? '<br>' + epfPaperEsc_(o.mobile) : '') + '</td>'; }).join('') + '</tr></table>' : '';
  const text = '<table><tr><td>Ref: <b>' + epfPaperEsc_(d.ref || d.loan) + '</b></td><td class="r">Date: <b>' + d.today + '</b></td></tr></table><p>To<br>' + to + '</p><p><b>Subject:</b> ' + subject + '</p><p>Dear Sir / Madam,</p>' + body + (last ? epfPaperYours_() : '');
  return epfPaperMast_(false) + office + (head.directors.length ? '<table><tr><td style="width:22%;border-right:1px solid #c5a35a;padding-right:8px;font-size:8.6pt"><b class="kn">ನಿರ್ದೇಶಕರು</b><br><b>Directors</b><br><br>' + head.directors.map(epfPaperEsc_).join('<br><br>') + '</td><td style="padding-left:12px">' + text + '</td></tr></table>' : text) + epfPaperFoot_(d);
}

/* ---------------- the papers (wording approved by the owner, 27-12-2026) ---------------- */

function epfPaperWho_(d) { const e = epfPaperEsc_; return [['Member', [e(d.name), e(d.id), d.emp ? 'Employee ID ' + e(d.emp) : ''].filter(Boolean).join(' · ')], ['Loan account / sanction', [e(d.loan), e(d.sanction)].filter(Boolean).join(' · ')], ['Loan paid', epfPaperRs_(d.amount) + ' (' + epfPaperWords_(d.amount) + ') on ' + d.paid]]; }
function epfPaperRepay_(d) {
  return d.kind === 'FESTIVAL' ? 'One payment of ₹24,000 (₹23,456 advance and ₹544 fixed charge) by ' + d.first + '; accepted without late charge up to ' + d.grace
    : d.kind === 'DEPOSIT' ? 'One payment of the loan and its interest at ' + d.rate + '% a year, about ' + epfPaperRs_(d.emi) + ', by ' + d.first
    : 'EMI ' + epfPaperRs_(d.emi) + ' by the ' + d.day + ' of each month, ' + d.first + ' to ' + d.end + ', at ' + d.rate + '% a year';
}
const EPF_PAPER_DRAW_ = {
  LETTER: function (d) {
    const e = epfPaperEsc_, rs = epfPaperRs_, regular = d.kind === 'REGULAR', running = d.oldPrincipal > 0 && !d.second;
    const one = epfPaperLetter_(d, '<b>' + e(d.name) + '</b>' + (d.des ? ', ' + e(d.des) : '') + (d.office ? '<br>' + e(d.office) : ''), 'Loan of ' + rs(d.amount) + ' paid to you: details and repayment',
      '<p class="kn">ಸಂಘದಿಂದ ಹಾರ್ದಿಕ ಶುಭಾಶಯಗಳು. ನಿಮ್ಮ ಸಾಲದ ಮೊತ್ತ ' + rs(d.amount) + ' ಅನ್ನು ' + d.paid + ' ರಂದು ಪಾವತಿಸಲಾಗಿದೆ ಎಂದು ತಿಳಿಸಲು ಸಂತೋಷಪಡುತ್ತೇವೆ.</p>' +
      '<p>Warm greetings from the Society. We are happy to tell you that your loan of <b>' + rs(d.amount) + '</b> (' + epfPaperWords_(d.amount) + ') was paid on <b>' + d.paid + '</b>. Thank you for your trust in the Society. We wish you well in the purpose for which you took it.</p>' +
      (d.second ? '<p>This is the second part of your sanctioned loan.' + (d.second.amount > 0 ? ' ' + rs(d.second.amount) + ' was paid on ' + d.second.date + '.' : '') + '</p>' : '') +
      '<h4>1. Your application</h4>' + epfPaperTable_([['Member', e(d.name) + ' · ' + e(d.id)], ['Application', e(d.app) + (d.appDate ? ', dated ' + d.appDate : '')], ['Loan type and purpose', e(d.type) + ' · ' + e(d.purpose)], ['Amount asked / sanctioned', rs(d.asked || d.sanctioned) + ' / ' + rs(d.sanctioned || d.amount)],
        d.sanction ? ['Sanction', e(d.sanction) + (d.sanctionDate ? ', dated ' + d.sanctionDate : '')] : null, d.fee > 0 ? ['Processing fee', rs(d.fee) + ', received' + (d.feeDate ? ' on ' + d.feeDate : '')] : null, d.surety || d.nominee ? ['Surety / nominee', e(d.surety || 'None') + ' / ' + e(d.nominee || 'None')] : null]) +
      '<h4>2. The payment to you</h4>' + epfPaperTable_([['Loan account', e(d.loan)], ['Paid to', d.cash ? 'Paid to you in cash against your signed voucher no. ' + e(d.reference) : e(d.bank || 'Your bank account') + (d.account ? ', account ending ' + e(d.account) : '')], ['Paid from and reference', e(d.from) + (d.cash ? '' : ' · ' + e(d.reference))],
        regular ? ['Old balance on this account', d.oldPrincipal > 0 ? rs(d.oldPrincipal) + ' principal' + (d.oldInterest > 0 ? ' + ' + rs(d.oldInterest) + ' interest up to the payout date' : '') : 'Nil'] : null, regular ? ['Loan balance after this payment', '<b>' + rs(d.after) + '</b>' + (d.oldInterest > 0 ? ' and the interest above' : '')] : null]) +
      (running ? '<p>Your earlier loan and this payment are now one loan in the same account. The EMI and the schedule enclosed replace the earlier ones.</p>' : '') +
      '<p>Please check the credit in your bank account, and tell us at once if anything above is not right.</p><p class="sm r">Repayment and enclosures: next page</p>');
    const repay = regular ? [['Interest', d.rate + '% a year on the reducing balance'], ['Monthly instalment (EMI)', '<b>' + rs(d.emi) + '</b>, by the ' + d.day + ' of each month'], ['Interest over the whole term', 'About ' + rs(d.interest, true) + ', if every EMI is paid on its date'], ['First and last EMI', d.first + ' and ' + d.end + ' (' + d.months + ' months)']]
      : d.kind === 'FESTIVAL' ? [['Repayment', 'One payment of <b>₹24,000</b>: ₹23,456 advance and ₹544 fixed charge'], ['Due', '<b>' + d.first + '</b>; accepted without late charge up to ' + d.grace]]
      : [['Interest', d.rate + '% a year, only up to the day you repay'], ['Repayment', 'One payment of the loan and its interest, about <b>' + rs(d.emi) + '</b>, by <b>' + d.first + '</b>']];
    const two = epfPaperForm_(d, 'Disbursement letter · page 2 of 2', '', '', '<p>' + e(d.name) + ' · ' + e(d.loan) + ' · ' + d.paid + '</p><h4>3. Repayment</h4>' + epfPaperTable_(repay) +
      (d.kind === 'DEPOSIT' ? '<p>If it is not repaid by then, the loan and its interest are adjusted with your fixed deposit, after approval by a second person.</p>' : '') +
      '<h4>4. How to pay</h4><p>Pay from the portal, <b>Upload a Payment</b>, by UPI or bank transfer. ' + (regular ? 'The EMI comes by ECS only after your mandate is accepted by the bank. ' : '') + 'Your balance on any day is in <b>My Permanent Accounts</b> in the portal. ' + (regular ? 'You may pay more than the EMI, or close the loan early, on any day.' : 'You may repay it earlier, on any day.') + '</p>' +
      '<h4>5. Papers to return</h4><p>Please sign the enclosed papers and return them <b>within 30 days, by ' + d.last + '</b>. The list with this letter says how each one comes back.</p>' +
      '<h4>6. If a payment is difficult</h4><p>Write to us before the due date from <b>Enquiry / Grievance</b> in the portal, or speak to the Society office. We will try to find a way together.</p>' +
      '<p class="kn">ಸಂಘದ ಮೇಲಿನ ನಿಮ್ಮ ವಿಶ್ವಾಸಕ್ಕೆ ಧನ್ಯವಾದಗಳು.</p><p>Thank you once again. We wish you and your family well.</p><p><b>For ' + EPF_PAPER_SOCIETY_ + '</b><br><span class="sm">This letter is made by the Society’s portal from its records and needs no signature.</span></p>' +
      '<h4>Enclosed</h4><ol>' + (regular ? '<li>Repayment schedule</li>' : '') + '<li>List of papers, with each paper that your loan needs</li><li>Undertaking and repayment consent</li></ol>');
    return [one, two];
  },
  SCHEDULE: function (d) {
    const e = epfPaperEsc_, who = ['Member / loan account', [e(d.name), e(d.id), e(d.loan)].join(' · ')];
    if (d.kind !== 'REGULAR') return [epfPaperForm_(d, 'Enclosure to the disbursement letter', 'ಸಾಲ ಮರುಪಾವತಿ', 'REPAYMENT', epfPaperTable_([who, ['Loan', epfPaperRs_(d.amount) + ' paid on ' + d.paid], ['Repayment', epfPaperRepay_(d)]]) +
      (d.kind === 'DEPOSIT' ? '<p>If it is repaid earlier, interest is charged only up to that day. If it is not repaid by the last day, the loan and its interest are adjusted with your fixed deposit, after approval by a second person.</p>' : ''))];
    const head = ['No.', 'Due date', 'Balance before ₹', 'Interest ₹', 'Principal ₹', 'EMI ₹', 'Balance after ₹'], money = function (v) { return epfPaperRs_(String(v).replace(/[^0-9.-]/g, ''), true).slice(1); };
    const line = function (r) { return '<tr' + (Number(r[0]) % 12 === 0 ? ' style="border-bottom:2px solid #c5a35a"' : '') + '><td class="c">' + e(r[0]) + '</td><td class="c">' + e(r[1]) + '</td>' + r.slice(2).map(function (v) { return '<td>' + money(v) + '</td>'; }).join('') + '</tr>'; };
    const table = function (rows, tail) { return '<table class="t em"><tr>' + head.map(function (h) { return '<th class="c">' + h + '</th>'; }).join('') + '</tr>' + rows.map(line).join('') + (tail || '') + '</table>'; };
    const total = '<tr><td colspan="3"><b>Total</b></td><td><b>' + money(d.interest) + '</b></td><td><b>' + money(d.after) + '</b></td><td><b>' + money(d.total) + '</b></td><td></td></tr>';
    const read = '<h4>How to read this schedule</h4><ol><li>It is worked out with one month’s interest for each EMI. The books charge interest for the <b>actual days</b> up to the date you pay, so the interest, the principal and the last EMI may differ a little.</li>' +
      (d.longFirst ? '<li>The loan was paid after the 25th, so the first EMI is on <b>' + d.first + '</b>. It carries the interest for all the days from ' + d.paid + ', a little more than one month’s.</li>' : '') +
      '<li>An EMI paid early or a part payment reduces the balance and the interest.</li><li>Interest is taken first from every payment, then the principal.</li></ol>';
    const pages = [], per = 38; // lines on a page
    for (let i = 0; i < d.rows.length; i += per) pages.push(d.rows.slice(i, i + per));
    return pages.map(function (rows, i) {
      return epfPaperForm_(d, 'Enclosure to the disbursement letter · page ' + (i + 1) + ' of ' + pages.length, 'ಸಾಲ ಮರುಪಾವತಿ ವೇಳಾಪಟ್ಟಿ', 'REPAYMENT SCHEDULE',
        (i ? '' : epfPaperTable_([who, ['Loan and interest', (d.oldPrincipal > 0 ? epfPaperRs_(d.after) + ' after the payment of ' : '') + epfPaperRs_(d.amount) + (d.oldPrincipal > 0 ? ' on ' : ' paid on ') + d.paid + ', ' + d.rate + '% a year'], ['EMI', epfPaperRs_(d.emi) + ' for ' + d.months + ' months, ' + d.first + ' to ' + d.end]])) +
        table(rows, i === pages.length - 1 ? total : '') + (i === pages.length - 1 ? read : '<p class="sm r">Continued on the next page</p>'));
    });
  },
  LIST: function (d) {
    const list = (d.papers || []).filter(function (p) { return p !== 'UNDERTAKING'; }), kinds = EPF_PAPER_KINDS_;
    return [epfPaperForm_(d, 'Enclosure to the disbursement letter', 'ಹಿಂತಿರುಗಿಸಬೇಕಾದ ಕಾಗದಗಳ ಪಟ್ಟಿ', 'LIST OF PAPERS TO RETURN', epfPaperTable_(epfPaperWho_(d)) + '<p>Please sign the papers below and return them <b>within 30 days, by ' + d.last + '</b>.</p>' +
      epfPaperGrid_(['Paper', 'What you do', 'How it comes back'], [['Undertaking and repayment consent', 'Choose how you pay and sign on the screen', 'In the portal']].concat(list.map(function (p) { const k = kinds[p]; return [(k.no ? 'Paper ' + k.no + '. ' : '') + epfPaperEsc_(p === 'OTHER' && d.other || k.name), k.todo, k.how]; }))) +
      '<p>If they are not received by ' + d.last + ', the charge in your sanction letter is ₹100 a day from the 31st day. You may ask the Society to waive it.</p>' + (list.some(function (p) { return kinds[p].original; }) ? '<p>Papers marked “Paper” must reach the Society office in original.</p>' : '') +
      '<p>In the portal: <b>Track Loan Application → Loan papers</b>. Each paper can be downloaded and uploaded there, and you see what the Society has received.</p>')];
  },
  UNDERTAKING: function (d) {
    const e = epfPaperEsc_, n = '<b>' + e(d.name) + '</b>', signed = d.signature || null, regular = d.kind === 'REGULAR';
    return [epfPaperPlain_(d, signed ? 'Signed in the portal' : 'Signed in the portal · on paper only if you cannot sign in', EPF_PAPER_KINDS_.UNDERTAKING.kn, 'MEMBER’S UNDERTAKING AND REPAYMENT CONSENT', epfPaperTable_(epfPaperWho_(d).concat([['Repayment', epfPaperRepay_(d)]])) +
      '<p>I, ' + n + ', declare that:</p><ol><li>I have read the sanction letter, the disbursement letter and the repayment ' + (regular ? 'schedule' : 'terms') + '.</li><li>' + (d.cash ? 'I have received the amount above in cash.' : 'The amount above has reached my bank account. If it has not, I will tell the Society at once.') + '</li><li>I will repay the loan and its interest under the sanction letter, the registered Bye-laws and the ' + (regular ? 'schedule' : 'terms above') + '.</li>' +
      '<li>I will give this loan’s intimation to my office where the service rules require it (Paper 3).</li><li>I will give the papers asked with this loan by ' + d.last + '.</li><li>The payments I make are counted when they are found in the Society’s bank statement.</li></ol>' +
      (regular ? '<p><b>I will pay the EMI by</b></p><p>' + epfPaperBox_(d.mode === EPF_PAPER_ECS_) + ' ECS / NACH (Paper 2; until the bank accepts it, by UPI or bank transfer)<br>' + epfPaperBox_(!!d.mode && d.mode !== EPF_PAPER_ECS_) + ' UPI or bank transfer every month</p>' : '') +
      (signed ? '<p>Signed on the screen on <b>' + e(signed.at) + '</b>, in a session opened with a code by email.</p>' : '<p>Place: ' + epfPaperLine_(18) + ' &nbsp; Date: ' + epfPaperLine_(18) + '</p>') + epfPaperSign_(['Signature of the member<br>' + n], signed && signed.image) +
      (d.nominee ? '<h4>Nominee: for information only</h4><p>I, <b>' + e(d.nominee) + '</b>' + (d.relation ? ' (' + e(d.relation) + ' of the member)' : '') + ', have been told of this loan and its repayment. This is only information. It does not make me a borrower, co-applicant or surety.</p>' + epfPaperSign_(['Signature of the nominee<br><b>' + e(d.nominee) + '</b>']) : '') +
      '<p class="sm">In the portal the member signs on the screen after a code by email. That is a record of consent, not an Aadhaar eSign or a digital signature certificate.</p>', true)];
  },
  USE: function (d) {
    const b = epfPaperBox_(), l = epfPaperLine_;
    return [epfPaperPlain_(d, 'Paper 1', EPF_PAPER_KINDS_.USE.kn, 'UTILISATION CERTIFICATE', epfPaperTable_(epfPaperWho_(d).concat([['Purpose sanctioned', epfPaperEsc_(d.purpose)], ['To be given by', d.last]])) +
      '<p>I certify that the loan named above was used for the purpose for which it was sanctioned, as follows:</p>' + epfPaperGrid_(['Date', 'Paid to', 'For what', 'Bill / receipt no.', 'Amount ₹'], [0, 1, 2, 3, 4].map(function () { return ['&nbsp;', '', '', '', '']; }).concat([['', '', '', '<b>Total</b>', '']]), 'sp') +
      '<p>' + b + ' The whole loan has been used.</p><p>' + b + ' ₹ ' + l(14) + ' is not yet used. It will be used by ' + l(14) + ' and I will send a second certificate then.</p>' +
      '<ol><li>Copies of the bills or receipts are attached ' + b + ' Yes &nbsp; ' + b + ' Not available, because ' + l(26) + '</li><li>The Society may ask me for the original bills.</li><li>I know that a loan used for another purpose may be called back under the terms of my sanction letter and the registered Bye-laws of the Society.</li></ol>' +
      '<p>Place: ' + l(18) + ' &nbsp; Date: ' + l(18) + '</p>' + epfPaperSign_(['Signature of the member<br><b>' + epfPaperEsc_(d.name) + '</b>']) + '<div class="of"><b>For the office</b> &nbsp; Received on ' + l(12) + ' &nbsp; Checked by ' + l(16) + ' &nbsp; ' + b + ' Accepted &nbsp; ' + b + ' Sent back: ' + l(14) + '</div>', true)];
  },
  // In the field order of the ECS / NACH mandate of Punjab National Bank (01-10-2015): PNB is the sponsor bank, the Society collects, the member's account may be with any bank.
  ECS: function (d) {
    const e = epfPaperEsc_, on = epfPaperBox_(true), off = epfPaperBox_(), l = epfPaperLine_;
    const two = function (a, b) { return '<table class="nr"><tr><td>' + a + '</td><td class="r">' + b + '</td></tr></table>'; }, cells = function (label, n, after) { return '<table class="nr"><tr><td class="y" style="width:1%;white-space:nowrap">' + label + '</td><td class="y">' + epfPaperCells_(n) + '</td>' + (after || '') + '</tr></table>'; };
    return [epfPaperPlain_(d, 'Paper 2 · collected through Punjab National Bank, the Society’s bank', EPF_PAPER_KINDS_.ECS.kn, 'ECS / NACH DEBIT MANDATE', '<p>Your account may be with <b>any bank</b>, such as SBI, HDFC, ICICI or PNB. <b>Write only the account number and the IFSC by hand</b> in the two yellow lines, and sign as in your bank.</p>' +
      '<div class="nach">' + two('<b>UMRN</b> <i>(filled by the bank)</i> ' + l(30), 'Date <b>' + d.today + '</b>') +
      two('Sponsor bank <b>PUNJAB NATIONAL BANK</b> &nbsp; Code <b>' + e(d.head.sponsor || l(16)) + '</b>', 'Utility code of the Society <b>' + e(d.head.utility || l(20)) + '</b>') +
      two(on + ' Create &nbsp; ' + off + ' Modify &nbsp; ' + off + ' Cancel', 'To debit ' + on + ' SB &nbsp; ' + off + ' CA &nbsp; ' + off + ' CC &nbsp; ' + off + ' Other') +
      '<p>I / We hereby authorise <b>' + EPF_PAPER_SOCIETY_ + '</b> to debit my / our account</p>' + cells('<b>Bank account number</b>', 20) +
      '<p>with my bank <b>' + e(d.bank || l(46)) + '</b></p>' + cells('<b>IFSC of my branch</b>', 11, '<td class="r" style="vertical-align:middle">or MICR ' + l(14) + '</td>') +
      two('an amount of rupees <b>' + epfPaperWords_(d.emi).replace(/^Rupees /, '') + '</b>', '<span class="big">' + epfPaperRs_(d.emi) + '</span>') +
      two('Frequency ' + on + ' <b>Monthly</b> ' + off + ' Quarterly ' + off + ' Half-yearly ' + off + ' Yearly ' + off + ' As presented', 'Debit type ' + off + ' Fixed ' + on + ' <b>Maximum amount</b>') +
      two('Reference 1 (loan account) <b>' + e(d.loan) + '</b>', 'Mobile <b>' + e(d.mobile || l(12)) + '</b>') + two('Reference 2 (Member ID) <b>' + e(d.id) + '</b>', 'Email <b>' + e(d.email || l(20)) + '</b>') +
      '<p>I agree to the debit of mandate processing charges by the bank, as in its latest schedule of charges.</p><p>Period from <b>' + d.first + '</b> to <b>' + d.end + '</b></p>' +
      epfPaperSign_(['1. Signature of the account holder<br>Name as in the bank: ' + l(22), '2. Second holder, if a joint account<br>Name as in the bank: ' + l(22)]) +
      '<p class="sm" style="margin:4px 0 0">I have read this mandate and I authorise the Society to debit my account as above. I understand that I may cancel or change it by writing to the Society or to the bank where I authorised the debit.</p></div>' +
      '<h4>What you do</h4><ol><li>Check the bank name printed above. If your salary or EMI account is with another bank, strike it out and write that bank’s name.</li><li>Attach one cancelled cheque leaf, or a copy of the first page of the pass book, of the same account.</li>' +
      '<li><b>Give the signed original to the Society office. Do not take it to your own bank or to PNB.</b> A picture is not enough for the bank.</li></ol><p class="kn">ಸಹಿ ಮಾಡಿದ ಮೂಲ ಪ್ರತಿಯನ್ನು ಸಂಘದ ಕಚೇರಿಗೆ ಕೊಡಿ. ನೀವು ಯಾವ ಬ್ಯಾಂಕಿಗೂ ಹೋಗಬೇಕಾಗಿಲ್ಲ; ಸಂಘವು ಅದನ್ನು ಪಂಜಾಬ್ ನ್ಯಾಷನಲ್ ಬ್ಯಾಂಕಿಗೆ ಸಲ್ಲಿಸುತ್ತದೆ.</p>' +
      '<h4>What follows</h4><ol><li>The Society gives this mandate to Punjab National Bank, where it has its account. PNB sends it to your bank for acceptance.</li><li>After acceptance your EMI goes from your account to the Society’s PNB account each month. Until then, please pay the EMI by UPI or bank transfer.</li></ol>' +
      '<div class="of"><b>For the office</b> &nbsp; Given to PNB on ' + l(12) + ' &nbsp; Accepted by the member’s bank on ' + l(12) + ' &nbsp; UMRN ' + l(20) + '</div>')];
  },
  OFFICE: function (d) {
    const e = epfPaperEsc_, b = epfPaperBox_(), l = epfPaperLine_, regular = d.kind === 'REGULAR', n = '<b>' + e(d.name) + '</b>', place = e(d.office || l(30));
    const own = '<table><tr><td>From<br>' + n + (d.des ? ', ' + e(d.des) : '') + '<br>' + [d.emp ? 'Employee ID ' + e(d.emp) : '', place].filter(Boolean).join(', ') + '</td><td class="r">Date: ' + l(16) + '</td></tr></table><p>To<br><b>The Regional P.F. Commissioner / Officer-in-charge</b><br>Employees’ Provident Fund Organisation, ' + place + '<br><b>(Through proper channel)</b></p>' +
      '<p><b>Subject:</b> Intimation of a loan taken from the employees’ co-operative credit society: rule 18(3) of the Central Civil Services (Conduct) Rules, 1964</p><p>Sir / Madam,</p>' +
      '<p>I submit this intimation of the loan below, for the office record. Loans taken are included in “movable property” in rule 18, Explanation I(1)(b), and a transaction above two months’ basic pay is reported within one month (rule 18(3); DOPT O.M. No. 11013/1/87-Estt.(A) dated 27-03-1987).</p>' +
      epfPaperTable_([['Lender', EPF_PAPER_SOCIETY_ + ', Navanagar, Hubballi – 580025'], ['Amount and date', epfPaperRs_(d.amount) + ' on ' + d.paid], ['Purpose', e(d.purpose)], ['Interest and repayment', regular ? d.rate + '% a year on the reducing balance; EMI ' + epfPaperRs_(d.emi) + ' for ' + d.months + ' months' : epfPaperRepay_(d)], d.surety ? ['Surety', e(d.surety)] : null,
        ['My basic pay a month', '₹ ' + l(18)], ['Is the loan above two months’ basic pay?', b + ' Yes &nbsp;&nbsp; ' + b + ' No, given for information'], ['Does the lender have official dealings with me in my present duty?', b + ' No &nbsp;&nbsp; ' + b + ' Yes (previous sanction dated ' + l(12) + ')'], ['Other loans now running', l(34)]]) +
      '<p>The loan is taken for my own need. I will repay it from my salary, and I will report any later loan in the same way.</p><p>The Society’s letter confirming the loan is attached.</p>' + epfPaperSign_(['Signature of the employee<br>' + n]) +
      '<div class="of"><b>Office acknowledgement</b><br>Received on ' + l(14) + ' &nbsp; Inward / diary no. ' + l(18) + '<br><br>Name, designation, signature and seal ' + l(40) + '</div><p class="sm">Upload the acknowledged copy in the portal. The Society does not send this paper to the office by itself.</p>';
    const ours = epfPaperLetter_(d, '<b>The Regional P.F. Commissioner / Officer-in-charge</b><br>EPFO, ' + place, 'Loan of ' + e(d.name) + (d.des ? ', ' + e(d.des) : '') + ': confirmation', '<p>This confirms, for the record of your office, the loan given by this Society to its member who works in your office:</p>' +
      epfPaperTable_([['Member', e(d.name) + (d.emp ? ', Employee ID ' + e(d.emp) : '')], ['Loan', epfPaperRs_(d.amount) + ' on ' + d.paid], ['Purpose', e(d.purpose)], regular ? ['Interest', d.rate + '% a year, reducing balance'] : null, ['Repayment', regular ? 'EMI ' + epfPaperRs_(d.emi) + ', ' + d.months + ' months' : epfPaperRepay_(d)]]) +
      '<p>This letter goes with the member’s own intimation under the Central Civil Services (Conduct) Rules, 1964.</p>' + ((d.papers || []).indexOf('SALARY') >= 0 ? '<p>The Society also requests your <b>prior concurrence in writing</b> for deduction of the instalment from the member’s salary, under the first proviso to section 34(1) of the Karnataka Co-operative Societies Act, 1959. The form is Paper 6. Total deductions may not be more than half of the salary (section 34(1), provisos).</p>' : '') +
      '<p>Please return the acknowledgement on the member’s copy.</p>', true);
    return [epfPaperPlain_(d, 'Paper 3 · from the member, so it is on plain paper', EPF_PAPER_KINDS_.OFFICE.kn, 'INTIMATION OF LOAN TAKEN', own), ours];
  },
  CHEQUE: function (d) {
    const l = epfPaperLine_, n = '<b>' + epfPaperEsc_(d.name) + '</b>';
    return [epfPaperPlain_(d, 'Paper 4 · only when the Society asks for it', EPF_PAPER_KINDS_.CHEQUE.kn, 'LETTER WITH THE SECURITY CHEQUE', epfPaperTable_(epfPaperWho_(d).concat([['Cheque', 'No. ' + l(14) + ' &nbsp; Bank and branch ' + l(26)]])) +
      '<table style="border:2px solid #173557;background-color:#f2f7f4;margin-bottom:8px"><tr><td style="padding:6px 12px"><b>HOW TO WRITE THE CHEQUE</b><br><i>A/c payee only</i></td><td class="r" style="padding:6px 12px">Date: <u>leave empty</u></td></tr><tr><td colspan="2" style="padding:4px 12px">Pay <b><u>' + EPF_PAPER_SOCIETY_ + '</u></b></td></tr>' +
      '<tr><td style="padding:4px 12px">Rupees <b><u>' + epfPaperWords_(d.amount).replace(/^Rupees /, '') + '</u></b></td><td class="r" style="padding:4px 12px"><span class="big">' + epfPaperRs_(d.amount) + '</span></td></tr><tr><td></td><td class="r" style="padding:6px 12px">Your signature, as in the bank</td></tr></table>' +
      '<p>I give this cheque to the Society as <b>security</b> for the loan named above. It is not a payment. I agree that:</p><ol><li>The cheque carries my signature, the payee and the amount. I authorise the Society to write the date and present it, only as said below (Negotiable Instruments Act, 1881, section 20).</li>' +
      '<li>The Society may present it only when three EMIs are unpaid or the loan has been called back, <b>and</b> it has first written to me and given me 15 days to pay.</li><li>What I have repaid before that day is written on the cheque, and only the balance then due is claimed (section 56).</li>' +
      '<li>I will keep enough money in the account after such a notice. I know that a dishonoured cheque may lead to a complaint (section 138), heard where the Society’s bank branch is (section 142(2)(a)).</li><li>If I close the account or change my bank, I give a new cheque within 15 days and this one is returned.</li><li>When the loan is closed, the Society returns the cheque within 15 days.</li></ol>' +
      '<p>Place: ' + l(18) + ' &nbsp; Date: ' + l(18) + '</p>' + epfPaperSign_(['Signature of the member<br>' + n, 'For the Society: cheque received<br>Name, date, safe custody no.']) + '<div class="of"><b>Returned</b> &nbsp; Cheque received back on ' + l(15) + ' &nbsp; Signature of the member ' + l(22) + '</div>', true)];
  },
  BOND: function (d) {
    const e = epfPaperEsc_, l = epfPaperLine_, surety = d.surety ? '<b>' + e(d.surety) + '</b>' + (d.suretyId ? ', Member ID ' + e(d.suretyId) : '') : l(40);
    const title = function (page, body) { return epfPaperPlain_(d, 'Paper 5 · members working outside Hubballi · page ' + page + ' of 2', EPF_PAPER_KINDS_.BOND.kn, 'UNDERTAKING BOND (MOU)', body); };
    return [title(1, '<div class="of" style="text-align:center">Space for e-stamp paper</div><p>This bond is made at Hubballi on ' + l(16) + ' between:</p><ol style="list-style-type:lower-alpha"><li><b>' + EPF_PAPER_SOCIETY_ + '</b>, Regn. No. AR\\5\\DI\\ARD\\10804\\83-84, Navanagar, Hubballi – 580025 (“the Society”);</li>' +
      '<li><b>' + e(d.name) + '</b>, Member ID ' + e(d.id) + (d.emp ? ', Employee ID ' + e(d.emp) : '') + ', working at ' + e(d.office || l(30)) + ', living at ' + e(d.address || l(40)) + ' (“the Member”); and</li><li>' + surety + ' (“the Surety”).</li></ol>' +
      '<p>The Member works outside Hubballi and has taken the loan below. This bond keeps the loan under the same conditions as for a member at Hubballi.</p>' + epfPaperTable_([['Loan', epfPaperRs_(d.amount) + ', paid on ' + d.paid + ', account ' + e(d.loan)], ['Repayment', 'EMI ' + epfPaperRs_(d.emi) + ' by the ' + d.day + ' of each month, ' + d.months + ' months, ' + d.rate + '% a year']]) +
      '<p><b>The Member agrees:</b></p><ol><li><b>Repayment.</b> To repay the loan and its interest as in the sanction letter, wherever the Member is posted.</li><li><b>Papers.</b> To give the papers asked with the loan by ' + d.last + '.</li>' +
      '<li><b>Salary.</b> To ask the present office, and every new office after a transfer, for written concurrence to deduct the EMI from salary, and then to sign the agreement (Karnataka Co-operative Societies Act, 1959, section 34).</li>' +
      '<li><b>Shares and deposits.</b> The Society has a charge on the Member’s shares, deposits and dividend for the loan and may set the loan off against them (section 35).</li><li><b>Changes.</b> To tell the Society within 15 days of any transfer, or change of address, mobile number, email or bank account.</li>' +
      '<li><b>Leaving service.</b> To repay the whole balance, or agree in writing how it is repaid, before retirement, resignation or deputation.</li></ol>'),
    title(2, '<ol start="7"><li><b>Notices.</b> A notice sent to the Member’s registered email and by post to the address above is treated as given to the Member. A message by WhatsApp is only an additional reminder.</li>' +
      '<li><b>Disputes.</b> A dispute about this loan between the Society and the Member or the Surety is referred to the Registrar of Co-operative Societies, or the officer he appoints, under section 70 of the Act, in the jurisdiction in which the Society is registered.</li>' +
      '<li><b>Courts.</b> Where the law lets a court hear a matter about this loan, the parties agree on the competent courts at Hubballi, to the extent the law allows. The Member will not object only because he or she works or lives elsewhere.</li>' +
      '<li><b>Award.</b> The Member knows that an award or order under the Act can be carried out by attachment and sale of property (section 101), and that property may be attached before an award if the Registrar is satisfied that a person means to put it out of reach (section 103).</li></ol>' +
      '<p><b>The Surety agrees:</b></p><ol start="11"><li>To pay the unpaid loan and interest if the Member does not. The Surety’s liability is the same as the Member’s (Indian Contract Act, 1872, sections 126 and 128). The Surety who pays may recover it from the Member (sections 140, 141 and 145).</li><li>Clauses 5, 7, 8 and 9 apply to the Surety also.</li></ol>' +
      '<p><b>All parties agree:</b></p><ol start="13"><li>The Act, the Karnataka Co-operative Societies Rules, 1960, the registered Bye-laws and the sanction letter apply. If this bond differs from the Act, the Rules or the Bye-laws, they decide.</li><li>The bond ends when the loan is fully repaid. The Society then gives it back, marked “Discharged”.</li>' +
      '<li>The Member and the Surety have read this bond, or it was read to them in a language they know, and they sign it of their own free will.</li></ol>' + epfPaperSign_(['The Member<br><b>' + e(d.name) + '</b>', 'The Surety<br><b>' + e(d.surety || '') + '</b>', 'For the Society<br><b>Authorised Signatory</b>']) +
      '<p><br><b>Witnesses</b></p>' + epfPaperSign_(['1. Name, address, Employee ID', '2. Name, address, Employee ID']))];
  },
  SALARY: function (d) {
    const l = epfPaperLine_, n = '<b>' + epfPaperEsc_(d.name) + '</b>', emi = epfPaperRs_(d.emi), b = epfPaperBox_();
    return [epfPaperPlain_(d, 'Paper 6', EPF_PAPER_KINDS_.SALARY.kn, 'SALARY DEDUCTION: OFFICE CONCURRENCE AND AGREEMENT', epfPaperTable_(epfPaperWho_(d).concat([['Amount to deduct each month', emi + ' from the salary of ' + l(16) + ', until the loan is repaid']])) +
      '<h4>Part A · Concurrence of the office (this comes first)</h4><p>Under the first proviso to section 34(1) of the Karnataka Co-operative Societies Act, 1959, this office gives its prior concurrence to an agreement by the employee named above for deduction of the amount above from salary and its payment to the Society. Total deductions will not be more than 50 per cent of the salary.</p>' +
      '<p>' + b + ' Concurrence given &nbsp;&nbsp; ' + b + ' Not given, because ' + l(34) + '</p>' + epfPaperSign_(['Drawing and Disbursing Officer<br>Name, date and seal', 'Competent authority<br>Name, date and seal']) +
      '<h4>Part B · Agreement of the member (signed after Part A)</h4><p>I, ' + n + ', agree with the Society under section 34(1) of the Act that my employer may deduct ' + emi + ' a month from my salary and pay it to the Society for the loan named above, until the loan and its interest are repaid. The agreement holds after a transfer, once the new office has given its concurrence.</p>' +
      epfPaperSign_(['Signature of the member<br>' + n + '<br>Date', 'For the Society<br><b>Authorised Signatory</b><br>Date']) + '<h4>What follows</h4><ol><li>The Society sends the office a written requisition with this agreement.</li><li>The office pays each deduction to the Society within fourteen days (section 34(2)).</li><li>When the loan is repaid, the Society tells the office to stop.</li></ol>' +
      '<p class="sm">The Karnataka High Court read section 34 in this way in Accountant General’s Office Employees’ Co-operative Bank Ltd. v. Union of India, W.P. 4273/2020, 19-03-2024: the agreement binds an employer that has given its concurrence first. The section does not apply to railways, mines and oil fields.</p>', true)];
  }
};

// One HTML page of the parts asked, each on a page of its own.
function epfPaperHtml_(parts, d) {
  const pages = parts.reduce(function (all, p) { return all.concat(EPF_PAPER_DRAW_[p](d)); }, []);
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + EPF_PAPER_CSS_ + '</style></head><body>' + pages.map(function (p, i) { return '<div class="pg' + (i === pages.length - 1 ? ' end' : '') + '">' + p + '</div>'; }).join('') + '</body></html>';
}
function epfPaperPdfBlob_(parts, d, fileName) { return Utilities.newBlob(epfPaperHtml_(parts, d), 'text/html', fileName + '.html').getAs('application/pdf').setName(fileName + '.pdf'); }
function epfPaperPdf_(parts, d, title) {
  const file = epfLoanDocumentFolder_().createFile(epfPaperPdfBlob_(parts, d, title + ' - ' + d.loan));
  epfShareSocietyFile_(file, d.email);
  return file;
}

/* ---------------- which papers a loan needs ---------------- */

function epfPaperWhich_(application, member, loanType, extra) {
  const want = { UNDERTAKING: true, OFFICE: true }, id = epfPaperText_(application, ['Application ID']);
  if (epfPaperLoanKind_(loanType) === 'REGULAR') {
    want.USE = want.ECS = true;
    if (epfNormalize_(epfPaperJurisdiction_(member)) === 'no') want.BOND = true;
  }
  const list = epfSafeCall_(function () { return epfSanctionGetChecklist_(id); }, null);
  if (list && list.nominee) want.NOMINEE = true;
  if (list && list.other) want.OTHER = true;
  epfPaperExtra_(extra).forEach(function (c) { want[c] = true; });
  epfPaperRows_(id).forEach(function (r) { if (epfPaperState_(r) !== 'NOT_NEEDED') want[String(epfReadCell_(r, 'Paper Code'))] = true; });
  return EPF_PAPER_ORDER_.filter(function (c) { return want[c]; });
}
function epfPaperExtra_(extra) { return (Array.isArray(extra) ? extra : []).map(String).filter(function (c) { return ['CHEQUE', 'BOND', 'SALARY'].indexOf(c) >= 0; }); }
function epfPaperTitleOf_(code) { const k = EPF_PAPER_KINDS_[code]; return (k.no ? 'Paper ' + k.no + ' - ' : '') + k.name.replace(/[\/:]/g, ' ').replace(/\s+/g, ' '); }

// The PDFs of one payout. The four older names stay, because the application, the Documents sheet and the emails use them.
function epfPaperGenerate_(member, application, loanAccountId, amount, rate, months, emi, paidOn, firstEmi, loanType, transfer) {
  const d = epfPaperData_(member, application, loanAccountId, amount, rate, months, emi, paidOn, firstEmi, loanType, transfer);
  d.papers = epfPaperWhich_(application, member, loanType, transfer && transfer.papers);
  d.mode = epfPaperText_(application, ['Member Repayment Mode']);
  d.other = epfPaperOther_(d.app);
  const out = { advicePdf: epfPaperPdf_(['LETTER', 'LIST'], d, 'Disbursement letter'), schedulePdf: epfPaperPdf_(['SCHEDULE'], d, 'Repayment schedule'), undertakingPdf: epfPaperPdf_(['UNDERTAKING'], d, 'Undertaking and repayment consent'), departmentPdf: epfPaperPdf_(['OFFICE'], d, epfPaperTitleOf_('OFFICE')), papers: d.papers, more: {} };
  d.papers.forEach(function (c) { if (EPF_PAPER_DRAW_[c] && ['UNDERTAKING', 'OFFICE'].indexOf(c) < 0) out.more[c] = epfPaperPdf_([c], d, epfPaperTitleOf_(c)); });
  return out;
}
function epfPaperOther_(id) { const list = epfSafeCall_(function () { return epfSanctionGetChecklist_(id); }, null); return list && list.other ? String(list.otherText || '') : ''; }
function epfPaperFiles_(docs) { return !docs ? [] : [docs.advicePdf, docs.schedulePdf, docs.undertakingPdf, docs.departmentPdf].concat(Object.keys(docs.more || {}).map(function (c) { return docs.more[c]; })); }

// The undertaking again with the signature drawn in the portal and the way of paying chosen there.
function epfPaperUndertaking_(member, application, loanAccountId, amount, rate, months, emi, firstEmi, loanType, signature, mode) {
  const paidOn = epfParseLoanDate_(epfReadCell_(application, 'Last Disbursement Date')) || epfParseLoanDate_(epfReadCell_(application, 'Disbursement Date')) || epfPaperToday_();
  const d = epfPaperData_(member, application, loanAccountId, amount, rate, months, emi, paidOn, firstEmi, loanType, { fundAccount: epfPaperText_(application, ['Disbursement Fund Account']) });
  d.mode = mode || epfPaperText_(application, ['Member Repayment Mode']);
  if (signature && signature.signatureBlob) d.signature = { at: signature.capturedAt, image: 'data:image/png;base64,' + Utilities.base64Encode(signature.signatureBlob.getBytes()) };
  return epfPaperPdf_(['UNDERTAKING'], d, 'Undertaking and repayment consent');
}

/* ---------------- the sheet Loan Papers ---------------- */

function epfPaperTableOf_(create) {
  if (!epfFindSheet_(EPF_PAPER_SHEET_)) {
    if (!create) return { records: [] };
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_PAPER_SHEET_);
    sheet.getRange(1, 1, 1, EPF_PAPER_HEADERS_.length).setValues([EPF_PAPER_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return create ? epfEnsureColumns_(EPF_PAPER_SHEET_, EPF_PAPER_HEADERS_) : epfReadTable_(EPF_PAPER_SHEET_, false);
}
function epfPaperRows_(applicationId, table) {
  const id = String(applicationId || '').trim();
  return (table || epfPaperTableOf_()).records.filter(function (r) { return epfPaperText_(r, ['Application ID']) === id; });
}
function epfPaperState_(r) { return epfPaperText_(r, ['Paper Status']).toUpperCase(); }
function epfPaperGiven_(r) { return epfPaperState_(r) === 'NOT_NEEDED' || !!epfReadCell_(r, 'Submitted At'); }
function epfPaperFlag_(r) { const s = epfPaperState_(r); return s === 'ACCEPTED' ? epfReadCell_(r, 'Confirmed At') ? 'ADMIN2' : 'ADMIN1' : s === 'SUBMITTED' ? 'PROVISIONAL' : ''; }

/*
 * Writes the rows of the papers asked. when: PAYOUT (they decide the late charge), PART2 (second part of a loan: only a new
 * certificate and intimation), LATER (the office asked afterwards). A paper already asked only gets its new form.
 */
function epfPaperOpen_(applicationId, memberId, loanAccountId, codes, when, lastDate, docs, by) {
  const table = epfPaperTableOf_(true), have = epfPaperRows_(applicationId, table), part = when === 'PART2' ? '2' : '1', other = epfPaperOther_(applicationId);
  let added = 0;
  codes.filter(function (c) { return when !== 'PART2' || c === 'USE' || c === 'OFFICE'; }).forEach(function (code) {
    const file = !docs ? null : code === 'UNDERTAKING' || code === 'NOMINEE' ? docs.undertakingPdf : code === 'OFFICE' ? docs.departmentPdf : (docs.more || {})[code], url = file ? file.getUrl() : '';
    const row = have.find(function (r) { return epfPaperText_(r, ['Paper Code']) === code && (epfPaperText_(r, ['Loan Part']) || '1') === part; });
    if (row) {
      const fields = url ? { 'Form URL': url } : {};
      if (when === 'LATER' && epfPaperState_(row) === 'NOT_NEEDED') Object.assign(fields, { 'Paper Status': 'ASKED', 'Asked When': when, 'Asked At': new Date(), 'Asked By': by, 'Last Date': lastDate, 'Remarks': '', 'Last Reminder': '' });
      if (Object.keys(fields).length) epfSetRecordFields_(table, row, fields);
      return;
    }
    epfAppendRecord_(EPF_PAPER_SHEET_, { 'Paper ID': epfNewId_('LPR'), 'Application ID': applicationId, 'Member ID': memberId, 'Loan Account ID': loanAccountId, 'Paper Code': code, 'Paper Name': code === 'OTHER' && other ? other : EPF_PAPER_KINDS_[code].name, 'Loan Part': part, 'Asked When': when,
      'Asked At': new Date(), 'Asked By': by, 'Last Date': lastDate, 'Form URL': url, 'Paper Status': 'ASKED' });
    added++;
  });
  return added;
}
// After a payout or "Regenerate". Older loans (paid before EPF_PAPER_FROM_) are left alone; a loan with rows only gets the new forms.
function epfPaperAfterPayout_(applicationId, memberId, loanAccountId, member, application, loanType, paidOn, secondPart, docs, extra, by) {
  if (paidOn.getTime() < EPF_PAPER_FROM_.getTime() && !epfPaperRows_(applicationId).length) return 0;
  const codes = docs && docs.papers || epfPaperWhich_(application, member, loanType, extra);
  const n = epfPaperOpen_(applicationId, memberId, loanAccountId, codes, secondPart ? 'PART2' : 'PAYOUT', epfPaperPlus_(paidOn, EPF_PAPER_DAYS_), docs, by);
  epfPaperSync_(applicationId);
  return n;
}

function epfPaperApp_(applicationId) {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, epfLoanPostDisbursementColumns_().concat(EPF_DOC_PENALTY_COLUMNS_, ['Utilisation Certificate URL', 'Utilisation Certificate Status', 'Utilisation Certificate Submitted Date', 'Utilisation Certificate Remarks',
    'Post-Disbursement Documents URL', 'Post-Disbursement Documents Status', 'Post-Disbursement Documents Submitted Date', 'Post-Disbursement Documents Remarks', 'Post-Disbursement Penalty Payment Intimation ID']));
  const row = table.records.find(function (r) { return epfPaperText_(r, ['Application ID']) === String(applicationId || '').trim(); });
  if (!row || epfNormalize_(epfReadCell_(row, 'Application Status')) !== 'disbursed') throw new Error('This loan is not recorded as paid out.');
  return { table: table, row: row };
}

// What was sent or decided on the older page is brought into the paper rows; then the 30 days are settled when all is in.
function epfPaperSync_(applicationId, waiverReason) {
  const table = epfPaperTableOf_();
  if (!epfPaperRows_(applicationId, table).length) return;
  const app = epfPaperApp_(applicationId), text = function (f) { return epfPaperText_(app.row, [f]); }, papers = epfPaperTableOf_(true), rows = epfPaperRows_(applicationId, papers);
  rows.filter(function (r) { return (epfPaperText_(r, ['Loan Part']) || '1') === '1'; }).forEach(function (r) {
    const code = epfPaperText_(r, ['Paper Code']), old = (EPF_PAPER_KINDS_[code] || {}).old, now = epfPaperState_(r), set = {};
    if (!old) return;
    if (code === 'ECS' && text('Member Repayment Mode')) {
      const ecs = text('Member Repayment Mode') === EPF_PAPER_ECS_;
      if (!ecs && now === 'ASKED') Object.assign(set, { 'Paper Status': 'NOT_NEEDED', 'Remarks': EPF_PAPER_BY_UPI_ });
      if (ecs && now === 'NOT_NEEDED' && epfPaperText_(r, ['Remarks']) === EPF_PAPER_BY_UPI_) Object.assign(set, { 'Paper Status': 'ASKED', 'Remarks': '' });
    }
    const url = text(old.url), status = text(old.status), mine = epfPaperText_(r, ['Member File URL']);
    if (url && url !== mine && ['ASKED', 'CORRECTION'].indexOf(now) >= 0 && (code !== 'UNDERTAKING' || text('Member Undertaking Portal Acceptance'))) Object.assign(set, { 'Paper Status': 'SUBMITTED', 'Member File URL': url, 'Submitted At': epfReadCell_(r, 'Submitted At') || new Date(), 'Remarks': '' });
    else if (url && url !== mine && code === 'UNDERTAKING' && ['SUBMITTED', 'ACCEPTED'].indexOf(now) >= 0) Object.assign(set, { 'Member File URL': url, 'Paper Status': 'SUBMITTED', 'Confirmed By': '', 'Confirmed At': '' }); // signed again
    else if (url && url === mine && now === 'SUBMITTED' && /^VERIFIED/i.test(status) && (!EPF_PAPER_KINDS_[code].original || epfReadCell_(r, 'Original Received On'))) Object.assign(set, { 'Paper Status': 'ACCEPTED', 'Reviewed By': status.replace(/^VERIFIED( BY)?\s*/i, ''), 'Reviewed At': new Date() });
    else if (url && url === mine && now === 'SUBMITTED' && /^CORRECTION/i.test(status)) Object.assign(set, { 'Paper Status': 'CORRECTION', 'Remarks': status.replace(/^CORRECTION REQUESTED:\s*/i, '') });
    if (Object.keys(set).length) epfSetRecordFields_(papers, r, set);
  });
  epfPaperSettle_(app, epfPaperRows_(applicationId), waiverReason);
}
// The day the last of the payout papers came is the day the documents were submitted; the ₹100 a day follows DocumentPenalty.js.
function epfPaperSettle_(app, rows, waiverReason) {
  const due = rows.filter(function (r) { return epfPaperText_(r, ['Asked When']) === 'PAYOUT'; });
  if (!due.length || !due.every(epfPaperGiven_)) return;
  const sent = due.map(function (r) { return epfReadCell_(r, 'Submitted At'); }).map(function (v) { return v instanceof Date ? v : epfParseLoanDate_(v); }).filter(Boolean);
  if (!epfReadCell_(app.row, 'Post-Disbursement Documents URL')) {
    if (!sent.length) return;
    const last = new Date(Math.max.apply(null, sent.map(function (d) { return d.getTime(); }))), late = epfPostDisbursementLateDays_(epfPostDisbursementDeadline_(app.row), last), charge = epfDocPenaltyAmount_(app.row, late);
    const url = due.map(function (r) { return epfPaperText_(r, ['Member File URL']) || epfPaperText_(r, ['Form URL']); }).filter(Boolean)[0] || epfPaperText_(app.row, ['Loan Disbursement Advice PDF URL']) || 'Papers received at the office';
    epfSetRecordFields_(app.table, app.row, epfDocPenaltySubmitFields_(url, last, late, charge, charge > 0 ? waiverReason || '' : ''));
  }
  if (due.every(function (r) { return ['ACCEPTED', 'NOT_NEEDED'].indexOf(epfPaperState_(r)) >= 0; }) && epfPaperText_(app.row, ['Post-Disbursement Documents Status']) !== 'VERIFIED') epfSetRecordFields_(app.table, app.row, { 'Post-Disbursement Documents Status': 'VERIFIED' });
}

/* ---------------- the member ---------------- */

function epfPaperView_(r) {
  const code = epfPaperText_(r, ['Paper Code']), k = EPF_PAPER_KINDS_[code] || EPF_PAPER_KINDS_.OTHER, last = epfParseLoanDate_(epfReadCell_(r, 'Last Date')), state = epfPaperState_(r);
  return { id: epfPaperText_(r, ['Paper ID']), code: code, no: k.no || 0, name: epfPaperText_(r, ['Paper Name']) || k.name, kn: k.kn, todo: k.todo, part: epfPaperText_(r, ['Loan Part']) || '1', original: !!k.original, canReturn: !!k.back, status: state, flag: epfPaperFlag_(r), last: epfPaperDay_(last),
    late: last && !epfPaperGiven_(r) ? Math.max(0, Math.round((epfPaperToday_() - last) / 86400000)) : 0, form: epfPaperText_(r, ['Form URL']), file: epfPaperText_(r, ['Member File URL']), submitted: epfPaperDay_(epfReadCell_(r, 'Submitted At')), originalOn: epfPaperText_(r, ['Original Received On']),
    remarks: epfPaperText_(r, ['Remarks']), returned: epfPaperText_(r, ['Returned On']), by: epfPaperText_(r, ['Reviewed By']), confirmedBy: epfPaperText_(r, ['Confirmed By']) };
}
function epfPaperSorted_(rows) { return rows.map(epfPaperView_).sort(function (a, b) { return a.part.localeCompare(b.part) || EPF_PAPER_ORDER_.indexOf(a.code) - EPF_PAPER_ORDER_.indexOf(b.code); }); }
// For Track Loan Application: how many are still to be given. whole: these are the papers of the payout, so the older pages
// (one combined file) are not used; false for an older loan that was only asked for a paper later.
function epfPaperSummary_(applicationId, table) {
  const rows = epfPaperRows_(applicationId, table), left = rows.filter(function (r) { return !epfPaperGiven_(r) || epfPaperState_(r) === 'CORRECTION'; });
  return rows.length ? { whole: rows.some(function (r) { return epfPaperText_(r, ['Asked When']) !== 'LATER'; }), total: rows.filter(function (r) { return epfPaperState_(r) !== 'NOT_NEEDED'; }).length, left: left.length, last: left.map(function (r) { return epfParseLoanDate_(epfReadCell_(r, 'Last Date')); }).filter(Boolean).sort(function (a, b) { return a - b; }).map(epfPaperDay_)[0] || '' } : null;
}
function epfPaperMine_(token, applicationId) {
  const member = epfRequireMember_(token), app = epfPaperApp_(epfRequired_(applicationId, 'Loan application ID'));
  if (!epfMemberIdMatches_(epfReadCell_(app.row, 'Member ID'), member.memberId)) throw new Error('This loan was not found for the signed-in member.');
  return { member: member, app: app };
}
function epfGetMyLoanPapers(token, applicationId) {
  try {
    const app = epfPaperMine_(token, applicationId).app.row, id = epfPaperText_(app, ['Application ID']), rows = epfPaperRows_(id);
    if (!rows.length) throw new Error('No separate papers are asked for this loan.');
    const day = epfPostDisbursementLateDays_(epfPostDisbursementDeadline_(app), new Date());
    return epfClientSafe_({ success: true, applicationId: id, loan: epfPaperText_(app, ['Loan Account ID']), type: epfPaperText_(app, ['Loan Type']), paid: epfPaperText_(app, ['Disbursement Date']), amount: Number(epfReadCell_(app, 'Total Disbursed Amount')) || 0,
      letter: epfPaperText_(app, ['Loan Disbursement Advice PDF URL']), schedule: epfPaperText_(app, ['EMI Schedule PDF URL']), papers: epfPaperSorted_(rows), complete: !!epfReadCell_(app, 'Post-Disbursement Documents URL'),
      charge: epfReadCell_(app, 'Post-Disbursement Documents URL') ? 0 : epfDocPenaltyAmount_(app, day), penalty: epfPaperText_(app, ['Post-Disbursement Penalty Status']).toUpperCase(), penaltyDue: Number(epfReadCell_(app, 'Post-Disbursement Delay Penalty Due')) || 0 });
  } catch (error) { return { success: false, message: error.message || 'The loan papers could not be loaded.' }; }
}

function epfSubmitLoanPaper(token, applicationId, paperId, fileData, waiverReason) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const mine = epfPaperMine_(token, applicationId), app = mine.app, id = epfPaperText_(app.row, ['Application ID']);
    const find = function () {
      const table = epfPaperTableOf_(true), row = epfPaperRows_(id, table).find(function (r) { return epfPaperText_(r, ['Paper ID']) === String(paperId || '').trim(); });
      if (!row) throw new Error('This paper is not asked for this loan. Open Loan papers again.');
      if (['ASKED', 'CORRECTION', 'SUBMITTED'].indexOf(epfPaperState_(row)) < 0) throw new Error(epfPaperState_(row) === 'ACCEPTED' ? 'The Society has already accepted this paper. Nothing more is needed.' : 'The Society does not need this paper any more.');
      return { table: table, row: row };
    };
    const code = epfPaperText_(find().row, ['Paper Code']), kind = EPF_PAPER_KINDS_[code];
    if (code === 'UNDERTAKING') throw new Error('The undertaking is signed on the screen. Press “Read and sign”.');
    const match = String(fileData && fileData.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) throw new Error('Choose the signed paper as a PDF, JPG or PNG file.');
    if (match[2].length > 7 * 1024 * 1024) throw new Error('The file is larger than 5 MB. Choose a smaller one.');
    const bytes = Utilities.base64Decode(match[2]), waiver = String(waiverReason || '').trim() ? epfDocPenaltyReason_(waiverReason) : '';
    if (bytes.length > 5 * 1024 * 1024) throw new Error('The file is larger than 5 MB. Choose a smaller one.');
    const name = id + '_' + code + '_' + String(fileData.name || 'paper').replace(/[^A-Za-z0-9._-]/g, '_').slice(-80), file = epfLoanDocumentFolder_().createFile(Utilities.newBlob(bytes, match[1], name));
    epfShareSocietyFile_(file, epfPaperText_(epfGetMemberRecord_(mine.member.memberId), ['Email ID', 'Email']));
    lock.waitLock(15000); locked = true;
    epfPaperTake_(find(), app, code, file.getUrl(), new Date());
    epfPaperSync_(id, waiver);
    lock.releaseLock(); locked = false;
    const after = epfPaperSummary_(id), fresh = epfPaperApp_(id).row, charge = Number(epfReadCell_(fresh, 'Post-Disbursement Delay Penalty Due')) || 0;
    // The paper stands on the officer's page; the office bearers get no email about it.
    const waits = charge > 0 && epfDocPenaltyWaiting_(fresh), asked = waiver || epfPaperText_(fresh, ['Post-Disbursement Waiver Reason']);
    return { success: true, message: kind.name + ' received. The Loan Follow-up Officer checks it.' + (kind.original ? ' Please also send the signed original to the Society office.' : '') + (after && after.left ? ' ' + after.left + ' more to give.' : ' All papers are with the Society.' +
      (waits ? asked ? ' Your waiver request was sent. Do not pay until the Society decides.' : ' They were late: send a waiver request below, do not pay now.' : '')) };
  } catch (error) { return { success: false, message: error.message || 'The paper could not be sent.' }; }
  finally { if (locked) lock.releaseLock(); }
}
// A signed paper came in (upload, or the original at the office): paper row and the older columns.
function epfPaperTake_(at, app, code, url, when) {
  const old = EPF_PAPER_KINDS_[code].old, first = (epfPaperText_(at.row, ['Loan Part']) || '1') === '1', set = { 'Paper Status': 'SUBMITTED', 'Submitted At': epfReadCell_(at.row, 'Submitted At') || when, 'Remarks': '', 'Confirmed By': '', 'Confirmed At': '' };
  if (url) set['Member File URL'] = url;
  if (old && first && url) {
    const fields = {};
    fields[old.url] = url; fields[old.status] = 'PENDING SOCIETY REVIEW';
    if (old.date) fields[old.date] = when;
    epfSetRecordFields_(app.table, app.row, fields);
  }
  epfSetRecordFields_(at.table, at.row, set);
}

/* ---------------- the office: Loan Follow-up Officer or administrator ---------------- */

// The officer's own sign-in, or an administrator's / Audit Cell's. fn gets { userId, role }.
function epfPaperRun_(token, who, fn) {
  return token && epfCache_().get('EPF_RECOVERY_SESSION_' + token) ? fn(epfRequireRecoveryOfficer_(token)) : epfAuditRun_(token, who, fn);
}
// For the routines an administrator had alone before: asking for papers, making the PDFs again.
function epfPaperStaff_(token) { return token && epfCache_().get('EPF_RECOVERY_SESSION_' + token) ? epfRequireRecoveryOfficer_(token) : epfRequireAdmin_(token); }
function epfPaperHasOfficer_() { return epfSafeCall_(function () { return epfAdminRows_().records.some(epfRecoveryOfficerAllowed_); }, false); }

function epfPaperNames_() { const out = {}; epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (r) { out[epfPaperText_(r, ['Member ID'])] = epfPaperText_(r, ['Full Name', 'Member Name']); }); return out; }
function epfAdminLoanPapers(token) {
  try {
    return epfPaperRun_(token, 'ANY', function (admin) {
      const names = epfPaperNames_(), groups = {}, apps = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Application Status')) === 'disbursed'; });
      const byId = {};
      apps.forEach(function (r) { byId[epfPaperText_(r, ['Application ID'])] = r; });
      const head = function (id, r) { const m = epfPaperText_(r, ['Member ID']); return { id: id, member: m, name: names[m] || m, loan: epfPaperText_(r, ['Loan Account ID']), type: epfPaperText_(r, ['Loan Type']), paid: epfPaperText_(r, ['Disbursement Date']), amount: Number(epfReadCell_(r, 'Total Disbursed Amount')) || Number(epfReadCell_(r, 'Sanctioned Amount')) || 0 }; };
      epfPaperTableOf_().records.forEach(function (r) { const id = epfPaperText_(r, ['Application ID']); if (byId[id]) (groups[id] = groups[id] || []).push(r); });
      const loans = Object.keys(groups).map(function (id) {
        const papers = epfPaperSorted_(groups[id]), own = groups[id];
        papers.forEach(function (p) { p.blocked = p.flag === 'ADMIN1' ? epfLvOwnWork_(admin, [epfPaperText_(own.find(function (r) { return epfPaperText_(r, ['Paper ID']) === p.id; }), ['Reviewed By'])]) : ''; });
        return Object.assign(head(id, byId[id]), { papers: papers });
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
      return epfClientSafe_({ success: true, second: epfLvSecond_(admin), office: admin.role !== 'AUDITOR', officer: admin.role === 'RECOVERY_OFFICER', hasOfficer: epfPaperHasOfficer_(), emails: admin.role === 'AUDITOR' ? [] : epfPaperMails_().map(function (m) { return { id: m.id, to: m.to, subject: m.subject, at: m.at, error: m.error }; }), loans: loans, others: apps.map(function (r) { return head(epfPaperText_(r, ['Application ID']), r); }).sort(function (a, b) { return a.name.localeCompare(b.name); }),
        kinds: ['CHEQUE', 'BOND', 'SALARY', 'USE', 'ECS', 'OFFICE'].map(function (c) { return { code: c, name: EPF_PAPER_KINDS_[c].name, kn: EPF_PAPER_KINDS_[c].kn }; }), names: !!epfPaperHeadText_() });
    });
  } catch (error) { return { success: false, message: error.message || 'The loan papers could not be loaded.' }; }
}

// action: ACCEPT, CORRECT (note), RECEIVED (date), RETURNED (date): officer or administrator. NOT_NEEDED (note): administrator.
function epfAdminLoanPaper(token, paperId, action, data) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const act = String(action || '').toUpperCase(), input = data || {}, note = epfLimit_(String(input.note || '').trim(), 600, 'Remark');
    return epfPaperRun_(token, 'ANY', function (admin) {
      if (admin.role === 'AUDITOR') throw new Error('The Loan Follow-up Officer or an administrator does this step. The Audit Cell confirms the papers after they are accepted.');
      lock.waitLock(15000); locked = true;
      const table = epfPaperTableOf_(true), row = table.records.find(function (r) { return epfPaperText_(r, ['Paper ID']) === String(paperId || '').trim(); });
      if (!row) throw new Error('This paper was not found. Open Loan Papers again.');
      const code = epfPaperText_(row, ['Paper Code']), kind = EPF_PAPER_KINDS_[code] || EPF_PAPER_KINDS_.OTHER, state = epfPaperState_(row), id = epfPaperText_(row, ['Application ID']), app = epfPaperApp_(id), old = kind.old, first = (epfPaperText_(row, ['Loan Part']) || '1') === '1';
      const day = function () { const d = epfParseLoanDate_(input.date) || epfPaperToday_(); if (d.getTime() > epfPaperToday_().getTime()) throw new Error('Choose today or an earlier date.'); return d; };
      const mirror = function (status) { if (old && first && epfPaperText_(app.row, [old.url])) { const f = {}; f[old.status] = status; epfSetRecordFields_(app.table, app.row, f); } };
      let told = '', message = '';
      if (act === 'RECEIVED') {
        if (!kind.original) throw new Error('This paper comes back as an upload; no original is needed.');
        if (['ACCEPTED', 'NOT_NEEDED'].indexOf(state) >= 0) throw new Error('This paper is already settled.');
        const on = day(), paidOut = epfParseLoanDate_(epfReadCell_(app.row, 'Disbursement Date'));
        if (paidOut && on.getTime() < paidOut.getTime()) throw new Error('Choose a day from the day the loan was paid, ' + epfPaperDay_(paidOut) + '.');
        epfPaperTake_({ table: table, row: row }, app, code, '', on);
        epfSetRecordFields_(table, row, { 'Original Received On': on, 'Original Received By': admin.userId });
        message = 'Original received on ' + epfPaperDay_(on) + '. The member sees it at once. Check it, then press Accept.';
        told = 'We received the signed original of “' + kind.name + '” for your loan ' + epfPaperText_(row, ['Loan Account ID']) + ' on ' + epfPaperDay_(on) + '. Thank you.';
      } else if (act === 'ACCEPT') {
        if (state !== 'SUBMITTED') throw new Error('Only a paper that was given can be accepted.');
        if (kind.original && !epfReadCell_(row, 'Original Received On')) throw new Error('The signed original is needed for this paper. Press “Original received” first.');
        epfSetRecordFields_(table, row, { 'Paper Status': 'ACCEPTED', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Remarks': note });
        mirror('VERIFIED BY ' + admin.userId);
        message = kind.name + ' accepted.';
      } else if (act === 'CORRECT') {
        if (['SUBMITTED', 'ACCEPTED'].indexOf(state) < 0) throw new Error('This paper has not been given yet.');
        if (note.length < 5) throw new Error('Write what is to be corrected.');
        epfSetRecordFields_(table, row, { 'Paper Status': 'CORRECTION', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Remarks': note, 'Original Received On': '', 'Original Received By': '', 'Confirmed By': '', 'Confirmed At': '' });
        mirror('CORRECTION REQUESTED: ' + note);
        told = 'The Society looked at your paper “' + kind.name + '” and asks you to correct it:\n\n' + note + '\n\nPlease send it again from Track Loan Application → Loan papers.';
        message = 'The member is asked to correct it.';
      } else if (act === 'NOT_NEEDED') {
        if (admin.role !== 'ADMIN') throw new Error('Only an administrator can excuse a paper. Tell the Society’s Secretary why it is not needed.');
        if (code === 'UNDERTAKING') throw new Error('The undertaking is needed for every loan.');
        if (state === 'ACCEPTED') throw new Error('This paper is already accepted.');
        epfSetRecordFields_(table, row, { 'Paper Status': 'NOT_NEEDED', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Remarks': note || 'Not asked by the Society' });
        message = kind.name + ' is not asked any more.';
      } else if (act === 'RETURNED') {
        if (!kind.back || !epfReadCell_(row, 'Original Received On')) throw new Error('Only a cheque or bond kept at the office can be given back.');
        if (admin.role !== 'ADMIN') {
          const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), epfPaperText_(row, ['Loan Account ID'])); });
          if (!loan || epfLoanIsOpen_(loan)) throw new Error('This loan is still running, so the paper stays with the Society. An administrator can give it back earlier.');
        }
        const on = day();
        epfSetRecordFields_(table, row, { 'Returned On': on });
        told = 'Your paper “' + kind.name + '” for the loan ' + epfPaperText_(row, ['Loan Account ID']) + ' was given back to you on ' + epfPaperDay_(on) + '.';
        message = 'Given back on ' + epfPaperDay_(on) + '.';
      } else throw new Error('Choose what to do with this paper.');
      if (act !== 'RETURNED') epfPaperSync_(id);
      if (act === 'ACCEPT' && !told && epfPaperRows_(id).every(function (r) { return ['ACCEPTED', 'NOT_NEEDED'].indexOf(epfPaperState_(r)) >= 0; })) { // one acknowledgement for the whole set
        told = 'All papers for your loan ' + epfPaperText_(row, ['Loan Account ID']) + ' are received and in order:\n\n' + epfPaperSorted_(epfPaperRows_(id)).filter(function (p) { return p.status === 'ACCEPTED'; }).map(function (p, i) { return (i + 1) + '. ' + p.name + ', received ' + (p.originalOn || p.submitted); }).join('\n') + '\n\nNothing more is to be sent. Thank you.';
        message += ' All papers of this loan are complete.';
      }
      if (told) message += epfPaperMail_(epfPaperText_(row, ['Member ID']), 'Loan paper: ' + kind.name, told, []);
      return { success: true, message: message };
    });
  } catch (error) { return { success: false, message: error.message || 'It could not be saved.' }; }
  finally { if (locked) lock.releaseLock(); }
}
// Second step: everything accepted, in one press. ids: the papers shown on the page. What the same person accepted is left out.
function epfAdminLoanPapersConfirm(token, ids) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    return epfAuditRun_(token, 'SECOND', function (admin) {
      lock.waitLock(15000); locked = true;
      const table = epfPaperTableOf_(true), wanted = (Array.isArray(ids) ? ids : []).map(String), who = epfAuditWho_(admin);
      let done = 0, own = '';
      table.records.forEach(function (r) {
        if (wanted.indexOf(epfPaperText_(r, ['Paper ID'])) < 0 || epfPaperFlag_(r) !== 'ADMIN1') return;
        const no = epfLvOwnWork_(admin, [epfPaperText_(r, ['Reviewed By'])]);
        if (no) { own = no; return; }
        epfSetRecordFields_(table, r, { 'Confirmed By': who, 'Confirmed At': new Date() });
        done++;
      });
      if (!done) throw new Error(own || 'Nothing is waiting to be confirmed.');
      return { success: true, message: done + (done === 1 ? ' paper' : ' papers') + ' confirmed.' + (own ? ' Some were left out: ' + own : '') };
    });
  } catch (error) { return { success: false, message: error.message || 'The papers could not be confirmed.' }; }
  finally { if (locked) lock.releaseLock(); }
}

// Waiting emails about loan papers only (marked loanPaper): the officer may send these; every other email stays with the administrators.
function epfPaperMails_() {
  if (!epfFindSheet_(EPF_MAIL_SHEET_)) return [];
  return epfReadTable_(EPF_MAIL_SHEET_, false).records.filter(function (r) { return ['WAITING', 'SENDING'].indexOf(epfMailCell_(r, 'Status')) >= 0 && /"loanPaper":true/.test(epfMailCell_(r, 'Details')); })
    .map(function (r) { return { id: epfMailCell_(r, 'Email ID'), to: epfMailCell_(r, 'To'), subject: epfMailCell_(r, 'Subject'), at: epfPaperDay_(epfReadCell_(r, 'Prepared At')), error: epfMailCell_(r, 'Error') }; });
}
function epfLoanPaperMailSend(token, ids) {
  try {
    const who = epfPaperStaff_(token), open = epfPaperMails_().map(function (m) { return m.id; });
    return epfMailSendMany_(who, (Array.isArray(ids) ? ids : []).map(String).filter(function (id) { return open.indexOf(id) >= 0; }));
  } catch (error) { return { success: false, message: error.message || 'The emails could not be sent.' }; }
}

// The email waits: on the Loan Papers page and in "Emails to be sent".
function epfPaperMail_(memberId, subject, text, files) {
  const member = epfGetMemberRecord_(memberId), email = epfPaperText_(member, ['Email ID', 'Email']);
  if (!email) return ' The member has no email on record; please tell the member.';
  try { epfSendSocietyEmail_({ loanPaper: true, to: email, subject: subject, body: 'Dear ' + (epfPaperText_(member, ['Full Name']) || 'Member') + ',\n\n' + text + '\n\n' + EPF_PAPER_SOCIETY_, attachments: files.map(function (f) { return f.getBlob(); }) }); return ' The email to the member waits: press “Send the waiting emails”.'; }
  catch (error) { return ' The email to the member could not be prepared; please tell the member.'; }
}

// More papers for a loan already paid out, also an older one. 30 days from today; they do not touch the ₹100 a day.
function epfAdminAskLoanPapers(token, applicationId, codes) {
  try {
    const admin = epfPaperStaff_(token), app = epfPaperApp_(epfRequired_(applicationId, 'Loan application ID')).row, id = epfPaperText_(app, ['Application ID']), memberId = epfPaperText_(app, ['Member ID']), loanId = epfPaperText_(app, ['Loan Account ID']);
    const active = epfPaperRows_(id).filter(function (r) { return epfPaperState_(r) !== 'NOT_NEEDED'; }).map(function (r) { return epfPaperText_(r, ['Paper Code']); });
    const want = (Array.isArray(codes) ? codes : []).map(String).filter(function (c, i, all) { return ['CHEQUE', 'BOND', 'SALARY', 'USE', 'ECS', 'OFFICE'].indexOf(c) >= 0 && all.indexOf(c) === i; }), ask = want.filter(function (c) { return active.indexOf(c) < 0; });
    if (!want.length) throw new Error('Tick at least one paper.');
    if (!ask.length) throw new Error('These papers are already asked for this loan.');
    const member = epfGetMemberRecord_(memberId), loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), loanId); });
    if (!member || !loan) throw new Error('The member or the loan account of this application was not found.');
    const last = epfPaperPlus_(epfPaperToday_(), EPF_PAPER_DAYS_), files = [], docs = { more: {} };
    let failed = '';
    try {
      const paidOn = epfParseLoanDate_(epfReadCell_(app, 'Last Disbursement Date')) || epfParseLoanDate_(epfReadCell_(app, 'Disbursement Date')), type = epfPaperText_(app, ['Loan Type']) || 'Loan';
      if (!paidOn) throw new Error('the payout date is missing');
      const d = epfPaperData_(member, app, loanId, Number(epfReadCell_(app, 'Disbursement Amount This Spell')) || Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || 0, Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0, Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 1, Number(epfReadCell_(loan, 'EMI Amount')) || 0,
        paidOn, epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date')) || epfNextEmiDate_(paidOn, epfEmiDay_(loan)), type, { bankName: epfPaperText_(loan, ['Bank Name']), fundAccount: epfPaperText_(loan, ['Disbursement Fund Account']) });
      d.last = epfPaperDay_(last); d.papers = active.concat(ask);
      ask.forEach(function (c) { const f = epfPaperPdf_([c], d, epfPaperTitleOf_(c)); files.push(f); if (c === 'OFFICE') docs.departmentPdf = f; else docs.more[c] = f; });
    } catch (error) { failed = ' The forms could not be made: ' + (error.message || 'document service error') + '. Press “Make the PDFs again” on the loan later.'; }
    epfPaperOpen_(id, memberId, loanId, ask, 'LATER', last, docs, admin.userId);
    const names = ask.map(function (c) { return EPF_PAPER_KINDS_[c].name; });
    return { success: true, message: names.join(', ') + ' asked, by ' + epfPaperDay_(last) + '.' + failed + epfPaperMail_(memberId, 'Papers for your loan ' + loanId, 'For your loan ' + loanId + ' the Society asks for:\n\n' + names.map(function (n, i) { return (i + 1) + '. ' + n; }).join('\n') +
      '\n\nPlease give them by ' + epfPaperDay_(last) + '. The forms are attached' + (failed ? ' as soon as they are made' : '') + ', and also in Track Loan Application → Loan papers.', files) };
  } catch (error) { return { success: false, message: error.message || 'The papers could not be asked.' }; }
}

/* ---------------- letterhead details and preview ---------------- */

function epfAdminLoanPaperHead(token, text) {
  try {
    const admin = epfRequireAdmin_(token);
    if (text == null) return { success: true, text: epfPaperHeadText_() };
    const value = epfLimit_(String(text).trim(), 6000, 'Letterhead details'), read = epfPaperHeadParse_(value);
    if (read.wrong.length) throw new Error('This line is not understood: “' + read.wrong[0].slice(0, 80) + '”. Start each line with Office, Director, Email, Mobile, Sponsor bank code or Utility code.');
    let sheet = epfFindSheet_(EPF_PAPER_HEAD_SHEET_);
    if (!sheet) { sheet = epfGetSpreadsheet_().insertSheet(EPF_PAPER_HEAD_SHEET_); sheet.getRange(1, 1, 1, 3).setValues([['Letterhead Details', 'Changed By', 'Changed At']]).setFontWeight('bold'); }
    sheet.getRange(2, 1, 1, 3).setValues([[value, admin.userId, new Date()]]);
    return { success: true, text: value, message: 'Saved for both apps: ' + read.office.length + ' office bearer(s), ' + read.directors.length + ' director(s), ' + (read.emails.length + read.mobiles.length) + ' contact(s).' };
  } catch (error) { return { success: false, message: error.message || 'The letterhead details could not be saved.' }; }
}
// All papers for a made-up member. Nothing is saved, emailed or put in Drive.
function epfAdminLoanPapersPreview(token) {
  try {
    epfRequireAdmin_(token);
    const paid = epfPaperToday_(), first = epfNextEmiDate_(paid), emi = epfRoundedLoanEmi_(300000, 8, 60);
    const d = epfPaperData_({ 'Member ID': 'CS9000000001', 'Full Name': 'SURESH KAMBLE (MADE-UP)', 'Employee ID': 'TEST001', 'Designation': 'Section Supervisor', 'Office / Regional Office': 'Regional Office, Belagavi', 'Residential Address': 'Made-up address, Belagavi', 'Mobile Number': '9000000001', 'Email ID': 'member@example.com' },
      { 'Application ID': 'LA-SAMPLE01', 'Application Date': paid, 'Sanction Number': 'SAMPLE/01', 'Sanction Date': paid, 'Loan Purpose': 'Marriage related expenses', 'Requested Loan Amount': 300000, 'Sanctioned Amount': 300000, 'Processing Fee Due': 300, 'Surety Name': 'GIRIJA HEGDE (MADE-UP)' }, 'PLAN-SAMPLE', 300000, 8, 60, emi, paid, first, 'Regular Loan',
      { bankName: 'MADE-UP BANK, Belagavi branch', bankAccount: '0000', fundAccount: 'Punjab National Bank', transferReference: 'MADEUP000000' });
    d.nominee = 'MADE-UP NOMINEE'; d.relation = 'Spouse'; d.papers = ['UNDERTAKING', 'USE', 'ECS', 'OFFICE', 'CHEQUE', 'BOND', 'SALARY'];
    const parts = ['LETTER', 'SCHEDULE', 'LIST'].concat(d.papers), out = { success: true, html: epfPaperHtml_(parts, d), fileName: 'Loan-papers-preview.pdf' };
    try { out.pdf = Utilities.base64Encode(epfPaperPdfBlob_(parts, d, 'Loan-papers-preview').getBytes()); } catch (error) { out.message = 'Google could not make the PDF: ' + (error.message || error); }
    return out;
  } catch (error) { return { success: false, message: error.message || 'The preview could not be made.' }; }
}

/* ---------------- reminders and pending work ---------------- */

// On day 15, day 25 and the last day (30), one email a loan for the papers not yet given.
function epfPaperReminders_() {
  const table = epfPaperTableOf_(), today = epfPaperToday_(), groups = {};
  table.records.forEach(function (r) {
    const last = epfParseLoanDate_(epfReadCell_(r, 'Last Date'));
    if (!last || epfPaperGiven_(r)) return;
    const left = Math.round((last - today) / 86400000), stage = left <= 0 ? 3 : left <= 5 ? 2 : left <= 15 ? 1 : 0;
    if (!stage || stage <= (Number(epfReadCell_(r, 'Last Reminder')) || 0)) return;
    const key = epfPaperText_(r, ['Application ID']) + '|' + last.getTime();
    (groups[key] = groups[key] || { rows: [], stage: stage, left: left, last: last }).rows.push(r);
  });
  let sent = 0;
  Object.keys(groups).forEach(function (key) {
    epfSafeCall_(function () {
      const g = groups[key], r = g.rows[0], app = epfPaperApp_(epfPaperText_(r, ['Application ID'])).row, charged = g.rows.some(function (x) { return epfPaperText_(x, ['Asked When']) === 'PAYOUT'; }) && epfDocPenaltyAmount_(app, 1) > 0;
      const waits = epfPaperMail_(epfPaperText_(r, ['Member ID']), 'Loan papers: last date ' + epfPaperDay_(g.last), 'These papers for your loan ' + epfPaperText_(r, ['Loan Account ID']) + ' are ' + (g.left < 0 ? 'late. The last date was ' : 'still to be given. The last date is ') + epfPaperDay_(g.last) + '.\n\n' +
        epfPaperSorted_(g.rows).map(function (p, i) { return (i + 1) + '. ' + p.name + (p.original ? ' (signed original to the Society office)' : ''); }).join('\n') + '\n\nOpen Track Loan Application → Loan papers to download and send them.' + (charged ? '\n\nFrom the day after the last date the charge is ₹100 a day. You may ask the Society to waive it.' : ''), []);
      if (!/email to the member waits/.test(waits)) return;
      const live = epfPaperTableOf_(true);
      g.rows.forEach(function (x) { epfSetRecordFields_(live, x, { 'Last Reminder': g.stage }); });
      sent++;
    }, null);
  });
  return sent;
}
// Administrator Home. confirm: accepted papers for the second step, one case for each loan. Else only what the officer has left for
// more than 7 days, or everything when no officer has a sign-in: the officer does this work, not the office bearers.
function epfPaperCases_(me, confirm) {
  const old = epfPaperPlus_(epfPaperToday_(), -7), officer = epfPaperHasOfficer_(), loans = {};
  epfPaperTableOf_().records.forEach(function (r) {
    const sent = epfParseLoanDate_(epfReadCell_(r, 'Submitted At'));
    if (confirm ? epfPaperFlag_(r) !== 'ADMIN1' : epfPaperState_(r) !== 'SUBMITTED' || officer && sent && sent.getTime() > old.getTime()) return;
    const id = epfPaperText_(r, ['Application ID']);
    (loans[id] = loans[id] || []).push(r);
  });
  return Object.keys(loans).map(function (id) {
    const rows = loans[id], by = rows.map(function (r) { return epfPaperText_(r, ['Reviewed By']); }).filter(function (x, i, all) { return x && all.indexOf(x) === i; });
    return { id: id, member: epfPaperText_(rows[0], ['Member ID']), what: rows.length + (rows.length === 1 ? ' loan paper: ' : ' loan papers: ') + rows.map(function (r) { return epfPaperText_(r, ['Paper Name']); }).join(', '), date: epfPaperDay_(epfReadCell_(rows[0], confirm ? 'Reviewed At' : 'Submitted At')),
      turn: confirm ? epfLvTurn_(me, '2', 'Accepted by ' + (by.join(', ') || 'the officer') + '. One press confirms all; no loan waits for it.', me.role === 'ADMIN' && me.level === 2 ? by : []) : epfLvTurn_(me, '1', officer ? 'The Loan Follow-up Officer has not checked it for 7 days.' : 'No Loan Follow-up Officer has a sign-in, so check it here.') };
  });
}
