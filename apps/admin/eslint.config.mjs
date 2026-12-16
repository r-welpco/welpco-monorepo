import { defineConfig } from "eslint/config";
import next from "@welpco/eslint-config/next.mjs";

export default defineConfig([
  ...next,
  {
    // Same treatment as the classic web dashboard: report, don't block.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/refs": "warn",
    },
  },
]);
