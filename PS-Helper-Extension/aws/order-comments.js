// Photo attachments in the comments popup of one order (/ajax/orders/comments/{OrderID}.html):
// every a.comment_file with a data-path into this order's folder and an image extension. The
// "download all" archives (.all, .all_in_comment) are skipped, and so is the copy of a file
// that the "important comments" block repeats from the chat.
import { COMMENT_PHOTO_NAME_RE, COMMENT_PHOTO_PATH_RE } from "./routes.js";

var MAX_PHOTOS = 40;

export function parseCommentPhotos(root, orderId) {
  const photos = [];
  const seen = new Set();
  for (const link of root?.querySelectorAll?.("a.comment_file[data-path]") || []) {
    if (link.classList.contains("all") || link.classList.contains("all_in_comment")) continue;
    const path = String(link.getAttribute("data-path") || "").trim();
    const name = String(link.getAttribute("data-name") || "").trim();
    if (COMMENT_PHOTO_PATH_RE.exec(path)?.[1] !== orderId || !COMMENT_PHOTO_NAME_RE.test(name) || seen.has(path)) continue;
    seen.add(path);
    photos.push({ path, name });
    if (photos.length >= MAX_PHOTOS) break;
  }
  return photos;
}
