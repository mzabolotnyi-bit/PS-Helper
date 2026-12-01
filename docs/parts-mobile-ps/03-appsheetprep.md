# Скрипт `AppSheetPrep.gs` (проект таблицы)

Проект Apps Script, привязанный к таблице Problem Solve («Расширения → Apps Script»), ID
`11ISMrI_Wyp4-iKZz8MXpGepdGLPTnvGb8cPH3pmHSMiBXhAwlzEkGhW7`. Копия кода: `src/sheet-bound/AppSheetPrep.gs`
(сверена по SHA-256 с проектом 23.10 перед последней правкой, правка внесена байт-в-байт).

**Это не веб-приложение и не форма**: ссылка `…/exec` относится к PS mobile, см. [02-form-ps-mobile.md](02-form-ps-mobile.md).

## Что делает `preparePhotosForAppSheet()`

1. Находит вкладку `Parts mobile PS` и колонку `Foto`.
2. Создаёт недостающие колонки справа: `Row ID`, `Foto 1` … `Foto 10`, `RAR URL` (если есть `RAR`);
   при нехватке колонок вставляет новые в конец.
3. По каждой строке:
   - ссылки из `Foto` (rich-text); если их нет (смарт-чипы) — все картинки из папки `Folder zdjęć`, по имени;
   - ссылка Drive → `https://lh3.googleusercontent.com/d/<fileId>` (так AppSheet показывает картинку);
   - пустой `Row ID` у непустой строки (A:C) → `Utilities.getUuid().slice(0, 8)`;
   - `RAR URL` ← ссылка, висящая на тексте «Pobierz ZIP» в `RAR`, либо сам URL, если он вписан текстом.
4. Пишет Foto 1–10, Row ID и RAR URL пачкой.

Обёртка `LockService.getScriptLock()` (ожидание ≤ 20 с) — чтобы таймер и onChange не работали одновременно.

## Триггеры (`installPhotoTrigger()`, запускать вручную)

| Триггер | Функция |
|---|---|
| по времени, каждую минуту | `preparePhotosForAppSheet` |
| From spreadsheet — On change | `preparePhotosForAppSheet` |

Чужой триггер `updateReportCount` не трогать. onChange срабатывает на ручные правки; строки, которые пишет форма
через API, подхватывает ежеминутный запуск.

## Права (выданы m.zabolotnyi@autodoc.eu)

Google Sheets, Google Drive (чтение папок `Folder zdjęć`), Script triggers.

## Ограничения

- Заполняет только **пустые** Row ID: при копировании строки ключ дублируется (идея: проверять дубли и выдавать новый).
- Максимум 10 фото (`PS_MAX_PHOTOS`); при увеличении — добавить колонки в AppSheet (Regenerate schema + Image).
- Новая строка видна в AppSheet ≈ через минуту + синхронизация приложения.

## syncProcessedByOrder_ (2026-11-04)

Раз в минуту после preparePhotos_: первая (верхняя) строка заказа — источник Processed. Если её значение отличается
от «Processed sync», оно копируется на остальные строки заказа (по одной ячейке). Затем «Processed sync» = текущие K.
Первый запуск ничего не переносит. Новый PPC (пустая K → «Nie») в заказе, где первая строка «Tak», ставит ей «Nie».
Тесты: `tests/processed-sync.test.js`. Вкладка «Zamówienia» и `syncOrders_` удалены.
