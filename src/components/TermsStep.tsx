"use client";

import { Fragment, useState } from "react";
import { formatMoney, tryParseAmount } from "@/lib/engine/money";
import { effectiveTerm, type Assessment } from "@/lib/review/assess";
import { FORMULA_KINDS, FORMULA_LABELS, NUMERIC_TERMS, TERM_KEYS, TERM_LABELS, type FormulaKind, type TermKey } from "@/lib/review/schema";
import type { Review } from "@/lib/review/types";
import type { TermStatus } from "@/lib/review/verify";
import { Badge, Cites, type OpenSource } from "./bits";

interface Props {
  review: Review;
  assessment: Assessment;
  update: (fn: (r: Review) => Review) => void;
  openSource: OpenSource;
  next: () => void;
}

export function displayValue(key: TermKey, value: string | null, currency: string): string {
  if (value === null || value === "") return "—";
  if (key === "formula") return FORMULA_LABELS[value as FormulaKind] ?? value;
  if (NUMERIC_TERMS.includes(key)) {
    const d = tryParseAmount(value);
    return d ? formatMoney(d, currency) : value;
  }
  return value;
}

const STATUS: Record<TermStatus, { tone: "ok" | "warn" | "bad" | "info"; label: string }> = {
  verified: { tone: "ok", label: "Verified quote" },
  ambiguous: { tone: "warn", label: "Two readings" },
  unverified: { tone: "bad", label: "Not traced to PDF" },
  missing: { tone: "bad", label: "Not in document" },
  redacted: { tone: "bad", label: "Redacted" },
};

const TREATMENT: Record<string, { tone: "ok" | "warn" | "bad" | "info"; label: string }> = {
  excluded: { tone: "ok", label: "Excluded" },
  included: { tone: "bad", label: "Reduces EBITDA" },
  included_with_conditions: { tone: "warn", label: "Reduces EBITDA if conditions met" },
  unclear: { tone: "warn", label: "Unclear" },
};

export function ProvenanceBadges({ review, assessment }: { review: Review; assessment: Assessment }) {
  const s = review.source;
  return (
    <span className="row" style={{ gap: "0.35rem" }}>
      {s.provenance === "preverified" && <Badge tone="info" title="Extraction prepared and checked in advance; quotations re-verified against the PDF text on load">Preverified example data</Badge>}
      {s.provenance === "live_model" && <Badge tone="info" title={s.modelName}>Extracted by AI model</Badge>}
      {s.provenance === "fixture_model" && <Badge tone="warn" title="Recorded model responses used for testing">Test mode: recorded model output</Badge>}
      {s.generatedFromHtml && <Badge title="The PDF was generated from the official HTML filing; wording unchanged">PDF generated from SEC HTML</Badge>}
      {assessment.hasOverrides && <Badge tone="override">Includes adviser overrides</Badge>}
    </span>
  );
}

export default function TermsStep({ review, assessment, update, openSource, next }: Props) {
  const x = review.extraction;
  const [editing, setEditing] = useState<TermKey | null>(null);
  const [draft, setDraft] = useState({ value: "", note: "" });
  const cur = assessment.currency;

  const startEdit = (k: TermKey) => {
    const t = effectiveTerm(x, review.inputs, k);
    setDraft({ value: review.inputs.overrides[k]?.value ?? t.value ?? (k === "formula" ? "linear_zero_at_threshold" : ""), note: review.inputs.overrides[k]?.note ?? "" });
    setEditing(k);
  };
  const saveEdit = (k: TermKey) => {
    update((r) => ({ ...r, inputs: { ...r.inputs, overrides: { ...r.inputs.overrides, [k]: { value: draft.value, note: draft.note } } } }));
    setEditing(null);
  };
  const revert = (k: TermKey) => {
    update((r) => {
      const overrides = { ...r.inputs.overrides };
      delete overrides[k];
      return { ...r, inputs: { ...r.inputs, overrides } };
    });
  };
  const chooseAlt = (k: TermKey, idx: number) => update((r) => ({ ...r, inputs: { ...r.inputs, alternativeChoice: { ...r.inputs.alternativeChoice, [k]: idx } } }));

  const generalQuestions = x.questions.filter((q) => q.about === "general");
  const costQuestions = x.questions.filter((q) => q.about === "costs");

  return (
    <div className="stack-lg">
      <section className="card stack">
        <div className="row">
          <p className="eyebrow">Verify the terms</p>
          <span className="spacer" />
          <ProvenanceBadges review={review} assessment={assessment} />
        </div>
        <h1>{x.document.title || review.source.fileName}</h1>
        <p className="muted">
          {[x.document.parties, x.document.date].filter(Boolean).join(" · ")}
          {review.source.originalUrl && (
            <>
              {" · "}
              <a href={review.source.originalUrl} target="_blank" rel="noreferrer">
                Original SEC filing
              </a>
            </>
          )}
        </p>
        <div className={`notice ${assessment.ready ? "notice-info" : "notice-bad"}`} data-testid="scope-line">
          <p>
            <strong>Scope of calculation: </strong>
            {assessment.ready ? assessment.scopeLabel : "No payout will be calculated for this agreement yet."}
            {x.structure.analysedPeriod && assessment.ready && <span className="muted"> · {x.structure.analysedPeriod}</span>}
          </p>
          {x.structure.explanation && <p className="small" style={{ marginTop: "0.3rem" }}>{x.structure.explanation}</p>}
          {x.structure.unsupportedParts.length > 0 && (
            <p className="small" style={{ marginTop: "0.3rem" }}>
              <strong>Not analysed:</strong> {x.structure.unsupportedParts.join("; ")}.
            </p>
          )}
          {assessment.conditions.length > 0 && (
            <p className="small" style={{ marginTop: "0.3rem" }}>
              <strong>Assumes:</strong> {assessment.conditions.join("; ")}.
            </p>
          )}
        </div>
        <p className="small muted" data-testid="verification-stats">
          {x.stats.verified} of {x.stats.quotes} quotations found word-for-word in the PDF text
          {x.stats.corrected ? ` (${x.stats.corrected} page reference${x.stats.corrected > 1 ? "s" : ""} corrected, marked *)` : ""}
          {x.stats.unverified ? `. ${x.stats.unverified} could not be found and are not shown as evidence.` : "."} Click a page reference to see the passage.
        </p>
        {review.readabilityMessage && <div className="notice notice-warn">{review.readabilityMessage}</div>}
        {x.suspectedInstructions.length > 0 && (
          <div className="notice notice-warn">
            <strong>The document contains text that looks like instructions to an AI.</strong> It was treated as contract text and ignored:{" "}
            {x.suspectedInstructions.join("; ")}
          </div>
        )}
        {assessment.blockers.filter((b) => b.key === "structure" && b.message !== x.structure.explanation).map((b, i) => (
          <div key={i} className="blocker">{b.message}</div>
        ))}
      </section>

      <section className="card">
        <h2 style={{ marginBottom: "0.6rem" }}>Payout terms</h2>
        <table className="terms">
          <thead>
            <tr>
              <th>Term</th>
              <th>Extracted value</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {TERM_KEYS.map((k) => {
              const t = x.terms[k];
              const eff = effectiveTerm(x, review.inputs, k);
              const blockers = assessment.blockers.filter((b) => b.key === k);
              const questions = x.questions.filter((q) => q.about === k);
              const missing = x.missingItems.filter((m) => m.affectedTerms.includes(k));
              const st = STATUS[t.status];
              const hasSub = blockers.length || questions.length || missing.length || t.alternatives.length || t.issues.length || t.note || editing === k;
              return (
                <Fragment key={k}>
                  <tr className={blockers.length ? "blocked" : t.status === "verified" ? "" : "flagged"} data-term={k}>
                    <td className="term-name">{TERM_LABELS[k]}</td>
                    <td className="term-value">
                      <div className="value num" data-testid={`value-${k}`}>
                        {displayValue(k, eff.value, cur)}
                      </div>
                      <div className="row" style={{ gap: "0.35rem", marginTop: "0.25rem" }}>
                        {eff.source === "override" ? <Badge tone="override">Adviser override</Badge> : <Badge tone={st.tone}>{st.label}</Badge>}
                        {eff.source === "alternative" && <Badge tone="warn">Alternative reading</Badge>}
                        {eff.source === "override" && t.value && (
                          <span className="muted small">extracted: {displayValue(k, t.value, cur)}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: "0.4rem" }}>
                        <Cites list={t.evidence} onOpen={openSource} label={TERM_LABELS[k]} />
                        <span className="spacer" />
                        <button className="btn-link small no-print" onClick={() => startEdit(k)}>
                          Edit
                        </button>
                        {eff.source === "override" && (
                          <button className="btn-link small no-print" onClick={() => revert(k)}>
                            Revert
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {hasSub ? (
                    <tr className="sub">
                      <td />
                      <td colSpan={2} className="stack" style={{ paddingBottom: "0.7rem" }}>
                        {t.note && <p className="small muted">{t.note}</p>}
                        {t.issues.map((iss, i) => (
                          <p key={i} className="small" style={{ color: "var(--warn)" }}>{iss}</p>
                        ))}
                        {editing === k && (
                          <div className="edit-row">
                            {k === "formula" ? (
                              <select aria-label="Formula" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })}>
                                {FORMULA_KINDS.map((f) => (
                                  <option key={f} value={f}>{FORMULA_LABELS[f]}</option>
                                ))}
                              </select>
                            ) : (
                              <input aria-label={`${TERM_LABELS[k]} value`} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} />
                            )}
                            <input aria-label="Reason for override" placeholder="Reason (e.g. confirmed with counsel)" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} style={{ flex: 1, minWidth: 200 }} />
                            <button className="btn btn-primary" onClick={() => saveEdit(k)} disabled={!draft.value.trim()}>
                              Save override
                            </button>
                            <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
                          </div>
                        )}
                        {review.inputs.overrides[k]?.note && <p className="small" style={{ color: "var(--override)" }}>Override reason: {review.inputs.overrides[k]!.note}</p>}
                        {t.alternatives.length > 0 && (
                          <div className="question">
                            <p style={{ fontWeight: 600 }}>Which reading should the calculation use?</p>
                            <label className="row small" style={{ gap: "0.4rem", marginTop: "0.3rem" }}>
                              <input type="radio" name={`alt-${k}`} checked={(review.inputs.alternativeChoice[k] ?? -1) < 0} onChange={() => chooseAlt(k, -1)} />
                              {displayValue(k, t.value, cur)} (primary reading) <Cites list={t.evidence} onOpen={openSource} label={TERM_LABELS[k]} />
                            </label>
                            {t.alternatives.map((a, i) => (
                              <label key={i} className="row small" style={{ gap: "0.4rem", marginTop: "0.2rem" }}>
                                <input type="radio" name={`alt-${k}`} checked={review.inputs.alternativeChoice[k] === i} onChange={() => chooseAlt(k, i)} />
                                {displayValue(k, a.value, cur)} — {a.condition} <Cites list={a.evidence} onOpen={openSource} label={TERM_LABELS[k]} />
                              </label>
                            ))}
                          </div>
                        )}
                        {questions.map((q, i) => (
                          <div key={i} className="question">
                            <p>{q.question}</p>
                            {q.interpretations.length > 0 && (
                              <ul className="small" style={{ margin: "0.3rem 0 0", paddingLeft: "1.1rem" }}>
                                {q.interpretations.map((it, j) => (
                                  <li key={j}><strong>{it.label}:</strong> {it.consequence}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                        {missing.map((m, i) => (
                          <div key={i} className="blocker">
                            <strong>{m.name} is not in the document.</strong> {m.prevents} <Cites list={m.evidence} onOpen={openSource} label={m.name} />
                          </div>
                        ))}
                        {blockers.map((b, i) => (
                          <div key={i} className="blocker">{b.message}</div>
                        ))}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {assessment.workedExamples.map((w, i) => (
          <div key={i} className={`notice ${w.matches ? "notice-ok" : "notice-warn"}`} style={{ marginTop: "1rem" }}>
            {w.computedPayout === null
              ? `The agreement's worked example (${w.metricValue} → ${w.statedPayout}, p. ${w.page}) can be checked once the terms are complete.`
              : w.matches
                ? `Calculator reproduces the agreement's worked example: ${w.metricValue} EBITDA pays ${w.computedPayout} (p. ${w.page}).`
                : `The agreement's worked example says ${w.metricValue} pays ${w.statedPayout} (p. ${w.page}), but these terms give ${w.computedPayout}. Check the extracted terms.`}
          </div>
        ))}
      </section>

      <section className="card stack">
        <h2>How costs are treated</h2>
        {x.costTreatments.length === 0 && <p className="muted">No cost treatment provisions were identified.</p>}
        {x.costTreatments.map((c, i) => (
          <div key={i} className="stack" style={{ borderTop: i ? "1px solid var(--line)" : 0, paddingTop: i ? "0.75rem" : 0 }}>
            <div className="row">
              <strong>{c.category}</strong>
              <Badge tone={TREATMENT[c.treatment].tone}>{TREATMENT[c.treatment].label}</Badge>
              <span className="spacer" />
              <Cites list={c.evidence} onOpen={openSource} label={c.category} />
            </div>
            {c.conditions && <p className="small">{c.conditions}</p>}
          </div>
        ))}
        {costQuestions.map((q, i) => (
          <div key={i} className="question">
            <p><strong>Unresolved:</strong> {q.question}</p>
            {q.interpretations.length > 0 && (
              <ul className="small" style={{ margin: "0.3rem 0 0", paddingLeft: "1.1rem" }}>
                {q.interpretations.map((it, j) => (
                  <li key={j}><strong>{it.label}:</strong> {it.consequence}</li>
                ))}
              </ul>
            )}
            <p className="small muted" style={{ marginTop: "0.3rem" }}>The scenario compares both treatments, so you do not need to resolve this to proceed.</p>
          </div>
        ))}
      </section>

      {(x.dependencies.length > 0 || x.missingItems.length > 0 || generalQuestions.length > 0) && (
        <section className="card stack">
          <h2>Other provisions that can change the amount</h2>
          {x.dependencies.map((d, i) => (
            <div key={i} className="row" style={{ alignItems: "flex-start" }}>
              <Badge>{d.kind.replace("_", " ")}</Badge>
              <p style={{ flex: 1 }} className="small">
                {d.description} {d.effect && <span className="muted">{d.effect}</span>}
              </p>
              <Cites list={d.evidence} onOpen={openSource} label="this provision" />
            </div>
          ))}
          {x.missingItems.filter((m) => !m.affectedTerms.length).map((m, i) => (
            <div key={i} className="question">
              <strong>{m.name} is not in the document.</strong> {m.prevents} <Cites list={m.evidence} onOpen={openSource} label={m.name} />
            </div>
          ))}
          {generalQuestions.map((q, i) => (
            <div key={i} className="question">{q.question}</div>
          ))}
        </section>
      )}

      <div className="row no-print">
        <span className="spacer" />
        {!assessment.ready && <span className="small muted">Payout figures stay unavailable until the blocked terms are resolved.</span>}
        <button className="btn btn-primary btn-lg" onClick={next}>
          Continue to the buyer&apos;s plan
        </button>
      </div>
    </div>
  );
}
