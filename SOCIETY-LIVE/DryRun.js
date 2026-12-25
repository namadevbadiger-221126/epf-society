/*
 * Dry run sandbox (21-12-2026, owner: test the big features that were never
 * run in Apps Script, without changing any real record).
 *
 * While a dry run is on (EPF_DRY_RUN_ set), every spreadsheet the portal opens
 * through epfOpenById_ / epfCreateSpreadsheet_ / epfGetSpreadsheet_ is an
 * in-memory copy: the real file is only READ (once per sheet), and every
 * set…/append…/insert…/delete… goes to the copy. Emails are collected, not
 * sent. At the end the copy is thrown away. Nothing is written to Google
 * Sheets, Gmail or Drive by the portal code while the sandbox is on.
 *
 * The scenarios that use it are in DryRunTests.js (editor functions
 * epfDryRun…). Read the Execution log for the report.
 *
 * Two modes:
 *   made-up (default): the Master Database and the bank statement archive
 *     keep only their header rows (plus the settings / users / ledger map
 *     sheets, which are read as they are); the scenario then adds made-up
 *     members, loans and bank lines. The Tally bridge is read as it is.
 *   real rows: every sheet is copied with its real rows and the made-up
 *     records are added to them (slower; shows how the features behave next
 *     to the real data).
 */

let EPF_DRY_RUN_ = null;

// Sheets read in full even in made-up mode (settings, logins, ledger names).
const EPF_DRY_KEEP_ROWS_ = ['Society Settings', 'Tally Export Ledger Map'];

function epfOpenById_(id) {
  if (EPF_TEST_) id = epfTestId_(id);   // test members (TestMembers.js): their own copy
  if (EPF_DRY_RUN_) return epfDryBook_(String(id || '').trim()).api;
  return SpreadsheetApp.openById(id);
}

function epfCreateSpreadsheet_(name) {
  if (EPF_TEST_) { const state = EPF_TEST_; EPF_TEST_ = null; try { const made = epfCreateSpreadsheet_(name); epfTestRegister_(state, '', made); epfTestSaveState_(state); return made; } finally { EPF_TEST_ = state; } }
  if (EPF_DRY_RUN_) {
    const id = 'DRYRUN-NEW-' + (++EPF_DRY_RUN_.seq);
    const book = new EpfDryBook_(id, String(name || 'Untitled'), null, true);
    EPF_DRY_RUN_.books[id] = book;
    EPF_DRY_RUN_.created.push(String(name || 'Untitled') + ' (' + id + ')');
    return book.api;
  }
  return SpreadsheetApp.create(name);
}

function epfDryRunActive_() { return !!EPF_DRY_RUN_; }

// Google Docs, Drive folders and files are never made during a dry run: the
// step stops here (most callers then report that the PDF was not made) and the
// report lists what would have been made.
function epfDryRefuse_(what) {
  if (!EPF_DRY_RUN_) return;
  EPF_DRY_RUN_.blocked.push(what);
  throw new Error('Dry run: would ' + what + ' (not done in a dry run).');
}
function epfDocumentCreate_(name) { epfDryRefuse_('make the Google Doc "' + name + '"'); const doc = DocumentApp.create(name); if (EPF_TEST_) DriveApp.getFileById(doc.getId()).moveTo(epfTestFolder_()); return doc; }
function epfDriveCreateFolder_(name) { epfDryRefuse_('make the Drive folder "' + name + '"'); return EPF_TEST_ ? epfTestFolder_() : DriveApp.createFolder(name); }
function epfDriveFoldersByName_(name) { epfDryRefuse_('save a file in the Drive folder "' + name + '"'); return EPF_TEST_ ? epfTestFolders_() : DriveApp.getFoldersByName(name); }
function epfDriveFilesCreate_(resource, blob, options) { epfDryRefuse_('convert a file in Drive (' + String(resource && resource.name || '') + ')'); return Drive.Files.create(EPF_TEST_ ? Object.assign({}, resource, { parents: [EPF_TEST_.folder] }) : resource, blob, options); }

function epfDryRunStart_(options) {
  const opts = options || {};
  EPF_DRY_RUN_ = { books: Object.create(null), emails: [], blocked: [], created: [], seq: 0, realRows: !!opts.realRows,
    snap: Object.create(null), opener: opts.opener || null, cacheKeys: [] };
  epfDryResetCaches_();
}

function epfDryRunEnd_() {
  if (EPF_DRY_RUN_) {
    try { const cache = epfCache_(); EPF_DRY_RUN_.cacheKeys.forEach(function (k) { cache.remove(k); }); } catch (ignore) {}
  }
  EPF_DRY_RUN_ = null;
  epfDryResetCaches_();
}

function epfDryResetCaches_() {
  EPF_SPREADSHEET_CACHE_ = null;
  EPF_FINANCE_ARCHIVE_CACHE_ = null;
  EPF_VOID_DUPLICATE_SHIFT_ = null;
  epfCacheDirty_();
}

function epfDryBook_(id) {
  const run = EPF_DRY_RUN_;
  if (run.books[id]) return run.books[id];
  const real = run.opener ? run.opener(id) : SpreadsheetApp.openById(id);
  const bridgeId = String(APP_CONFIG && APP_CONFIG.TALLY_BRIDGE_SPREADSHEET_ID || '').trim();
  const headersOnly = !run.realRows && id !== bridgeId && !epfDryIsBridgeSetting_(id);
  const book = new EpfDryBook_(id, real.getName(), real, headersOnly);
  run.books[id] = book;
  return book;
}

function epfDryIsBridgeSetting_(id) {
  // The Tally bridge may also be named in Settings (fallback ID); read it in full.
  try {
    const book = EPF_DRY_RUN_.books['18ysWWxadLCcOMO9DqyK-BIwGrcZJvQiY61HVW-v3k7Q'];
    if (!book) return false;
    const settings = book.sheetByName('Society Settings');
    if (!settings) return false;
    return settings.values.some(function (row) { return /TALLY_BRIDGE_SPREADSHEET_ID|TALLY_FINANCE_SPREADSHEET_ID/i.test(String(row[1] || '')) && String(row[2] || '').trim() === id; });
  } catch (ignore) { return false; }
}

/* ---------- in-memory spreadsheet ---------- */

function EpfDryBook_(id, name, real, headersOnly) {
  const self = this;
  this.id = id; this.name = name; this.real = real; this.headersOnly = headersOnly;
  this.sheets = [];
  if (real) real.getSheets().forEach(function (s) { self.sheets.push(new EpfDrySheet_(self, s.getName(), s)); });
  this.api = epfDryProxy_({
    getId: function () { return self.id; },
    getName: function () { return self.name; },
    rename: function (n) { self.name = String(n); },
    getUrl: function () { return 'https://docs.google.com/spreadsheets/d/' + self.id + '/edit#dry-run'; },
    getSheets: function () { return self.sheets.map(function (s) { return s.api; }); },
    getSheetByName: function (n) { const s = self.sheetByName(n); return s ? s.api : null; },
    insertSheet: function (n) {
      const nameText = typeof n === 'string' ? n : 'Sheet' + (self.sheets.length + 1);
      if (self.sheetByName(nameText)) throw new Error('A sheet with the name "' + nameText + '" already exists.');
      const s = new EpfDrySheet_(self, nameText, null); s.created = true;
      self.sheets.push(s); return s.api;
    },
    deleteSheet: function (sheetApi) {
      const i = self.sheets.findIndex(function (s) { return s.api === sheetApi; });
      if (i >= 0) { self.sheets[i].deleted = true; self.sheets.splice(i, 1); }
    },
    getSpreadsheetTimeZone: function () { return Session.getScriptTimeZone() || 'Asia/Kolkata'; },
    getActiveSheet: function () { return self.sheets.length ? self.sheets[0].api : null; },
    toast: function () {},
    getOwner: function () { return null; },
    getEditors: function () { return []; },
    getViewers: function () { return []; }
  }, 'Spreadsheet');
}
EpfDryBook_.prototype.sheetByName = function (n) {
  const wanted = String(n);
  return this.sheets.find(function (s) { return s.name === wanted; }) || null;
};

function EpfDrySheet_(book, name, real) {
  const self = this;
  this.book = book; this.name = name; this.real = real; this.loaded = !real; this.values = []; this.display = [];
  this.sheetId = Math.floor(Math.random() * 1e9);
  this.api = epfDryProxy_({
    getName: function () { return self.name; },
    setName: function (n) { self.name = String(n); return self.api; },
    getParent: function () { return self.book.api; },
    getSheetId: function () { return self.sheetId; },
    getIndex: function () { return self.book.sheets.indexOf(self) + 1; },
    getType: function () { return 'GRID'; },
    isSheetHidden: function () { return false; },
    getFrozenRows: function () { return 1; },
    getFrozenColumns: function () { return 0; },
    getLastRow: function () { return self.lastRow(); },
    getLastColumn: function () { return self.lastColumn(); },
    getMaxRows: function () { return Math.max(1000, self.lastRow()); },
    getMaxColumns: function () { return Math.max(26, self.lastColumn()); },
    getRange: function (a, b, c, d) { return epfDryRangeFor_(self, a, b, c, d); },
    getDataRange: function () { return epfDryRange_(self, 1, 1, Math.max(1, self.lastRow()), Math.max(1, self.lastColumn())); },
    getSheetValues: function (r, c, nr, nc) { return epfDryRange_(self, r, c, nr < 0 ? self.lastRow() - r + 1 : nr, nc < 0 ? self.lastColumn() - c + 1 : nc).getValues(); },
    appendRow: function (row) { self.ensure(); const r = self.lastRow() + 1; self.write(r, 1, [Array.prototype.slice.call(row)]); return self.api; },
    deleteRow: function (r) { self.ensure(); self.values.splice(r - 1, 1); self.display.splice(r - 1, 1); self.deletedRows = (self.deletedRows || 0) + 1; return self.api; },
    deleteRows: function (r, n) { self.ensure(); self.values.splice(r - 1, n); self.display.splice(r - 1, n); self.deletedRows = (self.deletedRows || 0) + n; return self.api; },
    insertRowBefore: function (r) { self.ensure(); self.values.splice(r - 1, 0, []); self.display.splice(r - 1, 0, []); return self.api; },
    insertRowAfter: function (r) { self.ensure(); self.values.splice(r, 0, []); self.display.splice(r, 0, []); return self.api; },
    insertRowsAfter: function (r, n) { self.ensure(); for (let i = 0; i < n; i++) { self.values.splice(r, 0, []); self.display.splice(r, 0, []); } return self.api; },
    insertRowsBefore: function (r, n) { self.ensure(); for (let i = 0; i < n; i++) { self.values.splice(r - 1, 0, []); self.display.splice(r - 1, 0, []); } return self.api; },
    clear: function () { self.ensure(); self.values = []; self.display = []; return self.api; },
    clearContents: function () { self.ensure(); self.values = []; self.display = []; return self.api; }
  }, 'Sheet');
}
EpfDrySheet_.prototype.ensure = function () {
  if (this.loaded) return;
  this.loaded = true;
  const range = this.real.getDataRange();
  let values = range.getValues(), display = range.getDisplayValues();
  if (this.book.headersOnly && EPF_DRY_KEEP_ROWS_.indexOf(this.name) < 0 && this.name !== EPF_PORTAL_SHEETS.USERS) {
    values = values.slice(0, 1); display = display.slice(0, 1);
  }
  if (values.length === 1 && values[0].every(function (v) { return v === '' || v == null; })) { values = []; display = []; }
  this.values = values.map(function (r) { return r.slice(); });
  this.display = display.map(function (r) { return r.slice(); });
  const key = epfDrySheetKey_(this);
  if (EPF_DRY_RUN_ && !(key in EPF_DRY_RUN_.snap)) EPF_DRY_RUN_.snap[key] = epfDryCopy_(this.values);
};
EpfDrySheet_.prototype.lastRow = function () {
  this.ensure();
  for (let r = this.values.length - 1; r >= 0; r--) if ((this.values[r] || []).some(function (v) { return v !== '' && v != null; })) return r + 1;
  return 0;
};
EpfDrySheet_.prototype.lastColumn = function () {
  this.ensure();
  let max = 0;
  this.values.forEach(function (row) { for (let c = (row || []).length - 1; c >= max; c--) if (row[c] !== '' && row[c] != null) { max = c + 1; break; } });
  return max;
};
EpfDrySheet_.prototype.cell = function (r, c) { this.ensure(); const row = this.values[r - 1]; const v = row ? row[c - 1] : ''; return v == null ? '' : v; };
EpfDrySheet_.prototype.write = function (r, c, rows) {
  this.ensure();
  for (let i = 0; i < rows.length; i++) {
    while (this.values.length < r + i) { this.values.push([]); this.display.push([]); }
    const row = this.values[r + i - 1], disp = this.display[r + i - 1];
    for (let j = 0; j < rows[i].length; j++) {
      while (row.length < c + j - 1) row.push('');
      let v = rows[i][j];
      if (v instanceof Date) v = new Date(v.getTime());
      row[c + j - 1] = v == null ? '' : v;
      disp[c + j - 1] = undefined;
    }
  }
};
EpfDrySheet_.prototype.displayOf = function (r, c) {
  this.ensure();
  const d = this.display[r - 1] && this.display[r - 1][c - 1];
  if (d !== undefined && d !== null) return String(d);
  const v = this.cell(r, c);
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy');
  if (v === true) return 'TRUE';
  if (v === false) return 'FALSE';
  return String(v);
};

function epfDrySheetKey_(sheet) { return sheet.book.id + '|' + sheet.name; }

function epfDryColumnNumber_(letters) {
  let n = 0;
  String(letters).toUpperCase().split('').forEach(function (ch) { n = n * 26 + (ch.charCodeAt(0) - 64); });
  return n;
}

function epfDryRangeFor_(sheet, a, b, c, d) {
  if (typeof a === 'string') {
    const text = a.replace(/^.*!/, '').replace(/\$/g, '');
    const parts = text.split(':');
    const parse = function (p) { const m = String(p).match(/^([A-Z]*)(\d*)$/i); return { col: m && m[1] ? epfDryColumnNumber_(m[1]) : 0, row: m && m[2] ? Number(m[2]) : 0 }; };
    const p1 = parse(parts[0]), p2 = parts[1] ? parse(parts[1]) : p1;
    const r1 = p1.row || 1, c1 = p1.col || 1;
    const r2 = p2.row || Math.max(r1, sheet.lastRow(), 1), c2 = p2.col || Math.max(c1, sheet.lastColumn(), 1);
    return epfDryRange_(sheet, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
  }
  return epfDryRange_(sheet, Number(a), Number(b || 1), c == null ? 1 : Number(c), d == null ? 1 : Number(d));
}

function epfDryRange_(sheet, r, c, nr, nc) {
  if (!(r >= 1) || !(c >= 1) || !(nr >= 1) || !(nc >= 1)) throw new Error('Dry run: the range starting at row ' + r + ', column ' + c + ' (' + nr + ' x ' + nc + ') is not valid in "' + sheet.name + '".');
  const read = function (fn) { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(fn(r + i, c + j)); out.push(row); } return out; };
  const api = epfDryProxy_({
    getValues: function () { return read(function (i, j) { const v = sheet.cell(i, j); return v instanceof Date ? new Date(v.getTime()) : v; }); },
    getDisplayValues: function () { return read(function (i, j) { return sheet.displayOf(i, j); }); },
    getValue: function () { const v = sheet.cell(r, c); return v instanceof Date ? new Date(v.getTime()) : v; },
    getDisplayValue: function () { return sheet.displayOf(r, c); },
    getFormulas: function () { return read(function () { return ''; }); },
    getFormula: function () { return ''; },
    setValues: function (rows) {
      if (!rows || rows.length !== nr || rows.some(function (row) { return !row || row.length !== nc; })) throw new Error('Dry run: the data has ' + (rows ? rows.length : 0) + ' rows but the range in "' + sheet.name + '" has ' + nr + ' x ' + nc + '.');
      sheet.write(r, c, rows); return api;
    },
    setValue: function (v) { const rows = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(v); rows.push(row); } sheet.write(r, c, rows); return api; },
    setFormula: function (f) { sheet.write(r, c, [[String(f)]]); return api; },
    clearContent: function () { api.setValue(''); return api; },
    clear: function () { api.setValue(''); return api; },
    getNumRows: function () { return nr; },
    getNumColumns: function () { return nc; },
    getRow: function () { return r; },
    getColumn: function () { return c; },
    getLastRow: function () { return r + nr - 1; },
    getLastColumn: function () { return c + nc - 1; },
    getHeight: function () { return nr; },
    getWidth: function () { return nc; },
    getSheet: function () { return sheet.api; },
    getA1Notation: function () {
      const col = function (n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
      return col(c) + r + (nr > 1 || nc > 1 ? ':' + col(c + nc - 1) + (r + nr - 1) : '');
    },
    getCell: function (i, j) { return epfDryRange_(sheet, r + i - 1, c + j - 1, 1, 1); },
    offset: function (dr, dc, n1, n2) { return epfDryRange_(sheet, r + dr, c + dc, n1 || nr, n2 || nc); },
    isBlank: function () { return read(function (i, j) { return sheet.cell(i, j); }).every(function (row) { return row.every(function (v) { return v === '' || v == null; }); }); }
  }, 'Range');
  return api;
}

// Formatting calls (fonts, colours, widths, frozen rows, protection …) do not
// change any value, so the copy accepts and ignores them. Any other method the
// copy does not know stops the dry run with a clear message.
const EPF_DRY_IGNORE_ = /^(set(Font|Background|Border|Number|Horizontal|Vertical|Wrap|Text|Frozen|Column|Row|Tab|Note|DataValidation|Hidden|Conditional|Show|Name)|auto|hide|show|protect|activate|merge|break|flush|setBackgrounds|setFontColors|setFontWeights|setNumberFormats|setNotes|insertImage|addDeveloperMetadata|createFilter|removeProtection|setRichText|setValuesFormat|copyFormatToRange|trimWhitespace|getProtections|setActiveSheet|moveActiveSheet)/;
function epfDryProxy_(api, kind) {
  if (typeof Proxy !== 'function') return api;
  return new Proxy(api, {
    get: function (target, prop, receiver) {
      if (prop in target) return target[prop];
      if (typeof prop !== 'string' || prop === 'toJSON' || prop === 'then' || prop === 'inspect' || prop === 'constructor') return undefined;
      // Chained formatting calls (range.setFontWeight('bold').setWrap(true)) keep working.
      if (EPF_DRY_IGNORE_.test(prop)) return function () { return receiver; };
      return function () { throw new Error('Dry run: ' + kind + '.' + prop + '() is not available in the sandbox. Tell Claude which step needed it.'); };
    }
  });
}

/* ---------- what changed ---------- */

function epfDryCopy_(values) {
  return values.map(function (row) { return (row || []).map(function (v) { return v instanceof Date ? new Date(v.getTime()) : v; }); });
}

function epfDrySnapshot_() {
  const snap = Object.create(null);
  Object.keys(EPF_DRY_RUN_.books).forEach(function (id) {
    EPF_DRY_RUN_.books[id].sheets.forEach(function (s) { if (s.loaded) snap[epfDrySheetKey_(s)] = epfDryCopy_(s.values); });
  });
  EPF_DRY_RUN_.snap = snap;
  EPF_DRY_RUN_.emailsSeen = EPF_DRY_RUN_.emails.length;
  EPF_DRY_RUN_.blockedSeen = EPF_DRY_RUN_.blocked.length;
  return snap;
}

function epfDryValueText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy' + (v.getHours() || v.getMinutes() ? ' HH:mm' : ''));
  if (v === '' || v == null) return '(blank)';
  const text = String(v);
  return text.length > 90 ? text.slice(0, 87) + '…' : text;
}

function epfDrySame_(a, b) {
  const blankA = a === '' || a == null, blankB = b === '' || b == null;
  if (blankA || blankB) return blankA && blankB;
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  return a === b || String(a) === String(b);
}

// Changes since the last snapshot: [{book, sheet, created, newColumns, added:[{row, fields}], changed:[{row, label, field, from, to}], removed}]
function epfDryChanges_() {
  const out = [];
  Object.keys(EPF_DRY_RUN_.books).forEach(function (id) {
    const book = EPF_DRY_RUN_.books[id];
    book.sheets.forEach(function (s) {
      if (!s.loaded) return;
      const key = epfDrySheetKey_(s), before = EPF_DRY_RUN_.snap[key] || [], now = s.values;
      const headers = (now[0] || before[0] || []).map(function (h) { return String(h == null ? '' : h).trim(); });
      const oldHeaders = (before[0] || []).map(function (h) { return String(h == null ? '' : h).trim(); });
      const item = { book: book.name, bookId: id, sheet: s.name, created: !(key in EPF_DRY_RUN_.snap), newColumns: headers.filter(function (h) { return h && oldHeaders.indexOf(h) < 0; }), added: [], changed: [], removed: 0 };
      const nonEmpty = function (row) { return (row || []).some(function (v) { return v !== '' && v != null; }); };
      for (let r = 1; r < Math.max(before.length, now.length); r++) {
        const a = before[r] || [], b = now[r] || [];
        if (!nonEmpty(a) && nonEmpty(b)) {
          const fields = {};
          b.forEach(function (v, c) { if (v !== '' && v != null) fields[headers[c] || ('Column ' + (c + 1))] = v; });
          item.added.push({ row: r + 1, fields: fields });
        } else if (nonEmpty(a) && !nonEmpty(b)) item.removed++;
        else if (nonEmpty(a)) {
          for (let c = 0; c < Math.max(a.length, b.length); c++) {
            if (!epfDrySame_(a[c], b[c])) item.changed.push({ row: r + 1, label: String(b[0] || a[0] || ''), field: headers[c] || ('Column ' + (c + 1)), from: a[c], to: b[c] });
          }
        }
      }
      if (item.created || item.newColumns.length || item.added.length || item.changed.length || item.removed) out.push(item);
    });
  });
  return out;
}

function epfDryChangesText_(changes, maxRows) {
  const lines = [], limit = maxRows || 12;
  changes.forEach(function (ch) {
    const where = '"' + ch.sheet + '"' + (ch.bookId === '18ysWWxadLCcOMO9DqyK-BIwGrcZJvQiY61HVW-v3k7Q' ? '' : ' in ' + ch.book);
    if (ch.created) lines.push('    NEW SHEET ' + where + ' would be created');
    if (ch.newColumns.length) lines.push('    ' + where + ': new columns ' + (ch.newColumns.length > 8 && limit <= 3 ? ch.newColumns.slice(0, 8).join(', ') + ' … (' + ch.newColumns.length + ')' : ch.newColumns.join(', ')));
    if (ch.added.length) {
      lines.push('    ' + where + ': ' + ch.added.length + ' new row(s)');
      ch.added.slice(0, limit).forEach(function (a) {
        lines.push('      + row ' + a.row + ': ' + Object.keys(a.fields).slice(0, limit > 3 ? 14 : 9).map(function (k) { return k + '=' + epfDryValueText_(a.fields[k]); }).join(' · '));
      });
      if (ch.added.length > limit) lines.push('      … and ' + (ch.added.length - limit) + ' more');
    }
    if (ch.changed.length) {
      lines.push('    ' + where + ': ' + ch.changed.length + ' cell(s) changed');
      ch.changed.slice(0, limit * 2).forEach(function (c) {
        lines.push('      ~ row ' + c.row + (c.label ? ' (' + epfDryValueText_(c.label) + ')' : '') + ' ' + c.field + ': ' + epfDryValueText_(c.from) + ' → ' + epfDryValueText_(c.to));
      });
      if (ch.changed.length > limit * 2) lines.push('      … and ' + (ch.changed.length - limit * 2) + ' more');
    }
    if (ch.removed) lines.push('    ' + where + ': ' + ch.removed + ' row(s) emptied or deleted');
  });
  const emails = EPF_DRY_RUN_.emails.slice(EPF_DRY_RUN_.emailsSeen || 0);
  emails.forEach(function (e) { lines.push('    EMAIL (not sent) to ' + e.to + ': ' + e.subject); });
  EPF_DRY_RUN_.blocked.slice(EPF_DRY_RUN_.blockedSeen || 0).forEach(function (b) { lines.push('    DRIVE (not done): would ' + b); });
  if (!lines.length) lines.push('    (no change)');
  return lines;
}

/* ---------- helpers for scenarios ---------- */

// Adds a made-up record to a sheet of the copy, by column name. Columns the
// sheet does not have are added to the copy and reported (the real sheet may
// be missing them).
function epfDrySeed_(sheetName, record, bookApi) {
  const ss = bookApi || epfGetSpreadsheet_();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    EPF_DRY_RUN_.notes = EPF_DRY_RUN_.notes || [];
    EPF_DRY_RUN_.notes.push('Sheet "' + sheetName + '" is not in the real file; the dry run made it in the copy.');
  }
  const lastColumn = sheet.getLastColumn();
  let headers = lastColumn ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (h) { return String(h == null ? '' : h).trim(); }) : [];
  const norm = function (x) { return epfNormalize_(x); };
  const missing = Object.keys(record).filter(function (k) { return headers.map(norm).indexOf(norm(k)) < 0; });
  if (missing.length) {
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    if (lastColumn) {
      EPF_DRY_RUN_.notes = EPF_DRY_RUN_.notes || [];
      EPF_DRY_RUN_.notes.push('"' + sheetName + '" has no column ' + missing.join(', ') + ' (added in the copy only).');
    }
    headers = headers.concat(missing);
  }
  const row = headers.map(function (h) { const k = Object.keys(record).find(function (x) { return norm(x) === norm(h); }); return k ? record[k] : ''; });
  sheet.appendRow(row);
  epfCacheDirty_();
  return sheet.getLastRow();
}

function epfDryEmailSent_(options) {
  EPF_DRY_RUN_.emails.push({ to: String(options && options.to || ''), subject: String(options && options.subject || ''), body: String(options && options.body || ''), link: options && options.actionLink && options.actionLink.url || '' });
  return null;
}

// A short-lived Audit Cell session (made-up auditor, User Role "Auditor", only in the copy).
function epfDryAuditorToken_() {
  const userId = 'DRYRUN-AUDITOR';
  epfDrySeed_(EPF_PORTAL_SHEETS.USERS, { 'User ID': userId, 'Email ID': 'dryrun.auditor@example.invalid', 'User Name': 'Dry Run Audit Cell', 'User Role': 'Auditor', 'Login Status': 'Active', 'Session Status': 'Active', 'Access Level': 'Audit' });
  const token = 'DRYRUN-' + Utilities.getUuid();
  const key = 'EPF_ADMIN_SESSION_' + token;
  epfCache_().put(key, JSON.stringify({ userId: userId }), 900);
  EPF_DRY_RUN_.cacheKeys.push(key);
  return token;
}

// A short-lived administrator session for the dry run (made-up admin, only in the copy).
function epfDryAdminToken_(otherUserId) {
  const userId = otherUserId || 'DRYRUN-ADMIN';
  epfDrySeed_(EPF_PORTAL_SHEETS.USERS, { 'User ID': userId, 'Email ID': 'dryrun.admin@example.invalid', 'User Name': 'Dry Run Administrator', 'User Role': 'Admin', 'Login Status': 'Active', 'Session Status': 'Active', 'Access Level': 'Admin' });
  const token = 'DRYRUN-' + Utilities.getUuid();
  const key = 'EPF_ADMIN_SESSION_' + token;
  epfCache_().put(key, JSON.stringify({ userId: userId }), 900);
  EPF_DRY_RUN_.cacheKeys.push(key);
  return token;
}
