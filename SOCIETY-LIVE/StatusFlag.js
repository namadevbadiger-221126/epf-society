/*
 * Status flag on information given by a member (owner, 23-12-2026: "if any
 * information displays on the portal should be like Member input only:
 * Provisional information, Admin-I Reviewed & Accepted, Admin-2 Confirmed.
 * Provisional flag is in Red colour, Admin-I in Yellow colour and Admin-2 Green
 * or Blue for Revised"). Same file in both apps; drawn by StatusFlagUI.html.
 *
 *   PROVISIONAL  red     the member gave it, nobody has accepted it yet
 *   ADMIN1       yellow  an administrator reviewed and accepted it
 *   ADMIN2       green   Admin-2 (the Audit Cell or an Admin-2 administrator) confirmed it
 *   REVISED      blue    the Audit Cell confirmed it with a correction
 *   ''           none    not accepted, or a record older than this rule
 *
 * The flag is worked out from the records each time; nothing is stored for it.
 * What the Audit Cell decides is in the sheet "Audit Review Register".
 *
 * Until now the Audit Cell confirmed payments only. "Member details" on Audit of
 * Accounted Records (second half of this file) lets it confirm, query or
 * correct the other information an administrator accepted: profile, nominee
 * and email updates, memberships, loan applications and requests.
 */

const EPF_FLAG_STATES_ = ['PROVISIONAL', 'ADMIN1', 'ADMIN2', 'REVISED'];

// The rule starts on 23-12-2026: older records never went through these steps.
function epfFlagSince_(value) {
  const day = value instanceof Date ? value : value ? epfParseLoanDate_(value) : null;
  return !!day && !isNaN(day.getTime()) && day >= EPF_PV_ALL_FROM_;
}

// Latest Audit Cell decision of each record: state(key) = ADMIN2 / REVISED / ''.
function epfFlagAudit_() {
  const last = Object.create(null), revised = Object.create(null), fields = Object.create(null);
  epfSafeCall_(function () {
    if (!epfFindSheet_(EPF_AUDIT_SHEET_)) return;
    epfReadTable_(EPF_AUDIT_SHEET_, false).records.forEach(function (r) {
      const d = String(epfReadCell_(r, 'Decision') || ''), key = String(epfReadCell_(r, 'Record Key') || '').trim();
      if (!key || ['QUERY_ANSWERED', 'RENAMED', 'MEMBER_NAMED'].indexOf(d) >= 0) return;
      last[key] = d;
      if (d === 'REVISED' || d === 'NEW_FROM_REALLOCATION') revised[key] = true;
      if (d === 'REVISED') fields[key] = (fields[key] || []).concat(String(epfReadCell_(r, 'New Allocation') || '').split('\n').map(function (l) { return epfNormalize_(l.split(':')[0]); }));
    });
  }, null);
  const state = function (key) {
    const d = last[String(key || '').trim()];
    return ['VERIFIED', 'REVISED', 'NEW_FROM_REALLOCATION'].indexOf(d) < 0 ? '' : revised[String(key).trim()] ? 'REVISED' : 'ADMIN2';
  };
  return { state: state, revisedFields: function (key) { return fields[String(key || '').trim()] || []; } };
}

function epfFlagPayment_(row, audit) {
  const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
  if (['pending', 'correctionrequested'].indexOf(status) >= 0) return epfPvAll_(row) || epfFlagSince_(epfReadCell_(row, 'Resubmitted At')) || epfFlagSince_(epfReadCell_(row, 'Correction Requested At')) ? 'PROVISIONAL' : '';
  if (['verified', 'posted'].indexOf(status) < 0) return '';
  return (audit || epfFlagAudit_()).state(epfAuditBase_(String(epfReadCell_(row, 'Intimation ID') || '').trim())) || (epfFlagSince_(epfReadCell_(row, 'Verification Date')) ? 'ADMIN1' : '');
}

// The joining payment of a new member (kept on the application row).
function epfFlagJoining_(application) {
  const pay = epfPmPayment_(application).state;
  if (pay === 'CONFIRMED') return 'ADMIN2';
  if (pay === 'ACCEPTED') return epfFlagSince_(epfReadCell_(application, 'Payment Review Date')) ? 'ADMIN1' : '';
  return pay === 'OPEN' || !epfFlagAnySince_(application, ['Payment Intimation Date', 'Payment Date', 'Provisional Opened At']) ? '' : 'PROVISIONAL';
}

function epfFlagAnySince_(row, fields) { return fields.some(function (f) { return epfFlagSince_(epfReadCell_(row, f)); }); }

function epfFlagMembership_(row, audit) {
  const status = epfNormalize_(epfReadCell_(row, 'Final Approval Status'));
  if (/^(active|approved|withdrawn)/.test(status)) return audit.state(epfReadCell_(row, 'Application ID')) || (epfFlagSince_(epfReadCell_(row, 'Society Decision Date')) ? 'ADMIN1' : '');
  if (['pending', 'acceptedpendingpayment'].indexOf(status) < 0) return '';
  return epfFlagAnySince_(row, ['Referral Date', 'Application Date', 'Payment Date', 'Provisional Opened At']) ? 'PROVISIONAL' : '';
}

const EPF_FLAG_LOAN_DATES_ = ['Verification Date', 'Processing Date', 'Sanction Date', 'Sanctioned At', 'Disbursement Date', 'Application Date'];
function epfFlagLoanApplication_(row, audit) {
  const status = epfNormalize_(epfReadCell_(row, 'Application Status'));
  if (/pending(consent|threepartyconsent|societyscrutiny)|incompletedetails/.test(status)) return epfFlagSince_(epfReadCell_(row, 'Application Date')) ? 'PROVISIONAL' : '';
  if (!/^(verified|processing|sanctioned|disburse|closed|completed)/.test(status)) return '';
  return audit.state(epfReadCell_(row, 'Application ID')) || (epfFlagAnySince_(row, EPF_FLAG_LOAN_DATES_) ? 'ADMIN1' : '');
}

function epfFlagRequest_(row, audit) {
  const status = epfNormalize_(epfReadCell_(row, 'Request Status'));
  if (['approved', 'verified', 'accepted', 'completed', 'resolved', 'closed'].indexOf(status) >= 0) return audit.state(epfReadCell_(row, 'Request ID')) || (epfFlagSince_(epfReadCell_(row, 'Decision Date')) ? 'ADMIN1' : '');
  return ['', 'pending', 'submitted', 'underreview', 'correctionrequested', 'returned', 'returnedforcorrection'].indexOf(status) >= 0 && epfFlagSince_(epfReadCell_(row, 'Request Date')) ? 'PROVISIONAL' : '';
}

// Email registration, and details sent by the private link.
function epfFlagIntake_(row, audit) {
  const stage = String(epfReadCell_(row, 'Stage') || '');
  if (stage === 'Approved') return audit.state(epfReadCell_(row, 'Request')) || (epfFlagSince_(epfReadCell_(row, 'Updated')) ? 'ADMIN1' : '');
  return [EPF_PU_EMAIL_REFUSED_, EPF_PU_DETAILS_REFUSED_].indexOf(stage) >= 0 || /^(closed|expired|replaced|rejected)/i.test(stage) || !epfFlagSince_(epfReadCell_(row, 'Reported')) ? '' : 'PROVISIONAL';
}

// Finds the flag of any record by its number. Sheets are read only when asked for.
function epfFlagIndex_() {
  const maps = {}, audit = epfFlagAudit_();
  const map = function (name, sheet, idField, state) {
    if (!maps[name]) {
      maps[name] = Object.create(null);
      epfReadTable_(sheet, false).records.forEach(function (r) {
        const id = String(epfReadCell_(r, idField) || '').trim();
        if (id) maps[name][id] = state(r);
      });
    }
    return maps[name];
  };
  const payment = function (id) { return map('P', EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Intimation ID', function (r) { return epfFlagPayment_(r, audit); })[epfAuditBase_(String(id || '').trim())] || ''; };
  const joining = function (id) { return map('J', EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, 'Application ID', epfFlagJoining_)[String(id || '').trim()] || ''; };
  const fromRemarks = function (text) {
    const pi = String(text || '').match(/(?:Intimation ID|Payment intimation): (PI-[\w-]+)/i), app = !pi && String(text || '').match(/(?:Application ID: |membership application )(MA-[\w-]+)/i);
    return pi ? payment(pi[1]) : app ? joining(app[1]) : '';
  };
  const receipt = function (numbers) {
    const list = String(numbers || '').split(/\s*,\s*/).filter(Boolean);
    if (!list.length) return '';
    const by = map('R', EPF_PORTAL_SHEETS.RECEIPTS, 'Receipt Number', function (r) { return epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'voided' ? '' : fromRemarks(epfReadCell_(r, 'Remarks')); });
    return by[list[0]] || '';
  };
  const any = function (id) {
    const key = String(id || '').trim();
    if (!key) return '';
    if (/^PI-/.test(key)) return payment(key);
    return map('Q', EPF_PORTAL_SHEETS.MEMBER_REQUESTS, 'Request ID', function (r) { return epfFlagRequest_(r, audit); })[key] ||
      map('L', EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, 'Application ID', function (r) { return epfFlagLoanApplication_(r, audit); })[key] ||
      map('M', EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, 'Application ID', function (r) { return epfFlagMembership_(r, audit); })[key] ||
      map('I', 'Member Detail Intake', 'Request', function (r) { return epfFlagIntake_(r, audit); })[key] || '';
  };
  return { audit: audit, payment: payment, joining: joining, receipt: receipt, any: any, remarks: fromRemarks };
}

function epfFlagRow_(index, row) {
  const id = ['Intimation ID', 'Request ID', 'Application ID', 'Record ID'].map(function (f) { return row[f]; }).filter(Boolean)[0];
  return id ? index.any(id) : index.remarks(row.Remarks) || index.receipt(row['Receipt Number'] || row['Receipt Number(s)']);
}

// Adds the flags to what a portal list or page returns (epfRunPortalAction).
// A flag that cannot be worked out never stops the page.
const EPF_FLAG_SKIP_ = /^(announcements|admin-(directory|settings|announcements|users|loan-funds)|documents|sanction|membership-letter)/;
function epfFlagResult_(result, action, memberId) {
  if (!result || !result.success || EPF_FLAG_SKIP_.test(String(action || ''))) return result;
  epfSafeCall_(function () {
    if (action === 'profile' && memberId) { result.flags = epfFlagFields_(memberId).profile; return; }
    if (action === 'nominee' && memberId) { const n = epfFlagFields_(memberId).nominees; (result.rows || []).forEach(function (r, i) { if (n[i]) r._Flag = n[i]; }); return; }
    const index = epfFlagIndex_();
    [result.rows, result.recentTransactions].concat((result.reports || []).map(function (x) { return x.rows; })).forEach(function (rows) {
      if (Array.isArray(rows)) rows.forEach(function (r) { const f = r && typeof r === 'object' ? epfFlagRow_(index, r) : ''; if (f) r._Flag = f; });
    });
  }, null);
  return result;
}

/* ---------- profile and nominee: which field came from which update ---------- */

// Label on the profile page of a column of the Members sheet.
function epfFlagLabel_(column, seen) {
  if (!(column in seen)) {
    const one = {}; one[column] = 'x';
    const shown = epfMemberProfileDisplay_(one);
    seen[column] = Object.keys(shown).find(function (l) { return shown[l] === 'x'; }) || '';
  }
  return seen[column];
}

// { profile: { label: state }, nominees: [state of each active nominee], membership }
function epfFlagFields_(memberId) {
  const out = { profile: {}, nominees: [], membership: '' }, member = epfGetMemberRecord_(memberId), audit = epfFlagAudit_(), seen = {}, byRow = {};
  if (!member) return out;
  const active = epfSafeCall_(function () { return epfMemberNomineeRows_(memberId, true); }, []), app = epfPmApplicationOf_(member);
  out.membership = app ? epfFlagMembership_(app, audit) : '';
  if (out.membership) {
    const fixed = audit.revisedFields(epfReadCell_(app, 'Application ID'));
    Object.keys(epfPmMemberValues_(app)).forEach(function (c) {
      const label = epfFlagLabel_(c, seen);
      if (label && String(epfReadCell_(member, c) || '')) out.profile[label] = out.membership === 'REVISED' && fixed.indexOf(epfNormalize_(c)) < 0 ? 'ADMIN2' : out.membership;
    });
    active.forEach(function (n) { byRow[n._rowNumber] = out.membership === 'REVISED' && !fixed.some(function (f) { return f.indexOf('nominee') === 0; }) ? 'ADMIN2' : out.membership; });
  }
  // Later updates of the member over it, oldest first.
  epfFlagUpdates_(memberId, audit).forEach(function (u) {
    const mark = function (s, field) { return u.state === 'REVISED' && u.fixed.indexOf(epfNormalize_((s === 'N' ? 'Nominee – ' : '') + field)) < 0 ? 'ADMIN2' : u.state; };
    u.fields.forEach(function (f) {
      if (f.s === 'M') { const label = epfFlagLabel_(f.f, seen); if (label) out.profile[label] = mark('M', f.f); return; }
      const rows = f.r ? [f.r] : active.map(function (n) { return n._rowNumber; });
      rows.forEach(function (r) { const now = mark('N', f.f); if (byRow['at' + r] !== u.id || now === 'REVISED') byRow[r] = now; byRow['at' + r] = u.id; });
    });
  });
  out.nominees = active.map(function (n) { return byRow[n._rowNumber] || ''; });
  return out;
}

// Profile, nominee and email updates of one member (or of all), oldest first:
// [{ id, kind, state, at, by, memberId, record, fields: [{ s, r, f }], fixed }]
function epfFlagUpdates_(memberId, audit) {
  const out = [], push = function (u, record) {
    u.record = record; u.fixed = audit.revisedFields(u.id);
    if (record) u.fields = record.changes.filter(function (c) { return EPF_PU_HIDE_.indexOf(epfNormalize_(c.f)) < 0; }).map(function (c) { return { s: c.s, r: c.s === 'N' ? c.r : 0, f: c.f }; })
      .concat(record.added.map(function (x) { return { s: 'N', r: Number(x.r), f: 'Nominee Name' }; }));
    out.push(u);
  };
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, false).records.forEach(function (r) {
    if (String(epfReadCell_(r, 'Request Type') || '').toUpperCase() !== 'MEMBER_DETAILS_UPDATE' || (memberId && !epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId))) return;
    const state = epfFlagRequest_(r, audit), kept = ['ACCEPTED', 'FINAL'].indexOf(String(epfReadCell_(r, 'Provisional Status') || '').toUpperCase()) >= 0;
    // Waiting and not taken over: the profile still shows the older value.
    if (!state || (state === 'PROVISIONAL' && !kept)) return;
    const details = epfSafeCall_(function () { return JSON.parse(String(epfReadCell_(r, 'Request Details') || '{}')); }, {}) || {}, own = details.memberDetails || {}, fields = [];
    if (!kept) {
      EPF_MEMBER_REVIEW_FIELDS_.forEach(function (f) { if (f.group === 'Member' && String(own[f.key] == null ? '' : own[f.key]).trim()) fields.push({ s: 'M', r: 0, f: f.names[0] }); });
      if (details.nominee) fields.push({ s: 'N', r: 0, f: 'Nominee Name' });
    }
    push({ id: String(epfReadCell_(r, 'Request ID')).trim(), kind: 'DETAILS', state: state, at: epfReadCell_(r, 'Decision Date') || epfReadCell_(r, 'Request Date'), by: String(epfReadCell_(r, 'Decision By') || ''), memberId: String(epfReadCell_(r, 'Member ID') || '').trim(), fields: fields },
      kept ? epfPuParse_(epfReadCell_(r, 'Provisional Changes')) : null);
  });
  epfReadTable_('Member Detail Intake', false).records.forEach(function (r) {
    const d = epfSafeCall_(function () { return JSON.parse(String(epfReadCell_(r, 'Details') || '{}')); }, {}) || {}, p = d.provisional;
    if (!p || ['ACCEPTED', 'FINAL'].indexOf(p.state) < 0) return;
    const id = String(epfReadCell_(r, 'Request') || '').trim(), key = String(epfReadCell_(r, 'Member ID') || '').trim();
    const match = intakeMatches_(epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records, key), owner = match.length === 1 ? String(epfReadCell_(match[0], 'Member ID') || key).trim() : key;
    if (memberId && !epfMemberIdMatches_(owner, memberId)) return;
    const at = epfReadCell_(r, 'Updated') || (p.at ? new Date(p.at) : '');
    push({ id: id, kind: String(epfReadCell_(r, 'Stage')) === EPF_PU_EMAIL_STAGE_ || !d.nominee ? 'EMAIL' : 'DETAILS', state: p.state === 'ACCEPTED' ? 'PROVISIONAL' : audit.state(id) || 'ADMIN1', at: at, by: String(epfReadCell_(r, 'Officer') || ''), memberId: owner, fields: [] }, epfPuParse_(JSON.stringify(p.record)));
  });
  return out.sort(function (a, b) { return epfDateNumber_(a.at) - epfDateNumber_(b.at); });
}

/* ---------- Audit Cell: member details ---------- */

const EPF_FLAG_KINDS_ = { DETAILS: 'Member / nominee details', EMAIL: 'Email registration', MEMBERSHIP: 'New membership', LOAN: 'Loan application', REQUEST: 'Request' };
// Not a detail but the result of a decision (membership opened, closed, who referred).
const EPF_FLAG_LOCKED_ = ['membershipapplicationid', 'referralmemberid', 'membershipstatus'];
// The same detail under other headings: all of them are kept equal.
const EPF_FLAG_SAME_ = {
  email: ['Email ID', 'Email', 'Email Address', 'Registered Email', 'Registered Email ID'],
  mobile: ['Mobile Number', 'Mobile', 'Phone Number'],
  admitted: ['Society Admission Date', 'Membership Date', 'Date of Admission', 'Member Since', 'Society Joining Date', 'Date of Society Admission', 'Date of Joining the Society']
};
function epfFlagSame_(column) {
  const n = epfNormalize_(column);
  return Object.keys(EPF_FLAG_SAME_).find(function (k) { return EPF_FLAG_SAME_[k].some(function (c) { return epfNormalize_(c) === n; }); }) || '';
}

function epfFlagShow_(value) { return value instanceof Date ? epfPuShow_(epfPuEnc_(value)) : String(value == null ? '' : value).trim(); }
function epfFlagInput_(column, value) {
  const date = value instanceof Date || /date|birth/i.test(column) || epfFlagSame_(column) === 'admitted';
  return { type: date ? 'date' : /salary|percentage/i.test(column) ? 'number' : 'text', value: date ? epfDateInputValue_(value) || '' : String(value == null ? '' : value).trim() };
}

// Everything given by members that an administrator accepted from 23-12-2026 on.
function epfFlagAuditItems_() {
  const audit = epfFlagAudit_(), out = [], members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records, nominees = epfReadTable_(EPF_PORTAL_SHEETS.NOMINEES, true).records;
  const memberOf = function (id) { return id ? members.find(function (m) { return epfMemberIdMatches_(epfReadCell_(m, 'Member ID'), id); }) || null : null; };
  const nomineesOf = function (id) { return nominees.filter(function (n) { return epfMemberIdMatches_(epfReadCell_(n, 'Member ID'), id) && ['', 'active'].indexOf(epfNormalize_(epfReadCell_(n, 'Nominee Status'))) >= 0; }); };
  const cell = function (s, row, column, before) {
    const input = epfFlagInput_(column, row[column]), locked = EPF_FLAG_LOCKED_.indexOf(epfNormalize_(column)) >= 0;
    return { id: [s, row._rowNumber, column].join('|'), field: (s === 'N' ? 'Nominee – ' : '') + column, before: before == null ? null : epfFlagShow_(before), now: epfFlagShow_(row[column]), type: input.type, value: input.value, edit: !locked };
  };
  const columnOf = function (row, field) { return Object.keys(row).find(function (k) { return epfNormalize_(k) === epfNormalize_(field); }); };
  // Below the record itself: what decides sign-in, accounts and nomination.
  const base = function (member, mine, lines) {
    const add = function (s, row, column) {
      if (!column || lines.some(function (l) { return l.id === [s, row._rowNumber, column].join('|'); })) return;
      const line = cell(s, row, column, null);
      line.base = true;
      if (s === 'N') line.field = 'Nominee share % – ' + epfFlagShow_(epfReadCell_(row, 'Nominee Name'));
      // Set by the opening of the membership, not before it.
      if (epfFlagSame_(column) === 'admitted' && /provisional/i.test(String(epfReadCell_(member, 'Membership Status') || ''))) line.edit = false;
      lines.push(line);
    };
    add('M', member, columnOf(member, 'Member ID'));
    ['email', 'mobile', 'admitted'].forEach(function (k) {
      const have = EPF_FLAG_SAME_[k].map(function (c) { return columnOf(member, c); }).filter(Boolean);
      if (!lines.some(function (l) { return l.id.indexOf('M|') === 0 && have.indexOf(l.id.split('|').slice(2).join('|')) >= 0; })) add('M', member, have.find(function (c) { return epfFlagShow_(member[c]); }) || have[0]);
    });
    mine.forEach(function (n) { add('N', n, columnOf(n, 'Nominee Share Percentage')); });
  };
  const push = function (x) { if (x.state && x.state !== 'PROVISIONAL') out.push(x); };
  epfFlagUpdates_('', audit).forEach(function (u) {
    const member = memberOf(u.memberId), mine = nomineesOf(u.memberId), lines = [];
    const add = function (s, row, field, before) {
      const column = row && columnOf(row, field);
      if (column && column !== '_rowNumber' && !lines.some(function (l) { return l.id === [s, row._rowNumber, column].join('|'); })) lines.push(cell(s, row, column, before));
    };
    const whole = function (n) { ['Nominee Name', 'Relationship', 'Date of Birth', 'Gender', 'Mobile Number', 'Address', 'Nominee Share Percentage'].forEach(function (f) { if (String(n[columnOf(n, f)] || '')) add('N', n, f, null); }); };
    if (u.record) {
      u.record.changes.forEach(function (c) {
        if (EPF_PU_HIDE_.indexOf(epfNormalize_(c.f)) >= 0) return;
        add(c.s, c.s === 'M' ? member : mine.find(function (n) { return Number(n._rowNumber) === Number(c.r); }), c.f, epfPuDec_(c.b));
      });
      u.record.added.forEach(function (x) { const n = mine.find(function (y) { return Number(y._rowNumber) === Number(x.r); }); if (n) whole(n); });
    } else u.fields.forEach(function (f) { if (f.s === 'M') { if (member) add('M', member, f.f, null); } else mine.forEach(whole); });
    if (member) base(member, mine, lines);
    push({ key: u.id, kind: u.kind, state: u.state, memberId: u.memberId, name: member ? epfFlagShow_(epfReadCell_(member, 'Full Name')) : '', at: u.at, by: u.by, lines: lines });
  });
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.forEach(function (a) {
    const state = epfFlagMembership_(a, audit);
    if (!state || state === 'PROVISIONAL') return;
    const id = epfNmText_(a, 'Application ID'), withdrawal = epfContainsAny_(epfReadCell_(a, 'Application Type'), ['withdrawal']);
    const member = withdrawal ? null : members.find(function (m) { return String(epfReadCell_(m, 'Membership Application ID') || '').trim() === id; }) || memberOf(epfNmText_(a, 'Approved Member ID')), lines = [];
    if (member) {
      Object.keys(epfPmMemberValues_(a)).concat(['Date of Admission']).forEach(function (f) { const c = columnOf(member, f); if (c && f !== 'Membership Application ID' && epfFlagShow_(member[c])) lines.push(cell('M', member, c, null)); });
      nomineesOf(epfReadCell_(member, 'Member ID')).forEach(function (n) { ['Nominee Name', 'Relationship', 'Date of Birth', 'Gender', 'Mobile Number', 'Address', 'Nominee Share Percentage'].forEach(function (f) { const c = columnOf(n, f); if (c && epfFlagShow_(n[c])) lines.push(cell('N', n, c, null)); }); });
      base(member, nomineesOf(epfReadCell_(member, 'Member ID')), lines);
    } else epfFlagFacts_(a, ['Application Type', 'Applicant Name', 'Member ID', 'Application Date', 'Final Approval Status', 'Remarks'], lines);
    push({ key: id, kind: withdrawal ? 'REQUEST' : 'MEMBERSHIP', state: state, memberId: epfNmText_(member || a, 'Member ID'), name: epfNmText_(member || a, member ? 'Full Name' : 'Applicant Name'), at: epfReadCell_(a, 'Society Decision Date'), by: epfNmText_(a, 'Approved By'), lines: lines });
  });
  epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.forEach(function (a) {
    const state = epfFlagLoanApplication_(a, audit), lines = [];
    if (!state || state === 'PROVISIONAL') return;
    epfFlagFacts_(a, ['Loan Type', 'Loan Request Type', 'Loan Purpose', 'Application Date', 'Requested Loan Amount', 'Sanctioned Amount', 'Repayment Period (Months)', 'Basic Salary at Application', 'Surety Member ID', 'Application Status'], lines);
    const member = memberOf(epfReadCell_(a, 'Member ID'));
    push({ key: String(epfReadCell_(a, 'Application ID') || '').trim(), kind: 'LOAN', state: state, memberId: String(epfReadCell_(a, 'Member ID') || '').trim(), name: member ? epfFlagShow_(epfReadCell_(member, 'Full Name')) : '',
      at: epfReadCell_(a, 'Verification Date') || epfReadCell_(a, 'Processing Date') || epfReadCell_(a, 'Application Date'), by: String(epfReadCell_(a, 'Verified By') || ''), lines: lines });
  });
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, false).records.forEach(function (r) {
    const type = String(epfReadCell_(r, 'Request Type') || '').toUpperCase(), state = epfFlagRequest_(r, audit), lines = [];
    if (!state || state === 'PROVISIONAL' || ['MEMBER_DETAILS_UPDATE', 'PAYMENT_INTIMATION', 'PAYMENT INTIMATION'].indexOf(type) >= 0) return;
    epfFlagFacts_(r, ['Request Type', 'Request Date', 'Request Details', 'Request Status', 'Remarks'], lines);
    const member = memberOf(epfReadCell_(r, 'Member ID'));
    push({ key: String(epfReadCell_(r, 'Request ID') || '').trim(), kind: 'REQUEST', state: state, memberId: String(epfReadCell_(r, 'Member ID') || '').trim(), name: member ? epfFlagShow_(epfReadCell_(member, 'Full Name')) : '', at: epfReadCell_(r, 'Decision Date'), by: String(epfReadCell_(r, 'Decision By') || ''), lines: lines });
  });
  return out.filter(function (x) { return x.key; });
}

function epfFlagFacts_(row, fields, lines) {
  fields.forEach(function (f) {
    const text = epfFlagShow_(epfReadCell_(row, f));
    if (text) lines.push({ id: '', field: f, before: null, now: text.slice(0, 600), type: 'text', value: '', edit: false });
  });
}
function epfFlagSig_(x) { return epfHash_(JSON.stringify([x.key, x.state, x.lines.map(function (l) { return [l.id, l.now]; })])); }

function epfAdminAuditDetails(token) {
  try { return epfAuditRun_(token, 'ANY', function (admin) {
    if (epfMidWaiting_()) { const lock = LockService.getScriptLock(); if (lock.tryLock(5000)) try { epfCacheDirty_(); epfMidFinish_(); } finally { lock.releaseLock(); } }
    const history = epfAuditHistory_();
    const rows = epfFlagAuditItems_().map(function (x) {
      const mine = history[x.key] || [], st = epfAuditStatusOf_(x.key, history, []), open = mine.filter(function (h) { return h['Decision'] === 'QUERY' && !h['Answer']; }).pop();
      return { key: x.key, kind: x.kind, kindLabel: EPF_FLAG_KINDS_[x.kind], flag: x.state, memberId: x.memberId, name: x.name, at: epfAuditFmt_(x.at instanceof Date ? x.at : epfParseLoanDate_(x.at)), sort: epfDateNumber_(x.at), by: x.by, own: x.state === 'ADMIN1' ? epfLvOwnWork_(admin, [x.by]) : '', lines: x.lines, sig: epfFlagSig_(x),
        status: st.code, query: st.code === 'QUERY' && open ? open['Audit ID'] : '', canRevise: x.lines.some(function (l) { return l.edit; }),
        history: mine.map(function (h) { return { at: h['Audited At'], who: h['Auditor'], what: h.decisionLabel, remark: [h['New Allocation'], h['Justification'], h['Remark'], h['Answer']].filter(Boolean).join('\n') }; }).reverse() };
    }).sort(function (a, b) { return b.sort - a.sort; });
    return epfClientSafe_({ success: true, role: admin.role, second: epfLvSecond_(admin), rows: rows });
  }); } catch (error) { return { success: false, message: error && error.message || 'The member details could not be loaded.' }; }
}

// decision: CONFIRM | QUERY | REVISE. values = { line id: new value } for REVISE.
function epfAdminAuditDetailsDecide(token, key, input) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try { return epfAuditRun_(token, String(input && input.decision) === 'REVISE' ? 'AUDITOR' : 'SECOND', function (admin) {
    lock.waitLock(20000); locked = true;
    epfCacheDirty_();
    epfMidFinish_();
    const d = input || {}, x = epfFlagAuditItems_().find(function (i) { return i.key === String(key || '').trim(); }), remark = epfLimit_(d.remark, 1000, 'Remark');
    if (!x) throw new Error('This record is no longer in the list. Load the list again.');
    if (String(d.sig || '') !== epfFlagSig_(x)) throw new Error('The record changed after you opened it. Load the list again.');
    const rec = { key: x.key, date: x.at instanceof Date ? x.at : new Date(), memberId: x.memberId, amount: '', recordedAs: EPF_FLAG_KINDS_[x.kind], journalIds: [], bankLines: [] };
    if (d.decision === 'QUERY') {
      if (remark.length < 10) throw new Error('Write the query (at least 10 characters): what is not clear and what the office should show.');
      return { success: true, message: 'Query ' + epfAuditWrite_(admin, rec, { 'Decision': 'QUERY', 'Remark': remark }) + ' raised. An administrator answers it here; then confirm or correct the record.' };
    }
    if (d.checked !== true) throw new Error('Tick that you compared the details with the Society’s records.');
    if (d.decision === 'CONFIRM') {
      const own = epfLvOwnWork_(admin, [x.by]);
      if (own) throw new Error(own);
      epfAuditWrite_(admin, rec, { 'Decision': 'VERIFIED', 'Checks': '✓ Compared with the Society’s records', 'Remark': remark });
      return { success: true, flag: epfFlagAudit_().state(x.key), message: 'Confirmed.' };
    }
    if (d.decision !== 'REVISE') throw new Error('Choose Confirm, Correct or Query.');
    if (remark.length < 10) throw new Error('Write the reason of the correction (at least 10 characters).');
    const changed = epfFlagRevise_(x, d.values || {}, { who: admin.userId, reason: remark, confirmed: d.confirmed === true });
    if (changed.ask) return { success: false, ask: true, message: changed.ask };
    rec.memberId = changed.memberId || rec.memberId;
    try { epfAuditWrite_(admin, rec, { 'Decision': 'REVISED', 'Checks': '✓ Compared with the Society’s records', 'Justification': remark, 'New Allocation': changed.lines.join('\n') }); }
    catch (error) { changed.undo(); throw error; }
    return { success: true, flag: 'REVISED', message: 'Corrected and confirmed: ' + changed.lines.join('; ') + '.' + epfSafeCall_(changed.after, '') };
  }); } catch (error) { return { success: false, message: error && error.message || 'The decision could not be saved.' }; }
  finally { if (locked) lock.releaseLock(); }
}

// Checks every new value first, then writes the rows. how = { who, reason,
// confirmed }. A new Member ID is asked about once: { ask } and nothing written.
function epfFlagRevise_(x, values, how) {
  let idPlan = null, idText = '';
  const lines = [], groups = {}, touched = {}, tables = { M: epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true), N: epfReadTable_(EPF_PORTAL_SHEETS.NOMINEES, true) };
  Object.keys(values).forEach(function (id) {
    const line = x.lines.find(function (l) { return l.id && l.id === id; }), text = String(values[id] == null ? '' : values[id]).trim();
    if (!line || !line.edit) throw new Error('This field cannot be corrected here. Raise a query instead.');
    if (text === line.value) return;
    if (!text) throw new Error(line.field + ' cannot be left empty.');
    const part = id.split('|'), s = part[0], column = part.slice(2).join('|'), norm = epfNormalize_(column);
    const row = tables[s].records.find(function (r) { return Number(r._rowNumber) === Number(part[1]); });
    let value = epfLimit_(text, 250, line.field);
    if (line.type === 'date') {
      value = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(text + 'T00:00:00') : null;
      if (!value || isNaN(value.getTime()) || epfDateInputValue_(value) !== text) throw new Error('Enter a valid date for ' + line.field + '.');
      if (!/retire|superannuation/i.test(column) && value > new Date()) throw new Error(line.field + ' cannot be in the future.');
    } else if (line.type === 'number') {
      value = Number(text.replace(/[₹,\s]/g, ''));
      if (/percentage/i.test(column)) value = epfNominationBasisPoints_(text) / 100;
      if (!(value > 0) || !isFinite(value)) throw new Error('Enter a valid amount for ' + line.field + '.');
    } else if (/email/.test(norm)) {
      value = text.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) throw new Error('Enter a valid email address.');
      if (s === 'M' && epfPuEmailInUse_(value, row)) throw new Error('This email is already registered to another member.');
    } else if (/^mobile|^phone/.test(norm)) {
      value = intakeDigits_(text);
      if (!/^[6-9]/.test(value)) throw new Error('Enter a 10-digit mobile number.');
      if (s === 'M' && intakeMatches_(tables.M.records.filter(function (r) { return r !== row; }), value).length) throw new Error('This mobile number already belongs to another member.');
    } else if (s === 'M' && norm === 'memberid') { idText = text; return; } else if (norm === 'maritalstatus') {
      if (['single', 'married', 'divorced', 'widowed'].indexOf(epfNormalize_(text)) < 0) throw new Error('Marital Status must be Single, Married, Divorced or Widowed.');
    } else if (norm === 'employeeid' && tables.M.records.some(function (r) { return r !== row && epfPuIdText_(epfReadCell_(r, 'Employee ID')) === epfPuIdText_(text); })) throw new Error('This Employee ID is already on another member’s record.');
    const at = s + part[1];
    groups[at] = groups[at] || { table: tables[s], row: row, now: {}, old: {} };
    groups[at].now[column] = value; groups[at].old[column] = row[column];
    const same = s === 'M' ? epfFlagSame_(column) : '';
    if (same) EPF_FLAG_SAME_[same].forEach(function (name) {
      const other = Object.keys(row).find(function (k) { return epfNormalize_(k) === epfNormalize_(name); });
      if (other && other !== column && epfFlagShow_(row[other])) { groups[at].now[other] = value; groups[at].old[other] = row[other]; }
    });
    if (same) touched[same] = value;
    lines.push(line.field + ': ' + (line.now || 'blank') + ' → ' + epfFlagShow_(value));
  });
  const member = epfGetMemberRecord_(x.memberId), memberId = member ? String(epfReadCell_(member, 'Member ID')).trim() : x.memberId;
  if (Object.keys(groups).some(function (at) { return at.charAt(0) === 'N' && Object.keys(groups[at].now).some(function (c) { return epfNormalize_(c) === 'nomineesharepercentage'; }); })) {
    const total = tables.N.records.filter(function (n) { return epfMemberIdMatches_(epfReadCell_(n, 'Member ID'), memberId) && ['', 'active'].indexOf(epfNormalize_(epfReadCell_(n, 'Nominee Status'))) >= 0; })
      .reduce(function (sum, n) { const now = groups['N' + n._rowNumber] && groups['N' + n._rowNumber].now['Nominee Share Percentage']; return sum + Number(now == null ? epfReadCell_(n, 'Nominee Share Percentage') : now) * 100; }, 0);
    if (Math.round(total) !== 10000) throw new Error('The shares of all nominees must come to exactly 100%; now they come to ' + Math.round(total) / 100 + '%. Correct the others too.');
  }
  if (idText) {
    idPlan = epfMidPlan_(member, idText);
    if (!how.confirmed) return { ask: 'Change the Member ID from ' + idPlan.from + ' to ' + idPlan.to + '? It is changed in ' + idPlan.total + ' records (' + idPlan.where + '). Tally and the account numbers SPAN, PLAN, FIXD and FLAN are not changed; the Tally history stays with the member. The member is signed out and logs in with the new ID. Press Save the correction again to go on.' };
    lines.push('Member ID: ' + idPlan.from + ' → ' + idPlan.to);
  }
  if (!lines.length) throw new Error('Nothing was changed. If the details are correct, press Confirm.');
  const write = function (which) { Object.keys(groups).forEach(function (at) { epfSetRecordFields_(groups[at].table, groups[at].row, groups[at][which]); }); SpreadsheetApp.flush(); epfCacheDirty_(); };
  // Requests the member sent with the old mobile number stay with the member.
  const intake = [], oldMobile = touched.mobile && member ? intakeDigits_(epfMemberFieldValue_(member, EPF_FLAG_SAME_.mobile)) : '';
  if (oldMobile && oldMobile !== intakeDigits_(memberId)) {
    const t = epfReadTable_('Member Detail Intake', false), column = epfColumn_(t.headers, 'Member ID') + 1;
    const cells = column ? t.records.filter(function (r) { return intakeDigits_(epfReadCell_(r, 'Member ID')) === oldMobile; }).map(function (r) { return { row: r._rowNumber, old: epfReadCell_(r, 'Member ID'), now: idPlan ? idPlan.to : memberId }; }) : [];
    if (cells.length) intake.push({ sheet: t.sheet, column: column, cells: cells });
  }
  let moved = null;
  const back = function () { epfSafeCall_(function () { if (moved) moved.undo(); }, null); epfSafeCall_(function () { epfMidWrite_(intake, 'old'); write('old'); }, null); };
  try { write('now'); epfMidWrite_(intake, 'now'); if (idPlan) moved = epfMidApply_(idPlan, how.who, x.name, how.reason); } catch (error) { back(); throw error; }
  return { lines: lines, undo: back, memberId: idPlan ? idPlan.to : memberId, after: function () {
    const id = idPlan ? idPlan.to : memberId, tell = [];
    if (idPlan) { epfPuSignOut_(idPlan.from, 0); tell.push('the new Member ID is ' + idPlan.to + ' (the old one no longer opens the login)'); }
    // A password made with a wrong email must not open the account.
    if (touched.email) { epfPuSignOut_(id, 1); tell.push('login codes now go to the corrected email, and a new password is to be made'); }
    if (touched.mobile) { epfPuSignOut_(id, 0); tell.push('the corrected mobile number is used to log in'); }
    return tell.length ? ' Please tell the member: ' + tell.join('; ') + '. No email is sent by itself.' : '';
  } };
}
