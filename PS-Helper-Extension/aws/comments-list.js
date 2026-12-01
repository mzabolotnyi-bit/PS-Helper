// Rows of the AWS comments list (/comments, table.list-comments): the order ID and the comment
// text with its #tags. Columns are found by header text ("ID zamówienia:", "Komentarz"); the cell
// classes of the current markup (td.OrderNr, last cell) are the fallback.
var ORDER_RE = /^\d{9}$/;
var CURSOR_RE = /^\d{1,12}$/;
var CREATED_RE = /\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?)?/;
var MAX_COMMENT = 4000;

function cleanLine(value) {
  return String(value ?? "").replace(/ /g, " ").replace(/[^\S\n]+/g, " ").trim();
}

// #tags are red spans at the end of the comment ("#ret-return-to-customer").
function isTag(node) {
  return node.tagName === "SPAN" && node.classList.contains("red") && cleanLine(node.textContent).startsWith("#");
}

// Cell text with <br> and block elements as line breaks; tags are left out (returned separately).
function commentText(cell) {
  let text = "";
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        text += child.nodeValue;
      } else if (child.nodeType === 1) {
        if (child.tagName === "BR") text += "\n";
        else if (!isTag(child)) {
          if (/^(?:P|DIV|LI)$/.test(child.tagName)) text += "\n";
          walk(child);
        }
      }
    }
  };
  walk(cell);
  return text.split("\n").map(cleanLine).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_COMMENT);
}

function orderIdFromCell(cell) {
  const linked = String(cell?.querySelector("a.order_link, a[href*='/order/view/']")?.getAttribute("href") || "").match(/\/order\/view\/(\d{9})(?!\d)/)?.[1];
  if (linked) return linked;
  const copied = cleanLine(cell?.querySelector("[data-clipboard-text]")?.getAttribute("data-clipboard-text"));
  if (ORDER_RE.test(copied)) return copied;
  const found = [...new Set(cleanLine(cell?.textContent).match(/\b\d{9}\b/g) || [])];
  return found.length === 1 ? found[0] : "";
}

export function parseCommentsList(root) {
  const table = root?.querySelector?.("table.list-comments");
  if (!table) return [];
  const heads = [...table.querySelectorAll("thead th")].map((th) => cleanLine(th.textContent).toLowerCase());
  const orderIndex = heads.findIndex((head) => /id\s*zam[oó]wienia|order\s*id/.test(head));
  const commentIndex = heads.findIndex((head) => /^(?:komentarz|comment)$/.test(head));
  const createdIndex = heads.findIndex((head) => /data\s*utworzenia|created/.test(head));
  const entries = [];
  for (const row of table.querySelectorAll(":scope > tbody > tr")) {
    const cells = [...row.querySelectorAll(":scope > td")];
    if (cells.length < 2) continue;
    const aligned = cells.length === heads.length;
    const orderCell = row.querySelector(":scope > td.OrderNr") || (aligned && orderIndex >= 0 ? cells[orderIndex] : null);
    const commentCell = aligned && commentIndex >= 0 ? cells[commentIndex] : cells[cells.length - 1];
    const orderId = orderIdFromCell(orderCell);
    if (!ORDER_RE.test(orderId)) continue;
    const commentId = cleanLine(row.querySelector(":scope > td.comment-select-checkbox input")?.value);
    // "Data utworzenia": "2026-11-06 19:46:35" (sorts as text).
    const createdAt = aligned && createdIndex >= 0 ? cleanLine(cells[createdIndex].textContent).match(CREATED_RE)?.[0] || "" : "";
    entries.push({
      orderId,
      commentId: CURSOR_RE.test(commentId) ? commentId : "",
      createdAt,
      comment: commentText(commentCell),
      tags: [...commentCell.querySelectorAll("span.red")].filter(isTag).map((span) => cleanLine(span.textContent))
    });
  }
  return entries;
}

// Cursor of the "Newer →" link of the pager (the list pages by the last comment ID, not by number);
// null on the last page.
export function parseCommentsNextCursor(root) {
  const next = [...root?.querySelectorAll?.(".pager a[href]") || []].find((link) => /newer|→/i.test(link.textContent));
  if (!next) return null;
  let params;
  try {
    params = new URL(next.getAttribute("href"), "https://aws.autodoc.de/").searchParams;
  } catch {
    return null;
  }
  const lastId = params.get("lastId") || "";
  const previousLastId = params.get("previousLastId") || "0";
  return CURSOR_RE.test(lastId) && CURSOR_RE.test(previousLastId) ? { lastId, previousLastId } : null;
}
