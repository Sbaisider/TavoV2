/**
 * TS-2.1/2.2 — Adapter Anthropic: UNICO file dove vive l'SDK (G-06, regola lint).
 * Timeout 60 s e maxRetries 1 (i default dell'SDK sono troppo larghi per una
 * request interattiva); gestisce stop_reason e mappa gli errori sui codici del
 * gateway senza mai far uscire i messaggi interni del provider. Con
 * outputZodSchema usa gli structured outputs (messages.parse + zodOutputFormat):
 * la generazione è vincolata allo schema, addio parsing manuale.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { AiProvider, ProviderCallArgs, ProviderFailure, ProviderSuccess } from "../ports";

let client: Anthropic | null = null;

function getClient(timeoutMs: number): Anthropic | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  if (client === null) {
    client = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 1 });
  }
  return client;
}

const IMAGE_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export const anthropicProvider: AiProvider = {
  name: "anthropic",
  external: true,

  isConfigured(): boolean {
    return Boolean(process.env.ANTHROPIC_API_KEY);
  },

  async run(args: ProviderCallArgs): Promise<ProviderSuccess | ProviderFailure> {
    const sdk = getClient(args.timeoutMs);
    if (!sdk) {
      return { ok: false, code: "PROVIDER_UNAVAILABLE", internal: "ANTHROPIC_API_KEY assente" };
    }

    // SDK 0.32.1 (upgrade a structured outputs in TS-2.2): tipi dei blocchi espliciti.
    const content: Array<Anthropic.TextBlockParam | Anthropic.ImageBlockParam> = [];
    if (args.input.image) {
      if (!IMAGE_MEDIA_TYPES.has(args.input.image.mimeType)) {
        return { ok: false, code: "PROVIDER_UNAVAILABLE", internal: `media type non supportato: ${args.input.image.mimeType}` };
      }
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: args.input.image.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
          data: Buffer.from(args.input.image.bytes).toString("base64"),
        },
      });
    }
    if (args.input.text) {
      content.push({ type: "text", text: args.input.text });
    }

    try {
      const request = {
        model: args.model,
        max_tokens: args.maxOutputTokens,
        system: args.system,
        messages: [{ role: "user" as const, content }],
      };

      let response: Anthropic.Message;
      let text: string;
      if (args.outputZodSchema) {
        // Structured outputs (TS-2.2): l'output è vincolato allo schema.
        const parsed = await sdk.messages.parse(
          {
            ...request,
            output_config: {
              // Le porte tengono lo schema opaco: qui è per contratto uno zod/v4.
              format: zodOutputFormat(args.outputZodSchema as Parameters<typeof zodOutputFormat>[0]),
            },
          },
          { timeout: args.timeoutMs }
        );
        response = parsed;
        text =
          parsed.parsed_output !== null && parsed.parsed_output !== undefined
            ? JSON.stringify(parsed.parsed_output)
            : parsed.content
                .filter((b): b is Anthropic.TextBlock => b.type === "text")
                .map((b) => b.text)
                .join("");
      } else {
        response = await sdk.messages.create(request, { timeout: args.timeoutMs });
        text = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("");
      }

      // "refusal" arriva con gli SDK più nuovi: confronto su string per
      // compatibilità in avanti senza fingere che 0.32.1 lo tipizzi.
      const rawStop = response.stop_reason as string | null;
      const stopReason =
        rawStop === "max_tokens" ? "max_tokens" : rawStop === "refusal" ? "refusal" : "end";

      const usage = response.usage as typeof response.usage & {
        cache_read_input_tokens?: number | null;
        cache_creation_input_tokens?: number | null;
      };
      return {
        ok: true,
        text,
        usage: {
          tokensIn: usage.input_tokens,
          tokensOut: usage.output_tokens,
          tokensCacheRead: usage.cache_read_input_tokens ?? undefined,
          tokensCacheWrite: usage.cache_creation_input_tokens ?? undefined,
        },
        stopReason,
      };
    } catch (err) {
      if (err instanceof Anthropic.APIError) {
        if (err.status === 408 || err.name === "APIConnectionTimeoutError") {
          return { ok: false, code: "TIMEOUT", internal: err.message };
        }
        // 429/5xx/529 (overloaded) e problemi di rete: il chiamante può
        // passare al modello successivo della catena.
        return { ok: false, code: "PROVIDER_UNAVAILABLE", internal: `${err.status} ${err.message}` };
      }
      const message = err instanceof Error ? err.message : String(err);
      if (/timeout|timed out|aborted/i.test(message)) {
        return { ok: false, code: "TIMEOUT", internal: message };
      }
      return { ok: false, code: "PROVIDER_UNAVAILABLE", internal: message };
    }
  },
};

/** Solo per i test dell'adapter: dimentica il client (es. cambio di API key). */
export function resetAnthropicClientForTest(): void {
  client = null;
}
