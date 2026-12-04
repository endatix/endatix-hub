// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { act, render, screen } from "@testing-library/react";
import type { Question } from "survey-core";
import { PropertyGridViewModel, SurveyCreatorModel } from "survey-creator-core";
import { PropertyGridComponent } from "survey-creator-react";
import { expect, it, onTestFinished, vi } from "vitest";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import registerRichTextEditor from "../../rich-text-editor";
import { ImageUploadContext, type StoreImage } from "../../ui/image-upload-context";
import { paste } from "../field-fixture";

const uploadedUrl = "https://storage.test/pending.png";
const imageFile = new File(["pixels"], "pending.png", { type: "image/png" });

function stubRangeRect() {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  onTestFinished(() => {
    delete (Range.prototype as Partial<Range>).getBoundingClientRect;
    delete (Range.prototype as Partial<Range>).getClientRects;
  });
}

function propertyGrid(creator: SurveyCreatorModel) {
  const model = creator.sidebar.getPageById("propertyGrid").componentData;
  if (!(model instanceof PropertyGridViewModel)) throw new Error("missing property grid");
  return model;
}

function descriptionEditor(creator: SurveyCreatorModel) {
  const question = creator.propertyGrid.getQuestionByName("description");
  const host = question && document.getElementById(`rich-text-${question.id}`);
  const surface = host?.querySelector(".tiptap");
  if (!surface || !("editor" in surface) || !(surface.editor instanceof Editor)) {
    throw new Error("description editor is not mounted");
  }
  return surface.editor;
}

function localeHtml(question: Question, locale: string) {
  return question.locDescription.getLocaleText(locale);
}

function setup() {
  stubResizeObserver();
  stubRangeRect();
  registerRichTextEditor();
  let release: (url: string) => void = () => {};
  const store: StoreImage = () => new Promise(resolve => { release = resolve; });
  const creator = new SurveyCreatorModel({});
  creator.JSON = { elements: [
    { type: "text", name: "first", description: "Hello" },
    { type: "text", name: "second", description: "Second" },
  ] };
  const first = creator.survey.getQuestionByName("first");
  const second = creator.survey.getQuestionByName("second");
  if (!first || !second) throw new Error("missing questions");
  creator.selectElement(first);
  onTestFinished(() => creator.dispose());
  render(<ImageUploadContext.Provider value={store}>
    <PropertyGridComponent model={propertyGrid(creator)} />
  </ImageUploadContext.Provider>);
  return { creator, first, second, release: () => release(uploadedUrl) };
}

async function startUpload(creator: SurveyCreatorModel) {
  act(() => { paste(descriptionEditor(creator), "", [imageFile]); });
  await vi.waitFor(() => expect(screen.getByText("Uploading image…")).toBeTruthy());
}

it("cancels a pending image upload when the survey locale changes", async () => {
  // Arrange
  const { creator, first, release } = setup();
  await startUpload(creator);

  // Act
  act(() => { creator.survey.locale = "fr"; });

  // Assert
  expect(screen.queryByText("Uploading image…")).toBeNull();
  expect(descriptionEditor(creator).getHTML()).not.toContain(uploadedUrl);
  await act(async () => { release(); });
  expect(localeHtml(first, "")).toBe("Hello");
  expect(localeHtml(first, "fr")).not.toContain(uploadedUrl);
  expect(document.querySelector(`img[src="${uploadedUrl}"]`)).toBeNull();
});

it("cancels a pending image upload when the selected field changes", async () => {
  // Arrange
  const { creator, first, second, release } = setup();
  await startUpload(creator);

  // Act
  act(() => { creator.selectElement(second); });

  // Assert
  expect(screen.queryByText("Uploading image…")).toBeNull();
  expect(descriptionEditor(creator).getText()).toBe("Second");
  await act(async () => { release(); });
  expect(localeHtml(first, "")).toBe("Hello");
  expect(localeHtml(second, "")).toBe("Second");
  expect(descriptionEditor(creator).getHTML()).not.toContain(uploadedUrl);
  expect(document.querySelector(`img[src="${uploadedUrl}"]`)).toBeNull();
});
