# Parts mobile PS

Всё, что обслуживает вкладку **«Parts mobile PS»** таблицы **Problem Solve**: мобильная форма заявки
(«Problem Solve – PLR», проект Apps Script **PS mobile**), скрипт подготовки данных для AppSheet
(`AppSheetPrep.gs`) и само AppSheet-приложение **Problem Solve**.

Состояние на **2026-10-29**. Собрано из: этой рабочей сессии (AppSheet, AppSheetPrep), сессии
«Функционал скрипта Google» (форма PS mobile, 20–23.10), проекта Problem Solve360 и спецификации QR `PS1`
из AWS Helper.

## Ссылки

| Что | Где |
|---|---|
| Форма и скачивание ZIP (веб-приложение PS mobile) | https://script.google.com/a/macros/autodoc.eu/s/AKfycbzgGEUcQ-f-PUxlMR7Cmp96rsPBgqNn17Z2uVNweS99_rwVJ2xpHyxvF2JrzLGg60HI/exec |
| Проект Apps Script **PS mobile** | https://script.google.com/d/12mbz1qg_MnWrLdLKXj9_lnyzoHQidDimAAy4DpqSg1o-XakxCt38vZqd/edit |
| Google-таблица **Problem Solve**, вкладка «Parts mobile PS» | https://docs.google.com/spreadsheets/d/1u5_LIxfiPD54prvJNXQ13lb3V929FZ0C0YOJL2nV0PE/edit#gid=1934154486 |
| Проект Apps Script таблицы (`AppSheetPrep.gs`) | https://script.google.com/home/projects/11ISMrI_Wyp4-iKZz8MXpGepdGLPTnvGb8cPH3pmHSMiBXhAwlzEkGhW7/edit |
| AppSheet «Problem Solve» | https://www.appsheet.com/start/79ef8b18-f414-4491-820e-164da652038b?platform=desktop#appName=ProblemSolve-913766976 |
| Общий диск с папками заявок | Shared Drive `0AEJgweDwMplfUk9PVA` |

## Как всё связано

```
Оператор возвратов (AWS Helper) ─► этикетка Problem Solve с QR ORD:…|PPC:…|ART:…  (на Zebra ZD421;
                                   сейчас ещё печатает PS1|…|RSN — нужно перевести)
                                                │  (разбор QR — в src/ релиз 2026.10.31.1, ещё не развёрнут)
Работник PS (телефон) ─► Форма «Problem Solve – PLR» (PS mobile, …/exec)
   1. фото 1–10 → прямо в Drive, папка PS-DRAFT-<uuid> на общем диске
   2. заказ, PPC (или «Brak PPC»), артикул, причина (11 вариантов) — вручную или сканом QR
   3. запись → журнал _PS_JOURNAL (QUEUED) → «Zgłoszenie przyjęte»
                                                │  recoverPendingRecords() раз в минуту / сразу
                                                ▼
   папка → <номер заказа>, фото → <PPC>-PS1.jpg…, <заказ>.zip, receipt в _PS_RECOVERY
   строка в «Parts mobile PS»: A дата, B автор, C заказ (ссылка AWS), E PPC, F причина,
                               J комментарий, D артикул, L папка, M «Pobierz ZIP» (→ …/exec?zip=…)
                                                │
                                                ▼
AppSheetPrep.gs (каждую минуту + onChange): N Row ID, O–X Foto 1–10, Y RAR URL (адрес из «Pobierz ZIP»)
                                                │
                                                ▼
AppSheet «Problem Solve»: список, карточка с фото и ссылкой на ZIP, Status → колонка G
```

## Структура папки

| Путь | Что |
|---|---|
| `src/ps-mobile/` | исходники формы PS mobile (релиз `2026.10.31.1`, не развёрнут; рабочий — `2026.10.23.2`): `Code.gs`, `Safety.gs`, `Index.html`, `Download.html`, `appsscript.json` |
| `tests/qr-parser.test.js` | тесты разбора QR: `node --test tests/qr-parser.test.js` |
| `src/sheet-bound/AppSheetPrep.gs` | скрипт проекта таблицы для AppSheet |
| `assets/` | иконка AppSheet и логотип |
| [docs/01-sheet.md](01-sheet.md) | вкладка: колонки A–Y, кто что пишет, правила |
| [docs/02-form-ps-mobile.md](02-form-ps-mobile.md) | форма: шаги, сервер, журнал, ZIP, функции администратора |
| [docs/03-appsheetprep.md](03-appsheetprep.md) | скрипт AppSheetPrep: что делает, триггеры, права |
| [docs/04-appsheet.md](04-appsheet.md) | приложение AppSheet: колонки, экраны, правила цвета |
| [docs/05-qr-ps1.md](05-qr-ps1.md) | QR `PS1` от AWS Helper и что нужно форме, чтобы его принимать |
| [docs/06-operations.md](06-operations.md) | как обновлять и проверять каждую часть, типовые проблемы |
| [docs/07-related-projects.md](07-related-projects.md) | AWS Helper, PS Helper, Problem Solve360 |
| [docs/08-open-issues.md](08-open-issues.md) | известные расхождения и открытые задачи |
| [docs/changelog.md](changelog.md) | история изменений |

## Главные правила

1. **Не вставлять колонки в A–M** вкладки «Parts mobile PS»: форма пишет в фиксированные номера колонок
   (C=3, D=4, E=5, F=6, J=10, L=12, M=13; K больше не пишется, но колонку не удалять). Новые колонки — только справа от Y.
2. **Не переименовывать заголовки** `Foto`, `Folder zdjęć`, `RAR`, `Row ID`, `Foto 1…10`, `RAR URL`:
   AppSheetPrep ищет колонки по заголовкам.
3. После любой правки кода формы: сохранить → `setup()` (если сказано) → **новая версия развёртывания**.
   Форма работает на опубликованной версии, а не на сохранённом коде.
4. Код в `src/` — копия; источник правды — проекты Apps Script. После правки в редакторе обновлять копию здесь.
