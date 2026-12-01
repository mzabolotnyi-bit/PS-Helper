# Problem Solve360

Мобильное приложение AppSheet для отдела Problem Solve (склад PLR). Источник данных — вкладка **«Parts mobile PS»** в Google-таблице **Problem Solve**. Приложение показывает проблемные заказы, фото, статусы и повторы по номеру заказа / PPC.

Состояние на **23.10.2026**.

## Ссылки

| Что | Где |
|---|---|
| Google-таблица | [Problem Solve](https://docs.google.com/spreadsheets/d/1u5_LIxfiPD54prvJNXQ13lb3V929FZ0C0YOJL2nV0PE/edit#gid=1934154486), вкладка `Parts mobile PS` (владелец: m.moskal@autodoc.eu) |
| Приложение (открыть) | [Problem Solve в AppSheet](https://www.appsheet.com/start/79ef8b18-f414-4491-820e-164da652038b?platform=desktop#appName=ProblemSolve-913766976) |
| Редактор AppSheet | appId `79ef8b18-f414-4491-820e-164da652038b`, appName `ProblemSolve-913766976` |
| Apps Script (привязан к таблице) | [проект](https://script.google.com/home/projects/11ISMrI_Wyp4-iKZz8MXpGepdGLPTnvGb8cPH3pmHSMiBXhAwlzEkGhW7/edit), файл `AppSheetPrep.gs` |
| Иконка на Google Drive | `Problem Solve app icon.png` (id `1iDm6GxLiI68CADAYL5YRNDZqXOTzsPtj`) |

## Как всё связано

```
Строка появляется в "Parts mobile PS"
        │
        ▼
Apps Script preparePhotosForAppSheet()  ← триггер: раз в минуту + onChange
  • ставит Row ID (ключ для AppSheet)
  • кладёт ссылки на фото в Foto 1–6 (из папки "Folder zdjęć")
        │
        ▼
AppSheet читает вкладку при синхронизации (открытие приложения / кнопка ⟳)
  • список заказов, карточка с фото, статус, история повторов
  • выбор Status в карточке пишется обратно в колонку G
```

## Документация

- [docs/sheet.md](docs/sheet.md) — структура вкладки `Parts mobile PS`, справочники Issue / Status
- [docs/appsheet.md](docs/appsheet.md) — настройки приложения: колонки, экраны, правила цвета, формулы
- [docs/apps-script.md](docs/apps-script.md) — скрипт `AppSheetPrep.gs`, триггеры, разрешения
- [docs/aws-links.md](docs/aws-links.md) — ссылки на Google Drive в комментариях AWS (исследование и варианты)
- [docs/changelog.md](docs/changelog.md) — история изменений и найденные проблемы
- [src/AppSheetPrep.gs](src/AppSheetPrep.gs) — текущий код скрипта
- [assets/](assets/) — логотип и иконки приложения

## Открытые вопросы / идеи

- Метка повторов прямо в списке («⚠ 2») + отдельный экран «Повторы».
- Защита в скрипте от одинаковых Row ID (при копировании строки копируется и ключ).
- Кликабельные ссылки на Drive в комментариях AWS — см. [docs/aws-links.md](docs/aws-links.md).
