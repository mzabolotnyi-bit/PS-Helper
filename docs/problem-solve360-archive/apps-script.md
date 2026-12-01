# Apps Script `AppSheetPrep.gs`

Проект привязан к таблице Problem Solve: «Расширения → Apps Script».
Script ID: `11ISMrI_Wyp4-iKZz8MXpGepdGLPTnvGb8cPH3pmHSMiBXhAwlzEkGhW7`.
Код: [../src/AppSheetPrep.gs](../src/AppSheetPrep.gs) (копия того, что сохранено в проекте на 23.10.2026).

## Что делает `preparePhotosForAppSheet()`

1. Находит вкладку `Parts mobile PS` и колонку с заголовком `Foto`.
2. Если нет колонок `Row ID`, `Foto 1` … `Foto 10` (и `RAR URL`, если есть колонка `RAR`) — дописывает их справа (при нехватке колонок вставляет новые).
3. Для каждой строки:
   - пробует взять ссылки из колонки `Foto` (rich-text ссылки);
   - если ссылок нет (файловые смарт-чипы Apps Script не отдаёт) — берёт **все картинки из папки** по ссылке в `Folder zdjęć`, сортирует по имени;
   - превращает ссылку Drive в `https://lh3.googleusercontent.com/d/<fileId>` (так AppSheet показывает картинку);
   - если строка не пустая (A:C) и `Row ID` пустой — ставит `Utilities.getUuid().slice(0, 8)`;
   - из колонки `RAR` берёт адрес архива: ссылку, висящую на тексте «Pobierz ZIP», или сам URL, если он вписан текстом → `RAR URL`.
4. Пишет Foto 1–10, Row ID и RAR URL пачкой (`setValues`).

Обёртка с `LockService.getScriptLock()` (ожидание до 20 с) — чтобы запуск по таймеру и по onChange не работали одновременно.

## Триггеры

Ставятся функцией `installPhotoTrigger()` (запускать вручную; удаляет старые триггеры этой функции):

| Триггер | Функция |
|---|---|
| Time-driven, каждую минуту | `preparePhotosForAppSheet` |
| From spreadsheet — On change | `preparePhotosForAppSheet` |

onChange срабатывает на ручные изменения в таблице; строки, которые пишет другое приложение/скрипт, подхватывает ежеминутный запуск.

Чужой триггер `updateReportCount` (UpdateReportStock.gs) — не трогать.

## Разрешения (OAuth)

Выданы пользователем m.zabolotnyi@autodoc.eu:
- Google Sheets (чтение/запись таблицы);
- Google Drive (чтение файлов в папках `Folder zdjęć`) — добавлено вторым запуском;
- Script triggers.

## Известные ограничения

- Только **пустые** Row ID заполняются. Если строку скопировали вместе с Row ID, у двух записей будет один ключ → AppSheet покажет их как одну. Идея: проверять дубли ключей и выдавать копии новый ID.
- Максимум 10 фото на строку (`PS_MAX_PHOTOS`); при увеличении — добавить колонки Foto N в AppSheet (Regenerate schema + тип Image).
- Новые строки появляются в приложении через ~1 минуту + синхронизация в приложении.
