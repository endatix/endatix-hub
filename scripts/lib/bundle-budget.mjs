// Per-route client JavaScript against bundle-budget.json (endatix-hub#1636). The sizes come
// from `next analyze export`, the documented JSON Lines view of a `next build --analyze`.

const SCHEMA_VERSION = 1;
const CLIENT_JS = /^\[client-fs\]\/_next\/static\/.+\.js$/;
// bootstrap and render_dependent load with the route; async is a dynamic import.
const INITIAL_KINDS = new Set(["bootstrap", "render_dependent"]);
const KNOWN_KINDS = new Set([...INITIAL_KINDS, "async"]);

// A limit sits this far above what main measured when it was re-baselined, so a small
// shared-code change and the few bytes gzip varies by CPU (up to 19 per route between macOS
// arm64 and the Linux runner) do not fail a route.
export const DEFAULT_HEADROOM = 0.02;
// A route within this many bytes of main counts as the same size, so gzip noise between a
// local build and the runner stays out of the Changed table.
export const SAME_BYTES = 100;
const METRICS = ["initial", "total"];

// Locale-independent, so the budget file has the same order on every machine.
const byCodePoint = (a, b) => (a < b ? -1 : Number(a > b));

/**
 * Reads export records into each route's client JavaScript files: `initial` loads with the
 * route, `total` adds its dynamic imports. Throws on an export shape this check does not know,
 * so a Next.js upgrade cannot silently drop chunks from the count.
 * @param {AsyncIterable<string>} lines
 * @returns {Promise<Map<string, { initial: Set<string>, total: Set<string> }>>}
 */
export async function readRouteFiles(lines) {
  const routes = new Map();
  let meta;
  for await (const line of lines) {
    if (!line) continue;
    const record = JSON.parse(line);
    if (record.type === "meta") meta = checkMeta(record);
    else if (!meta)
      throw new Error("next analyze export has no meta record first");
    if (record.type === "route") routes.set(record.route, routeFiles(record));
    if (record.type === "group") addGroup(routes.get(record.route), record);
  }
  if (routes.size === 0)
    throw new Error("next analyze export listed no routes");
  return routes;
}

function checkMeta(meta) {
  if (meta.schema_version !== SCHEMA_VERSION) {
    throw new Error(
      `next analyze export has schema_version ${meta.schema_version}; this check reads ${SCHEMA_VERSION}`,
    );
  }
  return meta;
}

// Without its chunk groups a route would count as shipping no client JavaScript.
function routeFiles(route) {
  if (route.coverage?.groups !== "exact") {
    throw new Error(
      `next analyze export: ${route.route} has chunk groups "${route.coverage?.groups}", not "exact"`,
    );
  }
  return { initial: new Set(), total: new Set() };
}

function addGroup(files, group) {
  if (!files) {
    throw new Error(
      `next analyze export has a chunk group of unknown route "${group.route}"`,
    );
  }
  if (!KNOWN_KINDS.has(group.kind)) {
    throw new Error(
      `next analyze export has chunk group kind "${group.kind}"; this check knows ${[...KNOWN_KINDS].join(", ")}`,
    );
  }
  for (const output of group.outputs.filter((name) => CLIENT_JS.test(name))) {
    files.total.add(output);
    if (INITIAL_KINDS.has(group.kind)) files.initial.add(output);
  }
}

/**
 * Sizes each route's files, counting a file shared by several chunk groups once.
 * @param {Map<string, { initial: Set<string>, total: Set<string> }>} routes
 * @param {(file: string) => number} sizeOf gzipped bytes of one export filename
 */
export function measureRoutes(routes, sizeOf) {
  const sum = (files) =>
    [...files].reduce((bytes, file) => bytes + sizeOf(file), 0);
  const measured = {};
  for (const [route, files] of routes) {
    if (files.total.size > 0)
      measured[route] = {
        initial: sum(files.initial),
        total: sum(files.total),
      };
  }
  return measured;
}

/**
 * One row per route and metric. A route fails when it is over its limit, when it shrank by more
 * than the headroom below what main measured (the limit would hide that gain until someone
 * re-baselines), or when the budget and the build disagree on which routes exist.
 * @param {Record<string, any>} budget bundle-budget.json routes
 * @param {Record<string, { initial: number, total: number }>} measured this build
 * @param {number} headroom
 */
export function compareToBudget(budget, measured, headroom = DEFAULT_HEADROOM) {
  const routes = [
    ...new Set([...Object.keys(budget), ...Object.keys(measured)]),
  ].sort(byCodePoint);
  const rows = routes.flatMap((route) =>
    METRICS.map((metric) =>
      compareRow(
        route,
        metric,
        budget[route]?.[metric],
        budget[route]?.main?.[metric],
        measured[route]?.[metric],
        headroom,
      ),
    ),
  );
  return { rows, passed: rows.every((row) => !row.failed), headroom };
}

function compareRow(route, metric, limit, main, head, headroom) {
  const row = { route, metric, budget: limit, main, head };
  if (limit === undefined) return { ...row, status: "new", failed: true };
  if (head === undefined) return { ...row, status: "removed", failed: true };
  const status = statusOf(head, limit, main, headroom);
  return {
    ...row,
    status,
    failed: FAILING.has(status),
  };
}

const FAILING = new Set(["over", "shrank", "unbaselined"]);

function statusOf(head, limit, main, headroom) {
  if (head > limit) return "over";
  if (main === undefined) return "unbaselined";
  if (head < main * (1 - headroom)) return "shrank";
  return Math.abs(head - main) <= SAME_BYTES ? "same" : "within";
}

/**
 * The budget a build earns when re-baselined: every route's `main` is what this build measured
 * and its limit is that plus the headroom, rounded up. New routes are added and gone ones
 * dropped; a limit goes down as readily as up, so run it on main, never on a PR that grew a route.
 * @param {Record<string, { initial: number, total: number }>} measured
 * @param {number} headroom
 */
export function rebaseline(measured, headroom = DEFAULT_HEADROOM) {
  const limit = (bytes) => Math.ceil(bytes * (1 + headroom));
  return Object.fromEntries(
    Object.entries(measured).map(([route, { initial, total }]) => [
      route,
      {
        initial: limit(initial),
        total: limit(total),
        main: { initial, total },
      },
    ]),
  );
}

/**
 * The safe re-baseline for a PR: a metric that is smaller than main by more than gzip noise
 * comes down to this build (limit included), a new route is added, a gone one dropped, and
 * nothing goes up. A route the PR grew keeps its limit: raising one is a hand edit.
 * @param {Record<string, any>} budget bundle-budget.json routes
 * @param {Record<string, { initial: number, total: number }>} measured
 * @param {number} headroom
 */
export function shrinkOnly(budget, measured, headroom = DEFAULT_HEADROOM) {
  const fresh = rebaseline(measured, headroom);
  return Object.fromEntries(
    Object.entries(fresh).map(([route, next]) => {
      const current = budget[route];
      if (!current) return [route, next];
      const entry = { main: {} };
      for (const metric of METRICS) {
        const main = current.main?.[metric];
        const lowered =
          main === undefined || next.main[metric] < main - SAME_BYTES;
        entry[metric] = lowered
          ? Math.min(current[metric], next[metric])
          : current[metric];
        entry.main[metric] = lowered ? next.main[metric] : main;
      }
      return [route, entry];
    }),
  );
}

/** The budget file: routes sorted, one per line, so a raise or a cut is a one-line diff. */
export function formatBudget(routes, headroom = DEFAULT_HEADROOM) {
  const lines = Object.keys(routes)
    .sort(byCodePoint)
    .map((route) => {
      const { initial, total, main } = routes[route];
      return `    ${JSON.stringify(route)}: { "initial": ${initial}, "total": ${total}, "main": { "initial": ${main.initial}, "total": ${main.total} } }`;
    });
  return `{\n  "headroom": ${headroom},\n  "routes": {\n${lines.join(",\n")}\n  }\n}\n`;
}

const STATUS_LABELS = {
  same: "✅ same as main",
  within: "✅ within limit",
  over: "❌ over limit",
  shrank:
    "❌ smaller than main: run `pnpm bundle-budget:rebaseline --shrink-only`",
  unbaselined: "❌ no `main` size: re-baseline",
  new: "❌ not in the budget",
  removed: "❌ route is gone",
};

const number = new Intl.NumberFormat("en-US");

/** The headroom as a percentage, without float noise (0.07 is "7%", not "7.000000000000001%"). */
export function formatHeadroom(headroom) {
  return `${Number((headroom * 100).toFixed(2))}%`;
}

/**
 * Why a full re-baseline must not run here, or undefined on a clean main. It raises limits too,
 * so only a clean main gives numbers worth committing; bundle-budget.json itself may be changed.
 * @param {string} branch `git branch --show-current`
 * @param {string} porcelain `git status --porcelain`
 */
export function rebaselineRefusal(branch, porcelain) {
  const dirty = porcelain
    .split("\n")
    .filter((line) => line.trim() && !line.endsWith("bundle-budget.json"));
  if (branch !== "main")
    return `Refusing a full re-baseline on "${branch}": it measures main only.`;
  if (dirty.length > 0)
    return `Refusing a full re-baseline on a dirty tree (${dirty.length} changed files).`;
  return undefined;
}

const format = (bytes) => (bytes === undefined ? "—" : number.format(bytes));

/** Head against main's last measured size, so a reviewer sees whether the PR or old drift moved it. */
function formatChange(row) {
  if (row.main === undefined || row.head === undefined) return "—";
  const delta = row.head - row.main;
  const sign = delta > 0 ? "+" : "";
  const percent = ((delta / row.main) * 100).toFixed(1);
  return `${sign}${number.format(delta)} (${sign}${percent}%)`;
}

function table(rows) {
  return [
    "| Route | JS | Limit | Main (last re-baseline) | Head | Head vs main | Status |",
    "|---|---|---:|---:|---:|---:|---|",
    ...rows.map(
      (row) =>
        `| \`${row.route}\` | ${row.metric} | ${format(row.budget)} | ${format(row.main)} | ${format(row.head)} | ${formatChange(row)} | ${STATUS_LABELS[row.status]} |`,
    ),
  ].join("\n");
}

/** Markdown for $GITHUB_STEP_SUMMARY: the verdict, changed rows, then every route collapsed. */
export function renderSummary({ rows, passed, headroom }) {
  const failed = rows.filter((row) => row.failed).length;
  const verdict = passed
    ? `✅ ${rows.length} of ${rows.length} checks passed.`
    : `❌ ${failed} of ${rows.length} checks failed.`;
  const changed = rows
    .filter((row) => row.status !== "same")
    .sort((a, b) => Number(b.failed) - Number(a.failed));
  const routes = new Set(rows.map((row) => row.route)).size;
  return [
    "## Client bundle budget",
    "",
    verdict,
    "",
    "Gzipped bytes of client JavaScript per route, from `next analyze export`, against `bundle-budget.json`. " +
      "**initial** loads with the route; **total** adds its dynamic imports. **Main (last re-baseline)** is the size main measured then, not main today; " +
      `the limit is that plus ${formatHeadroom(headroom)}. A route fails when it is over its limit, or when it is more than ${formatHeadroom(headroom)} smaller than main and the budget was not re-baselined.`,
    ...(changed.length > 0 ? ["", "### Changed", "", table(changed)] : []),
    "",
    `<details><summary>All ${routes} routes</summary>`,
    "",
    table(rows),
    "",
    "</details>",
    "",
  ].join("\n");
}
