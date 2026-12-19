import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { ContentItemReadError, createHubContentAccess } from "../hub-content-access";

const { getForm, getActiveDefinition, getTemplate, tokens } = vi.hoisted(() => ({
  getForm: vi.fn(),
  getActiveDefinition: vi.fn(),
  getTemplate: vi.fn(),
  tokens: [] as (string | undefined)[],
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  class MockEndatixApi {
    constructor(token?: string) {
      tokens.push(token);
    }
    forms = { get: getForm, getActiveDefinition };
    formTemplates = { get: getTemplate };
  }
  return { ...actual, EndatixApi: MockEndatixApi };
});

const notFound = () => ApiResult.notFoundError("Not found");
const link = (key: string) => `https://store/content/${key}`;
/** Items the caller's tenant owns; any other id answers as not found. */
const ownForms = new Set(["1"]);
const ownTemplates = new Set(["7"]);

beforeEach(() => {
  tokens.length = 0;
  getForm.mockReset().mockImplementation(async (id: string) =>
    ownForms.has(id) ? ApiResult.success({ id }) : notFound(),
  );
  getTemplate.mockReset().mockImplementation(async (id: string) =>
    ownTemplates.has(id) ? ApiResult.success({ id, jsonData: "{}" }) : notFound(),
  );
  getActiveDefinition.mockReset().mockResolvedValue(ApiResult.success({ jsonData: "{}" }));
});

describe("ownsItem", () => {
  it.each([
    ["form", "1", true],
    ["form", "9", false],
    ["template", "7", true],
    ["template", "8", false],
  ] as const)("answers %s %s as %s, reading with the caller's token", async (kind, id, owned) => {
    // Act
    const result = await createHubContentAccess("caller-token").ownsItem({ kind, id });

    // Assert
    expect(result).toBe(owned);
    expect(tokens).toEqual(["caller-token"]);
  });
});

describe("ownsItem answers", () => {
  it("treats a template the caller may not open as not owned", async () => {
    // Arrange
    getTemplate.mockResolvedValue(ApiResult.forbiddenError("Forbidden"));

    // Act & Assert
    await expect(
      createHubContentAccess("caller-token").ownsItem({ kind: "template", id: "7" }),
    ).resolves.toBe(false);
  });

  it("rejects when the API gives no answer, instead of answering not owned", async () => {
    // Arrange
    getForm.mockResolvedValue(ApiResult.serverError("API down"));

    // Act & Assert
    await expect(
      createHubContentAccess("caller-token").ownsItem({ kind: "form", id: "1" }),
    ).rejects.toBeInstanceOf(ContentItemReadError);
  });

  it("shares one read between concurrent checks of the same item", async () => {
    // Arrange
    const access = createHubContentAccess("caller-token");

    // Act
    await Promise.all([
      access.canReadObject("f/1/a.png", link("f/1/a.png")),
      access.canReadObject("f/1/b.png", link("f/1/b.png")),
    ]);

    // Assert
    expect(getForm).toHaveBeenCalledTimes(1);
  });
});

describe("canReadObject", () => {
  it("allows an object of a form or template the caller's tenant owns", async () => {
    // Arrange
    const access = createHubContentAccess("caller-token");

    // Act & Assert
    await expect(access.canReadObject("f/1/a.png", link("f/1/a.png"))).resolves.toBe(true);
    await expect(access.canReadObject("t/7/b.png", link("t/7/b.png"))).resolves.toBe(true);
  });

  it("refuses an object of a form or template of another tenant", async () => {
    // Arrange
    const access = createHubContentAccess("caller-token", { formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("f/9/a.png", link("f/9/a.png"))).resolves.toBe(false);
    await expect(access.canReadObject("t/8/b.png", link("t/8/b.png"))).resolves.toBe(false);
  });

  it("reads each item's ownership once per request", async () => {
    // Arrange
    const access = createHubContentAccess("caller-token");

    // Act
    await access.canReadObject("f/1/a.png", link("f/1/a.png"));
    await access.canReadObject("f/1/b.png", link("f/1/b.png"));

    // Assert
    expect(getForm).toHaveBeenCalledTimes(1);
  });

  it("allows an object the owned form's definition uses when its source item is gone", async () => {
    // Arrange
    const copied = link("t/3/logo.png");
    getActiveDefinition.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ logo: copied }) }));
    const access = createHubContentAccess("caller-token", { formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", copied)).resolves.toBe(true);
    expect(getActiveDefinition).toHaveBeenCalledWith("1");
  });

  it("refuses the same object when the owned form's definition does not use it", async () => {
    // Arrange
    const access = createHubContentAccess("caller-token", { formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", link("t/3/logo.png"))).resolves.toBe(false);
    expect(getActiveDefinition).toHaveBeenCalledWith("1");
  });

  it("allows an object the owned template's definition uses", async () => {
    // Arrange
    const copied = link("f/4/logo.png");
    getTemplate.mockImplementation(async (id: string) =>
      id === "7" ? ApiResult.success({ id, jsonData: JSON.stringify({ logo: copied }) }) : notFound(),
    );
    const access = createHubContentAccess("caller-token", { templateId: "7" });

    // Act & Assert
    await expect(access.canReadObject("f/4/logo.png", copied)).resolves.toBe(true);
  });

  it("refuses the fallback when the scope item belongs to another tenant", async () => {
    // Arrange
    const copied = link("t/3/logo.png");
    getActiveDefinition.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ logo: copied }) }));
    const access = createHubContentAccess("caller-token", { formId: "9" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", copied)).resolves.toBe(false);
    expect(getActiveDefinition).not.toHaveBeenCalled();
  });

  it("has no fallback without a scope item", async () => {
    // Act & Assert
    await expect(
      createHubContentAccess("caller-token").canReadObject("t/3/logo.png", link("t/3/logo.png")),
    ).resolves.toBe(false);
    expect(getActiveDefinition).not.toHaveBeenCalled();
  });

  it("has no fallback when the scope form's definition cannot be read", async () => {
    // Arrange
    getActiveDefinition.mockResolvedValue(ApiResult.serverError("API down"));
    const access = createHubContentAccess("caller-token", { formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", link("t/3/logo.png"))).resolves.toBe(false);
  });

  it("refuses a key outside a form or template folder", async () => {
    // Act & Assert
    await expect(
      createHubContentAccess("caller-token").canReadObject("x/1/a.png", link("x/1/a.png")),
    ).resolves.toBe(false);
  });
});
