import { formatMoney } from "./money";
import type { CapComparison } from "./scenario";

export interface FindingContext {
  /** e.g. "insurance" */
  costLabel: string;
  /** e.g. "first-period payout" */
  payoutLabel: string;
  currency?: string;
  target?: string;
  maxPayout?: string;
}

/** Plain-English headline generated only from engine results. Never claims a guaranteed recovery. */
export function capFinding(c: CapComparison, ctx: FindingContext): string {
  const m = (v: Parameters<typeof formatMoney>[0]) => formatMoney(v, ctx.currency);
  const lead = `Capping qualifying ${ctx.costLabel} charges at ${m(c.cap)}`;
  const excludedTail = `If the current clause excludes the charge, the cap adds ${m(c.upliftIfExcluded)}.`;
  if (c.upliftIfQualifies.greaterThan(0)) {
    return `${lead} would increase the ${ctx.payoutLabel} by ${m(c.upliftIfQualifies)} if the full ${m(c.charge)} charge would otherwise qualify. ${excludedTail}`;
  }
  switch (c.noChangeReason) {
    case "charge_within_cap":
      return `${lead} would not change the ${ctx.payoutLabel}: the ${m(c.charge)} charge is already within the cap, so the full amount is deducted either way. ${excludedTail}`;
    case "both_at_maximum":
      return `${lead} would not change the ${ctx.payoutLabel}: EBITDA stays at or above the target${ctx.target ? ` of ${ctx.target}` : ""} with or without the cap, so the payout is at the maximum${ctx.maxPayout ? ` of ${ctx.maxPayout}` : ""} either way. ${excludedTail}`;
    case "both_at_zero":
      return `${lead} would not change the ${ctx.payoutLabel}: EBITDA stays at or below the lower threshold with or without the cap, so the payout is zero either way. ${excludedTail}`;
    default:
      return `${lead} would change the ${ctx.payoutLabel} by ${m(c.upliftIfQualifies)} if the full ${m(c.charge)} charge would otherwise qualify. ${excludedTail}`;
  }
}
