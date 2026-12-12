import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Two dashboards live side by side (see lib/ui-version.ts). Keep them apart
  // so either one can be deleted without touching the other. Feature widgets
  // in components/features, hooks and services are shared by both.
  {
    files: ["app/(dashboard)/**", "app/(receipt)/**", "components/layout/**", "components/features/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/components/next/**", "@/app/(dashboard-next)/**", "@/messages/next/**"],
              message: "The classic dashboard must not depend on the redesigned one.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["app/(dashboard-next)/**", "components/next/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/components/layout/**", "@/app/(dashboard)/**", "@/app/(receipt)/**"],
              message: "The redesigned dashboard must not depend on the classic shell or screens.",
            },
          ],
        },
      ],
    },
  },
  {
    rules: {
      // `interface Props extends Base {}` is how the ui components name their props.
      "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "with-single-extends" }],
      // React Compiler findings in the classic screens. Reported, not blocking,
      // until those screens are retired or fixed.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/refs": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
