"use client";

import type { ReactNode } from "react";
import { tryParseAmount, formatMoney } from "@/lib/engine/money";
import type { VerifiedEvidence } from "@/lib/review/verify";

export interface SourceTarget {
  page: number;
  start?: number;
  end?: number;
  quote?: string;
  label?: string;
}

export type OpenSource = (t: SourceTarget) => void;

export function Cite({ ev, onOpen, label, active }: { ev: VerifiedEvidence; onOpen: OpenSource; label?: string; active?: boolean }) {
  if (!ev.verified) {
    return (
      <span className="cite unverified" title="This quotation was not found in the PDF text, so it is not shown as evidence.">
        Unverified quote
      </span>
    );
  }
  return (
    <button
      type="button"
      className="cite"
      aria-pressed={active}
      title={ev.pageCorrected ? `Cited as p. ${ev.citedPage}; found on p. ${ev.page}` : "Show this passage in the agreement"}
      onClick={() => onOpen({ page: ev.page, start: ev.start, end: ev.end, quote: ev.quote, label })}
    >
      p. {ev.page}
      {ev.pageCorrected ? "*" : ""}
    </button>
  );
}

export function Cites({ list, onOpen, label }: { list: VerifiedEvidence[]; onOpen: OpenSource; label?: string }) {
  if (!list.length) return <span className="muted small">No source</span>;
  return (
    <span className="row" style={{ gap: "0.3rem" }}>
      {list.map((e, i) => (
        <Cite key={i} ev={e} onOpen={onOpen} label={label} />
      ))}
    </span>
  );
}

/** Verified quotation rendered as agreement wording. Unverified quotations are not displayed as evidence. */
export function Quote({ ev, onOpen, label, bare }: { ev: VerifiedEvidence; onOpen: OpenSource; label?: string; bare?: boolean }) {
  if (!ev.verified) {
    return <p className="small" style={{ color: "var(--bad)" }}>A cited passage could not be found in the PDF text and is not shown.</p>;
  }
  return (
    <blockquote className={`quote${bare ? " bare" : ""}`} style={{ margin: 0 }}>
      “{ev.quote}” <Cite ev={ev} onOpen={onOpen} label={label} />
    </blockquote>
  );
}

export function Badge({ tone = "neutral", children, title }: { tone?: "neutral" | "ok" | "warn" | "bad" | "override" | "info"; children: ReactNode; title?: string }) {
  return (
    <span className={`badge${tone === "neutral" ? "" : ` badge-${tone}`}`} title={title}>
      {children}
    </span>
  );
}

export function AmountField({
  id,
  label,
  value,
  onChange,
  hint,
  currency = "USD",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  currency?: string;
}) {
  const parsed = value.trim() ? tryParseAmount(value) : null;
  const error = value.trim() && !parsed ? "Enter an amount, e.g. 80,000 or 80k" : parsed && parsed.lessThan(0) ? "Cannot be negative" : null;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
      <span className="print-value num">{parsed ? formatMoney(parsed, currency) : value}</span>
      {error ? <span className="error">{error}</span> : hint ? <span className="hint">{hint}{parsed ? ` · ${formatMoney(parsed, currency)}` : ""}</span> : parsed ? <span className="hint">{formatMoney(parsed, currency)}</span> : null}
    </div>
  );
}
