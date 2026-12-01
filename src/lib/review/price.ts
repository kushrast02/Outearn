import { CapComparison, capFinding, compareCap, compareExclusion, ExclusionComparison, formatMoney, InvalidAmountError, parseAmount } from "@/lib/engine";
import type { Assessment, Blocker } from "./assess";
import type { NegotiationOption } from "./schema";

export type Priced =
  | { kind: "cap"; comparison: CapComparison; finding: string }
  | { kind: "exclude"; comparison: ExclusionComparison; finding: string }
  | { kind: "no_formula_change"; benefit: string }
  | { kind: "blocked"; blockers: Blocker[] }
  | { kind: "invalid"; message: string };

export interface PriceInput {
  ebitdaBeforeCharge: string;
  actualCharge: string;
  cap: string;
}

/** Monetary impact is assigned only when the edit maps to a supported calculation. */
export function priceOption(a: Assessment, option: Pick<NegotiationOption, "mechanism">, costLabel: string, input: PriceInput): Priced {
  if (option.mechanism.kind === "no_formula_change") {
    return { kind: "no_formula_change", benefit: option.mechanism.nonMonetaryBenefit || "This edit does not change the payout formula, so no payout difference is calculated." };
  }
  if (!a.ready || !a.inputs) return { kind: "blocked", blockers: a.blockers };
  const ctx = { costLabel, payoutLabel: a.payoutLabel, currency: a.currency, target: formatMoney(a.inputs.target, a.currency), maxPayout: formatMoney(a.inputs.maxPayout, a.currency) };
  try {
    if (option.mechanism.kind === "cap_qualifying_charge") {
      const comparison = compareCap(a.inputs, { ebitdaBeforeCharge: input.ebitdaBeforeCharge, actualCharge: input.actualCharge, deductionCap: input.cap }, costLabel);
      return { kind: "cap", comparison, finding: capFinding(comparison, ctx) };
    }
    const comparison = compareExclusion(a.inputs, { ebitdaBeforeCharge: input.ebitdaBeforeCharge, actualCharge: input.actualCharge });
    const m = (v: Parameters<typeof formatMoney>[0]) => formatMoney(v, a.currency);
    const finding = comparison.upliftIfQualifies.greaterThan(0)
      ? `Excluding ${costLabel} charges would increase the ${a.payoutLabel} by ${m(comparison.upliftIfQualifies)} if the full ${m(parseAmount(input.actualCharge))} charge would otherwise qualify. If the current clause already excludes the charge, the edit adds ${m(parseAmount(0))}.`
      : `Excluding ${costLabel} charges would not change the ${a.payoutLabel} under these assumptions.`;
    return { kind: "exclude", comparison, finding };
  } catch (err) {
    return { kind: "invalid", message: err instanceof InvalidAmountError ? err.message : "Check the scenario inputs." };
  }
}
