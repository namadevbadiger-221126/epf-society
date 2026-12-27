/*
 * Finance reports for the Society portal.
 * Historical Tally imports remain a separate source inside the existing Master Database.
 * Reports stay provisional until the Society maps and reviews every ledger.
 */
const EPF_FINANCE_SHEETS_ = {
  GROUPS: 'Finance Group Map', LEDGERS: 'Finance Ledger Map', OPENING: 'Finance Tally Opening Import',
  VOUCHERS: 'Finance Tally Voucher Import', BANK_RECONCILIATION: 'Finance Bank Reconciliation', DUPLICATES: 'Finance Duplicate Alerts', REVIEW: 'Finance Import Review', YEAR_END: 'Finance Year-End Register', APPROPRIATIONS: 'Finance Appropriation Schedule', DIVIDENDS: 'Finance Dividend Schedule'
};
const EPF_FINANCE_NATURES_ = ['ASSET','LIABILITY','RESERVE / EQUITY','INCOME','EXPENDITURE'];
const EPF_FINANCE_SECTIONS_ = ['Cash and Bank','Current Assets','Fixed Assets','Loans and Advances','Current Liabilities','Member Share Capital','Other Liabilities','Reserves','Other Income','Interest Income','Other Expenditure','Administrative Expenditure','Interest Expenditure'];
const EPF_FINANCE_BANK_ARCHIVE_SETTING_ = 'BANK_STATEMENT_ARCHIVE_SPREADSHEET_ID';
const EPF_FINANCE_BANK_RECON_HEADERS_ = ['Reconciliation ID','Import Batch','Source File','Worksheet','Statement Row','Transaction Date','Bank Ledger Name','Counterparty Ledger Name','Member ID','Receipt / Payment','Receipt / Payment Category','Amount','Reference','Narration','Voucher Key','Status','Reviewed By','Reviewed At','Notes','Loan Account ID','Statement Balance','Statement Debit/Credit','Reconciliation Decision','Matched Portal Intimation ID','Decision Reason'];
const EPF_FINANCE_BANK_UPLOAD_LOG_HEADERS_ = ['Import Batch','Source File','Worksheet','Bank Ledger Name','From Date','To Date','Uploaded By','Uploaded At','Source Rows','Staged Rows','Resolved Rows','Duplicate Rows Skipped','Outside Date Range','Invalid Rows','Raw Worksheet','Archive Status'];
const EPF_TEST_CLEANUP_SHEETS_ = [
  'Membership Applications', 'Loan Applications', 'Loans', 'Share Transactions', 'Loan Transactions', 'Loan Account Ledger',
  'Receipts', 'Payments', 'Documents', 'Member requests', 'Payment Intimations', 'Payment Allocations', 'Member Payment Credits',
  'Journal', 'Loan Fund Register', 'Finance Tally Opening Import', 'Finance Tally Voucher Import', 'Finance Bank Reconciliation', 'Finance Year-End Register',
  'Finance Appropriation Schedule', 'Finance Dividend Schedule'
];

function epfFinanceEnsure_() {
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.GROUPS, ['Tally Group Name','Account Nature','Balance Sheet / P&L Section','Normal Balance','Is Cash or Bank','Mapping Status','Reviewed By','Reviewed At','Notes']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.LEDGERS, ['Ledger Name','Tally Group Name','Member ID','Account Nature','Balance Sheet / P&L Section','Normal Balance','Is Cash or Bank','Mapping Status','Reviewed By','Reviewed At','Notes']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.OPENING, ['Ledger Name','Tally Group Name','Opening Dr','Opening Cr','Opening Date','Import Batch','Imported At','Member ID','Member Name','Account Type','Source As Of Date','Source Balance','Mapping Status','Source Worksheet']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.VOUCHERS, ['Voucher Type','Date','Voucher Number','Ledger Name','Amount','DrCr','Reference','Narration','Voucher Key','Import Batch','Imported At','Member ID','Bank Ledger Name','Receipt / Payment','Receipt / Payment Category','Loan Account ID']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.DUPLICATES, ['Duplicate Alert ID','Pair Key','Fingerprint','Source A','Row A','Record A','Source B','Row B','Record B','Member ID','Transaction Date','Entry Class','Category','Amount','Reference','Reason','Status','Detected At','Reviewed By','Reviewed At','Review Note','Source A Date','Source A Category','Source A Amount','Source A Reference','Source A Status','Source B Date','Source B Category','Source B Amount','Source B Reference','Source B Status','Duplicate Source Side','Source Cancelled','Member Notice Status','Member Notice Sent At','Member Notice Error','Member Notice Acknowledged At']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.REVIEW, ['Review ID','Import Batch','Import Type','Source File','Worksheet','Ledger Name','Tally Group Name','Member ID','Transaction Date','Voucher Type','Voucher Number','Amount','DrCr','Receipt / Payment','Receipt / Payment Category','Reference','Narration','Opening Dr','Opening Cr','Existing Opening','Existing Movement','Projected Closing','Status','Selected','Created At','Reviewed By','Reviewed At','Notes','Member Name','Account Type','Source As Of Date','Portal Opening Date','Source Balance','Mapping Status','Snapshot Existing Share Balance','Snapshot Imported Share Balance','Snapshot Existing Loan Balance','Snapshot Imported Loan Balance','Snapshot Existing Latest Loan Date','Snapshot Imported Latest Loan Date','Snapshot Action','Snapshot Source Row']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.YEAR_END, ['Financial Year','FY Start','FY End','Net Surplus','Reserve Allocation %','Reserve Allocation','Other Appropriation','Dividend Rate %','Eligible Share Capital','Dividend Pool','Auditor / Audit Reference','AGM Resolution Reference','Closing / Reserve Posting References','Status','Prepared By','Prepared At','Notes']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.APPROPRIATIONS, ['Financial Year','Reserve Account','Allocation %','Allocation Amount','Posting Reference','Recorded By','Recorded At']);
  epfMeetingEnsureSheet_(EPF_FINANCE_SHEETS_.DIVIDENDS, ['Financial Year','Member ID','Member Name','Eligible Share Capital','Rate %','Dividend Amount','AGM Resolution Reference','Status','Prepared At']);
}

/*
 * Bank statements have their own audit workbook. Unreconciled statement rows
 * stay there; only the administrator's accepted classifications are written
 * to the Master Database finance voucher register.
 */
function epfFinanceEnsureExternalSheet_(spreadsheet, name, headers) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    const first = spreadsheet.getSheets()[0];
    if (first && first.getName() === 'Sheet1' && first.getLastRow() === 0 && first.getLastColumn() <= 1) {
      first.setName(name); sheet = first;
    } else sheet = spreadsheet.insertSheet(name);
  }
  if (!sheet.getLastRow() || !sheet.getLastColumn()) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  } else {
    const existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
    const missing = headers.filter(function (header) { return existing.map(epfNormalize_).indexOf(epfNormalize_(header)) < 0; });
    if (missing.length) sheet.getRange(1, sheet.getLastColumn() + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
  sheet.setFrozenRows(1);
  return sheet;
}

let EPF_FINANCE_ARCHIVE_CACHE_ = null;
function epfFinanceExistingBankArchive_() {
  const setting = epfSettingRecord_([EPF_FINANCE_BANK_ARCHIVE_SETTING_]);
  const id = String(setting && setting.value || '').trim();
  if (!id) return null;
  // Speed: open the archive and check its sheets once per server call; the queue rows are still read fresh.
  let spreadsheet = EPF_FINANCE_ARCHIVE_CACHE_ && EPF_FINANCE_ARCHIVE_CACHE_.id === id ? EPF_FINANCE_ARCHIVE_CACHE_.spreadsheet : null;
  if (!spreadsheet) {
    spreadsheet = epfOpenById_(id);
    epfFinanceEnsureExternalSheet_(spreadsheet, 'Reconciliation Queue', EPF_FINANCE_BANK_RECON_HEADERS_);
    epfFinanceEnsureExternalSheet_(spreadsheet, 'Statement Upload Log', EPF_FINANCE_BANK_UPLOAD_LOG_HEADERS_);
    EPF_FINANCE_ARCHIVE_CACHE_ = { id:id, spreadsheet:spreadsheet };
  }
  return { id:id, url:spreadsheet.getUrl(), name:spreadsheet.getName(), spreadsheet:spreadsheet,
    queue:{sheet:spreadsheet.getSheetByName('Reconciliation Queue'),headers:EPF_FINANCE_BANK_RECON_HEADERS_,records:epfFinanceReadExternalTable_(spreadsheet.getSheetByName('Reconciliation Queue')).records} };
}

function epfFinanceGetOrCreateBankArchive_(adminUserId) {
  let info = epfFinanceExistingBankArchive_();
  if (info) return info;
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    info = epfFinanceExistingBankArchive_();
    if (info) return info;
    const spreadsheet = epfCreateSpreadsheet_('EPF Society Bank Statement Archive & Reconciliation');
    epfFinanceEnsureExternalSheet_(spreadsheet, 'Reconciliation Queue', EPF_FINANCE_BANK_RECON_HEADERS_);
    epfFinanceEnsureExternalSheet_(spreadsheet, 'Statement Upload Log', EPF_FINANCE_BANK_UPLOAD_LOG_HEADERS_);
    const settings = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, ['Setting ID','Setting Name','Setting Value','Description','Effective From','Effective To','Status','Last Updated By','Last Updated Date']);
    const url = spreadsheet.getUrl(), existing = settings.records.find(function (row) { return epfNormalize_(epfReadCell_(row,'Setting Name')) === epfNormalize_(EPF_FINANCE_BANK_ARCHIVE_SETTING_); });
    const fields = {'Setting Value':spreadsheet.getId(),'Description':'Separate spreadsheet for original bank statements, upload logs and unreconciled bank rows. Accepted finance vouchers are posted to the Master Database.','Status':'ACTIVE','Last Updated By':adminUserId || '','Last Updated Date':new Date()};
    if (existing) epfSetRecordFields_(settings, existing, fields);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({'Setting ID':epfNewId_('SET'),'Setting Name':EPF_FINANCE_BANK_ARCHIVE_SETTING_,'Effective From':new Date()},fields));
    const urlSettingName = 'BANK_STATEMENT_ARCHIVE_SPREADSHEET_URL', urlSetting = settings.records.find(function (row) { return epfNormalize_(epfReadCell_(row,'Setting Name')) === epfNormalize_(urlSettingName); });
    const urlFields = {'Setting Value':url,'Description':'Link to the separate bank statement archive and reconciliation spreadsheet.','Status':'ACTIVE','Last Updated By':adminUserId || '','Last Updated Date':new Date()};
    if (urlSetting) epfSetRecordFields_(settings,urlSetting,urlFields);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS,Object.assign({'Setting ID':epfNewId_('SET'),'Setting Name':urlSettingName,'Effective From':new Date()},urlFields));
    return {id:spreadsheet.getId(),url:url,name:spreadsheet.getName(),spreadsheet:spreadsheet,
      queue:{sheet:spreadsheet.getSheetByName('Reconciliation Queue'),headers:EPF_FINANCE_BANK_RECON_HEADERS_,records:[]}};
  } finally { lock.releaseLock(); }
}

// Same bank line uploaded twice (owner, 20-12-2026: two statement files with
// overlapping dates put the same transactions in the archive twice). Two
// lines are the same money when the bank account, date, debit/credit and
// amount agree and then: the running balances agree when both files have one
// (different balances = two real transactions); otherwise the bank reference,
// or else the narration, agrees (letters and digits only, so spacing and
// case differences between file formats do not matter).
function epfBankLineFacts_(ledger, date, direction, amount, balance, reference, narration) {
  const d = epfFinanceDate_(date), clean = function (v) { return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  const b = balance === '' || balance == null ? NaN : Number(String(balance).replace(/[₹,\s]/g, ''));
  return { bucket: [epfNormalize_(ledger), d ? Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd') : '', String(direction || '').toUpperCase() === 'DEBIT' ? 'D' : 'C', (Math.round((Number(amount) || 0) * 100) / 100).toFixed(2)].join('|'),
    dated: !!d, balance: isFinite(b) ? Math.round(b * 100) / 100 : null, ref: clean(reference), narr: clean(narration) };
}
function epfBankLineSame_(a, b) {
  if (!a || !b || !a.dated || a.bucket !== b.bucket) return false;
  if (a.balance != null && b.balance != null) return Math.abs(a.balance - b.balance) < 0.01;
  if (a.ref && b.ref) return a.ref === b.ref;
  if (a.narr && b.narr) return a.narr === b.narr || (Math.min(a.narr.length, b.narr.length) >= 12 && (a.narr.indexOf(b.narr) === 0 || b.narr.indexOf(a.narr) === 0));
  return false;
}

function epfFinanceReadExternalTable_(sheet) {
  if (!sheet || !sheet.getLastRow() || !sheet.getLastColumn()) return {sheet:sheet,headers:[],records:[]};
  const values = sheet.getRange(1,1,sheet.getLastRow(),sheet.getLastColumn()).getValues();
  const headers = values[0].map(function (value) { return String(value == null ? '' : value).trim(); });
  const records = values.slice(1).map(function (row,index) { const record={_rowNumber:index+2}; headers.forEach(function (header,column) { if(header) record[header]=row[column]; }); return record; }).filter(function (record) { return headers.some(function (header) { return header && record[header] !== '' && record[header] != null; }); });
  return {sheet:sheet,headers:headers,records:records};
}

function epfFinanceBankQueueTables_(adminUserId, createArchive) {
  const archive = createArchive ? epfFinanceGetOrCreateBankArchive_(adminUserId) : epfFinanceExistingBankArchive_();
  const archiveTable = archive ? epfFinanceReadExternalTable_(archive.spreadsheet.getSheetByName('Reconciliation Queue')) : null;
  const legacyTable = epfReadTable_(EPF_FINANCE_SHEETS_.BANK_RECONCILIATION, false);
  const records = [], tableById = {};
  (archiveTable && archiveTable.records || []).forEach(function (row) { const id=String(epfReadCell_(row,'Reconciliation ID')||'').trim(); if(id){records.push(row);tableById[id]=archiveTable;} });
  legacyTable.records.forEach(function (row) { const id=String(epfReadCell_(row,'Reconciliation ID')||'').trim(); if(id&&!tableById[id]){records.push(row);tableById[id]=legacyTable;} });
  return {archive:archive,archiveTable:archiveTable,legacyTable:legacyTable,records:records,tableById:tableById};
}

function epfFinanceSetBankReconciliationRecord_(tables, record, updates) {
  const id=String(epfReadCell_(record,'Reconciliation ID')||'').trim(), table=tables.tableById[id];
  if(!table) throw new Error('Bank reconciliation row '+id+' is no longer available in its archive. Refresh the queue.');
  epfSetRecordFields_(table,record,updates);
}

function epfFinanceAppendBankUploadLog_(archive, values) {
  if (!archive) return;
  const table=epfFinanceReadExternalTable_(archive.spreadsheet.getSheetByName('Statement Upload Log'));
  const row=table.headers.map(function(header){const key=Object.keys(values).find(function(candidate){return epfNormalize_(candidate)===epfNormalize_(header);});return key?values[key]:'';});
  table.sheet.appendRow(row);
}

function epfFinanceRefreshBankUploadLog_(archive, batchIds) {
  if(!archive||!batchIds||!batchIds.length)return;
  const queue=epfFinanceReadExternalTable_(archive.spreadsheet.getSheetByName('Reconciliation Queue')),
    log=epfFinanceReadExternalTable_(archive.spreadsheet.getSheetByName('Statement Upload Log'));
  batchIds.forEach(function(batchId){
    const key=String(batchId||'').trim(); if(!key)return;
    const rows=queue.records.filter(function(row){return String(epfReadCell_(row,'Import Batch')||'').trim()===key;});
    if(!rows.length)return;
    const pending=rows.filter(function(row){return epfNormalize_(epfReadCell_(row,'Status'))==='pending';}).length;
    const entry=log.records.find(function(row){return String(epfReadCell_(row,'Import Batch')||'').trim()===key;});
    if(entry)epfSetRecordFields_(log,entry,{'Resolved Rows':rows.length-pending,'Archive Status':pending?(pending===rows.length?'PENDING REVIEW':'PARTIALLY RECONCILED'):'RECONCILED'});
  });
}

function epfFinanceWriteBankArchiveRaw_(spreadsheet, sourceFile, worksheet, rows, batchId) {
  const stamp=Utilities.formatDate(new Date(),'Asia/Kolkata','yyyyMMdd_HHmmss');
  const rawName=('Raw Bank '+stamp+' '+String(batchId||'').slice(-8)).replace(/[\\/?*\[\]:]/g,'-').slice(0,95);
  const sheet=spreadsheet.insertSheet(rawName), width=rows.reduce(function(max,row){return Math.max(max,row.length);},0);
  const values=rows.map(function(row){const copy=row.slice();while(copy.length<width)copy.push('');return copy;});
  if(values.length&&width){sheet.getRange(1,1,values.length,width).setValues(values);sheet.getRange(1,1,1,width).setFontWeight('bold');}
  sheet.setFrozenRows(1);
  return rawName;
}

function epfFinanceGetBankStatementArchiveInfo(token) {
  epfRequireAdmin_(token);
  const archive=epfFinanceExistingBankArchive_();
  return {success:true,archive:archive?{id:archive.id,url:archive.url,name:archive.name}:null,message:archive?'Bank statement archive is ready.':'A separate bank statement archive will be created automatically when the first statement is uploaded.'};
}

function epfFinanceCleanupSheetNames_() { return EPF_TEST_CLEANUP_SHEETS_.slice(); }

function epfFinanceCleanupFirst_(row, names) {
  for (let i = 0; i < names.length; i++) {
    const value = epfReadCell_(row, names[i]);
    if (value !== '' && value != null) return value;
  }
  return '';
}

function epfFinanceCleanupDate_(row) {
  const value = epfFinanceCleanupFirst_(row, ['Transaction Date','Payment Date','Entry Date','Date','Application Date','Submitted Date','Upload Date','Request Date','Sanction Date','Disbursement Date','Imported At','Prepared At']);
  return epfFinanceDate_(value);
}

function epfFinanceCleanupSummary_(row) {
  const parts = [];
  ['Particulars','Description','Narration','Remarks','Loan Purpose','Payment Category','Transaction Type','Document Type','Voucher Type','Account Name'].forEach(function (name) {
    const value = String(epfReadCell_(row, name) || '').trim();
    if (value && parts.indexOf(value) < 0) parts.push(value);
  });
  return parts.slice(0, 3).join(' · ');
}

function epfFinanceCleanupPreview(token, filters) {
  epfRequireAdmin_(token);
  const d = filters || {}, wantedSheet = String(d.sheetName || '').trim(), memberId = String(d.memberId || '').trim().toLowerCase(), query = String(d.query || '').trim().toLowerCase();
  const from = epfFinanceDate_(d.fromDate), to = epfFinanceDate_(d.toDate), limit = Math.min(1000, Math.max(1, Number(d.limit) || 500));
  if (wantedSheet && EPF_TEST_CLEANUP_SHEETS_.indexOf(wantedSheet) < 0) throw new Error('That worksheet is protected from cleanup. Members and Nominees are never included.');
  const rows = [];
  EPF_TEST_CLEANUP_SHEETS_.forEach(function (sheetName) {
    if (wantedSheet && sheetName !== wantedSheet) return;
    const table = epfReadTable_(sheetName, false);
    if (!table.sheet) return;
    table.records.forEach(function (row) {
      const rowMember = String(epfFinanceCleanupFirst_(row, ['Member ID','Applicant Member ID','Borrower Member ID','Referral Member ID']) || '').trim();
      const recordId = String(epfFinanceCleanupFirst_(row, ['Transaction ID','Intimation ID','Allocation ID','Application ID','Loan Account ID','Receipt Number','Payment ID','Journal Entry ID','Request ID','Document ID','Import Batch','Setting ID']) || '').trim();
      const date = epfFinanceCleanupDate_(row), searchText = [sheetName, recordId, rowMember, epfFinanceCleanupSummary_(row), epfFinanceCleanupFirst_(row, ['Status','Verification Status','Application Status','Accounting Status','Posting Status'])].join(' ').toLowerCase();
      if (memberId && rowMember.toLowerCase().indexOf(memberId) < 0) return;
      if (query && searchText.indexOf(query) < 0) return;
      if (from && (!date || date < from)) return;
      if (to && (!date || date > to)) return;
      rows.push({ key:sheetName + '|' + row._rowNumber, sheetName:sheetName, rowNumber:row._rowNumber, recordId:recordId || '(no ID)', memberId:rowMember, date:date ? Utilities.formatDate(date, 'Asia/Kolkata', 'dd/MM/yyyy') : '', status:String(epfFinanceCleanupFirst_(row, ['Status','Verification Status','Application Status','Accounting Status','Posting Status']) || '').trim(), summary:epfFinanceCleanupSummary_(row) });
    });
  });
  rows.sort(function (a, b) { return a.sheetName.localeCompare(b.sheetName) || a.rowNumber - b.rowNumber; });
  return { success:true, rows:rows.slice(0, limit), total:rows.length, limit:limit, sheets:epfFinanceCleanupSheetNames_(), protectedSheets:[EPF_PORTAL_SHEETS.MEMBERS, EPF_PORTAL_SHEETS.NOMINEES, EPF_PORTAL_SHEETS.USERS, EPF_PORTAL_SHEETS.SETTINGS] };
}

function epfFinanceCleanupLog_(deleted, adminUserId, reason) {
  const ss = epfGetSpreadsheet_();
  let sheet = ss.getSheetByName('Test Data Cleanup Log');
  const headers = ['Cleanup ID','Deleted At','Deleted By','Worksheet','Original Row Number','Record ID','Member ID','Reason'];
  if (!sheet) { sheet = ss.insertSheet('Test Data Cleanup Log'); sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold'); }
  deleted.forEach(function (item) { sheet.appendRow([epfNewId_('CLEAN'), new Date(), adminUserId, item.sheetName, item.rowNumber, item.recordId, item.memberId, reason]); });
}

function epfFinanceDeleteTestData(token, input) {
  const admin = epfRequireAdmin_(token), data = input || {}, keys = Array.isArray(data.keys) ? data.keys : [], reason = String(data.reason || '').trim();
  if (!keys.length) throw new Error('Select at least one test record.');
  if (String(data.confirmation || '') !== 'DELETE SELECTED TEST RECORDS') throw new Error('Type DELETE SELECTED TEST RECORDS to confirm this cleanup.');
  if (reason.length < 10) throw new Error('Enter a short reason of at least 10 characters.');
  const unique = {}, targets = [];
  keys.slice(0, 200).forEach(function (key) {
    const text = String(key || ''), split = text.lastIndexOf('|'), sheetName = split > 0 ? text.slice(0, split) : '', rowNumber = split > 0 ? Number(text.slice(split + 1)) : 0;
    if (EPF_TEST_CLEANUP_SHEETS_.indexOf(sheetName) < 0 || !Number.isInteger(rowNumber) || rowNumber < 2) throw new Error('A selected record is invalid or belongs to a protected worksheet.');
    const identity = sheetName + '|' + rowNumber; if (unique[identity]) return; unique[identity] = true;
    const table = epfReadTable_(sheetName, true), row = table.records.find(function (item) { return item._rowNumber === rowNumber; });
    if (!row) throw new Error('A selected row no longer exists in ' + sheetName + '. Refresh the preview.');
    targets.push({ sheetName:sheetName, rowNumber:rowNumber, recordId:String(epfFinanceCleanupFirst_(row, ['Transaction ID','Intimation ID','Allocation ID','Application ID','Loan Account ID','Receipt Number','Payment ID','Journal Entry ID','Request ID','Document ID','Import Batch']) || ''), memberId:String(epfFinanceCleanupFirst_(row, ['Member ID','Applicant Member ID','Borrower Member ID','Referral Member ID']) || '') });
  });
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    epfFinanceCleanupLog_(targets, admin.userId, reason);
    const grouped = {};
    targets.forEach(function (item) { (grouped[item.sheetName] || (grouped[item.sheetName] = [])).push(item.rowNumber); });
    Object.keys(grouped).forEach(function (sheetName) {
      const sheet = epfFindSheet_(sheetName); grouped[sheetName].sort(function (a, b) { return b - a; }).forEach(function (rowNumber) { sheet.deleteRow(rowNumber); });
    });
  } finally { lock.releaseLock(); }
  return { success:true, message:'Deleted ' + targets.length + ' selected test record(s). Members and Nominees were not touched.', deleted:targets.length };
}

function epfFinanceDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const s = String(value == null ? '' : value).trim();
  if (!s) return null;
  // Excel stores date cells as serial numbers when the worksheet has no display format.
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 100000) return new Date(1899, 11, 30 + Math.floor(serial));
  }
  let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/*
 * Small, read-only member ledger service used by the administrator finance
 * screen.  It deliberately reads the normalized Tally import tabs and the
 * reviewed Ledger Map; it never writes to Members, Nominees, or finance tabs.
 * Keeping this separate also lets the administrator inspect a member when a
 * large statements response cannot be rendered by the HTML service.
 */
function epfFinanceMemberLedgerType_(group, ledger) {
  const text = String(group || '') + ' ' + String(ledger || '');
  if (/share/i.test(text)) return 'SHARE';
  if (/loan|advance/i.test(text)) return 'LOAN';
  if (/fixed\s*deposit|\bdeposit\b|fd\b/i.test(text)) return 'FD';
  return 'OTHER';
}

function epfFinanceMoney_(value) {
  const number = Number(value);
  return isFinite(number) ? number : 0;
}

function epfFinanceMemberLabel_(record) {
  return String(epfReadCell_(record, 'Full Name') || epfReadCell_(record, 'Member Name') || epfReadCell_(record, 'Name') || '').trim();
}

function epfFinanceGetMemberLedgerMembers(token) {
  epfRequireAdmin_(token);
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const seen = {};
  const rows = members.map(function (record) {
    const id = String(epfReadCell_(record, 'Member ID') || '').trim();
    if (!id || seen[epfNormalize_(id)]) return null;
    seen[epfNormalize_(id)] = true;
    // closed: shown to administrators as "(closed)" in member pickers.
    return { id:id, name:epfFinanceMemberLabel_(record), closed:typeof epfIsClosedMember_ === 'function' && epfIsClosedMember_(record) };
  }).filter(Boolean);
  rows.sort(function (a, b) { return String(a.name || a.id).localeCompare(String(b.name || b.id)); });
  return { success:true, members:rows };
}

function epfFinanceGetMemberLedgerView(token, memberId, fromDateValue, toDateValue) {
  epfRequireAdmin_(token);
  epfFinanceEnsure_();
  const requestedId = String(memberId || '').trim();
  if (!requestedId) throw new Error('Choose a Member ID.');
  const member = epfGetMemberRecord_(requestedId);
  if (!member) throw new Error('No Members row was found for ' + requestedId + '.');
  const fromDate = epfFinanceDate_(fromDateValue) || new Date(2026, 3, 1);
  const toDate = epfFinanceDate_(toDateValue) || new Date(2026, 8, 30);
  if (fromDate > toDate) throw new Error('The From date cannot be after the To date.');

  const mapRows = epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS, true).records;
  const groupRows = epfReadTable_(EPF_FINANCE_SHEETS_.GROUPS, true).records;
  const groupDefaults = {};
  groupRows.forEach(function (row) {
    const group = String(epfReadCell_(row, 'Tally Group Name') || '').trim();
    if (group) groupDefaults[epfNormalize_(group)] = row;
  });
  const accounts = {}, accountOrder = [];
  function addAccount(name, mapRow, groupName) {
    name = String(name || '').trim();
    if (!name) return null;
    const key = epfNormalize_(name);
    if (accounts[key]) return accounts[key];
    const mapped = mapRow || {};
    const group = String(epfReadCell_(mapped, 'Tally Group Name') || groupName || '').trim();
    const account = {
      key:key, ledgerName:name, group:group,
      accountType:epfFinanceMemberLedgerType_(group, name),
      nature:String(epfReadCell_(mapped, 'Account Nature') || '').trim(),
      section:String(epfReadCell_(mapped, 'Balance Sheet / P&L Section') || '').trim(),
      normalBalance:String(epfReadCell_(mapped, 'Normal Balance') || '').trim(),
      openingBalance:0, openingDate:null, debit:0, credit:0, rows:[]
    };
    const defaults = groupDefaults[epfNormalize_(group)];
    if (defaults) {
      account.nature = account.nature || String(epfReadCell_(defaults, 'Account Nature') || '').trim();
      account.section = account.section || String(epfReadCell_(defaults, 'Balance Sheet / P&L Section') || '').trim();
      account.normalBalance = account.normalBalance || String(epfReadCell_(defaults, 'Normal Balance') || '').trim();
    }
    accounts[key] = account; accountOrder.push(account); return account;
  }

  const openingRows = epfReadTable_(EPF_FINANCE_SHEETS_.OPENING, true).records;
  const voucherRows = epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS, true).records;
  const importedLedgerNames = [];
  openingRows.concat(voucherRows).forEach(function (row) {
    const name = String(epfReadCell_(row, 'Ledger Name') || '').trim();
    if (name && importedLedgerNames.map(epfNormalize_).indexOf(epfNormalize_(name)) < 0) importedLedgerNames.push(name);
  });
  // Include Member ID mappings that were entered in the separate linked Tally
  // spreadsheet, even before the administrator copies them into the normalized
  // Finance Ledger Map tab.
  const resolvedMapRows = epfFinanceResolveMemberLedgerMappings_(mapRows, importedLedgerNames);
  resolvedMapRows.forEach(function (row) {
    if (epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), requestedId)) addAccount(epfReadCell_(row, 'Ledger Name'), row);
  });
  // A mapped ledger is preferred. If the imported row carries a Member ID,
  // include that ledger too, so a newly mapped Share/Loan/FD account is visible
  // immediately without a second import.
  openingRows.forEach(function (row) {
    if (epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), requestedId)) {
      const name = epfReadCell_(row, 'Ledger Name');
      const mapped = resolvedMapRows.find(function (m) { return epfNormalize_(epfReadCell_(m, 'Ledger Name')) === epfNormalize_(name); });
      addAccount(name, mapped, epfReadCell_(row, 'Tally Group Name'));
    }
  });
  voucherRows.forEach(function (row) {
    if (epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), requestedId)) {
      const name = epfReadCell_(row, 'Ledger Name');
      const mapped = resolvedMapRows.find(function (m) { return epfNormalize_(epfReadCell_(m, 'Ledger Name')) === epfNormalize_(name); });
      addAccount(name, mapped, epfReadCell_(row, 'Tally Group Name'));
    }
  });
  if (!accountOrder.length) throw new Error('No mapped Tally ledger was found for this Member ID. Complete the Member ID mapping first.');

  const latestOpening = {};
  openingRows.forEach(function (row) {
    const name = String(epfReadCell_(row, 'Ledger Name') || '').trim(), account = accounts[epfNormalize_(name)];
    if (!account) return;
    const date = epfFinanceDate_(epfReadCell_(row, 'Opening Date'));
    if (!date || date > fromDate) return;
    const key = account.key, old = latestOpening[key];
    if (!old || date > old.date) latestOpening[key] = { row:row, date:date };
  });
  Object.keys(latestOpening).forEach(function (key) {
    const item = latestOpening[key], row = item.row, account = accounts[key];
    account.openingDate = item.date;
    account.openingBalance = epfFinanceMoney_(epfReadCell_(row, 'Opening Dr')) - epfFinanceMoney_(epfReadCell_(row, 'Opening Cr'));
  });

  voucherRows.forEach(function (row) {
    const name = String(epfReadCell_(row, 'Ledger Name') || '').trim(), account = accounts[epfNormalize_(name)];
    if (!account) return;
    const date = epfFinanceDate_(epfReadCell_(row, 'Date'));
    if (!date || date < fromDate || date > toDate) return;
    const amount = epfFinanceMoney_(epfReadCell_(row, 'Amount'));
    const side = String(epfReadCell_(row, 'DrCr') || '').trim().toUpperCase();
    const debit = side === 'DR' ? amount : 0, credit = side === 'CR' ? amount : 0;
    account.debit += debit; account.credit += credit;
    account.rows.push({
      date:date, voucherType:String(epfReadCell_(row, 'Voucher Type') || '').trim(),
      voucherNumber:String(epfReadCell_(row, 'Voucher Number') || '').trim(),
      ledgerName:name, group:account.group, accountType:account.accountType,
      debit:debit, credit:credit, reference:String(epfReadCell_(row, 'Reference') || '').trim(),
      narration:String(epfReadCell_(row, 'Narration') || '').trim()
    });
  });
  const transactions = [];
  accountOrder.forEach(function (account) {
    account.rows.sort(function (a, b) { return a.date - b.date || String(a.voucherNumber).localeCompare(String(b.voucherNumber)); });
    let running = account.openingBalance;
    account.rows.forEach(function (row) { running += row.debit - row.credit; row.runningBalance = running; transactions.push(row); });
  });
  transactions.sort(function (a, b) { return a.date - b.date || String(a.voucherNumber).localeCompare(String(b.voucherNumber)); });
  const formatDate = function (date) { return Utilities.formatDate(date, 'Asia/Kolkata', 'dd/MM/yyyy'); };
  const accountSummary = accountOrder.map(function (account) {
    return { ledgerName:account.ledgerName, group:account.group, accountType:account.accountType,
      nature:account.nature, section:account.section, normalBalance:account.normalBalance,
      openingBalance:account.openingBalance, openingDate:account.openingDate ? formatDate(account.openingDate) : '',
      debit:account.debit, credit:account.credit,
      closingBalance:account.openingBalance + account.debit - account.credit, transactionCount:account.rows.length };
  });
  const serializedTransactions = transactions.map(function (row) {
    return { date:formatDate(row.date), voucherType:row.voucherType, voucherNumber:row.voucherNumber,
      ledgerName:row.ledgerName, group:row.group, accountType:row.accountType, debit:row.debit,
      credit:row.credit, runningBalance:row.runningBalance, reference:row.reference, narration:row.narration };
  });
  return { success:true, member:{ id:String(epfReadCell_(member, 'Member ID') || requestedId), name:epfFinanceMemberLabel_(member) },
    fromDate:formatDate(fromDate), toDate:formatDate(toDate), accounts:accountSummary, rows:serializedTransactions,
    message:serializedTransactions.length ? 'Read-only Tally history loaded. No spreadsheet values were changed.' : 'Mapped accounts were found, but no voucher rows fall in the selected date range.' };
}

function epfFinanceHeader_(headers, aliases) {
  const normalized = headers.map(function (h) { return epfNormalize_(h); });
  for (let i = 0; i < aliases.length; i++) {
    const index = normalized.indexOf(epfNormalize_(aliases[i]));
    if (index >= 0) return index;
  }
  return -1;
}

function epfFinanceColumnLabel_(zeroBasedIndex) {
  let n = Number(zeroBasedIndex) + 1, label = '';
  while (n > 0) { const rem = (n - 1) % 26; label = String.fromCharCode(65 + rem) + label; n = Math.floor((n - 1) / 26); }
  return label;
}

function epfFinanceSourceLocation_(fileName, worksheet, rowNumber, columnIndex, heading) {
  const source = String(fileName || 'Uploaded file').trim();
  const sheet = String(worksheet || (/\.csv$/i.test(source) ? 'CSV' : 'Worksheet')).trim();
  const row = Math.max(1, Number(rowNumber) || 1);
  const cell = epfFinanceColumnLabel_(Math.max(0, Number(columnIndex) || 0)) + row;
  return 'Source: ' + source + ' | Worksheet: "' + sheet + '" | Cell: ' + cell + (heading ? ' (' + String(heading).trim() + ')' : '');
}

function epfFinanceHeaderErrorLocation_(fileName, worksheet) {
  return 'Source: ' + String(fileName || 'Uploaded file').trim() + ' | Worksheet: "' + String(worksheet || 'CSV') + '" | Cell: A1 (heading row)';
}

function epfFinanceImportTallyCsv(token, kind, csvText, options) {
  epfRequireAdmin_(token); epfFinanceEnsure_();
  const mode = String(kind || '').toLowerCase(), input = String(csvText || '');
  if (input.length > 4500000) throw new Error('CSV is too large for this upload. Export the required date range or split it into smaller CSV files.');
  let parsed;
  try { parsed = Utilities.parseCsv(input); }
  catch (parseError) {
    const source = String(options && options.sourceFile || 'CSV upload').trim();
    throw new Error('CSV syntax could not be parsed. Source: ' + source + ' | Worksheet: "CSV" | Cell reference unavailable because parsing stopped before cell boundaries were available. Check quoted fields and embedded commas/newlines. Parser message: ' + String(parseError && parseError.message || parseError));
  }
  if (parsed.length < 2) throw new Error('The CSV must contain a header row and at least one data row. ' + epfFinanceHeaderErrorLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV'));
  if (parsed.length > 30001) throw new Error('Upload up to 30,000 data rows per file. Split larger exports by date range.');
  const headers = parsed[0].map(function (h) { return String(h || '').trim(); }), rows = parsed.slice(1);
  const batch = epfNewId_('TALLY');
  let saved = 0, skipped = 0, groupsSeen = {}, issues = [];
  if (mode === 'opening') {
    const ix = { ledger:epfFinanceHeader_(headers,['Ledger Name','Name']), group:epfFinanceHeader_(headers,['Group Name','Tally Group Name']), dr:epfFinanceHeader_(headers,['Opening Dr','Opening Debit']), cr:epfFinanceHeader_(headers,['Opening Cr','Opening Credit']), balance:epfFinanceHeader_(headers,['Opening Balance']) };
    if (ix.ledger < 0 || (ix.dr < 0 && ix.cr < 0 && ix.balance < 0)) throw new Error('Opening CSV needs Ledger Name/Name and Opening Dr/Opening Cr or Opening Balance columns. ' + epfFinanceHeaderErrorLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV'));
    const date = epfFinanceDate_(options && options.openingDate) || new Date(2020,3,1), prior = epfReadTable_(EPF_FINANCE_SHEETS_.OPENING,true).records;
    const additions = [], seen = {}, priorKeys = {};
    prior.forEach(function(old){const key=epfNormalize_(epfReadCell_(old,'Ledger Name'))+'|'+Utilities.formatDate(epfFinanceDate_(epfReadCell_(old,'Opening Date'))||date,'Asia/Kolkata','yyyy-MM-dd');priorKeys[key]=true;});
    rows.forEach(function (r, rowIndex) {
      const name = String(r[ix.ledger] || '').trim(); if (!name) { skipped++; issues.push({location:epfFinanceSourceLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV', rowIndex + 2, ix.ledger, headers[ix.ledger]),message:'Ledger name is blank.'}); return; }
      let dr = ix.dr >= 0 ? Number(String(r[ix.dr] || '0').replace(/,/g,'')) || 0 : 0;
      let cr = ix.cr >= 0 ? Number(String(r[ix.cr] || '0').replace(/,/g,'')) || 0 : 0;
      if (ix.balance >= 0 && ix.dr < 0 && ix.cr < 0) { const val = String(r[ix.balance] || '').replace(/,/g,'').trim(), n = Number(val.replace(/[A-Za-z ]/g,'')) || 0; if (/cr/i.test(val) || n < 0) cr = Math.abs(n); else dr = Math.abs(n); }
      if (dr < 0 || cr < 0 || (dr && cr)) { const badCol = ix.balance >= 0 && ix.dr < 0 && ix.cr < 0 ? ix.balance : (ix.dr >= 0 ? ix.dr : ix.cr); throw new Error('Opening balance must have only one non-negative Dr or Cr value. Check ledger: ' + name + '. ' + epfFinanceSourceLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV', rowIndex + 2, badCol, headers[badCol])); }
      const group = ix.group >= 0 ? String(r[ix.group] || '').trim() : '';
      const key = epfNormalize_(name) + '|' + Utilities.formatDate(date, 'Asia/Kolkata', 'yyyy-MM-dd');
      if (seen[key] || priorKeys[key]) { skipped++; return; }
      seen[key] = true;
      additions.push([name,group,dr,cr,date,batch,new Date()]); if (group) groupsSeen[group] = true;
    });
    if (additions.length) { const t=epfReadTable_(EPF_FINANCE_SHEETS_.OPENING,true); t.sheet.getRange(t.sheet.getLastRow()+1,1,additions.length,additions[0].length).setValues(additions); saved=additions.length; }
  } else if (mode === 'vouchers') {
    const ix = { type:epfFinanceHeader_(headers,['Voucher Type']), date:epfFinanceHeader_(headers,['Date','Voucher Date']), no:epfFinanceHeader_(headers,['Invoice Number','Voucher Number','Voucher No']), ledger:epfFinanceHeader_(headers,['Ledger Name','Name']), amount:epfFinanceHeader_(headers,['Ledger Amt','Amount','Ledger Amount']), side:epfFinanceHeader_(headers,['DrCr','Dr/Cr','Debit/Credit']), ref:epfFinanceHeader_(headers,['Reference']), note:epfFinanceHeader_(headers,['Narration']), key:epfFinanceHeader_(headers,['Voucher Key','Voucher GUID']), memberId:epfFinanceHeader_(headers,['Member ID','Member Number','Member No']), bankLedger:epfFinanceHeader_(headers,['Bank Ledger Name','Bank Account Ledger']), entryClass:epfFinanceHeader_(headers,['Receipt / Payment','Receipt Payment','Entry Class','Transaction Class']), category:epfFinanceHeader_(headers,['Receipt / Payment Category','Payment Category','Account Category']) };
    if (ix.type<0 || ix.date<0 || ix.ledger<0 || ix.amount<0 || ix.side<0) throw new Error('Voucher CSV needs Voucher Type, Date, Ledger Name, Ledger Amt/Amount and DrCr columns. ' + epfFinanceHeaderErrorLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV'));
    const prior=epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS,true).records, cutoff=epfFinanceDate_(options && options.throughDate), additions=[], priorKeys={}, seenKeys={};
    prior.forEach(function(old){priorKeys[String(epfReadCell_(old,'Voucher Key'))]=true;});
    rows.forEach(function(r,index){
      const name=String(r[ix.ledger]||'').trim(), date=epfFinanceDate_(r[ix.date]), amount=Math.abs(Number(String(r[ix.amount]||'0').replace(/,/g,''))||0), side=String(r[ix.side]||'').trim().toUpperCase();
      if(!name||!date||!amount){skipped++;const col=!name?ix.ledger:(!date?ix.date:ix.amount);issues.push({location:epfFinanceSourceLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV', index + 2, col, headers[col]),message:!name?'Ledger name is blank.':(!date?'Voucher date is blank or invalid.':'Amount is blank, zero, or invalid.')});return;} if(cutoff&&date>cutoff){skipped++;return;}
      const type=String(r[ix.type]||'').trim(), no=ix.no>=0?String(r[ix.no]||'').trim():'', ref=ix.ref>=0?String(r[ix.ref]||'').trim():'', note=ix.note>=0?String(r[ix.note]||'').trim():'';
      const drcr=/^(DR|DEBIT|D)$/.test(side)?'Dr':(/^(CR|CREDIT|C)$/.test(side)?'Cr':''); if(!drcr)throw new Error('DrCr must be Dr or Cr. ' + epfFinanceSourceLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV', index + 2, ix.side, headers[ix.side]));
      const sourceKey=ix.key>=0?String(r[ix.key]||'').trim():'';
      const voucherKey=[sourceKey||no||ref||note||String(index+2),Utilities.formatDate(date,'Asia/Kolkata','yyyy-MM-dd'),epfNormalize_(type),epfNormalize_(name),amount,drcr].join('|');
      if(priorKeys[voucherKey]||seenKeys[voucherKey]){skipped++;return;}seenKeys[voucherKey]=true;
      const memberId=ix.memberId>=0?String(r[ix.memberId]||'').trim():'';
      const bankLedger=ix.bankLedger>=0?String(r[ix.bankLedger]||'').trim():'';
      const entryClass=ix.entryClass>=0?String(r[ix.entryClass]||'').trim():'';
      const category=ix.category>=0?String(r[ix.category]||'').trim():'';
      if(entryClass && !/^(receipt|payment)$/i.test(entryClass)) throw new Error('Receipt / Payment must be Receipt or Payment. ' + epfFinanceSourceLocation_(options && options.sourceFile, options && options.sourceWorksheet || 'CSV', index + 2, ix.entryClass, headers[ix.entryClass]));
      additions.push([type,date,no,name,amount,drcr,ref,note,voucherKey,batch,new Date(),memberId,bankLedger,entryClass,category]);
    });
    if(additions.length){const t=epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS,true);t.sheet.getRange(t.sheet.getLastRow()+1,1,additions.length,additions[0].length).setValues(additions);saved=additions.length;}
  } else throw new Error('Choose Opening balances or Voucher transactions.');
  const issueText = issues.length ? ' Errors to correct: ' + issues.slice(0,20).map(function (issue) { return issue.location + ' — ' + issue.message; }).join(' | ') : '';
  return {success:true,message:saved+' Tally '+(mode==='opening'?'opening balance':'voucher line')+' row(s) imported; '+skipped+' blank, duplicate or out-of-range row(s) skipped. Source file was not changed.'+issueText,issues:issues.slice(0,100),saved:saved,skipped:skipped,batch:batch};
}

/*
 * Excel bridge. The uploaded workbook is kept as a raw, auditable copy in a
 * separate Google spreadsheet. The same rows are then sent through the
 * existing normalized importer so the portal's reports and ledger mapping
 * continue to use one reviewed source of truth.
 */
function epfFinanceLinkedSpreadsheetInfo_() {
  try {
    const setting = epfSettingRecord_(['TALLY_FINANCE_SPREADSHEET_ID']);
    const id = String(setting && setting.value || '').trim();
    if (!id) return null;
    const ss = epfOpenById_(id);
    return { id:id, url:ss.getUrl(), name:ss.getName() };
  } catch (error) {
    return null;
  }
}

function epfFinanceGetOrCreateLinkedSpreadsheet_(adminUserId) {
  const existing = epfFinanceLinkedSpreadsheetInfo_();
  if (existing) return epfOpenById_(existing.id);
  const ss = epfCreateSpreadsheet_('EPF Society Tally Finance - Linked Data');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, [
    'Setting ID','Setting Name','Setting Value','Description','Effective From','Effective To','Status','Last Updated By','Last Updated Date'
  ]);
  const updates = [
    { key:'TALLY_FINANCE_SPREADSHEET_ID', value:ss.getId(), description:'Separate Google spreadsheet used for raw Excel/Tally finance uploads.' },
    { key:'TALLY_FINANCE_SPREADSHEET_URL', value:ss.getUrl(), description:'Link to the separate raw Excel/Tally finance spreadsheet.' }
  ];
  updates.forEach(function (item) {
    const row = table.records.find(function (record) { return epfNormalize_(epfReadCell_(record, 'Setting Name')) === epfNormalize_(item.key); });
    const fields = { 'Setting Value':item.value, 'Description':item.description, 'Status':'ACTIVE', 'Last Updated By':adminUserId || '', 'Last Updated Date':new Date() };
    if (row) epfSetRecordFields_(table, row, fields);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({ 'Setting ID':epfNewId_('SET'), 'Setting Name':item.key, 'Effective From':new Date() }, fields));
  });
  return ss;
}

function epfFinanceCsvEscape_(value) {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function epfFinanceWriteRawBridge_(ss, kind, sourceFile, worksheet, rows, bridgeBatch, normalized) {
  const label = kind === 'opening' ? 'Opening' : (kind === 'bank' ? 'Bank' : (kind === 'snapshot' ? 'Member Snapshot' : 'Vouchers'));
  const stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyyMMdd_HHmmss');
  const rawName = ('Raw ' + label + ' ' + stamp + ' ' + String(bridgeBatch || '').slice(-8)).replace(/[\\/?*\[\]:]/g, '-').slice(0, 95);
  const sheet = ss.insertSheet(rawName);
  const width = rows.reduce(function (max, row) { return Math.max(max, row.length); }, 0);
  const values = rows.map(function (row) {
    const padded = row.slice(); while (padded.length < width) padded.push(''); return padded;
  });
  sheet.getRange(1, 1, values.length, width).setValues(values);
  sheet.setFrozenRows(1);
  if (width) sheet.getRange(1, 1, 1, width).setFontWeight('bold');
  let log = ss.getSheetByName('Import Log');
  if (!log) { log = ss.insertSheet('Import Log'); log.getRange(1,1,1,9).setValues([['Import Batch','Source File','Worksheet','Import Type','Imported At','Rows','Master Saved Rows','Master Skipped Rows','Normalization Note']]).setFontWeight('bold'); }
  log.appendRow([bridgeBatch, sourceFile, worksheet, kind, new Date(), Math.max(0, rows.length - 1), normalized && normalized.saved || 0, normalized && normalized.skipped || 0, normalized && normalized.normalizationError || '']);
  return rawName;
}

/*
 * Read the three file formats that the portal accepts for spreadsheet bridges.
 * CSV is parsed in memory.  XLSX uses the small XML reader in PortalIntegration.
 * Legacy binary XLS is converted briefly to a Google Sheet through the already
 * enabled Drive advanced service, read, and immediately trashed.  No uploaded
 * source file is retained by this conversion step.
 */
function epfFinanceReadUploadedTable_(token, encoded, fileName, sheetName, requestedMaxRows) {
  epfRequireAdmin_(token);
  const name = String(fileName || '').trim(), lower = name.toLowerCase();
  if (typeof encoded !== 'string' || encoded.length > 12000000) throw Error('Choose a .xls, .xlsx, or .csv export under 9 MB.');
  const maxRows = Number(requestedMaxRows) > 0 ? Math.min(30000, Number(requestedMaxRows)) : 2500;
  if (lower.endsWith('.csv')) {
    if (sheetName && String(sheetName) !== 'CSV') throw Error('CSV files have one worksheet named CSV.');
    const text = Utilities.newBlob(Utilities.base64Decode(encoded), 'text/csv', name).getDataAsString();
    if (text.length > 4500000) throw Error('CSV is too large for this upload. Export the required range or split it into smaller files.');
    let rows;
    try { rows = Utilities.parseCsv(text); }
    catch (parseError) { throw new Error('CSV syntax could not be parsed. Source: ' + name + ' | Worksheet: "CSV" | Cell reference unavailable because parsing stopped before cell boundaries were available. Check quoted fields and embedded commas/newlines. Parser message: ' + String(parseError && parseError.message || parseError)); }
    if (!rows.length) throw Error('The CSV is empty.');
    if (!sheetName) return { names:['CSV'] };
    if (rows.length < 2) throw Error('The CSV needs a heading row and at least one data row. ' + epfFinanceHeaderErrorLocation_(name, 'CSV'));
    if (rows.length > maxRows + 1) throw Error('Split this export into smaller files. Maximum rows for this import: ' + maxRows + '.');
    return { rows:rows };
  }
  if (lower.endsWith('.xlsx')) {
    try { return epfReadTallyWorkbook(token, encoded, String(sheetName || ''), requestedMaxRows); }
    catch (error) { const message=String(error && error.message || error); if (message.indexOf('Source:') >= 0) throw error; throw new Error(message + ' ' + epfFinanceHeaderErrorLocation_(name, sheetName || 'worksheet not selected') + ' | Cell reference is unavailable if the XLSX package could not be decoded.'); }
  }
  if (!lower.endsWith('.xls')) throw Error('Choose a .xls, .xlsx, or .csv file.');
  if (!sheetName) {
    let tempId = '';
    try {
      const blob = Utilities.newBlob(Utilities.base64Decode(encoded), 'application/vnd.ms-excel', name);
      const temp = epfDriveFilesCreate_({name:'TEMP_XLS_' + epfNewId_('BRIDGE'), mimeType:'application/vnd.google-apps.spreadsheet'}, blob, {fields:'id'});
      tempId = temp.id;
      return { names:epfOpenById_(tempId).getSheets().map(function (sheet) { return sheet.getName(); }) };
    } catch (error) {
      throw Error('The .xls file could not be converted. Enable the Apps Script Drive advanced service, or save the file as .xlsx/.csv and retry. ' + epfFinanceHeaderErrorLocation_(name, sheetName || 'worksheet list'));
    } finally {
      if (tempId) try { DriveApp.getFileById(tempId).setTrashed(true); } catch (ignore) {}
    }
  }
  let tempId = '';
  try {
    const blob = Utilities.newBlob(Utilities.base64Decode(encoded), 'application/vnd.ms-excel', name);
    const temp = epfDriveFilesCreate_({name:'TEMP_XLS_' + epfNewId_('BRIDGE'), mimeType:'application/vnd.google-apps.spreadsheet'}, blob, {fields:'id'});
    tempId = temp.id;
    const ss = epfOpenById_(tempId), sheet = ss.getSheetByName(String(sheetName));
    if (!sheet) throw Error('Choose an available worksheet. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
    const rows = sheet.getDataRange().getDisplayValues();
    if (rows.length < 2) throw Error('The worksheet needs a heading row and at least one data row. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
    if (rows.length > maxRows + 1) throw Error('Split this export into smaller worksheets. Maximum rows for this import: ' + maxRows + '.');
    return { rows:rows };
  } catch (error) {
    if (String(error && error.message || '').indexOf('Choose an available worksheet') >= 0 || String(error && error.message || '').indexOf('The worksheet needs') >= 0 || String(error && error.message || '').indexOf('Split this export') >= 0) throw error;
    throw Error('The .xls file could not be converted. Enable the Apps Script Drive advanced service, or save the file as .xlsx/.csv and retry. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
  } finally {
    if (tempId) try { DriveApp.getFileById(tempId).setTrashed(true); } catch (ignore) {}
  }
}

function epfFinanceListTallyExcelSheets(token, encoded, fileName) {
  epfRequireAdmin_(token);
  return { success:true, names:epfFinanceReadUploadedTable_(token, encoded, fileName || 'Tally export.xlsx', '', 30000).names };
}

// Used by the administrator's member-register importer as well as the finance
// bridge, so every spreadsheet upload follows the same .xls/.xlsx/.csv rules.
function epfReadUploadedSpreadsheet(token, encoded, fileName, sheetName) {
  return epfFinanceReadUploadedTable_(token, encoded, fileName, sheetName, 30000);
}

function epfFinanceImportTallyExcelBridge(token, encoded, fileName, sheetName, kind, options) {
  const admin = epfRequireAdmin_(token);
  const mode = String(kind || '').toLowerCase();
  if (mode !== 'opening' && mode !== 'vouchers') throw new Error('Choose Opening balances or Voucher transactions.');
  const name = String(fileName || 'Tally export.xlsx').trim();
  if (!/\.(xls|xlsx|csv)$/i.test(name)) throw new Error('Choose a .xls, .xlsx, or .csv file.');
  const parsed = epfFinanceReadUploadedTable_(token, encoded, name, String(sheetName || ''), 30000);
  const rows = parsed.rows || [];
  if (rows.length < 2) throw new Error('The selected worksheet needs a heading row and at least one data row. ' + epfFinanceHeaderErrorLocation_(name, sheetName || 'worksheet not selected'));
  const bridgeBatch = epfNewId_('SPREADSHEET');
  const linked = epfFinanceGetOrCreateLinkedSpreadsheet_(admin.userId);
  let normalized = null;
  try {
    const csv = rows.map(function (row) { return row.map(epfFinanceCsvEscape_).join(','); }).join('\r\n');
    normalized = epfFinanceImportTallyCsv(token, mode, csv, Object.assign({}, options || {}, {sourceFile:name,sourceWorksheet:String(sheetName || '')}));
  } catch (normalizationError) {
    normalized = { success:false, saved:0, skipped:0, normalizationError:String(normalizationError && normalizationError.message || normalizationError) };
  }
  const rawSheetName = epfFinanceWriteRawBridge_(linked, mode, name, String(sheetName || ''), rows, bridgeBatch, normalized);
  const info = { id:linked.getId(), url:linked.getUrl(), name:linked.getName() };
  const normalizedText = normalized && normalized.success ? normalized.message : 'Raw worksheet saved; normalized import needs review: ' + (normalized && normalized.normalizationError || 'check the worksheet headings.');
  return { success:true, message:'Spreadsheet worksheet saved to the linked spreadsheet. ' + normalizedText, linkedSpreadsheetId:info.id, linkedSpreadsheetUrl:info.url, linkedSpreadsheetName:info.name, rawSheetName:rawSheetName, sourceFile:name, worksheet:String(sheetName || ''), saved:normalized && normalized.saved || 0, skipped:normalized && normalized.skipped || 0, batch:bridgeBatch, normalized:!!(normalized && normalized.success), normalizationError:normalized && normalized.normalizationError || '' };
}

/* Guided Tally review: stage rows first, show the projected ledger balance,
 * then accept only the selected rows into the normalized finance registers. */
function epfFinanceReviewNumber_(value) { return Number(String(value == null ? '' : value).replace(/,/g,'').replace(/[₹ ]/g,'')) || 0; }

function epfFinanceCurrentLedgerBalance_(ledger, asOf) {
  const wanted = epfNormalize_(ledger), opening = epfReadTable_(EPF_FINANCE_SHEETS_.OPENING, true).records, vouchers = epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS, true).records;
  let open = 0, movement = 0;
  opening.forEach(function (row) { if (epfNormalize_(epfReadCell_(row, 'Ledger Name')) !== wanted) return; const date = epfFinanceDate_(epfReadCell_(row, 'Opening Date')); if (date && asOf && date > asOf) return; open += epfFinanceReviewNumber_(epfReadCell_(row, 'Opening Dr')) - epfFinanceReviewNumber_(epfReadCell_(row, 'Opening Cr')); });
  vouchers.forEach(function (row) { if (epfNormalize_(epfReadCell_(row, 'Ledger Name')) !== wanted) return; const date = epfFinanceDate_(epfReadCell_(row, 'Date')); if (!date || (asOf && date > asOf)) return; const amount = epfFinanceReviewNumber_(epfReadCell_(row, 'Amount')); movement += String(epfReadCell_(row, 'DrCr') || '').toUpperCase() === 'CR' ? -amount : amount; });
  return { opening:open, movement:movement };
}

function epfFinanceMemberAccountType_(ledger, group, accountHead, role) {
  const text = [ledger, group, accountHead, role].join(' ').toLowerCase();
  if (/member\s*fd|fixed\s*deposit|\bfd\b|deposit/.test(text)) return 'FD';
  if (/share/.test(text)) return 'SHARE';
  if (/loan/.test(text)) return 'LOAN';
  return 'OTHER';
}

function epfFinanceFindHeaderRow_(rows, requiredHeaders) {
  const required = requiredHeaders.map(function (value) { return epfNormalize_(value); });
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const headers = (rows[i] || []).map(function (value) { return String(value || '').trim(); });
    if (required.every(function (wanted) { return headers.some(function (header) { return epfNormalize_(header) === wanted; }); })) return { headers:headers, start:i + 1 };
  }
  return null;
}

function epfFinanceMemberExistingBalance_(memberId, accountType, ledger, asOf, cache) {
  const state = cache || {}, wanted = epfNormalize_(ledger), base = state.ledgerBalances && state.ledgerBalances[wanted] ? state.ledgerBalances[wanted] : epfFinanceCurrentLedgerBalance_(ledger, asOf);
  if (state.ledgerBalances && !state.ledgerBalances[wanted]) state.ledgerBalances[wanted] = base;
  let portal = base.opening + base.movement, source = 'Finance import registers';
  const member = memberId ? (state.members || []).find(function (row) { return String(epfReadCell_(row, 'Member ID') || '').trim() === String(memberId).trim(); }) || epfGetMemberRecord_(memberId) : null;
  if (accountType === 'SHARE' && memberId) {
    const rows = state.shareRows || epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, true).records;
    let amount = 0, found = false;
    rows.forEach(function (row) {
      if (String(epfReadCell_(row, 'Member ID') || '').trim() !== String(memberId).trim()) return;
      const date = epfFinanceDate_(epfReadCell_(row, 'Transaction Date')); if (asOf && date && date > asOf) return;
      const status = epfNormalize_(epfReadCell_(row, 'Verification Status')); if (status && ['verified','approved','posted'].indexOf(status) < 0) return;
      const value = Number(epfReadCell_(row, 'Total Amount')) || 0, type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
      if (!value) return; found = true; amount += /withdraw|refund|redeem/.test(type) ? -value : value;
    });
    if (found) { portal = amount; source = 'Portal Share Transactions through source date'; }
  } else if (accountType === 'LOAN' && memberId) {
    const loans = (state.loanRows || epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records).filter(function (row) { return String(epfReadCell_(row, 'Member ID') || '').trim() === String(memberId).trim() && epfLoanIsOpen_(row); }); if (loans.length) { portal = loans.reduce(function (sum, row) { return sum + (Number(epfReadCell_(row, 'Outstanding Principal')) || Number(epfReadCell_(row, 'Principal Outstanding')) || 0); }, 0); source = 'Portal active loan accounts (current register)'; }
    if (!loans.length && member) {
      const legacy = Number(epfMemberFieldValue_(member, ['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding'])) || 0;
      if (legacy) { portal = legacy; source = 'Members legacy loan snapshot'; }
    }
  }
  return { balance:portal, opening:base.opening, movement:base.movement, source:source };
}

function epfFinanceBuildMemberOpeningRows_(linked, selectedSheetName, options, batch) {
  const opts = options || {}, openingDate = epfFinanceDate_(opts.openingDate) || new Date(2026, 9, 1), sourceAsOf = epfFinanceDate_(opts.sourceAsOfDate) || new Date(2026, 8, 30), ss = epfOpenById_(linked.id);
  const cache = { ledgerBalances:{}, members:epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records, shareRows:epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, true).records, loanRows:epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records };
  epfReadTable_(EPF_FINANCE_SHEETS_.OPENING, true).records.forEach(function (row) { const key = epfNormalize_(epfReadCell_(row, 'Ledger Name')); if (!key) return; const date = epfFinanceDate_(epfReadCell_(row, 'Opening Date')); if (date && sourceAsOf && date > sourceAsOf) return; const item = cache.ledgerBalances[key] || (cache.ledgerBalances[key] = {opening:0,movement:0}); item.opening += epfFinanceReviewNumber_(epfReadCell_(row, 'Opening Dr')) - epfFinanceReviewNumber_(epfReadCell_(row, 'Opening Cr')); });
  epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS, true).records.forEach(function (row) { const key = epfNormalize_(epfReadCell_(row, 'Ledger Name')); if (!key) return; const date = epfFinanceDate_(epfReadCell_(row, 'Date')); if (!date || (sourceAsOf && date > sourceAsOf)) return; const item = cache.ledgerBalances[key] || (cache.ledgerBalances[key] = {opening:0,movement:0}), amount = epfFinanceReviewNumber_(epfReadCell_(row, 'Amount')); item.movement += String(epfReadCell_(row, 'DrCr') || '').toUpperCase() === 'CR' ? -amount : amount; });
  const sourceNames = String(selectedSheetName || '').toLowerCase() === 'member fd register' ? ['Member FD Register'] : ['Member Ledger Map','Member FD Register'];
  const output = [], skipped = [], issues = [];
  sourceNames.forEach(function (sourceName) {
    const sheet = ss.getSheetByName(sourceName); if (!sheet) { issues.push({location:'Source: '+linked.name+' | Worksheet: "'+sourceName+'" | Cell: A1 (worksheet)',message:'The required worksheet was not found.'}); return; }
    const rows = sheet.getDataRange().getDisplayValues(), headerInfo = sourceName === 'Member Ledger Map' ? epfFinanceFindHeaderRow_(rows, ['Tally Ledger Name','Portal Member ID']) : epfFinanceFindHeaderRow_(rows, ['Tally Ledger Name','Member ID']);
    if (!headerInfo) { issues.push({location:'Source: '+linked.name+' | Worksheet: "'+sourceName+'" | Cell: A1 (heading row)',message:'Could not find a heading row containing Tally Ledger Name and Member ID.'}); return; }
    const headers = headerInfo.headers, dataRows = rows.slice(headerInfo.start), ix = function (aliases) { return epfFinanceHeader_(headers, aliases); };
    const member = ix(sourceName === 'Member Ledger Map' ? ['Portal Member ID'] : ['Member ID']), ledger = ix(['Tally Ledger Name']), group = ix(['Tally Parent Group','Tally Group']), mailing = ix(['Tally Mailing Name']), head = ix(['Portal Account Head','Member FD / Deposit Type']), role = ix(['Member Ledger Role']), status = ix(['Mapping Status']), balance = ix(sourceName === 'Member Ledger Map' ? ['Balance as of 30-Sep-2026','Balance as of 30 Sep 2026'] : ['Closing Balance as of 30-Sep-2026','Closing Balance as of 30 Sep 2026']);
    dataRows.forEach(function (row, offset) {
      const sourceRow = offset + headerInfo.start + 1;
      const ledgerName = ledger >= 0 ? String(row[ledger] || '').trim() : '', memberId = member >= 0 ? String(row[member] || '').trim() : ''; if (!ledgerName) { skipped.push(sourceName + ':' + sourceRow); issues.push({location:epfFinanceSourceLocation_(linked.name,sourceName,sourceRow,ledger,headers[ledger]),message:'Tally ledger name is blank.'}); return; }
      const groupName = group >= 0 ? String(row[group] || '').trim() : '', accountHead = head >= 0 ? String(row[head] || '').trim() : '', ledgerRole = role >= 0 ? String(row[role] || '').trim() : '', accountType = epfFinanceMemberAccountType_(ledgerName, groupName, accountHead, ledgerRole), rawBalance = balance >= 0 ? String(row[balance] || '').trim() : '', number = epfFinanceReviewNumber_(rawBalance);
      if (!rawBalance || !isFinite(number)) { skipped.push(sourceName + ':' + sourceRow); issues.push({location:epfFinanceSourceLocation_(linked.name,sourceName,sourceRow,balance,headers[balance]),message:'Closing balance is blank or not numeric.'}); return; }
      if (!memberId && member >= 0) issues.push({location:epfFinanceSourceLocation_(linked.name,sourceName,sourceRow,member,headers[member]),message:'Portal Member ID is blank; this row remains held for manual mapping.'});
      const memberRecord = memberId ? cache.members.find(function (record) { return String(epfReadCell_(record, 'Member ID') || '').trim() === memberId; }) : null, memberName = memberRecord ? String(epfReadCell_(memberRecord, 'Full Name') || '').trim() : (mailing >= 0 ? String(row[mailing] || '').trim() : ''), existing = epfFinanceMemberExistingBalance_(memberId, accountType, ledgerName, sourceAsOf, cache), sourceSide = number < 0 ? 'Cr' : 'Dr', signed = sourceSide === 'Cr' ? -Math.abs(number) : Math.abs(number), projected = existing.balance + signed, mappingStatus = status >= 0 ? String(row[status] || '').trim() : (memberId ? 'Mapped' : 'Needs Member ID');
      output.push({ reviewId:epfNewId_('REV'), importBatch:batch, importType:'member-openings', sourceFile:linked.name, worksheet:sourceName, ledgerName:ledgerName, groupName:groupName, memberId:memberId, date:openingDate, type:'Member opening snapshot', number:'OPEN-' + Utilities.formatDate(openingDate, 'Asia/Kolkata', 'yyyyMMdd'), amount:Math.abs(number), drcr:sourceSide, entryClass:'', category:accountType, reference:Utilities.formatDate(sourceAsOf, 'Asia/Kolkata', 'yyyy-MM-dd'), narration:'Member: ' + (memberName || 'not found') + ' · Existing: ₹' + Number(existing.balance || 0).toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2}) + ' (' + existing.source + ')', openingDr:sourceSide === 'Dr' ? Math.abs(number) : 0, openingCr:sourceSide === 'Cr' ? Math.abs(number) : 0, existingOpening:existing.opening, existingMovement:existing.movement, existingPortalBalance:existing.balance, projectedClosing:projected, memberName:memberName, accountType:accountType, sourceAsOfDate:sourceAsOf, portalOpeningDate:openingDate, sourceBalance:number, mappingStatus:mappingStatus });
    });
  });
  output.sort(function (a, b) { return String(a.memberId || '').localeCompare(String(b.memberId || '')) || String(a.accountType || '').localeCompare(String(b.accountType || '')) || String(a.ledgerName || '').localeCompare(String(b.ledgerName || '')); });
  return { rows:output, skipped:skipped, issues:issues };
}

function epfFinanceBuildReviewRows_(rows, mode, fileName, worksheet, options, batch) {
  const headers = rows[0].map(function (h) { return String(h || '').trim(); }), dataRows = rows.slice(1), opts = options || {}, output = [], skipped = [], issues = [];
  const index = function (aliases) { return epfFinanceHeader_(headers, aliases); };
  const ix = mode === 'opening' ? {
    ledger:index(['Ledger Name','Name']), group:index(['Group Name','Tally Group Name']), dr:index(['Opening Dr','Opening Debit','Debit']), cr:index(['Opening Cr','Opening Credit','Credit']), balance:index(['Opening Balance','Balance'])
  } : {
    type:index(['Voucher Type','Transaction Type']), date:index(['Date','Voucher Date','Transaction Date']), no:index(['Invoice Number','Voucher Number','Voucher No']), ledger:index(['Ledger Name','Name','Account Name']), amount:index(['Ledger Amt','Amount','Ledger Amount','Value']), side:index(['DrCr','Dr/Cr','Debit/Credit','Side']), ref:index(['Reference','UTR','UTR No']), note:index(['Narration','Description','Particulars']), group:index(['Group Name','Tally Group Name']), memberId:index(['Member ID','Member Number','Member No']), bank:index(['Bank Ledger Name','Bank Account Ledger']), entryClass:index(['Receipt / Payment','Receipt Payment','Entry Class','Transaction Class']), category:index(['Receipt / Payment Category','Payment Category','Account Category'])
  };
  const headerLocation = epfFinanceHeaderErrorLocation_(fileName, worksheet);
  if (ix.ledger < 0) throw new Error((mode === 'opening' ? 'Opening' : 'Voucher') + ' review needs a Ledger Name/Name column. ' + headerLocation);
  if (mode === 'opening' && ix.dr < 0 && ix.cr < 0 && ix.balance < 0) throw new Error('Opening review needs Opening Dr/Opening Cr or Opening Balance. ' + headerLocation);
  if (mode === 'vouchers' && (ix.date < 0 || ix.amount < 0 || ix.side < 0)) throw new Error('Voucher review needs Date, Amount/Ledger Amt and DrCr columns. ' + headerLocation);
  const asOf = epfFinanceDate_(opts.throughDate || opts.openingDate) || new Date(), stagedByLedger = {};
  dataRows.forEach(function (row, offset) {
    const sourceRow = offset + 2;
    const ledger = String(row[ix.ledger] || '').trim(); if (!ledger) { skipped.push(sourceRow); issues.push({location:epfFinanceSourceLocation_(fileName, worksheet, sourceRow, ix.ledger, headers[ix.ledger]), message:'Ledger name is blank.'}); return; }
    let date = mode === 'opening' ? (epfFinanceDate_(opts.openingDate) || new Date(2020,3,1)) : epfFinanceDate_(row[ix.date]);
    if (!date) { skipped.push(sourceRow); issues.push({location:epfFinanceSourceLocation_(fileName, worksheet, sourceRow, ix.date, headers[ix.date]), message:'Date is blank or invalid.'}); return; }
    let openingDr = 0, openingCr = 0, amount = 0, drcr = '', type = '', no = '', ref = '', note = '', group = '', memberId = '', entryClass = '', category = '';
    if (mode === 'opening') {
      if (ix.dr >= 0) openingDr = Math.max(0, epfFinanceReviewNumber_(row[ix.dr]));
      if (ix.cr >= 0) openingCr = Math.max(0, epfFinanceReviewNumber_(row[ix.cr]));
      if (ix.balance >= 0 && ix.dr < 0 && ix.cr < 0) { const raw = String(row[ix.balance] || '').trim(), n = Math.abs(epfFinanceReviewNumber_(raw)); if (/cr/i.test(raw) || /^-/.test(raw)) openingCr = n; else openingDr = n; }
      if ((openingDr && openingCr) || (!openingDr && !openingCr)) { skipped.push(sourceRow); const badCol = ix.dr >= 0 ? ix.dr : (ix.cr >= 0 ? ix.cr : ix.balance); issues.push({location:epfFinanceSourceLocation_(fileName, worksheet, sourceRow, badCol, headers[badCol]), message:'Opening row must contain exactly one non-zero Dr or Cr balance.'}); return; }
      amount = openingDr || openingCr; drcr = openingDr ? 'Dr' : 'Cr'; group = ix.group >= 0 ? String(row[ix.group] || '').trim() : '';
    } else {
      amount = Math.abs(epfFinanceReviewNumber_(row[ix.amount])); if (!amount) { skipped.push(sourceRow); issues.push({location:epfFinanceSourceLocation_(fileName, worksheet, sourceRow, ix.amount, headers[ix.amount]), message:'Amount is blank, zero, or invalid.'}); return; }
      const side = String(row[ix.side] || '').trim().toUpperCase(); drcr = /^(DR|DEBIT|D)$/.test(side) ? 'Dr' : (/^(CR|CREDIT|C)$/.test(side) ? 'Cr' : ''); if (!drcr) { skipped.push(sourceRow); issues.push({location:epfFinanceSourceLocation_(fileName, worksheet, sourceRow, ix.side, headers[ix.side]), message:'DrCr must be Dr or Cr.'}); return; }
      type = ix.type >= 0 ? String(row[ix.type] || '').trim() : ''; no = ix.no >= 0 ? String(row[ix.no] || '').trim() : ''; ref = ix.ref >= 0 ? String(row[ix.ref] || '').trim() : ''; note = ix.note >= 0 ? String(row[ix.note] || '').trim() : ''; group = ix.group >= 0 ? String(row[ix.group] || '').trim() : ''; memberId = ix.memberId >= 0 ? String(row[ix.memberId] || '').trim() : ''; entryClass = ix.entryClass >= 0 ? String(row[ix.entryClass] || '').trim() : ''; category = ix.category >= 0 ? String(row[ix.category] || '').trim() : '';
    }
    const base = epfFinanceCurrentLedgerBalance_(ledger, asOf), key = epfNormalize_(ledger), priorStage = Number(stagedByLedger[key] || 0), signed = drcr === 'Cr' ? -amount : amount, existingOpening = base.opening, existingMovement = base.movement + priorStage, projected = existingOpening + existingMovement + signed;
    stagedByLedger[key] = priorStage + signed;
    output.push({ reviewId:epfNewId_('REV'), importBatch:batch, importType:mode, sourceFile:fileName, worksheet:worksheet, ledgerName:ledger, groupName:group, memberId:memberId, date:date, type:type, number:no, amount:amount, drcr:drcr, entryClass:entryClass, category:category, reference:ref, narration:note, openingDr:openingDr, openingCr:openingCr, existingOpening:existingOpening, existingMovement:existingMovement, projectedClosing:projected });
  });
  return { rows:output, skipped:skipped, issues:issues };
}

function epfFinanceReviewClientRow_(row) {
  return { 'Review ID':row.reviewId, 'Import Type':row.importType, 'Source File':row.sourceFile, 'Worksheet':row.worksheet, 'Ledger Name':row.ledgerName, 'Tally Group Name':row.groupName, 'Member ID':row.memberId, 'Member Name':row.memberName || '', 'Account Type':row.accountType || row.category || '', 'Transaction Date':Utilities.formatDate(row.date, 'Asia/Kolkata', 'yyyy-MM-dd'), 'Voucher Type':row.type, 'Voucher Number':row.number, 'Amount':row.amount, 'DrCr':row.drcr, 'Receipt / Payment':row.entryClass, 'Receipt / Payment Category':row.category, 'Reference':row.reference, 'Narration':row.narration, 'Existing Opening':row.existingOpening, 'Existing Movement':row.existingMovement, 'Existing Portal Balance':row.existingPortalBalance == null ? Number(row.existingOpening || 0) + Number(row.existingMovement || 0) : row.existingPortalBalance, 'Projected Closing':row.projectedClosing, 'Source As Of Date':row.sourceAsOfDate ? Utilities.formatDate(row.sourceAsOfDate, 'Asia/Kolkata', 'yyyy-MM-dd') : (row.reference || ''), 'Portal Opening Date':row.portalOpeningDate ? Utilities.formatDate(row.portalOpeningDate, 'Asia/Kolkata', 'yyyy-MM-dd') : Utilities.formatDate(row.date, 'Asia/Kolkata', 'yyyy-MM-dd'), 'Source Balance':row.sourceBalance == null ? row.amount : row.sourceBalance, 'Mapping Status':row.mappingStatus || '', 'Status':'PENDING' };
}

function epfFinancePreviewTallyImport(token, encoded, fileName, sheetName, kind, options) {
  const admin = epfRequireAdmin_(token); epfFinanceEnsure_();
  const mode = String(kind || '').toLowerCase(), name = String(fileName || 'Tally export.xlsx').trim(); if (['opening','vouchers'].indexOf(mode) < 0) throw new Error('Choose Opening balances or Voucher transactions.');
  const parsed = epfFinanceReadUploadedTable_(token, encoded, name, String(sheetName || ''), 30000), rows = parsed.rows || []; if (rows.length < 2) throw new Error('The selected worksheet needs a heading row and at least one data row. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
  const batch = epfNewId_('REVIEW'), built = epfFinanceBuildReviewRows_(rows, mode, name, String(sheetName || ''), options || {}, batch); if (!built.rows.length) { const first = built.issues && built.issues[0]; throw new Error('No reviewable rows were found. Check the selected worksheet headings.' + (first ? ' ' + first.location + ' — ' + first.message : ' ' + epfFinanceHeaderErrorLocation_(name, sheetName))); }
  const linked = epfFinanceGetOrCreateLinkedSpreadsheet_(admin.userId), rawSheetName = epfFinanceWriteRawBridge_(linked, mode, name, String(sheetName || ''), rows, batch, {saved:0, skipped:built.skipped.length});
  const review = epfReadTable_(EPF_FINANCE_SHEETS_.REVIEW, true), values = built.rows.map(function (r) { return [r.reviewId,r.importBatch,r.importType,r.sourceFile,r.worksheet,r.ledgerName,r.groupName,r.memberId,r.date,r.type,r.number,r.amount,r.drcr,r.entryClass,r.category,r.reference,r.narration,r.openingDr,r.openingCr,r.existingOpening,r.existingMovement,r.projectedClosing,'PENDING','YES',new Date(),'','','',r.memberName || '',r.accountType || '',r.sourceAsOfDate || '',r.portalOpeningDate || '',r.sourceBalance == null ? '' : r.sourceBalance,r.mappingStatus || '']; });
  review.sheet.getRange(review.sheet.getLastRow() + 1, 1, values.length, values[0].length).setValues(values);
  return { success:true, batch:batch, rawSheetName:rawSheetName, linkedSpreadsheetUrl:linked.getUrl(), linkedSpreadsheetName:linked.getName(), total:built.rows.length, skipped:built.skipped.length, issues:(built.issues || []).slice(0,100), rows:built.rows.slice(0, 1500).map(epfFinanceReviewClientRow_), message:'Preview prepared. Select the rows to accept; no normalized Tally balance has been posted yet.' };
}

function epfFinanceListLinkedTallySheets(token) {
  epfRequireAdmin_(token); const linked = epfFinanceLinkedSpreadsheetInfo_(); if (!linked) return {success:true, names:[], message:'No linked Tally spreadsheet has been created yet.'};
  const ss = epfOpenById_(linked.id), allNames = ss.getSheets().filter(function (sheet) {
    return sheet.getLastRow() > 0 && sheet.getLastColumn() > 0;
  }).map(function (sheet) { return sheet.getName(); });
  // Repeated previews may leave Raw Member Snapshot / Import Log audit tabs.
  // Keep them in the linked workbook for audit, but do not present them as
  // import sources; otherwise the administrator can easily select an old copy.
  const names = allNames.filter(function (name) { return !/^raw\s+/i.test(String(name || '').trim()) && !/^import\s+log$/i.test(String(name || '').trim()) && !/^start\.here$/i.test(String(name || '').trim()); });
  const archivedCount = allNames.length - names.length;
  return {success:true, names:names, archivedCount:archivedCount, linkedSpreadsheetUrl:linked.url, linkedSpreadsheetName:linked.name, message:names.length ? 'Connected Tally spreadsheet: ' + linked.name + '. Choose an operational worksheet to compare and preview.' + (archivedCount ? ' ' + archivedCount + ' archived raw/log tab(s) are hidden from this list.' : '') : 'The connected Tally spreadsheet has no operational worksheets.'};
}

function epfFinancePreviewLinkedTallySheet(token, sheetName, kind, options) {
  const admin = epfRequireAdmin_(token); epfFinanceEnsure_(); const linked = epfFinanceLinkedSpreadsheetInfo_(); if (!linked) throw new Error('No linked Tally spreadsheet has been created yet.');
  const ss = epfOpenById_(linked.id), sheet = ss.getSheetByName(String(sheetName || '')); if (!sheet) throw new Error('The linked worksheet was not found. Refresh the linked-sheet list.');
  const rows = sheet.getDataRange().getDisplayValues(), mode = String(kind || '').toLowerCase(); if (rows.length < 2) throw new Error('The linked worksheet has no data rows.');
  const batch = epfNewId_('LINKREVIEW'), built = mode === 'member-openings' ? epfFinanceBuildMemberOpeningRows_(linked, sheet.getName(), options || {}, batch) : epfFinanceBuildReviewRows_(rows, mode, linked.name, sheet.getName(), options || {}, batch); if (!built.rows.length) { const first = built.issues && built.issues[0]; throw new Error('No reviewable rows were found in the linked worksheet.' + (first ? ' ' + first.location + ' — ' + first.message : ' ' + epfFinanceHeaderErrorLocation_(linked.name, sheet.getName()))); }
  const review = epfReadTable_(EPF_FINANCE_SHEETS_.REVIEW, true), values = built.rows.map(function (r) { return [r.reviewId,r.importBatch,r.importType,r.sourceFile,r.worksheet,r.ledgerName,r.groupName,r.memberId,r.date,r.type,r.number,r.amount,r.drcr,r.entryClass,r.category,r.reference,r.narration,r.openingDr,r.openingCr,r.existingOpening,r.existingMovement,r.projectedClosing,'PENDING','YES',new Date(),'','','',r.memberName || '',r.accountType || '',r.sourceAsOfDate || '',r.portalOpeningDate || '',r.sourceBalance == null ? '' : r.sourceBalance,r.mappingStatus || '']; });
  review.sheet.getRange(review.sheet.getLastRow() + 1, 1, values.length, values[0].length).setValues(values);
  return {success:true,batch:batch,total:built.rows.length,skipped:built.skipped.length,issues:(built.issues || []).slice(0,100),memberAccountPreview:mode === 'member-openings',rows:built.rows.slice(0,1500).map(epfFinanceReviewClientRow_),message:mode === 'member-openings' ? 'Member account opening preview prepared. Each share, loan and FD ledger remains a separate review row; nothing has been posted.' : 'Linked worksheet preview prepared. No normalized Tally balance has been posted yet.'};
}

function epfFinanceAcceptTallyReview(token, reviewIds, options) {
  const admin = epfRequireAdmin_(token); epfFinanceEnsure_(); const ids = Array.isArray(reviewIds) ? reviewIds.slice(0, 5000).map(String) : []; if (!ids.length) throw new Error('Select at least one preview row to accept.');
  const review = epfReadTable_(EPF_FINANCE_SHEETS_.REVIEW, true), selected = review.records.filter(function (row) { return ids.indexOf(String(epfReadCell_(row, 'Review ID'))) >= 0 && String(epfReadCell_(row, 'Status') || '').toUpperCase() === 'PENDING'; }); if (!selected.length) throw new Error('The selected review rows are no longer pending. Refresh the preview.');
  const groups = {}; selected.forEach(function (row) { const mode = String(epfReadCell_(row, 'Import Type') || '').toLowerCase(); (groups[mode] || (groups[mode] = [])).push(row); });
  const results = [];
  Object.keys(groups).forEach(function (mode) {
    const rows = groups[mode], headers = mode === 'opening' ? ['Ledger Name','Tally Group Name','Opening Dr','Opening Cr'] : ['Voucher Type','Date','Voucher Number','Ledger Name','Amount','DrCr','Reference','Narration','Member ID','Receipt / Payment','Receipt / Payment Category'];
    if (mode === 'member-openings') {
      const opening = epfReadTable_(EPF_FINANCE_SHEETS_.OPENING, true), existingKeys = {};
      opening.records.forEach(function (row) { const date = epfFinanceDate_(epfReadCell_(row, 'Opening Date')), key = epfNormalize_(epfReadCell_(row, 'Ledger Name')) + '|' + (date ? Utilities.formatDate(date, 'Asia/Kolkata', 'yyyy-MM-dd') : String(epfReadCell_(row, 'Opening Date') || '').trim()); if (key) existingKeys[key] = true; });
      const additions = [], accepted = [], duplicate = [];
      rows.forEach(function (row) {
        const memberId = String(epfReadCell_(row, 'Member ID') || '').trim(), ledgerName = String(epfReadCell_(row, 'Ledger Name') || '').trim(), openingDate = epfReadCell_(row, 'Portal Opening Date') || epfReadCell_(row, 'Transaction Date'), openingDateValue = epfFinanceDate_(openingDate), key = epfNormalize_(ledgerName) + '|' + (openingDateValue ? Utilities.formatDate(openingDateValue, 'Asia/Kolkata', 'yyyy-MM-dd') : String(openingDate || '').trim());
        if (!memberId) { duplicate.push(row); epfSetRecordFields_(review, row, {'Status':'REQUIRES MEMBER ID','Reviewed By':admin.userId,'Reviewed At':new Date(),'Notes':'Member ID is required before accepting this member opening row.'}); return; }
        if (existingKeys[key]) { duplicate.push(row); epfSetRecordFields_(review, row, {'Status':'SKIPPED DUPLICATE','Reviewed By':admin.userId,'Reviewed At':new Date(),'Notes':'An opening row for the same ledger and date already exists.'}); return; }
        additions.push([ledgerName,epfReadCell_(row, 'Tally Group Name'),epfReadCell_(row, 'Opening Dr'),epfReadCell_(row, 'Opening Cr'),openingDate,epfReadCell_(row, 'Import Batch'),new Date(),memberId,epfReadCell_(row, 'Member Name'),epfReadCell_(row, 'Account Type'),epfReadCell_(row, 'Source As Of Date'),epfReadCell_(row, 'Source Balance'),epfReadCell_(row, 'Mapping Status'),epfReadCell_(row, 'Worksheet')]); accepted.push(row); existingKeys[key] = true;
      });
      if (additions.length) opening.sheet.getRange(opening.sheet.getLastRow() + 1, 1, additions.length, additions[0].length).setValues(additions);
      accepted.forEach(function (row) { epfSetRecordFields_(review, row, {'Status':'ACCEPTED','Selected':'YES','Reviewed By':admin.userId,'Reviewed At':new Date()}); });
      results.push({mode:mode, result:{success:true,saved:additions.length,skipped:duplicate.length,message:additions.length + ' member opening row(s) recorded for 01-10-2026; ' + duplicate.length + ' row(s) were held back because Member ID was missing or the ledger/date already existed.'}}); return;
    }
    const csvRows = [headers]; rows.forEach(function (row) { if (mode === 'opening') csvRows.push([epfReadCell_(row,'Ledger Name'),epfReadCell_(row,'Tally Group Name'),epfReadCell_(row,'Opening Dr'),epfReadCell_(row,'Opening Cr')]); else csvRows.push([epfReadCell_(row,'Voucher Type'),epfReadCell_(row,'Transaction Date'),epfReadCell_(row,'Voucher Number'),epfReadCell_(row,'Ledger Name'),epfReadCell_(row,'Amount'),epfReadCell_(row,'DrCr'),epfReadCell_(row,'Reference'),epfReadCell_(row,'Narration'),epfReadCell_(row,'Member ID'),epfReadCell_(row,'Receipt / Payment'),epfReadCell_(row,'Receipt / Payment Category')]); });
    const csv = csvRows.map(function (line) { return line.map(epfFinanceCsvEscape_).join(','); }).join('\r\n'), result = epfFinanceImportTallyCsv(token, mode, csv, options || {}); results.push({mode:mode, result:result}); rows.forEach(function (row) { epfSetRecordFields_(review, row, {'Status':'ACCEPTED','Selected':'YES','Reviewed By':admin.userId,'Reviewed At':new Date()}); });
  });
  SpreadsheetApp.flush();
  return {success:true,accepted:selected.length,results:results,message:selected.length+' selected Tally row(s) accepted into the normalized finance registers. The preview and audit record remain available.'};
}

function epfFinanceImportBankStatementBridge(token, encoded, fileName, sheetName, bankLedgerName, options) {
  const admin = epfRequireAdmin_(token);
  epfFinanceEnsure_();
  const name = String(fileName || 'Bank statement.xlsx').trim();
  const ledger = String(bankLedgerName || '').trim();
  if (!/\.(xls|xlsx|csv)$/i.test(name)) throw new Error('Choose a .xls, .xlsx, or .csv bank statement.');
  if (!ledger) throw new Error('Enter the exact bank ledger name used in Finance Ledger Map.');
  const configuredBankLedgers = epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS, true).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Is Cash or Bank')) === 'yes'; }).map(function (r) { return epfNormalize_(epfReadCell_(r, 'Ledger Name')); });
  if (configuredBankLedgers.length && configuredBankLedgers.indexOf(epfNormalize_(ledger)) < 0) throw new Error('Choose a bank ledger marked Yes under Cash or Bank in Finance Ledger Map.');
  const parsed = epfFinanceReadUploadedTable_(token, encoded, name, String(sheetName || ''), 30000), rows = parsed.rows || [];
  if (rows.length < 2) throw new Error('The selected bank worksheet needs a heading row and at least one transaction row.');
  const opts = options || {};
  const dateAliases=['Date','Transaction Date','Transaction Dt','Txn Date','Txn Dt','Tran Date','Value Date','Posting Date'];
  const amountAliases=['Debit','Debit Amount','Debit Amt','Dr Amount','Dr Amt','Withdrawal','Withdrawals','Withdrawal Amount','Withdrawl','Amount Debited','Dr','Credit','Credit Amount','Credit Amt','Cr Amount','Cr Amt','Deposit','Deposits','Deposit Amount','Amount Credited','Cr','Amount','Transaction Amount','Txn Amount','Transaction Amt'];
  let headerRowIndex=-1, headers=[];
  // PNB's downloaded statement includes account/branch/customer metadata before
  // the transaction table. Locate the real column header instead of assuming
  // that the first CSV row is the table header.
  for(let candidate=0;candidate<Math.min(rows.length-1,80);candidate++){
    const candidateHeaders=rows[candidate].map(function(h){return String(h||'').trim();});
    if(epfFinanceHeader_(candidateHeaders,dateAliases)>=0&&epfFinanceHeader_(candidateHeaders,amountAliases)>=0){headerRowIndex=candidate;headers=candidateHeaders;break;}
  }
  if(headerRowIndex<0) throw new Error('Could not find a transaction heading row with a date and debit/credit or amount column in this statement. Check the selected worksheet and source columns.');
  const dataRows=rows.slice(headerRowIndex+1);
  const rangeFrom = epfFinanceDate_(opts.fromDate), rangeTo = epfFinanceDate_(opts.toDate);
  if (!rangeFrom || !rangeTo) throw new Error('Select both a From date and a To date before importing the bank statement.');
  if (rangeFrom && rangeTo && rangeFrom > rangeTo) throw new Error('The From date cannot be after the To date.');
  const requestedHeader = function (value) {
    const wanted = epfNormalize_(value);
    if (!wanted) return -1;
    return headers.findIndex(function (header) { return epfNormalize_(header) === wanted; });
  };
  const ix = {
    date:epfFinanceHeader_(headers,['Date','Transaction Date','Transaction Dt','Txn Date','Txn Dt','Tran Date','Value Date','Posting Date']),
    type:epfFinanceHeader_(headers,['Transaction Type','Transaction Dr/Cr','Dr/Cr','Type','DrCr','Debit/Credit','Cr/Dr']),
    debit:epfFinanceHeader_(headers,['Debit','Debit Amount','Debit Amt','Dr Amount','Dr Amt','Withdrawal','Withdrawals','Withdrawal Amount','Withdrawl','Amount Debited','Dr']),
    credit:epfFinanceHeader_(headers,['Credit','Credit Amount','Credit Amt','Cr Amount','Cr Amt','Deposit','Deposits','Deposit Amount','Amount Credited','Cr']),
    amount:epfFinanceHeader_(headers,['Amount','Transaction Amount','Txn Amount','Transaction Amt']),
    ref:epfFinanceHeader_(headers,['Reference','Reference No','Ref No','UTR','UTR No','Transaction ID','Transaction No','Txn No','Cheque Number','Cheque No','Cheque No.','Instrument Number','Instrument No']),
    note:epfFinanceHeader_(headers,['Narration','Bank Description','Transaction Remarks','Description','Particulars','Particular','Remarks','Transaction Details','Details']),
    balance:epfFinanceHeader_(headers,['Balance','Closing Balance','Running Balance','Balance Amount']),
    memberId:requestedHeader(opts.memberIdHeader),
    counterLedger:requestedHeader(opts.counterpartyLedgerHeader),
    entryClass:requestedHeader(opts.entryClassHeader),
    category:requestedHeader(opts.categoryHeader),
    loanAccountId:requestedHeader(opts.loanAccountIdHeader),
    mappingStatus:requestedHeader(opts.mappingStatusHeader),
    mappingNote:requestedHeader(opts.mappingNoteHeader),
    matchMethod:epfFinanceHeader_(headers,['Match Method']),
    suggestedSplit:epfFinanceHeader_(headers,['Suggested Tally Split','Auto-Split Summary'])
  };
  if (ix.memberId < 0) ix.memberId = epfFinanceHeader_(headers,['Member ID','Master Member ID','Member Number','Member No','Member']);
  if (ix.counterLedger < 0) ix.counterLedger = epfFinanceHeader_(headers,['Counterparty Ledger','Counterparty Ledger Name','Counter Ledger','Account Ledger','Member Ledger','Counterparty Account','Primary Tally Ledger']);
  if (ix.entryClass < 0) ix.entryClass = epfFinanceHeader_(headers,['Receipt / Payment','Receipt Payment','Entry Class','Transaction Class']);
  if (ix.category < 0) ix.category = epfFinanceHeader_(headers,['Receipt / Payment Category','Payment Category','Account Category','Split Category','Suggested Category']);
  if (ix.loanAccountId < 0) ix.loanAccountId = epfFinanceHeader_(headers,['Loan Account ID']);
  if (ix.mappingStatus < 0) ix.mappingStatus = epfFinanceHeader_(headers,['Source Mapping Status','Mapping Status']);
  if (ix.mappingNote < 0) ix.mappingNote = epfFinanceHeader_(headers,['Source Mapping Note','Mapping Note','Suggested Tally Split','Auto-Split Summary','Reviewer Notes']);
  if (ix.date < 0) throw new Error('Bank statement needs a Date, Transaction Date or Value Date column. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
  if (ix.debit < 0 && ix.credit < 0 && ix.amount < 0) throw new Error('Bank statement needs Debit/Credit columns or an Amount column. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
  const bridgeBatch = epfNewId_('BANK');
  const reconciliationRows = [], issues = [];
  const priorBankKeys = {};
  const queueTables = epfFinanceBankQueueTables_(admin.userId, true);
  // Every upload screen: from the day after the last uploaded date up to
  // yesterday (owner, 23-12-2026; PnbReset.js).
  const allowed = epfBankCheckUploadDates_(queueTables, ledger, rangeFrom, rangeTo), prevClosing = allowed.prevClosing;
  // Lines set aside by the PNB reset (Status RESET) do not block uploading the same statement again.
  queueTables.records.forEach(function (r) { if (String(epfReadCell_(r,'Status')||'').trim().toUpperCase() === 'RESET') return; const k=String(epfReadCell_(r,'Voucher Key')||'').trim(); if(k)priorBankKeys[k]=true; });
  // Lines already in the archive from ANY earlier file, by what the bank line
  // says (not by file name and row): each may absorb one repeated line.
  const priorLines = {};
  queueTables.records.forEach(function (r) {
    if (/^(DUPLICATE|RESET)$/.test(String(epfReadCell_(r,'Status')||'').trim().toUpperCase())) return;
    const f = epfBankLineFacts_(epfReadCell_(r,'Bank Ledger Name'), epfReadCell_(r,'Transaction Date'), epfReadCell_(r,'Statement Debit/Credit'), epfReadCell_(r,'Amount'), epfReadCell_(r,'Statement Balance'), epfReadCell_(r,'Reference'), epfReadCell_(r,'Narration'));
    if (!f.dated) return;
    f.source = String(epfReadCell_(r,'Source File')||'') + ' row ' + String(epfReadCell_(r,'Statement Row')||'');
    (priorLines[f.bucket] = priorLines[f.bucket] || []).push(f);
  });
  const repeatedSamples = [];
  const resetKeys = {};
  queueTables.records.forEach(function (r) { if (String(epfReadCell_(r,'Status')||'').trim().toUpperCase() === 'RESET') { const k=String(epfReadCell_(r,'Voucher Key')||'').trim(); if(k)resetKeys[k]=true; } });
  epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS, true).records.forEach(function (r) { const k=String(epfReadCell_(r,'Voucher Key')||'').trim(); if(k&&!resetKeys[k.replace(/\|BANK$/,'')])priorBankKeys[k]=true; });
  const bankNumber = function (value) {
    const text=String(value == null ? '' : value).replace(/[₹,\s]/g,'').trim();
    if(!text) return 0;
    const negative=/^\(.*\)$/.test(text)||/dr\.?$/i.test(text), parsed=Number(text.replace(/[()]/g,'').replace(/(?:cr|dr)\.?$/i,''));
    if(!isFinite(parsed)) return 0;
    return negative ? -Math.abs(parsed) : parsed;
  };
  const typeIsDebit = function (value) { return /^(d|dr|debit|withdrawal|withdraw|payment|outward)$/i.test(String(value||'').trim()) || /\b(dr|debit|withdrawal|withdraw|payment|outward)\b/i.test(String(value||'')); };
  const typeIsCredit = function (value) { return /^(c|cr|credit|deposit|receipt|inward)$/i.test(String(value||'').trim()) || /\b(cr|credit|deposit|receipt|inward)\b/i.test(String(value||'')); };
  let outsideDateRange = 0, duplicateRows = 0;
  const inRangeLines = [];
  dataRows.forEach(function (row, index) {
    const sourceRow = headerRowIndex + index + 2;
    const date = row[ix.date], type = ix.type >= 0 ? String(row[ix.type] || '') : '';
    let debit = ix.debit >= 0 ? Math.abs(bankNumber(row[ix.debit])) : 0;
    let credit = ix.credit >= 0 ? Math.abs(bankNumber(row[ix.credit])) : 0;
    const rawAmount = ix.amount >= 0 ? bankNumber(row[ix.amount]) : 0;
    const amount = Math.abs(rawAmount);
    if (debit > 0 && credit > 0) { issues.push({location:epfFinanceSourceLocation_(name, sheetName, sourceRow, ix.debit, headers[ix.debit]),message:'Both Debit and Credit contain amounts. Split this into separate statement rows before import.'}); return; }
    if (!debit && !credit && amount) {
      if (typeIsDebit(type) || rawAmount < 0) debit = amount; else credit = amount;
    }
    const value = debit || credit;
    const statementDirection = debit ? 'DEBIT' : (credit ? 'CREDIT' : (typeIsDebit(type) || rawAmount < 0 ? 'DEBIT' : (typeIsCredit(type) ? 'CREDIT' : 'CREDIT')));
    const parsedDate = epfFinanceDate_(date);
    if (!parsedDate) {
      const dateText=String(date||'').trim();
      if(!dateText&&!value&&!rawAmount)return; // PNB statements include metadata and disclaimer rows outside the transaction table.
      if(dateText&&epfFinanceHeader_([dateText],dateAliases)>=0&&!value&&!rawAmount)return; // Ignore a repeated page heading.
      issues.push({location:epfFinanceSourceLocation_(name, sheetName, sourceRow, ix.date, headers[ix.date]),message:'Transaction date is blank or invalid.'}); return;
    }
    if ((rangeFrom && parsedDate < rangeFrom) || (rangeTo && parsedDate > rangeTo)) { outsideDateRange++; return; }
    if (value && ix.balance >= 0 && String(row[ix.balance] == null ? '' : row[ix.balance]).trim() !== '') inRangeLines.push({ date: parsedDate, debit: debit, credit: credit, balance: bankNumber(row[ix.balance]) });
    if (!value) { const amountCol=ix.debit>=0?ix.debit:(ix.credit>=0?ix.credit:ix.amount); issues.push({location:epfFinanceSourceLocation_(name, sheetName, sourceRow, amountCol, headers[amountCol]),message:'Debit or credit amount is blank, zero, or invalid.'}); return; }
    const ref = ix.ref >= 0 ? String(row[ix.ref] || '') : '';
    const narration = ix.note >= 0 ? String(row[ix.note] || '') : (type || (ix.balance >= 0 ? 'Bank statement transaction' : ''));
    const sourceMappingStatus = ix.mappingStatus >= 0 ? String(row[ix.mappingStatus] || '').trim() : '';
    const needsManualMapping = /^review\b/i.test(sourceMappingStatus) || /unmatched/i.test(sourceMappingStatus);
    const rawMemberId = ix.memberId >= 0 ? String(row[ix.memberId] || '').trim() : '';
    const rawCounterLedger = ix.counterLedger >= 0 ? String(row[ix.counterLedger] || '').trim() : '';
    const rawCategory = ix.category >= 0 ? String(row[ix.category] || '').trim() : '';
    const rawLoanAccountId = ix.loanAccountId >= 0 ? String(row[ix.loanAccountId] || '').trim() : '';
    const memberId = !needsManualMapping && !/unmapped/i.test(rawMemberId) ? rawMemberId : '';
    const counterLedger = !needsManualMapping && !/unmapped/i.test(rawCounterLedger) ? rawCounterLedger : '';
    const categories = ['Loan EMI','Part Payment of Loan','Foreclosure of Loan Account','Loan Disbursement','Share Contribution','Share Fee','Loan Processing Fee','Membership Fee','Penalty','Interest','FD Received from Member','Society FD / Investment','Other Receipt','Other Payment'];
    const category = !needsManualMapping && categories.indexOf(rawCategory) >= 0 ? rawCategory : '';
    const loanAccountId = !needsManualMapping && !/unmapped/i.test(rawLoanAccountId) ? rawLoanAccountId : '';
    const sourceMappingNote = ix.mappingNote >= 0 ? String(row[ix.mappingNote] || '').trim() : '';
    const matchMethod = ix.matchMethod >= 0 ? String(row[ix.matchMethod] || '').trim() : '';
    const suggestedSplit = ix.suggestedSplit >= 0 ? String(row[ix.suggestedSplit] || '').trim() : '';
    const sourceNotes = [];
    if (matchMethod) sourceNotes.push('Match method: ' + matchMethod + '.');
    if (sourceMappingStatus) sourceNotes.push('Source mapping status: ' + sourceMappingStatus + '.');
    if (sourceMappingNote) sourceNotes.push(sourceMappingNote);
    if (suggestedSplit && suggestedSplit !== sourceMappingNote) sourceNotes.push('Suggested Tally split: ' + suggestedSplit + '.');
    if (needsManualMapping && rawMemberId && !/unmapped/i.test(rawMemberId)) sourceNotes.push('Candidate member ID for manual review: ' + rawMemberId + '.');
    if (needsManualMapping && rawCounterLedger && !/unmapped/i.test(rawCounterLedger)) sourceNotes.push('Candidate Tally ledger for manual review: ' + rawCounterLedger + '.');
    if (rawCategory && !category) sourceNotes.push('Suggested Tally category: ' + rawCategory + '.');
    if (rawLoanAccountId && !loanAccountId) sourceNotes.push('Loan account hint: ' + rawLoanAccountId + '.');
    const mappingNotes = sourceNotes.join(' ');
    const derivedEntry = debit > 0 ? 'Payment' : credit > 0 ? 'Receipt' : statementDirection === 'DEBIT' ? 'Payment' : 'Receipt';
    // Stage rows as pending. Supplied mappings prefill review controls only;
    // no transaction is posted until an administrator accepts the row.
    const key = [name, sourceRow, Utilities.formatDate(parsedDate, 'Asia/Kolkata', 'yyyy-MM-dd'), value, ledger, ref, narration].join('|');
    if (priorBankKeys[key]) { duplicateRows++; return; }
    const statementBalance = ix.balance >= 0 ? bankNumber(row[ix.balance]) : '';
    const facts = epfBankLineFacts_(ledger, parsedDate, statementDirection, value, statementBalance, ref, narration);
    const earlier = (priorLines[facts.bucket] || []).find(function (f) { return !f.used && epfBankLineSame_(facts, f); });
    if (earlier) { earlier.used = true; duplicateRows++; if (repeatedSamples.length < 5) repeatedSamples.push(Utilities.formatDate(parsedDate,'Asia/Kolkata','dd-MM-yyyy') + ' ₹' + value + ' (already uploaded from ' + earlier.source + ')'); return; }
    priorBankKeys[key] = true;
    reconciliationRows.push([epfNewId_('BANKREC'), bridgeBatch, name, String(sheetName || ''), sourceRow, date, ledger, counterLedger, memberId, derivedEntry, category, value, ref, narration, key, 'PENDING', '', '', mappingNotes, loanAccountId, statementBalance, statementDirection]);
  });
  // PNB: the first day of this file must open at the balance
  // the saved statement closed with; otherwise bank lines are missing between.
  if (prevClosing && inRangeLines.length) {
    const firstDay = inRangeLines.reduce(function (m, l) { return l.date < m ? l.date : m; }, inRangeLines[0].date);
    const day = inRangeLines.filter(function (l) { return l.date.getTime() === firstDay.getTime(); });
    const open = function (l) { return Math.round((l.balance + l.debit - l.credit) * 100) / 100; };
    const starts = day.filter(function (l) { return !day.some(function (o) { return o !== l && Math.abs(o.balance - open(l)) < 0.5; }); });
    if (starts.length === 1 && Math.abs(open(starts[0]) - Number(prevClosing.balance)) >= 0.5) {
      throw new Error('Dates missing: the saved statement ends on ' + prevClosing.date + ' with balance ₹' + Number(prevClosing.balance).toFixed(2) + ', but this file starts on ' + Utilities.formatDate(firstDay, 'Asia/Kolkata', 'dd-MM-yyyy') + ' from balance ₹' + open(starts[0]).toFixed(2) + '. Bank lines between ' + prevClosing.date + ' and ' + Utilities.formatDate(firstDay, 'Asia/Kolkata', 'dd-MM-yyyy') + ' are missing from this file. Download the statement from the day after ' + prevClosing.date + ' and upload that (choose By dates in Cash & Bank). Nothing was saved.');
    }
  }
  // Days whose lines are all saved already are complete: they are only noted as uploaded.
  if (!reconciliationRows.length && !(allowed.completes && duplicateRows && !issues.length)) { const first=issues[0]; throw new Error('No new, valid transactions were found in the selected date range.'+(duplicateRows?' '+duplicateRows+' line(s) were already uploaded earlier (same date, amount and balance / reference), so nothing was added twice.'+(repeatedSamples.length?' For example: '+repeatedSamples.join('; ')+'.':''):'')+(first?' '+first.location+' — '+first.message:' '+epfFinanceHeaderErrorLocation_(name, sheetName))); }
  if (reconciliationRows.length) {
    const review = queueTables.archiveTable;
    review.sheet.getRange(review.sheet.getLastRow() + 1, 1, reconciliationRows.length, reconciliationRows[0].length).setValues(reconciliationRows);
  }
  const rawSheetName = epfFinanceWriteBankArchiveRaw_(queueTables.archive.spreadsheet, name, String(sheetName || ''), rows, bridgeBatch);
  epfFinanceAppendBankUploadLog_(queueTables.archive, {'Import Batch':bridgeBatch,'Source File':name,'Worksheet':String(sheetName||''),'Bank Ledger Name':ledger,'From Date':rangeFrom,'To Date':rangeTo,'Uploaded By':admin.userId,'Uploaded At':new Date(),'Source Rows':Math.max(0,rows.length-headerRowIndex-1),'Staged Rows':reconciliationRows.length,'Resolved Rows':0,'Duplicate Rows Skipped':duplicateRows,'Outside Date Range':outsideDateRange,'Invalid Rows':issues.length,'Raw Worksheet':rawSheetName,'Archive Status':'PENDING REVIEW'});
  const info = { id:queueTables.archive.id, url:queueTables.archive.url, name:queueTables.archive.name };
  const normalizedText = 'The original statement and unreconciled rows are stored in the separate bank archive. ' + reconciliationRows.length + ' in-range row(s) await administrator classification. Only accepted classifications are written to the Master finance voucher register; operational member balances still use the existing payment verification/posting workflow.';
  const issueText = issues.length ? ' ' + issues.slice(0,20).map(function (issue) { return issue.location + ' — ' + issue.message; }).join(' | ') : '';
  return { success:true, message:'Bank statement saved to the linked spreadsheet. ' + normalizedText + ' Date-range rows excluded: ' + outsideDateRange + '; lines already uploaded earlier, skipped: ' + duplicateRows + '.' + (repeatedSamples.length ? ' For example: ' + repeatedSamples.join('; ') + '.' : '') + (issues.length ? ' Invalid source rows ('+issues.length+'): '+issueText : ''), issues:issues.slice(0,100), linkedSpreadsheetId:info.id, linkedSpreadsheetUrl:info.url, linkedSpreadsheetName:info.name, rawSheetName:rawSheetName, sourceFile:name, worksheet:String(sheetName || ''), fromDate:Utilities.formatDate(rangeFrom,'Asia/Kolkata','yyyy-MM-dd'), toDate:Utilities.formatDate(rangeTo,'Asia/Kolkata','yyyy-MM-dd'), outsideDateRange:outsideDateRange, saved:reconciliationRows.length, skipped:outsideDateRange + duplicateRows + issues.length, batch:bridgeBatch, normalized:true, normalizationError:'' };
}

function epfFinanceGetBankReconciliationOptions(token) {
  epfRequireAdmin_(token); epfFinanceEnsure_();
  const memberRows = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const members = [], memberSeen = {};
  memberRows.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!id || memberSeen[epfNormalize_(id)]) return;
    memberSeen[epfNormalize_(id)] = true;
    members.push({id:id,name:epfFinanceMemberLabel_(row)});
  });
  members.sort(function (a,b) { return String(a.name || a.id).localeCompare(String(b.name || b.id)); });
  const ledgerRows = epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS, true).records;
  const ledgers = Array.from(new Set(ledgerRows.map(function (row) { return String(epfReadCell_(row, 'Ledger Name') || '').trim(); }).filter(Boolean))).sort();
  const ledgerOptions = ledgerRows.map(function (row) {
    const name=String(epfReadCell_(row,'Ledger Name')||'').trim();
    if(!name)return null;
    return {id:name,name:name,memberId:String(epfReadCell_(row,'Member ID')||'').trim(),group:String(epfReadCell_(row,'Tally Group Name')||'').trim(),nature:String(epfReadCell_(row,'Account Nature')||'').trim(),section:String(epfReadCell_(row,'Balance Sheet / P&L Section')||'').trim(),isCashBank:epfNormalize_(epfReadCell_(row,'Is Cash or Bank'))==='yes'};
  }).filter(Boolean);
  const loanRows = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
  const loans = loanRows.map(function (row) {
    const accountId = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!accountId || !memberId) return null;
    return {id:accountId,memberId:memberId,type:String(epfReadCell_(row, 'Loan Type') || ''),status:String(epfReadCell_(row, 'Loan Status') || '')};
  }).filter(Boolean);
  const categories = [
    'Loan EMI','Part Payment of Loan','Foreclosure of Loan Account','Loan Disbursement',
    'Share Contribution','Share Fee','Loan Processing Fee','Membership Fee','Penalty','Interest',
    'FD Received from Member','Society FD / Investment','Other Receipt','Other Payment'
  ];
  const bankLedgers = ledgerRows.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'Is Cash or Bank')) === 'yes'; }).map(function (row) { return String(epfReadCell_(row, 'Ledger Name') || '').trim(); }).filter(Boolean);
  return {success:true,members:members,ledgers:ledgers,ledgerOptions:ledgerOptions,bankLedgers:Array.from(new Set(bankLedgers.length?bankLedgers:ledgers)).sort(),loans:loans,categories:categories};
}

function epfFinanceGetBankLoanEmiMonths(token, memberId, loanAccountId, asOfDate) {
  epfRequireAdmin_(token);
  const memberKey=String(memberId||'').trim(),accountKey=String(loanAccountId||'').trim();
  if(!memberKey||!accountKey)throw new Error('Select the member and that member’s loan account first.');
  const loan=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===memberKey&&String(epfReadCell_(row,'Loan Account ID')||'').trim()===accountKey;});
  if(!loan||!epfLoanIsOpen_(loan))throw new Error('The selected loan account is not an open account for this member.');
  if(epfIsFestivalLoan_(loan))return {success:true,isFestivalAdvance:true,items:[],message:'Festival Advance keeps its existing repayment and penalty handling; regular-loan EMI month selection does not apply.'};
  const snapshot=epfLoanDueSnapshot_(memberKey,loan,asOfDate);
  const items=(snapshot.emiPenaltyMonths||[]).map(function(item){return {monthKey:String(item.monthKey),month:String(item.month||item.monthKey),dueDate:String(item.dueDate||''),unpaidAmount:Number(item.unpaidAmount)||0,pendingPenalty:Number(item.pendingPenalty)||0,status:String(item.status||'UNPAID')};});
  return {success:true,isFestivalAdvance:false,items:items,message:items.length?'Choose the oldest unpaid EMI month(s) covered by this bank receipt.':'No unpaid EMI month was found for this account and transaction date.'};
}

function epfFinanceGetBankReconciliation(token, status) {
  const admin=epfRequireAdmin_(token); epfFinanceEnsure_();
  const wanted = String(status || 'PENDING').trim().toUpperCase();
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  const rows = tables.records.filter(function (row) {
    return !wanted || String(epfReadCell_(row, 'Status') || '').trim().toUpperCase() === wanted;
  }).sort(function (a, b) {
    const da = epfFinanceDate_(epfReadCell_(a, 'Transaction Date')) || new Date(0);
    const db = epfFinanceDate_(epfReadCell_(b, 'Transaction Date')) || new Date(0);
    return db.getTime() - da.getTime() || Number(b._rowNumber || 0) - Number(a._rowNumber || 0);
  }).slice(0, 500).map(function (row) {
    const out = {};
    Object.keys(row).forEach(function (key) {
      if (key.charAt(0) === '_') return;
      out[key] = row[key] instanceof Date ? Utilities.formatDate(row[key], 'Asia/Kolkata', 'yyyy-MM-dd') : row[key];
    });
    return out;
  });
  return { success:true, rows:rows, message:rows.length ? '' : 'No bank statement rows are awaiting reconciliation.' };
}

function epfFinancePortalPaymentMatches_(bankRow, memberId, category) {
  const targetMember = String(memberId || '').trim();
  if (!targetMember || typeof epfPaymentTransactionHistory_ !== 'function' || typeof epfPaymentMatchResult_ !== 'function') return [];
  const history = epfPaymentTransactionHistory_(targetMember);
  const date = epfFinanceDate_(epfReadCell_(bankRow, 'Transaction Date'));
  const matched = epfPaymentMatchResult_(targetMember, {
    paymentType:category,
    paymentDate:date ? Utilities.formatDate(date, 'Asia/Kolkata', 'yyyy-MM-dd') : '',
    amount:Number(epfReadCell_(bankRow, 'Amount')) || 0,
    reference:String(epfReadCell_(bankRow, 'Reference') || '')
  }, '', history).matches;
  return matched.map(function (item) {
    return {
      intimationId:String(item.id || ''), source:String(item.source || ''), memberId:targetMember,
      paymentDate:String(item.date || ''), category:String(item.category || category),
      amount:Number(item.amount) || 0, totalAmount:Number(item.amount) || 0,
      loanAccountId:String(item.loanAccountId || ''), emiMonths:String(item.emiMonths || ''),
      status:String(item.status || 'NOT RECORDED'), reference:String(item.reference || ''),
      paymentMode:String(item.mode || ''), receiptNumber:String(item.receiptNumber || ''), reasons:item.reasons || []
    };
  });
}

function epfFinanceFindBankPortalMatches(token, reconciliationId, memberId, category) {
  const admin=epfRequireAdmin_(token); epfFinanceEnsure_();
  const tables=epfFinanceBankQueueTables_(admin.userId,false);
  const row = tables.records.find(function (item) {
    return String(epfReadCell_(item, 'Reconciliation ID') || '').trim() === String(reconciliationId || '').trim();
  });
  if (!row || epfNormalize_(epfReadCell_(row, 'Status')) !== 'pending') throw new Error('This bank row is no longer pending. Refresh the reconciliation list.');
  const id = String(memberId || '').trim(), type = String(category || '').trim();
  if (!id) throw new Error('Select a member before checking the member payment history.');
  return {success:true, reconciliationId:String(reconciliationId), memberId:id, category:type, matches:epfFinancePortalPaymentMatches_(row, id, type)};
}

function epfFinancePostBankLoanReceipt_(admin, row, memberId, loanAccountId, category, emiMonths) {
  const reconciliationId = String(epfReadCell_(row, 'Reconciliation ID') || '').trim();
  const paymentDate = epfFinanceDate_(epfReadCell_(row, 'Transaction Date'));
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  if (!reconciliationId || !paymentDate || amount <= 0) throw new Error('The bank row is missing a valid reconciliation ID, transaction date, or receipt amount.');
  const syntheticIntimationId = 'BANK-STATEMENT-' + reconciliationId;
  const bankReference = String(epfReadCell_(row, 'Reference') || epfReadCell_(row, 'Statement Row') || reconciliationId).trim();
  const details = {
    intimationId:syntheticIntimationId, loanAccountId:loanAccountId, paymentDate:paymentDate,
    amount:amount, paymentType:category, paymentMode:'Bank statement', reference:bankReference, emiMonths:epfLoanEmiMonthKeys_({emiMonths:emiMonths})
  };
  const receiptNumber = 'BANK-' + reconciliationId;
  const allocation = epfPostLoanPayment_(syntheticIntimationId, memberId, details, receiptNumber, admin.userId);
  return {allocation:allocation, receiptNumber:receiptNumber, transactionId:allocation.transactionId || ''};
}

function epfFinanceBankDisbursementPreview_(memberId, loanAccountId, transactionDate, amount) {
  const id=String(loanAccountId||'').trim(),member=String(memberId||'').trim(),date=epfFinanceDate_(transactionDate),value=Number(amount)||0;
  if(!id||!member||!date||!(value>0))throw new Error('Select the member and system loan account, with a valid bank disbursement date and amount.');
  const today=epfParseLoanDate_(new Date()),loanTable=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true);
  const loan=loanTable.records.find(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===id&&String(epfReadCell_(row,'Member ID')||'').trim()===member;});
  if(!loan||!epfLoanIsOpen_(loan))throw new Error('The bank disbursement must be linked to this member’s open system loan account. Complete the normal loan disbursement workflow first if no account exists.');
  if(!today||date.getTime()>today.getTime())throw new Error('A bank disbursement date cannot be in the future.');
  const sanctioned=Number(epfReadCell_(loan,'Loan Amount Sanctioned'))||0,disbursed=Number(epfReadCell_(loan,'Loan Amount Disbursed'))||0;
  const remaining=Math.max(0,sanctioned-disbursed);
  if(!(sanctioned>0)||remaining<=0.01)throw new Error('No approved sanctioned amount remains on this loan account. Record and approve the new sanction in Loan Processing before reconciling its bank disbursement.');
  const applicationId=String(epfReadCell_(loan,'Application ID')||'').trim();
  const application=applicationId?epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,false).records.find(function(row){return String(epfReadCell_(row,'Application ID')||'').trim()===applicationId;}):null;
  const cap=application&&!epfIsFestivalLoan_(application)?epfLoanPolicySpellCap_(application):(Math.max(0,Number(epfReadCell_(loan,'Special Loan Per Spell Cap'))||0)||500000);
  if(!epfIsFestivalLoan_(loan)&&value>cap+0.01)throw new Error('This disbursement exceeds the per-spell cap of ₹'+Number(cap).toLocaleString('en-IN')+'.');
  if(value>remaining+0.01)throw new Error('This disbursement exceeds the approved remaining sanction of ₹'+remaining.toLocaleString('en-IN')+'. Update the sanctioned terms through Loan Processing before reconciling it.');
  const priorSpell=Number(epfReadCell_(loan,'Disbursement Spell'))||(disbursed>0?1:0),spell=priorSpell+1;
  if(!epfIsFestivalLoan_(loan)&&spell>2)throw new Error('The system account has already used its two disbursement spells. A new application is required for any further sanction.');
  if(!epfIsFestivalLoan_(loan)&&spell===2){
    const firstDate=epfParseLoanDate_(epfReadCell_(loan,'Last Disbursement Date')||epfReadCell_(loan,'Disbursement Date')||epfReadCell_(loan,'Loan Availed Date'));
    const eligible=firstDate?epfAddLoanDays_(firstDate,EPF_SECOND_SPELL_WAIT_DAYS_):null;
    if(!eligible||today.getTime()<eligible.getTime()||date.getTime()<eligible.getTime())throw new Error('The next spell can be recorded only after 30 complete days from the prior disbursement. The eligible date is '+(eligible?Utilities.formatDate(eligible,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMM yyyy'):'unavailable')+'.');
  }
  return {loan:loan,loanTable:loanTable,application:application,applicationId:applicationId,amount:value,date:date,
    disbursed:disbursed,cumulative:Math.round((disbursed+value)*100)/100,remaining:Math.max(0,Math.round((remaining-value)*100)/100),
    principal:Math.max(0,Number(epfReadCell_(loan,'Outstanding Principal'))||Number(epfReadCell_(loan,'Principal Outstanding'))||0),
    interest:Math.max(0,Number(epfReadCell_(loan,'Outstanding Interest'))||0),penalty:Math.max(0,Number(epfReadCell_(loan,'Outstanding Penalty'))||0),spell:spell,cap:cap};
}

function epfFinanceFinalizeBankLoanDisbursement_(admin, row, txRecord) {
  const reconciliationId=String(epfReadCell_(txRecord,'Accounting Reference')||'').trim();
  const memberId=String(epfReadCell_(txRecord,'Member ID')||'').trim();
  const accountId=String(epfReadCell_(txRecord,'Loan Account ID')||'').trim();
  const transactionId=String(epfReadCell_(txRecord,'Transaction ID')||'').trim();
  const date=epfFinanceDate_(epfReadCell_(txRecord,'Transaction Date'));
  const amount=Number(epfReadCell_(txRecord,'Total Amount'))||0;
  if(!reconciliationId||!memberId||!accountId||!transactionId||!date||!(amount>0))throw new Error('The staged bank disbursement record is incomplete. Review this row before retrying.');
  const loans=epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS,['Outstanding Principal','Outstanding Interest','Outstanding Penalty','Outstanding As Of Date','Loan Amount Disbursed','Disbursement Spell','Disbursement Amount This Spell','First Disbursement Date','Last Disbursement Date','Disbursement Date','Second Spell Eligible Date','Refreshed Terms Notice Required']);
  const loan=loans.records.find(function(item){return String(epfReadCell_(item,'Loan Account ID')||'').trim()===accountId&&String(epfReadCell_(item,'Member ID')||'').trim()===memberId;});
  if(!loan)throw new Error('Loan account '+accountId+' was not found while completing the bank disbursement.');
  const oldDisbursed=Number(epfReadCell_(txRecord,'Previous Cumulative Disbursed'))||0,newDisbursed=Number(epfReadCell_(txRecord,'New Cumulative Disbursed'))||0;
  const oldPrincipal=Number(epfReadCell_(txRecord,'Previous Outstanding Principal'))||0,newPrincipal=Number(epfReadCell_(txRecord,'New Outstanding Principal'))||0;
  const currentDisbursed=Number(epfReadCell_(loan,'Loan Amount Disbursed'))||0,currentPrincipal=Number(epfReadCell_(loan,'Outstanding Principal')||epfReadCell_(loan,'Principal Outstanding'))||0;
  const alreadyApplied=Math.abs(currentDisbursed-newDisbursed)<0.01&&Math.abs(currentPrincipal-newPrincipal)<0.01;
  const unchangedSincePreview=Math.abs(currentDisbursed-oldDisbursed)<0.01&&Math.abs(currentPrincipal-oldPrincipal)<0.01;
  if(!alreadyApplied&&!unchangedSincePreview)throw new Error('The loan account changed after this bank row began posting. No current balance was overwritten; reconcile the account before retrying.');
  const spell=Number(epfReadCell_(txRecord,'Disbursement Spell'))||0;
  const firstDate=epfParseLoanDate_(epfReadCell_(txRecord,'First Disbursement Date'))||date;
  const secondEligible=epfParseLoanDate_(epfReadCell_(txRecord,'Second Spell Eligible Date'))||'';
  const interest=Number(epfReadCell_(txRecord,'New Outstanding Interest'))||0,penalty=Number(epfReadCell_(txRecord,'New Outstanding Penalty'))||0;
  const remaining=Number(epfReadCell_(txRecord,'Remaining Sanction After'))||0;
  epfSetRecordFields_(loans,loan,{'Loan Amount Disbursed':newDisbursed,'Disbursement Spell':spell,'Disbursement Amount This Spell':amount,'First Disbursement Date':firstDate,'Last Disbursement Date':date,'Disbursement Date':date,'Second Spell Eligible Date':spell===1?secondEligible:'','Outstanding Principal':newPrincipal,'Outstanding Interest':interest,'Outstanding Penalty':penalty,'Outstanding As Of Date':date,'Refreshed Terms Notice Required':'YES'});
  const applicationId=String(epfReadCell_(loan,'Application ID')||'').trim();
  if(applicationId){
    const apps=epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,['Application ID','Loan Account ID','Disbursement Status','Application Status','Disbursement Date','Last Disbursement Date','Disbursement Amount This Spell','Disbursement Spell','Total Disbursed Amount','Remaining Sanctioned Amount','Second Spell Eligible Date']);
    const application=apps.records.find(function(item){return String(epfReadCell_(item,'Application ID')||'').trim()===applicationId;});
    if(application){const sanctioned=Number(epfReadCell_(application,'Sanctioned Amount')||epfReadCell_(loan,'Loan Amount Sanctioned'))||0;epfSetRecordFields_(apps,application,{'Loan Account ID':accountId,'Disbursement Status':'DISBURSED','Application Status':'DISBURSED','Disbursement Date':date,'Last Disbursement Date':date,'Disbursement Amount This Spell':amount,'Disbursement Spell':spell,'Total Disbursed Amount':newDisbursed,'Remaining Sanctioned Amount':Math.max(0,Math.round((sanctioned-newDisbursed)*100)/100),'Second Spell Eligible Date':spell===1?secondEligible:''});}
  }
  epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':transactionId,'Loan Account ID':accountId,'Application ID':applicationId,'Member ID':memberId,'Loan Type':epfReadCell_(loan,'Loan Type')||'','Entry Type':'DISBURSEMENT','Transaction Date':date,'Principal Disbursed':amount,'Principal Repaid':0,'Interest Paid':0,'Penalty Assessed':0,'Penalty Paid':0,'Total Amount':amount,'Outstanding Principal After':newPrincipal,'Outstanding Interest After':interest,'Outstanding Penalty After':penalty,'Receipt Number':'BANK-'+reconciliationId,'Payment Mode':'Bank statement','Bank/UPI Reference':String(epfReadCell_(row,'Reference')||reconciliationId),'Verification Status':'VERIFIED','Verified By':admin.userId,'Remarks':'Bank reconciliation disbursement: '+reconciliationId+' · account balance updated from accepted statement row.'},true);
  const txTable=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,true),currentTx=txTable.records.find(function(item){return String(epfReadCell_(item,'Transaction ID')||'').trim()===transactionId;});
  if(currentTx)epfSetRecordFields_(txTable,currentTx,{'Accounting Status':'POSTED','Verification Status':'VERIFIED'});
  return {transactionId:transactionId,newLoanAccountId:accountId,amount:amount,principalAfter:newPrincipal,spell:spell,remainingSanction:remaining,alreadyPosted:alreadyApplied};
}

function epfFinancePostBankLoanDisbursement_(admin, row, memberId, loanAccountId) {
  const lock=LockService.getScriptLock();lock.waitLock(15000);
  try {
    const reconciliationId=String(epfReadCell_(row,'Reconciliation ID')||'').trim(),marker='Bank reconciliation disbursement: '+reconciliationId;
    if(!reconciliationId)throw new Error('The bank row has no reconciliation ID.');
    const txTable=epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,['Transaction ID','Loan Account ID','Member ID','Transaction Date','Transaction Type','Principal Amount','Interest Amount','Penalty Amount','Penalty Due','Total Amount','Receipt Number','Payment Mode','Bank/UPI Reference','Verification Status','Verified By','Remarks','Accounting Status','Accounting Reference','New Outstanding Principal','New Outstanding Interest','New Outstanding Penalty','Disbursement Spell','Previous Cumulative Disbursed','New Cumulative Disbursed','Previous Outstanding Principal','Remaining Sanction After','First Disbursement Date','Second Spell Eligible Date']);
    const prior=txTable.records.find(function(tx){return String(epfReadCell_(tx,'Remarks')||'').indexOf(marker)>=0;});
    if(prior&&epfNormalize_(epfReadCell_(prior,'Accounting Status'))!=='posting')return {transactionId:String(epfReadCell_(prior,'Transaction ID')||''),newLoanAccountId:String(epfReadCell_(prior,'Loan Account ID')||loanAccountId),amount:Number(epfReadCell_(prior,'Total Amount'))||0,alreadyPosted:true};
    if(prior){const recovered=epfFinanceFinalizeBankLoanDisbursement_(admin,row,prior);recovered.alreadyPosted=true;return recovered;}
    const plan=epfFinanceBankDisbursementPreview_(memberId,loanAccountId,epfReadCell_(row,'Transaction Date'),epfReadCell_(row,'Amount'));
    const transactionId=epfNewId_('LTX'),newPrincipal=Math.round((plan.principal+plan.amount)*100)/100;
    const firstDate=epfParseLoanDate_(epfReadCell_(plan.loan,'First Disbursement Date')||epfReadCell_(plan.loan,'Disbursement Date'))||plan.date;
    const secondEligible=plan.spell===1&&plan.remaining>0?epfAddLoanDays_(plan.date,EPF_SECOND_SPELL_WAIT_DAYS_):'';
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,{'Transaction ID':transactionId,'Loan Account ID':loanAccountId,'Member ID':memberId,'Transaction Date':plan.date,'Transaction Type':'Loan Disbursement','Principal Amount':plan.amount,'Interest Amount':0,'Penalty Amount':0,'Penalty Due':0,'Total Amount':plan.amount,'Receipt Number':'BANK-'+reconciliationId,'Payment Mode':'Bank statement','Bank/UPI Reference':String(epfReadCell_(row,'Reference')||reconciliationId),'Verification Status':'PENDING','Verified By':admin.userId,'Remarks':marker+' · bank-statement import; account ID retained for history.','Accounting Status':'POSTING','Accounting Reference':reconciliationId,'New Outstanding Principal':newPrincipal,'New Outstanding Interest':plan.interest,'New Outstanding Penalty':plan.penalty,'Disbursement Spell':plan.spell,'Previous Cumulative Disbursed':plan.disbursed,'New Cumulative Disbursed':plan.cumulative,'Previous Outstanding Principal':plan.principal,'Remaining Sanction After':plan.remaining,'First Disbursement Date':firstDate,'Second Spell Eligible Date':secondEligible});
    const transaction=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,true).records.find(function(tx){return String(epfReadCell_(tx,'Transaction ID')||'').trim()===transactionId;});
    if(!transaction)throw new Error('The bank disbursement transaction was not staged. Refresh this row before retrying.');
    return epfFinanceFinalizeBankLoanDisbursement_(admin,row,transaction);
  } finally {lock.releaseLock();}
}

function epfFinanceMarkPortalIntimationBankReconciled_(intimationId, memberId, bankRowId, loanTransactionId, adminUserId) {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Intimation ID','Member ID','Verification Status','Verified By','Verification Date','Verification Remarks']);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID') || '').trim() === String(intimationId || '').trim(); });
  if (!record || String(epfReadCell_(record, 'Member ID') || '').trim() !== String(memberId || '').trim()) throw new Error('The matched member payment intimation changed before bank reconciliation. Refresh and review the row.');
  const status = epfNormalize_(epfReadCell_(record, 'Verification Status'));
  if (status === 'verified') throw new Error('The matched member payment is already verified. Choose the portal record or mark both only if these were separate payments.');
  if (status !== 'pending') throw new Error('The matched member payment is no longer pending. Refresh the reconciliation queue.');
  epfSetRecordFields_(table, record, {
    'Verification Status':'BANK_RECONCILED', 'Verified By':adminUserId, 'Verification Date':new Date(),
    'Verification Remarks':'The bank statement was selected as the payment source (reconciliation ' + bankRowId + '). The member-submitted intimation was not posted separately. Loan transaction: ' + loanTransactionId + '.'
  });
  const allocationTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, ['Intimation ID','Accounting Status','Accounting Reference','Remarks']);
  const allocation = allocationTable.records.find(function (row) { return String(epfReadCell_(row, 'Intimation ID') || '').trim() === String(intimationId || '').trim(); });
  if (allocation) epfSetRecordFields_(allocationTable, allocation, {
    'Accounting Status':'BANK_RECONCILED', 'Accounting Reference':loanTransactionId,
    'Remarks':'Bank statement reconciliation ' + bankRowId + ' was selected as the source; no duplicate member-intimation receipt was posted.'
  });
}

function epfFinanceReconcileBankRows(token, updates) {
  const admin = epfRequireAdmin_(token); epfFinanceEnsure_();
  const list = Array.isArray(updates) ? updates.slice(0, 200) : [];
  if (!list.length) throw new Error('Select at least one bank statement row to reconcile.');
  const review = epfFinanceBankQueueTables_(admin.userId, false);
  const vouchers = epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS, true);
  const allowedCategories = ['Loan EMI','Part Payment of Loan','Foreclosure of Loan Account','Loan Disbursement','Share Contribution','Share Fee','Loan Processing Fee','Membership Fee','Penalty','Interest','FD Received from Member','Society FD / Investment','Other Receipt','Other Payment'];
  const seenReconciliationIds = {};
  const memberRows = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const loanRows = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
  const validatedLoanAccounts = {};
  const ledgerRows = epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS, true).records;
  const ledgerNames = ledgerRows.map(function (r) { return epfNormalize_(epfReadCell_(r, 'Ledger Name')); });
  // Validate every selected row before writing any of them, so a bad selection
  // cannot leave a partially accepted batch behind.
  list.forEach(function (item) {
    const id=String(item.reconciliationId||'').trim();
    if(!id||seenReconciliationIds[id])throw new Error('A statement row is selected more than once. Refresh the queue and select each row once.');
    seenReconciliationIds[id]=true;
    const row=review.records.find(function(r){return String(epfReadCell_(r,'Reconciliation ID')||'').trim()===id;});
    if(!row||epfNormalize_(epfReadCell_(row,'Status'))!=='pending')throw new Error('Bank reconciliation row '+id+' is no longer pending. Refresh the queue.');
    const memberId=String(item.memberId||'').trim(), ledgerName=String(item.ledgerName||'').trim(), entryClass=String(item.entryClass||'').trim(), category=String(item.category||'').trim(), loanAccountId=String(item.loanAccountId||'').trim();
    const decision=String(item.reconciliationDecision||'').trim().toUpperCase(), matchedId=String(item.matchedIntimationId||'').trim();
    if(!ledgerName||ledgerNames.indexOf(epfNormalize_(ledgerName))<0)throw new Error('Choose a ledger from Finance Ledger Map for row '+id+'.');
    const selectedLedger=ledgerRows.find(function(r){return epfNormalize_(epfReadCell_(r,'Ledger Name'))===epfNormalize_(ledgerName);}), mappedMemberId=String(selectedLedger&&epfReadCell_(selectedLedger,'Member ID')||'').trim();
    if(memberId&&(!mappedMemberId||!epfMemberIdMatches_(mappedMemberId,memberId)))throw new Error('Ledger '+ledgerName+' is not mapped to selected member '+memberId+'. Choose that member’s mapped ledger or update Finance Ledger Map first.');
    if(!memberId&&mappedMemberId)throw new Error('Ledger '+ledgerName+' is mapped to member '+mappedMemberId+'. Select that member before accepting this row.');
    if(!/^(Receipt|Payment)$/i.test(entryClass))throw new Error('Select Receipt or Payment for row '+id+'.');
    if(allowedCategories.indexOf(category)<0)throw new Error('Select a transaction category from the list for row '+id+'.');
    const paymentMatches=memberId?epfFinancePortalPaymentMatches_(row,memberId,category):[];
    if(paymentMatches.length){
      if(['BANK_ONLY','PORTAL_ONLY','BOTH_SEPARATE'].indexOf(decision)<0)throw new Error('A similar member payment record was found for bank row '+id+'. Check the match, select whether to use the portal record, the bank row, or both as separate payments, then retry.');
      if(!matchedId||!paymentMatches.some(function(match){return match.intimationId===matchedId;}))throw new Error('Select the matching member payment record for bank row '+id+'.');
      if(decision==='BOTH_SEPARATE'&&String(item.decisionReason||'').trim().length<12)throw new Error('For row '+id+', explain in at least 12 characters why the portal and bank records are two separate payments.');
    }else if(matchedId||decision==='PORTAL_ONLY'||decision==='BOTH_SEPARATE'){
      throw new Error('The selected portal payment no longer matches the member and available bank details for row '+id+'. Refresh the match before retrying.');
    }
    const direction=epfNormalize_(epfReadCell_(row,'Statement Debit/Credit')), normalizedClass=entryClass.toLowerCase()==='receipt'?'Receipt':'Payment';
    if((direction==='credit'&&normalizedClass!=='Receipt')||(direction==='debit'&&normalizedClass!=='Payment'))throw new Error('The Receipt/Payment selection conflicts with the statement direction on row '+id+'.');
    if(memberId&&memberRows.filter(function(m){return epfMemberIdMatches_(epfReadCell_(m,'Member ID'),memberId);}).length!==1)throw new Error('Member ID '+memberId+' does not identify exactly one Members row.');
    const key=epfNormalize_(category), needsLoan=/loanemi|partpayment|foreclosure|loandisbursement/.test(key);
    if(needsLoan&&(!memberId||!loanAccountId))throw new Error('Select the member and system loan account for '+category+' on row '+id+'.');
    if(/sharecontribution|sharefee/.test(key)&&!memberId)throw new Error('Select the member for '+category+' on row '+id+'.');
    if(/fdreceivedfrommember|loanprocessingfee|membershipfee/.test(key)&&!memberId)throw new Error('Select the member for '+category+' on row '+id+'.');
    if((/loanemi|partpayment|foreclosure|sharecontribution|sharefee/.test(key))&&normalizedClass!=='Receipt')throw new Error(category+' must be a bank Receipt.');
    if((/fdreceivedfrommember|loanprocessingfee|membershipfee|penalty/.test(key))&&normalizedClass!=='Receipt')throw new Error(category+' must be a bank Receipt.');
    if(key==='loandisbursement'&&normalizedClass!=='Payment')throw new Error('Loan disbursement must be a bank Payment.');
    if(loanAccountId&&!loanRows.some(function(l){return String(epfReadCell_(l,'Loan Account ID')||'').trim()===loanAccountId&&String(epfReadCell_(l,'Member ID')||'').trim()===memberId;}))throw new Error('Loan account '+loanAccountId+' does not belong to the selected member.');
    const loanPaymentCategory=['loanemi','partpaymentofloan','foreclosureofloanaccount'].indexOf(key)>=0;
    const selectedMatch=paymentMatches.find(function(match){return match.intimationId===matchedId;});
    if(loanPaymentCategory&&selectedMatch&&decision==='PORTAL_ONLY'){
      if(String(selectedMatch.loanAccountId||'').trim()!==loanAccountId)throw new Error('The selected portal payment is linked to a different loan account. Choose the correct loan account, use the bank row, or mark both only if they are separate payments.');
      if(epfNormalize_(selectedMatch.status)==='pending'&&Math.abs(Number(selectedMatch.amount||0)-(Number(epfReadCell_(row,'Amount'))||0))>0.01)throw new Error('The portal payment amount does not match this bank row. Select the bank row as the source or record both only if they are separate payments.');
    }
    if(loanPaymentCategory&&selectedMatch&&decision==='BANK_ONLY'&&epfNormalize_(selectedMatch.status)==='verified')throw new Error('This matched loan payment is already verified. Select the portal record, or choose both only when the bank row is a separate payment.');
    const loanDisbursementCategory=key==='loandisbursement';
    if((loanPaymentCategory&&normalizedClass==='Receipt')||loanDisbursementCategory){
      if (validatedLoanAccounts[loanAccountId]) throw new Error('Select at most one loan movement for a given account per acceptance batch. Accept that account’s statement rows in date order, one at a time, so each row uses the balance from the previous movement.');
      validatedLoanAccounts[loanAccountId] = true;
    }
    if(loanPaymentCategory && normalizedClass === 'Receipt') {
      if (!(decision === 'PORTAL_ONLY' && selectedMatch && epfNormalize_(selectedMatch.status) === 'verified')) {
        const monthSelection=decision==='PORTAL_ONLY'&&selectedMatch?selectedMatch.emiMonths:item.emiMonths;
        epfLoanPaymentAllocation_(memberId, {
          intimationId:'BANK-STATEMENT-' + id, loanAccountId:loanAccountId,
          paymentDate:epfFinanceDate_(epfReadCell_(row, 'Transaction Date')),
          amount:Number(epfReadCell_(row, 'Amount')) || 0, paymentType:category, emiMonths:monthSelection
        });
      }
    }
    if(loanDisbursementCategory)epfFinanceBankDisbursementPreview_(memberId,loanAccountId,epfReadCell_(row,'Transaction Date'),epfReadCell_(row,'Amount'));
  });
  let saved = 0, linkedPortal = 0, financeVouchers = 0, loanRepaymentsPosted = 0, loanDisbursementsPosted=0;
  const processingList = list.slice().sort(function (a, b) {
    const rowA = review.records.find(function (record) { return String(epfReadCell_(record, 'Reconciliation ID') || '').trim() === String(a.reconciliationId || '').trim(); });
    const rowB = review.records.find(function (record) { return String(epfReadCell_(record, 'Reconciliation ID') || '').trim() === String(b.reconciliationId || '').trim(); });
    return (epfFinanceDate_(rowA && epfReadCell_(rowA, 'Transaction Date')) || new Date(0)) - (epfFinanceDate_(rowB && epfReadCell_(rowB, 'Transaction Date')) || new Date(0));
  });
  processingList.forEach(function (item) {
    const id = String(item.reconciliationId || '').trim();
    const row = review.records.find(function (record) { return String(epfReadCell_(record, 'Reconciliation ID') || '').trim() === id; });
    if (!row) throw new Error('Bank reconciliation row ' + id + ' was not found. Refresh the queue.');
    if (epfNormalize_(epfReadCell_(row, 'Status')) !== 'pending') throw new Error('Bank reconciliation row ' + id + ' has already been classified. Refresh the queue.');
    const memberId = String(item.memberId || '').trim();
    const ledgerName = String(item.ledgerName || '').trim();
    const loanAccountId = String(item.loanAccountId || '').trim();
    const entryClass = String(item.entryClass || '').trim();
    const category = String(item.category || '').trim();
    const decision = String(item.reconciliationDecision || '').trim().toUpperCase() || 'BANK_ONLY';
    const matchedIntimationId = String(item.matchedIntimationId || '').trim();
    if (!ledgerName) throw new Error('Choose the account ledger for reconciliation row ' + id + '.');
    if (!String(epfReadCell_(row, 'Bank Ledger Name') || '').trim()) throw new Error('The bank ledger is missing for reconciliation row ' + id + '. Reimport it and select a bank ledger.');
    if (!/^(Receipt|Payment)$/i.test(entryClass)) throw new Error('Choose Receipt or Payment for reconciliation row ' + id + '.');
    if (!category) throw new Error('Enter the receipt/payment category for reconciliation row ' + id + '.');
    if (memberId) {
      const matches = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.filter(function (member) { return epfMemberIdMatches_(epfReadCell_(member, 'Member ID'), memberId); });
      if (matches.length !== 1) throw new Error('Member ID ' + memberId + ' does not identify exactly one Members row.');
    }
    const normalizedClass = entryClass.toLowerCase() === 'receipt' ? 'Receipt' : 'Payment';
    const direction = epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit'));
    if ((direction === 'credit' && normalizedClass !== 'Receipt') || (direction === 'debit' && normalizedClass !== 'Payment')) throw new Error('The selected Receipt/Payment type conflicts with the statement debit/credit direction on row ' + id + '.');
    const categoryKey = epfNormalize_(category);
    const loanCategory = /loanemi|partpayment|foreclosure|loandisbursement/.test(categoryKey);
    if (loanCategory && (!memberId || !loanAccountId)) throw new Error('Select the member and system loan account for ' + category + ' on row ' + id + '.');
    if (/sharecontribution|sharefee/.test(categoryKey) && !memberId) throw new Error('Select the member for a share transaction on row ' + id + '.');
    if (categoryKey === epfNormalize_('Loan Disbursement') && normalizedClass !== 'Payment') throw new Error('Loan disbursement must be classified as a bank Payment.');
    if ((/loanemi|partpayment|foreclosure|sharecontribution|sharefee/.test(categoryKey)) && normalizedClass !== 'Receipt') throw new Error(category + ' must be classified as a bank Receipt.');
    if (loanAccountId) {
      const account = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.find(function (loan) { return String(epfReadCell_(loan, 'Loan Account ID') || '').trim() === loanAccountId; });
      if (!account || String(epfReadCell_(account, 'Member ID') || '').trim() !== memberId) throw new Error('Loan account ' + loanAccountId + ' does not belong to the selected member.');
    }
    if (ledgerNames.indexOf(epfNormalize_(ledgerName)) < 0) throw new Error('Choose an account ledger from the Finance Ledger Map dropdown. Map the ledger first if it is not listed.');
    const portalMatches = memberId ? epfFinancePortalPaymentMatches_(row, memberId, category) : [];
    const portalMatch = portalMatches.find(function (match) { return match.intimationId === matchedIntimationId; });
    if (portalMatches.length && !portalMatch) throw new Error('A similar member payment record is now present for row ' + id + '. Recheck the match and choose one record or both as separate payments.');
    const decisionReason = String(item.decisionReason || '').trim();
    if (decision === 'PORTAL_ONLY') {
      if (!portalMatch) throw new Error('Choose a matching member intimation before linking this bank row to the portal record.');
      const pendingPortal = epfNormalize_(portalMatch.status) === 'pending';
      const loanRepaymentCategory = ['loanemi','partpaymentofloan','foreclosureofloanaccount'].indexOf(categoryKey) >= 0;
      if (loanRepaymentCategory && pendingPortal) {
        if (String(portalMatch.loanAccountId || '').trim() !== loanAccountId) throw new Error('The member payment is linked to a different loan account. Refresh the match and choose the correct account.');
        if (Math.abs(Number(portalMatch.amount || 0) - (Number(epfReadCell_(row, 'Amount')) || 0)) > 0.01) throw new Error('The portal payment amount differs from the bank row. Use the bank row or choose both only if these were separate payments.');
        const verified = epfBpFrom_(id, function () { return epfReviewPaymentIntimation(token, matchedIntimationId, 'VERIFIED', 'Verified against bank reconciliation row ' + id + '.', 'INTIMATION', category); });
        if (!verified || !verified.success) throw new Error(verified && verified.message || 'The matched loan payment could not be verified through the payment workflow.');
      }
      epfFinanceSetBankReconciliationRecord_(review, row, {
        'Counterparty Ledger Name':ledgerName, 'Member ID':memberId, 'Receipt / Payment':normalizedClass,
        'Receipt / Payment Category':category, 'Loan Account ID':loanAccountId, 'Status':pendingPortal&&!(loanRepaymentCategory)?'MATCHED_PORTAL_PENDING':'MATCHED_PORTAL',
        'Reviewed By':admin.userId, 'Reviewed At':new Date(), 'Reconciliation Decision':'PORTAL_ONLY',
        'Matched Portal Intimation ID':matchedIntimationId,
        'Decision Reason':decisionReason || 'Bank statement row linked to the member-submitted payment; do not create a second finance voucher.',
        'Notes':'Linked to member payment intimation ' + matchedIntimationId + '; no second finance voucher was created.' + (loanRepaymentCategory&&pendingPortal?' The existing loan repayment workflow posted the interest/principal split.':'')
      });
      saved++; linkedPortal++;
      return;
    }
    if (decision === 'BOTH_SEPARATE' && (!portalMatch || decisionReason.length < 12)) throw new Error('Confirm a matching member intimation and enter a specific reason before recording both as separate payments.');
    const loanRepaymentCategory = ['loanemi','partpaymentofloan','foreclosureofloanaccount'].indexOf(categoryKey) >= 0;
    let loanPosting = null,loanDisbursementPosting=null;
    if (loanRepaymentCategory) {
      loanPosting = epfFinancePostBankLoanReceipt_(admin, row, memberId, loanAccountId, category, item.emiMonths);
      loanRepaymentsPosted++;
      if (decision === 'BANK_ONLY' && portalMatch && epfNormalize_(portalMatch.status) === 'pending') {
        epfFinanceMarkPortalIntimationBankReconciled_(matchedIntimationId, memberId, id, loanPosting.transactionId, admin.userId);
      }
    }
    if(categoryKey==='loandisbursement'){
      loanDisbursementPosting=epfFinancePostBankLoanDisbursement_(admin,row,memberId,loanAccountId);
      loanDisbursementsPosted++;
    }
    let reconciliationNotes = String(item.notes || '').trim();
    if (loanPosting) reconciliationNotes += (reconciliationNotes ? ' | ' : '') + 'Loan account posting ' + loanPosting.transactionId + ': interest ₹' + Number(loanPosting.allocation.interestPaid || 0).toLocaleString('en-IN') + ', penalty ₹' + Number(loanPosting.allocation.penaltyPaid || 0).toLocaleString('en-IN') + ', principal ₹' + Number(loanPosting.allocation.principalPaid || 0).toLocaleString('en-IN') + '; principal remaining ₹' + Number(loanPosting.allocation.outstandingPrincipal || 0).toLocaleString('en-IN');
    if(loanDisbursementPosting)reconciliationNotes+=(reconciliationNotes?' | ':'')+'Loan disbursement '+loanDisbursementPosting.transactionId+' updated system account '+loanDisbursementPosting.newLoanAccountId+': spell '+loanDisbursementPosting.spell+', amount ₹'+Number(loanDisbursementPosting.amount||0).toLocaleString('en-IN')+', principal after ₹'+Number(loanDisbursementPosting.principalAfter||0).toLocaleString('en-IN')+', remaining sanctioned ₹'+Number(loanDisbursementPosting.remainingSanction||0).toLocaleString('en-IN');
    const reviewValues = {
      'Counterparty Ledger Name':ledgerName, 'Member ID':memberId, 'Receipt / Payment':normalizedClass,
      'Receipt / Payment Category':category, 'Loan Account ID':loanAccountId, 'Status':'ACCEPTED_FINANCE', 'Reviewed By':admin.userId,
      'Reviewed At':new Date(), 'Notes':reconciliationNotes,
      'Reconciliation Decision':decision, 'Matched Portal Intimation ID':portalMatch ? matchedIntimationId : '',
      'Decision Reason':portalMatch ? (decisionReason || (decision === 'BANK_ONLY' ? 'Administrator selected the bank statement as the finance source for this matched date/type.' : '')) : ''
    };
    const voucherKey = String(epfReadCell_(row, 'Voucher Key') || '').trim();
    const amount = Number(epfReadCell_(row, 'Amount')) || 0, bankLedger = String(epfReadCell_(row, 'Bank Ledger Name') || '').trim();
    const transactionDate = epfFinanceDate_(epfReadCell_(row, 'Transaction Date'));
    const base = { 'Voucher Type':normalizedClass, 'Date':transactionDate || epfReadCell_(row, 'Transaction Date'), 'Voucher Number':epfReadCell_(row, 'Reference') || epfReadCell_(row, 'Statement Row'), 'Amount':amount, 'Reference':epfReadCell_(row, 'Reference') || '', 'Narration':epfReadCell_(row, 'Narration') || '', 'Import Batch':epfReadCell_(row, 'Import Batch') || '', 'Imported At':new Date(), 'Bank Ledger Name':bankLedger, 'Receipt / Payment':normalizedClass, 'Receipt / Payment Category':category };
    let counterVoucher = vouchers.records.find(function (record) { return String(epfReadCell_(record, 'Voucher Key') || '').trim() === voucherKey; });
    if (counterVoucher) {
      epfSetRecordFields_(vouchers, counterVoucher, Object.assign({}, base, {'Ledger Name':ledgerName,'Member ID':memberId,'Loan Account ID':loanAccountId,'DrCr':normalizedClass === 'Receipt' ? 'Cr' : 'Dr'}));
    } else {
      epfAppendRecord_(EPF_FINANCE_SHEETS_.VOUCHERS, Object.assign({}, base, {'Ledger Name':ledgerName,'Member ID':memberId,'Loan Account ID':loanAccountId,'DrCr':normalizedClass === 'Receipt' ? 'Cr' : 'Dr','Voucher Key':voucherKey}));
    }
    const bankVoucherKey = voucherKey + '|BANK';
    if (!vouchers.records.some(function (record) { return String(epfReadCell_(record, 'Voucher Key') || '').trim() === bankVoucherKey; })) {
      epfAppendRecord_(EPF_FINANCE_SHEETS_.VOUCHERS, Object.assign({}, base, {'Ledger Name':bankLedger,'Member ID':'','Loan Account ID':'','DrCr':normalizedClass === 'Receipt' ? 'Dr' : 'Cr','Voucher Key':bankVoucherKey}));
    }
    epfFinanceSetBankReconciliationRecord_(review, row, reviewValues);
    saved++; financeVouchers++;
  });
  const batchIds=Array.from(new Set(list.map(function(item){const row=review.records.find(function(record){return String(epfReadCell_(record,'Reconciliation ID')||'').trim()===String(item.reconciliationId||'').trim();});return row?String(epfReadCell_(row,'Import Batch')||'').trim():'';}).filter(Boolean)));
  epfFinanceRefreshBankUploadLog_(review.archive,batchIds);
  SpreadsheetApp.flush();
  return { success:true, saved:saved, linkedPortal:linkedPortal, financeVouchers:financeVouchers, loanRepaymentsPosted:loanRepaymentsPosted, loanDisbursementsPosted:loanDisbursementsPosted, message:saved + ' bank row(s) reviewed: ' + financeVouchers + ' recorded as finance voucher pairs; ' + linkedPortal + ' linked to member payment intimations. ' + loanRepaymentsPosted + ' loan repayment row(s) updated operational loan balances using interest, then penalty, then principal allocation; '+loanDisbursementsPosted+' bank disbursement(s) updated the selected system loan account, latest disbursement date, spell and remaining sanction. Recording both as separate payments leaves the member intimation unchanged.' };
}

/* Build a conservative lookup from the separate Tally bridge.  A Member ID is
 * only filled when the ledger/GUID/alias (or an exact unique member name) maps
 * to one portal member.  Non-member ledgers are intentionally left blank. */
function epfFinanceMemberSnapshotLookup_() {
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records, byId = {}, byName = {};
  members.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim(); if (id) byId[epfNormalize_(id)] = row;
    ['Full Name','Member Name','Name'].forEach(function (field) { const value = String(epfReadCell_(row, field) || '').trim(); if (value) (byName[epfNormalize_(value)] || (byName[epfNormalize_(value)] = [])).push(row); });
  });
  const byLedger = {}, byGuid = {}, byAlias = {};
  function add(map, key, id) {
    const normalized = epfNormalize_(key), memberId = String(id || '').trim(); if (!normalized || !memberId) return;
    (map[normalized] || (map[normalized] = [])).push(memberId);
  }
  const linked = epfFinanceLinkedSpreadsheetInfo_();
  if (linked) try {
    const ss = epfOpenById_(linked.id);
    ss.getSheets().forEach(function (sheet) {
      const name = epfNormalize_(sheet.getName()); if (name !== epfNormalize_('Member Ledger Map') && name !== epfNormalize_('Member FD Register')) return;
      const values = sheet.getDataRange().getDisplayValues(); if (values.length < 2) return;
      const headerInfo = epfFinanceFindHeaderRow_(values, ['Tally Ledger Name']) || {headers:values[0], start:1};
      const headers = headerInfo.headers, rows = values.slice(headerInfo.start), ix = function (aliases) { return epfFinanceHeader_(headers, aliases); };
      const ledger = ix(['Tally Ledger Name','Ledger Name','Member Ledger']), guid = ix(['Tally GUID','Ledger GUID','GUID']), alias = ix(['Tally Alias','Alias','Mobile Number']), member = ix(['Portal Member ID','Member ID','Member Number','Member No']);
      if (member < 0) return;
      rows.forEach(function (row) { const id = String(row[member] || '').trim(); if (!id) return; if (ledger >= 0) add(byLedger, row[ledger], id); if (guid >= 0) add(byGuid, row[guid], id); if (alias >= 0) add(byAlias, row[alias], id); });
    });
  } catch (ignore) {}
  return {members:members, byId:byId, byName:byName, byLedger:byLedger, byGuid:byGuid, byAlias:byAlias};
}

function epfFinanceUniqueMappedMember_(map, value) {
  const list = (map[epfNormalize_(value)] || []).filter(function (id, index, all) { return all.indexOf(id) === index; });
  return list.length === 1 ? list[0] : '';
}

function epfFinanceSnapshotNumber_(value, integer) {
  const text = String(value == null ? '' : value).replace(/,/g,'').replace(/[₹ ]/g,'').trim();
  if (!text) return null;
  const number = Number(text); if (!isFinite(number) || number < 0 || (integer && !Number.isInteger(number))) return NaN;
  return number;
}

function epfFinanceSnapshotDateText_(value) {
  const date = epfFinanceDate_(value); return date ? Utilities.formatDate(date, 'Asia/Kolkata', 'yyyy-MM-dd') : '';
}

function epfFinancePreviewMemberSnapshotBridge(token, encoded, fileName, sheetName, options) {
  const admin = epfRequireAdmin_(token), opts = options || {}, name = String(fileName || 'Member closing snapshot.xlsx').trim();
  if (!/\.(xls|xlsx|csv)$/i.test(name)) throw new Error('Choose a .xls, .xlsx, or .csv member snapshot.');
  const selectedSheet = String(sheetName || '');
  const parsed = epfFinanceReadUploadedTable_(token, encoded, name, selectedSheet, 30000), rows = parsed.rows || [];
  if (rows.length < 2) throw new Error('The selected worksheet needs a heading row and at least one member row. ' + epfFinanceHeaderErrorLocation_(name, selectedSheet));
  const headers = rows[0].map(function (h) { return String(h || '').trim(); }), dataRows = rows.slice(1), index = function (aliases) { return epfFinanceHeader_(headers, aliases); };
  const ix = {
    memberId:index(['Member ID','Portal Member ID','Member Number','Member No','Member']), ledger:index(['Tally Ledger Name','Ledger Name','Member Ledger','Account Name']), guid:index(['Tally GUID','Ledger GUID','GUID']), alias:index(['Tally Alias','Alias','Mobile Number']), memberName:index(['Member Name','Full Name','Tally Mailing Name','Name']), accountType:index(['Account Type','Member Ledger Role','Member FD / Deposit Type']), group:index(['Tally Group Name','Tally Parent Group','Group Name']),
    shares:index(['Opening Share Balance','Closing Share Balance','Share Balance','Opening Shares','Shares','Number of Shares']), sharesDate:index(['Opening Share Balance As Of Date','Share Balance As Of Date','Share Opening Balance Date','Share As Of Date']), loan:index(['Loan Outstanding Balance','Closing Loan Outstanding','Loan Outstanding','Outstanding Principal','Outstanding Balance','Loan Balance']), loanDate:index(['Loan Outstanding As Of Date','Loan Balance As On Date','Loan As Of Date','Outstanding As Of Date']), latestLoan:index(['Date of Latest Loan Availed','Latest Loan Date','Date of Last Loan','Latest Advance Released Date','Date of Latest Advance Released']), sourceBalance:index(['Source Balance','Balance as of 30-Sep-2026','Balance as of 30 Sep 2026','Closing Balance'])
  };
  if (ix.memberId < 0 && ix.ledger < 0 && ix.memberName < 0) throw new Error('Member snapshot needs Member ID, Tally Ledger Name, or Member Name for matching. ' + epfFinanceHeaderErrorLocation_(name, selectedSheet));
  if (ix.shares < 0 && ix.loan < 0 && ix.latestLoan < 0) throw new Error('Member snapshot needs Opening Share Balance, Loan Outstanding Balance, or Date of Latest Loan Availed headings. ' + epfFinanceHeaderErrorLocation_(name, selectedSheet));
  const defaultDate = epfFinanceDate_(opts.asOfDate) || new Date(2026, 8, 30), batch = epfNewId_('SNAPREVIEW'), built = [], skipped = [];
  // Most snapshot workbooks already contain Portal Member ID. Avoid opening
  // every sheet in the linked Tally workbook in that common case; the linked
  // lookup is only needed when a row has to be matched by ledger/GUID/alias.
  const needsLinkedLookup = dataRows.some(function (row) {
    const id = ix.memberId >= 0 ? String(row[ix.memberId] || '').trim() : '';
    return !id && ((ix.ledger >= 0 && String(row[ix.ledger] || '').trim()) || (ix.guid >= 0 && String(row[ix.guid] || '').trim()) || (ix.alias >= 0 && String(row[ix.alias] || '').trim()));
  });
  let lookup;
  if (needsLinkedLookup) lookup = epfFinanceMemberSnapshotLookup_();
  else {
    const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records, byName = {};
    members.forEach(function (member) { ['Full Name','Member Name','Name'].forEach(function (field) { const value = String(epfReadCell_(member, field) || '').trim(); if (value) (byName[epfNormalize_(value)] || (byName[epfNormalize_(value)] = [])).push(member); }); });
    lookup = {members:members, byName:byName, byLedger:{}, byGuid:{}, byAlias:{}};
  }
  dataRows.forEach(function (row, offset) {
    const sourceRow = offset + 2, suppliedId = ix.memberId >= 0 ? String(row[ix.memberId] || '').trim() : '', ledgerName = ix.ledger >= 0 ? String(row[ix.ledger] || '').trim() : '', suppliedName = ix.memberName >= 0 ? String(row[ix.memberName] || '').trim() : '', guid = ix.guid >= 0 ? String(row[ix.guid] || '').trim() : '', alias = ix.alias >= 0 ? String(row[ix.alias] || '').trim() : '';
    let memberId = suppliedId, matchNote = suppliedId ? 'Member ID supplied in file.' : '';
    let memberRecord = suppliedId ? lookup.members.filter(function (m) { return epfMemberIdMatches_(epfReadCell_(m, 'Member ID'), suppliedId); })[0] : null;
    if (suppliedId && !memberRecord) matchNote = 'The supplied Member ID was not found in Members.';
    if (!memberRecord && !suppliedId) {
      memberId = epfFinanceUniqueMappedMember_(lookup.byLedger, ledgerName) || epfFinanceUniqueMappedMember_(lookup.byGuid, guid) || epfFinanceUniqueMappedMember_(lookup.byAlias, alias);
      if (memberId) { memberRecord = lookup.members.filter(function (m) { return epfMemberIdMatches_(epfReadCell_(m, 'Member ID'), memberId); })[0] || null; matchNote = 'Matched from the linked Tally member ledger map.'; }
    }
    if (!memberRecord && !suppliedId && suppliedName) {
      const nameMatches = lookup.byName[epfNormalize_(suppliedName)] || [];
      if (nameMatches.length === 1) { memberRecord = nameMatches[0]; memberId = String(epfReadCell_(memberRecord, 'Member ID') || '').trim(); matchNote = 'Matched by exact unique member name.'; }
    }
    const accountType = String(ix.accountType >= 0 ? row[ix.accountType] || '' : '').trim() || epfFinanceMemberAccountType_(ledgerName, ix.group >= 0 ? row[ix.group] : '', '', '');
    const shareText = ix.shares >= 0 ? String(row[ix.shares] == null ? '' : row[ix.shares]).trim() : '', loanText = ix.loan >= 0 ? String(row[ix.loan] == null ? '' : row[ix.loan]).trim() : '';
    const importedShares = shareText ? epfFinanceSnapshotNumber_(shareText, true) : null, importedLoan = loanText ? epfFinanceSnapshotNumber_(loanText, false) : null, importedSharesDate = ix.sharesDate >= 0 && String(row[ix.sharesDate] || '').trim() ? epfFinanceDate_(row[ix.sharesDate]) : defaultDate, importedLoanDate = ix.loanDate >= 0 && String(row[ix.loanDate] || '').trim() ? epfFinanceDate_(row[ix.loanDate]) : defaultDate, importedLatest = ix.latestLoan >= 0 && String(row[ix.latestLoan] || '').trim() ? epfFinanceDate_(row[ix.latestLoan]) : null;
    let invalid = '';
    if (importedShares !== null && (!isFinite(importedShares) || importedShares < 0)) invalid = epfFinanceSourceLocation_(name, selectedSheet, sourceRow, ix.shares, headers[ix.shares]) + ' — Share balance must be a non-negative whole number.';
    else if (importedLoan !== null && (!isFinite(importedLoan) || importedLoan < 0)) invalid = epfFinanceSourceLocation_(name, selectedSheet, sourceRow, ix.loan, headers[ix.loan]) + ' — Loan outstanding must be a non-negative amount.';
    else if (!importedSharesDate && importedShares !== null) invalid = epfFinanceSourceLocation_(name, selectedSheet, sourceRow, ix.sharesDate >= 0 ? ix.sharesDate : ix.shares, headers[ix.sharesDate >= 0 ? ix.sharesDate : ix.shares]) + ' — Share balance date is blank or invalid.';
    else if (!importedLoanDate && importedLoan !== null) invalid = epfFinanceSourceLocation_(name, selectedSheet, sourceRow, ix.loanDate >= 0 ? ix.loanDate : ix.loan, headers[ix.loanDate >= 0 ? ix.loanDate : ix.loan]) + ' — Loan outstanding date is blank or invalid.';
    else if (!importedLatest && ix.latestLoan >= 0 && String(row[ix.latestLoan] || '').trim()) invalid = epfFinanceSourceLocation_(name, selectedSheet, sourceRow, ix.latestLoan, headers[ix.latestLoan]) + ' — Latest advance released date is invalid.';
    const existingSharesRaw = memberRecord ? String(epfReadCell_(memberRecord, 'Opening Share Balance') || '').trim() : '', existingLoanRaw = memberRecord ? String(epfReadCell_(memberRecord, 'Loan Outstanding Balance') || '').trim() : '', existingLatestRaw = memberRecord ? epfFinanceSnapshotDateText_(epfReadCell_(memberRecord, 'Date of Latest Loan Availed')) : '';
    const existingShares = existingSharesRaw === '' ? null : epfFinanceSnapshotNumber_(existingSharesRaw, true), existingLoan = existingLoanRaw === '' ? null : epfFinanceSnapshotNumber_(existingLoanRaw, false);
    const conflicts = [], missing = [];
    function compare(label, source, current) { if (source === null || source === '') return; if (current === null || current === '' || (typeof current === 'number' && isNaN(current))) missing.push(label); else if (String(source) !== String(current)) conflicts.push(label); }
    compare('share balance', importedShares, existingShares); compare('loan outstanding', importedLoan, existingLoan); compare('latest loan date', importedLatest ? epfFinanceSnapshotDateText_(importedLatest) : '', existingLatestRaw);
    const hasImportedShares = importedShares !== null, hasImportedLoan = importedLoan !== null, hasImportedLatest = !!importedLatest;
    let action = !memberRecord ? 'NEEDS_MEMBER_ID' : invalid ? 'INVALID' : (!hasImportedShares && !hasImportedLoan && !hasImportedLatest ? 'NO_VALUES' : conflicts.length ? 'REVIEW_EXISTING' : (missing.length ? 'FILL_MISSING' : 'UNCHANGED'));
    if (accountType === 'FD' && !hasImportedShares && !hasImportedLoan && !hasImportedLatest) action = 'REFERENCE_ONLY';
    const notes = [matchNote, missing.length ? 'Missing in Members: ' + missing.join(', ') + '.' : '', conflicts.length ? 'Existing values differ: ' + conflicts.join(', ') + '; fill-only-missing will preserve them.' : '', invalid].filter(Boolean).join(' ');
    built.push({ reviewId:epfNewId_('REV'), importBatch:batch, importType:'member-snapshot', sourceFile:name, worksheet:String(sheetName || ''), ledgerName:ledgerName || suppliedName || ('Snapshot row ' + sourceRow), groupName:ix.group >= 0 ? String(row[ix.group] || '') : '', memberId:memberId || '', date:defaultDate, type:'Member closing snapshot', number:'SNAP-' + sourceRow, amount:importedLoan !== null ? importedLoan : (importedShares !== null ? importedShares : 0), drcr:'', entryClass:'', category:accountType || 'MEMBER', reference:epfFinanceSnapshotDateText_(defaultDate), narration:notes || 'No change detected.', openingDr:0, openingCr:0, existingOpening:existingShares !== null ? existingShares : (existingLoan !== null ? existingLoan : 0), existingMovement:0, projectedClosing:importedLoan !== null ? importedLoan : (importedShares !== null ? importedShares : 0), status:'PENDING', selected:action === 'FILL_MISSING' ? 'YES' : 'NO', memberName:memberRecord ? String(epfReadCell_(memberRecord, 'Full Name') || '') : suppliedName, accountType:accountType || 'MEMBER', sourceAsOfDate:defaultDate, portalOpeningDate:new Date(2026, 9, 1), sourceBalance:importedLoan !== null ? importedLoan : importedShares, mappingStatus:memberId ? 'Mapped' : 'Needs Member ID', snapshotExistingShare:existingShares === null ? '' : existingShares, snapshotImportedShare:importedShares === null ? '' : importedShares, snapshotExistingLoan:existingLoan === null ? '' : existingLoan, snapshotImportedLoan:importedLoan === null ? '' : importedLoan, snapshotExistingLatest:existingLatestRaw, snapshotImportedLatest:importedLatest ? epfFinanceSnapshotDateText_(importedLatest) : '', snapshotAction:action, snapshotSourceRow:sourceRow });
  });
  if (!built.length) throw new Error('No rows were found after the heading row.');
  // Keep the preview fast and deterministic. The review row stores the source
  // file/worksheet and the complete data remains in the user's workbook; raw
  // bridge archiving is intentionally not performed during preview.
  const rawSheetName = '', review = epfReadTable_(EPF_FINANCE_SHEETS_.REVIEW, true);
  const values = built.map(function (r) { const v = {'Review ID':r.reviewId,'Import Batch':r.importBatch,'Import Type':r.importType,'Source File':r.sourceFile,'Worksheet':r.worksheet,'Ledger Name':r.ledgerName,'Tally Group Name':r.groupName,'Member ID':r.memberId,'Transaction Date':r.date,'Voucher Type':r.type,'Voucher Number':r.number,'Amount':r.amount,'DrCr':r.drcr,'Receipt / Payment':r.entryClass,'Receipt / Payment Category':r.category,'Reference':r.reference,'Narration':r.narration,'Opening Dr':0,'Opening Cr':0,'Existing Opening':r.existingOpening,'Existing Movement':0,'Projected Closing':r.projectedClosing,'Status':r.status,'Selected':r.selected,'Created At':new Date(),'Notes':r.narration,'Member Name':r.memberName,'Account Type':r.accountType,'Source As Of Date':r.sourceAsOfDate,'Portal Opening Date':r.portalOpeningDate,'Source Balance':r.sourceBalance,'Mapping Status':r.mappingStatus,'Snapshot Existing Share Balance':r.snapshotExistingShare,'Snapshot Imported Share Balance':r.snapshotImportedShare,'Snapshot Existing Loan Balance':r.snapshotExistingLoan,'Snapshot Imported Loan Balance':r.snapshotImportedLoan,'Snapshot Existing Latest Loan Date':r.snapshotExistingLatest,'Snapshot Imported Latest Loan Date':r.snapshotImportedLatest,'Snapshot Action':r.snapshotAction,'Snapshot Source Row':r.snapshotSourceRow}; return review.headers.map(function (header) { const key = Object.keys(v).find(function (candidate) { return epfNormalize_(candidate) === epfNormalize_(header); }); return key ? v[key] : ''; }); });
  if (values.length) review.sheet.getRange(review.sheet.getLastRow() + 1, 1, values.length, review.headers.length).setValues(values);
  // Keep the client preview compact. The complete review rows remain in the
  // linked review sheet and are used by the apply step; returning the full
  // narration for every row can exceed the HTML-service response envelope.
  const previewRows = built.slice(0, 1500).map(function (r) {
    // Array fields avoid repeating property names 161+ times in the HTML
    // service response. The client expands them before rendering the table.
    return [r.reviewId, r.snapshotSourceRow, r.ledgerName, r.memberId, r.memberName,
      r.accountType, r.snapshotExistingShare, r.snapshotImportedShare,
      r.snapshotExistingLoan, r.snapshotImportedLoan, r.snapshotExistingLatest,
      r.snapshotImportedLatest, r.snapshotAction, String(r.narration || '').slice(0, 36)];
  });
  return {success:true,batch:batch,rawSheetName:rawSheetName,total:built.length,skipped:skipped.length,rowsJson:JSON.stringify(previewRows),message:'Preview prepared. No Members values were changed. Select only rows marked Fill missing, then apply.'};
}

function epfFinanceApplyMemberSnapshotReview(token, reviewIds, options) {
  const admin = epfRequireAdmin_(token), ids = Array.isArray(reviewIds) ? reviewIds.slice(0, 5000).map(String) : [], fillOnlyMissing = !options || options.fillOnlyMissing !== false;
  if (!ids.length) throw new Error('Select at least one snapshot row to apply.');
  const members = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Member ID','Opening Share Balance','Opening Share Balance As Of Date','Loan Outstanding Balance','Loan Outstanding As Of Date','Date of Latest Loan Availed']), review = epfReadTable_(EPF_FINANCE_SHEETS_.REVIEW, true), selected = review.records.filter(function (row) { return ids.indexOf(String(epfReadCell_(row, 'Review ID') || '')) >= 0 && String(epfReadCell_(row, 'Import Type') || '').toLowerCase() === 'member-snapshot' && String(epfReadCell_(row, 'Status') || '').toUpperCase() === 'PENDING'; });
  if (!selected.length) throw new Error('The selected snapshot rows are no longer pending. Refresh the preview.');
  let saved = 0, skipped = 0, notes = [];
  selected.forEach(function (row) {
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim(), action = String(epfReadCell_(row, 'Snapshot Action') || '').toUpperCase();
    if (!memberId || ['NEEDS_MEMBER_ID','INVALID','NO_VALUES','REFERENCE_ONLY'].indexOf(action) >= 0) { skipped++; notes.push('Row ' + epfReadCell_(row, 'Snapshot Source Row') + ' was not applied (' + action + ').'); return; }
    const matches = members.records.filter(function (record) { return epfMemberIdMatches_(epfReadCell_(record, 'Member ID'), memberId); });
    if (matches.length !== 1) { skipped++; notes.push(memberId + ' does not identify one Members row.'); return; }
    const target = matches[0], values = {}, sourceShare = String(epfReadCell_(row, 'Snapshot Imported Share Balance') || '').trim(), sourceLoan = String(epfReadCell_(row, 'Snapshot Imported Loan Balance') || '').trim(), sourceLatest = String(epfReadCell_(row, 'Snapshot Imported Latest Loan Date') || '').trim();
    if (sourceShare) { const current = String(epfReadCell_(target, 'Opening Share Balance') || '').trim(); if (!fillOnlyMissing || !current) { values['Opening Share Balance'] = Number(sourceShare); values['Opening Share Balance As Of Date'] = epfReadCell_(row, 'Source As Of Date') || epfReadCell_(row, 'Portal Opening Date'); } }
    if (sourceLoan) { const current = String(epfReadCell_(target, 'Loan Outstanding Balance') || '').trim(); if (!fillOnlyMissing || !current) { values['Loan Outstanding Balance'] = Number(sourceLoan); values['Loan Outstanding As Of Date'] = epfReadCell_(row, 'Source As Of Date') || epfReadCell_(row, 'Portal Opening Date'); } }
    if (sourceLatest) { const current = String(epfReadCell_(target, 'Date of Latest Loan Availed') || '').trim(); if (!fillOnlyMissing || !current) values['Date of Latest Loan Availed'] = epfFinanceDate_(sourceLatest); }
    if (!Object.keys(values).length) { skipped++; notes.push(memberId + ' already has the submitted values; nothing was overwritten.'); return; }
    epfSetRecordFields_(members, target, values); epfSetRecordFields_(review, row, {'Status':'ACCEPTED','Selected':'YES','Reviewed By':admin.userId,'Reviewed At':new Date(),'Notes':String(epfReadCell_(row, 'Notes') || '') + ' Applied to Members with fill-only-missing=' + fillOnlyMissing + '.'}); saved++;
  });
  SpreadsheetApp.flush();
  return {success:true,saved:saved,skipped:skipped,message:'Applied ' + saved + ' member snapshot row(s). ' + skipped + ' row(s) were held for review or already had values.' + (notes.length ? ' ' + notes.slice(0, 5).join(' ') : '')};
}

function epfFinanceImportMemberSnapshotBridge(token, encoded, fileName, sheetName, options) {
  const admin = epfRequireAdmin_(token);
  const name = String(fileName || 'Member closing snapshot.xlsx').trim();
  if (!/\.(xls|xlsx|csv)$/i.test(name)) throw new Error('Choose a .xls, .xlsx, or .csv member snapshot.');
  const parsed = epfFinanceReadUploadedTable_(token, encoded, name, String(sheetName || ''), 30000), rows = parsed.rows || [];
  if (rows.length < 2) throw new Error('The selected worksheet needs a heading row and at least one member row.');
  const headers = rows[0].map(function (h) { return String(h || '').trim(); }), dataRows = rows.slice(1);
  const ix = {
    memberId:epfFinanceHeader_(headers,['Member ID','Member Number','Member No','Member']),
    shares:epfFinanceHeader_(headers,['Opening Share Balance','Closing Share Balance','Share Balance','Opening Shares','Shares','Number of Shares']),
    sharesDate:epfFinanceHeader_(headers,['Opening Share Balance As Of Date','Share Balance As Of Date','Share Opening Balance Date','Share As Of Date']),
    loan:epfFinanceHeader_(headers,['Loan Outstanding Balance','Closing Loan Outstanding','Loan Outstanding','Outstanding Principal','Outstanding Balance','Loan Balance']),
    loanDate:epfFinanceHeader_(headers,['Loan Outstanding As Of Date','Loan Balance As On Date','Loan As Of Date','Outstanding As Of Date']),
    latestLoan:epfFinanceHeader_(headers,['Date of Latest Loan Availed','Latest Loan Date','Date of Last Loan','Latest Advance Released Date','Date of Latest Advance Released'])
  };
  if (ix.memberId < 0) throw new Error('Member snapshot needs a Member ID column. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
  if (ix.shares < 0 && ix.loan < 0) throw new Error('Member snapshot needs an Opening/Closing Share Balance or Loan Outstanding Balance column. ' + epfFinanceHeaderErrorLocation_(name, sheetName));
  const defaultDate = epfFinanceDate_(options && options.asOfDate) || new Date(2026, 8, 30);
  const members = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Member ID','Opening Share Balance','Opening Share Balance As Of Date','Loan Outstanding Balance','Loan Outstanding As Of Date','Date of Latest Loan Availed']);
  let updated = 0, skipped = 0, notes = [];
  dataRows.forEach(function (row, index) {
    const memberId = String(row[ix.memberId] || '').trim();
    if (!memberId) { skipped++; notes.push(epfFinanceSourceLocation_(name, sheetName, index + 2, ix.memberId, headers[ix.memberId]) + ' — Member ID is blank.'); return; }
    const matches = members.records.filter(function (record) { return epfMemberIdMatches_(epfReadCell_(record, 'Member ID'), memberId); });
    if (matches.length !== 1) { skipped++; notes.push(epfFinanceSourceLocation_(name, sheetName, index + 2, ix.memberId, headers[ix.memberId]) + ' — ' + memberId + (matches.length ? ' has duplicate Members rows' : ' was not found in Members')); return; }
    const sharesText = ix.shares >= 0 ? String(row[ix.shares] == null ? '' : row[ix.shares]).replace(/,/g,'').trim() : '';
    const loanText = ix.loan >= 0 ? String(row[ix.loan] == null ? '' : row[ix.loan]).replace(/,/g,'').trim() : '';
    const hasShares = sharesText !== '', hasLoan = loanText !== '';
    if (!hasShares && !hasLoan) { skipped++; const col=ix.shares>=0?ix.shares:ix.loan; notes.push(epfFinanceSourceLocation_(name, sheetName, index + 2, col, headers[col]) + ' — ' + memberId + ' has no share or loan balance.'); return; }
    const values = {};
    if (hasShares) {
      const shareCount = Number(sharesText);
      if (!Number.isInteger(shareCount) || shareCount < 0) throw new Error('Share balance must be a non-negative whole number of shares. ' + epfFinanceSourceLocation_(name, sheetName, index + 2, ix.shares, headers[ix.shares]));
      const shareDate = ix.sharesDate >= 0 ? epfFinanceDate_(row[ix.sharesDate]) : defaultDate;
      if (!shareDate) throw new Error('Share balance date is invalid. ' + epfFinanceSourceLocation_(name, sheetName, index + 2, ix.sharesDate >= 0 ? ix.sharesDate : ix.shares, headers[ix.sharesDate >= 0 ? ix.sharesDate : ix.shares]));
      values['Opening Share Balance'] = shareCount; values['Opening Share Balance As Of Date'] = shareDate;
    }
    if (hasLoan) {
      const loanBalance = Number(loanText);
      if (!isFinite(loanBalance) || loanBalance < 0) throw new Error('Loan outstanding must be a non-negative amount. ' + epfFinanceSourceLocation_(name, sheetName, index + 2, ix.loan, headers[ix.loan]));
      const loanDate = ix.loanDate >= 0 ? epfFinanceDate_(row[ix.loanDate]) : defaultDate;
      if (!loanDate) throw new Error('Loan outstanding date is invalid. ' + epfFinanceSourceLocation_(name, sheetName, index + 2, ix.loanDate >= 0 ? ix.loanDate : ix.loan, headers[ix.loanDate >= 0 ? ix.loanDate : ix.loan]));
      values['Loan Outstanding Balance'] = loanBalance; values['Loan Outstanding As Of Date'] = loanDate;
    }
    if (ix.latestLoan >= 0 && String(row[ix.latestLoan] || '').trim()) {
      const latest = epfFinanceDate_(row[ix.latestLoan]);
      if (!latest) throw new Error('Latest advance released date is invalid. ' + epfFinanceSourceLocation_(name, sheetName, index + 2, ix.latestLoan, headers[ix.latestLoan]));
      values['Date of Latest Loan Availed'] = latest;
    }
    epfSetRecordFields_(members, matches[0], values); updated++;
  });
  const bridgeBatch = epfNewId_('SNAP');
  const linked = epfFinanceGetOrCreateLinkedSpreadsheet_(admin.userId);
  const result = { success:true, saved:updated, skipped:skipped, normalizationError:notes.slice(0, 20).join('; ') };
  const rawSheetName = epfFinanceWriteRawBridge_(linked, 'snapshot', name, String(sheetName || ''), rows, bridgeBatch, result);
  const info = { id:linked.getId(), url:linked.getUrl(), name:linked.getName() };
  return { success:true, message:'Member closing snapshot applied to ' + updated + ' Members row(s); ' + skipped + ' row(s) skipped.' + (notes.length ? ' Review: ' + notes.slice(0, 5).join('; ') + (notes.length > 5 ? '…' : '') : ''), linkedSpreadsheetId:info.id, linkedSpreadsheetUrl:info.url, linkedSpreadsheetName:info.name, rawSheetName:rawSheetName, sourceFile:name, worksheet:String(sheetName || ''), saved:updated, skipped:skipped, batch:bridgeBatch, reviewNotes:notes };
}

function epfFinanceResolveMemberLedgerMappings_(ledgerMap, ledgerNames) {
  const resolved = (ledgerMap || []).map(function (row) { return Object.assign({}, row); }), byLedger = {};
  const linked = epfFinanceLinkedSpreadsheetInfo_();
  if (!linked) return resolved;
  try {
    const ss = epfOpenById_(linked.id);
    ss.getSheets().forEach(function (sheet) {
      const sheetName = epfNormalize_(sheet.getName()); if (sheetName !== epfNormalize_('Member Ledger Map') && sheetName !== epfNormalize_('Member FD Register')) return;
      const values = sheet.getDataRange().getDisplayValues(); if (values.length < 2) return;
      const headerInfo = epfFinanceFindHeaderRow_(values, ['Tally Ledger Name']) || {headers:values[0], start:1}, headers = headerInfo.headers, rows = values.slice(headerInfo.start), ix = function (aliases) { return epfFinanceHeader_(headers, aliases); }, ledger = ix(['Tally Ledger Name','Ledger Name','Member Ledger']), member = ix(['Portal Member ID','Member ID','Member Number','Member No']);
      if (ledger < 0 || member < 0) return;
      rows.forEach(function (row) { const name = String(row[ledger] || '').trim(), id = String(row[member] || '').trim(); if (!name || !id) return; const key = epfNormalize_(name); (byLedger[key] || (byLedger[key] = [])).push(id); });
    });
  } catch (ignore) {}
  const names = (ledgerNames || []).slice();
  names.forEach(function (name) {
    const existing = resolved.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Ledger Name')) === epfNormalize_(name); }), ids = (byLedger[epfNormalize_(name)] || []).filter(function (id, index, all) { return all.indexOf(id) === index; });
    if (ids.length !== 1 || !name) return;
    if (existing) { if (!String(epfReadCell_(existing, 'Member ID') || '').trim()) { existing['Member ID'] = ids[0]; existing['Mapping Status'] = 'Mapped from linked Tally member ledger'; } }
    else resolved.push({'Ledger Name':name,'Member ID':ids[0],'Mapping Status':'Mapped from linked Tally member ledger'});
  });
  return resolved;
}

function epfFinanceGetAdminData(token) {
  epfRequireAdmin_(token); epfFinanceEnsure_();
  const opening=epfReadTable_(EPF_FINANCE_SHEETS_.OPENING,true).records, vouchers=epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS,true).records;
  const rawLedgerMap=epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS,true).records, groupMap=epfReadTable_(EPF_FINANCE_SHEETS_.GROUPS,true).records;
  const names={}, groups={}, groupsForLedger={}; opening.forEach(function(r){const n=String(epfReadCell_(r,'Ledger Name')||'').trim(),g=String(epfReadCell_(r,'Tally Group Name')||'').trim();if(n){names[epfNormalize_(n)]=n;if(g)groupsForLedger[n]=g;}if(g)groups[epfNormalize_(g)]=g;});
  vouchers.forEach(function(r){const n=String(epfReadCell_(r,'Ledger Name')||'').trim();if(n)names[epfNormalize_(n)]=n;});
  epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL,false).records.forEach(function(r){const n=String(epfReadCell_(r,'Account Name')||'').trim();if(n)names[epfNormalize_(n)]=n;});
  const reviewRows = epfReadTable_(EPF_FINANCE_SHEETS_.REVIEW, true).records;
  const ledgerNames=Object.keys(names).map(function(k){return names[k];}).sort(), ledgerMap=epfFinanceResolveMemberLedgerMappings_(rawLedgerMap, ledgerNames);
  // The raw ledger map contains audit columns that are not needed to render
  // this screen. Return only the mapping fields; the complete map remains in
  // the linked spreadsheet. This keeps large ledgers within HTML-service
  // response limits while preserving all mapping behavior.
  const mapFields=['Ledger Name','Tally Group Name','Member ID','Account Nature','Balance Sheet / P&L Section','Normal Balance','Is Cash or Bank','Mapping Status','Notes'];
  const compactMap=function(rows){return (rows||[]).map(function(row){const out={};mapFields.forEach(function(field){out[field]=epfReadCell_(row,field)||'';});return out;});};
  return {success:true,ledgerNames:ledgerNames,groups:Object.keys(groups).map(function(k){return groups[k];}).sort(),groupsForLedger:groupsForLedger,ledgerMap:compactMap(ledgerMap),groupMap:compactMap(groupMap),openingCount:opening.length,voucherCount:vouchers.length,pendingReviewCount:reviewRows.filter(function(r){return String(epfReadCell_(r,'Status')||'').toUpperCase()==='PENDING';}).length,latestTallyDate:vouchers.reduce(function(max,r){const d=epfFinanceDate_(epfReadCell_(r,'Date'));return d&&(!max||d>max)?d:max;},null),linkedSpreadsheet:epfFinanceLinkedSpreadsheetInfo_()};
}

function epfFinanceSaveMapping(token, data) {
  const admin=epfRequireAdmin_(token); epfFinanceEnsure_(); const d=data||{}, ledger=epfRequired_(d.ledgerName,'Ledger name'), group=String(d.groupName||'').trim();
  const nature=String(d.nature||'').trim().toUpperCase(), section=String(d.section||'').trim();
  if(EPF_FINANCE_NATURES_.indexOf(nature)<0)throw new Error('Select an account nature.');
  if(EPF_FINANCE_SECTIONS_.indexOf(section)<0)throw new Error('Select a statement section.');
  const normal=String(d.normalBalance||'').toUpperCase(); if(['DR','CR'].indexOf(normal)<0)throw new Error('Normal balance must be Dr or Cr.');
  const t=epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS,true), found=t.records.find(function(r){return epfNormalize_(epfReadCell_(r,'Ledger Name'))===epfNormalize_(ledger);});
  const values={'Ledger Name':ledger,'Tally Group Name':group,'Member ID':epfLimit_(d.memberId,100,'Member ID'),'Account Nature':nature,'Balance Sheet / P&L Section':section,'Normal Balance':normal,'Is Cash or Bank':String(d.cashBank||'').toLowerCase()==='true'?'YES':'NO','Mapping Status':'REVIEWED','Reviewed By':admin.userId,'Reviewed At':new Date(),'Notes':epfLimit_(d.notes,500,'Mapping notes')};
  if(found)epfSetRecordFields_(t,found,values);else epfAppendRecord_(EPF_FINANCE_SHEETS_.LEDGERS,values);
  if(group){const gt=epfReadTable_(EPF_FINANCE_SHEETS_.GROUPS,true), old=gt.records.find(function(r){return epfNormalize_(epfReadCell_(r,'Tally Group Name'))===epfNormalize_(group);}), groupValues={'Tally Group Name':group,'Account Nature':nature,'Balance Sheet / P&L Section':section,'Normal Balance':normal,'Is Cash or Bank':values['Is Cash or Bank'],'Mapping Status':'REVIEWED','Reviewed By':admin.userId,'Reviewed At':new Date()};if(old)epfSetRecordFields_(gt,old,groupValues);else epfAppendRecord_(EPF_FINANCE_SHEETS_.GROUPS,groupValues);}
  return {success:true,message:'Reviewed mapping saved for '+ledger+'.'};
}

function epfFinanceRows_(fromDate,toDate) {
  const opening=epfReadTable_(EPF_FINANCE_SHEETS_.OPENING,true).records, tally=epfReadTable_(EPF_FINANCE_SHEETS_.VOUCHERS,true).records, map=epfReadTable_(EPF_FINANCE_SHEETS_.LEDGERS,true).records;
  const mapByName={},groupDefaults={};map.forEach(function(r){mapByName[epfNormalize_(epfReadCell_(r,'Ledger Name'))]=r;});
  epfReadTable_(EPF_FINANCE_SHEETS_.GROUPS,true).records.forEach(function(r){groupDefaults[epfNormalize_(epfReadCell_(r,'Tally Group Name'))]=r;});
  const movements=[];
  tally.forEach(function(r){
    const date=epfFinanceDate_(epfReadCell_(r,'Date')); if(!date||date>toDate)return;
    const name=String(epfReadCell_(r,'Ledger Name')||'').trim(), side=String(epfReadCell_(r,'DrCr')||'').toUpperCase(), amount=Number(epfReadCell_(r,'Amount'))||0;
    const classification=String(epfReadCell_(r,'Receipt / Payment')||'').trim(), voucherType=String(epfReadCell_(r,'Voucher Type')||'').trim(), category=String(epfReadCell_(r,'Receipt / Payment Category')||'').trim();
    const memberId=String(epfReadCell_(r,'Member ID')||epfReadCell_(mapByName[epfNormalize_(name)]||{},'Member ID')||'').trim(), bankLedger=String(epfReadCell_(r,'Bank Ledger Name')||'').trim();
    const addMovement=function(accountName, movementSide, accountMemberId, source){
      if(!accountName||!amount)return;
      movements.push({date:date,name:accountName,amount:amount,dr:movementSide==='DR'?amount:0,cr:movementSide==='CR'?amount:0,type:classification||voucherType,ref:String(epfReadCell_(r,'Reference')||''),details:(category?category+' · ':'')+String(epfReadCell_(r,'Narration')||''),memberId:accountMemberId||'',source:source||'TALLY'});
    };
    if(bankLedger&&epfNormalize_(bankLedger)!==epfNormalize_(name)){
      const bankSide=classification?(classification.toLowerCase()==='receipt'?'DR':'CR'):(side==='DR'?'CR':'DR');
      const counterSide=bankSide==='DR'?'CR':'DR';
      addMovement(bankLedger,bankSide,'','BANK STATEMENT');
      addMovement(name,counterSide,memberId,'BANK STATEMENT');
    } else addMovement(name,side,memberId,'TALLY');
  });
  const latest=tally.reduce(function(max,r){const d=epfFinanceDate_(epfReadCell_(r,'Date'));return d&&(!max||d>max)?d:max;},null);
  epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL,false).records.forEach(function(r){const date=epfFinanceDate_(epfReadCell_(r,'Entry Date'));if(!date||date>toDate||(latest&&date<=latest)||epfNormalize_(epfReadCell_(r,'Posting Status'))!=='posted')return;const name=String(epfReadCell_(r,'Account Name')||'').trim(),debit=Number(epfReadCell_(r,'Debit'))||0,credit=Number(epfReadCell_(r,'Credit'))||0;movements.push({date:date,name:name,amount:debit+credit,dr:debit,cr:credit,type:String(epfReadCell_(r,'Source Type')||'PORTAL JOURNAL'),ref:String(epfReadCell_(r,'Bank/UPI Reference')||''),details:String(epfReadCell_(r,'Description')||''),memberId:String(epfReadCell_(r,'Member ID')||''),source:'PORTAL'});});
  const accounts={};function get(name,group){const key=epfNormalize_(name);if(!accounts[key])accounts[key]={name:name,opening:0,openingDate:null,dr:0,cr:0,periodDr:0,periodCr:0,entries:[],map:mapByName[key]||groupDefaults[epfNormalize_(group||'')]||null};return accounts[key];}
  const openingByName={};opening.forEach(function(r){const name=String(epfReadCell_(r,'Ledger Name')||'').trim(),date=epfFinanceDate_(epfReadCell_(r,'Opening Date'));if(!name||!date||date>toDate)return;const key=epfNormalize_(name),old=openingByName[key];if(!old||date>old.date)openingByName[key]={row:r,date:date};});
  Object.keys(openingByName).forEach(function(key){const item=openingByName[key],r=item.row,name=String(epfReadCell_(r,'Ledger Name')||'').trim(),a=get(name,epfReadCell_(r,'Tally Group Name'));a.opening=(Number(epfReadCell_(r,'Opening Dr'))||0)-(Number(epfReadCell_(r,'Opening Cr'))||0);a.openingDate=item.date;});
  movements.forEach(function(m){const a=get(m.name),signed=m.dr-m.cr;if(a.openingDate&&m.date<a.openingDate)return;if(m.date<fromDate)a.opening+=signed;else{a.periodDr+=m.dr;a.periodCr+=m.cr;a.entries.push(m);}a.dr+=m.dr;a.cr+=m.cr;});
  return {accounts:Object.keys(accounts).map(function(k){return accounts[k];}),fromDate:fromDate,toDate:toDate,movements:movements.filter(function(m){return m.date>=fromDate&&m.date<=toDate;})};
}

function epfFinanceGetReport(token, data) {
  epfRequireAdmin_(token);epfFinanceEnsure_();const d=data||{},from=epfFinanceDate_(d.fromDate),to=epfFinanceDate_(d.toDate);
  if(!from||!to||from>to)throw new Error('Choose a valid date range.');
  const report=String(d.report||'trial').toLowerCase(),ledgerName=String(d.ledgerName||''),result=epfFinanceRows_(from,to),accounts=result.accounts;
  const unmapped=accounts.filter(function(a){return !a.map||epfNormalize_(epfReadCell_(a.map,'Mapping Status'))!=='reviewed';}).map(function(a){return a.name;});
  function nature(a){return String(epfReadCell_(a.map||{},'Account Nature')||'UNMAPPED').toUpperCase();}
  function section(a){return String(epfReadCell_(a.map||{},'Balance Sheet / P&L Section')||'UNMAPPED');}
  const rows=[];
  if(report==='ledger'||report==='loan-ledger'){
    const a=accounts.find(function(x){return epfNormalize_(x.name)===epfNormalize_(ledgerName);});if(!a)throw new Error('Select an imported ledger.');
    let running=a.opening;const isLoanView=report==='loan-ledger',group=String(epfReadCell_(a.map||{},'Tally Group Name')||'');rows.push(isLoanView?{date:'',voucherType:'',reference:'',details:'Opening balance · '+a.name,loanAdvanceDisbursed:0,interestAdded:0,receiptReceived:0,otherDebit:Math.max(0,running),otherCredit:Math.max(0,-running),closingBalance:running,source:'',tallyGroup:group}:{date:'',type:'Opening balance · '+a.name,reference:'',details:'',debit:Math.max(0,running),credit:Math.max(0,-running),balance:running,source:'',tallyGroup:group});
    result.movements.filter(function(m){return epfNormalize_(m.name)===epfNormalize_(a.name);}).forEach(function(m){running+=m.dr-m.cr;const type=epfNormalize_(m.type);rows.push(isLoanView?{date:Utilities.formatDate(m.date,'Asia/Kolkata','dd/MM/yyyy'),voucherType:m.type,reference:m.ref,details:m.details,loanAdvanceDisbursed:/payment|payadvance/.test(type)?m.dr:0,interestAdded:/journal|interestonadvance/.test(type)?m.dr:0,receiptReceived:/receipt/.test(type)?m.cr:0,otherDebit:!(/payment|payadvance|journal|interestonadvance/.test(type))?m.dr:0,otherCredit:!(/receipt|journal|interestonadvance/.test(type))?m.cr:0,closingBalance:running,source:m.source,tallyGroup:group}:{date:Utilities.formatDate(m.date,'Asia/Kolkata','dd/MM/yyyy'),type:m.type,reference:m.ref,details:m.details,debit:m.dr,credit:m.cr,balance:running,source:m.source,tallyGroup:group});});
  } else if(report==='receipt-payment'){
    result.movements.forEach(function(m){const a=accounts.find(function(x){return epfNormalize_(x.name)===epfNormalize_(m.name);});if(!a||String(epfReadCell_(a.map||{},'Is Cash or Bank')).toUpperCase()!=='YES')return;const type=epfNormalize_(m.type);if(/receipt/.test(type)&&m.dr)rows.push({section:'Receipts',name:m.name,type:m.type,reference:m.ref,details:m.details,amount:m.dr});if(/payment|payadvance/.test(type)&&m.cr)rows.push({section:'Payments',name:m.name,type:m.type,reference:m.ref,details:m.details,amount:m.cr});});
  } else if(report==='balance'){
    accounts.filter(function(a){return ['ASSET','LIABILITY','RESERVE / EQUITY'].indexOf(nature(a))>=0;}).forEach(function(a){const closing=a.opening+a.periodDr-a.periodCr;rows.push({section:section(a),name:a.name,nature:nature(a),debit:Math.max(0,closing),credit:Math.max(0,-closing),balance:closing,memberId:String(epfReadCell_(a.map||{},'Member ID')||'')});});
  } else if(report==='income' || report==='pnl'){
    accounts.filter(function(a){return ['INCOME','EXPENDITURE'].indexOf(nature(a))>=0;}).forEach(function(a){const amt=nature(a)==='INCOME'?a.periodCr-a.periodDr:a.periodDr-a.periodCr;rows.push({section:section(a),name:a.name,nature:nature(a),amount:amt});});
  } else {
    accounts.forEach(function(a){const closing=a.opening+a.periodDr-a.periodCr;rows.push({name:a.name,tallyGroup:String(epfReadCell_(a.map||{},'Tally Group Name')||''),nature:nature(a),section:section(a),openingDebit:Math.max(0,a.opening),openingCredit:Math.max(0,-a.opening),periodDebit:a.periodDr,periodCredit:a.periodCr,closingDebit:Math.max(0,closing),closingCredit:Math.max(0,-closing),memberId:String(epfReadCell_(a.map||{},'Member ID')||'')});});
  }
  const total=rows.reduce(function(s,r){return s+(Number(r.amount)||Number(r.debit)||Number(r.periodDebit)||0)+(Number(r.credit)||Number(r.periodCredit)||0);},0);
  const summary={};
  if(report==='receipt-payment'){summary.receipts=rows.filter(function(r){return r.section==='Receipts';}).reduce(function(s,r){return s+(Number(r.amount)||0);},0);summary.payments=rows.filter(function(r){return r.section==='Payments';}).reduce(function(s,r){return s+(Number(r.amount)||0);},0);summary.netCash=summary.receipts-summary.payments;summary.openingCash=accounts.filter(function(a){return String(epfReadCell_(a.map||{},'Is Cash or Bank')).toUpperCase()==='YES';}).reduce(function(s,a){return s+a.opening;},0);summary.closingCash=accounts.filter(function(a){return String(epfReadCell_(a.map||{},'Is Cash or Bank')).toUpperCase()==='YES';}).reduce(function(s,a){return s+a.opening+a.periodDr-a.periodCr;},0);}
  if(report==='income'||report==='pnl'){summary.income=rows.filter(function(r){return r.nature==='INCOME';}).reduce(function(s,r){return s+(Number(r.amount)||0);},0);summary.expenditure=rows.filter(function(r){return r.nature==='EXPENDITURE';}).reduce(function(s,r){return s+(Number(r.amount)||0);},0);summary.surplus=summary.income-summary.expenditure;}
  if(report==='trial'){summary.debit=rows.reduce(function(s,r){return s+(Number(r.closingDebit)||0);},0);summary.credit=rows.reduce(function(s,r){return s+(Number(r.closingCredit)||0);},0);}
  if(report==='balance'){summary.assets=rows.filter(function(r){return r.nature==='ASSET';}).reduce(function(s,r){return s+(Number(r.balance)||0);},0);summary.liabilitiesAndReserves=rows.filter(function(r){return r.nature==='LIABILITY'||r.nature==='RESERVE / EQUITY';}).reduce(function(s,r){return s-(Number(r.balance)||0);},0);summary.unclosedSurplus=accounts.filter(function(a){return nature(a)==='INCOME';}).reduce(function(s,a){return s-(a.opening+a.periodDr-a.periodCr);},0)-accounts.filter(function(a){return nature(a)==='EXPENDITURE';}).reduce(function(s,a){return s+(a.opening+a.periodDr-a.periodCr);},0);summary.difference=summary.assets-summary.liabilitiesAndReserves-summary.unclosedSurplus;}
  return {success:true,report:report,fromDate:Utilities.formatDate(from,'Asia/Kolkata','dd/MM/yyyy'),toDate:Utilities.formatDate(to,'Asia/Kolkata','dd/MM/yyyy'),rows:rows,summary:summary,unmapped:unmapped,provisional:unmapped.length>0||report==='trial',message:unmapped.length?unmapped.length+' ledger(s) need reviewed account mappings. This report is provisional.':'Imported Tally history plus posted portal journal entries after the latest imported Tally date. Reconcile against Tally and audited records before final use.',total:total};
}

function epfFinanceFinalizeYearEnd(token, data) {
  const admin=epfRequireAdmin_(token);epfFinanceEnsure_();const d=data||{},fy=epfRequired_(d.financialYear,'Financial year'),start=epfFinanceDate_(d.fromDate),end=epfFinanceDate_(d.toDate);
  if(!start||!end||start.getMonth()!==3||start.getDate()!==1||end.getMonth()!==2||end.getDate()!==31||start.getFullYear()+1!==end.getFullYear())throw new Error('Financial year must run from 1 April to 31 March.');
  const audit=epfRequired_(d.auditReference,'Auditor / audit reference'),resolution=epfRequired_(d.agmReference,'AGM approval reference'),closeRef=epfRequired_(d.closeReference,'Closing journal and reserve transfer reference'),confirmed=String(d.confirmed||'').toLowerCase()==='true';if(!confirmed)throw new Error('Confirm that the figures, mappings, closing entries, reserve postings, audit reference and AGM approval were reviewed.');
  const existing=epfReadTable_(EPF_FINANCE_SHEETS_.YEAR_END,true).records;if(existing.some(function(r){return String(epfReadCell_(r,'Financial Year'))===fy;}))throw new Error('A year-end record already exists for '+fy+'. Use the Society’s documented correction and reversal process.');
  const dataReport=epfFinanceGetReport(token,{fromDate:Utilities.formatDate(start,'Asia/Kolkata','yyyy-MM-dd'),toDate:Utilities.formatDate(end,'Asia/Kolkata','yyyy-MM-dd'),report:'pnl'});if(dataReport.unmapped.length)throw new Error('Cannot finalize: map and review all ledgers first. Unmapped: '+dataReport.unmapped.slice(0,15).join(', '));
  const groups=epfFinanceGetReport(token,{fromDate:Utilities.formatDate(start,'Asia/Kolkata','yyyy-MM-dd'),toDate:Utilities.formatDate(end,'Asia/Kolkata','yyyy-MM-dd'),report:'pnl'}).rows;
  const surplus=groups.reduce(function(s,r){return s+(r.nature==='INCOME'?Number(r.amount)||0:-(Number(r.amount)||0));},0);if(!(surplus>0))throw new Error('The selected year has no positive net surplus available for dividend allocation.');
  const reserveLines=String(d.reserveAllocations||'').split(/[;\n]+/).map(function(line){const parts=line.split('=');return {name:String(parts[0]||'').trim(),percent:Number(String(parts[1]||'').replace('%','').trim())};}).filter(function(item){return item.name;});
  if(!reserveLines.length||reserveLines.some(function(item){return !isFinite(item.percent)||item.percent<0||item.percent>100;}))throw new Error('Enter reserve allocations as account name=percentage, for example General Reserve=20; Education Fund=2, using only percentages approved by the auditor and AGM.');
  const reservePct=reserveLines.reduce(function(s,item){return s+item.percent;},0),other=Number(d.otherAppropriation)||0,rate=Number(d.dividendRate)||0;if(reservePct>100||other<0||rate<0||rate>100)throw new Error('Total reserve percentages must be 0–100%; other appropriations and dividend rate must be non-negative and at most 100%.');
  const reserve=Math.round(surplus*reservePct)/100,available=Math.max(0,surplus-reserve-other);
  const balances=epfFinanceRows_(start,end).accounts, unlinkedShareLedgers=balances.filter(function(a){return String(epfReadCell_(a.map||{},'Balance Sheet / P&L Section'))==='Member Share Capital'&&a.opening+a.periodDr-a.periodCr<0&&!String(epfReadCell_(a.map||{},'Member ID')||'').trim();});
  if(unlinkedShareLedgers.length)throw new Error('Member dividend calculation needs a Member ID on every member share ledger. Map these ledgers first: '+unlinkedShareLedgers.slice(0,15).map(function(a){return a.name;}).join(', '));
  const capital=balances.reduce(function(sum,a){if(String(epfReadCell_(a.map||{},'Balance Sheet / P&L Section'))!=='Member Share Capital')return sum;const close=a.opening+a.periodDr-a.periodCr;return sum+Math.max(0,-close);},0);
  const dividend=Math.min(available,Math.round(capital*rate)/100);if(other>surplus-reserve)throw new Error('Other appropriation exceeds surplus remaining after reserve allocation.');
  epfAppendRecord_(EPF_FINANCE_SHEETS_.YEAR_END,{'Financial Year':fy,'FY Start':start,'FY End':end,'Net Surplus':surplus,'Reserve Allocation %':reservePct,'Reserve Allocation':reserve,'Other Appropriation':other,'Dividend Rate %':rate,'Eligible Share Capital':capital,'Dividend Pool':dividend,'Auditor / Audit Reference':audit,'AGM Resolution Reference':resolution,'Closing / Reserve Posting References':closeRef,'Status':'FINALIZED BY ADMIN DECLARATION — portal did not post closing entries','Prepared By':admin.userId,'Prepared At':new Date(),'Notes':epfLimit_(d.notes,1000,'Year-end note')});
  reserveLines.forEach(function(item){epfAppendRecord_(EPF_FINANCE_SHEETS_.APPROPRIATIONS,{'Financial Year':fy,'Reserve Account':item.name,'Allocation %':item.percent,'Allocation Amount':Math.round(surplus*item.percent)/100,'Posting Reference':closeRef,'Recorded By':admin.userId,'Recorded At':new Date()});});
  const memberTotals={};balances.forEach(function(a){if(String(epfReadCell_(a.map||{},'Balance Sheet / P&L Section'))!=='Member Share Capital')return;const id=String(epfReadCell_(a.map||{},'Member ID')||'').trim(),close=a.opening+a.periodDr-a.periodCr;if(!id||close>=0)return;memberTotals[id]=(memberTotals[id]||0)+Math.abs(close);});
  const members=epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS,false).records,rateFraction=capital?dividend/capital:0;
  Object.keys(memberTotals).forEach(function(id){const member=members.find(function(m){return String(epfReadCell_(m,'Member ID')||'').trim()===id;});epfAppendRecord_(EPF_FINANCE_SHEETS_.DIVIDENDS,{'Financial Year':fy,'Member ID':id,'Member Name':member?epfReadCell_(member,'Full Name'):'','Eligible Share Capital':memberTotals[id],'Rate %':rateFraction*100,'Dividend Amount':Math.round(memberTotals[id]*rateFraction*100)/100,'AGM Resolution Reference':resolution,'Status':'CALCULATION FOR AUDITOR / AGM REVIEW','Prepared At':new Date()});});
  return {success:true,message:'Year-end calculation recorded for '+fy+': net surplus ₹'+surplus.toFixed(2)+', reserve allocation ₹'+reserve.toFixed(2)+', other appropriation ₹'+other.toFixed(2)+', dividend pool ₹'+dividend.toFixed(2)+'. The closing and reserve posting reference was recorded, but this portal does not create those journal entries; reconcile them in the approved accounting ledger.',surplus:surplus,reserve:reserve,other:other,dividend:dividend,eligibleShareCapital:capital,members:Object.keys(memberTotals).length};
}

/*
 * Duplicate and reconciliation review.  Imported and portal finance rows are
 * never hard-deleted by this workflow.  A suspected duplicate is recorded in
 * an auditable queue; an administrator can accept it as a valid repeated
 * payment or mark it as duplicate/cancelled with a reason.
 */
function epfFinanceDuplicateSourceRows_() {
  return [
    EPF_PORTAL_SHEETS.RECEIPTS, EPF_PORTAL_SHEETS.PAYMENTS,
    EPF_PORTAL_SHEETS.JOURNAL, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,
    EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS,
    EPF_FINANCE_SHEETS_.VOUCHERS, EPF_FINANCE_SHEETS_.BANK_RECONCILIATION
  ];
}

// A record that was cancelled, voided, reversed or taken back is no longer
// money, so it cannot be a duplicate of anything (owner, 26-12-2026: a share
// fee voided by the PNB reset was listed against the one that stands; the
// status VOIDED was not recognised, only VOID).
const EPF_FINANCE_NOT_COUNTED_ = /VOID|REVERS|CANCEL|REJECT|WITHDR|DUPLICATE|NOT_RECEIVED|MOVED|TAKEN_BACK|^RESET$/;

function epfFinanceStillCounts_(row) {
  if (/REVERSAL/i.test(String(epfReadCell_(row, 'Source Type') || ''))) return false;
  return !['Status','Verification Status','Request Status','Posting Status','Accounting Status'].some(function (name) {
    return EPF_FINANCE_NOT_COUNTED_.test(String(epfReadCell_(row, name) || '').trim().toUpperCase());
  });
}

function epfFinanceRecordId_(row) {
  return String(epfFinanceCleanupFirst_(row, ['Transaction ID','Intimation ID','Receipt Number','Payment ID','Journal Entry ID','Voucher Number','Reconciliation ID','Import Batch']) || '');
}

// The cases still to be decided. A case where one of the two records has been
// cancelled meanwhile is settled: the other one stands. Worked out from the
// records each time; nothing is written.
function epfFinancePendingDuplicates_() {
  const sheets = {}, waiting = [];
  let settled = 0;
  const counts = function (name, rowNumber, id) {
    if (!sheets[name]) {
      const s = sheets[name] = { rows:{}, ids:{} };
      (epfReadTable_(name, false).records || []).forEach(function (r) {
        const x = { id:epfFinanceRecordId_(r), live:epfFinanceStillCounts_(r) };
        s.rows[Number(r._rowNumber)] = x; if (x.id) s.ids[x.id] = s.ids[x.id] || x.live;
      });
    }
    const at = sheets[name].rows[rowNumber];
    if (at && (!id || at.id === id)) return at.live;
    return id && Object.prototype.hasOwnProperty.call(sheets[name].ids, id) ? sheets[name].ids[id] : true;
  };
  epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true).records.forEach(function (row) {
    if (String(epfReadCell_(row, 'Status') || '').toUpperCase() !== 'PENDING') return;
    const both = ['A','B'].every(function (side) {
      const name = String(epfReadCell_(row, 'Source ' + side) || '');
      return !name || counts(name, Number(epfReadCell_(row, 'Row ' + side)) || 0, String(epfReadCell_(row, 'Record ' + side) || ''));
    });
    if (both) waiting.push(row); else settled++;
  });
  return { rows:waiting, settled:settled };
}

function epfFinanceDuplicateItem_(sheetName, row) {
  const date = epfFinanceDate_(epfFinanceCleanupFirst_(row, ['Transaction Date','Payment Date','Entry Date','Date','Submitted Date','Created At','Imported At']));
  const amountText = epfFinanceCleanupFirst_(row, ['Amount','Total Amount','Payment Amount','Receipt Amount','Debit','Credit','Loan Amount','Principal Amount']);
  const amount = Math.abs(Number(String(amountText == null ? '' : amountText).replace(/,/g,'')) || 0);
  const memberId = String(epfFinanceCleanupFirst_(row, ['Member ID','Applicant Member ID','Borrower Member ID']) || '').trim();
  const ledger = String(epfFinanceCleanupFirst_(row, ['Ledger Name','Account Name','Bank Ledger Name','Counterparty Ledger Name']) || '').trim();
  const category = String(epfFinanceCleanupFirst_(row, ['Receipt / Payment Category','Payment Category','Transaction Type','Source Type','Particulars']) || '').trim();
  const reference = String(epfFinanceCleanupFirst_(row, ['Reference','UPI Transaction ID / UTR','Bank/UPI Reference','Voucher Number','Receipt Number','Payment ID','Transaction ID']) || '').trim();
  const entryClass = String(epfFinanceCleanupFirst_(row, ['Receipt / Payment','Entry Class','Transaction Class','Voucher Type']) || '').trim();
  const status = String(epfFinanceCleanupFirst_(row, ['Status','Verification Status','Request Status','Posting Status','Accounting Status']) || '').trim().toUpperCase();
  if (!date || !amount || !epfFinanceStillCounts_(row)) return null;
  const dateKey = Utilities.formatDate(date, 'Asia/Kolkata', 'yyyy-MM-dd');
  const identity = epfNormalize_(memberId || ledger || sheetName);
  const refKey = epfNormalize_(reference);
  const categoryKey = epfNormalize_(category);
  const fingerprint = [dateKey, amount.toFixed(2), identity, categoryKey, refKey].join('|');
  return { sheetName:sheetName, rowNumber:Number(row._rowNumber || 0), recordId:epfFinanceRecordId_(row), memberId:memberId, date:date, dateKey:dateKey, amount:amount, category:category, reference:reference, entryClass:entryClass, status:status, fingerprint:fingerprint, hasReference:!!refKey };
}

function epfFinanceCollectDuplicateAlerts_(persist) {
  epfFinanceEnsure_();
  const items = [], byFingerprint = {};
  epfFinanceDuplicateSourceRows_().forEach(function (sheetName) {
    const table = epfReadTable_(sheetName, false);
    if (!table.sheet) return;
    table.records.slice(0, 20000).forEach(function (row) {
      const item = epfFinanceDuplicateItem_(sheetName, row);
      if (!item) return;
      items.push(item);
      (byFingerprint[item.fingerprint] || (byFingerprint[item.fingerprint] = [])).push(item);
    });
  });
  const alerts = [], prior = {};
  epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true).records.forEach(function (row) {
    const key = String(epfReadCell_(row, 'Pair Key') || '').trim(); if (key) prior[key] = true;
  });
  Object.keys(byFingerprint).forEach(function (fingerprint) {
    const group = byFingerprint[fingerprint].slice();
    if (group.length < 2) return;
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const a = group[i], b = group[j];
      // Without a bank/UPI/voucher reference, only flag exact repeats in the
      // same source; recurring instalments on the same day across sources are
      // not silently treated as duplicates.
      if (!a.hasReference && !b.hasReference && a.sheetName !== b.sheetName) continue;
      const left = a.sheetName + '#' + a.rowNumber, right = b.sheetName + '#' + b.rowNumber;
      const pairKey = [left, right].sort().join('|');
      if (prior[pairKey]) continue;
      const reason = a.reference && b.reference && epfNormalize_(a.reference) === epfNormalize_(b.reference) ? 'Same payment/reference appears in more than one finance source.' : 'Same date, amount, account/member and category appear more than once.';
      alerts.push({ pairKey:pairKey, fingerprint:fingerprint, a:a, b:b, reason:reason });
    }
  });
  if (persist && alerts.length) {
    const table = epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true), values = alerts.map(function (x) {
      const item = {
        'Duplicate Alert ID':epfNewId_('DUP'),'Pair Key':x.pairKey,'Fingerprint':x.fingerprint,
        'Source A':x.a.sheetName,'Row A':x.a.rowNumber,'Record A':x.a.recordId,
        'Source B':x.b.sheetName,'Row B':x.b.rowNumber,'Record B':x.b.recordId,
        'Member ID':x.a.memberId || x.b.memberId,'Transaction Date':x.a.date,
        'Entry Class':x.a.entryClass || x.b.entryClass,'Category':x.a.category || x.b.category,
        'Amount':x.a.amount,'Reference':x.a.reference || x.b.reference,'Reason':x.reason,
        'Status':'PENDING','Detected At':new Date(),'Reviewed By':'','Reviewed At':'','Review Note':'',
        'Source A Date':x.a.date,'Source A Category':x.a.category,'Source A Amount':x.a.amount,'Source A Reference':x.a.reference,'Source A Status':x.a.status,
        'Source B Date':x.b.date,'Source B Category':x.b.category,'Source B Amount':x.b.amount,'Source B Reference':x.b.reference,'Source B Status':x.b.status,
        'Duplicate Source Side':'','Source Cancelled':'','Member Notice Status':'','Member Notice Sent At':'','Member Notice Error':'','Member Notice Acknowledged At':''
      };
      return table.headers.map(function (header) { return Object.prototype.hasOwnProperty.call(item, header) ? item[header] : ''; });
    });
    table.sheet.getRange(table.sheet.getLastRow() + 1, 1, values.length, values[0].length).setValues(values);
  }
  const pending = epfFinancePendingDuplicates_();
  const rows = pending.rows.map(function (row) {
    const out = {}; Object.keys(row).forEach(function (key) { if (key.charAt(0) !== '_') out[key] = row[key] instanceof Date ? Utilities.formatDate(row[key], 'Asia/Kolkata', 'yyyy-MM-dd HH:mm') : row[key]; }); return out;
  });
  return { rows:rows, settled:pending.settled };
}

function epfFinanceScanDuplicateAlerts(token) {
  epfRequireAdmin_(token);
  const found = epfFinanceCollectDuplicateAlerts_(true);
  return { success:true, rows:found.rows, settled:found.settled, message:'Duplicate review queue refreshed. Source transactions were not deleted.' };
}

function epfFinanceDuplicateMemberDetail_(row, side) {
  const prefix = side === 'A' ? 'Source A ' : 'Source B ';
  const date = epfFinanceDate_(epfReadCell_(row, prefix + 'Date'));
  return {
    source:String(epfReadCell_(row, side === 'A' ? 'Source A' : 'Source B') || ''),
    row:Number(epfReadCell_(row, side === 'A' ? 'Row A' : 'Row B')) || 0,
    recordId:String(epfReadCell_(row, side === 'A' ? 'Record A' : 'Record B') || ''),
    date:date ? Utilities.formatDate(date, 'Asia/Kolkata', 'dd-MMM-yyyy') : 'Date not recorded',
    category:String(epfReadCell_(row, prefix + 'Category') || epfReadCell_(row, 'Category') || 'Payment'),
    amount:Number(epfReadCell_(row, prefix + 'Amount')) || 0,
    reference:String(epfReadCell_(row, prefix + 'Reference') || ''),
    status:String(epfReadCell_(row, prefix + 'Status') || '')
  };
}

function epfFinanceResolveDuplicateAlert(token, alertId, decision, note, duplicateSide) {
  const admin = epfRequireAdmin_(token); epfFinanceEnsure_();
  const id = epfRequired_(alertId, 'Duplicate alert'), action = String(decision || '').trim().toUpperCase();
  if (['ACCEPT','MARK_DUPLICATE'].indexOf(action) < 0) throw new Error('Choose Accept as valid or Mark duplicate / cancel.');
  const table = epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true), row = table.records.find(function (item) { return String(epfReadCell_(item, 'Duplicate Alert ID') || '') === id; });
  if (!row) throw new Error('Duplicate alert was not found. Refresh the queue.');
  if (String(epfReadCell_(row, 'Status') || '').toUpperCase() !== 'PENDING') throw new Error('This duplicate alert has already been reviewed.');
  const reason = String(note || '').trim() || (action === 'MARK_DUPLICATE' ? 'The same payment was recorded twice.' : '');
  const side = String(duplicateSide || '').trim().toUpperCase();
  if (action === 'MARK_DUPLICATE' && ['A','B'].indexOf(side) < 0) throw new Error('Select which of the two listed records is the duplicate copy.');
  const duplicate = action === 'MARK_DUPLICATE' ? epfFinanceDuplicateMemberDetail_(row, side) : null;
  const other = action === 'MARK_DUPLICATE' ? epfFinanceDuplicateMemberDetail_(row, side === 'A' ? 'B' : 'A') : null;
  const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
  let sourceCancelled = false;
  // A still-pending member intimation can be cancelled without touching a
  // receipt or ledger posting. Posted accounting rows are retained and require
  // the Society's normal reversal process if a balance correction is needed.
  if (action === 'MARK_DUPLICATE' && duplicate.source === EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS && duplicate.row > 1) {
    const sourceTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Verification Status','Verification Remarks','Duplicate Alert ID','Duplicate Of Source','Duplicate Of Row','Duplicate Cancellation Reason','Duplicate Cancelled By','Duplicate Cancelled At']);
    const sourceRecord = sourceTable.records.find(function (item) { return Number(item._rowNumber) === duplicate.row && String(epfReadCell_(item, 'Intimation ID') || '') === duplicate.recordId && epfMemberIdMatches_(epfReadCell_(item, 'Member ID'), memberId); });
    if (sourceRecord) {
      const sourceStatus = epfNormalize_(epfReadCell_(sourceRecord, 'Verification Status'));
      if (['pending','pendingverification','submitted','underreview'].indexOf(sourceStatus) >= 0) {
        epfSetRecordFields_(sourceTable, sourceRecord, {
          'Verification Status':'DUPLICATE_CANCELLED','Verification Remarks':reason,
          'Duplicate Alert ID':id,'Duplicate Of Source':other.source,'Duplicate Of Row':other.row,
          'Duplicate Cancellation Reason':reason,'Duplicate Cancelled By':admin.userId,'Duplicate Cancelled At':new Date()
        });
        sourceCancelled = true;
      }
    }
  }
  const noticeStatus = action === 'MARK_DUPLICATE' ? 'PENDING' : '';
  epfSetRecordFields_(table, row, {
    'Status':action === 'ACCEPT' ? 'ACCEPTED_AS_VALID' : 'DUPLICATE_MARKED',
    'Reviewed By':admin.userId,'Reviewed At':new Date(),
    'Review Note':reason || (action === 'ACCEPT' ? 'Reviewed and accepted as a valid repeated entry.' : 'Marked as duplicate / cancelled by administrator.'),
    'Duplicate Source Side':side,'Source Cancelled':sourceCancelled ? 'YES' : 'NO','Member Notice Status':noticeStatus,'Member Notice Error':'','Member Notice Sent At':''
  });
  if (action === 'ACCEPT') return { success:true, message:'The repeated entry was accepted as valid and retained.' };

  let noticeStatusFinal = 'NO_MEMBER_EMAIL';
  let noticeError = '';
  const member = memberId && typeof epfGetMemberRecord_ === 'function' ? epfGetMemberRecord_(memberId) : null;
  let email = String(member && (epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email')) || '').trim();
  try { if (member && typeof intakeRegisteredEmail_ === 'function') email = intakeRegisteredEmail_(member) || email; } catch (emailConflict) { email = ''; }
  const detailsText = function (label, item) {
    return label + ': ' + item.source + ' row ' + item.row + (item.recordId ? ' (record ' + item.recordId + ')' : '') +
      ' · ' + item.date + ' · ' + item.category + ' · ₹' + item.amount.toLocaleString('en-IN') +
      (item.reference ? ' · reference ' + item.reference : '') + (item.status ? ' · status ' + item.status : '');
  };
  const noticeBody = 'Date: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMMM yyyy') +
    '\n\nDear ' + String(member && (epfReadCell_(member, 'Full Name') || epfReadCell_(member, 'Member Name')) || 'Member') +
    ',\n\nThe Society reviewed two payment records linked to your account and marked one record as a possible duplicate/cancelled.\n\n' +
    detailsText('Record retained for comparison', other) + '\n' + detailsText('Record marked duplicate', duplicate) +
    '\n\nAdministrator reason: ' + reason +
    '\n\n' + (sourceCancelled
      ? 'The duplicate was an unverified payment intimation and has been cancelled. It was not posted as a receipt.'
      : 'The original record is retained for audit. If it is already posted in the accounting registers, any balance correction must be made through an authorised reversal; this notice does not delete or reverse a posted receipt.') +
    '\n\nIf you believe this decision is incorrect, contact the Society and quote duplicate alert ' + id + '.\n\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited';
  if (email && email.indexOf('@') > 0) {
    try {
      epfSendSocietyEmail_({to:email,subject:'Society payment duplicate review – ' + id,body:noticeBody});
      noticeStatusFinal = 'SENT';
    } catch (mailError) { noticeStatusFinal = 'FAILED'; noticeError = String(mailError && mailError.message || mailError || 'Email delivery failed.').slice(0,500); }
  }
  epfSetRecordFields_(table, row, {'Member Notice Status':noticeStatusFinal,'Member Notice Sent At':noticeStatusFinal === 'SENT' ? new Date() : '', 'Member Notice Error':noticeError});
  return { success:true, message:sourceCancelled ? 'Noted. The member’s waiting payment was cancelled. ' : 'Noted as the extra copy. It is already in the accounts and still counts there: take it out with Payment Verification or Cash & Bank Book → PNB Statement. ' + (noticeStatusFinal === 'SENT' ? 'The detailed notice waits in Emails to be sent; the in-app notice remains available until the member acknowledges it.' : noticeStatusFinal === 'FAILED' ? 'Email could not be delivered; the detailed in-app notice remains available to the member.' : 'No verified member email is available; the detailed in-app notice remains available to the member.') };
}

function epfFinanceGetMemberDuplicateNotice(token, alertId) {
  const member = epfRequireMember_(token), id = epfRequired_(alertId, 'Duplicate alert');
  epfFinanceEnsure_();
  const table = epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true);
  const row = table.records.find(function (item) {
    return String(epfReadCell_(item, 'Duplicate Alert ID') || '') === id &&
      epfMemberIdMatches_(epfReadCell_(item, 'Member ID'), member.memberId) &&
      String(epfReadCell_(item, 'Status') || '').toUpperCase() === 'DUPLICATE_MARKED';
  });
  if (!row) throw new Error('This duplicate-payment notice is not linked to your member account.');
  return {success:true,alertId:id,memberId:member.memberId,reason:String(epfReadCell_(row, 'Review Note') || ''),noticeStatus:String(epfReadCell_(row, 'Member Notice Status') || ''),noticeError:String(epfReadCell_(row, 'Member Notice Error') || ''),duplicateSide:String(epfReadCell_(row, 'Duplicate Source Side') || ''),recordA:epfFinanceDuplicateMemberDetail_(row, 'A'),recordB:epfFinanceDuplicateMemberDetail_(row, 'B'),acknowledged:!!epfReadCell_(row, 'Member Notice Acknowledged At')};
}

function epfFinanceAcknowledgeMemberDuplicateNotice(token, alertId) {
  const member = epfRequireMember_(token), id = epfRequired_(alertId, 'Duplicate alert');
  epfFinanceEnsure_();
  const table = epfReadTable_(EPF_FINANCE_SHEETS_.DUPLICATES, true);
  const row = table.records.find(function (item) {
    return String(epfReadCell_(item, 'Duplicate Alert ID') || '') === id &&
      epfMemberIdMatches_(epfReadCell_(item, 'Member ID'), member.memberId) &&
      String(epfReadCell_(item, 'Status') || '').toUpperCase() === 'DUPLICATE_MARKED';
  });
  if (!row) throw new Error('This duplicate-payment notice is not linked to your member account.');
  if (!epfReadCell_(row, 'Member Notice Acknowledged At')) epfSetRecordFields_(table, row, {'Member Notice Acknowledged At':new Date()});
  return {success:true,message:'Your acknowledgement was recorded. The original transaction and review reason remain in the Society audit history.'};
}
