import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { reactCompilerInTests } from "./test/react-compiler-plugin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Client UI whose tests must see the React Compiler's memoization (#1418, #1573). */
const COMPILED_FOLDERS = /\/(components\/table|features\/submissions\/browse-submissions\/ui|lib\/survey-features\/form-diagnostics\/ui)\/[^/]+\.tsx$/;
/** Surfaces whose stored-image tests run as the app builds them (#1602). Not their folders: the compiler bails on other modules there. */
const COMPILED_FILES = /\/features\/(form-templates\/ui\/survey-preview-component|submissions\/ui\/shared\/submission-survey)\.tsx$/;
const COMPILED_IN_TESTS = new RegExp(`${COMPILED_FOLDERS.source}|${COMPILED_FILES.source}`);

export default defineConfig({
  plugins: [
    tsconfigPaths({ projects: ["./tsconfig.vitest.json"] }),
    reactCompilerInTests(COMPILED_IN_TESTS),
    react(),
  ],
  resolve: {
    alias: {
      "server-only": path.resolve(__dirname, "test/mocks/server-only.ts"),
      "next/server": path.resolve(__dirname, "node_modules/next/server.js"),
    },
  },
  test: {
    globals: true,
    // With Vitest 5's default clearMocks, every test starts with fresh mocks, spies, env and
    // globals. Stub inside a hook or the test, never at module scope. See AGENTS.md Tests.
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    // SurveyJS Creator and renderer tests can pass 5 s on a cold cache with coverage on.
    testTimeout: 15_000,
    server: {
      deps: {
        inline: [
          "next-auth",
          // SurveyJS 3.2.5 records property reads on a static of survey-core.
          // Prebundling survey-react-ui keeps a second copy, so those reads never subscribe.
          "survey-core",
          "survey-react-ui",
          "survey-creator-core",
          "survey-creator-react",
        ],
      },
    },
    exclude: [...configDefaults.exclude, "e2e/**", "**/.*/worktrees/**"],
    coverage: {
      include: [
        "app/**/*.{ts,tsx}",
        "components/**/*.tsx",
        // Sonar counts this module. The components glob above is tsx only.
        "components/table/hub-table-features.ts",
        "extensions/**/*.ts",
        "features/**/*.ts",
        "lib/**/*.{ts,tsx}",
        "types/**/*.ts",
        "src/**/*.ts",
      ],
      exclude: [
        "**/*.d.ts",
        "**/index.ts",
        "**/server.ts",
        "**/*.server.ts",
        "**/client.ts",
        "**/__tests__/**",
        "components/ui/**/*.tsx",
      ],
      // Off by default so `pnpm test` and watch mode skip v8 instrumentation.
      // `pnpm test:coverage` and the CI shards turn it on with `--coverage`.
      provider: "v8",
      reporter: process.env.GITHUB_ACTIONS
        ? ["cobertura", "json", "json-summary", "lcovonly"]
        : ["cobertura", "html"],
      reportsDirectory: ".coverage/endatix-hub",
    },
    reporters: process.env.GITHUB_ACTIONS ? ["dot", "github-actions"] : ["dot"],
    // `.test.ts` runs in node; `.test.tsx` runs in jsdom. A `.ts` test that needs the
    // DOM starts with `// @vitest-environment jsdom`. Measurements: endatix-hub#1317.
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          pool: "threads",
          include: ["**/*.test.ts"],
        },
      },
      {
        test: {
          name: "dom",
          environment: "jsdom",
          // One jsdom per worker instead of per file; each file still gets its own context.
          pool: "vmForks",
          include: ["**/*.test.tsx"],
          deps: {
            // CJS that require()s ESM-only htmlparser2, which a vm context cannot load.
            optimizer: {
              client: { enabled: true, include: ["sanitize-html"] },
            },
          },
        },
      },
    ],
  },
});
