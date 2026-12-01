import { createHash } from "node:crypto";
import type { z } from "zod";
import type { ModelClient, ModelTask } from "@/lib/llm/provider";
import { ModelError, NOT_CONFIGURED_MESSAGE, parseModelJson } from "@/lib/llm/provider";
import { EXTRACTION_SYSTEM, NEGOTIATION_SYSTEM, extractionUser, negotiationUser } from "@/lib/llm/prompts";
import { documentBlock, EARNOUT_RE, locate, LocateResult } from "./locate";
import { ExtractionSchema, NegotiationSchema } from "./schema";
import { verifyExtraction, verifyNegotiation, VerifiedExtraction, VerifiedNegotiation } from "./verify";

export type Stage = "reading" | "locating" | "extracting" | "verifying" | "done";

export function documentHash(pages: string[]): string {
  return createHash("sha256").update(pages.join("\f")).digest("hex");
}

export type ModelLike = Pick<ModelClient, "complete" | "mode" | "provider" | "model">;

export class NoEarnoutError extends Error {
  constructor() {
    super("No earnout or contingent consideration wording was found in this document. Check that you uploaded the full acquisition agreement, including the purchase price section.");
    this.name = "NoEarnoutError";
  }
}

export class ModelOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelOutputError";
  }
}

/** Calls the model, validates against the schema and retries once with the validation error. */
async function completeValidated<S extends z.ZodTypeAny>(model: ModelLike, task: ModelTask, system: string, user: string, hash: string, schema: S): Promise<z.infer<S>> {
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = attempt === 0 ? user : `${user}\n\nYour previous reply was rejected: ${lastError}. Reply again with one valid JSON object in the required shape.`;
    const text = await model.complete({ task, system, user: prompt, documentHash: hash });
    try {
      const parsed = schema.safeParse(parseModelJson(text));
      if (parsed.success) return parsed.data;
      lastError = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (err) {
      lastError = err instanceof Error ? err.message : "invalid JSON";
    }
  }
  throw new ModelOutputError("The model's answer did not match the expected structure, even after a retry. Try again.");
}

export interface ExtractionOutput {
  extraction: VerifiedExtraction;
  locate: LocateResult;
  model: { provider: string; model: string; mode: "live" | "fixture" };
  documentHash: string;
}

export async function extractAgreement(opts: {
  pages: string[];
  fileName: string;
  model: ModelLike | null;
  onStage?: (stage: Stage, detail?: string) => void;
}): Promise<ExtractionOutput> {
  const { pages, fileName, model, onStage } = opts;
  onStage?.("locating");
  const loc = locate(pages);
  // Deterministic gate: unrelated documents never reach the model and can never produce results.
  if (!loc.earnoutPages.length || !pages.some((t) => EARNOUT_RE.test(t))) throw new NoEarnoutError();
  onStage?.("locating", `Earnout wording found on page${loc.earnoutPages.length > 1 ? "s" : ""} ${loc.earnoutPages.join(", ")}`);
  if (!model) throw new ModelError(NOT_CONFIGURED_MESSAGE, "not_configured");
  const hash = documentHash(pages);
  onStage?.("extracting");
  const user = extractionUser(documentBlock(pages, loc.contextPages, fileName), {
    earnoutPages: loc.earnoutPages,
    definitionPages: loc.definitionPages,
    absentAttachments: loc.attachments.filter((a) => !a.present).map((a) => `${a.name} (referenced on p. ${a.referencedOn.join(", ")})`),
    omissionNotices: loc.omissionNotices,
    redactionPages: loc.redactions,
    truncated: loc.truncated,
  });
  const raw = await completeValidated(model!, "extract", EXTRACTION_SYSTEM, user, hash, ExtractionSchema);
  onStage?.("verifying");
  const extraction = verifyExtraction(raw, pages);
  onStage?.("done");
  return { extraction, locate: loc, model: { provider: model!.provider, model: model!.model, mode: model!.mode }, documentHash: hash };
}

export interface NegotiationInput {
  pages: string[];
  fileName: string;
  buyerNeed: string;
  rejectedOption: string;
  chargeAmount: string;
  verifiedTerms: string;
  /** Pages cited by verified evidence; always included. */
  citedPages: number[];
}

const STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "onto", "its", "our", "their", "of", "to", "a", "an", "be", "able", "after", "closing", "business", "buyer", "wants", "needs", "allocate", "cost", "move"]);

/** Pages cited in the verified terms plus pages that mention words from the buyer's stated need. */
export function negotiationPages(pages: string[], citedPages: number[], need: string): number[] {
  const words = [...new Set(need.toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !STOP.has(w));
  const scored = pages
    .map((t, i) => ({ p: i + 1, score: words.reduce((n, w) => n + (t.toLowerCase().includes(w.slice(0, Math.max(5, w.length - 2))) ? 1 : 0), 0) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((s) => s.p);
  return [...new Set([...citedPages, ...scored])].filter((p) => p >= 1 && p <= pages.length).sort((a, b) => a - b);
}

export async function suggestOptions(input: NegotiationInput, model: ModelLike): Promise<VerifiedNegotiation> {
  const hash = documentHash(input.pages);
  const pageNums = negotiationPages(input.pages, input.citedPages, input.buyerNeed);
  const user = negotiationUser(documentBlock(input.pages, pageNums, input.fileName), input);
  const raw = await completeValidated(model, "negotiate", NEGOTIATION_SYSTEM, user, hash, NegotiationSchema);
  return verifyNegotiation(raw, input.pages);
}
