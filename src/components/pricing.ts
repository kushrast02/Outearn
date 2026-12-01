import type { Assessment } from "@/lib/review/assess";
import { negotiationFingerprint } from "@/lib/review/create";
import { priceOption, type Priced } from "@/lib/review/price";
import type { Review } from "@/lib/review/types";

export function capFor(review: Review, i: number): string {
  const n = review.negotiation;
  return review.scenario.caps[i] ?? n?.result.options[i]?.mechanism.capAmount ?? "";
}

export function priceFor(review: Review, a: Assessment, i: number): Priced | null {
  const n = review.negotiation;
  const option = n?.result.options[i];
  if (!n || !option) return null;
  return priceOption(a, option, n.result.costLabel || "charge", {
    ebitdaBeforeCharge: review.scenario.ebitdaBeforeCharge,
    actualCharge: review.scenario.actualCharge,
    cap: capFor(review, i),
  });
}

export function isStale(review: Review): boolean {
  const n = review.negotiation;
  return !!n && n.generatedFor !== negotiationFingerprint(review.extraction, review.inputs, review.need);
}

export function wordingFor(review: Review, i: number): string {
  const n = review.negotiation!;
  return n.editedWording[i] ?? n.result.options[i].proposedEdit;
}

/** Wording changed and the adviser has not confirmed the figures still match it. */
export function wordingNeedsReview(review: Review, i: number): boolean {
  const n = review.negotiation!;
  const edited = n.editedWording[i] !== undefined && n.editedWording[i] !== n.result.options[i].proposedEdit;
  return edited && !n.wordingConfirmed[i];
}
