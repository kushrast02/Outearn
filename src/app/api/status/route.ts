import { connection } from "next/server";
import { getModelClient } from "@/lib/llm/provider";

export async function GET() {
  await connection();
  const model = getModelClient();
  return Response.json({
    model: model ? { configured: true, provider: model.provider, model: model.model, mode: model.mode } : { configured: false },
  });
}
