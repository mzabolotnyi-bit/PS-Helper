export var AWS_ORIGIN = "https://aws.autodoc.de";
export var ORDER_RE = /^\d{9}$/;
export var PRODUCT_RE = /^\d{5,10}$/;
export var PPC_RE = /^(\d{10,20})R?$/;
// Comment tags the comments list may be filtered by (values of the page's own tag filter).
export var COMMENT_TAGS = Object.freeze({
  returnToCustomer: "order_comment_tag_ret-return-to-customer",
  utilization: "order_comment_tag_ret-utilization"
});
// The page's largest page size; pages are chained by the "Newer →" cursor (lastId, previousLastId).
var COMMENTS_PER_PAGE = "150";
var COMMENT_CURSOR_RE = /^\d{1,12}$/;
// Photo attachments of order comments: path and file name as the comments HTML gives them
// ("/comments/docs/<OrderID>/<file>.jpg"); archives and other files are never downloaded.
export var COMMENT_PHOTO_NAME_RE = /^[A-Za-z0-9._-]{1,160}\.(?:jpe?g|png|webp|gif)$/i;
export var COMMENT_PHOTO_PATH_RE = /^\/comments\/docs\/(\d{9})\/[A-Za-z0-9._-]{1,160}\.(?:jpe?g|png|webp|gif)$/i;

function exactIdentity(value, pattern, label) {
  const normalized = String(value ?? "");
  if (!pattern.test(normalized)) throw new TypeError(`Invalid ${label}`);
  return normalized;
}

export var AWS_ROUTES = Object.freeze({
  orderView: (orderId) => `/order/view/${exactIdentity(orderId, ORDER_RE, "OrderID")}`,
  productView: (productId) => `/products/view/${exactIdentity(productId, PRODUCT_RE, "Product ID")}`,
  ppcHistory: () => "/ajax/store/ppcHistory.html",
  // Store Return list. The filter is taken only from the POSTed search form (kept in the AWS
  // session); a GET query string is ignored and returns the operator's last manual search.
  retoureSearch: () => "/store/retoure",
  // Comments list filtered by one known tag, the same GET the page's filter form sends; a later page
  // adds the cursor of the "Newer →" link: { tag, lastId, previousLastId }.
  // `uncheckedOnly`: the page's "Sprawdzony: Nie" filter (Filter[used] with an empty value); without
  // the parameter AWS lists checked and unchecked comments alike.
  commentsList: ({ tag, uncheckedOnly = false, lastId = "", previousLastId = "" } = {}) => {
    if (!Object.values(COMMENT_TAGS).includes(tag)) throw new TypeError("Unknown comment tag");
    const params = [["Filter[tags][]", tag], ["perPage", COMMENTS_PER_PAGE]];
    if (uncheckedOnly) params.push(["Filter[used]", ""]);
    if (lastId) {
      params.push(["lastId", exactIdentity(lastId, COMMENT_CURSOR_RE, "comment cursor")]);
      params.push(["previousLastId", exactIdentity(previousLastId || "0", COMMENT_CURSOR_RE, "comment cursor")]);
    }
    return `/comments?${new URLSearchParams(params)}`;
  },
  // "Komentarze do zamówienia" popup of one order (chat and important comments with attachments).
  orderComments: (orderId) => `/ajax/orders/comments/${exactIdentity(orderId, ORDER_RE, "OrderID")}.html`,
  // Download of one comment attachment, the form the comments popup itself posts on a file click.
  commentDoc: () => "/ajax/orders/CommentloadDocs.json"
});

export function awsUrl(routeName, value = "") {
  const route = AWS_ROUTES[routeName];
  if (!route) throw new TypeError(`Unknown AWS route: ${routeName}`);
  const url = new URL(route(value), AWS_ORIGIN);
  if (url.origin !== AWS_ORIGIN) throw new TypeError("Route escaped AWS origin");
  return url;
}

export function normalizePpc(value) {
  return String(value ?? "").replace(/\s+/g, "").match(PPC_RE)?.[1] || "";
}
