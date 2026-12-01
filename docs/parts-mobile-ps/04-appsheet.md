# AppSheet «Problem Solve»

- appId `79ef8b18-f414-4491-820e-164da652038b`, appName `ProblemSolve-913766976`, владелец m.zabolotnyi@autodoc.eu.
- Данные: одна таблица **Parts mobile PS** — Updates ✔, Adds ✔, **Deletes ✘**.

## Колонки

| Колонка | Тип | Ключ / подпись | Show | Search | Прочее |
|---|---|---|---|---|---|
| Date | Date | | ✔ | ✔ | |
| Zgłoszone przez | Email | | ✔ | ✔ | действие «Compose Email» скрыто |
| Order ID | Text | **Label** | ✔ | ✔ | |
| Article Nr | Text | | ✔ | ✔ | |
| PPC | Text | | ✔ | ✔ | |
| Issue | Text | | ✔ | ✔ | цвета — Format rules |
| Status | **Enum** (13, Dropdown) | | ✔ | ✔ | Quick edit в карточке → пишется в G |
| Location, Locations | Text | | ✔ | ✔ | |
| Await second part | Yes/No | | ✔ | | |
| Foto | Text | | ✘ | | |
| Folder zdjęć | Url | | ✘ | | заменена на RAR URL |
| RAR | Text | | ✘ | | |
| Row ID | Text | **Key** | ✔ | | Initial value `UNIQUEID()` |
| Foto 1 … 10 | Image | | ✔ | | |
| RAR URL | Url | | ✔ | | «Open Url (RAR URL)» — скачивание ZIP |
| Order history | List of Ref (virtual) | | Show_If | | см. ниже |

**Order history** — App formula:
```
FILTER("Parts mobile PS", AND([Row ID] <> [_THISROW].[Row ID],
  OR(AND(ISNOTBLANK([_THISROW].[Order ID]), [Order ID] = [_THISROW].[Order ID]),
     AND(ISNOTBLANK([_THISROW].[PPC]), [PPC] = [_THISROW].[PPC]))))
```
Show_If: `COUNT([Order history]) > 0`.

## Экраны

| Экран | Тип | Настройки |
|---|---|---|
| **Problem Solve** (первый, стартовый) | table | Date ↓; колонки Order ID, PPC, Article Nr, Zgłoszone przez, Date, Issue, Status |
| Parts mobile PS_Detail | detail | Quick edit: **Status** |
| Parts mobile PS_Form | form | по умолчанию |

## Правила цвета (текст)

Issue: Mounted part — red, Incomplete — green, Not found order — blue, Other — orange.
Status: Transfered to the transportation department — cyan, Disposed of — red, Returned for processing — yellow.
`Incorrect content` — без цвета (решение 23.10).

## Оформление

Тёмная тема, оранжевый; иконка `Problem Solve app icon.png` на Drive (белый знак Autodoc на `#F26522`) =
`assets/app_icon_208.png`. Логотип AppSheet берёт только с Google Drive.

## Изменение структуры

Новые колонки AppSheet видит только после **Data → Regenerate schema** (не отменяется); настройки старых колонок
сохраняются, новые приходят с типами по умолчанию — выставить вручную, проверить «Search?» и «Require?».

## Вкладка «Komentarze» и «Przeprocesowano» (2026-11-04)

- Таблица переделана в листе: J = `Comment`, K = `Processed` → **Regenerate schema** выполнен.
- Колонка **Processed**: Enum `Tak`/`Nie`, Dropdown, Initial value `"Nie"`, Display name `"Przeprocesowano"`.
- Колонка **Comment**: LongText, Display name `"Komentarz"`.
- Slice **Komentarze** (таблица Parts mobile PS), фильтр:
  `AND([Processed] <> "Tak", ISNOTBLANK([Comment]), NOT(IN(UPPER([Comment]), LIST("TRUE", "FALSE"))))`
- View **Komentarze** (primary navigation, table): Date, Order ID, Article Nr, PPC, Issue, Status, Comment, Processed, Edit.
- **Komentarze_Detail** и **Parts mobile PS_Detail**: Quick edit — Processed (выпадающий Tak/Nie прямо в карточке; в основной карточке ещё Status).
- У Comment и Processed очищено Description (AppSheet подставлял туда заметки из ячеек заголовков).
- Основной список «Problem Solve» показывает все строки (обработанные тоже).

## Позиции одного заказа (2026-11-04)

- Views **Problem Solve** и **Komentarze**: Group by **Order ID**, Descending (новые заказы сверху, счётчик позиций в заголовке группы).
- Виртуальная колонка **Order history** → Display name `"Pozycje zamówienia"` (формула прежняя: строки с тем же Order ID или PPC).
- После публикации формы `2026.11.04.1` в таблице появится колонка **Zgłoszenie** (Z) → сделать **Regenerate schema**,
  при желании показать её в карточке.

## Заказы вместо списка PPC (2026-11-04)

- Вкладка таблицы **Zamówienia** (Order ID | Status | Processed): по строке на заказ. Новые заказы дописывает
  `AppSheetPrep` (`syncOrders_`, каждую минуту), строки не переставляются. Начальные Status/Processed — из позиций,
  если у всех одинаковые. Создана `setupOrdersSheet()` (35 заказов).
- Таблица AppSheet **Zamówienia**: только Updates. Status — Valid If = список 13 статусов; Processed — Enum Tak/Nie,
  Dropdown, Display «Przeprocesowano».
- Виртуальные колонки: Pozycje (FILTER по Order ID), Ile PPC, Data (MAX), Issue, Artykuły, PPC (для поиска),
  Komentarz, Przetworzone («x / n»), Zgłoszone przez, Foto, ZIP, Do obróbki (есть PPC с комментарием и не Tak).
- Действия: **Ustaw z zamówienia** (Parts mobile PS, скрыто) — Status/Processed = значение заказа, если оно не пустое;
  **Zastosuj do pozycji** (Zamówienia, скрыто) — выполняет первое для [Pozycje].
- **Zamówienia_Form**: только Status и Przeprocesowano; Event action «Form Saved» → Zastosuj do pozycji.
  Т. е. оператор открывает заказ → карандаш → выбирает → Save → значения уходят во все PPC заказа.
- Экраны: **Zamówienia** (first, table, сортировка по Data ↓); **Komentarze** → slice «Komentarze zamówień» ([Do obróbki]),
  без группировки; старый **Problem Solve** (список PPC) — position last, ничего не удалено. Старый slice «Komentarze» остался.
- Бот AppSheet (автоперенос при любом изменении) не создан — вместо него Form Saved.

## Одна вкладка «Komentarze» по заказам (2026-11-04, заменяет «Zamówienia»)

- Удалены из приложения: экраны Zamówienia и Problem Solve, действия «Zastosuj do pozycji» / «Ustaw z zamówienia»,
  slice «Komentarze zamówień», таблица Zamówienia (лист «Zamówienia» в Google Sheets остался — можно удалить вручную).
- Виртуальные колонки Parts mobile PS: **Pierwszy w zamówieniu** (`[_RowNumber] = MIN(...)` — верхняя строка заказа),
  Ile PPC, Przetworzone («x / n»), Komentarz zamówienia, Artykuły zamówienia, PPC zamówienia.
- Slice **Komentarze**: `AND([Pierwszy w zamówieniu], [Processed] <> "Tak", ISNOTBLANK([Komentarz zamówienia]))`.
- View **Komentarze** (first, table, Date ↓, **Enable QuickEdit** — Przeprocesowano меняется прямо в списке):
  Date, Order ID, Ile PPC, Artykuły zamówienia, Issue, Komentarz zamówienia, Processed, Przetworzone, Status, PPC zamówienia.
  QuickEdit делает редактируемыми и другие реальные колонки строки (Date, Order ID, Issue, Status) — осторожно.
- **Komentarze_Detail**: Quick edit — Processed; поля: Order ID, Date, Zgłoszone przez, Issue, Komentarz zamówienia,
  Processed, Przetworzone, Status, Artykuły/PPC zamówienia, Foto 1–10, RAR URL, Pozycje zamówienia.
- Перенос на все PPC заказа делает **AppSheetPrep** (`syncProcessedByOrder_`, раз в минуту): если Processed первой строки
  заказа изменился (сравнение с колонкой «Processed sync»), значение копируется на остальные строки. Новый PPC в заказе
  с «Tak» возвращает первую строку в «Nie» (заказ снова в Komentarze).
- Regenerate schema сделан: появились «Zgłoszenie» и «Processed sync» (обе скрыты, Show off).

## Вкладка «ALL» и зелёная подсветка (2026-11-05)

- View **ALL** (next, table, Parts mobile PS — все строки, по строке на PPC): Date ↓, Order ID, PPC, Article Nr, Issue,
  Comment, Status, Processed.
- Format rule **Przeprocesowano - Tak**: `[Processed] = "Tak"` → Article Nr и PPC зелёным текстом (во всех экранах).
- Processed: **Editable_If = [Pierwszy w zamówieniu]** — Przeprocesowano меняется только на верхней строке заказа
  (на остальных его всё равно выравнивает AppSheetPrep).

## Issue — выпадающий список (2026-11-05)

- Колонка **Issue**: Enum, Dropdown, 9 значений как в форме (Mounted part, Not our good, Incomplete, Incorrect content,
  Attempted fraud, Retoure issue, Mixed parcels, Expired return, Other); **Allow other values** — старые строки
  (Issue, Not found order, Damaged / Not mounted) показываются как есть.
- Quick edit: **Komentarze_Detail** — Processed, Issue; **Parts mobile PS_Detail** — Status, Processed, Issue.
  Изменение пишется в колонку F этой строки (в карточке заказа — верхняя строка; другие PPC — через «Pozycje zamówienia»).

## Несколько артикулов и PPC в заказе (2026-11-06)

- Виртуальная **Pozycja** (Text, Show off): `CONCATENATE(IF(ISBLANK([Article Nr]), "—", [Article Nr]), " · PPC ", IF(ISBLANK([PPC]), "brak", [PPC]), " · ", [Issue])`.
- Виртуальная **Artykuł i PPC** (LongText): все позиции заказа, по строке на PPC —
  `SUBSTITUTE(TEXT(SELECT(Parts mobile PS[Pozycja], [Order ID] = [_THISROW].[Order ID], FALSE)), " , ", "<перенос строки>")`
  (UNICHAR в AppSheet нет — перенос строки прямо в кавычках).
- **Artykuły zamówienia** / **PPC zamówienia**: пустые значения не берутся (`ISNOTBLANK`) — без «09.D174.33 ,».
- View **Komentarze**: PPC zamówienia сразу после Artykuły zamówienia.
- **Komentarze_Detail**: Column order → Manual; «Artykuł i PPC» сразу после «Zgłoszone przez»; одиночные
  Article Nr и PPC (только верхняя строка заказа) убраны из этой карточки (данные не тронуты).
- Issue в карточке заказа (Quick edit) меняет только верхнюю строку; причины других PPC видны в «Artykuł i PPC»,
  править — через «Pozycje zamówienia».
