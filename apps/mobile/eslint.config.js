"use strict";

/**
 * Lint rules for the mobile app. The repo's root config only carries the web
 * design rules, which don't apply to React Native, so the app has its own:
 * TypeScript's recommended set plus the two React hooks rules.
 */
const tseslint = require("typescript-eslint");
const reactHooks = require("eslint-plugin-react-hooks");

module.exports = tseslint.config(
  { ignores: ["node_modules/**", ".expo/**", "dist/**", "android/**", "ios/**", "expo-env.d.ts", "eslint.config.js"] },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // Metro resolves image and font assets through require().
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
