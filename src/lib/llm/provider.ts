import "server-only";
import fs from "node:fs/promises";
import path from "node:path";

export type ModelTask = "extract" | "negotiate";

export interface ModelRequest {
  task: ModelTask;
  system: string;
  user: string;
  /** SHA-256 of the document page text. Used only by the replay provider. */
  documentHash: string;
}

export interface ModelClient {
  provider: "openai" | "anthropic" | "replay";
  model: string;
  /** "live" for a real model API, "fixture" for recorded responses used in tests. */
  mode: "live" | "fixture";
  complete(req: ModelRequest): Promise<string>;
}

export class ModelError extends Error {
  constructor(message: string, public readonly code: "not_configured" | "provider_error" | "timeout" | "no_fixture") {
    super(message);
    this.name = "ModelError";
  }
}

const TIMEOUT_MS = Number(process.env.OUTEARN_MODEL_TIMEOUT_MS ?? 180_000);

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new ModelError("The model took too long to respond. Try again.", "timeout");
    }
    throw new ModelError("Could not reach the model provider. Check your network connection and try again.", "provider_error");
  }
  if (!res.ok) {
    // Never include the request or response body: it may contain contract text.
    const hint = res.status === 401 || res.status === 403 ? " Check that the API key is correct." : res.status === 429 ? " The provider is rate-limiting or the account has no credit." : "";
    throw new ModelError(`The model provider returned an error (HTTP ${res.status}).${hint}`, "provider_error");
  }
  return res.json();
}

function openai(apiKey: string, model: string, baseUrl: string): ModelClient {
  return {
    provider: "openai",
    model,
    mode: "live",
    async complete({ system, user }) {
      const json = (await post(`${baseUrl.replace(/\/$/, "")}/chat/completions`, { authorization: `Bearer ${apiKey}` }, {
        model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      })) as { choices?: { message?: { content?: string } }[] };
      const text = json.choices?.[0]?.message?.content;
      if (!text) throw new ModelError("The model returned an empty response. Try again.", "provider_error");
      return text;
    },
  };
}

function anthropic(apiKey: string, model: string): ModelClient {
  return {
    provider: "anthropic",
    model,
    mode: "live",
    async complete({ system, user }) {
      const json = (await post("https://api.anthropic.com/v1/messages", { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, {
        model,
        max_tokens: 16000,
        system,
        messages: [{ role: "user", content: user }],
      })) as { content?: { type: string; text?: string }[] };
      const text = json.content?.filter((c) => c.type === "text").map((c) => c.text).join("");
      if (!text) throw new ModelError("The model returned an empty response. Try again.", "provider_error");
      return text;
    },
  };
}

/**
 * Test-only provider that returns recorded responses keyed by task and document hash.
 * It is never selected automatically: OUTEARN_MODEL_PROVIDER=replay must be set explicitly.
 */
function replay(dir: string): ModelClient {
  return {
    provider: "replay",
    model: "recorded-fixtures",
    mode: "fixture",
    async complete({ task, documentHash }) {
      const file = path.join(/*turbopackIgnore: true*/ dir, `${task}-${documentHash.slice(0, 16)}.json`);
      try {
        return await fs.readFile(file, "utf8");
      } catch {
        throw new ModelError("No recorded model response exists for this document (replay mode).", "no_fixture");
      }
    },
  };
}

export function getModelClient(env: NodeJS.ProcessEnv = process.env): ModelClient | null {
  const choice = (env.OUTEARN_MODEL_PROVIDER ?? "").trim().toLowerCase();
  if (choice === "replay") return replay(path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.OUTEARN_REPLAY_DIR ?? "tests/fixtures/model-responses"));
  const openaiKey = env.OPENAI_API_KEY?.trim();
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  if ((choice === "openai" || !choice) && openaiKey) {
    return openai(openaiKey, env.OPENAI_MODEL?.trim() || "gpt-5-mini", env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1");
  }
  if ((choice === "anthropic" || !choice) && anthropicKey) {
    return anthropic(anthropicKey, env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-5");
  }
  return null;
}

export const NOT_CONFIGURED_MESSAGE =
  "No AI model is configured, so uploaded agreements cannot be read yet. Add OPENAI_API_KEY or ANTHROPIC_API_KEY to .env.local and restart (see ADDING-API-KEY.txt). The public example works without a key.";

/** Extracts the first JSON object from a model reply (tolerates code fences or leading prose). */
export function parseModelJson(text: string): unknown {
  const fenced = text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model reply did not contain a JSON object.");
  return JSON.parse(fenced.slice(start, end + 1));
}
