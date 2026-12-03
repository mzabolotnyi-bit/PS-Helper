# PS Helper — Chrome-расширение для Problem Solve (MV3)

Отдельный проект. Окно с настоящей страницей заказа AWS для кейса, открытого в AppSheet «Problem Solve»,
и колонка с проблемным артикулом, фото и историей PPC. Описание и устройство: `PS-Helper-Extension/README.md`.

## Изоляция от AWS Helper (обязательно)

- Этот проект живёт **только** в `C:\Users\m.zabolotnyi\Documents\PS Extension Claude`. Параллельно ведётся
  другой проект — **AWS Helper** в `C:\Users\m.zabolotnyi\Documents\AWS Extension Claude`. Данные не смешиваются:
  - не создавать и не менять файлы в папке AWS Helper, не коммитить в его git-репозиторий;
  - не добавлять туда PS-скрипты (`package.json`, `tools/`), документы или папки;
  - свои инструменты, документацию и заметки держать здесь.
- Из AWS Helper разрешено **только читать** для справки (например, `docs/AWS-INTEGRATION.md`, парсеры).
  Если нужен код оттуда — копировать нужный фрагмент сюда (как `aws/parsers.js`) и указывать, откуда он взят.
- Свои ключи хранилища Chrome — с префиксом `ps.` (`storage.session["ps.case"]`, `storage.local["ps.viewerBounds"]`).
  Не использовать префиксы AWS Helper `awsx.*`, его имена портов `awsx-*` и его DOM-id (`#awsx-*`).
- Расширения устанавливаются отдельно (отдельная папка в «Load unpacked»), у каждого свой manifest.

## Безопасность

- AWS только читается: `GET /products/view/{id}`, `POST /ajax/store/ppcHistory.html` (только поле `ppc`),
  `POST /store/retoure` — нижняя форма поиска Store Return, ровно два поля: `Filter[rmaPpcOrder]=<PPC без R | OrderID>` и
  `submit=Szukaj` (разрешено пользователем 2026-10-23; поиск по OrderID — для причины возврата в истории PPC,
  2026-11-05). Поиски выполнять по одному. `GET /comments?Filter[tags][]=<тег>&perPage=150[&Filter[used]=][&lastId=<id>&previousLastId=<id>]` (пустой
  `Filter[used]` — «Sprawdzony: Nie», только необработанные, 2026-11-06) — список
  комментариев для вкладок «PS Send to client» и «PS Dispose», все страницы по курсору «Newer →» (числовые `lastId`,
  `previousLastId`, не больше 40 страниц, по одной), только теги из `COMMENT_TAGS` в `aws/routes.js`
  (`order_comment_tag_ret-return-to-customer`, 2026-11-06; `order_comment_tag_ret-utilization` — вкладка
  «PS Dispose», 2026-12-03). Тексты комментариев только показываются, не сохраняются.
  Фото из комментариев заказа (2026-11-06): `GET /ajax/orders/comments/{OrderID}.html` и
  `POST /ajax/orders/CommentloadDocs.json` ровно с полями `name` и `path` — только картинки
  (`COMMENT_PHOTO_*_RE` в `aws/routes.js`) из папки `/comments/docs/<этот OrderID>/`, без архивов. Фото держатся
  в памяти страницы (`blob:`), никуда не сохраняются. GET с фильтром в адресе AWS игнорирует. Этот POST данных
  не меняет, но перезаписывает фильтр Store Return в сессии оператора. Никаких изменяющих запросов. Для запросов
  использовать белый список в `aws/client.js`.
- Данные AppSheet и AWS считать недоверенными: OrderID `^\d{9}$`, PPC `^\d{10,20}R?$`, проверять отправителя.
- Не логировать комментарии клиентов, персональные данные и сырой HTML AWS.

## Рабочий процесс

```bash
npm run check   # синтаксис модулей и content-скриптов, manifest.json
```

После правок: «Reload» расширения в `chrome://extensions`, затем перезагрузить вкладку AppSheet и окно PS Helper.

### Версия расширения (обязательно)

Каждая правка кода расширения (`PS-Helper-Extension/`) поднимает `version` в `manifest.json` — в том же коммите,
не откладывая. Правка только документации или `tools/` версию не меняет.

- исправление ошибки, правка текста или стиля — патч: `0.6.0` → `0.6.1`;
- новая функция или заметное изменение поведения — минор: `0.6.1` → `0.7.0` (патч обнуляется);
- мажор (`1.0.0`) — только по решению пользователя.

Новую версию записать первой строкой раздела «История версий» в `PS-Helper-Extension/README.md` (версия, дата,
коротко что изменилось) и назвать в ответе пользователю, чтобы в `chrome://extensions` было видно, что загружена
нужная сборка.

Пользователь пишет по-русски — отвечать по-русски.
