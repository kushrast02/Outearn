"use client";

import { useState } from "react";
import { formatMoney, formatSignedMoney } from "@/lib/engine/money";
import type { Assessment } from "@/lib/review/assess";
import { citedPages, negotiationFingerprint, verifiedTermsSummary } from "@/lib/review/create";
import type { Review } from "@/lib/review/types";
import type { VerifiedNegotiation } from "@/lib/review/verify";
import { AmountField, Badge, Quote, type OpenSource } from "./bits";
import { capFor, isStale, priceFor, wordingFor, wordingNeedsReview } from "./pricing";

interface Props {
  review: Review;
  assessment: Assessment;
  update: (fn: (r: Review) => Review) => void;
  openSource: OpenSource;
  next: () => void;
  back: () => void;
}

const READING: Record<string, { tone: "ok" | "warn" | "bad" | "info"; label: string }> = {
  excluded: { tone: "ok", label: "Already excluded" },
  qualifies: { tone: "bad", label: "Reduces EBITDA" },
  depends: { tone: "warn", label: "Depends on a fact not in the agreement" },
  not_addressed: { tone: "warn", label: "Not addressed" },
};

export const MECHANISM: Record<string, string> = {
  cap_qualifying_charge: "Priced: caps an otherwise qualifying charge",
  exclude_charge: "Priced: excludes the charge",
  no_formula_change: "No payout change: visibility or process",
};

export default function NegotiateStep({ review, assessment, update, openSource, next, back }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = review.negotiation;
  const stale = isStale(review);
  const cur = assessment.currency;

  const setNeed = (patch: Partial<Review["need"]>) => update((r) => ({ ...r, need: { ...r.need, ...patch } }));
  const setScenario = (patch: Partial<Review["scenario"]>) => update((r) => ({ ...r, scenario: { ...r.scenario, ...patch } }));

  async function suggest() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/negotiate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fileName: review.source.fileName,
          pages: review.pages,
          buyerNeed: review.need.buyerNeed,
          rejectedOption: review.need.rejectedOption,
          chargeAmount: review.scenario.actualCharge || review.need.chargeAmount,
          verifiedTerms: verifiedTermsSummary(review.extraction, review.inputs),
          citedPages: citedPages(review.extraction),
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not prepare options.");
      const result = j.negotiation as VerifiedNegotiation;
      update((r) => ({
        ...r,
        scenario: { ...r.scenario, caps: Object.fromEntries(result.options.map((o, i) => [i, o.mechanism.capAmount ?? ""]).filter(([, v]) => v)) },
        negotiation: {
          result,
          provenance: j.model.mode === "live" ? "live_model" : "fixture_model",
          generatedFor: negotiationFingerprint(r.extraction, r.inputs, r.need),
          editedWording: {},
          wordingConfirmed: {},
          featured: Math.max(0, result.options.findIndex((o) => o.mechanism.kind !== "no_formula_change")),
        },
      }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg">
      <section className="card stack">
        <p className="eyebrow">Buyer&apos;s operating plan</p>
        <div className="field">
          <label htmlFor="need">What does the buyer need to be able to do after closing?</label>
          <textarea id="need" value={review.need.buyerNeed} onChange={(e) => setNeed({ buyerNeed: e.target.value })} placeholder="e.g. Move the business onto the buyer's group insurance policy and allocate part of the cost to it." />
        </div>
        <div className="field">
          <label htmlFor="rejected">Option the buyer has already rejected (optional)</label>
          <input id="rejected" value={review.need.rejectedOption} onChange={(e) => setNeed({ rejectedOption: e.target.value })} placeholder="e.g. Exclude all insurance costs from EBITDA." />
        </div>
        <div className="assumption">
          <span className="label">Scenario assumptions (adviser inputs, not from the agreement)</span>
          <div className="grid-2">
            <AmountField id="ebitda" label="Earnout EBITDA before the charge" value={review.scenario.ebitdaBeforeCharge} onChange={(v) => setScenario({ ebitdaBeforeCharge: v })} currency={cur} />
            <AmountField id="charge" label="Charge the buyer would allocate (actual expense)" value={review.scenario.actualCharge} onChange={(v) => { setScenario({ actualCharge: v }); setNeed({ chargeAmount: v }); }} currency={cur} />
          </div>
        </div>
        {error && (
          <div className="notice notice-bad" role="alert">
            {error}
          </div>
        )}
        <div className="row no-print">
          <button className="btn" onClick={back}>Back to terms</button>
          <span className="spacer" />
          {n && review.source.provenance === "preverified" && !stale && <span className="small muted">Showing preverified options for this example.</span>}
          <button className={`btn ${n && !stale ? "" : "btn-primary"}`} onClick={suggest} disabled={busy || review.need.buyerNeed.trim().length < 3}>
            {busy ? "Preparing options…" : n ? (error ? "Retry" : "Suggest options again") : error ? "Retry" : "Suggest options"}
          </button>
        </div>
      </section>

      {n && (
        <>
          {stale && (
            <div className="notice notice-warn" role="status">
              The terms or the buyer&apos;s need changed after these options were prepared. Figures below are recalculated from the current inputs, but the
              wording and reasoning need review. Suggest options again to refresh them.
            </div>
          )}
          <section className={`card stack${stale ? " stale" : ""}`}>
            <div className="row">
              <h2>How the existing wording treats the {n.result.costLabel} charge</h2>
              <Badge tone={READING[n.result.existingTreatment.reading].tone}>{READING[n.result.existingTreatment.reading].label}</Badge>
              <span className="spacer" />
              {n.provenance === "preverified" && <Badge tone="info">Preverified example options</Badge>}
              {n.provenance === "fixture_model" && <Badge tone="warn">Recorded model output</Badge>}
            </div>
            <p>{n.result.existingTreatment.explanation}</p>
            {n.result.existingTreatment.evidence.map((e, i) => (
              <Quote key={i} ev={e} onOpen={openSource} label="existing treatment" />
            ))}
            {n.result.existingTreatment.missingFact && (
              <div className="question">
                Missing fact: <strong>{n.result.existingTreatment.missingFact}</strong>. The comparison shows both the excluded and the qualifying treatment.
              </div>
            )}
            <div className={`notice ${n.result.existingClauseSufficient.sufficient ? "notice-ok" : "notice-info"}`}>
              <strong>{n.result.existingClauseSufficient.sufficient ? "The existing clause already addresses this." : "The existing clause leaves the seller exposed."}</strong>{" "}
              {n.result.existingClauseSufficient.explanation}
            </div>
          </section>

          {n.result.options.length === 0 && <div className="notice notice-ok">No change is proposed.</div>}
          {n.result.options.map((o, i) => {
            const priced = priceFor(review, assessment, i);
            const needsReview = wordingNeedsReview(review, i);
            return (
              <section key={i} className={`card stack option-card${n.featured === i ? " featured" : ""}${stale ? " stale" : ""}`} data-testid={`option-${i}`}>
                <div className="row">
                  <h2>Option {i + 1}: {o.title}</h2>
                  <Badge tone={o.mechanism.kind === "no_formula_change" ? "neutral" : "info"}>{MECHANISM[o.mechanism.kind]}</Badge>
                  <span className="spacer" />
                  <label className="row small no-print" style={{ gap: "0.3rem" }}>
                    <input type="radio" name="featured" checked={n.featured === i} onChange={() => update((r) => ({ ...r, negotiation: { ...r.negotiation!, featured: i } }))} />
                    Lead the briefing with this option
                  </label>
                </div>
                {o.existingWording && <Quote ev={o.existingWording} onOpen={openSource} label="existing wording" />}
                <p><strong>Issue:</strong> {o.issue}</p>
                <div className="proposed">
                  <span className="label">Proposed edit for counsel to review</span>
                  <textarea
                    aria-label={`Proposed wording for option ${i + 1}`}
                    value={wordingFor(review, i)}
                    onChange={(e) => {
                      const v = e.target.value;
                      update((r) => ({ ...r, negotiation: { ...r.negotiation!, editedWording: { ...r.negotiation!.editedWording, [i]: v }, wordingConfirmed: { ...r.negotiation!.wordingConfirmed, [i]: false } } }));
                    }}
                  />
                </div>
                {needsReview && (
                  <div className="notice notice-warn">
                    Wording edited. The figures still assume {o.mechanism.kind === "cap_qualifying_charge" ? `a cap of ${formatMoney(priced?.kind === "cap" ? priced.comparison.cap : null, cur)} on the qualifying charge` : MECHANISM[o.mechanism.kind].toLowerCase()}. Change the cap below if needed, then{" "}
                    <button className="btn-link" onClick={() => update((r) => ({ ...r, negotiation: { ...r.negotiation!, wordingConfirmed: { ...r.negotiation!.wordingConfirmed, [i]: true } } }))}>
                      confirm the figures match the wording
                    </button>
                    .
                  </div>
                )}
                <div className="grid-2">
                  <p><strong>Buyer can still:</strong> {o.buyerCanStill}</p>
                  <p><strong>Seller gains:</strong> {o.sellerGains}</p>
                </div>
                <p><strong>Expect:</strong> {o.objectionOrConcession}</p>
                <p className="call-question">Ask on the call: {o.callQuestion}</p>

                {o.mechanism.kind === "cap_qualifying_charge" && (
                  <div className="assumption" style={{ maxWidth: 360 }}>
                    <span className="label">Proposed cap (hypothetical)</span>
                    <AmountField id={`cap-${i}`} label="Deduction allowed for earnout purposes, at most" value={capFor(review, i)} onChange={(v) => setScenario({ caps: { ...review.scenario.caps, [i]: v } })} currency={cur} />
                  </div>
                )}
                {priced && <PricedSummary priced={priced} currency={cur} />}
              </section>
            );
          })}

          <div className="row no-print">
            <span className="spacer" />
            <button className="btn btn-primary btn-lg" onClick={next}>
              Open the briefing
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function PricedSummary({ priced, currency }: { priced: NonNullable<ReturnType<typeof priceFor>>; currency: string }) {
  switch (priced.kind) {
    case "cap":
    case "exclude":
      return (
        <div className="notice notice-info" data-testid="priced">
          <p>{priced.finding}</p>
          <p className="small" style={{ marginTop: "0.25rem" }}>
            Change in seller payout if the charge qualifies: <strong className="num">{formatSignedMoney(priced.comparison.upliftIfQualifies, currency)}</strong>. Scenario under the stated assumptions, not a forecast or a guaranteed recovery.
          </p>
        </div>
      );
    case "no_formula_change":
      return <div className="notice notice-ok">{priced.benefit}</div>;
    case "blocked":
      return (
        <div className="blocker">
          No payout difference can be calculated: {priced.blockers.map((b) => b.message).join(" ")}
        </div>
      );
    case "invalid":
      return <div className="blocker">{priced.message}</div>;
  }
}

