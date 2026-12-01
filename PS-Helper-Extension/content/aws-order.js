// Loader: content scripts cannot be ES modules, so the order-page block is imported dynamically
// (files listed in web_accessible_resources, isolated world is kept).
(() => {
  if (globalThis.__psHelperAwsOrder) return;
  globalThis.__psHelperAwsOrder = true;
  import(chrome.runtime.getURL("content/aws-order-main.js")).then(
    (module) => module.start(),
    (error) => console.warn("[PS] order block failed to load", error?.message || error)
  );
})();
