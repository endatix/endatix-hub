import { beforeEach, expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";
import { ApiErrorType, isPreconditionFailed } from "../../shared/api-result";

const baseUrl = "https://example.test/api";
const { forms } = new EndatixApi("session", { baseUrl });
const fetchMock = vi.fn<typeof fetch>();
const formId = "9007199254740993";
const draft = {
  version: "9007199254740995",
  jsonData: '{"title":"Draft"}',
  contentHash: "a".repeat(64),
  activeNumber: 5,
  hasUnpublishedChanges: true,
  lastModifiedBy: { kind: "user", userId: null },
  recordsSinceSnapshot: 199,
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

const queued = {
  id: "9001",
  formId: "42",
  draftVersion: "18",
  status: "queued",
  requestedAt: "2026-11-28T10:00:00Z",
  committedAt: null,
  completedAt: null,
  definitionId: null,
  definitionNumber: null,
  outcome: null,
  findings: null,
  failureReason: null,
};
const publish = {
  partials: { policy: "keep_all" },
  acknowledgedFindings: [],
  acknowledgedFindingProofs: [{key:"name:page",reviewToken:"v3/Case:δ+=!"}],
  note: "Approved",
} as const;

beforeEach(() => vi.stubGlobal("fetch", fetchMock));

function reply(body: unknown, status = 200, headers?: HeadersInit) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status, headers }));
}

function expectRequest(path: string, method: string, version?: string) {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe(`${baseUrl}/forms/${path}`);
  expect(init?.method).toBe(method);
  expect(new Headers(init?.headers).get("If-Match")).toBe(
    version === undefined ? null : `"${version}"`,
  );
  return init?.body;
}

it("returns the comparison's own ETag without converting its version to a number", async () => {
  const comparison = {publishedNumber:5, changes:[]};
  const eTag = `"${draft.version}"`;
  reply(comparison, 200, {ETag:eTag});
  expect(await forms.drafts.compare(formId)).toEqual({success:true, data:{...comparison,eTag}});
});

it("reads the draft with its version and journal cursor", async () => {
  // Arrange
  reply(draft);
  // Act
  const result = await forms.drafts.get(formId);
  // Assert
  expect(result).toEqual({ success: true, data: draft });
  expect(expectRequest(`${formId}/draft`, "GET")).toBeUndefined();
});

it.each([
  { version: "10", checkpoints: undefined, nextVersion: "12", tail: 2 },
  {
    version: draft.version,
    checkpoints: [{ afterRecord: 1, jsonData: '{"title":"first"}' }],
    nextVersion: "9007199254740998",
    tail: 1,
  },
])(
  "appends ordered records and supplied checkpoints in one write at $version",
  async ({ version, checkpoints, nextVersion, tail }) => {
    // Arrange
    const request = checkpoints ? { ...batch, checkpoints } : batch;
    const ack = {
      version: nextVersion,
      contentHash: draft.contentHash,
      saveNo: 8,
      recordsSinceSnapshot: tail,
    };
    reply(ack);
    // Act
    const result = await forms.drafts.append(formId, version, request);
    // Assert
    expect(result).toEqual({ success: true, data: ack });
    expect(expectRequest(`${formId}/draft`, "PATCH", version)).toBe(
      JSON.stringify(request),
    );
  },
);

it("replaces an unsaved draft using version zero", async () => {
  // Arrange
  const proof = {version:"0",baselineToken:"a".repeat(64)};
  reply({...draft,...proof});
  // Act
  const result = await forms.drafts.replace(formId, proof, draft.jsonData);
  // Assert
  expect(result).toEqual({ success: true, data: {...draft,...proof} });
  expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("If-Draft-Baseline")).toBe(proof.baselineToken);
  expect(expectRequest(`${formId}/draft`, "PUT", "0")).toBe(
    JSON.stringify({ jsonData: draft.jsonData }),
  );
});

it("requires the observed baseline for each zero mutation and omits it on persisted heads", async () => {
  const proof = {version:"0",baselineToken:"b".repeat(64)};
  for (const operation of [
    () => forms.drafts.append(formId,proof,batch), () => forms.drafts.discard(formId,proof),
    () => forms.publications.start(formId,proof,publish),
  ]) {
    reply({});
    await operation();
    const headers = new Headers(fetchMock.mock.lastCall?.[1]?.headers);
    expect(headers.get("If-Match")).toBe('"0"');
    expect(headers.get("If-Draft-Baseline")).toBe(proof.baselineToken);
  }
  expect((await forms.drafts.replace(formId,"0","{}")).success).toBe(false);
  expect((await forms.publications.start(formId,{...proof,baselineToken:'"invalid"'},publish)).success).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  reply({});
  await forms.drafts.discard(formId,{...proof,version:"8"});
  expect(new Headers(fetchMock.mock.lastCall?.[1]?.headers).has("If-Draft-Baseline")).toBe(false);
});

it.each(["0","9007199254740999"])("sends the reviewed live target alongside the draft precondition for version %s", async version => {
  const liveTarget = {publishedNumber: 3, liveTargetToken: "opaque-identity-of-live-v3"};
  const proof = {version, baselineToken: "a".repeat(64), liveTarget};
  reply(draft);
  await forms.drafts.discard(formId, proof);
  const headers = new Headers(fetchMock.mock.lastCall?.[1]?.headers);
  expect(headers.get("If-Live-Target")).toBe("opaque-identity-of-live-v3");
  expect(headers.get("If-Match")).toBe(`"${version}"`);
  expect(headers.get("If-Draft-Baseline")).toBe(version === "0" ? proof.baselineToken : null);
});

it("does not downgrade a protected discard to a legacy delete when the proof is incomplete", async () => {
  for (const liveTarget of [{publishedNumber: 0, liveTargetToken: "opaque"}, {publishedNumber: 3, liveTargetToken: ""}]) {
    expect((await forms.drafts.discard(formId, {version:"7", liveTarget})).success).toBe(false);
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

it("discards the version read and returns the restored draft", async () => {
  // Arrange
  const restored = {
    ...draft,
    hasUnpublishedChanges: false,
    recordsSinceSnapshot: 0,
  };
  reply(restored);
  // Act
  const result = await forms.drafts.discard(formId, draft.version);
  // Assert
  expect(result).toEqual({ success: true, data: restored });
  expect(
    expectRequest(`${formId}/draft`, "DELETE", draft.version),
  ).toBeUndefined();
});

it("keeps the largest Int64 version exact when checking a publication precondition", async () => {
  // Arrange
  const version = "9223372036854775807";
  reply({ status: 412, version, draft: { ...draft, version } }, 412);
  // Act
  const result = await forms.publications.start(formId, version, publish);
  // Assert
  expectRequest(`${formId}/publications`, "POST", version);
  expect(result).toMatchObject({
    error: { details: { version, draft: { version } } },
  });
});

it("starts publication of the reviewed draft and returns the operation to poll", async () => {
  // Arrange
  reply(queued, 202);
  // Act
  const result = await forms.publications.start("42", "18", publish);
  // Assert
  expect(result).toEqual({ success: true, data: queued });
  expect(expectRequest("42/publications", "POST", "18")).toBe(
    JSON.stringify(publish),
  );
});

it("reads a completed publication by its form and operation IDs", async () => {
  // Arrange
  const completed = {
    ...queued,
    status: "completed",
    committedAt: "2026-11-28T10:00:01Z",
    completedAt: "2026-11-28T10:00:02Z",
    definitionId: "7812",
    definitionNumber: 5,
    outcome: "published",
  };
  reply(completed);
  // Act
  const result = await forms.publications.get("42", "9001");
  // Assert
  expect(result).toEqual({ success: true, data: completed });
  expect(expectRequest("42/publications/9001", "GET")).toBeUndefined();
});

it.each([false,true])("starts a check with the original projected baseline (refresh: %s)", async refresh => {
  // Arrange
  const observed = {version:"0",baselineToken:"a".repeat(64)};
  const check = {...queued,mode:"check",draftVersion:"0",baselineToken:observed.baselineToken};
  reply(check,202,{Location:"/api/forms/42/publications/9001","Retry-After":"2"});
  // Act
  const result = await forms.publications.check("42",observed,refresh);
  // Assert
  expect(result).toEqual({success:true,data:check});
  expect(expectRequest("42/publications","POST","0")).toBe(JSON.stringify(refresh ? {mode:"check",refresh:true} : {mode:"check"}));
  expect(new Headers(fetchMock.mock.lastCall?.[1]?.headers).get("If-Draft-Baseline")).toBe(observed.baselineToken);
});

it.each([404,412])("reads the latest check with the draft precondition and preserves HTTP %i", async status => {
  // Arrange
  reply({status,detail:"No check for this observation"},status);
  // Act
  const result = await forms.publications.latestCheck("42",{version:draft.version});
  // Assert
  expectRequest("42/publications/latest-check","GET",draft.version);
  expect(result).toMatchObject({success:false,error:{details:{statusCode:status}}});
});

it("returns the existing operation ID when another publication is unfinished", async () => {
  // Arrange
  reply(
    {
      status: 409,
      errorCode: "publication_in_progress",
      publicationId: formId,
    },
    409,
  );
  // Act
  const result = await forms.publications.start("42", "18", publish);
  // Assert
  expect(result).toMatchObject({
    success: false,
    error: {
      type: ApiErrorType.ConflictError,
      errorCode: "publication_in_progress",
      details: { existingId: formId },
    },
  });
});

it("preserves the winning draft, version and strong ETag on a stale save", async () => {
  // Arrange
  reply({ status: 412, version: draft.version, draft }, 412, {
    ETag: `"${draft.version}"`,
  });
  // Act
  const result = await forms.drafts.append(formId, "17", batch);
  // Assert
  expect(isPreconditionFailed(result)).toBe(true);
  expect(result).toMatchObject({
    success: false,
    error: {
      type: "PreconditionFailed",
      details: { version: draft.version, draft, eTag: `"${draft.version}"` },
    },
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
  [412, "PreconditionFailed"],
  [428, "PreconditionRequired"],
] as const)(
  "keeps a %i precondition problem without a winning draft",
  async (status, type) => {
    // Arrange
    reply({ status, detail: "Check the version." }, status);
    // Act
    const result = await forms.updatePdfSettings("42", {
      version: "3",
      pdf: { usesFormTheme: true },
    });
    // Assert
    expect(result).toMatchObject({
      success: false,
      error: {
        type,
        message: "Check the version.",
        details: { statusCode: status },
      },
    });
    if (!result.success) expect(result.error.details?.draft).toBeUndefined();
  },
);

it("rejects invalid path IDs and malformed versions before sending a request", async () => {
  // Arrange & Act
  const results = await Promise.all([
    forms.drafts.get("0"),
    forms.drafts.replace("bad", "0", "{}"),
    forms.drafts.discard(formId, "*"),
    forms.drafts.discard(formId, "9223372036854775808"),
    forms.publications.get(formId, "bad"),
    forms.publications.get("bad", formId),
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
