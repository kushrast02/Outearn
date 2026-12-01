import { effectiveTerm, type AdviserInputs } from "./assess";
import { ExtractionSchema, NegotiationSchema, TERM_KEYS, TERM_LABELS } from "./schema";
import { collectEvidence, verifyExtraction, verifyNegotiation, type VerifiedExtraction } from "./verify";
import type { NeedInput, Review, ReviewSource } from "./types";

export const PUBLIC_EXAMPLE = {
  id: "origen-iw-2008",
  title: "IW-Origen Asset Purchase Agreement (2008)",
  originalUrl: "https://www.sec.gov/Archives/edgar/data/1350381/000119312508208049/dex21.htm",
  fileName: "IW-Origen Asset Purchase Agreement 2008 (SEC Exhibit 2.1).pdf",
  pdfUrl: "/examples/origen-iw-2008/agreement.pdf",
  need: {
    buyerNeed: "Move the business onto the buyer's group insurance policy and allocate $80,000 a year of the cost to it.",
    rejectedOption: "Exclude all insurance costs from EBITDA.",
    chargeAmount: "80,000",
  },
  scenario: { ebitdaBeforeCharge: "4,000,000", actualCharge: "80,000", caps: { 0: "40,000" } },
};

const emptyInputs = (): AdviserInputs => ({ overrides: {}, alternativeChoice: {} });

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
}

/** Fingerprint of everything a negotiation recommendation depends on. */
export function negotiationFingerprint(x: VerifiedExtraction, inputs: AdviserInputs, need: NeedInput): string {
  const terms = TERM_KEYS.map((k) => effectiveTerm(x, inputs, k).value ?? "");
  return JSON.stringify([terms, need.buyerNeed.trim(), need.rejectedOption.trim()]);
}

/** Text summary of the adviser-verified terms sent with the negotiation prompt. */
export function verifiedTermsSummary(x: VerifiedExtraction, inputs: AdviserInputs): string {
  return TERM_KEYS.map((k) => {
    const t = effectiveTerm(x, inputs, k);
    return `${TERM_LABELS[k]}: ${t.value ?? "not available"}${t.source === "override" ? " (adviser override)" : ""}${t.condition ? ` (assumes: ${t.condition})` : ""}`;
  }).join("\n");
}

export function citedPages(x: VerifiedExtraction): number[] {
  return [...new Set(collectEvidence(x).filter((e) => e.verified).map((e) => e.page))].sort((a, b) => a - b);
}

export async function loadPublicExample(): Promise<Review> {
  const base = `/examples/${PUBLIC_EXAMPLE.id}`;
  const [pages, rawExtraction, rawNegotiation] = await Promise.all(
    ["pages", "extraction", "negotiation"].map(async (f) => {
      const res = await fetch(`${base}/${f}.json`);
      if (!res.ok) throw new Error("The public example could not be loaded. Refresh and try again.");
      return res.json();
    }),
  );
  // The preverified data still goes through the same schema and quotation checks as an upload.
  const extraction = verifyExtraction(ExtractionSchema.parse(rawExtraction), pages);
  const negotiation = verifyNegotiation(NegotiationSchema.parse(rawNegotiation), pages);
  const inputs = emptyInputs();
  const source: ReviewSource = {
    kind: "public_example",
    fileName: PUBLIC_EXAMPLE.fileName,
    provenance: "preverified",
    originalUrl: PUBLIC_EXAMPLE.originalUrl,
    generatedFromHtml: true,
    pdfUrl: PUBLIC_EXAMPLE.pdfUrl,
  };
  return {
    version: 1,
    id: newId(),
    createdAt: new Date().toISOString(),
    source,
    pages,
    readabilityMessage: null,
    extraction,
    inputs,
    step: "terms",
    need: { ...PUBLIC_EXAMPLE.need },
    scenario: { ...PUBLIC_EXAMPLE.scenario, caps: { ...PUBLIC_EXAMPLE.scenario.caps } },
    negotiation: {
      result: negotiation,
      provenance: "preverified",
      generatedFor: negotiationFingerprint(extraction, inputs, PUBLIC_EXAMPLE.need),
      editedWording: {},
      wordingConfirmed: {},
      featured: 0,
    },
  };
}

export interface UploadResult {
  fileName: string;
  pages: string[];
  readability: { message: string | null };
  extraction: VerifiedExtraction;
  model: { provider: string; model: string; mode: "live" | "fixture" };
}

export function reviewFromUpload(r: UploadResult): Review {
  const target = r.extraction.terms.target;
  return {
    version: 1,
    id: newId(),
    createdAt: new Date().toISOString(),
    source: { kind: "upload", fileName: r.fileName, provenance: r.model.mode === "live" ? "live_model" : "fixture_model", modelName: `${r.model.provider} ${r.model.model}` },
    pages: r.pages,
    readabilityMessage: r.readability.message,
    extraction: r.extraction,
    inputs: emptyInputs(),
    step: "terms",
    need: { buyerNeed: "", rejectedOption: "", chargeAmount: "" },
    // Default scenario starts at the target; the adviser is expected to change it.
    scenario: { ebitdaBeforeCharge: target.status === "verified" || target.status === "ambiguous" ? target.value ?? "" : "", actualCharge: "", caps: {} },
    negotiation: null,
  };
}
