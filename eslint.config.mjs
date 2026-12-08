import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated extension bundle — esbuild output, including Clerk's minified
    // browser build. Source lives in extension/src.
    "extension/dist/**",
    "extension/dist-prod/**",
  ]),
]);

export default eslintConfig;
