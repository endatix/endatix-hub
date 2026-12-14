import { execFileSync, spawn } from "node:child_process";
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
  shrinkOnly,
  renderSummary,
} from "./lib/bundle-budget.mjs";

// Checks each route's gzipped client JavaScript against bundle-budget.json (endatix-hub#1636).
// Run after `pnpm build:analyze`:
//   node scripts/bundle-budget.mjs                 check, exit 1 on a failing route
//   node scripts/bundle-budget.mjs --write         also write the budget this build earns to
//                                                  .next/diagnostics/bundle-budget.json (CI uploads it)
//   node scripts/bundle-budget.mjs --rebaseline    reset every limit from this build, in place
//   node scripts/bundle-budget.mjs --shrink-only  lower only the routes that shrank, in place;
//                                                  safe in a PR, never raises a limit
//   ... --headroom 0.03                            with a different headroom (default 2%)
// `pnpm bundle-budget:rebaseline [--shrink-only]` builds first. A full --rebaseline refuses a dirty
// tree or a branch other than main without --force: its limits go up as well as down. Prefer the
// Linux runner's numbers: `gh run download <bundle-budget run> -n bundle-budget` and copy the file
// to bundle-budget.json (a local macOS build differs by a few bytes per route).

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const budgetFile = join(root, "bundle-budget.json");
const earnedBudgetFile = join(root, ".next/diagnostics/bundle-budget.json");
const { values } = parseArgs({
  options: {
    write: { type: "boolean" },
    rebaseline: { type: "boolean" },
    "shrink-only": { type: "boolean" },
    force: { type: "boolean" },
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
if (values["shrink-only"]) {
  const next = shrinkOnly(stored.routes ?? {}, measured, headroom);
  writeFileSync(budgetFile, formatBudget(next, headroom));
  console.log("Lowered the routes that shrank in bundle-budget.json.");
  process.exitCode = 0;
} else if (values.rebaseline) {
  const problem = values.force ? undefined : rebaselineRefusal();
  if (problem) {
    console.error(`${problem}\nRe-run with --force, or use --shrink-only.`);
    process.exitCode = 1;
  } else {
    writeFileSync(budgetFile, earned);
    console.log(
      `Re-baselined bundle-budget.json at ${headroom * 100}% headroom.`,
    );
    process.exitCode = 0;
  }
} else process.exitCode = result.passed ? 0 : 1;

/** A full re-baseline raises limits too, so only a clean main gives numbers worth committing. */
function rebaselineRefusal() {
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const branch = git("branch", "--show-current");
  const dirty = git("status", "--porcelain")
    .split("\n")
    .filter((line) => line && !line.endsWith("bundle-budget.json"));
  if (branch !== "main")
    return `Refusing a full re-baseline on "${branch}": it measures main only.`;
  if (dirty.length > 0)
    return `Refusing a full re-baseline on a dirty tree (${dirty.length} changed files).`;
}
