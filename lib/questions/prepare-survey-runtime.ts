import { customQuestions as registryQuestions } from "@/customizations/questions/question-registry";
import { initializeCustomQuestions } from "@/lib/questions";
import { registerAudioQuestion } from "@/lib/questions/audio-recorder";
import addRandomizeGroupFeature from "@/lib/questions/features/group-randomization";
import { questionLoaderModule } from "@/lib/questions/question-loader-module";

async function registerRuntime() {
  registerAudioQuestion();
  addRandomizeGroupFeature();
  await Promise.allSettled(
    registryQuestions.map((name) => questionLoaderModule.loadQuestion(name)),
  );
}

/** One registration for every mount, started again only after it failed. */
let registration: Promise<void> | null = null;

/** What the shared form registers before it builds a model (`use-survey-model.hook.ts`). */
export async function prepareSurveyRuntime(customQuestions: string[]) {
  registration ??= registerRuntime().catch((error: unknown) => {
    registration = null;
    throw error;
  });
  await registration;
  if (customQuestions.length) initializeCustomQuestions(customQuestions);
}
