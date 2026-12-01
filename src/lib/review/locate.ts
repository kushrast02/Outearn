import { REDACTION_RE } from "@/lib/evidence/quote";

/** Wording that signals a contingent / deferred purchase price, beyond the literal word "earnout". */
export const EARNOUT_RE =
  /earn[\s-]?outs?\b|contingent (?:purchase price|consideration|payments?)|milestone payments?|additional (?:purchase price|consideration)|deferred (?:purchase price|consideration)|performance payments?/i;

export function findEarnoutPages(pages: string[]): number[] {
  return pages.flatMap((t, i) => (EARNOUT_RE.test(t) ? [i + 1] : []));
}

const DEFINITION_RE = /[“"]\s*([A-Z][A-Za-z0-9\-’' ]{1,70}?)\s*[”"]\s*(?:shall\s+)?(?:mean|means|has the meaning|shall have the meaning|is defined)/g;

/** Map of defined term -> page where it is defined. */
export function definitionIndex(pages: string[]): Map<string, number> {
  const index = new Map<string, number>();
  pages.forEach((t, i) => {
    for (const m of t.matchAll(DEFINITION_RE)) if (!index.has(m[1])) index.set(m[1], i + 1);
  });
  return index;
}

const ATTACHMENT_RE = /\b(Schedule|Exhibit|Annex|Appendix|Attachment)\s+((?:\d+(?:\.\d+)*)(?:\s?\([a-z0-9]+\))*|[A-Z](?:-\d+)?)(?![\w.])/g;

export interface AttachmentRef {
  name: string;
  referencedOn: number[];
  present: boolean;
}

function normaliseName(kind: string, id: string) {
  return `${kind[0].toUpperCase()}${kind.slice(1).toLowerCase()} ${id.replace(/\s+/g, "")}`;
}

/** A page "contains" an attachment if a short line starts with its name (a heading), outside a table of contents. */
function attachmentPresent(pages: string[], name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\(/g, "\\s?\\(");
  const heading = new RegExp(`^\\s*${escaped}(?![\\w.(])[\\s.:\\-–—]*([A-Z][^\\n]{0,80})?$`, "im");
  return pages.some((t) => {
    const refs = t.match(ATTACHMENT_RE)?.length ?? 0;
    return refs < 8 && heading.test(t);
  });
}

export function referencedAttachments(pages: string[], onPages: number[]): AttachmentRef[] {
  const refs = new Map<string, Set<number>>();
  for (const p of onPages) {
    for (const m of pages[p - 1].matchAll(ATTACHMENT_RE)) {
      const name = normaliseName(m[1], m[2]);
      if (!refs.has(name)) refs.set(name, new Set());
      refs.get(name)!.add(p);
    }
  }
  return [...refs.entries()].map(([name, set]) => ({ name, referencedOn: [...set].sort((a, b) => a - b), present: attachmentPresent(pages, name) }));
}

const OMISSION_RE = /(?:schedules?|exhibits?|annex(?:es)?|attachments?)[^.]{0,120}(?:omitted|not (?:been )?filed|furnish supplementally)|confidential treatment|text omitted/i;

export function omissionPages(pages: string[]): { omissionNotices: number[]; redactions: number[] } {
  return {
    omissionNotices: pages.flatMap((t, i) => (OMISSION_RE.test(t) ? [i + 1] : [])),
    redactions: pages.flatMap((t, i) => (REDACTION_RE.test(t) ? [i + 1] : [])),
  };
}

export interface LocateResult {
  earnoutPages: number[];
  definitionPages: number[];
  attachments: AttachmentRef[];
  omissionNotices: number[];
  redactions: number[];
  /** Pages that will be shown to the model. */
  contextPages: number[];
  truncated: boolean;
}

/** Whole agreements up to this size are sent in full so cross-references elsewhere are not missed. */
export const FULL_DOCUMENT_CHAR_LIMIT = 400_000;
const SELECTED_CHAR_LIMIT = 200_000;

export function locate(pages: string[]): LocateResult {
  const earnoutPages = findEarnoutPages(pages);
  const defs = definitionIndex(pages);
  const earnoutText = earnoutPages.map((p) => pages[p - 1]).join("\n");
  const definitionPages = [...new Set([...defs.entries()].filter(([term]) => earnoutText.includes(term)).map(([, p]) => p))].sort((a, b) => a - b);
  const attachments = referencedAttachments(pages, earnoutPages);
  const { omissionNotices, redactions } = omissionPages(pages);

  const total = pages.reduce((n, t) => n + t.length, 0);
  let contextPages = pages.map((_, i) => i + 1);
  let truncated = false;
  if (total > FULL_DOCUMENT_CHAR_LIMIT) {
    truncated = true;
    const wanted = new Set<number>();
    for (const p of earnoutPages) [p - 1, p, p + 1].forEach((q) => q >= 1 && q <= pages.length && wanted.add(q));
    definitionPages.forEach((p) => wanted.add(p));
    omissionNotices.forEach((p) => wanted.add(p));
    for (const a of attachments) if (a.present) pages.forEach((t, i) => t.includes(a.name) && wanted.add(i + 1));
    let budget = SELECTED_CHAR_LIMIT;
    contextPages = [...wanted].sort((a, b) => a - b).filter((p) => (budget -= pages[p - 1].length) >= 0 || earnoutPages.includes(p));
  }
  return { earnoutPages, definitionPages, attachments, omissionNotices, redactions, contextPages, truncated };
}

/** Escapes text that could otherwise close the document wrapper used in prompts. */
function escapeForPrompt(text: string) {
  return text.replace(/<\s*\/?\s*(page|document|instructions|system)/gi, (m) => m.replace("<", "‹"));
}

export function documentBlock(pages: string[], pageNumbers: number[], name: string): string {
  const body = pageNumbers.map((p) => `<page number="${p}">\n${escapeForPrompt(pages[p - 1])}\n</page>`).join("\n");
  return `<document name="${escapeForPrompt(name).replace(/"/g, "'")}" total_pages="${pages.length}">\n${body}\n</document>`;
}
