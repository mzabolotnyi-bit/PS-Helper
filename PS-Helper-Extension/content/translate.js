// Translation of edited comments with Chrome's built-in on-device Translator API (Chrome 138+):
// the text never leaves the computer. Sentences that are unchanged from the template keep the
// template's own wording in the other language; only new or edited sentences go to the translator.
// Codes with digits (articles, orders, RMA) are swapped for {n} markers, which the translator
// keeps, because it rewrites them otherwise ("09.D174.SET" → "09.D174.Set").
var translators = new Map();
var CODE_RE = /[\p{L}\p{N}]*\d[\p{L}\p{N}.\-\/]*[\p{L}\p{N}]|\d/gu;
// Sentence ends after . ! ? (optionally closed by a quote or bracket) followed by spaces.
var SENTENCE_SPLIT_RE = /(?<=[.!?][”"»)]?)\s+/;

export class TranslateError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function translatorSupported() {
  return typeof globalThis.Translator?.create === "function";
}

function normalizeSentence(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function splitSentences(text) {
  return normalizeSentence(text) ? normalizeSentence(text).split(SENTENCE_SPLIT_RE) : [];
}

// Template sentence pairs, e.g. RU sentence → EN sentence; only when both texts split equally.
export function sentencePairs(sourceText, targetText) {
  const source = splitSentences(sourceText);
  const target = splitSentences(targetText);
  const pairs = new Map();
  if (source.length !== target.length) return pairs;
  source.forEach((sentence, index) => pairs.set(sentence, target[index]));
  return pairs;
}

function translatorFor(from, to, onProgress) {
  const key = `${from}>${to}`;
  let pending = translators.get(key);
  if (!pending) {
    pending = (async () => {
      const availability = await globalThis.Translator.availability({ sourceLanguage: from, targetLanguage: to });
      if (availability === "unavailable") throw new TranslateError("UNAVAILABLE", "Chrome cannot translate this language pair");
      return globalThis.Translator.create({
        sourceLanguage: from,
        targetLanguage: to,
        monitor(monitor) {
          monitor.addEventListener("downloadprogress", (event) => onProgress?.(event.loaded));
        }
      });
    })();
    translators.set(key, pending);
    pending.catch(() => translators.delete(key));
  }
  return pending;
}

// Articles, RMA and long numbers are protected; short numbers and "10-ти" / "3-х" are plain words.
function isCode(token) {
  if (/^\d+-\p{L}+$/u.test(token)) return false;
  return /\p{L}|[.\/]/u.test(token) || /\d{5,}/.test(token);
}

async function machineTranslate(translator, sentence) {
  const codes = [];
  const masked = sentence.replace(CODE_RE, (code) => (isCode(code) ? `{${codes.push(code) - 1}}` : code));
  const translated = await translator.translate(masked);
  return translated.replace(/\{(\d+)\}/g, (marker, index) => codes[Number(index)] ?? marker);
}

// Translates `text` line by line and sentence by sentence; `pairs` holds the template's own
// translation of every unchanged sentence. Returns the text and how many sentences Chrome translated.
export async function translateComment(text, from, to, { pairs = new Map(), onProgress } = {}) {
  let translator = null;
  let machineCount = 0;
  const lines = [];
  for (const line of String(text ?? "").split("\n")) {
    const sentences = [];
    for (const sentence of splitSentences(line)) {
      const known = pairs.get(sentence);
      if (known) {
        sentences.push(known);
        continue;
      }
      if (!translatorSupported()) throw new TranslateError("UNSUPPORTED", "Chrome translator is not available");
      translator ||= await translatorFor(from, to, onProgress);
      sentences.push(await machineTranslate(translator, sentence));
      machineCount += 1;
    }
    lines.push(sentences.join(" "));
  }
  return { text: lines.join("\n"), machineCount };
}

// --- Free text (customer comments) into RU or PL, source language detected by Chrome. ---
var detectorPromise = null;
var DETECT_MIN_CONFIDENCE = 0.5;
var ADDRESS_LINE_MAX_WORDS = 6;
var NAME_LINE_MAX_WORDS = 4;
var freeTranslations = new Map();

async function detectLanguage(text) {
  if (typeof globalThis.LanguageDetector?.create !== "function") throw new TranslateError("NO_DETECTOR", "Chrome language detection is not available");
  if (!detectorPromise) {
    detectorPromise = globalThis.LanguageDetector.create();
    detectorPromise.catch(() => {
      detectorPromise = null;
    });
  }
  const [best] = await (await detectorPromise).detect(text);
  if (!best || best.detectedLanguage === "und" || best.confidence < DETECT_MIN_CONFIDENCE) {
    throw new TranslateError("UNKNOWN_LANGUAGE", "Could not detect the language");
  }
  return best.detectedLanguage.split("-")[0];
}

// Address lines stay as written: short lines with a digit (street and house number, postal code
// and city, "Interaction ID …") and short lines of capitalised words only (name, city, country).
// The translator would otherwise turn "Hospital, 8" or "Wright Kevin" into ordinary words.
function looksLikeAddressLine(line) {
  const words = line.trim().split(/\s+/);
  if (/\d/.test(line) && words.length <= ADDRESS_LINE_MAX_WORDS) return true;
  return words.length <= NAME_LINE_MAX_WORDS && words.every((word) => /^[\p{Lu}\d]/u.test(word));
}

// Returns { text, from, same }: `same` when the comment is already in the target language.
export async function translateFreeText(text, target, { onProgress } = {}) {
  const key = `${target}|${text}`;
  if (freeTranslations.has(key)) return freeTranslations.get(key);
  const source = await detectLanguage(text);
  if (source === target) return { text, from: source, same: true };
  if (!translatorSupported()) throw new TranslateError("UNSUPPORTED", "Chrome translator is not available");
  const translator = await translatorFor(source, target, onProgress);
  const lines = [];
  for (const line of String(text ?? "").split("\n")) {
    if (!line.trim() || looksLikeAddressLine(line)) {
      lines.push(line);
      continue;
    }
    const sentences = [];
    for (const sentence of splitSentences(line)) sentences.push(await machineTranslate(translator, sentence));
    lines.push(sentences.join(" "));
  }
  const result = { text: lines.join("\n"), from: source, same: false };
  freeTranslations.set(key, result);
  return result;
}
