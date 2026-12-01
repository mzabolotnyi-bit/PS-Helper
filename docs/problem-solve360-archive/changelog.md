# Changelog

## 2026-10-22

- Подключён Google Drive; найдена таблица Problem Solve, вкладка `Parts mobile PS`.
- В проект Apps Script таблицы добавлен файл `AppSheetPrep.gs`.
  - ⚠ При вставке кода по ошибке был перезаписан `Date.gs`; изменения не сохранялись, редактор перезагружен без сохранения — `Date.gs` восстановлен.
- Скрипт: колонки `Row ID`, `Foto 1–6` (M–S). Исправления:
  - вкладка заканчивалась на L → добавлена вставка недостающих колонок;
  - ссылки из файловых смарт-чипов недоступны в Apps Script → фото берутся из папки `Folder zdjęć` (нужно разрешение Drive).
- Триггер: раз в 10 минут.
- Создано приложение AppSheet: типы колонок, ключ Row ID (`UNIQUEID()`), Label Order ID, Foto 1–6 → Image, Foto скрыта, Deletes запрещены.
- Экран Problem Solve: table, Date ↓, без группировки.
- Удалена из приложения таблица Shelf Inspection (+ её экран, из-за которого была ошибка загрузки).
- Тёмная тема, оранжевый цвет, Starting view = Problem Solve.
- 7 правил цвета для Issue / Status (правило Incomplete один раз удалено случайно и восстановлено через Undo).
- Виртуальная колонка `Order history` (по Order ID).

## 2026-10-23

- Проблема: новые строки появлялись с задержкой до 10 минут (AppSheet не показывает строки без Row ID).
  → Триггер: **каждую минуту + onChange**, добавлен `LockService`.
- Status → Enum (13 значений), Dropdown; Quick edit Status в карточке — статус пишется в колонку G.
- `Order history`: совпадение по Order ID **или PPC**, Show_If `COUNT([Order history]) > 0`.
- Найдено: при копировании строки копируется Row ID → дубль ключа, AppSheet склеивает записи (исправлено вручную: 3e805fe9).
- Скрыт `Compose Email (Zgłoszone przez)` (значок конверта в списке).
- В список добавлены PPC и Article Nr; включён Search для Order ID и PPC (флажок сбросился при смене типа Number → Text).
- Иконка приложения: белый знак Autodoc на оранжевом квадрате (Drive: `Problem Solve app icon.png`).
  - На Drive остался повреждённый файл `Problem Solve app icon orange.png` (первая попытка загрузки) — можно удалить.
- Исследование кликабельных ссылок в комментариях AWS → [aws-links.md](aws-links.md).
- В таблицу добавлена колонка **RAR** (M) — «Pobierz ZIP» со ссылкой на архив фото.
  - Скрипт: колонка `RAR URL` (адрес из ссылки на тексте или из текста), `PS_MAX_PHOTOS` 6 → **10** (Foto 7–10).
  - Перед заменой кода версия в проекте сверена по SHA-256 с копией в git — совпала.
  - AppSheet: Regenerate schema; Foto 7–10 → Image, Require снят у Foto 7 и RAR URL; Folder zdjęć и RAR скрыты; RAR URL — кликабельная ссылка в карточке.
  - Проверено на заказе 8787545: 7 фото + ссылка на архив.
