// Keeps a dedicated "PS Helper" window (usually on the second screen) showing the AWS order page of
// the case last opened in AppSheet. The window's AWS tab is navigated only to validated
// /order/view/<9 digits> URLs; the content script there adds photos and PPC history.
var ORDER_RE = /^\d{9}$/;
var PPC_RE = /^\d{10,20}R?$/;
var ARTICLE_RE = /^[\p{L}\p{N}][\p{L}\p{N} .\-_/]{0,59}$/u;
var APPSHEET_HOST_RE = /^(?:www\.)?appsheet\.com$/;
var AWS_ORIGIN = "https://aws.autodoc.de";
var APPSHEET_SCRIPT = "content/appsheet.js";
var CASE_KEY = "ps.case";
var VIEWER_KEY = "ps.viewer";
var VIEWER_BOUNDS_KEY = "ps.viewerBounds";
var PREVIOUS_TABS_KEY = "ps.previousTabs";
var MAX_PREVIOUS_TABS = 10;
var MAX_CASE_ITEMS = 20;
var DEFAULT_BOUNDS = Object.freeze({ width: 1280, height: 960 });
var MIN_SIZE = 320;
var MAX_TEXT = 80;

function isAppSheetUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && APPSHEET_HOST_RE.test(url.hostname);
  } catch {
    return false;
  }
}

function orderUrl(orderId) {
  if (!ORDER_RE.test(String(orderId || ""))) throw new TypeError("Invalid OrderID");
  return `${AWS_ORIGIN}/order/view/${orderId}`;
}

function orderIdFromAwsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.origin !== AWS_ORIGIN) return "";
    return url.pathname.match(/^\/order\/view\/(\d{9})\/?$/)?.[1] || "";
  } catch {
    return "";
  }
}

// Content scripts declared in the manifest only reach tabs loaded after install/reload, so tabs
// that were already open get the script injected (it guards against double injection itself).
async function injectIntoOpenAppSheetTabs() {
  const tabs = await chrome.tabs.query({ url: ["https://www.appsheet.com/*", "https://appsheet.com/*"] }).catch(() => []);
  await Promise.all(tabs.filter((tab) => Number.isInteger(tab.id)).map((tab) => chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    files: [APPSHEET_SCRIPT]
  }).catch(() => {
  })));
}

chrome.runtime.onInstalled.addListener(() => {
  void injectIntoOpenAppSheetTabs();
});

async function readViewer() {
  const viewer = (await chrome.storage.session.get(VIEWER_KEY))[VIEWER_KEY];
  if (!Number.isInteger(viewer?.windowId) || !Number.isInteger(viewer?.tabId)) return null;
  const tab = await chrome.tabs.get(viewer.tabId).catch(() => null);
  if (!tab || tab.windowId !== viewer.windowId) return null;
  return { ...viewer, tab };
}

function savedBounds(value) {
  const bounds = {};
  for (const key of ["left", "top", "width", "height"]) {
    if (Number.isInteger(value?.[key])) bounds[key] = value[key];
  }
  if (!(bounds.width >= MIN_SIZE) || !(bounds.height >= MIN_SIZE)) return { ...DEFAULT_BOUNDS };
  return bounds;
}

async function openViewer() {
  const existing = await readViewer();
  const currentCase = (await chrome.storage.session.get(CASE_KEY))[CASE_KEY];
  const url = currentCase?.orderId ? orderUrl(currentCase.orderId) : `${AWS_ORIGIN}/`;
  if (existing) {
    const win = await chrome.windows.get(existing.windowId);
    await chrome.windows.update(existing.windowId, { focused: true, ...win.state === "minimized" ? { state: "normal" } : {} });
    if (currentCase?.orderId && orderIdFromAwsUrl(existing.tab.url) !== currentCase.orderId) {
      await chrome.tabs.update(existing.tabId, { url });
    }
    return;
  }
  const stored = (await chrome.storage.local.get(VIEWER_BOUNDS_KEY))[VIEWER_BOUNDS_KEY];
  // A normal window (not a popup), so the previous orders of the case can open as tabs next to it.
  let win;
  try {
    win = await chrome.windows.create({ url, type: "normal", focused: true, ...savedBounds(stored) });
  } catch {
    // Saved position may point at a monitor that is no longer connected.
    win = await chrome.windows.create({ url, type: "normal", focused: true, ...DEFAULT_BOUNDS });
  }
  const tabId = win.tabs?.[0]?.id;
  if (Number.isInteger(tabId)) await chrome.storage.session.set({ [VIEWER_KEY]: { windowId: win.id, tabId } });
}

chrome.action.onClicked.addListener(() => {
  void injectIntoOpenAppSheetTabs();
  void openViewer().catch((error) => console.warn("[PS] cannot open window", error?.message || error));
});

chrome.windows.onBoundsChanged.addListener((win) => {
  void chrome.storage.session.get(VIEWER_KEY).then((stored) => {
    if (stored[VIEWER_KEY]?.windowId !== win.id || win.state !== "normal") return;
    return chrome.storage.local.set({ [VIEWER_BOUNDS_KEY]: savedBounds(win) });
  }).catch(() => {
  });
});

chrome.windows.onRemoved.addListener((windowId) => {
  void chrome.storage.session.get(VIEWER_KEY).then((stored) => {
    if (stored[VIEWER_KEY]?.windowId === windowId) return chrome.storage.session.remove([VIEWER_KEY, PREVIOUS_TABS_KEY]);
  }).catch(() => {
  });
});

function cleanText(value) {
  return String(value ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

function sanitizePpc(value) {
  const ppc = cleanText(value).replace(/\s+/g, "");
  return PPC_RE.test(ppc) ? ppc : "";
}

function sanitizeArticle(value) {
  const article = cleanText(value);
  return ARTICLE_RE.test(article) ? article : "";
}

// Claimed pieces of the case ("Artykuł i PPC" lines): one PPC each, article and issue optional.
function sanitizeItems(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_CASE_ITEMS)
    .map((item) => ({ article: sanitizeArticle(item?.article), ppc: sanitizePpc(item?.ppc), issue: cleanText(item?.issue) }))
    .filter((item) => item.ppc || item.article);
}

function sanitizeContext(raw) {
  const orderId = cleanText(raw?.orderId);
  return {
    orderId: ORDER_RE.test(orderId) ? orderId : "",
    ppc: sanitizePpc(raw?.ppc),
    article: sanitizeArticle(raw?.article),
    items: sanitizeItems(raw?.items),
    issue: cleanText(raw?.issue)
  };
}

function appSheetSender(sender) {
  // Frames on about:blank/srcdoc report the opener's origin, not their URL.
  return Number.isInteger(sender.tab?.id) && (isAppSheetUrl(sender.url) || isAppSheetUrl(sender.origin));
}

// Tabs with earlier orders of the case's PPC, opened by the extension in the PS Helper window and
// closed when another case is opened. Only tab ids recorded here are ever closed.
async function closePreviousTabs() {
  const state = (await chrome.storage.session.get(PREVIOUS_TABS_KEY))[PREVIOUS_TABS_KEY];
  await chrome.storage.session.remove(PREVIOUS_TABS_KEY);
  // A tab the operator has since taken to a non-AWS page is left open.
  await Promise.all((state?.tabs || []).filter((tab) => Number.isInteger(tab.tabId)).map(async ({ tabId }) => {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab && new URL(tab.pendingUrl || tab.url || "about:blank").origin === AWS_ORIGIN) await chrome.tabs.remove(tabId).catch(() => {
    });
  }));
}

async function openPreviousTabs(caseOrderId, orderIds) {
  const viewer = await readViewer();
  if (!viewer) return;
  const win = await chrome.windows.get(viewer.windowId).catch(() => null);
  // A PS Helper window opened by an older version is a popup and cannot hold tabs.
  if (win?.type !== "normal") return;
  let state = (await chrome.storage.session.get(PREVIOUS_TABS_KEY))[PREVIOUS_TABS_KEY];
  if (state?.caseOrderId !== caseOrderId) {
    await closePreviousTabs();
    state = { caseOrderId, tabs: [] };
  }
  const open = [];
  for (const tab of state.tabs) {
    if (await chrome.tabs.get(tab.tabId).catch(() => null)) open.push(tab);
  }
  let index = viewer.tab.index + 1 + open.length;
  for (const orderId of orderIds) {
    if (open.some((tab) => tab.orderId === orderId)) continue;
    const tab = await chrome.tabs.create({ windowId: viewer.windowId, url: orderUrl(orderId), active: false, index: index++ }).catch(() => null);
    if (Number.isInteger(tab?.id)) open.push({ tabId: tab.id, orderId });
  }
  await chrome.storage.session.set({ [PREVIOUS_TABS_KEY]: { caseOrderId, tabs: open } });
}

// Serialized so that two quick case switches cannot navigate the window out of order.
var caseQueue = Promise.resolve();
function acceptCase(context) {
  caseQueue = caseQueue.then(async () => {
    const previous = (await chrome.storage.session.get(CASE_KEY))[CASE_KEY];
    const next = { ...context, at: Date.now() };
    await chrome.storage.session.set({ [CASE_KEY]: next });
    if (previous?.orderId !== next.orderId) await closePreviousTabs();
    const viewer = await readViewer();
    if (!viewer) return;
    // Navigate only when the case's order changes, so the operator can still browse inside the window.
    if (previous?.orderId !== next.orderId && orderIdFromAwsUrl(viewer.tab.url) !== next.orderId) {
      await chrome.tabs.update(viewer.tabId, { url: orderUrl(next.orderId), active: true });
      return;
    }
    // The page already shows this order: refresh the block (PPC/Issue) without reloading.
    await chrome.tabs.sendMessage(viewer.tabId, { type: "PS_CASE", case: next }).catch(() => {
    });
  }).catch((error) => console.warn("[PS] case update failed", error?.message || error));
  return caseQueue;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "PS_CASE_REQUEST") {
    // Only the AWS order page inside the PS Helper window gets the case; other AWS tabs stay untouched.
    void (async () => {
      const viewer = await readViewer();
      const pageOrderId = orderIdFromAwsUrl(sender.url);
      if (!viewer || sender.tab?.id !== viewer.tabId || sender.frameId !== 0 || !pageOrderId) return { isViewer: false };
      const currentCase = (await chrome.storage.session.get(CASE_KEY))[CASE_KEY] || null;
      return { isViewer: true, case: currentCase?.orderId === pageOrderId ? currentCase : null };
    })().then(sendResponse, () => sendResponse({ isViewer: false }));
    return true;
  }
  if (message?.type === "PS_OPEN_PREVIOUS") {
    // Only the PS Helper tab showing the current case's order may ask; ids are re-validated here.
    caseQueue = caseQueue.then(async () => {
      const viewer = await readViewer();
      const pageOrderId = orderIdFromAwsUrl(sender.url);
      const currentCase = (await chrome.storage.session.get(CASE_KEY))[CASE_KEY];
      if (!viewer || sender.tab?.id !== viewer.tabId || sender.frameId !== 0 || !pageOrderId || currentCase?.orderId !== pageOrderId) return;
      const orderIds = [...new Set((Array.isArray(message.orderIds) ? message.orderIds : []).map(String))]
        .filter((orderId) => ORDER_RE.test(orderId) && orderId !== pageOrderId)
        .slice(0, MAX_PREVIOUS_TABS);
      if (orderIds.length) await openPreviousTabs(pageOrderId, orderIds);
    }).catch((error) => console.warn("[PS] previous orders failed", error?.message || error));
    return false;
  }
  if (message?.type !== "PS_CONTEXT") return false;
  if (!appSheetSender(sender)) {
    sendResponse({ ok: false });
    return false;
  }
  const context = sanitizeContext(message.context);
  // Closing a case in AppSheet keeps the last order in the window.
  if (!context.orderId) {
    sendResponse({ ok: true });
    return false;
  }
  void acceptCase(context).then(() => sendResponse({ ok: true }));
  return true;
});
