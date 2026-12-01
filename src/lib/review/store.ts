"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Review } from "./types";

/**
 * The active review lives in this browser tab only (sessionStorage). Nothing is sent to a
 * server for storage. The uploaded PDF itself is held as an in-memory object URL so the
 * adviser can open it at a page; it is discarded when the tab closes.
 */
const KEY = "outearn.review.v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Review | null } = { raw: null, value: null };
let uploadedPdfUrl: string | null = null;

function read(): Review | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(KEY);
  if (raw !== cache.raw) {
    let value: Review | null = null;
    try {
      value = raw ? (JSON.parse(raw) as Review) : null;
      if (value && value.version !== 1) value = null;
    } catch {
      value = null;
    }
    cache = { raw, value };
  }
  return cache.value;
}

function emit() {
  listeners.forEach((l) => l());
}

export function saveReview(review: Review | null) {
  if (review) window.sessionStorage.setItem(KEY, JSON.stringify(review));
  else window.sessionStorage.removeItem(KEY);
  emit();
}

export function setUploadedPdf(file: File | null) {
  if (uploadedPdfUrl) URL.revokeObjectURL(uploadedPdfUrl);
  uploadedPdfUrl = file ? URL.createObjectURL(file) : null;
}

export function pdfUrlFor(review: Review): string | null {
  return review.source.pdfUrl ?? (review.source.kind === "upload" ? uploadedPdfUrl : null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Returns [review, update, hydrated]. `hydrated` is false during server render. */
export function useReview(): [Review | null, (fn: (r: Review) => Review) => void, boolean] {
  const review = useSyncExternalStore(subscribe, read, () => null);
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const update = useCallback((fn: (r: Review) => Review) => {
    const current = read();
    if (current) saveReview(fn(current));
  }, []);
  return [review, update, hydrated];
}
