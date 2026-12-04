import { expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { conversionSession } from "../conversion-session";
import { bindDefinitionSource, prepareDefinitionSave } from "../../survey-design/definition-source";
import { convertImages } from "../convert-images";
import { Result } from "@/lib/result";

const embedded = "data:image/png;base64,iVBORw0KGgo=";
const url = "https://storage.example/content/f/123/file.png";
function source(src: string) {
  return {
    pages: [
      {
        name: "one",
        elements: [
          {
            name: "question",
            type: "radiogroup",
            visible: true,
            choices: [
              {
                value: "a",
                text: { default: `<img src='${src}'><b>Caption</b>` },
              },
            ],
          },
        ],
      },
    ],
  };
}
function editor() {
  const creator = new SurveyCreatorModel();
  creator.JSON = source(embedded);
  bindDefinitionSource(creator, source(embedded));
  return { creator, session: conversionSession(creator)! };
}
function prepare(creator: SurveyCreatorModel) {
  const result = prepareDefinitionSave(creator, creator.JSON);
  if (Result.isError(result)) throw new Error(result.message);
  return result.value;
}
const transfer = () => ({
  signal: new AbortController().signal,
  progress: vi.fn(),
  store: vi.fn().mockResolvedValue(url),
});

it("retains projected-away defaults and locale objects when saving an image edit after reopening", () => {
  // Arrange
  const { creator } = editor();
  const description = `<img src="${url}" width="180">`;

  // Act
  creator.survey.getQuestionByName("question").description = description;
  const saved = prepare(creator).payload;

  // Assert
  const expected = source(embedded);
  Object.assign(expected.pages[0].elements[0], { description });
  expect(saved).toEqual(expected);
});

it("uses Creator's ordinary serialization for a plain text edit without image changes", () => {
  // Arrange
  const { creator } = editor();

  // Act
  creator.survey.title = "Updated";

  // Assert
  expect(prepare(creator).payload).toEqual(creator.JSON);
});

it("uses Creator's ordinary serialization for text typed beside an unchanged image", () => {
  // Arrange
  const { creator } = editor();
  const choice = creator.survey.getQuestionByName("question").choices[0];

  // Act
  choice.text = `<img src='${embedded}'><b>Caption, edited</b>`;

  // Assert
  expect(prepare(creator).payload).toEqual(creator.JSON);
});

it("uses Creator's ordinary serialization for a plain edit after an image edit's Save is acknowledged", () => {
  // Arrange
  const { creator } = editor();
  creator.survey.getQuestionByName("question").description = `<img src="${url}" width="180">`;
  prepare(creator).acknowledge();

  // Act
  creator.survey.title = "Updated";

  // Assert
  expect(prepare(creator).payload).toEqual(creator.JSON);
});

it("preserves source structure through review, conversion, undo, and repeated Save preparation", async () => {
  // Arrange
  const { creator, session } = editor();
  const upload = transfer();
  creator.survey.title = "Edited before conversion";
  const review = session.review();

  // Act
  expect(await convertImages(session, review, upload)).toBe("converted");
  const converted = { ...source(url), title: "Edited before conversion" };

  // Assert
  expect(prepare(creator).payload).toEqual(converted);
  expect(prepare(creator).payload).toEqual(converted);
  expect(session.undo()).toBe(true);
  expect(prepare(creator).payload).toEqual({
    ...source(embedded),
    title: converted.title,
  });
  expect(await convertImages(session, session.review(), upload)).toBe(
    "converted",
  );
  expect(upload.store).toHaveBeenCalledTimes(1);
  expect(upload.store).toHaveBeenCalledWith(expect.any(File), { originalSize: true });
  expect(session.review().inventory.eligible).toHaveLength(0);
});

it("keeps edits made while a save was in flight and prepares a fresh retry", async () => {
  // Arrange
  const { creator, session } = editor();
  await convertImages(session, session.review(), transfer());
  const request = prepare(creator);

  // Act
  creator.survey.title = "Newer";

  // Assert
  expect(request.acknowledge()).toBe(false);
  expect(prepare(creator).payload).toEqual({ ...source(url), title: "Newer" });
});

it("preserves converted source across later saves, including edits during a retry", async () => {
  // Arrange
  const { creator, session } = editor();
  await convertImages(session, session.review(), transfer());
  expect(prepare(creator).acknowledge()).toBe(true);

  // Act
  creator.survey.title = "A later edit";
  const failed = prepare(creator);
  const retry = prepare(creator);
  creator.survey.title = "Newer edit";

  // Assert
  expect(failed.payload).toEqual({ ...source(url), title: "A later edit" });
  expect(retry.payload).toEqual(failed.payload);
  expect(retry.acknowledge()).toBe(false);
  expect(prepare(creator).payload).toEqual({ ...source(url), title: "Newer edit" });
  creator.survey.title = "";
  expect(prepare(creator).payload).toEqual(source(url));
});

it("retains completed transfers when cancelled, without replacing the definition", async () => {
  // Arrange
  const { creator, session } = editor();
  const controller = new AbortController();
  const upload = {
    ...transfer(),
    signal: controller.signal,
    store: vi.fn(async () => {
      controller.abort();
      return url;
    }),
  };

  // Act
  expect(await convertImages(session, session.review(), upload)).toBe(
    "cancelled",
  );

  // Assert
  expect(session.review().source).toEqual(source(embedded));
  expect(prepare(creator).payload).toEqual(creator.JSON);
  const retry = transfer();
  expect(await convertImages(session, session.review(), retry)).toBe(
    "converted",
  );
  expect(retry.store).not.toHaveBeenCalled();
});

it("rejects a stale review and leaves new edits intact", async () => {
  // Arrange
  const { creator, session } = editor();
  const review = session.review();
  const upload = transfer();
  upload.store.mockImplementation(async () => {
    creator.survey.title = "Newest";
    return url;
  });

  // Act & Assert
  expect(await convertImages(session, review, upload)).toBe("stale");
  expect(session.review().source).toEqual({
    ...source(embedded),
    title: "Newest",
  });
});

it("keeps Creator undo history and redoes all locales as a single conversion", async () => {
  // Arrange
  const { creator, session } = editor();
  creator.survey.title = "Earlier edit";
  const modified = vi.fn();
  creator.onModified.add(modified);

  // Act
  await convertImages(session, session.review(), transfer());

  // Assert
  expect(modified).toHaveBeenCalledTimes(1);
  creator.undo();
  expect(session.review().source).toEqual({
    ...source(embedded),
    title: "Earlier edit",
  });
  creator.undo();
  expect(session.review().source).toEqual(source(embedded));
  creator.redo();
  creator.redo();
  expect(prepare(creator).payload).toEqual({
    ...source(url),
    title: "Earlier edit",
  });
});

it("retains the first upload after a second file fails and retries only the missing file", async () => {
  // Arrange
  const { creator, session } = editor();
  creator.survey.logo = "data:image/gif;base64,R0lGODlh";
  const upload = transfer();
  upload.store
    .mockResolvedValueOnce(url)
    .mockRejectedValueOnce(new Error("unavailable"));
  const review = session.review();

  // Act & Assert
  expect(await convertImages(session, review, upload)).toMatchObject({
    failed: expect.any(String),
  });
  expect(session.review().source).toEqual(review.source);
  expect(await convertImages(session, review, upload)).toBe("converted");
  expect(upload.store).toHaveBeenCalledTimes(3);
  expect(session.review().inventory.eligible).toHaveLength(0);
});
it("keeps the authored elements shorthand when editing a question before conversion", async () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  const original = { elements: [{ name: "one", type: "text", visible: true }], logo: embedded };
  creator.JSON = original;
  bindDefinitionSource(creator, original);
  const session = conversionSession(creator)!;
  creator.survey.getQuestionByName("one").title = "Edited";

  // Act
  await convertImages(session, session.review(), transfer());

  // Assert
  expect(prepare(creator).payload).toEqual({ elements: [{ ...original.elements[0], title: "Edited" }], logo: url });
});
it.each([
  ["gains a page", (creator: SurveyCreatorModel) => { creator.survey.addNewPage("page2"); }, ["page1", "page2"]],
  ["renames page1", (creator: SurveyCreatorModel) => { creator.survey.pages[0].name = "intro"; }, ["intro"]],
])("saves an elements shorthand definition after conversion when the canvas %s", async (_, edit, pages) => {
  // Arrange
  const creator = new SurveyCreatorModel();
  const original = { elements: [{ name: "one", type: "text", visible: true }], logo: embedded };
  creator.JSON = original;
  bindDefinitionSource(creator, original);
  const session = conversionSession(creator)!;
  await convertImages(session, session.review(), transfer());

  // Act
  edit(creator);
  const payload = prepare(creator).payload as { pages: { name: string; elements?: object[] }[]; logo: string };

  // Assert
  expect(payload.pages.map(page => page.name)).toEqual(pages);
  expect(payload.pages[0].elements).toEqual(original.elements);
  expect(payload.logo).toBe(url);
});
it("saves after conversion when the author deletes a question with a localized title and adds another", async () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  const original = { logo: embedded, elements: [
    { type: "text", name: "gone", title: { default: "Gone" } },
    { type: "radiogroup", name: "r", choices: [{ value: "a", text: { default: "a" } }] },
  ] };
  creator.JSON = original;
  bindDefinitionSource(creator, original);
  const session = conversionSession(creator)!;
  await convertImages(session, session.review(), transfer());

  // Act
  creator.survey.getQuestionByName("gone").delete();
  creator.survey.pages[0].addNewQuestion("text", "added");
  creator.survey.getQuestionByName("r").choices[0].text = "Apple";
  const result = prepareDefinitionSave(creator, creator.JSON);

  // Assert
  if (Result.isError(result)) throw new Error(result.message);
  expect(result.value.payload).toEqual({ logo: url, elements: [
    { type: "radiogroup", name: "r", choices: [{ value: "a", text: "Apple" }] },
    { type: "text", name: "added" },
  ] });
});

it("converts a logo in every locale", async () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  const gif = "data:image/gif;base64,R0lGODlh";
  const original = { logo: { default: embedded, fr: gif }, elements: [{ type: "text", name: "one" }] };
  creator.JSON = original;
  bindDefinitionSource(creator, original);
  const session = conversionSession(creator)!;

  // Act
  const review = session.review();
  await convertImages(session, review, transfer());

  // Assert
  expect(review.inventory.eligible.map((item) => item.field.location)).toEqual(["Survey · logo · default", "Survey · logo · fr"]);
  expect(prepare(creator).payload).toEqual({ ...original, logo: { default: url, fr: url } });
});
