// Rows of the Store Return results table (/store/retoure). Columns are recognised by header text,
// as in AWS Helper (docs/AWS-INTEGRATION.md §2); only fields needed to find the claimed item are read.
var HEADER_KINDS = Object.freeze([
  ["ppc", /^ppc\b/],
  ["rma", /rma|reklamac/],
  ["article", /nr\s*artyku|article/],
  ["qty", /ilo[sś]|qty|quantity/],
  ["orderId", /id\s*zam|order\s*id/],
  ["reason", /pow[oó]d|reason|przyczyn/],
  ["status", /^status/]
]);
var ORDER_RE = /^\d{9}$/;
var PRODUCT_RE = /^\d{5,10}$/;
var MAX_TEXT = 200;

function cleanText(value) {
  return String(value ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

function headerColumns(table) {
  const headerRow = table.querySelector("thead tr") || [...table.querySelectorAll("tr")].find((row) => row.querySelector(":scope > th"));
  const columns = {};
  if (!headerRow) return { columns, headerRow: null };
  [...headerRow.querySelectorAll(":scope > th, :scope > td")].forEach((cell, index) => {
    const text = cleanText(cell.textContent).toLowerCase();
    for (const [kind, pattern] of HEADER_KINDS) {
      if (!(kind in columns) && pattern.test(text)) {
        columns[kind] = index;
        break;
      }
    }
  });
  return { columns, headerRow };
}

function ppcTokens(values) {
  const tokens = new Set();
  for (const value of values) {
    for (const match of String(value || "").matchAll(/(?:^|\D)(\d{10,20})R?(?![0-9A-Z])/gi)) tokens.add(match[1]);
  }
  return [...tokens];
}

function orderIdFromRow(row, cell) {
  const fromCell = [...new Set(cleanText(cell?.textContent).match(/\d{9}/g) || [])];
  if (fromCell.length === 1 && ORDER_RE.test(fromCell[0])) return fromCell[0];
  const linked = [...row.querySelectorAll('a[href*="/order/view/"]')].map((link) => String(link.getAttribute("href") || "").match(/\/order\/view\/(\d{9})(?!\d)/)?.[1]).filter(Boolean);
  if (new Set(linked).size === 1) return linked[0];
  const data = [...row.querySelectorAll("[data-order-id], [data-order]"), row].map((node) => cleanText(node.getAttribute?.("data-order-id") || node.getAttribute?.("data-order"))).filter((value) => ORDER_RE.test(value));
  return new Set(data).size === 1 ? data[0] : "";
}

// Cell by cell: the row's textContent glues neighbouring cells together without a word boundary.
function rmaFromRow(row, cells) {
  const values = [row.getAttribute("data-rma"), ...[...row.querySelectorAll("[data-rma]")].map((node) => node.getAttribute("data-rma")), ...cells.map((cell) => cell.textContent)];
  for (const value of values) {
    const rma = cleanText(value).match(/\bRMA\d{6,}\b/i)?.[0];
    if (rma) return rma.toUpperCase();
  }
  return "";
}

function productIdFromRow(row) {
  const linked = String(row.querySelector('a[href*="/products/view/"]')?.getAttribute("href") || "").match(/\/products\/view\/(\d{5,10})\b/)?.[1] || "";
  if (linked) return linked;
  const data = cleanText(row.querySelector("[data-product-id]")?.getAttribute("data-product-id"));
  return PRODUCT_RE.test(data) ? data : "";
}

function articleFromRow(row, cell) {
  const data = cleanText(row.querySelector("[data-article-no]")?.getAttribute("data-article-no") || row.getAttribute("data-article-no"));
  if (data) return data.slice(0, MAX_TEXT);
  return cleanText(cell?.textContent).replace(/\s*\([^)]*\)\s*$/, "").slice(0, MAX_TEXT);
}

export function parseRetoureSearchRows(root) {
  const result = [];
  for (const table of root?.querySelectorAll?.("table") || []) {
    if (table.closest(".modal")) continue;
    const { columns, headerRow } = headerColumns(table);
    if (!("ppc" in columns) && table.id !== "retoure-table") continue;
    for (const row of table.querySelectorAll("tr")) {
      if (row === headerRow || row.closest("table") !== table || row.querySelector(":scope > th")) continue;
      const cells = [...row.querySelectorAll(":scope > td")];
      if (cells.length < 2) continue;
      const at = (kind) => (kind in columns ? cells[columns[kind]] : null);
      const ppcCell = at("ppc");
      const ppcs = ppcTokens([
        row.getAttribute("data-ppc"),
        ...[...row.querySelectorAll("[data-ppc]")].map((node) => node.getAttribute("data-ppc")),
        ppcCell ? ppcCell.textContent : ""
      ]);
      if (!ppcs.length) continue;
      const qty = Number(cleanText(at("qty")?.textContent || row.querySelector("[data-quantity],[data-qty]")?.getAttribute("data-quantity")).match(/\d+/)?.[0] || 0);
      result.push({
        ppcs,
        rma: rmaFromRow(row, cells),
        orderId: orderIdFromRow(row, at("orderId")),
        productId: productIdFromRow(row),
        article: articleFromRow(row, at("article")),
        qty,
        reason: cleanText(at("reason")?.textContent).slice(0, MAX_TEXT),
        status: cleanText(at("status")?.textContent).slice(0, MAX_TEXT)
      });
    }
  }
  return result;
}

export function normalizeArticle(value) {
  return cleanText(value).toUpperCase().replace(/[\s.\-_/]/g, "");
}

// Order items the PPC rows point to: productId first, then article (+qty when ambiguous). Only
// unique matches are accepted, so a wrong guess never shows the photos of another item.
export function matchClaimedItems(items, rows, orderId) {
  const ownRows = rows.filter((row) => !row.orderId || row.orderId === orderId);
  const matched = new Set();
  const unmatched = [];
  for (const row of ownRows) {
    let candidates = row.productId ? items.filter((item) => item.productId === row.productId) : [];
    if (!candidates.length && row.article) {
      const article = normalizeArticle(row.article);
      candidates = items.filter((item) => normalizeArticle(item.article) === article);
    }
    if (candidates.length > 1 && row.qty) candidates = candidates.filter((item) => item.qty === row.qty);
    if (candidates.length === 1) matched.add(candidates[0]);
    else unmatched.push(row);
  }
  return { items: items.filter((item) => matched.has(item)), unmatched, foreign: rows.filter((row) => row.orderId && row.orderId !== orderId) };
}
