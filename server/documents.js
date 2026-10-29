import path from "node:path";
import { createRequire } from "node:module";
import multer from "multer";
import mammoth from "mammoth";
import JSZip from "jszip";
import { imageSize } from "image-size";

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
export const MAX_SOURCE_CHARS = 30000;
export const MAX_SESSION_SOURCE_CHARS = 100000;

const supported = new Set([".pdf", ".pptx", ".docx", ".txt", ".md", ".csv", ".png", ".jpg", ".jpeg", ".webp"]);
const imageTypes = new Map([[".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".webp", "image/webp"]]);

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 },
  fileFilter(_req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!supported.has(extension)) {
      const error = new Error("Unsupported file type. Upload PDF, PPTX, DOCX, TXT, Markdown, CSV, PNG, JPG, or WEBP.");
      error.status = 415;
      return callback(error);
    }
    callback(null, true);
  },
});

function decodeXmlText(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_match, code) => String.fromCodePoint(parseInt(code, 16)));
}

function readUtf8(buffer, label) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, "");
    if (text.includes("\0")) throw new Error();
    return text;
  } catch {
    throw new Error(`${label} is not readable UTF-8 text.`);
  }
}

function validateSignature(extension, buffer) {
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  if (extension === ".pdf" && buffer.subarray(0, 5).toString() !== "%PDF-") throw new Error("This file does not contain a valid PDF header.");
  if ([".docx", ".pptx"].includes(extension) && !isZip) throw new Error("This file is not a valid Office Open XML document.");
  if (extension === ".png" && buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("This file does not contain a valid PNG image.");
  if ([".jpg", ".jpeg"].includes(extension) && !(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) throw new Error("This file does not contain a valid JPEG image.");
  if (extension === ".webp" && (buffer.subarray(0, 4).toString() !== "RIFF" || buffer.subarray(8, 12).toString() !== "WEBP")) throw new Error("This file does not contain a valid WEBP image.");
}

function normalizeText(value, filename) {
  const text = String(value || "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  if (!text) throw new Error(`No readable text was found in ${filename}.`);
  return { text: text.slice(0, MAX_SOURCE_CHARS), truncated: text.length > MAX_SOURCE_CHARS };
}

async function extractPptx(buffer) {
  let archive;
  try {
    archive = await JSZip.loadAsync(buffer, { checkCRC32: false });
  } catch {
    throw new Error("This PowerPoint file could not be opened. Try exporting it as .pptx.");
  }
  const slides = Object.keys(archive.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]));
  if (!slides.length || slides.length > 200) throw new Error("The PowerPoint file has no readable slides or exceeds the 200-slide limit.");
  const extracted = [];
  let total = 0;
  for (const name of slides) {
    const entry = archive.file(name);
    const uncompressedSize = entry?._data?.uncompressedSize || 0;
    if (!entry || uncompressedSize > 5 * 1024 * 1024) throw new Error("A PowerPoint slide exceeds the safe extraction limit.");
    const xml = await entry.async("string");
    const words = [...xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map((match) => decodeXmlText(match[1]));
    const text = words.join(" ").trim();
    if (text) extracted.push(`Slide ${extracted.length + 1}: ${text}`);
    total += text.length;
    if (total > MAX_SOURCE_CHARS * 2) break;
  }
  return extracted.join("\n\n");
}

export async function extractDocument(file) {
  if (!file?.buffer?.length) throw new Error("Choose a non-empty file to upload.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Files must be 12 MB or smaller.");
  const extension = path.extname(file.originalname).toLowerCase();
  validateSignature(extension, file.buffer);

  if (imageTypes.has(extension)) {
    let dimensions;
    try { dimensions = imageSize(file.buffer); } catch { throw new Error("This image could not be decoded. Upload a valid PNG, JPG, or WEBP file."); }
    if (!dimensions.width || !dimensions.height || dimensions.width > 4096 || dimensions.height > 4096) {
      throw new Error("Image dimensions must not exceed 4,096 × 4,096 pixels.");
    }
    return { kind: "image", mimeType: imageTypes.get(extension), text: "", truncated: false };
  }

  let rawText;
  if (extension === ".pdf") {
    try {
      const parsed = await pdfParse(file.buffer, { max: 40 });
      rawText = parsed.text;
    } catch {
      throw new Error("This PDF could not be read. If it is a scanned PDF, use a text-searchable PDF or upload its text separately.");
    }
  } else if (extension === ".docx") {
    try {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      rawText = result.value;
    } catch {
      throw new Error("This Word document could not be read. Try saving it again as .docx.");
    }
  } else if (extension === ".pptx") {
    rawText = await extractPptx(file.buffer);
  } else {
    rawText = readUtf8(file.buffer, file.originalname);
  }

  const result = normalizeText(rawText, file.originalname);
  return { kind: "document", mimeType: file.mimetype || "application/octet-stream", ...result };
}
