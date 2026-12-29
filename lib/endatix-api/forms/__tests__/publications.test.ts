import { beforeEach, expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";
import {
  ApiErrorType,
  isPreconditionFailed,
  isPreconditionRequired,
} from "../../shared/api-result";
import { staleDraft } from "../drafts";
import { publicationUnavailable, runningPublicationId } from "../publications";

const baseUrl = "https://example.test/api";
const { forms } = new EndatixApi("session", { baseUrl });
const fetchMock = vi.fn<typeof fetch>();
const formId = "9007199254740993";
const publicationId = "9007199254740999";
const version = "9007199254740995";
const baselineToken = "a".repeat(64);

const queued = {
  id: publicationId,
  formId,
  draftVersion: version,
  status: "queued",
  requestedAt: "2026-12-22T10:00:00Z",
  committedAt: null,
  completedAt: null,
  definitionId: null,
  definitionNumber: null,
  outcome: null,
  findings: null,
  failureReason: null,
  mode: "publish",
  baselineToken: null,
};

const warning = {
  key: "reporting/compile-limit:Columns",
  code: "reporting/compile-limit",
  severity: "warning",
  blocking: false,
  requiresAck: true,
  message: "The form produces more report columns than the limit.",
  path: { page: null, element: null, choice: null, property: null },
  data: { kind: "Columns", actual: 1200, limit: 1000 },
  origin: "server",
  reviewToken: "v3/Case:δ+=!",
};

const checkRun = {
  ...queued,
  mode: "check",
  status: "checked",
  completedAt: "2026-12-22T10:00:02Z",
  findings: {
    draftVersion: version,
    baselineToken: null,
    contentHash: "b".repeat(64),
    outcome: "warn",
    findings: [warning],
  },
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

function reply(body: unknown, status = 200, headers?: HeadersInit) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status, headers }));
}

function lastRequest() {
  const [url, init] = fetchMock.mock.lastCall ?? [];
  const headers = new Headers(init?.headers);
  return {
    url,
    method: init?.method,
    body: init?.body,
    ifMatch: headers.get("If-Match"),
    baseline: headers.get("If-Draft-Baseline"),
  };
}

const publications = `${baseUrl}/forms/${formId}/publications`;

const calls = [
  ["start", () => forms.publications.start(formId, version)],
  ["check", () => forms.publications.check(formId, version)],
  ["latest check", () => forms.publications.latestCheck(formId, version)],
  ["get", () => forms.publications.get(formId, publicationId)],
] as const;

const versionedCalls = calls.slice(0, 3);

it.each([
  ["the unfinished publication", () => Response.json(queued), queued],
  ["none", () => new Response(null, { status: 204 }), null],
])("finds %s", async (_, response, data) => {
  // Arrange
  fetchMock.mockResolvedValueOnce(response());

  // Act
  const result = await forms.publications.running(formId);

  // Assert
  expect(result).toEqual({ success: true, data });
  expect(lastRequest()).toMatchObject({
    url: `${publications}/running`,
    method: "GET",
  });
});

it("starts a publication of the observed draft with only its version", async () => {
  // Arrange
  reply(queued, 202);

  // Act
  const result = await forms.publications.start(formId, version);

  // Assert
  expect(result).toEqual({ success: true, data: queued });
  expect(lastRequest()).toEqual({
    url: publications,
    method: "POST",
    body: "{}",
    ifMatch: `"${version}"`,
    baseline: null,
  });
});

it("sends the reviewed warnings and the note as given", async () => {
  // Arrange
  const choices = {
    partials: { policy: "keep_all" },
    acknowledgedFindingProofs: [
      { key: warning.key, reviewToken: warning.reviewToken },
    ],
    note: "Approved",
  } as const;
  reply(queued, 202);

  // Act
  await forms.publications.start(formId, version, choices);

  // Assert
  expect(lastRequest().body).toBe(JSON.stringify(choices));
});

it("never turns a start into a check, whatever else the choices carry", async () => {
  // Arrange
  const wider = { note: "Approved", mode: "check", refresh: true };
  reply(queued, 202);

  // Act
  await forms.publications.start(formId, version, wider);

  // Assert
  expect(lastRequest().body).toBe('{"note":"Approved"}');
});

it.each([
  [undefined, '{"mode":"check","refresh":false}'],
  [{ refresh: true }, '{"mode":"check","refresh":true}'],
])("starts a check run with %j", async (options, body) => {
  // Arrange
  reply({ ...queued, mode: "check" }, 202);

  // Act
  const result = await forms.publications.check(formId, version, options);

  // Assert
  expect(result).toMatchObject({ success: true, data: { mode: "check" } });
  expect(lastRequest()).toEqual({
    url: publications,
    method: "POST",
    body,
    ifMatch: `"${version}"`,
    baseline: null,
  });
});

it("reads the latest check of the observed draft with each warning's review token", async () => {
  // Arrange
  reply(checkRun);

  // Act
  const result = await forms.publications.latestCheck(formId, version);

  // Assert
  expect(result).toEqual({ success: true, data: checkRun });
  expect(lastRequest()).toEqual({
    url: `${publications}/latest-check`,
    method: "GET",
    body: undefined,
    ifMatch: `"${version}"`,
    baseline: null,
  });
});

it("reads one publication without a version", async () => {
  // Arrange
  const completed = {
    ...queued,
    status: "completed",
    committedAt: "2026-12-22T10:00:01Z",
    completedAt: "2026-12-22T10:00:02Z",
    definitionId: "9007199254741001",
    definitionNumber: "9007199254741003",
    outcome: "published",
  };
  reply(completed);

  // Act
  const result = await forms.publications.get(formId, publicationId);

  // Assert
  expect(result).toEqual({ success: true, data: completed });
  expect(lastRequest()).toEqual({
    url: `${publications}/${publicationId}`,
    method: "GET",
    body: undefined,
    ifMatch: null,
    baseline: null,
  });
});

it("names the baseline of a version-zero draft on every versioned call", async () => {
  // Arrange
  const observed = { version: "0", baselineToken };

  // Act & Assert
  for (const call of [
    () => forms.publications.start(formId, observed),
    () => forms.publications.check(formId, observed),
    () => forms.publications.latestCheck(formId, observed),
  ]) {
    reply({ ...queued, draftVersion: "0", baselineToken });

    expect((await call()).success).toBe(true);
    expect(lastRequest()).toMatchObject({
      ifMatch: '"0"',
      baseline: baselineToken,
    });
  }
});

it.each(calls)("refuses a %s reply without an id", async (_, call) => {
  // Arrange
  reply({ ...queued, id: undefined });

  // Act & Assert
  expect(await call()).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it.each([
  ["status", { status: "paused" }],
  ["mode", { mode: "preview" }],
  ["outcome", { outcome: "skipped" }],
  [
    "check outcome",
    { findings: { ...checkRun.findings, outcome: "inconclusive" } },
  ],
])("reads a publication whose %s is newer than the Hub", async (_, newer) => {
  // Arrange
  const publication = { ...queued, ...newer };
  reply(publication);

  // Act
  const result = await forms.publications.get(formId, publicationId);

  // Assert
  expect(result).toEqual({ success: true, data: publication });
});

it.each([
  ["no status", { status: undefined }],
  ["a numeric status", { status: 3 }],
  ["no mode", { mode: undefined }],
  ["a numeric outcome", { outcome: 1 }],
  ["a malformed baseline token", { baselineToken: "opaque" }],
  ["a numeric definition number", { definitionNumber: 5 }],
  ["a numeric draft version", { draftVersion: 18 }],
])("refuses a publication with %s", async (_, wrong) => {
  // Arrange
  reply({ ...queued, ...wrong });

  // Act & Assert
  expect(await forms.publications.get(formId, publicationId)).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it("names the publication to follow when one is already in progress", async () => {
  // Arrange
  reply(
    { status: 409, errorCode: "publication_in_progress", publicationId },
    409,
  );

  // Act
  const result = await forms.publications.start(formId, version);

  // Assert
  expect(runningPublicationId(result)).toBe(publicationId);
});

it("names no running publication for another conflict or a success", async () => {
  // Arrange & Act
  reply(
    { status: 409, errorCode: "submission_exists", submissionId: "7" },
    409,
  );
  const conflict = await forms.publications.start(formId, version);
  reply(queued, 202);
  const started = await forms.publications.start(formId, version);

  // Assert
  expect(runningPublicationId(conflict)).toBeUndefined();
  expect(runningPublicationId(started)).toBeUndefined();
});

it.each(versionedCalls)(
  "keeps the current draft of a stale %s",
  async (_, call) => {
    // Arrange
    const draft = {
      version: "9007199254740997",
      jsonData: '{"title":"Newer"}',
      contentHash: "c".repeat(64),
      hasUnpublishedChanges: true,
      recordsSinceSnapshot: 0,
    };
    reply({ status: 412, version: draft.version, draft }, 412, {
      ETag: `"${draft.version}"`,
    });

    // Act
    const result = await call();

    // Assert
    expect(isPreconditionFailed(result)).toBe(true);
    expect(staleDraft(result)).toEqual(draft);
  },
);

it.each(versionedCalls)(
  "reports a missing baseline on %s as a missing precondition",
  async (_, call) => {
    // Arrange
    reply({ status: 428, title: "Precondition required" }, 428);

    // Act & Assert
    expect(isPreconditionRequired(await call())).toBe(true);
  },
);

it.each(["publication_busy", "draft_busy"])(
  "says when to retry after %s",
  async (code) => {
    // Arrange
    reply({ status: 503, errorCode: code }, 503, { "Retry-After": "1" });

    // Act
    const result = await forms.publications.start(formId, version);

    // Assert
    expect(publicationUnavailable(result)).toEqual({ code, retryAfter: 1 });
  },
);

it("gives no retry time when the start was not confirmed", async () => {
  // Arrange
  reply({ status: 503, errorCode: "publication_unconfirmed" }, 503);

  // Act
  const result = await forms.publications.start(formId, version);

  // Assert
  expect(publicationUnavailable(result)).toEqual({
    code: "publication_unconfirmed",
  });
});

it("reads no publication refusal from a success, another 503 or another status", async () => {
  // Arrange & Act
  const results = [];
  for (const [body, status] of [
    [queued, 202],
    [{ status: 503, title: "Service unavailable" }, 503],
    [{ status: 500, errorCode: "publication_busy" }, 500],
  ] as const) {
    reply(body, status);
    results.push(await forms.publications.start(formId, version));
  }

  // Assert
  expect(results.map((result) => publicationUnavailable(result))).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

it("refuses malformed ids, versions and baselines before calling the API", async () => {
  // Arrange & Act
  const results = await Promise.all([
    forms.publications.start("bad", version),
    forms.publications.start(formId, "0"),
    forms.publications.check(formId, "*"),
    forms.publications.latestCheck(formId, { version: "0" }),
    forms.publications.get("bad", publicationId),
    forms.publications.get(formId, "../drafts"),
  ]);

  // Assert
  for (const result of results) {
    expect(result).toMatchObject({
      success: false,
      error: { type: ApiErrorType.ValidationError },
    });
  }
  expect(fetchMock).not.toHaveBeenCalled();
});
