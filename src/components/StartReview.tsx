"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadPublicExample, PUBLIC_EXAMPLE, reviewFromUpload, type UploadResult } from "@/lib/review/create";
import { saveReview, setUploadedPdf } from "@/lib/review/store";

type StageKey = "upload" | "reading" | "locating" | "extracting" | "verifying";
const STAGES: { key: StageKey; label: string }[] = [
  { key: "upload", label: "Uploading the PDF" },
  { key: "reading", label: "Reading every page of text" },
  { key: "locating", label: "Locating earnout clauses, definitions and schedules" },
  { key: "extracting", label: "Extracting the payout terms with evidence" },
  { key: "verifying", label: "Checking each quotation against the PDF" },
];

interface Failure {
  message: string;
  retryable: boolean;
}

type ModelStatus = { configured: boolean; provider?: string; model?: string; mode?: string } | null;

export default function StartReview() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<StageKey | null>(null);
  const [details, setDetails] = useState<Partial<Record<StageKey, string>>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [loadingExample, setLoadingExample] = useState(false);
  const [drag, setDrag] = useState(false);
  const [model, setModel] = useState<ModelStatus>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((j) => setModel(j.model))
      .catch(() => setModel(null));
  }, []);

  async function upload(f: File) {
    setFile(f);
    setFailure(null);
    setDetails({});
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setFailure({ message: "Choose a PDF file. Outearn reads searchable PDFs.", retryable: false });
      return;
    }
    setStage("upload");
    try {
      const body = new FormData();
      body.append("file", f);
      const res = await fetch("/api/extract", { method: "POST", body });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw Object.assign(new Error(j.error ?? `Upload failed (HTTP ${res.status}).`), { retryable: res.status >= 500 });
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let result: UploadResult | null = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "stage" && ev.stage !== "done") {
            setStage(ev.stage);
            if (ev.detail) setDetails((d) => ({ ...d, [ev.stage]: ev.detail }));
          } else if (ev.type === "error") {
            throw Object.assign(new Error(ev.message), { retryable: ev.retryable });
          } else if (ev.type === "result") {
            result = ev.data;
          }
        }
      }
      if (!result) throw Object.assign(new Error("The connection closed before the review finished. Try again."), { retryable: true });
      setUploadedPdf(f);
      saveReview(reviewFromUpload(result));
      router.push("/review");
    } catch (err) {
      const e = err as Error & { retryable?: boolean };
      setFailure({ message: e.message || "Upload failed.", retryable: e.retryable ?? true });
      setStage(null);
    }
  }

  async function tryExample() {
    setLoadingExample(true);
    setFailure(null);
    try {
      setUploadedPdf(null);
      saveReview(await loadPublicExample());
      router.push("/review");
    } catch (err) {
      setFailure({ message: (err as Error).message, retryable: true });
      setLoadingExample(false);
    }
  }

  const busy = stage !== null;
  const stageIndex = stage ? STAGES.findIndex((s) => s.key === stage) : -1;

  return (
    <main className="start">
      <p className="eyebrow">Outearn</p>
      <h1>Review an earnout agreement</h1>
      <p className="lead">
        Upload the whole acquisition agreement and get its payout rules traced to the PDF, a priced test of the buyer&apos;s operating plan, and a one-page
        briefing for the negotiation.
      </p>

      <div className="start-actions">
        <div
          className={`card action-card primary dropzone${drag ? " drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f && !busy) upload(f);
          }}
        >
          <strong>Upload agreement PDF</strong>
          <p className="muted small">Searchable PDF of the full agreement. You do not need to find the earnout clause.</p>
          <div className="row" style={{ marginTop: "0.9rem" }}>
            <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}>
              Upload agreement PDF
            </button>
            <span className="muted small">or drop it here</span>
          </div>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="visually-hidden"
            aria-label="Agreement PDF"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
          {model && !model.configured && (
            <p className="small" style={{ marginTop: "0.7rem", color: "var(--warn)" }}>
              No AI model is configured on this server, so uploads cannot be read yet. See ADDING-API-KEY.txt.
            </p>
          )}
          {model?.mode === "fixture" && (
            <p className="small" style={{ marginTop: "0.7rem", color: "var(--warn)" }}>
              Test mode: uploads use recorded model responses, not a live model.
            </p>
          )}
        </div>

        <div className="card action-card">
          <strong>Try a public agreement</strong>
          <p className="muted small">
            {PUBLIC_EXAMPLE.title}, filed with the SEC. Uses preverified extraction data, so it works without an API key.
          </p>
          <div className="row" style={{ marginTop: "0.9rem" }}>
            <button className="btn" onClick={tryExample} disabled={busy || loadingExample}>
              {loadingExample ? "Opening…" : "Try a public agreement"}
            </button>
          </div>
        </div>
      </div>

      {busy && (
        <div className="card" style={{ marginTop: "1.5rem" }} aria-live="polite">
          <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Reviewing {file?.name}</p>
          <ol className="progress">
            {STAGES.map((s, i) => (
              <li key={s.key} className={i < stageIndex ? "done" : i === stageIndex ? "active" : ""}>
                <span className="dot">{i < stageIndex ? "✓" : i === stageIndex ? "…" : "·"}</span>
                <span>
                  {s.label}
                  {details[s.key] && <span className="muted small"> — {details[s.key]}</span>}
                </span>
              </li>
            ))}
          </ol>
          <p className="muted small" style={{ marginTop: "0.5rem" }}>
            Reading a long agreement can take a minute or two.
          </p>
        </div>
      )}

      {failure && (
        <div className="notice notice-bad" role="alert" style={{ marginTop: "1.5rem" }}>
          <p>{failure.message}</p>
          <div className="row" style={{ marginTop: "0.6rem" }}>
            {failure.retryable && file && (
              <button className="btn" onClick={() => upload(file)}>
                Retry
              </button>
            )}
            <button className="btn" onClick={() => input.current?.click()}>
              Choose another file
            </button>
          </div>
        </div>
      )}

      <p className="muted small" style={{ marginTop: "2.5rem" }}>
        Version 1 calculates single-period, capped EBITDA earnouts that pay on a straight line between a threshold and a target. Other structures are
        recognised and explained, without a payout. The uploaded file is processed in memory and kept only in this browser tab.
      </p>
    </main>
  );
}
