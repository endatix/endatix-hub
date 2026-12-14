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
  DEFAULT_HEADROOM,
  compareToBudget,
  formatBudget,
  measureRoutes,
  readRouteFiles,
  rebaseline,
  renderSummary,
} from "./lib/bundle-budget.mjs";

// Checks each route's gzipped client JavaScript against bundle-budget.json (endatix-hub#1636).
// Run after `pnpm build:analyze`:
//   node scripts/bundle-budget.mjs                 check, exit 1 on a failing route
//   node scripts/bundle-budget.mjs --write         also write the budget this build earns to
//                                                  .next/diagnostics/bundle-budget.json (CI uploads it)
//   node scripts/bundle-budget.mjs --rebaseline    reset every limit from this build, in place
//   ... --headroom 0.03                            with a different headroom (default 2%)
// `pnpm bundle-budget:rebaseline` builds first and then re-baselines. Run it on a clean `main`
// (or a branch with no product change): a limit goes down or up to this build's size plus headroom.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const budgetFile = join(root, "bundle-budget.json");
const earnedBudgetFile = join(root, ".next/diagnostics/bundle-budget.json");
const { values } = parseArgs({
  options: {
    write: { type: "boolean" },
    rebaseline: { type: "boolean" },
    headroom: { type: "string" },
  },
});
const stored = existsSync(budgetFile)
  ? JSON.parse(readFileSync(budgetFile, "utf8"))
  : {};
const headroom = values.headroom
  ? Number(values.headroom)
  : (stored.headroom ?? DEFAULT_HEADROOM);
if (!Number.isFinite(headroom) || headroom < 0 || headroom >= 1)
  throw new Error(`--headroom must be a ratio from 0 to 1, got ${headroom}`);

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
const result = compareToBudget(stored.routes ?? {}, measured, headroom);
const nextStep =
  process.env.BUNDLE_BUDGET_HINT && !result.passed
    ? `${process.env.BUNDLE_BUDGET_HINT}\n`
    : "";
const summary = renderSummary(result) + nextStep;

console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
const earned = formatBudget(rebaseline(measured, headroom), headroom);
if (values.write) writeFileSync(earnedBudgetFile, earned);
if (values.rebaseline) {
  writeFileSync(budgetFile, earned);
  console.log(
    `Re-baselined bundle-budget.json at ${headroom * 100}% headroom.`,
  );
  process.exitCode = 0;
} else process.exitCode = result.passed ? 0 : 1;
