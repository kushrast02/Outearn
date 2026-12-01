import { z } from "zod";
import { getModelClient, ModelError, NOT_CONFIGURED_MESSAGE } from "@/lib/llm/provider";
import { ModelOutputError, suggestOptions } from "@/lib/review/pipeline";

const Body = z.object({
  fileName: z.string().max(300),
  pages: z.array(z.string()).min(1).max(2000),
  buyerNeed: z.string().trim().min(3).max(2000),
  rejectedOption: z.string().max(2000).default(""),
  chargeAmount: z.string().max(100).default(""),
  verifiedTerms: z.string().max(20000).default(""),
  citedPages: z.array(z.number().int().min(1)).max(500).default([]),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Describe what the buyer needs to be able to do after closing." }, { status: 400 });
  const model = getModelClient();
  if (!model) return Response.json({ error: NOT_CONFIGURED_MESSAGE, code: "not_configured" }, { status: 503 });
  try {
    const negotiation = await suggestOptions(parsed.data, model);
    return Response.json({ negotiation, model: { provider: model.provider, model: model.model, mode: model.mode } });
  } catch (err) {
    if (err instanceof ModelError || err instanceof ModelOutputError) {
      return Response.json({ error: err.message, code: err instanceof ModelError ? err.code : "model_output" }, { status: 502 });
    }
    console.error("negotiate failed:", err instanceof Error ? err.name : typeof err);
    return Response.json({ error: "Something went wrong while preparing options. Try again." }, { status: 500 });
  }
}
