"use client";

import { D, formatMoney, formatSignedMoney } from "@/lib/engine/money";
import { effectiveTerm, type Assessment } from "@/lib/review/assess";
import { TERM_LABELS } from "@/lib/review/schema";
import type { Review } from "@/lib/review/types";
import type { VerifiedEvidence } from "@/lib/review/verify";
import { AmountField, Badge, Cite, type OpenSource } from "./bits";
import { MECHANISM, PricedSummary } from "./NegotiateStep";
import { capFor, isStale, priceFor, wordingFor, wordingNeedsReview } from "./pricing";
import { displayValue, ProvenanceBadges } from "./TermsStep";

interface Props {
  review: Review;
  assessment: Assessment;
  update: (fn: (r: Review) => Review) => void;
  openSource: OpenSource;
  back: () => void;
}

export default function Briefing({ review, assessment, update, openSource, back }: Props) {
  const n = review.negotiation;
  if (!n) return null;
  const x = review.extraction;
  const cur = assessment.currency;
  const i = Math.min(n.featured, Math.max(0, n.result.options.length - 1));
  const option = n.result.options[i];
  const priced = option ? priceFor(review, assessment, i) : null;
  const stale = isStale(review);
  const needsReview = option ? wordingNeedsReview(review, i) : false;
  const setScenario = (patch: Partial<Review["scenario"]>) => update((r) => ({ ...r, scenario: { ...r.scenario, ...patch } }));
  const m = (v: Parameters<typeof formatMoney>[0]) => formatMoney(v, cur);
  const crossPeriod = x.dependencies.filter((d) => d.kind === "cross_period");
  const termRefs = (["lowerThreshold", "target", "maxPayout"] as const).map((k) => ({ k, t: effectiveTerm(x, review.inputs, k) }));

  const sources: { label: string; ev: VerifiedEvidence }[] = [
    ...termRefs.flatMap(({ k, t }) => (t.source === "alternative" ? x.terms[k].alternatives[review.inputs.alternativeChoice[k]!]?.evidence ?? [] : t.term.evidence).slice(0, 1).map((ev) => ({ label: TERM_LABELS[k], ev }))),
    ...n.result.existingTreatment.evidence.map((ev) => ({ label: `Existing ${n.result.costLabel} treatment`, ev })),
    ...(option?.existingWording ? [{ label: "Wording to change", ev: option.existingWording }] : []),
    ...crossPeriod.flatMap((d) => d.evidence.slice(0, 1).map((ev) => ({ label: "Cross-period adjustment", ev }))),
  ].filter((s, j, all) => s.ev.verified && all.findIndex((o) => o.ev.quote === s.ev.quote) === j);

  return (
    <article className="briefing card stack-lg" data-testid="briefing">
      <header className="briefing-head">
        <div className="stack" style={{ gap: 0 }}>
          <p className="eyebrow">Earnout negotiation briefing · for discussion with counsel</p>
          <h1 style={{ fontSize: "1.35rem" }}>{x.document.title || review.source.fileName}</h1>
          <p className="muted small">{[x.document.parties, x.document.date].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="stack no-print" style={{ alignItems: "flex-end", textAlign: "right" }}>
          <div className="row">
            <button className="btn" onClick={back}>Edit options</button>
            <button className="btn btn-primary" onClick={() => window.print()}>Print briefing</button>
          </div>
          <ProvenanceBadges review={review} assessment={assessment} />
        </div>
      </header>

      {(stale || needsReview) && (
        <div className="notice notice-warn">
          {stale ? "Terms or the buyer's need changed after these options were prepared. Figures are current; wording and reasoning need review." : "The proposed wording was edited after pricing. Confirm the figures still match it on the options page."}
        </div>
      )}

      {!option && <div className="notice notice-ok">{n.result.existingClauseSufficient.explanation}</div>}

      {option && priced && (
        <section className="stack">
          {priced.kind === "cap" || priced.kind === "exclude" ? (
            <>
              <p className="finding" data-testid="finding">{priced.finding}</p>
              <div className="headline-figures">
                <div className={`figure${priced.comparison.upliftIfQualifies.greaterThan(0) ? " positive" : ""}`}>
                  <div className="cap">Change in seller payout if the full charge qualifies</div>
                  <div className="big" data-testid="uplift">{formatSignedMoney(priced.comparison.upliftIfQualifies, cur)}</div>
                </div>
                <div className="figure">
                  <div className="cap">If the current clause excludes the charge</div>
                  <div className="big">{m(priced.kind === "cap" ? priced.comparison.upliftIfExcluded : new D(0))}</div>
                </div>
              </div>
            </>
          ) : (
            <PricedSummary priced={priced} currency={cur} />
          )}
          <p className="scope" data-testid="scope">
            <strong>{assessment.scopeLabel}.</strong> {x.structure.analysedPeriod && `${x.structure.analysedPeriod}. `}
            {crossPeriod.map((d) => d.effect || d.description).join(" ")} {assessment.conditions.length > 0 && `Assumes ${assessment.conditions.join("; ")}. `}
            {assessment.hasOverrides && "Includes adviser overrides of extracted terms. "}
            Figures are scenarios under the assumptions below, not forecasts or a guaranteed recovery, and do not imply the buyer will accept the edit.
          </p>
        </section>
      )}

      {option && priced?.kind === "cap" && (
        <section>
          <p className="section-title">Comparison under the same business assumptions</p>
          <table className="compare" data-testid="comparison">
            <thead>
              <tr>
                <th>Treatment</th>
                <th className="n">Actual charge</th>
                <th className="n">Deduction allowed</th>
                <th className="n">EBITDA used</th>
                <th className="n">Seller payout</th>
              </tr>
            </thead>
            <tbody>
              {priced.comparison.rows.map((r) => (
                <tr key={r.id} className={r.id === "proposed_qualifies_capped" ? "highlight" : ""}>
                  <td>{r.label}</td>
                  <td className="n num">{m(r.result.actualCharge)}</td>
                  <td className="n num">{m(r.result.allowedDeduction)}</td>
                  <td className="n num">{m(r.result.ebitdaUsed)}</td>
                  <td className="n num">{m(r.result.payout)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {option && priced?.kind === "exclude" && (
        <section>
          <p className="section-title">Comparison under the same business assumptions</p>
          <table className="compare" data-testid="comparison">
            <tbody>
              <tr><td>Existing terms: full charge qualifies</td><td className="n num">{m(priced.comparison.qualifies.ebitdaUsed)}</td><td className="n num">{m(priced.comparison.qualifies.payout)}</td></tr>
              <tr className="highlight"><td>Proposed terms: charge excluded</td><td className="n num">{m(priced.comparison.excluded.ebitdaUsed)}</td><td className="n num">{m(priced.comparison.excluded.payout)}</td></tr>
            </tbody>
          </table>
        </section>
      )}

      <section className="assumption">
        <span className="label">Scenario assumptions (adviser inputs, editable)</span>
        <div className="grid-3">
          <AmountField id="b-ebitda" label="Earnout EBITDA before the charge" value={review.scenario.ebitdaBeforeCharge} onChange={(v) => setScenario({ ebitdaBeforeCharge: v })} currency={cur} />
          <AmountField id="b-charge" label={`Actual ${n.result.costLabel} charge allocated`} value={review.scenario.actualCharge} onChange={(v) => setScenario({ actualCharge: v })} currency={cur} />
          {option?.mechanism.kind === "cap_qualifying_charge" && (
            <AmountField id="b-cap" label="Proposed cap on the deduction" value={capFor(review, i)} onChange={(v) => setScenario({ caps: { ...review.scenario.caps, [i]: v } })} currency={cur} />
          )}
        </div>
        <p className="small" style={{ marginTop: "0.5rem" }}>
          Terms used:{" "}
          {termRefs.map(({ k, t }, j) => (
            <span key={k}>
              {j > 0 && "; "}
              {TERM_LABELS[k].toLowerCase()} {t.value ? displayValue(k, t.value, cur) : "unavailable"}
              {t.source === "override" ? " (adviser override)" : ""} {t.term.evidence[0] && <Cite ev={t.term.evidence[0]} onOpen={openSource} label={TERM_LABELS[k]} />}
            </span>
          ))}
          . Existing treatment of the charge: {n.result.existingTreatment.reading === "depends" ? `depends on ${n.result.existingTreatment.missingFact ?? "a fact not in the agreement"}` : n.result.existingTreatment.reading.replace("_", " ")}, so both treatments are shown.
        </p>
      </section>

      {option && (
        <>
          <section className="grid-2">
            <div className="stack">
              <p className="section-title">Existing wording</p>
              {option.existingWording?.verified ? (
                <blockquote className="quote" style={{ margin: 0 }}>
                  “{option.existingWording.quote}” <Cite ev={option.existingWording} onOpen={openSource} label="existing wording" />
                </blockquote>
              ) : (
                <p className="small muted">The wording to change could not be traced to the PDF text.</p>
              )}
              <p className="small"><strong>Issue:</strong> {option.issue}</p>
            </div>
            <div className="stack">
              <p className="section-title">Proposed wording · {MECHANISM[option.mechanism.kind]}</p>
              <div className="proposed">
                <span className="label">Proposed edit for counsel to review</span>
                <textarea
                  aria-label="Proposed wording"
                  value={wordingFor(review, i)}
                  onChange={(e) => {
                    const v = e.target.value;
                    update((r) => ({ ...r, negotiation: { ...r.negotiation!, editedWording: { ...r.negotiation!.editedWording, [i]: v }, wordingConfirmed: { ...r.negotiation!.wordingConfirmed, [i]: false } } }));
                  }}
                />
                <p className="print-value" style={{ fontFamily: "var(--serif)" }}>{wordingFor(review, i)}</p>
              </div>
              {needsReview && <Badge tone="warn">Wording edited: figures need review</Badge>}
            </div>
          </section>

          <section className="grid-3">
            <div><p className="section-title">Buyer can still</p><p className="small">{option.buyerCanStill}</p></div>
            <div><p className="section-title">Seller gains</p><p className="small">{option.sellerGains}</p></div>
            <div><p className="section-title">Expect</p><p className="small">{option.objectionOrConcession}</p></div>
          </section>

          <section>
            <p className="section-title">Question for the buyer call</p>
            <p className="call-question">{option.callQuestion}</p>
          </section>
        </>
      )}

      {n.result.options.length > 1 && (
        <section>
          <p className="section-title">Other option</p>
          {n.result.options.map((o, j) =>
            j === i ? null : (
              <div key={j} className="small stack" style={{ gap: 0 }}>
                <p><strong>{o.title}</strong> — {MECHANISM[o.mechanism.kind]}. {o.mechanism.kind === "no_formula_change" ? o.mechanism.nonMonetaryBenefit : null}</p>
                <p className="muted">Ask: {o.callQuestion}</p>
              </div>
            ),
          )}
        </section>
      )}

      <footer className="stack" style={{ borderTop: "1px solid var(--line)", paddingTop: "0.6rem" }}>
        <p className="section-title">Sources (PDF page references)</p>
        <ol className="sources-list">
          {sources.map((s, j) => (
            <li key={j}>
              {s.label}, p. {s.ev.page}: “{s.ev.quote.length > 120 ? `${s.ev.quote.slice(0, 117)}…` : s.ev.quote}”
            </li>
          ))}
        </ol>
        <p className="small muted">
          {review.source.originalUrl ? `Source: ${review.source.originalUrl}${review.source.generatedFromHtml ? " (PDF generated from the official HTML filing)" : ""}. ` : `Source file: ${review.source.fileName}. `}
          {review.source.provenance === "preverified" ? "Extraction: preverified example data, quotations re-checked against the PDF text. " : review.source.provenance === "live_model" ? `Extraction: ${review.source.modelName}, quotations checked against the PDF text. ` : "Extraction: recorded test output. "}
          Payouts calculated by the Outearn engine, rounded to the cent. Prepared {new Date(review.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.
        </p>
      </footer>
    </article>
  );
}
