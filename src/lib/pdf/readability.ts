export interface Readability {
  readable: boolean;
  pageCount: number;
  textPages: number;
  /** 1-based pages with almost no extractable text (likely scanned images). */
  imageOnlyPages: number[];
  message: string | null;
}

const MIN_CHARS_PER_TEXT_PAGE = 40;

export function assessReadability(pages: string[]): Readability {
  const counts = pages.map((t) => t.replace(/\s+/g, "").length);
  const imageOnlyPages = counts.flatMap((c, i) => (c < MIN_CHARS_PER_TEXT_PAGE ? [i + 1] : []));
  const textPages = pages.length - imageOnlyPages.length;
  const total = counts.reduce((a, b) => a + b, 0);
  const readable = pages.length > 0 && total >= 200 && textPages / pages.length >= 0.5;
  let message: string | null = null;
  if (!readable) {
    message =
      "This PDF has no searchable text, so it looks like a scanned image. Run OCR on it (for example Adobe Acrobat > Scan & OCR > Recognize text, or print the original filing to PDF) and upload the searchable version.";
  } else if (imageOnlyPages.length) {
    message = `${imageOnlyPages.length} page(s) have no searchable text (${imageOnlyPages.slice(0, 8).join(", ")}${imageOnlyPages.length > 8 ? ", ..." : ""}). Terms on those pages cannot be read or verified.`;
  }
  return { readable, pageCount: pages.length, textPages, imageOnlyPages, message };
}
