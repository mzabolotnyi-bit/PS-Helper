/**
 * Подготовка вкладки "Parts mobile PS" для AppSheet.
 *  - раскладывает ссылки на фото из колонки "Foto" (K) по колонкам "Foto 1".."Foto 10"
 *  - заполняет колонку "Row ID" уникальным ключом (Order ID не уникален)
 *  - достаёт адрес архива из ссылки "Pobierz ZIP" в колонке "RAR" в колонку "RAR URL"
 * Новые колонки создаются справа от последней колонки с заголовком.
 */

const PS_SHEET_NAME = 'Parts mobile PS';
const PS_PHOTO_HEADER = 'Foto';
const PS_MAX_PHOTOS = 10;
const PS_ID_HEADER = 'Row ID';
const PS_FOLDER_HEADER = 'Folder zdjęć';
const PS_RAR_HEADER = 'RAR';
const PS_RAR_URL_HEADER = 'RAR URL';

function preparePhotosForAppSheet() {
  // Триггеры по времени и onChange могут сработать одновременно
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    preparePhotos_();
  } finally {
    lock.releaseLock();
  }
}

function preparePhotos_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(PS_SHEET_NAME);
  if (!sheet) throw new Error('Нет вкладки: ' + PS_SHEET_NAME);

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const photoCol = headers.indexOf(PS_PHOTO_HEADER) + 1;
  if (!photoCol) throw new Error('Нет колонки с заголовком: ' + PS_PHOTO_HEADER);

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
  const richValues = sheet.getRange(2, photoCol, n, 1).getRichTextValues();
  const ids = sheet.getRange(2, idCol, n, 1).getValues();
  const keyCells = sheet.getRange(2, 1, n, 3).getValues(); // A:C — чтобы не давать ID пустым строкам
  const folderCol = headers.indexOf(PS_FOLDER_HEADER) + 1;
  const folders = folderCol ? sheet.getRange(2, folderCol, n, 1).getValues() : [];
  const rarValues = rarCol ? sheet.getRange(2, rarCol, n, 1).getRichTextValues() : [];
  const rarOut = [];

  const photoOut = [];
  for (let r = 0; r < n; r++) {
    let links = psExtractLinks_(richValues[r][0]);
    if (!links.length && folderCol) links = psFolderImages_(String(folders[r][0]));
    const urls = links.slice(0, PS_MAX_PHOTOS).map(psToImageUrl_);
    while (urls.length < PS_MAX_PHOTOS) urls.push('');
    photoOut.push(urls);
    if (rarCol) rarOut.push([psRarUrl_(rarValues[r][0])]);

    const rowHasData = keyCells[r].some(v => v !== '');
    if (rowHasData && !ids[r][0]) ids[r][0] = Utilities.getUuid().slice(0, 8);
  }

  sheet.getRange(2, firstPhotoOutCol, n, PS_MAX_PHOTOS).setValues(photoOut);
  sheet.getRange(2, idCol, n, 1).setValues(ids);
  if (rarCol) sheet.getRange(2, headers.indexOf(PS_RAR_URL_HEADER) + 1, n, 1).setValues(rarOut);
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
