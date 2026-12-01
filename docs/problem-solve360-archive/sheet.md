# Вкладка «Parts mobile PS»

Таблица: **Problem Solve** (`1u5_LIxfiPD54prvJNXQ13lb3V929FZ0C0YOJL2nV0PE`), вкладка `Parts mobile PS` (gid `1934154486`).

## Колонки

| Кол. | Заголовок | Кто заполняет | Примечание |
|---|---|---|---|
| A | Date | люди / форма | заголовок `Date` добавлен вручную (без него AppSheet не видел колонку) |
| B | Zgłoszone przez | люди / форма | e-mail сотрудника |
| C | Order ID | люди / форма | дубли подсвечиваются красным (условное форматирование в таблице) |
| D | Article Nr | люди / форма | артикул |
| E | PPC | люди / форма | 18-значный номер; дубли подсвечиваются красным |
| F | Issue | выпадающий список | см. справочник ниже |
| G | Status | выпадающий список | **пишется из приложения** (поле Status в карточке) |
| H | Location | выпадающий список | |
| I | Locations | | |
| J | Await second part | чекбокс | |
| K | Foto | файловые смарт-чипы | Apps Script не может прочитать ссылки из чипов |
| L | Folder zdjęć | ссылка на папку Drive | источник фото для скрипта (в приложении скрыта) |
| M | RAR | ссылка на архив с фото | текст «Pobierz ZIP» со ссылкой (rich-text) или сам URL; в приложении скрыта |
| N | Row ID | **скрипт** | ключ AppSheet, 8 символов из UUID |
| O–X | Foto 1 … Foto 10 | **скрипт** | `https://lh3.googleusercontent.com/d/<fileId>` |
| Y | RAR URL | **скрипт** | адрес архива, извлечённый из RAR |

Колонки Row ID и Foto 1–6 созданы скриптом 22.10.2026; RAR добавлена в таблицу вручную 23.10.2026 (между L и Row ID); Foto 7–10 и RAR URL — скриптом 23.10.2026.
Скрипт находит колонки **по заголовкам**, поэтому вставка колонок в середину ему не мешает.

## Справочник Issue

Значения, встречающиеся в данных: `Mounted part`, `Incomplete`, `Not found order`, `Other`, `Incorrect content`.

## Справочник Status (13 значений, как в выпадающем списке G)

1. Placed on the shelf
2. Disposed of
3. Returned for processing
4. Transfered to migration department
5. Returned to the customer
6. Returned to the supplier
7. Transfered to the QC
8. Transfered to warranty department
9. Transfered to pledge department
10. Transfered to the transportation department
11. Not identified
12. Issue
13. Hold on

> Написание «Transfered» — именно так, с одной `r`. Правила цвета в AppSheet сравнивают текст точно.
> Если в таблице добавят новый статус, его нужно добавить и в Enum колонки Status в AppSheet.

## Другие скрипты в том же проекте (не трогать)

- `Date.gs` — `onEdit`, проставляет дату/время для другой вкладки (`SHEET_NAME = 'Problem Solve'`).
- `UpdateReportStock.gs` — `updateReportCount`, свой триггер по времени (владелец — другой пользователь).
