import { D, Dec, AmountInput, InvalidAmountError, formatMoney, parseAmount } from "./money";
import { calculatePayout, LinearEarnoutTerms, PayoutBand, validateLinearTerms } from "./payout";

/**
 * How a set of terms treats a buyer charge for earnout purposes.
 * "excluded": the charge does not reduce earnout EBITDA.
 * "qualifies": the charge is an otherwise qualifying cost and reduces earnout EBITDA.
 */
export type ChargeTreatment = "excluded" | "qualifies";

export interface ChargeScenarioInput {
  /** Earnout EBITDA before the buyer charge. */
  ebitdaBeforeCharge: AmountInput;
  /** Actual expense the buyer allocates to the business. */
  actualCharge: AmountInput;
  treatment: ChargeTreatment;
  /** Proposed cap on the deduction allowed for earnout purposes. Applies only to a qualifying charge. */
  deductionCap?: AmountInput | null;
}

export interface ChargeScenarioResult {
  actualCharge: Dec;
  /** Deduction allowed for earnout purposes. It can differ from the actual expense. */
  allowedDeduction: Dec;
  ebitdaUsed: Dec;
  payout: Dec;
  band: PayoutBand;
}

export function allowedDeduction(actualCharge: Dec, treatment: ChargeTreatment, cap: Dec | null): Dec {
  if (treatment === "excluded") return new D(0);
  return cap ? D.min(actualCharge, cap) : actualCharge;
}

function optionalAmount(value: AmountInput | null | undefined, field: string): Dec | null {
  if (value === null || value === undefined || value === "") return null;
  return parseAmount(value, field);
}

export function runChargeScenario(terms: LinearEarnoutTerms, input: ChargeScenarioInput): ChargeScenarioResult {
  const base = parseAmount(input.ebitdaBeforeCharge, "EBITDA before the charge");
  const charge = parseAmount(input.actualCharge, "Charge");
  if (charge.lessThan(0)) throw new InvalidAmountError("actualCharge", "Charge cannot be negative.");
  const cap = optionalAmount(input.deductionCap, "Proposed cap");
  if (cap && cap.lessThan(0)) throw new InvalidAmountError("deductionCap", "Proposed cap cannot be negative.");
  const deduction = allowedDeduction(charge, input.treatment, cap);
  const ebitdaUsed = base.minus(deduction);
  const { payout, band } = calculatePayout(terms, ebitdaUsed);
  return { actualCharge: charge, allowedDeduction: deduction, ebitdaUsed, payout, band };
}

export interface CapComparisonInput {
  ebitdaBeforeCharge: AmountInput;
  actualCharge: AmountInput;
  deductionCap: AmountInput;
}

export type ComparisonRowId = "existing_excluded" | "existing_qualifies" | "proposed_qualifies_capped";

export interface ComparisonRow {
  id: ComparisonRowId;
  label: string;
  result: ChargeScenarioResult;
}

export type NoChangeReason = "charge_within_cap" | "both_at_maximum" | "both_at_zero" | null;

export interface CapComparison {
  rows: ComparisonRow[];
  /** Payout change from the cap if the full charge would otherwise qualify. */
  upliftIfQualifies: Dec;
  /** Payout change from the cap if the existing clause already excludes the charge. */
  upliftIfExcluded: Dec;
  noChangeReason: NoChangeReason;
  cap: Dec;
  charge: Dec;
}

export function compareCap(terms: LinearEarnoutTerms, input: CapComparisonInput, costLabel = "charge"): CapComparison {
  const valid = validateLinearTerms(terms);
  const cap = parseAmount(input.deductionCap, "Proposed cap");
  if (cap.lessThan(0)) throw new InvalidAmountError("deductionCap", "Proposed cap cannot be negative.");
  const common = { ebitdaBeforeCharge: input.ebitdaBeforeCharge, actualCharge: input.actualCharge };
  const excluded = runChargeScenario(valid, { ...common, treatment: "excluded" });
  const qualifies = runChargeScenario(valid, { ...common, treatment: "qualifies" });
  const capped = runChargeScenario(valid, { ...common, treatment: "qualifies", deductionCap: cap });
  // The cap only limits an otherwise qualifying charge, so an excluded charge stays excluded.
  const proposedExcluded = runChargeScenario(valid, { ...common, treatment: "excluded", deductionCap: cap });
  const upliftIfQualifies = capped.payout.minus(qualifies.payout);
  const upliftIfExcluded = proposedExcluded.payout.minus(excluded.payout);
  let noChangeReason: NoChangeReason = null;
  if (upliftIfQualifies.isZero()) {
    if (qualifies.actualCharge.lessThanOrEqualTo(cap)) noChangeReason = "charge_within_cap";
    else if (qualifies.band === "at_or_above_target") noChangeReason = "both_at_maximum";
    else if (capped.band === "at_or_below_threshold") noChangeReason = "both_at_zero";
  }
  return {
    rows: [
      { id: "existing_excluded", label: `Existing terms: ${costLabel} excluded`, result: excluded },
      { id: "existing_qualifies", label: `Existing terms: full ${costLabel} qualifies`, result: qualifies },
      {
        id: "proposed_qualifies_capped",
        label: `Proposed terms: full ${costLabel} qualifies, deduction capped at ${formatMoney(cap)}`,
        result: capped,
      },
    ],
    upliftIfQualifies,
    upliftIfExcluded,
    noChangeReason,
    cap,
    charge: qualifies.actualCharge,
  };
}

export interface ExclusionComparison {
  qualifies: ChargeScenarioResult;
  excluded: ChargeScenarioResult;
  upliftIfQualifies: Dec;
}

/** Prices an edit that would exclude the charge entirely, against a reading where it qualifies. */
export function compareExclusion(
  terms: LinearEarnoutTerms,
  input: Omit<CapComparisonInput, "deductionCap">,
): ExclusionComparison {
  const qualifies = runChargeScenario(terms, { ...input, treatment: "qualifies" });
  const excluded = runChargeScenario(terms, { ...input, treatment: "excluded" });
  return { qualifies, excluded, upliftIfQualifies: excluded.payout.minus(qualifies.payout) };
}
