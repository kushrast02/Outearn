"use client";

import { useEffect, useRef } from "react";
import type { SourceTarget } from "./bits";

export default function SourcePanel({
  pages,
  target,
  pdfUrl,
  onNavigate,
  onClose,
}: {
  pages: string[];
  target: SourceTarget;
  pdfUrl: string | null;
  onNavigate: (t: SourceTarget) => void;
  onClose: () => void;
}) {
  const markRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const text = pages[target.page - 1] ?? "";
  const hasMark = target.start !== undefined && target.end !== undefined && target.end > target.start;

  useEffect(() => {
    if (markRef.current) markRef.current.scrollIntoView({ block: "center" });
    else bodyRef.current?.scrollTo({ top: 0 });
  }, [target]);

  return (
    <aside className="card source" aria-label="Agreement source">
      <div className="source-head">
        <strong>Agreement · page {target.page}</strong>
        <span className="muted small">of {pages.length}</span>
        <span className="spacer" />
        <button className="btn" disabled={target.page <= 1} onClick={() => onNavigate({ page: target.page - 1 })} aria-label="Previous page">
          ‹
        </button>
        <button className="btn" disabled={target.page >= pages.length} onClick={() => onNavigate({ page: target.page + 1 })} aria-label="Next page">
          ›
        </button>
        <button className="btn" onClick={onClose} aria-label="Close source">
          Close
        </button>
      </div>
      {(target.label || pdfUrl) && (
        <div className="source-quote small">
          {target.label && (
            <p>
              Source for <strong>{target.label}</strong>
              {hasMark ? " — highlighted below." : "."}
            </p>
          )}
          {pdfUrl && (
            <a href={`${pdfUrl}#page=${target.page}`} target="_blank" rel="noreferrer">
              Open the PDF at page {target.page}
            </a>
          )}
          <p className="muted" style={{ marginTop: "0.2rem" }}>
            Text extracted from the PDF. Page numbers are PDF page numbers.
          </p>
        </div>
      )}
      <div className="source-body" ref={bodyRef} data-testid="source-text">
        {hasMark ? (
          <>
            {text.slice(0, target.start)}
            <mark ref={markRef}>{text.slice(target.start, target.end)}</mark>
            {text.slice(target.end)}
          </>
        ) : (
          text || <span className="muted">This page has no extractable text.</span>
        )}
      </div>
    </aside>
  );
}
