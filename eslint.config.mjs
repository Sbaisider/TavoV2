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

function isLiveTableServiceFile(filename) {
  return normPath(filename).endsWith('src/services/live-table.service.ts');
}

function isEventTableLiveWritesInternalFile(filename) {
  return normPath(filename).endsWith('src/repos/event-table-live-writes.internal.ts');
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
];
