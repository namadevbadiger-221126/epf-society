/*
 * Feedback asked after Log out (owner, 25-12-2026): thanks, then two questions
 * answered by pressing, never compulsory. Nothing else in the portal reads or
 * waits for it. Page: AppFeedbackUI.html. Same file in both apps.
 * The words the member sees stand in AppFeedbackUI.html with the same codes.
 */
const EPF_FB_SHEET_ = 'App Feedback';
const EPF_FB_COLUMNS_ = ['Feedback ID', 'Given At', 'Member ID', 'Difficult', 'Liked Most', 'Suggestion', 'Reviewed By', 'Reviewed At'];
const EPF_FB_DIFFICULT_ = { NONE: 'Nothing was difficult', LOGIN: 'Logging in', FIND: 'Finding an option', PAY: 'Payment or receipt', LOAN: 'Loan application', DETAILS: 'Changing details', READ: 'Words not clear', SLOW: 'It was slow' };
const EPF_FB_LIKED_ = { EASY: 'Easy to use', PAY: 'Payment by QR', ACCOUNT: 'Loan and share details', LOAN: 'Smart Loan', HOME: 'No office visit', KANNADA: 'Kannada words' };

function epfFbTable_() {
  if (!epfFindSheet_(EPF_FB_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_FB_SHEET_);
    sheet.getRange(1, 1, 1, EPF_FB_COLUMNS_.length).setValues([EPF_FB_COLUMNS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_FB_SHEET_, EPF_FB_COLUMNS_);
}

// Codes to the words kept in the sheet; an unknown code is refused.
function epfFbWords_(codes, list) {
  const picked = (Array.isArray(codes) ? codes : []).map(String).filter(function (c, i, all) { return all.indexOf(c) === i; });
  if (picked.some(function (c) { return !Object.prototype.hasOwnProperty.call(list, c); })) throw new Error('Choose from the answers shown.');
  return picked.map(function (c) { return list[c]; }).join(', ');
}

// Sent by the page with the session that has just been closed on the device.
function epfMemberAppFeedback(token, input) {
  const lock = LockService.getScriptLock();
  try {
    const memberId = epfRequireMember_(token).memberId, x = input || {};
    const difficult = epfFbWords_(x.difficult, EPF_FB_DIFFICULT_), liked = epfFbWords_(x.liked, EPF_FB_LIKED_);
    const text = epfLimit_(x.suggestion, 500, 'Your suggestion');
    if (!difficult && !liked && !text) throw new Error('Press one answer, or leave without answering.');
    lock.waitLock(15000);
    epfCacheDirty_();
    const today = epfToClientValue_(new Date());
    const given = epfFbTable_().records.filter(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && epfToClientValue_(epfReadCell_(r, 'Given At')) === today; });
    if (given.length >= 5) return { success: true, message: 'Thank you. We already have your feedback of today.' };
    epfAppendRecordUnlocked_(EPF_FB_SHEET_, { 'Feedback ID': epfNewId_('FB'), 'Given At': new Date(), 'Member ID': memberId, 'Difficult': difficult, 'Liked Most': liked,
      'Suggestion': /^[=+\-@]/.test(text) ? "'" + text : text });   // never taken as a formula by the sheet
    epfCacheDirty_();
    return { success: true, message: 'Thank you. Your feedback has reached the Society.' };
  } catch (error) { return { success: false, message: error && error.message || 'The feedback could not be saved.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

// Administrator: how often each answer was given, and the latest 100.
function epfAdminAppFeedback(token) {
  try {
    epfRequireAdmin_(token);
    const rows = epfFindSheet_(EPF_FB_SHEET_) ? epfReadTable_(EPF_FB_SHEET_, false).records.filter(function (r) { return String(epfReadCell_(r, 'Feedback ID') || '').trim(); }) : [];
    const from = Date.now() - 30 * 86400000, names = {};
    if (rows.length) epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (m) { names[String(epfReadCell_(m, 'Member ID')).trim()] = epfMemberDisplayName_(m); });
    const recent = function (r) { const d = epfReadCell_(r, 'Given At'); return Object.prototype.toString.call(d) === '[object Date]' && d.getTime() >= from; };
    const count = function (column, list) {
      return Object.keys(list).map(function (code) {
        const hits = rows.filter(function (r) { return String(epfReadCell_(r, column) || '').split(', ').indexOf(list[code]) >= 0; });
        return { text: list[code], all: hits.length, recent: hits.filter(recent).length };
      }).filter(function (x) { return x.all; }).sort(function (a, b) { return b.all - a.all; });
    };
    return epfClientSafe_({ success: true, total: rows.length, recent: rows.filter(recent).length, open: rows.filter(function (r) { return !epfReadCell_(r, 'Reviewed By'); }).length,
      difficult: count('Difficult', EPF_FB_DIFFICULT_), liked: count('Liked Most', EPF_FB_LIKED_),
      rows: rows.slice(-100).reverse().map(function (r) {
        const id = String(epfReadCell_(r, 'Member ID') || '').trim();
        return { id: String(epfReadCell_(r, 'Feedback ID')), date: epfReadCell_(r, 'Given At'), memberId: id, name: names[id] || '', difficult: String(epfReadCell_(r, 'Difficult') || ''), liked: String(epfReadCell_(r, 'Liked Most') || ''),
          suggestion: String(epfReadCell_(r, 'Suggestion') || '').replace(/^'(?=[=+\-@])/, ''), flag: epfReadCell_(r, 'Reviewed By') ? 'ADMIN1' : 'PROVISIONAL' };
      }) });
  } catch (error) { return { success: false, message: error && error.message || 'The feedback could not be loaded.' }; }
}

// ids: the feedback shown on the screen, so that one that came meanwhile stays unread.
function epfAdminAppFeedbackReviewed(token, ids) {
  const lock = LockService.getScriptLock();
  try {
    const admin = epfRequireAdmin_(token), shown = (Array.isArray(ids) ? ids : []).map(String);
    lock.waitLock(20000);
    epfCacheDirty_();
    const table = epfFbTable_(), open = table.records.filter(function (r) { return !epfReadCell_(r, 'Reviewed By') && shown.indexOf(String(epfReadCell_(r, 'Feedback ID'))) >= 0; });
    open.forEach(function (r) { epfSetRecordFields_(table, r, { 'Reviewed By': admin.userId, 'Reviewed At': new Date() }); });
    epfCacheDirty_();
    return { success: true, message: open.length ? open.length + ' marked as reviewed.' : 'All of them were already reviewed.' };
  } catch (error) { return { success: false, message: error && error.message || 'It could not be recorded.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}
