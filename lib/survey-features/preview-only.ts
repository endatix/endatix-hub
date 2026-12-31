import type { Model } from "survey-core";

function readAsDataUrl(file: File): Promise<{ file: File; content: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // `readAsDataURL` always gives a string.
    reader.onload = () => resolve({ file, content: reader.result as string });
    reader.onerror = () =>
      reject(new Error("The file could not be read.", { cause: reader.error }));
    reader.readAsDataURL(file);
  });
}

/** A preview is never a response: the form cannot be completed, by a button or a trigger. */
export function blockCompletion(model: Model): void {
  model.showCompleteButton = false;
  model.showCompletedPage = false;
  model.onCompleting.add((_, options) => {
    options.allow = false;
  });
}

/** Files chosen, drawn or recorded stay in this browser; SurveyJS asks here instead of a storage. */
function keepFilesLocal(model: Model): void {
  model.onUploadFiles.add((_, options) => {
    Promise.all(options.files.map((file) => readAsDataUrl(file))).then(
      (files) => options.callback(files),
      () => options.callback([], ["The file could not be read."]),
    );
  });
  model.onClearFiles.add((_, options) => options.callback("success"));
}

/** Complete stays, so its checks can be tried, but the answers are never taken. */
function refuseCompletion(model: Model, onTried: () => void): void {
  model.onCompleting.add((_, options) => {
    options.allow = false;
    onTried();
  });
}

/**
 * A form that may be answered once still opens for a person who has answered it. SurveyJS reads the
 * cookie while it builds the model, so the name has to go before that.
 */
export function asPreviewDefinition(definition: object): object {
  return { ...definition, cookieName: "" };
}

/** Nothing a person does in the form leaves it: no response and no upload. */
export function makePreviewOnly(model: Model, onTried: () => void): void {
  refuseCompletion(model, onTried);
  keepFilesLocal(model);
}
