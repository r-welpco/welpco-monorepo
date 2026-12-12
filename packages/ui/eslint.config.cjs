"use strict";

const design = require("@welpco/eslint-plugin-design");
const { react } = require("@welpco/eslint-config");

module.exports = [
  ...react,
  {
    // The design rules run from the root config. Registering the plugin here
    // lets the inline `eslint-disable` comments that name them resolve.
    files: ["**/*.ts", "**/*.tsx"],
    plugins: { "@welpco/design": design },
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
];
