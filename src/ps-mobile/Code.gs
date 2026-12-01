/** Parts mobile PS — one order/PPC, one row, one case folder, 1–10 photos. */
const PS = Object.freeze({
  spreadsheetId: '1u5_LIxfiPD54prvJNXQ13lb3V929FZ0C0YOJL2nV0PE',
  sheetName: 'Parts mobile PS',
  sheetId: 1934154486,
  // Fixed corporate Shared Drive. Every case gets its own subfolder here.
  sharedDriveId: '0AEJgweDwMplfUk9PVA',
  photoFolderId: '0AEJgweDwMplfUk9PVA',
  release: '2026.11.05.2',
  // Web app /exec URL for ZIP download links. Empty: detected automatically.
  webAppUrl: '',
  zipChunkBytes: 8 * 1024 * 1024,
  dataStartRow: 2,
  timezone: 'Europe/Warsaw',
  maxPhotos: 10,
  // One request = one photo set; each PPC position becomes its own row.
  maxItems: 20,
  // Header of the column that links the rows of one request (right of Y, found by header).
  caseHeader: 'Zgłoszenie',
  maxPhotoBytes: 10 * 1024 * 1024,
  maxTotalBytes: 60 * 1024 * 1024,
  // Apps Script blobs stop at 50 MB, so larger cases get several ZIP parts.
  maxZipPartBytes: 40 * 1024 * 1024,
  zipColumn: 13,
  systemSheetName: '_PS_SYSTEM'
});

// Values written to column F stay English; the form shows the Polish label in front.
const PS_REASONS = Object.freeze([
  'Mounted part', 'Not our good', 'Incomplete', 'Incorrect content', 'Attempted fraud',
  'Retoure issue', 'Mixed parcels', 'Expired return', 'Other'
]);
const PS_REASON_LABELS = Object.freeze({
  'Mounted part': 'Montowane (PACZKA POCZT.)',
  'Not our good': 'Nie nasz towar (PACZKA POCZT.)',
  'Incomplete': 'Niekomplet (PACZKA POCZT.)',
  'Incorrect content': 'Błędna Zawartość (PACZKA POCZT.)',
  'Attempted fraud': 'Próba oszustwa (PACZKA POCZT.)',
  'Retoure issue': 'RMA obrobione (PACZKA POCZT.)',
  'Mixed parcels': 'Pomieszane przesyłki',
  'Expired return': 'Zwrot po terminie (19+)',
  'Other': 'Inne'
});

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.zip) return psZipPage_(params.zip, params.sig);
  psRememberWebAppUrl_();
  const page = HtmlService.createHtmlOutputFromFile('Index');
  if (page.getContent().indexOf('data-ps-ui="' + PS.release + '"') < 0) {
    return HtmlService.createHtmlOutput('<!doctype html><html lang="pl"><meta charset="utf-8">' +
      '<body style="font:18px/1.6 Arial,sans-serif;padding:32px;max-width:700px">' +
      '<h1>Problem Solve - PLR</h1><p>Pliki Code.gs i Index.html pochodzą z różnych aktualizacji.</p>' +
      '<p>Administrator: zastąp oba pliki z tej samej paczki, zapisz projekt i opublikuj nowe wdrożenie.</p>' +
      '</body></html>').setTitle('Problem Solve - PLR')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return page
    .setTitle('Problem Solve - PLR')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Run manually after updating, as the account with Shared Drive write access. */
function setup() {
  const spreadsheet = SpreadsheetApp.openById(PS.spreadsheetId);
  const sheet = psSheet_(spreadsheet);
  const systemSheet = psSystemSheet_(true, spreadsheet);
  CacheService.getScriptCache().remove(psRootCacheKey_());
  const folderId = psRootFolderId_();
  const rootFolder = psAssertFolder_(folderId);
  if (sheet.getMaxColumns() < PS.zipColumn) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), PS.zipColumn - sheet.getMaxColumns());
  }
  const folderHeader = sheet.getRange(1, 12);
  if (!folderHeader.getDisplayValue() && !folderHeader.getFormula()) {
    folderHeader.setValue('Folder zdjęć');
  }
  const zipHeader = sheet.getRange(1, PS.zipColumn);
  if (!zipHeader.getDisplayValue() && !zipHeader.getFormula()) {
    zipHeader.setValue('ZIP do pobrania');
  }
  if (typeof Drive === 'undefined' || !Drive.Files) {
    throw new Error('Dodaj usługę Google Drive API v3 i uruchom setup ponownie.');
  }
  psRememberWebAppUrl_();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  if (headers.indexOf(PS.caseHeader) < 0) {
    if (sheet.getMaxColumns() <= headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), 1);
    sheet.getRange(1, headers.length + 1).setValue(PS.caseHeader);
  }
  const reporterHeader = sheet.getRange(1, 2);
  if (!reporterHeader.getFormula()) reporterHeader.setValue('Zgłoszone przez');
  const removedAccountNotes = psClearGeneratedAccountNotes_(sheet);
  psSecret_();
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets) {
    throw new Error('Dodaj usługę Google Sheets API v4 i uruchom setup ponownie.');
  }
  Sheets.Spreadsheets.get(PS.spreadsheetId, {fields: 'spreadsheetId'});
  const chips = true;
  psSetupSafety_(spreadsheet);
  console.log(JSON.stringify({sheet: sheet.getName(), gid: sheet.getSheetId(),
    systemSheet: systemSheet.getName(), photoFolder: psFolderUrl_(folderId),
    sharedDriveId: rootFolder.driveId, release: PS.release,
    smartChipsServiceAdded: chips, removedAccountNotes: removedAccountNotes}));
  return {folderUrl: psFolderUrl_(folderId), sharedDriveId: rootFolder.driveId,
    release: PS.release, smartChipsServiceAdded: chips};
}

function getFormConfig() {
  psRequireSetup_();
  const spreadsheet = SpreadsheetApp.openById(PS.spreadsheetId);
  psSheet_(spreadsheet); // Fail before uploading if this deployment lacks access.
  psSystemSheet_(false, spreadsheet); // setup() must be completed first.
  const folderId = psRootFolderId_();
  return {reasons: PS_REASONS.slice(), reasonLabels: PS_REASON_LABELS, maxPhotos: PS.maxPhotos,
    maxPhotoBytes: PS.maxPhotoBytes, maxTotalBytes: PS.maxTotalBytes,
    maxOrderNumberLength: 40, sheetUrl: psSheetUrl_(),
    folderUrl: psFolderUrl_(folderId), storageLabel: 'Dysk współdzielony',
    release: PS.release, account: getAccountProfile()};
}

/** Called once when the first photo of a request is chosen: creates the case folder, so the
 *  parallel photo uploads that follow find it in the cache instead of queueing on the lock. */
function prepareCaseFolder(input) {
  return {folderId: psCaseFolderId_(psUuid_(input && input.submissionId))};
}

/** Called as soon as a photo is selected. Returns a single-use Drive upload URL. */
function startPhotoUpload(input) {
  const m = psPhotoInput_(input);
  const origin = String(input.origin || '');
  if (!/^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(origin) &&
      origin !== 'https://script.google.com') {
    throw new Error('Nieprawidłowy adres strony aplikacji.');
  }
  const folderId = psCaseFolderId_(m.submissionId);
  const name = psFileName_(m);
  // A brand-new photo id cannot exist on Drive yet; only a repeated start needs the lookup.
  const existing = input.fresh === true ? null : psFindPhoto_(folderId, m);
  if (existing) {
    if (Number(existing.size) !== m.size ||
        String(existing.mimeType || '').toLowerCase() !== m.mime) {
      throw new Error('Ten identyfikator zdjęcia jest już zajęty. Wybierz plik ponownie.');
    }
    return {alreadyUploaded: true, fileId: existing.id,
      folderId: folderId, size: m.size, mime: m.mime};
  }
  // Distinct photo nonces let several sessions start concurrently. The cache
  // handles a retry when the session response was lost on the phone.
  const cache = CacheService.getScriptCache();
  const cacheKey = 'PS_UP_' + PS.release + '_' + m.nonce.replace(/-/g, '');
  const prior = cache.get(cacheKey);
  if (prior) {
    const saved = JSON.parse(prior);
    if (saved.name !== name || saved.size !== m.size ||
        saved.mime !== m.mime || saved.origin !== origin ||
        saved.folderId !== folderId) {
      throw new Error('Identyfikator zdjęcia jest już używany.');
    }
    return {url: saved.url, folderId: saved.folderId,
      size: m.size, mime: m.mime};
  }
  const response = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files' +
    '?uploadType=resumable&supportsAllDrives=true&fields=id,name,size,mimeType,parents,driveId', {
      method: 'post', contentType: 'application/json; charset=UTF-8',
      headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
        Origin: origin, 'X-Upload-Content-Type': m.mime,
        'X-Upload-Content-Length': String(m.size)},
      payload: JSON.stringify({name: name, mimeType: m.mime,
        parents: [folderId], appProperties: {
          psSubmissionId: m.submissionId, psNonce: m.nonce,
          psIndex: String(m.index)
        }}),
      muteHttpExceptions: true, followRedirects: false
    });
  if (response.getResponseCode() !== 200) {
    throw new Error('Drive nie rozpoczął wysyłania zdjęcia (HTTP ' +
      response.getResponseCode() + '): ' + response.getContentText().slice(0, 220));
  }
  const headers = response.getAllHeaders();
  const url = String(headers.Location || headers.location || '');
  if (!/^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\?/.test(url)) {
    throw new Error('Drive nie zwrócił poprawnego adresu przesyłania.');
  }
  cache.put(cacheKey, JSON.stringify({url: url, name: name, size: m.size,
    mime: m.mime, origin: origin, folderId: folderId}), 21600);
  return {url: url, folderId: folderId, size: m.size, mime: m.mime};
}

/** Confirm the completed PUT while the user fills the rest of the form. */
function confirmPhotoUpload(input) {
  const m = psPhotoInput_(input);
  const fileId = psFileId_(input.fileId);
  const folderId = psCaseFolderId_(m.submissionId);
  const url = 'https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(fileId) +
    '?supportsAllDrives=true&fields=id,name,size,mimeType,parents,driveId,trashed,appProperties';
  const response = UrlFetchApp.fetch(url, {
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()},
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('Drive nie potwierdził zdjęcia (HTTP ' + response.getResponseCode() + ').');
  }
  const file = JSON.parse(response.getContentText());
  psAssertPhoto_(file, m, fileId, folderId);
  return {fileId: fileId, index: m.index, nonce: m.nonce,
    size: m.size, mime: m.mime, submissionId: m.submissionId,
    folderId: folderId,
    url: psFileUrl_(fileId),
    token: psSignature_(m, fileId, folderId)};
}

/** If the phone lost the PUT response, find the exact file and confirm it. */
function findPhotoUpload(input) {
  const m = psPhotoInput_(input);
  const folderId = psCaseFolderId_(m.submissionId);
  const file = psFindPhoto_(folderId, m);
  if (!file) return {found: false};
  const fileId = file.id;
  return {found: true, photo: confirmPhotoUpload(Object.assign({}, input, {fileId: fileId}))};
}

/** Hidden ledger keeps retries idempotent without consuming metadata quota. */
function psFindSubmission_(systemSheet, submissionId) {
  const lastRow = systemSheet.getLastRow();
  if (lastRow < 2) return null;
  const matches = systemSheet.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(submissionId).matchEntireCell(true).matchCase(true).findAll();
  if (matches.length > 1) {
    throw new Error('Wewnętrzny rejestr zawiera duplikat zgłoszenia. Skontaktuj się z administratorem.');
  }
  if (!matches.length) return null;
  const ledgerRow = matches[0].getRow();
  const values = systemSheet.getRange(ledgerRow, 1, 1, 5).getDisplayValues()[0];
  const targetRow = Number(values[1]);
  if (!Number.isSafeInteger(targetRow) || targetRow < 2) {
    throw new Error('Wewnętrzny rejestr zawiera nieprawidłowy numer wiersza.');
  }
  return {ledgerRow: ledgerRow, targetRow: targetRow,
    fingerprint: values[3], mode: values[4]};
}

function psAssertReservedRow_(values, data) {
  const expected = {1: data.reporterEmail, 2: data.orderNumber,
    4: data.ppc, 5: data.reason, 11: psFolderUrl_(data.folderId)};
  Object.keys(expected).forEach(key => {
    const column = Number(key);
    if (values[column] && values[column] !== expected[column]) {
      throw new Error('Zarezerwowany wiersz został zajęty przez inne dane. ' +
        'Skontaktuj się z administratorem.');
    }
  });
}

function psRecordFingerprint_(data) {
  let value = [data.reporterEmail, data.orderNumber, data.ppc, data.reason,
    data.folderId].concat(data.photos.map(p => p.fileId)).join('|');
  // Appended only when set, so records from older releases keep their fingerprint.
  if (data.articleNr) value += '|ART:' + data.articleNr;
  if (data.comment) value += '|KOM:' + data.comment;
  if (data.items) value += '|ITEMS:' + data.items.map(it => it.ppc + '/' + it.articleNr +
    (it.reason && it.reason !== data.reason ? '/' + it.reason : '')).join(',');
  const bytes = Utilities.computeHmacSha256Signature(value, psSecret_());
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function psReadRecord_(input) {
  if (!input || typeof input !== 'object') throw new Error('Brak danych zgłoszenia.');
  const submissionId = psUuid_(input.submissionId);
  const account = getAccountProfile();
  const expectedEmail = String(input.expectedAccountEmail || '').trim().toLowerCase();
  if (!account.email) {
    throw new Error('Google nie udostępnił konta użytkownika. Sprawdź zalogowanie ' +
      'na koncie służbowym i ponów zapis tego samego zgłoszenia.');
  }
  if (expectedEmail && expectedEmail !== account.email) {
    throw new Error('Konto Google zmieniło się podczas wypełniania formularza. ' +
      'Wróć do konta widocznego w formularzu i ponów zapis.');
  }
  // Identity is determined on the server. Never trust a browser-supplied email.
  const reporterEmail = account.email;
  const orderNumber = psOrderNumber_(input.orderNumber);
  // Releases before 2026.11.04.1 send one PPC without "items".
  const rawItems = Array.isArray(input.items) && input.items.length ? input.items :
    [{ppc: input.ppc, noPpc: input.noPpc, articleNr: input.articleNr}];
  if (rawItems.length > PS.maxItems) {
    throw new Error('Maksymalnie ' + PS.maxItems + ' pozycji PPC w jednym zgłoszeniu.');
  }
  const items = rawItems.map((item, i) => psItem_(item, rawItems.length > 1 ? 'PPC ' + (i + 1) + ': ' : ''));
  const seenPpc = Object.create(null);
  items.forEach(item => {
    if (!item.ppc) return;
    if (seenPpc[item.ppc]) throw new Error('PPC ' + item.ppc + ' jest dodany dwa razy.');
    seenPpc[item.ppc] = true;
  });
  const comment = psComment_(input.comment);
  const reason = String(input.reason || '').trim();
  if (PS_REASONS.indexOf(reason) < 0) {
    throw new Error('Wybierz powód z listy.');
  }
  // Each PPC may have its own reason (column F of its row); the main reason is PPC 1's.
  items.forEach((item, i) => { item.reason = i === 0 ? reason : item.reason || reason; });
  if (!Array.isArray(input.photos) || input.photos.length < 1 ||
      input.photos.length > PS.maxPhotos) {
    throw new Error('Dodaj od 1 do 10 zdjęć.');
  }
  const seen = Object.create(null);
  let total = 0;
  let caseFolderId = '';
  const key = psSecret_();
  const photos = input.photos.map(p => {
    const m = psPhotoInput_(p);
    const fileId = psFileId_(p.fileId);
    const folderId = psFileId_(p.folderId);
    if (m.submissionId !== submissionId ||
        !psValidPhotoToken_(m, fileId, folderId, key, p.token)) {
      throw new Error('Jedno ze zdjęć nie zostało potwierdzone. Wyślij je ponownie.');
    }
    if (caseFolderId && caseFolderId !== folderId) {
      throw new Error('Zdjęcia należą do różnych folderów sprawy.');
    }
    caseFolderId = folderId;
    if (seen[fileId] || seen[m.index]) throw new Error('Zdjęcie jest dodane dwukrotnie.');
    seen[fileId] = true;
    seen[m.index] = true;
    total += m.size;
    return Object.assign({}, m, {fileId: fileId, folderId: folderId});
  });
  if (total > PS.maxTotalBytes) throw new Error('Łączny rozmiar zdjęć jest za duży.');
  const data = {submissionId: submissionId, reporterEmail: reporterEmail,
    orderNumber: orderNumber, ppc: items[0].ppc, articleNr: items[0].articleNr,
    comment: comment, reason: reason, folderId: caseFolderId, photos: photos};
  // A single PPC keeps the old record shape (and fingerprint); several add "items".
  if (items.length > 1) data.items = items;
  return data;
}

function psItem_(input, prefix) {
  input = input && typeof input === 'object' ? input : {};
  const ppc = String(input.ppc || '').trim();
  const noPpc = input.noPpc === true;
  if (noPpc ? ppc !== '' : !psValidPpc_(ppc)) {
    throw new Error(prefix + (noPpc ? 'zaznaczono „Brak PPC”, a pole PPC nie jest puste.' :
      'PPC musi mieć 18–20 znaków (litery, cyfry lub myślnik) albo 10–20 cyfr.'));
  }
  const reason = String(input.reason || '').trim();
  if (reason && PS_REASONS.indexOf(reason) < 0) throw new Error(prefix + 'wybierz powód z listy.');
  return {ppc: ppc, articleNr: psArticleNr_(input.articleNr), reason: reason};
}

/** Reason of one position (column F): its own when set (form version 20+), otherwise the request's. */
function psItemReason_(data, index) {
  return psItems_(data)[index || 0].reason || data.reason;
}

/** Positions of a record: "items" since 2026.11.04.1, otherwise the single ppc/articleNr. */
function psItems_(data) {
  return data.items || [{ppc: data.ppc, articleNr: data.articleNr || '', reason: data.reason}];
}

/** Manual PPC (18–20 letters/digits/-) or a PPC from the PS label QR (10–20 digits). */
function psValidPpc_(ppc) {
  return /^[A-Za-z0-9-]{18,20}$/.test(ppc) || /^\d{10,20}$/.test(ppc);
}

/** Optional article number for column D: up to 40 characters, no control characters. */
function psArticleNr_(value) {
  const text = String(value || '').trim();
  if (text.length > 40 || /[\u0000-\u001f\u007f|]/.test(text)) {
    throw new Error('Nr artykułu: maksymalnie 40 znaków, bez znaków sterujących i „|”.');
  }
  return text;
}

/** Optional worker comment for column J: up to 500 characters, line breaks allowed. */
function psComment_(value) {
  const text = String(value || '').replace(/\r\n?/g, '\n').trim();
  if (text.length > 500 || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(text)) {
    throw new Error('Komentarz: maksymalnie 500 znaków, bez znaków sterujących.');
  }
  return text;
}

function psPhotoInput_(input) {
  if (!input || typeof input !== 'object') throw new Error('Brak danych zdjęcia.');
  const submissionId = psUuid_(input.submissionId);
  const nonce = psUuid_(input.nonce);
  const index = Number(input.index);
  const size = Number(input.size);
  if (!Number.isInteger(index) || index < 1 || index > PS.maxPhotos ||
      !Number.isSafeInteger(size) || size < 1 || size > PS.maxPhotoBytes) {
    throw new Error('Nieprawidłowy numer lub rozmiar zdjęcia.');
  }
  const mime = psMime_(input.mime, input.name);
  return {submissionId: submissionId, nonce: nonce,
    index: index, size: size, mime: mime};
}

function psMime_(value, filename) {
  const byExt = {jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
    avif: 'image/avif'};
  const aliases = {'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg',
    'image/x-png': 'image/png', 'image/heic-sequence': 'image/heic',
    'image/heif-sequence': 'image/heif'};
  const extension = /\.([a-z0-9]+)$/i.exec(String(filename || ''));
  const inferred = extension && byExt[extension[1].toLowerCase()];
  const raw = String(value || '').trim().toLowerCase();
  const supplied = aliases[raw] || raw;
  const mime = !supplied || supplied === 'application/octet-stream'
    ? inferred : supplied;
  if (!mime || Object.values(byExt).indexOf(mime) < 0 ||
      (inferred && inferred !== mime)) {
    throw new Error('Zdjęcie musi być w formacie JPG, PNG, HEIC, WebP lub AVIF.');
  }
  return mime;
}

function psFileName_(m) {
  return 'PS Foto ' + String(m.index).padStart(2, '0') +
    ' - ' + m.submissionId.slice(0, 8) + '-' +
    m.nonce.replace(/-/g, '').slice(0, 16) + psExtension_(m.mime);
}

function psExtension_(mime) {
  return {'image/jpeg': '.jpg', 'image/png': '.png',
    'image/webp': '.webp', 'image/heic': '.heic',
    'image/heif': '.heif', 'image/avif': '.avif'}[mime];
}

function psSignature_(m, fileId, folderId, key, version) {
  const value = [version || 'PS_PHOTO_V2', PS.sharedDriveId, m.submissionId, m.nonce, m.index,
    fileId, folderId, m.size, m.mime].join('|');
  const bytes = Utilities.computeHmacSha256Signature(value, key || psSecret_());
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function psValidPhotoToken_(m, fileId, folderId, key, token) {
  return ['PS_PHOTO_V2', '2026.10.21.3'].some(version =>
    psSignature_(m, fileId, folderId, key, version) === String(token || ''));
}

function psOrderNumber_(value) {
  const text = String(value || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(text)) {
    throw new Error('Numer zamówienia musi mieć 3–40 znaków: litery, cyfry, kropka, _ lub -.');
  }
  return text;
}

function psSecret_() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('PS_UPLOAD_SIGNING_KEY');
  if (key) return key;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    key = props.getProperty('PS_UPLOAD_SIGNING_KEY');
    if (!key) {
      key = Utilities.getUuid() + Utilities.getUuid();
      props.setProperty('PS_UPLOAD_SIGNING_KEY', key);
    }
    return key;
  } finally { lock.releaseLock(); }
}

function psRootFolderId_() {
  // There is deliberately no fallback that creates a folder in My Drive.
  // If this ID is wrong or inaccessible, the app must stop with an error.
  return psValidatedRootFolderId_(psFileId_(PS.photoFolderId));
}

function psRootCacheKey_() {
  return 'PS_ROOT_OK_' + PS.release.replace(/[^A-Za-z0-9]/g, '_');
}

function psValidatedRootFolderId_(folderId) {
  const cache = CacheService.getScriptCache();
  if (cache.get(psRootCacheKey_()) === folderId) return folderId;
  psAssertFolder_(folderId);
  cache.put(psRootCacheKey_(), folderId, 21600);
  return folderId;
}

/** Uploads can start before the order number/PPC are known. */
function psCaseFolderId_(submissionId) {
  const id = psUuid_(submissionId);
  // Resolve before taking the case lock (Apps Script locks are not re-entrant).
  const rootId = psRootFolderId_();
  const cache = CacheService.getScriptCache();
  const cacheKey = 'PS_CASE_' + PS.release.replace(/[^A-Za-z0-9]/g, '_') +
    '_' + id.replace(/-/g, '');

  const fromCache = () => {
    const saved = cache.get(cacheKey);
    if (!saved) return null;
    const parsed = JSON.parse(saved);
    if (parsed.rootId && parsed.rootId !== rootId) {
      throw new Error('Folder główny został zmieniony podczas wypełniania formularza.');
    }
    return psFileId_(parsed.folderId);
  };

  const cached = fromCache();
  if (cached) return cached;

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const afterLock = fromCache();
    if (afterLock) return afterLock;

    const query = [
      "'" + rootId + "' in parents",
      "mimeType = 'application/vnd.google-apps.folder'",
      'trashed = false',
      "appProperties has { key='psSubmissionId' and value='" + id + "' }"
    ].join(' and ');
    const listUrl = 'https://www.googleapis.com/drive/v3/files?' + [
      'q=' + encodeURIComponent(query),
      'spaces=drive', 'corpora=drive',
      'driveId=' + encodeURIComponent(PS.sharedDriveId),
      'includeItemsFromAllDrives=true',
      'supportsAllDrives=true', 'pageSize=10',
      'fields=' + encodeURIComponent(
        'files(id,name,mimeType,trashed,parents,driveId,appProperties),incompleteSearch')
    ].join('&');
    const listed = psDriveJson_(listUrl, {method: 'get'});
    if (listed.incompleteSearch) {
      throw new Error('Google Drive nie zakończył wyszukiwania folderu sprawy. Spróbuj ponownie.');
    }
    const folders = Array.isArray(listed.files) ? listed.files : [];
    if (folders.length > 1) {
      throw new Error('Znaleziono kilka folderów dla tej samej sprawy. Skontaktuj się z administratorem.');
    }

    let folderId;
    if (folders.length === 1) {
      psAssertCaseFolder_(folders[0], rootId);
      folderId = psFileId_(folders[0].id);
    } else {
      const created = psDriveJson_(
        'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=' +
          encodeURIComponent('id,name,mimeType,trashed,parents,driveId,appProperties'), {
          method: 'post', contentType: 'application/json; charset=UTF-8',
          payload: JSON.stringify({name: 'PS-DRAFT-' + id,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [rootId], appProperties: {
              psSubmissionId: id, psState: 'draft'
            }})
        });
      psAssertCaseFolder_(created, rootId);
      folderId = psFileId_(created.id);
    }

    cache.put(cacheKey, JSON.stringify({folderId: folderId,
      rootId: rootId}), 21600);
    return folderId;
  } finally {
    lock.releaseLock();
  }
}

function psAssertFolder_(folderId) {
  const file = psDriveJson_('https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(folderId) + '?supportsAllDrives=true&fields=' +
    encodeURIComponent('id,name,mimeType,trashed,parents,driveId'), {method: 'get'});
  if (file.trashed || file.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('Skonfigurowany identyfikator Drive nie wskazuje aktywnego folderu.');
  }
  if (!file.driveId || file.driveId !== PS.sharedDriveId) {
    throw new Error('Folder docelowy nie znajduje się na skonfigurowanym Dysku współdzielonym.');
  }
  return file;
}

function psAssertCaseFolder_(folder, rootId) {
  if (!folder || folder.trashed ||
      folder.mimeType !== 'application/vnd.google-apps.folder' ||
      folder.driveId !== PS.sharedDriveId ||
      !Array.isArray(folder.parents) || folder.parents.indexOf(rootId) < 0) {
    throw new Error('Folder sprawy nie został utworzony na właściwym Dysku współdzielonym.');
  }
}

function psFindPhoto_(folderId, m) {
  const query = ["'" + folderId + "' in parents",
    "appProperties has { key='psNonce' and value='" + m.nonce + "' }",
    "appProperties has { key='psSubmissionId' and value='" + m.submissionId + "' }",
    'trashed = false'].join(' and ');
  const url = 'https://www.googleapis.com/drive/v3/files?' + [
    'q=' + encodeURIComponent(query), 'spaces=drive', 'corpora=drive',
    'driveId=' + encodeURIComponent(PS.sharedDriveId),
    'includeItemsFromAllDrives=true', 'supportsAllDrives=true', 'pageSize=2',
    'fields=' + encodeURIComponent(
      'files(id,name,size,mimeType,parents,driveId,trashed,appProperties),incompleteSearch')
  ].join('&');
  const result = psDriveJson_(url, {method: 'get'});
  if (result.incompleteSearch) {
    throw new Error('Google Drive nie zakończył wyszukiwania zdjęcia. Spróbuj ponownie.');
  }
  const files = Array.isArray(result.files) ? result.files : [];
  if (files.length > 1) {
    throw new Error('Znaleziono kilka plików tego samego zdjęcia. Skontaktuj się z administratorem.');
  }
  if (files[0] && files[0].driveId !== PS.sharedDriveId) {
    throw new Error('Zdjęcie nie znajduje się na firmowym Dysku współdzielonym.');
  }
  return files[0] || null;
}

function psDriveQueryText_(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function psAssertPhoto_(file, m, fileId, folderId) {
  const props = file.appProperties || {};
  if (file.trashed || file.id !== fileId || Number(file.size) !== m.size ||
      String(file.mimeType || '').toLowerCase() !== m.mime ||
      props.psSubmissionId !== m.submissionId || props.psNonce !== m.nonce ||
      props.psIndex !== String(m.index) || file.driveId !== PS.sharedDriveId ||
      !Array.isArray(file.parents) || file.parents.indexOf(folderId) < 0) {
    throw new Error('Zdjęcie w Drive nie zgadza się z wybranym plikiem.');
  }
}

/** Validate in one parallel group; rename in another. Never copy photo bytes. */
function psInspectPhotos_(data) {
  const fields = 'id,name,size,mimeType,parents,driveId,trashed,appProperties';
  const url = id => 'https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(id) + '?supportsAllDrives=true&fields=' +
    encodeURIComponent(fields);
  const requests = [{url: url(data.folderId), method: 'get'}].concat(
    data.photos.map(photo => ({url: url(photo.fileId), method: 'get'})));
  const files = psDriveBatch_(requests);
  psAssertCaseFolder_(files[0], PS.photoFolderId);
  if ((files[0].appProperties || {}).psSubmissionId !== data.submissionId) {
    throw new Error('Folder należy do innego zgłoszenia.');
  }
  data.photos.forEach((p, i) => psAssertPhoto_(files[i + 1], p, p.fileId, data.folderId));

  return files;
}

function psFinalizePhotos_(data, inspected) {
  const files = inspected || psInspectPhotos_(data);
  const url = id => 'https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(id) + '?supportsAllDrives=true&fields=id';
  const updates = [];
  const patch = (id, metadata) => updates.push({url: url(id), method: 'patch',
    contentType: 'application/json; charset=UTF-8', payload: JSON.stringify(metadata)});
  if (files[0].name !== data.orderNumber ||
      (files[0].appProperties || {}).psPpc !== data.ppc) {
    patch(data.folderId, {name: data.orderNumber, appProperties: {
      psSubmissionId: data.submissionId, psOrderNumber: data.orderNumber,
      psPpc: data.ppc, psState: 'submitted'
    }});
  }
  data.photos.forEach((photo, i) => {
    const name = psPhotoName_(data, i);
    if (files[i + 1].name !== name) patch(photo.fileId, {name: name});
  });
  // PATCH is idempotent. If only some requests succeed, retry the same form.
  if (updates.length) psDriveBatch_(updates);
}

function psPhotoName_(data, i) {
  // Several PPCs share the photos, so they are named after the order.
  return ((data.items ? '' : data.ppc) || data.orderNumber) + '-PS' + (i + 1) + psExtension_(data.photos[i].mime);
}

/** One ZIP per ≤40 MB group of photos, stored in the case folder. Reused on retry. */
function psEnsureZips_(data) {
  const parts = [];
  data.photos.forEach((photo, i) => {
    let part = parts[parts.length - 1];
    if (!part || part.bytes + photo.size > PS.maxZipPartBytes) {
      part = {bytes: 0, items: []};
      parts.push(part);
    }
    part.bytes += photo.size;
    part.items.push({photo: photo, name: psPhotoName_(data, i)});
  });
  const existing = psFindZips_(data);
  return parts.map((part, i) => {
    const label = (i + 1) + '/' + parts.length;
    const found = existing.find(f => (f.appProperties || {}).psZipPart === label);
    if (found) return {id: found.id, name: found.name};
    const name = data.orderNumber +
      (parts.length > 1 ? '_part' + (i + 1) + 'of' + parts.length : '') + '.zip';
    // Download one part at a time to keep memory well below the blob limit.
    const token = ScriptApp.getOAuthToken();
    const blobs = UrlFetchApp.fetchAll(part.items.map(item => ({
      url: 'https://www.googleapis.com/drive/v3/files/' +
        encodeURIComponent(item.photo.fileId) + '?alt=media&supportsAllDrives=true',
      headers: {Authorization: 'Bearer ' + token}, muteHttpExceptions: true
    }))).map((response, k) => {
      const code = response.getResponseCode();
      if (code !== 200) {
        throw new Error('Google Drive (HTTP ' + code + ') przy pobieraniu zdjęcia do ZIP.');
      }
      return response.getBlob().setName(part.items[k].name);
    });
    const file = Drive.Files.create({name: name, mimeType: 'application/zip',
      parents: [data.folderId], appProperties: {
        psZipSubmission: data.submissionId, psZipPart: label
      }}, Utilities.zip(blobs, name),
    {supportsAllDrives: true, fields: 'id,name,driveId,parents'});
    if (file.driveId !== PS.sharedDriveId) {
      throw new Error('ZIP nie został utworzony na właściwym Dysku współdzielonym.');
    }
    return {id: file.id, name: file.name};
  });
}

function psFindZips_(data) {
  const query = ["'" + data.folderId + "' in parents", 'trashed = false',
    "appProperties has { key='psZipSubmission' and value='" + data.submissionId + "' }"
  ].join(' and ');
  const result = psDriveJson_('https://www.googleapis.com/drive/v3/files?' + [
    'q=' + encodeURIComponent(query), 'spaces=drive', 'corpora=drive',
    'driveId=' + encodeURIComponent(PS.sharedDriveId),
    'includeItemsFromAllDrives=true', 'supportsAllDrives=true', 'pageSize=50',
    // The oldest copy wins if a lost response caused a duplicate upload.
    'orderBy=createdTime',
    'fields=' + encodeURIComponent('files(id,name,appProperties),incompleteSearch')
  ].join('&'), {method: 'get'});
  if (result.incompleteSearch) {
    throw new Error('Google Drive nie zakończył wyszukiwania ZIP. Spróbuj ponownie.');
  }
  return Array.isArray(result.files) ? result.files : [];
}

function psDriveBatch_(requests) {
  const token = ScriptApp.getOAuthToken();
  const responses = UrlFetchApp.fetchAll(requests.map(request =>
    Object.assign({}, request, {headers: {Authorization: 'Bearer ' + token},
      muteHttpExceptions: true})));
  return responses.map(response => {
    const code = response.getResponseCode();
    if (code < 200 || code >= 300) {
      throw new Error('Google Drive (HTTP ' + code +
        '). Nie zamykaj formularza. Ponów zapis tego samego zgłoszenia.');
    }
    return JSON.parse(response.getContentText());
  });
}

/** Only the actual active account. No effective-user fallback, manual ID or profile call. */
function getAccountProfile() {
  let email = '';
  try { email = String(Session.getActiveUser().getEmail() || '').toLowerCase(); }
  catch (_) { return {email: '', name: ''}; }
  return {email: email.trim(), name: ''};
}

/** setup only: remove exact account notes generated by previous app versions. */
function psClearGeneratedAccountNotes_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < PS.dataStartRow) return 0;
  const pattern = /^Konto Google: [^\n]+\n(?:ID pracownika wpisano ręcznie\. Konto może być współdzielone\.|Zgłaszający ustalony automatycznie z aktywnego konta Google\.)$/;
  let removed = 0;
  for (let start = PS.dataStartRow; start <= lastRow; start += 500) {
    const count = Math.min(500, lastRow - start + 1);
    sheet.getRange(start, 2, count, 1).getNotes().forEach((notes, i) => {
      if (pattern.test(notes[0] || '')) {
        sheet.getRange(start + i, 2).clearNote();
        removed++;
      }
    });
  }
  return removed;
}

function psDriveJson_(url, options) {
  const settings = Object.assign({}, options || {});
  settings.headers = Object.assign({}, settings.headers || {},
    {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()});
  settings.muteHttpExceptions = true;
  const response = UrlFetchApp.fetch(url, settings);
  const code = response.getResponseCode();
  const body = response.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('Google Drive API (HTTP ' + code + '): ' + body.slice(0, 240));
  }
  return body ? JSON.parse(body) : {};
}

function psSheet_(spreadsheet) {
  const book = spreadsheet || SpreadsheetApp.openById(PS.spreadsheetId);
  const sheet = book.getSheetByName(PS.sheetName);
  if (!sheet || sheet.getSheetId() !== PS.sheetId) {
    throw new Error('Nie znaleziono właściwej karty Parts mobile PS (gid ' +
      PS.sheetId + '). Sprawdź dostęp konta i nazwę karty.');
  }
  return sheet;
}

function psSystemSheet_(createIfMissing, spreadsheet) {
  const book = spreadsheet || SpreadsheetApp.openById(PS.spreadsheetId);
  let sheet = book.getSheetByName(PS.systemSheetName);
  const headers = ['submission_id', 'target_row', 'saved_at', 'fingerprint', 'mode'];
  if (!sheet && createIfMissing) {
    sheet = book.insertSheet(PS.systemSheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.hideSheet();
  }
  if (!sheet) {
    throw new Error('Brak karty technicznej ' + PS.systemSheetName +
      '. Administrator musi uruchomić funkcję setup().');
  }
  const cache = CacheService.getScriptCache();
  if (cache.get('PS_SYSTEM_OK') === String(sheet.getSheetId())) return sheet;
  const actual = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
  if (actual.join('|') !== headers.join('|')) {
    throw new Error('Nieprawidłowy nagłówek karty technicznej ' + PS.systemSheetName + '.');
  }
  if (!sheet.isSheetHidden()) sheet.hideSheet();
  cache.put('PS_SYSTEM_OK', String(sheet.getSheetId()), 21600);
  return sheet;
}

function psWarsawDate_() {
  const parts = Utilities.formatDate(new Date(), PS.timezone, 'yyyy-MM-dd')
    .split('-').map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12));
}

function psDateSerial_() {
  const parts = Utilities.formatDate(new Date(), PS.timezone, 'yyyy-MM-dd')
    .split('-').map(Number);
  return (Date.UTC(parts[0], parts[1] - 1, parts[2]) -
    Date.UTC(1899, 11, 30)) / 86400000;
}

function psUuid_(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(text)) {
    throw new Error('Nieprawidłowy identyfikator zgłoszenia lub zdjęcia.');
  }
  return text;
}

function psFileId_(value) {
  const id = String(value || '').trim();
  if (!/^[A-Za-z0-9_-]{10,150}$/.test(id)) {
    throw new Error('Nieprawidłowy identyfikator pliku Drive.');
  }
  return id;
}

function psFileUrl_(id) {
  return 'https://drive.google.com/file/d/' + id + '/view';
}

/**
 * ZIP links open this web app, which streams the file as the deploying account.
 * Direct Drive links fail with 403 when several Google accounts are signed in.
 */
function psZipUrl_(id) {
  return psWebAppUrl_() + '?zip=' + encodeURIComponent(id) + '&sig=' + psZipSig_(id);
}

function psWebAppUrl_() {
  if (PS.webAppUrl) return PS.webAppUrl;
  const saved = PropertiesService.getScriptProperties().getProperty('PS_WEBAPP_URL');
  if (saved) return saved;
  const url = psServiceUrl_();
  if (!url) {
    throw new Error('Nieznany adres aplikacji. Otwórz formularz raz lub wpisz PS.webAppUrl.');
  }
  return url;
}

function psServiceUrl_() {
  let url = '';
  try { url = String(ScriptApp.getService().getUrl() || ''); } catch (_) { return ''; }
  return /^https:\/\/script\.google\.com\/.+\/exec$/.test(url) ? url : '';
}

function psRememberWebAppUrl_() {
  const url = psServiceUrl_();
  const props = PropertiesService.getScriptProperties();
  if (url && props.getProperty('PS_WEBAPP_URL') !== url) props.setProperty('PS_WEBAPP_URL', url);
}

function psZipSig_(id) {
  const bytes = Utilities.computeHmacSha256Signature('PS_ZIP_V1|' + id, psSecret_());
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

/** Only ZIPs this app created on the Shared Drive, and only with a valid signature. */
function psZipFile_(id, sig) {
  const fileId = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{10,150}$/.test(fileId) ||
      !/^[A-Za-z0-9_-]{20,64}$/.test(String(sig || '')) || sig !== psZipSig_(fileId)) {
    throw new Error('Invalid download link.');
  }
  const cache = CacheService.getScriptCache();
  const cached = cache.get('PS_ZIP_' + fileId);
  if (cached) return JSON.parse(cached);
  const file = psDriveJson_('https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(fileId) + '?supportsAllDrives=true&fields=' +
    encodeURIComponent('id,name,size,mimeType,driveId,trashed,appProperties'), {method: 'get'});
  if (file.trashed || file.driveId !== PS.sharedDriveId ||
      file.mimeType !== 'application/zip' || !(file.appProperties || {}).psZipSubmission) {
    throw new Error('The archive does not exist or has been deleted.');
  }
  const info = {id: file.id, name: file.name, size: Number(file.size)};
  cache.put('PS_ZIP_' + fileId, JSON.stringify(info), 600);
  return info;
}

function psZipPage_(id, sig) {
  const page = HtmlService.createTemplateFromFile('Download');
  try {
    const file = psZipFile_(id, sig);
    // Name, size and chunk size go into the page, so chunks start without an extra call.
    page.zip = {id: file.id, sig: sig, name: file.name, size: file.size,
      chunk: PS.zipChunkBytes};
    page.error = '';
  } catch (error) {
    page.zip = null;
    page.error = String(error.message || error);
  }
  return page.evaluate().setTitle('ZIP download - PLR')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** One byte range of the ZIP as base64; the page joins the parts into a file. */
function getZipChunk(input) {
  const file = psZipFile_(input && input.id, input && input.sig);
  const index = Number(input.index);
  const start = index * PS.zipChunkBytes;
  if (!Number.isInteger(index) || index < 0 || start >= file.size) {
    throw new Error('Invalid archive part requested.');
  }
  const end = Math.min(file.size, start + PS.zipChunkBytes) - 1;
  const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(file.id) + '?alt=media&supportsAllDrives=true', {
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      Range: 'bytes=' + start + '-' + end},
    muteHttpExceptions: true
  });
  const code = response.getResponseCode();
  const bytes = response.getContent();
  if ((code !== 206 && code !== 200) || bytes.length !== end - start + 1) {
    throw new Error('Google Drive returned HTTP ' + code + ' while reading the archive. Please try again.');
  }
  return Utilities.base64Encode(bytes);
}

function psFolderUrl_(id) {
  return 'https://drive.google.com/drive/folders/' + id;
}

function psSheetUrl_() {
  return 'https://docs.google.com/spreadsheets/d/' + PS.spreadsheetId +
    '/edit#gid=' + PS.sheetId;
}

