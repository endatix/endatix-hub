import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { PublicFormPermissions } from "@/features/form-access/domain/public-form-permissions";
import { clientStorageConfig } from "@/features/asset-storage/__tests__/test-storage-config";
import { TelemetryLogger } from "@/features/telemetry";
import { POST } from "../route";

const {
  session,
  cookie,
  policy,
  partial,
  personalized,
  definition,
  sign,
} = vi.hoisted(() => ({
  cookie: vi.fn(),
  session: vi.fn(),
  policy: vi.fn(),
  partial: vi.fn(),
  personalized: vi.fn(),
  definition: vi.fn(),
  sign: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookie }) }));
vi.mock("@/auth", () => ({ auth: session }));
vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    constructor(private readonly token?: string) {}
    forms = {
      getPublicFormAccess: policy,
      getActiveDefinition: (id: string) => definition(this.token, id),
    };
    submissions = {
      public: {
        getByToken: (id: string, token: string) => partial(id, token, this.token),
        getByAccessToken: (id: string, token: string) => personalized(id, token, this.token),
      },
    };
  },
}));
vi.mock("@/features/asset-storage/storage-runtime", () => ({
  getClientStorageConfig: () => clientStorageConfig({ isPrivate: true }),
  getActiveStorageProvider: () => ({
    isEnabled: () => true,
    generateReadTokenQuery: sign,
  }),
}));

const formId = "12";
const src = `https://${clientStorageConfig().hostName}/content/f/12/lake.png`;
const expiresOn = "2026-12-02T10:15:00.000Z";
const personalizedToken = "22.1893456000.s.stamp~sig";
function request(
  context: Record<string, string> = {},
  field: "richTextImages" | "urls" = "richTextImages",
) {
  return POST(
    new Request("https://hub.test", {
      method: "POST",
      body: JSON.stringify({ formId, [field]: [src], ...context }),
    }),
  );
}
function setCookie(token: string) {
  cookie.mockReturnValue({ value: JSON.stringify({ [formId]: token }) });
}
beforeEach(() => {
  session.mockResolvedValue({ accessToken: "session" });
  setCookie("abc123");
  partial.mockResolvedValue(ApiResult.notFoundError("No partial submission"));
  personalized.mockResolvedValue(
    ApiResult.notFoundError("No linked submission"),
  );
  policy.mockResolvedValue(
    ApiResult.success({
      formPermissions: [PublicFormPermissions.Form.FileView],
      submissionPermissions: [],
    }),
  );
  definition.mockResolvedValue(
    ApiResult.success({
      jsonData: JSON.stringify({ title: `<img src="${src}">` }),
    }),
  );
  sign.mockResolvedValue({ query: "grant", expiresOn: new Date(expiresOn), expiresInSeconds: 900 });
});

it("reads the active definition under the signed-in form policy when the resume cookie names no response", async () => {
  // Act
  const response = await request();

  // Assert
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    resolved: { [src]: { url: `${src}?grant`, expiresOn, expiresInSeconds: 900 } },
  });
  expect(policy).toHaveBeenCalledOnce();
  expect(definition).toHaveBeenCalledExactlyOnceWith("session", formId);
});

const explicitContexts = [
  [
    "explicit token",
    { token: "abc123", tokenType: "SubmissionToken" },
    "abc123",
  ],
  ["explicit personalized link", { token: personalizedToken }, "abc123"],
] as const;
const anonymousCookieContexts = [
  ["required submission", { submissionId: "19" }, "abc123"],
  ["personalized cookie", {}, personalizedToken],
] as const;

describe.each([
  ["signed-in", explicitContexts],
  ["anonymous", [...explicitContexts, ...anonymousCookieContexts]],
] as const)("%s reader", (viewer, contexts) => {
  beforeEach(() => {
    if (viewer === "anonymous") session.mockResolvedValue(null);
  });
  it.each(contexts)(
    "keeps a missing %s context required",
    async (_label, context, token) => {
      // Arrange
      setCookie(token);
      // Act
      const response = await request(context);
      // Assert
      expect(response.status).toBe(403);
      expect(policy).not.toHaveBeenCalled();
      expect(definition).not.toHaveBeenCalled();
      expect(sign).not.toHaveBeenCalled();
    },
  );
});

it("reads an anonymous active public definition only after file-view permission", async () => {
  // Arrange
  session.mockResolvedValue(null);
  // Act
  const response = await request();
  // Assert
  expect(await response.json()).toEqual({
    resolved: { [src]: { url: `${src}?grant`, expiresOn, expiresInSeconds: 900 } },
  });
  expect(policy).toHaveBeenCalledOnce();
  expect(definition).toHaveBeenCalledExactlyOnceWith(undefined, formId);
});

it("requires an active public definition for an anonymous resume", async () => {
  // Arrange
  session.mockResolvedValue(null);
  definition.mockResolvedValue(ApiResult.notFoundError("Unavailable"));
  // Act & Assert
  expect((await request()).status).toBe(403);
  expect(sign).not.toHaveBeenCalled();
});

it("only signs images referenced in the active public definition selected for a resume", async () => {
  // Arrange
  session.mockResolvedValue(null);
  definition.mockResolvedValue(
    ApiResult.success({ jsonData: '{"title":"A survey"}' }),
  );
  // Act
  const response = await request();
  // Assert
  expect(await response.json()).toEqual({
    resolved: { [src]: { error: expect.any(String) } },
  });
  expect(sign).not.toHaveBeenCalled();
});

const image = (name: string) =>
  `https://${clientStorageConfig().hostName}/content/f/12/${name}.png`;
const showing = (name: string) =>
  JSON.stringify({ title: `<img src="${image(name)}">` });

async function read(name: string, context: Record<string, string> = {}) {
  const response = await POST(
    new Request("https://hub.test", {
      method: "POST",
      body: JSON.stringify({ formId, richTextImages: [image(name)], ...context }),
    }),
  );
  const { resolved } = await response.json();
  return resolved[image(name)];
}

const started = {
  id: "7",
  formDefinition: { id: "1", jsonData: showing("started"), themeModel: null },
};
const signedLink = (name: string) => ({ url: `${image(name)}?grant` });
const refusedLink = { error: "Image is not in the form definition" };

describe.each([
  ["anonymous", null],
  ["signed-in", { accessToken: "session" }],
])("%s reader resuming the version they started", (_viewer, viewer) => {
  beforeEach(() => {
    session.mockResolvedValue(viewer);
    partial.mockResolvedValue(ApiResult.success(started));
    definition.mockResolvedValue(
      ApiResult.success({
        jsonData: showing("live"),
        themeModel: JSON.stringify({ backgroundImage: image("theme") }),
      }),
    );
  });

  it.each(["started", "live", "theme"])("signs the %s image", async (name) => {
    // Act & Assert
    expect(await read(name)).toMatchObject(signedLink(name));
  });

  it.each([
    ["complete", { isComplete: true }],
    ["closed", { collectionStatus: "quota_full" }],
  ])("refuses the started image once the response is %s", async (_name, ended) => {
    // Arrange
    partial.mockResolvedValue(ApiResult.success({ ...started, ...ended }));
    // Act & Assert
    expect(await read("started")).toEqual(refusedLink);
    expect(await read("live")).toMatchObject(signedLink("live"));
  });

  it("refuses an image that only another version shows", async () => {
    // Act & Assert
    expect(await read("other")).toEqual(refusedLink);
    expect(sign).not.toHaveBeenCalled();
  });

  it("reports a failed read of the current theme instead of a missing image", async () => {
    // Arrange
    vi.spyOn(TelemetryLogger, "error").mockImplementation(() => undefined);
    definition.mockResolvedValue(ApiResult.serverError("API unavailable"));
    // Act & Assert
    expect(await read("theme")).toEqual({
      error: "Form definition could not be loaded",
    });
    expect(TelemetryLogger.error).toHaveBeenCalledOnce();
  });
});

describe("signed-in reader with a response of their own", () => {
  beforeEach(() => {
    partial.mockResolvedValue(ApiResult.success(started));
    definition.mockResolvedValue(
      ApiResult.success({ jsonData: showing("live") }),
    );
  });

  it("reads a personalized link's version from its cookie", async () => {
    // Arrange
    setCookie(personalizedToken);
    personalized.mockResolvedValue(ApiResult.success(started));
    // Act & Assert
    expect(await read("started")).toMatchObject(signedLink("started"));
  });

  it.each([
    ["ended", ApiResult.notFoundError("No partial submission")],
    ["refused", ApiResult.forbiddenError("Refused")],
    ["unreadable", ApiResult.serverError("API unavailable")],
  ])("reads only the live version when the response is %s", async (_name, answer) => {
    // Arrange
    partial.mockResolvedValue(answer);
    // Act & Assert
    expect(await read("live")).toMatchObject(signedLink("live"));
    expect(await read("started")).toEqual(refusedLink);
  });

  it("reads the response as the signed-in reader, which a private form's version needs", async () => {
    // Act
    await read("started");
    // Assert
    expect(partial).toHaveBeenCalledExactlyOnceWith(formId, "abc123", "session");
  });

  it("signs the started version's survey images too", async () => {
    // Act
    const response = await POST(
      new Request("https://hub.test", {
        method: "POST",
        body: JSON.stringify({ formId, urls: [image("started"), image("other")] }),
      }),
    );
    // Assert
    const { resolved } = await response.json();
    expect(resolved[image("started")]).toMatchObject(signedLink("started"));
    expect(resolved[image("other")].url).toBeUndefined();
  });

  it("logs that the API could not say, without the token", async () => {
    // Arrange
    const logError = vi.spyOn(TelemetryLogger, "error").mockImplementation(() => undefined);
    partial.mockResolvedValue(ApiResult.serverError("API unavailable"));
    // Act
    await read("live");
    // Assert
    expect(logError).toHaveBeenCalledOnce();
    expect(JSON.stringify(logError.mock.calls)).not.toContain("abc123");
  });

  it("does not use the cookie for another submission", async () => {
    // Act & Assert
    expect(await read("started", { submissionId: "19" })).toEqual(refusedLink);
  });

  it("gives nothing when the form's own rule refuses the reader", async () => {
    // Arrange
    policy.mockResolvedValue(ApiResult.forbiddenError("Refused"));
    definition.mockImplementation(async (token) =>
      token
        ? ApiResult.success({ jsonData: showing("live") })
        : ApiResult.authError("Sign in"),
    );
    // Act
    const response = await request();
    // Assert
    expect(response.status).toBe(403);
    expect(partial).not.toHaveBeenCalled();
  });
});

it.each(["anonymous"])(
  "requires file-view permission after a missing partial for %s readers",
  async () => {
    // Arrange
    session.mockResolvedValue(null);
    policy.mockResolvedValue(
      ApiResult.success({ formPermissions: [], submissionPermissions: [] }),
    );
    // Act
    const response = await request();
    // Assert
    expect(response.status).toBe(403);
    expect(definition).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  },
);

it.each(["anonymous"])(
  "does not treat a refused partial read as absent for %s readers",
  async () => {
    // Arrange
    session.mockResolvedValue(null);
    partial.mockResolvedValue(
      ApiResult.authError("Forbidden", "forbidden", { statusCode: 403 }),
    );
    // Act
    const response = await request();
    // Assert
    expect(response.status).toBe(403);
    expect(policy).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  },
);

it.each(["anonymous"])(
  "requires definitive absence to resume for %s readers",
  async () => {
    // Arrange
    session.mockResolvedValue(null);
    partial.mockResolvedValue(ApiResult.validationError("Invalid partial"));
    // Act & Assert
    expect((await request()).status).toBe(403);
    expect(policy).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  },
);

it("reports a definition load failure instead of a missing image", async () => {
  // Arrange
  const logError = vi
    .spyOn(TelemetryLogger, "error")
    .mockImplementation(() => undefined);
  definition.mockResolvedValue(ApiResult.serverError("API unavailable"));
  // Act
  const response = await request();
  // Assert
  expect(await response.json()).toEqual({
    resolved: { [src]: { error: "Form definition could not be loaded" } },
  });
  expect(sign).not.toHaveBeenCalled();
  expect(logError).toHaveBeenCalledExactlyOnceWith(
    "Failed to load the form definition for authored content",
    new Error(`Failed to fetch form definition for formId ${formId}`),
    { formId },
    "asset-storage.read-urls",
  );
});

type StaleCookieRead = {
  label: string;
  context: Record<string, string>;
  token: string;
  partialState: "missing" | "refused" | "invalid" | "no-file-view";
};

describe("signed-in reader with a stale cookie", () => {
  it.each<StaleCookieRead>([
    { label: "missing resume", context: {}, token: "abc123", partialState: "missing" },
    { label: "refused resume", context: {}, token: "abc123", partialState: "refused" },
    { label: "invalid resume", context: {}, token: "abc123", partialState: "invalid" },
    { label: "personalized cookie", context: {}, token: personalizedToken, partialState: "missing" },
    { label: "required submission", context: { submissionId: "19" }, token: "abc123", partialState: "missing" },
    { label: "resume without file-view policy", context: {}, token: "abc123", partialState: "no-file-view" },
  ])(
    "grants a $label no more than the normal read path, under form policy",
    async ({ context, token, partialState }) => {
      // Arrange
      setCookie(token);
      if (partialState === "refused") {
        partial.mockResolvedValue(
          ApiResult.authError("Forbidden", "forbidden", { statusCode: 403 }),
        );
      } else if (partialState === "invalid") {
        partial.mockResolvedValue(ApiResult.validationError("Invalid"));
      } else if (partialState === "no-file-view") {
        policy.mockResolvedValue(
          ApiResult.success({ formPermissions: [], submissionPermissions: [] }),
        );
      }
      // Act
      const normal = await request(context, "urls");
      const authored = await request(context);
      // Assert
      expect(normal.status).toBe(200);
      expect(authored.status).toBe(200);
      const granted = { resolved: { [src]: { url: `${src}?grant`, expiresOn, expiresInSeconds: 900 } } };
      expect(await normal.json()).toEqual(granted);
      expect(await authored.json()).toEqual(granted);
      expect(policy).toHaveBeenCalledTimes(2);
    },
  );
});
