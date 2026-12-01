import type { AdviserInputs } from "./assess";
import type { VerifiedExtraction, VerifiedNegotiation } from "./verify";

export type Step = "terms" | "negotiate" | "briefing";

export interface ReviewSource {
  kind: "upload" | "public_example";
  fileName: string;
  /** Data provenance shown to the adviser. */
  provenance: "preverified" | "live_model" | "fixture_model";
  modelName?: string;
  originalUrl?: string;
  /** True when the PDF was generated from an official HTML filing. */
  generatedFromHtml?: boolean;
  /** Static URL of the PDF (public example only). Uploaded PDFs are never persisted. */
  pdfUrl?: string;
}

export interface NeedInput {
  buyerNeed: string;
  rejectedOption: string;
  /** Adviser assumption: annual charge the buyer would allocate. */
  chargeAmount: string;
}

export interface ScenarioInput {
  ebitdaBeforeCharge: string;
  actualCharge: string;
  /** Cap per option index (for cap_qualifying_charge options). */
  caps: Record<number, string>;
}

export interface NegotiationState {
  result: VerifiedNegotiation;
  provenance: ReviewSource["provenance"];
  /** Fingerprint of the terms and need the options were generated for. */
  generatedFor: string;
  editedWording: Record<number, string>;
  /** Adviser confirmed the figures still match edited wording. */
  wordingConfirmed: Record<number, boolean>;
  featured: number;
}

export interface Review {
  version: 1;
  id: string;
  createdAt: string;
  source: ReviewSource;
  pages: string[];
  readabilityMessage: string | null;
  extraction: VerifiedExtraction;
  inputs: AdviserInputs;
  step: Step;
  need: NeedInput;
  scenario: ScenarioInput;
  negotiation: NegotiationState | null;
}
