import { spawn } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import {
  compareToBudget,
  formatBudget,
  measureRoutes,
  readRouteFiles,
  renderSummary,
} from "./lib/bundle-budget.mjs";

// Checks each route's gzipped client JavaScript against bundle-budget.json (endatix-hub#1636).
// Run after `pnpm build:analyze`:
//   node scripts/bundle-budget.mjs                      check, exit 1 on a failing route
//   node scripts/bundle-budget.mjs --write <file>       also write this build's sizes as a budget
// CI writes the new budget to an artifact; commit it to lower (or, in review, raise) a budget.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({
  options: {
    budget: { type: "string", default: join(root, "bundle-budget.json") },
    write: { type: "string" },
  },
});

/** Streams `next analyze export` (the last analyze build's data) line by line. */
async function exportedRoutes() {
  const child = spawn(
    join(root, "node_modules/.bin/next"),
    ["analyze", "export"],
    {
      cwd: root,
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const exited = new Promise((resolve) => child.on("close", resolve));
  const routes = await readRouteFiles(
    createInterface({ input: child.stdout, crlfDelay: Infinity }),
  );
  const code = await exited;
  if (code !== 0)
    throw new Error(
      `next analyze export exited with ${code}; run \`pnpm build:analyze\` first`,
    );
  return routes;
}

// Routes share most chunks: gzip each file once.
const gzipped = new Map();

/** "[client-fs]/_next/static/chunks/a.js" is .next/static/chunks/a.js on disk. */
function gzippedSize(exportName) {
  if (!gzipped.has(exportName)) {
    const file = join(
      root,
      ".next",
      exportName.replace(/^\[client-fs\]\/_next\//, ""),
    );
    gzipped.set(exportName, gzipSync(readFileSync(file)).length);
  }
  return gzipped.get(exportName);
}

const measured = measureRoutes(await exportedRoutes(), gzippedSize);
const budget = existsSync(values.budget)
  ? JSON.parse(readFileSync(values.budget, "utf8")).routes
  : {};
const result = compareToBudget(budget, measured);
const nextStep =
  process.env.BUNDLE_BUDGET_HINT && !result.passed
    ? `${process.env.BUNDLE_BUDGET_HINT}\n`
    : "";
const summary = renderSummary(result) + nextStep;

console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
if (values.write) writeFileSync(values.write, formatBudget(measured));
process.exitCode = result.passed ? 0 : 1;
