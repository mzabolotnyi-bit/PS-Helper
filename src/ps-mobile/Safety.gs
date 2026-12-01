/** Durable acceptance, atomic row projection and retry worker. Same project only. */
const PS_SAFE = Object.freeze({journal: '_PS_JOURNAL', leaseMs: 8 * 60000,
  headers: ['submission_id', 'owner', 'state', 'updated_at', 'retry_at',
    'target_row', 'record_json', 'last_error']});

function psLocked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Rejestr jest zajęty. Ponów to samo zgłoszenie.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function psRequireSetup_() {
  if (PropertiesService.getScriptProperties().getProperty('PS_SAFETY_SETUP') !== PS.release)
    throw new Error('Administrator musi uruchomić setup() dla tej aktualizacji.');
}

function psSetupSafety_(book) {
  let sheet = book.getSheetByName(PS_SAFE.journal);
  if (!sheet) {
    sheet = book.insertSheet(PS_SAFE.journal);
    sheet.getRange(1, 1, 1, 8).setValues([PS_SAFE.headers.slice()]);
    sheet.setFrozenRows(1);
    sheet.protect().setDescription('PS: nie edytuj ręcznie dziennika').setWarningOnly(true);
  }
  if (sheet.getRange(1, 1, 1, 8).getDisplayValues()[0].join('|') !== PS_SAFE.headers.join('|'))
    throw new Error('Nieprawidłowy nagłówek _PS_JOURNAL. Nie kasuj istniejących danych.');
  sheet.hideSheet();
  SpreadsheetApp.flush();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('PS_JOURNAL_SHEET_ID', String(sheet.getSheetId()));
  let backupId = props.getProperty('PS_RECOVERY_FOLDER');
  if (backupId) psAssertFolder_(backupId);
  else {
    const root = psRootFolderId_();
    const q = "'" + root + "' in parents and trashed=false and " +
      "mimeType='application/vnd.google-apps.folder' and name='_PS_RECOVERY'";
    const found = psDriveList_(q);
    if (found.length > 1) throw new Error('Kilka folderów _PS_RECOVERY. Sprawdź konfigurację.');
    const folder = found[0] || psDriveJson_(
      'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id', {
        method: 'post', contentType: 'application/json', payload: JSON.stringify({
          name: '_PS_RECOVERY', mimeType: 'application/vnd.google-apps.folder', parents: [root]})});
    backupId = folder.id;
    props.setProperty('PS_RECOVERY_FOLDER', backupId);
  }
  const triggers = ScriptApp.getProjectTriggers().filter(t =>
    t.getHandlerFunction() === 'recoverPendingRecords');
  if (!triggers.length) ScriptApp.newTrigger('recoverPendingRecords').timeBased().everyMinutes(1).create();
  triggers.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  props.setProperty('PS_SAFETY_SETUP', PS.release);
  console.log('Ochrona danych gotowa. Dziennik: _PS_JOURNAL. Kopie: ' + psFolderUrl_(backupId));
}

function psJournalId_() {
  const id = PropertiesService.getScriptProperties().getProperty('PS_JOURNAL_SHEET_ID');
  if (!id) throw new Error('Uruchom setup().');
  return Number(id);
}

// Authoritative reads use Sheets API, never SpreadsheetApp's per-execution cache.
function psJournalRows_() {
  return (Sheets.Spreadsheets.Values.get(PS.spreadsheetId,
    "'_PS_JOURNAL'!A2:H", {valueRenderOption: 'UNFORMATTED_VALUE'}).values || [])
    .map(row => Array.from({length: 8}, (_, i) => String(row[i] == null ? '' : row[i])));
}

function psEntry_(id, rows) {
  rows = rows || psJournalRows_();
  const matches = [];
  rows.forEach((r, i) => { if (r[0] === id) matches.push({r: r, row: i + 2}); });
  if (matches.length > 1) throw new Error('REVIEW: duplikat identyfikatora w dzienniku.');
  if (!matches.length) return null;
  const match = matches[0];
  const e = JSON.parse(match.r[6]);
  if (!e.data || e.data.submissionId !== id || e.data.reporterEmail !== match.r[1])
    throw new Error('REVIEW: niespójny dziennik.');
  e._row = match.row;
  return e;
}

function psEntryRequest_(e) {
  const copy = Object.assign({}, e); delete copy._row;
  const values = [e.data.submissionId, e.data.reporterEmail, e.state,
    new Date().toISOString(), String(e.retryAt || 0), String(e.targetRow || ''),
    JSON.stringify(copy), e.error || ''];
  if (values[6].length > 45000) throw new Error('Za duże zgłoszenie.');
  return {updateCells: {start: {sheetId: psJournalId_(), rowIndex: e._row - 1, columnIndex: 0},
    rows: [{values: values.map(v => ({userEnteredValue: {stringValue: v}}))}],
    fields: 'userEnteredValue'}};
}

function psCapacityRequests_(sheetId, row) {
  const sheets = Sheets.Spreadsheets.get(PS.spreadsheetId,
    {fields: 'sheets(properties(sheetId,gridProperties(rowCount)))'}).sheets || [];
  const sheet = sheets.find(s => s.properties.sheetId === sheetId);
  if (!sheet) throw new Error('Nie znaleziono arkusza docelowego.');
  const count = sheet.properties.gridProperties.rowCount;
  return row <= count ? [] : [{appendDimension: {sheetId: sheetId,
    dimension: 'ROWS', length: Math.max(100, row - count)}}];
}

function psPutEntry_(e) {
  if (!e._row) e._row = psJournalRows_().length + 2;
  Sheets.Spreadsheets.batchUpdate({requests:
    psCapacityRequests_(psJournalId_(), e._row).concat([psEntryRequest_(e)])}, PS.spreadsheetId);
}

function psDataMac_(data) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(
    'PS_RECORD_V1|' + JSON.stringify(data), psSecret_())).replace(/=+$/, '');
}

function psVerifyEntry_(e) {
  if (psDataMac_(e.data) !== e.mac) throw new Error('REVIEW: zmienione dane lub klucz podpisu.');
}

function psOwner_() {
  const email = getAccountProfile().email;
  if (!email) throw new Error('Zaloguj się na konto służbowe. Nie udało się odczytać konta Google.');
  return email;
}

function psOwnedEntry_(id) {
  const owner = psOwner_();
  const e = psEntry_(psUuid_(id));
  if (e && e.data.reporterEmail !== owner) throw new Error('Brak dostępu do tego zgłoszenia.');
  if (e) psVerifyEntry_(e);
  return e;
}

function psReceipt_(e) {
  return {accepted: true, submissionId: e.data.submissionId, state: e.state,
    sheetDone: !!e.sheetDone, row: e.targetRow || null, rows: psItems_(e.data).length,
    orderNumber: e.data.orderNumber,
    photos: e.data.photos.length, folderUrl: psFolderUrl_(e.data.folderId),
    url: psSheetUrl_(), error: e.error || '', mode: e.mode || '', release: PS.release,
    zipUrls: (e.zips || []).map(z => psZipUrl_(z.id))};
}

/** A positive result means the complete immutable payload is durably recorded. */
function saveRecord(input) {
  psRequireSetup_();
  if (input && input.clientRelease && input.clientRelease !== PS.release)
    throw new Error('Odśwież aplikację. Ta wersja formularza jest nieaktualna.');
  const data = psReadRecord_(input);
  const fingerprint = psRecordFingerprint_(data);
  const prior = psOwnedEntry_(data.submissionId);
  if (!prior) psInspectPhotos_(data); // Drive I/O stays outside the journal lock.
  const receipt = psLocked_(() => {
    const existing = psEntry_(data.submissionId);
    if (existing) {
      psVerifyEntry_(existing);
      if (existing.data.reporterEmail !== data.reporterEmail || existing.fingerprint !== fingerprint)
        throw new Error('To zgłoszenie przyjęto już z innymi danymi. Nie zmieniaj identyfikatora.');
      return psReceipt_(existing);
    }
    const legacy = psFindSubmission_(psSystemSheet_(false), data.submissionId);
    if (legacy) {
      if (legacy.fingerprint !== fingerprint || legacy.mode === 'pending')
        throw new Error('REVIEW: zgłoszenie istnieje w poprzednim dzienniku. Administrator musi je sprawdzić.');
      const snapshot = psTargetSnapshot_();
      const row = psFindFolderRow_(data.folderId, snapshot);
      if (!row) throw new Error('REVIEW: nie znaleziono wcześniej zapisanego zgłoszenia.');
      psAssertCompleteRow_(psSnapshotRow_(snapshot, row), data);
      return psReceipt_({data: data, state: 'SAVED', sheetDone: true, targetRow: row, mode: legacy.mode});
    }
    data.acceptedAt = new Date().toISOString();
    data.dateSerial = psDateSerial_();
    const e = {data: data, fingerprint: fingerprint, mac: psDataMac_(data), state: 'QUEUED',
      attempts: 0, retryAt: 0, leaseUntil: 0, leaseToken: '', targetRow: 0,
      sheetDone: false, driveDone: false, error: ''};
    psPutEntry_(e);
    return psReceipt_(e);
  });
  // An already-open legacy UI must not display a queued result as a saved row.
  if (!input.clientRelease && receipt.state !== 'SAVED') {
    const result = psProcess_(data.submissionId);
    if (!result || !result.sheetDone) throw new Error('Zgłoszenie przyjęto. Odśwież aplikację i sprawdź Moje zgłoszenia.');
    return result;
  }
  return receipt;
}

function getSubmissionStatus(input) {
  const e = psOwnedEntry_(input.submissionId);
  return e ? psReceipt_(e) : {accepted: false};
}

function listMySubmissions() {
  const owner = psOwner_();
  const rows = psJournalRows_();
  const receipts = rows.filter(r => r[0] && r[1] === owner).map(r => {
    const e = psEntry_(r[0], rows); psVerifyEntry_(e); return psReceipt_(e);
  }).reverse();
  return {pending: receipts.filter(e => e.state !== 'SAVED'),
    recent: receipts.filter(e => e.state === 'SAVED').slice(0, 10),
    workerLastRun: PropertiesService.getScriptProperties().getProperty('PS_WORKER_LAST_RUN') || ''};
}

function processSubmission(input) {
  const e = psOwnedEntry_(input.submissionId);
  if (!e) throw new Error('Nie znaleziono przyjętego zgłoszenia.');
  return psProcess_(e.data.submissionId);
}

function retrySubmission(input) {
  const owned = psOwnedEntry_(input.submissionId);
  if (!owned) throw new Error('Nie znaleziono zgłoszenia.');
  psLocked_(() => {
    const e = psEntry_(owned.data.submissionId);
    if (e.state === 'SAVED' || e.leaseUntil > Date.now()) return;
    e.state = 'QUEUED'; e.retryAt = 0; e.attempts = 0; e.error = '';
    psPutEntry_(e);
  });
  return psProcess_(owned.data.submissionId);
}

/** Trigger runs with its creator's rights but retains the ORIGINAL reporter. */
function recoverPendingRecords() {
  psRequireSetup_();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('PS_WORKER_LAST_RUN', new Date().toISOString());
  const started = Date.now();
  const rows = psJournalRows_();
  for (const r of rows) {
    if (Date.now() - started > 180000) break;
    if (!r[0] || r[2] === 'SAVED' || r[2] === 'REVIEW') continue;
    try { psProcess_(r[0]); } catch (error) { console.error(r[0] + ': ' + error); }
  }
}

function psProcess_(id) {
  const claimed = psLocked_(() => {
    const e = psEntry_(id);
    if (!e) return null;
    if (e.state === 'SAVED' || e.state === 'REVIEW' || e.leaseUntil > Date.now() || e.retryAt > Date.now())
      return {skip: true, entry: e};
    psVerifyEntry_(e);
    e.leaseToken = Utilities.getUuid(); e.leaseUntil = Date.now() + PS_SAFE.leaseMs;
    e.state = 'PROCESSING'; e.attempts++; psPutEntry_(e);
    return {skip: false, entry: e};
  });
  if (!claimed) return null;
  if (claimed.skip) return psReceipt_(claimed.entry);
  const e = claimed.entry, token = e.leaseToken;
  try {
    const inspected = psInspectPhotos_(e.data);
    // The ZIP holds the final photo names, so rename first. Both steps are idempotent.
    psFinalizePhotos_(e.data, inspected);
    const zips = psEnsureZips_(e.data);
    // Projection is atomic with its completion marker.
    psProject_(id, token, zips);
    const archiveId = psArchiveReceipt_(e);
    return psLocked_(() => {
      const current = psLease_(id, token);
      current.driveDone = true; current.archiveId = archiveId; current.state = 'SAVED';
      current.error = ''; current.retryAt = 0; current.leaseUntil = 0; current.leaseToken = '';
      psPutEntry_(current); return psReceipt_(current);
    });
  } catch (error) {
    return psLocked_(() => {
      const current = psEntry_(id);
      if (!current || current.leaseToken !== token) throw error;
      current.error = String(error.message || error).slice(0, 1500);
      current.state = /REVIEW:/.test(current.error) || current.attempts >= 10 ? 'REVIEW' : 'RETRY';
      current.retryAt = Date.now() + Math.min(3600000, 30000 * Math.pow(2, current.attempts - 1));
      current.leaseUntil = 0; current.leaseToken = '';
      psPutEntry_(current); console.error('PS ' + id + ': ' + current.error);
      return psReceipt_(current);
    });
  }
}

function psLease_(id, token) {
  const e = psEntry_(id);
  if (!e || e.leaseToken !== token || e.leaseUntil <= Date.now())
    throw new Error('Utracono rezerwację przetwarzania. Dane pozostają w dzienniku.');
  psVerifyEntry_(e); return e;
}

function psTargetSnapshot_() {
  const result = Sheets.Spreadsheets.get(PS.spreadsheetId, {
    ranges: ["'Parts mobile PS'!A2:L"],
    fields: 'sheets(data(startRow,rowData(values(formattedValue,userEnteredValue))))'});
  const rows = new Map(); let lastRow = 1;
  const blocks = (((result.sheets || [])[0] || {}).data || []);
  blocks.forEach(block => (block.rowData || []).forEach((item, offset) => {
    const row = (block.startRow || 0) + offset + 1;
    const cells = Array.from({length: 12}, (_, i) => (item.values || [])[i] || {});
    const data = {values: cells.map(c => c.formattedValue !== undefined ? String(c.formattedValue) :
      String((c.userEnteredValue || {}).stringValue ?? (c.userEnteredValue || {}).numberValue ?? '')),
    formulas: cells.map(c => (c.userEnteredValue || {}).formulaValue || '')};
    if (data.values.some(Boolean) || data.formulas.some(Boolean)) lastRow = Math.max(lastRow, row);
    rows.set(row, data);
  }));
  return {rows: rows, lastRow: lastRow};
}

function psSnapshotRow_(snapshot, row) {
  return snapshot.rows.get(row) || {values: Array(12).fill(''), formulas: Array(12).fill('')};
}

/** Rows (ascending) that hold this case folder: one per PPC of the request. */
function psFindFolderRows_(folderId, snapshot) {
  const matches = [];
  snapshot.rows.forEach((r, row) => { if (r.values[11] === psFolderUrl_(folderId)) matches.push(row); });
  return matches.sort((a, b) => a - b);
}

/** Single-row lookup for older one-PPC records. */
function psFindFolderRow_(folderId, snapshot) {
  const matches = psFindFolderRows_(folderId, snapshot);
  if (matches.length > 1) throw new Error('REVIEW: folder występuje w kilku wierszach.');
  return matches[0] || 0;
}

function psOccupied_(r) {
  return [0, 1, 2, 4, 5, 10, 11].some(c => r.values[c] !== '' || r.formulas[c] !== '');
}

function psAssertCompleteRow_(r, data, index) {
  const expected = {1: data.reporterEmail, 2: data.orderNumber,
    4: psItems_(data)[index || 0].ppc, 5: psItemReason_(data, index), 11: psFolderUrl_(data.folderId)};
  // K (Foto) is no longer written since 2026.10.31.1, so it is not checked here.
  if (Object.keys(expected).some(c => r.values[c] !== expected[c] || r.formulas[c]) ||
      !r.values[0]) throw new Error('REVIEW: zapisany wiersz został zmieniony. Nie nadpisuję danych.');
}

/** First row of `count` consecutive free rows (not occupied, not reserved by a pending request). */
function psFirstEmptyTargetRow_(snapshot, entries, legacyRows, count) {
  const reserved = new Set();
  entries.forEach(r => {
    if (!r[0]) return;
    const e = JSON.parse(r[6]);
    if (e.sheetDone || !e.targetRow) return;
    for (let i = 0; i < psItems_(e.data).length; i++) reserved.add(e.targetRow + i);
  });
  legacyRows.forEach(r => { if (r[0] && r[4] === 'pending') reserved.add(Number(r[1])); });
  const busy = row => reserved.has(row) || psOccupied_(psSnapshotRow_(snapshot, row));
  const need = count || 1;
  let row = PS.dataStartRow;
  for (;;) {
    let free = 0;
    while (free < need && !busy(row + free)) free++;
    if (free === need) return row;
    row += free + 1;
  }
}

/** Column of the "Zgłoszenie" header, or 0 when missing. Never one of the form's fixed A–M. */
function psCaseColumn_() {
  const head = ((Sheets.Spreadsheets.Values.get(PS.spreadsheetId,
    "'" + PS.sheetName + "'!1:1").values || [])[0] || []).map(String);
  const column = head.indexOf(PS.caseHeader) + 1;
  return column > PS.zipColumn ? column : 0;
}

function psProject_(id, token, zips) {
  return psLocked_(() => {
    let e = psLease_(id, token);
    const zipsChanged = JSON.stringify(e.zips || []) !== JSON.stringify(zips);
    e.zips = zips;
    const snapshot = psTargetSnapshot_();
    const count = psItems_(e.data).length;
    const existing = psFindFolderRows_(e.data.folderId, snapshot);
    if (existing.length) {
      // All rows of a request are written in one batchUpdate, so it is all or nothing.
      if (existing.length !== count || existing[count - 1] - existing[0] !== count - 1)
        throw new Error('REVIEW: folder występuje w ' + existing.length + ' wierszach, oczekiwano ' + count + '.');
      existing.forEach((row, i) => psAssertCompleteRow_(psSnapshotRow_(snapshot, row), e.data, i));
      if (!e.sheetDone || e.targetRow !== existing[0] || zipsChanged) {
        e.sheetDone = true; e.targetRow = existing[0];
        // A row written by an older release has no ZIP link yet.
        const requests = [psEntryRequest_(e)];
        if (zipsChanged && zips.length) existing.forEach(row => {
          if (psZipCellEmpty_(row)) requests.unshift(psZipCellRequest_(row, zips));
        });
        Sheets.Spreadsheets.batchUpdate({requests: requests}, PS.spreadsheetId);
      }
      return;
    }
    if (e.sheetDone) throw new Error('REVIEW: wcześniej zapisany wiersz zniknął.');
    if (e.targetRow) for (let i = 0; i < count; i++) {
      if (psOccupied_(psSnapshotRow_(snapshot, e.targetRow + i)))
        throw new Error('REVIEW: zarezerwowany wiersz zajmują inne dane.');
    }
    if (!e.targetRow) {
      const legacy = Sheets.Spreadsheets.Values.get(PS.spreadsheetId,
        "'_PS_SYSTEM'!A2:E", {valueRenderOption: 'UNFORMATTED_VALUE'}).values || [];
      e.targetRow = psFirstEmptyTargetRow_(snapshot, psJournalRows_(), legacy, count);
      // Persist reservation BEFORE a potentially ambiguous API response.
      psPutEntry_(e);
    }
    const capacity = psCapacityRequests_(PS.sheetId, e.targetRow + count - 1);
    const caseColumn = psCaseColumn_();
    const commit = mode => {
      e.sheetDone = true; e.mode = mode;
      let rows = [];
      for (let i = 0; i < count; i++)
        rows = rows.concat(psTargetRequests_(e.targetRow + i, e.data, mode, e.zips, i, caseColumn));
      Sheets.Spreadsheets.batchUpdate({requests: capacity.concat(rows, [psEntryRequest_(e)])},
        PS.spreadsheetId);
    };
    try { commit('chips'); }
    catch (error) {
      e = psLease_(id, token); // fresh API read after unknown outcome
      if (e.sheetDone) return;
      e.zips = zips;
      // Only a definite chip-schema rejection permits immediate alternative write.
      if (/chipRuns|richLinkProperties|smart chip/i.test(String(error)) &&
          /invalid|unknown|unsupported|not supported|bad request/i.test(String(error))) commit('links');
      else throw error;
    }
  });
}

function psTargetRequests_(row, data, mode, zips, index, caseColumn) {
  const item = psItems_(data)[index || 0];
  const requests = [];
  const put = (col, cell, fields) => requests.push({updateCells: {
    start: {sheetId: PS.sheetId, rowIndex: row - 1, columnIndex: col},
    rows: [{values: [cell]}], fields: fields}});
  const stringCell = text => ({userEnteredValue: {stringValue: text},
    userEnteredFormat: {numberFormat: {type: 'TEXT'}}});
  put(0, {userEnteredValue: {numberValue: data.dateSerial}, userEnteredFormat: {
    numberFormat: {type: 'DATE', pattern: 'dd.MM.yyyy'}}}, 'userEnteredValue,userEnteredFormat.numberFormat');
  put(1, Object.assign(stringCell(data.reporterEmail), {note: ''}),
    'userEnteredValue,userEnteredFormat.numberFormat,note');
  const order = stringCell(data.orderNumber);
  order.userEnteredFormat.textFormat = {link: {uri: 'https://aws.autodoc.de/order/view/' +
    encodeURIComponent(data.orderNumber)}};
  put(2, order, 'userEnteredValue,userEnteredFormat.numberFormat,userEnteredFormat.textFormat.link');
  // D is also edited by people: write it only when the form has an article number.
  if (item.articleNr) put(3, stringCell(item.articleNr), 'userEnteredValue,userEnteredFormat.numberFormat');
  put(4, stringCell(item.ppc), 'userEnteredValue,userEnteredFormat.numberFormat');
  put(5, {userEnteredValue: {stringValue: psItemReason_(data, index)}, dataValidation: {condition: {
    type: 'ONE_OF_LIST', values: PS_REASONS.map(x => ({userEnteredValue: x}))},
    strict: true, showCustomUi: true}}, 'userEnteredValue,dataValidation');
  // J: worker comment. Clearing dataValidation drops the old checkbox in this row only.
  if (data.comment) put(9, {userEnteredValue: {stringValue: data.comment},
    userEnteredFormat: {numberFormat: {type: 'TEXT'}, wrapStrategy: 'WRAP'}},
  'userEnteredValue,userEnteredFormat.numberFormat,userEnteredFormat.wrapStrategy,dataValidation');
  // K (Foto) is no longer written: photos are in the folder (L) and the ZIP (M);
  // AppSheetPrep reads them from the folder when K is empty.
  put(11, {userEnteredValue: {stringValue: psFolderUrl_(data.folderId)},
    userEnteredFormat: {wrapStrategy: 'WRAP', textFormat: {link: {uri: psFolderUrl_(data.folderId)}}}},
  'userEnteredValue,userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat.link');
  if (zips && zips.length) requests.push(psZipCellRequest_(row, zips));
  // "Zgłoszenie": short request id that links the rows sharing these photos.
  if (caseColumn) put(caseColumn - 1, stringCell(data.submissionId.slice(0, 8)),
    'userEnteredValue,userEnteredFormat.numberFormat');
  return requests;
}

/** Column M: one linked "Pobierz ZIP" label per ZIP part, one per line. */
function psZipCellRequest_(row, zips) {
  const labels = zips.map((_, i) =>
    'Pobierz ZIP' + (zips.length > 1 ? ' ' + (i + 1) + '/' + zips.length : ''));
  const runs = []; let offset = 0;
  labels.forEach((label, i) => {
    runs.push({startIndex: offset, format: {link: {uri: psZipUrl_(zips[i].id)}}});
    offset += label.length;
    if (i < labels.length - 1) { runs.push({startIndex: offset, format: {}}); offset += 1; }
  });
  return {updateCells: {
    start: {sheetId: PS.sheetId, rowIndex: row - 1, columnIndex: PS.zipColumn - 1},
    rows: [{values: [{userEnteredValue: {stringValue: labels.join('\n')},
      userEnteredFormat: {wrapStrategy: 'WRAP'}, textFormatRuns: runs}]}],
    fields: 'userEnteredValue,userEnteredFormat.wrapStrategy,textFormatRuns'}};
}

function psZipCellEmpty_(row) {
  const range = "'" + PS.sheetName + "'!" + String.fromCharCode(64 + PS.zipColumn) + row;
  const values = Sheets.Spreadsheets.Values.get(PS.spreadsheetId, range).values || [];
  return !(values[0] || [])[0];
}

/** Run once after 2026.10.23.2: replaces direct Drive links (403) written by 2026.10.23.1. */
function relinkZipCells() {
  psRequireSetup_();
  const column = String.fromCharCode(64 + PS.zipColumn);
  return psLocked_(() => {
    const cells = Sheets.Spreadsheets.Values.get(PS.spreadsheetId,
      "'" + PS.sheetName + "'!" + column + '1:' + column).values || [];
    const rows = psJournalRows_();
    const requests = [];
    rows.forEach(r => {
      if (!r[0] || r[2] !== 'SAVED') return;
      const e = psEntry_(r[0], rows);
      const cell = String(((cells[e.targetRow - 1] || [])[0]) || '');
      if (e.zips && e.zips.length && e.targetRow &&
          cell.indexOf('https://drive.google.com/uc?export=download') === 0) {
        psVerifyEntry_(e);
        requests.push(psZipCellRequest_(e.targetRow, e.zips));
      }
    });
    if (requests.length) Sheets.Spreadsheets.batchUpdate({requests: requests}, PS.spreadsheetId);
    console.log('Zaktualizowano linki ZIP: ' + requests.length);
    return requests.length;
  });
}

/** Run manually, repeatedly while `more` is true, to add ZIPs to rows saved earlier. */
function backfillZipLinks() {
  psRequireSetup_();
  const started = Date.now();
  const result = {added: 0, skipped: [], more: false};
  const rows = psJournalRows_();
  for (const r of rows) {
    if (!r[0] || r[2] !== 'SAVED') continue;
    const e = psEntry_(r[0], rows);
    if (e.zips && e.zips.length) continue;
    if (Date.now() - started > 240000) { result.more = true; break; }
    psVerifyEntry_(e);
    const zips = psEnsureZips_(e.data);
    psLocked_(() => {
      const current = psEntry_(e.data.submissionId);
      if (current.state !== 'SAVED' || (current.zips && current.zips.length)) return;
      psVerifyEntry_(current);
      current.zips = zips;
      const rows = psFindFolderRows_(current.data.folderId, psTargetSnapshot_());
      const requests = [psEntryRequest_(current)];
      // Never overwrite a cell someone filled by hand.
      const empty = rows.filter(row => psZipCellEmpty_(row));
      empty.forEach(row => { requests.unshift(psZipCellRequest_(row, zips)); result.added++; });
      if (!empty.length) result.skipped.push({id: r[0], row: rows[0] || null});
      Sheets.Spreadsheets.batchUpdate({requests: requests}, PS.spreadsheetId);
    });
  }
  console.log(JSON.stringify(result)); return result;
}

function psDriveList_(query) {
  const result = psDriveJson_('https://www.googleapis.com/drive/v3/files?' + [
    'q=' + encodeURIComponent(query), 'corpora=drive', 'driveId=' + PS.sharedDriveId,
    'includeItemsFromAllDrives=true', 'supportsAllDrives=true', 'pageSize=100',
    'fields=files(id,name),incompleteSearch,nextPageToken'].join('&'), {method: 'get'});
  if (result.incompleteSearch || result.nextPageToken) throw new Error('Niepełne wyniki wyszukiwania kopii.');
  return result.files || [];
}

function psArchiveReceipt_(e) {
  const parent = PropertiesService.getScriptProperties().getProperty('PS_RECOVERY_FOLDER');
  if (!parent) throw new Error('Brak folderu kopii. Uruchom setup().');
  const name = 'receipt-' + e.data.submissionId + '.json';
  const found = psDriveList_("'" + parent + "' in parents and trashed=false and name='" + name + "'");
  for (const file of found) {
    const saved = psDriveJson_('https://www.googleapis.com/drive/v3/files/' + file.id +
      '?alt=media&supportsAllDrives=true', {method: 'get'});
    if (saved.mac === e.mac && JSON.stringify(saved.data) === JSON.stringify(e.data) &&
        psDataMac_(saved.data) === saved.mac) return file.id;
  }
  if (found.length) throw new Error('REVIEW: kopia zgłoszenia ma inną zawartość.');
  const boundary = 'ps_' + Utilities.getUuid().replace(/-/g, '');
  const payload = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify({name: name, parents: [parent], mimeType: 'application/json'}) +
    '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify({data: e.data, mac: e.mac}) + '\r\n--' + boundary + '--';
  return psDriveJson_('https://www.googleapis.com/upload/drive/v3/files?' +
    'uploadType=multipart&supportsAllDrives=true&fields=id', {method: 'post',
    contentType: 'multipart/related; boundary=' + boundary, payload: payload}).id;
}

/** Run manually for operational checks; does not change business rows. */
function checkDataSafety() {
  const counts = {}, problems = [];
  psJournalRows_().forEach(r => { if (!r[0]) return;
    counts[r[2]] = (counts[r[2]] || 0) + 1;
    try { psVerifyEntry_(psEntry_(r[0], [r])); } catch (error) { problems.push({id: r[0], error: String(error)}); }
    if (r[2] === 'REVIEW') problems.push({id: r[0], error: r[7]});
  });
  const result = {release: PS.release, states: counts, problems: problems,
    workerLastRun: PropertiesService.getScriptProperties().getProperty('PS_WORKER_LAST_RUN'),
    recoveryTriggerVisible: ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'recoverPendingRecords')};
  console.log(JSON.stringify(result)); return result;
}

/** Administrative recovery after accidental journal damage; no photo deletion. */
function restoreJournalFromBackups() {
  psRequireSetup_();
  const props = PropertiesService.getScriptProperties();
  const parent = props.getProperty('PS_RECOVERY_FOLDER');
  if (!parent) throw new Error('Brak folderu kopii.');
  const pageToken = props.getProperty('PS_RESTORE_PAGE') || '';
  const q = "'" + parent + "' in parents and trashed=false and mimeType='application/json'";
  const page = psDriveJson_('https://www.googleapis.com/drive/v3/files?' + [
    'q=' + encodeURIComponent(q), 'corpora=drive', 'driveId=' + PS.sharedDriveId,
    'includeItemsFromAllDrives=true', 'supportsAllDrives=true', 'pageSize=20',
    'pageToken=' + encodeURIComponent(pageToken), 'fields=files(id,name),nextPageToken,incompleteSearch'
  ].join('&'), {method: 'get'});
  if (page.incompleteSearch) throw new Error('Niepełne wyszukiwanie kopii.');
  let restored = 0;
  for (const file of page.files || []) {
    if (!/^receipt-[a-f0-9-]+\.json$/.test(file.name)) continue;
    const backup = psDriveJson_('https://www.googleapis.com/drive/v3/files/' + file.id +
      '?alt=media&supportsAllDrives=true', {method: 'get'});
    if (!backup.data || psDataMac_(backup.data) !== backup.mac)
      throw new Error('Nieprawidłowy podpis kopii: ' + file.name);
    psLocked_(() => {
      const id = psUuid_(backup.data.submissionId);
      if (psEntry_(id)) return;
      const e = {data: backup.data, mac: backup.mac,
        fingerprint: psRecordFingerprint_(backup.data), state: 'QUEUED',
        attempts: 0, retryAt: 0, leaseUntil: 0, leaseToken: '', targetRow: 0,
        sheetDone: false, driveDone: false, archiveId: file.id, error: ''};
      psPutEntry_(e); restored++;
    });
  }
  if (page.nextPageToken) props.setProperty('PS_RESTORE_PAGE', page.nextPageToken);
  else props.deleteProperty('PS_RESTORE_PAGE');
  const result = {restored: restored, more: !!page.nextPageToken};
  console.log(JSON.stringify(result)); return result;
}
