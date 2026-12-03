# PS Helper — инструменты отдела Problem Solve (AUTODOC)

Все материалы проекта Problem Solve в одном месте: код, документация, история решений.
Состояние на **2026-12-01** (собрано из рабочих папок `Parts mobile PS`, `PS Extension Claude`, `Problem Solve360`,
спецификации этикетки из AWS Helper и заметок Obsidian).

> Репозиторий приватный: в документации есть ID таблиц, проектов Apps Script, общего диска и адреса сотрудников.

## Из чего состоит система

| Часть | Что делает | Где код | Документация |
|---|---|---|---|
| **Этикетка PS** (AWS Helper, Zebra ZD421) | оператор возвратов печатает этикетку с QR `ORD:…\|PPC:…\|ART:…\|KOM:…\|RSN:…` | репозиторий `aws-helper-extension` (не здесь) | [docs/aws-helper-ps-label/](docs/aws-helper-ps-label/), [05-qr-ps1.md](docs/parts-mobile-ps/05-qr-ps1.md) |
| **Форма «Problem Solve – PLR»** (Apps Script *PS mobile*) | работник PS сканирует этикетки, фотографирует, сохраняет заявку → строки в таблице, фото и ZIP на общем диске | [src/ps-mobile/](src/ps-mobile/) | [02-form-ps-mobile.md](docs/parts-mobile-ps/02-form-ps-mobile.md) |
| **Google-таблица «Problem Solve»**, вкладка «Parts mobile PS» | реестр: строка = 1 PPC (артикул, причина, комментарий, фото, ZIP, статус) | — | [01-sheet.md](docs/parts-mobile-ps/01-sheet.md) |
| **AppSheetPrep.gs** (скрипт таблицы) | Row ID, Foto 1–10, RAR URL, перенос «Przeprocesowano» на все PPC заказа | [src/sheet-bound/AppSheetPrep.gs](src/sheet-bound/AppSheetPrep.gs) | [03-appsheetprep.md](docs/parts-mobile-ps/03-appsheetprep.md) |
| **AppSheet «Problem Solve»** | операторы PS: вкладки «Komentarze» (заказы к обработке) и «ALL», карточка заказа с фото и «Artykuł i PPC» | конфигурация в редакторе AppSheet | [04-appsheet.md](docs/parts-mobile-ps/04-appsheet.md) |
| **PS Helper** (Chrome-расширение MV3, v0.18.0) | окно с заказом AWS для кейса из AppSheet: проблемные артикулы, фото, история PPC, готовые комментарии EN/RU; вкладки «PS Send to client» и «PS Dispose» | [PS-Helper-Extension/](PS-Helper-Extension/) | [PS-Helper-Extension/README.md](PS-Helper-Extension/README.md) |

Полная схема потоков данных, идентификаторы и текущее состояние — **[docs/00-overview.md](docs/00-overview.md)**.

## Структура репозитория

| Путь | Что |
|---|---|
| [docs/00-overview.md](docs/00-overview.md) | обзор всей системы: поток данных, ссылки, версии, правила |
| [docs/parts-mobile-ps/](docs/parts-mobile-ps/) | основная документация: таблица, форма, AppSheetPrep, AppSheet, QR, эксплуатация, открытые задачи, changelog |
| [docs/ps-helper-extension/working-rules.md](docs/ps-helper-extension/working-rules.md) | правила разработки расширения (изоляция от AWS Helper, безопасность запросов к AWS, версии) |
| [docs/parts-mobile-ps/working-rules.md](docs/parts-mobile-ps/working-rules.md) | правила работы с формой/таблицей/AppSheet |
| [docs/aws-helper-ps-label/](docs/aws-helper-ps-label/) | формат QR этикетки PS (спецификация AWS Helper) и история планов печати этикеток |
| [docs/problem-solve360-archive/](docs/problem-solve360-archive/) | ранняя документация (22–23.10.2026): таблица, AppSheet, Apps Script, ссылки AWS; первая версия AppSheetPrep |
| [docs/obsidian/](docs/obsidian/) | заметка «Problem Solve 360» из Obsidian |
| [src/ps-mobile/](src/ps-mobile/) | форма: `Code.gs`, `Safety.gs`, `Index.html`, `Download.html`, `appsscript.json` (релиз `2026.11.05.2`, развёртывание 23) |
| [src/sheet-bound/](src/sheet-bound/) | `AppSheetPrep.gs` — проект Apps Script таблицы |
| [tests/](tests/) | разбор QR, позиции заявки на сервере, перенос Processed (34 теста) |
| [PS-Helper-Extension/](PS-Helper-Extension/) | расширение Chrome (Load unpacked → эта папка) |
| [tools/check.mjs](tools/check.mjs) | проверка синтаксиса расширения |
| [assets/](assets/) | иконка AppSheet, логотип |

## Команды

```bash
npm test        # node --test tests/*.test.js — форма и AppSheetPrep (сервисы Google заглушены)
npm run check   # синтаксис модулей расширения и manifest.json
```

## Главные правила

1. **Ничего не удалять** в таблице, AppSheet, на Drive: колонки и вкладки только добавлять; удаление решает владелец.
2. Не вставлять колонки в A–M вкладки «Parts mobile PS», не переименовывать заголовки `Row ID`, `Foto 1…10`,
   `RAR URL`, `Zgłoszenie`, `Processed sync` — форма и скрипт ищут их по номеру/заголовку.
3. Код в `src/` — копия; источник правды — проекты Apps Script. После правки: сохранить → `setup()` (если сменился
   `PS.release`) → **новая версия развёртывания**. Форма работает на опубликованной версии.
4. AppSheet видит новые колонки таблицы только после **Regenerate schema**.
5. PS Helper только **читает** AWS (белый список в `aws/client.js`), ключи хранилища `ps.*`, данные не логирует.
   Каждая правка кода расширения поднимает `version` в `manifest.json`.
