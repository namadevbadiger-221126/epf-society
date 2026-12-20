/*
 * Tally download (decided 19-12-2026): every posted portal entry between two
 * dates, as Tally vouchers the Society can import into Tally.
 *
 * Source: the portal Journal sheet (POSTED rows). One Journal Entry ID becomes
 * one Tally voucher, typed the Tally way:
 *   - money in to Cash/Bank: Receipt; money out: Payment (loan paid out to a
 *     member's loan ledger: Pay Advance); Cash and Bank only: Contra;
 *     anything else: Journal.
 *   - "Tally-style interest" (default on): loan interest received is credited
 *     to the member's loan ledger like the rest of the EMI, and a separate
 *     Interest_on_advance voucher debits the loan ledger and credits
 *     "<year> INTEREST ON ADVANCES", as the Society has always done in Tally.
 * Member lines go to the member's own Tally ledger (share, loan, FD, Festival
 * Loan) registered on the Members sheet (filled once from the Tally bridge by
 * the Member Accounts setup); the download never reads the bridge. A member
 * with no Tally ledger yet gets a new ledger in the file (S/L/FD/FL + name,
 * alias SPAN/PLAN/FIXD/FLAN), registered when the entries are marked sent.
 * Society heads use the sheet "Tally Export Ledger Map", created with the
 * Society's Tally names; the administrator can correct any row.
 * Memo rows (loan fund budget) are left out, and an entry reversed within the
 * same dates is left out with its reversal. "Tally Export Log" records what
 * has been sent, so the next download can leave it out.
 * Output: Tally XML (Gateway of Tally → Import → Vouchers) and a sheet in the
 * same layout as the bridge "Tally Voucher Upload".
 */

const EPF_TALLY_EXPORT_MAP_SHEET_ = 'Tally Export Ledger Map';
const EPF_TALLY_EXPORT_LOG_SHEET_ = 'Tally Export Log';
const EPF_TALLY_EXPORT_DEFAULTS_ = [
  ['Bank', 'Punjab National Bank A/c', 'Bank Accounts'],
  ['Punjab National Bank', 'Punjab National Bank A/c', 'Bank Accounts'],
  ['PNB Bank Account', 'Punjab National Bank A/c', 'Bank Accounts'],
  ['KCC Bank', 'KCC BANK SB ACCOUNT', 'Bank Accounts'],
  ['KCC Bank Account', 'KCC BANK SB ACCOUNT', 'Bank Accounts'],
  ['Cash in Hand', 'Cash in Hand', 'Cash-in-hand'],
  ['Cash', 'Cash in Hand', 'Cash-in-hand'],
  ['Share Fee Income', 'Share Fees', 'Indirect Incomes'],
  ['Share Fee Receivable', 'Share Fees Receivable', 'Sundry Debtors'],
  ['Membership Fee Income', 'MEMBERS ENTRY FEES', 'Indirect Incomes'],
  ['Loan Processing Fee Income', 'Loan Processing Fees', 'Indirect Incomes'],
  ['Interest Income', '{FY} INTEREST ON ADVANCES', 'Indirect Incomes'],
  ['Penalty Income', 'Other Incomes', 'Indirect Incomes'],
  ['Interest on Bank Deposits', 'Interest on Sb Account', 'Indirect Incomes'],
  ['Bank Interest', 'Interest on Sb Account', 'Indirect Incomes'],
  ['Bank Charges', 'Bank Charges', 'Indirect Expenses'],
  ['Suspense Account', 'Suspense Account', 'Suspense A/c']
];
const EPF_TALLY_EXPORT_MEMO_ = /loan fund control|fund budget|^memo/i;

function epfTallyExportFy_(date) {
  const y = date.getFullYear(), start = date.getMonth() >= 3 ? y : y - 1;
  return start + '-' + String((start + 1) % 100).padStart(2, '0');
}

function epfTallyExportMap_() {
  let sheet = epfFindSheet_(EPF_TALLY_EXPORT_MAP_SHEET_);
  if (!sheet) {
    sheet = epfGetSpreadsheet_().insertSheet(EPF_TALLY_EXPORT_MAP_SHEET_);
    const rows = [['Portal Account Name', 'Tally Ledger Name', 'Tally Group', 'Notes']].concat(EPF_TALLY_EXPORT_DEFAULTS_.map(function (r) { return r.concat(['Default. {FY} becomes the financial year, e.g. 2026-27.']); }));
    sheet.getRange(1, 1, rows.length, 4).setValues(rows);
    sheet.getRange(1, 1, 1, 4).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  const map = Object.create(null);
  epfReadTable_(EPF_TALLY_EXPORT_MAP_SHEET_, false).records.forEach(function (r) {
    const portal = String(epfReadCell_(r, 'Portal Account Name') || '').trim();
    const tally = String(epfReadCell_(r, 'Tally Ledger Name') || '').trim();
    if (portal && tally) map[epfNormalize_(portal)] = { ledger: tally, group: String(epfReadCell_(r, 'Tally Group') || '').trim() };
  });
  return { sheet: sheet, map: map };
}

// Member Tally ledger names are registered on the Members sheet (decided
// 19-12-2026: the portal spreadsheet is the record; Tally only receives).
const EPF_MEMBER_TALLY_LEDGER_COLUMNS_ = { SHARE: 'Tally Share Ledger', LOAN: 'Tally Loan Ledger', FD: 'Tally FD Ledger', FESTIVAL: 'Tally Festival Loan Ledger' };

// Names read once from the Tally bridge (used only to fill the Members columns).
function epfTallyBridgeMemberLedgers_() {
  const out = Object.create(null);
  const put = function (id, kind, name) {
    const key = epfMemberIdKey_(id) || String(id).toUpperCase();
    if (!out[key]) out[key] = {};
    if (!out[key][kind]) out[key][kind] = name;
  };
  epfTallyBridgeRows_('Portal Opening Import').records.concat(epfTallyBridgeRows_('Portal Voucher Import').records).forEach(function (r) {
    const id = String(r['Member ID'] || '').trim(), name = String(r['Ledger Name'] || '').trim();
    if (!id || !name) return;
    const group = String(r['Group Name'] || r['Ledger Group'] || '');
    if (/festival/i.test(name)) put(id, 'FESTIVAL', name);
    else if (/share/i.test(group)) put(id, 'SHARE', name);
    else if (epfIsLoansAndAdvancesGroup_(group)) put(id, 'LOAN', name);
    else if (/loans?\s*\(liabilit|deposit/i.test(group)) put(id, 'FD', name);
  });
  return out;
}

// Writes ledger names into the Members columns where they are still blank.
// ledgers: { memberKey: { SHARE: name, ... } }. Returns the number of cells filled.
function epfRegisterMemberTallyLedgers_(ledgers) {
  const cols = Object.keys(EPF_MEMBER_TALLY_LEDGER_COLUMNS_).map(function (k) { return EPF_MEMBER_TALLY_LEDGER_COLUMNS_[k]; });
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, cols);
  let filled = 0;
  table.records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Member ID') || '').trim();
    const found = id && ledgers[epfMemberIdKey_(id) || id.toUpperCase()];
    if (!found) return;
    const updates = {};
    Object.keys(EPF_MEMBER_TALLY_LEDGER_COLUMNS_).forEach(function (kind) {
      const col = EPF_MEMBER_TALLY_LEDGER_COLUMNS_[kind];
      if (found[kind] && !String(epfReadCell_(r, col) || '').trim()) { updates[col] = found[kind]; filled++; }
    });
    if (Object.keys(updates).length) epfSetRecordFields_(table, r, updates);
  });
  return filled;
}

// Member ledgers for the download: from the Members sheet only.
function epfTallyExportMemberLedgers_() {
  const out = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Member ID') || '').trim();
    if (!id) return;
    const entry = {};
    Object.keys(EPF_MEMBER_TALLY_LEDGER_COLUMNS_).forEach(function (kind) {
      const v = String(epfReadCell_(r, EPF_MEMBER_TALLY_LEDGER_COLUMNS_[kind]) || '').trim();
      if (v) entry[kind] = v;
    });
    out[epfMemberIdKey_(id) || id.toUpperCase()] = entry;
  });
  return out;
}

function epfTallyExportMemberKind_(account, line) {
  const a = String(account || '');
  if (/festival|^FLAN-/i.test(a) || /^FLAN-/i.test(String(line.loanId || ''))) return 'FESTIVAL';
  if (/share capital|share contribution|^shares?( account)?$|^SPAN-/i.test(a)) return 'SHARE';
  if (/loans? receivable|loan account|member loan|^PLAN-|^LA-/i.test(a)) return 'LOAN';
  if (/fixed deposit|member deposit|^FIXD-|^FD /i.test(a)) return 'FD';
  return '';
}

function epfTallyExportBuild_(fromValue, toValue, options) {
  const opts = options || {};
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const from = epfTallyHistoryDate_(fromValue), to = epfTallyHistoryDate_(toValue);
  if (!from || !to) throw new Error('Choose both From and To dates.');
  if (from > to) throw new Error('The From date cannot be after the To date.');
  const ymd = function (d) { return Utilities.formatDate(d, tz, 'yyyyMMdd'); };
  const dmy = function (d) { return Utilities.formatDate(d, tz, 'dd-MM-yyyy'); };
  const mapInfo = epfTallyExportMap_();
  const memberLedgers = epfTallyExportMemberLedgers_();
  const members = Object.create(null), byApplication = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Member ID') || '').trim();
    if (id) members[epfMemberIdKey_(id) || id.toUpperCase()] = r;
    const app = String(epfReadCell_(r, 'Membership Application ID') || '').trim();
    if (id && app) byApplication[app.toUpperCase()] = id;
  });
  const exported = Object.create(null);
  if (epfFindSheet_(EPF_TALLY_EXPORT_LOG_SHEET_)) epfReadTable_(EPF_TALLY_EXPORT_LOG_SHEET_, false).records.forEach(function (r) { exported[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()] = true; });

  // Journal rows grouped by entry.
  const all = epfReadTable_(typeof EPF_PORTAL_SHEETS.JOURNAL === 'string' ? EPF_PORTAL_SHEETS.JOURNAL : 'Journal', false).records;
  const entries = Object.create(null), order = [];
  all.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Journal Entry ID') || '').trim();
    if (!id) return;
    if (!entries[id]) { entries[id] = { id: id, rows: [] }; order.push(id); }
    entries[id].rows.push(r);
  });
  const inRange = function (e) {
    const d = epfTallyHistoryDate_(epfReadCell_(e.rows[0], 'Entry Date'));
    return d && d >= from && d <= to ? d : null;
  };
  // Reversal pairs inside the range cancel out.
  const skip = Object.create(null);
  order.forEach(function (id) {
    const e = entries[id];
    const rev = String(epfReadCell_(e.rows[0], 'Reversal Entry ID') || '').trim();
    if (rev && entries[rev] && inRange(e) && inRange(entries[rev]) && !exported[id] && !exported[rev]) { skip[id] = 'reversed'; skip[rev] = 'reversal'; }
  });

  const warnings = [], newLedgers = Object.create(null), unmapped = Object.create(null);
  const vouchers = [], usedIds = [];
  let leftOutExported = 0, leftOutMemo = 0, leftOutReversed = 0;
  const memberLedger = function (memberId, kind) {
    const key = epfMemberIdKey_(memberId) || String(memberId || '').toUpperCase();
    const known = memberLedgers[key] && memberLedgers[key][kind];
    if (known) return known;
    const m = members[key];
    const name = m ? String(epfReadCell_(m, 'Full Name') || '').trim() : '';
    if (!name) { warnings.push('Member ' + memberId + ' has no Tally ledger and no name in the Members sheet; the line went to Suspense Account.'); return 'Suspense Account'; }
    const digits = epfAccountDigits_(m);
    const kinds = { SHARE: ['S ', 'Shares Account', 'SPAN-'], LOAN: ['L ', 'Loans & Advances (Asset)', 'PLAN-'], FD: ['FD ', 'Loans (Liability)', 'FIXD-'], FESTIVAL: ['FL ', 'Loans & Advances (Asset)', 'FLAN-'] }[kind];
    const ledger = kinds[0] + name;
    newLedgers[ledger] = { name: ledger, group: kinds[1], alias: digits ? kinds[2] + digits : '', memberId: memberId, kind: kind };
    if (!memberLedgers[key]) memberLedgers[key] = {};
    memberLedgers[key][kind] = ledger;
    return ledger;
  };
  const societyLedger = function (account, date) {
    const hit = mapInfo.map[epfNormalize_(account)];
    if (hit) return hit.ledger.replace('{FY}', epfTallyExportFy_(date));
    unmapped[account] = true;
    return account;
  };
  const isCash = function (l) { return /cash-in-hand/i.test(l.group) || /^cash( in hand)?$/i.test(l.ledger); };
  const isBank = function (l) { return /bank accounts/i.test(l.group) || /bank a\/c|bank sb account/i.test(l.ledger); };

  order.forEach(function (id) {
    const e = entries[id];
    const date = inRange(e);
    if (!date) return;
    if (opts.skipExported !== false && exported[id]) { leftOutExported++; return; }
    if (skip[id]) { leftOutReversed++; return; }
    if (e.rows.some(function (r) { return epfNormalize_(epfReadCell_(r, 'Posting Status')) !== 'posted' && String(epfReadCell_(r, 'Posting Status') || '').trim(); })) return;
    if (e.rows.some(function (r) { return EPF_TALLY_EXPORT_MEMO_.test(String(epfReadCell_(r, 'Account Name') || '')); })) { leftOutMemo++; return; }
    const first = e.rows[0];
    // A new member's admission payment carries the application ID, not yet the Member ID.
    const memberId = String(epfReadCell_(first, 'Member ID') || '').trim() ||
      byApplication[String(epfReadCell_(first, 'Source ID') || '').trim().toUpperCase()] ||
      byApplication[String(epfReadCell_(first, 'Loan Application ID') || '').trim().toUpperCase()] || '';
    const ref = String(epfReadCell_(first, 'Bank/UPI Reference') || '').trim();
    const source = String(epfReadCell_(first, 'Source Type') || '').trim() + ' ' + String(epfReadCell_(first, 'Source ID') || '').trim();
    const memberName = memberId && members[epfMemberIdKey_(memberId) || memberId.toUpperCase()] ? String(epfReadCell_(members[epfMemberIdKey_(memberId) || memberId.toUpperCase()], 'Full Name') || '').trim() : '';
    let lines = e.rows.sort(function (a, b) { return Number(epfReadCell_(a, 'Line Number')) - Number(epfReadCell_(b, 'Line Number')); }).map(function (r) {
      const account = String(epfReadCell_(r, 'Account Name') || '').trim();
      const lineMember = String(epfReadCell_(r, 'Member ID') || '').trim() || memberId;
      const kind = lineMember ? epfTallyExportMemberKind_(account, { loanId: epfReadCell_(r, 'Loan Account ID') }) : '';
      const mapped = mapInfo.map[epfNormalize_(account)];
      const ledger = kind ? memberLedger(lineMember, kind) : societyLedger(account, date);
      return { ledger: ledger, group: kind ? '' : (mapped ? mapped.group : ''), kind: kind, account: account, member: lineMember,
        dr: Math.round((Number(epfReadCell_(r, 'Debit')) || 0) * 100) / 100, cr: Math.round((Number(epfReadCell_(r, 'Credit')) || 0) * 100) / 100 };
    });
    const narration = [memberName ? memberName + (memberId ? ' (' + memberId + ')' : '') : '', String(epfReadCell_(first, 'Description') || '').trim(), ref ? 'Ref ' + ref : '', 'Portal ' + id].filter(Boolean).join('; ');

    // Tally-style interest: receipt credits the loan ledger; interest is charged by its own voucher.
    if (opts.tallyInterest !== false) {
      const loanLine = lines.find(function (l) { return l.kind === 'LOAN' && l.cr > 0; });
      const interestLines = lines.filter(function (l) { return /interest income/i.test(l.account) && l.cr > 0; });
      const loanLedger = loanLine ? loanLine.ledger : (memberId && interestLines.length ? memberLedger(memberId, 'LOAN') : '');
      if (interestLines.length && loanLedger) {
        const interest = interestLines.reduce(function (s, l) { return s + l.cr; }, 0);
        lines = lines.filter(function (l) { return interestLines.indexOf(l) < 0; });
        const target = lines.find(function (l) { return l.ledger === loanLedger && l.cr > 0; });
        if (target) target.cr = Math.round((target.cr + interest) * 100) / 100;
        else lines.push({ ledger: loanLedger, kind: 'LOAN', account: 'Loans Receivable', dr: 0, cr: interest });
        vouchers.push({ id: id + '-INT', journalId: id, type: 'Interest_on_advance', date: date, reference: ref,
          narration: 'Interest on loan' + (memberName ? ' – ' + memberName : '') + '; Portal ' + id,
          lines: [{ ledger: loanLedger, dr: Math.round(interest * 100) / 100, cr: 0 }, { ledger: societyLedger('Interest Income', date), dr: 0, cr: Math.round(interest * 100) / 100 }] });
      }
    }
    // Merge repeated ledgers on the same side, then pick the voucher type.
    const merged = [];
    lines.forEach(function (l) {
      const same = merged.find(function (m) { return m.ledger === l.ledger && (m.dr > 0) === (l.dr > 0); });
      if (same) { same.dr += l.dr; same.cr += l.cr; } else merged.push(Object.assign({}, l));
    });
    const cashBankDr = merged.filter(function (l) { return (isCash(l) || isBank(l)) && l.dr > 0; });
    const cashBankCr = merged.filter(function (l) { return (isCash(l) || isBank(l)) && l.cr > 0; });
    const others = merged.filter(function (l) { return !isCash(l) && !isBank(l); });
    let type = 'Journal';
    if ((cashBankDr.length || cashBankCr.length) && !others.length) type = 'Contra';
    else if (cashBankDr.length && !cashBankCr.length) type = 'Receipt';
    else if (cashBankCr.length && !cashBankDr.length) type = others.some(function (l) { return l.kind === 'LOAN' && l.dr > 0; }) ? 'Pay Advance' : 'Payment';
    const dr = merged.reduce(function (s, l) { return s + l.dr; }, 0), cr = merged.reduce(function (s, l) { return s + l.cr; }, 0);
    if (Math.abs(dr - cr) > 0.01) { warnings.push('Portal entry ' + id + ' does not balance and was left out.'); return; }
    vouchers.push({ id: id, journalId: id, type: type, date: date, reference: ref, narration: narration, source: source,
      lines: merged.map(function (l) { return { ledger: l.ledger, dr: Math.round(l.dr * 100) / 100, cr: Math.round(l.cr * 100) / 100 }; }) });
    usedIds.push(id);
  });
  vouchers.sort(function (a, b) { return a.date - b.date || (a.id < b.id ? -1 : 1); });

  // Unknown society heads are added to the map sheet for the administrator to confirm.
  const unknown = Object.keys(unmapped);
  if (unknown.length) {
    mapInfo.sheet.getRange(mapInfo.sheet.getLastRow() + 1, 1, unknown.length, 4).setValues(unknown.map(function (a) { return [a, a, '', 'Added by the Tally download: put the exact Tally ledger name.']; }));
    warnings.push('These portal heads have no Tally ledger name yet and were sent under the same name: ' + unknown.join(', ') + '. Correct them in the sheet "' + EPF_TALLY_EXPORT_MAP_SHEET_ + '" and download again.');
  }

  const x = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  const amt = function (n) { return (Math.round(n * 100) / 100).toFixed(2); };
  const xml = ['<ENVELOPE>', '<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>', '<BODY><IMPORTDATA>',
    '<REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC>', '<REQUESTDATA>'];
  Object.keys(newLedgers).forEach(function (k) {
    const l = newLedgers[k];
    xml.push('<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="' + x(l.name) + '" ACTION="Create"><NAME.LIST><NAME>' + x(l.name) + '</NAME>' + (l.alias ? '<NAME>' + x(l.alias) + '</NAME>' : '') +
      '</NAME.LIST><PARENT>' + x(l.group) + '</PARENT><ISBILLWISEON>No</ISBILLWISEON></LEDGER></TALLYMESSAGE>');
  });
  vouchers.forEach(function (v) {
    xml.push('<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="EPFPORTAL-' + x(v.id) + '" VCHTYPE="' + x(v.type) + '" ACTION="Create" OBJVIEW="Accounting Voucher View">' +
      '<DATE>' + ymd(v.date) + '</DATE><EFFECTIVEDATE>' + ymd(v.date) + '</EFFECTIVEDATE><VOUCHERTYPENAME>' + x(v.type) + '</VOUCHERTYPENAME>' +
      (v.reference ? '<REFERENCE>' + x(v.reference) + '</REFERENCE>' : '') + '<NARRATION>' + x(v.narration) + '</NARRATION><PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>' +
      v.lines.map(function (l) {
        const isDr = l.dr > 0;
        return '<ALLLEDGERENTRIES.LIST><LEDGERNAME>' + x(l.ledger) + '</LEDGERNAME><ISDEEMEDPOSITIVE>' + (isDr ? 'Yes' : 'No') + '</ISDEEMEDPOSITIVE><AMOUNT>' + (isDr ? '-' + amt(l.dr) : amt(l.cr)) + '</AMOUNT></ALLLEDGERENTRIES.LIST>';
      }).join('') + '</VOUCHER></TALLYMESSAGE>');
  });
  xml.push('</REQUESTDATA>', '</IMPORTDATA></BODY>', '</ENVELOPE>');

  const sheetRows = [];
  vouchers.forEach(function (v) {
    v.lines.forEach(function (l) {
      sheetRows.push([v.type, dmy(v.date), v.id, l.ledger, l.dr > 0 ? l.dr : l.cr, l.dr > 0 ? 'Dr' : 'Cr', v.reference, v.narration]);
    });
  });
  const counts = {};
  vouchers.forEach(function (v) { counts[v.type] = (counts[v.type] || 0) + 1; });
  return {
    from: dmy(from), to: dmy(to), counts: counts, journalIds: usedIds,
    leftOut: { exported: leftOutExported, memo: leftOutMemo, reversed: leftOutReversed },
    newLedgers: Object.keys(newLedgers).map(function (k) { return newLedgers[k]; }),
    warnings: warnings, xml: xml.join('\n'),
    header: ['Voucher Type', 'Date', 'Invoice Number', 'Ledger Name', 'Ledger Amt', 'DrCr', 'Reference', 'Narration'],
    rows: sheetRows,
    vouchers: vouchers.map(function (v) { return { id: v.id, type: v.type, date: dmy(v.date), narration: v.narration, lines: v.lines }; })
  };
}

function epfAdminTallyExport(token, fromValue, toValue, options) {
  try {
    epfRequireAdmin_(token);
    const out = epfTallyExportBuild_(fromValue, toValue, options);
    out.success = true;
    return out;
  } catch (error) { return { success: false, message: error.message || 'The Tally download could not be prepared.' }; }
}

// Called after the administrator has imported the file into Tally.
function epfAdminMarkTallyExported(token, journalIds, fromText, toText, newLedgers) {
  try {
    const admin = epfRequireAdmin_(token);
    const ids = (journalIds || []).map(function (v) { return String(v || '').trim(); }).filter(Boolean);
    if (!ids.length) return { success: false, message: 'There is nothing to mark.' };
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      let sheet = epfFindSheet_(EPF_TALLY_EXPORT_LOG_SHEET_);
      if (!sheet) {
        sheet = epfGetSpreadsheet_().insertSheet(EPF_TALLY_EXPORT_LOG_SHEET_);
        sheet.getRange(1, 1, 1, 5).setValues([['Journal Entry ID', 'Sent To Tally On', 'Sent By', 'Download From', 'Download To']]).setFontWeight('bold');
        sheet.setFrozenRows(1);
      }
      const have = Object.create(null);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().forEach(function (v) { have[String(v[0])] = true; });
      const now = new Date();
      const rows = ids.filter(function (id) { if (have[id]) return false; have[id] = true; return true; }).map(function (id) { return [id, now, admin.userId, fromText || '', toText || '']; });
      if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 5).setValues(rows);
      // Ledgers created in Tally by this file are registered on the Members sheet.
      const created = Object.create(null);
      (newLedgers || []).forEach(function (l) {
        if (!l || !l.memberId || !l.kind || !EPF_MEMBER_TALLY_LEDGER_COLUMNS_[l.kind]) return;
        const key = epfMemberIdKey_(l.memberId) || String(l.memberId).toUpperCase();
        if (!created[key]) created[key] = {};
        created[key][l.kind] = String(l.name || '').trim();
      });
      if (Object.keys(created).length) epfRegisterMemberTallyLedgers_(created);
      return { success: true, message: rows.length + ' portal entr' + (rows.length === 1 ? 'y is' : 'ies are') + ' now marked as sent to Tally. The next download leaves them out.' };
    } finally { lock.releaseLock(); }
  } catch (error) { return { success: false, message: error.message || 'Could not mark the entries.' }; }
}
