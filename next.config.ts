import type { NextConfig } from "next";
import { normalizeBasePath } from "./lib/hosting/base-path";
import { platformRedirects } from "./features/platform-admin/platform-redirects";
import {
  resolveHubBuild,
  resolveSurveyJsVersions,
} from "./lib/hosting/hub-build.mjs";
import { getHubDeploymentId } from "./lib/hosting/hub-version";
import { resolveDevIndicators } from "./lib/hosting/dev-indicators";
import { resolveRequestInsights } from "./lib/hosting/request-insights";
import { getRewriteRuleFor } from "./lib/hosting/next-config-helper";
import { Rewrite } from "next/dist/lib/load-custom-routes";
import { withEndatix } from "@/features/config";
import { OTEL_SERVER_EXTERNAL_PACKAGES } from "./features/telemetry/infrastructure/otel-server-externals";

// Resolved once at build. `env` replaces each `process.env.HUB_*` read with its value
// at build, so a standalone server (which never runs this file) still has them; the
// installed SurveyJS versions travel as one JSON object. Only
// server code reads them (lib/hosting/hub-version.ts, from the About dialog's server
// action) and does not import hub-build.mjs, so they land in server chunks only;
// the release check greps .next/static.
const hubBuild = resolveHubBuild();

const nextConfig: NextConfig = {
  env: {
    HUB_VERSION: hubBuild.version ?? "",
    HUB_BRANCH: hubBuild.branch ?? "",
    HUB_COMMIT: hubBuild.commit ?? "",
    HUB_SURVEYJS_VERSIONS: JSON.stringify(resolveSurveyJsVersions()),
  },
  // Skew protection. Opaque hash of the build so ?dpl= is not the semver.
  deploymentId: getHubDeploymentId(hubBuild),
  output: "standalone", // Used to decrease the size of the application, check https://nextjs.org/docs/pages/api-reference/next-config-js/output
  basePath: normalizeBasePath(),
  // Keep OTel + Azure exporters out of the server bundle so instrumentation and
  // route handlers share one @opentelemetry/api-logs global (otherwise emit() is a no-op).
  // sanitize-html can carry its own nested postcss (Next pins an older one). Bundled, that
  // postcss becomes a `.next/node_modules` symlink to the nested copy, which loses its
  // sibling dependencies on hosts that dereference symlinks (Azure Static Web Apps,
  // endatix-hub#1269). Loaded by name, sanitize-html finds its postcss in its own folder.
  serverExternalPackages: [...OTEL_SERVER_EXTERNAL_PACKAGES, "sanitize-html"],
  // Workspace packages export TypeScript sources; Next compiles them like app code.
  transpilePackages: ["@endatix/survey-journal"],
  // Opt-in HUB_DEV_INDICATORS=false hides the dev badge for screenshots; unset keeps it.
  ...resolveDevIndicators(),
  typedRoutes: true,
  reactStrictMode: true,
  reactCompiler: true,
  typescript: {
    // App/build typecheck excludes tests; root tsconfig.json keeps @/ working in the IDE
    tsconfigPath: "tsconfig.next.json",
  },
  turbopack: {
    resolveAlias: {
      "@": __dirname,
    },
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb",
    },
    globalNotFound: true,
    // Native Turbopack React Compiler (Babel plugin kept as --webpack fallback)
    turbopackRustReactCompiler: true,
  },
  images: {
    remotePatterns: [],
    maximumRedirects: 3,
  },
  rewrites: async () => {
    const rules = {
      beforeFiles: new Array<Rewrite>(),
      afterFiles: new Array<Rewrite>(),
      fallback: new Array<Rewrite>(),
    };

    const headerRouteFix = getRewriteRuleFor("header");
    const postHogRewrites = [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
      {
        source: "/ingest/decide",
        destination: "https://us.i.posthog.com/decide",
      },
    ];
    rules.beforeFiles.push(headerRouteFix);
    rules.beforeFiles.push(...postHogRewrites);
    return rules;
  },
  redirects: async () => [
    {
      source: "/",
      destination: "/signin",
      permanent: false,
    },
    {
      source: "/login",
      destination: "/signin",
      permanent: true,
    },
    ...platformRedirects,
  ],
  headers: async () => [
    {
      // Security headers for embeddable form pages
      source: "/embed/:path*",
      headers: [
        {
          // Allows embedding in iframes from any origin
          key: "Content-Security-Policy",
          value: "frame-ancestors *",
        },
        {
          // Sends origin only for cross-origin requests, full URL for same-origin
          key: "Referrer-Policy",
          value: "strict-origin-when-cross-origin",
        },
        {
          // Prevents MIME-type sniffing attacks
          key: "X-Content-Type-Options",
          value: "nosniff",
        },
      ],
    },
    {
      source: "/embed/v1/embed.js",
      headers: [
        {
          key: "Access-Control-Allow-Origin",
          value: "*",
        },
        {
          key: "Access-Control-Allow-Methods",
          value: "GET, OPTIONS",
        },
        {
          key: "Access-Control-Allow-Headers",
          value: "Content-Type",
        },
        {
          // Cache for 1 hour
          key: "Cache-Control",
          value: "public, max-age=3600, must-revalidate",
        },
        {
          // Prevent MIME-type sniffing
          key: "X-Content-Type-Options",
          value: "nosniff",
        },
        {
          key: "Content-Type",
          value: "application/javascript; charset=utf-8",
        },
      ],
    },
  ],
  skipTrailingSlashRedirect: true,
};

// Next.js calls this with the phase; only `next dev` gets Request Insights.
export default function hubNextConfig(phase: string): NextConfig {
  return withEndatix({
    ...nextConfig,
    experimental: {
      ...nextConfig.experimental,
      ...resolveRequestInsights(phase),
    },
  });
}
