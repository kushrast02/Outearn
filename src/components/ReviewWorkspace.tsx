"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { assess } from "@/lib/review/assess";
import { pdfUrlFor, useReview } from "@/lib/review/store";
import type { Step } from "@/lib/review/types";
import type { SourceTarget } from "./bits";
import SourcePanel from "./SourcePanel";
import TermsStep from "./TermsStep";
import NegotiateStep from "./NegotiateStep";
import Briefing from "./Briefing";

const STEPS: { key: Step; label: string }[] = [
  { key: "terms", label: "1. Verify terms" },
  { key: "negotiate", label: "2. Buyer need & options" },
  { key: "briefing", label: "3. Briefing" },
];

export default function ReviewWorkspace() {
  const [review, update, hydrated] = useReview();
  const [source, setSource] = useState<SourceTarget | null>(null);
  const assessment = useMemo(() => (review ? assess(review.extraction, review.inputs) : null), [review]);

  if (!hydrated) return null;
  if (!review || !assessment) {
    return (
      <main className="start">
        <h1>No review open</h1>
        <p className="lead">Reviews are kept in this browser tab only. Start a new one.</p>
        <p style={{ marginTop: "1.5rem" }}>
          <Link className="btn btn-primary" href="/">
            Review an earnout agreement
          </Link>
        </p>
      </main>
    );
  }

  const go = (step: Step) => {
    update((r) => ({ ...r, step }));
    window.scrollTo({ top: 0 });
  };
  const canBrief = !!review.negotiation;

  return (
    <>
      <header className="topbar no-print">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            Out<span>earn</span>
          </Link>
          <nav className="steps" aria-label="Review steps">
            {STEPS.map((s) => (
              <button key={s.key} aria-current={review.step === s.key ? "step" : undefined} disabled={s.key === "briefing" && !canBrief} onClick={() => go(s.key)}>
                {s.label}
              </button>
            ))}
          </nav>
          <span className="spacer" />
          <span className="muted small" title={review.source.fileName} style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {review.source.fileName}
          </span>
        </div>
      </header>
      <main className="page">
        <div className={`workspace${source ? " with-source" : ""}`}>
          <div>
            {review.step === "terms" && <TermsStep review={review} assessment={assessment} update={update} openSource={setSource} next={() => go("negotiate")} />}
            {review.step === "negotiate" && <NegotiateStep review={review} assessment={assessment} update={update} openSource={setSource} next={() => go("briefing")} back={() => go("terms")} />}
            {review.step === "briefing" && <Briefing review={review} assessment={assessment} update={update} openSource={setSource} back={() => go("negotiate")} />}
          </div>
          {source && <SourcePanel pages={review.pages} target={source} pdfUrl={pdfUrlFor(review)} onNavigate={setSource} onClose={() => setSource(null)} />}
        </div>
      </main>
    </>
  );
}
