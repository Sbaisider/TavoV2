/**
 * TS-1.3 — Le regole di confine di eslint.config.mjs mordono davvero.
 *
 * Le fixture di violazione stanno in cartelle __lint-fixtures__, escluse dal
 * lint principale (ignores globale) e lintate qui con `ignore: false`.
 * In più: i file legittimi (provider AI, eccezione bolla-ocr) restano puliti.
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { ESLint } from "eslint";

const root = path.resolve(__dirname, "../../..");

async function lintFile(rel: string): Promise<{ ruleIds: string[]; errorCount: number }> {
  const eslint = new ESLint({ cwd: root, ignore: false, cache: false });
  const results = await eslint.lintFiles([path.join(root, rel)]);
  const messages = results.flatMap((r) => r.messages).filter((m) => m.severity === 2);
  return { ruleIds: messages.map((m) => m.ruleId ?? ""), errorCount: messages.length };
}

describe("Confini modulari (TS-1.3)", () => {
  it("core che importa un verticale → errore no-restricted-imports", async () => {
    const res = await lintFile("src/modules/core/__lint-fixtures__/core-importa-club.ts");
    expect(res.ruleIds).toContain("no-restricted-imports");
  });

  it("SDK AI fuori dai provider → errore no-restricted-imports", async () => {
    const res = await lintFile("src/modules/club/__lint-fixtures__/club-importa-sdk.ts");
    expect(res.ruleIds).toContain("no-restricted-imports");
  });

  it("component che importa @/app → errore no-restricted-imports", async () => {
    const res = await lintFile("src/components/__lint-fixtures__/component-importa-app.ts");
    expect(res.ruleIds).toContain("no-restricted-imports");
  });

  it("codice client che importa @/db → errore no-restricted-imports", async () => {
    const res = await lintFile("src/lib/client/__lint-fixtures__/client-importa-db.ts");
    expect(res.ruleIds).toContain("no-restricted-imports");
  });

  it("il provider Anthropic e l'eccezione bolla-ocr restano leciti", async () => {
    for (const legit of [
      "src/modules/core/ai/providers",
      "src/services/bolla-ocr.service.ts",
    ]) {
      const full = path.join(root, legit);
      const eslint = new ESLint({ cwd: root, ignore: false, cache: false });
      let results: ESLint.LintResult[] = [];
      try {
        results = await eslint.lintFiles([full]);
      } catch {
        continue; // la cartella providers può non esistere ancora (arriva con TS-2.1)
      }
      const restricted = results
        .flatMap((r) => r.messages)
        .filter((m) => m.ruleId === "no-restricted-imports");
      expect(restricted).toEqual([]);
    }
  });
});
