import react from "@eslint-react/eslint-plugin";
import next from "@next/eslint-plugin-next";
import { defineConfig, globalIgnores } from "eslint/config";
import { importX } from "eslint-plugin-import-x";
import a11y from "eslint-plugin-jsx-a11y-x";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Use Next's official plugin directly so all plugins support the workspace ESLint version.
export default defineConfig(
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  tseslint.configs.recommended,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    extends: [next.configs["core-web-vitals"], hooks.configs.flat.recommended],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "@eslint-react": react, "import-x": importX, "jsx-a11y-x": a11y },
    rules: {
      "@typescript-eslint/no-unused-vars": "warn",
      "@typescript-eslint/no-unused-expressions": "warn",
      "import-x/no-anonymous-default-export": "warn",

      "@eslint-react/no-missing-key": "error",
      "@eslint-react/no-missing-component-display-name": "error",
      "@eslint-react/no-direct-mutation-state": "error",
      "@eslint-react/no-component-will-mount": "error",
      "@eslint-react/no-component-will-receive-props": "error",
      "@eslint-react/no-component-will-update": "error",
      "@eslint-react/jsx-no-children-prop": "error",
      "@eslint-react/jsx-no-comment-textnodes": "error",
      "@eslint-react/dom-no-dangerously-set-innerhtml-with-children": "error",
      "@eslint-react/dom-no-find-dom-node": "error",
      "@eslint-react/dom-no-render-return-value": "error",

      "jsx-a11y-x/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
      "jsx-a11y-x/aria-props": "warn",
      "jsx-a11y-x/aria-proptypes": "warn",
      "jsx-a11y-x/aria-unsupported-elements": "warn",
      "jsx-a11y-x/role-has-required-aria-props": "warn",
      "jsx-a11y-x/role-supports-aria-props": "warn",
    },
  },
);
