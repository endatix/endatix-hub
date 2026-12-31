// @vitest-environment jsdom
import { Model } from "survey-core";
import { describe, expect, it, vi } from "vitest";
import { makePreviewOnly } from "../preview-only";

const uploadForm = {
  elements: [{ type: "file", name: "cv", storeDataAsText: false }],
};

describe("makePreviewOnly", () => {
  it("cannot be completed, not even by a complete trigger", () => {
    // Arrange
    const model = new Model({
      elements: [{ type: "text", name: "stop" }],
      triggers: [{ type: "complete", expression: "{stop} = 'now'" }],
    });
    const completed = vi.fn();
    model.onComplete.add(completed);
    makePreviewOnly(model);

    // Act
    model.setValue("stop", "now");
    model.doComplete();

    // Assert
    expect(completed).not.toHaveBeenCalled();
    expect(model.state).toBe("running");
    expect(model.showCompleteButton).toBe(false);
  });

  it("keeps a chosen file in the browser", async () => {
    // Arrange
    const model = new Model(uploadForm);
    const request = vi.spyOn(globalThis, "fetch");
    makePreviewOnly(model);
    const question = model.getQuestionByName("cv");

    // Act
    question.loadFiles([new File(["hello"], "cv.txt", { type: "text/plain" })]);

    // Assert
    await vi.waitFor(() => expect(question.value).toHaveLength(1));
    expect(question.value[0].content).toMatch(/^data:text\/plain;base64,/);
    expect(request).not.toHaveBeenCalled();
  });
});
