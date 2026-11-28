// @ts-check
import { createRequire } from 'node:module';
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const require = createRequire(import.meta.url);
const boutique = require('./tools/eslint-rules/index.js');

/**
 * Tables métier et clé de filtrage attendue dans `where` (RG-20).
 * Un nouveau modèle métier doit être ajouté ici dans la même MR que le modèle :
 * sinon il n'est pas contrôlé. Les tables techniques (`userSession`) et
 * `boutique` (filtrée par son id) sont volontairement absentes.
 */
const BOUTIQUE_SCOPED_MODELS = {
  user: ['boutiqueId'],
  device: ['boutiqueId'],
  category: ['boutiqueId'],
  product: ['boutiqueId'],
  productStock: ['boutiqueId'],
  productPriceHistory: ['product'],
  stockMovement: ['boutiqueId'],
  customer: ['boutiqueId'],
  customerPayment: ['boutiqueId'],
  sale: ['boutiqueId'],
  saleItem: ['sale'],
  salePayment: ['sale'],
  supplier: ['boutiqueId'],
  supplierPayment: ['boutiqueId'],
  purchase: ['boutiqueId'],
  purchaseItem: ['purchase'],
  expense: ['boutiqueId'],
  syncOperation: ['boutiqueId'],
  anomaly: ['boutiqueId'],
  auditLog: ['boutiqueId'],
};

export default tseslint.config(
  { ignores: ['eslint.config.mjs', 'dist/**', 'coverage/**', 'tools/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { boutique },
  },
  {
    rules: {
      // Typage strict : en erreur, jamais en avertissement.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'TSAsExpression > TSAsExpression[typeAnnotation.type="TSUnknownKeyword"]',
          message:
            'Double-cast « as unknown as T » interdit : typer ou valider à la frontière.',
        },
      ],
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
      // Taille : seuils de conception (warn), comme SmartSMS.
      'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': [
        'warn',
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
      'max-depth': ['warn', 4],
      complexity: ['warn', 15],
    },
  },
  {
    files: ['**/*.repository.ts'],
    rules: {
      'boutique/require-boutique-id-filter': [
        'error',
        { models: BOUTIQUE_SCOPED_MODELS },
      ],
    },
  },
  {
    // Les tests construisent des contextes NestJS partiels : le double-cast y
    // est toléré, et un fichier de test complet peut être long.
    files: ['**/*.spec.ts', 'test/**/*.ts'],
    rules: {
      'no-restricted-syntax': 'off',
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
);
