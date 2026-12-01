// Ready-to-copy AWS order comments for Problem Solve (EN + RU), one entry per kind of problem.
// `title` is the short description shown in the picker. Placeholders in the texts:
//   {article}   claimed article with quantity, e.g. "09.D174.33 (2 pcs)" / "09.D174.33 (2 шт.)";
//   {set}       article of the set the part belongs to;
//   {order}     the customer's other order;
//   {lost}      parts lost in transit;  {contained}  articles that were in the parcel.
// Every placeholder except {article} gets its own input in the comment block. `match` picks the
// template automatically from the case's Issue or the Store Return reason. `noComment` marks
// cases where no comment is written; its text is shown to the operator instead.
export var COMMENT_TEMPLATES = Object.freeze([
  {
    title: "Клиент вернул часть комплекта, который можно раскомплектовать",
    en: "The customer has returned part {article}, which is part of the set {set}. This part can be sold separately. The set has been disassembled.",
    ru: "Клиент вернул деталь {article}, входящую в комплект {set}. Эта деталь может продаваться отдельно. Комплект разукомплектован."
  },
  {
    title: "Клиент вернул часть комплекта, который нельзя раскомплектовать",
    en: "The customer has returned part {article}, which is part of the set {set}. This part cannot be sold separately. Please contact the customer. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент вернул деталь {article}, входящую в комплект {set}. Эта деталь не продается отдельно. Пожалуйста, свяжитесь с клиентом. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Часть комплекта (можно раскомплектовать) повреждена БЕЗ следов монтажа",
    en: "The customer has returned part {article}, which is part of the set {set}. The part was damaged but showed no signs of having been installed. The part has been disposed of. Please contact the customer.",
    ru: "Клиент вернул деталь {article}, входящую в комплект {set}. Эта деталь повреждена, но не имела следов монтажа. Деталь была утилизирована. Пожалуйста, свяжитесь с клиентом."
  },
  {
    title: "Часть комплекта (можно раскомплектовать) повреждена СО следами монтажа",
    en: "The customer has returned part {article}, which is part of the set {set}. This part is damaged and shows signs of having been installed. Please contact the customer. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент вернул деталь {article}, входящую в комплект {set}. Эта деталь повреждена, и имеет следы монтажа. Пожалуйста, свяжитесь с клиентом. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Quality Control подтвердил соответствие и кондицию товара для перепродажи",
    en: "The Quality Control Department has confirmed that the item meets specifications, article number and is in good condition for resale.",
    ru: "Отдел контроля качества подтвердил, что товар соответствует техническим характеристикам и артикулу, а также находится в хорошем состоянии и пригоден для повторной продажи."
  },
  {
    title: "Не создана заявка на возврат Pledge",
    en: "The customer most likely returned the pledge part, as indicated by physical, visual condition and the customer has paid the deposit for it. A RMA for the pledge part has been created.",
    ru: "Клиент, вероятнее всего, вернул залоговую запчасть, судя по физическому и визуальному состоянию, а также уплаченному залогу за неё. Заявка на возврат залоговой запчасти была создана."
  },
  {
    title: "Клиент вернул запчасть со следами монтажа",
    issue: "Mounted part",
    match: /\bmounted\b|\binstalled\b|zamontowan|монтаж/i,
    en: "The customer returned part {article}, which shows signs of having been installed. Please advise on the next steps. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент вернул запчасть {article}, на которой виднеются следы монтажа. Пожалуйста, уточните дальнейшие действия. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Товар повреждён без следов монтажа",
    noComment: "Комментарий не пишем: это не вина клиента. Клиенту нужно вернуть деньги, а товар утилизировать."
  },
  {
    title: "Клиент вернул старую запчасть, но RMA создана на новую",
    en: "The customer most likely returned the old part {article}, even though the RMA was created for a new one. Please check with the customer. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент, вероятнее всего, вернул старую запчасть {article}, в то время, как заявка на возврат создана на новую. Пожалуйста, уточните у клиента. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Клиент вернул запчасть, относящуюся к другому его заказу",
    en: "The customer returned part {article}, which most likely belongs to his different order, {order}. Please check with the customer. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент вернул запчасть {article}, которая, вероятнее всего относится к другому его заказу {order}. Пожалуйста, уточните у клиента. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Специалист неправильно определил следы монтажа",
    en: "Unfortunately, an error occurred while inspecting part {article} for signs of installation. We apologize for the inconvenience. We confirm that there are no signs of installation. Please let us know the next steps.",
    ru: "К сожалению, была допущена ошибка при верификации запчасти {article} на предмет следов монтажа. Приносим свои извинения. Подтверждаем, что следы монтажа отсутствуют. Пожалуйста, уточните дальнейшие действия."
  },
  {
    title: "Клиент прислал вместе с заявленным товаром ещё что-то",
    en: "The customer sent additional items along with the requested part {article}. Please check with the customer. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент прислал вместе с заявленной запчастью {article} дополнительные предметы. Пожалуйста, уточните у клиента. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Клиент прислал не наш товар",
    en: "The customer has sent an item that is not in our product range. Please contact the customer to confirm next steps. The items will be held at the warehouse for 10 business days.",
    ru: "Клиент прислал вещь, которая не находится у нас в ассортименте. Пожалуйста, свяжитесь с клиентом и уточните дальнейшие действия. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Посылка повреждена, часть запчастей утеряна не по вине клиента",
    en: "The PL R warehouse has received a damaged parcel. It appears that parts {lost} were lost during transit through no fault of the customer. The parcel contained only items {contained}. Please confirm the next steps.",
    ru: "Склад PL R получил поврежденную посылку. Вероятно, запчасти {lost} были утеряны при транспортировке не по вине клиента. В посылке находились только артикулы {contained}. Пожалуйста, подтвердите дальнейшие действия."
  },
  {
    title: "Товар передан на отправку клиенту/поставщику",
    en: "The part {article} has been forwarded to the transportation department for further shipment.",
    ru: "Запчасть {article} передана в отдел транспорта для дальнейшей отправки."
  },
  {
    title: "Товар находится на полке PS более 3-х месяцев",
    en: "Part {article} has been in stock at PL R for more than three months, and no final decision has been made during that time. In accordance with procedure, the part was disposed of.",
    ru: "Запчасть {article} находится на складе PL R уже более 3-х месяцев и за это время не было принято окончательного решения. Согласно процедуре, запчасть была утилизирована."
  },
  {
    title: "Отправка не нашего товара обратно клиенту за пределы EU",
    en: "Unfortunately, we cannot ship products to customers outside the EU that are not our own, as customs requires a declaration that we are unable to provide. Please let us know what we can do in this situation.",
    ru: "К сожалению, мы не можем отправлять товары, не являющиеся нашими, клиентам за пределами ЕС, поскольку таможенные органы требуют предоставления декларации, которую мы не можем выдать. Сообщите, пожалуйста, что мы можем сделать в данной ситуации."
  },
  {
    title: "Warranty case, когда товар новый",
    en: "The customer returned part {article} and listed the reason for the return as “Warranty case.” The item is actually new. Please check with the customer. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент прислал запчасть {article} и указал причину возврата как \"Warranty case\". На самом деле товар новый. Пожалуйста, уточните у клиента. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Клиент прислал запчасть без рекламации со старого заказа",
    en: "The customer sent in spare part {article} after the return deadline had passed. A return claim has not been created. Please advise on the next steps. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент прислал запчасть {article}, прострочив сроки возврата. Заявка на возврат не создана. Пожалуйста, уточните дальнейшие действия. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Клиент прислал новую и старую деталь вместе",
    en: "The customer returned part {article} and the pledge part. In this situation, the return process cannot be completed for the pledge part. This part can be disposed of or sent back. Please contact the customer for clarification. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент вернул деталь {article} и залоговую деталь. В данной ситуации для залоговой детали не может быть проведена процедура возврата. Эту деталь можно утилизировать или отправить обратно. Пожалуйста, свяжитесь с клиентом для уточнения. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Залоговая деталь с дефектами, которую уже нельзя принять",
    en: "The customer returns the pledge part that has defects preventing us from processing it through the return procedure. Please contact the customer to clarify the details. The part may be disposed of or sent back. The items will be held in the warehouse for 10 business days.",
    ru: "Клиент прислал залоговую деталь, на который присутствуют дефекты, которые не позволяют нам провести её через процедуру возврата. Пожалуйста, свяжитесь с клиентом, для уточнения информации. Деталь может быть утилизирована или выслана обратно. Товары будут храниться на складе на протяжении 10-ти рабочих дней."
  },
  {
    title: "Возврат просрочен",
    issue: "Expired return",
    match: /\bexpired\s+return\b/i,
    en: "The customer returned the part after the return period had expired without creating a claim. Please let us know how to proceed. The item will be held in the warehouse for up to 10 business days. Thank you.",
    ru: "Клиент вернул запчасть по истечению срока возврата не создав возвратную заявку. Пожалуйста, уточните дальнейшие действия. Товар будет храниться на складе до 10-ти рабочих дней. Спасибо."
  },
  {
    title: "Прошёл 10-дневный срок хранения",
    en: "Since the items have been in the PL R warehouse for more than 10 business days and the customer has not yet made a decision, they have been disposed of. Thank you.",
    ru: "Поскольку товар хранится на складе PL R больше 10-ти рабочих дней но клиент до сих пор не принял решение, товар был утилизирован. Спасибо."
  }
].map((template) => Object.freeze(template)));

// Inputs for the extra placeholders; `empty` stays in the text until the field is filled.
export var TEMPLATE_FIELDS = Object.freeze({
  set: Object.freeze({ label: "Set (Y)", empty: "Y" }),
  order: Object.freeze({ label: "Other order (Y)", empty: "Y" }),
  lost: Object.freeze({ label: "Lost parts (X, Y, Z)", empty: "X, Y, Z" }),
  contained: Object.freeze({ label: "Parcel contained (A, B, C)", empty: "A, B, C" })
});

var PLACEHOLDER_RE = /\{(\w+)\}/g;

function normalizeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

// Placeholders the template uses, in order of appearance (EN text first).
export function templatePlaceholders(template) {
  const names = new Set();
  for (const text of [template.en, template.ru]) {
    for (const match of String(text || "").matchAll(PLACEHOLDER_RE)) names.add(match[1]);
  }
  return [...names];
}

// First template named by any of the texts (Issue first, then Store Return reasons).
export function templateFor(...texts) {
  for (const text of texts) {
    const wanted = normalizeText(text);
    if (!wanted) continue;
    const template = COMMENT_TEMPLATES.find((entry) => (entry.issue && normalizeText(entry.issue) === wanted) || entry.match?.test(wanted));
    if (template) return template;
  }
  return null;
}

// "09.D174.33 (2 pcs)" / "09.D174.33 (2 шт.)"; the quantity is left out when unknown.
export function articleWithQty(article, qty, lang) {
  const name = String(article || "").trim();
  if (!name) return "";
  const count = Number(qty);
  if (!Number.isInteger(count) || count < 1) return name;
  return lang === "ru" ? `${name} (${count} шт.)` : `${name} (${count} ${count === 1 ? "pc" : "pcs"})`;
}

// Unfilled placeholders keep a visible letter (X, Y…), so an incomplete comment is not pasted unnoticed.
export function fillTemplate(text, values) {
  return String(text || "").replace(PLACEHOLDER_RE, (whole, name) => {
    const value = String(values[name] ?? "").trim();
    if (value) return value;
    return name === "article" ? "X" : TEMPLATE_FIELDS[name]?.empty || whole;
  });
}
