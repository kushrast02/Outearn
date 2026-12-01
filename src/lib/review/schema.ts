import { z } from "zod";

/**
 * Schemas for model output. They are deliberately tolerant of missing optional fields
 * (filled with safe defaults) but strict about enums, so unknown values fail validation
 * instead of silently changing meaning.
 */

export const TERM_KEYS = [
  "currency",
  "metric",
  "measurementPeriod",
  "lowerThreshold",
  "target",
  "maxPayout",
  "payoutAtThreshold",
  "formula",
] as const;
export type TermKey = (typeof TERM_KEYS)[number];
export const NUMERIC_TERMS: TermKey[] = ["lowerThreshold", "target", "maxPayout", "payoutAtThreshold"];

export const TERM_LABELS: Record<TermKey, string> = {
  currency: "Currency",
  metric: "Metric",
  measurementPeriod: "Measurement period",
  lowerThreshold: "Lower threshold",
  target: "Target",
  maxPayout: "Maximum payout",
  payoutAtThreshold: "Payout at the lower threshold",
  formula: "Formula",
};

export const FORMULA_KINDS = [
  "linear_zero_at_threshold",
  "linear_with_step_at_threshold",
  "all_or_nothing",
  "tiered_table",
  "other",
] as const;
export type FormulaKind = (typeof FORMULA_KINDS)[number];
export const FORMULA_LABELS: Record<FormulaKind, string> = {
  linear_zero_at_threshold: "Straight line from zero at the threshold to the maximum at the target",
  linear_with_step_at_threshold: "Fixed amount at the threshold, then straight line to the target",
  all_or_nothing: "All-or-nothing payment at a single target",
  tiered_table: "Tiered table or steps",
  other: "Other formula",
};

export const STRUCTURE_KINDS = [
  "single_period_linear_capped",
  "multi_period_linear_capped",
  "tiered",
  "all_or_nothing",
  "mixed_metrics",
  "non_ebitda_metric",
  "other",
  "none",
] as const;

const str = z.preprocess((v) => (v === null || v === undefined ? "" : String(v)), z.string());
const nullableStr = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? null : String(v)),
  z.string().nullable(),
);
const page = z.coerce.number().int().min(1);

export const EvidenceSchema = z.object({ page, quote: z.string().min(1) });
export type Evidence = z.infer<typeof EvidenceSchema>;
const evidenceList = z.array(EvidenceSchema).default([]);

export const AlternativeSchema = z.object({
  value: nullableStr,
  condition: str,
  evidence: evidenceList,
});

export const RawTermSchema = z.object({
  status: z.enum(["found", "missing", "ambiguous", "redacted"]),
  value: nullableStr,
  evidence: evidenceList,
  note: nullableStr.default(null),
  alternatives: z.array(AlternativeSchema).default([]),
});
export type RawTerm = z.infer<typeof RawTermSchema>;

const missingTerm = (): RawTerm => ({ status: "missing", value: null, evidence: [], note: null, alternatives: [] });
const termField = RawTermSchema.default(missingTerm);

export const ExtractionSchema = z.object({
  document: z
    .object({ title: str.default(""), parties: str.default(""), date: str.default("") })
    .default({ title: "", parties: "", date: "" }),
  earnoutFound: z.boolean(),
  structure: z.object({
    kind: z.enum(STRUCTURE_KINDS),
    supported: z.enum(["full", "partial", "none"]),
    periodLabel: str.default(""),
    analysedPeriod: str.default(""),
    explanation: str.default(""),
    unsupportedParts: z.array(str).default([]),
  }),
  terms: z.object({
    currency: termField,
    metric: termField,
    measurementPeriod: termField,
    lowerThreshold: termField,
    target: termField,
    maxPayout: termField,
    payoutAtThreshold: termField,
    formula: termField,
  }),
  costTreatments: z
    .array(
      z.object({
        category: str,
        treatment: z.enum(["excluded", "included", "included_with_conditions", "unclear"]),
        conditions: str.default(""),
        evidence: evidenceList,
      }),
    )
    .default([]),
  dependencies: z
    .array(
      z.object({
        kind: z.enum(["cross_period", "schedule", "definition", "accounting_policy", "other"]),
        description: str,
        effect: str.default(""),
        evidence: evidenceList,
      }),
    )
    .default([]),
  missingItems: z
    .array(
      z.object({
        name: str,
        prevents: str,
        affectedTerms: z.array(z.enum(TERM_KEYS)).default([]),
        evidence: evidenceList,
      }),
    )
    .default([]),
  questions: z
    .array(
      z.object({
        about: z.enum([...TERM_KEYS, "costs", "general"]),
        question: str,
        interpretations: z.array(z.object({ label: str, consequence: str.default("") })).default([]),
      }),
    )
    .default([]),
  workedExamples: z
    .array(z.object({ metricValue: str, payout: str, evidence: evidenceList }))
    .default([]),
  suspectedInstructions: z.array(str).default([]),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

export const MECHANISM_KINDS = ["cap_qualifying_charge", "exclude_charge", "no_formula_change"] as const;

export const NegotiationSchema = z.object({
  costLabel: str,
  existingTreatment: z.object({
    reading: z.enum(["excluded", "qualifies", "depends", "not_addressed"]),
    explanation: str,
    missingFact: nullableStr.default(null),
    evidence: evidenceList,
  }),
  existingClauseSufficient: z.object({ sufficient: z.boolean(), explanation: str }),
  options: z
    .array(
      z.object({
        title: str,
        existingWording: EvidenceSchema.nullable().default(null),
        issue: str,
        proposedEdit: str,
        buyerCanStill: str,
        sellerGains: str,
        objectionOrConcession: str,
        callQuestion: str,
        mechanism: z.object({
          kind: z.enum(MECHANISM_KINDS),
          capAmount: nullableStr.default(null),
          nonMonetaryBenefit: nullableStr.default(null),
        }),
      }),
    )
    .max(2)
    .default([]),
  suspectedInstructions: z.array(str).default([]),
});
export type Negotiation = z.infer<typeof NegotiationSchema>;
export type NegotiationOption = Negotiation["options"][number];
