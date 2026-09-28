import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import globals from 'globals';
import unusedImports from 'eslint-plugin-unused-imports';

/**
 * Boundary `event_table_live`: tre regole locali (nessuna dipendenza extra).
 * Consentiti: `live-table.service.ts` (purge SQL + orchestrazione), `event-table-live-writes.internal.ts` (Drizzle DML).
 */

function normPath(filename) {
  return filename.replace(/\\/g, '/');
}

/* TS-1.3: match sul nome file, non sul path esatto — le regole continuano a
 * valere quando i file verranno spostati nei moduli (TS-6.2, TS-7.1). */
function isLiveTableServiceFile(filename) {
  return normPath(filename).endsWith('/live-table.service.ts');
}

function isEventTableLiveWritesInternalFile(filename) {
  return normPath(filename).endsWith('/event-table-live-writes.internal.ts');
}

const WRITER_INTERNAL_TOKEN = 'event-table-live-writes.internal';

function isForbiddenEventTableLiveDmlSql(text) {
  if (typeof text !== 'string' || !/event_table_live/i.test(text)) return false;
  const n = text.replace(/\s+/g, ' ');
  return (
    /\bDELETE\s+FROM\s+[`'"]?event_table_live\b/i.test(n) ||
    /\bUPDATE\s+[`'"]?event_table_live\b/i.test(n) ||
    /\bINSERT\s+INTO\s+[`'"]?event_table_live\b/i.test(n)
  );
}

const eventTableLiveBoundaryPlugin = {
  meta: { name: 'event-table-live-boundary', version: '0.0.0' },
  rules: {
    'no-import-writer-internal': {
      meta: {
        messages: {
          forbidden:
            'Import di event-table-live-writes.internal: consentito solo in live-table.service.ts (boundary event_table_live).',
        },
      },
      create(context) {
        const f = normPath(context.filename);
        if (isLiveTableServiceFile(f) || isEventTableLiveWritesInternalFile(f)) return {};

        function checkSource(node, sourceNode) {
          if (!sourceNode || sourceNode.type !== 'Literal') return;
          const v = sourceNode.value;
          if (typeof v === 'string' && v.includes(WRITER_INTERNAL_TOKEN)) {
            context.report({ node, messageId: 'forbidden' });
          }
        }

        return {
          ImportDeclaration(node) {
            checkSource(node, node.source);
          },
          ExportNamedDeclaration(node) {
            if (node.source) checkSource(node, node.source);
          },
          ExportAllDeclaration(node) {
            checkSource(node, node.source);
          },
          ImportExpression(node) {
            checkSource(node, node.source);
          },
        };
      },
    },

    'no-drizzle-mutation-event-table-live': {
      meta: {
        messages: {
          forbidden:
            'db.insert/update/delete(eventTableLive): consentito solo in event-table-live-writes.internal.ts.',
        },
      },
      create(context) {
        if (isEventTableLiveWritesInternalFile(normPath(context.filename))) return {};

        function firstArgIsEventTableLive(arg) {
          if (!arg) return false;
          if (arg.type === 'Identifier' && arg.name === 'eventTableLive') return true;
          if (
            arg.type === 'MemberExpression' &&
            !arg.computed &&
            arg.property.type === 'Identifier' &&
            arg.property.name === 'eventTableLive'
          ) {
            return true;
          }
          return false;
        }

        return {
          CallExpression(node) {
            const c = node.callee;
            if (c.type !== 'MemberExpression' || c.computed) return;
            if (c.property.type !== 'Identifier') return;
            const name = c.property.name;
            if (name !== 'insert' && name !== 'update' && name !== 'delete') return;
            if (!firstArgIsEventTableLive(node.arguments[0])) return;
            context.report({ node, messageId: 'forbidden' });
          },
        };
      },
    },

    'no-raw-dml-on-event-table-live': {
      meta: {
        messages: {
          forbidden:
            'SQL DML (DELETE/UPDATE/INSERT) su event_table_live: consentito solo in live-table.service.ts (purge canonica).',
        },
      },
      create(context) {
        if (isLiveTableServiceFile(normPath(context.filename))) return {};

        return {
          Literal(node) {
            if (typeof node.value === 'string' && isForbiddenEventTableLiveDmlSql(node.value)) {
              context.report({ node, messageId: 'forbidden' });
            }
          },
          TemplateElement(node) {
            const t = node.value.cooked ?? node.value.raw;
            if (isForbiddenEventTableLiveDmlSql(t)) {
              context.report({ node, messageId: 'forbidden' });
            }
          },
        };
      },
    },
  },
};

/**
 * TS-1.2 — Ogni route tenant-scoped usa withTenantRoute (G-01..G-05).
 * Copre i route.ts sotto src/app/api/club/[clubSlug]/ e le route "tenantId"
 * (events, formats, locations, tables, floorplans, floorplan-requests).
 */
const TENANT_ROUTE_ALLOWLIST = [
  // Platform-admin-only (claim pa, nessuna membership): trasloca sotto /api/admin in TS-2.3.
  'src/app/api/club/[clubSlug]/floorplans/[id]/duplicate/route.ts',
];

function isTenantRouteFile(filename) {
  const f = normPath(filename);
  if (!f.endsWith('/route.ts')) return false;
  if (f.includes('src/app/api/club/[clubSlug]/')) return true;
  return /src\/app\/api\/(events|formats|locations|tables|floorplans|floorplan-requests)\//.test(f);
}

const tenantRoutePlugin = {
  meta: { name: 'tenant-route', version: '0.0.0' },
  rules: {
    'require-with-tenant-route': {
      meta: {
        messages: {
          missing:
            'Route tenant-scoped senza withTenantRoute: ogni route che lavora su dati di un tenant passa dal wrapper (TS-1.2, G-01..G-05). Vedi src/modules/core/tenancy/with-tenant-route.ts.',
        },
      },
      create(context) {
        const f = normPath(context.filename);
        if (!isTenantRouteFile(f)) return {};
        if (TENANT_ROUTE_ALLOWLIST.some((a) => f.endsWith(a))) return {};
        return {
          'Program:exit'(node) {
            const text = context.sourceCode.getText();
            if (!/withTenantRoute\s*[<(]/.test(text)) {
              context.report({ node, messageId: 'missing' });
            }
          },
        };
      },
    },
  },
};

/* TS-1.3 — Costanti dei confini modulari, composte negli scope più sotto. */
const AI_SDK_MSG = 'SDK AI solo in src/modules/core/ai/providers/** (G-06).';
const AI_SDK_PATHS = ['@anthropic-ai/sdk', 'openai', '@google/genai', 'ollama', 'groq-sdk'].map(
  (name) => ({ name, message: AI_SDK_MSG })
);
const AI_SDK_PATTERN = { group: ['@anthropic-ai/*', '@mistralai/*'], message: AI_SDK_MSG };
const NO_APP_PATTERN = {
  group: ['@/app', '@/app/*'],
  message:
    'src/components e src/modules non importano @/app (G-11): sposta il condiviso in src/modules/<area>/ui.',
};
const NO_VERTICALS_PATTERN = {
  group: [
    '@/modules/club',
    '@/modules/club/*',
    '@/modules/restaurant',
    '@/modules/restaurant/*',
    '@/modules/hotel',
    '@/modules/hotel/*',
  ],
  message: 'src/modules/core non importa i moduli verticali (G-10).',
};
const NO_DB_PATTERN = {
  group: ['@/db', '@/db/*'],
  message: 'Il codice client non importa @/db né codice server (G-12).',
};

export default [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'dist/**',
      'coverage/**',
      'apps/mobile/**',
      'KEWOS/**',
      'drizzle/**',
      '*.config.mjs',
    ],
  },
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      'unused-imports': unusedImports,
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      'unused-imports/no-unused-imports': 'warn',
      'unused-imports/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    /** Test: possono importare `event-table-live-writes.internal` solo per spy/mocking (non mutano il boundary prod). */
    ignores: ['src/test/**'],
    plugins: {
      'event-table-live-boundary': eventTableLiveBoundaryPlugin,
    },
    rules: {
      'event-table-live-boundary/no-import-writer-internal': 'error',
      'event-table-live-boundary/no-drizzle-mutation-event-table-live': 'error',
      'event-table-live-boundary/no-raw-dml-on-event-table-live': 'error',
    },
  },
  {
    files: ['src/app/api/**/route.ts'],
    plugins: {
      'tenant-route': tenantRoutePlugin,
    },
    rules: {
      'tenant-route/require-with-tenant-route': 'error',
    },
  },

  /* ============================================================
   * TS-1.3 — Confini modulari (G-10, G-11, G-12, P-13).
   * Le fixture di violazione vivono in cartelle __lint-fixtures__,
   * escluse dal lint principale e lintate solo dal test
   * src/test/unit/lint-boundaries.test.ts (ignore: false).
   * ============================================================ */
  { ignores: ['**/__lint-fixtures__/**'] },

  // NB flat config: 'no-restricted-imports' NON si somma tra oggetti che
  // matchano lo stesso file (l'ultimo vince). Ogni scope qui sotto è quindi
  // auto-contenuto: ripete le liste che gli competono, composte dalle costanti.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/modules/core/ai/providers/**',
      // ECCEZIONE TEMPORANEA (si rimuove in TS-2.2): bolla-ocr chiama
      // direttamente @anthropic-ai/sdk finché non passa dall'AI Gateway.
      'src/services/bolla-ocr.service.ts',
    ],
    rules: {
      'no-restricted-imports': ['error', { paths: AI_SDK_PATHS, patterns: [AI_SDK_PATTERN] }],
    },
  },
  {
    // modules (verticali e shared): SDK AI + niente @/app.
    files: ['src/modules/**/*.{ts,tsx}'],
    ignores: ['src/modules/core/ai/providers/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: AI_SDK_PATHS, patterns: [AI_SDK_PATTERN, NO_APP_PATTERN] },
      ],
    },
  },
  {
    // core: in più non importa i verticali (G-10).
    files: ['src/modules/core/**/*.{ts,tsx}'],
    ignores: ['src/modules/core/ai/providers/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: AI_SDK_PATHS, patterns: [AI_SDK_PATTERN, NO_APP_PATTERN, NO_VERTICALS_PATTERN] },
      ],
    },
  },
  {
    // components: SDK AI + niente @/app (G-11).
    files: ['src/components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: AI_SDK_PATHS, patterns: [AI_SDK_PATTERN, NO_APP_PATTERN] },
      ],
    },
  },
  {
    // Codice client: SDK AI + mai @/db (G-12).
    files: ['src/lib/client/**/*.{ts,tsx}', 'src/**/contracts/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: AI_SDK_PATHS, patterns: [AI_SDK_PATTERN, NO_DB_PATTERN] },
      ],
    },
  },
];
