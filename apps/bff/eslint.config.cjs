"use strict";

const { node } = require("@welpco/eslint-config");

module.exports = [
  ...node,
  {
    // Still to be typed. Reported, not blocking.
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
  },
  {
    // The Vercel build types the global `Response` as Express's, so `res.ok`
    // and friends fail to compile there while they pass locally.
    files: ["src/**/*.ts"],
    ignores: ["src/common/http/**", "src/scripts/**", "**/*.spec.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Use fetchJson from src/common/http/fetch-json.ts." },
      ],
    },
  },
  {
    // Mocks and fixtures are loosely typed on purpose.
    files: ["**/*.spec.ts", "test/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-require-imports": "off",
    },
  },
];
