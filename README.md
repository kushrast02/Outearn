# Outearn

Outearn helps a sell-side M&A adviser review an earnout before signing. The
adviser uploads the whole acquisition agreement, verifies the extracted payout
rules against the PDF, tests a realistic buyer action, and prices a proposed
change. The result is a one-page briefing to take into the negotiation.

Version 1 calculates **single-period, capped EBITDA earnouts that pay on a
straight line from zero at a lower threshold to a maximum at a target**. It can
also analyse the first period of a multi-period agreement, labelled as before
cross-period adjustments. Other structures are recognised and explained without
a payout.

![Start](docs/screenshots/1-start.png)

## Run it locally

Requirements: Node.js 20.9 or later (tested on Node 26) and npm.

```bash
git clone https://github.com/kushrast02/Outearn.git
cd Outearn
npm install
npm run dev
```

Open http://localhost:3000.

- **Without an API key:** click **Try a public agreement**. The example (an SEC-filed
  asset purchase agreement) uses preverified extraction data, so the whole journey
  works. Uploads show "No AI model is configured".
- **With an API key:** copy `.env.example` to `.env.local`, set `OPENAI_API_KEY` or
  `ANTHROPIC_API_KEY`, and restart. Step-by-step instructions are in
  [ADDING-API-KEY.txt](ADDING-API-KEY.txt).

Production build:

```bash
npm run build
npm start
```

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | One of the two keys, for uploads | OpenAI key (server-side only) |
| `OPENAI_MODEL` | No | Default `gpt-5-mini` |
| `OPENAI_BASE_URL` | No | OpenAI-compatible endpoint, default `https://api.openai.com/v1` |
| `ANTHROPIC_API_KEY` | One of the two keys, for uploads | Anthropic key (server-side only) |
| `ANTHROPIC_MODEL` | No | Default `claude-sonnet-4-5` |
| `OUTEARN_MODEL_PROVIDER` | No | `openai` or `anthropic` to force one; `replay` for tests only |
| `OUTEARN_REPLAY_DIR` | No | Replay fixtures directory (tests) |
| `OUTEARN_MODEL_TIMEOUT_MS` | No | Model request timeout, default 180000 |

Keys are read only on the server and never sent to the browser. `.env*` files
other than `.env.example` are git-ignored.

## Checks

```bash
npm run lint        # ESLint
npm run typecheck   # next typegen + TypeScript
npm test            # Vitest: engine, quote verification, pipeline on the three public PDFs
npm run test:e2e    # Playwright in Microsoft Edge (PW_CHANNEL=chrome for Chrome), replay model
npm run build       # Production build
node scripts/build-fixtures.mjs   # Rebuild example page text and replay fixtures from the PDFs
```

## How it works

```
PDF ──► src/lib/pdf          page text + image-only detection
    ──► src/lib/review/locate   earnout pages, definitions, absent schedules, redactions (deterministic)
    ──► src/lib/llm             one model, two prompts: evidence-backed extraction, negotiation options
    ──► src/lib/review/verify   every quotation checked against the cited page text
    ──► src/lib/review/assess   adviser overrides / alternative readings → calculation gate + scope label
    ──► src/lib/engine          decimal-safe payout, charge scenario, cap comparison, generated finding
```

- **The AI reads and proposes; the engine calculates.** Model output is validated
  with Zod and retried once. A term with no verifiable quotation is never used in
  a calculation unless the adviser overrides it, and the override is visibly marked.
- **Missing, redacted or unsupported terms block the affected payout.** The blocker
  names the missing item, such as an absent schedule or a redacted target. Values
  from the demo are never used to fill gaps: an unrelated upload is rejected before
  any model call, and quotes that do not exist in the document cannot be verified.
- **The PDF is treated as source material.** It is wrapped as data in the prompt,
  tags inside it are neutralised, and text that looks like instructions to the
  model is reported to the adviser.
- **Actual expense versus allowed deduction.** The scenario separates the charge
  the buyer incurs from the deduction allowed for earnout purposes. A proposed cap
  applies only to an otherwise qualifying charge.
- **Rounding.** Payouts are computed at 40-digit precision and rounded once to the
  cent, half-up.
- **Storage.** Uploads are processed in memory and never written to disk or
  logged. The review (structured terms, overrides, assumptions) lives in the
  browser tab's `sessionStorage`, so the terms view, the briefing and printing
  all use the same values.

## Evaluation

The three public agreements, the clauses relied on and the test results are in
[docs/EVALUATION.md](docs/EVALUATION.md). In short:

- **A.** SEC IW-Origen 2008. Reproduces the worked example ($3.92m → $2.1m) and the
  insurance comparison (+$262,500). Labelled as the first-period payout before
  cross-period adjustments.
- **B.** TechPrecision/Doerfer 2023. Uploaded through the normal journey. Reproduces
  its worked example to the cent ($9,188,034.19) and shows the conditional maximum
  as an alternative reading.
- **C.** Mitek/ICAR 2017. Revenue and EBITDA in a tiered table with redacted targets.
  The structure is identified and no payout is shown.

## Limitations

- Searchable PDFs only. Scanned PDFs are detected and the adviser is asked to run OCR.
- Only one structure is calculated: single period, EBITDA, straight line from zero,
  capped. A fixed amount at the threshold, tiered tables, revenue metrics, catch-ups
  and cumulative payments are explained but not calculated.
- The scenario prices one buyer charge (cap or exclusion). It assumes EBITDA is
  otherwise as entered by the adviser.
- No live model was available while building, so extraction and option quality with
  a real model is unverified. Uploads were tested with hand-authored model outputs
  replayed against the real PDFs. Run an unfamiliar agreement with a key and check
  the terms before relying on them.
- Very long agreements (over 400,000 characters) send only the most relevant pages
  to the model.
- Outputs are scenario analysis for discussion with counsel. They are not legal
  advice, a forecast, or a statement that the buyer will accept an edit.
