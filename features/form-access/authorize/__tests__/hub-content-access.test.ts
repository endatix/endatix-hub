import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { ContentItemReadError, createHubContentAccess } from "../hub-content-access";

const { getForm, getDefinition, getTemplate, getTheme, getDraft, getSubmission, tokens } = vi.hoisted(() => ({
  getForm: vi.fn(),
  getDefinition: vi.fn(),
  getTemplate: vi.fn(),
  getTheme: vi.fn(),
  getDraft: vi.fn(),
  getSubmission: vi.fn(),
  tokens: [] as (string | undefined)[],
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  class MockEndatixApi {
    constructor(token?: string) {
      tokens.push(token);
    }
    forms = { get: getForm, drafts: { get: getDraft } };
    submissions = { get: getSubmission };
    definitions = { get: getDefinition };
    formTemplates = { get: getTemplate };
    themes = { get: getTheme };
  }
  return { ...actual, EndatixApi: MockEndatixApi };
});

const notFound = () => ApiResult.notFoundError("Not found");
const link = (key: string) => `https://store/content/${key}`;
/** The resolver's key for a link: here, the container and key of a link on the test store. */
const keyOf = (source: string) =>
  source.startsWith("https://store/content/") ? source.slice("https://store/".length) : null;
const objectKey = (key: string) => `content/${key}`;
const accessFor = (scope = {}) => createHubContentAccess("caller-token", scope, keyOf);
/** Items the caller's tenant owns; any other id answers as not found. */
const ownForms = new Set(["1"]);
const ownTemplates = new Set(["7"]);

beforeEach(() => {
  tokens.length = 0;
  getForm.mockReset().mockImplementation(async (id: string) =>
    ownForms.has(id) ? ApiResult.success({ id, activeDefinitionId: "11" }) : notFound(),
  );
  getTemplate.mockReset().mockImplementation(async (id: string) =>
    ownTemplates.has(id) ? ApiResult.success({ id, jsonData: "{}" }) : notFound(),
  );
  getDefinition.mockReset().mockResolvedValue(ApiResult.success({ jsonData: "{}" }));
  getTheme.mockReset().mockResolvedValue(ApiResult.success({ jsonData: "{}" }));
  getDraft.mockReset().mockResolvedValue(notFound());
  getSubmission.mockReset().mockResolvedValue(notFound());
});

describe("ownsItem", () => {
  it.each([
    ["form", "1", true],
    ["form", "9", false],
    ["template", "7", true],
    ["template", "8", false],
  ] as const)("answers %s %s as %s, reading with the caller's token", async (kind, id, owned) => {
    // Act
    const result = await accessFor().ownsItem({ kind, id });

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
      accessFor().ownsItem({ kind: "template", id: "7" }),
    ).resolves.toBe(false);
  });

  it("rejects when the API gives no answer, instead of answering not owned", async () => {
    // Arrange
    getForm.mockResolvedValue(ApiResult.serverError("API down"));

    // Act & Assert
    await expect(
      accessFor().ownsItem({ kind: "form", id: "1" }),
    ).rejects.toBeInstanceOf(ContentItemReadError);
  });

  it("shares one read between concurrent checks of the same item", async () => {
    // Arrange
    const access = accessFor();

    // Act
    await Promise.all([
      access.canReadObject("f/1/a.png", objectKey("f/1/a.png")),
      access.canReadObject("f/1/b.png", objectKey("f/1/b.png")),
    ]);

    // Assert
    expect(getForm).toHaveBeenCalledTimes(1);
  });
});

describe("canReadObject", () => {
  it("allows an object of a form or template the caller's tenant owns", async () => {
    // Arrange
    const access = accessFor();

    // Act & Assert
    await expect(access.canReadObject("f/1/a.png", objectKey("f/1/a.png"))).resolves.toBe(true);
    await expect(access.canReadObject("t/7/b.png", objectKey("t/7/b.png"))).resolves.toBe(true);
  });

  it("allows only objects of the signed-in tenant's forms and templates", async () => {
    // Arrange
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("f/9/a.png", objectKey("f/9/a.png"))).resolves.toBe(false);
    await expect(access.canReadObject("t/8/b.png", objectKey("t/8/b.png"))).resolves.toBe(false);
  });

  it("reads each item's ownership once per request", async () => {
    // Arrange
    const access = accessFor();

    // Act
    await access.canReadObject("f/1/a.png", objectKey("f/1/a.png"));
    await access.canReadObject("f/1/b.png", objectKey("f/1/b.png"));

    // Assert
    expect(getForm).toHaveBeenCalledTimes(1);
  });

  it("allows an object the owned form's definition uses when its source item is gone", async () => {
    // Arrange
    const copied = link("t/3/logo.png");
    getDefinition.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ logo: copied }) }));
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", keyOf(copied))).resolves.toBe(true);
    expect(getDefinition).toHaveBeenCalledWith("1", "11");
  });

  it("limits the fallback to objects the owned form's definition uses", async () => {
    // Arrange
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", objectKey("t/3/logo.png"))).resolves.toBe(false);
    expect(getDefinition).toHaveBeenCalledWith("1", "11");
  });

  it("allows an object the owned form's theme uses", async () => {
    // Arrange
    const background = link("f/4/background.png");
    getForm.mockImplementation(async (id: string) =>
      id === "1" ? ApiResult.success({ id, activeDefinitionId: "11", themeId: "21" }) : notFound(),
    );
    getTheme.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ backgroundImage: background }) }));
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("f/4/background.png", keyOf(background))).resolves.toBe(true);
    expect(getTheme).toHaveBeenCalledWith("21");
  });

  it("rejects when the scope form's theme read gives no answer", async () => {
    // Arrange
    getForm.mockImplementation(async (id: string) =>
      id === "1" ? ApiResult.success({ id, activeDefinitionId: "11", themeId: "21" }) : notFound(),
    );
    getTheme.mockResolvedValue(ApiResult.serverError("API down"));
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", objectKey("t/3/logo.png"))).rejects.toBeInstanceOf(
      ContentItemReadError,
    );
  });

  it("allows an object the owned template's definition uses", async () => {
    // Arrange
    const copied = link("f/4/logo.png");
    getTemplate.mockImplementation(async (id: string) =>
      id === "7" ? ApiResult.success({ id, jsonData: JSON.stringify({ logo: copied }) }) : notFound(),
    );
    const access = accessFor({ templateId: "7" });

    // Act & Assert
    await expect(access.canReadObject("f/4/logo.png", keyOf(copied))).resolves.toBe(true);
  });

  it("uses the fallback only for a scope item of the signed-in tenant", async () => {
    // Arrange
    const copied = link("t/3/logo.png");
    getDefinition.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ logo: copied }) }));
    const access = accessFor({ formId: "9" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", keyOf(copied))).resolves.toBe(false);
    expect(getDefinition).not.toHaveBeenCalled();
  });

  it("has no fallback without a scope item", async () => {
    // Act & Assert
    await expect(
      accessFor().canReadObject("t/3/logo.png", objectKey("t/3/logo.png")),
    ).resolves.toBe(false);
    expect(getDefinition).not.toHaveBeenCalled();
  });

  it("rejects when the scope form's definition read gives no answer", async () => {
    // Arrange
    getDefinition.mockResolvedValue(ApiResult.serverError("API down"));
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", objectKey("t/3/logo.png"))).rejects.toBeInstanceOf(
      ContentItemReadError,
    );
  });

  it("has no fallback when the scope form has no active definition", async () => {
    // Arrange
    getForm.mockImplementation(async (id: string) =>
      id === "1" ? ApiResult.success({ id }) : notFound(),
    );
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/logo.png", objectKey("t/3/logo.png"))).resolves.toBe(false);
    expect(getDefinition).not.toHaveBeenCalled();
    expect(getTheme).not.toHaveBeenCalled();
  });

  it("allows an object the owned form's draft uses", async () => {
    // Arrange
    const added = link("t/3/new-logo.png");
    getDraft.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ logo: added }) }));
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/new-logo.png", keyOf(added))).resolves.toBe(true);
    expect(getDraft).toHaveBeenCalledWith("1");
  });

  it("allows an object the definition's own theme model uses", async () => {
    // Arrange
    const background = link("t/3/background.png");
    getDefinition.mockResolvedValue(
      ApiResult.success({ jsonData: "{}", themeModel: JSON.stringify({ backgroundImage: background }) }),
    );
    const access = accessFor({ formId: "1" });

    // Act & Assert
    await expect(access.canReadObject("t/3/background.png", keyOf(background))).resolves.toBe(true);
  });

  it("allows an object the scope submission's own definition uses", async () => {
    // Arrange
    const older = link("t/3/older-logo.png");
    getSubmission.mockResolvedValue(ApiResult.success({ id: "5", formDefinitionId: "10" }));
    getDefinition.mockImplementation(async (_formId: string, definitionId: string) =>
      ApiResult.success({ jsonData: definitionId === "10" ? JSON.stringify({ logo: older }) : "{}" }),
    );
    const access = accessFor({ formId: "1", submissionId: "5" });

    // Act & Assert
    await expect(access.canReadObject("t/3/older-logo.png", keyOf(older))).resolves.toBe(true);
    expect(getSubmission).toHaveBeenCalledWith("1", "5");
    expect(getDefinition).toHaveBeenCalledWith("1", "10");
  });

  it("reads no submission without a submission in the scope", async () => {
    // Act
    await accessFor({ formId: "1" }).canReadObject("t/3/logo.png", objectKey("t/3/logo.png"));

    // Assert
    expect(getSubmission).not.toHaveBeenCalled();
  });

  it("uses both the template and the form when the scope names both", async () => {
    // Arrange
    const fromTemplate = link("f/4/template-logo.png");
    const fromForm = link("t/3/form-logo.png");
    getTemplate.mockImplementation(async (id: string) =>
      id === "7" ? ApiResult.success({ id, jsonData: JSON.stringify({ logo: fromTemplate }) }) : notFound(),
    );
    getDefinition.mockResolvedValue(ApiResult.success({ jsonData: JSON.stringify({ logo: fromForm }) }));
    const access = accessFor({ formId: "1", templateId: "7" });

    // Act & Assert
    await expect(access.canReadObject("f/4/template-logo.png", keyOf(fromTemplate))).resolves.toBe(true);
    await expect(access.canReadObject("t/3/form-logo.png", keyOf(fromForm))).resolves.toBe(true);
  });

  it("does not own an encoded item id, which the API client rejects as invalid", async () => {
    // Arrange
    getForm.mockImplementation(async (id: string) =>
      /^\d+$/.test(id) && ownForms.has(id) ? ApiResult.success({ id }) : ApiResult.validationError("formId must be numeric"),
    );

    // Act & Assert
    await expect(accessFor().canReadObject("f/%31/x.png", objectKey("f/1/x.png"))).resolves.toBe(false);
    expect(getForm).toHaveBeenCalledExactlyOnceWith("%31");
  });

  it("refuses a key outside a form or template folder", async () => {
    // Act & Assert
    await expect(
      accessFor().canReadObject("x/1/a.png", objectKey("x/1/a.png")),
    ).resolves.toBe(false);
  });
});
