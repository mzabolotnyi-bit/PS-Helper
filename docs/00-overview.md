# Обзор системы Problem Solve

## Поток данных

```
Оператор возвратов ── AWS Helper (Chrome) ── кнопка PS во Viewer ──► этикетка на Zebra ZD421
   QR: ORD:<заказ>|PPC:<ppc>[,<ppc2>…]|ART:<артикул>|KOM:<комментарий>|RSN:<English reason>
                                          │  (по этикетке на PPC; PPC-список = несколько штук одного артикула)
                                          ▼
Работник PS (телефон со сканером) ── форма «Problem Solve – PLR» (Apps Script PS mobile, /exec)
   1. «Skanuj etykiety PS» (первое поле, активно сразу): скан всех этикеток заказа подряд,
      каждая → своя позиция «PPC N» (PPC, артикул, свой «Powód»); заказ/PPC/артикул только из скана
      («✎ Ręcznie» — ручная правка; 9 цифр = заказ, 10–20 цифр = PPC, иначе — артикул)
   2. фото 1–10 (камера/галерея) → сразу в Drive, папка PS-DRAFT-<uuid> на общем диске
      (уменьшение до 2048 px, 3 параллельно, до 4 автоповторов)
   3. «Sprawdzone przez PS, ZAPISAĆ» → журнал _PS_JOURNAL (QUEUED) → «Zgłoszenie przyjęte»
      («🗑 Wyczyść» — очистка формы и черновика, двойное нажатие)
                                          │ сразу / recoverPendingRecords() раз в минуту
                                          ▼
   папка → <заказ>, фото → <заказ или PPC>-PS<n>.jpg, ZIP (<40 МБ частями), receipt в _PS_RECOVERY
   N строк подряд одним batchUpdate — строка на PPC:
   A дата · B автор · C заказ (ссылка AWS) · D артикул · E PPC · F причина этого PPC · J комментарий ·
   L папка · M «Pobierz ZIP» · Z «Zgłoszenie» (общий id заявки)
                                          │
                                          ▼
AppSheetPrep.gs (каждую минуту + onChange): N Row ID · O–X Foto 1–10 · Y RAR URL · K «Nie» новым строкам ·
   перенос Processed с верхней строки заказа на остальные (AA «Processed sync»)
                                          │
                                          ▼
AppSheet «Problem Solve» (операторы PS)
   «Komentarze» — по заказу (верхняя строка), не обработанные, с комментарием; QuickEdit «Przeprocesowano»
   «ALL» — все PPC; обработанные артикулы зелёные
   карточка заказа: «Artykuł i PPC» (артикул · PPC · причина по строке на PPC), Issue/Przeprocesowano,
   фото, ZIP, «Pozycje zamówienia»
                                          │  открытый кейс читает
                                          ▼
PS Helper (Chrome, окно на втором мониторе): страница заказа AWS + колонка
   «PS Comments»: проблемные артикулы из «Artykuł i PPC», фото товара, Store Return (RMA, причина, статус),
   история PPC, готовый комментарий EN/RU по Issue (23 шаблона), вкладки предыдущих заказов
   «PS Send to client»: комментарии AWS с тегом #ret-return-to-customer, фото из комментариев,
   «List to be send» с локализациями и печатью листа сборки
   «PS Dispose»: то же для тега #ret-utilization (Sprawdzony: Nie), список «List to utilize»
```

## Идентификаторы и ссылки

| Что | Значение |
|---|---|
| Таблица «Problem Solve» | `1u5_LIxfiPD54prvJNXQ13lb3V929FZ0C0YOJL2nV0PE`, вкладка «Parts mobile PS» gid `1934154486` (владелец m.moskal@autodoc.eu) |
| Проект Apps Script таблицы (AppSheetPrep) | `11ISMrI_Wyp4-iKZz8MXpGepdGLPTnvGb8cPH3pmHSMiBXhAwlzEkGhW7` |
| Проект Apps Script формы **PS mobile** | `12mbz1qg_MnWrLdLKXj9_lnyzoHQidDimAAy4DpqSg1o-XakxCt38vZqd` |
| Развёртывание формы (web app, домен autodoc.eu, от имени развернувшего) | `AKfycbzgGEUcQ-f-PUxlMR7Cmp96rsPBgqNn17Z2uVNweS99_rwVJ2xpHyxvF2JrzLGg60HI` → `https://script.google.com/a/macros/autodoc.eu/s/<id>/exec` |
| Общий диск заявок | `0AEJgweDwMplfUk9PVA` |
| AppSheet | appId `79ef8b18-f414-4491-820e-164da652038b`, appName `ProblemSolve-913766976` |
| AWS | `https://aws.autodoc.de/order/view/<OrderID>` |

## Текущее состояние (2026-12-03)

| Часть | Версия |
|---|---|
| Форма PS mobile | релиз `2026.11.05.2`, версия развёртывания **23** (2026-11-06) |
| AppSheetPrep.gs | с `syncProcessedByOrder_` (2026-11-04) |
| AppSheet | вкладки Komentarze + ALL, Issue — выпадающий список, «Artykuł i PPC» (2026-11-06) |
| PS Helper | **0.18.0** (2026-12-03) |
| Этикетка AWS Helper | печатает `…|KOM:…|RSN:…`; `PPC:a,b` — по желанию |

## Как обновлять

- **Форма**: правка в редакторе Apps Script → Ctrl+S → если сменился `PS.release` — `setup()` → Deploy →
  Manage deployments → Edit → New version → Deploy. Копию держать в `src/ps-mobile/`, тесты `npm test`.
- **AppSheetPrep**: правка в проекте таблицы → Ctrl+S → `preparePhotosForAppSheet` вручную для проверки.
- **AppSheet**: изменения в редакторе → SAVE; новые колонки листа → Data → Regenerate schema.
- **PS Helper**: правка → поднять `version` → запись в «История версий» → `npm run check` → Reload в
  `chrome://extensions`, перезагрузить AppSheet и окно PS Helper.

Подробно — [parts-mobile-ps/06-operations.md](parts-mobile-ps/06-operations.md).

## История проекта коротко

| Дата | Событие |
|---|---|
| 20–23.10 | форма PS mobile: фото сразу в Drive, журнал и восстановление, ZIP и «Pobierz ZIP» |
| 22–23.10 | AppSheet «Problem Solve», AppSheetPrep (Row ID, Foto, RAR URL), Order history |
| 29–31.10 | QR этикетки PS в форме, поле артикула, «Brak PPC», комментарий KOM → J |
| 04.11 | несколько PPC в заявке; Przeprocesowano (K), вкладка Komentarze по заказам |
| 05.11 | 9 причин с RSN из QR, ускорение загрузки фото, ALL и зелёная подсветка, Issue-список |
| 06.11 | поле скана нескольких этикеток, причина на каждый PPC, очистка формы, компактный вид, «Artykuł i PPC» |
| 06–09.11 | PS Helper 0.8–0.17: несколько артикулов в кейсе, «PS Send to client», List to be send |
| 03.12 | PS Helper 0.18: вкладка «PS Dispose» (#ret-utilization) |

Полные журналы: [parts-mobile-ps/changelog.md](parts-mobile-ps/changelog.md),
[PS-Helper-Extension/README.md → История версий](../PS-Helper-Extension/README.md#история-версий).

## Открытые задачи

См. [parts-mobile-ps/08-open-issues.md](parts-mobile-ps/08-open-issues.md): AWS Helper — RSN/KOM/`PPC:a,b` на этикетке,
проверка на телефоне со сканером, удаление вкладки «Zamówienia» (решение владельца), листание фото в AppSheet,
чистка `_PS_JOURNAL`, защита от одинаковых Row ID.
