import { customQuestions as registryQuestions } from "@/customizations/questions/question-registry";
import { initializeCustomQuestions } from "@/lib/questions";
import { registerAudioQuestion } from "@/lib/questions/audio-recorder";
import addRandomizeGroupFeature from "@/lib/questions/features/group-randomization";
import { questionLoaderModule } from "@/lib/questions/question-loader-module";

/**
 * What the shared form registers before it builds a model (`use-survey-model.hook.ts`).
 * Each registration is safe to repeat, so every mount runs them.
 */
export async function prepareSurveyRuntime(customQuestions: string[]) {
  registerAudioQuestion();
  addRandomizeGroupFeature();
  await Promise.allSettled(
    registryQuestions.map((name) => questionLoaderModule.loadQuestion(name)),
  );
  if (customQuestions.length) initializeCustomQuestions(customQuestions);
}
