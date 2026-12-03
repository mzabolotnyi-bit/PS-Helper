// Right-hand sidebar on the AWS order page inside the PS Helper window: the AppSheet case, a card
// for every claimed article (found by the case's article in the order, or by its PPC in Store
// Return) with large product photos, ready AWS comments, and the PPC history of every claimed PPC.
// Read-only; shown only when the SW confirms this tab is the PS Helper window, so ordinary AWS
// tabs are left as they are.
import { clearAwsCache, readCommentPhoto, readCommentsList, readOrderCommentPhotos, readProductView, readPpcHistory, readRetoureRowsByOrder, readRetoureRowsByPpc } from "../aws/client.js";
import { parseOrderViewDocument } from "../aws/parsers.js";
import { matchClaimedItems, normalizeArticle } from "../aws/retoure-search.js";
import { AWS_ORIGIN, COMMENT_TAGS, ORDER_RE, PRODUCT_RE, awsUrl, normalizePpc } from "../aws/routes.js";
import { COMMENT_TEMPLATES, TEMPLATE_FIELDS, articleWithQty, fillTemplate, templateFor, templatePlaceholders } from "./comment-templates.js";
import { sentencePairs, translateComment, translateFreeText } from "./translate.js";

var COLLAPSED_KEY = "ps.sidebarCollapsed";
var WIDTH_KEY = "ps.sidebarWidth";
var TAB_KEY = "ps.sidebarTab";
// Tag tabs: AWS comments with one tag, the open order with its photos and a pick list of the
// reclamation PPCs. Every tag has its own filter, sub-view and list (separate storage keys).
var TAG_TABS = Object.freeze({
  send: Object.freeze({
    label: "PS Send to client",
    tag: COMMENT_TAGS.returnToCustomer,
    chip: "#ret-return-to-customer",
    listTitle: "List to be send",
    pickTitle: "Send to client",
    keys: Object.freeze({ filter: "ps.sendFilter", view: "ps.sendView", list: "ps.sendList" })
  }),
  dispose: Object.freeze({
    label: "PS Dispose",
    tag: COMMENT_TAGS.utilization,
    chip: "#ret-utilization",
    listTitle: "List to utilize",
    pickTitle: "Utilization",
    keys: Object.freeze({ filter: "ps.disposeFilter", view: "ps.disposeView", list: "ps.disposeList" })
  })
});
// Sidebar tabs, one per Problem Solve process.
var TABS = Object.freeze({ comments: "PS Comments", ...Object.fromEntries(Object.entries(TAG_TABS).map(([name, config]) => [name, config.label])) });
var DEFAULT_WIDTH = 440;
var MIN_WIDTH = 300;
var MAX_WIDTH_SHARE = 0.6;
var COLLAPSED_WIDTH = 34;
var OTHER_LANG = Object.freeze({ en: "ru", ru: "en" });
var TRANSLATE_DELAY_MS = 900;

var pageOrderId = location.pathname.match(/^\/order\/view\/(\d{9})\/?$/)?.[1] || "";
var ui = null;
var orderItems = [];
var shownKey = null;
var shownCase = null;
// What Store Return and the order page told about each claimed article (unit key → article, qty,
// reasons); fills the comment when AppSheet gives only a PPC or no piece count.
var claimedUnits = new Map();
// Comment block state by problem (normalized Issue): picked template, typed fields, edited texts.
var commentStates = new Map();
var claimToken = 0;
var activeTab = "comments";
// State of every tag tab: loaded once shown; token of the current render (a newer one cancels it);
// uncheckedOnly — "Sprawdzony: Nie" filter (only comments nobody has checked yet); view — "comments"
// or "list"; reloadPending — set by "Reload" in the list: the redrawn tab rebuilds the list once its
// orders are loaded.
var tagTabs = Object.fromEntries(Object.entries(TAG_TABS).map(([name, config]) => [name,
  { name, config, section: null, loaded: false, token: 0, uncheckedOnly: true, view: "comments", reloadPending: false }]));
var layout = { width: DEFAULT_WIDTH, collapsed: false };

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === void 0 || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(2)) {
    if (child === null || child === void 0 || child === false || child === "") continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function chip(text, tone = "") {
  return el("span", { class: tone ? `chip ${tone}` : "chip", text });
}

function copyButton(value) {
  return el("button", {
    type: "button",
    class: "copy",
    title: "Copy",
    onclick: async (event) => {
      const button = event.currentTarget;
      try {
        await navigator.clipboard.writeText(value);
        button.textContent = "✓";
      } catch {
        button.textContent = "!";
      }
    }
  }, "⧉");
}

function copyTextButton(label, value) {
  return el("button", {
    type: "button",
    class: "copy-text",
    onclick: async (event) => {
      const button = event.currentTarget;
      try {
        await navigator.clipboard.writeText(typeof value === "function" ? value() : value);
        button.textContent = "Copied ✓";
      } catch {
        button.textContent = "Copy failed";
      }
      setTimeout(() => {
        button.textContent = label;
      }, 1500);
    }
  }, label);
}

function errorText(error) {
  if (error?.code === "AWS_LOGIN_REQUIRED") return "AWS session expired.";
  if (error?.code === "AWS_TIMEOUT") return "AWS did not answer in time.";
  if (error?.code === "AWS_HTTP_ERROR") return `AWS error (HTTP ${error.status}).`;
  return "Could not load.";
}

function note(text, tone = "muted") {
  return el("p", { class: tone, text });
}

function clampWidth(value) {
  const max = Math.max(MIN_WIDTH, Math.round(window.innerWidth * MAX_WIDTH_SHARE));
  return Math.min(max, Math.max(MIN_WIDTH, Math.round(Number(value) || DEFAULT_WIDTH)));
}

// The page is pushed left instead of being covered, so AWS stays fully usable next to the sidebar.
function applyLayout() {
  const width = layout.collapsed ? COLLAPSED_WIDTH : clampWidth(layout.width);
  ui.host.style.width = `${width}px`;
  document.documentElement.style.setProperty("margin-right", `${width}px`, "important");
  ui.aside.classList.toggle("collapsed", layout.collapsed);
  ui.toggle.textContent = layout.collapsed ? "‹" : "›";
  ui.toggle.title = layout.collapsed ? "Show PS Helper" : "Hide PS Helper";
}

function saveLayout() {
  void chrome.storage.local.set({ [COLLAPSED_KEY]: layout.collapsed, [WIDTH_KEY]: clampWidth(layout.width) }).catch(() => {
  });
}

function startResize(event) {
  if (layout.collapsed || event.button !== 0) return;
  event.preventDefault();
  const onMove = (moveEvent) => {
    layout.width = clampWidth(window.innerWidth - moveEvent.clientX);
    applyLayout();
  };
  const onUp = () => {
    removeEventListener("pointermove", onMove, true);
    removeEventListener("pointerup", onUp, true);
    saveLayout();
  };
  addEventListener("pointermove", onMove, true);
  addEventListener("pointerup", onUp, true);
}

function buildUi() {
  const host = el("div", { id: "ps-helper-sidebar" });
  for (const [name, value] of Object.entries({ position: "fixed", top: "0", right: "0", bottom: "0", "z-index": "2147483000" })) {
    host.style.setProperty(name, value, "important");
  }
  const root = host.attachShadow({ mode: "closed" });
  root.append(el("link", { rel: "stylesheet", href: chrome.runtime.getURL("content/aws-order.css") }));
  const toggle = el("button", { type: "button", class: "toggle" });
  const caseBox = el("div", { class: "case" });
  const comment = el("section", { class: "comment", hidden: true });
  const claimed = el("section", { class: "claimed" });
  const ppc = el("section", { class: "ppc" });
  const tabButtons = Object.fromEntries(Object.entries(TABS).map(([name, label]) => [name,
    el("button", { type: "button", class: "tab", role: "tab", onclick: () => selectTab(name) }, label)]));
  const panels = { comments: el("div", { class: "content", role: "tabpanel" }, caseBox, comment, claimed, ppc) };
  for (const tab of Object.values(tagTabs)) {
    tab.section = el("section", { class: "send" });
    panels[tab.name] = el("div", { class: "content", role: "tabpanel", hidden: true }, tab.section);
  }
  const aside = el("aside", { class: "ps" },
    el("div", { class: "resize", title: "Drag to resize", onpointerdown: startResize }),
    el("header", {}, toggle, el("strong", { class: "brand", text: "PS Helper" }), el("nav", { class: "tabs", role: "tablist" }, Object.values(tabButtons))),
    Object.values(panels)
  );
  const lightbox = el("div", { class: "lightbox", hidden: true });
  root.append(aside, lightbox);
  document.documentElement.append(host);
  toggle.addEventListener("click", () => {
    layout.collapsed = !layout.collapsed;
    applyLayout();
    saveLayout();
  });
  addEventListener("resize", () => applyLayout());
  return { host, aside, toggle, caseBox, comment, claimed, ppc, tabButtons, panels, lightbox };
}

function selectTab(name, { save = true } = {}) {
  activeTab = TABS[name] ? name : "comments";
  for (const [tab, button] of Object.entries(ui.tabButtons)) {
    button.classList.toggle("active", tab === activeTab);
    button.setAttribute("aria-selected", String(tab === activeTab));
    ui.panels[tab].hidden = tab !== activeTab;
  }
  if (save) void chrome.storage.local.set({ [TAB_KEY]: activeTab }).catch(() => {
  });
  const tab = tagTabs[activeTab];
  if (tab && !tab.loaded) void renderTagTab(tab);
}

// Tag tab ("PS Send to client" — #ret-return-to-customer, "PS Dispose" — #ret-utilization): the order
// open on the left with all photos from its comments (carousel), and below it the AWS comments with
// the tab's tag. Picking an order in the list opens it on the left, in this window; the sidebar then
// shows its photos. Texts and photos are not stored.
async function renderTagTab(tab) {
  tab.loaded = true;
  const token = ++tab.token;
  const alive = () => token === tab.token;
  const { config } = tab;
  const uncheckedOnly = tab.uncheckedOnly;
  const listUrl = awsUrl("commentsList", { tag: config.tag, uncheckedOnly }).href;
  const selected = el("div", { class: "send-selected" });
  const ownComments = el("div", { class: "send-own" });
  const list = el("div", { class: "send-list" });
  const count = el("span", { class: "muted", text: "Loading comments…" });
  // Search over order number and comment text; hides the entries that do not match.
  const shown = [];
  const search = el("input", { type: "search", class: "send-search", placeholder: "Find order or text…", "aria-label": "Find order or text" });
  const applySearch = () => {
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    for (const { entry, node } of shown) {
      node.hidden = Boolean(query) && !entry.orderId.includes(query) && !entry.comment.toLowerCase().includes(query);
      if (!node.hidden) visible += 1;
    }
    return visible;
  };
  search.addEventListener("input", () => {
    const visible = applySearch();
    count.textContent = search.value.trim() ? `${visible} of ${shown.length} comments` : `${shown.length} comments`;
  });
  // How many comments with the tag are still waiting, and in how many orders.
  const tagsLeft = el("strong", { class: "tags-left", text: "…" });
  const ordersLeft = el("span", { class: "muted" });
  const updateTagsLeft = (loading) => {
    tagsLeft.textContent = `Tags left: ${shown.length}${loading ? "…" : ""}`;
    const orders = new Set(shown.map(({ entry }) => entry.orderId)).size;
    ordersLeft.textContent = `in ${orders} order${orders === 1 ? "" : "s"}${uncheckedOnly ? " · not processed" : " · all"}`;
  };
  let listComplete = false;
  // Orders of the loaded comments, oldest first: what the tab's list is built from.
  const listOrders = () => [...new Set(shown.map(({ entry }) => entry.orderId))];
  const views = {
    comments: el("div", { class: "send-view" },
      selected,
      el("div", { class: "send-head" }, el("h2", { text: "All comments" })),
      el("div", { class: "send-toolbar" },
        count,
        el("button", { type: "button", class: "link-button", onclick: () => void renderTagTab(tab) }, "Refresh"),
        el("a", { class: "small", href: listUrl, target: "_blank", rel: "noopener", text: "Open in AWS ↗" })
      ),
      search,
      list
    ),
    list: tagListView(tab, listOrders, () => listComplete, uncheckedOnly)
  };
  tab.section.replaceChildren(
    el("div", { class: "send-summary" }, tagsLeft, ordersLeft, chip(config.chip), tagFilterSwitch(tab, uncheckedOnly)),
    tagViewSwitch(tab, views),
    views.comments,
    views.list
  );
  void renderSelectedOrder(selected, ownComments, alive);
  // AWS lists the newest first; the sidebar shows the oldest first, re-sorted after every page.
  const addEntries = (entries) => {
    if (!alive()) return;
    for (const entry of entries) {
      shown.push({ entry, node: sendEntry(entry, config) });
      if (entry.orderId === pageOrderId) ownComments.append(translatableComment(entry.comment));
    }
    shown.sort((a, b) => compareOldestFirst(a.entry, b.entry));
    list.append(...shown.map(({ node }) => node));
    applySearch();
    count.textContent = `Loading… ${shown.length} comments`;
    updateTagsLeft(true);
  };
  let result;
  try {
    result = await readCommentsList(config.tag, { uncheckedOnly, onPage: addEntries });
  } catch (error) {
    if (alive()) {
      count.textContent = shown.length ? `${shown.length} comments (not all pages loaded)` : "";
      updateTagsLeft(true);
      list.append(note(`Comments: ${errorText(error)}`, "error"));
    }
    return;
  }
  if (!alive()) return;
  if (!shown.length) list.replaceChildren(note("No comments with this tag."));
  count.textContent = result.complete ? `${shown.length} comments, oldest first` : `${shown.length} comments (page limit reached)`;
  updateTagsLeft(!result.complete);
  listComplete = true;
  views.list.dispatchEvent(new Event("orders-loaded"));
  if (search.value.trim()) search.dispatchEvent(new Event("input"));
}

// "Comments" / list ("List to be send", "List to utilize") inside a tag tab; the choice is remembered.
function tagViewSwitch(tab, views) {
  const buttons = {};
  const select = (name, save = true) => {
    tab.view = views[name] ? name : "comments";
    for (const [key, view] of Object.entries(views)) {
      view.hidden = key !== tab.view;
      buttons[key].classList.toggle("active", key === tab.view);
      buttons[key].setAttribute("aria-pressed", String(key === tab.view));
    }
    if (save) void chrome.storage.local.set({ [tab.config.keys.view]: tab.view }).catch(() => {
    });
  };
  buttons.comments = el("button", { type: "button", class: "filter-option", onclick: () => select("comments") }, "Comments");
  buttons.list = el("button", { type: "button", class: "filter-option", onclick: () => select("list") }, tab.config.listTitle);
  select(tab.view, false);
  return el("div", { class: "filter-switch send-views", role: "group", "aria-label": "View" }, buttons.comments, buttons.list);
}

// Last place of the PPC: the latest history event that names a location.
function lastLocation(history) {
  let best = null;
  for (const event of history?.events || []) {
    const location = String(event.location || "").trim();
    if (!location || location === "-") continue;
    if (!best || String(event.dateRaw || "") >= String(best.dateRaw || "")) best = { dateRaw: event.dateRaw, location };
  }
  return best?.location || "";
}

// Rows of one order for the tag tab's list: one per reclamation PPC (Store Return rows of the order),
// with the PPC's last location and the article. A Store Return row of N pieces and N PPCs gives 1 each.
async function listRowsForOrder(orderId) {
  const claims = await readRetoureRowsByOrder(orderId);
  if (!claims.length) return [{ orderId, ppc: "", location: "No reclamation in Store Return", article: "", qty: 0 }];
  const rows = [];
  const seen = new Set();
  for (const claim of claims) {
    const qty = claim.ppcs.length ? Math.max(1, Math.round((claim.qty || claim.ppcs.length) / claim.ppcs.length)) : claim.qty || 0;
    for (const ppc of claim.ppcs.length ? claim.ppcs : [""]) {
      if (ppc && seen.has(ppc)) continue;
      seen.add(ppc);
      let location = "";
      if (ppc) {
        try {
          location = lastLocation(await readPpcHistory(ppc));
        } catch (error) {
          if (error?.code === "AWS_LOGIN_REQUIRED") throw error;
          location = "? (PPC history not loaded)";
        }
      }
      rows.push({ orderId, ppc, location, article: claim.article || "", qty });
    }
  }
  return rows;
}

// "List to be send" / "List to utilize": order — PPC — last location — article — qty for the orders
// of the loaded comments (current filter, oldest first). Built on demand, one order at a time; kept
// in storage.local under the tab's own key (no customer data: order numbers, PPCs, locations,
// articles, quantities), so an interrupted build continues with the orders not yet in the list.
function tagListView(tab, getOrders, isComplete, uncheckedOnly) {
  const { config } = tab;
  let rows = [];
  let builtAt = "";
  let building = false;
  const status = el("span", { class: "muted" });
  const summary = el("span", { class: "muted" });
  const empty = note("The list is empty. “Build list” adds the orders of the comments above.");
  const tbody = el("tbody");
  const table = el("table", { class: "send-table", hidden: true },
    el("thead", {}, el("tr", {}, ["Order", "PPC", "Last location", "Article", "Qty", ""].map((head) => el("th", { text: head })))),
    tbody
  );
  const save = () => chrome.storage.local.set({ [config.keys.list]: { rows, builtAt } }).catch(() => {
  });
  const render = () => {
    tbody.replaceChildren(...rows.map((row, index) => el("tr", { class: row.orderId === pageOrderId ? "current" : null },
      el("td", {}, el("a", { href: new URL(`/order/view/${row.orderId}`, AWS_ORIGIN).href, text: row.orderId })),
      el("td", { class: "nowrap" }, row.ppc || "—", row.ppc ? copyButton(row.ppc) : null),
      el("td", { text: row.location || "—" }),
      el("td", {}, row.article || "—", row.article ? copyButton(row.article) : null),
      el("td", { class: "num", text: row.qty ? String(row.qty) : "—" }),
      el("td", {}, el("button", {
        type: "button",
        class: "copy",
        title: "Remove from the list",
        onclick: () => {
          rows.splice(index, 1);
          void save();
          render();
        }
      }, "×"))
    )));
    table.hidden = !rows.length;
    empty.hidden = Boolean(rows.length);
    const orders = new Set(rows.map((row) => row.orderId)).size;
    summary.textContent = rows.length ? `${rows.length} row${rows.length === 1 ? "" : "s"} · ${orders} order${orders === 1 ? "" : "s"}${builtAt ? ` · built ${builtAt}` : ""}` : "";
  };
  const buildButton = el("button", { type: "button", class: "copy-text" }, "Build list");
  const updateBuildLabel = () => {
    const done = new Set(rows.map((row) => row.orderId));
    const left = getOrders().filter((orderId) => !done.has(orderId)).length;
    buildButton.textContent = isComplete() ? `Build list (${left} order${left === 1 ? "" : "s"} to add)` : "Build list (loading orders…)";
  };
  const build = async ({ reset = false } = {}) => {
    if (building) return;
    if (!isComplete()) {
      status.textContent = "Wait until all comments are loaded.";
      return;
    }
    building = true;
    buildButton.disabled = true;
    if (reset) {
      rows = [];
      builtAt = "";
      render();
    }
    const done = new Set(rows.map((row) => row.orderId));
    const orders = getOrders().filter((orderId) => !done.has(orderId));
    try {
      for (const [index, orderId] of orders.entries()) {
        status.textContent = `Order ${index + 1} / ${orders.length}: ${orderId}…`;
        let added;
        try {
          added = await listRowsForOrder(orderId);
        } catch (error) {
          if (error?.code === "AWS_LOGIN_REQUIRED") throw error;
          added = [{ orderId, ppc: "", location: `Store Return: ${errorText(error)}`, article: "", qty: 0 }];
        }
        if (!table.isConnected) return;
        rows.push(...added);
        builtAt = new Date().toLocaleString("pl-PL");
        void save();
        render();
        updateBuildLabel();
      }
      if (reset) void save();
      status.textContent = reset
        ? `Reloaded: ${orders.length} order${orders.length === 1 ? "" : "s"}, ${rows.length} row${rows.length === 1 ? "" : "s"}.`
        : orders.length ? `Done: ${orders.length} order${orders.length === 1 ? "" : "s"} added.` : "All orders are already in the list.";
    } catch (error) {
      status.textContent = `Stopped: ${errorText(error)} “Build list” continues from here.`;
    } finally {
      building = false;
      buildButton.disabled = false;
    }
  };
  buildButton.addEventListener("click", () => void build());
  // Reload: fresh comments list (drops orders already processed), then the whole table again with
  // fresh Store Return rows and locations. The tab is redrawn, so the request is handed over in
  // tab.reloadPending and picked up by the new view once its orders are loaded.
  const reloadButton = el("button", {
    type: "button",
    class: "copy-text",
    title: "Load the comments again and rebuild the whole list with current locations",
    onclick: () => {
      if (building) return;
      tab.reloadPending = true;
      clearAwsCache();
      void renderTagTab(tab);
    }
  }, "Reload");
  const toTsv = () => [["Order", "PPC", "Last location", "Article", "Qty"], ...rows.map((row) => [row.orderId, row.ppc, row.location, row.article, row.qty || ""])]
    .map((cells) => cells.map((cell) => String(cell ?? "").replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
  const view = el("div", { class: "send-view", hidden: true },
    el("div", { class: "send-head" }, el("h2", { text: config.listTitle }), el("span", { class: "muted", text: uncheckedOnly ? "· not processed" : "· all" })),
    el("div", { class: "send-toolbar" },
      buildButton,
      reloadButton,
      el("button", {
        type: "button",
        class: "copy-text",
        title: "A4 list sorted by shelf location, for picking",
        onclick: () => {
          if (!rows.length) {
            status.textContent = "The list is empty — build it first.";
            return;
          }
          printPickList(rows, { title: config.pickTitle, builtAt, filter: uncheckedOnly ? "not processed" : "all" });
        }
      }, "Print pick list"),
      copyTextButton("Copy table", toTsv),
      el("button", {
        type: "button",
        class: "link-button",
        onclick: () => {
          if (!rows.length || !confirm("Clear the whole list?")) return;
          rows = [];
          builtAt = "";
          void save();
          render();
          updateBuildLabel();
        }
      }, "Clear")
    ),
    status,
    summary,
    empty,
    table
  );
  updateBuildLabel();
  const restored = chrome.storage.local.get(config.keys.list).then((stored) => {
    const saved = stored?.[config.keys.list];
    rows = Array.isArray(saved?.rows) ? saved.rows.filter((row) => ORDER_RE.test(String(row?.orderId || ""))) : [];
    builtAt = typeof saved?.builtAt === "string" ? saved.builtAt : "";
    render();
    updateBuildLabel();
  }).catch(() => {
  });
  view.addEventListener("orders-loaded", () => {
    updateBuildLabel();
    if (!tab.reloadPending) return;
    tab.reloadPending = false;
    void restored.then(() => build({ reset: true }));
  });
  return view;
}

// Shelf location as sortable parts: "701-01-4C-3 (Warehouse PLR)" → [701,""], [1,""], [4,"C"], [3,""].
// Null when there is no shelf ("- (Warehouse PLR)", empty, error text).
function locationParts(location) {
  const code = String(location || "").split("(")[0].trim();
  if (!/^\d/.test(code)) return null;
  return code.split(/[-\s/]+/).filter(Boolean).map((part) => {
    const match = part.match(/^(\d+)(.*)$/);
    return match ? [Number(match[1]), match[2].toUpperCase()] : [Number.MAX_SAFE_INTEGER, part.toUpperCase()];
  });
}

// 701-01-4C-3 < 701-01-4C-4 < 701-02-4C-3: part by part, number first, then the letters after it.
function compareLocations(a, b) {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    if (!a[index]) return -1;
    if (!b[index]) return 1;
    if (a[index][0] !== b[index][0]) return a[index][0] - b[index][0];
    if (a[index][1] !== b[index][1]) return a[index][1] < b[index][1] ? -1 : 1;
  }
  return 0;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
}

// A4 pick list: the rows of a tag tab's list sorted by shelf location (rows without a shelf at the
// end), a heavy line where the rack (first two parts) changes, an empty ✓ box per row. Printed from
// a hidden frame with Chrome's print dialog (preview, printer or PDF).
function printPickList(rows, { title = "", builtAt = "", filter = "" } = {}) {
  const items = rows.filter((row) => row.ppc || row.article).map((row) => ({ ...row, parts: locationParts(row.location) }));
  const skipped = new Set(rows.filter((row) => !row.ppc && !row.article).map((row) => row.orderId)).size;
  items.sort((a, b) => {
    if (a.parts && b.parts) return compareLocations(a.parts, b.parts) || a.location.localeCompare(b.location) || a.article.localeCompare(b.article);
    if (a.parts || b.parts) return a.parts ? -1 : 1;
    return a.location.localeCompare(b.location) || a.article.localeCompare(b.article) || a.orderId.localeCompare(b.orderId);
  });
  const orders = new Set(items.map((row) => row.orderId)).size;
  const pieces = items.reduce((sum, row) => sum + (Number(row.qty) || 0), 0);
  let previousRack = "";
  let shelfless = false;
  const body = items.map((row, index) => {
    const rack = row.parts ? row.parts.slice(0, 2).map(([number, letters]) => `${number}${letters}`).join("-") : "";
    const classes = [];
    let group = "";
    if (row.parts && index > 0 && rack !== previousRack) classes.push("rack-start");
    if (!row.parts && !shelfless) {
      shelfless = true;
      group = `<tr class="group"><td colspan="7">No shelf location</td></tr>`;
    }
    previousRack = rack;
    return `${group}<tr class="${classes.join(" ")}"><td class="n">${index + 1}</td><td>${escapeHtml(row.orderId)}</td><td class="mono">${escapeHtml(row.ppc || "—")}</td>`
      + `<td class="loc">${escapeHtml(row.location || "—")}</td><td class="art">${escapeHtml(row.article || "—")}</td>`
      + `<td class="qty">${escapeHtml(row.qty || "—")}</td><td class="check"></td></tr>`;
  }).join("");
  const printedAt = new Date().toLocaleString("pl-PL");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pick list ${escapeHtml(printedAt)}</title><style>
@page { size: A4 portrait; margin: 12mm 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.3 Arial, Helvetica, sans-serif; color: #000; }
h1 { font-size: 15pt; margin: 0 0 2mm; }
.meta { font-size: 9pt; margin: 0 0 4mm; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { text-align: left; font-size: 9pt; border-bottom: 1.5pt solid #000; padding: 1.5mm 1.5mm; }
td { border-bottom: 0.5pt solid #999; padding: 1.6mm 1.5mm; vertical-align: top; }
tr { break-inside: avoid; }
tr.rack-start td { border-top: 1.5pt solid #000; }
tr.group td { font-weight: bold; background: #eee; border-top: 1.5pt solid #000; }
.n { width: 8mm; color: #555; }
.mono { font-family: "Courier New", monospace; font-size: 9.5pt; white-space: nowrap; }
.loc { font-weight: bold; font-size: 11pt; }
.art { font-weight: bold; }
.qty { text-align: right; font-weight: bold; font-size: 11pt; width: 12mm; }
.check { width: 10mm; }
.check::after { content: ""; display: inline-block; width: 4.5mm; height: 4.5mm; border: 1pt solid #000; }
</style></head><body>
<h1>Pick list${title ? ` · ${escapeHtml(title)}` : ""}</h1>
<p class="meta">Printed ${escapeHtml(printedAt)}${builtAt ? ` · list built ${escapeHtml(builtAt)}` : ""}${filter ? ` · ${escapeHtml(filter)}` : ""} · ${items.length} rows · ${pieces} pcs · ${orders} orders · sorted by location${skipped ? ` · ${skipped} order${skipped === 1 ? "" : "s"} without reclamation not listed` : ""}</p>
<table><thead><tr><th>#</th><th>Order</th><th>PPC</th><th>Last location</th><th>Article</th><th>Qty</th><th>✓</th></tr></thead><tbody>${body}</tbody></table>
</body></html>`;
  const frame = document.createElement("iframe");
  for (const [name, value] of Object.entries({ position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0", visibility: "hidden" })) {
    frame.style.setProperty(name, value, "important");
  }
  frame.srcdoc = html;
  frame.addEventListener("load", () => {
    const remove = () => frame.remove();
    frame.contentWindow.addEventListener("afterprint", remove, { once: true });
    setTimeout(remove, 10 * 60 * 1000);
    frame.contentWindow.focus();
    frame.contentWindow.print();
  }, { once: true });
  document.documentElement.append(frame);
}

// "Not processed" (Sprawdzony: Nie) / "All"; the choice is remembered and reloads the list.
function tagFilterSwitch(tab, uncheckedOnly) {
  const option = (label, value, title) => el("button", {
    type: "button",
    class: value === uncheckedOnly ? "filter-option active" : "filter-option",
    title,
    "aria-pressed": String(value === uncheckedOnly),
    onclick: () => {
      if (value === tab.uncheckedOnly) return;
      tab.uncheckedOnly = value;
      void chrome.storage.local.set({ [tab.config.keys.filter]: value ? "unchecked" : "all" }).catch(() => {
      });
      void renderTagTab(tab);
    }
  }, label);
  return el("div", { class: "filter-switch", role: "group", "aria-label": "Filter" },
    option("Not processed", true, "Sprawdzony: Nie — comments nobody has checked yet"),
    option("All", false, "Checked and not checked comments"));
}

// "Data utworzenia" ascending; the comment ID (it grows over time) when a date is missing or equal.
function compareOldestFirst(a, b) {
  if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return (Number(a.commentId) || 0) - (Number(b.commentId) || 0);
}

// Photos attached to the comments of the order open on the left, loaded one by one.
async function renderSelectedOrder(box, ownComments, alive) {
  const status = el("span", { class: "muted", text: "Loading…" });
  const gallery = el("div", { class: "gallery" });
  const claims = el("div", { class: "send-claims" }, note("Loading the reclamation from Store Return…"));
  const histories = el("div", { class: "ppc" });
  // A framed block with its own header and labelled parts, so it does not run into the list below.
  const part = (title, content, extra = null) => el("section", { class: "send-section" }, el("h3", {}, title, extra), content);
  box.replaceChildren(
    el("div", { class: "send-selected-head" },
      el("span", { class: "send-selected-label", text: "Open order" }),
      el("span", { class: "send-order", text: pageOrderId }),
      copyButton(pageOrderId)
    ),
    el("div", { class: "send-selected-body" },
      part("Reclamation", claims),
      part("Photos", gallery, status),
      part("Comment", ownComments),
      part("PPC history", histories)
    )
  );
  void renderOrderClaims(claims, histories, alive);
  let photos;
  try {
    photos = await readOrderCommentPhotos(pageOrderId);
  } catch (error) {
    if (alive()) {
      status.textContent = `· ${errorText(error)}`;
      status.className = "error";
    }
    return;
  }
  if (!alive()) return;
  if (!photos.length) {
    status.textContent = "· no photos in the comments";
    return;
  }
  const urls = [];
  let failed = 0;
  for (const photo of photos) {
    try {
      urls.push(URL.createObjectURL(await readCommentPhoto(pageOrderId, photo)));
    } catch {
      failed += 1;
    }
    if (!alive()) {
      urls.forEach((url) => URL.revokeObjectURL(url));
      return;
    }
    status.textContent = `· photos ${urls.length + failed} / ${photos.length}`;
    if (urls.length === 1 || urls.length === photos.length - failed) renderGallery(gallery, [...urls]);
  }
  status.textContent = `· ${urls.length} photo${urls.length === 1 ? "" : "s"}${failed ? `, ${failed} not loaded` : ""}`;
  if (urls.length) renderGallery(gallery, urls);
}

// Articles and PPCs the order's reclamations (RMA) were created for: Store Return rows of this order,
// then the PPC history of each of those PPCs (with return reasons under its orders).
async function renderOrderClaims(box, histories, alive) {
  let rows;
  try {
    rows = await readRetoureRowsByOrder(pageOrderId);
  } catch (error) {
    if (alive()) box.replaceChildren(note(`Store Return: ${errorText(error)}`, "error"));
    return;
  }
  if (!alive()) return;
  if (!rows.length) {
    box.replaceChildren(note("No reclamation for this order in Store Return."));
    return;
  }
  box.replaceChildren(...rows.map((row) => el("div", { class: "send-claim" },
    el("div", { class: "item-head" },
      el("strong", { text: row.article || "—" }), row.article ? copyButton(row.article) : null,
      row.qty ? el("span", { class: "muted", text: ` · ${row.qty} pcs` }) : null
    ),
    row.ppcs.map((ppc) => el("div", { class: "item-ppcs" }, el("span", { class: "muted", text: "PPC " }), ppc, copyButton(ppc))),
    el("dl", { class: "facts" }, [["RMA", row.rma], ["Reason", row.reason], ["Status", row.status]]
      .filter(([, value]) => value)
      .map(([label, value]) => [el("dt", { text: label }), el("dd", { text: value })]))
  )));
  const entries = [...new Map(rows.flatMap((row) => row.ppcs.map((ppc) => [ppc, row.article]))).entries()];
  const slots = entries.map(() => el("div", { class: "ppc-slot" }, note("Loading PPC history…")));
  histories.replaceChildren(...slots);
  const loaded = [];
  for (const [index, [ppc, article]] of entries.entries()) {
    const result = await renderPpcHistory(ppc, alive, slots[index], `${article || "?"} · PPC ${ppc}`);
    if (!alive()) return;
    if (result) loaded.push(result);
  }
  for (const result of loaded) {
    for (const [orderId, boxes] of result.reasonBoxes) {
      await renderReturnReason(orderId, result.ppc, boxes, alive);
      if (!alive()) return;
    }
  }
}

// Customer comment with "RU" / "PL" translation (Chrome, on this computer) and "Original" to go back.
function translatableComment(text) {
  const paragraph = el("p", { class: "send-comment", text });
  const status = el("span", { class: "translate-status" });
  const setStatus = (value, tone = "") => {
    status.textContent = value;
    status.className = tone ? `translate-status ${tone}` : "translate-status";
  };
  const original = el("button", {
    type: "button",
    class: "link-button",
    hidden: true,
    onclick: () => {
      paragraph.textContent = text;
      original.hidden = true;
      setStatus("");
    }
  }, "Original");
  const translateTo = (target) => async () => {
    setStatus("Translating…");
    try {
      const result = await translateFreeText(text, target, {
        onProgress: (loaded) => setStatus(`Downloading Chrome translator… ${Math.round(loaded * 100)}%`)
      });
      if (result.same) {
        setStatus(`Already in ${target.toUpperCase()}`);
        return;
      }
      paragraph.textContent = result.text;
      original.hidden = false;
      setStatus(`${result.from.toUpperCase()} → ${target.toUpperCase()} · Chrome translator, address lines kept`);
    } catch (error) {
      setStatus(freeTranslateErrorText(error), "error");
    }
  };
  return el("div", { class: "send-comment-box" },
    paragraph,
    el("div", { class: "translate-bar" },
      el("button", { type: "button", class: "lang-button", title: "Translate into Russian", onclick: translateTo("ru") }, "RU"),
      el("button", { type: "button", class: "lang-button", title: "Translate into Polish", onclick: translateTo("pl") }, "PL"),
      original,
      status
    )
  );
}

function freeTranslateErrorText(error) {
  if (error?.code === "NO_DETECTOR" || error?.code === "UNSUPPORTED") return "Chrome translation is not available here (Chrome 138+).";
  if (error?.code === "UNKNOWN_LANGUAGE") return "Could not detect the language of this comment.";
  if (error?.code === "UNAVAILABLE") return "Chrome cannot translate from this language.";
  if (error?.name === "NotAllowedError") return "Click again to let Chrome download the translator.";
  return "Translation failed.";
}

function sendEntry(entry, config) {
  const current = entry.orderId === pageOrderId;
  const otherTags = entry.tags.filter((tag) => tag.toLowerCase() !== config.chip.toLowerCase());
  return el("article", {
    class: current ? "send-item current" : "send-item",
    title: current ? "Open on the left" : `Open order ${entry.orderId} on the left`,
    onclick: (event) => {
      if (current || event.target.closest("button, a")) return;
      location.assign(new URL(`/order/view/${entry.orderId}`, AWS_ORIGIN).href);
    }
  },
    el("div", { class: "send-item-head" },
      el("a", { class: "send-order", href: new URL(`/order/view/${entry.orderId}`, AWS_ORIGIN).href, text: entry.orderId }),
      copyButton(entry.orderId),
      current ? chip("open", "warn") : null,
      otherTags.map((tag) => chip(tag)),
      entry.createdAt ? el("span", { class: "send-date muted", text: entry.createdAt }) : null
    ),
    entry.comment ? translatableComment(entry.comment) : note("(no text)")
  );
}

function normalizeIssue(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

// Claimed pieces of the case: the "Artykuł i PPC" lines (one PPC each), or the single
// Article Nr / PPC of older cases.
function caseLines(currentCase) {
  if (!currentCase) return [];
  if (Array.isArray(currentCase.items) && currentCase.items.length) {
    return currentCase.items.map((item) => ({ article: item.article || "", ppc: normalizePpc(item.ppc), issue: item.issue || currentCase.issue || "" }));
  }
  if (!currentCase.article && !currentCase.ppc) return [];
  return [{ article: currentCase.article || "", ppc: normalizePpc(currentCase.ppc), issue: currentCase.issue || "" }];
}

// With "Artykuł i PPC" every line is one returned piece, so the line count is the quantity.
function caseCountsPieces(currentCase) {
  return Array.isArray(currentCase?.items) && currentCase.items.length > 0;
}

function unitKey(line) {
  return normalizeArticle(line.article) || `ppc:${line.ppc}`;
}

// One unit per claimed article (or per PPC when the article is unknown), with its PPCs and issues.
function claimUnits(lines) {
  const units = new Map();
  for (const line of lines) {
    const key = unitKey(line);
    if (!units.has(key)) units.set(key, { key, article: line.article, ppcs: [], lines: [], pieces: 0 });
    const unit = units.get(key);
    unit.pieces += 1;
    unit.lines.push(line);
    if (line.ppc && !unit.ppcs.includes(line.ppc)) unit.ppcs.push(line.ppc);
  }
  return [...units.values()];
}

function renderCase(currentCase) {
  const lines = caseLines(currentCase);
  const caseIssue = normalizeIssue(currentCase?.issue);
  ui.caseBox.replaceChildren(...[
    el("div", { class: "order" }, el("span", { text: pageOrderId }), copyButton(pageOrderId)),
    currentCase?.issue ? el("div", { class: "issue", text: currentCase.issue }) : null,
    ...lines.map((line) => el("div", { class: "case-line" },
      line.article ? [el("span", { class: "case-article", text: line.article }), copyButton(line.article)] : null,
      line.ppc ? [el("span", { class: "muted", text: line.article ? " · PPC " : "PPC " }), el("span", { text: line.ppc }), copyButton(line.ppc)] : null,
      line.issue && normalizeIssue(line.issue) !== caseIssue ? el("span", { class: "line-issue", text: ` · ${line.issue}` }) : null
    )),
    currentCase ? null : note("This order is not the case open in AppSheet.")
  ].filter(Boolean));
  renderComment();
}

// "A", "A and B", "A, B and C" (RU: "и").
function joinList(values, lang) {
  const list = values.filter(Boolean);
  if (list.length <= 1) return list[0] || "";
  const last = list.pop();
  return `${list.join(", ")} ${lang === "ru" ? "и" : "and"} ${last}`;
}

// Comments go one per problem: pieces with the same Issue share one comment listing their articles.
function commentGroups() {
  const lines = caseLines(shownCase);
  const groups = new Map();
  for (const line of lines.length ? lines : [{ article: "", ppc: "", issue: shownCase?.issue || "" }]) {
    const key = normalizeIssue(line.issue) || "-";
    if (!groups.has(key)) groups.set(key, { key, issue: line.issue, lines: [] });
    groups.get(key).lines.push(line);
  }
  return [...groups.values()];
}

// Articles of one comment with their quantity and the Store Return reasons seen for them.
function groupArticles(group) {
  const countsPieces = caseCountsPieces(shownCase);
  const articles = new Map();
  for (const line of group.lines) {
    const claimed = claimedUnits.get(unitKey(line));
    const article = line.article || claimed?.article || "";
    const key = normalizeArticle(article) || unitKey(line);
    if (!articles.has(key)) articles.set(key, { article, pieces: 0, claimed });
    articles.get(key).pieces += 1;
  }
  return [...articles.values()].map((entry) => ({
    article: entry.article,
    qty: countsPieces ? entry.pieces : entry.claimed?.qty || 0,
    reasons: entry.claimed?.reasons || []
  }));
}

function commentField(label, input, wide = false) {
  return el("label", { class: wide ? "field wide" : "field" }, el("span", { text: label }), input);
}

// Ready-made AWS order comments, one block per problem. Several problems in one case get several
// blocks and a "Copy all" button.
function renderComment() {
  ui.comment.hidden = !shownCase;
  if (!shownCase) {
    ui.comment.replaceChildren();
    return;
  }
  const groups = commentGroups();
  const multi = groups.length > 1;
  const blocks = groups.map((group) => buildCommentBlock(group, multi));
  ui.comment.replaceChildren(...[
    el("h2", { text: multi ? `AWS comments · ${groups.length} problems` : "AWS comment" }),
    ...blocks.map((block) => block.node),
    multi ? el("div", { class: "comment-footer" },
      copyTextButton("Copy all EN + RU", () => {
        const en = blocks.map((block) => block.en()).filter(Boolean).join("\n\n");
        const ru = blocks.map((block) => block.ru()).filter(Boolean).join("\n\n");
        return [en, ru].filter(Boolean).join("\n\n");
      })
    ) : null
  ].filter(Boolean));
}

// One comment: the problem is picked from the list (some follow the Issue or the Store Return
// reason by themselves); X becomes the articles with quantity, other letters get inputs.
function buildCommentBlock(group, multi) {
  let state = commentStates.get(group.key);
  if (!state) {
    state = { picked: null, inputs: {}, articleInputs: [], edits: {} };
    commentStates.set(group.key, state);
  }
  const articles = groupArticles(group);
  const template = state.picked || templateFor(group.issue, ...articles.flatMap((entry) => entry.reasons));
  const node = el("div", { class: multi ? "comment-group multi" : "comment-group" });
  const block = { node, en: () => "", ru: () => "" };
  const picker = el("select", {
    class: "template-picker",
    title: "Problem",
    onchange: (event) => {
      state.picked = COMMENT_TEMPLATES[Number(event.currentTarget.value)] || null;
      state.edits = {};
      renderComment();
    }
  },
    el("option", { value: "", text: "— choose the problem —" }),
    COMMENT_TEMPLATES.map((entry, index) => el("option", { value: String(index), selected: entry === template, text: `${index + 1}. ${entry.title}` }))
  );
  const title = multi ? el("div", { class: "group-title" },
    el("strong", { text: group.issue || "No Issue" }),
    el("span", { class: "muted", text: ` · ${articles.map((entry) => entry.article || "?").join(", ")}` })
  ) : null;
  const head = [title, picker].filter(Boolean);
  if (!template) {
    node.append(...head, note("Choose the problem to get a ready comment."));
    return block;
  }
  if (template.noComment) {
    node.append(...head, el("p", { class: "no-comment", text: template.noComment }));
    return block;
  }
  const placeholders = templatePlaceholders(template);
  const articleRows = () => articles.map((entry, index) => ({
    article: state.articleInputs[index]?.article ?? entry.article,
    qty: state.articleInputs[index]?.qty ?? entry.qty
  }));
  const input = (props, onValue) => el("input", {
    type: "text",
    ...props,
    oninput: (event) => {
      onValue(event.currentTarget.value);
      update();
    }
  });
  const setArticleInput = (index, key, value) => {
    state.articleInputs[index] = { ...state.articleInputs[index], [key]: value };
  };
  const fields = [];
  if (placeholders.includes("article")) {
    articleRows().forEach((row, index) => {
      fields.push(commentField(articles.length > 1 ? `Article ${index + 1} (X)` : "Article (X)",
        input({ value: row.article || "", placeholder: "X" }, (value) => setArticleInput(index, "article", value))));
      fields.push(commentField("Qty",
        input({ type: "number", min: "1", max: "999", class: "qty", value: row.qty || "" }, (value) => setArticleInput(index, "qty", value))));
    });
  }
  for (const name of placeholders.filter((placeholder) => TEMPLATE_FIELDS[placeholder])) {
    fields.push(commentField(TEMPLATE_FIELDS[name].label,
      input({ value: state.inputs[name] || "", placeholder: TEMPLATE_FIELDS[name].empty }, (value) => {
        state.inputs[name] = value;
      }), true));
  }
  const missing = el("p", { class: "error", hidden: true });
  // Both texts are editable. A change in one is carried into the other after a short pause:
  // unchanged sentences take the template's wording, new ones go through Chrome's translator.
  const generated = { en: "", ru: "" };
  const editors = {
    en: el("textarea", { class: "comment-edit", lang: "en", spellcheck: "true", "aria-label": "EN comment" }),
    ru: el("textarea", { class: "comment-edit", lang: "ru", spellcheck: "true", "aria-label": "RU comment" })
  };
  const statuses = { en: el("span", { class: "translate-status" }), ru: el("span", { class: "translate-status" }) };
  const setStatus = (lang, text, tone = "") => {
    statuses[lang].textContent = text;
    statuses[lang].className = tone ? `translate-status ${tone}` : "translate-status";
  };
  let translateTimer = 0;
  let translateToken = 0;
  const reset = el("button", {
    type: "button",
    class: "link-button",
    hidden: true,
    title: "Drop the edits; fields above change only the template text",
    onclick: () => {
      clearTimeout(translateTimer);
      translateToken += 1;
      state.edits = {};
      setStatus("en", "");
      setStatus("ru", "");
      update();
    }
  }, "Reset to template");
  async function translateInto(target) {
    const source = OTHER_LANG[target];
    const token = ++translateToken;
    if (!editors[target].isConnected) return;
    setStatus(target, "Translating…");
    try {
      const { text, machineCount } = await translateComment(editors[source].value, source, target, {
        pairs: sentencePairs(generated[source], generated[target]),
        onProgress: (loaded) => {
          if (token === translateToken) setStatus(target, `Downloading Chrome translator… ${Math.round(loaded * 100)}%`);
        }
      });
      if (token !== translateToken || !editors[target].isConnected) return;
      state.edits[target] = text;
      editors[target].value = text;
      reset.hidden = false;
      setStatus(target, machineCount
        ? `Updated from ${source.toUpperCase()}: ${machineCount} sentence(s) by Chrome translator — check them`
        : `Updated from ${source.toUpperCase()}`, machineCount ? "warn-text" : "");
    } catch (error) {
      if (token === translateToken) setStatus(target, translateErrorText(error, source), "error");
    }
  }
  for (const lang of ["en", "ru"]) {
    editors[lang].addEventListener("input", () => {
      state.edits[lang] = editors[lang].value;
      reset.hidden = false;
      setStatus(lang, "Edited");
      clearTimeout(translateTimer);
      translateTimer = setTimeout(() => void translateInto(OTHER_LANG[lang]), TRANSLATE_DELAY_MS);
    });
  }
  function update() {
    const rows = articleRows();
    for (const lang of ["en", "ru"]) {
      const article = joinList(rows.map((row) => articleWithQty(row.article, row.qty, lang)), lang);
      generated[lang] = fillTemplate(template[lang], { ...state.inputs, article });
      const text = state.edits[lang] ?? generated[lang];
      if (editors[lang].value !== text) editors[lang].value = text;
    }
    reset.hidden = state.edits.en === undefined && state.edits.ru === undefined;
    const empty = [
      placeholders.includes("article") && rows.some((row) => !String(row.article || "").trim()) ? "Article (X)" : "",
      ...placeholders.filter((name) => TEMPLATE_FIELDS[name] && !String(state.inputs[name] || "").trim()).map((name) => TEMPLATE_FIELDS[name].label)
    ].filter(Boolean);
    missing.textContent = empty.length ? `Fill in before copying: ${empty.join(", ")}` : "";
    missing.hidden = !empty.length;
  }
  const textBlock = (lang) => el("div", { class: "comment-text" },
    el("div", { class: "comment-head" },
      el("strong", { text: lang.toUpperCase() }),
      el("span", { class: "comment-actions" },
        el("button", {
          type: "button",
          class: "link-button",
          title: `Translate the ${OTHER_LANG[lang].toUpperCase()} text into this one`,
          onclick: () => {
            clearTimeout(translateTimer);
            void translateInto(lang);
          }
        }, `From ${OTHER_LANG[lang].toUpperCase()}`),
        copyTextButton(`Copy ${lang.toUpperCase()}`, () => editors[lang].value)
      )
    ),
    editors[lang],
    statuses[lang]
  );
  // append() would print a null as the text "null", so empty parts are filtered out.
  node.append(...[
    ...head,
    fields.length ? el("div", { class: "fields" }, fields) : null,
    missing,
    textBlock("en"),
    textBlock("ru"),
    el("div", { class: "comment-footer" },
      copyTextButton("Copy EN + RU", () => `${editors.en.value}\n\n${editors.ru.value}`),
      reset
    )
  ].filter(Boolean));
  update();
  block.en = () => editors.en.value;
  block.ru = () => editors.ru.value;
  return block;
}

function translateErrorText(error, source) {
  if (error?.code === "UNSUPPORTED") return "Chrome translator is not available here (Chrome 138+) — edit this text by hand.";
  if (error?.code === "UNAVAILABLE") return "Chrome cannot translate RU ↔ EN on this computer — edit this text by hand.";
  if (error?.name === "NotAllowedError") return `Click “From ${source.toUpperCase()}” to let Chrome download the translator.`;
  return "Translation failed — edit this text by hand.";
}

function readOrderItems() {
  try {
    return parseOrderViewDocument(document, pageOrderId, {
      sourceUrl: location.href,
      rawHtml: document.documentElement.outerHTML
    }).items || [];
  } catch {
    return [];
  }
}

function itemCard({ article, qty, productId, chips = [], facts = [], ppcs = [], returned = 0 }, token) {
  const gallery = el("div", { class: "gallery" }, note(productId ? "Loading photos…" : "No product ID — no photos."));
  if (PRODUCT_RE.test(productId || "")) void loadPhotos(productId, gallery, token);
  return el("article", { class: "item" },
    el("div", { class: "item-head" }, el("strong", { text: article || "—" }), article ? copyButton(article) : null),
    el("div", { class: "item-meta" },
      `In order ${qty || "?"}`,
      returned ? ` · Returned ${returned}` : null,
      productId ? [" · ID ", el("a", { href: new URL(`/products/view/${productId}`, AWS_ORIGIN).href, target: "_blank", rel: "noopener", text: productId })] : null
    ),
    ppcs.length ? el("div", { class: "item-ppcs" }, ppcs.map(({ ppc, issue }) => el("div", {},
      el("span", { class: "muted", text: "PPC " }), ppc, copyButton(ppc),
      issue ? el("span", { class: "line-issue", text: ` · ${issue}` }) : null
    ))) : null,
    chips.length ? el("div", { class: "chips" }, chips) : null,
    facts.length ? el("dl", { class: "facts" }, facts.map(([label, value]) => [el("dt", { text: label }), el("dd", { text: value })])) : null,
    gallery
  );
}

function orderItemChips(item) {
  const chips = [];
  if (item.isDrop) chips.push(chip("DROP", "bad"));
  if (item.inPack) chips.push(chip(`In Pack: ${item.inPack} pcs`, "warn"));
  if (item.plc) chips.push(chip(`PLC ${item.supplierCode}`, "warn"));
  else if (item.isBulk) chips.push(chip("BULK"));
  return chips;
}

// RMA / reason / status of every distinct Store Return row (two PPCs of one RMA share a row).
function retoureFacts(rows, item = null) {
  const seen = new Set();
  const facts = [];
  for (const row of rows) {
    const key = [row.rma, row.reason, row.status].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    facts.push(...[["RMA", row.rma], ["Reason", row.reason], ["Status", row.status]].filter(([, value]) => value));
  }
  if (!facts.length && item?.returnReason) facts.push(["Reason", item.returnReason]);
  return facts;
}

async function loadPhotos(productId, gallery, token) {
  try {
    const product = await readProductView(productId);
    if (token !== claimToken) return;
    const photos = product.photos || [];
    if (!photos.length) {
      gallery.replaceChildren(note("No product photos in AWS."));
      return;
    }
    renderGallery(gallery, photos);
  } catch (error) {
    if (token === claimToken) gallery.replaceChildren(note(`Photos: ${errorText(error)}`, "error"));
  }
}

// Carousel: clicking the large photo flips through them (right half — next, left half — previous),
// thumbnails select, ⛶ opens full screen.
function renderGallery(gallery, photos) {
  const several = photos.length > 1;
  let current = 0;
  const image = el("img", { src: photos[0], alt: "", referrerpolicy: "no-referrer" });
  const counter = el("span", { class: "photo-counter" });
  const thumbs = photos.map((src, index) => el("button", {
    type: "button",
    class: "photo",
    title: `Photo ${index + 1} of ${photos.length}`,
    onclick: () => show(index)
  }, el("img", { src, alt: "", loading: "lazy", referrerpolicy: "no-referrer" })));
  const show = (index) => {
    current = (index + photos.length) % photos.length;
    image.src = photos[current];
    counter.textContent = `${current + 1} / ${photos.length}`;
    thumbs.forEach((thumb, thumbIndex) => thumb.classList.toggle("active", thumbIndex === current));
  };
  const main = el("button", {
    type: "button",
    class: "photo main",
    title: several ? "Click: right half — next photo, left half — previous" : "Full screen",
    onclick: (event) => {
      if (!several) {
        openLightbox(photos, 0);
        return;
      }
      const box = event.currentTarget.getBoundingClientRect();
      show(event.clientX < box.left + box.width / 2 ? current - 1 : current + 1);
    }
  }, image, several ? counter : null);
  const zoom = el("button", { type: "button", class: "zoom", title: "Full screen", onclick: () => openLightbox(photos, current) }, "⛶");
  gallery.replaceChildren(...[
    el("div", { class: "stage" }, main, zoom),
    several ? el("div", { class: "thumbs" }, thumbs) : null
  ].filter(Boolean));
  show(0);
}

// The AppSheet case names the claimed article; the order page knows its product ID and photos.
function itemsByArticle(article) {
  const wanted = normalizeArticle(article);
  return wanted ? orderItems.filter((item) => normalizeArticle(item.article) === wanted) : [];
}

// Store Return rows of all the unit's PPCs (searches run one at a time in the client).
async function readUnitRows(unit) {
  const rows = [];
  let error = null;
  for (const ppc of unit.ppcs) {
    try {
      rows.push(...await readRetoureRowsByPpc(ppc));
    } catch (failure) {
      error ||= failure;
    }
  }
  return { rows, error };
}

// Cards and notes for one claimed article. Without an article from AppSheet the order item is
// found through the PPC's Store Return row.
function unitCards(unit, rows, retoureError, countsPieces, token) {
  const byArticle = itemsByArticle(unit.article);
  const { items, unmatched, foreign } = byArticle.length
    ? { items: byArticle, unmatched: [], foreign: rows.filter((row) => row.orderId && row.orderId !== pageOrderId) }
    : matchClaimedItems(orderItems, rows, pageOrderId);
  const ownRows = rows.filter((row) => !row.orderId || row.orderId === pageOrderId);
  const rowsFor = (item) => {
    const matching = ownRows.filter((row) => (row.productId && row.productId === item.productId) ||
      (row.article && normalizeArticle(row.article) === normalizeArticle(item.article)));
    return matching.length ? matching : ownRows;
  };
  // Each PPC with its own Issue, shown only when the case has several pieces.
  const ppcs = unit.ppcs.map((ppc) => ({
    ppc,
    issue: caseLines(shownCase).length > 1 ? unit.lines.find((line) => line.ppc === ppc)?.issue || "" : ""
  }));
  const returned = countsPieces ? unit.pieces : 0;
  const knownArticle = unit.article || (items.length === 1 && !/^ID /.test(items[0].article || "") ? items[0].article : "");
  claimedUnits.set(unit.key, {
    article: knownArticle,
    qty: countsPieces ? unit.pieces : (items.length === 1 ? rowsFor(items[0])[0]?.qty || items[0].qty || 0 : 0),
    reasons: [...new Set(ownRows.map((row) => row.reason).filter(Boolean))]
  });
  const cards = items.map((item) => itemCard({
    article: item.article,
    qty: item.qty,
    productId: item.productId,
    chips: orderItemChips(item),
    facts: retoureFacts(rowsFor(item), item),
    ppcs,
    returned
  }, token));
  // A Store Return row that names its product is still shown when the order page differs from it.
  for (const row of unmatched) {
    cards.push(itemCard({ article: row.article, qty: row.qty, productId: row.productId, facts: retoureFacts([row]), ppcs, returned }, token));
  }
  const notes = [];
  const label = unit.article || `PPC ${unit.ppcs.join(", ")}`;
  if (unit.article && !byArticle.length) notes.push(note(`Article ${unit.article} is not in this order.`, "error"));
  if (retoureError) notes.push(note(`${label} — Store Return: ${errorText(retoureError)}`, "error"));
  else if (unit.ppcs.length && !rows.length) notes.push(note(`${label}: no Store Return row for its PPC — status unknown.`, cards.length ? "muted" : "error"));
  if (foreign.length) notes.push(note(`${label}: the PPC also has returns in other orders: ${[...new Set(foreign.map((row) => row.orderId))].join(", ")}.`, "warn-text"));
  return { cards, notes };
}

async function renderClaimed(currentCase) {
  const token = ++claimToken;
  claimedUnits = new Map();
  const units = claimUnits(caseLines(currentCase));
  if (!units.length) {
    ui.claimed.replaceChildren(note(currentCase ? "The AppSheet case names no article and no PPC." : ""));
    ui.ppc.replaceChildren();
    return;
  }
  ui.claimed.replaceChildren(note(units.length > 1 ? `Loading ${units.length} claimed articles…` : "Loading the claimed item…"));
  void renderPpcHistories(units, token);
  const countsPieces = caseCountsPieces(currentCase);
  const cards = [];
  const notes = [];
  for (const unit of units) {
    const { rows, error } = await readUnitRows(unit);
    if (token !== claimToken) return;
    const result = unitCards(unit, rows, error, countsPieces, token);
    cards.push(...result.cards);
    notes.push(...result.notes);
  }
  renderComment();
  ui.claimed.replaceChildren(
    el("h2", { text: cards.length === 1 ? "Claimed item" : `Claimed items (${cards.length})` }),
    ...notes,
    ...cards
  );
}

// One PPC history per claimed PPC; earlier orders of all of them open as tabs.
async function renderPpcHistories(units, token) {
  const alive = () => token === claimToken;
  const entries = units.flatMap((unit) => unit.ppcs.map((ppc) => ({ ppc, article: unit.article })));
  if (!entries.length) {
    ui.ppc.replaceChildren();
    return;
  }
  const several = entries.length > 1;
  const previousNote = el("p", { class: "small muted", hidden: true });
  const slots = entries.map(() => el("div", { class: "ppc-slot" }, note("Loading PPC history…")));
  ui.ppc.replaceChildren(previousNote, ...slots);
  const loaded = [];
  for (const [index, entry] of entries.entries()) {
    const result = await renderPpcHistory(entry.ppc, alive, slots[index], several ? `${entry.article || "?"} · PPC ${entry.ppc}` : "");
    if (token !== claimToken) return;
    if (result) loaded.push(result);
  }
  const previousOrders = [...new Set(loaded.flatMap((result) => result.previousOrders))];
  if (previousOrders.length) {
    previousNote.textContent = `Previous orders (opened in tabs): ${previousOrders.join(", ")}`;
    previousNote.hidden = false;
    void chrome.runtime.sendMessage({ type: "PS_OPEN_PREVIOUS", orderIds: previousOrders }).catch(() => {
    });
  }
  for (const result of loaded) {
    for (const [orderId, boxes] of result.reasonBoxes) {
      await renderReturnReason(orderId, result.ppc, boxes, alive);
      if (token !== claimToken) return;
    }
  }
}

// `alive()` is false once the result is no longer wanted (another case or order shown).
async function renderPpcHistory(ppc, alive, slot, title) {
  let history;
  try {
    history = await readPpcHistory(ppc);
  } catch (error) {
    if (alive()) slot.replaceChildren(note(`PPC history${title ? ` (${title})` : ""}: ${errorText(error)}`, "error"));
    return null;
  }
  if (!alive()) return null;
  if (!history.events.length) {
    slot.replaceChildren(note(`No PPC history in AWS${title ? ` for ${title}` : ""}.`));
    return null;
  }
  // One return-reason box per order, shown under every link to that order.
  const reasonBoxes = new Map();
  const reasonBox = (orderId) => {
    const box = el("div", { class: "return-reason muted", text: "…" });
    if (!reasonBoxes.has(orderId)) reasonBoxes.set(orderId, []);
    reasonBoxes.get(orderId).push(box);
    return box;
  };
  const rows = history.events.map((event) => el("tr", {
    class: [
      event.action.toLocaleLowerCase("pl") === "sprzedany" ? "sold" : "",
      event.orderId === pageOrderId ? "current" : ""
    ].filter(Boolean).join(" ") || null
  },
    el("td", {}, el("div", { text: event.action }), el("div", { class: "muted", text: event.location })),
    el("td", {}, el("div", { text: event.dateRaw }), el("div", { class: "muted", text: event.user })),
    el("td", {}, event.orderId ? [el("a", { href: `/order/view/${event.orderId}`, text: event.orderId }), reasonBox(event.orderId)] : "")
  ));
  slot.replaceChildren(el("details", { open: true },
    el("summary", {}, title ? `PPC history · ${title} · ${history.events.length}` : `PPC history · ${history.events.length}`),
    el("table", {}, el("tbody", {}, rows))
  ));
  return { ppc, reasonBoxes, previousOrders: history.allOrderIds.filter((orderId) => orderId !== pageOrderId) };
}

// Why the order's items came back, from Store Return. Rows with this PPC come first; without them
// every return row of the order is listed with its article.
async function renderReturnReason(orderId, ppc, boxes, alive) {
  let rows;
  try {
    rows = await readRetoureRowsByOrder(orderId);
  } catch (error) {
    if (alive()) boxes.forEach((box) => box.replaceChildren(el("span", { class: "error", text: errorText(error) })));
    return;
  }
  if (!alive()) return;
  const own = rows.filter((row) => row.ppcs.includes(ppc));
  const shown = own.length ? own : rows;
  const lines = [...new Set(shown.map((row) => [own.length ? "" : row.article, row.reason, row.status].filter(Boolean).join(" · ")))];
  for (const box of boxes) {
    box.className = lines.length ? "return-reason" : "return-reason muted";
    box.replaceChildren(...(lines.length ? lines.map((line) => el("div", { text: line })) : [el("div", { text: "No return" })]));
  }
}

var lightboxState = { photos: [], index: 0 };
function openLightbox(photos, index) {
  lightboxState = { photos, index };
  const { lightbox } = ui;
  const image = el("img", { alt: "", referrerpolicy: "no-referrer", onclick: () => step(1) });
  const counter = el("div", { class: "counter" });
  const show = () => {
    image.src = lightboxState.photos[lightboxState.index];
    counter.textContent = lightboxState.photos.length > 1 ? `${lightboxState.index + 1} / ${lightboxState.photos.length}` : "";
  };
  const step = (delta) => {
    const count = lightboxState.photos.length;
    lightboxState.index = (lightboxState.index + delta + count) % count;
    show();
  };
  const close = () => {
    lightbox.hidden = true;
    lightbox.replaceChildren();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "ArrowLeft") step(-1);
    else if (event.key === "ArrowRight") step(1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const several = photos.length > 1;
  lightbox.replaceChildren(...[
    el("button", { type: "button", class: "close", "aria-label": "Close", onclick: close }, "×"),
    several ? el("button", { type: "button", class: "nav prev", "aria-label": "Previous", onclick: () => step(-1) }, "‹") : null,
    image,
    several ? el("button", { type: "button", class: "nav next", "aria-label": "Next", onclick: () => step(1) }, "›") : null,
    counter
  ].filter(Boolean));
  lightbox.onclick = (event) => {
    if (event.target === lightbox) close();
  };
  document.addEventListener("keydown", onKey, true);
  lightbox.hidden = false;
  show();
}

function applyCase(currentCase) {
  if (currentCase && currentCase.orderId !== pageOrderId) return;
  shownCase = currentCase;
  // Claimed data is reloaded only when the pieces change; an Issue edit just redraws.
  const key = JSON.stringify(caseLines(currentCase).map((line) => [line.article, line.ppc]));
  if (key !== shownKey) {
    claimedUnits = new Map();
    commentStates = new Map();
  }
  renderCase(currentCase);
  if (key === shownKey) return;
  shownKey = key;
  void renderClaimed(currentCase);
}

export async function start() {
  if (!ORDER_RE.test(pageOrderId) || !document.body) return;
  const response = await chrome.runtime.sendMessage({ type: "PS_CASE_REQUEST" }).catch(() => null);
  if (!response?.isViewer) return;
  const tabKeys = Object.values(TAG_TABS).flatMap(({ keys }) => [keys.filter, keys.view]);
  const stored = await chrome.storage.local.get([COLLAPSED_KEY, WIDTH_KEY, TAB_KEY, ...tabKeys]).catch(() => ({}));
  for (const tab of Object.values(tagTabs)) {
    tab.uncheckedOnly = stored[tab.config.keys.filter] !== "all";
    tab.view = stored[tab.config.keys.view] === "list" ? "list" : "comments";
  }
  layout = { width: clampWidth(stored[WIDTH_KEY] || DEFAULT_WIDTH), collapsed: stored[COLLAPSED_KEY] === true };
  ui = buildUi();
  applyLayout();
  selectTab(stored[TAB_KEY], { save: false });
  orderItems = readOrderItems();
  applyCase(response.case || null);
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "PS_CASE" && message.case?.orderId === pageOrderId) applyCase(message.case);
  });
}
