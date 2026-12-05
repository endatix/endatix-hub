import { render, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { Model } from "survey-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  FormRuntimeProvider,
  useFormRuntime,
} from "@/lib/form-runtime/form-runtime.context";
import { clientStorageConfig } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { RichTextImageDisplay } from "../rich-text-image-display";

const config = clientStorageConfig({ isPrivate: true });
const stored = (name: string) =>
  `https://${config.hostName}/content/f/1/${name}.png`;
const signed = (url: string) => `${url}?signature=temporary`;
const inline = "data:image/png;base64,iVBORw0KGgo=";
const fetchRead = vi.fn();
const grantLifetime = () => ({
  expiresOn: new Date(Date.now() + 900_000).toISOString(),
  expiresInSeconds: 900,
});
const loaded: string[] = [];

class RecordingImage {
  set src(value: string) {
    loaded.push(value);
  }
}

function choice(value: string, src: string) {
  return { value, text: `<img src="${src}"><p>${value}</p>` };
}

function survey(pages: number) {
  return new Model({
    pages: Array.from({ length: pages }, (_, index) => ({
      name: `page${index + 1}`,
      elements: [
        {
          type: "checkbox",
          name: `brands${index + 1}`,
          choices: [
            choice("a", stored(`page${index + 1}`)),
            choice("b", inline),
          ],
        },
      ],
    })),
  });
}

let saveSubmission: (submissionId: string) => void = () => {};

function SubmissionSaver() {
  const { updateState } = useFormRuntime();
  saveSubmission = (submissionId) => updateState({ submissionId });
  return null;
}

function preloadTree(model: Model, children: ReactNode = null) {
  return (
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <SubmissionSaver />
        <RichTextImageDisplay preloadFrom={model}>
          {children}
        </RichTextImageDisplay>
      </AssetStorageClientProvider>
    </FormRuntimeProvider>
  );
}

function renderPreloader(model: Model) {
  return render(preloadTree(model));
}

const readRequests = () =>
  fetchRead.mock.calls.map(([, init]) => JSON.parse(init.body));

beforeEach(() => {
  loaded.length = 0;
  fetchRead.mockImplementation((_url: string, init: { body: string }) => {
    const urls: string[] = JSON.parse(init.body).richTextImages;
    return Promise.resolve(
      Response.json({
        resolved: Object.fromEntries(
          urls.map((url) => [url, { url: signed(url), ...grantLifetime() }]),
        ),
      }),
    );
  });
  vi.stubGlobal("fetch", fetchRead);
  vi.stubGlobal("Image", RecordingImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("signs the next page's stored rich-text images through the shared queue and loads them", async () => {
  // Arrange
  const model = survey(3);

  // Act
  renderPreloader(model);

  // Assert
  await waitFor(() => expect(loaded).toContain(signed(stored("page2"))));
  expect(readRequests()).toEqual([
    { formId: "1", richTextImages: [stored("page1"), stored("page2")] },
  ]);
  expect(loaded).not.toContain(stored("page3"));
  expect(loaded).not.toContain(inline);
});

it("preloads the page after the new one when the respondent moves on", async () => {
  // Arrange
  const model = survey(3);
  renderPreloader(model);
  await waitFor(() => expect(loaded).toContain(signed(stored("page2"))));

  // Act
  model.nextPage();

  // Assert
  await waitFor(() => expect(loaded).toContain(signed(stored("page3"))));
});

it("loads a public storage image as it is", async () => {
  // Arrange
  const model = survey(2);

  // Act
  render(
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider
        config={clientStorageConfig({ isPrivate: false })}
      >
        <RichTextImageDisplay preloadFrom={model}>{null}</RichTextImageDisplay>
      </AssetStorageClientProvider>
    </FormRuntimeProvider>,
  );

  // Assert
  await waitFor(() => expect(loaded).toContain(stored("page2")));
  expect(fetchRead).not.toHaveBeenCalled();
});

it("shows a preloaded image with its grant, without a second read", async () => {
  // Arrange
  const model = survey(2);
  const { rerender, getByRole } = renderPreloader(model);
  await waitFor(() => expect(loaded).toContain(signed(stored("page2"))));

  // Act
  rerender(
    preloadTree(
      model,
      <span className="sv-string-viewer">
        {createElement("img", { alt: "Brand", src: stored("page2") })}
      </span>,
    ),
  );

  // Assert
  await waitFor(() =>
    expect(getByRole("img").getAttribute("src")).toBe(signed(stored("page2"))),
  );
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

it("loads each preloaded image once when the first partial save names the submission", async () => {
  // Arrange
  const model = survey(2);
  const { rerender, getByRole } = renderPreloader(model);
  await waitFor(() => expect(loaded).toContain(signed(stored("page2"))));
  saveSubmission("9");
  model.setValue("brands1", ["a"]);

  // Act
  model.nextPage();
  rerender(
    preloadTree(
      model,
      <span className="sv-string-viewer">
        {createElement("img", { alt: "Brand", src: stored("page2") })}
      </span>,
    ),
  );

  // Assert
  await waitFor(() =>
    expect(getByRole("img").getAttribute("src")).toBe(signed(stored("page2"))),
  );
  expect(readRequests()).toEqual([
    { formId: "1", richTextImages: [stored("page1"), stored("page2")] },
  ]);
  expect(loaded.filter((url) => url === signed(stored("page2")))).toHaveLength(1);
});

it("preloads a next-page choice that an answer on this page shows", async () => {
  // Arrange
  const model = new Model({
    pages: [
      { elements: [{ type: "radiogroup", name: "diver", choices: ["yes", "no"] }] },
      {
        elements: [{
          type: "checkbox",
          name: "sites",
          choices: [{ ...choice("reef", stored("reef")), visibleIf: "{diver} = 'yes'" }, choice("none", inline)],
        }],
      },
    ],
  });
  renderPreloader(model);
  await waitFor(() => expect(readRequests()).toHaveLength(0));

  // Act
  model.setValue("diver", "yes");

  // Assert
  await waitFor(() => expect(loaded).toContain(signed(stored("reef"))));
});

it("leaves piped text on the next page current after reading it early", async () => {
  // Arrange
  const model = new Model({
    pages: [
      { name: "page1", elements: [{ type: "text", name: "name" }] },
      {
        name: "page2",
        elements: [
          {
            type: "checkbox",
            name: "pick",
            title: "Hi {name}",
            choices: ["a"],
          },
        ],
      },
    ],
  });
  renderPreloader(model);
  await waitFor(() => expect(fetchRead).not.toHaveBeenCalled());

  // Act
  model.setValue("name", "Ann");

  // Assert
  expect(model.getQuestionByName("pick").locTitle.renderedHtml).toContain(
    "Hi Ann",
  );
});

it("preloads the first page while the start page shows", async () => {
  // Arrange
  const model = new Model({
    firstPageIsStartPage: true,
    pages: [
      {
        name: "start",
        elements: [{ type: "html", name: "welcome", html: "Hi" }],
      },
      {
        name: "page1",
        elements: [
          {
            type: "checkbox",
            name: "brands1",
            choices: [choice("a", stored("page1"))],
          },
        ],
      },
    ],
  });

  // Act
  renderPreloader(model);

  // Assert
  await waitFor(() => expect(loaded).toContain(signed(stored("page1"))));
});

function surveyWithImagesAroundQuestions() {
  const image = (name: string) => `<img src="${stored(name)}">`;
  const innerPanel = {
    type: "panel",
    name: "inner",
    description: image("nested-panel-description"),
    elements: [{ type: "text", name: "city" }],
  };
  const outerPanel = {
    type: "panel",
    name: "outer",
    title: image("panel-title"),
    elements: [innerPanel],
  };
  return new Model({
    pages: [
      { name: "page1", elements: [{ type: "text", name: "name" }] },
      {
        name: "page2",
        description: image("page-description"),
        elements: [outerPanel],
      },
    ],
  });
}

it("preloads the images in the next page's description and its panel titles", async () => {
  // Arrange
  const model = surveyWithImagesAroundQuestions();

  // Act
  renderPreloader(model);

  // Assert
  await waitFor(() =>
    expect(loaded).toEqual(
      expect.arrayContaining(
        ["page-description", "panel-title", "nested-panel-description"].map(
          (name) => signed(stored(name)),
        ),
      ),
    ),
  );
});
