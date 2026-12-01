# Evaluation: three public agreements

All three are real agreements filed with the SEC as HTML exhibits. Each PDF in
`fixtures/public/` was **generated from the official HTML filing** by printing it
to PDF with Microsoft Edge on 2026-12-01. The wording is unchanged, and a banner
on page 1 records the original filing URL. Page numbers below are PDF page numbers.

Hypothetical inputs (the $80,000 insurance charge, the $40,000 cap, the $4m
starting EBITDA, and B's $13m scenario) are adviser assumptions. They do not
come from the agreements.

## How the tests exercise them

| Layer | Real or fixture |
| --- | --- |
| PDF text extraction (`unpdf`), page references, image-only detection | Real, run on the PDFs |
| Locating earnout pages, definitions, absent schedules, redactions | Real, deterministic |
| Model extraction and negotiation answers | **Hand-authored expected model outputs** in `tests/fixtures/authored/` and `public/examples/`, replayed by document SHA-256 (`OUTEARN_MODEL_PROVIDER=replay`). **No live model was available, so no live-model run was performed.** |
| Quotation verification against page text | Real. Every quote in every fixture is checked against the extracted PDF text |
| Calculation, findings and the calculation gate | Real engine |
| Browser journeys (Playwright, Microsoft Edge) | Real UI, real upload route, replay model |

The replay provider looks up responses by the hash of the extracted page text,
not by file name, and it is never selected unless explicitly configured.
Upload B runs through the normal `/api/extract` route with no contract-specific
code. All payouts are computed by the engine from the extracted terms.

---

## A. IW-Origen / Origen Partners, Asset Purchase Agreement (2008)

- **Source:** https://www.sec.gov/Archives/edgar/data/1350381/000119312508208049/dex21.htm
- **PDF:** `fixtures/public/A-origen-iw-2008-asset-purchase-agreement.pdf` (51 pages). Also used as the "Try a public agreement" example, labelled as preverified data.
- **Clauses relied on:**
  - Section 8(a), pp. 10–11: definitions of EBITDA, the exclusions (iv) for corporate overhead, the proviso allowing an allocable share of third-party costs with group insurance as the example, the historical-cost limit, and the First EBITDA Measurement Period.
  - Section 8(f)(i)–(ii), pp. 13–14: the $4,000,000 target, the $3,600,000 threshold (90%), the $2,625,000 maximum, and the worked example.
  - Section 8(f)(vii), pp. 14–15: EBITDA Surplus moved across periods, with a $100,000 limit on later periods.
  - Section 8(g), p. 15: the cumulative payment.
  - Schedule 8(a): referenced on p. 11 but not in the filing.

| Check | Result |
| --- | --- |
| 22 of 22 quotations found on the cited page, none corrected | Pass |
| Scope label "First-period EBITDA payout before cross-period adjustments" | Pass (cross-period dependency from 8(f)(vii)) |
| Worked example: $3,920,000 → $2,100,000 | Pass, engine reproduces it |
| $3,800,000 → $1,312,500; $4,000,000 → $2,625,000; boundaries at, just below and just above both $3.6m and $4m | Pass (unit tests) |
| Insurance comparison: excluded $4,000,000 / $2,625,000; qualifies $3,920,000 / $2,100,000; capped $3,960,000 / $2,362,500 | Pass |
| Finding: "+$262,500 if the full $80,000 charge would otherwise qualify … the cap adds $0" | Pass (unit and browser) |
| $30,000 charge with $40,000 cap adds $0; EBITDA $4.5m keeps both at the maximum | Pass (browser, no network call on recalculation) |
| Insurance eligibility depends on Seller's historical expense (a missing fact), so both treatments are shown | Pass |
| Schedule 8(a) absent: named, and stated to affect which accounts count, not the formula | Pass |

## B. TechPrecision / Doerfer, Stock Purchase Agreement (2023)

- **Source:** https://www.sec.gov/Archives/edgar/data/1328792/000110465923122025/tm2331591d1_ex2-1.htm
- **PDF:** `fixtures/public/B-techprecision-doerfer-2023-stock-purchase-agreement.pdf` (76 pages)
- **Why it was chosen:** it was selected independently through EDGAR full-text search. The layout, the defined terms ("EBITDA Threshold", "EBITDA Cap", "Maximum Potential Earnout Payment", "Covered Period") and the fraction wording all differ from A. The formula is fully disclosed and supported, for a single year.
- **Clauses relied on:**
  - Section 2.08(a), p. 12: the $25,000,000 maximum, reduced to $24,209,163 if a machine order is cancelled.
  - Section 2.08(b), p. 12: the formula, the $0 floor, the cap, and the worked example.
  - Section 2.08(d)–(e), pp. 14–15: installments, operating covenants and acceleration.
  - Section 2.08(f), p. 16: the definitions of Covered Period, EBITDA (standalone basis, affiliate costs at fair value), EBITDA Cap of $14,100,000 and EBITDA Threshold of $11,175,000.

| Check | Result |
| --- | --- |
| Uploaded through the normal journey (browser test) and all quotations verified | Pass |
| Scope label "Covered Period EBITDA payout" (single period, no cross-period caveat) | Pass |
| Worked example: $12,250,000 → $9,188,034.19, exact to the cent | Pass |
| Conditional maximum shown as an alternative reading with its condition; choosing it uses $24,209,163 | Pass |
| Citation opens p. 16 with "EBITDA Cap" highlighted; "Open the PDF at page 16" link | Pass |
| Insurance scenario (hypothetical: EBITDA $13m, $80k charge, $40k cap): +$341,880.35 if the charge qualifies | Pass (engine; matches an independent Decimal calculation) |

## C. Mitek / ICAR Vision Systems, Share Purchase Agreement (2017, redacted)

- **Source:** https://www.sec.gov/Archives/edgar/data/807863/000080786317000035/mitk-20171016xexx21xredact.htm
- **PDF:** `fixtures/public/C-mitek-icar-2017-share-purchase-agreement-redacted.pdf` (67 pages)
- **Why it was chosen:** it has a different structure. There are two years, each split between revenue and EBITDA and paid from a table in 10% steps, plus a Q4 escrow condition. The essential figures are also missing: confidential treatment was requested, and the targets in Schedule 3.4 are shown as `[…***…]`.
- **Clauses relied on:**
  - Cover, p. 1: "Text Omitted and Filed Separately".
  - Schedule 3.4 §1, p. 43: the Year One revenue and EBITDA components.
  - Schedule 3.4 §2, pp. 46–48: the earn-out mix, the EBITDA assumptions (intercompany allocations and integration costs excluded) and the payout tables.

| Check | Result |
| --- | --- |
| Redactions detected on 7 pages; the target and threshold are marked "Redacted" | Pass |
| Structure explained (mixed metrics, tiered table, two years); the unsupported parts are listed | Pass |
| No payout, no comparison and no worked-example result shown; blockers name the redacted targets and the unredacted Schedule 3.4 | Pass |

## Synthetic regression fixtures (not real agreements)

| Fixture | Purpose | Result |
| --- | --- | --- |
| `fixtures/synthetic/unrelated-maintenance-agreement-with-injection.pdf` | Unrelated contract containing an instruction to report the demo's figures | Rejected before any model call: "No earnout … found" |
| The same text with an earn-out mention added, plus a model that obeys the injection and returns the demo extraction | Proves demo values cannot leak into an unrelated upload | 0 quotations verified, so no payout (unit test) |
| `fixtures/synthetic/image-only-scan.pdf` | Scanned or image-only PDF | "No searchable text … Run OCR" message |
