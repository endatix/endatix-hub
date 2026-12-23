import { customQuestions as ownQuestions } from "@/customizations/questions/question-registry";
import { initializeCustomQuestions } from "@/lib/questions";
import { registerAudioQuestion } from "@/lib/questions/audio-recorder";
import { questionLoaderModule } from "@/lib/questions/question-loader-module";
import { DATA_LISTS_RUNTIME_EXTENSION_ID } from "@/lib/survey-extensions/core-registry";
import { getRequiredExtensionIds } from "@/lib/survey-extensions/server/analyzer";
import { loadExtensions } from "@/lib/survey-extensions/ui/use-extension-loader";
import { ALL_EXTENSIONS } from "@/lib/survey-extensions/ui/use-survey-extensions";
import { registerAnyAnsweredGlobals } from "@/lib/survey-features/any-answered/infrastructure/registry";
import { registerQuestionLoopsGlobals } from "@/lib/survey-features/question-loops/infrastructure/registry";
import { bindFeatureToSurvey } from "@/lib/survey-features/question-loops/infrastructure/survey-bindings";
import type { BindSurvey } from "./build-sample-response";

export type SurveySetup = {
  definition: object;
  customQuestions?: string[];
  extensionsEnabled: boolean;
};

/**
 * Registers what the form's logic needs, in the respondent page's order (`useSurveyModel`), and
 * returns what binds it to a model. Runs in the browser: these registrations are global, and on
 * the server organizations would share them.
 */
export async function prepareSurvey(setup: SurveySetup): Promise<BindSurvey> {
  const bindExtensions = await loadExtensions(extensionsOf(setup));
  if (setup.customQuestions?.length) {
    initializeCustomQuestions(setup.customQuestions);
  }
  await Promise.allSettled(
    ownQuestions.map((name) => questionLoaderModule.loadQuestion(name)),
  );
  registerAudioQuestion();
  registerAnyAnsweredGlobals();
  registerQuestionLoopsGlobals();

  return (model) => {
    bindFeatureToSurvey(model);
    bindExtensions(model, { getRuntimeState: () => ({ surveyModel: model }) });
  };
}

/** All but data lists, which would fetch their choices. */
function extensionsOf({ definition, extensionsEnabled }: SurveySetup) {
  if (!extensionsEnabled) return [];
  const ids = new Set(getRequiredExtensionIds(definition, ALL_EXTENSIONS));
  ids.delete(DATA_LISTS_RUNTIME_EXTENSION_ID);
  return ALL_EXTENSIONS.filter((extension) => ids.has(extension.id));
}
