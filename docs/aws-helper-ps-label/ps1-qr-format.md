# Label QR format — the Problem Solve label payload

This is the specification of what AWS Helper prints into the QR of the Problem Solve label, for whichever application scans it. The single implementation inside the extension is `core/ps-qr.js` (`buildPsQrPayload`, `parsePsQr`, `transliteratePsText`, `psReasonQrText`); the label is built in `print/zpl-label.js` and printed by the service worker. Since **0.4.114** the QR carries five keyed parts: the four of 0.4.107 (including the worker's comment) and, last, the reason the worker chose, as its English name; the earlier shapes are described under *History* and `parsePsQr` still reads them.

## Grammar

```text
ORD:<orderId>|PPC:<ppc>|ART:<article>|KOM:<comment>|RSN:<reason>
```

| Part | Value | Rule |
|---|---|---|
| `ORD:<orderId>` | nine digits or empty | Always the first part. Empty when the operator has no order (the label then says `Order not found`). |
| `PPC:<ppc>` | 10–20 digits, optional trailing `R`, or empty | Always the second part. The extension prints canonical digits; a trailing `R` from an older label is accepted. Empty means the PPC is unknown. |
| `ART:<article>` | up to 40 ASCII characters or empty | Always the third part: the article number after NFKC normalization, whitespace collapse and Latin transliteration; never contains `|`, `^`, `~`, `\` or control characters. Empty when the article is unknown. |
| `KOM:<comment>` | up to about 320 ASCII characters or empty | Always the fourth part: the worker's comment, typed in Russian, Ukrainian or Polish (at most 200 characters as typed), transliterated to Latin letters (see below), without `|`, `^`, `~`, `\`, `<`, `>` or control characters. Empty when there is no comment. It is the only part that is cut when the symbol is full. |
| `RSN:<reason>` | one of the English names below, or empty | Always the fifth and last part (since 0.4.114): the English name of the reason the worker chose in the dialog, exactly as listed; the label itself prints the Polish text. Empty only on a label without a reason (none is printed by 0.4.114; labels of 0.4.107–0.4.113 have no `RSN:` part at all). |

English reason names (0.4.114, from the warehouse list of 2026-11-05):

| Reason id | Label text (Polish) | `RSN:` value |
|---|---|---|
| `mounted` | Montowane (PACZKA POCZT.) | `Mounted part` |
| `problem_solve` | Nie nasz towar (PACZKA POCZT.) | `Not our good` |
| `incomplete` | Niekomplet (PACZKA POCZT.) | `Incomplete` |
| `wrong_content` | Błędna Zawartość (PACZKA POCZT.) | `Incorrect content` |
| `fraud_attempt` | Próba oszustwa (PACZKA POCZT.) | `Attempted fraud` |
| `rma_processed` | RMA obrobione (PACZKA POCZT.) | `Retoure issue` |
| `mixed_parcels` | Pomieszane przesyłki | `Mixed parcels` |
| `expired_return` | Zwrot po terminie (19+) | `Expired return` |
| `other` | Inne | `Other` |
| `drop_item` | DROP (PACZKA POCZT.) | `Drop` |
| `wrong_label` | Błędna etykieta (PACZKA POCZT.) | `Wrong label` |

Every part is present on every label, so the string can be read positionally; the key/value separator is the first `:` of a part. The whole string is ASCII and at most **360 characters** (QR version 14 at error correction M); when the transliterated comment would exceed that, the comment is cut, never the identifiers and never the reason, which closes the string whole. The empty label is `ORD:|PPC:|ART:|KOM:|RSN:`.

### Transliteration of the comment

The label prints and the QR encodes the same Latin text, so a keyboard-wedge scanner types it in any layout and the symbol stays small:

- Russian letters: а a, б b, в v, г g, д d, е e, ё yo, ж zh, з z, и i, й y, к k, л l, м m, н n, о o, п p, р r, с s, т t, у u, ф f, х kh, ц ts, ч ch, ш sh, щ shch, ъ and ь dropped, ы y, э e, ю yu, я ya.
- A comment that contains a Ukrainian letter (ґ, є, і, ї) uses the Ukrainian table instead: г h, ґ g, є ye, и y, і i, ї yi (the other letters as above).
- Polish letters lose their diacritics (ą a, ć c, ę e, ł l, ń n, ó o, ś s, ź z, ż z); German ä ae, ö oe, ü ue, ß ss; any other Latin letter is folded to its base letter; anything still outside ASCII is dropped.
- Case follows the source letter: `Жук` → `Zhuk`, `ЖУК` → `ZHUK`.

## Examples

```text
ORD:181491311|PPC:202935241792055335|ART:09.E836.11|KOM:komentariy ot rabotnika|RSN:Incorrect content
ORD:180669617|PPC:|ART:2198388|KOM:|RSN:Mounted part
ORD:|PPC:200930691771324108|ART:VKJC 5786|KOM:Poshkodzhena upakovka|RSN:Drop
ORD:|PPC:|ART:|KOM:|RSN:
```

## Parsing rules for a scanning side

1. Split on `|`. The first part is the order: `ORD:` followed by `^\d{9}$` or by nothing; treat anything else as not a Helper label (a label printed by 0.4.104–0.4.106 has the bare order or an empty first part instead — accept that too while such labels are in circulation).
2. A Helper label has a part starting with `PPC:` (case-insensitive) after the order; without it the scan is not a Helper label (an older label starts with `PS1|`, see below; an even older one is `https://aws.autodoc.de/order/view/<orderId>`).
3. Validate the PPC value against `^\d{10,20}R?$`; treat anything else, including empty, as unknown.
4. Take `ART:`, `KOM:` and `RSN:` when present (empty values mean unknown / no comment / no reason); a label of 0.4.107–0.4.113 has no `RSN:` part, so treat a missing part the same as an empty one; ignore unknown keyed parts; do not depend on the order of the keyed parts after the first.
5. The `RSN:` value is one of the English names in the table above; a scanning side may map it to its own reason list or store it as is. The label prints the Polish text under `Reason`. One label is printed per physical unit, so a row with two PPCs produces two QR codes that differ only in `PPC:`.

The QR is printed as a native Zebra `^BQ` code (model 2, error correction M). Its version follows the payload (4 for identifiers only, 12–14 with a long comment) and the label gives it 0.5 mm modules on the 100 × 59 mm label (magnification 4 at 203 dpi; 3 on 80 × 50 mm), so a phone camera and a handheld scanner both read it; the longest payload makes a symbol of about 36 mm beside a text column of about 55 mm.

## History

### 0.4.107 – 0.4.113: four parts, no reason

```text
ORD:<orderId>|PPC:<ppc>|ART:<article>|KOM:<comment>
```

The same four parts as today without the `RSN:` part; the reason was printed only. A scanning side that reads by key handles both shapes.

### 0.4.104 – 0.4.106: bare order, no comment

```text
<orderId>|PPC:<ppc>|ART:<article>
```

The order came first and bare (nine digits or empty), `PPC:` was always present, `ART:` was left out when empty, at most 80 characters; the comment was printed only. `parsePsQr` still reads this shape.

### 0.4.97 – 0.4.103: the PS1 format

```text
PS1|ORD:<orderId>|PPC:<ppc>|ART:<article>|RSN:<reasonIds>
```

Fixed prefix `PS1`, keyed parts in a fixed order with empty parts omitted, at most 160 characters, and `RSN` with one main reason id (`problem_solve`, `rma_processed`, `assign_ppc`, `wrong_content_sr`, `wrong_content_euro`, `drop_item`) optionally followed by `order_not_found`. A scanning side that still sees `PS1|` labels can parse them by the same key rules; note that its `RSN` held an id, not the English name of 0.4.114.

## Кратко по-русски

С 0.4.114 QR на этикетке содержит пять частей, всегда все: `ORD:<заказ>|PPC:<PPC>|ART:<артикул>|KOM:<комментарий>|RSN:<причина по-английски>`. Заказ — 9 цифр или пусто; `PPC:` — канонические цифры или пусто; `ART:` — артикул латиницей или пусто; `KOM:` — комментарий работника (до 200 знаков на русском, украинском или польском), транслитерированный в латиницу (украинская таблица, если в тексте есть ґ, є, і, ї), без `| ^ ~ \ < >`; `RSN:` — английское имя причины из списка оператора от 05.11.2026 (Mounted part, Not our good, Incomplete, Incorrect content, Attempted fraud, Retoure issue, Mixed parcels, Expired return, Other, Drop, Wrong label) — на этикетке причина печатается по-польски. Вся строка — ASCII, не длиннее 360 знаков (при переполнении режется комментарий, не идентификаторы и не причина, которая стоит последней). Этикетки 0.4.107–0.4.113 (четыре части, без `RSN:`) и 0.4.104–0.4.106 (`<заказ>|PPC:…|ART:…`) парсер по-прежнему принимает. Единственная реализация — `core/ps-qr.js`.
