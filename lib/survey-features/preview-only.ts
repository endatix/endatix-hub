import type { Model } from "survey-core";

function readAsDataUrl(file: File): Promise<{ file: File; content: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ file, content: String(reader.result) });
    reader.onerror = () => reject(reader.error);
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

/** Nothing a person does in the form leaves it: no response and no upload. */
export function makePreviewOnly(model: Model): void {
  // A definition may name SurveyJS's own service, which SurveyJS would send files to by itself.
  model.surveyPostId = "";
  model.surveyId = "";
  blockCompletion(model);
  keepFilesLocal(model);
}
