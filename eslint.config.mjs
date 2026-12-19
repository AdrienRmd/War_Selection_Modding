import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local agent-session worktrees: separate working copies, linted in
    // their own session, never part of this tree's validation.
    ".kilo/**",
    // Immutable deploy releases (~1.8 GB of built copies): never lint them.
    ".releases/**",
  ]),
  {
    files: ["components/ui/**/*.{ts,tsx}", "hooks/use-mobile.ts"],
    rules: {
      // These files are vendored verbatim from shadcn@4.17.0. Keep the
      // registry source intact while applying the stricter rules to Site code.
      "@typescript-eslint/no-unused-vars": "off",
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
  {
    // Cover images and archive previews are served by the custom R2-backed
    // API routes plus raw static files, with explicit alt text and mastered
    // loading="lazy"; the next/image optimization pipeline does not fit
    // these hand-controlled <img> usages.
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
]);

export default eslintConfig;
