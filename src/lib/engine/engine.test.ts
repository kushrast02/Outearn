import { describe, expect, it } from "vitest";
import { calculatePayout, compareCap, compareExclusion, capFinding, formatMoney, parseAmount, runChargeScenario } from ".";

// Agreement A (SEC, IW-Origen 2008), Section 8(f)(i)-(ii): first EBITDA Measurement Period.
const A = { lowerThreshold: "3600000", target: "4000000", maxPayout: "2625000" };
const money = (v: { toFixed: (n: number) => string }) => v.toFixed(2);

describe("calculatePayout: reference values from Agreement A", () => {
  it.each([
    ["3800000", "1312500.00"],
    ["3920000", "2100000.00"], // worked example in Section 8(f)(ii)
    ["4000000", "2625000.00"],
  ])("EBITDA %s pays %s", (ebitda, payout) => {
    expect(money(calculatePayout(A, ebitda).payout)).toBe(payout);
  });
});

describe("calculatePayout: boundaries", () => {
  it("pays zero below the lower threshold", () => {
    const r = calculatePayout(A, "3599999.99");
    expect(money(r.payout)).toBe("0.00");
    expect(r.band).toBe("at_or_below_threshold");
  });
  it("pays zero exactly at the lower threshold", () => {
    expect(money(calculatePayout(A, "3600000").payout)).toBe("0.00");
  });
  it("pays proportionately just above the lower threshold", () => {
    // 2,625,000 * 1 / 400,000 = 6.5625 -> 6.56
    const r = calculatePayout(A, "3600001");
    expect(money(r.payout)).toBe("6.56");
    expect(r.band).toBe("linear");
  });
  it("pays proportionately just below the target", () => {
    // 2,625,000 * 399,999 / 400,000 = 2,624,993.4375 -> 2,624,993.44
    expect(money(calculatePayout(A, "3999999").payout)).toBe("2624993.44");
  });
  it("pays the maximum exactly at the target", () => {
    const r = calculatePayout(A, "4000000");
    expect(r.band).toBe("at_or_above_target");
    expect(money(r.payout)).toBe("2625000.00");
  });
  it("caps above the target", () => {
    expect(money(calculatePayout(A, "9000000").payout)).toBe("2625000.00");
  });
  it("handles negative EBITDA as below threshold", () => {
    expect(money(calculatePayout(A, "-500000").payout)).toBe("0.00");
  });
});

describe("calculatePayout: decimal safety and rounding", () => {
  it("reproduces Agreement B's worked example to the cent", () => {
    // TechPrecision/Doerfer 2023, Section 2.08(b): $12,250,000 EBITDA -> $9,188,034.19
    const B = { lowerThreshold: "11175000", target: "14100000", maxPayout: "25000000" };
    expect(money(calculatePayout(B, "12250000").payout)).toBe("9188034.19");
  });
  it("does not suffer binary floating point error", () => {
    const t = { lowerThreshold: "0.1", target: "0.3", maxPayout: "100" };
    expect(money(calculatePayout(t, "0.2").payout)).toBe("50.00");
  });
  it("rounds half up at the cent", () => {
    // 1 * 1/8 = 0.125 -> 0.13
    const t = { lowerThreshold: "0", target: "8", maxPayout: "1" };
    expect(money(calculatePayout(t, "1").payout)).toBe("0.13");
  });
});

describe("invalid inputs", () => {
  it.each([
    [{ ...A, target: "3600000" }, "Target must be greater"],
    [{ ...A, target: "3000000" }, "Target must be greater"],
    [{ ...A, maxPayout: "0" }, "Maximum payout must be greater than zero"],
    [{ ...A, lowerThreshold: "-1" }, "cannot be negative"],
    [{ ...A, maxPayout: "abc" }, "must be a number"],
    [{ ...A, target: "" }, "must be a number"],
  ])("rejects %o", (terms, message) => {
    expect(() => calculatePayout(terms, "3800000")).toThrow(message);
  });
  it("rejects a non-numeric EBITDA", () => {
    expect(() => calculatePayout(A, "four million")).toThrow("must be a number");
  });
  it("rejects NaN and Infinity", () => {
    expect(() => calculatePayout(A, Number.NaN)).toThrow();
    expect(() => calculatePayout(A, Number.POSITIVE_INFINITY)).toThrow();
  });
  it("rejects a negative charge or cap", () => {
    expect(() => runChargeScenario(A, { ebitdaBeforeCharge: "4000000", actualCharge: "-1", treatment: "qualifies" })).toThrow();
    expect(() => compareCap(A, { ebitdaBeforeCharge: "4000000", actualCharge: "80000", deductionCap: "-5" })).toThrow();
  });
});

describe("parseAmount", () => {
  it.each([
    ["$3,600,000", "3600000"],
    ["4m", "4000000"],
    ["3.92m", "3920000"],
    ["80k", "80000"],
    ["USD 2,625,000.00", "2625000"],
    [" 40,000 ", "40000"],
  ])("parses %s", (input, expected) => {
    expect(parseAmount(input).toString()).toBe(expected);
  });
});

describe("insurance scenario: actual expense versus allowed deduction", () => {
  const base = { ebitdaBeforeCharge: "4000000", actualCharge: "80000" };

  it("produces the expected comparison table", () => {
    const c = compareCap(A, { ...base, deductionCap: "40000" }, "charge");
    const rows = Object.fromEntries(c.rows.map((r) => [r.id, r.result]));
    expect(money(rows.existing_excluded.ebitdaUsed)).toBe("4000000.00");
    expect(money(rows.existing_excluded.payout)).toBe("2625000.00");
    expect(money(rows.existing_qualifies.ebitdaUsed)).toBe("3920000.00");
    expect(money(rows.existing_qualifies.payout)).toBe("2100000.00");
    expect(money(rows.proposed_qualifies_capped.ebitdaUsed)).toBe("3960000.00");
    expect(money(rows.proposed_qualifies_capped.payout)).toBe("2362500.00");
    expect(money(c.upliftIfQualifies)).toBe("262500.00");
    expect(money(c.upliftIfExcluded)).toBe("0.00");
  });

  it("keeps the actual expense separate from the deduction allowed", () => {
    const r = runChargeScenario(A, { ...base, treatment: "qualifies", deductionCap: "40000" });
    expect(money(r.actualCharge)).toBe("80000.00");
    expect(money(r.allowedDeduction)).toBe("40000.00");
    const ex = runChargeScenario(A, { ...base, treatment: "excluded", deductionCap: "40000" });
    expect(money(ex.actualCharge)).toBe("80000.00");
    expect(money(ex.allowedDeduction)).toBe("0.00");
  });

  it("adds nothing when the charge was already excluded", () => {
    const ex = runChargeScenario(A, { ...base, treatment: "excluded" });
    const exCapped = runChargeScenario(A, { ...base, treatment: "excluded", deductionCap: "40000" });
    expect(exCapped.payout.minus(ex.payout).toFixed(2)).toBe("0.00");
  });

  it("adds nothing when the qualifying charge is below the cap", () => {
    const c = compareCap(A, { ...base, actualCharge: "30000", deductionCap: "40000" });
    expect(money(c.upliftIfQualifies)).toBe("0.00");
    expect(c.noChangeReason).toBe("charge_within_cap");
    expect(money(c.rows[1].result.ebitdaUsed)).toBe("3970000.00");
  });

  it("adds nothing when both scenarios stay at the maximum payout", () => {
    const c = compareCap(A, { ebitdaBeforeCharge: "4500000", actualCharge: "80000", deductionCap: "40000" });
    expect(money(c.rows[1].result.payout)).toBe("2625000.00");
    expect(money(c.rows[2].result.payout)).toBe("2625000.00");
    expect(money(c.upliftIfQualifies)).toBe("0.00");
    expect(c.noChangeReason).toBe("both_at_maximum");
  });

  it("adds nothing when both scenarios stay at or below the threshold", () => {
    const c = compareCap(A, { ebitdaBeforeCharge: "3500000", actualCharge: "80000", deductionCap: "40000" });
    expect(money(c.upliftIfQualifies)).toBe("0.00");
    expect(c.noChangeReason).toBe("both_at_zero");
  });

  it("prices a full exclusion against the qualifying reading", () => {
    const e = compareExclusion(A, base);
    expect(money(e.upliftIfQualifies)).toBe("525000.00");
  });
});

describe("capFinding", () => {
  const ctx = { costLabel: "insurance", payoutLabel: "first-period payout" };
  it("generates the reference conclusion from actual inputs", () => {
    const c = compareCap(A, { ebitdaBeforeCharge: "4000000", actualCharge: "80000", deductionCap: "40000" });
    expect(capFinding(c, ctx)).toBe(
      "Capping qualifying insurance charges at $40,000 would increase the first-period payout by $262,500 if the full $80,000 charge would otherwise qualify. If the current clause excludes the charge, the cap adds $0.",
    );
  });
  it("explains a charge within the cap", () => {
    const c = compareCap(A, { ebitdaBeforeCharge: "4000000", actualCharge: "30000", deductionCap: "40000" });
    expect(capFinding(c, ctx)).toContain("would not change the first-period payout: the $30,000 charge is already within the cap");
  });
  it("explains the maximum-payout case", () => {
    const c = compareCap(A, { ebitdaBeforeCharge: "5000000", actualCharge: "80000", deductionCap: "40000" });
    expect(capFinding(c, { ...ctx, target: formatMoney(parseAmount("4000000")) })).toContain("at or above the target of $4,000,000");
  });
});
