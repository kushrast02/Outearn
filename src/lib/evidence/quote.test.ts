import { describe, expect, it } from "vitest";
import { containsRedaction, locateQuote, resolveQuote } from "./quote";

const page = "the Business may be charged for, and the calculation of EBITDA shall include,\n(A) the cost of all\nservices provided by \u201Cfinance\u201D employees \u2014 of the Business";

describe("locateQuote", () => {
  it("matches across line breaks and typographic quotes", () => {
    const m = locateQuote(page, 'the cost of all services provided by "finance" employees - of the Business');
    expect(m).not.toBeNull();
    expect(page.slice(m!.start, m!.end)).toBe("the cost of all\nservices provided by \u201Cfinance\u201D employees \u2014 of the Business");
  });
  it("rejects text that is not on the page", () => {
    expect(locateQuote(page, "the cost of all services provided by marketing employees")).toBeNull();
  });
  it("rejects quotes that are too short to be meaningful", () => {
    expect(locateQuote(page, "EBITDA")).toBeNull();
  });
  it("matches ellipsis quotes in order only", () => {
    expect(locateQuote(page, "the Business may be charged for ... the cost of all services")).not.toBeNull();
    expect(locateQuote(page, "the cost of all services ... the Business may be charged for")).toBeNull();
  });
});

describe("resolveQuote", () => {
  const pages = ["Page one text about price adjustments.", "If EBITDA equals or exceeds $4,000,000 the Purchaser shall pay"];
  it("returns the cited page when the quote is there", () => {
    expect(resolveQuote(pages, 2, "If EBITDA equals or exceeds $4,000,000")).toMatchObject({ page: 2, pageCorrected: false });
  });
  it("corrects a wrong page reference", () => {
    expect(resolveQuote(pages, 1, "If EBITDA equals or exceeds $4,000,000")).toMatchObject({ page: 2, pageCorrected: true });
  });
  it("returns null for an invented quote", () => {
    expect(resolveQuote(pages, 2, "If EBITDA equals or exceeds $9,000,000")).toBeNull();
  });
});

describe("containsRedaction", () => {
  it.each(["EUR [\u2026***\u2026]", "($***)", "[***]% of the Year One Earn-Out"])("detects %s", (t) => {
    expect(containsRedaction(t)).toBe(true);
  });
  it("ignores ordinary text", () => expect(containsRedaction("$2,625,000")).toBe(false));
});
