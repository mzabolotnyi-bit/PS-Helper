// Parsers ported from AWS Helper 0.4.93 (content/retoure.js): data/order-view.js, data/products.js,
// data/ppc-history.js, features/plc, features/in-pack, features/warranty (order level only).
// Keep them in sync with AWS Helper when AWS markup changes.
import { AWS_ORIGIN } from "./routes.js";

// platform/aws/selectors.js
var AWS_SELECTORS = Object.freeze({
  retourePage: Object.freeze({
    upperInput: 'input#form_filterSearch, input[name="filterSearch"], input[id*="filterSearch"]',
    upperSubmit: "input.search-retoure-keys, button.search-retoure-keys",
    retoureTable: "#retoure-table, table",
    retoureRow: "tbody tr",
    processingModal: "#store-retoure, .modal#store-retoure",
    processingPicker: "#store-select-retoure, .modal#store-select-retoure",
    visibleModal: "#store-retoure, #store-select-retoure, .modal"
  }),
  retoureItem: Object.freeze({
    orderLink: 'a[href*="/order/view/"]',
    productLink: 'a[href*="/products/view/"]',
    productThumb: '.modal-body img[src*="/thumb"], .modal-body img[src*="/products/"], img[src*="cdn.pkwteile.de/thumb"]',
    modalImages: '.modal-body img, img[src*="cdn.pkwteile.de/thumb"]',
    rmaInput: 'input[name="RMA" i], input[id="RMA" i]',
    rmaData: "[data-rma]",
    ppcData: "[data-ppc]",
    articleData: "[data-article-no]",
    quantity: "[data-quantity],[data-qty]",
    modalQuantity: '[data-quantity],[data-qty],input[name*="quantity"],input[name*="qty"]',
    keyCell: "[data-rma][data-ajax-url], td.retoure-key-block, [data-rma]",
    comment: ".retoure-comment textarea[readonly]",
    // The selector stays scoped to the already verified return modal root. The
    // exact AWS download route is validated separately before a descriptor is
    // accepted, so this also covers legacy `.retoure-comment-files` wrappers.
    commentFiles: "a.comment_file",
    labels: 'span.label, span[class*="label"]'
  }),
  orderView: Object.freeze({
    orderInput: 'input#OrderID[name="OrderID"]',
    segment: 'span.label.label-info.shadowed.segment, span.segment, [class*="segment-A1" i], [class*="segment-A2" i], [class*="segment-A3" i], [title^="segmentLabelHintA1" i], [title^="segmentLabelHintA2" i], [title^="segmentLabelHintA3" i]',
    labels: 'span.label, span[class*="label"]',
    warehouse: 'span.assembly-warehouse-name.order-view, .assembly-warehouse-name, [title^="Warehouse" i], [title^="Magazyn" i], [data-hint^="Warehouse" i], [data-hint^="Magazyn" i]',
    deliveryStrict: ".orderDeliveryList[data-order-id]",
    deliveryFallback: ".orderDeliveryList",
    deliveryPackage: ".packageInfo",
    productLink: 'a[href*="/products/view/"]',
    safeOrder: '[data-hint="Bezpieczne zam\xF3wienie / dostawa / SO"]',
    autodocBusiness: 'div[data-hint="Autodoc Business"]',
    apro: 'div[data-hint="A-PRO"]',
    atdAnyProject: "a.project_link",
    atdHintProject: 'a.project_link[data-hint*="atd" i]',
    productsTable: 'table#table_order_products_list, table[id*="order_products" i]',
    bulkLabel: '[data-original-title="Big Cargo"], [title="Big Cargo"]',
    supplierHistoryCell: 'td.show-supp-history[data-ajax-url*="/ajax/orders/product-supp-history/"]',
    returnState: '[data-rma], a[href*="/store/retoure"][href*="RMA"], .order-retoure, #retoure-table tbody tr'
  }),
  productView: Object.freeze({
    customGallery: ".custom-block-images ul.load-gallery.load-gallery-custom",
    customGalleryFallback: "ul.load-gallery.load-gallery-custom",
    tecdocGallery: ".tecdoc-block-images ul.load-gallery",
    excludedGallery: ".tecdoc-block-images, .custom-google-shop-block-images, .load-gallery-360",
    galleryMedia: "img, a, source, [data-src], [data-original], [data-zoom-image]",
    customContainer: "div.clearfix.custom-block-images, .custom-block-images",
    customTitle: "blockquote p, blockquote"
  }),
  ppcHistory: Object.freeze({
    rows: "tr",
    cells: "td"
  })
});

var ORDER_RE3 = /^\d{9}$/;
var POSITIVE_VALUES = /* @__PURE__ */ new Set(["true", "tak", "yes", "1", "x"]);
var ORDER_SUMMARY_SELECTOR = ".w-box-content.cnt_a.clearfix";
var ORDER_MARKER_SELECTOR = [
  "button.warranty",
  'button[data-ajax-url*="printWarranty" i]',
  'a[href*="printWarranty" i]',
  '[data-ajax-url*="printWarranty" i]'
].join(",");
var EXACT_WARRANTY_LABEL = /^(?:warranty|gwarancja|garantie)$/i;
var GWL_DATA_ID_RE = /^GWL-[A-Z0-9][A-Z0-9_-]{0,75}$/i;
function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
function orderIdsInScope(scope) {
  const ids = /* @__PURE__ */ new Set();
  for (const input of scope?.querySelectorAll?.('input[name="OrderID"], input#OrderID') || []) {
    const value = cleanText(input.value || input.getAttribute?.("value"));
    if (ORDER_RE3.test(value)) ids.add(value);
  }
  for (const node of scope?.querySelectorAll?.("[data-order-id], [data-order]") || []) {
    const value = cleanText(node.getAttribute?.("data-order-id") || node.getAttribute?.("data-order"));
    if (ORDER_RE3.test(value)) ids.add(value);
  }
  for (const link of scope?.querySelectorAll?.('a[href*="/order/view/"]') || []) {
    const value = String(link.getAttribute?.("href") || "").match(/\/order\/view\/(\d{9})\b/)?.[1] || "";
    if (value) ids.add(value);
  }
  return ids;
}
function hasExactOrderText(scope, orderId) {
  if (!ORDER_RE3.test(orderId)) return false;
  return new RegExp(`(^|\\D)${orderId}(?!\\d)`).test(cleanText(scope?.textContent));
}
function summaryBelongsToOrder(summary, expectedOrderId, context) {
  if (!summary || !ORDER_RE3.test(expectedOrderId) || context?.orderMatched !== true) return false;
  const owner2 = summary.closest?.(".w-box") || summary;
  const explicitIds = orderIdsInScope(owner2);
  if (explicitIds.has(expectedOrderId)) return true;
  if (explicitIds.size > 0) return false;
  if (hasExactOrderText(owner2, expectedOrderId)) return true;
  const contextScope = context?.scope;
  if (contextScope && (contextScope === summary || contextScope === owner2 || contextScope.contains?.(summary))) {
    return true;
  }
  const fieldScopes = Array.isArray(context?.fieldScopes) ? context.fieldScopes : [];
  return fieldScopes.some((scope) => scope === summary || scope === owner2 || scope?.contains?.(summary));
}
function hasOrderWarrantyMarker(summary) {
  if (summary.querySelector?.(ORDER_MARKER_SELECTOR)) return true;
  return [...summary.querySelectorAll?.(".label, .badge") || []].some((node) => EXACT_WARRANTY_LABEL.test(cleanText(node.textContent)));
}
function emptyOrderWarranty() {
  return { resolved: false, active: false, source: "none" };
}
function emptyItemWarranty() {
  return { resolved: false, active: false, source: "none" };
}
function extractOrderWarranty(root, context, expectedOrderId) {
  if (!root?.querySelectorAll || context?.mismatch || context?.orderMatched !== true) return emptyOrderWarranty();
  const summaries = [...root.querySelectorAll(ORDER_SUMMARY_SELECTOR)].filter((summary) => summaryBelongsToOrder(summary, expectedOrderId, context));
  if (!summaries.length) return emptyOrderWarranty();
  const active = summaries.some(hasOrderWarrantyMarker);
  return {
    resolved: true,
    active,
    source: active ? "order-summary-strong" : "none"
  };
}

// features/plc/index.js
var PLC_RULES = Object.freeze({
  badge: "PLC",
  bulkText: "BULK",
  bulkHint: "BIG CARGO",
  suppliers: Object.freeze([
    Object.freeze({ code: "INTERCARS", aliases: Object.freeze(["INTERCARS", "NTERCARS"]) }),
    Object.freeze({ code: "MOTOPROFIL", aliases: Object.freeze(["MOTOPROFIL"]) }),
    Object.freeze({ code: "MOTOROL", aliases: Object.freeze(["MOTOROL"]) })
  ])
});
var SUPPLIER_HISTORY_PATH_RE = /^\/ajax\/orders\/product-supp-history\/\d+\.html\/?$/;
function normalizeMarker(value) {
  return String(value || "").normalize("NFKC").replace(/ /g, " ").replace(/\s+/g, " ").trim().toUpperCase();
}
function hasExactBulkMarker(row) {
  for (const node of row?.querySelectorAll?.(AWS_SELECTORS.orderView.bulkLabel) || []) {
    const text = normalizeMarker(node.textContent);
    const hint = normalizeMarker(
      node.getAttribute?.("data-original-title") || node.getAttribute?.("title")
    );
    if (text === PLC_RULES.bulkText && hint === PLC_RULES.bulkHint) return true;
  }
  return false;
}
function isTrustedSupplierHistoryCell(cell) {
  try {
    const url = new URL(String(cell?.getAttribute?.("data-ajax-url") || ""), AWS_ORIGIN);
    return url.origin === AWS_ORIGIN && SUPPLIER_HISTORY_PATH_RE.test(url.pathname);
  } catch {
    return false;
  }
}
function supplierCodeFromRow(row) {
  for (const cell of row?.querySelectorAll?.(AWS_SELECTORS.orderView.supplierHistoryCell) || []) {
    if (!isTrustedSupplierHistoryCell(cell)) continue;
    const value = normalizeMarker(cell.textContent);
    for (const supplier of PLC_RULES.suppliers) {
      const matched = supplier.aliases.some((alias) => value === alias || value.startsWith(`${alias} `));
      if (matched) return supplier.code;
    }
  }
  return "";
}
function extractPlcItemFacts(row) {
  const isBulk = hasExactBulkMarker(row);
  const supplierCode = supplierCodeFromRow(row);
  return {
    isBulk,
    supplierCode,
    plc: isBulk && Boolean(supplierCode),
    plcResolved: true
  };
}

// features/in-pack/index.js
function cleanText3(value) {
  return String(value || "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}
function parseInPackText(value) {
  const text = cleanText3(value);
  if (!text) return 0;
  const match = text.match(/(?:qty\s*in\s*pack|in\s*pack|w\s*opakowaniu)\s*:?\s*(\d+)\s*(?:pcs?|psc|szt\.?|pieces?)?/i);
  const quantity = Number(match?.[1] || 0);
  return Number.isInteger(quantity) && quantity >= 2 ? quantity : 0;
}
function parseInPackSup(sup) {
  if (!sup) return 0;
  const title = cleanText3(sup.getAttribute?.("title"));
  const text = cleanText3(sup.textContent);
  return parseInPackText(`${title} ${text}`);
}

// data/order-view.js
var ORDER_RE7 = /^\d{9}$/;
var SEGMENTS = /* @__PURE__ */ new Set(["A1", "A2", "A3"]);
var SELECTORS = AWS_SELECTORS.orderView;
var ORDER_SUMMARY_BLOCK_SELECTOR = ".w-box-content, .w-box";
var TYPE_LABEL_RE = /^(?:B2B|B2C|B2B2|B2G|APRO|B2)$/i;
var CUSTOMER_LINK_RE = /\/customer\/view\/(\d+)/i;
var MAX_WAREHOUSE_LENGTH = 120;
var DELIVERED_DATE_LABELS = Object.freeze([
  "Dostarczono",
  "Delivered",
  "Delivered Date",
  "Data dostarczenia",
  "Zugestellt",
  "Lieferdatum"
]);
var DISPATCHED_DATE_LABELS = Object.freeze([
  "Data Wysy\u0142ki",
  "Wys\u0142ano",
  "Dispatched Date",
  "Dispatched",
  "Shipping Date",
  "Versendet",
  "Versanddatum"
]);
function cleanText4(value) {
  return String(value || "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}
function warehouseCandidate(value, { allowUnprefixed = false } = {}) {
  const text = cleanText4(value);
  if (!text) return "";
  const lower = text.toLocaleLowerCase("pl-PL");
  const indexes = ["warehouse", "magazyn"].map((prefix) => lower.indexOf(prefix)).filter((index) => index >= 0);
  if (!indexes.length) return allowUnprefixed ? text.slice(0, MAX_WAREHOUSE_LENGTH) : "";
  return cleanText4(text.slice(Math.min(...indexes))).slice(0, MAX_WAREHOUSE_LENGTH);
}
function safeCustomerUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(String(value), AWS_ORIGIN);
    return url.origin === AWS_ORIGIN && CUSTOMER_LINK_RE.test(url.pathname) ? url.toString() : "";
  } catch {
    return "";
  }
}
function normalizeSegment(value) {
  const segment = cleanText4(value).toUpperCase();
  return SEGMENTS.has(segment) ? segment : "";
}
function parseSegmentElement(element) {
  const textSegment = normalizeSegment(element?.textContent);
  const classSegment = [...element?.classList || []].map((name) => String(name).match(/^segment-(A[1-3])$/i)?.[1] || "").map(normalizeSegment).find(Boolean) || "";
  const titleSegment = normalizeSegment(String(element?.getAttribute?.("title") || "").match(/^segmentLabelHint(A[1-3])$/i)?.[1] || "");
  const found = [textSegment, classSegment, titleSegment].filter(Boolean);
  return { segment: found[0] || "", conflict: new Set(found).size > 1 };
}
function warehouseFromScope(scope) {
  if (!scope?.querySelectorAll) return "";
  const preferredNodes = [...scope.querySelectorAll(SELECTORS.warehouse)];
  for (const node of preferredNodes) {
    const values = [
      node.getAttribute?.("title"),
      node.getAttribute?.("data-hint"),
      ...[...node.querySelectorAll?.("[title], [data-hint]") || []].flatMap((child) => [child.getAttribute("title"), child.getAttribute("data-hint")])
    ].map(cleanText4).filter(Boolean);
    const explicit = values.map((value) => warehouseCandidate(value)).find(Boolean);
    if (explicit) return explicit;
    const localValue = values.map((value) => warehouseCandidate(value, { allowUnprefixed: true })).find(Boolean);
    if (localValue) return localValue;
    const nodeText = warehouseCandidate(node.textContent, { allowUnprefixed: true });
    if (nodeText) return nodeText;
  }
  const titledNodes = [...scope.querySelectorAll("[title], [data-hint]")];
  for (const node of titledNodes) {
    const explicit = [node.getAttribute("title"), node.getAttribute("data-hint")].map((value) => warehouseCandidate(value)).find(Boolean);
    if (explicit) return explicit;
  }
  return "";
}
function relationHeaderKind(value) {
  const text = cleanText4(value).toLocaleLowerCase("pl-PL");
  if (/(?:^|\s)(?:order\s*id|orderid|sub[ -]?order|initial\s*order|id\s*zam[oó]wienia)(?:\s|$)/.test(text)) {
    return "order";
  }
  if (!/rezerw|reserve/.test(text) && /(?:^|\s)(?:(?:shipping\s+)?warehouse|magazyn(?:\s+wysy[lł]ki)?)(?:\s|$)/.test(text)) {
    return "warehouse";
  }
  return "";
}
function relationTableColumns(table) {
  const rows = [...table?.querySelectorAll?.("tr") || []];
  for (const row of rows) {
    const headers = [...row.querySelectorAll("th, td")].map((cell, index) => ({
      index: Number.isInteger(cell.cellIndex) && cell.cellIndex >= 0 ? cell.cellIndex : index,
      kind: relationHeaderKind(cell.textContent)
    }));
    const orderIndex = headers.find((header) => header.kind === "order")?.index ?? -1;
    const warehouseIndex = headers.find((header) => header.kind === "warehouse")?.index ?? -1;
    if (orderIndex >= 0 && warehouseIndex >= 0) return { orderIndex, warehouseIndex, headerRow: row };
  }
  return { orderIndex: -1, warehouseIndex: -1, headerRow: null };
}
function relationWarehouseValue(cell) {
  const value = warehouseFromScope(cell) || warehouseCandidate(cell?.textContent, { allowUnprefixed: true });
  return /^(?:-|—|–|n\/?a|brak)?$/i.test(cleanText4(value)) ? "" : value;
}
function positiveSpan(cell, attribute) {
  const value = Number.parseInt(cell?.getAttribute?.(attribute) || "1", 10);
  return Number.isInteger(value) && value > 0 ? value : 1;
}
function visualBodyCells(table) {
  const rows = [...table?.querySelectorAll?.("tbody tr") || []].filter((row) => row.closest?.("table") === table);
  const carried = /* @__PURE__ */ new Map();
  const result2 = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const visual = [];
    for (const [column2, entry] of carried) visual[column2] = entry.cell;
    Object.defineProperty(visual, "isVisualGrid", { value: true });
    let column = 0;
    const added = [];
    for (const cell of row.querySelectorAll(":scope > td")) {
      while (visual[column]) column += 1;
      const colspan = positiveSpan(cell, "colspan");
      const rowspan = positiveSpan(cell, "rowspan");
      for (let offset = 0; offset < colspan; offset += 1) {
        const target = column + offset;
        visual[target] = cell;
        if (rowspan > 1) added.push([target, { cell, remaining: rowspan - 1 }]);
      }
      column += colspan;
    }
    result2.set(row, visual);
    for (const [target, entry] of [...carried]) {
      entry.remaining -= 1;
      if (entry.remaining <= 0) carried.delete(target);
    }
    for (const [target, entry] of added) carried.set(target, entry);
  }
  return result2;
}
function relatedOrderWarehouseMap(root) {
  const matches = /* @__PURE__ */ new Map();
  if (!root?.querySelectorAll) return matches;
  for (const table of root.querySelectorAll("table")) {
    const { orderIndex, warehouseIndex, headerRow } = relationTableColumns(table);
    if (orderIndex < 0 || warehouseIndex < 0) continue;
    const visualRows = visualBodyCells(table);
    for (const row of table.querySelectorAll("tr")) {
      if (row === headerRow) continue;
      const cells = visualRows.get(row) || [...row.querySelectorAll("td, th")];
      const cellAt = (index) => cells.isVisualGrid ? cells[index] : cells.find((cell) => cell.cellIndex === index) || cells[index];
      const orderText = cleanText4(cellAt(orderIndex)?.textContent);
      const orderIds = [...new Set(orderText.match(/\d{9}/g) || [])];
      if (orderIds.length !== 1 || !exactOrderIdPattern(orderIds[0]).test(orderText)) continue;
      if (!matches.has(orderIds[0])) matches.set(orderIds[0], []);
      matches.get(orderIds[0]).push(relationWarehouseValue(cellAt(warehouseIndex)));
    }
  }
  return new Map([...matches].map(([orderId, values]) => {
    const distinct = [...new Set(values)];
    return [orderId, {
      matched: true,
      value: distinct.length === 1 ? distinct[0] : "",
      ambiguous: distinct.length > 1
    }];
  }));
}
function extractRelatedOrderWarehouse(root, requestedOrderId) {
  const requested = cleanText4(requestedOrderId);
  if (!ORDER_RE7.test(requested)) return { matched: false, value: "", ambiguous: false };
  return relatedOrderWarehouseMap(root).get(requested) || { matched: false, value: "", ambiguous: false };
}
function inputOrderId(input) {
  return cleanText4(input?.value || input?.getAttribute?.("value"));
}
function exactOrderIdPattern(orderId) {
  return new RegExp(`(^|\\D)${orderId}(?!\\d)`);
}
function orderIdFromOrderViewUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(String(value), AWS_ORIGIN);
    if (url.origin !== AWS_ORIGIN) return "";
    return url.pathname.match(/^\/order\/view\/(\d{9})\/?$/)?.[1] || "";
  } catch {
    return "";
  }
}
function explicitOrderIds(scope) {
  if (!scope?.querySelectorAll) return [];
  const ids = [];
  for (const input of scope.querySelectorAll('input[name="OrderID"], input#OrderID')) {
    const value = inputOrderId(input);
    if (ORDER_RE7.test(value)) ids.push(value);
  }
  for (const node of scope.querySelectorAll("[data-order-id]")) {
    const value = cleanText4(node.getAttribute?.("data-order-id"));
    if (ORDER_RE7.test(value)) ids.push(value);
  }
  for (const node of scope.querySelectorAll('a[href*="/order/view/"], form[action*="/order/view/"]')) {
    const value = orderIdFromOrderViewUrl(node.getAttribute?.("href") || node.getAttribute?.("action"));
    if (value) ids.push(value);
  }
  return [...new Set(ids)];
}
function containsExactOrderId(scope, orderId) {
  if (!ORDER_RE7.test(String(orderId || "")) || !scope) return false;
  if (explicitOrderIds(scope).includes(orderId)) return true;
  return exactOrderIdPattern(orderId).test(cleanText4(scope.textContent));
}
function orderScopeScore(scope, expectedOrderId) {
  if (!scope?.querySelector) return -1;
  let score = 0;
  if (containsExactOrderId(scope, expectedOrderId)) score += 4;
  if (scope.querySelector(SELECTORS.segment)) score += 8;
  if (warehouseFromScope(scope)) score += 8;
  if (scope.querySelector(SELECTORS.safeOrder)) score += 2;
  if (scope.querySelector(SELECTORS.autodocBusiness)) score += 2;
  if (scope.querySelector(SELECTORS.apro)) score += 2;
  if (scope.querySelector(SELECTORS.atdHintProject)) score += 2;
  if (/ID\s*Klienta\s*:?\s*\d+/i.test(cleanText4(scope.textContent))) score += 6;
  return score;
}
function uniqueNodes(nodes) {
  return [...new Set(nodes.filter(Boolean))];
}
function hasSummaryEvidence(scope) {
  if (!scope?.querySelector) return false;
  const text = cleanText4(scope.textContent);
  if (/ID\s*Klienta\s*:?\s*\d+/i.test(text)) return true;
  if (scope.querySelector(SELECTORS.segment)) return true;
  if (warehouseFromScope(scope)) return true;
  if (scope.querySelector(`${SELECTORS.safeOrder}, ${SELECTORS.autodocBusiness}, ${SELECTORS.apro}, ${SELECTORS.atdHintProject}`)) return true;
  return [...scope.querySelectorAll(SELECTORS.labels)].some((node) => TYPE_LABEL_RE.test(cleanText4(node.textContent)));
}
function scopeHasForeignIdentity(scope, expectedOrderId) {
  return explicitOrderIds(scope).some((orderId) => orderId !== expectedOrderId);
}
function deliveryContainersFor(root, expectedOrderId, orderMatched = false) {
  if (!root?.querySelectorAll) return [];
  const strict = [...root.querySelectorAll(SELECTORS.deliveryStrict)];
  const fallback = [...root.querySelectorAll(SELECTORS.deliveryFallback)];
  const all = uniqueNodes([...strict, ...fallback]);
  if (!ORDER_RE7.test(expectedOrderId)) return all;
  const exact = all.filter((node) => cleanText4(node.getAttribute?.("data-order-id")) === expectedOrderId);
  if (exact.length) return exact;
  const foreign = all.some((node) => {
    const value = cleanText4(node.getAttribute?.("data-order-id"));
    return ORDER_RE7.test(value) && value !== expectedOrderId;
  });
  return orderMatched && !foreign ? all.filter((node) => !cleanText4(node.getAttribute?.("data-order-id"))) : [];
}
function contextScopes(context, root) {
  if (!context?.orderMatched) return [];
  return uniqueNodes([...context.fieldScopes || [], root]);
}
function safeContextSummary(context) {
  return {
    status: context.status,
    scopeStrategy: context.scopeStrategy,
    identityStrategy: context.identityStrategy,
    orderMatched: context.orderMatched,
    orderLevelResolved: context.orderLevelResolved,
    summaryResolved: context.summaryResolved,
    shippingResolved: context.shippingResolved,
    flagsResolved: context.flagsResolved,
    contextAmbiguous: context.ambiguous,
    orderInputCount: context.orderInputCount,
    matchingOrderInputCount: context.matchingOrderInputCount,
    foreignOrderInputCount: context.foreignOrderInputCount,
    orderEvidenceCount: context.orderEvidenceCount,
    candidateScopeCount: context.candidateScopeCount
  };
}
function resolveOrderViewContext(root, expectedOrderId = "", { sourceUrl = "" } = {}) {
  const expected = cleanText4(expectedOrderId);
  const inputs = [...root?.querySelectorAll?.('input[name="OrderID"], input#OrderID') || []];
  const inputRecords = inputs.map((input) => ({ input, orderId: inputOrderId(input) }));
  const matchingInputs = ORDER_RE7.test(expected) ? inputRecords.filter((record) => record.orderId === expected) : inputRecords.filter((record) => ORDER_RE7.test(record.orderId));
  const foreignInputs = ORDER_RE7.test(expected) ? inputRecords.filter((record) => ORDER_RE7.test(record.orderId) && record.orderId !== expected) : [];
  const matchingInputScopes = uniqueNodes(matchingInputs.flatMap(({ input }) => [
    input.closest?.(".w-box-content"),
    input.closest?.(".w-box"),
    input.parentElement
  ]));
  const summaryBlocks = [...root?.querySelectorAll?.(ORDER_SUMMARY_BLOCK_SELECTOR) || []];
  const matchingBlocks = ORDER_RE7.test(expected) ? summaryBlocks.filter((scope2) => containsExactOrderId(scope2, expected) && orderScopeScore(scope2, expected) >= 6) : [];
  const orderLinks = [...root?.querySelectorAll?.('a[href*="/order/view/"], form[action*="/order/view/"]') || []];
  const matchingLinks = ORDER_RE7.test(expected) ? orderLinks.filter((node) => orderIdFromOrderViewUrl(node.getAttribute?.("href") || node.getAttribute?.("action")) === expected) : [];
  const linkScopes = uniqueNodes(matchingLinks.flatMap((link) => [
    link.closest?.(".w-box-content"),
    link.closest?.(".w-box"),
    link.parentElement
  ]));
  const dataOrderNodes = [...root?.querySelectorAll?.("[data-order-id]") || []];
  const matchingDataNodes = ORDER_RE7.test(expected) ? dataOrderNodes.filter((node) => cleanText4(node.getAttribute?.("data-order-id")) === expected) : [];
  const sourceOrderId = orderIdFromOrderViewUrl(sourceUrl);
  const sourceUrlProvided = Boolean(cleanText4(sourceUrl));
  const sourceMatches = ORDER_RE7.test(expected) && sourceOrderId === expected;
  const bodyHasExpected = ORDER_RE7.test(expected) && containsExactOrderId(root?.body || root?.documentElement || root, expected);
  const orderEvidenceCount = matchingInputs.length + matchingLinks.length + matchingDataNodes.length + Number(sourceMatches) + Number(bodyHasExpected);
  const orderMatched = ORDER_RE7.test(expected) ? orderEvidenceCount > 0 : matchingInputs.length > 0;
  const semanticBlocks = orderMatched ? summaryBlocks.filter((scope2) => hasSummaryEvidence(scope2) && !scopeHasForeignIdentity(scope2, expected)) : [];
  const semanticRoot = orderMatched && semanticBlocks.length === 0 && hasSummaryEvidence(root) ? [root] : [];
  const candidateScopes = uniqueNodes([
    ...matchingInputScopes,
    ...matchingBlocks,
    ...linkScopes,
    ...semanticBlocks,
    ...semanticRoot
  ]).sort((left, right) => orderScopeScore(right, expected) - orderScopeScore(left, expected));
  const foreignIds = /* @__PURE__ */ new Set([
    ...foreignInputs.map((record) => record.orderId),
    ...dataOrderNodes.map((node) => cleanText4(node.getAttribute?.("data-order-id"))).filter((value) => ORDER_RE7.test(value) && value !== expected),
    ...orderLinks.map((node) => orderIdFromOrderViewUrl(node.getAttribute?.("href") || node.getAttribute?.("action"))).filter((value) => value && value !== expected)
  ]);
  const sourceMismatch = sourceUrlProvided && sourceOrderId !== expected;
  const mismatch = ORDER_RE7.test(expected) && (sourceMismatch || !orderMatched && foreignIds.size > 0);
  const ambiguous = candidateScopes.length > 1 && orderScopeScore(candidateScopes[0], expected) === orderScopeScore(candidateScopes[1], expected);
  const summaryResolved = orderMatched && (semanticBlocks.length > 0 || semanticRoot.length > 0);
  const shippingResolved = deliveryContainersFor(root, expected, orderMatched).length > 0;
  let identityStrategy = "";
  if (sourceMatches) identityStrategy = "response-url";
  else if (matchingInputs.length) identityStrategy = "order-input";
  else if (matchingDataNodes.length) identityStrategy = "data-order-id";
  else if (matchingLinks.length) identityStrategy = "order-link";
  else if (bodyHasExpected) identityStrategy = "exact-text";
  let scope = candidateScopes[0] || root;
  let scopeStrategy = "unverified-root";
  if (matchingInputScopes.includes(scope)) scopeStrategy = "matching-input";
  else if (matchingBlocks.includes(scope)) scopeStrategy = "matching-block";
  else if (linkScopes.includes(scope)) scopeStrategy = "matching-link";
  else if (semanticBlocks.includes(scope)) scopeStrategy = "semantic-block";
  else if (semanticRoot.includes(scope)) scopeStrategy = "semantic-root";
  else if (orderMatched) scopeStrategy = "root-evidence";
  if (mismatch) {
    scope = null;
    scopeStrategy = "mismatch";
  }
  return {
    expectedOrderId: expected,
    scope,
    status: mismatch ? "mismatch" : ambiguous ? "ambiguous" : orderMatched ? "resolved" : "unresolved",
    scopeStrategy,
    identityStrategy,
    orderMatched,
    summaryResolved,
    shippingResolved,
    flagsResolved: summaryResolved,
    orderLevelResolved: orderMatched && summaryResolved && shippingResolved,
    mismatch,
    ambiguous,
    orderInputCount: inputs.length,
    matchingOrderInputCount: matchingInputs.length,
    foreignOrderInputCount: foreignIds.size,
    orderEvidenceCount,
    candidateScopeCount: candidateScopes.length,
    fieldScopes: uniqueNodes([...candidateScopes, ...semanticBlocks, ...semanticRoot])
  };
}
function extractCustomerSegment(root, expectedOrderId = "", resolvedContext = null) {
  const empty = { segment: "", segmentResolved: false, segmentFound: false, segmentConflict: false, segmentSource: "" };
  if (!root?.querySelectorAll) return empty;
  const context = resolvedContext || resolveOrderViewContext(root, expectedOrderId);
  if (context.mismatch || ORDER_RE7.test(expectedOrderId) && !context.orderMatched) return empty;
  const candidates = uniqueNodes(contextScopes(context, root).flatMap((scope) => [...scope.querySelectorAll(SELECTORS.segment)])).map(parseSegmentElement);
  const valid = candidates.filter((candidate) => candidate.segment);
  const segment = valid[0]?.segment || "";
  return {
    segment,
    segmentResolved: context.summaryResolved || !ORDER_RE7.test(expectedOrderId) && candidates.length > 0,
    segmentFound: Boolean(segment),
    segmentConflict: Boolean(valid[0]?.conflict || new Set(valid.map((candidate) => candidate.segment)).size > 1),
    segmentSource: context.orderMatched || segment ? "order-view-dom" : ""
  };
}
function atdPlatformFromMarker(value) {
  const marker = cleanText4(value).toLowerCase();
  if (!marker.includes("atd")) return "";
  if (marker.includes("android")) return "android";
  if (marker.includes("ios")) return "ios";
  if (marker.includes("matd") || marker.includes("mobile")) return "mobile";
  return "web";
}
function extractOrderFlags(root, expectedOrderId = "", resolvedContext = null) {
  const context = resolvedContext || resolveOrderViewContext(root, expectedOrderId);
  if (context.mismatch || ORDER_RE7.test(expectedOrderId) && !context.orderMatched) {
    return { safeOrder: false, autodocBusiness: false, apro: false, atd: false, atdPlatform: "", atdConflict: false };
  }
  const scopes = contextScopes(context, root);
  const exact = (selector, label) => scopes.some((scope) => [...scope.querySelectorAll(selector)].some((node) => cleanText4(node.textContent).toUpperCase() === label));
  const atdPlatforms = [...new Set(uniqueNodes(scopes.flatMap((scope) => [
    ...scope.querySelectorAll(SELECTORS.atdAnyProject)
  ])).map((node) => atdPlatformFromMarker(`${node.getAttribute?.("data-hint") || ""} ${node.textContent || ""}`)).filter(Boolean))];
  return {
    safeOrder: exact(SELECTORS.safeOrder, "SO"),
    autodocBusiness: exact(SELECTORS.autodocBusiness, "AB"),
    apro: exact(SELECTORS.apro, "A-PRO"),
    atd: atdPlatforms.length > 0,
    atdPlatform: atdPlatforms[0] || "",
    atdConflict: atdPlatforms.length > 1
  };
}
function extractCustomerInfo(root, expectedOrderId = "", resolvedContext = null) {
  const context = resolvedContext || resolveOrderViewContext(root, expectedOrderId);
  const segment = extractCustomerSegment(root, expectedOrderId, context);
  if (ORDER_RE7.test(expectedOrderId) && !context.orderMatched) {
    return {
      customerId: "",
      customerUrl: "",
      ...segment,
      type: "",
      magazynShip: ""
    };
  }
  const scopes = contextScopes(context, root);
  const customerScope = scopes.find((scope) => /ID\s*Klienta\s*:?\s*\d+/i.test(cleanText4(scope.textContent))) || root;
  const textCustomerId = cleanText4(customerScope?.textContent).match(/ID\s*Klienta\s*:?\s*([0-9]+)/i)?.[1] || "";
  const customerLinks = uniqueNodes(scopes.flatMap((scope) => [...scope.querySelectorAll('a[href*="/customer/view/"]')])).concat([...root?.querySelectorAll?.('a[href*="/customer/view/"]') || []]);
  const matchingLink = textCustomerId ? customerLinks.find((node) => CUSTOMER_LINK_RE.exec(String(node.getAttribute?.("href") || ""))?.[1] === textCustomerId) : customerLinks[0];
  const customerId = textCustomerId || String(matchingLink?.getAttribute?.("href") || "").match(CUSTOMER_LINK_RE)?.[1] || "";
  const customerLink = matchingLink || (customerId ? customerLinks.find((node) => CUSTOMER_LINK_RE.exec(String(node.getAttribute?.("href") || ""))?.[1] === customerId) : null);
  const badges = uniqueNodes(scopes.flatMap((scope) => [...scope.querySelectorAll(SELECTORS.labels)])).map((node) => cleanText4(node.textContent)).filter(Boolean);
  const type = badges.find((value) => TYPE_LABEL_RE.test(value)) || "";
  const magazynShip = scopes.map(warehouseFromScope).find(Boolean) || "";
  return {
    customerId,
    customerUrl: safeCustomerUrl(customerLink?.href || customerLink?.getAttribute?.("href")),
    ...segment,
    type,
    magazynShip
  };
}
function normalizeDeliveryDate(value) {
  const text = cleanText4(value);
  const eu = text.match(/\b(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?\b/);
  const iso = !eu ? text.match(/\b(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?\b/) : null;
  if (!eu && !iso) return null;
  const year = eu ? eu[3] : iso[1];
  const month = eu ? eu[2] : iso[2];
  const day = eu ? eu[1] : iso[3];
  const hour = String((eu ? eu[4] : iso[4]) || 0).padStart(2, "0");
  const minute = String((eu ? eu[5] : iso[5]) || 0).padStart(2, "0");
  return {
    raw: `${day}.${month}.${year} ${hour}:${minute}`,
    normalized: `${year}-${month}-${day} ${hour}:${minute}`,
    time: Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
  };
}
function valueAfterLabelInText(raw, label) {
  const text = cleanText4(raw);
  const escaped = String(label || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`(?:^|\\s)${escaped}\\s*:?\\s*(?:[^\\d]{0,80}?)(\\d{2}\\.\\d{2}\\.\\d{4}(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?)?|\\d{4}-\\d{2}-\\d{2}(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?)?)`, "i"));
  return match?.[1] || "";
}
function dataTextValueByLabel(scope, label) {
  if (!scope?.querySelectorAll) return "";
  const target = cleanText4(label).replace(/:$/, "").toLowerCase();
  if (!target) return "";
  for (const node of scope.querySelectorAll("div.data-text")) {
    const marker = node.querySelector("strong, b, label");
    const markerText = cleanText4(marker?.textContent).replace(/:$/, "").toLowerCase();
    if (markerText !== target) continue;
    const value = valueAfterLabelInText(node.textContent, label);
    if (value) return value;
    const clone = node.cloneNode(true);
    clone.querySelector("strong, b, label")?.remove();
    const fromClone = cleanText4(clone.textContent).replace(/^[:\s-]+/, "");
    if (fromClone) return fromClone;
  }
  const markers = [...scope.querySelectorAll("strong, b, label")].filter((node) => cleanText4(node.textContent).replace(/:$/, "").toLowerCase() === target);
  for (const marker of markers) {
    const host = marker.closest?.("div.data-text") || marker.parentElement || marker;
    const value = valueAfterLabelInText(host.textContent, label);
    if (value) return value;
  }
  return valueAfterLabelInText(scope.textContent, label);
}
function deliveryDateByLabels(scope, labels) {
  for (const label of labels) {
    const value = dataTextValueByLabel(scope, label);
    const parsed = normalizeDeliveryDate(value);
    if (parsed) return parsed;
  }
  return null;
}
function deliveryResult(entries, dateKind, resolved) {
  const sorted = [...entries].sort((a, b) => a.time - b.time);
  return {
    oldestDeliveredAt: sorted[0]?.raw || "",
    oldestDeliveredAtNormalized: sorted[0]?.normalized || "",
    dateKind: sorted.length ? dateKind : "",
    entries: sorted.map(({ raw, normalized }) => ({ raw, normalized })),
    resolved
  };
}
function extractOrderDelivery(root, expectedOrderId = "", resolvedContext = null) {
  const empty = {
    oldestDeliveredAt: "",
    oldestDeliveredAtNormalized: "",
    dateKind: "",
    entries: [],
    resolved: false
  };
  if (!root?.querySelectorAll) return empty;
  const context = resolvedContext || resolveOrderViewContext(root, expectedOrderId);
  const containers = deliveryContainersFor(root, expectedOrderId, context.orderMatched);
  const deliveredEntries = [];
  const dispatchedEntries = [];
  for (const container of containers) {
    const packages = [...container.querySelectorAll(SELECTORS.deliveryPackage)];
    for (const scope of packages.length ? packages : [container]) {
      const delivered = deliveryDateByLabels(scope, DELIVERED_DATE_LABELS);
      if (delivered) deliveredEntries.push(delivered);
      const dispatched = deliveryDateByLabels(scope, DISPATCHED_DATE_LABELS);
      if (dispatched) dispatchedEntries.push(dispatched);
    }
  }
  return deliveredEntries.length ? deliveryResult(deliveredEntries, "delivered", containers.length > 0) : deliveryResult(dispatchedEntries, "dispatched", containers.length > 0);
}
function decodeHtmlEntities(value) {
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return String(value || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    const low = entity.toLowerCase();
    if (low.startsWith("#x")) return String.fromCodePoint(Number.parseInt(low.slice(2), 16));
    if (low.startsWith("#")) return String.fromCodePoint(Number.parseInt(low.slice(1), 10));
    return Object.hasOwn(named, low) ? named[low] : match;
  });
}
function rawContent(value) {
  return String(value || "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<(?:script|style|noscript)\b[\s\S]*?<\/(?:script|style|noscript)>/gi, " ");
}
function rawText(value) {
  return cleanText4(decodeHtmlEntities(rawContent(value).replace(/<[^>]+>/g, " ")));
}
function rawAttributeValues(html, attribute) {
  const escaped = String(attribute).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const values = [];
  const pattern = new RegExp(`\\b${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "gi");
  for (const match of rawContent(html).matchAll(pattern)) values.push(decodeHtmlEntities(match[1] ?? match[2] ?? ""));
  return values;
}
function rawElementTextByHint(html, hint) {
  const escaped = String(hint).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<([a-z][\\w:-]*)\\b[^>]*\\bdata-hint\\s*=\\s*["']${escaped}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, "i");
  return rawText(rawContent(html).match(pattern)?.[2] || "");
}
function rawAtdProjectMarkers(html) {
  const markers = [];
  for (const match of rawContent(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attributes = match[1] || "";
    const classes = rawAttributeValues(attributes, "class").flatMap((value) => value.split(/\s+/));
    if (!classes.some((className) => className.toLowerCase() === "project_link")) continue;
    const hint = rawAttributeValues(attributes, "data-hint")[0] || "";
    const marker = `${hint} ${rawText(match[2])}`;
    if (atdPlatformFromMarker(marker)) markers.push(marker);
  }
  return markers;
}
function rawMetadataFromHtml(rawHtml, expectedOrderId) {
  const content = rawContent(rawHtml);
  if (!content) return null;
  const visible2 = rawText(content);
  const customerHref = content.match(/href\s*=\s*["']([^"']*\/customer\/view\/(\d+)[^"']*)["']/i);
  const textCustomerId = visible2.match(/ID\s*Klienta\s*:?\s*(\d+)/i)?.[1] || "";
  const customerId = textCustomerId || customerHref?.[2] || "";
  const customerUrl = safeCustomerUrl(customerHref?.[1]);
  const classValues = rawAttributeValues(content, "class");
  const titleValues = rawAttributeValues(content, "title");
  const segmentFromClass = classValues.flatMap((value) => value.split(/\s+/)).map((value) => normalizeSegment(value.match(/^segment-(A[1-3])$/i)?.[1] || "")).find(Boolean) || "";
  const segmentFromTitle = titleValues.map((value) => normalizeSegment(value.match(/^segmentLabelHint(A[1-3])$/i)?.[1] || "")).find(Boolean) || "";
  const segmentValues = [segmentFromClass, segmentFromTitle].filter(Boolean);
  const segment = segmentValues[0] || "";
  let type = "";
  const labelPattern = /<(?:span|div)\b[^>]*class\s*=\s*["'][^"']*\blabel\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div)>/gi;
  for (const match of content.matchAll(labelPattern)) {
    const value = rawText(match[1]);
    if (TYPE_LABEL_RE.test(value)) {
      type = value;
      break;
    }
  }
  const warehouse = [
    ...rawAttributeValues(content, "title"),
    ...rawAttributeValues(content, "data-hint")
  ].map((value) => warehouseCandidate(value)).find(Boolean) || "";
  const safeOrderMarker = rawAttributeValues(content, "data-hint").includes("Bezpieczne zam\xF3wienie / dostawa / SO");
  const safeOrder = safeOrderMarker && rawElementTextByHint(content, "Bezpieczne zam\xF3wienie / dostawa / SO").toUpperCase() === "SO";
  const autodocBusinessMarker = rawAttributeValues(content, "data-hint").includes("Autodoc Business");
  const autodocBusiness = autodocBusinessMarker && rawElementTextByHint(content, "Autodoc Business").toUpperCase() === "AB";
  const aproMarker = rawAttributeValues(content, "data-hint").includes("A-PRO");
  const apro = aproMarker && rawElementTextByHint(content, "A-PRO").toUpperCase() === "A-PRO";
  const atdPlatforms = [...new Set(rawAtdProjectMarkers(content).map(atdPlatformFromMarker).filter(Boolean))];
  const deliveryTags = [...content.matchAll(/<[^>]*class\s*=\s*["'][^"']*\borderDeliveryList\b[^"']*["'][^>]*>/gi)].map((match) => match[0]);
  const taggedDeliveryIds = deliveryTags.map((tag) => tag.match(/data-order-id\s*=\s*["'](\d{9})["']/i)?.[1] || "").filter(Boolean);
  const deliveryAllowed = deliveryTags.length > 0 && (!taggedDeliveryIds.length || taggedDeliveryIds.includes(expectedOrderId));
  const deliveryEntries = [];
  const dispatchEntries = [];
  if (deliveryAllowed) {
    const collectDates = (labels, target) => {
      const alternatives = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((left, right) => right.length - left.length).join("|");
      const pattern = new RegExp(`(?:${alternatives})\\s*:?\\s*(?:[^\\d]{0,80}?)(\\d{2}\\.\\d{2}\\.\\d{4}(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?)?|\\d{4}-\\d{2}-\\d{2}(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?)?)`, "gi");
      for (const match of visible2.matchAll(pattern)) {
        const parsed = normalizeDeliveryDate(match[1]);
        if (parsed && !target.some((entry) => entry.normalized === parsed.normalized)) target.push(parsed);
      }
    };
    collectDates(DELIVERED_DATE_LABELS, deliveryEntries);
    collectDates(DISPATCHED_DATE_LABELS, dispatchEntries);
    for (const entries of [deliveryEntries, dispatchEntries]) {
      entries.sort((left, right) => left.time - right.time);
    }
  }
  const selectedEntries = deliveryEntries.length ? deliveryEntries : dispatchEntries;
  const dateKind = deliveryEntries.length ? "delivered" : dispatchEntries.length ? "dispatched" : "";
  const knownFlagMarker = safeOrderMarker || autodocBusinessMarker || aproMarker || atdPlatforms.length > 0;
  return {
    customer: {
      customerId,
      customerUrl,
      segment,
      segmentFound: Boolean(segment),
      segmentConflict: new Set(segmentValues).size > 1,
      type,
      magazynShip: warehouse
    },
    flags: {
      safeOrder,
      autodocBusiness,
      apro,
      atd: atdPlatforms.length > 0,
      atdPlatform: atdPlatforms[0] || "",
      atdConflict: new Set(atdPlatforms).size > 1
    },
    orderDelivery: {
      oldestDeliveredAt: selectedEntries[0]?.raw || "",
      oldestDeliveredAtNormalized: selectedEntries[0]?.normalized || "",
      dateKind,
      entries: selectedEntries.map(({ raw, normalized }) => ({ raw, normalized })),
      resolved: deliveryAllowed
    },
    summaryEvidence: Boolean(customerId || customerUrl || segment || type || warehouse || knownFlagMarker)
  };
}
function headerMap(table) {
  const headers = [...table.querySelectorAll("thead th")].map((node, index) => ({
    text: cleanText4(node.textContent),
    low: cleanText4(node.textContent).toLowerCase(),
    className: String(node.className || "").toLowerCase(),
    cellIndex: Number.isInteger(node.cellIndex) ? node.cellIndex : index
  }));
  const find = ({ classes = [], patterns = [], exclude = [] }) => headers.findIndex((header) => {
    if (exclude.some((pattern) => pattern.test(header.low))) return false;
    return classes.some((pattern) => pattern.test(header.className)) || patterns.some((pattern) => pattern.test(header.low));
  });
  return {
    headers,
    subOrderId: find({ patterns: [/^sub[ -]?order(?:\s*id)?(?:\b|$)/], exclude: [/order\s*product/] }),
    orderProductId: find({
      classes: [/col_orderproductid/],
      patterns: [/order\s*product|pozycj|opid/],
      exclude: [/^sub[ -]?order(?:\s*id)?(?:\b|$)/]
    }),
    productId: find({ classes: [/col_articleid/], patterns: [/id\s*artyku[lł]u/], exclude: [/samochodu/] }),
    article: find({ classes: [/col_articleno/], patterns: [/nr\s*artyku[lł]u/] }),
    qty: find({ classes: [/col_quantity/], patterns: [/^ilo[sś][cć]$|qty|quantity/] }),
    buyPlan: find({
      classes: [/buy.?plan|plan.?purchase|purchase.?plan/],
      patterns: [/cena\s*planu\s*zakupu|plan\s*zakupu|buy\s*plan|purchase\s*plan/],
      exclude: [/sprzeda|sell|brutto|gross|vat|netto|net/]
    }),
    returnReason: find({ patterns: [/przyczyna\s*zwrotu|return\s*reason/] }),
    total: find({ patterns: [/ca[lł]kow|total|suma/] })
  };
}
function cellFor(cells, columns, key) {
  const headerIndex = columns[key];
  if (!Number.isInteger(headerIndex) || headerIndex < 0) return null;
  const expectedCellIndex = columns.headers[headerIndex]?.cellIndex;
  if (Number.isInteger(expectedCellIndex)) {
    if (cells.isVisualGrid) return cells[expectedCellIndex] || null;
    const exact = cells.find((cell) => Number.isInteger(cell.cellIndex) && cell.cellIndex === expectedCellIndex);
    if (exact) return exact;
    if (cells[expectedCellIndex]) return cells[expectedCellIndex];
  }
  return cells[headerIndex] || null;
}
function inPackFromCell(cell) {
  for (const sup of cell?.querySelectorAll?.("sup") || []) {
    const value = parseInPackSup(sup);
    if (value) return value;
  }
  return 0;
}
function moneyFromCell(cell) {
  if (!cell) return "";
  const nestedValues = [...cell.querySelectorAll?.("[data-buy-plan], [data-order-value], [data-value], input[value]") || []].flatMap((node) => [
    node.getAttribute?.("data-buy-plan"),
    node.getAttribute?.("data-order-value"),
    node.getAttribute?.("data-value"),
    node.value,
    node.getAttribute?.("value")
  ]);
  const candidates = [
    cell.getAttribute?.("data-buy-plan"),
    cell.getAttribute?.("data-order-value"),
    cell.getAttribute?.("data-value"),
    cell.dataset?.buyPlan,
    cell.dataset?.orderValue,
    cell.dataset?.value,
    ...nestedValues,
    ...[...cell.querySelectorAll?.("abbr[title]") || []].map((node) => node.getAttribute("title")),
    cell.textContent
  ];
  for (const candidate of candidates) {
    const raw = cleanText4(candidate).match(/-?\d[\d\s.'’]*(?:[.,]\d+)?/)?.[0] || "";
    if (!raw) continue;
    const compact = raw.replace(/[\s'’]/g, "");
    const comma = compact.lastIndexOf(",");
    const dot = compact.lastIndexOf(".");
    const decimalIndex = Math.max(comma, dot);
    let normalized = compact;
    if (comma >= 0 && dot >= 0) {
      const decimal = compact[decimalIndex];
      normalized = compact.replace(decimal === "," ? /\./g : /,/g, "").replace(decimal, ".");
    } else if (decimalIndex >= 0) {
      normalized = `${compact.slice(0, decimalIndex).replace(/[.,]/g, "")}.${compact.slice(decimalIndex + 1)}`;
    }
    if (Number.isFinite(Number(normalized))) return normalized;
  }
  return "";
}
function buyPlanCellFromRow(row, mappedCell) {
  if (mappedCell) return mappedCell;
  const exact = row?.querySelector?.(
    'td.col_buyPlan, td[class*="buy-plan" i], td[class*="buyplan" i], td[data-buy-plan], td [data-buy-plan]'
  );
  return exact?.closest?.("td") || exact || null;
}
function productIdFromRow(row, cell) {
  const scopes = [cell, row].filter(Boolean);
  for (const scope of scopes) {
    const link = scope.querySelector?.(SELECTORS.productLink);
    const fromLink = String(link?.getAttribute("href") || "").match(/\/products\/view\/(\d{5,10})\b/)?.[1] || "";
    if (fromLink) return fromLink;
    const dataNode = scope.matches?.("[data-product-id]") ? scope : scope.querySelector?.("[data-product-id]");
    const fromButton = cleanText4(dataNode?.getAttribute("data-product-id"));
    if (/^\d{5,10}$/.test(fromButton)) return fromButton;
  }
  const rowButton = cleanText4(row?.querySelector?.("button[data-product-id]")?.getAttribute("data-product-id"));
  if (/^\d{5,10}$/.test(rowButton)) return rowButton;
  const numericCandidates = (cleanText4(cell?.textContent).match(/\b\d{5,10}\b/g) || []).filter((value) => !/^0\d{4,}$/.test(value)).sort((left, right) => left.length - right.length);
  return numericCandidates[0] || "";
}
function articleFromRow(row, cell) {
  const primaryArticle = (value) => cleanText4(value).replace(/\s*\([^)]*\)\s*$/, "");
  const direct = cell?.querySelector?.('a[target="_blank"][href*="autodoc.pro"]');
  if (primaryArticle(direct?.textContent)) return primaryArticle(direct.textContent);
  const clipboard = cell?.querySelector?.("[data-clipboard-text], [data-article-no]") || row?.querySelector?.("[data-clipboard-text], [data-article-no]");
  const clipboardValue = primaryArticle(
    clipboard?.getAttribute("data-clipboard-text") || clipboard?.getAttribute("data-article-no")
  );
  if (clipboardValue) return clipboardValue;
  if (!cell) return "";
  const clone = cell.cloneNode(true);
  clone.querySelectorAll?.('sup[title*="pack" i], a.copy, .copy').forEach((node) => node.remove());
  return primaryArticle(clone.textContent);
}
function exactOrderIdFromCell(cell) {
  const values = [...new Set(cleanText4(cell?.textContent).match(/\d{9}/g) || [])];
  return values.length === 1 && exactOrderIdPattern(values[0]).test(cleanText4(cell?.textContent)) ? values[0] : "";
}
function subOrderIdFromRow(row, cell) {
  const fromText = exactOrderIdFromCell(cell);
  if (fromText) return fromText;
  const attributed = [row, cell, ...cell?.querySelectorAll?.("[data-sub-order-id], [data-suborder-id]") || []].flatMap((node) => [
    node?.getAttribute?.("data-sub-order-id"),
    node?.getAttribute?.("data-suborder-id")
  ]).map(cleanText4).filter((value) => ORDER_RE7.test(value));
  if (new Set(attributed).size === 1) return attributed[0];
  const linked = [...cell?.querySelectorAll?.('a[href*="/order/view/"]') || []].map((node) => orderIdFromOrderViewUrl(node.getAttribute("href"))).filter(Boolean);
  return new Set(linked).size === 1 ? linked[0] : "";
}
function extractOrderItems(root, expectedOrderId = "", rootWarehouse = "", {
  allowOrderWideRootWarehouse = true
} = {}) {
  const table = root?.querySelector?.(SELECTORS.productsTable) || [...root?.querySelectorAll?.("table") || []].find((candidate) => /ID\s*Artyku[lł]u/i.test(candidate.textContent) && /Nr\s*artyku[lł]u/i.test(candidate.textContent));
  if (!table) return [];
  const columns = headerMap(table);
  const relatedWarehouses = relatedOrderWarehouseMap(root);
  const visualRows = visualBodyCells(table);
  const orderWideRootWarehouse = Boolean(
    allowOrderWideRootWarehouse && ORDER_RE7.test(expectedOrderId) && cleanText4(rootWarehouse)
  );
  return [...table.querySelectorAll("tbody tr")].map((row) => {
    const cells = visualRows.get(row) || [...row.querySelectorAll("td")];
    const at = (key) => cellFor(cells, columns, key);
    const parsedSubOrderId = subOrderIdFromRow(row, at("subOrderId"));
    const subOrderId = orderWideRootWarehouse ? expectedOrderId : parsedSubOrderId;
    const orderProductId = cleanText4(row.getAttribute("data-product-id") || row.dataset?.productId || at("orderProductId")?.textContent);
    const relatedWarehouse = subOrderId ? relatedWarehouses.get(subOrderId) : null;
    const rootWarehouseResolved = Boolean(
      cleanText4(rootWarehouse) && (orderWideRootWarehouse || subOrderId === expectedOrderId)
    );
    const warehouseResolved = rootWarehouseResolved || Boolean(relatedWarehouse?.matched && !relatedWarehouse.ambiguous && relatedWarehouse.value);
    const warehouse = rootWarehouseResolved ? cleanText4(rootWarehouse).slice(0, MAX_WAREHOUSE_LENGTH) : warehouseResolved ? relatedWarehouse.value : "";
    const warehouseSource = rootWarehouseResolved ? "order-view-summary" : warehouseResolved ? "order-relations-exact" : "";
    const productId = productIdFromRow(row, at("productId"));
    const article = articleFromRow(row, at("article")) || (productId ? `ID ${productId}` : "");
    const qty = Number(cleanText4(at("qty")?.textContent || row.getAttribute("data-quantity")).match(/\d+/)?.[0] || 0);
    const buyPlanCell = buyPlanCellFromRow(row, at("buyPlan"));
    const buyPlanPrice = moneyFromCell(buyPlanCell);
    const returnReason = cleanText4(at("returnReason")?.textContent);
    const warranty = emptyItemWarranty();
    const isDrop = [...row.querySelectorAll(SELECTORS.labels)].some((node) => cleanText4(node.textContent).toLowerCase() === "drop");
    const payment = row.querySelector?.("a.payment-in-order[data-sum]");
    const lineTotal = moneyFromCell(at("total")) || moneyFromCell(payment);
    const currency = "EUR";
    return {
      rma: "",
      ppc: "",
      subOrderId,
      orderProductId,
      article,
      qty,
      productId,
      productIdVerified: Boolean(productId),
      warehouse,
      warehouseResolved,
      warehouseSource,
      productIdSource: productId ? "order-view" : "",
      buyPlanPrice,
      returnReason,
      lineTotal,
      currency,
      inPack: inPackFromCell(at("article")),
      warranty,
      isWarranty: warranty.active,
      isDrop,
      photos: [],
      photosResolved: false,
      photosSource: "",
      photosLoadState: productId ? "pending" : "unavailable",
      photosExpectedCount: 0,
      photosLoadedCount: 0,
      photosLoadError: "",
      ...extractPlcItemFacts(row)
    };
  }).filter((item) => item.article || item.productId);
}
function extractReturnState(root) {
  const returnCreated = Boolean(root?.querySelector?.(SELECTORS.returnState));
  return { returnCreated, resolved: true };
}
function summarizeOrderViewFields(parsed) {
  return {
    customerFound: Boolean(parsed?.customer?.customerId || parsed?.customer?.customerUrl),
    typeFound: Boolean(parsed?.customer?.type),
    segmentFound: Boolean(parsed?.customer?.segment),
    segmentResolved: parsed?.customer?.segmentResolved === true,
    warehouseFound: Boolean(parsed?.customer?.magazynShip),
    deliveryFound: Boolean(parsed?.orderDelivery?.oldestDeliveredAt),
    deliveryEntryCount: Array.isArray(parsed?.orderDelivery?.entries) ? parsed.orderDelivery.entries.length : 0,
    safeOrderFound: parsed?.safeOrder === true,
    autodocBusinessFound: parsed?.autodocBusiness === true,
    atdFound: parsed?.atd === true,
    aproFound: parsed?.apro === true
  };
}
export function parseOrderViewDocument(root, expectedOrderId, {
  onContext = null,
  sourceUrl = "",
  rawHtml = "",
  requestedOrderId = expectedOrderId
} = {}) {
  if (!ORDER_RE7.test(String(expectedOrderId || ""))) throw new TypeError("OrderID must contain nine digits");
  if (!ORDER_RE7.test(String(requestedOrderId || ""))) throw new TypeError("Requested OrderID must contain nine digits");
  const context = resolveOrderViewContext(root, expectedOrderId, { sourceUrl });
  if (context.mismatch) {
    const error = new Error("order/view returned another OrderID");
    error.code = "ORDER_VIEW_ORDER_MISMATCH";
    throw error;
  }
  const rawMetadata = context.orderMatched ? rawMetadataFromHtml(rawHtml, expectedOrderId) : null;
  const domCustomer = extractCustomerInfo(root, expectedOrderId, context);
  const rawCustomer = rawMetadata?.customer || {};
  const customer = {
    ...domCustomer,
    customerId: domCustomer.customerId || rawCustomer.customerId || "",
    customerUrl: domCustomer.customerUrl || rawCustomer.customerUrl || "",
    segment: domCustomer.segment || rawCustomer.segment || "",
    segmentFound: Boolean(domCustomer.segment || rawCustomer.segment),
    segmentConflict: Boolean(domCustomer.segmentConflict || rawCustomer.segmentConflict),
    type: domCustomer.type || rawCustomer.type || "",
    magazynShip: domCustomer.magazynShip || rawCustomer.magazynShip || ""
  };
  const rootWarehouse = customer.magazynShip;
  const canonicalized = requestedOrderId !== expectedOrderId;
  const requestedWarehouse = canonicalized ? extractRelatedOrderWarehouse(root, requestedOrderId) : { matched: Boolean(customer.magazynShip), value: customer.magazynShip, ambiguous: false };
  if (canonicalized) customer.magazynShip = requestedWarehouse.matched && !requestedWarehouse.ambiguous ? requestedWarehouse.value : "";
  customer.warehouseResolved = canonicalized ? requestedWarehouse.matched && !requestedWarehouse.ambiguous && Boolean(requestedWarehouse.value) : Boolean(customer.magazynShip);
  customer.warehouseSource = canonicalized ? customer.warehouseResolved ? "order-relations-exact" : "" : customer.magazynShip ? "order-view-summary" : "";
  const domFlags = extractOrderFlags(root, expectedOrderId, context);
  const rawFlags = rawMetadata?.flags || {};
  const flags = {
    safeOrder: Boolean(domFlags.safeOrder || rawFlags.safeOrder),
    autodocBusiness: Boolean(domFlags.autodocBusiness || rawFlags.autodocBusiness),
    apro: Boolean(domFlags.apro || rawFlags.apro),
    atd: Boolean(domFlags.atd || rawFlags.atd),
    atdPlatform: domFlags.atdPlatform || rawFlags.atdPlatform || "",
    atdConflict: Boolean(domFlags.atdConflict || rawFlags.atdConflict)
  };
  const domDelivery = extractOrderDelivery(root, expectedOrderId, context);
  const rawDelivery = rawMetadata?.orderDelivery;
  const orderDelivery = domDelivery.oldestDeliveredAt || !rawDelivery?.oldestDeliveredAt ? { ...domDelivery, resolved: domDelivery.resolved || rawDelivery?.resolved === true } : { ...rawDelivery, resolved: domDelivery.resolved || rawDelivery.resolved === true };
  const summaryEvidence = Boolean(
    customer.customerId || customer.customerUrl || customer.segmentFound || customer.type || customer.magazynShip || context.summaryResolved || rawMetadata?.summaryEvidence
  );
  const effectiveContext = {
    ...context,
    summaryResolved: context.orderMatched && summaryEvidence,
    shippingResolved: context.orderMatched && orderDelivery.resolved,
    flagsResolved: context.orderMatched && summaryEvidence
  };
  effectiveContext.orderLevelResolved = effectiveContext.orderMatched && effectiveContext.summaryResolved && effectiveContext.shippingResolved && effectiveContext.flagsResolved;
  customer.segmentResolved = effectiveContext.summaryResolved;
  customer.segmentSource = customer.segmentFound ? "order-view-dom" : "";
  const orderWarranty = extractOrderWarranty(root, effectiveContext, expectedOrderId);
  try {
    onContext?.(safeContextSummary(effectiveContext));
  } catch {
  }
  const orderInfoStatus = effectiveContext.orderLevelResolved ? "complete" : "partial";
  return {
    orderId: expectedOrderId,
    customer,
    orderDelivery,
    returnState: extractReturnState(root),
    orderWarranty,
    items: extractOrderItems(root, expectedOrderId, rootWarehouse, {
      allowOrderWideRootWarehouse: !canonicalized
    }),
    orderInfoStatus,
    orderInfoErrorCode: orderInfoStatus === "complete" ? "" : "ORDER_INFO_INCOMPLETE",
    ...flags
  };
}

// data/products.js
var PRODUCT_RE3 = /^\d{5,10}$/;
var SELECTORS2 = AWS_SELECTORS.productView;
function normalizeThumbUrl(value, expectedProductId, expectedType) {
  try {
    const url = new URL(String(value || ""), AWS_ORIGIN);
    if (url.protocol !== "https:" || url.hostname !== "cdn.pkwteile.de" || url.pathname !== "/thumb") return "";
    const thumbId = url.searchParams.get("_id") || "";
    const match = thumbId.match(/^(\d{5,10})_(\d+)$/);
    if (!match || match[1] !== expectedProductId) return "";
    const type = String(url.searchParams.get("typ") || "").toLowerCase();
    if (type !== expectedType) return "";
    const normalized = new URL("https://cdn.pkwteile.de/thumb");
    normalized.searchParams.set("_id", `${expectedProductId}_${match[2]}`);
    normalized.searchParams.set("lng", url.searchParams.get("lng") || "de");
    normalized.searchParams.set("typ", expectedType);
    return normalized.toString();
  } catch {
    return "";
  }
}
function uniqueUrls2(values, expectedProductId, expectedType) {
  const result2 = [];
  for (const value of values) {
    const normalized = normalizeThumbUrl(value, expectedProductId, expectedType);
    if (normalized && !result2.includes(normalized)) result2.push(normalized);
  }
  return result2;
}
function urlsFromGallery(gallery, expectedProductId, expectedType) {
  const values = [];
  for (const node of gallery?.querySelectorAll?.(SELECTORS2.galleryMedia) || []) {
    for (const attribute of ["src", "data-src", "href", "data-original", "data-zoom-image"]) {
      const value = node.getAttribute?.(attribute);
      if (value) values.push(value);
    }
  }
  return uniqueUrls2(values, expectedProductId, expectedType);
}
function urlsFromDocumentText(root, expectedProductId, expectedType) {
  const html = String(root?.documentElement?.innerHTML || root?.innerHTML || "").replace(/&amp;/gi, "&").replace(/\\\//g, "/");
  if (!html) return [];
  const directUrls = html.match(/(?:https?:\/\/cdn\.pkwteile\.de)?\/thumb\?[^"'`<>\s\\]+/gi) || [];
  const exactUrls = uniqueUrls2(directUrls, expectedProductId, expectedType);
  if (exactUrls.length) return exactUrls;
  const mediaIds = /* @__PURE__ */ new Set();
  const escapedProductId = expectedProductId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expression = new RegExp(`_id(?:=|%3D)${escapedProductId}_(\\d+)`, "gi");
  let match;
  while ((match = expression.exec(html)) !== null) {
    const urlToken = html.slice(match.index, Math.min(html.length, match.index + 240)).split(/["'`<>\s\\]/, 1)[0].toLowerCase();
    const expectedMarker = expectedType === "custom" ? /(?:[?&]|&amp;)typ(?:=|%3d)custom(?:&|$)/ : /(?:[?&]|&amp;)typ(?:=|%3d)new_tecdoc(?:&|$)/;
    if (expectedMarker.test(urlToken)) mediaIds.add(match[1]);
  }
  return [...mediaIds].sort((left, right) => Number(left) - Number(right)).map((mediaId) => `https://cdn.pkwteile.de/thumb?_id=${expectedProductId}_${mediaId}&lng=de&typ=${expectedType}`);
}
function isProductCustomGallery(gallery) {
  const host = gallery?.closest?.(SELECTORS2.customContainer);
  const title = cleanText4(host?.querySelector?.(SELECTORS2.customTitle)?.textContent).toLowerCase();
  return !title || /zdj[eę]cia produktu|zdjecia produktu|product photo|product image/i.test(title);
}
function inPackFromDocument(root) {
  for (const sup of root?.querySelectorAll?.("sup") || []) {
    const value = parseInPackSup(sup);
    if (value) return value;
  }
  const bodyText = cleanText4(root?.body?.textContent || root?.textContent);
  return parseInPackText(bodyText);
}
export function parseProductDocument(root, expectedProductId) {
  if (!PRODUCT_RE3.test(String(expectedProductId || ""))) throw new TypeError("Invalid Product ID");
  const customRoots = [...root?.querySelectorAll?.(SELECTORS2.customGallery) || []].filter(isProductCustomGallery);
  const customFallback = customRoots.length ? [] : [...root?.querySelectorAll?.(SELECTORS2.customGalleryFallback) || []].filter((gallery) => !gallery.closest(SELECTORS2.excludedGallery));
  const customFromDom = [...customRoots, ...customFallback].flatMap((gallery) => urlsFromGallery(gallery, expectedProductId, "custom"));
  const custom = customFromDom.length ? customFromDom : urlsFromDocumentText(root, expectedProductId, "custom");
  const tecdocFromDom = custom.length ? [] : [...root?.querySelectorAll?.(SELECTORS2.tecdocGallery) || []].flatMap((gallery) => urlsFromGallery(gallery, expectedProductId, "new_tecdoc"));
  const tecdoc = custom.length || tecdocFromDom.length ? tecdocFromDom : urlsFromDocumentText(root, expectedProductId, "new_tecdoc");
  const photos = custom.length ? uniqueUrls2(custom, expectedProductId, "custom") : uniqueUrls2(tecdoc, expectedProductId, "new_tecdoc");
  return {
    productId: expectedProductId,
    productIdVerified: true,
    productIdSource: "product-view",
    photos,
    photosResolved: true,
    photosSource: custom.length ? "custom" : tecdoc.length ? "tecdoc" : "",
    photosLoadState: photos.length ? "ready" : "empty",
    photosExpectedCount: photos.length,
    photosLoadedCount: 0,
    photosLoadError: "",
    inPack: inPackFromDocument(root)
  };
}

// data/ppc-history.js
export function parsePpcHistoryDocument(root, requestedPpc) {
  const table = root?.querySelector?.("table.ppc-history-info");
  if (!table) throw new Error("PPC history table not found");
  const events = [...table.querySelectorAll(AWS_SELECTORS.ppcHistory.rows)].map((row) => {
    const cells = [...row.querySelectorAll(AWS_SELECTORS.ppcHistory.cells)];
    if (cells.length < 6) return null;
    const orderId = cleanText4(cells[3].textContent);
    return {
      action: cleanText4(cells[0].textContent),
      location: cleanText4(cells[1].textContent),
      dateRaw: cleanText4(cells[2].textContent),
      orderId: /^\d{9}$/.test(orderId) ? orderId : null,
      user: cleanText4(cells[4].textContent),
      hasNotice: Boolean(cleanText4(cells[5].textContent))
    };
  }).filter(Boolean);
  const allOrderIds = [...new Set(events.map((event) => event.orderId).filter(Boolean))];
  const soldOrderIds = [...new Set(events.filter((event) => event.action.toLocaleLowerCase("pl") === "sprzedany").map((event) => event.orderId).filter(Boolean))];
  return { requestedPpc, events, allOrderIds, soldOrderIds, salesCount: allOrderIds.length, confirmedSalesCount: soldOrderIds.length };
}
