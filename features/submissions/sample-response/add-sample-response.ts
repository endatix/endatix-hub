import { Result } from "@/lib/result";
import type { BlockingQuestion } from "./build-sample-response";
import {
  addSampleResponseAction,
  loadSampleDefinitionAction,
} from "./sample-response.action";

/** Answers the live form in the browser and sends the answers as a test. Returns the submission's id. */
export async function addSampleResponse(
  formId: string,
  extensionsEnabled: boolean,
): Promise<Result<string>> {
  const loaded = await loadSampleDefinitionAction(formId);
  if (Result.isError(loaded)) return loaded;

  // Loaded on the click: survey-core is large, and few visits need it.
  const [{ prepareSurvey }, { buildSampleResponse }] = await Promise.all([
    import("./prepare-survey"),
    import("./build-sample-response"),
  ]);
  const definition = JSON.parse(loaded.value.jsonData);
  const { customQuestions } = loaded.value;
  const bind = await prepareSurvey({
    definition,
    customQuestions,
    extensionsEnabled,
  });
  const sample = buildSampleResponse(definition, bind);
  return sample.ok
    ? addSampleResponseAction(formId, sample.data)
    : Result.error(blockedMessage(sample.blockedBy));
}

function blockedMessage(questions: BlockingQuestion[]): string {
  const titles = questions.map(({ title }) => `“${title}”`).join(", ");
  const subject =
    questions.length === 1
      ? "this required question"
      : "these required questions";
  return `Nothing was sent. Only a person can answer ${subject}: ${titles}.`;
}
