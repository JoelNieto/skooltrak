import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      // Component styles use flat fills (tools/eslint-rules/rules/flat-styles.ts).
      '@nx/workspace-flat-styles': 'error',
    },
  },
  {
    // FR-LOC-001.7: dates, times, numbers and money follow the reader's language. Inject `Formats` or use the
    // appDate / appNumber / appMoney / timeAgo pipes from libs/ui; Angular's pipes and Intl keep one language.
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@angular/common',
              importNames: ['DatePipe', 'DecimalPipe', 'CurrencyPipe', 'PercentPipe'],
              message: 'Use the appDate, appNumber or appMoney pipes from #/ui: they follow the language.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            ":matches(NewExpression, CallExpression)[callee.object.name='Intl'][callee.property.name=/^(DateTimeFormat|NumberFormat|RelativeTimeFormat)$/]",
          message: 'Use Formats from #/ui: it follows the language. For an ISO key use isoDayIn (core/formatting).',
        },
        {
          selector: 'CallExpression[callee.property.name=/^toLocale(String|DateString|TimeString)$/]',
          message: 'Use Formats from #/ui: it follows the language.',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    rules: {
      // Templates use libs/ui primitives and design tokens (tools/eslint-rules/rules/design-tokens.ts).
      '@nx/workspace-design-tokens': 'error',
    },
  },
];
