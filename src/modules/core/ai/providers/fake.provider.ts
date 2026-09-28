/**
 * TS-2.1 — Provider finto per i test (mai provider reali nei test, G-08).
 * Ogni chiamata consuma la prossima risposta della coda; di default risponde
 * `{}` con usage fisso. Interno (external: false): utile anche per simulare
 * un provider locale nelle policy sui dati restricted.
 */
import type { AiProvider, ProviderCallArgs, ProviderFailure, ProviderSuccess } from "../ports";

type QueuedResponse =
  | (Partial<ProviderSuccess> & { ok?: true })
  | ProviderFailure
  | { throw: Error };

export class FakeAiProvider implements AiProvider {
  readonly name: string;
  readonly external: boolean;
  calls: ProviderCallArgs[] = [];
  private queue: QueuedResponse[] = [];
  private configured = true;

  constructor(opts?: { name?: string; external?: boolean }) {
    this.name = opts?.name ?? "fake";
    this.external = opts?.external ?? false;
  }

  isConfigured(): boolean {
    return this.configured;
  }

  setConfigured(v: boolean): void {
    this.configured = v;
  }

  enqueue(res: QueuedResponse): void {
    this.queue.push(res);
  }

  async run(args: ProviderCallArgs): Promise<ProviderSuccess | ProviderFailure> {
    this.calls.push(args);
    const next = this.queue.shift();
    if (!next) {
      return {
        ok: true,
        text: "{}",
        usage: { tokensIn: 100, tokensOut: 20 },
        stopReason: "end",
      };
    }
    if ("throw" in next) throw next.throw;
    if (next.ok === false) return next;
    return {
      ok: true,
      text: next.text ?? "{}",
      usage: next.usage ?? { tokensIn: 100, tokensOut: 20 },
      stopReason: next.stopReason ?? "end",
    };
  }
}
