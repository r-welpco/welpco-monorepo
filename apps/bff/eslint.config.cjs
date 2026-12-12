"use strict";

const { node } = require("@welpco/eslint-config");

module.exports = [
  ...node,
  {
    // Still to be typed. Reported, not blocking.
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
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
