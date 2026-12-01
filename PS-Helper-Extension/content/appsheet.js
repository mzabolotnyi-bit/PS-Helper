// Reads the record open in the AppSheet "Problem Solve" detail view and reports it to the SW.
// Detail lines carry the column name in data-testonly-column; that is read first. Fallback for
// other layouts: fields found as "label leaf → next value leaf" in visible text order. The table
// header also contains "Order ID", but its next leaf is another header, which fails the OrderID regex.
// The "Artykuł i PPC" column lists one claimed piece per line: "article · PPC <ppc> · issue".
(() => {
  if (globalThis.__psHelperAppSheet) return;
  globalThis.__psHelperAppSheet = true;

  var ORDER_RE = /^\d{9}$/;
  var PPC_RE = /^\d{10,20}R?$/;
  var ARTICLE_RE = /^[\p{L}\p{N}][\p{L}\p{N} .\-_/]{0,59}$/u;
  var LABELS = Object.freeze({
    orderId: /^(?:order\s*id|id\s*zam[oó]wienia)$/i,
    ppc: /^ppc$/i,
    article: /^(?:article\s*(?:nr|no\.?|number)|nr\s*artyku[lł]u)$/i,
    lines: /^artyku[lł]\s*i\s*ppc$/i,
    issue: /^(?:issue|problem)$/i
  });
  var MAX_ITEMS = 20;
  var ITEM_SEPARATOR_RE = /\s*[·•|]\s*/;
  var PPC_PART_RE = /^PPC\s*:?\s*(\d{10,20}R?)$/i;
  // Other field labels of the Problem Solve views. When a field is empty its value leaf is missing,
  // and the next label ("Locations" after Issue) must not be taken for the value.
  var OTHER_LABEL_RE = /^(?:date|status|locations?|komentarz(?:\s+zam[oó]wienia)?|przeprocesowano|await\s+second\s+part|row\s*id|foto\s*\d*|zg[lł]oszone\s+przez|ile\s+ppc|artyku[lł]y\s+zam[oó]wienia)$/i;

  function isFieldLabel(value) {
    return OTHER_LABEL_RE.test(value) || Object.values(LABELS).some((label) => label.test(value));
  }
  var FIELD_WINDOW = 60;
  var DEBOUNCE_MS = 350;
  var lastSent = "";
  var timer = 0;
  var observer = null;

  function cleanText(value) {
    return String(value ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
  }

  function isVisible(element) {
    if (element.closest("script, style, noscript, template, [aria-hidden='true']")) return false;
    return !element.checkVisibility || element.checkVisibility({ visibilityProperty: true });
  }

  var ROW_SELECTOR = "tr, [role='row'], [role='gridcell'], [role='listitem']";
  var SKIPPED_INPUT_TYPES = new Set(["hidden", "password", "checkbox", "radio", "file", "button", "submit", "reset", "image"]);

  // Value shown by a form control: editable AppSheet fields (e.g. Issue in quick-edit mode) keep it
  // in the control's value, not in a text node.
  function controlValue(element) {
    if (element instanceof HTMLInputElement) return SKIPPED_INPUT_TYPES.has(element.type) ? "" : element.value;
    if (element instanceof HTMLTextAreaElement) return element.value;
    if (element instanceof HTMLSelectElement) return element.selectedOptions[0]?.textContent || "";
    return null;
  }

  // Text nodes and form-control values in document order, descending into open shadow roots.
  // Each text node is its own leaf: AppSheet may put a label and its value into one element
  // separated by <br>.
  function visibleLeaves() {
    const leaves = [];
    const visit = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.shadowRoot) visit(node.shadowRoot);
          const raw = controlValue(node) ?? "";
          const value = cleanText(raw);
          if (value && isVisible(node)) leaves.push({ text: value, raw, inRow: Boolean(node.closest(ROW_SELECTOR)) });
          continue;
        }
        const text = cleanText(node.nodeValue);
        const parent = node.parentElement;
        if (!text || !parent || !isVisible(parent) || parent.closest("select")) continue;
        leaves.push({ text, raw: node.nodeValue, inRow: Boolean(parent.closest(ROW_SELECTOR)) });
      }
    };
    if (document.body) visit(document.body);
    return leaves;
  }

  function labelValue(text, label) {
    const stripped = text.replace(/\s*:\s*$/, "");
    if (label.test(stripped)) return { isLabel: true, inline: "" };
    const match = text.match(/^(.{2,30}?)\s*:?\s+(\S+)$/);
    if (match && label.test(match[1])) return { isLabel: true, inline: match[2] };
    return { isLabel: false, inline: "" };
  }

  function fieldValue(leaves, index, label) {
    const { isLabel, inline } = labelValue(leaves[index].text, label);
    if (!isLabel) return null;
    return inline || cleanText(leaves[index + 1]?.text);
  }

  function validIssue(value) {
    const issue = cleanText(value);
    return issue && issue.length <= 80 && !/[<>]/.test(issue) && !isFieldLabel(issue) ? issue : "";
  }

  // "BG9155C · PPC 107576511792142665 · Mounted part", one claimed piece per line.
  function parseItemLines(text) {
    const items = [];
    for (const line of String(text ?? "").split(/\n+/)) {
      const parts = line.split(ITEM_SEPARATOR_RE).map(cleanText).filter(Boolean);
      const ppcIndex = parts.findIndex((part) => PPC_PART_RE.test(part));
      if (ppcIndex < 0) continue;
      const article = ppcIndex > 0 ? parts[0] : "";
      items.push({
        article: ARTICLE_RE.test(article) && !isFieldLabel(article) ? article : "",
        ppc: parts[ppcIndex].match(PPC_PART_RE)[1],
        issue: validIssue(parts.slice(ppcIndex + 1).join(" · "))
      });
      if (items.length >= MAX_ITEMS) break;
    }
    return items;
  }

  function emptyRecord(orderId, strategy) {
    return { orderId, ppc: "", article: "", issue: "", items: [], strategy };
  }

  // The first piece also fills the single-item fields, which older cases use on their own.
  function finishRecord(record) {
    const first = record.items[0];
    if (first) {
      record.ppc ||= first.ppc;
      record.article ||= first.article;
      record.issue ||= first.issue;
    }
    return record;
  }

  function lineValue(line) {
    const value = line.querySelector("[class*='SlideshowPage__value']") || line;
    for (const control of value.querySelectorAll("input, textarea, select")) {
      const text = cleanText(controlValue(control));
      if (text && isVisible(control)) return text;
    }
    // innerText keeps the line breaks between the entries of a multi-line value.
    return String(value.innerText || "").replace(/ /g, " ").trim();
  }

  // Detail view lines named by AppSheet itself (data-testonly-column="Order ID", "Issue", ...).
  function readColumnRecord() {
    let record = null;
    for (const line of document.querySelectorAll("[data-testonly-column][class*='SlideshowPage__line']")) {
      if (!isVisible(line)) continue;
      const column = cleanText(line.getAttribute("data-testonly-column"));
      const value = lineValue(line);
      if (LABELS.orderId.test(column)) {
        const orderId = cleanText(value);
        record = ORDER_RE.test(orderId) ? emptyRecord(orderId, "column") : null;
        continue;
      }
      if (!record || !value) continue;
      if (LABELS.lines.test(column)) {
        record.items.push(...parseItemLines(value).slice(0, MAX_ITEMS - record.items.length));
      } else if (LABELS.issue.test(column)) {
        record.issue ||= validIssue(value);
      } else if (LABELS.ppc.test(column)) {
        const ppc = cleanText(value).replace(/\s+/g, "");
        if (!record.ppc && PPC_RE.test(ppc)) record.ppc = ppc;
      } else if (LABELS.article.test(column)) {
        const article = cleanText(value);
        if (!record.article && ARTICLE_RE.test(article) && !isFieldLabel(article)) record.article = article;
      }
    }
    return record ? finishRecord(record) : null;
  }

  function readLabeledRecords(leaves) {
    const records = [];
    for (let index = 0; index < leaves.length; index += 1) {
      const orderId = fieldValue(leaves, index, LABELS.orderId);
      if (!orderId || !ORDER_RE.test(orderId)) continue;
      const record = emptyRecord(orderId, "label");
      const end = Math.min(leaves.length, index + FIELD_WINDOW);
      for (let cursor = index + 1; cursor < end; cursor += 1) {
        if (cursor > index + 1 && labelValue(leaves[cursor].text, LABELS.orderId).isLabel) break;
        if (!record.items.length && labelValue(leaves[cursor].text, LABELS.lines).isLabel) {
          // The value runs over several leaves (or lines of one leaf) up to the next field label.
          const values = [];
          for (let next = cursor + 1; next < end && !isFieldLabel(leaves[next].text); next += 1) values.push(leaves[next].raw);
          record.items = parseItemLines(values.join("\n"));
        }
        if (!record.ppc) {
          const value = fieldValue(leaves, cursor, LABELS.ppc)?.replace(/\s+/g, "");
          if (value && PPC_RE.test(value)) record.ppc = value;
        }
        if (!record.article) {
          const value = fieldValue(leaves, cursor, LABELS.article);
          if (value && ARTICLE_RE.test(value) && !isFieldLabel(value)) record.article = value;
        }
        if (!record.issue) {
          const value = fieldValue(leaves, cursor, LABELS.issue);
          if (value) record.issue = validIssue(value);
        }
      }
      records.push(finishRecord(record));
    }
    return records;
  }

  // Fallback when no labeled field matched: the detail header shows the record's Order ID.
  // Only accepted when exactly one distinct 9-digit value is visible outside list rows.
  function readHeaderRecord(leaves) {
    const values = new Set(leaves.filter((leaf) => !leaf.inRow && ORDER_RE.test(leaf.text)).map((leaf) => leaf.text));
    if (values.size !== 1) return null;
    const ppcs = new Set(leaves.filter((leaf) => !leaf.inRow && PPC_RE.test(leaf.text.replace(/\s+/g, ""))).map((leaf) => leaf.text.replace(/\s+/g, "")));
    return { ...emptyRecord([...values][0], "header"), ppc: ppcs.size === 1 ? [...ppcs][0] : "" };
  }

  function readRecord() {
    const byColumn = readColumnRecord();
    if (byColumn) return byColumn;
    const leaves = visibleLeaves();
    const labeled = readLabeledRecords(leaves);
    // The detail pane is rendered after the list; with several matches the last one is the open record.
    return labeled[labeled.length - 1] || readHeaderRecord(leaves) || emptyRecord("", "");
  }

  function stop() {
    observer?.disconnect();
    observer = null;
    clearTimeout(timer);
  }

  function report() {
    timer = 0;
    if (!chrome.runtime?.id) {
      stop();
      return;
    }
    const record = readRecord();
    // Closed case or a frame without one: keep the last case open in the PS Helper window.
    if (!record.orderId) return;
    const fingerprint = JSON.stringify(record);
    if (fingerprint === lastSent) return;
    lastSent = fingerprint;
    try {
      void chrome.runtime.sendMessage({ type: "PS_CONTEXT", context: record }).catch(() => {
        lastSent = "";
      });
    } catch {
      stop();
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(report, DEBOUNCE_MS);
  }

  observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  addEventListener("hashchange", schedule);
  addEventListener("focus", () => {
    lastSent = "";
    schedule();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    lastSent = "";
    schedule();
  });
  schedule();
})();
