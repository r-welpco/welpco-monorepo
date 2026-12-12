"use strict";

/**
 * The repo's root config only carries the web design rules, which don't apply
 * to React Native, so the app uses the shared TypeScript and hooks rules.
 */
const { react } = require("@welpco/eslint-config");

module.exports = [
  { ignores: [".expo/**", "android/**", "ios/**", "expo-env.d.ts"] },
  ...react,
  {
    files: ["**/*.ts", "**/*.tsx"],
    // Metro resolves image and font assets through require().
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
