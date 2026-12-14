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
  lowerBudget,
  measureRoutes,
  readRouteFiles,
  renderSummary,
} from "./lib/bundle-budget.mjs";

// Checks each route's gzipped client JavaScript against bundle-budget.json (endatix-hub#1636).
// Run after `pnpm build:analyze`:
//   node scripts/bundle-budget.mjs           check, exit 1 on a failing route
//   node scripts/bundle-budget.mjs --write   also write the budget this build earns to
//                                            .next/diagnostics/bundle-budget.json and its
//                                            measured sizes to .next/diagnostics/bundle-sizes.json
//   node scripts/bundle-budget.mjs --base <bundle-sizes.json>
//                                            measure growth from main's last run where main is
//                                            over a budget line (endatix-hub#1689)
// The written budget only lowers routes that shrank and adds or drops routes; CI uploads it as an
// artifact to commit. Raising a budget is a hand edit of its line in bundle-budget.json.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const budgetFile = join(root, "bundle-budget.json");
const earnedBudgetFile = join(root, ".next/diagnostics/bundle-budget.json");
const sizesFile = join(root, ".next/diagnostics/bundle-sizes.json");
const { values } = parseArgs({
  options: { write: { type: "boolean" }, base: { type: "string" } },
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
  const exited = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  const reading = readRouteFiles(
    createInterface({ input: child.stdout, crlfDelay: Infinity }),
  );
  // The export's exit code comes first: a failed or partial export explains a parse error.
  const [code, routes] = await Promise.allSettled([exited, reading]);
  if (code.status === "rejected" || code.value !== 0) {
    const cause = code.reason ?? "exit " + code.value;
    throw new Error(
      `next analyze export failed (${cause}); run \`pnpm build:analyze\` first`,
    );
  }
  if (routes.status === "rejected") throw routes.reason;
  return routes.value;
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
const budget = existsSync(budgetFile)
  ? JSON.parse(readFileSync(budgetFile, "utf8")).routes
  : {};
const base =
  values.base && existsSync(values.base)
    ? JSON.parse(readFileSync(values.base, "utf8")).routes
    : undefined;
const baseNote = base
  ? "Growth is measured from main's last run where main is over a budget line (the Main column)."
  : process.env.BUNDLE_BUDGET_NO_BASE;
const result = compareToBudget(budget, measured, base);
const nextStep =
  process.env.BUNDLE_BUDGET_HINT && !result.passed
    ? `${process.env.BUNDLE_BUDGET_HINT}\n`
    : "";
const summary = renderSummary(result, { baseNote }) + nextStep;

console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
if (values.write) {
  writeFileSync(earnedBudgetFile, formatBudget(lowerBudget(budget, measured)));
  writeFileSync(sizesFile, formatBudget(measured));
}
process.exitCode = result.passed ? 0 : 1;
