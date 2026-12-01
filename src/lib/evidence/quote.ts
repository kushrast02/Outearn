/**
 * Quote verification. A quotation counts as evidence only if it can be found in the
 * extracted text of a page. Matching ignores whitespace, typographic quote/dash variants,
 * ligatures and case, which differ between PDF text layers and model output.
 */
const CHAR_MAP: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201B": "'", "\u2032": "'",
  "\u201C": '"', "\u201D": '"', "\u201E": '"', "\u2033": '"',
  "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2212": "-",
  "\uFB00": "ff", "\uFB01": "fi", "\uFB02": "fl", "\uFB03": "ffi", "\uFB04": "ffl",
  "\u00AD": "", "\u200B": "", "\uFEFF": "",
};

interface Normalized {
  text: string;
  /** Index in the original string for every character of `text`. */
  map: number[];
}

export function normalizeForMatch(input: string): Normalized {
  let text = "";
  const map: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const mapped = CHAR_MAP[ch] ?? ch;
    if (mapped === "" || /\s/.test(mapped)) continue;
    for (const c of mapped.toLowerCase()) {
      text += c;
      map.push(i);
    }
  }
  return { text, map };
}

const MIN_QUOTE_CHARS = 12;
const ELLIPSIS = /\s*(?:\.\s*\.\s*\.|\u2026)\s*/;

export interface QuoteMatch {
  start: number;
  end: number;
}

/** Locates a quotation in one page. Quotes with an ellipsis must match each part in order. */
export function locateQuote(pageText: string, quote: string): QuoteMatch | null {
  const parts = quote.split(ELLIPSIS).map((p) => normalizeForMatch(p).text).filter(Boolean);
  const total = parts.reduce((n, p) => n + p.length, 0);
  if (!parts.length || total < MIN_QUOTE_CHARS) return null;
  const page = normalizeForMatch(pageText);
  let from = 0;
  let start = -1;
  let endNorm = -1;
  for (const part of parts) {
    const idx = page.text.indexOf(part, from);
    if (idx < 0) return null;
    if (start < 0) start = idx;
    endNorm = idx + part.length;
    from = endNorm;
  }
  return { start: page.map[start], end: page.map[endNorm - 1] + 1 };
}

export interface ResolvedQuote extends QuoteMatch {
  /** 1-based page on which the quote was found. */
  page: number;
  /** True when the quote was not on the cited page but was found on another page. */
  pageCorrected: boolean;
}

/** Checks the cited page first, then neighbouring pages (text can run across a page break), then the rest. */
export function resolveQuote(pages: string[], citedPage: number, quote: string): ResolvedQuote | null {
  const order: number[] = [];
  const push = (p: number) => {
    if (p >= 1 && p <= pages.length && !order.includes(p)) order.push(p);
  };
  push(citedPage);
  push(citedPage - 1);
  push(citedPage + 1);
  for (let p = 1; p <= pages.length; p++) push(p);
  for (const p of order) {
    const m = locateQuote(pages[p - 1], quote);
    if (m) return { ...m, page: p, pageCorrected: p !== citedPage };
  }
  return null;
}

/** Redaction markers used in SEC filings, e.g. "[***]", "[…***…]", "$***". */
export const REDACTION_RE = /\*{3}|\[\s*redacted\s*\]|\[\s*omitted\s*\]/i;

export function containsRedaction(text: string | null | undefined): boolean {
  return !!text && REDACTION_RE.test(text);
}
