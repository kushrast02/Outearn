import { Dec, formatMoney, tryParseAmount } from "@/lib/engine/money";
import { calculatePayout, ValidatedLinearTerms } from "@/lib/engine/payout";
import { FORMULA_KINDS, FormulaKind, TERM_LABELS, TermKey } from "./schema";
import type { VerifiedExtraction, VerifiedTerm } from "./verify";

export interface TermOverride {
  value: string;
  note?: string;
}

/** Adviser decisions layered on top of the extraction. Never mutates extracted data. */
export interface AdviserInputs {
  overrides: Partial<Record<TermKey, TermOverride>>;
  /** Index into a term's alternatives; -1 or absent means the primary reading. */
  alternativeChoice: Partial<Record<TermKey, number>>;
}

export type EffectiveSource = "extracted" | "alternative" | "override" | "none";

export interface EffectiveTerm {
  key: TermKey;
  value: string | null;
  source: EffectiveSource;
  /** Condition attached to the chosen alternative, shown next to every figure that depends on it. */
  condition: string | null;
  term: VerifiedTerm;
}

export function effectiveTerm(x: VerifiedExtraction, inputs: AdviserInputs, key: TermKey): EffectiveTerm {
  const term = x.terms[key];
  const override = inputs.overrides[key];
  if (override && override.value.trim() !== "") return { key, value: override.value.trim(), source: "override", condition: null, term };
  const alt = inputs.alternativeChoice[key];
  if (alt !== undefined && alt >= 0 && term.alternatives[alt]) {
    const a = term.alternatives[alt];
    return { key, value: a.value, source: "alternative", condition: a.condition, term };
  }
  const usable = term.status === "verified" || term.status === "ambiguous";
  return { key, value: usable ? term.value : null, source: usable ? "extracted" : "none", condition: null, term };
}

export interface Blocker {
  key: TermKey | "structure";
  message: string;
}

export interface WorkedExampleCheck {
  metricValue: string;
  statedPayout: string;
  computedPayout: string | null;
  matches: boolean;
  page: number | null;
}

export interface Assessment {
  ready: boolean;
  blockers: Blocker[];
  inputs: ValidatedLinearTerms | null;
  currency: string;
  /** e.g. "First-period EBITDA payout before cross-period adjustments" */
  scopeLabel: string;
  /** e.g. "first-period payout", used inside sentences. */
  payoutLabel: string;
  conditions: string[];
  hasOverrides: boolean;
  workedExamples: WorkedExampleCheck[];
}

function whyUnavailable(t: EffectiveTerm, x: VerifiedExtraction): string {
  const label = TERM_LABELS[t.key].toLowerCase();
  const missing = x.missingItems.find((m) => m.affectedTerms.includes(t.key));
  switch (t.term.status) {
    case "redacted":
      return `The ${label} is redacted in this copy of the agreement, so the payout cannot be calculated. Obtain the unredacted figure or enter it as an override.`;
    case "unverified":
      return `The ${label} could not be traced to the PDF text. Check the source and confirm or correct it.`;
    default:
      return missing
        ? `The ${label} is not in the document. It appears to be set out in ${missing.name}, which is not included, so the payout cannot be calculated.`
        : `The agreement does not state the ${label}, so the payout cannot be calculated.`;
  }
}

export function scopeLabels(x: VerifiedExtraction, metric: string | null) {
  const period = x.structure.periodLabel.trim();
  const m = (metric ?? "EBITDA").trim() || "EBITDA";
  const crossPeriod = x.dependencies.some((d) => d.kind === "cross_period");
  const base = `${period ? `${period} ` : ""}${m} payout`;
  const scopeLabel = `${base.charAt(0).toUpperCase()}${base.slice(1)}${crossPeriod ? " before cross-period adjustments" : ""}`;
  const payoutLabel = `${period ? `${period.toLowerCase()} ` : ""}payout`;
  return { scopeLabel, payoutLabel };
}

export function assess(x: VerifiedExtraction, inputs: AdviserInputs): Assessment {
  const get = (k: TermKey) => effectiveTerm(x, inputs, k);
  const blockers: Blocker[] = [];
  const metric = get("metric");
  const formula = get("formula");
  const currency = (get("currency").value ?? "USD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "USD";
  const { scopeLabel, payoutLabel } = scopeLabels(x, metric.value);

  if (!x.earnoutFound || x.structure.supported === "none") {
    blockers.push({
      key: "structure",
      message: x.structure.explanation || "Outearn could not identify a supported earnout in this agreement.",
    });
  }
  if (!metric.value || !/ebitda/i.test(metric.value)) {
    blockers.push({ key: "metric", message: "Version 1 calculates EBITDA earnouts only. The metric is not EBITDA or has not been confirmed." });
  }
  if (!formula.value || !(FORMULA_KINDS as readonly string[]).includes(formula.value)) {
    blockers.push({ key: "formula", message: "The payout formula has not been identified. Confirm it before calculating." });
  } else if ((formula.value as FormulaKind) !== "linear_zero_at_threshold") {
    blockers.push({
      key: "formula",
      message: "This formula is not supported in version 1, which handles a straight line from zero at the threshold to the maximum at the target.",
    });
  }
  const step = get("payoutAtThreshold");
  const stepAmount = tryParseAmount(step.value);
  if (stepAmount && !stepAmount.isZero()) {
    blockers.push({ key: "payoutAtThreshold", message: "The agreement pays a fixed amount at the threshold. Version 1 supports payouts that start from zero." });
  }

  const amounts: Partial<Record<TermKey, Dec>> = {};
  for (const k of ["lowerThreshold", "target", "maxPayout"] as const) {
    const t = get(k);
    const d = tryParseAmount(t.value);
    if (!d) blockers.push({ key: k, message: t.value ? `"${t.value}" is not a usable amount.` : whyUnavailable(t, x) });
    else amounts[k] = d;
  }
  if (amounts.lowerThreshold && amounts.target && !amounts.target.greaterThan(amounts.lowerThreshold)) {
    blockers.push({ key: "target", message: "The target must be greater than the lower threshold." });
  }
  if (amounts.maxPayout && !amounts.maxPayout.greaterThan(0)) {
    blockers.push({ key: "maxPayout", message: "The maximum payout must be greater than zero." });
  }

  const ready = blockers.length === 0;
  const inputs_ = ready
    ? { lowerThreshold: amounts.lowerThreshold!, target: amounts.target!, maxPayout: amounts.maxPayout! }
    : null;

  const workedExamples: WorkedExampleCheck[] = x.workedExamples
    .filter((w) => w.evidence.some((e) => e.verified))
    .map((w) => {
      const metricValue = tryParseAmount(w.metricValue);
      const stated = tryParseAmount(w.payout);
      const computed = inputs_ && metricValue ? calculatePayout(inputs_, metricValue).payout : null;
      return {
        metricValue: metricValue ? formatMoney(metricValue, currency) : w.metricValue,
        statedPayout: stated ? formatMoney(stated, currency) : w.payout,
        computedPayout: computed ? formatMoney(computed, currency) : null,
        matches: !!(computed && stated && computed.minus(stated).abs().lessThan("0.005")),
        page: w.evidence.find((e) => e.verified)?.page ?? null,
      };
    });

  const all = (["lowerThreshold", "target", "maxPayout", "metric", "formula"] as const).map(get);
  return {
    ready,
    blockers,
    inputs: inputs_,
    currency,
    scopeLabel,
    payoutLabel,
    conditions: all.filter((t) => t.condition).map((t) => `${TERM_LABELS[t.key]}: ${t.condition}`),
    hasOverrides: all.some((t) => t.source === "override"),
    workedExamples,
  };
}
