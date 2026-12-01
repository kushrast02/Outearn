import { D, Dec, AmountInput, InvalidAmountError, parseAmount, roundPayout } from "./money";

/**
 * Supported structure (v1): one measurement period, payout of zero at or below the lower
 * threshold, straight-line between threshold and target, capped at the maximum at or above target.
 */
export interface LinearEarnoutTerms {
  lowerThreshold: AmountInput;
  target: AmountInput;
  maxPayout: AmountInput;
}

export interface ValidatedLinearTerms {
  lowerThreshold: Dec;
  target: Dec;
  maxPayout: Dec;
}

export type PayoutBand = "at_or_below_threshold" | "linear" | "at_or_above_target";

export interface PayoutResult {
  metric: Dec;
  payout: Dec;
  /** Unrounded fraction of the maximum earned (0..1). */
  fraction: Dec;
  band: PayoutBand;
}

export function validateLinearTerms(terms: LinearEarnoutTerms): ValidatedLinearTerms {
  const lowerThreshold = parseAmount(terms.lowerThreshold, "Lower threshold");
  const target = parseAmount(terms.target, "Target");
  const maxPayout = parseAmount(terms.maxPayout, "Maximum payout");
  if (lowerThreshold.lessThan(0)) throw new InvalidAmountError("lowerThreshold", "Lower threshold cannot be negative.");
  if (!target.greaterThan(lowerThreshold))
    throw new InvalidAmountError("target", "Target must be greater than the lower threshold.");
  if (!maxPayout.greaterThan(0)) throw new InvalidAmountError("maxPayout", "Maximum payout must be greater than zero.");
  return { lowerThreshold, target, maxPayout };
}

export function calculatePayout(terms: LinearEarnoutTerms | ValidatedLinearTerms, metricInput: AmountInput): PayoutResult {
  const t = validateLinearTerms(terms);
  const metric = parseAmount(metricInput, "EBITDA");
  if (metric.lessThanOrEqualTo(t.lowerThreshold)) {
    return { metric, payout: new D(0), fraction: new D(0), band: "at_or_below_threshold" };
  }
  if (metric.greaterThanOrEqualTo(t.target)) {
    return { metric, payout: roundPayout(t.maxPayout), fraction: new D(1), band: "at_or_above_target" };
  }
  const fraction = metric.minus(t.lowerThreshold).dividedBy(t.target.minus(t.lowerThreshold));
  return { metric, payout: roundPayout(t.maxPayout.times(fraction)), fraction, band: "linear" };
}
