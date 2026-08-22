/**
 * File processing utility — server-side
 *
 * Handles MIME type validation, size limits, and text extraction
 * from PDF, TXT, DOCX, and image files.
 * Never trusts file extensions alone — validates MIME type.
 */

import { readFile } from "fs/promises";
import path from "path";

export const ALLOWED_MIME_TYPES = [
  "text/plain",
  "text/markdown",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
] as const;

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export function isAllowedMimeType(mimeType: string): boolean {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function isImageMime(mimeType: string): boolean {
  return mimeType.startsWith("image/");
}

/**
 * Extract text content from a file for AI analysis.
 * For images, returns a description (actual analysis requires a vision model).
 */
export async function extractText(filePath: string, mimeType: string): Promise<string> {
  if (mimeType.startsWith("text/")) {
    return await readFile(filePath, "utf8");
  }

  if (mimeType === "application/pdf") {
    // Dynamic import to avoid loading if not needed
    try {
      const { PDFParser } = await import("pdf-parse");
      const data = await PDFParser(await readFile(filePath));
      return data.text;
    } catch {
      // pdf-parse might not be installed — try alternative
      return "[PDF file uploaded — text extraction requires pdf-parse package]";
    }
  }

  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value;
    } catch {
      return "[DOCX file uploaded — text extraction requires mammoth package]";
    }
  }

  if (mimeType.startsWith("image/")) {
    return "[Image file uploaded — vision-capable models can analyze this image]";
  }

  return "[Unsupported file type]";
}

/**
 * Validate a file path to prevent directory traversal.
 */
export function safeJoin(base: string, target: string): string {
  const targetPath = path.posix.normalize(target);
  if (targetPath.startsWith("..") || path.isAbsolute(targetPath)) {
    throw new Error("Invalid file path");
  }
  return path.join(base, targetPath);
}
