"use strict";

const { react } = require("@welpco/eslint-config");

module.exports = [
  ...react,
  {
    // Storybook `render` functions are components, whatever their name.
    files: ["**/*.stories.tsx"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
];
