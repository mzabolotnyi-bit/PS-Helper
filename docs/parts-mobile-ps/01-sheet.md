# Вкладка «Parts mobile PS»

Таблица **Problem Solve** (`1u5_LIxfiPD54prvJNXQ13lb3V929FZ0C0YOJL2nV0PE`), вкладка `Parts mobile PS` (gid `1934154486`).
Владелец таблицы — m.moskal@autodoc.eu. В той же таблице: скрытые служебные листы формы `_PS_JOURNAL`, `_PS_SYSTEM`.

## Колонки

| Кол. | Заголовок | Кто пишет | Примечание |
|---|---|---|---|
| A | Date | форма | дата (Europe/Warsaw) |
| B | Zgłoszone przez | форма | e-mail автора, определяется **на сервере** по Google-аккаунту |
| C | Order ID | форма | номер заказа со ссылкой на `aws.autodoc.de/order/view/…`; дубли подсвечиваются (условное форматирование) |
| D | Article Nr | люди / форма | форма пишет, только если артикул указан (с релиза `2026.10.29.1`) |
| E | PPC | форма | 18–20 знаков или 10–20 цифр; пусто при «Brak PPC»; дубли подсвечиваются |
| F | Issue | форма | причина, выпадающий список из 11 значений формы (см. ниже) |
| G | Status | люди / AppSheet | 13 статусов, выбор в карточке AppSheet |
| H | Location | люди | |
| I | Locations | люди | |
| J | Comment | форма / люди | комментарий работника (поле «Komentarz» или `KOM` из QR); в AppSheet — LongText «Komentarz» |
| K | Processed | AppSheet / AppSheetPrep | `Tak` / `Nie` (выпадающий список). AppSheetPrep ставит `Nie` новым строкам; оператор ставит `Tak` в AppSheet → строка уходит из вкладки «Komentarze». В AppSheet — «Przeprocesowano». Форма K не пишет |
| L | Folder zdjęć | форма | ссылка на папку заявки на общем диске |
| M | RAR | форма | «Pobierz ZIP» (ссылка на `…/exec?zip=<id>&sig=…`), при нескольких частях — «Pobierz ZIP 1/2» и т. д. |
| N | Row ID | AppSheetPrep | ключ AppSheet (8 символов UUID) |
| O–X | Foto 1 … Foto 10 | AppSheetPrep | `https://lh3.googleusercontent.com/d/<fileId>` |
| Y | RAR URL | AppSheetPrep | адрес из ссылки «Pobierz ZIP» в M |
| Z | Zgłoszenie | форма | с `2026.11.04.1`: первые 8 символов id заявки — общий у всех строк (PPC) одной заявки; форма ищет колонку по заголовку, `setup()` добавляет заголовок, если его нет |

> Форма ставит в M заголовок «ZIP do pobrania», **только если ячейка пустая**; сейчас там «RAR» — его не трогать.

## Причины

**Форма (колонка F, валидация списка)** — с 2026-11-05 девять значений (`PS_REASONS` в `Code.gs`), в форме с польской подписью:
Mounted part (Montowane), Not our good (Nie nasz towar), Incomplete (Niekomplet), Incorrect content (Błędna Zawartość),
Attempted fraud (Próba oszustwa), Retoure issue (RMA obrobione), Mixed parcels (Pomieszane przesyłki),
Expired return (Zwrot po terminie 19+), Other (Inne). Старые строки с Issue / Not found order / Damaged остаются как есть.

**QR AWS Helper** — другие 6 (+ `order_not_found`). **Решение 2026-10-29:** в форме остаются 11 причин формы,
причину выбирает работник; причина из QR не используется (см. [05-qr-ps1.md](05-qr-ps1.md)).

## Статусы (колонка G)

Placed on the shelf · Disposed of · Returned for processing · Transfered to migration department · Returned to the customer ·
Returned to the supplier · Transfered to the QC · Transfered to warranty department · Transfered to pledge department ·
Transfered to the transportation department · Not identified · Issue · Hold on.
(Точное написание, включая «Transfered».)

## Правила

- **Колонки A–M не вставлять и не переставлять**: форма пишет по номерам колонок (`PS.zipColumn = 13`, D=4, J=10, L=12).
- Колонки N–Y находятся скриптом по заголовкам — можно двигать, но не переименовывать.
- Новая строка формы занимает первую строку, где пусты A, B, C, E, F, K, L и нет резерва другой заявки.
- Копирование строки копирует и Row ID → AppSheet склеит записи; после копирования Row ID очистить.

## Другие скрипты в проекте таблицы (не трогать)

- `Date.gs` — `onEdit`, дата/время для вкладки «Problem Solve».
- `UpdateReportStock.gs` — `updateReportCount`, свой триггер (владелец — другой пользователь).

| AA | Processed sync | AppSheetPrep | служебная: значение Processed на прошлом запуске; по ней видно, что первую строку заказа поменяли |

> «Первая строка заказа» — верхняя строка с этим Order ID. Processed меняют на ней (в AppSheet — вкладка Komentarze),
> остальные строки заказа скрипт выравнивает в течение минуты. Лист «Zamówienia» больше не используется.
