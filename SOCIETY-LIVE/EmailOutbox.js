/*
 * Emails to be sent (owner, 26-12-2026): "Dont send any email directly when
 * submits any record … show it in a separate folder option as email tobe sent".
 * Same file in both apps; page: EmailOutboxUI.html.
 *
 * epfSendSocietyEmail_ (Main.js) puts every email here. An administrator sends
 * one or several, or leaves them unsent; nothing goes out by itself.
 * Only a call with `now: true` is sent at once. That is allowed for two things:
 *   1. a code or private link somebody asked for to go on (login, consent), and
 *   2. a button whose only purpose is to send that email (reminder, notice).
 */
const EPF_MAIL_SHEET_ = 'Emails To Be Sent';
const EPF_MAIL_COLUMNS_ = ['Email ID', 'Prepared At', 'To', 'Subject', 'Message', 'Message (continued)', 'Details', 'Attachments', 'App Address', 'Status', 'Sent At', 'Decided By', 'Error'];
const EPF_MAIL_CELL_ = 45000;          // a sheet cell holds at most 50,000 characters
const EPF_MAIL_FOLDER_ = 'EPF Emails To Be Sent (attachments)';
let EPF_DRY_OUTBOX_ = false;           // dry run of this file only

function epfMailTable_() {
  if (!epfFindSheet_(EPF_MAIL_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_MAIL_SHEET_);
    sheet.getRange(1, 1, 1, EPF_MAIL_COLUMNS_.length).setValues([EPF_MAIL_COLUMNS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_MAIL_SHEET_, EPF_MAIL_COLUMNS_);
}

// Never read as a formula by the sheet.
function epfMailText_(value) { const s = String(value == null ? '' : value); return /^[=+\-@']/.test(s) ? "'" + s : s; }

function epfMailKeep_(options) {
  if (!/@/.test(String(options.to || ''))) throw new Error('The email address is missing.');
  const details = Object.assign({}, options), body = String(options.body == null ? '' : options.body), files = [];
  ['to', 'subject', 'body', 'attachments', 'inlineImages'].forEach(function (k) { delete details[k]; });
  if (body.length > EPF_MAIL_CELL_ * 2) throw new Error('The email is too long to be kept.');
  (options.attachments || []).forEach(function (a) {
    const found = epfDriveFoldersByName_(EPF_MAIL_FOLDER_), folder = found.hasNext() ? found.next() : epfDriveCreateFolder_(EPF_MAIL_FOLDER_);
    const blob = a.getBlob ? a.getBlob() : a, file = folder.createFile(blob);
    files.push({ id: file.getId(), name: String(blob.getName() || file.getName()) });
  });
  if (!epfFindSheet_(EPF_MAIL_SHEET_)) epfMailTable_();
  epfAppendRecordUnlocked_(EPF_MAIL_SHEET_, { 'Email ID': epfNewId_('EML'), 'Prepared At': new Date(), 'To': String(options.to), 'Subject': epfMailText_(options.subject || 'Society update'),
    'Message': epfMailText_(body.slice(0, EPF_MAIL_CELL_)), 'Message (continued)': epfMailText_(body.slice(EPF_MAIL_CELL_)), 'Details': JSON.stringify(details), 'Attachments': files.length ? JSON.stringify(files) : '',
    'App Address': String(ScriptApp.getService().getUrl() || ''), 'Status': 'WAITING', 'Sent At': '', 'Decided By': '', 'Error': '' });
  epfCacheDirty_();
  return { queued: true };
}

function epfMailCell_(row, name) { return String(epfReadCell_(row, name) == null ? '' : epfReadCell_(row, name)).replace(/^'(?=[=+\-@'])/, ''); }
function epfMailBody_(row) { return epfMailCell_(row, 'Message') + epfMailCell_(row, 'Message (continued)'); }
function epfMailFiles_(row) { return epfSafeCall_(function () { return JSON.parse(epfMailCell_(row, 'Attachments') || '[]'); }, []); }

// The record an email came from: the first record number in the subject, else in the text.
function epfMailAbout_(subject, body) {
  const find = function (s) { return (String(s).match(/\b(?:PI|RCP|LA|PLAN|FLAN|FIXD|SPAN|MCR|REQ|MEM|MA|PCR|LTX|RUL?E?|REC|NCR)-[A-Z0-9][A-Z0-9-]*/) || [''])[0]; };
  return find(subject) || find(body);
}

function epfAdminMailList(token) {
  try {
    epfRequireAdmin_(token);
    const all = epfFindSheet_(EPF_MAIL_SHEET_) ? epfReadTable_(EPF_MAIL_SHEET_, false).records.filter(function (r) { return epfMailCell_(r, 'Email ID'); }) : [];
    const who = {}, tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
    if (all.length) epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (m) {
      const email = String(epfReadCell_(m, 'Email ID') || '').trim().toLowerCase();
      if (email && !who[email]) who[email] = { id: String(epfReadCell_(m, 'Member ID') || ''), name: epfMemberDisplayName_(m) };
    });
    const when = function (v) { return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, tz, 'dd-MM-yyyy HH:mm') : String(v || ''); };
    const out = function (r) {
      const to = epfMailCell_(r, 'To'), subject = epfMailCell_(r, 'Subject'), m = who[to.trim().toLowerCase()] || {}, status = epfMailCell_(r, 'Status');
      return { id: epfMailCell_(r, 'Email ID'), at: when(epfReadCell_(r, 'Prepared At')), to: to, name: m.name || '', memberId: m.id || '', subject: subject, about: epfMailAbout_(subject, epfMailBody_(r)),
        files: epfMailFiles_(r).map(function (f) { return f.name; }), status: status, sentAt: when(epfReadCell_(r, 'Sent At')), by: epfMailCell_(r, 'Decided By'),
        error: status === 'SENDING' ? 'The last try stopped part-way: it may have reached the member already.' : epfMailCell_(r, 'Error') };
    };
    const open = function (r) { return ['WAITING', 'SENDING'].indexOf(epfMailCell_(r, 'Status')) >= 0; };
    const waiting = all.filter(open), done = all.filter(function (r) { return !open(r); });
    return epfClientSafe_({ success: true, total: waiting.length, waiting: waiting.slice(-300).reverse().map(out), done: done.slice(-50).reverse().map(out) });
  } catch (error) { return { success: false, message: error && error.message || 'The emails could not be loaded.' }; }
}

function epfAdminMailRead(token, id) {
  try {
    epfRequireAdmin_(token);
    const row = epfReadTable_(EPF_MAIL_SHEET_, true).records.find(function (r) { return epfMailCell_(r, 'Email ID') === String(id); });
    if (!row) throw new Error('This email was not found.');
    return { success: true, body: epfMailBody_(row) };
  } catch (error) { return { success: false, message: error && error.message || 'The email could not be opened.' }; }
}

// One email is taken by one press only: its row is marked before it is sent.
function epfMailTake_(id, from, fields) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    epfCacheDirty_();
    const table = epfMailTable_(), row = table.records.find(function (r) { return epfMailCell_(r, 'Email ID') === String(id); });
    if (!row || from.indexOf(epfMailCell_(row, 'Status')) < 0) return null;
    // Another press is sending it right now; a try older than five minutes was cut off.
    const tried = epfReadCell_(row, 'Sent At');
    if (epfMailCell_(row, 'Status') === 'SENDING' && tried instanceof Date && Date.now() - tried.getTime() < 300000) return null;
    epfSetRecordFields_(table, row, fields);
    SpreadsheetApp.flush();
    return row;
  } finally { lock.releaseLock(); }
}

// ids: at most ten for one call; the page sends the rest in further calls.
function epfAdminMailSend(token, ids) {
  try { return epfMailSendMany_(epfRequireAdmin_(token), ids); }
  catch (error) { return { success: false, message: error && error.message || 'The emails could not be sent.' }; }
}
// Also used by the Loan Papers page for its own emails (LoanPapers.js).
function epfMailSendMany_(admin, ids) {
    const sent = [], failed = [];
    (Array.isArray(ids) ? ids : []).slice(0, 10).forEach(function (id) {
      const row = epfMailTake_(id, ['WAITING', 'SENDING'], { 'Status': 'SENDING', 'Sent At': new Date(), 'Decided By': admin.userId, 'Error': '' });
      if (!row) return;
      const mark = function (fields) { epfSetRecordFields_(epfMailTable_(), row, fields); };
      try {
        const own = String(ScriptApp.getService().getUrl() || ''), files = epfMailFiles_(row), address = epfMailCell_(row, 'App Address');
        const options = Object.assign(JSON.parse(epfMailCell_(row, 'Details') || '{}'), { to: epfMailCell_(row, 'To'), subject: epfMailCell_(row, 'Subject'), body: epfMailBody_(row) });
        if (files.length) options.attachments = files.map(function (f) {
          try { return DriveApp.getFileById(f.id).getBlob().setName(f.name); }
          catch (error) { throw new Error('Its attachment “' + f.name + '” cannot be opened from here' + (address && address !== own ? '. This email was made in the other app: send it there.' : '.')); }
        });
        epfMailSendNow_(options, address);
        mark({ 'Status': 'SENT', 'Sent At': new Date(), 'Details': '' });
        files.forEach(function (f) { epfSafeCall_(function () { DriveApp.getFileById(f.id).setTrashed(true); }, null); });
        sent.push(String(id));
      } catch (error) {
        const text = String(error && error.message || error || 'The mail service refused it.').slice(0, 400);
        mark({ 'Status': 'WAITING', 'Sent At': '', 'Error': text });
        failed.push({ id: String(id), message: text });
      }
    });
    epfCacheDirty_();
    return { success: true, sent: sent, failed: failed };
}

// what: LEAVE = not to be sent, BACK = waiting again.
function epfAdminMailSetAside(token, ids, what) {
  try {
    const admin = epfRequireAdmin_(token), back = what === 'BACK', wanted = (Array.isArray(ids) ? ids : []).map(String);
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      epfCacheDirty_();
      const table = epfMailTable_(), rows = table.records.filter(function (r) { return wanted.indexOf(epfMailCell_(r, 'Email ID')) >= 0 && (back ? ['NOT_SENT'] : ['WAITING', 'SENDING']).indexOf(epfMailCell_(r, 'Status')) >= 0; });
      rows.forEach(function (r) { epfSetRecordFields_(table, r, { 'Status': back ? 'WAITING' : 'NOT_SENT', 'Decided By': admin.userId, 'Error': '' }); });
      epfCacheDirty_();
      return { success: true, count: rows.length };
    } finally { lock.releaseLock(); }
  } catch (error) { return { success: false, message: error && error.message || 'It could not be recorded.' }; }
}
