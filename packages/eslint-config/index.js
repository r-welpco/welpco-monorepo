"use strict";

/**
 * Shared lint rules. `base` is for plain TypeScript, `react` adds the hooks
 * rules, `node` adds Node and Jest globals for the backend. The web apps use
 * eslint-config-next instead; the design rules live in the root config.
 */
const globals = require("globals");
const reactHooks = require("eslint-plugin-react-hooks");
const tseslint = require("typescript-eslint");

const unusedVars = [
  "warn",
  { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_", ignoreRestSiblings: true },
];

const base = tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "coverage/**",
      ".turbo/**",
      "storybook-static/**",
      "eslint.config.*",
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": unusedVars,
      // `interface Props extends Base {}` is how the ui components name their props.
      "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "with-single-extends" }],
    },
  },
);

const react = tseslint.config(...base, {
  files: ["**/*.ts", "**/*.tsx"],
  plugins: { "react-hooks": reactHooks },
  rules: {
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "warn",
  },
});

const node = tseslint.config(...base, {
  languageOptions: { globals: { ...globals.node, ...globals.jest } },
});

module.exports = { base, react, node };
