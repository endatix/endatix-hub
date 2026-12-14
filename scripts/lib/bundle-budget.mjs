// Per-route client JavaScript against bundle-budget.json (endatix-hub#1636). The sizes come
// from `next analyze export`, the documented JSON Lines view of a `next build --analyze`.

const SCHEMA_VERSION = 1;
const CLIENT_JS = /^\[client-fs\]\/_next\/static\/.+\.js$/;
// bootstrap and render_dependent load with the route; async is a dynamic import.
const INITIAL_KINDS = new Set(["bootstrap", "render_dependent"]);
const KNOWN_KINDS = new Set([...INITIAL_KINDS, "async"]);

export const MAX_GROWTH_BYTES = 20_000;
export const MAX_GROWTH_RATIO = 0.05;
// Node's zlib picks CPU-specific code paths, so the same chunk gzips a few bytes apart on
// different machines (up to 19 bytes per route between macOS arm64 and the Linux runner).
export const GZIP_NOISE_BYTES = 1_000;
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
 * One row per route and metric. A route fails when it grows by more than 20 kB or 5%, when it
 * shrank by more than gzip noise (the budget only goes down, in the PR that earns it), or when the budget and the build
 * disagree on which routes exist.
 * `base` is main's last measured sizes (endatix-hub#1689). Main's push run is report-only, so
 * main can sit over a line; growth is then measured from main's size, so a PR pays only for
 * its own. The shrank rule still reads the committed line.
 */
export function compareToBudget(budget, measured, base = {}) {
  const routes = [
    ...new Set([...Object.keys(budget), ...Object.keys(measured)]),
  ].sort(byCodePoint);
  const rows = routes.flatMap((route) =>
    METRICS.map((metric) =>
      compareRow(
        route,
        metric,
        budget[route]?.[metric],
        measured[route]?.[metric],
        base[route]?.[metric],
      ),
    ),
  );
  return { rows, passed: rows.every((row) => !row.failed) };
}

function compareRow(route, metric, budget, head, main) {
  const row = { route, metric, budget, head, main };
  if (budget === undefined) return { ...row, status: "new", failed: true };
  if (head === undefined) return { ...row, status: "removed", failed: true };
  const reference = main !== undefined && main > budget ? main : budget;
  const delta = head - reference;
  const over = delta > MAX_GROWTH_BYTES || delta > reference * MAX_GROWTH_RATIO;
  const status = over ? "over" : statusOfRow(head, budget, reference, delta);
  return {
    ...row,
    reference,
    delta,
    status,
    failed: status === "over" || status === "shrank",
  };
}

function statusOfRow(head, budget, reference, delta) {
  if (budget - head > GZIP_NOISE_BYTES) return "shrank";
  if (reference > budget && -delta > GZIP_NOISE_BYTES) return "below-main";
  return statusOfDelta(delta);
}

function statusOfDelta(delta) {
  if (delta === 0) return "same";
  if (Math.abs(delta) <= GZIP_NOISE_BYTES) return "noise";
  return delta > 0 ? "grew" : "shrank";
}

/**
 * The budget this build earns: a route that shrank by more than gzip noise comes down to its
 * size, a new route gets its size, a gone route is dropped. No route goes up: raising a budget
 * is a hand edit of its line, visible in review.
 */
export function lowerBudget(budget, measured) {
  const lowered = (route, metric) => {
    const current = budget[route]?.[metric];
    const head = measured[route][metric];
    if (current === undefined) return head;
    return current - head > GZIP_NOISE_BYTES ? head : current;
  };
  return Object.fromEntries(
    Object.keys(measured).map((route) => [
      route,
      { initial: lowered(route, "initial"), total: lowered(route, "total") },
    ]),
  );
}

/** The budget file: routes sorted, one per line, so a raise or a cut is a one-line diff. */
export function formatBudget(measured) {
  const lines = Object.keys(measured)
    .sort(byCodePoint)
    .map(
      (route) =>
        `    ${JSON.stringify(route)}: { "initial": ${measured[route].initial}, "total": ${measured[route].total} }`,
    );
  return `{\n  "routes": {\n${lines.join(",\n")}\n  }\n}\n`;
}

const STATUS_LABELS = {
  same: "✅ on budget",
  grew: "✅ within limit",
  noise: "✅ on budget (gzip noise)",
  over: "❌ over budget",
  shrank: "❌ smaller: lower the budget",
  "below-main": "✅ smaller than main",
  new: "❌ not in the budget",
  removed: "❌ route is gone",
};

const number = new Intl.NumberFormat("en-US");

function formatChange(row) {
  if (row.delta === undefined) return "—";
  const sign = row.delta > 0 ? "+" : "";
  const percent = ((row.delta / (row.reference ?? row.budget)) * 100).toFixed(
    1,
  );
  return `${sign}${number.format(row.delta)} (${sign}${percent}%)`;
}

function table(rows) {
  const format = (bytes) => (bytes === undefined ? "—" : number.format(bytes));
  // The Main column appears only when main's last run was read.
  const withMain = rows.some((row) => row.main !== undefined);
  const main = (row) => (withMain ? ` ${format(row.main)} |` : "");
  return [
    `| Route | JS | Budget |${withMain ? " Main |" : ""} Head | Change | Status |`,
    `|---|---|---:|${withMain ? "---:|" : ""}---:|---:|---|`,
    ...rows.map(
      (row) =>
        `| \`${row.route}\` | ${row.metric} | ${format(row.budget)} |${main(row)} ${format(row.head)} | ${formatChange(row)} | ${STATUS_LABELS[row.status]} |`,
    ),
  ].join("\n");
}

/** Markdown for $GITHUB_STEP_SUMMARY: the verdict, changed rows, then every route collapsed. */
export function renderSummary({ rows, passed }, { baseNote } = {}) {
  const failed = rows.filter((row) => row.failed).length;
  const verdict = passed
    ? `✅ ${rows.length} of ${rows.length} checks passed.`
    : `❌ ${failed} of ${rows.length} checks failed.`;
  const changed = rows
    .filter((row) => row.status !== "same" && row.status !== "noise")
    .sort((a, b) => Number(b.failed) - Number(a.failed));
  const routes = new Set(rows.map((row) => row.route)).size;
  return [
    "## Client bundle budget",
    "",
    verdict,
    "",
    "Gzipped bytes of client JavaScript per route, from `next analyze export`, against `bundle-budget.json`. " +
      "**initial** loads with the route; **total** adds its dynamic imports. A route fails when it grows by more " +
      `than ${number.format(MAX_GROWTH_BYTES)} bytes or ${MAX_GROWTH_RATIO * 100}%, or when it got smaller by more than ${number.format(GZIP_NOISE_BYTES)} bytes and the budget did not come down.`,
    ...(baseNote ? ["", baseNote] : []),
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
