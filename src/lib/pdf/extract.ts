import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { assessReadability, type Readability } from "./readability";

export interface PdfText {
  pages: string[];
  readability: Readability;
}

export class PdfReadError extends Error {
  constructor(message: string, public readonly code: "not_pdf" | "encrypted" | "corrupt") {
    super(message);
    this.name = "PdfReadError";
  }
}

export async function readPdf(bytes: Uint8Array): Promise<PdfText> {
  const head = new TextDecoder().decode(bytes.slice(0, 1024));
  if (!head.includes("%PDF-")) throw new PdfReadError("This file is not a PDF. Upload the agreement as a PDF file.", "not_pdf");
  let pages: string[];
  try {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    pages = text.map((t) => t.replace(/\r\n?/g, "\n"));
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "PasswordException") {
      throw new PdfReadError("This PDF is password-protected. Remove the password (or print it to a new PDF) and upload it again.", "encrypted");
    }
    throw new PdfReadError("The PDF could not be opened. It may be damaged. Try re-saving it from the original source and upload it again.", "corrupt");
  }
  return { pages, readability: assessReadability(pages) };
}
