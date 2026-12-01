---
tags: [project, problem-solve]
updated: 2026-10-26
---
# Problem Solve 360

Инструменты отдела Problem Solve: форма заявки → Google-таблица «Problem Solve» (вкладка «Parts mobile PS») →
Apps Script → AppSheet-приложение «Problem Solve».

| | |
|---|---|
| Документация и код скрипта | [Problem Solve360](file:///C:/Users/m.zabolotnyi/Documents/Problem%20Solve360) (git: `main`, `feature/aws-clickable-links`) |
| Главный файл | `README.md` (все ссылки на таблицу, приложение, Apps Script) |
| Детали | `docs/sheet.md`, `docs/appsheet.md`, `docs/apps-script.md`, `docs/aws-links.md`, `docs/changelog.md` |

## Коротко

- Скрипт `AppSheetPrep.gs` (каждую минуту + onChange): Row ID, Foto 1–10, RAR URL (адрес ZIP из «Pobierz ZIP»).
- Приложение: тёмная тема, список Order ID / PPC / Article Nr / …, карточка с фото, ссылкой на ZIP и выбором Status.
- Повторы по Order ID или PPC — блок «Order history» в карточке (виден только при совпадении).

## Открытые вопросы

- [ ] Метка повторов в списке и экран «Повторы».
- [ ] Защита скрипта от одинаковых Row ID при копировании строки.
- [ ] QR `PS1` для формы (заказ + PPC одним сканированием) — см. [[AWS Helper/Печать этикеток PS/Печать этикеток PS|печать этикеток PS в AWS Helper]].
- [ ] Удалить с Drive битый файл `Problem Solve app icon orange.png`.

## Связано

- [[AWS Helper]]
