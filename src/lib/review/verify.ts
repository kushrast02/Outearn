import { containsRedaction, resolveQuote } from "@/lib/evidence/quote";
import { tryParseAmount } from "@/lib/engine/money";
import { Evidence, Extraction, Negotiation, NUMERIC_TERMS, RawTerm, TERM_KEYS, TermKey } from "./schema";

export interface VerifiedEvidence {
  citedPage: number;
  /** Page the quote was actually found on (equals citedPage unless corrected). */
  page: number;
  quote: string;
  verified: boolean;
  pageCorrected: boolean;
  start?: number;
  end?: number;
}

export type TermStatus = "verified" | "unverified" | "missing" | "ambiguous" | "redacted";

export interface VerifiedAlternative {
  value: string | null;
  condition: string;
  evidence: VerifiedEvidence[];
}

export interface VerifiedTerm {
  key: TermKey;
  status: TermStatus;
  /** What the model reported before verification. */
  modelStatus: RawTerm["status"];
  value: string | null;
  evidence: VerifiedEvidence[];
  note: string | null;
  alternatives: VerifiedAlternative[];
  /** Numeric value appears literally in one of the verified quotes. */
  valueInEvidence: boolean;
  issues: string[];
}

type WithEvidence<T> = Omit<T, "evidence"> & { evidence: VerifiedEvidence[] };

export interface VerifiedExtraction extends Omit<Extraction, "terms" | "costTreatments" | "dependencies" | "missingItems" | "workedExamples"> {
  terms: Record<TermKey, VerifiedTerm>;
  costTreatments: WithEvidence<Extraction["costTreatments"][number]>[];
  dependencies: WithEvidence<Extraction["dependencies"][number]>[];
  missingItems: WithEvidence<Extraction["missingItems"][number]>[];
  workedExamples: WithEvidence<Extraction["workedExamples"][number]>[];
  stats: { quotes: number; verified: number; corrected: number; unverified: number };
}

export function verifyEvidence(pages: string[], list: Evidence[]): VerifiedEvidence[] {
  return list.map((e) => {
    const hit = resolveQuote(pages, e.page, e.quote);
    return hit
      ? { citedPage: e.page, page: hit.page, quote: e.quote, verified: true, pageCorrected: hit.pageCorrected, start: hit.start, end: hit.end }
      : { citedPage: e.page, page: e.page, quote: e.quote, verified: false, pageCorrected: false };
  });
}

/** Forms in which an amount might be written in a contract, e.g. "3,600,000", "3600000", "3.6 million". */
function amountForms(value: string): string[] {
  const d = tryParseAmount(value);
  if (!d) return [];
  const plain = d.toFixed(d.isInteger() ? 0 : 2);
  const grouped = plain.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const forms = [plain, grouped];
  if (d.greaterThanOrEqualTo(1e6)) forms.push(`${d.dividedBy(1e6).toString()} million`);
  return forms;
}

export function valueAppearsIn(value: string | null, evidence: VerifiedEvidence[]): boolean {
  if (!value) return false;
  const forms = amountForms(value);
  return evidence.some((e) => e.verified && forms.some((f) => e.quote.replace(/\s+/g, " ").includes(f)));
}

function verifyTerm(key: TermKey, raw: RawTerm, pages: string[]): VerifiedTerm {
  const evidence = verifyEvidence(pages, raw.evidence);
  const alternatives = raw.alternatives.map((a) => ({ ...a, evidence: verifyEvidence(pages, a.evidence) }));
  const issues: string[] = [];
  const numeric = NUMERIC_TERMS.includes(key);
  let value = raw.value;
  let status: TermStatus;

  const redacted =
    raw.status === "redacted" ||
    containsRedaction(value) ||
    (numeric && evidence.some((e) => e.verified && containsRedaction(e.quote)) && !tryParseAmount(value));

  if (redacted) {
    status = "redacted";
    value = null;
    issues.push("The figure is redacted in this copy of the agreement.");
  } else if (raw.status === "missing" || value === null) {
    status = "missing";
    value = null;
  } else if (!evidence.some((e) => e.verified)) {
    status = "unverified";
    issues.push(
      evidence.length
        ? "The supporting quotation could not be found in the PDF text. Check the source before relying on this value."
        : "No supporting quotation was provided.",
    );
  } else if (numeric && !tryParseAmount(value)) {
    status = "unverified";
    issues.push(`"${value}" is not a usable amount.`);
  } else {
    status = raw.status === "ambiguous" ? "ambiguous" : "verified";
  }

  if (evidence.some((e) => e.pageCorrected)) issues.push("A page reference was corrected to the page where the quotation appears.");
  const valueInEvidence = numeric ? valueAppearsIn(value, evidence) : true;
  if (numeric && status === "verified" && !valueInEvidence) {
    issues.push("The amount is derived from the quoted wording rather than stated in it.");
  }
  return { key, status, modelStatus: raw.status, value, evidence, note: raw.note, alternatives, valueInEvidence, issues };
}

export function verifyExtraction(raw: Extraction, pages: string[]): VerifiedExtraction {
  const terms = Object.fromEntries(TERM_KEYS.map((k) => [k, verifyTerm(k, raw.terms[k], pages)])) as Record<TermKey, VerifiedTerm>;
  const withEv = <T extends { evidence: Evidence[] }>(items: T[]) => items.map((i) => ({ ...i, evidence: verifyEvidence(pages, i.evidence) }));
  const result: VerifiedExtraction = {
    ...raw,
    terms,
    costTreatments: withEv(raw.costTreatments),
    dependencies: withEv(raw.dependencies),
    missingItems: withEv(raw.missingItems),
    workedExamples: withEv(raw.workedExamples),
    stats: { quotes: 0, verified: 0, corrected: 0, unverified: 0 },
  };
  const all = collectEvidence(result);
  result.stats = {
    quotes: all.length,
    verified: all.filter((e) => e.verified).length,
    corrected: all.filter((e) => e.pageCorrected).length,
    unverified: all.filter((e) => !e.verified).length,
  };
  return result;
}

export function collectEvidence(x: VerifiedExtraction): VerifiedEvidence[] {
  return [
    ...Object.values(x.terms).flatMap((t) => [...t.evidence, ...t.alternatives.flatMap((a) => a.evidence)]),
    ...x.costTreatments.flatMap((c) => c.evidence),
    ...x.dependencies.flatMap((c) => c.evidence),
    ...x.missingItems.flatMap((c) => c.evidence),
    ...x.workedExamples.flatMap((c) => c.evidence),
  ];
}

export interface VerifiedNegotiation extends Omit<Negotiation, "existingTreatment" | "options"> {
  existingTreatment: WithEvidence<Negotiation["existingTreatment"]>;
  options: (Omit<Negotiation["options"][number], "existingWording"> & { existingWording: VerifiedEvidence | null })[];
}

export function verifyNegotiation(raw: Negotiation, pages: string[]): VerifiedNegotiation {
  return {
    ...raw,
    existingTreatment: { ...raw.existingTreatment, evidence: verifyEvidence(pages, raw.existingTreatment.evidence) },
    options: raw.options.map((o) => ({
      ...o,
      existingWording: o.existingWording ? verifyEvidence(pages, [o.existingWording])[0] : null,
    })),
  };
}
