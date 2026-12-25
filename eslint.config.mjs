import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * One configuration for every workspace: each `lint` script runs `eslint .` in its own folder and ESLint finds this file.
 * Rules look for bugs (type-aware: forgotten promises, unsafe values, React hooks), not for formatting.
 */
export default defineConfig(
  globalIgnores(["**/dist/", "**/build/", "**/node_modules/", "**/.turbo/", "**/playwright-report/", "**/test-results/", "legacy-assets/", "public/", "database/", "docs/"]),
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        // Not part of its workspace tsconfig: it only runs inside Drizzle Kit.
        projectService: { allowDefaultProject: ["packages/db/drizzle.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      eqeqeq: "error",
      "no-console": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      // Event handlers may be async: React ignores the returned promise on purpose.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@wasiyuq/*/*"], message: "Import a workspace only through its public entry point (index.ts)." }] },
      ],
    },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      // TanStack Router redirects by throwing.
      "@typescript-eslint/only-throw-error": ["error", { allow: [{ from: "package", package: "@tanstack/router-core", name: "Redirect" }] }],
    },
  },
  {
    // Tests read untyped JSON responses in order to assert them, fake asynchronous ports with plain functions, throw
    // odd values on purpose, and await `expect().rejects`, which Bun's types do not declare as a promise.
    files: ["**/__tests__/**", "apps/web/e2e/**"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/await-thenable": "off",
      "@typescript-eslint/only-throw-error": "off",
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      "no-console": "off",
    },
  },
  {
    // Command-line tools and the logger write to the console: it is their output.
    files: ["**/cli/**", "**/scripts/**", "apps/api/src/logger.ts", "modules/identity/src/infrastructure/email/senders.ts"],
    rules: { "no-console": "off" },
  },
  { files: ["**/*.js"], languageOptions: { globals: globals.node } },
);
