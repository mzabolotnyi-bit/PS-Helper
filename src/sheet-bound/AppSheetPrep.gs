/**
 * Подготовка вкладки "Parts mobile PS" для AppSheet.
 *  - заполняет "Foto 1".."Foto 10" ссылками на фото: из старой колонки "Foto", если она есть,
 *    иначе из папки заявки ("Folder zdjęć"); уже заполненные строки не пересчитываются
 *  - ставит "Nie" в пустую "Processed" (K, в AppSheet — "Przeprocesowano") у строк с данными
 *  - заполняет колонку "Row ID" уникальным ключом (Order ID не уникален)
 *  - достаёт адрес архива из ссылки "Pobierz ZIP" в колонке "RAR" в колонку "RAR URL"
 *  - переносит Processed с первой строки заказа на остальные его строки (Przeprocesowano на весь заказ)
 * Новые колонки создаются справа от последней колонки с заголовком.
 */

const PS_SHEET_NAME = 'Parts mobile PS';
const PS_PHOTO_HEADER = 'Foto';
const PS_MAX_PHOTOS = 10;
const PS_ID_HEADER = 'Row ID';
const PS_FOLDER_HEADER = 'Folder zdjęć';
const PS_RAR_HEADER = 'RAR';
const PS_RAR_URL_HEADER = 'RAR URL';
const PS_PROCESSED_HEADER = 'Processed';
const PS_PROCESSED_VALUES = ['Tak', 'Nie'];
const PS_SYNC_HEADER = 'Processed sync';

function preparePhotosForAppSheet() {
  // Триггеры по времени и onChange могут сработать одновременно
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    syncProcessedByOrder_(preparePhotos_());
  } finally {
    lock.releaseLock();
  }
}

function preparePhotos_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(PS_SHEET_NAME);
  if (!sheet) throw new Error('Нет вкладки: ' + PS_SHEET_NAME);

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  // Старая колонка "Foto" (смарт-чипы) больше не обязательна: K теперь "Processed".
  const photoCol = headers.indexOf(PS_PHOTO_HEADER) + 1;

  // Создаём недостающие служебные колонки
  const wanted = [PS_ID_HEADER];
  for (let i = 1; i <= PS_MAX_PHOTOS; i++) wanted.push(PS_PHOTO_HEADER + ' ' + i);
  const rarCol = headers.indexOf(PS_RAR_HEADER) + 1;
  if (rarCol) wanted.push(PS_RAR_URL_HEADER);
  const missing = wanted.filter(h => headers.indexOf(h) === -1).length;
  const spare = sheet.getMaxColumns() - headers.length;
  if (missing > spare) sheet.insertColumnsAfter(sheet.getMaxColumns(), missing - spare);
  wanted.forEach(h => {
    if (headers.indexOf(h) === -1) {
      headers.push(h);
      sheet.getRange(1, headers.length).setValue(h);
    }
  });
  const idCol = headers.indexOf(PS_ID_HEADER) + 1;
  const firstPhotoOutCol = headers.indexOf(PS_PHOTO_HEADER + ' 1') + 1;

  const n = lastRow - 1;
  const richValues = photoCol ? sheet.getRange(2, photoCol, n, 1).getRichTextValues() : [];
  const photoCells = sheet.getRange(2, firstPhotoOutCol, n, PS_MAX_PHOTOS).getValues();
  const processedCol = headers.indexOf(PS_PROCESSED_HEADER) + 1;
  const processed = processedCol ? sheet.getRange(2, processedCol, n, 1).getValues() : [];
  const ids = sheet.getRange(2, idCol, n, 1).getValues();
  const keyCells = sheet.getRange(2, 1, n, 3).getValues(); // A:C — чтобы не давать ID пустым строкам
  const folderCol = headers.indexOf(PS_FOLDER_HEADER) + 1;
  const folders = folderCol ? sheet.getRange(2, folderCol, n, 1).getValues() : [];
  const rarValues = rarCol ? sheet.getRange(2, rarCol, n, 1).getRichTextValues() : [];
  const rarOut = [];

  const photoOut = [];
  const newRows = []; // строки с пустой "Processed"
  for (let r = 0; r < n; r++) {
    // Фото уже разложены — не трогаем (иначе каждую минуту листались бы все папки).
    if (photoCells[r][0]) { photoOut.push(photoCells[r]); }
    else {
      let links = photoCol ? psExtractLinks_(richValues[r][0]) : [];
      if (!links.length && folderCol) links = psFolderImages_(String(folders[r][0]));
      const urls = links.slice(0, PS_MAX_PHOTOS).map(psToImageUrl_);
      while (urls.length < PS_MAX_PHOTOS) urls.push('');
      photoOut.push(urls);
    }
    if (rarCol) rarOut.push([psRarUrl_(rarValues[r][0])]);

    const rowHasData = keyCells[r].some(v => v !== '');
    if (rowHasData && !ids[r][0]) ids[r][0] = Utilities.getUuid().slice(0, 8);
    if (processedCol && rowHasData && processed[r][0] === '') newRows.push(r + 2);
  }

  sheet.getRange(2, firstPhotoOutCol, n, PS_MAX_PHOTOS).setValues(photoOut);
  sheet.getRange(2, idCol, n, 1).setValues(ids);
  if (rarCol) sheet.getRange(2, headers.indexOf(PS_RAR_URL_HEADER) + 1, n, 1).setValues(rarOut);
  // Только пустые ячейки по одной: оператор может как раз ставить "Tak" в AppSheet.
  newRows.forEach(row => sheet.getRange(row, processedCol).setValue('Nie'));
  return newRows;
}

/**
 * Przeprocesowano на весь заказ. В AppSheet заказ показан своей первой (верхней) строкой;
 * когда там меняют Processed, значение копируется на остальные строки этого заказа.
 * Изменение видно по колонке "Processed sync" (значение на прошлом запуске), поэтому
 * уже стоящие значения не трогаются, а при первом запуске ничего не переносится.
 * Новый PPC в уже обработанном заказе открывает заказ заново: первая строка получает "Nie".
 */
function syncProcessedByOrder_(newRows) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(PS_SHEET_NAME);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const orderCol = headers.indexOf('Order ID') + 1;
  const processedCol = headers.indexOf(PS_PROCESSED_HEADER) + 1;
  if (!orderCol || !processedCol) return;
  let syncCol = headers.indexOf(PS_SYNC_HEADER) + 1;
  if (!syncCol) {
    if (sheet.getMaxColumns() <= headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), 1);
    syncCol = headers.length + 1;
    sheet.getRange(1, syncCol).setValue(PS_SYNC_HEADER);
  }
  const n = lastRow - 1;
  const orders = sheet.getRange(2, orderCol, n, 1).getDisplayValues().map(r => r[0].trim());
  const processed = sheet.getRange(2, processedCol, n, 1).getValues().map(r => String(r[0]));
  const sync = sheet.getRange(2, syncCol, n, 1).getValues().map(r => String(r[0]));
  const lead = new Map();
  orders.forEach((id, i) => { if (id && !lead.has(id)) lead.set(id, i); });
  const writes = [];
  (newRows || []).forEach(row => {
    const i = row - 2, L = lead.get(orders[i]);
    if (L === undefined || L === i || processed[L] !== 'Tak') return;
    processed[L] = 'Nie'; sync[L] = 'Nie'; writes.push([L, 'Nie']);
  });
  const changed = new Set();
  lead.forEach((L, id) => { if (sync[L] !== '' && sync[L] !== processed[L]) changed.add(id); });
  orders.forEach((id, i) => {
    const L = lead.get(id);
    if (!changed.has(id) || i === L || PS_PROCESSED_VALUES.indexOf(processed[L]) < 0) return;
    if (processed[i] !== processed[L]) { processed[i] = processed[L]; writes.push([i, processed[L]]); }
  });
  // По одной ячейке: оператор может в эту же секунду менять Processed в AppSheet.
  writes.forEach(([i, v]) => sheet.getRange(i + 2, processedCol).setValue(v));
  sheet.getRange(2, syncCol, n, 1).setValues(processed.map(v => [v]));
}

/**
 * Запустить один раз: выпадающий список Tak/Nie на K2:K ("Processed") и "Nie"
 * во всех строках с данными, где K пустая. Ничего не стирает: если в K есть
 * другие значения, останавливается.
 */
function setupProcessedColumn() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(PS_SHEET_NAME);
    const name = String(sheet.getRange(1, 11).getValue());
    if (name !== PS_PROCESSED_HEADER) {
      throw new Error('В K1 заголовок "' + name + '", ожидается "' + PS_PROCESSED_HEADER + '". Ничего не меняю.');
    }
    const range = sheet.getRange(2, 11, sheet.getMaxRows() - 1, 1);
    const bad = range.getValues().map((v, i) => [i + 2, v[0]])
      .filter(([, v]) => v !== '' && PS_PROCESSED_VALUES.indexOf(v) < 0);
    if (bad.length) {
      throw new Error('В K есть другие значения (строка ' + bad[0][0] + ': "' + bad[0][1] + '"). Ничего не меняю.');
    }
    range.setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(PS_PROCESSED_VALUES, true).setAllowInvalid(false).build());
    preparePhotos_(); // ставит "Nie" в пустые K у строк с данными
  } finally {
    lock.releaseLock();
  }
}

/** Адрес архива: ссылка на тексте ("Pobierz ZIP") или сам адрес, вписанный текстом. */
function psRarUrl_(rich) {
  if (!rich) return '';
  const links = psExtractLinks_(rich);
  if (links.length) return links[0];
  const text = rich.getText().trim();
  return /^https?:\/\//.test(text) ? text : '';
}

/** Все ссылки из ячейки: и из текстовых ссылок, и из файловых смарт-чипов. */
function psExtractLinks_(rich) {
  if (!rich) return [];
  const links = [];
  rich.getRuns().forEach(run => {
    const url = run.getLinkUrl();
    if (url && links.indexOf(url) === -1) links.push(url);
  });
  const whole = rich.getLinkUrl();
  if (whole && links.indexOf(whole) === -1) links.push(whole);
  return links;
}

/** Картинки из папки Drive (ссылка из колонки "Folder zdjęć"), по имени файла. */
function psFolderImages_(folderUrl) {
  const m = folderUrl.match(/folders\/([\w-]{20,})/);
  if (!m) return [];
  const files = [];
  const it = DriveApp.getFolderById(m[1]).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getMimeType().indexOf('image/') === 0) files.push(f);
  }
  files.sort((a, b) => a.getName().localeCompare(b.getName()));
  return files.map(f => 'https://drive.google.com/file/d/' + f.getId() + '/view');
}

/** Ссылку на файл Drive превращаем в прямую ссылку на картинку для AppSheet. */
function psToImageUrl_(url) {
  const m = url.match(/\/d\/([\w-]{20,})/) || url.match(/[?&]id=([\w-]{20,})/);
  return m ? 'https://lh3.googleusercontent.com/d/' + m[1] : url;
}

/** Запустить один раз: обновление раз в минуту и при каждом изменении таблицы. */
function installPhotoTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'preparePhotosForAppSheet')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('preparePhotosForAppSheet').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('preparePhotosForAppSheet').forSpreadsheet(SpreadsheetApp.getActive()).onChange().create();
}
