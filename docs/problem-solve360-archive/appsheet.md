# Приложение AppSheet «Problem Solve»

- appId: `79ef8b18-f414-4491-820e-164da652038b`
- appName: `ProblemSolve-913766976`
- Владелец: m.zabolotnyi@autodoc.eu
- Открыть: https://www.appsheet.com/start/79ef8b18-f414-4491-820e-164da652038b?platform=desktop#appName=ProblemSolve-913766976
- Создано через «Расширения → AppSheet → Создать приложение» из таблицы Problem Solve.

## Данные

Одна таблица: **Parts mobile PS** (Updates ✔, Adds ✔, **Deletes ✘** — удалять записи из приложения нельзя).
Таблица `Shelf Inspection`, которую AppSheet подключил автоматически, удалена из приложения (данные в Sheets не тронуты).

### Колонки

| Колонка | Тип | Key | Label | Show | Search | Прочее |
|---|---|---|---|---|---|---|
| _RowNumber | Number | | | ✘ | | системная |
| Date | Date | | | ✔ | ✔ | Initial value `TODAY()` (по умолчанию AppSheet) |
| Zgłoszone przez | Email | | | ✔ | ✔ | PII; действие «Compose Email» скрыто |
| Order ID | **Text** | | **✔** | ✔ | ✔ | был Number — переведён в Text |
| Article Nr | Text | | | ✔ | ✔ | |
| PPC | **Text** | | | ✔ | ✔ | был Number — 18 цифр терялись бы |
| Issue | Text | | | ✔ | ✔ | цвета — через Format rules |
| Status | **Enum** | | | ✔ | ✔ | 13 значений (см. sheet.md), Input mode **Dropdown**, без «Allow other values» |
| Location / Locations | Text | | | ✔ | ✔ | |
| Await second part | Yes/No | | | ✔ | | Require снят |
| Foto | Text | | | **✘** | | смарт-чипы, скрыта |
| Folder zdjęć | Url | | | **✘** | | скрыта 23.10 (заменена на RAR URL) |
| RAR | Text | | | **✘** | | «Pobierz ZIP» — ссылка недоступна AppSheet, скрыта |
| Row ID | Text | **✔** | | ✔ | | Initial value `UNIQUEID()` |
| Foto 1 … Foto 10 | **Image** | | | ✔ | | Require снят |
| RAR URL | Url | | | ✔ | | ссылка на скачивание архива; действие «Open Url (RAR URL)» |
| Order history | List of Ref → Parts mobile PS | | | Show_If | | **виртуальная**, см. ниже |

### Виртуальная колонка `Order history`

App formula:

```
FILTER("Parts mobile PS",
  AND(
    [Row ID] <> [_THISROW].[Row ID],
    OR(
      AND(ISNOTBLANK([_THISROW].[Order ID]), [Order ID] = [_THISROW].[Order ID]),
      AND(ISNOTBLANK([_THISROW].[PPC]),      [PPC]      = [_THISROW].[PPC])
    )
  )
)
```

Show_If: `COUNT([Order history]) > 0` — блок в карточке появляется только при совпадении по Order ID или PPC.

> Если две строки имеют **одинаковый Row ID** (строку скопировали вместе с ключом), AppSheet считает их одной записью и история не находит «другую». См. changelog.

## Экраны (Views)

| Экран | Тип | Данные | Настройки |
|---|---|---|---|
| **Problem Solve** (primary, first) | table | Parts mobile PS | сортировка Date ↓; без группировки; колонки (Manual): Order ID, PPC, Article Nr, Zgłoszone przez, Date, Issue, Status |
| Parts mobile PS_Detail (system) | detail | | Quick edit columns: **Status** (выбор статуса прямо в карточке) |
| Parts mobile PS_Form (system) | form | | по умолчанию |

Starting view (Settings → Views → General): **Problem Solve**.

## Format rules (цвет текста)

| Правило | Условие | Колонка | Цвет |
|---|---|---|---|
| Issue - Mounted part | `[Issue] = "Mounted part"` | Issue | red |
| Issue - Incomplete | `[Issue] = "Incomplete"` | Issue | green |
| Issue - Not found order | `[Issue] = "Not found order"` | Issue | blue |
| Issue - Other | `[Issue] = "Other"` | Issue | orange |
| Status - Transfered | `[Status] = "Transfered to the transportation department"` | Status | cyan |
| Status - Disposed of | `[Status] = "Disposed of"` | Status | red |
| Status - Returned for processing | `[Status] = "Returned for processing"` | Status | yellow |

`Incorrect content` — без цвета (по решению 23.10.2026).

## Actions

- `Compose Email (Zgłoszone przez)` — Position **Hide** (убран значок конверта).
- Остальные системные (Add, Edit, Open Url (Folder zdjęć)) — по умолчанию.

## Theme & Brand

- Theme: **dark**, Primary color: orange.
- App logo: `Problem Solve app icon.png` с Google Drive (белый знак Autodoc на оранжевом `#F26522`, 208×208) — см. `assets/app_icon_208.png`.
  AppSheet загружает логотип только с Google Drive (через «Upload from → Google Drive Files»).

## Изменение структуры таблицы

Новые колонки в Sheets AppSheet видит только после **Data → Parts mobile PS → Regenerate schema** (действие нельзя отменить). 23.10.2026 при регенерации настройки существующих колонок сохранились; новые колонки пришли с типами по умолчанию (Foto 7 = Url, Foto 8–10 = Text) — выставлены вручную.

## Синхронизация

AppSheet читает таблицу при открытии приложения и по кнопке ⟳. Новые строки видны только после того, как скрипт поставит им Row ID (см. apps-script.md).
