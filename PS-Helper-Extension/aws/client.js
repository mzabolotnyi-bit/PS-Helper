// Read-only AWS access. Every request goes through requestEndpoint(): fixed allowlist of
// endpoints, origin pinned to aws.autodoc.de, no endpoint that changes AWS state.
import { awsUrl, COMMENT_PHOTO_NAME_RE, COMMENT_PHOTO_PATH_RE, ORDER_RE, PRODUCT_RE, normalizePpc } from "./routes.js";
import { parseOrderViewDocument, parseProductDocument, parsePpcHistoryDocument } from "./parsers.js";
import { parseRetoureSearchRows } from "./retoure-search.js";
import { parseCommentsList, parseCommentsNextCursor } from "./comments-list.js";
import { parseCommentPhotos } from "./order-comments.js";

var ENDPOINTS = Object.freeze({
  orderView: Object.freeze({ method: "GET", route: "orderView" }),
  productView: Object.freeze({ method: "GET", route: "productView" }),
  // The lower search form of Store Return ("Szukaj"): a search only, it changes no AWS data, but it
  // replaces the search filter kept in the operator's AWS session.
  retoureSearch: Object.freeze({
    method: "POST",
    route: "retoureSearch",
    bodyFields: Object.freeze(["Filter[rmaPpcOrder]", "submit"]),
    fixedValues: Object.freeze({ submit: "Szukaj" }),
    // PPC (without R) or a 9-digit OrderID: the search field accepts both.
    validValues: Object.freeze({ "Filter[rmaPpcOrder]": /^(?:\d{9}|\d{10,20})$/ })
  }),
  commentsList: Object.freeze({ method: "GET", route: "commentsList" }),
  orderComments: Object.freeze({ method: "GET", route: "orderComments" }),
  // Download of one photo attached to an order comment; the popup posts the same form on a file click.
  commentDoc: Object.freeze({
    method: "POST",
    route: "commentDoc",
    binary: true,
    bodyFields: Object.freeze(["name", "path"]),
    validValues: Object.freeze({ name: COMMENT_PHOTO_NAME_RE, path: COMMENT_PHOTO_PATH_RE })
  }),
  // AWS serves PPC history only via POST; it is the same read the AWS page itself makes.
  ppcHistory: Object.freeze({ method: "POST", route: "ppcHistory", ajax: true, bodyFields: Object.freeze(["ppc"]) })
});
var MAX_HTML_BYTES = 4 * 1024 * 1024;
var MAX_PHOTO_BYTES = 20 * 1024 * 1024;
var MAX_COMMENT_PAGES = 40;
var PHOTO_TYPES = Object.freeze({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" });
var CACHE_TTL_MS = 6e4;

export class AwsError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

function validatedBody(endpoint, body) {
  if (endpoint.method !== "POST") return void 0;
  const form = new URLSearchParams(body);
  const keys = [...form.keys()];
  if (!keys.length || keys.some((key) => !endpoint.bodyFields.includes(key)) || new Set(keys).size !== keys.length) {
    throw new AwsError("UNSAFE_BODY", "Request body blocked");
  }
  for (const [key, value] of Object.entries(endpoint.fixedValues || {})) {
    if (form.get(key) !== value) throw new AwsError("UNSAFE_BODY", "Request body blocked");
  }
  for (const [key, pattern] of Object.entries(endpoint.validValues || {})) {
    if (!pattern.test(form.get(key) ?? "")) throw new AwsError("UNSAFE_BODY", "Request body blocked");
  }
  return form.toString();
}

async function requestHtml(endpointName, { value = "", body = null, signal, timeoutMs = 12e3 } = {}) {
  const endpoint = ENDPOINTS[endpointName];
  if (!endpoint) throw new TypeError(`Unknown endpoint: ${endpointName}`);
  const url = awsUrl(endpoint.route, value);
  const headers = new Headers();
  const requestBody = validatedBody(endpoint, body);
  if (endpoint.method === "POST") {
    headers.set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
    if (endpoint.ajax) headers.set("X-Requested-With", "XMLHttpRequest");
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(url, {
      method: endpoint.method,
      credentials: "include",
      cache: "no-store",
      headers,
      body: requestBody,
      signal: controller.signal
    });
    const finalUrl = new URL(response.url || url.href);
    if (finalUrl.origin !== url.origin || /\/(?:login|signin|auth)\b/i.test(finalUrl.pathname)) {
      throw new AwsError("AWS_LOGIN_REQUIRED", "AWS session expired — log in to aws.autodoc.de");
    }
    if (!response.ok) throw new AwsError("AWS_HTTP_ERROR", `AWS HTTP ${response.status}`, { status: response.status });
    if (endpoint.binary) {
      const blob = await response.blob();
      if (blob.size > MAX_PHOTO_BYTES) throw new AwsError("AWS_RESPONSE_TOO_LARGE", "AWS file too large");
      return { blob, responseUrl: finalUrl.href };
    }
    const html = await response.text();
    if (html.length > MAX_HTML_BYTES) throw new AwsError("AWS_RESPONSE_TOO_LARGE", "AWS response too large");
    return { html, responseUrl: finalUrl.href };
  } catch (error) {
    if (timedOut) throw new AwsError("AWS_TIMEOUT", `${endpointName} timeout`);
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

function parseHtml(html) {
  return new DOMParser().parseFromString(html, "text/html");
}

function looksLikeLoginPage(doc) {
  return Boolean(doc.querySelector('input[type="password"]')) && !doc.querySelector("table#table_order_products_list");
}

var cache = new Map();
function cached(key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.promise;
  const promise = load();
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return promise;
}

export function clearAwsCache() {
  cache.clear();
}

export function readOrderView(orderId, { signal } = {}) {
  if (!ORDER_RE.test(String(orderId || ""))) throw new TypeError("OrderID must contain nine digits");
  return cached(`order:${orderId}`, async () => {
    const { html, responseUrl } = await requestHtml("orderView", { value: orderId, signal });
    const doc = parseHtml(html);
    if (looksLikeLoginPage(doc)) throw new AwsError("AWS_LOGIN_REQUIRED", "AWS session expired — log in to aws.autodoc.de");
    return parseOrderViewDocument(doc, orderId, { sourceUrl: responseUrl, rawHtml: html });
  });
}

export function readProductView(productId, { signal } = {}) {
  if (!PRODUCT_RE.test(String(productId || ""))) throw new TypeError("Invalid Product ID");
  return cached(`product:${productId}`, async () => {
    const { html } = await requestHtml("productView", { value: productId, signal });
    return parseProductDocument(parseHtml(html), productId);
  });
}

export function readPpcHistory(ppc, { signal } = {}) {
  const normalized = normalizePpc(ppc);
  if (!normalized) throw new TypeError("Invalid PPC");
  return cached(`ppc:${normalized}`, async () => {
    const { html } = await requestHtml("ppcHistory", { body: { ppc: normalized }, signal });
    const doc = parseHtml(html);
    if (!doc.querySelector("table.ppc-history-info")) {
      return { requestedPpc: normalized, events: [], allOrderIds: [], soldOrderIds: [], salesCount: 0, confirmedSalesCount: 0 };
    }
    return parsePpcHistoryDocument(doc, normalized);
  });
}

// The Store Return filter lives in the AWS session, so searches run one at a time.
var retoureQueue = Promise.resolve();
function searchRetoure(value, signal) {
  const run = retoureQueue.then(async () => {
    const { html } = await requestHtml("retoureSearch", { body: { "Filter[rmaPpcOrder]": value, submit: "Szukaj" }, signal });
    const doc = parseHtml(html);
    if (looksLikeLoginPage(doc)) throw new AwsError("AWS_LOGIN_REQUIRED", "AWS session expired — log in to aws.autodoc.de");
    return parseRetoureSearchRows(doc);
  });
  retoureQueue = run.catch(() => {
  });
  return run;
}

// Store Return rows for one PPC: tells which order item the PPC belongs to.
export function readRetoureRowsByPpc(ppc, { signal } = {}) {
  const normalized = normalizePpc(ppc);
  if (!normalized) throw new TypeError("Invalid PPC");
  return cached(`retoure:${normalized}`, async () => (await searchRetoure(normalized, signal)).filter((row) => row.ppcs.includes(normalized)));
}

// Store Return rows of one order: why its items came back (reason, status).
export function readRetoureRowsByOrder(orderId, { signal } = {}) {
  if (!ORDER_RE.test(String(orderId || ""))) throw new TypeError("OrderID must contain nine digits");
  return cached(`retoure-order:${orderId}`, async () => (await searchRetoure(orderId, signal)).filter((row) => row.orderId === orderId));
}

// Comments list filtered by one known tag (COMMENT_TAGS): order ID, comment text and tags.
// `fresh` skips the 60 s cache (Refresh button).
// All pages, one after another along the "Newer →" cursor, up to MAX_COMMENT_PAGES. `onPage` gets
// each page's new entries as soon as it is read, so the list can grow while the rest loads.
// Returns { entries, complete } — complete is false when the page limit stopped the walk.
export async function readCommentsList(tag, { uncheckedOnly = false, signal, onPage } = {}) {
  const entries = [];
  const seen = new Set();
  let cursor = null;
  for (let page = 0; page < MAX_COMMENT_PAGES; page += 1) {
    const { html } = await requestHtml("commentsList", { value: { tag, uncheckedOnly: Boolean(uncheckedOnly), ...cursor }, signal });
    const doc = parseHtml(html);
    if (looksLikeLoginPage(doc)) throw new AwsError("AWS_LOGIN_REQUIRED", "AWS session expired — log in to aws.autodoc.de");
    const fresh = parseCommentsList(doc).filter((entry) => {
      const key = entry.commentId || `${entry.orderId}|${entry.comment}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    entries.push(...fresh);
    onPage?.(fresh);
    const next = parseCommentsNextCursor(doc);
    // A cursor that does not move would loop forever.
    if (!next || !fresh.length || next.lastId === cursor?.lastId) return { entries, complete: true };
    cursor = next;
  }
  return { entries, complete: false };
}

// Photos attached to the comments of one order (path + name, no file contents yet).
export function readOrderCommentPhotos(orderId, { signal } = {}) {
  if (!ORDER_RE.test(String(orderId || ""))) throw new TypeError("OrderID must contain nine digits");
  return cached(`order-comments:${orderId}`, async () => {
    const { html } = await requestHtml("orderComments", { value: orderId, signal });
    const doc = parseHtml(html);
    if (looksLikeLoginPage(doc)) throw new AwsError("AWS_LOGIN_REQUIRED", "AWS session expired — log in to aws.autodoc.de");
    return parseCommentPhotos(doc, orderId);
  });
}

// One comment photo as an image Blob. AWS sends it as application/octet-stream, so the type is
// set from the file extension; the path must lie in the folder of this order.
export async function readCommentPhoto(orderId, photo, { signal } = {}) {
  if (COMMENT_PHOTO_PATH_RE.exec(String(photo?.path || ""))?.[1] !== orderId) throw new TypeError("Photo is not from this order");
  const { blob } = await requestHtml("commentDoc", { body: { name: photo.name, path: photo.path }, signal, timeoutMs: 30e3 });
  // An HTML answer is a login or error page, not the file.
  if (/^text\/html\b/i.test(blob.type)) throw new AwsError("AWS_LOGIN_REQUIRED", "AWS did not return the photo — log in to aws.autodoc.de");
  const type = PHOTO_TYPES[photo.path.split(".").pop().toLowerCase()];
  return new Blob([blob], { type });
}
