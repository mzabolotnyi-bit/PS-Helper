---
tags: [aws-helper, research, printing]
source: Загрузки/aws-extension-0.3.0.zip (sha256 e8b08521…6115, 2026-10-24)
updated: 2026-10-26
---

> **Архив** (заметка по версии/дате, не обновляется). Актуальное по этой теме — в блоке [[AWS Helper/Печать этикеток PS/Печать этикеток PS|Печать этикеток PS]]; оглавление — [[AWS Helper]].
# Разбор «AWS Extension» 0.3.0 — печать Order ID на Zebra

Назад: [[AWS Helper]] · Связано: [[AWS Helper/План работ и открытые решения/История/Идеи и предложения|Идеи и предложения]]

## Что делает

В окне возврата (`#store-retoure`) рядом со ссылкой «Order ID» добавляет зелёную кнопку **Print** и шестерёнку.
Print сразу, **без окна печати**, отправляет этикетку на сетевой принтер Zebra:
- **PS**: штрихкод Code 128 + `Order ID: …`
- **Drop**: штрихкод + Order ID + Supplier + Art (артикулы) из таблицы товаров возврата

Настройки (тип этикетки, IP принтера) хранятся в `chrome.storage.local`; без IP кнопка серая.

## Как устроено

| Часть | Файл | Суть |
|---|---|---|
| Манифест | `manifest.json` | MV3; `storage`; `optional_host_permissions: http://*/*`; content scripts на **все** `aws.autodoc.de/*`; options-страница |
| Кнопка | `features/print-order-id/print-order-id-button.js` | находит `a[href*="/order/view/"]` в заголовке модалки, вставляет кнопки, при клике собирает данные и шлёт в worker |
| Данные страницы | `admin/admin-page.js` | Order ID из `data-order` модалки или ссылки; Supplier — по смещению колонки (+3 от Qty / −3 от Warehouse error), Article — по `.product-image-tip` |
| Наблюдение | `core/page-watcher.js` | `MutationObserver` на весь `body` + input/change, debounce 50 мс |
| Этикетка | `order-id-label.js`, `code128.js` | собственный Code 128 → полоски `^GB`, текст `^A0` + `^FB`, размеры от ширины/длины этикетки; не-ASCII → транслит/`?` |
| Принтер | `background/zebra-printer.js` | `POST http://<IP>/pstprnt` (ZPL), таймаут 8 с; размер этикетки читает из `http://<IP>/config.html` (PRINT WIDTH / LABEL LENGTH), кэш, иначе 576×392 точек |
| Защита ZPL | `background/zpl-safety.js` | шлёт только `^XA…^XZ`, разрешены `XA XZ FO FB FH FD FS GB` и шрифты `A?`; любые `~` и команды настроек блокируются → **настройки принтера не меняются**, PPC-этикетки печатаются как раньше |
| Доступ к IP | `options/options.js` | при сохранении IP — `chrome.permissions.request({origins:["http://<IP>/*"]})`; «Clear IP» отзывает разрешение |
| Меню настроек | `printer-settings-menu.js`, `ui/dropdown-menu.js` | options-страница в `iframe` под шестерёнкой (через `web_accessible_resources`), общение `postMessage` (close/resize) |

Поток: кнопка (content script) → `chrome.runtime.sendMessage('printOrderIdLabel')` → service worker → размер этикетки → ZPL → проверка безопасности → `POST /pstprnt` → статус «Sent to printer» / ошибка.

## Что взять в AWS Helper

1. **Прямая печать на Zebra без диалога** (`/pstprnt` + ZPL) — сейчас AWS Helper печатает HTML-этикетку через окно печати браузера.
2. **Белый список команд ZPL** — гарантия, что этикетка не меняет настройки принтера.
3. **Разрешение только на конкретный IP** (`optional_host_permissions` + `permissions.request`), с отзывом при очистке.
4. **Автоопределение размера этикетки** по `/config.html`.
5. **Типы этикеток PS / Drop** с сохранением выбора.
6. Нативный QR в ZPL (`^BQ`) позволит печатать и текущую ссылку `order/view`, и будущий `PS1|ORD|PPC`.

## Что делать иначе

- Данные брать из уже проверенного состояния AWS Helper (Order ID `^\d{9}$`, PPC, артикул, поставщик), а **не** из колонок по смещению — смещения ломаются при изменении таблицы AWS.
- Не вешать content script на все страницы AWS и не наблюдать весь `body` с атрибутами.
- Штрихкод — нативные `^BC` / `^BQ` вместо сотен `^GB` (короче ZPL); добавить их в белый список.
- Нужны тесты (у 0.3.0 их нет): генерация ZPL, белый список, нормализация IP, ошибки принтера.
- Для AWS Helper это расширение прав: обращения к **не-AWS** адресу (HTTP в локальной сети) → обновить
  `permissions-and-security.md`, `architecture.md`, инварианты (сейчас «все запросы только к aws.autodoc.de»).
- Два расширения на одной странице возврата — проверить, что кнопки не конфликтуют, если оба установлены.

## Открытые вопросы

- [ ] Кто автор 0.3.0 и используют ли его сейчас на складе (PS/Drop)?
- [ ] Модели и IP принтеров Zebra на участках; печатает ли PPC-этикетки тот же принтер.
- [ ] Заменить HTML-печать AWS Helper на Zebra или оставить обе (fallback)?
- [ ] Что печатать в QR: ссылку `order/view` или `PS1|ORD|PPC`.
