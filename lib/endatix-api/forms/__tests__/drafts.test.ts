import { beforeEach, expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";
import { ApiErrorType, isPreconditionFailed } from "../../shared/api-result";
import { staleDraft } from "../drafts";

const baseUrl = "https://example.test/api";
const { forms } = new EndatixApi("session", { baseUrl });
const fetchMock = vi.fn<typeof fetch>();
const formId = "9007199254740993";
const baselineToken = "a".repeat(64);
const draft = {
  version: "9007199254740995",
  jsonData: '{"title":"Draft"}',
  contentHash: "a".repeat(64),
  activeNumber: 5,
  hasUnpublishedChanges: true,
  lastModifiedAt: "2026-12-18T10:00:00Z",
  lastModifiedBy: { kind: "user", userId: "9007199254740997" },
  lastModifiedByName: "Ada Lovelace",
  recordsSinceSnapshot: 199,
  liveTargetToken: "c".repeat(64),
};

const batch = {
  saveNo: 8,
  clientSessionId: "editor",
  records: [
    { seq: 1, value: "first" },
    { seq: 1, value: "second" },
  ],
  jsonData: draft.jsonData,
  contentHash: draft.contentHash,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

function reply(body: unknown, status = 200, headers?: HeadersInit) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status, headers }));
}

function sentHeaders() {
  return new Headers(fetchMock.mock.lastCall?.[1]?.headers);
}

function expectRequest(path: string, method: string, version?: string) {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe(`${baseUrl}/forms/${path}`);
  expect(init?.method).toBe(method);
  expect(sentHeaders().get("If-Match")).toBe(
    version === undefined ? null : `"${version}"`,
  );
  return init?.body;
}

it("reads the draft with its version and journal cursor", async () => {
  reply(draft);

  const result = await forms.drafts.get(formId);

  expect(result).toEqual({ success: true, data: draft });
  expect(expectRequest(`${formId}/draft`, "GET")).toBeUndefined();
});

it("compares with the published form and keeps the ETag as sent", async () => {
  const comparison = {
    publishedNumber: 5,
    changes: [
      {
        kind: "added",
        path: "/pages/name:p1/elements/name:q2",
        after: { type: "text", name: "q2" },
        predecessorAfter: "name:q1",
      },
    ],
    publishedJson: '{"pages":[]}',
    draftJson: '{"pages":[{}]}',
    liveTargetToken: "e".repeat(64),
    baselineToken: null,
  };
  const eTag = `"${draft.version}"`;
  reply(comparison, 200, { ETag: eTag });

  const result = await forms.drafts.compare(formId);

  expect(result).toEqual({ success: true, data: { ...comparison, eTag } });
  expectRequest(`${formId}/draft/diff?against=published`, "GET");
});

it.each([
  ["a numeric version", { ...draft, version: 7 }],
  ["no journal cursor", { ...draft, recordsSinceSnapshot: undefined }],
  [
    "a live target token that is not 64-hex",
    { ...draft, liveTargetToken: "opaque" },
  ],
])("refuses a draft read with %s", async (_, body) => {
  reply(body);

  const result = await forms.drafts.get(formId);

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it("refuses a comparison without its list of changes", async () => {
  reply({ publishedNumber: 5 });

  const result = await forms.drafts.compare(formId);

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it("sends a comparison's quoted ETag back as the guarded discard's version", async () => {
  const liveTargetToken = "c".repeat(64);
  reply({ publishedNumber: 3, changes: [], liveTargetToken }, 200, {
    ETag: '"0"',
  });
  const comparison = await forms.drafts.compare(formId);
  if (!comparison.success) throw new Error("compare failed");
  reply(draft);

  await forms.drafts.discard(formId, {
    version: comparison.data.eTag,
    baselineToken,
    liveTarget: { publishedNumber: 3, liveTargetToken },
  });

  expect(sentHeaders().get("If-Match")).toBe('"0"');
  expect(sentHeaders().get("If-Draft-Baseline")).toBe(baselineToken);
  expect(sentHeaders().get("If-Live-Target")).toBe(liveTargetToken);
});

it("refuses a comparison without its ETag, the only Version it carries", async () => {
  reply({ publishedNumber: 3, changes: [] });

  const result = await forms.drafts.compare(formId);

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it("reports a comparison body that is not JSON", async () => {
  fetchMock.mockResolvedValueOnce(new Response("not json", { status: 200 }));

  const result = await forms.drafts.compare(formId);

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it.each([
  { version: "10", snapshots: undefined, nextVersion: "12", tail: 2 },
  {
    version: draft.version,
    snapshots: [{ afterRecord: 1, jsonData: '{"title":"first"}' }],
    nextVersion: "9007199254740998",
    tail: 1,
  },
])(
  "appends ordered records and supplied snapshots in one write at $version",
  async ({ version, snapshots, nextVersion, tail }) => {
    const request = snapshots ? { ...batch, snapshots } : batch;
    const ack = {
      version: nextVersion,
      contentHash: draft.contentHash,
      saveNo: 8,
      recordsSinceSnapshot: tail,
    };
    reply(ack);

    const result = await forms.drafts.append(formId, version, request);

    expect(result).toEqual({ success: true, data: ack });
    expect(expectRequest(`${formId}/draft`, "PATCH", version)).toBe(
      JSON.stringify(request),
    );
  },
);

it("replaces an unsaved draft with the observed baseline", async () => {
  const observed = { version: "0", baselineToken };
  reply({ ...draft, ...observed });

  const result = await forms.drafts.replace(formId, observed, draft.jsonData);

  expect(result).toEqual({ success: true, data: { ...draft, ...observed } });
  expect(sentHeaders().get("If-Draft-Baseline")).toBe(baselineToken);
  expect(expectRequest(`${formId}/draft`, "PUT", "0")).toBe(
    JSON.stringify({ jsonData: draft.jsonData }),
  );
});

it("sends the baseline on every version-zero write and omits it on a persisted head", async () => {
  const observed = { version: "0", baselineToken: "b".repeat(64) };
  const ack = {
    version: "1",
    contentHash: draft.contentHash,
    saveNo: 8,
    recordsSinceSnapshot: 2,
  };
  for (const [write, body] of [
    [() => forms.drafts.append(formId, observed, batch), ack],
    [() => forms.drafts.discard(formId, observed), draft],
  ] as const) {
    reply(body);
    expect((await write()).success).toBe(true);
    expect(sentHeaders().get("If-Match")).toBe('"0"');
    expect(sentHeaders().get("If-Draft-Baseline")).toBe(observed.baselineToken);
  }

  reply(draft);
  expect(
    (await forms.drafts.discard(formId, { ...observed, version: "8" })).success,
  ).toBe(true);

  expect(sentHeaders().has("If-Draft-Baseline")).toBe(false);
});

it.each([
  "0",
  { version: "0" },
  { version: "0", baselineToken: '"invalid"' },
  { version: "0", baselineToken: "A".repeat(64) },
])(
  "refuses a version-zero write without a 64-hex baseline before sending it: %j",
  async (observed) => {
    const result = await forms.drafts.replace(formId, observed, "{}");

    expect(result).toMatchObject({
      success: false,
      error: { type: ApiErrorType.ValidationError },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

it.each(["0", "9007199254740999"])(
  "sends the reviewed live target with the draft precondition at version %s",
  async (version) => {
    const liveTarget = {
      publishedNumber: 3,
      liveTargetToken: "d".repeat(64),
    };
    reply(draft);

    await forms.drafts.discard(formId, { version, baselineToken, liveTarget });

    expect(sentHeaders().get("If-Live-Target")).toBe(
      liveTarget.liveTargetToken,
    );
    expect(sentHeaders().get("If-Match")).toBe(`"${version}"`);
    expect(sentHeaders().get("If-Draft-Baseline")).toBe(
      version === "0" ? baselineToken : null,
    );
  },
);

it.each([
  { publishedNumber: 0, liveTargetToken: "e".repeat(64) },
  { publishedNumber: 1.5, liveTargetToken: "e".repeat(64) },
  { publishedNumber: 3, liveTargetToken: "" },
  { publishedNumber: 3, liveTargetToken: "  " },
  { publishedNumber: 3, liveTargetToken: ` ${"e".repeat(64)}` },
  { publishedNumber: 3, liveTargetToken: `"${"e".repeat(64)}"` },
])(
  "does not fall back to an unguarded discard when the reviewed target is incomplete: %j",
  async (liveTarget) => {
    const result = await forms.drafts.discard(formId, {
      version: "7",
      liveTarget,
    });

    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

it("discards the version read and returns the restored draft", async () => {
  const restored = {
    ...draft,
    hasUnpublishedChanges: false,
    recordsSinceSnapshot: 0,
  };
  reply(restored);

  const result = await forms.drafts.discard(formId, draft.version);

  expect(result).toEqual({ success: true, data: restored });
  expect(
    expectRequest(`${formId}/draft`, "DELETE", draft.version),
  ).toBeUndefined();
});

it("keeps the winning draft, its version and strong ETag on a stale save", async () => {
  reply(
    {
      status: 412,
      title: "Precondition failed",
      version: draft.version,
      draft,
    },
    412,
    { ETag: `"${draft.version}"`, "content-type": "application/problem+json" },
  );

  const result = await forms.drafts.append(formId, "17", batch);

  expect(isPreconditionFailed(result)).toBe(true);
  expect(result).toMatchObject({
    error: { details: { version: draft.version, eTag: `"${draft.version}"` } },
  });
  expect(staleDraft(result)).toEqual(draft);
});

it("has no winning draft when the 412 carries none or another error came back", async () => {
  reply({ status: 412, title: "Precondition failed" }, 412);
  const without = await forms.drafts.replace(formId, "4", "{}");
  reply({ status: 404, title: "Not found" }, 404);
  const missing = await forms.drafts.replace(formId, "4", "{}");

  expect(staleDraft(without)).toBeUndefined();
  expect(staleDraft(missing)).toBeUndefined();
});

it("has no winning draft when the 412's draft is not the documented shape", async () => {
  reply(
    {
      status: 412,
      title: "Precondition failed",
      draft: { ...draft, version: 7 },
    },
    412,
  );

  const result = await forms.drafts.replace(formId, "4", "{}");

  expect(isPreconditionFailed(result)).toBe(true);
  expect(() => staleDraft(result)).not.toThrow();
  expect(staleDraft(result)).toBeUndefined();
});

it.each([
  ["replace", () => forms.drafts.replace(formId, "4", "{}")],
  ["append", () => forms.drafts.append(formId, "4", batch)],
  ["discard", () => forms.drafts.discard(formId, "4")],
])("refuses a %s reply that is not the documented shape", async (_, write) => {
  reply({});

  const result = await write();

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it("keeps a 428 as a missing precondition with no winning draft", async () => {
  reply({ status: 428, title: "Precondition required" }, 428);

  const result = await forms.drafts.replace(formId, "4", "{}");

  expect(result).toMatchObject({
    success: false,
    error: {
      type: ApiErrorType.PreconditionRequired,
      details: { statusCode: 428 },
    },
  });
  expect(staleDraft(result)).toBeUndefined();
});

it("rejects invalid form IDs and malformed versions before sending a request", async () => {
  const results = await Promise.all([
    forms.drafts.get("0"),
    forms.drafts.compare("bad"),
    forms.drafts.replace("bad", { version: "0", baselineToken }, "{}"),
    forms.drafts.discard(formId, "*"),
    forms.drafts.discard(formId, "07"),
    forms.drafts.discard(formId, "9223372036854775808"),
    forms.drafts.append(formId, 'W/"3"', batch),
    forms.drafts.append(formId, '"07"', batch),
    forms.drafts.replace(formId, '"0"', "{}"),
  ]);

  for (const result of results) {
    expect(result).toMatchObject({
      success: false,
      error: { type: ApiErrorType.ValidationError },
    });
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

it("accepts the largest Int64 version", async () => {
  const version = "9223372036854775807";
  reply(draft);

  await forms.drafts.discard(formId, version);

  expectRequest(`${formId}/draft`, "DELETE", version);
});

const checkReport = {
  draftVersion: "9007199254740995",
  contentHash: "a".repeat(64),
  outcome: "warn",
  findings: [
    {
      key: "reporting/compile-limit:Columns",
      code: "reporting/compile-limit",
      severity: "warning",
      blocking: false,
      requiresAck: true,
      message: "The form produces more report columns than the limit.",
      path: { page: null, element: null, choice: null, property: null },
      data: { kind: "Columns", actual: 1200, limit: 1000 },
      origin: "server",
    },
    {
      key: "export/not-checked:",
      code: "export/not-checked",
      severity: "info",
      blocking: false,
      requiresAck: false,
      message: "Export names have not been checked.",
      path: {},
      origin: "server",
    },
  ],
};

it("checks the draft without a version and reads the findings", async () => {
  reply({ ...checkReport, baselineToken });

  const result = await forms.drafts.checks(formId);

  const body = expectRequest(`${formId}/draft/checks`, "POST");
  expect(body).toBe("{}");
  expect(result).toEqual({
    success: true,
    data: { ...checkReport, baselineToken },
  });
});

it("reads a check report whose outcome is newer than the Hub", async () => {
  const report = { ...checkReport, outcome: "inconclusive" };
  reply(report);

  const result = await forms.drafts.checks(formId);

  expect(result).toEqual({ success: true, data: report });
});

it("refuses a check report that is not the documented shape", async () => {
  reply({ ...checkReport, outcome: undefined });

  const result = await forms.drafts.checks(formId);

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.JsonParseError },
  });
});

it("passes on a busy draft's problem instead of a report", async () => {
  reply(
    { status: 503, title: "Draft busy", errorCode: "draft_busy" },
    503,
    { "Retry-After": "1" },
  );

  const result = await forms.drafts.checks(formId);

  expect(result.success).toBe(false);
});

it("rejects an invalid form ID before checking", async () => {
  const result = await forms.drafts.checks("bad");

  expect(result).toMatchObject({
    success: false,
    error: { type: ApiErrorType.ValidationError },
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
