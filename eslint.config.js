"use strict";

/**
 * Root flat-config for the Welpco monorepo.
 *
 * Enforces the design rules (documentation/design.md) via the custom
 * @welpco/eslint-plugin-design plugin. All rules are "warn"; the baseline
 * in scripts/design-lint-baseline.json stops the count from growing.
 */

const tsParser = require("@typescript-eslint/parser");
const designPlugin = require("@welpco/eslint-plugin-design");

// Lightweight shim so inline `eslint-disable-next-line <rule>` directives
// that reference plugins we don't load at the root (Next, React, TS) don't
// produce "Definition for rule X was not found" errors. Each rule is a
// no-op; we rely solely on the design-plugin preset for design-rule enforcement.
const noopRule = { meta: { type: "problem", schema: [] }, create: () => ({}) };
const noopPlugin = (ruleNames) => ({
  rules: Object.fromEntries(ruleNames.map((n) => [n, noopRule])),
});

/** @type {import("eslint").Linter.FlatConfig[]} */
module.exports = [
  {
    // Flat-config's `ignores` (no `files` sibling) replaces .eslintignore.
    // Keep this tight — these paths must never be linted.
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/storybook-static/**",
      "**/*.test.js",
      "**/.turbo/**",
      "**/.next/**",
      "**/.playwright-browsers/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "apps/{web,admin}/next-env.d.ts",
      "**/coverage/**",
      "**/build/**",
      "**/.husky/**",
      "**/.vercel/**",
      "pnpm-lock.yaml",
      // Agent worktrees are full copies of the repo.
      ".claude/**",
      ".agents/**",
      // The design rules are for the web kit. React Native and the backend
      // have their own configs.
      "apps/mobile/**",
      "apps/bff/**",
      "packages/ui-native/**",
    ],
  },
  {
    // Only lint our authored TS/TSX. ESLint picks up other files by default
    // otherwise, including generated .js chunks under .next/.
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    // Avoid blowing up on inline `eslint-disable` comments that reference
    // rules from plugins we don't load at the root (e.g. next/typescript).
    linterOptions: {
      reportUnusedDisableDirectives: "off",
    },
  },
  // Register no-op shim rules referenced by inline disable comments.
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      "@next/next": noopPlugin([
        "no-img-element",
        "no-html-link-for-pages",
        "no-location-assign-relative-destination",
      ]),
      "@next/internal": noopPlugin(["no-ambiguous-jsx"]),
      "@typescript-eslint": noopPlugin(["no-unused-vars", "no-explicit-any", "no-empty-object-type"]),
      "react-hooks": noopPlugin(["rules-of-hooks", "exhaustive-deps"]),
      react: noopPlugin(["no-unescaped-entities", "display-name"]),
      import: noopPlugin(["no-extraneous-dependencies", "no-unresolved"]),
    },
  },
  // Apply the design preset only to TS/TSX so we don't lint the
  // plugin's own plain-JS files or generic tooling scripts.
  {
    ...designPlugin.configs.recommended,
    files: ["**/*.ts", "**/*.tsx"],
  },
];
