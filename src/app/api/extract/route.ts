import { readPdf, PdfReadError } from "@/lib/pdf/extract";
import { getModelClient, ModelError } from "@/lib/llm/provider";
import { extractAgreement, ModelOutputError, NoEarnoutError, Stage } from "@/lib/review/pipeline";

const MAX_BYTES = 25 * 1024 * 1024;

export type ExtractEvent =
  | { type: "stage"; stage: Stage; detail?: string }
  | { type: "error"; code: string; message: string; retryable: boolean }
  | { type: "result"; data: unknown };

/**
 * Upload endpoint. Streams newline-delimited JSON progress events, then the result.
 * The uploaded file and its text are processed in memory only: never written to disk or logged.
 */
export async function POST(request: Request) {
  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get("file");
    file = value instanceof File ? value : null;
  } catch {
    file = null;
  }
  if (!file) return Response.json({ error: "Attach the agreement as a PDF file." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "The file is larger than 25 MB. Upload the agreement without large exhibits or images." }, { status: 413 });
  const upload = file;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: ExtractEvent) => controller.enqueue(new TextEncoder().encode(JSON.stringify(e) + "\n"));
      try {
        send({ type: "stage", stage: "reading" });
        const { pages, readability } = await readPdf(new Uint8Array(await upload.arrayBuffer()));
        if (!readability.readable) {
          send({ type: "error", code: "image_only", message: readability.message!, retryable: false });
          return;
        }
        send({ type: "stage", stage: "reading", detail: `${pages.length} pages read` });
        const out = await extractAgreement({
          pages,
          fileName: upload.name,
          model: getModelClient(),
          onStage: (stage, detail) => send({ type: "stage", stage, detail }),
        });
        send({ type: "result", data: { fileName: upload.name, pages, readability, ...out } });
      } catch (err) {
        if (err instanceof PdfReadError) send({ type: "error", code: err.code, message: err.message, retryable: false });
        else if (err instanceof NoEarnoutError) send({ type: "error", code: "no_earnout", message: err.message, retryable: false });
        else if (err instanceof ModelError) send({ type: "error", code: err.code, message: err.message, retryable: err.code !== "not_configured" });
        else if (err instanceof ModelOutputError) send({ type: "error", code: "model_output", message: err.message, retryable: true });
        else {
          // Log only the error type, never document content.
          console.error("extract failed:", err instanceof Error ? err.name : typeof err);
          send({ type: "error", code: "internal", message: "Something went wrong while reading the agreement. Try again.", retryable: true });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
