import { beforeEach, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { TelemetryLogger } from "@/features/telemetry";
import { authorizeFormStorageAccess } from "@/features/form-access/server";
import { clientStorageConfig } from "../../../__tests__/test-storage-config";
import { resolvePublicReadUrls } from "../resolve-read-urls";

const expiresOn = new Date("2026-12-02T10:15:00Z");
const { sign } = vi.hoisted(() => ({ sign: vi.fn() }));
vi.mock("@/features/form-access/server", async (original) => ({
  ...(await original<typeof import("@/features/form-access/server")>()),
  authorizeFormStorageAccess: vi.fn(),
}));
vi.mock("@/features/asset-storage/storage-runtime", () => ({
  getActiveStorageProvider: () => ({
    isEnabled: () => true,
    generateReadTokenQuery: sign,
  }),
}));

const config = clientStorageConfig({ isPrivate: true });
const content = (key: string) => `https://${config.hostName}/content/${key}`;
const logo = content("f/1/logo.png");
const background = content("f/1/background.png");
const image = content("f/1/image.png");
const choice = content("t/2/choice.png");
const signature = content("f/1/signature.png");
const otherForm = content("f/9/other.png");
const answerFile = `https://${config.hostName}/user-files/s/1/5/answer.pdf`;
const localizedLogo = content("f/1/logo-de.png");
const htmlImage = content("f/1/inline.png");
const definition = JSON.stringify({
  logo: { default: logo, de: localizedLogo },
  description: `<p><img src="${htmlImage}"></p>`,
  backgroundImage: background,
  elements: [
    { type: "image", name: "i", imageLink: image },
    { type: "imagepicker", name: "p", choices: [{ value: "a", imageLink: choice }] },
    { type: "signaturepad", name: "s", backgroundImage: signature },
  ],
});
const access = {
  formId: "1",
  submissionId: "5",
  isPublicForm: true,
  canViewFiles: true,
  canDeleteFiles: false,
  canUploadFiles: false,
};
const gate = { formId: "1", submissionId: "5" };

const signed = (url: string) => ({
  url: `${url}?signature`,
  expiresOn: "2026-12-02T10:15:00.000Z",
  expiresInSeconds: 900,
});

beforeEach(() => {
  sign.mockReset().mockResolvedValue({ query: "signature", expiresOn, expiresInSeconds: 900 });
  vi.mocked(authorizeFormStorageAccess)
    .mockReset()
    .mockResolvedValue(Result.success({ ...access, definitionJson: definition }));
});

it("signs the content links the selected definition uses", async () => {
  // Arrange
  const urls = [logo, localizedLogo, htmlImage, background, image, choice, signature];

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: Object.fromEntries(urls.map((url) => [url, signed(url)])) }),
  );
  expect(authorizeFormStorageAccess).toHaveBeenCalledWith(gate, {
    hubAccessToken: undefined,
    withDefinition: true,
  });
});

it("signs the background image of the theme the selected definition carries", async () => {
  // Arrange
  const themeBackground = content("f/4/theme-background.png");
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({
      ...access,
      definitionJson: definition,
      themeJson: JSON.stringify({ themeName: "custom", backgroundImage: themeBackground }),
    }),
  );

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls: [themeBackground] });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: { [themeBackground]: signed(themeBackground) } }),
  );
});

it("signs only the content links the selected definition references", async () => {
  // Act
  const result = await resolvePublicReadUrls({
    gate,
    clientConfig: config,
    urls: [otherForm, content("f/1/replaced.png")],
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: {
        [otherForm]: { error: "Image is not in the form definition" },
        [content("f/1/replaced.png")]: { error: "Image is not in the form definition" },
      },
    }),
  );
  expect(sign).not.toHaveBeenCalled();
});

it("reads answer files by their path alone, without loading the definition", async () => {
  // Arrange
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(Result.success(access));

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls: [answerFile] });

  // Assert
  expect(result).toEqual(Result.success({ resolved: { [answerFile]: signed(answerFile) } }));
  expect(authorizeFormStorageAccess).toHaveBeenCalledWith(gate, {
    hubAccessToken: undefined,
    withDefinition: false,
  });
});

it("refuses content links when the definition cannot be read", async () => {
  // Arrange
  const logError = vi.spyOn(TelemetryLogger, "error").mockImplementation(() => undefined);
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: { loadError: new Error("API down") } }),
  );

  // Act
  const result = await resolvePublicReadUrls({
    gate,
    clientConfig: config,
    urls: [logo, answerFile],
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: {
        [logo]: { error: "Form definition could not be loaded" },
        [answerFile]: signed(answerFile),
      },
    }),
  );
  expect(sign).toHaveBeenCalledTimes(1);
  logError.mockRestore();
});

it("returns public storage links unsigned, as before", async () => {
  // Arrange
  const publicConfig = clientStorageConfig({ isPrivate: false });
  const url = `https://${publicConfig.hostName}/content/f/9/other.png`;

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: publicConfig, urls: [url] });

  // Assert
  expect(result).toEqual(Result.success({ resolved: { [url]: { url } } }));
  expect(sign).not.toHaveBeenCalled();
  expect(authorizeFormStorageAccess).toHaveBeenCalledWith(gate, expect.objectContaining({ withDefinition: false }));
});

it("loads no definition when storage is off", async () => {
  // Act
  await resolvePublicReadUrls({
    gate,
    clientConfig: clientStorageConfig({ isEnabled: false, isPrivate: true }),
    urls: [content("f/1/logo.png")],
  });

  // Assert
  expect(authorizeFormStorageAccess).toHaveBeenCalledWith(gate, expect.objectContaining({ withDefinition: false }));
});

const file = content("f/1/brochure file.pdf");
it.each([
  ["a CSS url()", `<div style="background-image: url('${file}')"></div>`, file],
  ["a file link", `<a href="${file}">Brochure</a>`, file],
  ["a video", `<video><source src="${file}"></video>`, file],
  ["a link with a query string", `<img src="${file}?v=2">`, file],
  ["a percent-encoded request", `<a href="${file}">Brochure</a>`, content("f/1/brochure%20file.pdf")],
  ["a request with a query string", `<a href="${file}">Brochure</a>`, `${file}?download=1`],
])("signs content the definition references through %s", async (_name, html, requested) => {
  // Arrange
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: JSON.stringify({ elements: [{ type: "html", html }] }) }),
  );

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls: [requested] });

  // Assert
  expect(Result.isSuccess(result) && result.value.resolved[requested]).toHaveProperty("url");
});

it("signs a content object by its key, on its canonical link, whatever query or encoding the request used", async () => {
  // Arrange
  const canonical = content("f/1/brochure%20file.pdf");
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: JSON.stringify({ logo: canonical }) }),
  );
  const withQuery = `${canonical}?v=2`;

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls: [withQuery, file] });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: { [withQuery]: signed(canonical), [file]: signed(canonical) } }),
  );
  expect(sign).toHaveBeenCalledWith("content", "f/1/brochure file.pdf");
});

it("signs a double-encoded separator as the literal key it names", async () => {
  // Arrange
  const literal = content("f/1/a%252Fb.png");
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: JSON.stringify({ logo: literal }) }),
  );

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls: [literal] });

  // Assert
  expect(result).toEqual(Result.success({ resolved: { [literal]: signed(literal) } }));
  expect(sign).toHaveBeenCalledExactlyOnceWith("content", "f/1/a%2Fb.png");
});

it.each([
  ["an encoded path separator", content("f/1/a%2Fb.png")],
  ["an encoded backslash", content("f/1/a%5Cb.png")],
  ["a malformed escape", content("f/1/%E0%A4%A.png")],
])("signs nothing for a content key with %s, even when the definition lists it", async (_name, url) => {
  // Arrange
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: JSON.stringify({ logo: url }) }),
  );

  // Act
  const result = await resolvePublicReadUrls({ gate, clientConfig: config, urls: [url] });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: { [url]: { error: "Image is not in the form definition" } } }),
  );
  expect(sign).not.toHaveBeenCalled();
});
