import { config } from "../config";
import { logger } from "../lib/logger";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  complete(opts: { system: string; messages: ChatMessage[]; maxTokens?: number; temperature?: number }): Promise<string>;
}

/** Anthropic Messages API over fetch – no SDK dependency. */
class AnthropicProvider implements AiProvider {
  readonly name = "anthropic";
  constructor(
    private apiKey: string,
    readonly model: string,
  ) {}

  async complete({ system, messages, maxTokens, temperature }: { system: string; messages: ChatMessage[]; maxTokens?: number; temperature?: number }) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90_000);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: this.model, max_tokens: maxTokens ?? config.AI_MAX_TOKENS, temperature: temperature ?? 0.3, system, messages }),
      });
      const body = (await res.json().catch(() => ({}))) as { content?: { type: string; text?: string }[]; error?: { message?: string } };
      if (!res.ok) throw new Error(`AI provider error ${res.status}: ${body.error?.message ?? "unknown"}`);
      return (body.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    } finally {
      clearTimeout(timer);
    }
  }
}

let provider: AiProvider | null | undefined;

/** The configured AI provider, or null when AI features are disabled. */
export function getAi(): AiProvider | null {
  if (provider !== undefined) return provider;
  if (config.AI_PROVIDER === "anthropic" && config.ANTHROPIC_API_KEY) {
    provider = new AnthropicProvider(config.ANTHROPIC_API_KEY, config.AI_MODEL);
    logger.info("AI features enabled", { provider: "anthropic", model: config.AI_MODEL });
  } else {
    provider = null;
    if (config.AI_PROVIDER === "anthropic") logger.warn("AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is empty – AI features disabled");
  }
  return provider;
}

export { extractJson } from "./json";
