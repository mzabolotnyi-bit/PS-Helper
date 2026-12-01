// Syntax check for PS-Helper-Extension: ES modules are checked as modules (plain `node --check`
// treats them as CommonJS and can miss errors), the content script as a classic script.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "PS-Helper-Extension");
const modules = ["service-worker.js", "aws/routes.js", "aws/parsers.js", "aws/client.js", "aws/retoure-search.js", "aws/comments-list.js", "aws/order-comments.js", "content/aws-order-main.js", "content/comment-templates.js", "content/translate.js"];
const scripts = ["content/appsheet.js", "content/aws-order.js"];
let failed = false;
const check = (file, inputType) => {
  const result = spawnSync(process.execPath, [`--input-type=${inputType}`, "--check"], {
    input: readFileSync(join(root, file)),
    encoding: "utf8"
  });
  if (result.status !== 0) {
    failed = true;
    console.error(`FAIL ${file}\n${result.stderr}`);
  }
};
modules.forEach((file) => check(file, "module"));
scripts.forEach((file) => check(file, "commonjs"));
JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
console.log(failed ? "PS Helper check failed" : "PS Helper check passed");
process.exit(failed ? 1 : 0);
