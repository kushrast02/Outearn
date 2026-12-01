import Decimal from "decimal.js";

/** Isolated Decimal constructor so engine settings never leak into other code. */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

/** Payouts are rounded once, at the end, to whole cents using round-half-up. */
export const PAYOUT_DECIMALS = 2;
export const ROUNDING_NOTE = "Payouts are calculated at full precision and rounded once to the nearest cent (half-up).";

export type AmountInput = string | number | Dec;

export class InvalidAmountError extends Error {
  constructor(public readonly field: string, message: string) {
    super(message);
    this.name = "InvalidAmountError";
  }
}

const SUFFIX: Record<string, string> = { k: "1e3", m: "1e6", mm: "1e6", bn: "1e9", b: "1e9" };

/**
 * Parses an amount typed by an adviser or returned by extraction.
 * Accepts "$3,600,000", "3600000", "3.6m", "80k", "USD 2,625,000.00". Rejects anything else.
 */
export function parseAmount(input: AmountInput, field = "amount"): Dec {
  if (input instanceof D) return input;
  if (typeof input === "number") {
    if (!Number.isFinite(input)) throw new InvalidAmountError(field, `${field} must be a finite number.`);
    return new D(String(input));
  }
  const raw = String(input ?? "").trim();
  const cleaned = raw
    .replace(/^(usd|us\$|\$|eur|€|gbp|£)\s*/i, "")
    .replace(/[,\s]/g, "")
    .toLowerCase();
  const m = /^(-?\d+(?:\.\d+)?)(k|m|mm|bn|b)?$/.exec(cleaned);
  if (!m) throw new InvalidAmountError(field, `${field} must be a number, for example 4,000,000 or 4m.`);
  const value = new D(m[1]);
  return m[2] ? value.times(SUFFIX[m[2]]) : value;
}

export function tryParseAmount(input: AmountInput | null | undefined): Dec | null {
  if (input === null || input === undefined || input === "") return null;
  try {
    return parseAmount(input);
  } catch {
    return null;
  }
}

export function roundPayout(value: Dec): Dec {
  return value.toDecimalPlaces(PAYOUT_DECIMALS, D.ROUND_HALF_UP);
}

const SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£" };

export function formatMoney(value: Dec | null | undefined, currency = "USD"): string {
  if (value === null || value === undefined) return "—";
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  const neg = value.lessThan(0) && !value.toDecimalPlaces(2).isZero();
  const abs = value.abs();
  const decimals = abs.isInteger() ? 0 : 2;
  const [whole, frac] = abs.toFixed(decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${symbol}${grouped}${frac ? "." + frac : ""}`;
}

export function formatSignedMoney(value: Dec, currency = "USD"): string {
  if (value.isZero()) return formatMoney(value, currency);
  return `${value.greaterThan(0) ? "+" : ""}${formatMoney(value, currency)}`;
}
